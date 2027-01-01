import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Texture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SEAT_PAINT, art, seatOf, type StandingPiece } from './art';
import { buildMark, MARK } from './tabletopMarks';
import { MODELS, assemble } from './tabletopModels';
import type { Shop } from './tabletopShop';

/** Where the pieces of the 3D table stand, and how they are put together from their models (tabletopModels.ts). */
const UNOWNED = '#a9a398';
const PAINT: Record<string, string> = Object.fromEntries(SEAT_PAINT.map((paint, seat) => [seatOf(Array.from({ length: seat + 1 }, (_, i) => ({ id: String(i) })), String(seat)), paint]));

/** Which corner or edge of the board a piece keeps to, whatever its flat drawing is moved aside by. Others stand where they are drawn. */
const AT_CORNER = /^(settlement|city)(_|$)|^(wall|metropolis|harbor_settlement|knight_level\d)$/, ON_EDGE = /^(road|ship)(_|$)|^(ep_ship|bridge)$/;
/** Pieces with a front, which they turn to the player who walks around the table. Buildings, ships and wagons stay as they stand. */
const FACES = /^(pirate_ship_kraken|knight|defender|tb_knight|robber|merchant|barbarian$|lair|island_bonus|fish_token|commodity|cargo)/;
/** Marks for a choice are simply there, not put down by hand. */
const STILL = /^(spot|rope|cue)/;
/** Goods stand on whatever carries them when it is this near: in line with a ship on its deck, or in the open bed of a wagon. */
const CARGO = /^(cargo|commodity)/, REACH = .32, DECK = .125, BED = { x: .155, height: .13 } as const;
/** A piece this near the middle of an edge, or a corner, is on it. Figures stand on the road there, wagons straddle it. */
const ON = .12, ROAD_TOP = .125, ON_ROAD = /^(tb_knight|barbarian)$/;
/** Whatever its skin. */
const HOUSE = /^(settlement|city)(_|$)/;
/** How far a wagon keeps to the front of a house on its corner. */
const BESIDE = .22;

const kindOf = (name: string) => name.replace(/_(falling|rising|vertical)$/, '');

export interface Spots { corners: readonly { x: number; y: number }[]; edges: { x: number; y: number; angle: number }[] }
const nearest = <T extends { x: number; y: number }>(spots: readonly T[], at: { x: number; y: number }): T =>
  spots.reduce((best, spot) => Math.hypot(spot.x - at.x, spot.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y) ? spot : best);

/** Where a piece stands on the table and which way it lies. */
export function placeOf(piece: StandingPiece, spots: Spots, all: readonly StandingPiece[]): { x: number; y: number; height: number; angle: number } {
  const kind = kindOf(piece.name), { corners, edges } = spots, apart = (other: { x: number; y: number }) => Math.hypot(other.x - piece.x, other.y - piece.y);
  if (CARGO.test(kind)) {
    const carriers = all.filter(other => /^(ep_ship|wagon)/.test(other.name) && apart(other) < REACH), carrier = carriers.length && nearest(carriers, piece);
    if (carrier) {
      const under = placeOf(carrier, spots, all), ahead = { x: Math.cos(under.angle), y: -Math.sin(under.angle) }, wagon = carrier.name === 'wagon';
      const along = wagon ? BED.x : (piece.x - under.x) * ahead.x + (piece.y - under.y) * ahead.y;
      return { x: under.x + ahead.x * along, y: under.y + ahead.y * along, height: wagon ? BED.height : DECK, angle: under.angle };
    }
  }
  const edge = nearest(edges, piece), on = ON_EDGE.test(kind) || (kind === 'wagon' && apart(edge) < ON);
  // An edge has no direction of its own: a bow always points down the board, as in the flat drawings, which place the cargo by it.
  const angle = on ? edge.angle > 0 ? edge.angle - Math.PI : edge.angle : 0;
  const height = ON_ROAD.test(kind) && all.some(other => /^road/.test(other.name) && apart(other) < ON) ? ROAD_TOP : 0;
  const { x, y } = AT_CORNER.test(kind) ? nearest(corners, piece) : piece;
  return { x, y: kind === 'wagon' && all.some(other => HOUSE.test(other.name) && apart(other) < ON) ? y + BESIDE : y, height, angle };
}

/** A palace fits around the classic city that earned it. It takes the place of any other. */
export const replaced = (piece: StandingPiece, { corners }: Spots, all: readonly StandingPiece[]) =>
  piece.name.startsWith('city_') && all.some(other => other.name === 'metropolis' && nearest(corners, other) === nearest(corners, piece));

