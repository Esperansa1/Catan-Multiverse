import { describe, expect, it, vi } from 'vitest';
import { EXPANSIONS, applyAction, createGame, legalActions, playerView, seededRandom } from '@hex/rules';
import type { SelfPlayer, VisibleGame } from '../src/types';

vi.stubGlobal('location', new URL('http://localhost'));
const [{ helpFor }, { whyNot }] = await Promise.all([import('../src/help'), import('../src/Dock')]);

describe('how to play', () => {
  it('explains every expansion and every scenario, with real numbers', () => {
    for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
      const topics = helpFor(id, scenario);
      expect(topics.length, `${id} ${scenario}`).toBe(scenario === 'citiesKnights' ? 2 : 3);
      expect(new Set(topics.map(topic => topic.title)).size === topics.length || scenario === id).toBe(true);
      expect(JSON.stringify(topics)).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(helpFor(undefined, 'classic')).toHaveLength(1);
    expect(helpFor(undefined, 'classic', 5)).toHaveLength(2);
  });
});

it('a greyed-out button says why', () => {
  const people = ['a', 'b', 'c'].map(id => ({ id, name: id, color: '#fff' })), random = seededRandom(3);
  let game = createGame(people, 'classic', 3, [], undefined, 3);
  const why = (viewer: string, cost?: Record<string, number>, left?: number) => { const view = playerView(game, viewer) as VisibleGame;
    return whyNot(view, view.players[view.turn]!.id === viewer, view.players.find(p => p.id === viewer) as SelfPlayer | undefined, cost, left); };
  expect(why('a')).toBe('Finish the current step first');
  while (game.phase !== 'roll') { const player = game.players[game.turn]!.id; game = applyAction(game, player, legalActions(game, player)[0]!, random); }
  const me = game.players[game.turn]!, other = game.players.find(p => p !== me)!.id;
  expect(why(me.id)).toBe('Roll the dice first');
  expect(why(other)).toBe('Wait for your turn');
  expect(why('nobody')).toBe('You are watching');
  game.phase = 'action'; me.hand = { brick: 0, lumber: 1, wool: 0, grain: 0, ore: 1 };
  expect(why(me.id, { brick: 1, lumber: 1 })).toBe('You need 1 brick more');
  expect(why(me.id, { grain: 2, ore: 3 })).toBe('You need 2 grain and 2 ore more');
  expect(why(me.id, { lumber: 1 })).toBe('No free place for it now');
  expect(why(me.id, { lumber: 1 }, 0)).toBe('None left in your supply');
});
