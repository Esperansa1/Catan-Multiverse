import { amount, cardTypesFor, hasCards, sumHand, type Hand } from '../cards.js';
import type { Action, GameState, Player } from '../model.js';
import { fail, log, ownsPiece, ownsVertex, pieceOwnerAt, player } from '../util.js';

export const CK = 'citiesKnights' as const;
export type Track = 'trade' | 'politics' | 'science';
export const TRACKS: readonly Track[] = ['trade', 'politics', 'science'];

/** Quantities and data of Cities & Knights, kept in one place. */
export const CK_RULES = {
  targetScore: 13, barbarianSteps: 7, maxLevel: 5, abilityLevel: 3, metropolisLevels: [4, 5] as readonly number[], metropolisPoints: 2,
  progressHandLimit: 4, wallsMax: 3, wallCost: { brick: 2 } as Hand, wallHandBonus: 2,
  knightCost: { wool: 1, ore: 1 } as Hand, activateCost: { grain: 1 } as Hand, promoteCost: { wool: 1, ore: 1 } as Hand,
  knightsPerLevel: 2, medicineCost: { grain: 1, ore: 2 } as Hand, commodityBank: 12,
  trackCommodity: { trade: 'cloth', politics: 'coin', science: 'paper' } as Record<Track, string>,
  /** Event die faces 1–3 move the ship; 4–6 are these tracks. */
  eventTracks: { 4: 'trade', 5: 'politics', 6: 'science' } as Record<number, Track>,
  /** A player draws from a track's deck when the red die is at most level + this. */
  drawRange: 1, redDie: 1, eventDie: 2, resourcesPerHarvest: 2,
  cityYield: { wool: ['wool', 'cloth'], lumber: ['lumber', 'paper'], ore: ['ore', 'coin'] } as Record<string, string[]>,
  tradeRate: 2, merchantRate: 2, unusedTrackHandCount: 2, wedding: 2, guildDues: 2, monopolyResource: 2, monopolyCommodity: 1,
  noNumberSwap: [2, 6, 8, 12] as readonly number[], freeRoads: 2, freePromotes: 2,
  hidden: ['decks', 'progress'] as const
} as const;

/** Progress cards by track, with copies of each and the name shown to players. `vp` cards are played into the player area when drawn. */
export const PROGRESS: Record<Track, { id: string; label: string; copies: number; vp?: boolean }[]> = {
  science: [{ id: 'alchemy', label: 'Alchemy', copies: 2 }, { id: 'crane', label: 'Crane', copies: 2 }, { id: 'engineering', label: 'Engineering', copies: 1 },
    { id: 'invention', label: 'Invention', copies: 2 }, { id: 'irrigation', label: 'Irrigation', copies: 2 }, { id: 'medicine', label: 'Medicine', copies: 2 },
    { id: 'mining', label: 'Mining', copies: 2 }, { id: 'printing', label: 'Printing', copies: 1, vp: true },
    { id: 'roadBuilding', label: 'Road Building', copies: 2 }, { id: 'smithing', label: 'Smithing', copies: 2 }],
  trade: [{ id: 'commercialHarbor', label: 'Commercial Harbor', copies: 2 }, { id: 'guildDues', label: 'Guild Dues', copies: 2 },
    { id: 'merchant', label: 'Merchant', copies: 6 }, { id: 'merchantFleet', label: 'Merchant Fleet', copies: 2 },
    { id: 'resourceMonopoly', label: 'Resource Monopoly', copies: 4 }, { id: 'tradeMonopoly', label: 'Trade Monopoly', copies: 2 }],
  politics: [{ id: 'diplomacy', label: 'Diplomacy', copies: 2 }, { id: 'espionage', label: 'Espionage', copies: 3 },
    { id: 'encouragement', label: 'Encouragement', copies: 2 }, { id: 'intrigue', label: 'Intrigue', copies: 2 }, { id: 'taxation', label: 'Taxation', copies: 2 },
    { id: 'constitution', label: 'Constitution', copies: 1, vp: true }, { id: 'treason', label: 'Treason', copies: 2 }, { id: 'wedding', label: 'Wedding', copies: 2 },
    { id: 'sabotage', label: 'Sabotage', copies: 2 }]
};
/** The player-facing name of a progress card. */
export const progressLabel = (card: string): string => TRACKS.flatMap(t => PROGRESS[t]).find(c => c.id === card)?.label ?? card;
export const trackOf = (card: string): Track => TRACKS.find(t => PROGRESS[t].some(c => c.id === card))!;
export const isVpCard = (card: string): boolean => TRACKS.some(t => PROGRESS[t].some(c => c.id === card && c.vp));

