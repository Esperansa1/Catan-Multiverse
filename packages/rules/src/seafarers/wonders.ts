import { amount, hasCards, type Hand } from '../cards.js';
import { roadLength } from '../engine.js';
import type { Action, GameState, Player } from '../model.js';
import { active, fail, log, ownsVertex, player } from '../util.js';
import { cornerOf, registerScenarioRules, seaState, SEAFARERS } from './module.js';

export type WonderId = 'greatWall' | 'greatBridge' | 'grandTheater' | 'grandCastle' | 'grandMonument';
/** Every level of a wonder costs the same five cards, and so does starting it. */
export const WONDER_RULES = {
  levels: 4, winPoints: 10, castlePoints: 6, theaterCities: 2, monumentRoute: 5,
  costs: {
    greatWall: { brick: 3, lumber: 1, grain: 1 },
    greatBridge: { lumber: 3, wool: 1, grain: 1 },
    grandTheater: { brick: 1, lumber: 1, wool: 3 },
    grandCastle: { brick: 1, grain: 1, ore: 3 },
    grandMonument: { grain: 3, ore: 2 }
  } as Record<WonderId, Hand>
} as const;
export const WONDER_IDS = Object.keys(WONDER_RULES.costs) as WonderId[];
const MARKER_NAMES = { wall: /^wall\d$/, bridge: /^bridge\d$/, blocked: /^x\d$/ } as const;

export interface WonderState {
  /** Wonder a player has claimed, and how many levels they have built. */
  claimed: Record<string, WonderId>;
  levels: Record<string, number>;
  markers: { wall: string[]; bridge: string[]; blocked: string[] };
}
const wonders = (s: GameState): WonderState => seaState(s).extra.wonders as WonderState;

function requirementMet(s: GameState, p: Player, wonder: WonderId): boolean {
  const state = wonders(s);
  switch (wonder) {
    case 'greatWall': return state.markers.wall.some(v => ownsVertex(p, v));
    case 'greatBridge': return state.markers.bridge.some(v => ownsVertex(p, v));
    case 'grandTheater': return p.cities.length >= WONDER_RULES.theaterCities;
    case 'grandCastle': return p.cities.length >= 1 && p.victoryPoints >= WONDER_RULES.castlePoints;
    case 'grandMonument': return p.cities.some(v => s.board.vertices[v]!.port) && roadLength(s, p) >= WONDER_RULES.monumentRoute;
  }
}
const taken = (s: GameState, wonder: WonderId) => Object.values(wonders(s).claimed).includes(wonder);

registerScenarioRules('wondersOfCatan', {
  initialize(s) {
    const corners = seaState(s).info.corners;
    const pick = (pattern: RegExp) => Object.entries(corners).filter(([name]) => pattern.test(name)).map(([, c]) => cornerOf(s, c.hex, c.corner));
    seaState(s).extra.wonders = { claimed: {}, levels: {}, markers: { wall: pick(MARKER_NAMES.wall), bridge: pick(MARKER_NAMES.bridge), blocked: pick(MARKER_NAMES.blocked) } } satisfies WonderState;
  },
  // Starting settlements stay off the wonder markers and the cross markers.
  vertexAllowed: (s, vertex) => {
    if (s.phase !== 'setupSettlement') return true;
    const m = wonders(s).markers;
    return ![...m.wall, ...m.bridge, ...m.blocked].includes(vertex);
  },
  winCheck(s, current) {
    const state = wonders(s); const level = state.levels[current.id] ?? 0;
    const others = Math.max(0, ...s.players.filter(p => p.id !== current.id).map(p => state.levels[p.id] ?? 0));
    return level >= WONDER_RULES.levels || (current.victoryPoints >= WONDER_RULES.winPoints && level > others);
  },
  validate(command, payload) {
    if (command === 'claimWonder') return WONDER_IDS.includes(payload.wonder as WonderId) ? { wonder: payload.wonder } : undefined;
    return command === 'buildWonder' ? {} : undefined;
  },
  apply(s, actorId, command, payload) {
    const p = player(s, actorId), state = wonders(s);
    if (active(s).id !== actorId || s.phase !== 'action') fail('Not your action phase');
    if (command === 'claimWonder') {
      const wonder = payload.wonder as WonderId;
      if (state.claimed[actorId] || taken(s, wonder) || !requirementMet(s, p, wonder)) fail('Cannot claim this wonder');
      state.claimed[actorId] = wonder; state.levels[actorId] = 0;
      log(s, `${p.name} claimed the ${wonder}.`); return true;
    }
    if (command === 'buildWonder') {
      const wonder = state.claimed[actorId] ?? fail('Claim a wonder first');
      if ((state.levels[actorId] ?? 0) >= WONDER_RULES.levels) fail('The wonder is complete');
      const cost: Hand = WONDER_RULES.costs[wonder];
      if (!hasCards(p.hand, cost)) fail('Insufficient cards');
      for (const [id, n] of Object.entries(cost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
      state.levels[actorId] = (state.levels[actorId] ?? 0) + 1;
      log(s, `${p.name} built level ${state.levels[actorId]} of the ${wonder}.`); return true;
    }
    return false;
  },
  legalActions(s, playerId) {
    if (active(s).id !== playerId || s.phase !== 'action') return [];
    const p = player(s, playerId), state = wonders(s);
    const act = (command: string, payload: unknown): Action => ({ type: 'extension', module: SEAFARERS, command, payload });
    const claimed = state.claimed[playerId];
    if (!claimed) return WONDER_IDS.filter(w => !taken(s, w) && requirementMet(s, p, w)).map(wonder => act('claimWonder', { wonder }));
    return (state.levels[playerId] ?? 0) < WONDER_RULES.levels && hasCards(p.hand, WONDER_RULES.costs[claimed]) ? [act('buildWonder', {})] : [];
  },
  project(s, _viewer, view) { view.wonders = structuredClone(wonders(s)); }
});
