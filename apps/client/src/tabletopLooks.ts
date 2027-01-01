import { ConeGeometry, CylinderGeometry, IcosahedronGeometry, LatheGeometry, TorusGeometry, Vector2 } from 'three';
import { CREAM, GOLD, LIT, MODELS, NIGHT, PLANK, SKIN, STEEL, STONE, WOOD, ball, boat, box, city, cloth, cut, disc, door, flag, flat, gable, knight, limb, moved, pane, pirateShip, rig, road, robber, roof, settlement, ship, slab, steps, turned, turnedBy, type Outfit, type Part, type Point, type Tone } from './tabletopModels';

/**
 * The skins that are modelled here and not in Blender: every one a player can choose for their own pieces, because `paint` makes them their
 * colour, and some of the host's. `scripts/skin-pictures.ts` draws the flat pictures from them. Most of a player's piece is in their
 * colours, and a city stays taller or wider than any settlement, whatever its skin.
 */
const SNOW = '#f3f8ff', LEAF = '#3f9142', MOSS = '#2f6f38', INK = '#0c0c10';
const BULBS = ['#ffd84a', '#ff5a4a', '#4ad0ff', '#8be35a'] as const, PETALS = ['#ff8fc0', '#ffe14d', '#ffffff', '#c58bff'] as const;

/** A small round thing, such as a bulb or a flower, of 20 triangles: a table has many. */
const bead = (radius: number, x: number, y: number, z: number, tone: Tone): Part => [flat(new IcosahedronGeometry(radius, 0)).translate(x, y, z), tone];
const beads = (points: readonly Point[], tones: readonly Tone[], radius: number): Part[] => points.map(([x, y, z], i) => bead(radius, x, y, z, tones[i % tones.length]!));
/** `count` points along a line, both ends included. */
const along = (from: Point, to: Point, count: number): Point[] => steps(count - 1).map(t => from.map((v, i) => v + (to[i]! - v) * t) as unknown as Point);
const both = (parts: (side: 1 | -1) => Part[]): Part[] => [...parts(-1), ...parts(1)];
const cone = (radius: number, height: number, x: number, y: number, z: number, sides = 16) => new ConeGeometry(radius, height, sides).translate(x, y + height / 2, z);
const star = (radius: number, x: number, y: number, z: number): Part =>
  [cut(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2, r = i % 2 ? radius * .45 : radius; return [x + Math.sin(a) * r, y + Math.cos(a) * r] as const; }), .03, z, .004), GOLD];
/** A low heap, of snow or leaves. */
const heap = (radius: number, x: number, z: number, tone: Tone, y = .02, high = .5): Part => [new IcosahedronGeometry(radius, 1).scale(1, high, 1).translate(x, y, z), tone];
/** Snow on both slopes of a roof whose upper side runs from `edge` at `half` up to `ridge`; it leaves the eaves in their colour. */
const snowcap = (half: number, edge: number, ridge: number, depth: number, thick = .035) => { const reach = .7, low = ridge - (ridge - edge) * reach, x = half * reach;
  return cut([[-x, low - .006], [0, ridge - .006], [x, low - .006], [x + .008, low + thick * .7], [0, ridge + thick * 1.25], [-x - .008, low + thick * .7]], depth); };
const lattice = (length: number, width: number): Part[] => [[box(.018, length, .014), WOOD.oak], [box(width, length * .72, .01, width / 2, length * .26, 0), CREAM], ...[.3, .52, .74, .96].map((t): Part => [box(width, .01, .016, width / 2, length * t), WOOD.oak])];

