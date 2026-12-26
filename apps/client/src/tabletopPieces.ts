import { BoxGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Quaternion, Shape, Vector2, Vector3, type BufferGeometry, type Material, type Texture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SEAT_PAINT, art, seatOf, type StandingPiece } from './art';

/** The wooden pieces of the 3D table, in board units (a hex side is 1). Every other piece is a cardboard figure cut from its flat art. */
const WOOD = { dark: '#2b2a2e', quay: '#8a5a2b', gold: '#eab62f', grey: '#9a958c' } as const;
const PAINT: Record<string, string> = Object.fromEntries(SEAT_PAINT.map((paint, seat) => [seatOf(Array.from({ length: seat + 1 }, (_, i) => ({ id: String(i) })), String(seat)), paint]));
const BEVEL = { bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 2, curveSegments: 10 } as const;

const outline = (points: readonly (readonly [number, number])[]) => new Shape(points.map(([x, y]) => new Vector2(x, y)));
/** A silhouette cut from a plank of this thickness, standing on the table with its side to the player. */
const cut = (shape: Shape, thickness: number) => new ExtrudeGeometry(shape, { ...BEVEL, depth: thickness }).translate(0, 0, -thickness / 2);

const house = () => cut(outline([[-.15, 0], [.15, 0], [.15, .19], [0, .33], [-.15, .19]]), .3);
const city = () => cut(outline([[-.27, 0], [.27, 0], [.27, .22], [.02, .22], [.02, .38], [-.125, .52], [-.27, .38]]), .28);
const robber = () => new LatheGeometry([[0, 0], [.17, 0], [.18, .04], [.13, .09], [.115, .14], [.15, .24], [.14, .33], [.085, .4], [.075, .43], [.115, .49], [.12, .55], [.08, .62], [0, .645]].map(([x, y]) => new Vector2(x, y)), 32);
function hull() {
  const shape = new Shape(); shape.moveTo(-.3, 0); shape.lineTo(.24, 0); shape.quadraticCurveTo(.37, .05, .42, .19); shape.lineTo(-.38, .19); shape.quadraticCurveTo(-.37, .06, -.3, 0);
  return cut(shape, .17);
}
function sail() {
  const shape = new Shape(); shape.moveTo(-.22, .27); shape.lineTo(.17, .27); shape.quadraticCurveTo(.3, .46, .12, .66); shape.lineTo(-.2, .66); shape.quadraticCurveTo(-.08, .46, -.22, .27);
  return cut(shape, .035);
}
const mast = () => new BoxGeometry(.045, .56, .045).translate(-.03, .46, 0);
function gate() {
  const shape = outline([[-.38, 0], [.38, 0], [.38, .5], [.2, .72], [-.2, .72], [-.38, .5]]);
  shape.holes.push(new Path([[-.29, -.01], [-.29, .57], [.29, .57], [.29, -.01]].map(([x, y]) => new Vector2(x, y))));
  return cut(shape, .12);
}
function arch() {
  const shape = new Shape(); shape.moveTo(-.42, 0); shape.quadraticCurveTo(0, .3, .42, 0); shape.lineTo(.27, 0); shape.quadraticCurveTo(0, .15, -.27, 0); shape.closePath();
  return cut(shape, .24);
}

/** Which corner, edge or open spot of the board a piece keeps to, whatever its flat drawing is moved aside by. */
type Hold = 'corner' | 'edge' | 'spot';
interface Model { hold: Hold; paint?: string; scale?: number; parts: (() => BufferGeometry)[] }
const SHIP = [hull, sail, mast];
const MODELS: Record<string, Model> = {
  settlement: { hold: 'corner', parts: [house] },
  city: { hold: 'corner', parts: [city] },
  road: { hold: 'edge', parts: [() => new RoundedBoxGeometry(.66, .11, .12, 2, .02).translate(0, .055, 0)] },
  robber: { hold: 'spot', paint: WOOD.dark, parts: [robber] },
  ship: { hold: 'edge', scale: .86, parts: SHIP },
  ep_ship: { hold: 'edge', parts: SHIP },
  pirate_ship: { hold: 'spot', paint: WOOD.dark, scale: 1.15, parts: SHIP },
  wall: { hold: 'corner', parts: [() => new RoundedBoxGeometry(.66, .09, .46, 2, .02).translate(0, .045, 0)] },
  metropolis: { hold: 'corner', paint: WOOD.gold, parts: [gate] },
  harbor_settlement: { hold: 'corner', paint: WOOD.quay, parts: [() => new CylinderGeometry(.31, .33, .07, 32).translate(0, .035, 0)] },
  bridge: { hold: 'edge', parts: [arch] }
};
/** Figures that stand on a corner, though their flat art is drawn a little above it. */
const AT_CORNER = /^knight_level/;
/** Counters lie on their tile. */
const LYING = /^(fish_token|commodity)/;
/** Goods stand on whatever carries them when it is this near. */
const CARGO = /^(cargo|commodity)/, CARRIER = /^(ep_ship|wagon)/;
const ABOARD = { reach: .32, height: .2 } as const;

