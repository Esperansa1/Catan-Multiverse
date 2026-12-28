import { BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, MeshStandardMaterial, Quaternion, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from '@hex/rules';
import { hexPoints } from './art';
import { robberAt } from './Board';

/** The landscape that stands on the tiles of the 3D table, in board units. Each kind of prop is one shape, drawn once for the whole board. */
type Point = readonly [number, number];
type Triple = readonly [number, number, number];
/** One colour, or two that blend from the foot of a part to its top. */
type Paint = string | readonly [string, string];

const part = (shape: BufferGeometry, paint: Paint, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0], stretch: Triple = [1, 1, 1]) => {
  const solid = shape.index ? shape.toNonIndexed() : shape, spots = solid.getAttribute('position'), [low, high] = (typeof paint === 'string' ? [paint, paint] : paint).map(color => new Color(color)) as [Color, Color];
  solid.computeBoundingBox(); const { min, max } = solid.boundingBox!, colors = new Float32Array(spots.count * 3), mix = new Color();
  for (let i = 0; i < spots.count; i++) mix.lerpColors(low, high, (spots.getY(i) - min.y) / (max.y - min.y || 1)).toArray(colors, i * 3);
  solid.setAttribute('color', new Float32BufferAttribute(colors, 3)); solid.deleteAttribute('uv');
  return solid.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...stretch)));
};
const box = (width: number, height: number, depth: number) => new BoxGeometry(width, height, depth).translate(0, height / 2, 0);
const cone = (radius: number, height: number, sides = 8) => new ConeGeometry(radius, height, sides, 1, true).translate(0, height / 2, 0);
const post = (top: number, foot: number, height: number, sides = 8) => new CylinderGeometry(top, foot, height, sides).translate(0, height / 2, 0);
const dome = (radius: number, height: number) => new SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(radius, height, radius);
/** A gable roof over a house of this size. */
const gable = (width: number, height: number, depth: number) => new CylinderGeometry(1, 1, width, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, .5, 0).scale(1, height / 1.5, depth / Math.sqrt(3));
const lathe = (points: readonly Point[], sides = 10) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), sides);

const SNOW = '#f7fbff';
/** A rocky peak: rings of facets pushed in and out, snow above a ragged line. */
function peak(radius: number, height: number, at: Triple, wobble: number): BufferGeometry {
  const rock = new ConeGeometry(radius, height, 8, 5, true).translate(0, height / 2, 0), spots = rock.getAttribute('position');
  for (let i = 0; i < spots.count; i++) {
    const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)], around = Math.round(Math.atan2(x, z) * 4 / Math.PI + 8) % 8, ring = Math.round(y / height * 5);
    const push = ring === 0 || ring === 5 ? 1 : 1 + .24 * Math.sin(around * 2.4 + ring * 1.7 + wobble); spots.setXYZ(i, x * push, y + (ring % 5 ? .012 * Math.sin(around * 3.1 + ring) : 0), z * push);
  }
  const facets = rock.toNonIndexed(); facets.computeVertexNormals(); const colors: number[] = [], places = facets.getAttribute('position');
  for (let i = 0; i < places.count; i += 3) {
    const middle = (places.getY(i) + places.getY(i + 1) + places.getY(i + 2)) / 3 / height, color = new Color(middle > .62 + .09 * Math.sin(i * 1.3 + wobble) ? SNOW : '#6f7c88').lerp(new Color('#a9b4bd'), middle > .62 ? 0 : middle);
    for (let j = 0; j < 3; j++) colors.push(...color.toArray());
  }
  facets.setAttribute('color', new Float32BufferAttribute(colors, 3)); facets.deleteAttribute('uv');
  return facets.translate(...at);
}
const stem = (x: number, z: number, height: number, lean = 0) => [part(post(.007, .009, height, 5), ['#4f6b1f', '#7f9a35'], [x, 0, z], [0, 0, lean])];
const ear = (x: number, z: number) => [part(new CylinderGeometry(.03, .014, .085, 5, 1, true).translate(0, .0425, 0), ['#a86a12', '#e0a028'], [x, 0, z]), part(new SphereGeometry(.036, 5, 3), ['#e9a925', '#ffe08a'], [x, .105, z], [0, 0, 0], [1, 1.35, 1])];
const tower = (x: number, z: number, radius: number, height: number) => [part(post(radius, radius * 1.08, height, 10), ['#a9b4c0', '#eef1f4'], [x, 0, z]), part(post(radius * 1.28, radius * 1.1, .035, 10), '#ffffff', [x, height, z]), part(cone(radius * 1.3, radius * 1.9, 10), ['#2c4f86', '#4f86cc'], [x, height + .035, z])];
const crate = (x: number, y: number, z: number, size: number, turn = 0) => part(box(size, size, size), ['#aebdca', '#fbfdff'], [x, y, z], [0, turn, 0]);

