import type { Board, GameState, Hex, Player, Vertex } from './model.js';
import type { Random } from './random.js';

/** Land that can be built on or robbed: not sea, not unexplored fog. */
export const isLand = (terrain: string): boolean => terrain !== 'sea' && terrain !== 'fog';
export function fail(reason: string): never { throw new Error(reason); }
export const active = (s: GameState): Player => s.players[s.turn]!;
export const player = (s: GameState, id: string): Player => s.players.find(p => p.id === id) ?? fail('Unknown player');
export const isSetup = (s: GameState) => s.phase === 'setupSettlement' || s.phase === 'setupRoad';
export const ownsVertex = (p: Player, id: string) => p.settlements.includes(id) || p.cities.includes(id);
/** Knights (module pieces) stand on corners: they block roads and building sites but are not buildings. */
export const ownsPiece = (p: Player, id: string) => ownsVertex(p, id) || (p.pieces.knights ?? []).includes(id);
export const pieceOwnerAt = (s: GameState, id: string) => s.players.find(p => ownsPiece(p, id));
export const ownerAt = (s: GameState, id: string) => s.players.find(p => ownsVertex(p, id));
export const neighbor = (s: GameState, edgeId: string, vertexId: string) => {
  const e = s.board.edges[edgeId]!; return e.a === vertexId ? e.b : e.a;
};
/** True when an edge borders at least one land hex. */
export const isLandEdge = (s: GameState, edgeId: string): boolean => s.board.edges[edgeId]!.hexes.some(id => isLand(s.board.hexes[id]!.terrain));
/** The second player of a paired turn may trade with the bank only. */
export const canTradeWithPlayers = (s: GameState): boolean => s.partnerOf === undefined;
/** Order of play starting with the active player. */
export const fromActive = (s: GameState): Player[] => s.players.map((_, i) => s.players[(s.turn + i) % s.players.length]!);
/** Points a player shows on the table, without hidden victory point cards. */
export const visiblePoints = (p: Player): number => p.victoryPoints - p.development.filter(d => d === 'victoryPoint').length;
/** A shuffled copy; without a random source the order stays as it is. */
export function shuffled<T>(values: readonly T[], random?: Random): T[] {
  const out = [...values];
  if (random) for (let i = out.length - 1; i > 0; i--) { const j = random.int(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
export function log(s: GameState, text: string, to?: string[]): void {
  s.log.push({ id: s.nextLogId++, text, ...(to ? { to } : {}) });
  if (!to) s.lastEvent = text;
}
/** Copy of plain data (objects, arrays, primitives): several times faster than structuredClone, which dominated game simulation. */
export function copy<T>(v: T): T {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map(copy) as T;
  const out: Record<string, unknown> = {};
  for (const k in v) out[k] = copy(v[k]);
  return out as T;
}
/**
 * Deep copy of a game, except for two parts the copy shares. The log is append-only: its entries are never changed.
 * The board's hexes and corners change rarely (fog revealed, numbers swapped, ports placed), so code that changes
 * one takes its own copy first with editHex or editVertex.
 */
export function cloneState(s: GameState): GameState {
  const { log: entries, board, ...rest } = s;
  return { ...copy(rest), board: { ...board }, log: [...entries] } as GameState;
}
export function editHex(s: GameState, id: string): Hex {
  const hex = { ...(s.board.hexes[id] ?? fail('Unknown hex')) }; s.board.hexes = { ...s.board.hexes, [id]: hex }; return hex;
}
export function editVertex(s: GameState, id: string): Vertex {
  const vertex = { ...(s.board.vertices[id] ?? fail('Unknown corner')) }; s.board.vertices = { ...s.board.vertices, [id]: vertex }; return vertex;
}
const EDGES_BY_HEX = new WeakMap<Board['edges'], Map<string, string[]>>();
/** Ids of a hex's edges. A board's edges never change and copies of a game share them, so each board is indexed once. */
export function hexEdges(s: GameState, hex: string): readonly string[] {
  let index = EDGES_BY_HEX.get(s.board.edges);
  if (!index) {
    EDGES_BY_HEX.set(s.board.edges, index = new Map());
    for (const edge of Object.values(s.board.edges)) for (const id of edge.hexes) index.set(id, [...(index.get(id) ?? []), edge.id]);
  }
  return index.get(hex) ?? [];
}
