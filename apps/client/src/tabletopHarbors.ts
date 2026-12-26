import { BoxGeometry, BufferAttribute, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, type BufferGeometry, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Board, Resource } from '@hex/rules';
import { harborsOf } from './Board';
import { RESOURCE_ASSETS } from './constants';
import type { Shop } from './tabletopShop';

/** The harbours of the 3D table, in board units: two piers to the corners they serve, and a marker that shows what they trade. */

type Port = Resource | 'any';
/** What stands at a harbour, built at the origin with the coast behind it (-z). `fixed` keeps to the coast; `turns` goes round with the player. */
interface Marker { fixed?: BufferGeometry; turns: Object3D }
interface Kit { sign: (port: Port, wide: boolean) => MeshStandardMaterial; paint: MeshStandardMaterial }
/** The design on the table: the owner chooses one, and the other two go. */
const HARBOR_DESIGN: keyof typeof DESIGNS = 'raft';

/** The height of the water. shortcut: a copy of what tabletopTiles.ts lays; import its `SEA_TOP` once that is merged. */
const WATER = 0;
/** Posts and hulls go down to here, under any water. */
const BED = -.09;
const PIER = { height: .05, width: .1, reach: .62, post: .022 } as const;
const COLOR = { brick: '#cf5a3c', lumber: '#2f9440', wool: '#93c524', grain: '#eda628', ore: '#5d7fb3' } as const satisfies Record<Resource, string>;
const KINDS = Object.keys(COLOR) as Resource[];
const WOOD = { pier: '#b9772f', dark: '#6b3f1d', mid: '#94592a', light: '#c08443', cream: '#fff3d6', ink: '#3a2013', iron: '#2f3742' } as const;
const FOAM = { ripple: '#2f93bb', surf: '#c4ebf3', up: .006 } as const;
const ratio = (port: Port) => port === 'any' ? '3:1' : '2:1';

// Everything that does not move against its neighbours is one painted shape, so a harbour takes two or three draws.
/** A shape in one colour, or in a colour for each of its triangles, ready to be joined with others. */
function painted(shape: BufferGeometry, color: string | ((x: number, y: number, z: number) => string)): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape, at = flat.getAttribute('position'), paints = new Float32Array(at.count * 3), mix = new Color();
  for (let i = 0; i < at.count; i += 3) {
    const middle = (axis: 0 | 1 | 2) => (at.getComponent(i, axis) + at.getComponent(i + 1, axis) + at.getComponent(i + 2, axis)) / 3;
    mix.set(typeof color === 'string' ? color : color(middle(0), middle(1), middle(2)));
    for (let corner = 0; corner < 3; corner++) mix.toArray(paints, (i + corner) * 3);
  }
  flat.setAttribute('color', new BufferAttribute(paints, 3)); flat.deleteAttribute('uv'); flat.clearGroups();
  return flat;
}
const join = (...shapes: (BufferGeometry | BufferGeometry[])[]) => mergeGeometries(shapes.flat())!;
const box = (width: number, height: number, depth: number, color: string, round = .012) => painted(new RoundedBoxGeometry(width, height, depth, 1, round), color);
const rod = (radius: number, length: number, color: string, sides = 8) => painted(new CylinderGeometry(radius, radius, length, sides), color);
/** Still water breaking around something that lies in it. */
const foam = (width: number, depth: number) => ([[1.16, FOAM.ripple], [1, FOAM.surf]] as const).map(([size, color], i) => {
  const patch = new CircleGeometry(.5, 40).rotateX(-Math.PI / 2), edge = patch.getAttribute('position');
  for (let n = 1; n < edge.count; n++) { const wave = 1 + .05 * Math.sin(n * 2 * Math.PI / 5); edge.setXYZ(n, edge.getX(n) * wave, 0, edge.getZ(n) * wave); }
  return painted(patch.scale(width * size, 1, depth * size).translate(0, FOAM.up * (i + 1), 0), color);
});

