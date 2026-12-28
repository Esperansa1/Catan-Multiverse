import { CatmullRomCurve3, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEAT_PAINT } from './art';
import type { Place, Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** The people around the 3D table and their chairs, in board units. Built at the middle of a table edge, on the wood: x to their right as the viewer sees it from there, z away from the table. */

/** Someone at the table: their seat in the game, and whether anyone is to be seen on the chair. */
export interface Sitter { seat: number; seen: boolean }

/** Low, so that the first view has room for them behind the table. */
export const HEAD = { radius: .8, y: 1.95, z: 1.15 } as const;
const SKIN = ['#efc39a', '#a86d42', '#f4d2b0', '#d79c68', '#75482c', '#e5b184'] as const;
const CHAIR = { wood: '#6b4123', width: 3.3, back: 1.15, seat: -2.6, z: 2.75, post: .26 } as const;
/** From this side on (the cosine between the player's way of looking and theirs) someone would sit in the way, and is gone at the second. */
const ASIDE = { from: .1, gone: .45 } as const;

const ball = (radius: number, x: number, y: number, z: number) => new SphereGeometry(radius, radius > .5 ? 20 : 12, radius > .5 ? 14 : 8).translate(x, y, z);
const both = (part: (side: 1 | -1) => BufferGeometry[]) => [...part(1), ...part(-1)];

/** Jumper, and arms that rest on the edge of the table. */
const jumper = () => mergeGeometries([
  new LatheGeometry([[0, -2.5], [1.05, -2.5], [1.15, -1], [1.12, .1], [.98, .65], [.66, 1], [.34, 1.18], [0, 1.2]].map(([x, y]) => new Vector2(x, y)), 28).scale(1.2, 1, .78).translate(0, 0, 1.35),
  ...both(side => [ball(.4, side * 1.12, .58, 1.3),
    new TubeGeometry(new CatmullRomCurve3([[1.15, .6, 1.3], [1.6, .1, .95], [1.5, .22, .35], [.95, .26, .02]].map(([x, y, z]) => new Vector3(side * x!, y, z))), 12, .27, 9)])
])!;
const skin = () => mergeGeometries([ball(HEAD.radius, 0, HEAD.y, HEAD.z), ball(.1, 0, HEAD.y - .06, HEAD.z - HEAD.radius),
  ...both(side => [ball(.24, side * .84, .25, -.06), ball(.17, side * HEAD.radius, HEAD.y - .04, HEAD.z)])])!;
const eyes = () => mergeGeometries([...both(side => [ball(.085, side * .27, HEAD.y + .1, HEAD.z - .74)]),
  new TorusGeometry(.2, .03, 8, 14, Math.PI).rotateZ(Math.PI).translate(0, HEAD.y - .2, HEAD.z - .755)])!;

/** Hair or a hat, around the middle of the head. The brow is towards the table, at -z. */
const cap = (size = 1.08, tilt = .5, share = .5) => new SphereGeometry(HEAD.radius * size, 24, 12, 0, Math.PI * 2, 0, Math.PI * share).rotateX(tilt);
const lathe = (points: readonly (readonly [number, number])[]) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 28);
/** One a seat, so that players differ by more than their colour. */
const TOPS: readonly { color: string; parts: () => BufferGeometry[] }[] = [
  { color: '#5a3018', parts: () => [cap(), ball(.3, .12, .82, -.18), ball(.24, -.24, .82, -.05)] }, // a tuft
  { color: '#f0e2c0', parts: () => [cap(1.1, .15, .46), new TorusGeometry(.8, .16, 10, 28).rotateX(Math.PI / 2 + .15).translate(0, .1, 0), ball(.24, 0, 1.02, .12)] }, // a woollen hat
  { color: '#2c1f1a', parts: () => [cap(), ball(.4, 0, .92, .34)] }, // a bun
  { color: '#d9b36a', parts: () => [lathe([[0, .95], [.42, .93], [.6, .8], [.68, .34], [1.35, .24], [1.35, .18], [.6, .2], [0, .2]]).rotateX(.12)] }, // a straw hat
  { color: '#8c8478', parts: () => [cap(1.1), new SphereGeometry(.86, 20, 12).scale(1, 1, .62).translate(0, -.22, .36)] }, // long hair
  { color: '#23324a', parts: () => [lathe([[0, .92], [.85, .86], [.92, .7], [.72, .42], [.8, .16], [0, .16]]).rotateX(.1), new CylinderGeometry(.62, .62, .07, 24).scale(1, 1, .7).rotateX(-.2).translate(0, .22, -.6)] } // a captain's cap
];

