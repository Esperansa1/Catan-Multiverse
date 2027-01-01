import { TorusGeometry, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, Shape, SphereGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The painted wooden pieces of the 3D table, in board units (a hex side is 1). A model stands on height 0 with its front towards
 * its player (z), or, when it belongs to an edge, with its front along it (x). It is one shape, coloured by its corners.
 */
export const WOOD = { oak: '#b9772f', dark: '#6b4320', rope: '#e2b469' } as const;
export const STONE = '#8d9097', IRON = '#b9c0ca', STEEL = '#e8edf2', NIGHT = '#20222b', CREAM = '#f7efdc', GOLD = '#f2b92c', LIT = '#ffd76a', FISH = '#58c4ee';
/** The seat's own colour, and what is made from it: a darker roof, a darkest foot that sets the piece off from the board, and a lit edge. */
export type Tone = 'paint' | 'roof' | 'foot' | 'light' | `#${string}`;
export type Part = readonly [BufferGeometry, Tone];
export type Point = readonly [number, number, number];
const TONES: Record<string, (paint: Color) => Color> = { paint: c => c, roof: c => c.multiplyScalar(.6), foot: c => c.multiplyScalar(.13), light: c => c.lerp(new Color('#fff'), .4) };

export const box = (width: number, height: number, depth: number, x = 0, y = 0, z = 0) => new BoxGeometry(width, height, depth).translate(x, y + height / 2, z);
export const disc = (radius: number, height: number, x = 0, y = 0, z = 0, sides = 20, top = radius * .94) => new CylinderGeometry(top, radius, height, sides).translate(x, y + height / 2, z);
export const ball = (radius: number, x: number, y: number, z = 0, wide = 1, high = 1, deep = 1) => new SphereGeometry(radius, 12, 8).scale(wide, high, deep).translate(x, y, z);
export const turned = (...profile: [number, number][]) => new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 20);
export const flat = (shape: BufferGeometry) => { const faces = shape.index ? shape.toNonIndexed() : shape; faces.computeVertexNormals(); return faces; };
/** A silhouette cut from a plank of this thickness, its edges broken so they catch the light. It stands with its side to the player. */
export function cut(points: readonly (readonly [number, number])[], thickness: number, z = 0, bevel = .01) {
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  return new ExtrudeGeometry(shape, { depth: thickness - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, z - thickness / 2 + bevel);
}
/** The same, lying down: x and -z on the table, from `y` up. */
export const slab = (points: readonly (readonly [number, number])[], height: number, y = 0, bevel = .01) => cut(points, height, height / 2, bevel).rotateX(-Math.PI / 2).translate(0, y, 0);
/** A smooth skin over rows of points; seen from outside, a row runs to the right and the rows follow upwards. */
function skin(rows: Point[][], closed = false) {
  const across = rows[0]!.length, faces: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (closed ? across : across - 1); j++) {
    const a = i * across + j, b = i * across + (j + 1) % across; faces.push(a, b, a + across, b, b + across, a + across);
  }
  const shape = new BufferGeometry(); shape.setAttribute('position', new Float32BufferAttribute(rows.flat(2), 3)); shape.setIndex(faces); shape.computeVertexNormals();
  return shape;
}
/** A round bar through these points, as thick at each as its radius says: arms, horns, poles, plumes. */
export function limb(points: Point[], radii: number[], sides = 8) {
  const at = points.map(p => new Vector3(...p)), rows: Point[][] = [];
  at.forEach((p, i) => {
    const along = at[Math.min(i + 1, at.length - 1)]!.clone().sub(at[Math.max(i - 1, 0)]!).normalize();
    const u = along.clone().cross(new Vector3(...Math.abs(along.z) > .9 ? [1, 0, 0] as const : [0, 0, 1] as const)).normalize(), v = along.clone().cross(u);
    const ring = (r: number) => Array.from({ length: sides }, (_, k): Point => { const a = k / sides * Math.PI * 2; return p.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).toArray(); });
    if (!i) rows.push(ring(0)); rows.push(ring(radii[i]!)); if (i === at.length - 1) rows.push(ring(0));
  });
  return skin(rows, true);
}
export const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);
/** Cloth hanging in the x-y plane: its edges by height, and how far it bulges to the front. `from` and `to` pick a stripe of it. */
export function cloth({ left, right, low, high, bulge, from = 0, to = 1, rows = 4 }: { left: (v: number) => number; right: (v: number) => number; low: number; high: number; bulge: (u: number, v: number) => number; from?: number; to?: number; rows?: number }) {
  const side = steps(8);
  return skin(steps(rows).map(step => { const v = from + (to - from) * step, at = (u: number, back: number): Point => [left(v) + (right(v) - left(v)) * u, low + (high - low) * v, bulge(u, v) - back];
    return [...side.map(u => at(u, 0)), ...[...side].reverse().map(u => at(u, .014))]; }), true);
}
/** A flag that waves from a pole at x = 0. */
export const flag = (x: number, y: number, width: number, height: number, z = 0) =>
  cloth({ left: () => x, right: v => x + width * (1 - .12 * v), low: y, high: y + height, bulge: u => z + Math.sin(u * 5.5) * .025 * u + .007 });
export const moved = (parts: Part[], x: number, y: number, z: number): Part[] => parts.map(([shape, tone]) => [shape.translate(x, y, z), tone]);
export const turnedBy = (parts: Part[], axis: 'X' | 'Y' | 'Z', angle: number): Part[] => parts.map(([shape, tone]) => [shape[`rotate${axis}`](angle), tone]);
const scaled = (parts: Part[], by: number): Part[] => parts.map(([shape, tone]) => [shape.scale(by, by, by), tone]);