/**
 * Every kind of prop. `radius` is the room it takes on the ground. `sway` is how far it may turn away from the viewer's side; without it any way.
 * Nothing is taller than half a hex side, so no prop hides the number or the corners behind it.
 */
const PROPS: Record<string, { radius: number; sway?: number; build: () => BufferGeometry[] }> = {
  fir: { radius: .085, build: () => [part(post(.016, .02, .05, 6), '#6b3f1d'), part(cone(.092, .13, 9), ['#17552f', '#2f8b48'], [0, .035, 0]), part(cone(.074, .12, 9), ['#1c6437', '#3aa155'], [0, .11, 0]), part(cone(.054, .11, 9), ['#237542', '#62c274'], [0, .185, 0])] },
  peaks: { radius: .22, sway: .35, build: () => [peak(.165, .46, [.01, 0, -.04], 0), peak(.115, .29, [-.105, 0, .06], 2), peak(.105, .23, [.11, 0, .055], 4)] },
  peak: { radius: .125, build: () => [peak(.125, .25, [0, 0, 0], 1)] },
  boulder: { radius: .06, build: () => [part(new DodecahedronGeometry(.055), ['#75828d', '#c8d1d8'], [0, .022, 0], [.4, 0, .2], [1.1, .75, .9])] },
  clay: { radius: .19, build: () => [part(dome(.19, .1), ['#a8471f', '#d9733c']), part(dome(.12, .075), ['#c9622f', '#f0995f'], [.03, .06, -.02])] },
  bricks: { radius: .17, sway: .3, build: () => [part(box(.31, .02, .13), '#7a4a22'),
    ...[[-1, 0, 1], [-.5, .5], [-1, 0, 1], [-.5, .5]].flatMap((row, y) => row.map(x => part(box(.094, .042, .11), (x * 2 + y) % 3 ? ['#a83c1f', '#d1552f'] : ['#bf5230', '#ea7c50'], [x * .1, .02 + y * .046, 0])))] },
  hill: { radius: .19, build: () => [part(dome(.19, .075), ['#7fae22', '#b9da55'])] },
  sheep: { radius: .115, build: () => [part(new IcosahedronGeometry(.075, 1), ['#cfc8b8', '#ffffff'], [-.01, .095, 0], [0, 0, 0], [1.25, .95, .95]), part(new IcosahedronGeometry(.035, 0), '#ffffff', [.075, .15, 0]), part(new SphereGeometry(.034, 7, 5), '#3b3230', [.1, .115, 0], [0, 0, -.5], [1.25, .95, .85]),
    ...[[-.055, .035], [-.055, -.035], [.04, .035], [.04, -.035]].map(([x, z]) => part(box(.016, .045, .016), '#3b3230', [x!, 0, z!]))] },
  wheat: { radius: .15, sway: .06, build: () => [-.08, 0, .08].flatMap(z => [-.1, -.033, .033, .1].flatMap(x => ear(x, z))) },
  sheaf: { radius: .05, build: () => ear(0, 0) },
  windmill: { radius: .13, sway: .3, build: () => [part(post(.062, .1, .25, 10), ['#dcc391', '#fff6de']), part(cone(.08, .085, 10), ['#a82318', '#e8503a'], [0, .25, 0]), part(box(.05, .085, .02), '#6b3f1d', [0, 0, .088]),
    part(new SphereGeometry(.02, 6, 5), '#6b3f1d', [0, .25, .095]), ...[0, 1, 2, 3].flatMap(arm => { const turn = arm * Math.PI / 2 + .45; return [part(box(.012, .18, .01), '#7a4a22', [0, .25, .092], [0, 0, turn]), part(box(.045, .13, .006), ['#efe3c4', '#ffffff'], [-Math.sin(turn) * .05 + Math.cos(turn) * .022, .25 + Math.cos(turn) * .05 + Math.sin(turn) * .022, .096], [0, 0, turn])]; })] },
  dune: { radius: .18, sway: .5, build: () => [part(dome(.18, .055), ['#d3b06a', '#fbe8b4'], [0, 0, 0], [0, 0, 0], [1, 1, .62])] },
  cactus: { radius: .13, sway: .6, build: () => [part(new CapsuleGeometry(.036, .2, 3, 8), ['#2d7a37', '#6cbf55'], [0, .135, 0]), ...[[-1, .13, .07], [1, .095, .09]].flatMap(([side, y, up]) => [part(new CapsuleGeometry(.022, .06, 2, 7), '#3f8f42', [side! * .05, y!, 0], [0, 0, Math.PI / 2]), part(new CapsuleGeometry(.022, up!, 2, 7), ['#3f8f42', '#6cbf55'], [side! * .088, y! + up! / 2, 0])])] },
  gold: { radius: .14, build: () => [part(new DodecahedronGeometry(.1), ['#5f564c', '#978a7a'], [0, .02, 0], [.3, .2, 0], [1.25, .6, 1.1]), ...([[-.06, .075, .03, .05], [.055, .08, .035, .055], [0, .135, -.02, .06], [-.01, .06, .085, .038], [.02, .085, -.085, .042]] as const).map(([x, y, z, size], i) => part(new DodecahedronGeometry(size), ['#e08a00', '#ffe45c'], [x, y, z], [i, i * 2, 0]))] },
  nugget: { radius: .045, build: () => [part(new DodecahedronGeometry(.036), ['#e08a00', '#ffe45c'], [0, .024, 0])] },
  cloud: { radius: .19, sway: .5, build: () => ([[0, .07, 0, .105], [-.1, .045, .02, .075], [.105, .05, .01, .08], [.03, .04, .075, .07], [-.03, .05, -.07, .07]] as const).map(([x, y, z, size]) => part(new SphereGeometry(size, 10, 7), ['#a9bccb', '#ffffff'], [x, y, z], [0, 0, 0], [1, .8, .95])) },
  reeds: { radius: .07, build: () => [[-.03, 0, .19, .12], [.01, .02, .24, 0], [.035, -.015, .17, -.14]].flatMap(([x, z, height, lean]) => [...stem(x!, z!, height!, lean), part(new CapsuleGeometry(.016, .045, 2, 6), ['#7a3b14', '#b5602a'], [x! - Math.sin(lean!) * height! * .92, height! * .9, z!], [0, 0, lean!])]) },
  snag: { radius: .07, build: () => [part(post(.012, .026, .22, 6), ['#4a3420', '#7a5a3a']), part(post(.006, .012, .11, 5), '#6b4e31', [0, .11, 0], [0, 0, .8]), part(post(.006, .012, .09, 5), '#6b4e31', [0, .15, 0], [.3, 0, -.8])] },
  bush: { radius: .1, build: () => [part(new IcosahedronGeometry(.075, 1), ['#2f7a2c', '#74bf46'], [0, .05, 0], [0, 0, 0], [1.2, .9, 1]), ...[[.05, .1, .05], [-.05, .085, .06], [.01, .115, -.04], [-.075, .06, -.02]].map(([x, y, z]) => part(new ConeGeometry(.016, .055, 5), ['#ff5a2a', '#c81e1e'], [x!, y!, z!], [Math.PI, 0, .3]))] },
  chili: { radius: .15, sway: .3, build: () => [part(lathe([[0, 0], [.012, .02], [.035, .1], [.055, .2], [.055, .25], [.03, .28], [0, .285]]), ['#c4161c', '#ff5630'], [-.12, .04, 0], [0, 0, -.75]), part(cone(.045, .035, 7), ['#3f9a35', '#2c7a2a'], [.065, .235, 0], [0, 0, -.75]), part(post(.008, .012, .06, 5), '#3f9a35', [.085, .25, 0], [0, 0, -.3])] },
  castle: { radius: .22, sway: .15, build: () => [part(box(.27, .12, .2), ['#97a3b0', '#dfe5ea']), ...[-.1, -.035, .035, .1].map(x => part(box(.03, .025, .02), '#ffffff', [x, .12, .09])), part(box(.07, .085, .02), '#2b3442', [0, 0, .095]), part(box(.14, .24, .1), ['#a9b4c0', '#f4f6f8'], [0, 0, -.03]), part(cone(.1, .09, 4), ['#2c4f86', '#4f86cc'], [0, .24, -.03], [0, Math.PI / 4, 0]),
    ...[[-.135, .09], [.135, .09], [-.135, -.09], [.135, -.09]].flatMap(([x, z]) => tower(x!, z!, .042, .16))] },
  stall: { radius: .15, sway: .15, build: () => [part(box(.24, .07, .08), ['#8a4f1c', '#d08a3a'], [0, 0, .04]), ...[[-.11, .07], [.11, .07], [-.11, -.07], [.11, -.07]].map(([x, z]) => part(box(.014, .18, .014), '#7a4a22', [x!, 0, z!])),
    ...[0, 1, 2, 3, 4, 5].map(i => part(box(.044, .012, .19), i % 2 ? '#ffffff' : '#d9342b', [-.11 + i * .044, .19, .005], [.35, 0, 0])), ...[-.07, 0, .07].map((x, i) => part(new SphereGeometry(.018, 6, 4), ['#f2b632', '#4fae3a', '#d9542b'][i]!, [x, .08, .045]))] },
  marble: { radius: .2, sway: .3, build: () => [crate(0, 0, .02, .17, .2), crate(-.115, 0, -.05, .13, -.1), crate(.12, 0, -.05, .14, .1), crate(-.02, .17, -.01, .1, .6), crate(.02, 0, -.13, .12, 0), crate(.13, .14, -.05, .08, .4)] },
  block: { radius: .08, build: () => [crate(0, 0, 0, .1)] },
  hut: { radius: .17, sway: .2, build: () => [part(box(.24, .12, .17), ['#c99a5c', '#f5dcae']), part(gable(.27, .1, .22), ['#8c2f17', '#cf5730'], [0, .12, 0]), part(box(.05, .15, .05), ['#7d3a20', '#a9512f'], [.07, .11, -.03]), part(post(.035, .035, .012, 10), '#ffb02e', [-.03, .055, .082], [Math.PI / 2, 0, 0]), part(box(.045, .08, .01), '#5c3417', [.065, 0, .084])] },
  bottle: { radius: .085, build: () => [part(lathe([[0, 0], [.07, 0], [.078, .02], [.078, .11], [.03, .165], [.026, .21], [.038, .215], [.038, .235], [.02, .235]], 12), ['#0b8c86', '#5ff0df']), part(post(.02, .02, .025, 8), '#a9743b', [0, .228, 0])] },
  hall: { radius: .22, sway: .15, build: () => [part(box(.38, .025, .25), ['#a98a5e', '#d9bd8c']), part(box(.33, .025, .2), ['#c2a473', '#ecd3a5'], [0, .025, 0]), part(box(.24, .13, .1), ['#8a6a45', '#a98a5e'], [0, .05, -.02]), ...[-.13, -.065, 0, .065, .13].map(x => part(post(.015, .018, .13, 8), ['#e3cda1', '#fff3d6'], [x, .05, .075])),
    part(box(.33, .025, .2), ['#d9bd8c', '#fff0cd'], [0, .18, 0]), part(gable(.19, .08, .36), ['#b8945f', '#f1d9ab'], [0, .205, 0], [0, Math.PI / 2, 0])] },
  cypress: { radius: .055, build: () => [part(post(.01, .012, .04, 5), '#6b3f1d'), part(lathe([[0, 0], [.035, .03], [.046, .09], [.032, .17], [0, .24]], 8), ['#1f6636', '#5db865'], [0, .03, 0])] },
  fish: { radius: .13, sway: .5, build: () => [part(new SphereGeometry(.1, 10, 7), ['#e9fbff', '#4bb8e6'], [0, .1, 0], [0, 0, .5], [1.1, .52, .38]), part(new ConeGeometry(.055, .08, 4), '#2b93c9', [-.115, .045, 0], [0, 0, -1.05], [1, 1, .35]), part(new ConeGeometry(.03, .05, 4), '#2b93c9', [-.02, .155, 0], [0, 0, .5], [1, 1, .3]),
    part(new SphereGeometry(.011, 5, 4), '#14303f', [.07, .145, .026]), part(new CylinderGeometry(.1, .125, .012, 14).translate(0, .006, 0), '#d6f3fa', [-.04, 0, 0], [0, 0, 0], [1, 1, .7])] }
};

