import { hooksFor } from './base.js';
import { sumHand } from './cards.js';
import { GAME_RULES } from './constants.js';
import { applyAction } from './actions.js';
import { EXPANSIONS } from './extensions.js';
import type { Action, GameState, Player } from './model.js';
import type { Random } from './random.js';
import { resolveExpiry, stampDeadlines } from './timers.js';
import { cloneState } from './util.js';

/**
 * One change to a live game, as the room made it. `now` is the server clock at that moment. `draws` are the random
 * numbers the change used, in order: the live source cannot be seeded, so a replay reads them back instead.
 */
export type GameInput =
  | { kind: 'action'; actor: string; action: Action; now: number; draws?: number[] }
  /** A turn or decision timer ran out. */
  | { kind: 'expire'; now: number; draws?: number[] }
  /** Every clock restarted after the table was paused. */
  | { kind: 'restamp'; now: number }
  /** A host-approved replacement took a seat under a new name; later log lines use it. */
  | { kind: 'rename'; player: string; name: string };
/** Plain JSON: the game as it was dealt, and every input after. It holds every hidden card, so it is shown only once the game is over. */
export interface GameRecord { initial: GameState; inputs: GameInput[] }

/** The one way a recorded game changes. The room and a replay both go through it, so they cannot drift apart. */
export function applyInput(s: GameState, input: GameInput, random: Random): GameState {
  if (input.kind === 'action') return stampDeadlines(applyAction(s, input.actor, input.action, random), s, input.now);
  if (input.kind === 'expire') return stampDeadlines(resolveExpiry(s, input.now, random), s, input.now);
  if (input.kind === 'rename') {
    const renamed = cloneState(s);
    const player = renamed.players.find(p => p.id === input.player);
    if (!player) throw new Error('Unknown player');
    player.name = input.name;
    return renamed;
  }
  const cleared = cloneState(s);
  cleared.deadline = undefined;
  for (const d of cleared.pending) d.deadline = undefined;
  return stampDeadlines(cleared, undefined, input.now);
}

/** Wraps the server's random source and writes down every input with the numbers it drew. */
export class GameRecorder {
  readonly record: GameRecord;
  constructor(initial: GameState, private readonly source: Random) {
    this.record = { initial: cloneState(initial), inputs: [] };
  }
  /** Apply an input to the live game. An input that throws is not recorded, and the game does not change. */
  apply(s: GameState, input: GameInput): GameState {
    const draws: number[] = [];
    const next = applyInput(s, input, { int: max => { const value = this.source.int(max); draws.push(value); return value; } });
    this.record.inputs.push(structuredClone(input.kind === 'action' || input.kind === 'expire' ? { ...input, draws } : input));
    return next;
  }
}

/** Reads recorded draws back in order and fails loudly if the game asks for something different. */
function tape(draws: number[] = []): Random & { left(): number } {
  let next = 0;
  return {
    int(max) {
      const value = draws[next++];
      if (value === undefined || value < 0 || value >= max) throw new Error(`Replay diverged at draw ${next - 1}`);
      return value;
    },
    left: () => draws.length - next
  };
}

/** Replay input `index` of a record on the state before it. */
export function replayInput(record: GameRecord, s: GameState, index: number): GameState {
  const input = record.inputs[index]!;
  const random = tape(input.kind === 'action' || input.kind === 'expire' ? input.draws : []);
  const next = applyInput(s, input, random);
  if (random.left()) throw new Error(`Replay diverged: input ${index} left ${random.left()} draws unused`);
  return next;
}

/** Every state of a recorded game: index 0 is the deal, index i is the state after input i. */
export function* replayStates(record: GameRecord): Generator<GameState> {
  let s = cloneState(record.initial);
  yield s;
  for (let index = 0; index < record.inputs.length; index++) {
    s = replayInput(record, s, index);
    yield s;
  }
}

/** The state a recorded game ended in. */
export function replayFinal(record: GameRecord): GameState {
  let last = record.initial;
  for (const s of replayStates(record)) last = s;
  return last;
}

export interface PointsLine { label: string; points: number }
/** Where a player's points come from. The lines add up to `victoryPoints`. */
export function pointsBreakdown(s: GameState, p: Player): PointsLine[] {
  const lines: PointsLine[] = [
    { label: 'Settlements', points: p.settlements.length },
    { label: 'Cities', points: p.cities.length * GAME_RULES.cityPoints },
    { label: 'Victory point cards', points: p.development.filter(d => d === 'victoryPoint').length },
    { label: 'Longest road', points: s.longestRoad === p.id ? GAME_RULES.awardPoints : 0 },
    { label: 'Largest army', points: s.largestArmy === p.id ? GAME_RULES.awardPoints : 0 },
    ...hooksFor(s).modules.map(module => ({
      label: EXPANSIONS.find(entry => entry.id === module.id)?.name ?? module.id,
      points: module.points?.(s, p) ?? 0
    }))
  ];
  return lines.filter(line => line.points !== 0);
}

/** Most points-over-time samples a summary keeps; long games are thinned evenly. */
const MAX_SAMPLES = 200;
export interface GameSummary {
  final: GameState;
  /** Points per player after each turn, thinned to at most MAX_SAMPLES. */
  points: { turn: number; points: Record<string, number> }[];
  /** Each time the longest road or largest army changed hands (undefined: nobody holds it). */
  awards: { turn: number; award: 'longestRoad' | 'largestArmy'; holder?: string }[];
  /** How often each dice total was rolled. */
  dice: Record<number, number>;
  /** Cards each player received from production rolls. */
  produced: Record<string, number>;
  turns: number;
}

/** Walk a recorded game once and collect what the end screen shows. Keeps only the last state, so long games stay light. */
export function summarizeGame(record: GameRecord): GameSummary {
  const points: GameSummary['points'] = [];
  const awards: GameSummary['awards'] = [];
  const produced: Record<string, number> = Object.fromEntries(record.initial.players.map(p => [p.id, 0]));
  let previous: GameState | undefined;
  let turns = 0;
  const sample = (s: GameState) => points.push({ turn: turns, points: Object.fromEntries(s.players.map(p => [p.id, p.victoryPoints])) });
  for (const s of replayStates(record)) {
    if (previous) {
      // A timer rolls and ends the turn in one input, so `dice` may be gone again; a 7 pays nothing but may steal.
      const rolled = Object.keys(s.diceCounts).find(total => s.diceCounts[+total] !== previous!.diceCounts[+total]);
      if (rolled && +rolled !== GAME_RULES.robberRoll) {
        for (const p of s.players) {
          const before = previous.players.find(x => x.id === p.id)!;
          produced[p.id] = (produced[p.id] ?? 0) + Math.max(0, sumHand(p.hand) - sumHand(before.hand));
        }
      }
      if (s.turn !== previous.turn) { turns++; sample(s); }
      for (const award of ['longestRoad', 'largestArmy'] as const)
        if (s[award] !== previous[award]) awards.push({ turn: turns, award, holder: s[award] });
    }
    previous = s;
  }
  const final = previous!;
  sample(final);
  const step = Math.max(1, Math.ceil(points.length / MAX_SAMPLES));
  return { final, points: points.filter((_, i) => i % step === 0 || i === points.length - 1), awards, dice: final.diceCounts, produced, turns };
}
