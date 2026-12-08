import { amount, RESOURCES } from '../cards.js';
import { bankRate } from '../engine.js';
import type { Action, GameState, Player } from '../model.js';
import { fail, log } from '../util.js';
import { act, str, type Payload } from './common.js';

/** Coins as the scenarios use them: kept apart from the hand, so they are never discarded or stolen. */
export const GOLD = { supply: 100, price: 2, buysPerTurn: 2, commands: ['buyGold', 'spendGold'] as readonly string[] } as const;
export interface GoldState { gold: Record<string, number>; supply: number; spent: number }
export const newGold = (s: GameState): GoldState => ({ gold: Object.fromEntries(s.players.map(p => [p.id, 0])), supply: GOLD.supply, spent: 0 });
export const goldOf = (st: GoldState, p: Player): number => st.gold[p.id] ?? 0;
export function giveGold(st: GoldState, p: Player, n: number): void {
  const got = Math.min(n, st.supply); st.supply -= got; st.gold[p.id] = goldOf(st, p) + got;
}
const isResource = (card: string) => (RESOURCES as readonly string[]).includes(card);

export function validateGold(command: string, raw: Payload): Payload | undefined {
  if (command === 'buyGold') return { give: str(raw.give) };
  if (command === 'spendGold') return { resource: str(raw.resource) };
  return undefined;
}
/** Runs a gold command for the active player in their action phase; returns false when the command is not a gold one. */
export function applyGold(s: GameState, st: GoldState, p: Player, command: string, data: Payload): boolean {
  if (!GOLD.commands.includes(command)) return false;
  if (command === 'buyGold') {
    const card = str(data.give); const rate = bankRate(s, p, card);
    if (!isResource(card) || amount(p.hand, card) < rate || st.supply < 1) fail('Cannot buy gold');
    p.hand[card] = amount(p.hand, card) - rate; s.bank[card] = amount(s.bank, card) + rate; giveGold(st, p, 1); log(s, `${p.name} bought gold.`);
  } else {
    const card = str(data.resource);
    if (!isResource(card) || goldOf(st, p) < GOLD.price || st.spent >= GOLD.buysPerTurn || amount(s.bank, card) < 1) fail('Cannot spend gold');
    st.gold[p.id] = goldOf(st, p) - GOLD.price; st.supply += GOLD.price; st.spent++;
    s.bank[card] = amount(s.bank, card) - 1; p.hand[card] = amount(p.hand, card) + 1; log(s, `${p.name} paid gold for a resource.`);
  }
  return true;
}
export function goldActions(s: GameState, st: GoldState, p: Player): Action[] {
  const out: Action[] = [];
  for (const card of RESOURCES) if (amount(p.hand, card) >= bankRate(s, p, card) && st.supply > 0) out.push(act('buyGold', { give: card }));
  if (goldOf(st, p) >= GOLD.price && st.spent < GOLD.buysPerTurn) for (const card of RESOURCES) if (amount(s.bank, card) > 0) out.push(act('spendGold', { resource: card }));
  return out;
}