/** What stands on each tile, by the name of its art or else its terrain: a kind, how many, and where it would rather be than anywhere. Earlier ones choose first. */
type Wish = readonly [kind: string, count: number, spots?: readonly Point[]];
const BACK: Point = [-.03, -.3], TOP: Point = [0, -.55], LEFT: Point = [-.52, .17], RIGHT: Point = [.52, .17];
const RELIEF: Record<string, readonly Wish[]> = {
  lumber: [['fir', 15]],
  ore: [['peaks', 1, [BACK, TOP]], ['peak', 2, [LEFT, RIGHT, TOP]], ['boulder', 6]],
  brick: [['clay', 1, [BACK, TOP]], ['bricks', 1, [RIGHT, LEFT]], ['clay', 1, [LEFT, TOP]], ['bricks', 1, [TOP]]],
  wool: [['sheep', 1, [BACK]], ['sheep', 1, [LEFT]], ['sheep', 1, [RIGHT]], ['sheep', 1], ['hill', 1, [TOP]]],
  grain: [['windmill', 1, [BACK, TOP]], ['wheat', 2, [LEFT, RIGHT]], ['sheaf', 9]],
  desert: [['cactus', 1, [BACK, TOP]], ['dune', 3, [LEFT, RIGHT, TOP]], ['cactus', 1], ['boulder', 1]],
  gold: [['gold', 3, [TOP, LEFT, RIGHT]], ['nugget', 7]],
  fog: [['cloud', 7]],
  tile_lake: [['reeds', 2, [LEFT, RIGHT]], ['fir', 5], ['reeds', 1]],
  tile_swamp: [['snag', 1, [BACK]], ['reeds', 5], ['hill', 1, [TOP]]],
  tile_castle: [['castle', 1, [[-.05, -.24], BACK]], ['fir', 8]],
  tile_castle_market: [['stall', 1, [[.02, -.24]]], ['castle', 1, [[-.4, -.2]]]],
  tile_quarry: [['marble', 1, [BACK]], ['block', 3]],
  tile_glassworks: [['hut', 1, [BACK]], ['bottle', 2, [[-.45, -.1]]]],
  tile_council: [['hall', 1, [BACK]], ['cypress', 4, [LEFT, RIGHT]]],
  tile_shoal: [['fish', 2, [BACK, [-.45, 0]]]],
  tile_spice: [['chili', 1, [[0, -.38]]], ['bush', 4, [LEFT, RIGHT]]]
};
/** A river crosses producing land, so its hexes keep the relief of their terrain, beside the water. */
export const RIVER = 'river_overlay';

