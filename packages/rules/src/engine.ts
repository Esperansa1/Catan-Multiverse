import { createBoard, MAPS } from './board.js';
import { rng, seededRandom, shuffle } from './random.js';
import type { GameState, Player, TimerSettings } from './model.js';
import { cardTypesFor, emptyHand, hasCards, startingBank, type CardId } from './cards.js';
import { DEVELOPMENT_COUNTS, EXTENDED_DEVELOPMENT_COUNTS, GAME_RULES, NO_TIMERS, type PlayerSkins } from './constants.js';
import { hooksFor } from './base.js';
import { CLASSIC_SKINS, DEFAULT_SETTINGS, type LobbySettings } from './validate.js';
import { active, fail, isLand, isLandEdge, log, neighbor, ownerAt, pieceOwnerAt, player } from './util.js';

const deckFor = (counts: typeof DEVELOPMENT_COUNTS) => Object.entries(counts).flatMap(([card, count]) => Array(count).fill(card)) as GameState['deck'];
/** Keeps module stacks independent of the development deck shuffle that uses the same deck seed. */
const INITIALIZE_SALT = 0x5eed;
const edgeTaken = (s: GameState, id: string) => s.players.some(p => p.roads.includes(id)) || hooksFor(s).edgeOccupied(s, id);

const ROAD_LENGTH_CACHE_SIZE = 10_000;
const ROAD_LENGTHS = new Map<string, number>();

/**
 * Longest connected route for a player: roads plus module routes such as ships. A road and a
 * ship join only at one of the player's own buildings; a ship joins another ship anywhere.
 */
