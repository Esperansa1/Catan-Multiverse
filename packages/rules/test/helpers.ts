import { expect } from 'vitest';
import { GameState, PUBLIC_STATE_FIELDS, amount, cardIdsFor, playerView, startingBank, sumHand } from '../src/index.js';

export const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, color: `#00${i}` }));

const VIEW_KEYS = new Set<string>([...PUBLIC_STATE_FIELDS, 'cardTypes', 'developmentRemaining', 'bankRates', 'roadLengths', 'moduleState', 'log', 'players', 'offers', 'legal']);
const HIDDEN_PLAYER_KEYS = ['hand', 'development', 'newDevelopment'] as const;

// These checks run after every simulated action: they collect problems in plain code and assert once,
// because one vitest `expect` per fact made the checks cost more than the game itself.

/** Build every player's view and check that nothing hidden from them is in it. */
export function expectViewsHideSecrets(state: GameState): void {
  const problems: string[] = [];
  const secrets = state.log.filter(e => e.to);
  for (const viewer of state.players) {
    const view = playerView(state, viewer.id) as Record<string, unknown> & { players: Record<string, unknown>[]; log: { id: number }[] };
    for (const key of Object.keys(view)) if (!VIEW_KEYS.has(key)) problems.push(`unexpected view field ${key}`);
    if (view.deck !== undefined) problems.push(`${viewer.id} sees the deck`);
    for (const other of view.players) if (other.id !== viewer.id) for (const key of HIDDEN_PLAYER_KEYS)
      if (other[key] !== undefined) problems.push(`${viewer.id} sees ${String(other.id)}.${key}`);
    const visible = new Set(view.log.map(e => e.id));
    for (const entry of secrets) if (!entry.to!.includes(viewer.id) && visible.has(entry.id)) problems.push(`${viewer.id} sees private log ${entry.id}`);
  }
  expect(problems).toEqual([]);
}

/** Bank plus every hand must equal what the game started with, card type by card type. */
export function expectCardsConserved(state: GameState): void {
  const problems: string[] = [];
  const start = startingBank(state.expansions, state.players.length >= 5);
  for (const id of cardIdsFor(state.expansions)) {
    const total = amount(state.bank, id) + state.players.reduce((n, p) => n + amount(p.hand, id), 0);
    if (total !== start[id]) problems.push(`card ${id}: ${total}, expected ${start[id]}`);
    if (amount(state.bank, id) < 0) problems.push(`bank ${id} negative`);
    for (const p of state.players) if (amount(p.hand, id) < 0) problems.push(`${p.id} ${id} negative`);
  }
  for (const p of state.players) if (sumHand(p.hand) < 0) problems.push(`${p.id} hand negative`);
  if (problems.length) expect(problems).toEqual([]);
}
