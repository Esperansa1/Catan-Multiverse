import { cardIdsFor, isCardId, isResource } from './cards.js';
import { hooksFor } from './base.js';
import type { Action, Development, GameSettings, GameState, TimerSettings } from './model.js';
import { DECISION_TIMER, GAME_RULES, SETTING_LIMITS, SKINS, type Skins } from './constants.js';

const DEVELOPMENTS: readonly Development[] = ['knight', 'roadBuilding', 'yearPlenty', 'monopoly', 'victoryPoint'];
const bad = (what: string): never => { throw new Error(`Invalid ${what}`); };
const str = (v: unknown, what: string): string => typeof v === 'string' && v.length > 0 && v.length < 200 ? v : bad(what);
const int = (v: unknown, what: string): number => Number.isSafeInteger(v) ? v as number : bad(what);
function hand(v: unknown, state: Pick<GameState, 'expansions'>): Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return bad('cards');
  const allowed = new Set(cardIdsFor(state.expansions));
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(v)) {
    if (!isCardId(id) || !allowed.has(id) || !Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > 99) return bad('cards');
    if (n) out[id] = n as number;
  }
  return out;
}

/**
 * Turn untrusted client input into an Action. Fields only the server may set (dice, stolen cards,
 * the drawn development card) are dropped. Module commands are checked by the module.
 */
export function parseAction(raw: unknown, state: Pick<GameState, 'expansions' | 'scenarioId'>): Action {
  if (!raw || typeof raw !== 'object') return bad('action');
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case 'placeSettlement': return { type: 'placeSettlement', vertex: str(a.vertex, 'vertex') };
    case 'placeRoad': return { type: 'placeRoad', edge: str(a.edge, 'edge') };
    case 'upgradeCity': return { type: 'upgradeCity', vertex: str(a.vertex, 'vertex') };
    case 'roll': return { type: 'roll' };
    case 'discard': return { type: 'discard', cards: hand(a.cards, state) };
    case 'moveRobber': return { type: 'moveRobber', hex: str(a.hex, 'hex'), ...(a.victim ? { victim: str(a.victim, 'victim') } : {}) };
    case 'bankTrade': return { type: 'bankTrade', give: str(a.give, 'card'), receive: str(a.receive, 'card'), rate: int(a.rate, 'rate') };
    case 'offerTrade': return { type: 'offerTrade', give: hand(a.give, state), receive: hand(a.receive, state), receiveAny: a.receiveAny === true };
    case 'respondTrade': return { type: 'respondTrade', offerId: int(a.offerId, 'offer'), accept: a.accept === true,
      ...(a.resource !== undefined ? { resource: str(a.resource, 'card') } : {}) };
    case 'acceptTrade': return { type: 'acceptTrade', offerId: int(a.offerId, 'offer'), partnerId: str(a.partnerId, 'player') };
    case 'cancelTrade': return { type: 'cancelTrade', offerId: int(a.offerId, 'offer') };
    case 'buyDevelopment': return { type: 'buyDevelopment' };
    case 'playDevelopment': {
      const card = DEVELOPMENTS.find(d => d === a.card) ?? bad('card');
      const resources = Array.isArray(a.resources) && a.resources.length === 2 && a.resources.every(isResource) ? [a.resources[0], a.resources[1]] as [never, never] : undefined;
      return { type: 'playDevelopment', card, ...(resources ? { resources } : {}), ...(isResource(a.resource) ? { resource: a.resource } : {}) };
    }
    case 'endTurn': return { type: 'endTurn' };
    case 'extension': {
      const command = str(a.command, 'command');
      const { module } = hooksFor(state);
      if (!module || module.id !== a.module) return bad('expansion');
      return { type: 'extension', module: module.id, command, payload: module.validateCommand?.(command, a.payload) };
    }
    default: return bad('action');
  }
}

/** Timers for a lobby turn-timer step; zero seconds turns both off. */
export function timersForTurn(seconds: number): TimerSettings {
  const turnMs = seconds * 1000;
  return { turnMs, decisionMs: turnMs && Math.min(turnMs, Math.max(DECISION_TIMER.minMs, Math.round(turnMs * DECISION_TIMER.turnShare))) };
}

export const DEFAULT_SETTINGS: GameSettings = { discardLimit: GAME_RULES.discardThreshold, friendlyRobber: false, balancedDice: false, hideBank: false,
  skins: Object.fromEntries(Object.keys(SKINS).map(kind => [kind, 'classic'])) as Skins };
/** Host settings from the lobby. `targetScore` is undefined when the host keeps the mode's own target. */
export type LobbySettings = GameSettings & { targetScore?: number };
/** Check what the host set and merge them into the current settings. */
export function parseSettings(raw: unknown, current: LobbySettings): LobbySettings {
  if (!raw || typeof raw !== 'object') bad('settings');
  const r = raw as Record<string, unknown>;
  const next = { ...current };
  const inRange = (v: unknown, { min, max }: { min: number; max: number }, what: string) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v as number : bad(what);
  if ('targetScore' in r) next.targetScore = inRange(r.targetScore, SETTING_LIMITS.targetScore, 'points to win');
  if ('discardLimit' in r) next.discardLimit = inRange(r.discardLimit, SETTING_LIMITS.discardLimit, 'discard limit');
  if ('skins' in r) {
    if (!r.skins || typeof r.skins !== 'object') bad('skins');
    // Only the kinds that were sent change, so quick clicks on two of them both count.
    for (const [kind, id] of Object.entries(r.skins as object)) {
      if (!Object.hasOwn(SKINS, kind) || !(SKINS[kind as keyof Skins] as readonly unknown[]).includes(id)) bad('skin');
      next.skins = { ...next.skins, [kind]: id };
    }
  }
  return next;
}
