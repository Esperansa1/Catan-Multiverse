import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { EXPANSIONS, MAPS, SKINS, createGame, hooksFor, legalActions } from '@hex/rules';

vi.stubGlobal('location', new URL('http://localhost'));
const [{ SKIN_KINDS, skinArt, skinFile, skinKinds, skinPiece }, { skinParts }, { MODELS, assemble }] = await Promise.all([import('../src/skins'), import('../src/tabletopSkins'), import('../src/tabletopModels')]);
const asset = (path: string) => fileURLToPath(new URL(`../../../assets/${path}`, import.meta.url));

it.each(skinKinds)('every skin of the %s has a name, a picture and a model, and no file is left over', kind => {
  const ids: readonly string[] = SKINS[kind], { skins, piece } = SKIN_KINDS[kind];
  expect(ids[0]).toBe('classic'); expect(MODELS[piece]).toBeDefined(); expect(skinPiece(kind, 'classic')).toBe(piece);
  expect(Object.keys(skins).sort()).toEqual([...ids].sort());
  expect(new Set(ids.map(id => skinArt(kind, id))).size).toBe(ids.length);
  expect(readdirSync(asset(`skins/${kind}`)).sort()).toEqual(ids.slice(1).flatMap(id => [`${id}.glb`, `${id}.svg`]).sort());
});
it('every folder of skins belongs to a kind the host can choose', () => expect(readdirSync(asset('skins')).sort()).toEqual([...skinKinds].sort()));

/** As tall and wide as a hex has room for, in hex sides, and light enough for a slow computer. */
const TALLEST = .75, WIDEST = .42, MOST_CORNERS = 3 * 7000;
it.each(SKINS.robber.filter(id => id !== 'classic'))('the model of the %s stands on its hex as one painted piece', async id => {
  const file = readFileSync(asset(skinFile('robber', id, 'glb')));
  const model = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '');
  const shape = assemble(skinParts(model), '#ffffff'); shape.computeBoundingBox(); const { min, max } = shape.boundingBox!;
  expect(min.y).toBeCloseTo(0, 1); expect(max.y).toBeGreaterThan(.5); expect(max.y).toBeLessThan(TALLEST);
  expect(Math.max(-min.x, -min.z, max.x, max.z)).toBeLessThan(WIDEST);
  const corners = shape.getAttribute('position').count; expect(corners).toBeLessThan(MOST_CORNERS);
  for (const name of ['normal', 'color']) { const all = shape.getAttribute(name); expect(all.count, name).toBe(corners); expect(Array.from(all.array).every(Number.isFinite), name).toBe(true); }
  expect(new Set(Array.from(shape.getAttribute('color').array)).size).toBeGreaterThan(3);
});

it('the lobby offers a robber exactly where the rules have one to move', () => {
  const people = ['a', 'b', 'c'].map(id => ({ id, name: id }));
  const { used } = SKIN_KINDS.robber;
  expect(used(undefined, 'base')).toBe(true);
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
    const map = MAPS.find(m => m.expansions.includes(id) && m.scenario === scenario)?.id ?? 'classic';
    const game = createGame(people, map, 3, [id], scenario, 3); game.phase = 'robber';
    const moves = legalActions(game, 'a').some(action => action.type === 'moveRobber');
    // In Cities & Knights it only wakes up with the first attack.
    expect(used(id, scenario), `${id} ${scenario}`).toBe(id === 'citiesKnights' || moves && hooksFor(game).robberActive(game));
  }
});
