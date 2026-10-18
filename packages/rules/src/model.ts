export const RESOURCES = ['brick', 'lumber', 'wool', 'grain', 'ore'] as const;
export type Resource = typeof RESOURCES[number];
export type Hand = Record<Resource, number>;
export type Terrain = Resource | 'desert' | 'sea' | 'gold';
export type Building = 'settlement' | 'city';
export type Development = 'knight' | 'roadBuilding' | 'yearPlenty' | 'monopoly' | 'victoryPoint';
export type Phase = 'setupSettlement' | 'setupRoad' | 'roll' | 'discard' | 'robber' | 'action' | 'finished';
export type Expansion = 'seafarers' | 'citiesKnights' | 'tradersBarbarians' | 'explorersPirates';

export interface Hex { id: string; q: number; r: number; x: number; y: number; terrain: Terrain; number: number | null; vertices: string[] }
export interface Vertex { id: string; x: number; y: number; hexes: string[]; edges: string[]; port?: Resource | 'any' }
export interface Edge { id: string; a: string; b: string; hexes: string[] }
export interface Board { hexes: Record<string, Hex>; vertices: Record<string, Vertex>; edges: Record<string, Edge>; robber: string }
export interface Player {
  id: string; name: string; color: string; hand: Hand; development: Development[];
  newDevelopment: Development[]; playedKnights: number; roads: string[]; settlements: string[]; cities: string[];
  victoryPoints: number; connected: boolean;
}
export interface TradeResponse { status: 'accepted' | 'rejected'; resource?: Resource }
export interface TradeOffer {
  id: number; from: string; give: Hand; receive: Hand; receiveAny?: boolean;
  responses: Record<string, TradeResponse>;
}
export interface GameState {
  board: Board; players: Player[]; phase: Phase; turn: number; setupStep: number; setupVertex?: string;
  dice?: [number, number]; discards: Record<string, number>; robberVictims: string[];
  bank: Hand; deck: Development[]; offers: TradeOffer[]; nextOfferId: number;
  longestRoad?: string; largestArmy?: string; winner?: string; lastEvent: string;
  mapId: string; seed: number; targetScore: number; expansions: Expansion[]; scenarioId: string;
  playedDevelopmentThisTurn: boolean; freeRoads: number;
  afterRobberPhase: 'roll' | 'action';
  moduleState: Record<string, unknown>;
}
export type Action =
  | { type: 'extension'; module: Expansion; command: string; payload: unknown }
  | { type: 'placeSettlement'; vertex: string }
  | { type: 'placeRoad'; edge: string }
  | { type: 'upgradeCity'; vertex: string }
  | { type: 'roll'; dice: [number, number] }
  | { type: 'discard'; cards: Hand }
  | { type: 'moveRobber'; hex: string; victim?: string; stolen?: Resource }
  | { type: 'bankTrade'; give: Resource; receive: Resource; rate: number }
  | { type: 'offerTrade'; give: Hand; receive: Hand; receiveAny?: boolean }
  | { type: 'respondTrade'; offerId: number; accept: boolean; resource?: Resource }
  | { type: 'acceptTrade'; offerId: number; partnerId: string }
  | { type: 'cancelTrade'; offerId: number }
  | { type: 'buyDevelopment'; card: Development }
  | { type: 'playDevelopment'; card: Development; resources?: [Resource, Resource]; resource?: Resource }
  | { type: 'endTurn' };

export const emptyHand = (): Hand => ({ brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 });
export const sumHand = (hand: Hand): number => RESOURCES.reduce((sum, r) => sum + hand[r], 0);
export const hasCards = (hand: Hand, cost: Hand): boolean => RESOURCES.every(r => hand[r] >= cost[r]);