/* Settlements: a foot of at most .4 by .4 and under .5 tall. */
const SETTLEMENTS: Record<string, () => Part[]> = {
  snowy: () => [...settlement(), [snowcap(.2, .195, .405, .37), SNOW], heap(.07, -.17, .14, SNOW), heap(.05, -.18, -.12, SNOW), heap(.06, .17, -.14, SNOW),
    ...moved([[ball(.048, 0, .04), SNOW], [ball(.034, 0, .105), SNOW], bead(.01, 0, .105, .036, '#ff8a24'), [disc(.03, .012, 0, .13, 0, 10), NIGHT], [disc(.019, .035, 0, .138, 0, 10), NIGHT]], .185, 0, .16)],
  lights: () => [...settlement(), ...both(s => beads([...along([s * .2, .165, .19], [s * .03, .335, .19], 5), ...along([s * .2, .165, -.19], [s * .03, .335, -.19], 5), ...along([s * .205, .175, .12], [s * .205, .175, -.12], 3)], BULBS, .017)), star(.055, 0, .42, .19),
    [new TorusGeometry(.03, .012, 5, 10).translate(0, .155, .16), LEAF], bead(.012, 0, .125, .17, '#ff5a4a')],
  flowers: () => [...settlement(), ...both(s => [heap(.06, s * .15, .15, LEAF, .03, .8), heap(.05, s * .17, .02, MOSS, .03, .9), heap(.055, s * .16, -.13, LEAF, .03, .9), [box(.02, .03, .09, s * .162, .035), WOOD.oak],
    ...beads([[s * .13, .085, .185], [s * .185, .07, .15], [s * .15, .09, .13], [s * .2, .07, .03], [s * .18, .1, -.01], [s * .19, .08, -.13]], PETALS, .018)]),
    ...beads([[-.13, .28, .1], [-.08, .33, -.03], [-.16, .25, -.1], [.07, .345, .12], [.14, .27, 0], [.1, .31, -.12]], PETALS, .021), [limb([[-.15, .02, .15], [-.13, .13, .152], [-.15, .2, .16], [-.07, .27, .19]], [.012, .014, .014, .006], 5), LEAF]],
  /** Broad stripes from the point of the roof to the ground. */
  tent: () => [[disc(.2, .025, 0, 0, 0, 16), 'foot'], ...Array.from({ length: 12 }, (_, i): Part => [new LatheGeometry([[.175, .02], [.165, .17], [.205, .15], [.2, .185], [.1, .28], [0, .385]].map(([x, y]) => new Vector2(x, y)), 1, i / 6 * Math.PI, Math.PI / 6), i % 3 === 1 ? CREAM : i % 3 ? 'roof' : 'paint']),
    [door(.1, .13, .165), NIGHT], [limb([[0, .36, 0], [0, .46, 0]], [.01, .008], 5), WOOD.oak], [flag(0, .4, .11, .06), 'light']],
  windmill: () => [[disc(.19, .025, 0, 0, 0, 12), 'foot'], [flat(new CylinderGeometry(.095, .155, .28, 8)).rotateY(Math.PI / 8).translate(0, .16, 0), 'paint'], [disc(.125, .02, 0, .285, 0, 12, .125), 'light'], [turned([.115, 0], [.1, .05], [.055, .095], [0, .115]).translate(0, .3, 0), 'roof'],
    [door(.075, .12, .14), NIGHT], [pane(0, .19, .122), LIT], [limb([[0, .33, .08], [0, .33, .17]], [.016, .016], 6), WOOD.dark], [ball(.024, 0, .33, .172), GOLD],
    ...moved([0, 1, 2, 3].flatMap(i => turnedBy(lattice(.18, .055), 'Z', i * Math.PI / 2 + .5)), 0, .33, .165)],
  mushroom: () => [[disc(.17, .025, 0, 0, 0, 14), 'foot'], [turned([.12, .02], [.125, .06], [.095, .15], [.1, .22]), CREAM], [turned([.1, .19], [.2, .2], [.21, .225], [.19, .29], [.13, .355], [.06, .385], [0, .39]), 'paint'], [disc(.185, .02, 0, .185, 0, 16, .2), 'roof'],
    ...([[0, .305, .175], [.145, .27, .12], [-.14, .29, .1], [.09, .365, .02], [-.05, .37, .07], [-.1, .34, -.09], [.13, .31, -.1], [0, .28, -.185]] as const).map(([x, y, z], i): Part => [ball(i % 2 ? .026 : .035, x, y, z, 1, .7, 1), CREAM]),
    [door(.08, .12, .12), NIGHT], [pane(.075, .13, .085), LIT], heap(.045, -.15, .1, LEAF, .02), heap(.035, .15, .1, LEAF, .02)],
  treehouse: () => [[disc(.18, .02, 0, 0, 0, 12), 'foot'], [disc(.165, .03, 0, .01, 0, 12), 'paint'], [limb([[0, 0, 0], [.01, .1, 0], [0, .2, 0]], [.062, .042, .05], 8), WOOD.dark], ...both(s => [[limb([[0, .1, 0], [s * .12, .185, .02]], [.024, .018], 6), WOOD.dark]]),
    ...([[.12, -.09, .3, -.1], [.11, .1, .29, -.11], [.09, 0, .39, -.12]] as const).map(([r, x, y, z]): Part => [flat(new IcosahedronGeometry(r, 1)).translate(x, y, z), LEAF]),
    [box(.33, .022, .28, 0, .18, .02), WOOD.oak], ...moved([[gable(.115, .125, .2, .2), 'paint'], [roof(.155, .095, .205, .26, .035), 'roof'], [door(.07, .1, .1), NIGHT], [pane(0, .13, .102), LIT]], 0, .2, .02),
    ...[-.022, .022].map((x): Part => [box(.01, .19, .012, x, 0, .175), WOOD.rope]), ...[.03, .075, .12, .165].map((y): Part => [box(.05, .01, .012, 0, y, .177), WOOD.rope])],
  teapot: () => [[disc(.16, .025, 0, 0, 0, 16), 'foot'], [turned([.1, .02], [.15, .07], [.165, .14], [.145, .215], [.09, .26]), 'paint'], [disc(.1, .02, 0, .25, 0, 16, .095), 'light'], [turned([.085, 0], [.07, .04], [.025, .06], [0, .06]).translate(0, .268, 0), 'roof'], [ball(.024, 0, .345), GOLD],
    [limb([[.13, .09, 0], [.18, .11, 0], [.2, .17, 0], [.235, .225, 0]], [.042, .034, .024, .02]), 'paint'], [new TorusGeometry(.065, .018, 6, 14).translate(-.17, .15, 0), 'roof'],
    [door(.08, .125, .158), NIGHT], [pane(.075, .16, .142), LIT], [pane(-.075, .16, .142), LIT], [disc(.166, .014, 0, .19, 0, 18, .158), CREAM]]
};

