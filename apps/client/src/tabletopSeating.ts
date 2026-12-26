import type { Board } from '@hex/rules';
import { frameOf } from './Board';
import type { Box } from './seaLayout';

/** Where everything lies on the 3D table, in board units (a hex side is 1). Board x and y are the table's x and z. */

/** The middle of an area, and how it is turned (`rotation.y`): what is built facing the viewer's side then faces the player who sits there. */
export interface Place { x: number; y: number; turn: number }
export interface Seating {
  /** The cloth the board lies on, and the table top. */
  mat: Box; table: Box;
  /** One area a player, the viewer's first and then in turn order, clockwise around the table. `side` counts the same way from the viewer's. */
  seats: (Place & { side: 0 | 1 | 2 | 3 })[];
  bank: Place; dice: Place;
  /** The viewer's cards, along the near edge of the table. */
  hand: Place;
  /** What the first view of the table has to show: the outer ends of every area. The corners of the table may lie outside it. */
  view: { x: number; y: number }[];
}
/** The size of each area. Nothing may stick out of its own: they lie side by side with only `GAP` between them. */
export const AREA = { seat: { width: 5.4, depth: 2.2 }, bank: { width: 4.4, depth: 2.2 }, dice: { width: 2.6, depth: 2.2 }, hand: { width: 10, depth: 1.7 } } as const;
const GAP = .25, EDGE = .35, SIGN_ROOM = 1.6;
/** The mat shows this far past the sea. */
const MAT_BORDER = .45;
/** How many of the other players sit at the left, the far and the right side, by their number. */
const SIDES: readonly (readonly [number, number, number])[] = [[0, 0, 0], [0, 1, 0], [1, 0, 1], [1, 1, 1], [1, 2, 1], [2, 1, 2]];

export function seatingOf(board: Board, players: number): Seating {
  const cells = [...Object.values(board.hexes), ...board.frame], xs = cells.map(cell => cell.x), ys = cells.map(cell => cell.y), reach = frameOf(board);
  const left = Math.min(reach.x, Math.min(...xs) - 1) - MAT_BORDER, top = Math.min(reach.y, Math.min(...ys) - 1) - MAT_BORDER;
  const mat: Box = { x: left, y: top, width: Math.max(reach.x + reach.width, Math.max(...xs) + 1) + MAT_BORDER - left, height: Math.max(reach.y + reach.height, Math.max(...ys) + 1) + MAT_BORDER - top };
  const middle = { x: mat.x + mat.width / 2, y: mat.y + mat.height / 2 };
  const [onLeft, onFar, onRight] = SIDES[Math.max(0, players - 1)] ?? SIDES.at(-1)!;
  /** Seats spread over one side of the mat. */
  const spread = (count: number, room: number) => Array.from({ length: count }, (_, i) => ((i + .5) / count - .5) * Math.max(room, count * (AREA.seat.width + GAP)));
  const away = GAP + AREA.seat.depth / 2;
  const row = AREA.bank.width + AREA.seat.width + AREA.dice.width + 2 * GAP, near = mat.y + mat.height + away;
  const start = middle.x - row / 2;
  const seats: Seating['seats'] = [
    { x: start + AREA.bank.width + GAP + AREA.seat.width / 2, y: near, turn: 0, side: 0 },
    ...spread(onLeft, mat.height).reverse().map(at => ({ x: mat.x - away, y: middle.y + at, turn: -Math.PI / 2, side: 1 as const })),
    ...spread(onFar, mat.width).map(at => ({ x: middle.x + at, y: mat.y - away, turn: Math.PI, side: 2 as const })),
    ...spread(onRight, mat.height).map(at => ({ x: mat.x + mat.width + away, y: middle.y + at, turn: Math.PI / 2, side: 3 as const }))
  ];
  const past = (count: number) => (count ? AREA.seat.depth + GAP : GAP) + EDGE;
  const width = Math.max(mat.width + 2 * past(onLeft + onRight), row + 2 * EDGE), far = mat.y - past(onFar);
  const hand = near + AREA.seat.depth / 2 + GAP + AREA.hand.depth / 2;
  const ends = (place: Place, { width, depth }: { width: number; depth: number }) => [-width / 2, width / 2].flatMap(right => [-depth / 2, depth / 2].map(nearer => spotIn(place, right, nearer)));
  const bank = { x: start + AREA.bank.width / 2, y: near, turn: 0 }, dice = { x: start + row - AREA.dice.width / 2, y: near, turn: 0 }, cards = { x: middle.x, y: hand, turn: 0 };
  return { mat, table: { x: middle.x - width / 2, y: far, width, height: hand + AREA.hand.depth / 2 + EDGE - far }, seats, bank, dice, hand: cards,
    // The signs at the far side stand up into the picture as high as `SIGN_ROOM` of table behind them.
    view: [...seats.flatMap(seat => ends(seat, AREA.seat)), ...seats.filter(seat => seat.side === 2).map(seat => spotIn(seat, 0, AREA.seat.depth / 2 + SIGN_ROOM)), ...ends(bank, AREA.bank), ...ends(dice, AREA.dice), ...ends(cards, AREA.hand),
      { x: mat.x, y: middle.y }, { x: mat.x + mat.width, y: middle.y }, { x: middle.x, y: mat.y }] };
}
/** A spot in an area, given as if its player sat on the viewer's side: x to their right, y towards them. */
export const spotIn = ({ x, y, turn }: Place, right: number, nearer: number) => ({ x: x + right * Math.cos(turn) + nearer * Math.sin(turn), y: y - right * Math.sin(turn) + nearer * Math.cos(turn) });
