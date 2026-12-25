import { describe, expect, it } from 'vitest';
import {
  GameRecorder, applyInput, createGame, legalActions, nextDeadline, pick, playerView, pointsBreakdown, replayFinal, seededRandom,
  stampDeadlines, summarizeGame, type GameState
} from '../src/index.js';
import { CASES } from './finish.js';
import { people } from './helpers.js';

const IDLE = ['endTurn', 'respondTrade', 'offerTrade', 'cancelTrade', 'bankTrade'];
const TIMERS = { turnMs: 60_000, decisionMs: 20_000 };
const STEP_MS = 1_000;

/** Play random moves through a recorder, as a live room would, with timers running out and clocks restarting now and then. */
function recordGame([, map, n, exp, sc]: typeof CASES[number], seed: number, maxSteps: number) {
  const random = seededRandom(seed * 97);
  let now = 1_000_000;
  let s: GameState = stampDeadlines(createGame(people(n), map, seed, exp as never, sc as never, seed, TIMERS), undefined, now);
  const recorder = new GameRecorder(s, random);
  for (let step = 0; step < maxSteps && s.phase !== 'finished'; step++) {
    now += STEP_MS;
    const due = nextDeadline(s);
    if (step % 37 === 36 && due !== undefined) {
      // Known gap: Barbarian Attack cannot force a turn to end while a knight stands on a castle edge.
      try { s = recorder.apply(s, { kind: 'expire', now: due }); now = due; continue; } catch { /* play a move instead */ }
    }
    if (step % 101 === 100) { s = recorder.apply(s, { kind: 'restamp', now }); continue; }
    // A replacement player takes the first seat partway through; later log lines must use the new name.
    if (step === 250) { s = recorder.apply(s, { kind: 'rename', player: s.players[0]!.id, name: 'Replacement' }); continue; }
    const options = s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
    const productive = options.filter(o => !IDLE.includes(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    s = recorder.apply(s, { kind: 'action', actor: choice.id, action: choice.action, now });
  }
  return { live: s, record: recorder.record };
}

describe('replay', () => {
  for (const testCase of CASES) it(`${testCase[0]}: a replay ends in the live state, and points add up`, () => {
    const { live, record } = recordGame(testCase, 3, 1500);
    expect(replayFinal(record)).toEqual(live);
    // The record is plain JSON (a later restart can store it as is).
    expect(JSON.stringify(replayFinal(JSON.parse(JSON.stringify(record))))).toBe(JSON.stringify(live));
    for (const p of live.players)
      expect(pointsBreakdown(live, p).reduce((sum, line) => sum + line.points, 0), `${testCase[0]} ${p.id}`).toBe(p.victoryPoints);
    // A spectator has no seat: the view works and shows nobody's cards.
    const watcher = playerView(live, 'spectator:test') as unknown as { players: Record<string, unknown>[]; legal: { extensions: unknown[] } };
    expect(watcher.players.every(p => p.hand === undefined && p.development === undefined)).toBe(true);
    expect(watcher.legal.extensions).toEqual([]);
  });

  it('a finished game summarizes to its winner, its points and its rolls', () => {
    const { live, record } = recordGame(CASES[0]!, 5, 60_000);
    expect(live.phase).toBe('finished');
    const summary = summarizeGame(record);
    expect(summary.final).toEqual(live);
    expect(summary.points.at(-1)!.points).toEqual(Object.fromEntries(live.players.map(p => [p.id, p.victoryPoints])));
    expect(summary.points.length).toBeLessThanOrEqual(200);
    expect(Object.values(summary.dice).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(Object.keys(summary.dice).every(total => +total >= 2 && +total <= 12)).toBe(true);
    expect(summary.awards.every(entry => entry.turn <= summary.turns)).toBe(true);
  });

  it('fails loudly when a recorded draw does not fit', () => {
    const { record } = recordGame(CASES[0]!, 7, 300);
    const index = record.inputs.findIndex(input => input.kind === 'action' && input.action.type === 'roll');
    const tampered = structuredClone(record);
    (tampered.inputs[index] as { draws: number[] }).draws = [99, 99];
    expect(() => replayFinal(tampered)).toThrow(/Replay diverged/);
    (tampered.inputs[index] as { draws: number[] }).draws.push(0, 0, 0);
    expect(() => replayFinal(tampered)).toThrow(/Replay diverged/);
  });

  it('an input that throws is not recorded and leaves the game as it was', () => {
    const s = createGame(people(3), 'classic', 1);
    const recorder = new GameRecorder(s, seededRandom(1));
    expect(() => recorder.apply(s, { kind: 'action', actor: 'p1', action: { type: 'endTurn' }, now: 0 })).toThrow();
    expect(recorder.record.inputs).toEqual([]);
    expect(applyInput(s, { kind: 'restamp', now: 0 }, seededRandom(1)).players).toEqual(s.players);
  });

  it('a player view hides the record: no player can see draws or the deck', () => {
    const { live } = recordGame(CASES[0]!, 9, 200);
    const view = JSON.stringify(playerView(live, 'p0'));
    expect(view).not.toContain('"draws"');
    expect(view).not.toContain('"deck"');
  });
});
