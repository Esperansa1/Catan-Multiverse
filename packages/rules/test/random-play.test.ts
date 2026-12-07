import { describe, expect, it } from 'vitest';
import { GAME_RULES, applyAction, createGame, legalActions, pick, seededRandom, type Action, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const GAMES = [
  { seed: 1, players: 3, map: 'beginner' }, { seed: 2, players: 4, map: 'amberCoast' }, { seed: 3, players: 3, map: 'random' },
  { seed: 4, players: 4, map: 'greenValley' }, { seed: 5, players: 3, map: 'westernReach' }, { seed: 6, players: 4, map: 'random' },
  { seed: 7, players: 5, map: 'grandIsland' }, { seed: 8, players: 6, map: 'grandRandom' }
];
const MAX_STEPS = 700;
const VIEW_CHECK_EVERY = 25;

/** Everyone who has something to do right now: the player on turn, players owing a decision, and trade responders. */
function actors(s: GameState): { id: string; action: Action }[] {
  return s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
}
function assertRules(s: GameState): void {
  expectCardsConserved(s);
  for (const p of s.players) {
    expect(p.settlements.length).toBeLessThanOrEqual(GAME_RULES.maxSettlements);
    expect(p.cities.length).toBeLessThanOrEqual(GAME_RULES.maxCities);
    expect(p.roads.length).toBeLessThanOrEqual(GAME_RULES.maxRoads);
    expect(new Set([...p.settlements, ...p.cities]).size).toBe(p.settlements.length + p.cities.length);
  }
  const used = s.players.flatMap(p => [...p.settlements, ...p.cities]);
  expect(new Set(used).size).toBe(used.length);
  const roads = s.players.flatMap(p => p.roads);
  expect(new Set(roads).size).toBe(roads.length);
}

describe('random play through legalActions', { timeout: 120_000 }, () => {
  it.each(GAMES)('seed $seed with $players players on $map stays consistent', ({ seed, players, map }) => {
    const random = seededRandom(seed);
    let state = createGame(people(players), map, seed, [], 'base', seed);
    let played = 0;
    for (; played < MAX_STEPS && state.phase !== 'finished'; played++) {
      const options = actors(state);
      expect(options.length, `no legal action in phase ${state.phase}`).toBeGreaterThan(0);
      // Prefer progress over idling so games reach builds, robbers and discards.
      const productive = options.filter(o => o.action.type !== 'endTurn' && o.action.type !== 'respondTrade' && o.action.type !== 'offerTrade');
      const choice = pick(productive.length && random.int(4) ? productive : options, random);
      state = applyAction(state, choice.id, choice.action, random);
      assertRules(state);
      if (played % VIEW_CHECK_EVERY === 0) expectViewsHideSecrets(state);
    }
    expectViewsHideSecrets(state);
    expect(played).toBeGreaterThan(50);
  });

  it('covers robber rolls, discards and development cards across the seeded games', () => {
    const seen = new Set<string>();
    for (const { seed, players, map } of GAMES) {
      const random = seededRandom(seed * 7);
      let state = createGame(people(players), map, seed, [], 'base', seed);
      let boosted = false;
      for (let i = 0; i < MAX_STEPS && state.phase !== 'finished'; i++) {
        if (!boosted && state.phase === 'roll') {
          // Hoarded hands make a seven force discards.
          boosted = true;
          for (const p of state.players) for (const card of ['brick', 'lumber', 'wool', 'grain', 'ore'])
            for (let k = 0; k < (card === 'ore' ? 1 : 2); k++) { state.bank[card]!--; p.hand[card] = (p.hand[card] ?? 0) + 1; }
        }
        const options = actors(state);
        const choice = pick(options.filter(o => o.action.type !== 'endTurn').length && random.int(4) ? options.filter(o => o.action.type !== 'endTurn') : options, random);
        seen.add(choice.action.type);
        state = applyAction(state, choice.id, choice.action, random);
      }
    }
    for (const type of ['roll', 'placeSettlement', 'placeRoad', 'discard', 'moveRobber', 'buyDevelopment', 'bankTrade'] as const) expect(seen.has(type), type).toBe(true);
  });
});