/** Two slopes of roof over a gable that faces the player: `half` wide on each side, from the eaves up to the ridge. */
export function roof(half: number, eaves: number, ridge: number, depth: number, thick = .045) {
  return cut([[-half, eaves], [0, ridge], [half, eaves], [half, eaves + thick], [0, ridge + thick * 1.35], [-half, eaves + thick]], depth);
}
export const gable = (half: number, eaves: number, ridge: number, depth: number) => cut([[-half, 0], [half, 0], [half, eaves], [0, ridge], [-half, eaves]], depth);
/** A door with an arch, just proud of the wall behind it. */
export const door = (width: number, height: number, z: number, x = 0) => cut([[-1, 0], [1, 0], [1, .62], [.7, .9], [0, 1], [-.7, .9], [-1, .62]].map(([dx, dy]) => [x + dx! * width / 2, dy! * height] as const), .03, z, .004);
export const pane = (x: number, y: number, z: number, side = false) => box(side ? .02 : .055, .06, side ? .055 : .02, x, y, z);

export const settlement = (): Part[] => [
  [box(.36, .025, .34), 'foot'], [gable(.15, .19, .33, .28), 'paint'], [roof(.2, .15, .345, .36), 'roof'], [box(.03, .03, .37, 0, .385), 'light'],
  [door(.09, .13, .14), NIGHT], [pane(0, .215, .142), LIT], [pane(-.151, .07, 0, true), LIT], [pane(.151, .07, 0, true), LIT]
];
/** A tall house with a lower wing beside it, as on the flat board, and a chimney. */
export const city = (): Part[] => [
  [box(.64, .025, .36), 'foot'],
  ...moved([[gable(.135, .33, .47, .3), 'paint'], [roof(.18, .3, .485, .37), 'roof'], [box(.03, .03, .38, 0, .525), 'light'],
    [door(.09, .14, .15), NIGHT], [pane(0, .35, .152), LIT], [pane(-.06, .21, .152), LIT], [pane(.06, .21, .152), LIT], [pane(-.136, .2, 0, true), LIT]], -.15, 0, 0),
  [gable(.125, .17, .27, .31).rotateY(Math.PI / 2).translate(.145, 0, 0), 'paint'], [roof(.165, .145, .28, .32).rotateY(Math.PI / 2).translate(.165, 0, 0), 'roof'],
  [pane(.09, .075, .127), LIT], [pane(.2, .075, .127), LIT], [box(.07, .26, .07, .23, .17, -.06), 'paint'], [box(.09, .03, .09, .23, .43, -.06), 'foot']
];
export const PLANK = [[-.35, 0], [-.29, .075], [.29, .075], [.35, 0], [.29, -.075], [-.29, -.075]] as const;
/** A plank with pointed ends, on a dark line that sets it off from the tiles. */
export const road = (): Part[] => [
  [slab(PLANK, .03, 0, .002), 'foot'], [slab(PLANK.map(([x, z]) => [x * .955, z * .83] as const), .11, .01, .018), 'paint'],
  [slab(PLANK.map(([x, z]) => [x * .8, z * .3] as const), .012, .114, .004), 'light']
];
export const robber = (): Part[] => [
  [disc(.2, .03), '#0c0c10'], [turned([.18, .02], [.185, .06], [.13, .1], [.115, .14], [.15, .24], [.145, .33], [.085, .4], [.075, .43], [.115, .48], [.125, .55], [.085, .625], [0, .655]), '#3a3a45'],
  // A mask over the eyes: a robber from every side but the back.
  [new CylinderGeometry(.124, .121, .05, 20, 1, true, -1.15, 2.3).translate(0, .545, .004), '#c23b2e'], [ball(.016, -.045, .547, .113), CREAM], [ball(.016, .045, .547, .113), CREAM]
];

/** How far a hull goes under height 0: the water lies a little lower than the land. */
const DRAUGHT = .06;
/** A boat along x with its bow at x > 0: planks, rail, and a floor set into it. */
export function boat(length: number, width: number, height: number, hull: Tone, rail: Tone, deck: Tone): Part[] {
  const rows = steps(12).map(t => {
    const x = (t - .5) * 2 * length, w = Math.max(.004, width * (t < .4 ? .74 + .26 * Math.sin(t / .4 * Math.PI / 2) : Math.cos((t - .4) / .6 * Math.PI / 2) ** .75));
    return { x, w, top: height * (1 + 1.44 * (t - .42) ** 2), keel: -DRAUGHT + (t > .75 ? (t - .75) ** 2 * height * 6 : 0), inner: w * .76 };
  });
  const side = rows.map(({ x, w, top, keel }) => steps(10).map((s): Point => { const a = s * Math.PI; return [x, top - (top - keel) * Math.sin(a) ** .6, w * Math.cos(a)]; }));
  const middle: Point = [-length, rows[0]!.top * .6, 0];
  return [[skin(side), hull], [flat(skin([side[0]!.map(() => middle), side[0]!])), hull],
    ...[-1, 1].map((s): Part => [flat(skin(rows.map(({ x, w, top, inner }) => (s < 0 ? [[x, top, -w], [x, top, -inner]] : [[x, top, inner], [x, top, w]]) as Point[]))), rail]),
    [flat(skin(rows.map(({ x, top, inner }) => [[x, top, -inner], [x, top * .72, -inner], [x, top * .72, inner], [x, top, inner]] as Point[]))), deck]];
}
/** Wind fills the sail, and it is set aslant, so it shows whichever way its edge runs. */
const SAIL_TURN = Math.PI / 6;
export function rig(x: number, foot: number, height: number, wide: number, cloths: readonly { tone: Tone; from: number; to: number }[], pennant: Tone): Part[] {
  const low = foot + height * .26, high = foot + height * .9, half = (v: number) => wide * (1 - .38 * v);
  return moved([
    [limb([[0, foot - .08, 0], [0, foot + height, 0]], [.02, .013]), WOOD.oak],
    ...turnedBy([
      ...cloths.map(({ tone, from, to }): Part => [cloth({ left: v => -half(v), right: half, low, high, from, to, bulge: (u, v) => .015 + .13 * Math.sin(Math.PI * u) ** .8 * Math.sin(Math.PI * (.12 + .7 * v)) }), tone]),
      [limb([[-wide - .02, low, 0], [wide + .02, low, 0]], [.012, .012], 6), WOOD.oak], [limb([[-half(1) - .02, high, 0], [half(1) + .02, high, 0]], [.012, .012], 6), WOOD.oak]
    ], 'Y', SAIL_TURN),
    [flag(0, foot + height * .92, .13, .06), pennant]
  ], x, 0, 0);
}
const STRIPED = [{ tone: CREAM, from: 0, to: .3 }, { tone: 'paint', from: .3, to: .68 }, { tone: CREAM, from: .68, to: 1 }] as const;
export const ship = (): Part[] => [...boat(.36, .125, .14, 'paint', 'light', 'roof'), ...rig(-.02, .12, .5, .17, STRIPED, 'paint')];
/** Its mast stands aft, clear of the two holds. */
const tradeShip = (): Part[] => [...boat(.45, .15, .16, 'paint', 'light', 'roof'), ...rig(-.27, .13, .54, .16, STRIPED, 'paint'),
  ...[-.05, .14].map((x): Part => [box(.15, .015, .15, x, .115), NIGHT])];