/** The goods of the resource cards, each about .5 wide and .45 high, with their best side to the front. */
const GOODS: Record<Resource, () => BufferGeometry> = {
  brick: () => {
    const shades = ['#d4603f', '#e0795a', '#c04e31'], size = { width: .16, height: .1, depth: .15, gap: .008 }, bricks: BufferGeometry[] = [];
    for (let row = 0; row < 4; row++) for (let deep = 0; deep < 2; deep++) {
      const count = row > 2 ? 2 : 3;
      for (let i = 0; i < count; i++) bricks.push(box(size.width - size.gap, size.height - size.gap, size.depth - size.gap, shades[(row * 2 + i + deep) % 3]!, .014)
        .translate((i - (count - 1) / 2) * size.width + (row === 1 ? .025 : row === 2 ? -.02 : 0), .05 + (row + .5) * size.height, (deep - .5) * size.depth));
    }
    return join(bricks, box(.54, .03, .34, WOOD.light, .008).translate(0, .035, 0), [-.2, 0, .2].map(x => box(.07, .03, .34, WOOD.dark, .005).translate(x, .01, 0)));
  },
  lumber: () => {
    const radius = .085, log = () => [painted(new CylinderGeometry(radius, radius, .44, 14).rotateX(Math.PI / 2), (_, __, z) => Math.abs(z) > .21 ? '#f3cf94' : '#80491f'),
      ...[-1, 1].map(end => painted(new TorusGeometry(radius * .5, .009, 4, 14).translate(0, 0, end * .221), '#b9793a'))];
    return join([[-1, 0], [0, 0], [1, 0], [-.5, 1], [.5, 1], [0, 2]].flatMap(([x, row]) => log().map(part => part.translate(x! * radius * 2, radius + row! * radius * 1.74, 0))));
  },
  wool: () => {
    const ball = (radius: number) => [painted(new SphereGeometry(radius, 18, 12), '#fbfaf4'),
      ...[[.3, .5], [.5, .4], [.7, .3], [-.8, .2], [-.6, .3]].map(([turn, lean]) => painted(new TorusGeometry(radius, .011, 5, 28).rotateY(turn! * 1.6).rotateX(lean!), '#a3a9b3'))];
    const needle = (side: number) => [rod(.017, .5, '#e39a45').translate(0, .06, 0), painted(new SphereGeometry(.042, 10, 8), '#ef5d50').translate(0, .32, 0)].map(part => part.rotateZ(-side * .75).translate(0, .22, -.08));
    return join(ball(.2).map(part => part.translate(0, .195, 0)), needle(1), needle(-1));
  },
  grain: () => {
    const sack = painted(new LatheGeometry([[0, 0], [.17, 0], [.215, .05], [.22, .15], [.185, .25], [.165, .28], [.185, .31], [.16, .315], [.14, .29], [0, .31]].map(([x, y]) => new Vector2(x, y)), 18), (x, y, z) => y > .285 && Math.hypot(x, z) < .15 ? '#f2b430' : y > .262 ? '#c99a55' : '#f5e6c0');
    const ear = (lean: number, front: number) => [rod(.01, .24, '#c98a1e', 5).translate(0, .1, 0), ...[0, 1, 2, 3].flatMap(i => (i === 3 ? [0] : [-1, 1]).map(side => painted(new SphereGeometry(.03, 6, 5).scale(.8, 1.5, .8), '#ffc637').translate(side * .026, .15 + i * .043, 0)))]
      .map(part => part.rotateZ(lean).translate(-lean * .2, .26, front));
    return join(sack, ear(.42, 0), ear(.13, .03), ear(-.16, -.03), ear(-.45, .01));
  },
  ore: () => {
    const side = new Shape([[-.2, 0], [.2, 0], [.26, .18], [-.26, .18]].map(([x, y]) => new Vector2(x, y)));
    const rock = (size: number, color: string, x: number, y: number, z: number, turn: number) => painted(new IcosahedronGeometry(size, 0).scale(1, .85, 1).rotateY(turn).rotateX(turn / 2), color).translate(x, y, z);
    return join(painted(new ExtrudeGeometry(side, { depth: .26, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 }).translate(0, .09, -.13), '#4f78b5'), box(.58, .04, .33, '#8fb2e2').translate(0, .28, 0),
      [-.13, .13].flatMap(x => [-.15, .15].flatMap(z => [painted(new CylinderGeometry(.07, .07, .035, 14).rotateX(Math.PI / 2), '#2b3442'), painted(new CylinderGeometry(.03, .03, .045, 8).rotateX(Math.PI / 2), '#d5dfec')].map(part => part.translate(x, .07, z)))),
      rock(.13, '#d9e0e8', 0, .37, .01, .4), rock(.1, '#b4bfcb', -.15, .33, .03, 1.1), rock(.1, '#c5ced8', .15, .33, -.02, 2), rock(.08, '#eef2f6', .06, .34, .1, 2.6), rock(.08, '#9fabb9', -.07, .35, -.08, .9));
  }
};

