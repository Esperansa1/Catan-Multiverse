import type { GameState, Player } from './model.js';

/** Land that can be built on or robbed: not sea, not unexplored fog. */
export const isLand = (terrain: string): boolean => terrain !== 'sea' && terrain !== 'fog';
export const fail = (reason: string): never => { throw new Error(reason); };
export const active = (s: GameState): Player => s.players[s.turn]!;
export const player = (s: GameState, id: string): Player => s.players.find(p => p.id === id) ?? fail('Unknown player');
export const isSetup = (s: GameState) => s.phase === 'setupSettlement' || s.phase === 'setupRoad';
export const ownsVertex = (p: Player, id: string) => p.settlements.includes(id) || p.cities.includes(id);
export const ownerAt = (s: GameState, id: string) => s.players.find(p => ownsVertex(p, id));
export const neighbor = (s: GameState, edgeId: string, vertexId: string) => {
  const e = s.board.edges[edgeId]!; return e.a === vertexId ? e.b : e.a;
};
export function log(s: GameState, text: string, to?: string[]): void {
  s.log.push({ id: s.nextLogId++, text, ...(to ? { to } : {}) });
  if (!to) s.lastEvent = text;
}