/* Cities: over .5 tall, and a foot of at most .64 by .4, which the walls of Cities & Knights go around. */
const turret = (x: number, z: number, radius: number, height: number): Part[] => [[disc(radius, height, x, 0, z, 12, radius * .94), 'paint'], [disc(radius * 1.18, .03, x, height, z, 12, radius * 1.18), 'light'], [cone(radius * 1.2, radius * 2.1, x, height + .03, z, 12), 'roof']];
const eave = (half: number, y: number): Part[] => [[flat(new CylinderGeometry(half * .5, half * 1.32, .075, 4)).rotateY(Math.PI / 4).translate(0, y + .0375, 0), 'roof'], [flat(new CylinderGeometry(half * 1.32, half * 1.36, .014, 4)).rotateY(Math.PI / 4).translate(0, y, 0), 'light'],
  ...both(s => [-1, 1].map((z): Part => [limb([[s * half * .86, y, z * half * .86], [s * half * 1.02, y + .035, z * half * 1.02]], [.014, .005], 5), GOLD]))];
const CITIES: Record<string, () => Part[]> = {
  snowy: () => [...city(), ...moved([[snowcap(.18, .345, .546, .38), SNOW]], -.15, 0, 0), [snowcap(.165, .19, .341, .33).rotateY(Math.PI / 2).translate(.165, 0, 0), SNOW], [box(.095, .025, .095, .23, .455, -.06), SNOW],
    heap(.075, -.29, .15, SNOW), heap(.06, .02, .17, SNOW), heap(.065, .3, .13, SNOW), heap(.06, -.28, -.15, SNOW), heap(.06, .25, -.16, SNOW)],
  lights: () => [...city(), ...both(s => beads([...along([-.15 + s * .18, .315, .195], [-.15 + s * .03, .475, .195], 5), ...along([-.15 + s * .18, .315, -.195], [-.15 + s * .03, .475, -.195], 4)], BULBS, .018)), star(.065, -.15, .57, .19),
    ...beads(along([.04, .165, .175], [.31, .165, .175], 6), BULBS, .018), ...beads(along([.01, .29, .02], [.31, .33, .01], 5), BULBS, .016), [new TorusGeometry(.032, .013, 5, 10).translate(-.15, .165, .17), LEAF], bead(.012, -.15, .133, .18, '#ff5a4a')],
  flowers: () => [...city(), ...([[-.28, .16], [-.03, .17], [.1, .17], [.29, .12], [-.29, -.1], [.29, -.12]] as const).flatMap(([x, z], i): Part[] => [heap(.06, x, z, i % 2 ? MOSS : LEAF, .03, .9), ...beads([[x - .025, .08, z + .02], [x + .03, .07, z + .015], [x, .09, z - .02]], [PETALS[i % 4]!, PETALS[(i + 1) % 4]!], .019)]),
    [limb([[-.28, .03, .155], [-.27, .18, .16], [-.28, .29, .17], [-.21, .37, .2]], [.013, .016, .015, .007], 5), LEAF], ...beads([[-.265, .13, .175], [-.275, .24, .18], [-.23, .34, .2], [-.27, .43, .1], [-.22, .48, -.05], [-.06, .46, .12], [.0, .4, -.04], [.08, .3, .06], [.2, .27, .1], [.25, .25, .12]], PETALS, .021)],
  /** A settlement of twice the height: a storey for each point. */
  tall: () => [[box(.38, .03, .36), 'foot'], [box(.3, .31, .28), 'paint'], [box(.33, .03, .31, 0, .3), 'light'], ...moved([[gable(.15, .19, .33, .28), 'paint'], [roof(.2, .15, .345, .36), 'roof'], [box(.03, .03, .37, 0, .385), 'light'], [pane(0, .22, .142), LIT]], 0, .31, 0),
    [door(.1, .15, .14), NIGHT], ...both(s => [[pane(s * .085, .22, .142), LIT], [pane(s * .065, .41, .142), LIT], ...[-.07, .07].flatMap((z): Part[] => [[pane(s * .151, .2, z, true), LIT], [pane(s * .151, .4, z, true), LIT]])]), [box(.06, .15, .06, .1, .55, -.08), 'paint'], [box(.08, .025, .08, .1, .7, -.08), 'foot']],
  castle: () => [[box(.62, .025, .38), 'foot'], [box(.46, .22, .26), 'paint'], ...both(s => [...turret(s * .23, .11, .068, .31), ...turret(s * .23, -.11, .068, .31), ...[.06, .15].flatMap((x): Part[] => [[box(.05, .04, .04, s * x, .22, .11), 'light'], [box(.05, .04, .04, s * x, .22, -.11), 'light']]), [pane(s * .12, .12, .132), LIT]]),
    [box(.2, .4, .18), 'paint'], [box(.23, .03, .21, 0, .4), 'light'], ...[-.09, 0, .09].flatMap((x): Part[] => [[box(.045, .045, .04, x, .43, .085), 'paint'], [box(.045, .045, .04, x, .43, -.085), 'paint']]), [pane(0, .3, .092), LIT],
    [door(.115, .16, .135), GOLD], [door(.085, .135, .145), NIGHT], [limb([[0, .42, 0], [0, .62, 0]], [.012, .009], 6), WOOD.oak], [flag(0, .52, .15, .085), 'light']],
  lighthouse: () => [[disc(.3, .025, 0, 0, 0, 12).scale(1.04, 1, .64), 'foot'], ...([[.1, -.25, .1], [.08, .02, .15], [.09, -.23, -.09], [.07, .27, -.08]] as const).map(([r, x, z]): Part => [flat(new IcosahedronGeometry(r, 1).scale(1, .6, .9)).translate(x, .03, z), STONE]),
    ...steps(3).map((t, i): Part => { const low = .15 - .045 * t; return [disc(low, .115, -.12, .03 + i * .115, 0, 18, low - .015), i % 2 ? CREAM : 'paint']; }), [disc(.125, .025, -.12, .485, 0, 16, .125), 'roof'], [disc(.065, .085, -.12, .51, 0, 12, .065), LIT], ...[0, 1, 2, 3].map((i): Part => { const a = i * Math.PI / 2 + .8; return [box(.012, .085, .012, -.12 + Math.sin(a) * .068, .51, Math.cos(a) * .068), NIGHT]; }),
    [cone(.095, .09, -.12, .595, 0), 'roof'], [ball(.018, -.12, .695), GOLD], [door(.075, .12, .15, -.12), NIGHT],
    ...moved([[gable(.11, .12, .2, .19).rotateY(Math.PI / 2), 'paint'], [roof(.145, .095, .21, .22, .035).rotateY(Math.PI / 2), 'roof'], [pane(-.03, .055, .112), LIT], [pane(.05, .055, .112), LIT]], .17, .02, .02)],
  pagoda: () => [[box(.42, .03, .38), 'foot'], ...([[.15, .025, .15], [.118, .225, .13], [.088, .405, .11]] as const).flatMap(([half, y, high]): Part[] => [[box(half * 2, high, half * 2, 0, y), 'paint'], ...eave(half * 1.38, y + high),
    ...both(s => [[box(.016, high, .016, s * half, y, half), GOLD], [pane(s * half * .55, y + high * .42, half + .002), LIT], [pane(s * (half + .002), y + high * .42, 0, true), LIT]])]), [door(.075, .11, .15), NIGHT],
    [limb([[0, .57, 0], [0, .7, 0]], [.014, .004], 6), GOLD], ...[.6, .635].map((y): Part => [ball(.024, 0, y, 0, 1, .5, 1), GOLD])]
};