export const pirateShip = (): Part[] => {
  const skull = turnedBy([[ball(.062, 0, 0, 0, 1, .95, .35), CREAM], [box(.06, .05, .03, 0, -.085), CREAM], [ball(.018, -.024, -.005, .018, 1, 1, .6), NIGHT], [ball(.018, .024, -.005, .018, 1, 1, .6), NIGHT]], 'X', -.05);
  return [...boat(.44, .165, .19, '#3c3a44', '#a5302c', '#6d4a2c'), ...rig(-.02, .17, .64, .23, [{ tone: '#26252d', from: 0, to: 1 }], '#c9302b'),
    ...moved(turnedBy(moved(skull, 0, .53, .15), 'Y', SAIL_TURN), -.02, 0, 0), ...[-.16, 0, .16].flatMap(x => [-1, 1].map((s): Part => [limb([[x, .13, s * .1], [x, .13, s * .19]], [.022, .022], 8), '#111116']))];
};

/** The longship that brings the barbarians: a dragon's head, shields along the rail, and oars. */
const barbarianShip = (): Part[] => [
  ...boat(.48, .15, .17, '#2f3a45', '#8a5a2b', WOOD.oak), ...rig(-.04, .14, .56, .23, steps(4).map((from, i) => ({ tone: i % 2 ? CREAM : '#c2243a', from: from * .8, to: from * .8 + .2 }) as const), '#c2243a'),
  [limb([[.4, .14, 0], [.5, .27, 0], [.5, .4, 0], [.54, .44, 0], [.63, .4, 0]], [.05, .042, .036, .045, .02]), '#2f3a45'], ...[-1, 1].flatMap((s): Part[] => [[ball(.012, .555, .465, s * .034), LIT], [new ConeGeometry(.014, .06, 5).rotateZ(.6).translate(.5, .49, s * .022), CREAM]]),
  [limb([[-.42, .16, 0], [-.54, .26, 0], [-.55, .36, 0], [-.49, .39, 0], [-.46, .34, 0]], [.045, .034, .026, .022, .012]), '#2f3a45'],
  ...[-.27, -.12, .03, .18].flatMap(x => [-1, 1].flatMap((s): Part[] => { const z = s * (x > .1 ? .135 : .155); return [
    [new CylinderGeometry(.05, .05, .02, 12).rotateX(Math.PI / 2).translate(x, .13, z), IRON], [ball(.018, x, .13, z + s * .012), '#c2243a'],
    [limb([[x + .06, .15, s * .1], [x + .02, .01, s * .29]], [.01, .01], 5), WOOD.oak], [ball(.03, x + .017, .005, s * .3, .7, .3, 1.4), WOOD.oak]]; }))
];

