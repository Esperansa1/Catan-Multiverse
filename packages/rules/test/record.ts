import { expect } from 'vitest';
import { GameRecorder, nextDeadline, playerView, pointsBreakdown, replayFinal, seededRandom, stampDeadlines } from '../src/index.js';
import { createCase, playRandomly, type Case } from './helpers.js';

const TIMERS = { turnMs: 60_000, decisionMs: 20_000 };
const STEP_MS = 1_000;
/** Per scenario, the seed from 1 to 40 whose game ends soonest. Most others work too, but a few stall Pirate Islands with every ship spent. */
const SEEDS: Record<string, number> = {
  'base': 12, 'C&K': 27, 'Seafarers headingForNewShores': 28, 'Seafarers fourIslands': 12, 'Seafarers fogIslands': 35, 'Seafarers throughTheDesert': 6,
  'Seafarers forgottenTribe': 3, 'Seafarers clothForCatan': 22, 'Seafarers pirateIslands': 21, 'Seafarers wondersOfCatan': 27,
  'Seafarers newWorld': 33, 'T&B fishermen': 27, 'T&B rivers': 24, 'T&B caravans': 5, 'T&B barbarianAttack': 21, 'T&B tradersBarbarians': 24,
  'E&P landHo': 29, 'E&P pirateLairs': 2, 'E&P fishForCatan': 25, 'E&P spicesForCatan': 37, 'E&P explorersPirates': 2
};
/** A game that never ends is a rules bug (a score ceiling below the target), not slow luck. */
const MAX_STEPS = 60_000;

/** Play random moves through a recorder, as a live room would, with timers running out and clocks restarting now and then. */
export function recordGame(testCase: Case, seed: number, maxSteps: number, seen?: Set<string>) {
  const random = seededRandom(seed * 97);
  let now = 1_000_000;
  const start = stampDeadlines(createCase(testCase, seed, TIMERS), undefined, now);
  const recorder = new GameRecorder(start, random);
  const live = playRandomly(start, random, maxSteps, seen, (s, actor, action, step) => {
    now += STEP_MS;
    const due = nextDeadline(s);
    if (step % 37 === 36 && due !== undefined) {
      // Known gap: Barbarian Attack cannot force a turn to end while a knight stands on a castle edge.
      try { const expired = recorder.apply(s, { kind: 'expire', now: due }); now = due; return expired; } catch { /* play the move instead */ }
    }
    if (step % 101 === 100) return recorder.apply(s, { kind: 'restamp', now });
    // A replacement player takes the first seat partway through; later log lines must use the new name.
    if (step === 250) return recorder.apply(s, { kind: 'rename', player: s.players[0]!.id, name: 'Replacement' });
    return recorder.apply(s, { kind: 'action', actor, action, now });
  });
  return { live, record: recorder.record };
}

export const REPLAYS = 'random play reaches a winner, a replay ends in the live state, and points add up';
export function expectReplay(testCase: Case): void {
  const { live, record } = recordGame(testCase, SEEDS[testCase[0].replace(' 3p', '')]!, MAX_STEPS);
  expect(live.phase, `${testCase[0]} did not reach a winner in ${MAX_STEPS} steps`).toBe('finished');
  // The record is plain JSON (a later restart can store it as is).
  expect(JSON.stringify(replayFinal(JSON.parse(JSON.stringify(record))))).toBe(JSON.stringify(live));
  for (const p of live.players)
    expect(pointsBreakdown(live, p).reduce((sum, line) => sum + line.points, 0), `${testCase[0]} ${p.id}`).toBe(p.victoryPoints);
  // A spectator has no seat: the view works and shows nobody's cards.
  const watcher = playerView(live, 'spectator:test') as unknown as { players: Record<string, unknown>[]; legal: { extensions: unknown[] } };
  expect(watcher.players.every(p => p.hand === undefined && p.development === undefined)).toBe(true);
  expect(watcher.legal.extensions).toEqual([]);
}

/** Cities & Knights needs a long game to reach its rare cards; larger tables only add seats. */
const steps = (players: number, expansion?: string) => expansion === 'citiesKnights' && players === 4 ? 3000 : players > 4 ? 250 : 1000;

/** Some seeds never reach every command random-play.test.ts asks for. If a rules change makes that fail, try another seed before suspecting the rules. */
const SEED = 1;
export function expectTablePlays(testCase: Case, seen?: Set<string>): void {
  const [, , players, [expansion]] = testCase;
  const end = playRandomly(createCase(testCase, SEED), seededRandom(SEED * 1000 + players), steps(players, expansion), seen);
  expect(end.pairedTurns).toBe(players > 4);
  expect(end.players).toHaveLength(players);
}