export interface Pictures {
  /** The art as a texture, and how far its lowest painted pixel is from its lower edge, as a part of its height. */
  figure: (href: string, ready: (padding: number) => void) => Texture;
  /** `Shop.picture`, for signs and counters. */
  print: Shop['picture'];
}
/** What a table has built so far. It goes with its table, so an old one leaves nothing behind. */
const shelves = new WeakMap<Pictures, Map<string, BufferGeometry | MeshStandardMaterial>>();
function shared<T extends BufferGeometry | MeshStandardMaterial>(pictures: Pictures, key: string, make: () => T): T {
  const shelf = shelves.get(pictures) ?? shelves.set(pictures, new Map()).get(pictures)!, known = shelf.get(key); if (known) return known as T;
  // Others still use it when one piece is taken away; sending it to the graphics card again, or compiling its shader again, would stutter.
  const made = make(); made.dispose = () => {}; shelf.set(key, made); return made;
}
/** The one shape and the one material of a solid piece, the same for all equal pieces of this table: for an `InstancedMesh` too. */
export function pieceShape({ name, seat, paint, opacity = 1 }: Pick<StandingPiece, 'name' | 'seat' | 'paint' | 'opacity'>, pictures: Pictures, aboard = false) {
  const kind = kindOf(name), eased = kind.startsWith('knight_level') ? opacity < 1 : kind.startsWith('commodity') && aboard;
  return { geometry: shared(pictures, `${kind}:${seat}:${paint}:${eased}`, () => assemble(MODELS[kind]!(eased), PAINT[seat ?? ''] ?? paint ?? UNOWNED)),
    material: shared(pictures, 'wood', () => new MeshStandardMaterial({ vertexColors: true, roughness: .55 })) };
}

/**
 * Builds a piece at the origin; goods lose their counter when something carries them. `userData.faces` marks a piece that turns with the camera.
 * With `href`, or without a model, it is a cardboard figure of that picture, which also leans back (`userData.leans`).
 */
export function buildPiece(piece: StandingPiece, pictures: Pictures, aboard = false, href?: string): Group {
  if (MARK.test(piece.name)) return buildMark(piece, pictures);
  const group = new Group(), kind = kindOf(piece.name), { opacity = 1, size } = piece;
  group.userData.still = STILL.test(kind);
  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, solid = true) => { const mesh = new Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = solid; group.add(mesh); return mesh; };
  if (MODELS[kind] && !href) {
    const { geometry, material } = pieceShape(piece, pictures, aboard);
    group.userData.faces = FACES.test(kind);
    // A knight at rest is drawn see-through on the flat board; here it sits down instead.
    if (opacity === 1 || kind.startsWith('knight_level')) add(geometry, material);
    else {
      // Its depth goes first, so only the outside of a see-through piece shows.
      add(geometry, shared(pictures, 'outside', () => new MeshStandardMaterial({ transparent: true, colorWrite: false })), false);
      add(geometry, shared(pictures, `ghost:${opacity}`, () => new MeshStandardMaterial({ vertexColors: true, roughness: .55, transparent: true, opacity })), false);
    }
    return group;
  }
  const material = new MeshStandardMaterial({ roughness: .8, side: DoubleSide, alphaTest: .4 }), figure = add(new PlaneGeometry(size, size).translate(0, size / 2, 0), material);
  material.map = pictures.figure(href ?? art(piece.seat ? `${piece.name}_${piece.seat}` : piece.name), padding => { figure.position.y = -padding * size; });
  add(new CylinderGeometry(size * .26, size * .28, .035, 24).translate(0, .018, 0), new MeshStandardMaterial({ color: '#8a5a2b', roughness: .7 }));
  group.userData.faces = group.userData.leans = true;
  return group;
}

/** The side of a die that shows each value, in the order three.js numbers a box's sides: right, left, top, bottom, front, back. */
export const DIE_SIDES = [2, 5, 1, 6, 3, 4] as const;
const SIDE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new Vector3(x, y, z));
/** Turns a die so `value` is on top. */
export const dieShowing = (value: number) => new Quaternion().setFromUnitVectors(SIDE_NORMALS[DIE_SIDES.indexOf(value as 1)]!, new Vector3(0, 1, 0));
export const DIE_SIZE = .46;
export const dieShape = () => new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, .07);
