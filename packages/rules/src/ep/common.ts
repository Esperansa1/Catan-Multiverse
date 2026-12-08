import { amount, registerCardType, type Hand } from '../cards.js';
import type { Action, GameState, Player, Terrain } from '../model.js';
import { fail } from '../util.js';

export const EP = 'explorersPirates' as const;
export type Payload = Record<string, unknown>;
export type Piece = 'settler' | 'crew' | 'fish' | 'spice';
export type Mission = 'lairs' | 'fish' | 'spice';
export type Ability = 'pirate' | 'swift' | 'gold';
export const MISSIONS: readonly Mission[] = ['lairs', 'fish', 'spice'];

/** Quantities and data of Explorers & Pirates, kept in one place. Costs and track values are read from the book's pictures. */
export const EP_RULES = {
  cost: {
    settler: { brick: 1, lumber: 1, wool: 1, grain: 1 }, harbor: { grain: 2, ore: 2 }, ship: { lumber: 1, wool: 1 },
    crew: { wool: 1, ore: 1 }, boost: { wool: 1 }
  } as Record<string, Hand>,
  supply: { ships: 3, settlers: 2, crews: 9, harbors: 4 },
  capacity: 2, size: { settler: 2, fish: 2, crew: 1, spice: 1 } as Record<Piece, number>,
  movePoints: 4, boostPoints: 6, startGold: 2, goldBank: 148,
  goldPerExplore: 2, goldToCard: 2, goldToCardPerTurn: 2, cardsToGold: 3, tradeRate: 3,
  lairCrews: 3, lairGold: 2, lairGoldYield: 2, chaseRoll: 6, bothBonusFrom: 4,
  trackLength: 7, trackVp: [1, 1, 2, 2, 2, 3, 3] as readonly number[], bonusVp: 1, haulCount: 6, maxSettlements: 5,
  /** Number shown on the Pirate Bonus hex of each region. */
  pirateNumber: { parrot: 5, goose: 4 } as Record<Region, number>,
  /** Number discs of the unexplored regions and the pirate lair tokens (the book's discs were not legible; these keep the odds balanced). */
  regionNumbers: { parrot: [3, 5, 6, 8, 9, 11], goose: [4, 5, 6, 8, 9, 10] } as Record<Region, number[]>,
  lairNumbers: [3, 4, 5, 9, 10, 11],
  islandNumbers: [3, 4, 4, 5, 6, 6, 8, 8, 9, 10, 10, 11, 11, 12],
  /** Seven more island hexes and discs for 5–6 players (our own: the extension book is not among the supplied rulebooks). */
  largeIslandNumbers: [3, 5, 9, 10, 2, 8, 6],
  largeIslandTerrain: ['brick', 'lumber', 'wool', 'wool', 'grain', 'ore', 'lumber'] as Terrain[],
  islandTerrain: [...Array<Terrain>(2).fill('brick'), ...Array<Terrain>(4).fill('lumber'), ...Array<Terrain>(3).fill('wool'), ...Array<Terrain>(2).fill('grain'), ...Array<Terrain>(3).fill('ore')] as Terrain[],
  regionLand: { parrot: ['ore', 'ore', 'grain', 'wool', 'lumber', 'brick'], goose: ['ore', 'grain', 'grain', 'wool', 'lumber', 'brick'] } as Record<Region, Terrain[]>,
  shoals: { parrot: [1, 2, 3], goose: [4, 5, 6] } as Record<Region, number[]>,
  abilities: ['pirate', 'swift', 'gold'] as readonly Ability[], regions: 2, seaPerRegion: 1, goldFieldsPerRegion: 3,
  targets: { landHo: 8, pirateLairs: 10, fishForCatan: 10, spicesForCatan: 10, explorersPirates: 17 } as Record<string, number>
} as const;
export type Region = 'parrot' | 'goose';
export const SCENARIO_FEATURES: Record<string, { lairs: boolean; fish: boolean; spice: boolean }> = {
  landHo: { lairs: false, fish: false, spice: false }, pirateLairs: { lairs: true, fish: false, spice: false },
  fishForCatan: { lairs: false, fish: true, spice: false }, spicesForCatan: { lairs: false, fish: false, spice: true },
  explorersPirates: { lairs: true, fish: true, spice: true }
};