/** Prints what a harbour trades: the picture of the resource card, or all five colours and a question mark, and the ratio beside or below it. */
function signPainter({ picture }: Shop): Kit['sign'] {
  const UNIT = 256;
  return (port, wide) => {
    const width = wide ? UNIT * 1.75 : UNIT * 1.12, height = UNIT;
    const map = picture(`harbour:${port}:${wide}`, width, height, port === 'any' ? [] : [RESOURCE_ASSETS[port]], (ink, [image]) => {
      ink.fillStyle = WOOD.cream; ink.fillRect(0, 0, width, height);
      // The colour is what still tells from far away, so it fills its half.
      const field = wide ? { width: width * .5, height } : { width, height: height * .59 }, colors = port === 'any' ? KINDS.map(kind => COLOR[kind]) : [COLOR[port]];
      colors.forEach((color, i) => { ink.fillStyle = color; ink.fillRect(i * field.width / colors.length, 0, field.width / colors.length + 1, field.height); });
      ink.strokeStyle = WOOD.mid; ink.lineWidth = 12; ink.strokeRect(0, 0, width, height);
      const x = field.width / 2, y = field.height / 2 + (wide ? 0 : 3), r = Math.min(field.width, field.height) * .43;
      ink.beginPath(); ink.arc(x, y, r, 0, 7); ink.fillStyle = WOOD.cream; ink.fill();
      if (image) {
        // The middle of the card, which is all goods.
        const { naturalWidth: w, naturalHeight: h } = image, side = w * .86, inner = r * .92;
        ink.save(); ink.beginPath(); ink.arc(x, y, inner, 0, 7); ink.clip(); ink.drawImage(image, (w - side) / 2, h * .53 - side / 2, side, side, x - inner, y - inner, inner * 2, inner * 2); ink.restore();
      } else if (port === 'any') { ink.fillStyle = WOOD.ink; ink.textAlign = 'center'; ink.font = `900 ${r * 1.7}px 'Figtree Variable', sans-serif`; ink.fillText('?', x, y + r * .6); }
      ink.fillStyle = WOOD.ink; ink.textAlign = 'center'; ink.font = `900 ${wide ? 132 : 122}px 'Figtree Variable', sans-serif`;
      ink.fillText(ratio(port), wide ? width * .745 : width / 2, wide ? height * .68 : height * .935);
    });
    return new MeshStandardMaterial({ map, roughness: .85, side: DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: SIGN_GLOW });
  };
}
/** A sign seen against the lamp stays readable. */
const SIGN_GLOW = .3;
const solid = (shape: BufferGeometry, material: MeshStandardMaterial) => { const mesh = new Mesh(shape, material); mesh.castShadow = mesh.receiveShadow = true; return mesh; };
/** Something that hangs at a height and turns to the player. The table swings its foot forward, so it is read from above. */
const hung = (height: number, ...parts: Object3D[]) => { const group = new Group(), swing = new Group(); swing.add(...parts); group.add(swing); group.position.y = height; group.userData.faces = true; return group; };