const chair = (floor: number) => {
  const { width, back, seat, z, post } = CHAIR, half = width / 2 - post / 2, box = (w: number, h: number, d: number, x: number, y: number, at: number) => new RoundedBoxGeometry(w, h, d, 1, .06).translate(x, y, at);
  return mergeGeometries([box(width, .3, 2.7, 0, seat, 1.45),
    ...both(side => [box(post, back - floor, post, side * half, (back + floor) / 2, z), box(post, seat - floor, post, side * half, (seat + floor) / 2, .25)]),
    ...[-.9, -.15, .65].map(y => box(width - post, .42, .14, 0, y, z))])!;
};

/** Where someone sits: the middle of their side of the table for the viewer, who has the cards there, and behind their own area for the others. */
export function chairOf({ table, hand }: Seating, { x, y, turn, side }: Seating['seats'][number]): Place {
  return { turn, x: side === 0 ? hand.x : side === 1 ? table.x : side === 3 ? table.x + table.width : x, y: side === 0 ? table.y + table.height : side === 2 ? table.y : y };
}

/** `wood` is the height of the table, `floor` that of the floor below it. */
export function seatPeople({ scene, draw, discard }: Shop, wood: number, floor: number) {
  let people: { group: Group; turn: number; materials: MeshStandardMaterial[] }[] = [], told = '', at: Seating | undefined, from = 0;
  /** Nobody sits between the player and the table: whoever does is not shown for as long. */
  const clear = () => { for (const { group, turn, materials } of people) {
    const here = 1 - Math.min(1, Math.max(0, (Math.cos(turn - from) - ASIDE.from) / (ASIDE.gone - ASIDE.from)));
    group.visible = here > 0; for (const material of materials) { material.opacity = here; material.transparent = here < 1; }
  } };
  return {
    /** Seats these players, the viewer's place first and then in turn order. */
    sit: (seating: Seating, sitters: readonly Sitter[]) => {
      const news = JSON.stringify(sitters); if (at === seating && told === news) return;
      at = seating; told = news; for (const { group } of people) discard(group);
      const shapes = { jumper: jumper(), skin: skin(), eyes: eyes(), chair: chair(floor - wood) };
      people = seating.seats.map((place, i) => {
        const group = new Group(), { x, y, turn } = chairOf(seating, place), { seat, seen } = sitters[i]!, materials: MeshStandardMaterial[] = [];
        const add = (geometry: BufferGeometry, color: string, roughness = .85) => { const material = new MeshStandardMaterial({ color, roughness }), mesh = new Mesh(geometry, material); mesh.receiveShadow = true; materials.push(material); group.add(mesh); return mesh; };
        add(shapes.chair, CHAIR.wood, .6);
        if (seen) {
          const top = TOPS[seat % TOPS.length]!;
          add(shapes.jumper, SEAT_PAINT[seat % SEAT_PAINT.length]!); add(shapes.skin, SKIN[seat % SKIN.length]!, .6); add(shapes.eyes, '#2b1c14', .3);
          add(mergeGeometries(top.parts())!, top.color).position.set(0, HEAD.y, HEAD.z);
        }
        group.position.set(x, wood, y); group.rotation.y = turn; scene.add(group);
        return { group, turn, materials };
      });
      clear(); draw();
    },
    /** Told from which side the player looks. */
    look: (turn: number) => { from = turn; clear(); }
  };
}
