import { GAME_RULES } from '@hex/rules';

export const SERVER = {
  port: Number(process.env.PORT ?? 2567),
  maxPlayers: GAME_RULES.maxPlayers,
  reconnectAllowance: 1,
  minPlayers: GAME_RULES.minPlayers,
  emptyRoomLifetimeMs: Number(process.env.EMPTY_ROOM_LIFETIME_MS ?? 15 * 60 * 1000),
  nameMaxLength: 24,
  chatMaxLength: 200,
  chatHistory: 100,
  maxMapSeed: 0x7fffffff,
  /** Watchers per room; they take no seat. */
  maxSpectators: 10,
  /** Finished games a room keeps for replay. */
  replayHistory: 3
} as const;

/** The client's SEAT_PAINT, in seat order; a client test compares the two. */
export const COLORS = ['#f21c1c', '#19d936', '#ff8a24', '#1c94ff', '#8a2cff', '#17cfe6'] as const;

/** Names for players who join without one, e.g. "Captain Cedar". */
export const GENERATED_NAMES = {
  titles: ['Captain', 'Admiral', 'Mayor', 'Ranger', 'Pilot', 'Keeper', 'Skipper', 'Warden'],
  words: ['Cedar', 'Birch', 'Amber', 'Flint', 'Willow', 'Basalt', 'Heron', 'Marlin', 'Juniper', 'Cobble', 'Saffron', 'Tern']
} as const;
