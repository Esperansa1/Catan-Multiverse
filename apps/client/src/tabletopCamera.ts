import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import type { Box } from './seaLayout';
import { HOME, homeOf, type CameraView } from './useCamera';

/** How the 3D table is seen. Board x and y are the table's x and z; the tops of the tiles are at height 0. */
const FIELD_OF_VIEW = 34;
/** Kept in view around the table's edge, in board units, and the share of the room it fills. */
const SHORE = .2, FILL = .97;
/** Pixels of the page that its buttons take around the table, on a phone held upright, on one on its side (the widths and heights of style.css) and on any larger page. */
const BUTTONS = { upright: { left: 4, right: 4, top: 52, bottom: 150 }, sideways: { left: 100, right: 164, top: 4, bottom: 4 }, large: { left: 48, right: 8, top: 8, bottom: 8 }, dock: 88 } as const;
/** The part of the page that is free for the table. */
export function freeRoom({ width, height }: { width: number; height: number }): Box {
  const { left, right, top, bottom } = width <= 620 ? BUTTONS.upright : height <= 640 ? BUTTONS.sideways : homeOf({ width, height }) === HOME ? BUTTONS.large : { ...BUTTONS.large, bottom: BUTTONS.dock };
  return { x: left, y: top, width: width - left - right, height: height - top - bottom };
}
const rad = (degrees: number) => degrees * Math.PI / 180;

/** What has to be in view, with how high above the tiles it is. */
export type Corners = readonly { x: number; y: number; up?: number }[];
/** The spot to look at and how far from it to be, so that from this side the island just fits its room and lies in the middle of it. */
function seat(corners: Corners, { turn, tilt }: CameraView, room: Box, stageHeight: number) {
  const tan = Math.tan(rad(FIELD_OF_VIEW / 2)) * FILL, tanX = tan * room.width / stageHeight, tanY = tan * room.height / stageHeight;
  const cos = Math.cos(tilt), sin = Math.sin(tilt), cosTurn = Math.cos(turn), sinTurn = Math.sin(turn);
  // Seen from this side: x to the right, y towards the player.
  corners = corners.map(({ x, y, up }) => ({ x: x * cosTurn - y * sinTurn, y: x * sinTurn + y * cosTurn, up }));
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2; let y = (Math.min(...ys) + Math.max(...ys)) / 2, distance = 0;
  // Looking nearer or farther changes the distance, and the distance moves the middle: a few rounds settle both.
  for (let round = 0; round < 24; round++) {
    // `down` the picture and `toward` the player, from the spot looked at.
    const near = corners.map(({ x: at, y: far, up = 0 }) => { const nearer = far - y + Math.sign(far - y) * SHORE; return { side: Math.abs(at - x) + SHORE, down: nearer * cos - up * sin, toward: nearer * sin + up * cos }; });
    distance = Math.max(...near.map(({ side, down, toward }) => Math.max(side / tanX, Math.abs(down) / tanY) + toward));
    const heights = near.map(({ down, toward }) => down / (distance - toward));
    y += (Math.min(...heights) + Math.max(...heights)) / 2 * distance / cos / 2;
  }
  return { x: x * cosTurn + y * sinTurn, y: y * cosTurn - x * sinTurn, distance };
}

/** The outline around some points, in turn. */
export function hull(points: readonly (readonly [number, number])[]): (readonly [number, number])[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: typeof sorted) => { const out: typeof sorted = [];
    for (const p of from) { while (out.length > 1 && (out.at(-1)![0] - out.at(-2)![0]) * (p[1] - out.at(-2)![1]) <= (out.at(-1)![1] - out.at(-2)![1]) * (p[0] - out.at(-2)![0])) out.pop(); out.push(p); }
    return out.slice(0, -1); };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Points the camera as `view` says, and returns how far it is from what it looks at. `room` is the part of the stage that is free for the island, in pixels like `stage`. */
export function aim(camera: PerspectiveCamera, view: CameraView, corners: Corners, room: Box, stage: { width: number; height: number }) {
  const home = seat(corners, view, room, stage.height);
  // Pixels a board unit takes in the middle, as from the first seat: a spot the player slid to must stay there while they walk around it.
  // shortcut: seen from another side a drag runs a little faster or slower than the pointer, until the camera keeps its place in board units.
  const unit = stage.height / (2 * Math.tan(rad(FIELD_OF_VIEW / 2)) * seat(corners, homeOf(stage), room, stage.height).distance) * view.zoom;
  // The seat looks a little off the middle to fit the whole island; the closer the player leans in, the less that is needed.
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y), middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const target = new Vector3(middle.x + (home.x - middle.x) / view.zoom - view.x / unit, 0, middle.y + (home.y - middle.y) / view.zoom - view.y / unit);
  const distance = home.distance / view.zoom, flat = Math.sin(view.tilt) * distance;
  camera.fov = FIELD_OF_VIEW; camera.aspect = stage.width / stage.height; camera.near = distance / 50; camera.far = distance + 200;
  camera.position.set(target.x + Math.sin(view.turn) * flat, Math.cos(view.tilt) * distance, target.z + Math.cos(view.turn) * flat);
  camera.lookAt(target);
  camera.setViewOffset(stage.width, stage.height, stage.width / 2 - room.x - room.width / 2, stage.height / 2 - room.y - room.height / 2, stage.width, stage.height);
  camera.updateMatrixWorld();
  return distance;
}

/**
 * The CSS `matrix3d` that lays a flat element on the tiles, exactly where the camera sees them. The element shows the board from
 * `origin` on, at `pixels` to a board unit, and its transform origin is its corner.
 */
export function layOnTable(camera: PerspectiveCamera, origin: { x: number; y: number }, pixels: number, stage: { width: number; height: number }): string {
  const m = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  /** A column of the camera's matrix, from its -1 to 1 to the pixels of the stage. */
  const column = (i: number) => { const x = m[i * 4]!, y = m[i * 4 + 1]!, w = m[i * 4 + 3]!; return [(x + w) / 2 * stage.width, (w - y) / 2 * stage.height, w] as const; };
  const right = column(0), down = column(2), middle = column(3);
  const corner = [0, 1, 2].map(i => middle[i]! + right[i]! * origin.x + down[i]! * origin.y);
  const css = [...right.map(n => n / pixels), ...down.map(n => n / pixels), ...corner].map(n => (n / corner[2]!).toFixed(10));
  return `matrix3d(${css[0]},${css[1]},0,${css[2]},${css[3]},${css[4]},0,${css[5]},0,0,1,0,${css[6]},${css[7]},0,${css[8]})`;
}
