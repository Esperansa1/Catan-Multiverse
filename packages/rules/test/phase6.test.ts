import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, seededRandom, type Action, type Expansion, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const actors = (s: GameState) => s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
function play(state: GameState, seed: number, steps: number, seen: Set<string>): GameState {
  const random = seededRandom(seed);
  for (let i = 0; i < steps && state.phase !== 'finished'; i++) {
    const options = actors(state);
    expect(options.length, `no legal action in phase ${state.phase}`).toBeGreaterThan(0);
    const productive = options.filter(o => !['endTurn', 'respondTrade', 'offerTrade', 'bankTrade'].includes(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    seen.add(choice.action.type === 'extension' ? (choice.action as Extract<Action, { type: 'extension' }>).command : choice.action.type);
    try { state = applyAction(state, choice.id, choice.action, random); } catch (e) { throw new Error(`${(e as Error).message}: ${JSON.stringify(choice.action)} phase ${state.phase} actor ${choice.id}`); }
    expectCardsConserved(state);
    if (i % 60 === 0) expectViewsHideSecrets(state);
  }
  return state;
}
const GAMES: { expansion: Expansion; scenario: string; map: string }[] = [
  { expansion: 'citiesKnights', scenario: 'citiesKnights', map: 'grandIsland' },
  { expansion: 'citiesKnights', scenario: 'citiesKnights', map: 'grandRandom' },
  ...['landHo', 'pirateLairs', 'fishForCatan', 'spicesForCatan', 'explorersPirates'].map(scenario => ({ expansion: 'explorersPirates' as Expansion, scenario, map: `ep-${scenario}` })),
  ...[['fishermen', 'tb-fishermen'], ['rivers', 'tb-rivers'], ['caravans', 'tb-caravans'], ['tradersBarbarians', 'tb-traders']].map(([scenario, map]) => ({ expansion: 'tradersBarbarians' as Expansion, scenario: scenario!, map: map! })),
  { expansion: 'seafarers', scenario: 'newWorld', map: 'seafarers-newWorld' }
];
describe('5–6 player expansion games', { timeout: 300_000 }, () => {
  for (const g of GAMES) for (const players of [5, 6]) it(`${g.expansion}/${g.scenario} on ${g.map}: ${players} players`, () => {
    const seen = new Set<string>();
    const end = play(createGame(people(players), g.map, 7, [g.expansion], g.scenario, 7), players * 31, 700, seen);
    expect(end.pairedTurns).toBe(true);
    expectViewsHideSecrets(end);
    expect(end.players.length).toBe(players);
  });
});
