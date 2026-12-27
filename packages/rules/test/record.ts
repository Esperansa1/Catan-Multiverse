import { expect, it } from 'vitest';
import { GAME_RULES, GameRecorder, nextDeadline, playerView, pointsBreakdown, replayStates, seededRandom, stampDeadlines, type GameRecord, type GameState } from '../src/index.js';
import { createCase, playRandomly, type Case } from './helpers.js';

/** The state a recorded game ended in. */
export const replayFinal = (record: GameRecord): GameState => [...replayStates(record)].at(-1)!;

const TIMERS = { turnMs: 60_000, decisionMs: 20_000 };
const STEP_MS = 1_000;
/** Per scenario, a seed from 1 to 400 whose game ends soon, and uses its rarer commands and branches on the way. If a rules change leaves one unused, try another before suspecting the rules. Most others work too, but a few stall Pirate Islands with every ship spent. */
const SEEDS: Record<string, number> = {
  'base': 125, 'C&K': 14, 'Seafarers headingForNewShores': 324, 'Seafarers fourIslands': 12, 'Seafarers fogIslands': 398, 'Seafarers throughTheDesert': 240,
  'Seafarers forgottenTribe': 3, 'Seafarers clothForCatan': 22, 'Seafarers pirateIslands': 21, 'Seafarers wondersOfCatan': 261,
  'Seafarers newWorld': 295, 'T&B fishermen': 163, 'T&B rivers': 328, 'T&B caravans': 220, 'T&B barbarianAttack': 21, 'T&B tradersBarbarians': 161,
  'E&P landHo': 181, 'E&P pirateLairs': 358, 'E&P fishForCatan': 86, 'E&P spicesForCatan': 181, 'E&P explorersPirates': 126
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
    // It must always go through: in a live room a timer that throws leaves the table waiting.
    if (step % 37 === 36 && due !== undefined) { now = due; return recorder.apply(s, { kind: 'expire', now }); }
    if (step % 101 === 100) return recorder.apply(s, { kind: 'restamp', now });
    // A replacement player takes the first seat partway through; later log lines must use the new name.
    if (step === 250) return recorder.apply(s, { kind: 'rename', player: s.players[0]!.id, name: 'Replacement' });
    return recorder.apply(s, { kind: 'action', actor, action, now });
  });
  return { live, record: recorder.record };
}

/** What these games must have used at least once, so that the checks after every move mean something. */
const MUST_SEE: Record<string, string[]> = {
  base: ['roll', 'placeSettlement', 'placeRoad', 'discard', 'moveRobber', 'buyDevelopment', 'bankTrade'],
  citiesKnights: ['improve', 'buildWall', 'recruitKnight', 'activateKnight', 'promoteKnight', 'moveKnight'],
  seafarers: ['buildShip', 'moveShip', 'movePirate', 'chooseGold'],
  fishermen: ['fish'], rivers: ['bridge', 'buyGold', 'spendGold'], caravans: ['bid', 'pass'],
  barbarianAttack: ['buyCard', 'placeKnight'], tradersBarbarians: ['moveWagon', 'buyCard'],
  explorersPirates: ['move', 'settle', 'buildHarbor']
};
/** One test per case, played to its winner, and one per kind of game for the commands it used. */
export function testReplays(cases: Case[]): void {
  const seen = new Map<string, Set<string>>();
  for (const testCase of cases) {
    const [name, , , [expansion = 'base'], scenario] = testCase; const key = expansion === 'tradersBarbarians' ? scenario! : expansion;
    const used = seen.get(key) ?? new Set(); seen.set(key, used);
    it(`${name}: random play reaches a winner, a replay ends in the live state, and points add up`, () => expectReplay(testCase, used));
  }
  it.each([...seen])('%s games used the commands that matter', (key, used) => { expect(MUST_SEE[key]!.filter(command => !used.has(command))).toEqual([]); });
}
function expectReplay(testCase: Case, seen: Set<string>): void {
  const { live, record } = recordGame(testCase, SEEDS[testCase[0].replace(' 3p', '')]!, MAX_STEPS, seen);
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

/** Enough for a few rounds at the largest table, and for the first rounds at the others: they only add seats to what the replays play to the end. */
const stepsFor = (players: number) => players === GAME_RULES.maxPlayers ? 150 : 60;
const SEED = 1;
export function expectTablePlays(testCase: Case): void {
  const [, , players] = testCase;
  const end = playRandomly(createCase(testCase, SEED), seededRandom(SEED * 1000 + players), stepsFor(players));
  expect(end.pairedTurns).toBe(players > 4);
  expect(end.players).toHaveLength(players);
}