/* Roads: a hex side is 1 long; figures stand on them at .125. A table can have 90, so they are light. */
const strip = (scaleX: number, scaleZ: number, high: number, y: number, bevel = .004) => slab(PLANK.map(([x, z]) => [x * scaleX, z * scaleZ] as const), high, y, bevel);
const ROADS: Record<string, () => Part[]> = {
  snowy: () => [...road(), ...([[-.24, .035, .075], [-.09, -.04, .06], [.07, .045, .065], [.23, -.03, .08], [.1, -.05, .045], [-.16, -.05, .045], [-.02, .05, .045]] as const).map(([x, z, r]): Part => heap(r, x, z, SNOW, .115, .35))],
  lights: () => [...road(), ...both(s => beads(along([-.27, .125, s * .058], [.27, .125, s * .058], 7), s > 0 ? BULBS : [...BULBS].reverse(), .019))],
  flowers: () => [...road(), ...both(s => ([-.25, -.13, -.01, .11, .23] as const).flatMap((x, i): Part[] => [heap(.032, x, s * .066, i % 2 ? MOSS : LEAF, .11, .8), bead(.02, x + .01 * s, .142, s * .062, PETALS[(i + (s > 0 ? 0 : 2)) % 4]!)]))],
  /** Logs laid side by side, held by a rail on either side. */
  logs: () => [[strip(1, 1, .03, 0, .002), 'foot'], ...steps(8).map((t, i): Part => [new CylinderGeometry(.036, .036, .155 - (i % 8 ? 0 : .03), 7).rotateX(Math.PI / 2).translate(-.29 + t * .58, .055, 0), i % 2 ? 'roof' : 'paint']), ...both(s => [[box(.6, .028, .026, 0, .088, s * .05), 'light']])],
  cobbles: () => [[strip(1, 1, .055, 0, .004), 'foot'], ...([-.05, 0, .05] as const).flatMap((z, row) => steps(row === 1 ? 7 : 6).map((t, i): Part => [flat(new IcosahedronGeometry(.044, 0).rotateY(i * 2 + row)).scale(1, .75, .68).translate((t - .5) * (row === 1 ? .6 : .5), .07, z), (['paint', 'paint', 'light', 'paint', 'roof'] as const)[(i * 2 + row) % 5]!]))],
  rails: () => [[strip(1, 1, .04, 0, .004), 'foot'], ...steps(6).map((t): Part => [box(.052, .04, .17, -.285 + t * .57, .035), 'paint']), ...both(s => [[box(.66, .035, .02, 0, .075, s * .05), 'light'], [box(.66, .012, .028, 0, .108, s * .05), STEEL]])],
  carpet: () => [[strip(1, 1, .03, 0, .002), 'foot'], [box(.62, .07, .14, 0, .02), 'roof'], [box(.64, .025, .15, 0, .09), GOLD], [box(.6, .028, .115, 0, .092), 'paint'], ...[-.2, 0, .2].map((x): Part => [box(.06, .01, .06, 0, .115).rotateY(Math.PI / 4).translate(x, 0, 0), 'light']),
    ...both(s => [-.06, -.03, 0, .03, .06].map((z): Part => [box(.035, .012, .012, s * .335, .095, z), GOLD]))]
};

