import type { GameState } from './model.js';
import { cardTypesFor, sumHand } from './cards.js';
import { bankCards, bankRater, legalCityVertices, legalRoadEdges, legalSettlementVertices, roadLength } from './engine.js';
import { legalActions } from './legal.js';
import { hooksFor } from './base.js';
import { copy } from './util.js';

/** Fields copied to every viewer. Anything not listed here never leaves the server. */
export const PUBLIC_STATE_FIELDS = [
  'board', 'phase', 'turn', 'setupStep', 'setupVertex', 'dice', 'pending', 'bank', 'longestRoad', 'largestArmy',
  'winner', 'lastEvent', 'mapId', 'seed', 'targetScore', 'expansions', 'scenarioId', 'playedDevelopmentThisTurn',
  'freeRoads', 'afterRobberPhase', 'pairedTurns', 'partnerOf', 'timers', 'deadline', 'settings'
] as const satisfies readonly (keyof GameState)[];

/** More of each card than any cost needs, so the placement rules can be asked about geometry alone. */
const AFFORD_ANY = 99;
/**
 * Spots where the viewer could build on their action phase if they had the cards. The table offers these when an
 * empty spot is clicked and shows the missing cards; the server still checks the cost on the real action.
 */
function buildableSpots(s: GameState, viewerId: string) {
  if (s.phase !== 'action' || s.players[s.turn]?.id !== viewerId) return { settlements: [], roads: [], cities: [] };
  const rich = { ...s, players: s.players.map(p => p.id !== viewerId ? p
    : { ...p, hand: Object.fromEntries(cardTypesFor(s.expansions).map(({ id }) => [id, AFFORD_ANY])) }) };
  return { settlements: legalSettlementVertices(rich, viewerId), roads: legalRoadEdges(rich, viewerId), cities: legalCityVertices(rich, viewerId) };
}

export function playerView(s: GameState, viewerId: string) {
  const hooks = hooksFor(s);
  const shared = Object.fromEntries(PUBLIC_STATE_FIELDS.map(key => [key, s[key]])) as Pick<GameState, typeof PUBLIC_STATE_FIELDS[number]>;
  // A spectator has no seat, so no actions.
  const actions = s.players.some(p => p.id === viewerId) ? legalActions(s, viewerId) : [];
  const rateFor = bankRater(s, s.players.find(p => p.id === viewerId) ?? s.players[0]!);
  const targets = <T extends string>(type: T, key: string) =>
    actions.flatMap(a => a.type === type ? [(a as unknown as Record<string, string>)[key]!] : []);
  return {
    ...copy(shared),
    /** Hide bank cards: each pile shows only whether it has a card (1) or is empty (0). */
    bank: s.settings.hideBank ? Object.fromEntries(Object.entries(s.bank).map(([id, n]) => [id, n > 0 ? 1 : 0])) : { ...s.bank },
    cardTypes: cardTypesFor(s.expansions).map(({ id, kind }) => ({ id, kind })),
    developmentRemaining: s.deck.length,
    /** What the viewer pays the bank for one card of each type. */
    bankRates: Object.fromEntries(bankCards(s).map(id => [id, rateFor(id)])) as Record<string, number>,
    roadLengths: Object.fromEntries(s.players.map(p => [p.id, roadLength(s, p)])),
    moduleState: Object.fromEntries(hooks.modules.map(module => [module.id, module.projectState(s, viewerId)])),
    log: s.log.filter(entry => !entry.to || entry.to.includes(viewerId)),
    players: s.players.map(p => p.id === viewerId ? { ...p } : {
      id: p.id, name: p.name, color: p.color, playedKnights: p.playedKnights, roads: p.roads, settlements: p.settlements, cities: p.cities,
      pieces: p.pieces, connected: p.connected,
      victoryPoints: s.phase === 'finished' ? p.victoryPoints : p.victoryPoints - p.development.filter(d => d === 'victoryPoint').length,
      resourceCount: sumHand(p.hand), developmentCount: p.development.length
    }),
    offers: s.offers.map(offer => ({ ...offer, responses: Object.fromEntries(
      Object.entries(offer.responses).map(([playerId, response]) => [playerId,
        playerId === viewerId || offer.from === viewerId ? response : { status: response.status }])
    ) })),
    legal: {
      settlements: targets('placeSettlement', 'vertex'),
      roads: targets('placeRoad', 'edge'),
      cities: targets('upgradeCity', 'vertex'),
      /** Where the viewer could build this action phase with enough cards (cost ignored). */
      buildable: buildableSpots(s, viewerId),
      /** Hexes the robber may move to now; one entry per hex even when several victims are possible. */
      robberHexes: [...new Set(targets('moveRobber', 'hex'))],
      /** Module commands the viewer may send now (ships, pirate, gold, scenario actions). */
      extensions: actions.filter(a => a.type === 'extension')
    }
  };
}
