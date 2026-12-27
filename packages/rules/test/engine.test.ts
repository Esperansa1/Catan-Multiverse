import { afterAll, describe, expect, it, vi } from 'vitest';
import { Action, BaseRuleModule, pendingDiscards, GameState, MAPS, RESOURCES, applyAction, createBoard, createGame, emptyHand, legalActions, legalRoadEdges, legalSettlementVertices, playerView, registerMapDefinition, registerRuleModule, roadLength, sumHand } from '../src/index.js';

// The next test file in this worker loads the rules anew, without the map and module registered here.
afterAll(() => { vi.resetModules(); });

const people = [
  { id: 'a', name: 'Ada', color: '#f00' },
  { id: 'b', name: 'Bea', color: '#0f0' },
  { id: 'c', name: 'Cam', color: '#00f' }
];
const run = (state: GameState, actor: string, action: Action) => applyAction(state, actor, action);
function finishSetup(state = createGame(people, 'classic', 1)) {
  while (state.phase.startsWith('setup')) {
    const id = state.players[state.turn]!.id;
    if (state.phase === 'setupSettlement') state = run(state, id, { type: 'placeSettlement', vertex: legalSettlementVertices(state, id)[0]! });
    else state = run(state, id, { type: 'placeRoad', edge: legalRoadEdges(state, id)[0]! });
  }
  return state;
}

describe('production when the bank runs short', () => {
  it('pays nobody when several players are owed more than is left, but gives one player what there is', () => {
    const s = finishSetup(); const [a, b] = s.players; const hex = Object.values(s.board.hexes).find(h => h.number && h.id !== s.board.robber && RESOURCES.includes(h.terrain as never))!;
    const card = hex.terrain; for (const h of Object.values(s.board.hexes)) if (h.id !== hex.id && h.number === hex.number) h.number = null;
    for (const p of s.players) { p.settlements = []; p.cities = []; p.hand = emptyHand(); }
    a!.cities = [hex.vertices[0]!]; b!.settlements = [hex.vertices[2]!]; s.bank[card] = 1;
    const dice: [number, number] = hex.number! > 6 ? [6, hex.number! - 6] : [1, hex.number! - 1];
    const both = run(s, a!.id, { type: 'roll', dice }); expect([both.players[0]!.hand[card], both.players[1]!.hand[card], both.bank[card]]).toEqual([0, 0, 1]);
    b!.settlements = [];
    const one = run(s, a!.id, { type: 'roll', dice }); expect([one.players[0]!.hand[card], one.bank[card]]).toEqual([1, 0]);
  });
});

