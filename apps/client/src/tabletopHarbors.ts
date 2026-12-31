import { BoxGeometry, BufferAttribute, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshStandardMaterial, RingGeometry, Shape, SphereGeometry, Vector2, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Board, Resource } from '@hex/rules';
import { harborsOf } from './Board';
import type { Shop } from './tabletopShop';
import { SEA_TOP } from './tabletopTiles';

/** The harbours of the 3D table, in board units: two piers to the corners they serve, and a raft that shows what they trade. */

type Port = Resource | 'any';
/** Posts go down to here, under any water. */
const BED = -.09;
const PIER = { height: .05, width: .1, reach: .62, post: .022 } as const;
const KINDS: Resource[] = ['brick', 'lumber', 'wool', 'grain', 'ore'];
const WOOD = { pier: '#b9772f', dark: '#6b3f1d', mid: '#94592a', light: '#c08443', cream: '#fff3d6' } as const;
const FOAM = { ripple: '#2f93bb', surf: '#c4ebf3', up: .006 } as const;
const ratio = (port: Port) => port === 'any' ? '3:1' : '2:1';

// Everything that does not move against its neighbours is one painted shape, so a raft takes two draws.
/** A shape in one colour, or in a colour for each of its triangles, ready to be joined with others. */
function painted(shape: BufferGeometry, color: string | ((x: number, y: number, z: number) => string)): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape, plain = typeof color === 'string', at = flat.getAttribute('position'), paints = new Float32Array(at.count * 3), mix = new Color(plain ? color : undefined);
  for (let i = 0; i < at.count; i += 3) {
    const middle = (axis: 0 | 1 | 2) => (at.getComponent(i, axis) + at.getComponent(i + 1, axis) + at.getComponent(i + 2, axis)) / 3;
    if (!plain) mix.set(color(middle(0), middle(1), middle(2)));
    for (let corner = 0; corner < 3; corner++) mix.toArray(paints, (i + corner) * 3);
  }
  flat.setAttribute('color', new BufferAttribute(paints, 3)); flat.deleteAttribute('uv'); flat.clearGroups();
  return flat;
}
const join = (...shapes: (BufferGeometry | BufferGeometry[])[]) => mergeGeometries(shapes.flat())!;
/** Rounded edges take nine times the triangles: `round` is for what the player looks at. */
const box = (width: number, height: number, depth: number, color: string, round = 0) => painted(round ? new RoundedBoxGeometry(width, height, depth, 1, round) : new BoxGeometry(width, height, depth), color);
const rod = (radius: number, length: number, color: string, sides = 8) => painted(new CylinderGeometry(radius, radius, length, sides), color);
/** Still water breaking around something that lies in it. */
const foam = (width: number, depth: number) => ([[1.16, FOAM.ripple], [1, FOAM.surf]] as const).map(([size, color], i) => {
  const patch = new CircleGeometry(.5, 30).rotateX(-Math.PI / 2), edge = patch.getAttribute('position');
  for (let n = 1; n < edge.count; n++) { const wave = 1 + .05 * Math.sin(n * 2 * Math.PI / 5); edge.setXYZ(n, edge.getX(n) * wave, 0, edge.getZ(n) * wave); }
  return painted(patch.scale(width * size, 1, depth * size).translate(0, FOAM.up * (i + 1), 0), color);
});

