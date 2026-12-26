import type { GameState, PendingDecision } from './model.js';
import { fail } from './util.js';

/** Queues a decision the game waits for before it goes on. */
export function addPending(s: GameState, kind: string, playerId: string, details: Pick<PendingDecision, 'count' | 'data'> = {}): void {
  s.pending.push({ id: s.nextPendingId++, kind, player: playerId, ...details });
}
export const owedDecision = (s: GameState, kind: string, playerId: string): PendingDecision =>
  s.pending.find(d => d.kind === kind && d.player === playerId) ?? fail('Nothing to decide');
export function settlePending(s: GameState, decision: PendingDecision): void {
  s.pending = s.pending.filter(d => d.id !== decision.id);
}
