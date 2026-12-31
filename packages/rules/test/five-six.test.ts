import { describe, expect, it } from 'vitest';
import { MAPS, RESOURCES, applyAction, createBoard, createGame, legalActions, playerView, sumHand } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, finishSetup, people } from './helpers.js';

describe('the 5–6 player board', () => {
  it.each(['grandIsland'])('%s has 30 land hexes, 28 tokens, 2 deserts and 11 harbors', id => {
    const board = createBoard(id, 77);
    const hexes = Object.values(board.hexes);
    expect(hexes).toHaveLength(30);
    expect(hexes.filter(h => h.terrain === 'desert')).toHaveLength(2);
    expect(hexes.filter(h => h.number !== null)).toHaveLength(28);
    const count = (t: string) => hexes.filter(h => h.terrain === t).length;
    expect([count('brick'), count('lumber'), count('wool'), count('grain'), count('ore')]).toEqual([5, 6, 6, 6, 5]);
    const harbors = new Map<string, number>();
    for (const v of Object.values(board.vertices)) if (v.port) harbors.set(v.port, (harbors.get(v.port) ?? 0) + 1);
    expect(harbors.get('any')).toBe(12);
    for (const r of RESOURCES) expect(harbors.get(r)).toBe(2);
    const keys = Object.values(board.hexes).map(h => `${h.q},${h.r}`);
    expect(new Set(keys).size).toBe(30);
    expect(board.frame.length).toBeGreaterThan(18);
    expect(MAPS.find(m => m.id === id)!.supportedPlayers).toEqual([5, 6]);
  });
});

describe('every map', () => {
  it('has a known terrain on each hex and a number or none, at every table size it supports', () => {
    const terrains = ['brick', 'lumber', 'wool', 'grain', 'ore', 'desert', 'sea', 'fog', 'gold'];
    const bad = MAPS.flatMap(map => map.supportedPlayers.flatMap(players => [1, 2, 3].flatMap(seed => Object.values(createBoard(map.id, seed, players).hexes)
      .filter(h => !terrains.includes(h.terrain) || !(h.number === null || Number.isInteger(h.number))).map(h => `${map.id} ${players}p ${h.id}`))));
    expect(bad).toEqual([]);
  });
});

describe('5–6 player games', () => {
  it.each([5, 6])('start with %i players, a 24-card bank and a 34-card deck', n => {
    const s = createGame(people(n), 'grandIsland', 3);
    expect(s.pairedTurns).toBe(true);
    expect(s.deck).toHaveLength(34);
    expect(s.deck.filter(c => c === 'knight')).toHaveLength(20);
    for (const r of RESOURCES) expect(s.bank[r]).toBe(24);
    expectCardsConserved(s);
  });
  it('rejects a 5-player game on a small map and a 4-player game on a big one', () => {
    expect(() => createGame(people(5), 'classic', 1)).toThrow();
    expect(() => createGame(people(4), 'grandIsland', 1)).toThrow();
    expect(() => createGame(people(7), 'grandIsland', 1)).toThrow();
  });
  it('keeps three- and four-player games on the base bank and deck', () => {
    const s = createGame(people(4), 'classic', 1);
    expect(s.pairedTurns).toBe(false);
    expect(s.deck).toHaveLength(25);
    expect(s.bank.brick).toBe(19);
  });

  it('plays a paired turn: roll, then a partner three seats on who cannot roll or trade with players', () => {
    let s = finishSetup(createGame(people(6), 'grandIsland', 3));
    expect(s.phase).toBe('roll');
    s = applyAction(s, 'p0', { type: 'roll', dice: [1, 1] });
    s = applyAction(s, 'p0', { type: 'endTurn' });
    expect(s.turn).toBe(3);
    expect(s.partnerOf).toBe(0);
    expect(s.phase).toBe('action');
    expect(s.dice).toEqual([1, 1]);
    s.players[3]!.hand.brick! += 1; s.bank.brick! -= 1;
    expect(() => applyAction(s, 'p3', { type: 'roll', dice: [2, 2] })).toThrow();
    expect(() => applyAction(s, 'p3', { type: 'offerTrade', give: { brick: 1 }, receive: { ore: 1 } })).toThrow('Trade unavailable');
    expect(legalActions(s, 'p3').some(a => a.type === 'offerTrade')).toBe(false);
    expect(() => applyAction(s, 'p0', { type: 'endTurn' })).toThrow();
    s = applyAction(s, 'p3', { type: 'endTurn' });
    expect(s.turn).toBe(1);
    expect(s.partnerOf).toBeUndefined();
    expect(s.phase).toBe('roll');
    s = applyAction(s, 'p1', { type: 'roll', dice: [1, 1] });
    s = applyAction(s, 'p1', { type: 'endTurn' });
    expect(s.turn).toBe(4);
  });
  it('lets the partner bank-trade and build, and wraps around five seats', () => {
    let s = finishSetup(createGame(people(5), 'grandIsland', 3));
    s = applyAction(s, 'p0', { type: 'roll', dice: [1, 1] });
    s = applyAction(s, 'p0', { type: 'endTurn' });
    expect(s.turn).toBe(3);
    s.players[3]!.hand.brick! += 4; s.bank.brick! -= 4;
    s = applyAction(s, 'p3', { type: 'bankTrade', give: 'brick', receive: 'ore', rate: 4 });
    expect(sumHand(s.players[3]!.hand)).toBeGreaterThan(0);
    s = applyAction(s, 'p3', { type: 'endTurn' });
    expect(s.turn).toBe(1);
    for (let i = 1; i < 5; i++) {
      s = applyAction(s, `p${s.turn}`, { type: 'roll', dice: [1, 1] });
      s = applyAction(s, `p${s.turn}`, { type: 'endTurn' });
      s = applyAction(s, `p${s.turn}`, { type: 'endTurn' });
    }
    expect(s.turn).toBe(0);
    expectCardsConserved(s);
    expectViewsHideSecrets(s);
    expect(playerView(s, 'p0').partnerOf).toBeUndefined();
  });
  it('ends the game the moment the player on turn reaches the target, before the partner plays', () => {
    let s = finishSetup(createGame(people(5), 'grandIsland', 3));
    s = applyAction(s, 'p0', { type: 'roll', dice: [1, 1] });
    s.players[0]!.hand.grain! += 2; s.players[0]!.hand.ore! += 3; s.bank.grain! -= 2; s.bank.ore! -= 3;
    s.targetScore = s.players[0]!.victoryPoints + 1;
    s = applyAction(s, 'p0', { type: 'upgradeCity', vertex: s.players[0]!.settlements[0]! });
    expect(s.winner).toBe('p0');
    expect(s.phase).toBe('finished');
  });
});
