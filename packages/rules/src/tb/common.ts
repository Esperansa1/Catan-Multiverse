import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { BOARD_GEOMETRY } from '../constants.js';
import { placeTokens, rng, type HexTile } from '../board.js';
import { fail } from '../util.js';

export const TB = 'tradersBarbarians' as const;
export type Payload = Record<string, unknown>;
/** Each game runs one Traders & Barbarians scenario, so its state always lives under the expansion id. */
export const tbState = <T>(s: Pick<GameState, 'moduleState'>): T => s.moduleState[TB] as T;
export const act = (command: string, payload: unknown = {}): Action => ({ type: 'extension', module: TB, command, payload });
export const shuffled = <T>(values: T[], random?: Random): T[] => {
  const out = [...values];
  if (random) for (let i = out.length - 1; i > 0; i--) { const j = random.int(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
};
/** A hex's corner keys, computed the way the board builds them (also valid for sea frame cells). */
export function cornersOf(x: number, y: number): string[] {
  const k = BOARD_GEOMETRY.coordinatePrecision;
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `v:${Math.round((x + Math.cos(a)) * k) / k},${Math.round((y + Math.sin(a)) * k) / k}`;
  });
}
/** Points a player shows on the table, without hidden victory point cards. */
export const visiblePoints = (p: Player): number => p.victoryPoints - p.development.filter(d => d === 'victoryPoint').length;
/** Order of play starting with the active player. */
export const fromActive = (s: GameState): Player[] => s.players.map((_, i) => s.players[(s.turn + i) % s.players.length]!);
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
export const sameList = (a: number[], b: number[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function takeTokens(from: number[], pick: number[]): void {
  for (const v of pick) { const i = from.indexOf(v); if (i < 0) fail('You lack those tokens'); from.splice(i, 1); }
}
export const str = (v: unknown): string => typeof v === 'string' && v.length > 0 && v.length < 200 ? v : fail('Invalid command');
export const int = (v: unknown, max = 99): number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max ? v as number : fail('Invalid command');
/** Deal the number discs again over the hexes that carry one, so no two red numbers touch. */
export function renumber(hexes: HexTile[], seed: number): void {
  const land = hexes.filter(h => h.number !== null); const tokens = placeTokens(land.map(h => [h.q, h.r] as [number, number]), land.map(h => h.number!), rng(seed));
  land.forEach((h, i) => { h.number = tokens[i]!; });
}