/** The goods of the resource cards, each about .5 wide and .45 high, with their best side to the front. `small`: one of five on a raft. */
const GOODS: Record<Resource, (small: boolean) => BufferGeometry> = {
  brick: small => {
    const shades = ['#d4603f', '#e0795a', '#c04e31'], size = { width: .16, height: .1, depth: .15, gap: .008 }, bricks: BufferGeometry[] = [];
    for (let row = 0; row < 4; row++) for (let deep = 0; deep < 2; deep++) {
      const count = row > 2 ? 2 : 3;
      for (let i = 0; i < count; i++) bricks.push(box(size.width - size.gap, size.height - size.gap, size.depth - size.gap, shades[(row * 2 + i + deep) % 3]!, small ? 0 : .014)
        .translate((i - (count - 1) / 2) * size.width + (row === 1 ? .025 : row === 2 ? -.02 : 0), .05 + (row + .5) * size.height, (deep - .5) * size.depth));
    }
    return join(bricks, box(.54, .03, .34, WOOD.light).translate(0, .035, 0), [-.2, 0, .2].map(x => box(.07, .03, .34, WOOD.dark).translate(x, .01, 0)));
  },
  lumber: () => {
    const radius = .085, log = () => [painted(new CylinderGeometry(radius, radius, .44, 12).rotateX(Math.PI / 2), (_, __, z) => Math.abs(z) > .21 ? '#f3cf94' : '#80491f'),
      ...[-1, 1].map(end => painted(new RingGeometry(radius * .4, radius * .6, 12).rotateY(end < 0 ? Math.PI : 0).translate(0, 0, end * .222), '#b9793a'))];
    return join([[-1, 0], [0, 0], [1, 0], [-.5, 1], [.5, 1], [0, 2]].flatMap(([x, row]) => log().map(part => part.translate(x! * radius * 2, radius + row! * radius * 1.74, 0))));
  },
  wool: () => {
    const white = '#fbfaf4', slate = '#75899a', dark = '#35414d';
    const fleece = ([
      [-.07, .207, .104, .112, .126], [.035, .19, .105, .11, .145], [.137, .212, .096, .11, .122],
      [-.064, .31, .103, .106, .128], [.038, .325, .099, .11, .14], [.132, .3, .095, .104, .118]
    ] as const).map(([x, y, w, h, d]) => painted(new SphereGeometry(1, 8, 6).scale(w, h, d).translate(x, y, 0), (_, up) => up < .155 ? '#cfd9e0' : white));
    const legs = [-.074, .13].flatMap(x => [-.069, .069].map(z => rod(.032, .18, dark, 6).translate(x - z * .18, .09, z)));
    const head = join(painted(new SphereGeometry(1, 8, 6).scale(.087, .096, .078), slate),
      painted(new SphereGeometry(1, 8, 4).scale(.063, .046, .054), '#536777').translate(0, -.042, .065),
      painted(new SphereGeometry(1, 6, 4).scale(.027, .016, .014), dark).translate(0, -.031, .113),
      [-1, 1].flatMap(side => [
        painted(new SphereGeometry(.019, 6, 4), '#21303e').translate(side * .047, .012, .064),
        painted(new SphereGeometry(1, 6, 4).scale(.061, .029, .032).rotateZ(-side * .38), '#536777').translate(side * .106, .032, -.014)
      ]), [-1, 0, 1].map(i => painted(new SphereGeometry(1, 6, 4).scale(.046, .039, .052), white).translate(i * .051, i ? .07 : .086, .025)));
    return join(legs, fleece, head.rotateY(-.9).translate(-.16, .337, .03),
      painted(new SphereGeometry(1, 6, 4).scale(.052, .039, .042).rotateZ(.6), white).translate(.226, .31, 0));
  },
  grain: () => {
    const sack = painted(new LatheGeometry([[0, 0], [.17, 0], [.215, .05], [.22, .15], [.185, .25], [.165, .28], [.185, .31], [.16, .315], [.14, .29], [0, .31]].map(([x, y]) => new Vector2(x, y)), 14), (x, y, z) => y > .285 && Math.hypot(x, z) < .15 ? '#f2b430' : y > .262 ? '#c99a55' : '#f5e6c0');
    const ear = (lean: number, front: number) => [rod(.01, .24, '#c98a1e', 5).translate(0, .1, 0), ...[0, 1, 2, 3].flatMap(i => (i === 3 ? [0] : [-1, 1]).map(side => painted(new SphereGeometry(.03, 5, 4).scale(.8, 1.5, .8), '#ffc637').translate(side * .026, .15 + i * .043, 0)))]
      .map(part => part.rotateZ(lean).translate(-lean * .2, .26, front));
    return join(sack, ear(.42, 0), ear(.13, .03), ear(-.16, -.03), ear(-.45, .01));
  },
  ore: () => {
    const side = new Shape([[-.2, 0], [.2, 0], [.26, .18], [-.26, .18]].map(([x, y]) => new Vector2(x, y)));
    const rock = (size: number, color: string, x: number, y: number, z: number, turn: number) => painted(new IcosahedronGeometry(size, 0).scale(1, .85, 1).rotateY(turn).rotateX(turn / 2), color).translate(x, y, z);
    return join(painted(new ExtrudeGeometry(side, { depth: .26, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 }).translate(0, .09, -.13), '#4f78b5'), box(.58, .04, .33, '#8fb2e2', .012).translate(0, .28, 0),
      [-.13, .13].flatMap(x => [-.15, .15].flatMap(z => [painted(new CylinderGeometry(.07, .07, .035, 12).rotateX(Math.PI / 2), '#2b3442'), painted(new CylinderGeometry(.03, .03, .045, 6).rotateX(Math.PI / 2), '#d5dfec')].map(part => part.translate(x, .07, z)))),
      rock(.13, '#d9e0e8', 0, .37, .01, .4), rock(.1, '#b4bfcb', -.15, .33, .03, 1.1), rock(.1, '#c5ced8', .15, .33, -.02, 2), rock(.08, '#eef2f6', .06, .34, .1, 2.6), rock(.08, '#9fabb9', -.07, .35, -.08, .9));
  }
};

