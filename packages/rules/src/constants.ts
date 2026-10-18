import type { Development, Hand, Resource, Terrain } from './model.js';

export const GAME_RULES = {
  minPlayers: 3, maxPlayers: 4, targetScore: 10, diceSides: 6,
  startingBankPerResource: 19, maxSettlements: 5, maxCities: 4, maxRoads: 15,
  discardThreshold: 7, robberRoll: 7, longestRoadMinimum: 5, largestArmyMinimum: 3,
  defaultTradeRate: 4, genericPortRate: 3, resourcePortRate: 2,
  freeRoadsCard: 2
} as const;
export const BOARD_GEOMETRY = { radius: 2, coordinatePrecision: 10000, harborOffset: 0.4 } as const;

export const BASE_TILES: Terrain[] = [
  'brick','brick','brick','lumber','lumber','lumber','lumber','wool','wool','wool','wool',
  'grain','grain','grain','grain','ore','ore','ore','desert'
];
export const BASE_NUMBERS = [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11] as const;
export const BASE_HARBORS: (Resource | 'any')[] = ['any','grain','any','ore','any','wool','any','brick','lumber'];
export const DEVELOPMENT_COUNTS: Record<Development, number> = {
  knight: 14, roadBuilding: 2, yearPlenty: 2, monopoly: 2, victoryPoint: 5
};
export const COST: Record<'road' | 'settlement' | 'city' | 'development', Hand> = {
  road: { brick: 1, lumber: 1, wool: 0, grain: 0, ore: 0 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1, ore: 0 },
  city: { brick: 0, lumber: 0, wool: 0, grain: 2, ore: 3 },
  development: { brick: 0, lumber: 0, wool: 1, grain: 1, ore: 1 }
};
