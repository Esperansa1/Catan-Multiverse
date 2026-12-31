import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { EXPANSIONS, MAPS, ROBBERS, createGame, hooksFor, legalActions } from '@hex/rules';

vi.stubGlobal('location', new URL('http://localhost'));
const [{ hasRobber }, { robberParts }, { assemble }] = await Promise.all([import('../src/constants'), import('../src/tabletopRobbers'), import('../src/tabletopModels')]);

/** As tall and wide as a hex has room for, in hex sides, and light enough for a slow computer. */
const TALLEST = .75, WIDEST = .42, MOST_CORNERS = 3 * 7000;
it.each(ROBBERS.filter(id => id !== 'classic'))('the model of the %s stands on its hex as one painted piece', async id => {
  const file = readFileSync(fileURLToPath(new URL(`../../../assets/robbers/${id}.glb`, import.meta.url)));
  const model = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
  const shape = assemble(robberParts(model), '#ffffff'); shape.computeBoundingBox(); const { min, max } = shape.boundingBox!;
  expect(min.y).toBeCloseTo(0, 1); expect(max.y).toBeGreaterThan(.5); expect(max.y).toBeLessThan(TALLEST);
  expect(Math.max(-min.x, -min.z, max.x, max.z)).toBeLessThan(WIDEST);
  const corners = shape.getAttribute('position').count; expect(corners).toBeLessThan(MOST_CORNERS);
  for (const name of ['normal', 'color']) { const all = shape.getAttribute(name); expect(all.count, name).toBe(corners); expect(Array.from(all.array).every(Number.isFinite), name).toBe(true); }
  expect(new Set(Array.from(shape.getAttribute('color').array)).size).toBeGreaterThan(3);
});

it('the lobby offers a robber exactly where the rules have one to move', () => {
  const people = ['a', 'b', 'c'].map(id => ({ id, name: id }));
  expect(hasRobber(undefined, 'base')).toBe(true);
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
    const map = MAPS.find(m => m.expansions.includes(id) && m.scenario === scenario)?.id ?? 'classic';
    const game = createGame(people, map, 3, [id], scenario, 3); game.phase = 'robber';
    const moves = legalActions(game, 'a').some(action => action.type === 'moveRobber');
    // In Cities & Knights it only wakes up with the first attack.
    expect(hasRobber(id, scenario), `${id} ${scenario}`).toBe(id === 'citiesKnights' || moves && hooksFor(game).robberActive(game));
  }
});
