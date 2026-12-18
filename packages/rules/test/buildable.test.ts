import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalRoadEdges, legalSettlementVertices, playerView, type GameState } from '../src/index.js';
import { people } from './helpers.js';

function finishSetup(state: GameState) {
  while (state.phase.startsWith('setup')) {
    const id = state.players[state.turn]!.id;
    state = applyAction(state, id, state.phase === 'setupSettlement'
      ? { type: 'placeSettlement', vertex: legalSettlementVertices(state, id)[0]! }
      : { type: 'placeRoad', edge: legalRoadEdges(state, id)[0]! });
  }
  return state;
}

describe('buildable spots in the player view', () => {
  it('lists spots the viewer could build on with enough cards, for the viewer only', () => {
    const s = finishSetup(createGame(people(3), 'beginner', 4));
    s.phase = 'action';
    const me = s.players[s.turn]!, other = s.players.find(p => p.id !== me.id)!;
    for (const id of Object.keys(me.hand)) { s.bank[id] = (s.bank[id] ?? 0) + (me.hand[id] ?? 0); me.hand[id] = 0; }

    const own = playerView(s, me.id).legal;
    expect(own.roads).toEqual([]);
    expect(own.cities).toEqual([]);
    expect(own.buildable.roads.length).toBeGreaterThan(0);
    expect(own.buildable.cities).toEqual(me.settlements);
    expect(own.buildable.roads).toEqual(legalRoadEdges({ ...s, players: s.players.map(p => p.id === me.id ? { ...p, hand: { brick: 1, lumber: 1 } } : p) }, me.id));

    const theirs = playerView(s, other.id).legal;
    expect(theirs.buildable).toEqual({ settlements: [], roads: [], cities: [] });
    // Nothing about the viewer's hand leaks through the spot lists.
    expect(JSON.stringify(theirs)).not.toContain(me.settlements[0]!);
  });

  it('is empty outside the action phase', () => {
    const s = finishSetup(createGame(people(3), 'beginner', 4));
    expect(s.phase).toBe('roll');
    expect(playerView(s, s.players[s.turn]!.id).legal.buildable).toEqual({ settlements: [], roads: [], cities: [] });
  });
});
