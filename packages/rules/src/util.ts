import type { Board, GameState, Player } from './model.js';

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
function copy<T>(v: T): T {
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
 * Hex terrain and numbers, ports and the robber change during play; the layout never does.
 * So edges, the frame and the neighbour lists are shared between copies.
 */
function copyBoard(b: Board): Board {
  const hexes: Board['hexes'] = {}, vertices: Board['vertices'] = {};
  for (const id in b.hexes) hexes[id] = { ...b.hexes[id]! };
  for (const id in b.vertices) vertices[id] = { ...b.vertices[id]! };
  return { ...b, hexes, vertices };
}