/** Ground that stays free, from the middle of a hex: x, y and radius. */
type Free = readonly [number, number, number];
const robber = robberAt({ x: 0, y: 0 });
const TOKEN_ROOM: Free = [0, .36, .31], ROBBER_ROOM: Free = [robber.x, robber.y, .19];
/** `OFFSET.merchant` in ck.tsx, and where barbarians land in tb.tsx. No game has both, and neither comes to a tile with art of its own. */
const MERCHANT_ROOM: Free = [-.44, -.24, .18], BARBARIAN_ROOM: Free = [0, -.4, .18];
/** What else stands on some tiles: pirate lairs, the sign of an unexplored region, the goods a market wants, and the numbers and signs of tabletopMarks.ts. */
const OTHER_ROOM: Record<string, readonly Free[]> = { gold: [[0, -.1, .2]], fog: [[0, 0, .2]], tile_castle_market: [[-.21, .35, .22], [.21, .35, .22]], tile_quarry: [[0, .35, .22]], tile_glassworks: [[0, .35, .22]], tile_lake: [[0, 0, .48]], tile_shoal: [[.42, .3, .15]], tile_spice: [[0, 0, .24], [-.25, .25, .1], [.35, .25, .1]], tile_swamp: [[.45, .45, .1]] };
/** Pieces and the discs that offer a place stand on corners and in the middle of edges. */
const EDGE = .2, EDGE_MIDDLE = .26, CORNER = .3, INNER = Math.sqrt(3) / 2;
/** The middle of the river's band, as `river_overlay.svg` draws it, in hex sides from the middle. */
const CORNERS = hexPoints(0, 0).split(' ').map(point => point.split(',').map(Number) as [number, number]);
const river = (() => { const bend = (a: Point, b: Point, c: Point, d: Point) => Array.from({ length: 9 }, (_, i) => { const t = i / 8, s = 1 - t; return [0, 1].map(k => s ** 3 * a[k]! + 3 * s * s * t * b[k]! + 3 * s * t * t * c[k]! + t ** 3 * d[k]!) as [number, number]; });
  return [...bend([-.865, 0], [-.45, 0], [-.4, -.42], [0, 0]), ...bend([0, 0], [.4, .42], [.45, 0], [.865, 0])]; })();