/* Ships: along x, with the bow at x > 0, and their waterline at height 0. */
const SAIL = [{ tone: CREAM, from: 0, to: .3 }, { tone: 'paint', from: .3, to: .68 }, { tone: CREAM, from: .68, to: 1 }] as const;
const SHIPS: Record<string, () => Part[]> = {
  snowy: () => [...ship(), ...([[-.27, 0, .09], [.13, .02, .08], [-.13, -.04, .06], [.24, -.01, .05]] as const).map(([x, z, r]): Part => heap(r, x, z, SNOW, .13, .5)), ...both(s => [[limb([[-.3, .175, s * .1], [-.1, .145, s * .118], [.1, .15, s * .105], [.24, .19, s * .06]], [.012, .02, .02, .01], 6), SNOW]]),
    ...turnedBy(moved([[limb([[-.12, 0, 0], [0, .012, 0], [.12, 0, 0]], [.014, .024, .014], 6), SNOW]], 0, .588, 0), 'Y', Math.PI / 6).map(([shape, tone]): Part => [shape.translate(-.02, 0, 0), tone])],
  lights: () => [...ship(), [limb([[-.34, .2, 0], [-.03, .61, 0], [.33, .22, 0]], [.004, .004, .004], 4), NIGHT], ...beads([...along([-.34, .2, 0], [-.04, .6, 0], 7), ...along([.33, .22, 0], [.02, .6, 0], 7)], BULBS, .018), ...both(s => beads(along([-.27, .165, s * .112], [.17, .16, s * .09], 5), BULBS, .017)), star(.05, -.02, .66, 0)],
  flowers: () => [...ship(), ...both(s => ([[-.3, .17, .1], [-.16, .15, .122], [-.02, .145, .127], [.12, .15, .11], [.24, .185, .06]] as const).flatMap(([x, y, z], i): Part[] => [heap(.032, x, s * z, i % 2 ? MOSS : LEAF, y, .8), bead(.021, x, y + .025, s * (z + .012), PETALS[(i + (s > 0 ? 0 : 1)) % 4]!)])),
    [limb([[-.02, .14, .02], [.0, .26, .01], [-.04, .36, .01], [0, .47, .01], [-.02, .58, .01]], [.012, .01, .012, .01, .006], 5), LEAF], ...beads([[.0, .25, .02], [-.04, .37, .02], [0, .47, .02], [-.02, .62, 0]], PETALS, .02)],
  raft: () => [...[-.12, -.06, 0, .06, .12].map((z, i): Part => [limb([[-.36 + (i % 2) * .03, .03, z], [.36 - (i % 2) * .04, .03, z]], [.036, .036], 8), i % 2 ? 'roof' : 'paint']), ...[-.24, .24].map((x): Part => [box(.035, .02, .32, x, .06), WOOD.rope]), [box(.13, .1, .13, -.24, .07), WOOD.oak], [box(.14, .02, .14, -.24, .17), 'light'], ...rig(.02, .06, .48, .17, SAIL, 'paint')],
  swan: () => [...boat(.33, .15, .13, 'paint', 'light', 'roof'), [limb([[.24, .06, 0], [.34, .16, 0], [.33, .3, 0], [.27, .4, 0], [.31, .47, 0], [.37, .465, 0]], [.09, .062, .044, .04, .052, .03], 10), 'paint'], [cone(.028, .09, 0, 0, 0, 8).rotateZ(-Math.PI / 2 - .25).translate(.385, .465, 0), '#ff9a2e'],
    ...both(s => [bead(.012, .335, .485, s * .042, NIGHT), ...[0, 1, 2].map((i): Part => [ball(.12 - i * .02, -.1 - i * .07, .14 + i * .05, s * (.13 - i * .008), 1.35, .62, .3), i % 2 ? 'light' : 'paint'])]), [ball(.075, -.34, .19, 0, 1.3, .7, .7), 'light'], [box(.12, .05, .15, .05, .12), WOOD.oak]],
  steamer: () => [...boat(.38, .135, .13, 'paint', 'light', 'roof'), [box(.32, .09, .16, -.05, .11), CREAM], [box(.35, .02, .19, -.05, .2), 'roof'], [box(.14, .07, .12, .02, .22), CREAM], [box(.17, .018, .15, .02, .29), 'roof'], ...both(s => [-.15, -.05, .05].map((x): Part => [ball(.018, x, .155, s * .08), NIGHT])),
    [disc(.05, .17, -.13, .21, 0, 14, .05), 'paint'], [disc(.053, .035, -.13, .31, 0, 14, .053), CREAM], [disc(.056, .035, -.13, .375, 0, 14, .056), NIGHT], ...([[-.14, .43, .035], [-.17, .47, .045], [-.22, .5, .05]] as const).map(([x, y, r]): Part => [ball(r, x, y), '#e9eef2']),
    ...both(s => [[new CylinderGeometry(.1, .1, .04, 14).rotateX(Math.PI / 2).translate(-.05, .07, s * .15), 'roof'], [new CylinderGeometry(.045, .045, .05, 10).rotateX(Math.PI / 2).translate(-.05, .07, s * .15), GOLD]])],
  /** One folded sheet: two pointed ends around a peak. */
  paper: () => { const fold = (points: Point[], tone: Tone): Part => [cut(points.map(([x, y]) => [x, y] as const), .012, 0, .002), tone];
    return [...both(s => [...turnedBy([fold([[-.24, 0, 0], [.24, 0, 0], [.4, .2, 0], [0, .11, 0], [-.4, .2, 0]], 'paint')], 'X', s * .42).map(([shape, tone]): Part => [shape.translate(0, -.03, s * .045), tone])]),
      ...both(s => turnedBy([fold([[-.19, 0, 0], [.19, 0, 0], [0, .4, 0]], s > 0 ? 'light' : 'paint')], 'X', -s * .13).map(([shape, tone]): Part => [shape.translate(0, .04, s * .052), tone])), [slab([[-.36, 0], [0, .11], [.36, 0], [0, -.11]], .015, .06, .002), 'roof'], fold([[-.016, .1, 0], [.016, .1, 0], [0, .44, 0]], 'roof')]; },
  longship: () => [...boat(.4, .12, .13, 'paint', 'light', WOOD.oak), ...rig(-.03, .1, .5, .19, steps(4).map((from, i) => ({ tone: i % 2 ? CREAM : 'paint', from: from * .8, to: from * .8 + .2 }) as const), 'paint'),
    [limb([[.33, .1, 0], [.42, .22, 0], [.42, .34, 0], [.46, .385, 0], [.53, .35, 0]], [.042, .036, .03, .038, .016]), 'paint'], [limb([[-.34, .1, 0], [-.44, .2, 0], [-.45, .3, 0], [-.4, .33, 0], [-.375, .29, 0]], [.038, .028, .022, .018, .01]), 'paint'],
    ...both(s => [bead(.012, .47, .4, s * .03, LIT), ...[-.24, -.11, .02, .15].map((x, i): Part => [new CylinderGeometry(.045, .045, .02, 10).rotateX(Math.PI / 2).translate(x, .115, s * (x > .1 ? .112 : .126)), i % 2 ? CREAM : 'light']), ...[-.24, -.11, .02, .15].map((x): Part => bead(.017, x, .115, s * (x > .1 ? .126 : .14), GOLD))])]
};

