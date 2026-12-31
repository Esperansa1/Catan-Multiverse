import { createContext, useContext, useEffect, useId, type ReactNode } from 'react';
import type { Board } from '@hex/rules';

/** Expansion art (SVGs in assets/exp): one lookup, plus how a tile or a standing piece is drawn on the board. */
const ROOT = '/exp';
export const art = (name: string) => `${ROOT}/${name}.svg`;

/** Player pieces come in one file per seat colour, in the seat order of PLAYER_PIECE_ASSETS; unowned ones are grey. */
const SEAT_COLORS = ['red', 'green', 'orange', 'blue', 'purple', 'teal'] as const;
/** Seat colours as the pieces are painted. Too strong for text on dark wood: mark a name with a dot instead. */
export const SEAT_PAINT = ['#f21c1c', '#19d936', '#ff8a24', '#1c94ff', '#8a2cff', '#17cfe6'] as const;
export const seatOf = (players: readonly { id: string }[], id?: string): string =>
  SEAT_COLORS[players.findIndex(p => p.id === id)] ?? 'grey';
/** By seat, as the pieces are. */
export const paintOf = (players: readonly { id: string }[], id: string): string => SEAT_PAINT[players.findIndex(p => p.id === id)] ?? '#888';

/** Board hex size in board units (pointy-top, unit radius). */
export const HEX = { width: Math.sqrt(3), height: 2 } as const;

/** Event die faces: 1–3 is the barbarian ship, then one face per improvement track. */
const EVENT_FACES: Record<number, string> = { 1: 'ship', 2: 'ship', 3: 'ship', 4: 'trade', 5: 'politics', 6: 'science' };
export const eventDieArt = (value: number) => art(`event_die_${EVENT_FACES[value] ?? 'ship'}`);

/**
 * Canvas size of every expansion piece in board units (a hex side is 1), kept together so they stay in proportion.
 * The yardstick is the settlement, .44 tall as drawn: figures stand a little taller, vehicles about as wide as a city.
 */
export const SCALE = {
  knight: .64, tbKnight: .66, barbarian: .64, merchant: .62, metropolis: .8, wall: .56, bridge: .62,
  wagon: .62, ship: .875, epShip: 1.02, pirateShip: .84, harborSettlement: .6, lair: .74, flag: .52,
  cargo: .36, load: .36, want: .42, fishGround: .62
} as const;

/**
 * How an edge runs on screen, left to right. Ships have a file for each instead of being turned like a road, so the mast stays upright.
 */
export type Heading = 'falling' | 'rising' | 'vertical';
export function headingOf(board: Board, edge: string): Heading {
  const { a, b } = board.edges[edge]!; const from = board.vertices[a]!, to = board.vertices[b]!;
  const dx = to.x - from.x, dy = to.y - from.y;
  return Math.abs(dx) < .01 ? 'vertical' : dx * dy > 0 ? 'falling' : 'rising';
}

/** A flat tile (or a transparent overlay such as a river) drawn over a whole hex. */
export function HexArt({ x, y, name }: { x: number; y: number; name: string }) {
  return <image href={art(name)} x={x - HEX.width / 2} y={y - HEX.height / 2} width={HEX.width} height={HEX.height}
    preserveAspectRatio="none" pointerEvents="none"/>;
}

/**
 * An image centred on (x, y) at any size in board units. Browsers round the size of an SVG file inside `<image>` to whole
 * units, so one under half a unit draws nothing, and Safari leaves out letters under a pixel: draw it large and scale the group instead.
 */
export function BoardImage({ x, y, href, size, opacity }: { x: number; y: number; href: string; size: number; opacity?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size / 100})`} pointerEvents="none">
    <image href={href} x="-50" y="-50" width="100" height="100" opacity={opacity}/></g>;
}

export interface StandingPiece {
  name: string; x: number; y: number; size: number; seat?: string; opacity?: number;
  /** Signs and counters of the 3D table only (tabletopMarks.ts). */
  text?: string; paint?: string; depth?: number; picture?: string;
}
/** On the 3D table: takes note of a piece, or of its removal. Without it the board is drawn flat. */
export const StandContext = createContext<((id: string, piece: StandingPiece | null) => void) | null>(null);
/** `children` is the flat drawing of a piece. The 3D table models the piece instead; the unseen drawing still measures and takes clicks. */
export function Standing({ children, name, x, y, size, seat, opacity, text, paint, depth, picture }: StandingPiece & { children?: ReactNode }) {
  const stand = useContext(StandContext), id = useId();
  useEffect(() => { stand?.(id, opacity === 0 ? null : { name, x, y, size, seat, opacity, text, paint, depth, picture }); return () => stand?.(id, null); }, [stand, id, name, x, y, size, seat, opacity, text, paint, depth, picture]);
  return stand ? children && <g opacity="0">{children}</g> : children;
}

/** A piece standing at (x, y). A seat colour picks the owner's copy of a player piece. */
export function Piece(piece: StandingPiece) {
  const { name, seat, x, y, size, opacity } = piece;
  // Moved by CSS, so that a piece which keeps its key slides to its new place (motion.css).
  return <Standing {...piece}><g className="board-mover" style={{ transform: `translate(${x}px, ${y}px)` }}><g className={opacity === undefined ? 'board-arrival' : undefined}>
    <BoardImage x={0} y={0} size={size} opacity={opacity} href={art(seat ? `${name}_${seat}` : name)}/></g></g></Standing>;
}

export const hexPoints = (x: number, y: number, radius = 1) =>
  Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI * (index / 3 - 1 / 6);
    return `${x + radius * Math.cos(angle)},${y + radius * Math.sin(angle)}`;
  }).join(' ');
/** The robber's spot is the whole hex; a rope of this radius marks it, so the number and picture stay in view. */
const ROBBER_ROPE = .79;
/** A hex to choose: all of it can be clicked, and a rope laid inside it leaves its number and picture in view. */
export const HexSpot = ({ x, y }: { x: number; y: number }) => <Standing name="rope" x={x} y={y} size={ROBBER_ROPE}><polygon points={hexPoints(x, y)}/>
  {['rope', 'strand'].map(line => <polygon key={line} className="robber-rope" points={hexPoints(x, y, ROBBER_ROPE)}/>)}</Standing>;
