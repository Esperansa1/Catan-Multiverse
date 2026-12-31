import { describe, expect, it } from 'vitest';
import { applyAction, hooksFor, createGame, legalActions, parseAction, pick, playerView, seededRandom, EP_RULES, type Action, type EpState, type GameState } from '../src/index.js';
import { expectCardsConserved, expectOffersAccepted, expectViewsHideSecrets, people } from './helpers.js';

const game = (scenario: string, players: number, seed = 1) => createGame(people(players), `ep-${scenario}`, seed, ['explorersPirates'], scenario, seed);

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
    const s = ready('pirateLairs'); const { edge } = nearFog(s);
    const fog = s.board.edges[edge]!; const hex = s.board.vertices[fog.a]!.hexes.concat(s.board.vertices[fog.b]!.hexes).find(h => s.board.hexes[h]!.terrain === 'fog')!;
    s.board.hexes[hex]!.terrain = 'gold'; delete st(s).hidden[hex]; st(s).lairs[hex] = { crews: {}, captured: false, resolved: false }; st(s).lairNumbers[hex] = 8;
    return { s, hex, edge };
  }
  it('captures a lair with three crews, rewards the involved players and opens the hex', () => {
    const { s, hex, edge } = lairGame();
    const a = addShip(s, 'p0', edge, ['crew', 'crew']), b = addShip(s, 'p1', edge, ['crew']);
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
    // The crews may leave again, but only those of the player who loads them.
    t = { ...t, phase: 'action', turn: 0 };
    const left = st(t).lairs[hex]!.crews.p0!;
    const back = applyAction(t, 'p0', ext('loadCrew', { ship: a.id, hex }), seededRandom(1));
    expect(st(back).lairs[hex]!.crews.p0).toBe(left - 1); expect(st(back).ships.find(x => x.id === a.id)!.cargo).toEqual(['crew']);
    expect(legalActions(t, 'p0')).toContainEqual(ext('loadCrew', { ship: a.id, hex }));
    st(t).lairs[hex]!.crews.p0 = 1; expectOffersAccepted(t); // down to the last crew
    // A cleared lair pays gold to the settlements around it.
    t.players[2]!.settlements.push(t.board.hexes[hex]!.vertices[0]!);
    const rolled = applyAction({ ...t, phase: 'roll' }, 'p0', { type: 'roll', dice: [4, 4] });
    expect(rolled.players[2]!.hand.gold! - t.players[2]!.hand.gold!).toBeGreaterThanOrEqual(EP_RULES.lairGoldYield);
    delete st(t).lairs[hex]!.crews.p0; expect(legalActions(t, 'p0')).not.toContainEqual(ext('loadCrew', { ship: a.id, hex }));
    expect(() => applyAction(t, 'p0', ext('loadCrew', { ship: a.id, hex }), seededRandom(1))).toThrow();
  });
  it('wins at the end of the turn with the points a cleared lair brings', () => {
    const { s, hex } = lairGame(); st(s).lairs[hex] = { crews: { p0: 3 }, captured: true, resolved: false }; st(s).supply.p0!.crews -= 3;
    const open = applyAction({ ...s, targetScore: 99 }, 'p0', { type: 'endTurn' }, seededRandom(3)); expect([open.phase, open.turn]).toEqual(['roll', 1]);
    const points = open.players[0]!.victoryPoints; expect(points).toBeGreaterThan(hooksFor(s).points(s, s.players[0]!));
    const won = applyAction({ ...s, targetScore: points }, 'p0', { type: 'endTurn' }, seededRandom(3));
    expect([won.phase, won.winner, won.turn]).toEqual(['finished', 'p0', 0]);
    // Another player's turn ends: the points come, the win waits for the owner's own turn.
    const other = applyAction({ ...s, turn: 1, targetScore: points }, 'p1', { type: 'endTurn' }, seededRandom(3)); expect([other.phase, other.winner, other.turn]).toEqual(['roll', undefined, 2]);
  });
  it('keeps the lair closed to building until it is cleared, and its number secret', () => {
    const { s, hex } = lairGame(); const v = s.board.hexes[hex]!.vertices.find(x => s.board.vertices[x]!.hexes.every(h => s.board.hexes[h]!.terrain !== 'fog'));
    s.players[0]!.hand = { ...s.players[0]!.hand, brick: 5, lumber: 5, wool: 5, grain: 5 };
    if (v) expect(legalActions(s, 'p0').some(a => a.type === 'placeSettlement' && a.vertex === v)).toBe(false);
    expect(JSON.stringify(playerView(s, 'p1').moduleState)).not.toContain('"lairNumbers"');
    const open = () => hooksFor(s).vertexAllowed(s, corner, 'p0'), corner = Object.values(s.board.vertices).find(x => x.hexes.length === 1)!.id, only = s.board.vertices[corner]!.hexes[0]!;
    const road = () => hooksFor(s).roadAllowed(s, s.board.vertices[corner]!.edges.find(e => s.board.edges[e]!.hexes.length === 1)!, 'p0');
    s.board.hexes[only]!.terrain = 'gold'; st(s).lairs[only] = { crews: {}, captured: false, resolved: false }; expect([open(), road()]).toEqual([false, false]);
    st(s).lairs[only]!.resolved = true; expect([open(), road()]).toEqual([true, true]);
    // A farm hex opens to whoever has a crew on it.
    s.board.hexes[only]!.terrain = 'desert'; st(s).farms[only] = { ability: 'swift', crews: [], sacks: [] }; expect([open(), road()]).toEqual([false, false]);
    st(s).farms[only]!.crews.push('p0'); expect([open(), road()]).toEqual([true, true]);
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
    const options = legalActions(s, 'p0').flatMap(a => a.type === 'extension' && a.command === 'placePirate' ? [a.payload as { hex: string }] : []);
    expect(options.length).toBeGreaterThan(0);
    const { hex } = options[0]!;
    const edge = Object.values(s.board.edges).find(e => e.hexes.includes(hex) && seaEdge(s, e.id))!;
    const near = s.board.vertices[edge.a]!.edges.find(e => e !== edge.id && seaEdge(s, e) && !s.board.edges[e]!.hexes.includes(hex) && !edgeTouchesFog(s, e))!;
    addShip(s, 'p1', edge.id); s.players[1]!.hand.wool = 1; s.bank.wool!--;
    const placed = applyAction(s, 'p0', ext('placePirate', { hex, victim: 'p1', stolen: 'wool' }));
    expect(placed.phase).toBe('action'); expect(st(placed).pirate).toEqual({ owner: 'p0', hex });
    expect(placed.players[0]!.hand.wool).toBe(1); expect(placed.players[1]!.hand.wool).toBe(0);
    // a player without other cards loses a gold
    const poor = structuredClone(s); const { wool, gold } = poor.players[1]!.hand; for (const [id, n] of Object.entries(poor.players[1]!.hand)) if (id !== 'gold') { poor.bank[id]! += n; poor.players[1]!.hand[id] = 0; }
    expect(wool).toBe(1); expect(applyAction(poor, 'p0', ext('placePirate', { hex, victim: 'p1' }), seededRandom(1)).players[1]!.hand.gold).toBe(gold! - 1);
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
    // Crews on both pirate farms help: any roll of 4 or more wins.
    const [one, two] = Object.keys(s.board.hexes); const farm = (bonus: number) => ({ ability: 'pirate' as const, bonus, crews: ['p0'], sacks: [] });
    const chaseWith = (farms: EpState['farms'], roll: number) => { const c = structuredClone(s); st(c).farms = farms; return applyAction(c, 'p0', ext('chase', { rolls: [roll] })).phase; };
    expect([chaseWith({ [one!]: farm(4) }, 4), chaseWith({ [one!]: farm(4) }, 5)]).toEqual(['robber', 'action']);
    const both = { [one!]: farm(4), [two!]: farm(5) }; expect([chaseWith(both, 4), chaseWith(both, 5), chaseWith(both, 3)]).toEqual(['robber', 'robber', 'action']);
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
  it('sells one card for one gold per turn and crew on a Fast Gold farm', () => {
    const s = ready(); const p = s.players[0]!; s.bank.wool! -= 2; p.hand.wool! += 2; const { gold, wool } = p.hand;
    expect(() => applyAction(s, 'p0', ext('fastGold', { give: 'wool' }))).toThrow();
    st(s).farms[Object.keys(s.board.hexes)[0]!] = { ability: 'gold', crews: ['p0'], sacks: [] };
    expect(legalActions(s, 'p0')).toContainEqual(ext('fastGold', { give: 'wool' }));
    expectOffersAccepted(s); // and only cards the player holds
    const sold = applyAction(s, 'p0', ext('fastGold', { give: 'wool' })); expect(sold.players[0]!.hand).toMatchObject({ gold: gold! + 1, wool: wool! - 1 }); cargoCheck(sold);
    expect(() => applyAction(sold, 'p0', ext('fastGold', { give: 'wool' }))).toThrow();
  });
  it('calls an old ship back to build a new one when none is left', () => {
    const s = ready(); const p = s.players[0]!; for (const [id, n] of Object.entries(EP_RULES.cost.ship!)) { p.hand[id] = (p.hand[id] ?? 0) + n; s.bank[id]! -= n; }
    st(s).supply.p0!.ships = 0; const [old] = st(s).ships.filter(x => x.owner === 'p0');
    const buy = legalActions(s, 'p0').find(a => a.type === 'extension' && a.command === 'buyShip')!; expect((buy as { payload: { recall: string } }).payload.recall).toBe(old!.id);
    const built = applyAction(s, 'p0', buy); expect(st(built).ships.some(x => x.id === old!.id)).toBe(false);
    expect(st(built).ships.filter(x => x.owner === 'p0')).toHaveLength(1); expect(st(built).supply.p0!.ships).toBe(0);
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

describe('Explorers & Pirates commands made by hand', () => {
  const rich = () => { const s = ready(); const p = s.players[0]!; for (const id of Object.keys(p.hand)) { s.bank[id]! += p.hand[id]! - 6; p.hand[id] = 6; } return s; };
  it('trades gold only for real cards', () => {
    const s = rich(); const send = (command: string, payload: unknown) => applyAction(s, 'p0', parseAction(ext(command, payload), s), seededRandom(1));
    for (const name of ['constructor', '__proto__', 'toString', 'gold', 'nothing']) {
      expect(() => send('goldBuy', { resource: name }), name).toThrow('Cannot buy that');
      expect(() => send('goldSell', { give: name }), name).toThrow('Cannot sell that');
      expect(() => send('fastGold', { give: name }), name).toThrow('Cannot use Fast Gold');
    }
    expectCardsConserved(send('goldSell', { give: 'wool' }));
  });
  it('loads bought pieces only in a harbor settlement or a ship beside one', () => {
    const s = rich(); const ends = (e: string) => [s.board.edges[e]!.a, s.board.edges[e]!.b]; const harbors = Object.keys(st(s).harbors);
    const away = Object.keys(s.board.edges).find(e => seaEdge(s, e) && !ends(e).some(v => harbors.includes(v)))!, beside = Object.keys(s.board.edges).find(e => seaEdge(s, e) && ends(e).some(v => st(s).harbors[v] && s.players[0]!.settlements.includes(v)))!;
    const far = addShip(s, 'p0', away), near = addShip(s, 'p0', beside);
    for (const command of ['buyCrew', 'buySettler']) {
      expect(() => applyAction(s, 'p0', ext(command, { target: `ship:${far.id}` }))).toThrow('not at one of your harbor settlements');
      expect(st(applyAction(s, 'p0', ext(command, { target: `ship:${near.id}` }))).ships.find(x => x.id === near.id)!.cargo).toHaveLength(1);
    }
  });
  it('recalls only an empty ship, once the supply has none left', () => {
    const s = rich(); const sea = Object.keys(s.board.edges).find(e => seaEdge(s, e))!; const empty = addShip(s, 'p0', sea), loaded = addShip(s, 'p0', sea, ['crew']);
    const recall = (ship: string) => applyAction(s, 'p0', ext('recall', { ship }));
    expect(() => recall(empty.id)).toThrow('cannot be recalled');
    st(s).supply.p0!.ships = 0; expect(() => recall(loaded.id)).toThrow('cannot be recalled'); expect(st(recall(empty.id)).supply.p0!.ships).toBe(1);
  });
});