/* Knights, at each of their three levels. */
const KNIGHTS: Record<string, Outfit> = {
  /** A hat and a grey beard, and a striped shawl over a suit. */
  elder: {
    coat: 'roof', sleeve: CREAM, legs: 'roof', hands: SKIN,
    head: () => [[ball(.078, 0, .075), SKIN], [ball(.07, 0, .015, .03, .95, 1, .75), '#b9b6b6'], ...both(s => [[box(.018, .022, .012, s * .03, .072, .07), NIGHT], [limb([[s * .074, .1, .02], [s * .08, .05, .025], [s * .074, 0, .03]], [.013, .015, .009], 5), WOOD.dark]]),
      [disc(.125, .014, 0, .116, 0, 18, .125), NIGHT], [disc(.082, .08, 0, .128, 0, 16, .076), NIGHT], [disc(.085, .024, 0, .13, 0, 16, .084), 'paint']],
    over: ({ chest }) => {
      const front = (x: number) => .76 * chest * Math.sqrt(1 - (x / chest / 1.3) ** 2) + .014, stripes = [[.06, .2], [.32, .4], [.52, .6]] as const;
      const panel = (left: number, right: number, low: number, side: 1 | -1): Part[] => [[0, 1] as const, ...stripes].map(([from, to], i): Part => [cloth({ left: () => left, right: () => right, low, high: .215, from, to, rows: i ? 1 : 3,
        // A stripe lies just over the cloth, which it covers on both sides.
        bulge: (u, v) => side * (front(left + (right - left) * u) - Math.max(0, v - .75) * chest * .8) + .007 + (i ? side * .004 : 0) }), i ? 'paint' : CREAM]);
      return [...both(s => [...panel(Math.min(s * .3, s * 1.1) * chest, Math.max(s * .3, s * 1.1) * chest, -.06, 1), [limb([[s * chest, -.05, front(chest)], [s * chest, -.078, front(chest)]], [.008, .005], 5), CREAM]]), ...panel(-chest, chest, -.06, -1)];
    }
  }
};

