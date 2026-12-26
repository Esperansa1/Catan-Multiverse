import type { Board, GameState, Hex, Player, Vertex } from './model.js';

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
/** Deep copy of a game, except the append-only log: its entries are never changed, so the copy shares them. */
export function cloneState(s: GameState): GameState {
  const { log: entries, board, ...rest } = s;
  return { ...copy(rest), board: copyBoard(board), log: [...entries] } as GameState;
}
/**
 * Copies of a game share the board's hexes and corners: they change rarely (fog revealed, numbers swapped,
 * ports placed), so code that changes one takes its own copy first with editHex or editVertex.
 */
function copyBoard(b: Board): Board {
  return { ...b };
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
