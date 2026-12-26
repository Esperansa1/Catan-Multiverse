import { describe, expect, it } from 'vitest';
import { casesFor } from './helpers.js';
import { expectTablePlays } from './record.js';

/** What random games must have used at least once, so that the checks above mean something. */
const MUST_SEE: Record<string, string[]> = {
  base: ['roll', 'placeSettlement', 'placeRoad', 'discard', 'moveRobber', 'buyDevelopment', 'bankTrade'],
  citiesKnights: ['improve', 'buildWall', 'recruitKnight', 'activateKnight', 'promoteKnight', 'moveKnight'],
  seafarers: ['buildShip', 'moveShip', 'movePirate', 'chooseGold'],
  fishermen: ['fish'], rivers: ['bridge', 'buyGold', 'spendGold'], caravans: ['bid', 'pass'],
  barbarianAttack: ['buyCard', 'placeKnight'], tradersBarbarians: ['moveWagon', 'buyCard'],
  explorersPirates: ['move', 'settle', 'buildHarbor']
};
/** Three players are covered by the replay tests, which play every scenario to a winner, and larger tables by random-play-large.test.ts. */
describe('random play with four players', { timeout: 60_000 }, () => {
  const seen = new Map<string, Set<string>>();
  for (const testCase of casesFor(4)) it(testCase[0], () => {
    const [, , , [expansion = 'base'], scenario] = testCase;
    const key = expansion === 'tradersBarbarians' ? scenario! : expansion;
    expectTablePlays(testCase, seen.get(key) ?? seen.set(key, new Set()).get(key));
  });
  it.each(Object.entries(MUST_SEE))('%s games used the commands that matter', (key, commands) => {
    expect(commands.filter(command => !seen.get(key)!.has(command))).toEqual([]);
  });
});
