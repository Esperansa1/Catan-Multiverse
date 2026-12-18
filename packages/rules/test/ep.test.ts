import { describe, expect, it } from 'vitest';
import { applyAction, hooksFor, createGame, legalActions, pick, playerView, seededRandom, EP_RULES, type Action, type EpState, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const MAX_STEPS = 500;
const SCENARIOS = ['landHo', 'pirateLairs', 'fishForCatan', 'spicesForCatan', 'explorersPirates'];
const game = (scenario: string, players: number, seed = 1) => createGame(people(players), `ep-${scenario}`, seed, ['explorersPirates'], scenario, seed);
const actors = (s: GameState) => s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
const label = (a: Action) => a.type === 'extension' ? a.command : a.type;

/** Each player's settlers are in the supply, aboard a ship or waiting in a harbor settlement: never more than they own. */
function expectSettlersConserved(s: GameState): void {
  const e = s.moduleState.explorersPirates as EpState;
  for (const p of s.players) {
    const aboard = e.ships.filter(x => x.owner === p.id).flatMap(x => x.cargo).filter(c => c === 'settler').length;
    const waiting = Object.entries(e.harbors).filter(([v]) => p.settlements.includes(v)).flatMap(([, pieces]) => pieces).filter(c => c === 'settler').length;
    expect(e.supply[p.id]!.settlers + aboard + waiting, `${p.id} settlers`).toBe(EP_RULES.supply.settlers);
  }
}

function play(scenario: string, players: number, seed: number, seen: Set<string>, steps = MAX_STEPS): GameState {
  const random = seededRandom(seed); let state = game(scenario, players, seed);
  for (let i = 0; i < steps && state.phase !== 'finished'; i++) {
    const options = actors(state);
    expect(options.length, `no legal action in phase ${state.phase}`).toBeGreaterThan(0);
    const productive = options.filter(o => !['endTurn', 'respondTrade', 'offerTrade', 'bankTrade'].includes(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    seen.add(label(choice.action));
    try { state = applyAction(state, choice.id, choice.action, random); } catch (e) { throw new Error(`${(e as Error).message}: ${JSON.stringify(choice.action)} phase ${state.phase} actor ${choice.id}`); }
    expectCardsConserved(state);
    expectSettlersConserved(state);
    if (i % 50 === 0) expectViewsHideSecrets(state);
  }
  return state;
}

describe('Explorers & Pirates random play', { timeout: 300_000 }, () => {
  const seen: Record<string, Set<string>> = {};
  for (const scenario of SCENARIOS) for (const players of [3, 4]) for (const seed of [1, 2]) it(`${scenario}: ${players} players, seed ${seed}`, () => {
    const end = play(scenario, players, seed * 17 + players, seen[scenario] ??= new Set());
    expectViewsHideSecrets(end);
  });
  it('logs the commands that were used', () => { for (const s of SCENARIOS) console.log(s, [...(seen[s] ?? [])].sort().join(' ')); expect(EP_RULES.trackLength).toBe(7); });
});

const ext = (command: string, payload: unknown = {}): Action => ({ type: 'extension', module: 'explorersPirates', command, payload });
const st = (s: GameState) => s.moduleState.explorersPirates as EpState;
const ready = (scenario = 'explorersPirates', players = 3, seed = 5): GameState => {
  const random = seededRandom(seed); let s = game(scenario, players, seed);
  while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
  return { ...s, phase: 'action' as const, turn: 0 };
};
const edgeTouchesFog = (s: GameState, e: string) => [s.board.edges[e]!.a, s.board.edges[e]!.b].some(v => s.board.vertices[v]!.hexes.some(h => s.board.hexes[h]!.terrain === 'fog'));
const seaEdge = (s: GameState, e: string) => s.board.edges[e]!.hexes.every(h => s.board.hexes[h]!.terrain === 'sea');
/** An edge that touches an unexplored hex and a neighbouring open edge that does not. */
function nearFog(s: GameState): { edge: string; start: string } {
  for (const e of Object.values(s.board.edges)) {
    if (!seaEdge(s, e.id) || !edgeTouchesFog(s, e.id)) continue;
    for (const v of [e.a, e.b]) for (const n of s.board.vertices[v]!.edges) if (n !== e.id && seaEdge(s, n) && !edgeTouchesFog(s, n)) return { edge: e.id, start: n };
  }
  throw new Error('no fog edge');
}
const addShip = (s: GameState, owner: string, edge: string, cargo: string[] = []) => { const e = st(s); const ship = { id: `t${e.nextShip++}`, owner, edge, cargo, used: 0, boosted: false, paid: false, stopped: false }; e.ships.push(ship as never); return ship; };
const cargoCheck = (s: GameState) => expectCardsConserved(s);

describe('Explorers & Pirates setup', () => {
  it('places a harbor settlement and a ship with a settler first, then a settlement and a road', () => {
    let s = game('explorersPirates', 3);
    const first = s.players[0]!.id;
    const settlements = legalActions(s, first).filter(a => a.type === 'placeSettlement');
    expect(settlements.length).toBeGreaterThan(0);
    s = applyAction(s, first, settlements[0]!, seededRandom(1));
    expect(Object.keys(st(s).harbors)).toHaveLength(1);
    expect(legalActions(s, first).some(a => a.type === 'placeRoad')).toBe(false);
    const ships = legalActions(s, first).filter(a => a.type === 'extension' && a.command === 'setupShip');
    expect(ships.length).toBeGreaterThan(0);
    s = applyAction(s, first, ships[0]!, seededRandom(1));
    expect(st(s).ships[0]!.cargo).toEqual(['settler']);
    expect(s.phase).toBe('setupSettlement'); expect(s.turn).toBe(1);
    expect(s.players.map(p => p.hand.gold)).toEqual([2, 2, 2]);
    cargoCheck(s);
  });
  it('rejects fake commands', () => {
    const s = ready();
    expect(() => applyAction(s, 'p0', ext('move', { ship: 'nope', to: 'e:x' }), seededRandom(1))).toThrow();
    expect(() => applyAction(s, 'p0', ext('nonsense'), seededRandom(1))).toThrow();
  });
});

describe('Exploring', () => {
  it('turns a hidden hex over, pays the discoverer and ends the ship movement', () => {
    const s = ready(); const { edge, start } = nearFog(s); const ship = addShip(s, 'p0', start);
    const before = s.players[0]!.hand; const total = Object.values(before).reduce((a, b) => a + b, 0);
    const out = applyAction(s, 'p0', ext('move', { ship: ship.id, to: edge }), seededRandom(1));
    const explored = Object.values(out.board.hexes).filter(h => h.terrain !== 'fog' && s.board.hexes[h.id]!.terrain === 'fog');
    expect(explored.length).toBeGreaterThan(0);
    expect(st(out).ships.find(x => x.id === ship.id)!.stopped).toBe(true);
    expect(Object.values(out.players[0]!.hand).reduce((a, b) => a + b, 0)).toBeGreaterThan(total);
    expect(legalActions(out, 'p0').some(a => a.type === 'extension' && a.command === 'move' && (a.payload as { ship: string }).ship === ship.id)).toBe(false);
    cargoCheck(out);
  });
  it('keeps the hidden hexes out of every view', () => {
    const s = ready();
    for (const p of s.players) {
      const view = playerView(s, p.id); const ep = view.moduleState.explorersPirates as Record<string, unknown>;
      expect(ep.hidden).toBeUndefined(); expect(ep.lairNumbers).toBeUndefined(); expect(ep.before).toBeUndefined();
      expect(ep.unexplored).toBe(32);
      expect(JSON.stringify(view)).not.toContain('"lair"');
      expect(Object.values(view.board.hexes).filter(h => h.terrain === 'fog')).toHaveLength(32);
    }
    expectViewsHideSecrets(s);
  });
  it('does not allow building next to an unexplored hex', () => {
    const s = ready(); const fogVertex = Object.values(s.board.vertices).find(v => v.hexes.some(h => s.board.hexes[h]!.terrain === 'fog'))!;
    s.players[0]!.hand = { ...s.players[0]!.hand, brick: 5, lumber: 5, wool: 5, grain: 5 };
    expect(legalActions(s, 'p0').some(a => a.type === 'placeSettlement' && a.vertex === fogVertex.id)).toBe(false);
  });
});

describe('Pirate lairs', () => {
  function lairGame() {
    const s = ready('pirateLairs'); const { edge, start } = nearFog(s);
    const fog = s.board.edges[edge]!; const hex = s.board.vertices[fog.a]!.hexes.concat(s.board.vertices[fog.b]!.hexes).find(h => s.board.hexes[h]!.terrain === 'fog')!;
    s.board.hexes[hex]!.terrain = 'gold'; delete st(s).hidden[hex]; st(s).lairs[hex] = { crews: {}, captured: false, resolved: false }; st(s).lairNumbers[hex] = 8;
    return { s, hex, edge, start };
  }
  it('captures a lair with three crews, rewards the involved players and opens the hex', () => {
    const { s, hex, edge } = lairGame(); const e = st(s);
    const a = addShip(s, 'p0', edge, ['crew', 'crew']), b = addShip(s, 'p1', edge, ['crew']); void e;
    s.board.hexes[hex]!.number = null;
    let t = applyAction(s, 'p0', ext('unloadCrew', { ship: a.id, hex }), seededRandom(1));
    t = applyAction(t, 'p0', ext('unloadCrew', { ship: a.id, hex }), seededRandom(1));
    expect(st(t).lairs[hex]!.captured).toBe(false);
    t = { ...t, turn: 1 };
    t = applyAction(t, 'p1', ext('unloadCrew', { ship: b.id, hex }), seededRandom(1));
    expect(st(t).lairs[hex]!.captured).toBe(true);
    expect(t.board.hexes[hex]!.number).toBeNull();
    expect(() => applyAction(t, 'p1', ext('unloadCrew', { ship: b.id, hex }), seededRandom(1))).toThrow();
    const gold0 = t.players[0]!.hand.gold!, gold1 = t.players[1]!.hand.gold!;
    t = applyAction(t, 'p1', { type: 'endTurn' }, seededRandom(3));
    expect(st(t).lairs[hex]!.resolved).toBe(true); expect(t.board.hexes[hex]!.number).toBe(8);
    expect(t.players[0]!.hand.gold).toBe(gold0 + 2); expect(t.players[1]!.hand.gold).toBe(gold1 + 2);
    expect(st(t).tracks.lairs.p0).toBeGreaterThanOrEqual(1); expect(st(t).tracks.lairs.p1).toBeGreaterThanOrEqual(1);
    expect(st(t).tracks.lairs.p2).toBeUndefined();
    expect(Math.max(st(t).tracks.lairs.p0!, st(t).tracks.lairs.p1!)).toBe(2);
    expect(['p0', 'p1']).toContain(st(t).bonus.lairs);
    cargoCheck(t);
  });
  it('keeps the lair closed to building until it is cleared, and its number secret', () => {
    const { s, hex } = lairGame(); const v = s.board.hexes[hex]!.vertices.find(x => s.board.vertices[x]!.hexes.every(h => s.board.hexes[h]!.terrain !== 'fog'));
    s.players[0]!.hand = { ...s.players[0]!.hand, brick: 5, lumber: 5, wool: 5, grain: 5 };
    if (v) expect(legalActions(s, 'p0').some(a => a.type === 'placeSettlement' && a.vertex === v)).toBe(false);
    expect(JSON.stringify(playerView(s, 'p1').moduleState)).not.toContain('"lairNumbers"');
  });
});

describe('Spices and fish', () => {
  it('loads a sack at a farm and delivers it to the Council', () => {
    const s = ready('spicesForCatan'); const { edge, start } = nearFog(s); const fog = s.board.edges[edge]!;
    const hex = s.board.vertices[fog.a]!.hexes.concat(s.board.vertices[fog.b]!.hexes).find(h => s.board.hexes[h]!.terrain === 'fog')!;
    s.board.hexes[hex]!.terrain = 'desert'; delete st(s).hidden[hex]; st(s).farms[hex] = { ability: 'swift', crews: [], sacks: ['p0', 'p1', 'p2'] };
    const ship = addShip(s, 'p0', start); ship.cargo.push('crew'); ship.edge = edge;
    let t = applyAction(s, 'p0', ext('loadSpice', { ship: ship.id, hex }), seededRandom(1));
    expect(st(t).ships.find(x => x.id === ship.id)!.cargo).toEqual(['spice']);
    expect(st(t).farms[hex]!.crews).toEqual(['p0']);
    expect(() => applyAction(t, 'p0', ext('loadSpice', { ship: ship.id, hex }), seededRandom(1))).toThrow();
    const council = t.board.hexes[st(t).council]!; const councilEdge = Object.values(t.board.edges).find(e => seaEdge(t, e.id) && council.vertices.includes(e.a))!;
    st(t).ships.find(x => x.id === ship.id)!.edge = councilEdge.id;
    t = applyAction(t, 'p0', ext('deliver', { ship: ship.id }), seededRandom(1));
    expect(st(t).tracks.spice.p0).toBe(1); expect(st(t).bonus.spice).toBe('p0');
    expect(t.players[0]!.victoryPoints).toBeGreaterThanOrEqual(2);
  });
  it('places a fish haul when the die matches a shoal, then ships it', () => {
    const s = ready('fishForCatan'); const hex = Object.values(s.board.hexes).find(h => h.terrain === 'fog')!.id;
    s.board.hexes[hex]!.terrain = 'sea'; delete st(s).hidden[hex]; st(s).shoals[hex] = 4;
    let t = applyAction(s, 'p0', ext('fish', { rolls: [4] }), undefined);
    expect(st(t).hauls).toEqual([hex]);
    expect(() => applyAction(t, 'p0', ext('fish', { rolls: [4] }), undefined)).toThrow();
    t = { ...t, phase: 'action' };
    expect(legalActions(t, 'p0').some(a => a.type === 'extension' && a.command === 'fish')).toBe(false);
  });
});

describe('The pirate ship', () => {
  it('moves after a 7, steals from a player with a ship there and charges tribute', () => {
    let s = ready(); s.phase = 'roll';
    s = applyAction(s, 'p0', { type: 'roll', dice: [3, 4] });
    expect(s.phase).toBe('robber');
    const options = legalActions(s, 'p0').filter(a => a.type === 'extension' && a.command === 'placePirate');
    expect(options.length).toBeGreaterThan(0);
    const hex = (options[0]!.type === 'extension' && (options[0]!.payload as { hex: string }).hex)!;
    const edge = Object.values(s.board.edges).find(e => e.hexes.includes(hex) && seaEdge(s, e.id))!;
    const near = s.board.vertices[edge.a]!.edges.find(e => e !== edge.id && seaEdge(s, e) && !s.board.edges[e]!.hexes.includes(hex) && !edgeTouchesFog(s, e))!;
    addShip(s, 'p1', edge.id); s.players[1]!.hand.wool = 1; s.bank.wool!--;
    const placed = applyAction(s, 'p0', ext('placePirate', { hex, victim: 'p1', stolen: 'wool' }));
    expect(placed.phase).toBe('action'); expect(st(placed).pirate).toEqual({ owner: 'p0', hex });
    expect(placed.players[0]!.hand.wool).toBe(1); expect(placed.players[1]!.hand.wool).toBe(0);
    // a move around the pirate costs the mover 1 gold
    const t = { ...placed, turn: 1 }; const mover = st(t).ships.find(x => x.owner === 'p1')!; mover.edge = near;
    const before = t.players[1]!.hand.gold!;
    const dest = legalActions(t, 'p1').find(a => a.type === 'extension' && a.command === 'move' && (a.payload as { to: string }).to === edge.id);
    if (dest) { const after = applyAction(t, 'p1', dest, seededRandom(1)); expect(after.players[1]!.hand.gold).toBe(before - 1); cargoCheck(after); }
  });
  it('is chased away only by a battle-ready ship', () => {
    const s = ready(); const hex = Object.values(s.board.hexes).find(h => h.terrain === 'sea')!;
    const e = Object.values(s.board.edges).find(x => x.hexes.includes(hex.id) && seaEdge(s, x.id))!;
    st(s).pirate = { owner: 'p1', hex: hex.id }; const mine = addShip(s, 'p0', e.id);
    expect(legalActions(s, 'p0').some(a => a.type === 'extension' && a.command === 'chase')).toBe(true);
    const lost = applyAction(s, 'p0', ext('chase', { rolls: [1] })); expect(lost.phase).toBe('action');
    const won = applyAction(s, 'p0', ext('chase', { rolls: [6] })); expect(won.phase).toBe('robber'); expect(won.afterRobberPhase).toBe('action');
    mine.used = 1; st(s).ships.forEach(x => { if (x.owner === 'p0') x.used = 1; });
    expect(legalActions(s, 'p0').some(a => a.type === 'extension' && a.command === 'chase')).toBe(false);
  });
});

describe('Gold and scoring', () => {
  it('trades with the supply and scores harbors and missions', () => {
    const s = ready(); const p = s.players[0]!; p.hand = { ...p.hand, wool: 3, gold: 4 }; s.bank.wool = 16; s.bank.gold = 144 - 4 + 2 - 2;
    const sold = applyAction(s, 'p0', ext('goldSell', { give: 'wool' })); expect(sold.players[0]!.hand.gold).toBe(5);
    const bought = applyAction(s, 'p0', ext('goldBuy', { resource: 'ore' })); expect(bought.players[0]!.hand.ore).toBe(1); expect(bought.players[0]!.hand.gold).toBe(2);
    const twice = applyAction(bought, 'p0', ext('goldBuy', { resource: 'ore' })); expect(() => applyAction(twice, 'p0', ext('goldBuy', { resource: 'ore' }))).toThrow();
    expect(EP_RULES.trackVp).toHaveLength(EP_RULES.trackLength);
  });
  it('returns a settlement to the supply when it becomes a harbor settlement', () => {
    const s = ready(); const p = s.players[0]!; const hooks = hooksFor(s);
    const taken = new Set(s.players.flatMap(o => o.settlements));
    const v = Object.keys(s.board.vertices).find(x => !taken.has(x) && Object.values(s.board.vertices[x]!.edges).some(e => seaEdge(s, e))
      && s.board.vertices[x]!.hexes.some(h => s.board.hexes[h]!.terrain !== 'sea'))!;
    p.settlements.push(v);
    const before = hooks.settlementPieces(s, p);
    expect(before).toBe(p.settlements.filter(x => !st(s).harbors[x]).length);
    p.hand = { ...p.hand, grain: 2, ore: 2 };
    const t = applyAction(s, 'p0', ext('buildHarbor', { vertex: v }));
    expect(hooks.settlementPieces(t, t.players[0]!)).toBe(before - 1);
    // With 5 corners, one a harbor, a sixth corner is still allowed: the supply holds 5 settlements plus 4 harbors.
    t.players[0]!.settlements.push(...Object.keys(t.board.vertices).filter(x => !t.players.some(o => o.settlements.includes(x))).slice(0, 5 - t.players[0]!.settlements.length));
    expect(t.players[0]!.settlements).toHaveLength(5);
    expect(hooks.settlementPieces(t, t.players[0]!)).toBeLessThan(EP_RULES.maxSettlements);
  });
  it('has no cities or development cards', () => {
    const s = ready(); s.players[0]!.hand = { ...s.players[0]!.hand, ore: 5, grain: 5, wool: 5 };
    expect(legalActions(s, 'p0').some(a => a.type === 'upgradeCity' || a.type === 'buyDevelopment')).toBe(false);
  });
  it('builds a harbor settlement worth two points', () => {
    const s = ready(); const p = s.players[0]!; const v = p.settlements.find(x => !st(s).harbors[x] && Object.values(s.board.vertices[x]!.edges).some(e => seaEdge(s, e)));
    p.hand = { ...p.hand, grain: 2, ore: 2 };
    if (v) { const t = applyAction(s, 'p0', ext('buildHarbor', { vertex: v })); expect(t.players[0]!.victoryPoints).toBe(s.players[0]!.victoryPoints + 1); }
  });
});
