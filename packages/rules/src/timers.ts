import { handCards, type Hand } from './cards.js';
import { applyAction } from './actions.js';
import { hooksFor } from './base.js';
import { legalActions } from './legal.js';
import type { Action, GameState } from './model.js';
import { pick, type Random } from './random.js';
import { active } from './util.js';

const MAX_FORCED_STEPS = 80;
const sameStep = (a: GameState, b: GameState) => a.turn === b.turn && a.phase === b.phase && a.setupStep === b.setupStep;

/**
 * Give the current step and each new pending decision a deadline. A step that has not changed since
 * `previous` keeps its old deadline. With timers off, no deadlines are set.
 */
export function stampDeadlines(next: GameState, previous: GameState | undefined, now: number): GameState {
  // Only the deadlines change, so the rest is shared with `next`.
  const s = { ...next, pending: next.pending.map(d => ({ ...d })) };
  const { turnMs, decisionMs } = s.timers;
  if (!turnMs || s.phase === 'finished') s.deadline = undefined;
  else s.deadline = previous && sameStep(previous, s) && previous.deadline ? previous.deadline : now + turnMs;
  for (const d of s.pending) d.deadline ??= decisionMs ? now + decisionMs : undefined;
  return s;
}

/** The earliest deadline in a game, or undefined when nothing is timed. */
export function nextDeadline(s: GameState): number | undefined {
  const times = [s.deadline, ...s.pending.map(d => d.deadline)].filter((t): t is number => typeof t === 'number');
  return times.length ? Math.min(...times) : undefined;
}

/** Pick `count` cards from a hand at random, as a discard. */
function randomDiscard(hand: Hand, count: number, random: Random): Hand {
  const cards = handCards(hand);
  const chosen: Hand = {};
  for (let i = 0; i < count && cards.length; i++) {
    const id = cards.splice(random.int(cards.length), 1)[0]!;
    chosen[id] = (chosen[id] ?? 0) + 1;
  }
  return chosen;
}
/** Settle pending decisions: discards at random, anything a module owns by one of that module's legal commands. */
function forcePending(s: GameState, random: Random, only?: (playerId: string) => boolean): GameState {
  for (const d of s.pending.filter(d => !only || only(d.player))) {
    if (!s.pending.some(x => x.id === d.id)) continue;
    const owner = s.players.find(p => p.id === d.player)!;
    if (d.kind === 'discard') s = applyAction(s, d.player, { type: 'discard', cards: randomDiscard(owner.hand, d.count ?? 0, random) }, random);
    else {
      const options = legalActions(s, d.player).filter(a => a.type === 'extension');
      if (options.length) s = applyAction(s, d.player, pick(options, random), random);
    }
  }
  return s;
}

/**
 * Apply the smallest forced default for whatever has run out of time. An expired pending decision
 * is settled alone. An expired step plays on until the turn (or setup placement) is over: roll,
 * then required discards and robber move chosen at random, decline open offers, end the turn.
 */
export function resolveExpiry(state: GameState, now: number, random: Random): GameState {
  let s = state;
  if (s.phase === 'finished') return s;
  const lapsed = s.pending.filter(d => d.deadline !== undefined && d.deadline <= now);
  if (lapsed.length) return forcePending(s, random, id => lapsed.some(d => d.player === id));
  if (s.deadline === undefined || s.deadline > now) return s;
  const startTurn = s.turn, startSetup = s.setupStep;
  for (let i = 0; i < MAX_FORCED_STEPS && s.phase !== 'finished' && s.turn === startTurn && s.setupStep === startSetup; i++) {
    // Settling one decision may raise the next (a discard, then a steal), so look for a change, not for a shorter list.
    const before = s; s = forcePending(s, random); if (s !== before) continue;
    const actor = active(s).id;
    let action: Action;
    if (s.phase === 'roll') action = { type: 'roll' };
    else if (s.phase === 'robber' || s.phase === 'setupSettlement' || s.phase === 'setupRoad') {
      const all = legalActions(s, actor);
      const wanted = all.filter(a => a.type === (s.phase === 'robber' ? 'moveRobber' : s.phase === 'setupRoad' ? 'placeRoad' : 'placeSettlement'));
      // A module may replace the robber (pirate ship) or a setup road (starting ship) with its own command.
      action = pick(wanted.length ? wanted : all.filter(a => a.type === 'extension'), random);
    } else if (s.offers.some(o => o.from === actor)) action = { type: 'cancelTrade', offerId: s.offers.find(o => o.from === actor)!.id };
    else { const owed = hooksFor(s).owedActions(s); action = owed.length ? pick(owed, random) : { type: 'endTurn' }; }
    s = applyAction(s, actor, action, random);
  }
  return s;
}