// ---- Design 'cog': a round merchant ship moored along the coast. Only its yard and bellied sail swing round the mast.
const COG = { length: .86, beam: .46, mast: 1.02, yard: .95, sail: { top: .6, foot: .74, height: .62, belly: .13 } } as const;
function cog(port: Port, { sign, paint }: Kit): Marker {
  const { length, beam, sail } = COG, sheer = (x: number) => .15 + .13 * (2 * x / length) ** 2;
  const shell = new SphereGeometry(1, 24, 8, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2).scale(length / 2, .24, beam / 2), at = shell.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + sheer(at.getX(i)));
  shell.computeVertexNormals();
  const rail = new TorusGeometry(1, .05, 6, 28).rotateX(Math.PI / 2).scale(length / 2, .55, beam / 2), rim = rail.getAttribute('position');
  for (let i = 0; i < rim.count; i++) rim.setY(i, rim.getY(i) + sheer(rim.getX(i)));
  const castle = (x: number, width: number, up: number) => [box(width, .05, .25, WOOD.light).translate(x, up, 0), box(width, .03, .27, WOOD.dark).translate(x, up - .04, 0),
    ...[-1, 0, 1].flatMap(z => [-1, 1].map(end => box(.05, .07, .05, WOOD.light).translate(x + end * (width / 2 - .025), up + .05, z * .1)))];
  const cloth = new PlaneGeometry(1, 1, 12, 10), corner = cloth.getAttribute('position');
  for (let i = 0; i < corner.count; i++) {
    const across = corner.getX(i) * 2, down = .5 - corner.getY(i), wide = sail.top + (sail.foot - sail.top) * down;
    corner.setXYZ(i, across / 2 * wide, -down * (sail.height - .05 * (1 - across ** 2) * down), .04 + sail.belly * (1 - .6 * across ** 2) * Math.sin(Math.PI * (.12 + .78 * down)));
  }
  cloth.computeVertexNormals();
  const flag = painted(new PlaneGeometry(.3, .12, 5, 1).translate(.16, COG.mast + .16 - COG.yard, 0), x => port === 'any' ? COLOR[KINDS[Math.floor((x - .01) / .06)]!] : COLOR[port]);
  const yard = join(flag, painted(new CylinderGeometry(.026, .026, .72, 8).rotateZ(Math.PI / 2), WOOD.dark).translate(0, .01, .035), painted(new SphereGeometry(.036, 8, 6), WOOD.light).translate(-.36, .01, .035), painted(new SphereGeometry(.036, 8, 6), WOOD.light).translate(.36, .01, .035));
  return {
    fixed: join(foam(length * 1, beam * 1.16), painted(shell, (x, y) => (y - sheer(x)) > -.05 ? WOOD.light : (y - sheer(x)) > -.11 ? WOOD.mid : WOOD.dark), painted(rail, WOOD.dark),
      painted(new CircleGeometry(.5, 24).rotateX(-Math.PI / 2).scale(length * .9, 1, beam * .9).translate(0, .15, 0), '#d9a765'), castle(-.31, .22, .36), castle(.34, .15, .33),
      rod(.028, COG.mast, WOOD.dark, 10).translate(0, COG.mast / 2, 0), painted(new CylinderGeometry(.075, .055, .07, 12), WOOD.light).translate(0, COG.mast, 0), rod(.012, .22, WOOD.dark, 6).translate(0, COG.mast + .11, 0)),
    turns: hung(COG.yard, solid(cloth, sign(port, false)), solid(yard, paint))
  };
}

// ---- Design 'lighthouse': a stone quay with goods at the foot of a tower, whose roof has their colour from every side. A trade board turns round the tower.
const QUAY = { width: .88, depth: .5, height: .1, tower: .86, foot: .14, top: .095, bands: 5, roof: .19, board: { width: .68, height: .38, up: .8 } } as const;
function lighthouse(port: Port, { sign, paint }: Kit): Marker {
  const { board } = QUAY, up = QUAY.height + QUAY.tower;
  const tower = new CylinderGeometry(QUAY.top, QUAY.foot, QUAY.tower, 20, QUAY.bands * 2).translate(0, QUAY.height + QUAY.tower / 2, 0);
  const band = (_: number, y: number) => Math.floor((y - QUAY.height) / QUAY.tower * QUAY.bands) % 2 ? port === 'any' ? WOOD.iron : COLOR[port] : '#fdf6e6';
  // Ten sides, so that each of the five colours has two.
  const roof = painted(new ConeGeometry(QUAY.roof, .2, 10), (x, _, z) => port === 'any' ? COLOR[KINDS[Math.floor((Math.atan2(z, x) / Math.PI + 1) * 5) % 5]!] : COLOR[port]);
  const load = port === 'any' ? KINDS.map((kind, i) => GOODS[kind]().scale(.5, .5, .5).translate([-.33, -.33, .33, .33, .15][i]!, 0, [-.11, .11, -.11, .11, .19][i]!)) : [-1, 1].map(side => GOODS[port]().scale(.64, .64, .64).translate(side * .28, 0, .05));
  return {
    fixed: join(foam(QUAY.width * 1.16, QUAY.depth * 1.4), box(QUAY.width, QUAY.height + .06, QUAY.depth, '#a79f92', .03).translate(0, QUAY.height / 2 - .03, 0), box(QUAY.width - .06, .02, QUAY.depth - .06, '#d3cab8', .008).translate(0, QUAY.height, 0),
      [-1, 1].flatMap(x => [-1, 1].map(z => rod(.032, .24, WOOD.dark, 8).translate(x * QUAY.width / 2, .06, z * QUAY.depth / 2))), painted(tower, band),
      painted(new CylinderGeometry(.155, .13, .04, 20).translate(0, up + .02, 0), WOOD.iron), painted(new CylinderGeometry(.07, .07, .13, 12).translate(0, up + .1, 0), '#ffe27a'), roof.translate(0, up + .25, 0),
      load.map(goods => goods.translate(0, QUAY.height + .01, 0))),
    turns: hung(board.up, solid(new PlaneGeometry(board.width, board.height).translate(0, -board.height / 2 - .03, QUAY.foot + .052), sign(port, true)),
      solid(join(box(board.width + .06, board.height + .06, .04, WOOD.mid, .015).translate(0, -board.height / 2 - .03, QUAY.foot + .028), painted(new TorusGeometry(QUAY.foot * .87, .014, 6, 20).rotateX(Math.PI / 2), WOOD.iron)), paint))
  };
}

