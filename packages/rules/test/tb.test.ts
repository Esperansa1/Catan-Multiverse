import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, parseAction, pick, playerView, pointsBreakdown, resolveExpiry, roadLength, seededRandom, stampDeadlines, FISH_RULES, RIVER_RULES, CARAVAN_RULES, BARB_RULES, TRADERS_RULES, type Action, type GameState } from '../src/index.js';
import { TRADERS_MAPS, expectCardsConserved, expectViewsHideSecrets, people, expectOffersAccepted } from './helpers.js';
const game = (scenario: string, players: number, seed = 1) => createGame(people(players), TRADERS_MAPS[scenario]!, seed, ['tradersBarbarians'], scenario, seed);

const ext = (command: string, payload: unknown): Action => ({ type: 'extension', module: 'tradersBarbarians', command, payload });
/** A game after setup, ready to roll. */
function ready(scenario: string, players = 3, seed = 5): GameState {
  const random = seededRandom(seed); let s = game(scenario, players, seed);
  while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
  return s;
}
const view = (s: GameState, id: string) => playerView(s, id).moduleState.tradersBarbarians as Record<string, any>;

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
    const [top] = s.deck; st.fish[id] = [3, 3, 1];
    const card = applyAction(s, id, ext('fish', { kind: 'development', tokens: [3, 3, 1] }));
    expect(card.players[0]!.newDevelopment).toEqual([top]); expect(card.deck).toEqual(s.deck.slice(1));
    const road = legalActions({ ...s, moduleState: { ...s.moduleState, tradersBarbarians: { ...st, fish: { ...st.fish, [id]: [3, 2] } } } }, id).filter(a => a.type === 'extension' && (a.payload as any).kind === 'road');
    expect(road).toHaveLength(1); st.fish[id] = [3, 2]; const paved = applyAction(s, id, road[0]!); expect(paved.freeRoads).toBe(1); expect(view(paved, id).fish).toEqual([]);
    st.fish[id] = [3, 3, 1]; expect(legalActions(s, id)).toContainEqual(ext('fish', { kind: 'development', tokens: [1, 3, 3] }));
    expectOffersAccepted(s); const poor = structuredClone(s); for (const o of poor.players) for (const c of Object.keys(o.hand)) { poor.bank[c]! += o.hand[c]!; o.hand[c] = 0; }
    expect(legalActions(poor, id).some(a => (a as any).payload?.kind === 'steal')).toBe(false); // nobody has a card to take
    s.deck = []; expect(legalActions(s, id).some(a => a.type === 'extension' && (a.payload as any).kind === 'development')).toBe(false);
    expect(() => applyAction(s, id, ext('fish', { kind: 'development', tokens: [3, 3, 1] }))).toThrow();
  });
  it('shuffles the spent tokens before they are drawn again', () => {
    const s = ready('fishermen'); const st = s.moduleState.tradersBarbarians as any; s.phase = 'roll'; s.turn = 0;
    const ground = st.grounds.find((g: any) => g.number > 4 && g.vertices.length > 1);
    for (const p of s.players) { p.settlements = []; p.cities = []; } s.players[0]!.cities = ground.vertices.slice(0, 2);
    st.fish = { p0: [], p1: [], p2: [] }; st.stack = []; st.discard = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3];
    const draws = Array.from({ length: 12 }, (_, seed) => {
      const random = seededRandom(seed + 1); const dice = [Math.min(6, ground.number - 1), Math.max(1, ground.number - 6)]; let i = 0;
      const after = applyAction(s, 'p0', { type: 'roll' }, { int: max => i < 2 ? dice[i++]! - 1 : random.int(max) });
      const { fish, stack, discard } = after.moduleState.tradersBarbarians as any;
      expect([...fish.p0, ...stack, ...discard].sort()).toEqual([...st.discard].sort()); return String(fish.p0);
    });
    expect(new Set(draws).size).toBeGreaterThan(3);
  });
  it('adds a Road Building card to a free road that was paid with fish', () => {
    const s = ready('fishermen'); s.phase = 'action'; s.turn = 0; (s.moduleState.tradersBarbarians as any).fish.p0 = [3, 2]; s.players[0]!.development = ['roadBuilding'];
    const road = applyAction(s, 'p0', ext('fish', { kind: 'road', tokens: [2, 3] })); expect(road.freeRoads).toBe(1);
    expect(applyAction(road, 'p0', { type: 'playDevelopment', card: 'roadBuilding' }).freeRoads).toBe(3);
  });
  it('hides every other player\'s tokens', () => {
    const s = ready('fishermen'); Object.assign((s.moduleState.tradersBarbarians as any).fish, { p0: [3, 2], p1: [], p2: [] });
    expect(view(s, 'p0').fish).toEqual([3, 2]); expect(view(s, 'p1').fish).toEqual([]); expect(view(s, 'p1').fishCounts.p0).toBe(2);
    expectViewsHideSecrets(s);
  });
  it('lets the boot holder pass it only to a player with at least as many points', () => {
    const s = ready('fishermen'); const st = s.moduleState.tradersBarbarians as any; s.phase = 'action'; s.turn = 0; st.boot = 'p0';
    s.players[0]!.victoryPoints = 4; s.players[1]!.victoryPoints = 3; s.players[2]!.victoryPoints = 4;
    expect(legalActions({ ...s, phase: 'action' }, 'p0').filter(a => a.type === 'extension' && a.command === 'giveBoot')).toEqual([ext('giveBoot', { to: 'p2' })]);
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

describe('Rivers of Catan: bridges and a short bank', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  it('lets a settlement stand at the far end of a bridge, but only of the player\'s own', () => {
    const s = ready('rivers', 3, 7); s.phase = 'action'; s.turn = 0; const site = s.board.edges[st(s).rivers[0].sites[0]]!;
    for (const p of s.players) { p.settlements = []; p.cities = []; p.roads = []; p.hand = { brick: 1, lumber: 1, wool: 1, grain: 1 }; }
    const place = (from: GameState) => applyAction(from, 'p0', { type: 'placeSettlement', vertex: site.b });
    expect(() => place(s)).toThrow('Illegal settlement location');
    st(s).bridges[site.id] = 'p1'; expect(() => place(s)).toThrow('Illegal settlement location');
    st(s).bridges[site.id] = 'p0'; expect(place(s).players[0]!.settlements).toEqual([site.b]);
  });
  it('pays nobody on a 2 when the bank cannot pay everyone, as on a 12', () => {
    const s = ready('rivers', 3, 7); s.phase = 'roll'; s.turn = 0; const hex = s.board.hexes[st(s).twoHex]!; s.board.robber = '';
    for (const p of s.players) { p.settlements = []; p.cities = []; p.hand = {}; }
    s.players[0]!.cities = [hex.vertices[0]!]; s.players[1]!.cities = [hex.vertices[2]!];
    const paid = (dice: number[], bank: number) => applyAction({ ...s, bank: { ...s.bank, [hex.terrain]: bank } }, 'p0', { type: 'roll', dice }).players.map(p => p.hand[hex.terrain] ?? 0);
    for (const dice of [[1, 1], [6, 6]]) { expect(paid(dice, 2)).toEqual([0, 0, 0]); expect(paid(dice, 4)).toEqual([2, 2, 0]); }
    s.players[1]!.cities = []; for (const dice of [[1, 1], [6, 6]]) expect(paid(dice, 1)).toEqual([1, 0, 0]); // one player alone gets what is left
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
    const sites = (x: GameState) => (legalActions(Object.assign(structuredClone(x), { pending: [{ id: 99, kind: 'tbWagon', player: 'p0' }] }), 'p0')).flatMap(m => m.type === 'extension' && m.command === 'placeWagon' ? [(m.payload as { edge: string }).edge] : []);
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

describe('Barbarian Attack', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  const hexAt = (s: GameState, n: number) => (st(s).coast as string[]).find(h => s.board.hexes[h]!.number === n)!;
  const turn = (s: GameState) => { const c = structuredClone(s); c.phase = 'action'; c.turn = 0; return c; };
  const edgesOf = (s: GameState, hex: string) => Object.values(s.board.edges).filter(e => e.hexes.includes(hex)).map(e => e.id);
  it('sets up the castle coast, 2 barbarians on the 2 and the 12, 26 cards, no robber and no base deck', () => {
    const s = game('barbarianAttack', 3); const state = st(s);
    expect(state.coast).toHaveLength(12); expect(state.barb[hexAt(s, 2)]).toBe(1); expect(state.barb[hexAt(s, 12)]).toBe(1); expect(state.reserve).toBe(34);
    expect(state.deck).toHaveLength(26); expect(s.deck).toHaveLength(0); expect(s.board.robber).toBe(''); expect(s.targetScore).toBe(12);
    expect(state.coast.map((h: string) => s.board.hexes[h]!.number)[0]).toBe(4);
    expect(playerView(s, 'p0').moduleState.tradersBarbarians).not.toHaveProperty('deck');
  });
  it('makes the second starting piece a city', () => { const s = ready('barbarianAttack', 3, 4); for (const p of s.players) { expect(p.cities).toHaveLength(1); expect(p.settlements).toHaveLength(1); } });
  it('lands up to three barbarians on different numbers after each building, conquering a hex at three', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const p = s.players[0]!; p.hand.grain = 2; p.hand.ore = 3; s.bank.grain -= 2; s.bank.ore -= 3;
    const before = st(s).reserve; const after = applyAction(s, p.id, { type: 'upgradeCity', vertex: p.settlements[0]! });
    expect(st(after).reserve).toBe(before - 3);
    const full = turn(s); const state = st(full); expect(st(after).conquered).toEqual([]);
    for (const hex of state.coast) state.barb[hex] = BARB_RULES.hexCapacity - 1;
    const hit = st(applyAction(full, p.id, { type: 'upgradeCity', vertex: p.settlements[0]! }));
    expect(hit.conquered).toHaveLength(3);
    for (const hex of hit.conquered) expect(hit.barb[hex]).toBe(BARB_RULES.hexCapacity);
  });
  it('stops a conquered hex from producing, blocks building on it and kills the points and port of a building that touches only conquered hexes', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const p = s.players[0]!;
    const hex = s.board.hexes[hexAt(s, 8)]!; const v = hex.vertices.find(x => s.board.vertices[x]!.hexes.length === 1 && !s.players.some(o => o.settlements.includes(x) || o.cities.includes(x)))!;
    p.settlements.push(v); state.conquered = [hex.id]; state.barb[hex.id] = 3;
    const after = applyAction(s, p.id, { type: 'endTurn' });
    const plain = (x: GameState) => x.players[0]!.settlements.length + 2 * x.players[0]!.cities.length;
    expect(after.players[0]!.victoryPoints).toBe(plain(after) - 1); // the conquered settlement scores nothing
    const city = structuredClone(s); city.players[0]!.settlements.pop(); city.players[0]!.cities.push(v);
    const lost = applyAction(city, p.id, { type: 'endTurn' }); expect(lost.players[0]!.victoryPoints).toBe(plain(lost) - 2);
    const roll = applyAction({ ...s, phase: 'roll' }, p.id, { type: 'roll', dice: [3, 3] }); expect(roll.dice).toEqual([3, 3]);
    for (const w of hex.vertices) expect(legalSettlementVerticesOf(s, p.id)).not.toContain(w);
  });
  it('buys and plays a card at once: knighthood on a castle edge, swift knight anywhere, capture and treason', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const p = s.players[0]!;
    for (const r of ['wool', 'grain', 'ore']) { p.hand[r] = (p.hand[r] ?? 0) + 5; s.bank[r] -= 5; }
    state.deck = ['knighthood', 'swift', 'capture', 'treason']; state.discard = [];
    let t = applyAction(s, p.id, ext('buyCard', {})); expect(t.pending[0]!.kind).toBe('tbPlace');
    const castle = edgesOf(t, state.castle); expect(() => applyAction(t, p.id, ext('placeKnight', { edge: Object.keys(t.board.edges).find(e => !castle.includes(e))! }))).toThrow();
    t = applyAction(t, p.id, ext('placeKnight', { edge: castle[0] })); expect(st(t).knights[castle[0]!]).toBe(p.id);
    expect(() => applyAction(t, p.id, { type: 'endTurn' })).toThrow(); // a knight stands on the castle
    t = applyAction(t, p.id, ext('buyCard', {})); const other = Object.keys(t.board.edges).find(e => !castle.includes(e) && !st(t).knights[e])!;
    t = applyAction(t, p.id, ext('placeKnight', { edge: other }));
    t = applyAction(t, p.id, ext('buyCard', {})); const hex = hexAt(t, 2); t = applyAction(t, p.id, ext('capture', { hex }));
    expect(st(t).barb[hex]).toBe(0); expect(st(t).prisoners[p.id]).toBe(1);
    const gold = st(t).gold[p.id]; t = applyAction(t, p.id, ext('buyCard', {})); expect(st(t).gold[p.id]).toBe(gold + 2);
    const m = legalActions(t, p.id).filter(a => a.type === 'extension' && a.command === 'moveBarbarian');
    expect(m.length).toBeGreaterThan(0); expectCardsConserved(t);
  });
  it('reshuffles used cards, does nothing for Knighthood once every knight is out, skips a Capture with no barbarian ashore, and brings Treason barbarians from the supply', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const p = s.players[0]!;
    for (const r of ['wool', 'grain', 'ore']) { p.hand[r] = (p.hand[r] ?? 0) + 2; s.bank[r]! -= 2; }
    for (const e of Object.keys(s.board.edges).slice(0, BARB_RULES.knightsEach)) state.knights[e] = p.id;
    for (const hex of state.coast) state.barb[hex] = 0;
    state.deck = []; state.discard = ['knighthood'];
    let t = applyAction(s, p.id, ext('buyCard', {}), seededRandom(1)); expect(t.pending).toEqual([]); expect(st(t).discard).toEqual(['knighthood']);
    const none = structuredClone(t); Object.assign(st(none), { deck: ['treason'], reserve: 0 }); expect(applyAction(none, p.id, ext('buyCard', {})).pending).toEqual([]); // no barbarian anywhere to move
    st(t).deck = ['capture', 'treason']; t = applyAction(t, p.id, ext('buyCard', {}));
    const from = legalActions(t, p.id).filter(a => a.type === 'extension' && a.command === 'moveBarbarian'); expect(new Set(from.map(a => (a as any).payload.from))).toEqual(new Set(['supply']));
    t = applyAction(t, p.id, from[0]!); expect(st(t).barb[(from[0] as any).payload.to]).toBe(1);
  });
  it('takes a barbarian from the supply only when the treason card moves one from there', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const [two, twelve, six, nine] = [hexAt(s, 2), hexAt(s, 12), hexAt(s, 6), hexAt(s, 9)];
    const owe = (x: GameState) => { x.pending = [{ id: x.nextPendingId++, kind: 'tbTreason', player: 'p0', data: { used: [], moved: 0 } }]; return x; };
    const moved = applyAction(owe(structuredClone(s)), 'p0', ext('moveBarbarian', { from: two, to: six }));
    expect(st(moved).barb).toMatchObject({ [two]: 0, [six]: 1 }); expect(st(moved).reserve).toBe(state.reserve);
    const second = applyAction(moved, 'p0', ext('moveBarbarian', { from: twelve, to: nine }));
    expect(st(second).barb).toMatchObject({ [twelve]: 0, [six]: 1, [nine]: 1 }); expect(st(second).reserve).toBe(state.reserve); expect(second.pending).toHaveLength(0);
    const empty = owe(structuredClone(s)); st(empty).barb = {}; st(empty).reserve = 36;
    const landed = applyAction(empty, 'p0', ext('moveBarbarian', { from: 'supply', to: six }));
    expect(st(landed).barb[six]).toBe(1); expect(st(landed).reserve).toBe(35);
  });
  it('treason uses two different sources and two other hexes, filling up from the supply when the coast has too few', () => {
    const moves = (s: GameState) => legalActions(s, 'p0').filter(a => a.type === 'extension' && a.command === 'moveBarbarian').map(a => (a as any).payload as { from: string; to: string });
    const bought = (on: number[]) => {
      const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const p = s.players[0]!;
      for (const r of ['wool', 'grain', 'ore']) { p.hand[r] = (p.hand[r] ?? 0) + 1; s.bank[r] -= 1; }
      for (const h of state.coast) state.barb[h] = 0;
      for (const n of on) state.barb[hexAt(s, n)] = 1;
      state.reserve = 36 - on.length; state.deck = ['treason']; state.discard = [];
      return applyAction(s, p.id, ext('buyCard', {}));
    };
    const second = (s: GameState, first: { from: string; to: string }) => applyAction(s, 'p0', ext('moveBarbarian', first));

    const three = bought([2, 12, 4]); const [two, twelve, four, nine] = [2, 12, 4, 9].map(n => hexAt(three, n)) as [string, string, string, string];
    const t = second(three, { from: two, to: four }); expect([...new Set(moves(t).map(m => m.from))]).toEqual([twelve]);
    for (const m of moves(t)) expect([two, four]).not.toContain(m.to);
    expect(() => applyAction(t, 'p0', ext('moveBarbarian', { from: four, to: nine }))).toThrow(); // the barbarian just placed
    expect(() => applyAction(t, 'p0', ext('moveBarbarian', { from: twelve, to: four }))).toThrow(); // the same landing hex

    const pair = bought([2, 12]); for (const m of moves(pair)) expect([two, twelve]).not.toContain(m.to); // both must move
    expect(moves(second(pair, { from: two, to: nine })).every(m => m.from === twelve)).toBe(true);

    const one = second(bought([2]), { from: two, to: nine }); expect(moves(one).length).toBeGreaterThan(0); expect(moves(one).every(m => m.from === 'supply')).toBe(true);
    const none = second(bought([]), { from: 'supply', to: nine }); expect(moves(none).length).toBeGreaterThan(0); expect(moves(none).every(m => m.from === 'supply' && m.to !== nine)).toBe(true);
    const end = applyAction(none, 'p0', ext('moveBarbarian', { from: 'supply', to: two }));
    expect([st(end).barb[nine], st(end).barb[two], st(end).reserve]).toEqual([1, 1, 34]); expect(end.pending).toHaveLength(0);
  });
  it('lets a knight walk 3 edges, 5 with a wheat, never end on the castle or on another knight, once a turn', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const p = s.players[0]!; const from = Object.keys(s.board.edges).find(e => !edgesOf(s, state.castle).includes(e) && s.board.edges[e]!.hexes.length === 2)!;
    state.knights[from] = p.id; p.hand.grain = 1; s.bank.grain -= 1;
    const moves = legalActions(s, p.id).flatMap(a => a.type === 'extension' && a.command === 'moveKnight' ? [a.payload as any] : []);
    expect(moves.some(m => m.wheat)).toBe(true); expect(moves.some(m => !m.wheat)).toBe(true);
    for (const m of moves) { expect(edgesOf(s, state.castle)).not.toContain(m.to); expect(m.to).not.toBe(from); }
    const far = moves.find(m => m.wheat)!; const t = applyAction(s, p.id, ext('moveKnight', far));
    expect(st(t).knights[far.to]).toBe(p.id); expect(t.players[0]!.hand.grain).toBe(0);
    expect(legalActions(t, p.id).some(a => a.type === 'extension' && a.command === 'moveKnight')).toBe(false);
    expect(() => applyAction(s, p.id, ext('moveKnight', { ...far, wheat: false }))).toThrow();
  });
  it('expels barbarians at the end of the turn: prisoners, 3 gold for a lost knight, two prisoners per point', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const hex = hexAt(s, 9); const p = s.players[0]!;
    const edges = edgesOf(s, hex); state.barb[hex] = 1; state.reserve -= 1; state.barb[hexAt(s, 2)] = 0; state.barb[hexAt(s, 12)] = 0;
    state.knights[edges[0]!] = p.id; state.knights[edges[1]!] = p.id;
    state.prisoners[p.id] = 1; state.reserve = 30;
    const after = applyAction(s, p.id, { type: 'endTurn' }); const e2 = st(after);
    expect(e2.barb[hex]).toBe(0); expect(e2.prisoners[p.id]).toBe(2);
    const lost = edges.slice(0, 2).filter(e => !e2.knights[e]).length; expect(e2.gold[p.id]).toBe(state.gold[p.id] + 3 * lost);
    expect(after.players[0]!.victoryPoints).toBe(s.players[0]!.victoryPoints + 1);
  });
  it('wins at the end of the turn with the prisoners it brings, but not in another player\'s turn', () => {
    const s = ready('barbarianAttack'); s.phase = 'action'; s.turn = 0; const st = s.moduleState.tradersBarbarians as any; const hex = st.coast[3];
    st.barb = { [hex]: 2 }; const edges = Object.values(s.board.edges).filter(e => e.hexes.includes(hex) && !e.hexes.includes(st.castle)).slice(0, 3);
    for (const e of edges) st.knights[e.id] = 'p0';
    s.targetScore = 4; // a settlement, a city and two prisoners
    const won = applyAction(s, 'p0', { type: 'endTurn' }, seededRandom(3));
    expect([won.phase, won.winner, won.turn, won.players[0]!.victoryPoints]).toEqual(['finished', 'p0', 0, 4]);
    s.turn = 1; const other = applyAction(s, 'p1', { type: 'endTurn' }, seededRandom(3)); // p0 is not on turn, nor next
    expect([other.phase, other.winner, other.turn, other.players[0]!.victoryPoints]).toEqual(['roll', undefined, 2, 4]);
  });
  it('hands out prisoners among several involved players, giving 3 gold to whoever misses out', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const hex = hexAt(s, 9); const edges = edgesOf(s, hex);
    for (const k of ['2', '12']) state.barb[hexAt(s, Number(k))] = 0;
    state.barb[hex] = 1; state.knights[edges[0]!] = 'p0'; state.knights[edges[1]!] = 'p1'; state.knights[edges[2]!] = 'p2';
    const after = applyAction(s, 'p0', { type: 'endTurn' }); const e2 = st(after);
    const winners = ['p0', 'p1', 'p2'].filter(id => (e2.prisoners[id] ?? 0) === 1); expect(winners).toHaveLength(1);
    expect(['p0', 'p1', 'p2'].filter(id => !winners.includes(id)).every(id => e2.gold[id] >= 3 + 0)).toBe(true);
  });
  it('gives the prisoners left over to the player with the most knights, and gold to the loser of a tie', () => {
    const s = turn(ready('barbarianAttack', 3, 4)); const state = st(s); const hex = hexAt(s, 9); const edges = edgesOf(s, hex);
    for (const k of [2, 12]) state.barb[hexAt(s, k)] = 0;
    state.barb[hex] = 3; const post = (owners: string[]) => { const c = structuredClone(s); owners.forEach((id, i) => { st(c).knights[edges[i]!] = id; }); return st(applyAction(c, 'p0', { type: 'endTurn' })); };
    const lost = (after: any, owners: string[], id: string) => owners.filter((o, i) => o === id && !after.knights[edges[i]!]).length * BARB_RULES.lossGold;
    const clear = ['p0', 'p0', 'p0', 'p1'], most = post(clear);
    expect([most.prisoners.p0, most.prisoners.p1]).toEqual([2, 1]); expect(most.gold.p1).toBe(state.gold.p1 + lost(most, clear, 'p1'));
    const even = ['p0', 'p0', 'p1', 'p1'], tie = post(even), loser = tie.prisoners.p0 === 1 ? 'p0' : 'p1';
    expect([tie.prisoners.p0, tie.prisoners.p1].sort()).toEqual([1, 2]); expect(tie.gold[loser]).toBe(state.gold[loser] + BARB_RULES.tieGold + lost(tie, even, loser));
  });
  it('after a 7 and its discards, the roller steals from a player of their choice', () => {
    const s = ready('barbarianAttack', 3, 4); s.phase = 'roll'; s.turn = 0; for (const p of s.players) { p.hand = Object.fromEntries(Object.keys(p.hand).map(k => [k, 0])); p.hand.wool = 2; }
    s.bank.wool = 19 - 6 - 0; const t = applyAction(s, 'p0', { type: 'roll', dice: [3, 4] });
    expect(t.phase).toBe('action'); expect(t.pending.map(d => d.kind)).toEqual(['tbSteal']);
    const victims = legalActions(t, 'p0').filter(a => a.type === 'extension').map(a => (a.payload as any).victim); expect(victims.sort()).toEqual(['p1', 'p2']);
    for (const p of s.players.slice(1)) { s.bank.wool! += 2; p.hand.wool = 0; }
    expect(applyAction(s, 'p0', { type: 'roll', dice: [3, 4] }).pending).toEqual([]); // the roller's own cards do not count
    const done = applyAction(t, 'p0', ext('stealFrom', { victim: 'p1', stolen: 'wool' } as never)); expect(done.players[0]!.hand.wool).toBe(3); expect(done.pending).toHaveLength(0);
  });
});
import { legalSettlementVertices as legalSettlementVerticesOf } from '../src/index.js';

