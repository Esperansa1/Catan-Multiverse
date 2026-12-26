import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { BOARD_GEOMETRY } from '../constants.js';
import { fail, shuffled } from '../util.js';

export const TB = 'tradersBarbarians' as const;
/** Each game runs one Traders & Barbarians scenario, so its state always lives under the expansion id. */
export const tbState = <T>(s: Pick<GameState, 'moduleState'>): T => s.moduleState[TB] as T;
export const act = (command: string, payload: unknown = {}): Action => ({ type: 'extension', module: TB, command, payload });
/** A hex's corner keys, computed the way the board builds them (also valid for sea frame cells). */
export function cornersOf(x: number, y: number): string[] {
  const k = BOARD_GEOMETRY.coordinatePrecision;
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `v:${Math.round((x + Math.cos(a)) * k) / k},${Math.round((y + Math.sin(a)) * k) / k}`;
  });
}
/** Weight of a player's buildings on these corners: a settlement counts one, a city two. */
export const buildingWeight = (p: Player, vertices: readonly string[]): number =>
  vertices.filter(v => p.settlements.includes(v)).length + 2 * vertices.filter(v => p.cities.includes(v)).length;
/** Every way to pay at least `cost` with these token values, using no token that is not needed. */
export function payments(tokens: number[], cost: number): number[][] {
  const seen = new Map<string, number[]>();
  for (let mask = 1; mask < 1 << tokens.length; mask++) {
    const pick = tokens.filter((_, i) => mask & (1 << i)); const sum = pick.reduce((a, b) => a + b, 0);
    if (sum < cost || pick.some(v => sum - v >= cost)) continue;
    seen.set(JSON.stringify([...pick].sort()), pick.sort());
  }
  return [...seen.values()];
}
/** The top card of a pile; when the pile is empty, the shuffled discards become the new one. */
export function drawCard(piles: { deck: string[]; discard: string[] }, random?: Random): string | undefined {
  if (!piles.deck.length) { piles.deck = shuffled(piles.discard, random); piles.discard = []; }
  return piles.deck.shift();
}
export const sameList = (a: number[], b: number[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function takeTokens(from: number[], pick: number[]): void {
  for (const v of pick) { const i = from.indexOf(v); if (i < 0) fail('You lack those tokens'); from.splice(i, 1); }
}
export const int = (v: unknown, max = 99): number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max ? v as number : fail('Invalid command');
