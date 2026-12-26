import type { Point } from './actions';

/** Where the players' islets and the bank lie around the island, in board units (a hex side is 1). */
export interface Box { x: number; y: number; width: number; height: number }
/** `pixels` is how many screen pixels one board unit gets before zooming. */
export interface SeaLayout { frame: Box; /** The part of the frame that no islet lies in. */ island: Box; scale: number; pixels: number; players: (Point & { bubbleBelow: boolean })[]; bank: Point }

/** Room one islet takes at scale 1, around its middle. `info` is the second sign that an expansion adds below. */
export const ISLET = { width: 4.3, above: 1.55, below: 1.05, info: .5 } as const;
/** Water kept clear around the outer corners: harbour ships all round, the barbarian voyage above, the city improvement stones on the right. */
const SHORE = { left: 1.25, right: 2.25, top: 1.9, bottom: 1.9 } as const;
/** The dice and the sign above them lie over the lower right corner. */
const DICE = 2.5;
/** Below this width for its height, a table puts the islets above and below the island instead of beside it. */
const UPRIGHT = 1.1;
/** Islets grow until a board unit on them is this many pixels, as far as that does not cost more of the island. */
const READABLE = 60;
const SCALES = [1, 1.15, 1.3, 1.5, 1.75, 2] as const;

/** Lays `players` islets out in turn order, the first (the viewer) at the lower left, and picks the size that reads best on this stage. */
export function seaLayout(corners: readonly Point[], players: number, info: boolean, stage: { width: number; height: number }): SeaLayout {
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
  const left = Math.min(...xs) - SHORE.left, top = Math.min(...ys) - SHORE.top;
  const island: Box = { x: left, y: top, width: Math.max(...xs) + SHORE.right - left, height: Math.max(...ys) + SHORE.bottom - top };
  const places: Arrange[] = stage.width / stage.height < UPRIGHT ? rowLengths(players).map(rows) : [columns];
  const fits = places.flatMap(place => SCALES.map(scale => ({ place, scale }))).map(({ place, scale }) => {
    const layout = place(island, players, scale, (ISLET.above + ISLET.below + (info ? ISLET.info : 0)) * scale);
    const pixels = Math.min(stage.width / layout.frame.width, stage.height / layout.frame.height);
    return { layout: { ...layout, pixels }, score: pixels * Math.sqrt(Math.min(1, pixels * scale / READABLE)) };
  });
  return fits.reduce((best, fit) => fit.score > best.score ? fit : best).layout;
}

type Arrange = (island: Box, players: number, scale: number, slot: number) => Omit<SeaLayout, 'pixels'>;

/** Clockwise from the viewer: up the left side, down the right side, and the bank last. */
const columns: Arrange = (island, players, scale, slot) => {
  const side = ISLET.width * scale, onLeft = Math.ceil(players / 2), onRight = players - onLeft + 1;
  const height = Math.max(island.height, onLeft * slot, onRight * slot + DICE);
  const y = island.y - (height - island.height) / 2;
  const column = (x: number, count: number, room: number) => Array.from({ length: count }, (_, i) => ({ x, y: y + room / count * (i + .5) + middle(scale, slot) }));
  const west = column(island.x - side / 2, onLeft, height).reverse(), east = column(island.x + island.width + side / 2, onRight, height - DICE);
  return { frame: { x: island.x - side, y, width: island.width + 2 * side, height }, island: { x: island.x, y, width: island.width, height }, scale,
    players: [...west, ...east.slice(0, -1)].map((spot, i) => ({ ...spot, bubbleBelow: i > 0 })), bank: east.at(-1)! };
};

const rowsAbove = (players: number, perRow: number) => Math.floor(Math.ceil((players + 1) / perRow) / 2);
/** How many islets may share a row: any number that leaves the viewer below the island. */
const rowLengths = (players: number) => Array.from({ length: players + 1 }, (_, i) => i + 1).filter(perRow => rowsAbove(players, perRow) * perRow < players);
/** Opponents in rows above the island, then the rest below it with the viewer and the bank last. */
const rows = (perRow: number): Arrange => (island, players, scale, slot) => {
  const side = ISLET.width * scale;
  const items = [...Array.from({ length: players - 1 }, (_, i) => i + 1), 0, players]; // seats after the viewer, the viewer, the bank
  const count = Math.ceil(items.length / perRow), above = rowsAbove(players, perRow);
  const width = Math.max(island.width, side * perRow), y = island.y - above * slot;
  const spots: Point[] = [];
  items.forEach((item, i) => {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, items.length - row * perRow);
    spots[item] = { x: island.x + island.width / 2 + (i % perRow - (inRow - 1) / 2) * width / perRow,
      y: y + (row + .5) * slot + (row < above ? 0 : island.height) + middle(scale, slot) };
  });
  return { frame: { x: island.x + (island.width - width) / 2, y, width, height: island.height + count * slot },
    island: { x: island.x + (island.width - width) / 2, y: island.y, width, height: island.height }, scale,
    players: spots.slice(0, players).map(spot => ({ ...spot, bubbleBelow: spot.y < island.y })), bank: spots[players]! };
};
/** From the middle of a slot to the middle of its islet, whose flag is taller than its sign. */
const middle = (scale: number, slot: number) => ISLET.above * scale - slot / 2;

/** The same places for the 3D table, where the islets need not lie near the island: moved out to the edges of the stage. */
export function spreadOut({ frame, island, pixels, players, bank, ...rest }: SeaLayout, stage: { width: number; height: number }): SeaLayout {
  const wide = Math.max(0, stage.width / pixels - frame.width) / 2, high = Math.max(0, stage.height / pixels - frame.height) / 2;
  const grow = ({ x, y, width, height }: Box): Box => ({ x: x - wide, y: y - high, width: width + 2 * wide, height: height + 2 * high });
  const out = <T extends Point>(spot: T): T => ({ ...spot, x: spot.x + (spot.x < island.x ? -wide : spot.x > island.x + island.width ? wide : 0),
    y: spot.y + (spot.y < island.y ? -high : spot.y > island.y + island.height ? high : 0) });
  return { ...rest, pixels, frame: grow(frame), island: grow(island), players: players.map(out), bank: out(bank) };
}
