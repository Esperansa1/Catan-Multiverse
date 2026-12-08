import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, playerView, seededRandom, FISH_RULES, type Action, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const MAX_STEPS = 2500;
const MAP: Record<string, string> = { fishermen: 'tb-fishermen' };
const game = (scenario: string, players: number, seed = 1) => createGame(people(players), MAP[scenario]!, seed, ['tradersBarbarians'], scenario, seed);
const actors = (s: GameState) => s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
const label = (a: Action) => a.type === 'extension' ? (a.command === 'fish' ? `fish:${(a.payload as { kind: string }).kind}` : a.command) : a.type;
const ext = (command: string, payload: unknown): Action => ({ type: 'extension', module: 'tradersBarbarians', command, payload });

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
    if (i % 50 === 0) expectViewsHideSecrets(state);
  }
  return state;
}
/** A game after setup, ready to roll. */
function ready(scenario: string, players = 3, seed = 5): GameState {
  const random = seededRandom(seed); let s = game(scenario, players, seed);
  while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
  return s;
}
const view = (s: GameState, id: string) => playerView(s, id).moduleState.tradersBarbarians as Record<string, any>;

describe('Traders & Barbarians random play', { timeout: 300_000 }, () => {
  const seen: Record<string, Set<string>> = {};
  for (const scenario of Object.keys(MAP)) for (const players of [3, 4]) for (const seed of [1, 2, 3]) it(`${scenario}: ${players} players, seed ${seed}`, () => {
    const end = play(scenario, players, seed * 17 + players, seen[scenario] ??= new Set());
    expectViewsHideSecrets(end);
  });
  it('fishermen used fish actions', () => {
    const used = [...seen.fishermen!].filter(l => l.startsWith('fish:'));
    expect(used.length).toBeGreaterThan(0); console.log([...seen.fishermen!].sort().join(' '));
  });
});

describe('Fishing on Catan', () => {
  it('starts with a lake, six grounds, the robber off the board and a hidden stack of 30 tokens', () => {
    const s = game('fishermen', 3); const st = view(s, 'p0');
    expect(st.grounds).toHaveLength(6); expect(s.board.robber).toBe(''); expect(s.targetScore).toBe(FISH_RULES.target);
    expect(st.stackCount).toBe(30); expect(st.stack).toBeUndefined();
    for (const g of st.grounds) expect(g.vertices.length).toBeGreaterThan(0);
  });
  it('gives 1 token to a settlement and 2 to a city on a producing lake or ground, and none while the robber sits on the lake', () => {
    const base = ready('fishermen'); const st0 = (base.moduleState.tradersBarbarians as any);
    const p = base.players[0]!; const lake = base.board.hexes[st0.lake]!;
    const roll = (s: GameState, total: number) => applyAction({ ...s, phase: 'roll', turn: 0 }, p.id, { type: 'roll', dice: [Math.min(6, total - 1), total - Math.min(6, total - 1)] });
    const total = FISH_RULES.lakeNumbers.find(n => n !== 7)!;
    const s1 = structuredClone(base); const v = lake.vertices.find(x => !s1.players.some(o => o.settlements.includes(x) || o.cities.includes(x)))!;
    s1.players[0]!.settlements.push(v); (s1.moduleState.tradersBarbarians as any).fish = Object.fromEntries(s1.players.map(o => [o.id, []]));
    const after = roll(s1, total); expect(view(after, p.id).fish.length).toBe(1);
    const s2 = structuredClone(s1); s2.players[0]!.settlements.splice(s2.players[0]!.settlements.indexOf(v), 1); s2.players[0]!.cities.push(v);
    expect(view(roll(s2, total), p.id).fish.length).toBe(2);
    const s3 = structuredClone(s1); s3.board.robber = st0.lake; expect(view(roll(s3, total), p.id).fish.length).toBe(0);
  });
  it('caps a player at 7 tokens and shows the boot, which adds 1 to the winning score', () => {
    const s = ready('fishermen'); const st = s.moduleState.tradersBarbarians as any; const p = s.players[0]!;
    st.fish[p.id] = [1, 1, 1, 1, 1, 1, 1]; st.stack = [3]; s.phase = 'roll'; s.turn = 0;
    const lakeV = s.board.hexes[st.lake]!.vertices[0]!; p.settlements.push(lakeV);
    const after = applyAction(s, p.id, { type: 'roll', dice: [1, st.lakeNumbers[0] - 1] });
    expect(view(after, p.id).fish).toHaveLength(7);
    const b = ready('fishermen'); (b.moduleState.tradersBarbarians as any).boot = b.players[0]!.id; b.players[0]!.victoryPoints = 10;
    b.phase = 'action'; b.turn = 0; const done = applyAction(b, b.players[0]!.id, { type: 'endTurn' }); expect(done.winner).toBeUndefined();
  });
  it('spends exactly enough fish, wastes the excess, and refuses an overpay with spare tokens', () => {
    const s = ready('fishermen'); const st = s.moduleState.tradersBarbarians as any; const id = s.players[0]!.id;
    s.phase = 'action'; s.turn = 0; st.fish[id] = [1, 3, 2]; s.board.robber = s.board.hexes[st.lake]!.id;
    const out = applyAction(s, id, ext('fish', { kind: 'removeRobber', tokens: [2] }));
    expect(out.board.robber).toBe(''); expect(view(out, id).fish.sort()).toEqual([1, 3]); expect((out.moduleState.tradersBarbarians as any).discard).toEqual([2]);
    expect(() => applyAction(s, id, ext('fish', { kind: 'removeRobber', tokens: [2, 1] }))).toThrow();
    const resource = applyAction(s, id, ext('fish', { kind: 'resource', tokens: [3, 1], resource: 'ore' }));
    expect(resource.players[0]!.hand.ore).toBe(s.players[0]!.hand.ore! + 1); expectCardsConserved(resource);
  });
  it('hides every other player\'s tokens', () => {
    const s = ready('fishermen'); Object.assign((s.moduleState.tradersBarbarians as any).fish, { p0: [3, 2], p1: [], p2: [] });
    expect(view(s, 'p0').fish).toEqual([3, 2]); expect(view(s, 'p1').fish).toEqual([]); expect(view(s, 'p1').fishCounts.p0).toBe(2);
    expectViewsHideSecrets(s);
  });
  it('lets the boot holder pass it only to a player with at least as many points', () => {
    const s = ready('fishermen'); const st = s.moduleState.tradersBarbarians as any; s.phase = 'action'; s.turn = 0; st.boot = 'p0';
    s.players[0]!.victoryPoints = 4; s.players[1]!.victoryPoints = 3; s.players[2]!.victoryPoints = 4;
    expect(() => applyAction(s, 'p0', ext('giveBoot', { to: 'p1' }))).toThrow();
    expect((applyAction(s, 'p0', ext('giveBoot', { to: 'p2' })).moduleState.tradersBarbarians as any).boot).toBe('p2');
  });
});
