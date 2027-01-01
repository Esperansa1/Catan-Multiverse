import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { EXPANSIONS, GAME_SKINS, MAPS, createGame, hooksFor, legalActions, scenarioConfig } from '@hex/rules';

vi.stubGlobal('location', new URL('http://localhost'));
const [{ SKIN_KINDS, gameKinds, isOwn, playerKinds, skinArt, skinIds, skinModel, skinPiece }, { skinParts }, { MODELS, assemble }, { SEAT_COLORS }] = await Promise.all([import('../src/skins'), import('../src/tabletopSkins'), import('../src/tabletopModels'), import('../src/seats')]);
const asset = (path: string) => fileURLToPath(new URL(`../../../assets/${path}`, import.meta.url)), kinds = [...gameKinds, ...playerKinds], HEADINGS = ['falling', 'rising', 'vertical'] as const;

it.each(kinds)('every skin of the %s has a name, its pictures and a model, and no file is left over', kind => {
  const ids = skinIds(kind), { skins, piece } = SKIN_KINDS[kind];
  expect(ids[0]).toBe('classic'); expect(MODELS[piece]).toBeDefined(); expect(skinPiece(kind, 'classic')).toBe(piece);
  expect(Object.keys(skins).sort()).toEqual([...ids].sort()); expect(new Set(Object.values(skins).map(skin => skin.name)).size).toBe(ids.length);
  expect(new Set(ids.map(id => skinArt(kind, id, 'red'))).size).toBe(ids.length);
  const pictures = ids.slice(1).flatMap(id => (isOwn(kind) ? SEAT_COLORS : ['']).flatMap(seat => HEADINGS.map(heading => skinArt(kind, id, seat, heading))));
  // Only those from Blender have a file; the others are modelled in code.
  const models = ids.slice(1).filter(id => !MODELS[skinPiece(kind, id)]).map(id => skinModel(kind, id));
  expect(readdirSync(asset(`skins/${kind}`)).map(file => `/skins/${kind}/${file}`).sort()).toEqual([...new Set([...pictures, ...models])].sort());
});
it('every folder of skins belongs to a kind somebody can choose', () => expect(readdirSync(asset('skins')).sort()).toEqual([...kinds].sort()));

/** How tall and wide a piece is, in hex sides, and that it is one painted shape. */
function measure(shape: ReturnType<typeof assemble>) {
  shape.computeBoundingBox(); const { min, max } = shape.boundingBox!, corners = shape.getAttribute('position').count;
  for (const name of ['normal', 'color']) { const all = shape.getAttribute(name); expect(all.count, name).toBe(corners); expect(Array.from(all.array).every(Number.isFinite), name).toBe(true); }
  expect(new Set(Array.from(shape.getAttribute('color').array)).size).toBeGreaterThan(3);
  return { low: min.y, high: max.y, long: Math.max(-min.x, max.x), deep: Math.max(-min.z, max.z), faces: corners / 3 };
}
it.each(GAME_SKINS.robber.filter(id => id !== 'classic'))('the %s stands on its hex', async id => {
  const code = MODELS[skinPiece('robber', id)], size = measure(assemble(code ? code(false) : skinParts(await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(asset(skinModel('robber', id)))).buffer, '')), '#ffffff'));
  expect(size.low).toBeCloseTo(0, 1); expect(size.high).toBeGreaterThan(.5); expect(size.high).toBeLessThan(.75); expect(Math.max(size.long, size.deep)).toBeLessThan(.42); expect(size.faces).toBeLessThan(7000);
});
/** The room a piece has where it stands, and what a slow computer can draw as often as a game has it. */
const ROOM = {
  pirate: { high: .85, long: .65, deep: .5, faces: 3000 }, settlement: { high: .54, long: .26, deep: .23, faces: 2100 }, city: { high: .75, long: .38, deep: .24, faces: 1500 },
  // Figures stand on a road at .125, and only small things may stick out of it.
  road: { high: .17, long: .36, deep: .12, faces: 1200 }, ship: { high: .72, long: .55, deep: .18, faces: 2400 }
};
it.each(Object.entries(ROOM))('every %s fits where it stands', (kind, room) => {
  for (const id of skinIds(kind as keyof typeof ROOM)) { const size = measure(assemble(MODELS[skinPiece(kind as keyof typeof ROOM, id)]!(false), '#f21c1c'));
    for (const side of ['high', 'long', 'deep', 'faces'] as const) expect(size[side], `${id}: ${side}`).toBeLessThan(room[side]); }
});
it('a player\'s piece takes their colour, and a city is taller than any settlement, whatever their skins', () => {
  const shapeOf = (kind: typeof playerKinds[number], id: string, paint: string) => assemble(MODELS[skinPiece(kind, id)]!(false), paint);
  for (const kind of playerKinds) for (const id of skinIds(kind)) {
    const [red, blue] = ['#f21c1c', '#1c94ff'].map(paint => shapeOf(kind, id, paint)), at = red!.getAttribute('position'), [one, other] = [red!.getAttribute('color'), blue!.getAttribute('color')]; let own = 0, all = 0;
    for (let i = 0; i < at.count; i += 3) { const [ax, ay, az, bx, by, bz] = [1, 2].flatMap(k => [at.getX(i + k) - at.getX(i), at.getY(i + k) - at.getY(i), at.getZ(i + k) - at.getZ(i)]) as [number, number, number, number, number, number];
      const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); all += area; if (one.getX(i) !== other.getX(i)) own += area; }
    expect(own / all, `${kind} ${id}`).toBeGreaterThan(.4);
  }
  const high = (kind: 'city' | 'settlement') => skinIds(kind).map(id => measure(shapeOf(kind, id, '#ffffff')).high);
  expect(Math.min(...high('city'))).toBeGreaterThan(Math.max(...high('settlement')));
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
it('the lobby offers a pirate ship and ships exactly where a game has them', () => {
  for (const { id, scenarios } of EXPANSIONS) for (const scenario of scenarios) {
    expect(SKIN_KINDS.pirate.used(id, scenario), scenario).toBe(id === 'explorersPirates' || id === 'seafarers' && scenarioConfig(scenario).pirate);
    expect(SKIN_KINDS.ship.used(id, scenario), scenario).toBe(id === 'seafarers');
  }
  expect([SKIN_KINDS.pirate.used(undefined, 'base'), SKIN_KINDS.ship.used(undefined, 'base')]).toEqual([false, false]);
});