const RIVER_WIDTH = .13;

export interface Prop { kind: string; x: number; y: number; size: number; turn: number; shade: number }
/** What a tile's place in the game says about it. `barbarians`: they land on this board. */
export interface Tile { id: string; terrain: string; art?: string; barbarians?: boolean }
/** Whether nothing else needs the ground within `radius` of a spot of this tile. */
export function isFree({ terrain, art, barbarians }: Tile, x: number, y: number, radius: number): boolean {
  const own = art && art !== RIVER, key = own ? art : terrain;
  const taken = [...key === 'fog' ? [] : [TOKEN_ROOM, ROBBER_ROOM], ...own || key === 'fog' ? [] : [barbarians ? BARBARIAN_ROOM : MERCHANT_ROOM], ...OTHER_ROOM[key] ?? []];
  return taken.every(([a, b, r]) => Math.hypot(x - a, y - b) >= r + radius)
    && CORNERS.every(([a, b]) => Math.hypot(x - a, y - b) >= CORNER + radius)
    && [0, 1, 2].every(i => Math.abs(x * Math.cos(i * Math.PI / 3) + y * Math.sin(i * Math.PI / 3)) + radius <= INNER - EDGE)
    && CORNERS.every(([a, b], i) => { const [c, d] = CORNERS[(i + 1) % 6]!; return Math.hypot(x - (a + c) / 2, y - (b + d) / 2) >= EDGE_MIDDLE + radius; })
    && (art !== RIVER || river.every(([a, b]) => Math.hypot(x - a, y - b) >= RIVER_WIDTH + radius));
}
const TRIES = 60, SIZES = [1, .85, .7, .55] as const;
/** Props this near the far corner are lower, so a piece on it stays in sight. */
const FAR = { y: -.42, size: .75 } as const;