// ---- Design 'raft': the goods themselves, as large as they go, on a round raft, and the ratio in wooden numbers. Nothing is printed, so it all swings at anchor.
const RAFT = { radius: .45, planks: 7, height: .09, goods: 1.16, number: .28, board: { width: .6, height: .37 } } as const;
/** Numbers cut from a plank, on a grid seven high: outline and width. */
const CUT: Record<string, { width: number; shapes: (readonly [number, number])[][] }> = {
  1: { width: 2.8, shapes: [[[1.1, 0], [2.8, 0], [2.8, 7], [1.4, 7], [0, 5.9], [0, 4.4], [1.1, 5.1]]] },
  2: { width: 5, shapes: [[[0, 0], [5, 0], [5, 1.6], [2.6, 1.6], [5, 3.9], [5, 5.8], [3.8, 7], [1.2, 7], [0, 5.8], [0, 4.6], [1.6, 4.6], [1.6, 5.1], [1.9, 5.4], [3.1, 5.4], [3.4, 5.1], [3.4, 4.5], [0, 1.4]]] },
  3: { width: 5, shapes: [[[0, 1.2], [1.2, 0], [3.8, 0], [5, 1.2], [5, 2.8], [4.3, 3.5], [5, 4.2], [5, 5.8], [3.8, 7], [1.2, 7], [0, 5.8], [0, 4.7], [1.6, 4.7], [1.6, 5.1], [1.9, 5.4], [3.1, 5.4], [3.4, 5.1], [3.4, 4.6], [3, 4.25], [1.9, 4.25], [1.9, 2.75], [3, 2.75], [3.4, 2.4], [3.4, 1.9], [3.1, 1.6], [1.9, 1.6], [1.6, 1.9], [1.6, 2.3], [0, 2.3]]] },
  ':': { width: 1.6, shapes: [[[0, 1.1], [1.6, 1.1], [1.6, 2.7], [0, 2.7]], [[0, 4.1], [1.6, 4.1], [1.6, 5.7], [0, 5.7]]] }
};
function raft(port: Port, { paint }: Kit): Marker {
  const wide = 2 * RAFT.radius / RAFT.planks, unit = RAFT.number / 7, SPACE = .8;
  const planks = Array.from({ length: RAFT.planks }, (_, i) => { const z = (i - (RAFT.planks - 1) / 2) * wide, length = 2 * Math.sqrt(RAFT.radius ** 2 - z ** 2);
    return painted(new CylinderGeometry(wide / 2, wide / 2, length, 10).rotateZ(Math.PI / 2), x => Math.abs(x) > length / 2 - .01 ? '#e6bd80' : i % 2 ? WOOD.mid : '#a5672f').translate(0, RAFT.height - wide / 2, z); });
  let from = -[...ratio(port)].reduce((sum, sign) => sum + CUT[sign]!.width + SPACE, -SPACE) / 2;
  const numbers = [...ratio(port)].flatMap(sign => { const { width, shapes } = CUT[sign]!, left = from; from += width + SPACE;
    return shapes.map(points => painted(new ExtrudeGeometry(new Shape(points.map(([x, y]) => new Vector2((left + x) * unit, y * unit))), { depth: .03, bevelSize: .008, bevelThickness: .008, bevelSegments: 1 }), (_, __, z) => z > .032 ? WOOD.cream : '#c99a5c')); });
  const load = port === 'any' ? KINDS.map((kind, i) => GOODS[kind]().scale(.62, .62, .62).translate([-.25, .25, 0, -.14, .15][i]!, [0, 0, .14, .05, .05][i]!, [-.04, -.04, -.16, .08, .08][i]!)) : [GOODS[port]().scale(RAFT.goods, RAFT.goods, RAFT.goods)];
  const turns = new Group();
  turns.add(solid(join(foam(RAFT.radius * 2.12, RAFT.radius * 2.12), planks, [-.3, .3].map(x => box(.05, .03, .6, WOOD.dark, .008).translate(x, RAFT.height, 0)), load.map(goods => goods.translate(0, RAFT.height, -.12)),
    [box(RAFT.board.width, RAFT.board.height, .04, '#4a2a14', .015).translate(0, RAFT.number / 2, -.02), ...numbers].map(part => part.rotateX(-.42).translate(0, RAFT.height + .03, .33))), paint));
  return { turns };
}

