import { amount, handCards, hasCards, type CardId, type Hand } from './cards.js';
import type { GameState, Player } from './model.js';
import type { Random } from './random.js';
import { fail, log, player } from './util.js';

/** Moves up to `n` cards of one type, as many as `from` holds. Returns how many moved. */
export function moveCards(from: Hand, to: Hand, id: CardId, n: number): number {
  const moved = Math.min(n, amount(from, id));
  from[id] = amount(from, id) - moved; to[id] = amount(to, id) + moved;
  return moved;
}
/** Moves exactly these cards, or refuses when `from` does not hold them all. */
export function transfer(from: Hand, to: Hand, cards: Hand): void {
  if (!hasCards(from, cards)) fail('Insufficient cards');
  for (const [id, n] of Object.entries(cards)) moveCards(from, to, id, n);
}
export const pay = (s: GameState, p: Player, cost: Hand): void => transfer(p.hand, s.bank, cost);
/** Cards from the bank, as many as it holds. Returns how many were taken. */
export const gain = (s: GameState, p: Player, id: CardId, n: number): number => moveCards(s.bank, p.hand, id, n);
/** Pays one kind of card to several players. When the bank cannot pay them all, nobody gets any, unless only one player is owed. */
export function payOut(s: GameState, id: CardId, owed: ReadonlyMap<string, number>): void {
  const sum = [...owed.values()].reduce((a, b) => a + b, 0);
  if (sum > amount(s.bank, id) && owed.size > 1) return;
  for (const [playerId, n] of owed) gain(s, player(s, playerId), id, n);
}
/** The robber or the pirate takes a card: the table sees who lost one, the two players see which. */
export function stealCard(s: GameState, thief: Player, victim: Player, card: CardId | undefined): void {
  if (!card || amount(victim.hand, card) < 1) return fail('Invalid stolen card');
  moveCards(victim.hand, thief.hand, card, 1);
  log(s, `${thief.name} stole a card from ${victim.name}.`);
  log(s, `${thief.name} took 1 ${card} from ${victim.name}.`, [thief.id, victim.id]);
}
/** A random card of a hand, or its first one without a random source (tests and replays). */
export function randomCard(hand: Hand, random?: Random): CardId | undefined {
  const cards = handCards(hand);
  return cards.length ? cards[random ? random.int(cards.length) : 0] : undefined;
}
