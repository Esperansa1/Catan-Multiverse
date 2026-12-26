/** Registry of card types. Base registers the five resources; modules add commodities or tokens. */
export type CardId = string;
export type Hand = Record<CardId, number>;
export type CardKind = 'resource' | 'commodity' | 'token';
export interface CardType {
  id: CardId;
  kind: CardKind;
  /** Number of copies in the bank at the start of a game. */
  bank: number;
  /** Terrain that produces this card, if any. */
  terrain?: string;
  /** Expansion that owns the card; base cards have none. */
  module?: string;
}

export const RESOURCES = ['brick', 'lumber', 'wool', 'grain', 'ore'] as const;
export type Resource = typeof RESOURCES[number];
export const BASE_BANK_PER_RESOURCE = 19;
/** Bank size per resource in a 5–6 player game. */
export const EXTENDED_BANK_PER_RESOURCE = 24;
/** Commodity stacks grow by this factor in a 5–6 player game (our reading: the extension books are not among the supplied rulebooks). */
export const EXTENDED_COMMODITY_FACTOR = 1.5;

const cardTypes = new Map<CardId, CardType>();
export function registerCardType(type: CardType): void {
  if (cardTypes.has(type.id)) throw new Error(`Duplicate card type: ${type.id}`);
  cardTypes.set(type.id, type);
}
for (const id of RESOURCES) registerCardType({ id, kind: 'resource', bank: BASE_BANK_PER_RESOURCE, terrain: id });

const typesByExpansions = new Map<string, readonly CardType[]>();
/**
 * Card types in play for a game: base cards plus those of its expansions.
 * Cached: this is called many times per action, and the answer only changes when a card type is registered.
 */
export function cardTypesFor(expansions: readonly string[]): readonly CardType[] {
  const key = `${cardTypes.size}|${expansions.join()}`;
  let types = typesByExpansions.get(key);
  if (!types) typesByExpansions.set(key, types = Object.freeze([...cardTypes.values()].filter(type => !type.module || expansions.includes(type.module))));
  return types;
}
export const cardIdsFor = (expansions: readonly string[]): CardId[] => cardTypesFor(expansions).map(type => type.id);
export const isCardId = (id: unknown): id is CardId => typeof id === 'string' && cardTypes.has(id);
export const cardType = (id: CardId): CardType | undefined => cardTypes.get(id);
export const isResource = (id: unknown): id is Resource => (RESOURCES as readonly unknown[]).includes(id);

export const emptyHand = (expansions: readonly string[] = []): Hand =>
  Object.fromEntries(cardIdsFor(expansions).map(id => [id, 0]));
export const amount = (hand: Hand, id: CardId): number => hand[id] ?? 0;
export const sumHand = (hand: Hand): number => Object.values(hand).reduce((a, b) => a + b, 0);
export const hasCards = (hand: Hand, cost: Hand): boolean => Object.entries(cost).every(([id, n]) => amount(hand, id) >= n);
export const startingBank = (expansions: readonly string[], extended = false): Hand =>
  Object.fromEntries(cardTypesFor(expansions).map(type => [type.id,
    extended && type.kind === 'resource' && !type.module ? EXTENDED_BANK_PER_RESOURCE : extended && type.kind === 'commodity' ? Math.round(type.bank * EXTENDED_COMMODITY_FACTOR) : type.bank]));
/** Cards in a hand as a flat list, one entry per card. */
export const handCards = (hand: Hand): CardId[] => Object.entries(hand).flatMap(([id, n]) => Array<CardId>(n).fill(id));
export const handOf = (cards: CardId[], expansions: readonly string[] = []): Hand => {
  const hand = emptyHand(expansions);
  for (const id of cards) hand[id] = amount(hand, id) + 1;
  return hand;
};