describe('base board and game', () => {
  it('constructs valid shared hex, vertex, and edge geometry', () => {
    const board = createBoard('classic', 1);
    expect(Object.keys(board.hexes)).toHaveLength(19);
    expect(Object.keys(board.vertices)).toHaveLength(54);
    expect(Object.keys(board.edges)).toHaveLength(72);
    expect(Object.values(board.hexes).filter(h => h.terrain === 'desert')).toHaveLength(1);
    expect(Object.values(board.hexes).filter(h => h.number !== null)).toHaveLength(18);
    expect(createBoard('classic', 1)).toEqual(createBoard('classic', 1));
    expect(createBoard('classic', 1)).not.toEqual(createBoard('classic', 2));
    expect(MAPS.length).toBeGreaterThanOrEqual(2);
    for (const map of MAPS) {
      const b = createBoard(map.id, 9183);
      const red = Object.values(b.hexes).filter(h => h.number === 6 || h.number === 8);
      for (const a of red) for (const c of red) if (a !== c) {
        const distance = Math.max(Math.abs(a.q - c.q), Math.abs(a.r - c.r), Math.abs(a.q + a.r - c.q - c.r));
        expect(distance).toBeGreaterThan(1);
      }
    }
  });

  it('runs snake-order setup and pays starting resources only for second settlements', () => {
    const state = finishSetup();
    expect(state.phase).toBe('roll');
    expect(state.turn).toBe(0);
    for (const player of state.players) {
      expect(player.settlements).toHaveLength(2);
      expect(player.roads).toHaveLength(2);
    }
    expect(state.players.reduce((sum, p) => sum + sumHand(p.hand), 0)).toBeGreaterThan(0);
    for (const resource of RESOURCES) {
      expect(state.bank[resource] + state.players.reduce((sum, p) => sum + p.hand[resource], 0)).toBe(19);
    }
  });

  it('rejects invalid placement without mutating the previous state', () => {
    const state = createGame(people, 'classic', 1);
    const before = structuredClone(state);
    expect(() => run(state, 'b', { type: 'placeSettlement', vertex: Object.keys(state.board.vertices)[0]! })).toThrow();
    expect(state).toEqual(before);
  });

  it('keeps another player’s hand and development cards private', () => {
    const state = finishSetup();
    state.players[1]!.development.push('victoryPoint');
    state.players[1]!.victoryPoints++;
    const view = playerView(state, 'a');
    expect(view.players[0]!.hand).toBeDefined();
    expect(view.players[1]!.hand).toBeUndefined();
    expect(view.players[1]!.development).toBeUndefined();
    expect(view.players[1]!.developmentCount).toBe(1);
    expect(view.players[1]!.victoryPoints).toBe(state.players[1]!.victoryPoints - 1);
    expect(view.deck).toBeUndefined();
    for (const player of state.players) {
      expect(view.roadLengths[player.id]).toBe(roadLength(state, player));
      expect(playerView(state, 'b').roadLengths[player.id]).toBe(view.roadLengths[player.id]);
    }
  });

  it('rolls production, handles the robber, and returns to action', () => {
    let state = finishSetup();
    const before = state.players.reduce((sum, p) => sum + sumHand(p.hand), 0);
    const productive = Object.values(state.board.hexes).find(h => h.number && h.vertices.some(v => state.players.some(p => p.settlements.includes(v))));
    expect(productive).toBeDefined();
    const value = productive!.number!;
    const dice: [number, number] = value <= 7 ? [1, value - 1] : [6, value - 6];
    state = run(state, 'a', { type: 'roll', dice });
    expect(state.phase).toBe('action');
    expect(state.players.reduce((sum, p) => sum + sumHand(p.hand), 0)).toBeGreaterThanOrEqual(before);
    state = run(state, 'a', { type: 'endTurn' });
    state = run(state, 'b', { type: 'roll', dice: [3, 4] });
    expect(['discard', 'robber']).toContain(state.phase);
    for (const [id, amount] of Object.entries(pendingDiscards(state))) {
      const hand = emptyHand();
      const p = state.players.find(x => x.id === id)!;
      let remaining = amount;
      for (const r of RESOURCES) { hand[r] = Math.min(remaining, p.hand[r]); remaining -= hand[r]; }
      state = run(state, id, { type: 'discard', cards: hand });
    }
    expect(state.phase).toBe('robber');
    const destination = Object.values(state.board.hexes).find(h => h.id !== state.board.robber && !h.vertices.some(v => state.players.filter(p => p.id !== 'b').some(p => p.settlements.includes(v))));
    expect(destination).toBeDefined();
    state = run(state, 'b', { type: 'moveRobber', hex: destination!.id });
    expect(state.phase).toBe('action');
  });

  it('builds arbitrary scenario geometry from a registered map definition', () => {
    registerMapDefinition({ id: 'testSeaMap', name: 'Test Sea', description: '', kind: 'fixed', supportedPlayers: [3, 4], expansions: [] },
      () => ({ hexes: [
        { q: 0, r: 0, terrain: 'sea', number: null },
        { q: 1, r: 0, terrain: 'brick', number: 6 },
        { q: 1, r: -1, terrain: 'desert', number: null }
      ], harbors: [{ q: 1, r: 0, side: 0, type: 'brick' }] }));
    const board = createBoard('testSeaMap', 1);
    expect(Object.keys(board.hexes)).toHaveLength(3);
    expect(board.vertices[board.hexes['h:1,0']!.vertices[0]!]!.port).toBe('brick');
    expect(board.robber).toBe('h:1,-1');
  });

  it('dispatches extension actions through a registered module', () => {
    class TestModule extends BaseRuleModule {
      readonly id = 'tradersBarbarians' as const;
      readonly scenarios = ['testVoyage'];
      initialize(state: GameState) { state.moduleState[this.id] = { visits: 0, secret: 'hidden' }; }
      applyExtensionAction(state: GameState, _actor: string, command: string) {
        if (command !== 'visit') throw new Error('Unknown command');
        (state.moduleState[this.id] as { visits: number }).visits++;
      }
      projectState(state: GameState) { return { visits: (state.moduleState[this.id] as { visits: number }).visits }; }
    }
    registerRuleModule(new TestModule());
    let state = createGame(people, 'classic', 1, ['tradersBarbarians'], 'testVoyage');
    state = applyAction(state, 'a', { type: 'extension', module: 'tradersBarbarians', command: 'visit', payload: null });
    expect(state.moduleState.tradersBarbarians).toEqual({ visits: 1, secret: 'hidden' });
    expect(playerView(state, 'b').moduleState.tradersBarbarians).toEqual({ visits: 1 });
    expect(() => applyAction(state, 'a', { type: 'extension', module: 'tradersBarbarians', command: 'unknown', payload: null })).toThrow();
    expect(state.moduleState.tradersBarbarians).toEqual({ visits: 1, secret: 'hidden' });
  });

  it('builds, trades, and buys cards without losing bank resources', () => {
    let state = finishSetup();
    state = run(state, 'a', { type: 'roll', dice: [1, 1] });
    for (const resource of RESOURCES) {
      state.bank[resource] -= 6;
      state.players[0]!.hand[resource] += 5;
      state.players[1]!.hand[resource] += 1;
    }
    const firstRoad = legalRoadEdges(state, 'a')[0]!;
    state = run(state, 'a', { type: 'placeRoad', edge: firstRoad });
    expect(state.players[0]!.roads).toContain(firstRoad);
    const city = state.players[0]!.settlements[0]!;
    state = run(state, 'a', { type: 'upgradeCity', vertex: city });
    expect(state.players[0]!.cities).toContain(city);
    const offer = state.nextOfferId;
    state = run(state, 'a', { type: 'offerTrade', give: { ...emptyHand(), brick: 1 }, receive: { ...emptyHand(), ore: 1 } });
    state = run(state, 'c', { type: 'respondTrade', offerId: offer, accept: false });
    state = run(state, 'b', { type: 'respondTrade', offerId: offer, accept: true });
    expect(state.offers[0]?.responses).toEqual({ c: { status: 'rejected' }, b: { status: 'accepted' } });
    expect(legalActions(state, 'a').filter(a => a.type === 'cancelTrade' || a.type === 'acceptTrade')).toEqual([{ type: 'cancelTrade', offerId: offer }, { type: 'acceptTrade', offerId: offer, partnerId: 'b' }]);
    expect(() => run(state, 'c', { type: 'acceptTrade', offerId: offer, partnerId: 'b' })).toThrow('Trade unavailable');
    expect(() => run(state, 'a', { type: 'acceptTrade', offerId: offer, partnerId: 'c' })).toThrow('Offer unavailable');
    state = run(state, 'a', { type: 'acceptTrade', offerId: offer, partnerId: 'b' });
    expect(state.offers).toHaveLength(0);
    const nextCard = state.deck[0]!;
    state = run(state, 'a', { type: 'buyDevelopment', card: nextCard });
    expect(state.players[0]!.newDevelopment).toContain(nextCard);
    for (const resource of RESOURCES) {
      expect(state.bank[resource] + state.players.reduce((sum, p) => sum + p.hand[resource], 0)).toBe(19);
    }
  });

  it('lets a trade recipient choose the resource for a wildcard request', () => {
    let state = finishSetup();
    state = run(state, 'a', { type: 'roll', dice: [1, 1] });
    for (const resource of ['brick', 'ore'] as const) state.bank[resource]--;
    state.players[0]!.hand.brick++;
    state.players[1]!.hand.ore++;
    const offerId = state.nextOfferId;
    state = run(state, 'a', { type: 'offerTrade', give: { ...emptyHand(), brick: 1 },
      receive: emptyHand(), receiveAny: true });
    expect(() => run(state, 'b', { type: 'respondTrade', offerId, accept: true })).toThrow('Choose a resource');
    const beforeBrick = state.players[1]!.hand.brick;
    const beforeOre = state.players[0]!.hand.ore;
    state = run(state, 'b', { type: 'respondTrade', offerId, accept: true, resource: 'ore' });
    expect(playerView(state, 'a').offers[0]?.responses.b.resource).toBe('ore');
    expect(playerView(state, 'c').offers[0]?.responses.b.resource).toBeUndefined();
    state = run(state, 'a', { type: 'acceptTrade', offerId, partnerId: 'b' });
    expect(state.players[1]!.hand.brick).toBe(beforeBrick + 1);
    expect(state.players[0]!.hand.ore).toBe(beforeOre + 1);
    for (const resource of RESOURCES) expect(state.bank[resource] +
      state.players.reduce((sum, player) => sum + player.hand[resource], 0)).toBe(19);
  });

  it('keeps a table-wide offer open until its owner chooses an accepted player or cancels it', () => {
    let state = finishSetup();
    state = run(state, 'a', { type: 'roll', dice: [1, 1] });
    state.bank.brick--; state.players[0]!.hand.brick++;
    state.bank.ore--; state.players[1]!.hand.ore++;
    const offerId = state.nextOfferId;
    state = run(state, 'a', { type: 'offerTrade', give: { ...emptyHand(), brick: 1 }, receive: { ...emptyHand(), ore: 1 } });
    expect(playerView(state, 'b').offers).toHaveLength(1);
    expect(playerView(state, 'c').offers).toHaveLength(1);
    expect(() => run(state, 'a', { type: 'acceptTrade', offerId, partnerId: 'b' })).toThrow('Offer unavailable');
    expect(() => run(state, 'b', { type: 'cancelTrade', offerId })).toThrow('Offer unavailable');
    state = run(state, 'b', { type: 'respondTrade', offerId, accept: true });
    expect(state.offers).toHaveLength(1);
    state = run(state, 'a', { type: 'cancelTrade', offerId });
    expect(state.offers).toHaveLength(0);
    expect(() => run(state, 'a', { type: 'acceptTrade', offerId, partnerId: 'b' })).toThrow('Offer unavailable');
  });

  it('allows an older card of the same type after buying a new one', () => {
    let state = finishSetup();
    state = run(state, 'a', { type: 'roll', dice: [1, 1] });
    const p = state.players[0]!;
    p.development.push('knight');
    state.deck[0] = 'knight';
    for (const resource of ['wool', 'grain', 'ore'] as const) { state.bank[resource]--; p.hand[resource]++; }
    state = run(state, 'a', { type: 'buyDevelopment', card: 'knight' });
    state = run(state, 'a', { type: 'playDevelopment', card: 'knight' });
    expect(state.players[0]!.development).toEqual(['knight']);
    expect(state.players[0]!.newDevelopment).toEqual(['knight']);
    expect(state.phase).toBe('robber');
  });

  it('allows free road placement from a development card before the roll', () => {
    let state = finishSetup();
    state.players[0]!.development.push('roadBuilding');
    state = run(state, 'a', { type: 'playDevelopment', card: 'roadBuilding' });
    expect(state.phase).toBe('roll');
    expect(state.freeRoads).toBe(2);
    const road = legalRoadEdges(state, 'a')[0]!;
    state = run(state, 'a', { type: 'placeRoad', edge: road });
    expect(state.players[0]!.roads).toContain(road);
    expect(state.freeRoads).toBe(1);
    expect(state.phase).toBe('roll');
  });
});