/** A ring of battlements that a city fits inside, open at the front for its door. */
function wall(): Part[] {
  const X = .37, Z = .26, thick = .06, high = .12, merlons: Part[] = [];
  const merlon = (x: number, z: number) => merlons.push([box(.07, .055, .07, x, high, z), 'light']);
  for (const x of [-.34, -.2, -.07, .07, .2, .34]) { merlon(x, -Z + thick / 2); if (Math.abs(x) > .1) merlon(x, Z - thick / 2); }
  for (const x of [-.34, .34]) for (const z of [-.08, .08]) merlon(x, z);
  return [[box(2 * X + .05, .025, 2 * Z + .05), 'foot'], [box(2 * X, high, thick, 0, 0, -Z + thick / 2), 'paint'],
    ...[-1, 1].flatMap((s): Part[] => [[box(thick, high, 2 * Z, s * (X - thick / 2)), 'paint'], [box(X - .09, high, thick, s * (X + .09) / 2, 0, Z - thick / 2), 'paint'], [box(.045, high + .07, .085, s * .11, 0, Z - thick / 2), 'roof']]), ...merlons];
}
/** A palace built around the city that earned it, a keep over its tall house and a hall over its wing, with golden domes. */
function metropolis(): Part[] {
  const dome = (r: number, x: number, y: number, z: number): Part[] => [[disc(r * 1.18, .03, x, y, z, 20, r * 1.18), 'light'], [turned([r, 0], [r * .97, r * .3], [r * .8, r * .62], [r * .5, r * .86], [r * .16, r], [r * .13, r * 1.3], [0, r * 1.75]).translate(x, y + .03, z), GOLD]];
  const X = -.155, battlement = (z: number) => [-.14, -.047, .047, .14].map((x): Part => [box(.05, .05, .05, X + x, .6, z), 'paint']);
  return [
    [box(.74, .025, .47), 'foot'], [box(.36, .57, .42, X), 'paint'], [box(.39, .035, .45, X, .565), GOLD], ...battlement(.19), ...battlement(-.19), [box(.37, .03, .43, X, .3), 'light'],
    [disc(.13, .12, X, .6, 0, 20, .13), 'paint'], ...dome(.12, X, .72, 0),
    [box(.33, .32, .37, .185), 'paint'], [box(.35, .03, .39, .185, .32), GOLD], ...[-.13, .13].map((z): Part => [box(.05, .05, .05, .32, .35, z), 'paint']),
    [disc(.095, .15, .2, .34, 0, 16, .095), 'paint'], ...dome(.085, .2, .49, 0),
    [door(.17, .24, .21, X), GOLD], [door(.115, .195, .222, X), NIGHT], ...[-.27, X, -.04].map((x): Part => [box(.05, .1, .02, x, .4, .211), LIT]), ...[.11, .2, .29].map((x): Part => [box(.045, .1, .02, x, .13, .186), LIT]),
    ...[-.1, .1].flatMap((z): Part[] => [[box(.02, .1, .05, X - .181, .4, z), LIT], [box(.02, .1, .045, .351, .13, z), LIT]])
  ];
}
/** A quay around the house that stands on this corner, with a landing towards the player. */
const harborSettlement = (): Part[] => [
  [disc(.38, .03, 0, 0, 0, 8), '#3d2411'], [disc(.36, .06, 0, 0, 0, 8), WOOD.oak], ...[-.24, -.08, .08, .24].map((z): Part => [box(.6, .004, .012, 0, .06, z), WOOD.dark]),
  [box(.24, .05, .2, 0, 0, .43), WOOD.oak], ...[.38, .46].map((z): Part => [box(.22, .004, .012, 0, .05, z), WOOD.dark]),
  ...([[-.11, .52], [.11, .52], [-.32, .1], [.32, -.1], [-.2, -.26]] as const).flatMap(([x, z]): Part[] => [[disc(.025, .13, x, 0, z, 8), WOOD.dark], [ball(.03, x, .135, z, 1, .6), 'paint']]),
  [box(.09, .09, .09, -.25, .06, .2), WOOD.rope], [box(.095, .015, .095, -.25, .1, .2), WOOD.dark], [disc(.045, .1, .26, .06, .19, 10, .045), WOOD.dark],
  [limb([[.31, .05, .06], [.31, .5, .06]], [.014, .012], 6), WOOD.dark], [flag(.31, .37, .16, .11, .06), 'paint']
];
/** The road that climbs over a river. */
function bridge(): Part[] {
  const half = .42, rise = (x: number) => .19 * (1 - (x / half) ** 2), along = steps(10).map(t => (t * 2 - 1) * half);
  const strip = (low: number, high: number, thick: number, z = 0) => cut([...along.map(x => [x, rise(x) + low] as const), ...[...along].reverse().map(x => [x, rise(x) + high] as const)], thick, z, .006);
  const pier = (s: number) => cut([[s * half, 0], [s * .24, 0], [s * .22, .07], [s * .15, .13], [s * .15, .18], [s * .3, .12], [s * half, .03]].map(([x, y]) => [x!, y!] as const), .24, 0, .006);
  return [[strip(0, .05, .25), 'paint'], [pier(1), 'roof'], [pier(-1), 'roof'], [strip(.05, .065, .15), WOOD.oak], ...[-.1, .1].map((z): Part => [strip(.05, .1, .035, z), 'light'])];
}

/** One chevron for each level, on a shield or a tabard of this half width. */
const chevrons = (half: number, count: number): Part[] => Array.from({ length: count }, (_, i): Part => { const y = half * (.62 - count * .13 - i * .4 + (count - 1) * .2), w = half * .58, t = half * .2;
  return [cut([[-w, y - w * .6], [0, y], [w, y - w * .6], [w, y - w * .6 + t], [0, y + t], [-w, y - w * .6 + t]], .02, .025, .002), CREAM]; });
/** The heater shield of a knight. */
const HEATER = [[-1, .85], [0, 1], [1, .85], [.92, -.1], [.6, -.65], [0, -1.05], [-.6, -.65], [-.92, -.1]] as const;
const shield = (half: number, count: number): Part[] => [
  [cut(HEATER.map(([x, y]) => [x * half, y * half * 1.2] as const), .03, 0, .006), CREAM], [cut(HEATER.map(([x, y]) => [x * half * .8, y * half * .96] as const), .03, .012, .006), 'paint'], ...chevrons(half, count)
];
const sword = (length: number): Part[] => [
  [cut([[-.018, 0], [.018, 0], [.018, length - .04], [0, length], [-.018, length - .04]], .016, 0, .003), STEEL], [box(.095, .02, .03, 0, -.01), GOLD], [limb([[0, -.07, 0], [0, 0, 0]], [.013, .013], 6), WOOD.dark]];
/**
 * What tells the three levels apart from afar: how tall, how broad a foot, and the muscles: half widths of the shoulders and the waist,
 * and how thick the upper arms, forearms and legs are. A plume comes with the second; a cape and gold with the third.
 */
const RANK = [
  { size: .92, foot: .15, shield: .085, blade: .2, chest: .07, waist: .06, upper: .024, lower: .021, leg: .03 }, { size: 1.06, foot: .165, shield: .1, blade: .26, chest: .1, waist: .07, upper: .037, lower: .03, leg: .036 },
  { size: 1.2, foot: .185, shield: .1, blade: .26, chest: .132, waist: .078, upper: .053, lower: .04, leg: .043 }] as const;