const solid = (shape: BufferGeometry, material: MeshStandardMaterial) => { const mesh = new Mesh(shape, material); mesh.castShadow = mesh.receiveShadow = true; return mesh; };
/** What stands at a harbour: the goods themselves on a round raft, and a board with the ratio in wooden numbers. Nothing is printed, and it all swings at anchor to face the player. */
const RAFT = { radius: .45, planks: 7, height: .09, goods: 1.16, number: .28, board: { width: .6, height: .37, lean: .42 } } as const;
/** Numbers cut from a plank, on a grid seven high: outline and width. */
const CUT: Record<string, { width: number; shapes: (readonly [number, number])[][] }> = {
  1: { width: 2.8, shapes: [[[1.1, 0], [2.8, 0], [2.8, 7], [1.4, 7], [0, 5.9], [0, 4.4], [1.1, 5.1]]] },
  2: { width: 5, shapes: [[[0, 0], [5, 0], [5, 1.6], [2.6, 1.6], [5, 3.9], [5, 5.8], [3.8, 7], [1.2, 7], [0, 5.8], [0, 4.6], [1.6, 4.6], [1.6, 5.1], [1.9, 5.4], [3.1, 5.4], [3.4, 5.1], [3.4, 4.5], [0, 1.4]]] },
  3: { width: 5, shapes: [[[0, 1.2], [1.2, 0], [3.8, 0], [5, 1.2], [5, 2.8], [4.3, 3.5], [5, 4.2], [5, 5.8], [3.8, 7], [1.2, 7], [0, 5.8], [0, 4.7], [1.6, 4.7], [1.6, 5.1], [1.9, 5.4], [3.1, 5.4], [3.4, 5.1], [3.4, 4.6], [3, 4.25], [1.9, 4.25], [1.9, 2.75], [3, 2.75], [3.4, 2.4], [3.4, 1.9], [3.1, 1.6], [1.9, 1.6], [1.6, 1.9], [1.6, 2.3], [0, 2.3]]] },
  ':': { width: 1.6, shapes: [[[0, 1.1], [1.6, 1.1], [1.6, 2.7], [0, 2.7]], [[0, 4.1], [1.6, 4.1], [1.6, 5.7], [0, 5.7]]] }
};
/** Where the board stands: low in front of the goods, or, with the coast beside or before the raft, on its posts behind them. Otherwise it hides a house on the coast, or a house hides it. */
const STAND = { low: { up: .03, z: .33 }, high: { up: .5, z: -.3 }, from: -.4, to: -.1 } as const;
/** `coast` is 1 when the coast lies straight before the raft, as the player sees it, and -1 when it lies behind. */
export function boardStand(coast: number) {
  const { low, high, from, to } = STAND, t = Math.min(1, Math.max(0, (coast - from) / (to - from)));
  // It goes up first and then back, over the goods.
  return { up: low.up + (high.up - low.up) * Math.sqrt(1 - (1 - t) ** 2), z: low.z + (high.z - low.z) * t };
}
function raft(port: Port): { goods: BufferGeometry; board: BufferGeometry } {
  const wide = 2 * RAFT.radius / RAFT.planks, unit = RAFT.number / 7, SPACE = .8;
  const planks = Array.from({ length: RAFT.planks }, (_, i) => { const z = (i - (RAFT.planks - 1) / 2) * wide, length = 2 * Math.sqrt(RAFT.radius ** 2 - z ** 2);
    return painted(new CylinderGeometry(wide / 2, wide / 2, length, 8).rotateZ(Math.PI / 2), x => Math.abs(x) > length / 2 - .01 ? '#e6bd80' : i % 2 ? WOOD.mid : '#a5672f').translate(0, RAFT.height - wide / 2, z); });
  let from = -[...ratio(port)].reduce((sum, sign) => sum + CUT[sign]!.width + SPACE, -SPACE) / 2;
  const numbers = [...ratio(port)].flatMap(sign => { const { width, shapes } = CUT[sign]!, left = from; from += width + SPACE;
    return shapes.map(points => painted(new ExtrudeGeometry(new Shape(points.map(([x, y]) => new Vector2((left + x) * unit, y * unit))), { depth: .03, bevelSize: .008, bevelThickness: .008, bevelSegments: 1 }), (_, __, z) => z > .032 ? WOOD.cream : '#c99a5c')); });
  const load = port === 'any' ? KINDS.map((kind, i) => GOODS[kind](true).scale(.62, .62, .62).translate([-.25, .25, 0, -.14, .15][i]!, [0, 0, .14, .05, .05][i]!, [-.04, -.04, -.16, .08, .08][i]!)) : [GOODS[port](false).scale(RAFT.goods, RAFT.goods, RAFT.goods)];
  return { goods: join(foam(RAFT.radius * 2.12, RAFT.radius * 2.12), planks, [-.3, .3].map(x => box(.05, .03, .6, WOOD.dark).translate(x, RAFT.height, 0)), load.map(goods => goods.translate(0, RAFT.height, 0))),
    board: join([-1, 1].map(side => rod(.022, STAND.high.up + .1, WOOD.dark).translate(side * RAFT.board.width * .36, -STAND.high.up / 2, -.05)),
    [box(RAFT.board.width, RAFT.board.height, .04, '#4a2a14', .015).translate(0, RAFT.number / 2, -.02), ...numbers].map(part => part.rotateX(-RAFT.board.lean))) };
}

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
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: .75 }), plank = new MeshStandardMaterial({ color: WOOD.pier, roughness: .8 });
  const known = new Map<Port, ReturnType<typeof raft>>(), harbors = harborsOf(board), piers: BufferGeometry[] = [];
  for (const harbor of harbors) {
    const { x, y, scale } = berth(harbor, harbors);
    for (const end of harbor.ends) {
      const dx = (x - end.x) * PIER.reach, dy = (y - end.y) * PIER.reach, pier = new RoundedBoxGeometry(Math.hypot(dx, dy), PIER.height, PIER.width, 1, .015).rotateY(-Math.atan2(dy, dx)).translate(end.x + dx / 2, PIER.height / 2, end.y + dy / 2);
      const post = new CylinderGeometry(PIER.post, PIER.post, PIER.height - BED, 8).translate(end.x + dx * .7, (PIER.height + BED) / 2 + .02, end.y + dy * .7);
      piers.push(pier.index ? pier.toNonIndexed() : pier, post.toNonIndexed());
    }
    if (!known.has(harbor.port)) known.set(harbor.port, raft(harbor.port));
    const { goods, board: numbers } = known.get(harbor.port)!, marker = new Group(), sign = solid(numbers, paint), [a, b] = harbor.ends as [Spot, Spot];
    const coast = Math.atan2((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - y);
    marker.userData.walk = (turn: number) => { const { up, z } = boardStand(Math.cos(coast - turn)); sign.position.set(0, RAFT.height + up, z); };
    marker.add(solid(goods, paint), sign); marker.position.set(x, SEA_TOP, y); marker.scale.setScalar(scale); ground.add(marker); shop.facing.add(marker);
  }
  if (piers.length) ground.add(solid(join(piers), plank));
}