/* Robbers, in the colours they keep: who has this hex is nobody's. */
const eyes = (x: number, y: number, z: number, size: number): Part[] => both(s => [[ball(size, s * x, y, z), CREAM], bead(size * .55, s * x * .95, y, z + size * .7, NIGHT)]);
const ROBBERS: Record<string, () => Part[]> = {
  king: () => [...robber(), [turned([.2, .03], [.2, .08], [.155, .25], [.12, .4], [.095, .43]).scale(1, 1, .98).rotateY(0), '#a5243a'], [new TorusGeometry(.1, .034, 6, 18).rotateX(Math.PI / 2).translate(0, .42, 0), CREAM], ...[.12, .2, .28, .36].map((y): Part => bead(.014, 0, y, .2 - y * .21 + .02, GOLD)),
    [disc(.1, .035, 0, .6, 0, 16, .108), GOLD], ...Array.from({ length: 6 }, (_, i): Part[] => { const a = i / 3 * Math.PI, x = Math.sin(a) * .1, z = Math.cos(a) * .1; return [[cone(.026, .07, x, .625, z, 5), GOLD], bead(.013, x, .7, z, i % 2 ? '#3aa6ff' : '#ff4a4a')]; }).flat()],
  ghost: () => [[disc(.19, .02), INK], [turned([.17, .05], [.16, .12], [.135, .3], [.13, .45], [.105, .56], [.055, .62], [0, .635]), '#eef3fb'], ...Array.from({ length: 9 }, (_, i): Part => { const a = i / 9 * Math.PI * 2; return [ball(.045, Math.sin(a) * .145, .06, Math.cos(a) * .145, 1, 1.1, 1), '#eef3fb']; }),
    ...both(s => [[ball(.026, s * .048, .48, .112, 1, 1.5, .5), INK], [limb([[s * .11, .36, .02], [s * .19, .4, .08], [s * .22, .47, .1]], [.045, .036, .022]), '#eef3fb']]), [ball(.028, 0, .39, .125, 1, 1.3, .5), INK], [ball(.03, 0, .435, .135), '#ff9aa8'],
    // The sack is as real as its owner is not.
    [turned([0, 0], [.07, .01], [.09, .06], [.07, .12], [.025, .15], [.04, .18]).translate(-.21, .02, .08), '#b9833f'], [new TorusGeometry(.03, .01, 5, 10).rotateX(Math.PI / 2).translate(-.21, .165, .08), WOOD.dark]],
  raccoon: () => [[disc(.19, .02), INK], [turned([.12, .02], [.16, .08], [.155, .2], [.11, .33], [.06, .37]), '#7d818b'], [ball(.1, 0, .17, .075, .95, 1.25, .8), '#cfd3da'], [ball(.145, 0, .46, 0, 1.08, .88, .95), '#8b9099'], [ball(.06, 0, .42, .125, 1.1, .8, 1), '#eef0f3'], [ball(.027, 0, .435, .19), INK],
    ...both(s => [[ball(.06, s * .06, .475, .095, 1.1, .75, .7), '#23242b'], [ball(.018, s * .055, .485, .135), CREAM], [cone(.05, .09, s * .1, .54, -.01, 8), '#5d616b'], [limb([[s * .13, .28, .03], [s * .17, .2, .1], [s * .07, .19, .17]], [.042, .036, .026]), '#5d616b'], [ball(.05, s * .09, .035, .1, 1, .6, 1.4), '#3a3c45']]),
    ...steps(5).map((t, i): Part => [ball(.066 - Math.abs(t - .5) * .03, .13 + t * .11 - t * t * .02, .06 + t * .3, -.13 - Math.sin(t * Math.PI) * .06, 1, .75, 1), i % 2 ? '#23242b' : '#8b9099']), [disc(.06, .02, 0, .2, .185, 14, .06).rotateX(0), GOLD], [disc(.035, .008, 0, .218, .185, 12), LIT]],
  crow: () => [[disc(.19, .02), INK], ...both(s => [[limb([[s * .05, .02, .02], [s * .05, .15, 0]], [.012, .014], 5), '#e0922a'], ...[-.04, 0, .04].map((d): Part => [limb([[s * .05, .03, .02], [s * .05 + d, .028, .1]], [.012, .006], 5), '#e0922a']), [ball(.13, s * .1, .27, -.03, .45, 1.15, 1.15), '#1b1d26']]),
    [ball(.15, 0, .27, 0, .9, 1.1, 1.05), '#2c2f3c'], [ball(.115, 0, .47, .03), '#2c2f3c'], [cone(.045, .17, 0, 0, 0, 8).rotateX(Math.PI / 2 + .12).translate(0, .475, .125), '#f0a23a'], ...eyes(.062, .505, .1, .027), [limb([[0, .25, -.12], [0, .2, -.22], [0, .15, -.3]], [.06, .055, .03]).scale(1.3, 1, 1), '#1b1d26'],
    ...[-1, 0, 1].map((i): Part => [cone(.018, .08, i * .03, .56, .02, 5), '#1b1d26']), ...moved([[new TorusGeometry(.035, .012, 6, 14), GOLD], bead(.026, 0, .05, 0, '#4ad0ff')], 0, .4, .245)]
};