export const SKIN = '#e8a878'; const ABS = '#cf8a58';
export type Rank = typeof RANK[number];
/** What a skin of the knight wears instead of helmet, shirt and cape. The pose, the level's size and marks, and the arms stay. `over` lies over the torso. */
export interface Outfit { coat: Tone; sleeve: Tone; legs: Tone; hands: Tone; head: () => Part[]; over: (rank: Rank) => Part[] }
/** A knight: on their feet and flexing when active, at the top level without a shirt; sitting with sword and shield laid down when at rest. */
export function knight(level: 1 | 2 | 3, resting: boolean, outfit?: Outfit): Part[] {
  const rank = RANK[level - 1]!, { chest, waist, upper, lower, leg } = rank, top: Tone = outfit?.coat ?? (level > 2 && !resting ? SKIN : 'paint'), sleeve: Tone = outfit?.sleeve ?? (level > 2 ? SKIN : 'paint'), bare: Tone = outfit?.sleeve ?? (level > 1 ? SKIN : 'paint'), legging = outfit?.legs ?? IRON, short = !!outfit || level === 2, sink = resting ? .1 : 0, nod = resting ? .42 : 0;
  const head: Part[] = outfit?.head() ?? [
    [ball(.078, 0, .075), IRON], [disc(.084, .075, 0, 0, 0, 14, .08), IRON], [box(.115, .024, .03, 0, .06, .066), NIGHT], [box(.02, .1, .03, 0, .01, .072), IRON],
    ...level > 1 ? [[limb([[0, .14, .05], [0, .205, .015], [0, .215, -.05], [0, .16, -.115], [0, .06, -.145]], [.02, .034, .042, .036, .012]), 'paint']] as Part[] : [],
    ...level > 2 ? [[disc(.092, .032, 0, .085, 0, 14, .092), GOLD], ...[-1, 0, 1].map((i): Part => [new ConeGeometry(.018, .05, 4).translate(Math.sin(i * .8) * .085, .14, Math.cos(i * .8) * .085), GOLD])] as Part[] : []
  ];
  const torso: Part[] = [
    [turned([0, 0], [waist, 0], [waist, .05], [chest * .92, .12], [chest, .17], [chest * .7, .21], [0, .225]).scale(1, 1, .72), top],
    [disc(waist * 1.4, .06, 0, -.045, 0, 14, waist * 1.08), 'roof'], [disc(waist * 1.1, .024, 0, .012, 0, 14, waist * 1.1), WOOD.dark],
    ...level > 1 && !outfit ? [-1, 1].map((s): Part => [ball(chest * .52, s * chest * .45, .15, chest * .5, 1, .72, .36), top]) : [],
    ...top === SKIN ? [.05, .085].flatMap(y => [-1, 1].map((s): Part => [ball(.021, s * .023, y, waist * .72 + (y - .05) * .35, 1, .75, .6), ABS])) : [],
    ...moved(turnedBy(head, 'X', nod), 0, .225, resting ? .025 : 0),
    ...outfit ? outfit.over(rank) : level > 2 ? [[skin(steps(3).map(v => steps(6).map((u): Point => [(.5 - u) * (chest * 2.1 - .08 * v), -.09 + .28 * v, -.085 - .05 * (1 - v) - .025 * Math.sin(u * Math.PI)]))), 'roof']] as Part[] : []
  ];
  const arms = [-1, 1].flatMap((s): Part[] => {
    const shoulder: Point = [s * chest, .3, 0], elbow: Point = resting ? [s * (chest + .035), .2, .06] : [s * (chest + .115), .3, .01], hand: Point = resting ? [s * .06, .16, .13] : [s * (chest + .1), .43, .02];
    const half = shoulder.map((from, i) => (from + elbow[i]!) / 2) as [number, number, number];
    return [[limb([shoulder, elbow], [upper, lower]), bare], [limb([elbow, hand], [lower * 1.08, lower * .8]), bare], [ball(upper * 1.2, ...shoulder), sleeve], ...short ? [[limb([shoulder, half], [upper * 1.12, upper * 1.12]), 'paint'] as Part] : [],
      ...resting ? [] : [[ball(upper, half[0], half[1] + upper * .3, half[2], 1.15), short ? 'paint' : bare] as Part], [ball(lower * 1.35, ...hand), outfit?.hands ?? IRON]];
  });
  const legs: Part[] = resting
    ? [-1, 1].map((s): Part => [limb([[s * .05, .09, .02], [s * .06, .13, .12], [s * .06, .055, .17]], [leg, leg * .95, leg * .95]), legging])
    : [-1, 1].flatMap((s): Part[] => [[limb([[s * .055, .03, 0], [s * .045, .16, 0]], [leg, leg]), legging], [box(.06, .035, .1, s * .055, .025, .025), outfit ? NIGHT : IRON]]);
  const arm: Part[] = resting
    ? [...moved(turnedBy(turnedBy(sword(rank.blade), 'X', Math.PI / 2), 'Y', -Math.PI / 2.4), .13, .05, .2), ...moved(turnedBy(turnedBy(shield(rank.shield, level), 'X', -.5), 'Y', .5), .16, .12, .05)]
    : moved([[cut([[-.05, .05], [.05, .05], [.05, -.08], [0, -.115], [-.05, -.08]], .03, 0, .005), 'paint'], ...chevrons(.075, level)], 0, .12, waist * 1.1 + .015);
  return scaled([
    [disc(rank.foot + .02, .02), 'foot'], [disc(rank.foot, .045), resting ? 'roof' : 'light'], ...level > 2 ? [[disc(rank.foot * .94, .015, 0, .043), GOLD]] as Part[] : [],
    ...resting ? [[box(.16, .07, .12, 0, .03, -.03), WOOD.dark]] as Part[] : [], ...legs, ...moved(torso, 0, .13 - sink * .5, -.01), ...moved(arms, 0, -sink * .5, 0), ...arm
  ], rank.size);
}
/** A rider with a lance; the horse walks to the right, so its side shows. */
const rider = (): Part[] => [
  [disc(.2, .02).scale(1.15, 1, .72), 'foot'], [disc(.185, .045).scale(1.15, 1, .7), 'light'],
  [ball(.095, 0, .245, 0, 1.75, .95, .85), 'paint'], [limb([[.1, .27, 0], [.17, .36, 0], [.2, .43, 0]], [.075, .058, .05]), 'paint'], [limb([[.18, .435, 0], [.25, .4, 0], [.3, .365, 0]], [.05, .042, .03]), 'paint'],
  [limb([[.06, .33, 0], [.12, .43, 0], [.19, .49, 0]], [.02, .03, .016]), 'foot'], ...[-.025, .025].map((z): Part => [new ConeGeometry(.018, .05, 5).translate(.185, .5, z), 'paint']),
  [limb([[-.15, .28, 0], [-.22, .27, 0], [-.25, .14, 0]], [.02, .034, .01]), 'foot'],
  ...([[.11, .05], [.13, -.05], [-.11, .05], [-.09, -.05]] as const).flatMap(([x, z]): Part[] => [[limb([[x, .22, z], [x + .01, .13, z], [x, .05, z]], [.036, .024, .024]), 'paint'], [disc(.03, .025, x, .043, z, 8), NIGHT]]),
  [box(.13, .03, .17, -.01, .315), GOLD], ...[-1, 1].map((s): Part => [limb([[0, .34, s * .06], [.04, .24, s * .095], [.02, .17, s * .095]], [.03, .026, .026]), IRON]),
  [turned([0, 0], [.06, 0], [.05, .06], [.068, .13], [0, .17]).translate(-.01, .335, 0), 'light'], [ball(.058, -.01, .535), IRON], [disc(.063, .055, -.01, .48, 0, 12, .06), IRON], [box(.03, .02, .09, .04, .515), NIGHT],
  [limb([[-.1, .36, .1], [.28, .6, .1]], [.013, .012], 6), WOOD.oak], [limb([[.27, .594, .1], [.35, .644, .1]], [.028, .002], 6), STEEL], [limb([[-.01, .46, .06], [.04, .42, .1]], [.024, .022]), IRON]
];
const pawn = (r: number, body: Tone, foot: Tone): Part[] => [[disc(r * 1.12, .02), foot], [turned([r, .015], [r * 1.02, .05], [r * .8, .075], [r * .76, .1], [r * .92, .17], [r * .72, .25], [r * .4, .3], [0, .31]), body]];
const barbarian = (): Part[] => [
  ...pawn(.165, '#7f6350', '#1c1512'), [disc(.115, .05, 0, .235, 0, 14, .075), '#d8c7a4'], [ball(.085, 0, .36), '#e3a77c'], [ball(.055, 0, .315, .05, 1.1, 1, .7), '#a8431f'],
  [ball(.096, 0, .385, -.006, 1, .95), IRON], [disc(.102, .03, 0, .365, -.004, 16, .102), '#4b3a2e'], [box(.026, .085, .03, 0, .33, .092), IRON],
  ...[-1, 1].map((s): Part => [limb([[s * .08, .405, 0], [s * .155, .415, 0], [s * .195, .475, 0], [s * .185, .55, 0]], [.032, .029, .02, .003]), CREAM]),
  // An axe over the shoulder.
  [limb([[.15, .06, .09], [.15, .42, .06]], [.013, .013], 6), WOOD.dark], [cut([[0, .035], [.085, .07], [.105, 0], [.085, -.07], [0, -.035]], .025).translate(.15, .375, .065), STEEL], [limb([[.1, .23, 0], [.15, .2, .08]], [.034, .028]), '#7f6350']
];
const merchant = (): Part[] => [
  [disc(.2, .02), 'foot'], [turned([.185, .015], [.195, .06], [.165, .1], [.175, .17], [.12, .27], [.06, .33], [0, .34]), 'paint'], [ball(.082, 0, .4), '#efbd92'],
  [disc(.105, .04, 0, .43, 0, 16, .11), CREAM], [ball(.1, .015, .475, 0, 1.05, .5), CREAM], [limb([[-.06, .33, .05], [0, .29, .125], [.06, .33, .05]], [.018, .02, .018]), GOLD],
  ...[-1, 1].flatMap((s): Part[] => [[limb([[s * .11, .27, 0], [s * .19, .2, .05], [s * .1, .17, .17]], [.05, .048, .034]), 'roof'], [ball(.03, s * .09, .17, .18), '#efbd92']]),
  // The coin that everybody wants, tilted up to be seen.
  ...moved(turnedBy([[disc(.082, .03, 0, -.015, 0, 20, .082), GOLD], [disc(.055, .01, 0, .012, 0, 16), LIT]], 'X', 1.05), 0, .18, .2)
];
const flagpole = (): Part[] => [
  [disc(.15, .02), 'foot'], [disc(.13, .06, 0, 0, 0, 16), STONE], [limb([[0, .04, 0], [0, .58, 0]], [.02, .016]), WOOD.oak], [flag(0, .34, .29, .2), 'paint'], [ball(.03, 0, .59), GOLD]
];

