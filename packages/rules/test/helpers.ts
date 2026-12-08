import { expect } from 'vitest';
import { GameState, PUBLIC_STATE_FIELDS, amount, cardIdsFor, playerView, startingBank, sumHand } from '../src/index.js';

export const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, color: `#00${i}` }));

const VIEW_KEYS = new Set<string>([...PUBLIC_STATE_FIELDS, 'cardTypes', 'developmentRemaining', 'bankRates', 'roadLengths', 'moduleState', 'log', 'players', 'offers', 'legal']);
const HIDDEN_PLAYER_KEYS = ['hand', 'development', 'newDevelopment'] as const;

/** Build every player's view and check that nothing hidden from them is in it. */
export function expectViewsHideSecrets(state: GameState): void {
  const secrets = state.log.filter(e => e.to);
  for (const viewer of state.players) {
    const view = playerView(state, viewer.id) as Record<string, unknown> & { players: Record<string, unknown>[]; log: { id: number }[] };
    for (const key of Object.keys(view)) expect(VIEW_KEYS.has(key), `unexpected view field ${key}`).toBe(true);
    expect(view.deck).toBeUndefined();
    for (const other of view.players) if (other.id !== viewer.id) for (const key of HIDDEN_PLAYER_KEYS) expect(other[key]).toBeUndefined();
    for (const entry of secrets) if (!entry.to!.includes(viewer.id)) expect(view.log.some(e => e.id === entry.id)).toBe(false);
  }
}

/** Bank plus every hand must equal what the game started with, card type by card type. */
export function expectCardsConserved(state: GameState): void {
  const start = startingBank(state.expansions, state.players.length >= 5);
  for (const id of cardIdsFor(state.expansions)) {
    expect(amount(state.bank, id) + state.players.reduce((n, p) => n + amount(p.hand, id), 0), `card ${id}`).toBe(start[id]);
    expect(amount(state.bank, id)).toBeGreaterThanOrEqual(0);
    for (const p of state.players) expect(amount(p.hand, id)).toBeGreaterThanOrEqual(0);
  }
  for (const p of state.players) expect(sumHand(p.hand)).toBeGreaterThanOrEqual(0);
}