/* Pirates. They stand in the middle of a sea hex. */
const sucker = (points: Point[], radii: number[], tone: Tone): Part => [limb(points, radii, 8), tone];
const PIRATES: Record<string, () => Part[]> = {
  ghost: () => [...boat(.44, .165, .19, '#5f8f86', '#a9e6d2', '#24403d'), ...rig(-.02, .17, .64, .23, [{ tone: '#c9f7e6', from: 0, to: .42 }, { tone: '#9fe0cc', from: .5, to: .72 }, { tone: '#c9f7e6', from: .8, to: 1 }], '#7fffd4'), ...both(s => [...[-.2, -.02, .16].map((x): Part => [ball(.03, x, .1, s * .16), '#c8ff6a'])]),
    [limb([[.36, .22, 0], [.52, .33, 0]], [.02, .01], 6), '#24403d'], bead(.04, .52, .29, 0, '#c8ff6a'), ...([[-.42, .02, .16, .09], [.1, .0, .24, .08], [.4, .0, -.12, .09], [-.15, .0, -.24, .1]] as const).map(([x, y, z, r]): Part => heap(r, x, z, '#d8f5ec', y, .5))],
  gilded: () => [...pirateShip().map(([shape, tone]): Part => [shape, tone === '#3c3a44' ? '#8e1f2f' : tone === '#a5302c' ? GOLD : tone]), [limb([[.38, .2, 0], [.48, .26, 0], [.5, .36, 0]], [.03, .035, .03]), GOLD], [ball(.045, .51, .4), GOLD], ...both(s => [...along([-.32, .1, s * .165], [.2, .1, s * .165], 6).map((p): Part => bead(.022, ...p, GOLD)), bead(.03, -.45, .3, s * .09, LIT)]), [box(.03, .1, .2, -.44, .2), GOLD]],
  kraken: () => [[ball(.2, 0, .2, -.02, 1, 1.25, 1), '#b5405c'], [ball(.15, 0, .4, -.07, .95, 1.1, 1), '#b5405c'], [ball(.21, 0, .03, 0, 1.15, .5, 1.1), '#8c2c46'], ...both(s => [[ball(.052, s * .09, .23, .15), CREAM], bead(.028, s * .085, .225, .195, NIGHT), [box(.09, .02, .03, 0, 0).rotateZ(-s * .35).translate(s * .09, .285, .175), '#6d1f35']]),
    ...Array.from({ length: 7 }, (_, i): Part[] => { const a = .45 + i / 7 * Math.PI * 2, at = (r: number, y: number, turn = 0): Point => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r], tall = i % 2 ? .3 : .17;
      return [sucker([at(.14, .02), at(.29, .0), at(.4, tall * .5), at(.42, tall), at(.36, tall + .07, .12), at(.31, tall + .02, .2)], [.062, .055, .045, .034, .024, .01], '#c9506c'), bead(.02, ...at(.445, tall * .62), CREAM), bead(.016, ...at(.45, tall * .95), CREAM)]; }).flat()],
  serpent: () => [...([[-.36, .13, .055], [-.13, .2, .068], [.1, .22, .078]] as const).map(([x, high, r]): Part => [limb(steps(8).map((t): Point => [x - .1 + t * .2, Math.sin(t * Math.PI) * high - .05, 0]), steps(8).map(() => r), 10), '#2e9c83']),
    ...([[-.36, .185], [-.13, .268], [.1, .298]] as const).flatMap(([x, y]): Part[] => [-.045, 0, .045].map((d): Part => [cone(.022, .07 - Math.abs(d) * .4, x + d, y - .06 - Math.abs(d) * .45 + .02, 0, 4), '#f0b429'])), [limb([[-.5, -.04, 0], [-.55, .07, 0], [-.62, .14, 0]], [.045, .03, .008]), '#2e9c83'],
    [limb([[.27, -.05, 0], [.31, .13, 0], [.29, .3, 0], [.33, .42, 0], [.42, .45, 0], [.54, .41, 0]], [.075, .072, .062, .068, .072, .04], 10), '#2e9c83'], [limb([[.36, .16, 0], [.345, .29, 0], [.39, .375, 0]], [.045, .042, .03], 8), '#bfe8b0'],
    ...both(s => [[ball(.024, .41, .5, s * .045), LIT], bead(.013, .425, .505, s * .064, NIGHT), [limb([[.35, .47, s * .04], [.3, .56, s * .07], [.24, .59, s * .08]], [.02, .014, .004], 6), CREAM], [cut([[0, 0], [-.11, .06], [-.07, -.02], [-.1, -.08]], .012, 0, .002).rotateY(s * .6).translate(.32, .39, s * .05), '#f0b429'], [cone(.01, .035, 0, 0, 0, 4).rotateX(Math.PI).translate(.51, .395, s * .02), CREAM]])],
  shark: () => [[limb([[-.42, .06, 0], [-.3, .08, 0], [-.05, .12, 0], [.2, .13, 0], [.38, .15, 0], [.5, .16, 0]], [.03, .075, .15, .16, .11, .025], 12), '#5d7f9c'], [limb([[-.25, .04, 0], [0, .05, 0], [.25, .06, 0], [.42, .11, 0]], [.05, .12, .125, .05], 10), '#dfe9f0'],
    [cut([[-.13, .2], [.12, .23], [-.06, .47], [-.14, .5]], .035), '#4a6a86'], [cut([[-.36, .06], [-.42, .04], [-.58, .3], [-.5, .28], [-.4, .13], [-.54, -.04], [-.44, 0]], .03), '#4a6a86'], ...both(s => [[cut([[.12, 0], [-.05, 0], [-.12, -.16]], .025).rotateX(-s * 1.1).translate(.08, .08, s * .13), '#4a6a86'], bead(.02, .37, .185, s * .088, NIGHT),
      [limb([[.44, .1, s * .02], [.38, .095, s * .075], [.29, .1, s * .115]], [.014, .018, .008], 6), '#7a1f2d'], ...[0, 1, 2].map((i): Part => [cone(.011, .032, .42 - i * .045, .095, s * (.05 + i * .025), 4), CREAM])]),
    // It wears the hat of its last captain.
    ...moved(turnedBy([[disc(.11, .02, 0, 0, 0, 14, .11), INK], [disc(.065, .07, 0, .015, 0, 14, .06), INK], [disc(.068, .02, 0, .02, 0, 14, .068), '#c9302b'], [ball(.022, .066, .06, 0, .4, 1, 1), CREAM]], 'Z', -.12), .24, .28, 0)]
};

for (const [piece, looks] of Object.entries({ settlement: SETTLEMENTS, city: CITIES, road: ROADS, ship: SHIPS, robber: ROBBERS, pirate_ship: PIRATES }))
  for (const [id, look] of Object.entries(looks)) MODELS[`${piece}_${id}`] = look;
for (const [id, outfit] of Object.entries(KNIGHTS)) for (const level of [1, 2, 3] as const) MODELS[`knight_level${level}_${id}`] = resting => knight(level, resting, outfit);