const FISH_SHAPE = [[-.5, 0], [-.36, .16], [-.1, .24], [.14, .17], [.3, .05], [.5, .22], [.44, 0], [.5, -.22], [.3, -.05], [.14, -.17], [-.1, -.24], [-.36, -.16]] as const;
/** A fish lying on its side. */
const fish = (length: number, x: number, z: number, y: number, back = false): Part[] => moved(turnedBy([
  [slab(FISH_SHAPE.map(([fx, fz]) => [fx * length, fz * length] as const), .045, 0, .014), FISH], [ball(.05 * length, -.3 * length, .043, -.05 * length), NIGHT], [box(.02 * length, .006, .24 * length, -.16 * length, .044), '#2b88bd']], 'Y', back ? Math.PI : 0), x, y, z);
const COIN = .05;
const counter = (radius: number): Part[] => [[disc(radius + .015, .02, 0, 0, 0, 28), '#2a3a46'], [disc(radius, COIN, 0, 0, 0, 28), CREAM]];
const FISH_ROWS = [[{ length: .4, z: 0, back: false }], [{ length: .31, z: -.1, back: false }, { length: .31, z: .1, back: true }], [{ length: .25, z: -.15, back: false }, { length: .27, z: 0, back: true }, { length: .25, z: .15, back: false }]] as const;
const fishToken = (rows: typeof FISH_ROWS[number]): Part[] => [...counter(.27), ...rows.flatMap(({ length, z, back }) => fish(length, 0, z, COIN - .005, back))];
const GOODS: Record<string, () => Part[]> = {
  glass: () => [[turned([0, 0], [.085, 0], [.092, .02], [.09, .13], [.036, .19], [.034, .235], [0, .235]), '#19c6b4'], [disc(.046, .035, 0, .225, 0, 12, .046), '#8ff5e4'], [limb([[-.055, .04, .07], [-.055, .12, .07]], [.012, .012], 6), '#dffff8']],
  marble: () => [[box(.19, .14, .15).rotateY(.5), '#dfe7f0'], [box(.175, .01, .135, 0, .138).rotateY(.5), '#ffffff'], [box(.1, .085, .1, .02, .146).rotateY(-.2), '#c3cfdd']],
  sand: () => [[turned([0, 0], [.085, 0], [.105, .04], [.1, .1], [.075, .13], [.1, .155], [.085, .15]), '#c67a35'], [turned([.09, .148], [.05, .19], [0, .205]), '#ffd451']],
  tools: () => [[limb([[-.11, .03, .06], [.07, .03, -.09]], [.017, .015], 6), WOOD.oak], [box(.05, .05, .13).rotateY(.7).translate(.075, .01, -.095), '#6f7a86'],
    [slab([[-.12, .06], [.13, .03], [.13, -.02], [-.12, -.05]], .02, .035, .004).rotateY(-.75).translate(.005, .015, .02), STEEL], [box(.07, .04, .09).rotateY(-.75).translate(-.085, .02, -.085), WOOD.oak]]
};
const crew = (): Part[] => [
  ...pawn(.088, 'paint', 'foot'), [ball(.062, 0, .335), '#efbd92'], [ball(.067, 0, .35, -.006, 1, .85), 'paint'], [disc(.07, .025, 0, .338, -.004, 14, .07), 'light'], [limb([[-.05, .345, -.03], [-.1, .33, -.04], [-.125, .29, -.03]], [.02, .02, .006], 6), 'paint'],
  [limb([[.05, .13, .07], [.105, .19, .075], [.13, .27, .07], [.11, .34, .065]], [.013, .02, .017, .003], 6), STEEL], [box(.05, .015, .03, .055, .13, .07).rotateZ(-.15), GOLD]
];
const settler = (): Part[] => [
  ...pawn(.088, 'paint', 'foot'), [ball(.062, 0, .335), '#efbd92'], [disc(.115, .015, 0, .355, 0, 18, .11), 'roof'], [disc(.066, .055, 0, .365, 0, 14, .052), 'paint'],
  [box(.11, .13, .07, .01, .12, -.1), WOOD.oak], [limb([[-.05, .265, -.1], [.07, .265, -.1]], [.03, .03]), CREAM]
];
const crate = (): Part[] => [
  [box(.2, .12, .15), WOOD.oak], ...[.012, .085].map((y): Part => [box(.21, .022, .16, 0, y), WOOD.dark]), [box(.17, .01, .12, 0, .115), '#3b2210'],
  ...([[-.045, .2, .35], [.05, .19, -.3]] as const).map(([x, y, lean]): Part => [cut([[-.03, -.09], [.03, -.09], [.02, 0], [.065, .075], [0, .045], [-.065, .075], [-.02, 0]], .035, 0, .008).rotateZ(lean).translate(x, y, 0), FISH])
];
const spice = (): Part[] => [...scaled([[turned([0, 0], [.34, 0], [.46, .15], [.45, .4], [.3, .64], [.15, .74], [.16, .79], [.27, .98], [0, .9]), '#c98a3a'], [disc(.18, .07, 0, .72, 0, 12, .18), '#8a4b17']], .24),
  [limb([[-.045, .055, .108], [0, .075, .118], [.04, .125, .098]], [.006, .026, .02], 6), '#e23b22'], [limb([[.04, .125, .098], [.055, .15, .085]], [.01, .008], 6), '#3d8b34']];