export function roadLength(s: GameState, p: Player): number {
  const hooks = hooksFor(s);
  const roads = new Set([...p.roads, ...hooks.roadLikeEdges(s, p)]), routes = new Set(hooks.routeEdges(s, p));
  const kindOf = (id: string) => roads.has(id) ? 'road' : routes.has(id) ? 'route' : undefined;
  // Corner lookups once per call: the search below visits corners many times.
  const pieceAt = (q: Player) => [...q.settlements, ...q.cities, ...(q.pieces.knights ?? [])];
  const own = new Set(pieceAt(p)), blocked = new Set(s.players.flatMap(q => q === p ? [] : pieceAt(q)).filter(v => !own.has(v)));
  const lengths = new Map([...roads, ...routes].map(id => [id, hooks.edgeLength(s, p, id)]));
  // The result depends only on the board layout and these inputs; most actions change none of them.
  const key = [s.mapId, s.seed, s.scenarioId, s.players.length, [...roads], [...routes], [...lengths.values()], [...own], [...blocked]].join('|');
  const known = ROAD_LENGTHS.get(key);
  if (known !== undefined) return known;
  const dfs = (vertexId: string, used: Set<string>, arrived: string | undefined): number => {
    if (blocked.has(vertexId)) return 0;
    let longest = 0;
    for (const edgeId of s.board.vertices[vertexId]!.edges) {
      const kind = kindOf(edgeId);
      if (!kind || used.has(edgeId) || (arrived && kind !== arrived && !own.has(vertexId))) continue;
      used.add(edgeId);
      longest = Math.max(longest, lengths.get(edgeId)! + dfs(neighbor(s, edgeId, vertexId), used, kind));
      used.delete(edgeId);
    }
    return longest;
  };
  const result = Math.max(0, ...[...roads, ...routes].flatMap(id => {
    const e = s.board.edges[id]!; return [dfs(e.a, new Set([id]), kindOf(id)), dfs(e.b, new Set([id]), kindOf(id))].map(n => n + lengths.get(id)!);
  }));
  if (ROAD_LENGTHS.size >= ROAD_LENGTH_CACHE_SIZE) ROAD_LENGTHS.clear();
  ROAD_LENGTHS.set(key, result);
  return result;
}
/** The card a hex of this terrain pays, if any. */
export const producedCard = (s: GameState, terrain: string): CardId | undefined => cardTypesFor(s.expansions).find(t => t.terrain === terrain)?.id;
export function createGame(names: { id: string; name: string; skins?: PlayerSkins }[], mapId: string, seed: number,
  expansions: GameState['expansions'] = [], scenarioId = 'base', deckSeed = seed, timers: TimerSettings = NO_TIMERS,
  settings: Partial<LobbySettings> = {}): GameState {
  const hooks = hooksFor({ expansions, scenarioId });
  if (names.length < GAME_RULES.minPlayers || names.length > GAME_RULES.maxPlayers || new Set(names.map(n => n.id)).size !== names.length) fail('Requires 3–6 distinct players');
  const paired = names.length >= GAME_RULES.pairedFromPlayers;
  const map = MAPS.find(m => m.id === mapId);
  if (!map || !map.supportedPlayers.includes(names.length) || map.expansions.some(id => !expansions.includes(id as GameState['expansions'][number]))
    || (map.scenario && map.scenario !== scenarioId)) fail('Map unavailable for this game');
  const board = createBoard(mapId, seed, names.length);
  const state: GameState = {
    board, players: names.map(n => ({ ...n, skins: { ...CLASSIC_SKINS, ...n.skins }, hand: emptyHand(expansions), development: [], newDevelopment: [], playedKnights: 0,
      roads: [], settlements: [], cities: [], pieces: {}, victoryPoints: 0, connected: true })),
    phase: 'setupSettlement', turn: 0, setupStep: 0, diceCounts: {}, pending: [], nextPendingId: 1, bank: startingBank(expansions, paired),
    deck: shuffle(deckFor(paired ? EXTENDED_DEVELOPMENT_COUNTS : DEVELOPMENT_COUNTS), rng(deckSeed)), offers: [], nextOfferId: 1, lastEvent: '', log: [], nextLogId: 1,
    mapId, seed, targetScore: GAME_RULES.targetScore, expansions, scenarioId, playedDevelopmentThisTurn: false, freeRoads: 0,
    afterRobberPhase: 'action', pairedTurns: paired, timers, moduleState: {},
    settings: { discardLimit: settings.discardLimit ?? DEFAULT_SETTINGS.discardLimit, friendlyRobber: settings.friendlyRobber ?? false,
      balancedDice: settings.balancedDice ?? false, hideBank: settings.hideBank ?? false, skins: { ...DEFAULT_SETTINGS.skins, ...settings.skins } }
  };
  log(state, 'Place your first settlement.');
  state.turn = hooks.setupOrder(state)[0] ?? 0;
  hooks.module?.initialize(state, seededRandom(deckSeed ^ INITIALIZE_SALT));
  state.targetScore = settings.targetScore ?? hooks.targetScore(state);
  return state;
}
export function legalSettlementVertices(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  const setup = s.phase === 'setupSettlement';
  if (!setup && (s.phase !== 'action' || active(s).id !== p.id || hooksFor(s).settlementPieces(s, p) >= GAME_RULES.maxSettlements || !hasCards(p.hand, hooksFor(s).cost(s, p, 'settlement')))) return [];
  if (setup && active(s).id !== p.id) return [];
  const hooks = hooksFor(s);
  const reached = new Set([...p.roads, ...hooks.routeEdges(s, p), ...hooks.roadLikeEdges(s, p)].flatMap(id => [s.board.edges[id]!.a, s.board.edges[id]!.b]));
  // The cheap test that rules out most corners comes first.
  return Object.values(s.board.vertices).filter(v => (setup || reached.has(v.id)) && v.hexes.some(id => isLand(s.board.hexes[id]!.terrain)) && !pieceOwnerAt(s, v.id)
    && v.edges.every(eid => !ownerAt(s, neighbor(s, eid, v.id)))
    && hooks.vertexAllowed(s, v.id, playerId)).map(v => v.id);
}
/** Free roads on top of any the player has not placed yet, as far as the roads in their supply go. */
export function grantFreeRoads(s: GameState, p: Player, count: number): void { s.freeRoads = Math.min(s.freeRoads + count, GAME_RULES.maxRoads - p.roads.length); }
export function legalRoadEdges(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  const setup = s.phase === 'setupRoad';
  if (!setup && ((s.phase !== 'action' && !(s.phase === 'roll' && s.freeRoads > 0)) || active(s).id !== p.id || p.roads.length >= GAME_RULES.maxRoads || (s.freeRoads === 0 && !hasCards(p.hand, hooksFor(s).cost(s, p, 'road'))))) return [];
  if (setup && active(s).id !== p.id) return [];
  const hooks = hooksFor(s);
  // Corners a new road may start from: own pieces, and the open ends of own roads.
  const from = new Set(setup ? [s.setupVertex!] : [...p.settlements, ...p.cities, ...(p.pieces.knights ?? []),
    ...[...p.roads, ...hooks.roadLikeEdges(s, p)].flatMap(id => [s.board.edges[id]!.a, s.board.edges[id]!.b]).filter(v => !pieceOwnerAt(s, v))]);
  return Object.values(s.board.edges).filter(e => (from.has(e.a) || from.has(e.b))
    && isLandEdge(s, e.id) && !edgeTaken(s, e.id) && hooks.roadAllowed(s, e.id, playerId)).map(e => e.id);
}
export function legalCityVertices(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  return s.phase === 'action' && active(s).id === p.id && p.cities.length < GAME_RULES.maxCities && hasCards(p.hand, hooksFor(s).cost(s, p, 'city')) ? [...p.settlements] : [];
}
/** The road or ship after a starting settlement is down: move on to the next placement or start play. */
export function finishSetupPiece(s: GameState): void {
  const order = hooksFor(s).setupOrder(s);
  s.setupStep++;
  if (s.setupStep >= order.length) { s.turn = 0; s.phase = 'roll'; log(s, 'Setup complete. Roll the dice.'); }
  else { s.turn = order[s.setupStep]!; s.phase = 'setupSettlement'; log(s, `${active(s).name} places a settlement.`); }
}
/** Players who must discard after a robber roll, with the number of cards each owes. */
export const pendingDiscards = (s: GameState): Record<string, number> =>
  Object.fromEntries(s.pending.filter(d => d.kind === 'discard').map(d => [d.player, d.count ?? 0]));
/** What the player pays the bank for one card, by card given; finds the player's ports once for many lookups. */
export const bankRater = (s: GameState, p: Player): (give: CardId) => number => {
  const hooks = hooksFor(s);
  const ports = [...p.settlements, ...p.cities].filter(v => hooks.portActive(s, v)).map(v => s.board.vertices[v]?.port);
  return give => {
    const base = ports.includes(give as never) ? GAME_RULES.resourcePortRate : ports.includes('any') ? GAME_RULES.genericPortRate : GAME_RULES.defaultTradeRate;
    return Math.min(base, hooks.bankRate(s, p, give) ?? base);
  };
};
export const bankRate = (s: GameState, p: Player, give: CardId): number => bankRater(s, p)(give);
/** Cards the bank trades: resources and commodities, never tokens. */
export const bankCards = (s: GameState): CardId[] => cardTypesFor(s.expansions).filter(t => t.kind !== 'token').map(t => t.id);
