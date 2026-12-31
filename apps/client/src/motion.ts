import { useState } from 'react';
import { GAME_RULES, rollTotal, type Board } from '@hex/rules';

/**
 * The class that makes something hop when `value` changes (motion.css), and nothing before the first change. It takes
 * turns between two equal animations, because a browser starts one again only under another name.
 */
export function usePop(value: unknown): string | undefined {
  const [seen, setSeen] = useState({ value, changes: 0 });
  if (seen.value !== value) setSeen({ value, changes: seen.changes + 1 });
  return seen.changes ? `pop-${seen.changes % 2}` : undefined;
}

/** What a number went up by at its latest change, and which change that was, as a key. */
export function useGain(value: number): { by: number; change: number } {
  const [seen, setSeen] = useState({ value, by: 0, change: 0 });
  if (seen.value !== value) setSeen({ value, by: value - seen.value, change: seen.change + 1 });
  return seen;
}

/** The hexes whose number was just rolled. `roll` counts the rolls of the game. */
export interface Paid { roll: number; hexes: readonly string[] }
/** Kept as it was at the roll, because the robber may move afterwards. A roll from before the table was opened is not news. */
export function usePaid(board: Board, dice: readonly number[] | undefined, roll: number): Paid {
  const [paid, setPaid] = useState<Paid>({ roll, hexes: [] });
  if (paid.roll !== roll) {
    const total = dice ? rollTotal(dice) : GAME_RULES.robberRoll;
    setPaid({ roll, hexes: Object.values(board.hexes).filter(hex => hex.number === total && hex.id !== board.robber).map(hex => hex.id) });
  }
  return paid;
}

/** Tells the pieces that came after the board was first drawn from the ones that were there. */
export function useFresh(pieces: readonly string[]): (piece: string) => boolean {
  const [first] = useState(() => new Set(pieces));
  return piece => !first.has(piece);
}