/** Travels along x: a cover over the back, and an open bed in front where the load lies. */
function wagon(): Part[] {
  const hoop = (r: number) => steps(8).map(t => [Math.cos(t * Math.PI) * r, Math.sin(t * Math.PI) * r * .95] as const);
  const cover = (r: number, long: number, x: number) => cut(hoop(r), long, 0, .006).rotateY(Math.PI / 2).translate(x, .2, 0);
  return [
    [slab([[-.27, .15], [.27, .15], [.3, 0], [.27, -.15], [-.27, -.15]], .015, 0, .002), 'foot'],
    [box(.54, .025, .2, 0, .105), WOOD.dark], [box(.54, .075, .02, 0, .125, .105), 'paint'], [box(.54, .075, .02, 0, .125, -.105), 'paint'], [box(.02, .075, .2, -.26, .125), 'paint'], [box(.02, .06, .2, .26, .125), 'paint'], [box(.55, .018, .025, 0, .195, .108), 'light'], [box(.55, .018, .025, 0, .195, -.108), 'light'],
    [cover(.125, .3, -.115), CREAM], ...[-.255, -.115, .03].map((x): Part => [cover(.13, .025, x), '#cfc4ab']), [cover(.09, .02, .038), NIGHT],
    ...[-.16, .16].flatMap(x => [-1, 1].flatMap((s): Part[] => [[new CylinderGeometry(.08, .08, .028, 14).rotateX(Math.PI / 2).translate(x, .08, s * .135), WOOD.dark], [new CylinderGeometry(.058, .058, .034, 14).rotateX(Math.PI / 2).translate(x, .08, s * .135), WOOD.rope], [ball(.022, x, .08, s * .152), WOOD.dark]]))
  ];
}
/** A cave in a heap of rocks, its mouth towards the player. */
function lair(): Part[] {
  const rock = (r: number, x: number, y: number, z: number, high: number, tone: Tone): Part => [flat(new IcosahedronGeometry(r, 1).scale(1, high, .9).rotateY(x * 9)).translate(x, y, z), tone];
  const mouth = (half: number, high: number) => steps(8).map(t => [Math.cos(t * Math.PI) * half, Math.sin(t * Math.PI) ** .8 * high] as const);
  return [
    [disc(.38, .02, 0, 0, 0, 12).scale(1, 1, .8), NIGHT], rock(.25, 0, .12, -.08, 1.15, '#8b8f97'), rock(.17, -.22, .08, -.02, 1.1, '#767a83'), rock(.18, .21, .07, -.03, 1, '#9a9ea6'), rock(.13, -.1, .3, -.08, .9, '#a3a7af'), rock(.09, .27, .04, .13, 1, '#6d717a'), rock(.08, -.29, .04, .12, 1, '#8b8f97'),
    [cut(mouth(.165, .27), .1, .12), '#5d616b'], [cut(mouth(.125, .22), .03, .165, .004), '#07070b'], ...[-.045, .045].map((x): Part => [ball(.013, x, .12, .182), LIT])
  ];
}