const kindOf = (name: string) => name.replace(/_(falling|rising|vertical)$/, '');

export interface Spots { corners: readonly { x: number; y: number }[]; edges: { x: number; y: number; angle: number }[] }
const nearest = <T extends { x: number; y: number }>(spots: readonly T[], at: { x: number; y: number }): T =>
  spots.reduce((best, spot) => Math.hypot(spot.x - at.x, spot.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y) ? spot : best);

/** Where a piece stands on the table and which way it lies. */
export function placeOf(piece: StandingPiece, { corners, edges }: Spots, all: readonly StandingPiece[]): { x: number; y: number; height: number; angle: number } {
  const hold = MODELS[kindOf(piece.name)]?.hold ?? (AT_CORNER.test(piece.name) ? 'corner' : 'spot');
  const angle = hold === 'edge' ? nearest(edges, piece).angle : 0;
  const aboard = CARGO.test(piece.name) && all.some(other => CARRIER.test(other.name) && Math.hypot(other.x - piece.x, other.y - piece.y) < ABOARD.reach);
  const { x, y } = hold === 'corner' ? nearest(corners, piece) : piece;
  return { x, y, height: aboard ? ABOARD.height : 0, angle };
}

export interface Pictures {
  /** The art as a texture, and how far its lowest painted pixel is from its lower edge, as a part of its height. */
  figure: (href: string, ready: (padding: number) => void) => Texture;
}
/** Builds a piece at the origin; counters lie down unless something carries them. `userData.faces` marks a figure that turns with the camera. */
export function buildPiece(piece: StandingPiece, pictures: Pictures, aboard = false, href = art(piece.seat ? `${piece.name}_${piece.seat}` : piece.name)): Group {
  const group = new Group(), kind = kindOf(piece.name), model = MODELS[kind], opacity = piece.opacity ?? 1;
  const see = { transparent: opacity < 1, opacity };
  const add = (geometry: BufferGeometry, material: Material) => { const mesh = new Mesh(geometry, material); mesh.castShadow = opacity === 1; mesh.receiveShadow = true; group.add(mesh); return mesh; };
  if (model) {
    const wood = new MeshStandardMaterial({ color: model.paint ?? PAINT[piece.seat ?? ''] ?? WOOD.grey, roughness: .5, ...see });
    for (const part of model.parts) add(part(), wood);
    group.scale.setScalar(model.scale ?? 1);
    return group;
  }
  const lying = LYING.test(piece.name) && !aboard, { size } = piece;
  const card = new PlaneGeometry(size, size).translate(0, size / 2, 0);
  const material = new MeshStandardMaterial({ roughness: .8, side: DoubleSide, alphaTest: .4, ...see });
  const figure = add(card, material);
  material.map = pictures.figure(href, padding => { if (!lying) figure.position.y = -padding * size; });
  if (lying) { figure.rotation.x = -Math.PI / 2; figure.position.set(0, .025, size / 2); }
  else {
    group.userData.faces = true;
    add(new CylinderGeometry(size * .26, size * .28, .035, 24).translate(0, .018, 0), new MeshStandardMaterial({ color: WOOD.quay, roughness: .7, ...see }));
  }
  return group;
}

/** The side of a die that shows each value, in the order three.js numbers a box's sides: right, left, top, bottom, front, back. */
export const DIE_SIDES = [2, 5, 1, 6, 3, 4] as const;
const SIDE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new Vector3(x, y, z));
/** Turns a die so `value` is on top. */
export const dieShowing = (value: number) => new Quaternion().setFromUnitVectors(SIDE_NORMALS[DIE_SIDES.indexOf(value as 1)]!, new Vector3(0, 1, 0));
export const DIE_SIZE = .46;
export const dieShape = () => new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, .07);
