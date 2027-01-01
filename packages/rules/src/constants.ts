import type { Development, Terrain } from './model.js';
import type { Hand, Resource } from './cards.js';
export { RESOURCES } from './cards.js';

export const GAME_RULES = {
  minPlayers: 3, maxPlayers: 6, pairedFromPlayers: 5, partnerSeatOffset: 3, targetScore: 10, diceSides: 6,
  startingBankPerResource: 19, maxSettlements: 5, maxCities: 4, maxRoads: 15,
  discardThreshold: 7, robberRoll: 7, longestRoadMinimum: 5, largestArmyMinimum: 3,
  defaultTradeRate: 4, genericPortRate: 3, resourcePortRate: 2,
  /** Trade offers one player may have open at once. */
  maxOpenOffers: 3,
  freeRoadsCard: 2, baseDiceCount: 2, cityPoints: 2, awardPoints: 2
} as const;
export const BOARD_GEOMETRY = { radius: 2, coordinatePrecision: 10000, harborOffset: 0.4, frameDepth: 1 } as const;
/** Zero turns a timer off. */
export const NO_TIMERS = { turnMs: 0, decisionMs: 0 } as const;
/** Turn timer steps offered in the lobby, in seconds; zero is off. The decision timer follows from the turn timer. */
export const TURN_TIMER_SECONDS = [0, 30, 60, 90, 120, 180] as const;
/** Decision time is a third of the turn (as in the old presets: 180 s → 60 s, 75 s → 30 s), at least 30 s, never longer than the turn. */
export const DECISION_TIMER = { turnShare: 1 / 3, minMs: 30_000 } as const;
/** Lobby ranges for the host's advanced settings. */
export const SETTING_LIMITS = { targetScore: { min: 3, max: 20 }, discardLimit: { min: 5, max: 20 } } as const;
/** House rules (not from the rulebooks). The friendly robber spares players with this many visible points or fewer. */
export const HOUSE_RULES = { friendlyRobberMaxPoints: 2, balancedDiceReshuffleAt: 5 } as const;
/** The looks of the pieces that belong to the game, which the host chooses. Looks change no rule. Every kind has a `classic` one, the default. */
export const GAME_SKINS = {
  robber: ['classic', 'king', 'burglar', 'woolly', 'sack', 'gnome', 'convict', 'assassin', 'pirate', 'ninja', 'ghost', 'raccoon', 'crow'],
  pirate: ['classic', 'gilded', 'ghost', 'kraken', 'serpent', 'shark']
} as const;
/** The looks of a player's own pieces, which each of them chooses for themselves. */
export const PLAYER_SKINS = {
  settlement: ['classic', 'snowy', 'lights', 'flowers', 'tent', 'windmill', 'mushroom', 'treehouse', 'teapot'],
  city: ['classic', 'snowy', 'lights', 'flowers', 'tall', 'castle', 'lighthouse', 'pagoda'],
  road: ['classic', 'snowy', 'lights', 'flowers', 'logs', 'cobbles', 'rails', 'carpet'],
  ship: ['classic', 'snowy', 'lights', 'flowers', 'raft', 'swan', 'steamer', 'paper', 'longship'],
  knight: ['classic', 'elder']
} as const;
type Chosen<Table extends Record<string, readonly string[]>> = { -readonly [K in keyof Table]: Table[K][number] };
export type GameSkins = Chosen<typeof GAME_SKINS>;
export type PlayerSkins = Chosen<typeof PLAYER_SKINS>;

export const BASE_TILES: Terrain[] = [
  'brick','brick','brick','lumber','lumber','lumber','lumber','wool','wool','wool','wool',
  'grain','grain','grain','grain','ore','ore','ore','desert'
];
export const BASE_NUMBERS = [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11] as const;
export const BASE_HARBORS: (Resource | 'any')[] = ['any','grain','any','ore','any','wool','any','brick','lumber'];
/** Names shown to players in the log and on the table. */
export const DEVELOPMENT_LABELS: Record<Development, string> = {
  knight: 'Knight', roadBuilding: 'Road Building', yearPlenty: 'Year of Plenty', monopoly: 'Monopoly', victoryPoint: 'Victory Point'
};
export const DEVELOPMENT_COUNTS: Record<Development, number> = {
  knight: 14, roadBuilding: 2, yearPlenty: 2, monopoly: 2, victoryPoint: 5
};
/** Development deck for 5–6 players: the base deck plus 6 knights and one of each progress card. */
export const EXTENDED_DEVELOPMENT_COUNTS: Record<Development, number> = {
  knight: 20, roadBuilding: 3, yearPlenty: 3, monopoly: 3, victoryPoint: 5
};
/** Land rows (hex counts, top to bottom) of the larger 5–6 player board. */
export const EXTENDED_ROWS = [3, 4, 5, 6, 5, 4, 3] as const;
export const EXTENDED_TILES: Terrain[] = [
  ...Array<Terrain>(5).fill('brick'), ...Array<Terrain>(6).fill('lumber'), ...Array<Terrain>(6).fill('wool'),
  ...Array<Terrain>(6).fill('grain'), ...Array<Terrain>(5).fill('ore'), 'desert', 'desert'
];
export const EXTENDED_NUMBERS = [2,2,3,3,3,4,4,4,5,5,5,6,6,6,8,8,8,9,9,9,10,10,10,11,11,11,12,12] as const;
export const EXTENDED_HARBORS: (Resource | 'any')[] = ['any','any','any','any','any','any','brick','lumber','wool','grain','ore'];
export type BuildItem = 'road' | 'settlement' | 'city' | 'development';
export const COST: Record<BuildItem, Hand> = {
  road: { brick: 1, lumber: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  development: { wool: 1, grain: 1, ore: 1 }
};