describe('Traders & Barbarians (combined)', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  const turn = (s: GameState) => { const c = structuredClone(s); c.phase = 'action'; c.turn = 0; return c; };
  it('sets up 3 commodity hexes, 3 barbarians, 5 gold each, wagons on the starting cities and a 13 point goal', () => {
    const s = game('tradersBarbarians', 3); const state = st(s);
    expect(state.commodityHexes).toHaveLength(3); expect(state.barbarians).toHaveLength(3); expect(s.targetScore).toBe(13);
    expect(Object.values(s.board.hexes).filter(h => h.terrain !== 'desert' && h.number !== null)).toHaveLength(16);
    expect(Object.values(s.board.hexes).some(h => h.number === 2 || h.number === 12)).toBe(false);
    for (const p of s.players) expect(state.gold[p.id]).toBe(TRADERS_RULES.startGold);
    const r = ready('tradersBarbarians', 3, 4); for (const p of r.players) expect(st(r).wagons[p.id].at).toBe(p.cities[0]);
    expect(playerView(s, 'p1').moduleState.tradersBarbarians).not.toHaveProperty('stacks');
  });
  it('rolls again on a 2 or 12', () => {
    const s = ready('tradersBarbarians', 3, 4); s.phase = 'roll'; s.turn = 0;
    for (let seed = 0; seed < 200; seed++) { const t = applyAction(structuredClone(s), 'p0', { type: 'roll' }, seededRandom(seed)); const n = t.dice!.reduce((a, b) => a + b, 0); expect([2, 12]).not.toContain(n); }
  });
  it('lets a 7 discard, then move a barbarian, stealing from the owner of a road it lands on', () => {
    const s = ready('tradersBarbarians', 3, 4); s.phase = 'roll'; s.turn = 0; const state = st(s);
    for (const p of s.players) { p.hand = Object.fromEntries(Object.keys(p.hand).map(k => [k, 0])); p.hand.wool = 1; }
    const road = s.players[1]!.roads[0]!; const t = applyAction(s, 'p0', { type: 'roll', dice: [3, 4] });
    expect(t.pending.map(d => d.kind)).toEqual(['tbMoveBarb']);
    const done = applyAction(t, 'p0', ext('moveBarbarian', { from: state.barbarians[0], to: road }));
    expect(st(done).barbarians).toContain(road); expect(done.players[0]!.hand.wool).toBe(2); expect(done.players[1]!.hand.wool).toBe(0); expect(done.pending).toHaveLength(0);
  });
  it('moves a wagon for 1 MP on own roads, 2 off roads, +2 over a barbarian, and pays 1 gold on a rival road', () => {
    const s = turn(ready('tradersBarbarians', 3, 4)); const state = st(s); const p = s.players[0]!; state.barbarians = [];
    const own = p.roads[0]!; const e = s.board.edges[own]!;
    state.wagons.p0.at = e.a; const mine = legalActions(s, 'p0').flatMap(a => a.type === 'extension' && a.command === 'moveWagon' ? [(a.payload as { to: string }).to] : []);
    expect(mine).toContain(e.b);
    const a1 = applyAction(s, 'p0', ext('moveWagon', { to: e.b })); expect(st(a1).turn.mp).toBe(3);
    const bare = Object.values(s.board.vertices[e.a]!.edges).map(id => s.board.edges[id]!).find(x => !s.players.some(o => o.roads.includes(x.id)) && isLandEdge(s, x.id))!;
    const a2 = applyAction(s, 'p0', ext('moveWagon', { to: bare.a === e.a ? bare.b : bare.a })); expect(st(a2).turn.mp).toBe(2);
    state.barbarians = [bare.id]; const a3 = applyAction(s, 'p0', ext('moveWagon', { to: bare.a === e.a ? bare.b : bare.a })); expect(st(a3).turn.mp).toBe(0);
    state.barbarians = []; const rival = s.players[1]!.roads[0]!; const re = s.board.edges[rival]!; state.wagons.p0.at = re.a; state.gold.p0 = 1; state.gold.p1 = 0;
    const a4 = applyAction(s, 'p0', ext('moveWagon', { to: re.b })); expect(st(a4).turn.mp).toBe(3); expect(st(a4).gold.p0).toBe(0); expect(st(a4).gold.p1).toBe(1);
    state.gold.p0 = 0; expect(() => applyAction(s, 'p0', ext('moveWagon', { to: re.b }))).toThrow();
  });
  it('delivers a wanted commodity at a plaza for VP and gold, then draws a new one, and ends the move', () => {
    const s = turn(ready('tradersBarbarians', 3, 4)); const state = st(s); const c = state.commodityHexes[0]; const hex = s.board.hexes[c.id]!;
    state.wagons.p0.at = hex.vertices[0]; state.wagons.p0.load = c.wants[0]; state.wagons.p0.level = 2;
    const t = applyAction(s, 'p0', ext('enterPlaza', { hex: c.id })); const w = st(t).wagons.p0;
    expect(w.delivered).toBe(1); expect(st(t).gold.p0).toBe(state.gold.p0 + 3); expect(c.gives).toContain(w.load); expect(t.players[0]!.victoryPoints).toBe(s.players[0]!.victoryPoints + 1);
    expect(legalActions(t, 'p0').some(a => a.type === 'extension' && ['moveWagon', 'enterPlaza'].includes((a as any).command))).toBe(false);
  });
  it('upgrades a wagon for 1 lumber, 1 wool and 1 ore, scores the full-upgrade point, and drives a barbarian off on a good die', () => {
    const s = turn(ready('tradersBarbarians', 3, 4)); const state = st(s); const p = s.players[0]!;
    for (const r of ['lumber', 'wool', 'ore']) { p.hand[r] = (p.hand[r] ?? 0) + 4; s.bank[r] -= 4; }
    let t = s; for (let i = 0; i < 4; i++) t = applyAction(t, 'p0', ext('upgradeWagon', {}));
    expect(st(t).wagons.p0.level).toBe(4); expect(t.players[0]!.victoryPoints).toBe(s.players[0]!.victoryPoints + 1); expect(() => applyAction(t, 'p0', ext('upgradeWagon', {}))).toThrow();
    const at = state.wagons.p0.at; const edge = s.board.vertices[at]!.edges[0]!; state.barbarians = [edge]; state.wagons.p0.level = 4;
    const target = Object.keys(s.board.edges).find(e => e !== edge && isLandEdge(s, e))!;
    const driven = [0, 1, 2, 3, 4, 5].map(seed => applyAction(structuredClone(s), 'p0', ext('driveOff', { from: edge, to: target }), seededRandom(seed)));
    expect(driven.some(x => st(x).barbarians[0] === target)).toBe(true); expect(driven.every(x => st(x).turn.tried.includes(edge))).toBe(true);
    expect(() => applyAction(driven[0]!, 'p0', ext('driveOff', { from: edge, to: target }))).toThrow();
  });
  it('shuffles the discarded cards into a new deck when the deck runs out', () => {
    const s = turn(ready('tradersBarbarians', 3, 4)); const p = s.players[0]!; st(s).deck = []; st(s).discard = ['victoryPoint', 'victoryPoint'];
    for (const r of ['wool', 'grain', 'ore']) { p.hand[r] = (p.hand[r] ?? 0) + 1; s.bank[r]!--; }
    const t = applyAction(s, 'p0', ext('buyCard', {}), seededRandom(1));
    expect(st(t).cards.p0).toEqual(['victoryPoint']); expect(st(t).deck).toEqual(['victoryPoint']); expect(st(t).discard).toEqual([]);
  });
  it('gives the 5–6 player board a terrain on every hex, and a number on every one but the three commodity hexes', () => {
    for (const players of [5, 6]) for (let seed = 1; seed <= 20; seed++) {
      const hexes = Object.values(game('tradersBarbarians', players, seed).board.hexes), land = hexes.filter(h => h.terrain !== 'desert');
      expect(hexes).toHaveLength(30); expect(land).toHaveLength(27); expect(hexes.every(h => h.terrain)).toBe(true);
      expect(land.every(h => Number.isInteger(h.number) && ![2, 7, 12].includes(h.number!))).toBe(true);
    }
  });
  it('takes its dice from the balanced deck when the house rule is on', () => {
    const s = createGame(people(3), 'tb-traders', 5, ['tradersBarbarians'], 'tradersBarbarians', 5, undefined, { balancedDice: true }); s.phase = 'roll';
    const rolled = applyAction(s, s.players[s.turn]!.id, { type: 'roll' }, seededRandom(1));
    expect(rolled.diceDeck!.length).toBeGreaterThan(20); expect(rolled.diceDeck!.length).toBeLessThan(36);
    s.diceDeck = [...Array<number>(9).fill(8), 0, 35]; // a 2 and a 12 come first and are rolled again
    expect(applyAction(s, s.players[s.turn]!.id, { type: 'roll' }, seededRandom(1)).dice).toEqual([2, 3]);
  });
  it('shows victory point cards to their owner only until the game ends, then in the final score', () => {
    const s = ready('tradersBarbarians'); s.phase = 'action'; s.turn = 0; const st = s.moduleState.tradersBarbarians as any;
    st.wagons.p0.delivered = 7; st.wagons.p1.delivered = 8; st.cards.p0 = ['victoryPoint', 'victoryPoint', 'victoryPoint']; s.players[0]!.hand.grain = 1;
    const shown = (from: GameState, viewer: string) => playerView(from, viewer).players.map(p => p.victoryPoints);
    const open = applyAction({ ...s, targetScore: 14 }, 'p0', ext('wagonWheat', {}));
    expect(shown(open, 'p0')).toEqual([13, 11, 3]); expect(shown(open, 'p1')).toEqual([10, 11, 3]); expect(open.winner).toBeUndefined();
    const won = applyAction(s, 'p0', ext('wagonWheat', {}));
    expect(won.winner).toBe('p0'); expect(shown(won, 'p1')).toEqual([13, 11, 3]);
    expect(pointsBreakdown(won, won.players[0]!)).toContainEqual({ label: 'Victory point cards', points: 3 });
  });
  it('keeps development cards hidden and counts hidden victory point cards toward the win', () => {
    const s = turn(ready('tradersBarbarians', 3, 4)); const state = st(s); state.cards.p0 = ['victoryPoint', 'victoryPoint', 'knight'];
    expect(view(s, 'p0').cards).toHaveLength(3); expect(view(s, 'p1').cards).toEqual([]);
    expect(view(s, 'p1').cardCounts.p0).toBe(3); expectViewsHideSecrets(s);
    const w = turn(s); st(w).wagons.p0.delivered = 11 - w.players[0]!.settlements.length - 2 * w.players[0]!.cities.length;
    st(w).cards.p0 = ['victoryPoint', 'knight']; w.players[0]!.hand.wool = 0; expect(applyAction(w, 'p0', ext('playCard', { card: 'knight' })).winner).toBeUndefined();
    st(w).cards.p0 = ['victoryPoint', 'victoryPoint', 'knight'];
    const end = applyAction(w, 'p0', ext('playCard', { card: 'knight' })); expect(end.winner).toBe('p0');
  });
});
const isLandEdge = (s: GameState, id: string) => s.board.edges[id]!.hexes.some(h => s.board.hexes[h]!.terrain !== 'sea');