/** The props of one tile. The same tile always gets the same ones, so a board does not change between redraws. */
export function reliefOf(tile: Tile): Prop[] {
  const random = seededRandom([...tile.id].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261)), share = () => random.int(1000) / 1000;
  const props: (Prop & { radius: number })[] = [];
  for (const [kind, count, wishes = []] of RELIEF[tile.art && tile.art !== RIVER ? tile.art : tile.terrain] ?? []) for (let i = 0; i < count; i++) {
    const { radius, sway = Math.PI } = PROPS[kind]!;
    const put = () => { for (const fit of SIZES) for (let at = 0; at < (wishes.length || TRIES); at++) {
      const wish = wishes[at], shift = () => (share() - .5) * (wish ? .04 : 1.4), x = (wish?.[0] ?? 0) + shift(), y = (wish?.[1] ?? 0) + shift(), size = fit * (y < FAR.y ? FAR.size : 1) * (.88 + .12 * share()), room = radius * size;
      if (!isFree(tile, x, y, room) || props.some(other => Math.hypot(other.x - x, other.y - y) < (other.radius + room) * .92)) continue;
      props.push({ kind, x, y, size, turn: (share() * 2 - 1) * sway, shade: .88 + .16 * share(), radius: room }); return; } };
    put();
  }
  return props;
}

const shapes = new Map<string, BufferGeometry>();
export const propShape = (kind: string) => shapes.get(kind) ?? shapes.set(kind, mergeGeometries(PROPS[kind]!.build())).get(kind)!;
export const PROP_KINDS = Object.keys(PROPS), RELIEF_KEYS = Object.keys(RELIEF);

/** Puts the landscape of all tiles in `ground`: one mesh for each kind of prop, and each of them a job for `soon`. */
export function layRelief(ground: Group, tiles: readonly (Tile & { x: number; y: number; height: number })[], soon: (job: () => void) => void) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .78 });
  const kinds = new Map<string, (Prop & { height: number })[]>();
  for (const tile of tiles) for (const prop of reliefOf(tile)) { const all = kinds.get(prop.kind) ?? []; kinds.set(prop.kind, all); all.push({ ...prop, x: tile.x + prop.x, y: tile.y + prop.y, height: tile.height }); }
  const up = new Vector3(0, 1, 0);
  for (const [kind, all] of kinds) soon(() => {
    const mesh = new InstancedMesh(propShape(kind), material, all.length); mesh.castShadow = mesh.receiveShadow = true; ground.add(mesh);
    all.forEach(({ x, y, height, size, turn, shade }, i) => { mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(x, height, y), new Quaternion().setFromAxisAngle(up, turn), new Vector3(size, size, size))); mesh.setColorAt(i, new Color(shade, shade, shade)); });
  });
}
