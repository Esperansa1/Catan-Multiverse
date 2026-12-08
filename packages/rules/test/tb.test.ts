import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, playerView, roadLength, seededRandom, FISH_RULES, RIVER_RULES, CARAVAN_RULES, type Action, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const MAX_STEPS = 2500;
const MAP: Record<string, string> = { fishermen: 'tb-fishermen', rivers: 'tb-rivers', caravans: 'tb-caravans' };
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
  it('rivers used bridges and gold', () => {
    for (const c of ['bridge', 'buyGold', 'spendGold']) expect(seen.rivers!.has(c), c).toBe(true);
  });
  it('caravans held voting rounds and placed wagons', () => {
    for (const c of ['bid', 'pass']) expect(seen.caravans!.has(c), c).toBe(true);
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

describe('Rivers of Catan', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  it('builds the map: 7 river hexes, 2 swamps, 17 numbers with the 2 on the 12, robber on a swamp', () => {
    const s = game('rivers', 3); const state = st(s); const hexes = Object.values(s.board.hexes);
    expect(hexes).toHaveLength(19); expect(state.swamps).toHaveLength(2); expect(state.swamps).toContain(s.board.robber);
    expect(hexes.filter(h => h.number !== null)).toHaveLength(17); expect(s.board.hexes[state.twoHex]!.number).toBe(12);
    expect(state.rivers.map((r: any) => r.hexes.length)).toEqual([4, 3]); expect(state.rivers.map((r: any) => r.sites.length)).toEqual([4, 3]);
    expect(s.targetScore).toBe(RIVER_RULES.target);
  });
  it('blocks roads on bridge sites and pays 1 gold for river settlements and roads', () => {
    const s = ready('rivers', 3, 7); const state = st(s);
    for (const p of s.players) for (const e of p.roads) expect(state.rivers.some((r: any) => r.sites.includes(e))).toBe(false);
    const total = Object.values(state.gold).reduce((a: number, b: any) => a + b, 0) as number;
    const touching = s.players.flatMap(p => [...p.settlements, ...p.cities]).filter(v => state.riverVertices.includes(v)).length
      + s.players.flatMap(p => p.roads).filter(e => state.riverEdges.includes(e)).length;
    expect(total).toBe(touching);
  });
  it('builds a bridge for 2 brick and 1 lumber, pays 3 gold, refuses a disconnected or filled site, and counts it for the longest route', () => {
    const s = ready('rivers', 3, 7); s.phase = 'action'; s.turn = 0; const state = st(s); const p = s.players[0]!;
    p.hand.brick = 4; p.hand.lumber = 4; s.bank.brick = 15; s.bank.lumber = 15;
    const target = state.rivers[0].sites[0] as string; p.settlements.push(s.board.edges[target]!.a);
    const after = applyAction(s, p.id, ext('bridge', { edge: target }));
    expect(st(after).bridges[target]).toBe(p.id); expect(st(after).gold[p.id]).toBe(state.gold[p.id] + 3);
    expect(after.players[0]!.hand.brick).toBe(2); expect(after.players[0]!.hand.lumber).toBe(3);
    expect(() => applyAction(after, p.id, ext('bridge', { edge: target }))).toThrow();
    expect(roadLength(after, after.players[0]!)).toBeGreaterThanOrEqual(1);
    const e = s.board.edges[target]!; const end = s.board.vertices[e.b]!;
    const next = legalActions({ ...after, phase: 'action', turn: 0 }, p.id).filter(a => a.type === 'placeRoad').some(a => end.edges.includes((a as { edge: string }).edge));
    expect(next).toBe(true); // a road may continue from the bridge's far end
    const far = state.rivers[1].sites[1]; const other = s.players[1]!; other.hand.brick = 4; other.hand.lumber = 4; s.turn = 1;
    expect(() => applyAction(s, other.id, ext('bridge', { edge: far }))).toThrow();
  });
  it('trades resources for gold at the bank rate and gold for resources twice a turn', () => {
    const s = ready('rivers', 3, 7); s.phase = 'action'; s.turn = 0; const p = s.players[0]!; p.hand.grain = 4; s.bank.grain -= 4; st(s).gold[p.id] = 5;
    const bought = applyAction(s, p.id, ext('buyGold', { give: 'grain' })); expect(st(bought).gold[p.id]).toBe(6); expect(bought.players[0]!.hand.grain).toBe(0);
    let t = bought; for (let i = 0; i < 2; i++) t = applyAction(t, p.id, ext('spendGold', { resource: 'ore' }));
    expect(st(t).gold[p.id]).toBe(2); expect(() => applyAction(t, p.id, ext('spendGold', { resource: 'ore' }))).toThrow();
    expectCardsConserved(t);
  });
  it('scores the wealthiest +1 (unique most gold) and the poorest -2, on top of buildings', () => {
    const s = ready('rivers', 3, 7); const state = st(s);
    state.gold = { p0: 5, p1: 2, p2: 0 }; const done = applyAction({ ...s, phase: 'action', turn: 0 }, 'p0', { type: 'endTurn' });
    const base = (id: string) => { const p = done.players.find(x => x.id === id)!; return p.settlements.length + 2 * p.cities.length; };
    expect(done.players[0]!.victoryPoints).toBe(base('p0') + 1); expect(done.players[1]!.victoryPoints).toBe(base('p1')); expect(done.players[2]!.victoryPoints).toBe(base('p2') - 2);
    state.gold = { p0: 3, p1: 3, p2: 3 }; const tie = applyAction({ ...s, phase: 'action', turn: 0 }, 'p0', { type: 'endTurn' });
    expect(tie.players[0]!.victoryPoints).toBe(base('p0') - 2);
  });
  it('pays on a 2 from the hex that carries the 12', () => {
    const s = ready('rivers', 3, 7); const state = st(s); const hex = s.board.hexes[state.twoHex]!; const p = s.players[0]!;
    const v = hex.vertices.find(x => !s.players.some(o => o.settlements.includes(x) || o.cities.includes(x)))!; p.settlements.push(v);
    const before = (p.hand[hex.terrain] ?? 0); const rolled = applyAction({ ...s, phase: 'roll', turn: 0 }, p.id, { type: 'roll', dice: [1, 1] });
    expect(rolled.players[0]!.hand[hex.terrain]).toBeGreaterThanOrEqual(before + 1);
  });
});

describe('Merchant Trains', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  /** Take a turn that builds a city, then end it, which opens the voting round. */
  function votingRound(seed = 7) {
    const s = ready('caravans', 3, seed); s.phase = 'action'; s.turn = 0; const p = s.players[0]!;
    p.hand.grain = 2; p.hand.ore = 3; s.bank.grain -= 2; s.bank.ore -= 3;
    let t = applyAction(s, p.id, { type: 'upgradeCity', vertex: p.settlements[0]! });
    t = applyAction(t, p.id, { type: 'endTurn' }); return t;
  }
  it('has a watering hole in the centre, no robber, 22 wagons and 3 start sites', () => {
    const s = game('caravans', 3); const state = st(s);
    expect(s.board.hexes[state.hole]!.terrain).toBe('desert'); expect(state.hole).toBe('h:0,0'); expect(state.starts).toHaveLength(3);
    expect(state.supply).toBe(CARAVAN_RULES.wagons); expect(s.board.robber).toBe(''); expect(s.targetScore).toBe(12);
  });
  it('collects a wagon for building and opens a voting round at the end of the turn, in turn order', () => {
    const t = votingRound(); const order = t.pending.filter(d => d.kind === 'tbBid').map(d => d.player);
    expect(order).toEqual(['p0', 'p1', 'p2']); expect(t.phase).toBe('roll');
    expect(() => applyAction(t, 'p1', { type: 'roll', dice: [3, 4] })).toThrow();
    const none = ready('caravans', 3, 7); none.phase = 'action'; none.turn = 0;
    expect(applyAction(none, 'p0', { type: 'endTurn' }).pending).toHaveLength(0);
  });
  it('places the wagon at the most-voted location, else with the biggest bidder, else with the active player', () => {
    const t = votingRound(); const [a, b] = st(t).starts as { edge: string }[];
    for (const id of ['p0', 'p1', 'p2']) { t.players.find(p => p.id === id)!.hand.wool = 3; t.bank.wool -= 3; }
    // p0 and p1 outvote p2 on the same place
    let x = applyAction(t, 'p0', ext('bid', { cards: { wool: 1 }, edge: a!.edge }));
    x = applyAction(x, 'p1', ext('bid', { cards: { wool: 1 }, edge: a!.edge })); x = applyAction(x, 'p2', ext('bid', { cards: { wool: 1 }, edge: b!.edge }));
    expect(st(x).wagons.map((w: any) => w.edge)).toEqual([a!.edge]); expect(x.pending).toHaveLength(0); expectCardsConserved(x);
    // a tie between places: the biggest bidder chooses
    let y = applyAction(t, 'p0', ext('bid', { cards: { wool: 1 }, edge: a!.edge }));
    y = applyAction(y, 'p1', ext('bid', { cards: { wool: 1 }, edge: a!.edge })); y = applyAction(y, 'p2', ext('bid', { cards: { wool: 2 }, edge: b!.edge }));
    expect(y.pending.map(d => d.kind + d.player)).toEqual(['tbWagonp2']);
    expect(() => applyAction(y, 'p0', ext('placeWagon', { edge: a!.edge }))).toThrow();
    expect(st(applyAction(y, 'p2', ext('placeWagon', { edge: a!.edge }))).wagons).toHaveLength(1);
    // nobody bids: the player who ended the turn chooses
    let z = t; for (const id of ['p0', 'p1', 'p2']) z = applyAction(z, id, ext('pass', {}));
    expect(z.pending.map(d => d.player)).toEqual(['p0']);
  });
  it('extends a train nose to tail without branching and scores a building between two wagons', () => {
    const s = ready('caravans', 3, 7); const state = st(s); const [a] = state.starts as { edge: string; from: string; to: string }[];
    state.wagons = [{ edge: a!.edge, from: a!.from, to: a!.to }]; state.heads = [a!.to];
    const sites = (x: GameState) => (legalActions(Object.assign(structuredClone(x), { pending: [{ id: 99, kind: 'tbWagon', player: 'p0' }] }), 'p0')).filter(m => m.type === 'extension' && m.command === 'placeWagon').map(m => (m.payload as any).edge) as string[];
    const open = sites(s);
    for (const edge of open) expect(edge === state.starts[1].edge || edge === state.starts[2].edge || s.board.vertices[a!.to]!.edges.includes(edge)).toBe(true);
    expect(open).not.toContain(a!.edge);
    const next = open.find(e => s.board.vertices[a!.to]!.edges.includes(e))!; const e = s.board.edges[next]!;
    const w2 = { edge: next, from: a!.to, to: e.a === a!.to ? e.b : e.a };
    state.wagons.push(w2); state.heads = [w2.to];
    const p = s.players[0]!; p.settlements.push(a!.to); const before = applyAction({ ...s, phase: 'action', turn: 0 }, 'p0', { type: 'endTurn' });
    expect(before.players[0]!.victoryPoints).toBeGreaterThanOrEqual(1 + 1);
  });
  it('counts a wagon on a road as one more road for the longest route', () => {
    const s = ready('caravans', 3, 7); const p = s.players[0]!; const edge = p.roads[0]!; const base = roadLength(s, p);
    const e = s.board.edges[edge]!; st(s).wagons = [{ edge, from: e.a, to: e.b }];
    expect(roadLength(s, p)).toBe(base + 1);
  });
});
