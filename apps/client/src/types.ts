import type { SpotChoice } from './modules';
import type { EXPANSIONS, GameState, LobbySettings, MAPS, PlayerSkins, TimerSettings, playerView } from '@hex/rules';

/** The panels under the top bar. */
export type Panel = 'menu' | 'guide' | 'stats';
export interface Seat { id: string; name: string; connected: boolean; ready: boolean; skins: PlayerSkins }
export type VisibleGame = ReturnType<typeof playerView>;
/** The viewer's own entry in the game: the only one that carries a hand. */
export type SelfPlayer = GameState['players'][number];
export interface Snapshot {
  roomId: string; viewerId: string; hostId: string; seats: Seat[]; sandbox: boolean;
  mapId: string; seed: number; maps: typeof MAPS; replacementSeat?: string; game?: VisibleGame;
  expansion?: GameState['expansions'][number]; scenario: string; timers: TimerSettings; serverNow: number;
  expansions: typeof EXPANSIONS[number][];
  maxPlayers: number; settings: LobbySettings; defaultTarget: number;
  chat: ChatMessage[];
  /** True for a viewer who joined to watch: no seat, no hand, no actions. */
  spectator: boolean;
  /** Finished games of this room, newest last; fetch one with `getReplay`. */
  replays: ReplaySummary[];
}
export interface ReplaySummary { id: number; winner: string }
export interface ChatMessage { id: number; from: string; text: string }
/** Board interaction mode; modules add their own (`ship`, `moveShip`, `pirate`). */
export type BuildMode = 'settlement' | 'road' | 'city' | 'robber' | (string & {}) | null;
export type ConnectionMode = 'create' | 'join' | 'reconnect' | 'sandbox' | 'watch';
export interface ResourceMotion {
  toPlayer: string; resource?: string; count: number; sourceHex?: string; sourcePlayer?: string;
}
export interface FlyingCard {
  id: number; resource?: string; x: number; y: number; dx: number; dy: number;
  source: Element; destination: string; delay: number;
  /** Image shown instead of a resource card, e.g. a development card. */
  asset?: string;
}
export interface PendingPlacement {
  kind: 'settlement' | 'road' | 'city' | 'robber'; id: string; x: number; y: number;
  /** Set when a clicked spot offers more than one piece, or a module's piece: one button each. */
  choices?: SpotChoice[];
  /** Lower edge of what was clicked, for a menu that does not fit above it (`y`). */
  bottom?: number;
}
