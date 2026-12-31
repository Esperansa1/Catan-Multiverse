import type { CardId, Hand, Resource } from './cards.js';
import type { GameSkins, PlayerSkins } from './constants.js';
export { RESOURCES, emptyHand, sumHand, hasCards, amount } from './cards.js';
export type { CardId, Hand, Resource } from './cards.js';

/** `fog` is an unexplored hex space: it has edges and corners but no terrain until a module reveals it. */
export type Terrain = Resource | 'desert' | 'sea' | 'gold' | 'fog';
export type Development = 'knight' | 'roadBuilding' | 'yearPlenty' | 'monopoly' | 'victoryPoint';
export type BasePhase = 'setupSettlement' | 'setupRoad' | 'roll' | 'discard' | 'robber' | 'action' | 'finished';
/** Modules may add their own steps (for example a special building phase). */
export type Phase = BasePhase | (string & {});
export type Expansion = 'seafarers' | 'citiesKnights' | 'tradersBarbarians' | 'explorersPirates';

export interface Hex { id: string; q: number; r: number; x: number; y: number; terrain: Terrain; number: number | null; vertices: string[] }
export interface Vertex { id: string; x: number; y: number; hexes: string[]; edges: string[]; port?: Resource | 'any' }
export interface Edge { id: string; a: string; b: string; hexes: string[] }
/** A sea cell drawn around the playable hexes. It carries no rules. */
export interface FrameCell { id: string; q: number; r: number; x: number; y: number }
export interface Board { hexes: Record<string, Hex>; vertices: Record<string, Vertex>; edges: Record<string, Edge>; frame: FrameCell[]; robber: string }
export interface Player {
  id: string; name: string; hand: Hand; development: Development[];
  newDevelopment: Development[]; playedKnights: number; roads: string[]; settlements: string[]; cities: string[];
  /** Pieces added by expansion modules, keyed by piece type (ships, knights, walls...). */
  pieces: Record<string, string[]>;
  victoryPoints: number; connected: boolean;
  /** The looks of their pieces. */
  skins: PlayerSkins;
}
export interface TradeResponse { status: 'accepted' | 'rejected'; resource?: CardId }
export interface TradeOffer {
  id: number; from: string; give: Hand; receive: Hand; receiveAny?: boolean;
  responses: Record<string, TradeResponse>;
}
/** A decision some player must make before the game can go on. */
export interface PendingDecision {
  id: number; kind: string; player: string; count?: number; deadline?: number; data?: unknown;
}
/** `to` limits who may see an entry; without it the whole table sees it. */
export interface LogEntry { id: number; text: string; to?: string[] }
export interface TimerSettings { turnMs: number; decisionMs: number }
/** Host choices fixed at Start. The flags are optional house rules, all off by default; `skins` are the looks of the game's own pieces. */
export interface GameSettings { discardLimit: number; friendlyRobber: boolean; balancedDice: boolean; hideBank: boolean; skins: GameSkins }
export interface GameState {
  board: Board; players: Player[]; phase: Phase; turn: number; setupStep: number; setupVertex?: string;
  dice?: number[]; /** How often each total was rolled this game. */ diceCounts: Record<number, number>; pending: PendingDecision[]; nextPendingId: number;
  bank: Hand; deck: Development[]; offers: TradeOffer[]; nextOfferId: number;
  longestRoad?: string; largestArmy?: string; winner?: string; lastEvent: string;
  log: LogEntry[]; nextLogId: number;
  mapId: string; seed: number; targetScore: number; expansions: Expansion[]; scenarioId: string;
  playedDevelopmentThisTurn: boolean; freeRoads: number;
  afterRobberPhase: 'roll' | 'action';
  /** 5–6 players: a second player takes a shortened turn after the first. */
  pairedTurns: boolean; partnerOf?: number;
  timers: TimerSettings; deadline?: number;
  settings: GameSettings;
  /** Balanced dice: the 36 outcomes left in the shuffled deck, as indexes. Server only, never in a player view. */
  diceDeck?: number[];
  moduleState: Record<string, unknown>;
}
export type Action =
  | { type: 'extension'; module: Expansion; command: string; payload: unknown }
  | { type: 'placeSettlement'; vertex: string }
  | { type: 'placeRoad'; edge: string }
  | { type: 'upgradeCity'; vertex: string }
  /** `dice` is honored only when the engine is given no random source (tests). */
  | { type: 'roll'; dice?: number[] }
  | { type: 'discard'; cards: Hand }
  | { type: 'moveRobber'; hex: string; victim?: string; stolen?: CardId }
  | { type: 'bankTrade'; give: CardId; receive: CardId; rate: number }
  | { type: 'offerTrade'; give: Hand; receive: Hand; receiveAny?: boolean }
  | { type: 'respondTrade'; offerId: number; accept: boolean; resource?: CardId }
  | { type: 'acceptTrade'; offerId: number; partnerId: string }
  | { type: 'cancelTrade'; offerId: number }
  | { type: 'buyDevelopment'; card?: Development }
  | { type: 'playDevelopment'; card: Development; resources?: [Resource, Resource]; resource?: Resource }
  | { type: 'endTurn' };
export type ActionType = Action['type'];