describe('turn timers in Traders & Barbarians', () => {
  const st = (s: GameState) => s.moduleState.tradersBarbarians as any;
  const expire = (s: GameState, dice?: number[]) => { const random = seededRandom(1); let rolled = 0; const timed = stampDeadlines({ ...s, turn: 0, timers: { turnMs: 1000, decisionMs: 500 } }, undefined, 0);
    return resolveExpiry(timed, 1000, { int: max => dice && rolled < dice.length ? dice[rolled++]! - 1 : random.int(max) }); };
  it.each(['barbarianAttack', 'tradersBarbarians'])('%s: ends the turn after a 7, however many players discard', scenario => {
    for (const discarders of [0, 1, 2, 3]) {
      const s = structuredClone(ready(scenario, 3, 4)); s.phase = 'roll';
      s.players.forEach((p, i) => { for (const id of Object.keys(p.hand)) { s.bank[id]! += p.hand[id]!; p.hand[id] = 0; } const n = i < discarders ? 8 : 1; p.hand.wool = n; s.bank.wool! -= n; });
      const next = expire(s, [3, 4]);
      expect([next.turn, next.phase, next.pending, next.diceCounts], `${discarders} discard`).toEqual([1, 'roll', [], { 7: 1 }]);
    }
  });
  it('Barbarian Attack: walks the knights off the castle, which the turn cannot end without', () => {
    const s = structuredClone(ready('barbarianAttack', 3, 4)); s.phase = 'action'; s.turn = 0; const state = st(s);
    const castle = Object.values(s.board.edges).filter(e => e.hexes.includes(state.castle)).map(e => e.id);
    for (const edge of castle.slice(0, 2)) state.knights[edge] = 'p0';
    expect(() => applyAction(s, 'p0', { type: 'endTurn' })).toThrow('Cannot end turn');
    const next = expire(s); expect(next.turn).toBe(1); expect(castle.some(edge => st(next).knights[edge])).toBe(false); expect(Object.keys(st(next).knights)).toHaveLength(2);
  });
});
it('Fishermen: fish buy only a real resource', () => {
  const s = ready('fishermen'); s.phase = 'action'; s.turn = 0; (s.moduleState.tradersBarbarians as any).fish.p0 = [2, 2];
  const buy = (resource: string) => applyAction(s, 'p0', parseAction(ext('fish', { kind: 'resource', tokens: [2, 2], resource }), s), seededRandom(1));
  expect(() => buy('constructor')).toThrow('That fish action is unavailable'); expect(buy('ore').players[0]!.hand.ore).toBe(s.players[0]!.hand.ore! + 1);
});
it('Traders & Barbarians: a wagon that has finished its move drives nobody off', () => {
  const s = ready('tradersBarbarians'); s.phase = 'action'; s.turn = 0; const state = s.moduleState.tradersBarbarians as any; const wagon = state.wagons.p0; wagon.level = 4;
  const at = Object.values(s.board.vertices).find(v => v.edges.every(e => s.board.edges[e]!.hexes.length === 2))!; wagon.at = at.id; state.barbarians[0] = at.edges[0]!;
  const drive = legalActions(s, 'p0').find(a => a.type === 'extension' && a.command === 'driveOff')!; expect(() => applyAction(s, 'p0', drive, seededRandom(1))).not.toThrow();
  state.turn.ended = true; expect(() => applyAction(s, 'p0', drive, seededRandom(1))).toThrow('Cannot drive that barbarian off');
});