export interface Knight { owner: string; level: 1 | 2 | 3; active: boolean }
export interface Metropolis { owner: string; city: string; permanent: boolean }
export interface TurnFlags { activated: string[]; promoted: string[]; freePromotes: number; crane: boolean; fleet?: string; alchemy?: number[]; before: Record<string, number> }
export interface CkState {
  ship: number; attacked: boolean; desert: string;
  tracks: Record<string, Record<Track, number>>;
  knights: Record<string, Knight>;
  walls: string[];
  metro: Partial<Record<Track, Metropolis>>;
  merchant?: { hex: string; owner: string };
  defender: Record<string, number>;
  vp: Record<string, number>;
  /** private */ decks: Record<Track, string[]>;
  /** private */ progress: Record<string, string[]>;
  turn: TurnFlags;
  upgradeNext: boolean;
  /** The latest landing, with both strengths, so clients can show it after the ship has gone back to the start. */
  lastAttack?: { number: number; barbarians: number; knights: number };
}
export const freshTurn = (): TurnFlags => ({ activated: [], promoted: [], freePromotes: 0, crane: false, before: {} });
export const ck = (s: Pick<GameState, 'moduleState'>): CkState => s.moduleState[CK] as CkState;
export const level = (s: GameState, p: Player, track: Track): number => ck(s).tracks[p.id]![track];
export const hand = (s: GameState, p: Player): string[] => ck(s).progress[p.id]!;
export const commodities = (s: GameState): string[] => cardTypesFor(s.expansions).filter(t => t.kind === 'commodity').map(t => t.id);
export const resources = (s: GameState): string[] => cardTypesFor(s.expansions).filter(t => t.kind === 'resource').map(t => t.id);
export const cardCount = (p: Player): number => sumHand(p.hand);
export const knightsOf = (s: GameState, playerId: string): [string, Knight][] => Object.entries(ck(s).knights).filter(([, k]) => k.owner === playerId);
export const syncKnights = (s: GameState): void => { for (const p of s.players) p.pieces.knights = knightsOf(s, p.id).map(([v]) => v); };
export const pay = (s: GameState, p: Player, cost: Hand): void => {
  if (!hasCards(p.hand, cost)) fail('Insufficient cards');
  for (const [id, n] of Object.entries(cost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
};
/** Cards from the bank, as many as it holds. Returns how many were taken. */
export const gain = (s: GameState, p: Player, id: string, n: number): number => {
  const got = Math.min(n, amount(s.bank, id)); s.bank[id] = amount(s.bank, id) - got; p.hand[id] = amount(p.hand, id) + got; return got;
};
export const move = (from: Hand, to: Hand, id: string, n: number): number => {
  const got = Math.min(n, amount(from, id)); from[id] = amount(from, id) - got; to[id] = amount(to, id) + got; return got;
};
export const pending = (s: GameState, kind: string, playerId: string, data?: unknown, count?: number): void => {
  s.pending.push({ id: s.nextPendingId++, kind, player: playerId, ...(count !== undefined ? { count } : {}), ...(data !== undefined ? { data } : {}) });
};
export const act = (command: string, payload: unknown): Action => ({ type: 'extension', module: CK, command, payload });
export const cities = (p: Player): string[] => p.cities;
export const metropolisCities = (s: GameState): Set<string> => new Set(Object.values(ck(s).metro).map(m => m!.city));
export const isEmptyCorner = (s: GameState, v: string): boolean => !pieceOwnerAt(s, v) && !ck(s).knights[v];

/** Corners a knight at `from` could reach along its owner's roads, and enemy knights it could meet. */
export function reach(s: GameState, owner: Player, from: string): { empty: string[]; enemies: string[] } {
  const seen = new Set([from]), queue = [from], empty: string[] = [], enemies: string[] = [];
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i]!;
    for (const id of s.board.vertices[v]!.edges) {
      if (!owner.roads.includes(id)) continue;
      const e = s.board.edges[id]!; const w = e.a === v ? e.b : e.a;
      if (seen.has(w)) continue; seen.add(w);
      const other = pieceOwnerAt(s, w);
      if (other && other.id !== owner.id) { if (ck(s).knights[w]) enemies.push(w); continue; }
      if (!other) empty.push(w);
      queue.push(w);
    }
  }
  return { empty, enemies };
}
/** Corners where a new knight may stand: empty and joined to one of the player's roads. */
export const recruitSpots = (s: GameState, p: Player): string[] =>
  Object.keys(s.board.vertices).filter(v => isEmptyCorner(s, v) && s.board.vertices[v]!.edges.some(id => p.roads.includes(id)) && s.board.vertices[v]!.hexes.length > 0);
export const knightCount = (s: GameState, playerId: string, level: number): number => knightsOf(s, playerId).filter(([, k]) => k.level === level).length;
export const canAct = (s: GameState, v: string): boolean => { const k = ck(s).knights[v]; return Boolean(k?.active) && !ck(s).turn.activated.includes(v); };
export const defence = (s: GameState, playerId: string): number => knightsOf(s, playerId).reduce((n, [, k]) => n + (k.active ? k.level : 0), 0);
/** Move bookkeeping when a knight changes corner. */
export function relocate(s: GameState, from: string, to: string): void {
  const state = ck(s); const k = state.knights[from]!; delete state.knights[from]; state.knights[to] = k;
  for (const key of ['activated', 'promoted'] as const) state.turn[key] = state.turn[key].map(v => v === from ? to : v);
  syncKnights(s);
}
export function totalVictoryPoints(s: GameState, p: Player): number {
  const state = ck(s);
  return Object.values(state.metro).filter(m => m?.owner === p.id).length * CK_RULES.metropolisPoints + (state.defender[p.id] ?? 0) + (state.vp[p.id] ?? 0) + (state.merchant?.owner === p.id ? 1 : 0);
}
export { fail, log, ownsPiece, ownsVertex, player };

/** A knight is off its corner (displaced, or hit by Intrigue): its owner chooses where it goes; with nowhere to go it is removed. */
export function startRelocation(s: GameState, vertex: string, known?: Knight): void {
  const state = ck(s); const k = known ?? state.knights[vertex]!; if (!known) delete state.knights[vertex]; syncKnights(s);
  const owner = player(s, k.owner);
  if (!reach(s, owner, vertex).empty.length) { log(s, `${owner.name}'s knight was removed.`); return; }
  pending(s, 'ckRelocate', owner.id, { from: vertex, level: k.level, active: k.active });
}