registerCardType({ id: 'gold', kind: 'token', bank: EP_RULES.goldBank, module: EP });

export interface Ship { id: string; owner: string; edge: string; cargo: Piece[]; used: number; boosted: boolean; paid: boolean; stopped: boolean }
export interface Lair { crews: Record<string, number>; captured: boolean; resolved: boolean }
export interface Farm { ability: Ability; bonus?: number; crews: string[]; sacks: string[] }
export interface HiddenTile { terrain: Terrain; number: number | null; shoal?: number; farm?: { ability: Ability; bonus?: number }; lair?: number }
export interface TurnFlags { goldToCard: number; fastGold: number; fished: boolean; chased: boolean }
export interface EpState {
  region: Record<string, Region>; home: string[]; council: string;
  harbors: Record<string, Piece[]>; ships: Ship[]; nextShip: number;
  supply: Record<string, { ships: number; settlers: number; crews: number; harbors: number }>;
  shoals: Record<string, number>; hauls: string[]; farms: Record<string, Farm>; lairs: Record<string, Lair>;
  pirate?: { owner: string; hex: string };
  tracks: Record<Mission, Record<string, number>>; bonus: Partial<Record<Mission, string>>;
  turn: TurnFlags; before: Record<string, number>;
  /** private */ hidden: Record<string, HiddenTile>;
  /** private */ lairNumbers: Record<string, number>;
}
export const ep = (s: Pick<GameState, 'moduleState'>): EpState => s.moduleState[EP] as EpState;
export const act = (command: string, payload: Payload = {}): Action => ({ type: 'extension', module: EP, command, payload });
export const freshTurn = (): TurnFlags => ({ goldToCard: 0, fastGold: 0, fished: false, chased: false });

export const str = (v: unknown): string => typeof v === 'string' && v.length > 0 && v.length < 200 ? v : fail('Invalid command');
export const optional = (v: unknown): string | undefined => v === undefined ? undefined : str(v);
export const gold = (p: Player): number => amount(p.hand, 'gold');
export const load = (cargo: Piece[]): number => cargo.reduce((n, c) => n + EP_RULES.size[c], 0);
export const fits = (cargo: Piece[], piece: Piece): boolean => load(cargo) + EP_RULES.size[piece] <= EP_RULES.capacity;
/** Cards (not gold) a player holds. */
export const cardsOf = (p: Player): number => Object.entries(p.hand).reduce((n, [id, c]) => id === 'gold' ? n : n + c, 0);
/** Take cards from the bank, as many as it holds. */
export function give(s: GameState, p: Player, id: string, n: number): number {
  const got = Math.min(n, amount(s.bank, id)); s.bank[id] = amount(s.bank, id) - got; p.hand[id] = amount(p.hand, id) + got; return got;
}
export function take(s: GameState, p: Player, id: string, n: number): void {
  if (amount(p.hand, id) < n) fail('Not enough cards');
  p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n;
}
export function pay(s: GameState, p: Player, cost: Hand): void {
  for (const [id, n] of Object.entries(cost)) if (amount(p.hand, id) < n) fail('Insufficient cards');
  for (const [id, n] of Object.entries(cost)) take(s, p, id, n);
}
export const canPay = (p: Player, cost: Hand): boolean => Object.entries(cost).every(([id, n]) => amount(p.hand, id) >= n);
export const trackVp = (pos: number): number => pos > 0 ? EP_RULES.trackVp[pos - 1] ?? 0 : 0;
/** Move a player's marker forward. The bonus tile goes to the first player to lead; a tie keeps the earlier holder. */
export function advance(s: GameState, mission: Mission, playerId: string, n = 1): void {
  const state = ep(s); const track = state.tracks[mission];
  track[playerId] = Math.min(EP_RULES.trackLength, (track[playerId] ?? 0) + n);
  const holder = state.bonus[mission];
  if (!holder || (track[playerId] ?? 0) > (track[holder] ?? 0)) state.bonus[mission] = playerId;
}
export const missionPoints = (s: GameState, p: Player): number =>
  MISSIONS.reduce((sum, m) => sum + trackVp(ep(s).tracks[m][p.id] ?? 0) + (ep(s).bonus[m] === p.id ? EP_RULES.bonusVp : 0), 0);
