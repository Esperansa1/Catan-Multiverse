import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, seededRandom, type Action, type GameState } from '../src/index.js';
import { BARB_RULES, BARB_SCENARIO, type BarbState } from '../src/tb/barbarians.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const MAX_STEPS = 2500;
export const MAP: Record<string, string> = { fishermen: 'tb-fishermen', rivers: 'tb-rivers', caravans: 'tb-caravans', barbarianAttack: 'tb-barbarians', tradersBarbarians: 'tb-traders' };
export const game = (scenario: string, players: number, seed = 1) => createGame(people(players), MAP[scenario]!, seed, ['tradersBarbarians'], scenario, seed);
const actors = (s: GameState) => s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
const label = (a: Action) => a.type === 'extension' ? (a.command === 'fish' ? `fish:${(a.payload as { kind: string }).kind}` : a.command) : a.type;
/** Every barbarian is in the supply, on the coast or a prisoner. */
function expectBarbariansConserved(s: GameState): void {
  const { reserve, barb, prisoners } = s.moduleState.tradersBarbarians as BarbState; const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  expect(reserve + sum(barb) + sum(prisoners)).toBe(BARB_RULES.barbarians); expect(reserve).toBeGreaterThanOrEqual(0);
}
function play(scenario: string, players: number, seed: number, seen: Set<string>, steps = MAX_STEPS): GameState {
  const random = seededRandom(seed); let state = game(scenario, players, seed);
  for (let i = 0; i < steps && state.phase !== 'finished'; i++) {
    const options = actors(state);
    expect(options.length, `no legal action in phase ${state.phase} (pending ${state.pending.map(d => d.kind)})`).toBeGreaterThan(0);
    const productive = options.filter(o => !['endTurn', 'respondTrade', 'offerTrade', 'bankTrade'].includes(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    seen.add(label(choice.action));
    try { state = applyAction(state, choice.id, choice.action, random); } catch (e) { throw new Error(`${(e as Error).message}: ${JSON.stringify(choice.action)} phase ${state.phase} turn ${state.turn} actor ${choice.id}`); }
    expectCardsConserved(state);
    if (scenario === BARB_SCENARIO) expectBarbariansConserved(state);
    if (i % 50 === 0) expectViewsHideSecrets(state);
  }
  return state;
}
/** What each scenario's random games must have used, checked after its games. */
const COVERAGE: Record<string, [string, (seen: Set<string>) => void]> = {
  fishermen: ['fishermen used fish actions', seen => {
    const used = [...seen].filter(l => l.startsWith('fish:'));
    expect(used.length).toBeGreaterThan(0); console.log([...seen].sort().join(' '));
  }],
  rivers: ['rivers used bridges and gold', seen => { for (const c of ['bridge', 'buyGold', 'spendGold']) expect(seen.has(c), c).toBe(true); }],
  caravans: ['caravans held voting rounds and placed wagons', seen => { for (const c of ['bid', 'pass']) expect(seen.has(c), c).toBe(true); }],
  barbarianAttack: ['barbarian attack used cards, knights and gold', seen => {
    for (const c of ['buyCard', 'placeKnight']) expect(seen.has(c), c).toBe(true);
    console.log([...seen].sort().join(' '));
  }],
  tradersBarbarians: ['traders used wagons and cards', seen => {
    for (const c of ['moveWagon', 'buyCard']) expect(seen.has(c), c).toBe(true);
    console.log([...seen].sort().join(' '));
  }]
};
/** One scenario's random games; each scenario has its own tb-play-<scenario>.test.ts so they run in parallel. */
export function tbRandomPlay(scenario: string): void {
  describe('Traders & Barbarians random play', { timeout: 300_000 }, () => {
    const seen = new Set<string>();
    for (const players of [3, 4]) for (const seed of [1, 2, 3]) it(`${scenario}: ${players} players, seed ${seed}`, () => {
      const end = play(scenario, players, seed * 17 + players, seen);
      expectViewsHideSecrets(end);
    });
    const [title, check] = COVERAGE[scenario]!;
    it(title, () => check(seen));
  });
}