/** A ring that lies on the board; with six `sides` it follows a hex. */
const ring = (radius: number, thick: number, y: number, sides = 32) => new TorusGeometry(radius, thick, 6, sides).rotateZ(Math.PI / 6).rotateX(-Math.PI / 2).scale(1, .7, 1).translate(0, y, 0);
/** Places to choose: an empty corner or edge, the one chosen, a whole hex, and a piece that can do something now. */
const CHOICES: Record<string, () => Part[]> = {
  spot: () => [[disc(.19, .03), CREAM], [ring(.19, .03, .03), GOLD]], spot_chosen: () => [[disc(.21, .05), GOLD], [ring(.21, .035, .05), CREAM]],
  rope: () => [[ring(.77, .065, .03, 6), '#4a2c0b'], [ring(.77, .045, .07, 6), '#fff3a0']], cue: () => [[ring(.34, .024, .03), LIT]]
};
/** What the tracks of Cities & Knights are made of. */
const TRACK: Record<string, () => Part[]> = {
  stone: () => [[disc(.185, .05), 'foot'], [disc(.165, .03, 0, .045), 'paint']], buoy: () => [[disc(.12, .06), '#2b1a0a'], [disc(.105, .03, 0, .055), 'paint']],
  climber: () => [[disc(.058, .11, 0, 0, 0, 14, .036), 'paint'], [ball(.05, 0, .14), 'paint']],
  watchtower: () => [[disc(.46, .05), '#c9a568'], [disc(.24, .5, 0, .04, 0, 10, .19), '#b4b9c2'], [disc(.26, .1, 0, .52, 0, 10, .26), '#d3d7dd'],
    ...Array.from({ length: 6 }, (_, i): Part => { const a = i / 3 * Math.PI; return [box(.08, .09, .08, Math.sin(a) * .21, .62, Math.cos(a) * .21), '#d3d7dd']; }),
    [disc(.075, .16, 0, .05, .2, 10, .07), '#4a2c0b'], [box(.03, .5, .03, 0, .6), WOOD.dark], [box(.28, .16, .02, .15, .93), '#c8192c']]
};

/** Every piece there is a model for, by the name the board gives it. `eased` is a knight at rest, or goods without their counter. */
export const MODELS: Record<string, (eased: boolean) => Part[]> = {
  settlement, city, road, robber, ship, ep_ship: tradeShip, pirate_ship: pirateShip, barbarian_ship: barbarianShip, wall, metropolis, harbor_settlement: harborSettlement, bridge,
  knight_level1: resting => knight(1, resting), knight_level2: resting => knight(2, resting), knight_level3: resting => knight(3, resting), defender: () => knight(1, false), tb_knight: rider, barbarian, merchant, wagon, lair, island_bonus: flagpole,
  ...Object.fromEntries(FISH_ROWS.map((rows, i) => [`fish_token_${i + 1}`, () => fishToken(rows)])),
  ...Object.fromEntries(Object.entries(GOODS).map(([kind, goods]) => [`commodity_${kind}`, (bare: boolean) => bare ? goods() : [...counter(.18), ...moved(goods(), 0, COIN, 0)]])),
  cargo_crew: crew, cargo_settler: settler, cargo_fish: crate, cargo_spice: spice, ...CHOICES, ...TRACK
};

export const toneOf = (tone: Tone, paint: string) => TONES[tone]?.(new Color(paint)) ?? new Color(tone);
/** One shape of all the parts, painted with this seat colour. */
export function assemble(parts: Part[], paint: string): BufferGeometry {
  return mergeGeometries(parts.map(([shape, tone]) => {
    const plain = shape.index ? shape.toNonIndexed() : shape; plain.deleteAttribute('uv');
    const color = toneOf(tone, paint), count = plain.getAttribute('position').count;
    return plain.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [color.r, color.g, color.b]).flat(), 3));
  }));
}
