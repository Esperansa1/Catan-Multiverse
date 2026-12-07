import { describe, expect, it } from 'vitest';
import { SEAFARERS_SCENARIOS, applyAction, createGame, legalActions, pick, playerView, roadLength, seaState, seededRandom, type Action, type GameState, type Terrain } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

/** Hex and disc counts and ports from the component table next to each rulebook map. [gold, hills, forests, pastures, fields, mountains, deserts] */
const TABLES: Record<string, { terrain: number[]; numbers: Record<number, number>; ports: [number, number]; fog?: number }> = {
  'headingForNewShores:3': { terrain: [2, 4, 3, 5, 4, 4, 0], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 8: 3, 9: 2, 10: 3, 11: 2, 12: 1 }, ports: [5, 3] },
  'headingForNewShores:4': { terrain: [2, 5, 5, 5, 5, 5, 1], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] },
  'fourIslands:3': { terrain: [0, 4, 4, 4, 4, 4, 0], numbers: { 2: 1, 3: 2, 4: 2, 5: 3, 6: 2, 8: 2, 9: 3, 10: 2, 11: 2, 12: 1 }, ports: [5, 4] },
  'fourIslands:4': { terrain: [0, 4, 5, 5, 5, 4, 0], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] },
  'fogIslands:3': { terrain: [0, 2, 4, 4, 2, 2, 0], numbers: { 3: 1, 4: 1, 5: 2, 6: 2, 8: 2, 9: 2, 10: 1, 11: 2, 12: 1 }, ports: [5, 3], fog: 12 },
  'fogIslands:4': { terrain: [0, 3, 4, 4, 3, 3, 0], numbers: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 1, 12: 1 }, ports: [5, 4], fog: 12 },
  'throughTheDesert:3': { terrain: [2, 3, 5, 4, 4, 4, 3], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 2, 11: 1, 12: 1 }, ports: [5, 3] },
  'throughTheDesert:4': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 }, ports: [5, 4] },
  'forgottenTribe': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1 }, ports: [0, 0] },
  'clothForCatan': { terrain: [2, 3, 4, 4, 5, 4, 2], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 }, ports: [5, 4] },
  'pirateIslands': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 2, 12: 1 }, ports: [5, 3] },
  'wondersOfCatan': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] }
};
const ORDER: Terrain[] = ['gold', 'brick', 'lumber', 'wool', 'grain', 'ore', 'desert'];
const mapOf = (scenario: string) => `seafarers-${scenario}`;
const game = (scenario: string, players: number, seed = 1) => createGame(people(players), mapOf(scenario), seed, ['seafarers'], scenario, seed);

describe('Seafarers maps match the rulebook tables', () => {
  for (const [key, table] of Object.entries(TABLES)) {
    const [scenario, count] = key.split(':') as [string, string | undefined];
    for (const players of count ? [Number(count)] : [3, 4]) it(`${scenario} for ${players} players`, () => {
      const s = game(scenario, players);
      const hexes = Object.values(s.board.hexes);
      expect(ORDER.map(t => hexes.filter(h => h.terrain === t).length)).toEqual(table.terrain);
      expect(hexes.filter(h => h.terrain === 'fog').length).toBe(table.fog ?? 0);
      const numbers: Record<number, number> = {};
      for (const h of hexes) if (h.number) numbers[h.number] = (numbers[h.number] ?? 0) + 1;
      // Village discs (Cloth for Catan) are counted in the book's table too.
      for (const v of seaState(s).info.villages) numbers[v.number] = (numbers[v.number] ?? 0) + 1;
      expect(numbers).toEqual(table.numbers);
      const ports = Object.values(s.board.vertices).filter(v => v.port);
      const tokens = seaState(s).tokens.filter(t => t.kind === 'port');
      const any = (ports.filter(v => v.port === 'any').length) / 2 + tokens.filter(t => t.port === 'any').length;
      const special = (ports.filter(v => v.port !== 'any').length) / 2 + tokens.filter(t => t.port !== 'any').length;
      expect([special, any]).toEqual(scenario === 'forgottenTribe' ? [5, 1] : table.ports);
    });
  }
  it('registers every scenario with maps for 3 and 4 players', () => {
    for (const scenario of SEAFARERS_SCENARIOS) for (const players of [3, 4]) expect(() => game(scenario, players)).not.toThrow();
  });
});

const MAX_STEPS = 500;
function actors(s: GameState): { id: string; action: Action }[] {
  return s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
}
function assertShips(s: GameState): void {
  expectCardsConserved(s);
  const all = s.players.flatMap(p => p.pieces.ships ?? []);
  expect(new Set(all).size).toBe(all.length);
  for (const p of s.players) {
    expect((p.pieces.ships ?? []).length).toBeLessThanOrEqual(15);
    for (const e of p.pieces.ships ?? []) { expect(s.players.some(x => x.roads.includes(e))).toBe(false); expect(s.board.edges[e]!.hexes.some(h => s.board.hexes[h]!.terrain === 'sea')).toBe(true); }
  }
}
function play(scenario: string, players: number, seed: number, seen: Set<string>): GameState {
  const random = seededRandom(seed);
  let state = game(scenario, players, seed);
  for (let i = 0; i < MAX_STEPS && state.phase !== 'finished'; i++) {
    const options = actors(state);
    expect(options.length, `${scenario}: no legal action in phase ${state.phase} (pending ${state.pending.map(d => d.kind)})`).toBeGreaterThan(0);
    const productive = options.filter(o => o.action.type !== 'endTurn' && o.action.type !== 'respondTrade' && o.action.type !== 'offerTrade');
    const choice = pick(productive.length && random.int(4) ? productive : options, random);
    seen.add(choice.action.type === 'extension' ? choice.action.command : choice.action.type);
    state = applyAction(state, choice.id, choice.action, random);
    assertShips(state);
    if (i % 40 === 0) expectViewsHideSecrets(state);
  }
  return state;
}

describe('random play in every Seafarers scenario', { timeout: 300_000 }, () => {
  const seen = new Set<string>();
  for (const scenario of SEAFARERS_SCENARIOS) for (const players of [3, 4]) it(`${scenario} with ${players} players`, () => {
    const end = play(scenario, players, players * 13 + scenario.length, seen);
    expectViewsHideSecrets(end);
  });
  it('exercised ships, ship moves, the pirate and gold', () => {
    for (const command of ['buildShip', 'moveShip', 'movePirate', 'chooseGold']) expect(seen.has(command), command).toBe(true);
  });
});
void playerView; void roadLength;