const DESIGNS = { cog, lighthouse, raft };

interface Spot { x: number; y: number }
/** Nearer than `reach`, two harbours share one piece of sea: each then lies this near its own coast, and is this much smaller. */
const CROWDED = { reach: 1, offshore: .36, scale: .78 } as const;
/** Where a marker lies: out at sea, unless another harbour is there too. */
export function berth(harbor: Spot & { ends: Spot[] }, all: readonly Spot[]): Spot & { scale: number } {
  if (!all.some(other => other !== harbor && Math.hypot(other.x - harbor.x, other.y - harbor.y) < CROWDED.reach)) return { x: harbor.x, y: harbor.y, scale: 1 };
  const [a, b] = harbor.ends as [Spot, Spot], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, share = CROWDED.offshore / Math.hypot(harbor.x - x, harbor.y - y);
  return { x: x + (harbor.x - x) * share, y: y + (harbor.y - y) * share, scale: CROWDED.scale };
}

export function buildHarbors(shop: Shop, ground: Group, board: Board) {
  const kit: Kit = { sign: signPainter(shop), paint: new MeshStandardMaterial({ vertexColors: true, roughness: .75, side: DoubleSide }) };
  const plank = new MeshStandardMaterial({ color: WOOD.pier, roughness: .8 }), known = new Map<Port, Marker>(), harbors = harborsOf(board);
  for (const harbor of harbors) {
    const [a, b] = harbor.ends as [Spot, Spot], { x, y, scale } = berth(harbor, harbors);
    for (const end of harbor.ends) {
      const dx = (x - end.x) * PIER.reach, dy = (y - end.y) * PIER.reach, pier = solid(new RoundedBoxGeometry(Math.hypot(dx, dy), PIER.height, PIER.width, 1, .015), plank);
      pier.position.set(end.x + dx / 2, PIER.height / 2, end.y + dy / 2); pier.rotation.y = -Math.atan2(dy, dx); ground.add(pier);
      const post = solid(new CylinderGeometry(PIER.post, PIER.post, PIER.height - BED, 8), plank); post.position.set(end.x + dx * .7, (PIER.height + BED) / 2 + .02, end.y + dy * .7); ground.add(post);
    }
    if (!known.has(harbor.port)) known.set(harbor.port, DESIGNS[HARBOR_DESIGN](harbor.port, kit));
    const { fixed, turns: first } = known.get(harbor.port)!, turns = first.clone();
    turns.position.set(x, WATER + first.position.y * scale, y); turns.scale.setScalar(scale); ground.add(turns); shop.facing.add(turns);
    if (!fixed) continue;
    const body = solid(fixed, kit.paint); body.position.set(x, WATER, y); body.scale.setScalar(scale); ground.add(body);
    // The coast is behind it: its front looks out to sea.
    body.rotation.y = Math.atan2(harbor.x - (a.x + b.x) / 2, harbor.y - (a.y + b.y) / 2);
  }
}
