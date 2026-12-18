import { describe, expect, it } from 'vitest';
import {
  COST, DEVELOPMENT_COUNTS, EXTENDED_DEVELOPMENT_COUNTS, PROGRESS, TRACKS, TRADERS_RULES, applyAction, createGame,
  legalRoadEdges, legalSettlementVertices, type GameState
} from '../src/index.js';
import { people } from './helpers.js';

const tally = (cards: readonly string[]) => cards.reduce<Record<string, number>>((n, c) => ({ ...n, [c]: (n[c] ?? 0) + 1 }), {});
const moduleState = (s: GameState, id: string) => (s.moduleState as Record<string, Record<string, unknown>>)[id]!;

function finishSetup(state: GameState) {
  while (state.phase.startsWith('setup')) {
    const id = state.players[state.turn]!.id;
    state = applyAction(state, id, state.phase === 'setupSettlement'
      ? { type: 'placeSettlement', vertex: legalSettlementVertices(state, id)[0]! }
      : { type: 'placeRoad', edge: legalRoadEdges(state, id)[0]! });
  }
  return state;
}

describe('development decks at game start', () => {
  it('base 3–4 players: 14 knights, 5 victory points, 2 of each progress card', () => {
    expect(DEVELOPMENT_COUNTS).toEqual({ knight: 14, victoryPoint: 5, roadBuilding: 2, yearPlenty: 2, monopoly: 2 });
    for (const n of [3, 4]) expect(tally(createGame(people(n), 'beginner', n).deck)).toEqual(DEVELOPMENT_COUNTS);
  });
  it('base 5–6 players: 20 knights, 5 victory points, 3 of each progress card', () => {
    expect(EXTENDED_DEVELOPMENT_COUNTS).toEqual({ knight: 20, victoryPoint: 5, roadBuilding: 3, yearPlenty: 3, monopoly: 3 });
    for (const n of [5, 6]) expect(tally(createGame(people(n), 'grandIsland', n).deck)).toEqual(EXTENDED_DEVELOPMENT_COUNTS);
  });
  it('Cities & Knights: three progress decks of 18, no development deck', () => {
    const s = createGame(people(3), 'beginner', 1, ['citiesKnights'], 'citiesKnights', 1);
    expect(s.deck).toHaveLength(0);
    const decks = moduleState(s, 'citiesKnights').decks as Record<string, string[]>;
    for (const t of TRACKS) expect(tally(decks[t]!)).toEqual(Object.fromEntries(PROGRESS[t].map(c => [c.id, c.copies])));
  });
  it('Traders & Barbarians scenario: 16 knights, 3 road building, 3 swift journey, 3 victory points', () => {
    const s = createGame(people(3), 'tb-traders', 1, ['tradersBarbarians'], 'tradersBarbarians', 1);
    expect(s.deck).toHaveLength(0);
    expect(tally(moduleState(s, 'tradersBarbarians').deck as string[])).toEqual(TRADERS_RULES.cards);
  });
});

describe('development deck conservation', () => {
  it('deck plus every hand keeps the starting composition while the whole deck is bought', () => {
    let s = finishSetup(createGame(people(4), 'beginner', 9));
    const buyerId = s.players[s.turn]!.id;
    while (s.deck.length) {
      s.phase = 'action';
      // The test pays for every card itself: only the development deck is under test here.
      s.players.find(p => p.id === buyerId)!.hand = { ...COST.development };
      s = applyAction(s, buyerId, { type: 'buyDevelopment' });
      expect(tally([...s.deck, ...s.players.flatMap(p => p.development)])).toEqual(DEVELOPMENT_COUNTS);
    }
    expect(s.players.find(p => p.id === buyerId)!.development).toHaveLength(25);
  });
});
