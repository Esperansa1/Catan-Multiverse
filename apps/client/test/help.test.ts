import { describe, expect, it, vi } from 'vitest';
import { EXPANSIONS, MAPS, applyAction, createGame, hooksFor, legalActions, playerView, scenarioConfig, seededRandom } from '@hex/rules';
import type { SelfPlayer, VisibleGame } from '../src/types';

vi.stubGlobal('location', new URL('http://localhost'));
const [{ helpFor, developmentText }, { whyNot }] = await Promise.all([import('../src/help'), import('../src/Dock')]);

describe('how to play', () => {
  it('explains every expansion and every scenario, with real numbers', () => {
    for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
      const topics = helpFor(id, scenario);
      expect(topics.length, `${id} ${scenario}`).toBe(scenario === 'citiesKnights' ? 2 : 3);
      expect(new Set(topics.map(topic => topic.title)).size).toBe(topics.length);
      expect(topics.map(topic => topic.title)).not.toContain(undefined);
      expect(JSON.stringify(topics)).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(JSON.stringify(helpFor(undefined, 'classic', 3, 9))).toContain('more than 9 cards discards half');
    expect(helpFor(undefined, 'classic')).toHaveLength(1);
    expect(helpFor(undefined, 'classic', 5)).toHaveLength(2);
  });
});

it('the guide of a scenario agrees with the rules about the robber, the pirate, the awards and the bank', () => {
  const people = ['a', 'b', 'c'].map(id => ({ id, name: id }));
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
    const map = MAPS.find(m => m.expansions.includes(id) && m.scenario === scenario)?.id ?? 'classic';
    const game = createGame(people, map, 3, [id], scenario, 3), hooks = hooksFor(game), awards = hooks.awards(game), text = JSON.stringify(helpFor(id, scenario));
    const says = { road: text.includes('The longest road, of'), army: text.includes('The largest army, of'), robber: text.includes('After a 7 you move the robber'),
      pirate: text.includes('you may move the pirate instead'), rate: text.includes('The bank swaps 4') };
    // Cities & Knights has a robber that wakes up later, and a pirate fleet moves by itself.
    const robber = id !== 'citiesKnights' && id !== 'explorersPirates' && scenario !== 'pirateIslands' && hooks.robberActive(game);
    expect(says, `${id} ${scenario}`).toEqual({ road: awards.longestRoad, army: awards.largestArmy, robber,
      pirate: id === 'seafarers' && scenario !== 'pirateIslands' && scenarioConfig(scenario).pirate, rate: playerView(game, 'nobody').bankRates.brick === 4 });
  }
});

it('the text on a knight card agrees with the scenario about the pirate and the warships', () => {
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
    const text = developmentText('knight', scenario), warships = scenario === 'pirateIslands';
    expect({ robber: text.includes('robber'), pirate: text.includes('the pirate'), warships: text.includes('warship') }, scenario)
      .toEqual({ robber: !warships, pirate: id === 'seafarers' && !warships && scenarioConfig(scenario).pirate, warships });
    expect(developmentText('roadBuilding', scenario).includes('ships'), scenario).toBe(id === 'seafarers');
  }
  expect(developmentText('knight')).toContain('Move the robber, then');
});

it('a greyed-out button says why', () => {
  const people = ['a', 'b', 'c'].map(id => ({ id, name: id })), random = seededRandom(3);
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
