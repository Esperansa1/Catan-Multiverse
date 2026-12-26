import { createBoard, MAPS } from './board.js';
import { rng, seededRandom, shuffle, type Random } from './random.js';
import { Action, GameState, Player, TimerSettings } from './model.js';
import { amount, cardTypesFor, emptyHand, handCards, hasCards, isCardId, isResource, startingBank, sumHand, type CardId, type Hand } from './cards.js';
import { DEVELOPMENT_COUNTS, DEVELOPMENT_LABELS, EXTENDED_DEVELOPMENT_COUNTS, GAME_RULES } from './constants.js';
import { hooksFor } from './base.js';
import { DEFAULT_SETTINGS, type LobbySettings } from './validate.js';
import { active, cloneState, fail, isLand, isSetup, log, neighbor, ownerAt, pieceOwnerAt, player } from './util.js';

const deckFor = (counts: typeof DEVELOPMENT_COUNTS) => Object.entries(counts).flatMap(([card, count]) => Array(count).fill(card)) as GameState['deck'];
/** Keeps module stacks independent of the development deck shuffle that uses the same deck seed. */
const INITIALIZE_SALT = 0x5eed;
const NO_TIMERS: TimerSettings = { turnMs: 0, decisionMs: 0 };
const ownedRoad = (s: GameState, id: string) => s.players.find(p => p.roads.includes(id));
const edgeTaken = (s: GameState, id: string) => Boolean(ownedRoad(s, id)) || hooksFor(s).edgeOccupied(s, id);

function transfer(from: Hand, to: Hand, cards: Hand): void {
  if (!hasCards(from, cards)) fail('Insufficient cards');
  for (const [id, n] of Object.entries(cards)) { from[id] = amount(from, id) - n; to[id] = amount(to, id) + n; }
}
/** Public log text for cards a player gained, e.g. "1 brick, 2 grain"; empty when nothing was gained. */
const gainedText = (before: Hand, after: Hand) => Object.keys(after).filter(id => amount(after, id) > amount(before, id))
  .map(id => `${amount(after, id) - amount(before, id)} ${id}`).join(', ');
function validHand(s: GameState, cards: Hand): void {
  if (!cards || typeof cards !== 'object' || Object.entries(cards).some(([id, n]) => !isCardId(id) || !Number.isSafeInteger(n) || n < 0)) fail('Invalid cards');
  if (Object.keys(cards).some(id => !cardTypesFor(s.expansions).some(type => type.id === id))) fail('Invalid cards');
}
function updateScores(s: GameState): void {
  const hooks = hooksFor(s);
  for (const p of s.players) p.victoryPoints = hooks.points(s, p);
  const current = active(s);
  if (!isSetup(s) && s.phase !== 'finished' && (hooks.winCheck(s, current) ?? current.victoryPoints >= s.targetScore)) { s.winner = current.id; s.phase = 'finished'; log(s, `${current.name} wins!`); }
}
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
const ROAD_LENGTH_CACHE_SIZE = 10_000;
const ROAD_LENGTHS = new Map<string, number>();
function updateAwards(s: GameState): void {
  const { longestRoad, largestArmy } = hooksFor(s).awards(s);
  if (!largestArmy) s.largestArmy = undefined;
  if (!longestRoad) s.longestRoad = undefined;
  const armyLeader = [...s.players].sort((a, b) => b.playedKnights - a.playedKnights)[0];
  if (largestArmy && armyLeader && armyLeader.playedKnights >= GAME_RULES.largestArmyMinimum) {
    if (!s.largestArmy || armyLeader.playedKnights > player(s, s.largestArmy).playedKnights) s.largestArmy = armyLeader.id;
  }
  if (!longestRoad) return;
  const lengths = s.players.map(p => ({ id: p.id, length: roadLength(s, p) })).sort((a, b) => b.length - a.length);
  if ((lengths[0]?.length ?? 0) >= GAME_RULES.longestRoadMinimum) {
    const incumbent = lengths.find(v => v.id === s.longestRoad);
    if (!incumbent || lengths[0]!.length > incumbent.length) {
      s.longestRoad = lengths[0]!.length > (lengths[1]?.length ?? 0) ? lengths[0]!.id : undefined;
    }
  } else s.longestRoad = undefined;
}
const producedCard = (s: GameState, terrain: string): CardId | undefined => cardTypesFor(s.expansions).find(t => t.terrain === terrain)?.id;
function rewardSecondSettlement(s: GameState, p: Player, vertexId: string): void {
  for (const hid of s.board.vertices[vertexId]!.hexes) {
    const card = producedCard(s, s.board.hexes[hid]!.terrain);
    if (card && amount(s.bank, card) > 0) { s.bank[card] = amount(s.bank, card) - 1; p.hand[card] = amount(p.hand, card) + 1; }
  }
}
export function createGame(names: { id: string; name: string; color: string }[], mapId: string, seed: number,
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
    board, players: names.map(n => ({ ...n, hand: emptyHand(expansions), development: [], newDevelopment: [], playedKnights: 0,
      roads: [], settlements: [], cities: [], pieces: {}, victoryPoints: 0, connected: true })),
    phase: 'setupSettlement', turn: 0, setupStep: 0, pending: [], nextPendingId: 1, robberVictims: [], bank: startingBank(expansions, paired),
    deck: shuffle(deckFor(paired ? EXTENDED_DEVELOPMENT_COUNTS : DEVELOPMENT_COUNTS), rng(deckSeed)), offers: [], nextOfferId: 1, lastEvent: '', log: [], nextLogId: 1,
    mapId, seed, targetScore: GAME_RULES.targetScore, expansions, scenarioId, playedDevelopmentThisTurn: false, freeRoads: 0,
    afterRobberPhase: 'action', pairedTurns: paired, timers, moduleState: {},
    settings: { discardLimit: settings.discardLimit ?? DEFAULT_SETTINGS.discardLimit, friendlyRobber: settings.friendlyRobber ?? false,
      balancedDice: settings.balancedDice ?? false, hideBank: settings.hideBank ?? false }
  };
  log(state, 'Place your first settlement.');
  state.turn = hooks.setupOrder(state)[0] ?? 0;
  for (const module of hooks.modules) module.initialize(state, seededRandom(deckSeed ^ INITIALIZE_SALT));
  state.targetScore = settings.targetScore ?? hooks.targetScore(state);
  return state;
}
export function legalSettlementVertices(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  const setup = s.phase === 'setupSettlement';
  if (!setup && (s.phase !== 'action' || active(s).id !== p.id || hooksFor(s).settlementPieces(s, p) >= GAME_RULES.maxSettlements || !hasCards(p.hand, hooksFor(s).cost(s, p, 'settlement')))) return [];
  if (setup && active(s).id !== p.id) return [];
  const hooks = hooksFor(s);
  const reached = new Set([...p.roads, ...hooks.routeEdges(s, p)].flatMap(id => [s.board.edges[id]!.a, s.board.edges[id]!.b]));
  // The cheap test that rules out most corners comes first.
  return Object.values(s.board.vertices).filter(v => (setup || reached.has(v.id)) && v.hexes.some(id => isLand(s.board.hexes[id]!.terrain)) && !pieceOwnerAt(s, v.id)
    && v.edges.every(eid => !ownerAt(s, neighbor(s, eid, v.id)))
    && hooks.vertexAllowed(s, v.id, playerId)).map(v => v.id);
}
/** Free roads a Road Building card grants: the card's count, capped by the roads left in the supply. */
export const roadBuildingRoads = (p: Player): number => Math.min(GAME_RULES.freeRoadsCard, GAME_RULES.maxRoads - p.roads.length);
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
    && e.hexes.some(id => isLand(s.board.hexes[id]!.terrain)) && !edgeTaken(s, e.id) && hooks.roadAllowed(s, e.id, playerId)).map(e => e.id);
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
function production(s: GameState, total: number): void {
  const hooks = hooksFor(s);
  const hexes = Object.values(s.board.hexes).filter(h => h.number === total && h.id !== s.board.robber && hooks.hexProduces(s, h.id));
  const wants = new Map<CardId, Map<string, number>>();
  const add = (card: CardId, id: string, n: number) => { const m = wants.get(card) ?? new Map<string, number>(); m.set(id, (m.get(id) ?? 0) + n); wants.set(card, m); };
  for (const h of hexes) {
    const card = producedCard(s, h.terrain); if (!card) continue;
    for (const p of s.players) for (const v of h.vertices) {
      if (p.settlements.includes(v)) add(card, p.id, 1);
      if (p.cities.includes(v)) for (const c of hooks.cityYield(s, h.terrain) ?? [card, card]) add(c, p.id, 1);
    }
  }
  for (const [card, byPlayer] of wants) {
    const sum = [...byPlayer.values()].reduce((a, b) => a + b, 0);
    if (sum > amount(s.bank, card) && byPlayer.size > 1) continue;
    for (const [id, want] of byPlayer) { const p = player(s, id); const n = Math.min(want, amount(s.bank, card)); p.hand[card] = amount(p.hand, card) + n; s.bank[card] = amount(s.bank, card) - n; }
  }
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
const tradeable = (s: GameState, id: CardId) => bankCards(s).includes(id);

export function applyAction(s: GameState, actorId: string, action: Action, random?: Random): GameState {
  s = cloneState(s);
  if (s.phase === 'finished') fail('Game is over');
  const p = player(s, actorId);
  const onTurn = p.id === active(s).id;
  const hooks = hooksFor(s);
  for (const module of hooks.modules) module.beforeAction(s, actorId, action, random);
  switch (action.type) {
    case 'extension': {
      if (!s.expansions.includes(action.module)) fail('Expansion not enabled');
      hooks.modules.find(module => module.id === action.module)!.applyExtensionAction(s, actorId, action.command, action.payload, random);
      break;
    }
    case 'placeSettlement': {
      if (!legalSettlementVertices(s, actorId).includes(action.vertex)) fail('Illegal settlement location');
      if (s.phase === 'action') transfer(p.hand, s.bank, hooks.cost(s, p, 'settlement'));
      p.settlements.push(action.vertex);
      const handBefore = { ...p.hand };
      if (s.phase === 'setupSettlement') {
        if (s.setupStep >= hooks.setupOrder(s).length - s.players.length) rewardSecondSettlement(s, p, action.vertex);
        s.setupVertex = action.vertex; s.phase = 'setupRoad';
      }
      log(s, `${p.name} placed a settlement.`);
      const starting = gainedText(handBefore, p.hand);
      if (starting) log(s, `${p.name} received starting resources: ${starting}.`);
      break;
    }
    case 'placeRoad': {
      if (!legalRoadEdges(s, actorId).includes(action.edge)) fail('Illegal road location');
      if (s.phase === 'action' || s.phase === 'roll') { if (s.freeRoads > 0) s.freeRoads--; else transfer(p.hand, s.bank, hooks.cost(s, p, 'road')); }
      p.roads.push(action.edge);
      if (s.phase === 'setupRoad') finishSetupPiece(s);
      else log(s, `${p.name} built a road.`);
      break;
    }
    case 'upgradeCity': {
      if (!legalCityVertices(s, actorId).includes(action.vertex)) fail('Illegal city location');
      transfer(p.hand, s.bank, hooks.cost(s, p, 'city')); p.settlements.splice(p.settlements.indexOf(action.vertex), 1); p.cities.push(action.vertex);
      log(s, `${p.name} upgraded a city.`); break;
    }
    case 'roll': {
      if (!onTurn || s.phase !== 'roll') fail('Not your roll');
      let dice: number[];
      if (random) dice = hooks.rollDice(s, random);
      else {
        dice = action.dice ?? fail('Invalid dice');
        if (!Array.isArray(dice) || dice.length < GAME_RULES.baseDiceCount || dice.length > GAME_RULES.baseDiceCount + 1 || !dice.every(n => Number.isInteger(n) && n >= 1 && n <= GAME_RULES.diceSides)) fail('Invalid dice');
      }
      s.dice = dice; s.offers = [];
      hooks.afterRoll(s, dice, random);
      const total = hooks.rollTotal(s, dice);
      const handsBefore = s.players.map(x => ({ ...x.hand }));
      if (total === GAME_RULES.robberRoll) {
        for (const x of s.players) if (sumHand(x.hand) > hooks.discardThreshold(s, x))
          s.pending.push({ id: s.nextPendingId++, kind: 'discard', player: x.id, count: Math.floor(sumHand(x.hand) / 2) });
        s.afterRobberPhase = 'action';
        s.phase = s.pending.some(d => d.kind === 'discard') ? 'discard' : hooks.robberActive(s) ? 'robber' : 'action';
      } else { production(s, total); hooks.afterProduction(s, total); s.phase = 'action'; }
      log(s, `${p.name} rolled ${total}.`);
      s.players.forEach((x, i) => { const got = gainedText(handsBefore[i]!, x.hand); if (got) log(s, `${x.name} got ${got}.`); });
      break;
    }
    case 'discard': {
      const owed = s.pending.find(d => d.kind === 'discard' && d.player === p.id);
      if (s.phase !== 'discard' || !owed) fail('No discard required');
      validHand(s, action.cards);
      if (sumHand(action.cards) !== owed!.count) fail('Wrong number of cards');
      transfer(p.hand, s.bank, action.cards); s.pending = s.pending.filter(d => d !== owed && d.id !== owed!.id);
      if (!s.pending.some(d => d.kind === 'discard')) s.phase = hooks.robberActive(s) ? 'robber' : s.afterRobberPhase;
      log(s, `${p.name} discarded cards.`); break;
    }
    case 'moveRobber': {
      const hex = s.board.hexes[action.hex];
      if (!onTurn || s.phase !== 'robber' || !hex || !isLand(hex.terrain) || action.hex === s.board.robber || !hooks.robberHexAllowed(s, action.hex)) fail('Illegal robber move');
      const victims = hooks.robberTargets(s, action.hex, actorId);
      if (victims.length && (!action.victim || !victims.includes(action.victim))) fail('Choose an adjacent player');
      if (!victims.length && action.victim) fail('No player to rob');
      s.board.robber = action.hex;
      log(s, `${p.name} moved the robber.`);
      if (action.victim) {
        const target = player(s, action.victim);
        const stolen = random ? handCards(target.hand)[random.int(sumHand(target.hand))] : action.stolen;
        if (!stolen || amount(target.hand, stolen) < 1) fail('Invalid stolen card');
        target.hand[stolen!] = amount(target.hand, stolen!) - 1; p.hand[stolen!] = amount(p.hand, stolen!) + 1;
        log(s, `${p.name} stole a card from ${target.name}.`);
        log(s, `${p.name} took 1 ${stolen} from ${target.name}.`, [p.id, target.id]);
      }
      s.phase = s.afterRobberPhase; s.robberVictims = []; break;
    }
    case 'bankTrade': {
      if (!onTurn || s.phase !== 'action' || action.give === action.receive || !tradeable(s, action.give) || !tradeable(s, action.receive)) fail('Invalid bank trade');
      const rate = bankRate(s, p, action.give);
      if (action.rate !== rate || amount(p.hand, action.give) < rate || amount(s.bank, action.receive) < 1) fail('Bank trade unavailable');
      p.hand[action.give] = amount(p.hand, action.give) - rate; s.bank[action.give] = amount(s.bank, action.give) + rate;
      s.bank[action.receive] = amount(s.bank, action.receive) - 1; p.hand[action.receive] = amount(p.hand, action.receive) + 1;
      log(s, `${p.name} traded with the bank.`); break;
    }
    case 'offerTrade': {
      if (s.phase !== 'action' || !onTurn || !hooks.canTradeWithPlayers(s)) fail('Trade unavailable');
      validHand(s, action.give); validHand(s, action.receive);
      if (!sumHand(action.give) || (action.receiveAny ? sumHand(action.receive) !== 0 : !sumHand(action.receive)) || !hasCards(p.hand, action.give)) fail('Invalid trade offer');
      s.offers = [{ id: s.nextOfferId++, from: actorId, give: { ...action.give },
        receive: { ...action.receive }, receiveAny: action.receiveAny === true, responses: {} }];
      log(s, `${p.name} offered a trade.`); break;
    }
    case 'respondTrade': {
      if (s.phase !== 'action') fail('Trade unavailable');
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from === actorId) throw new Error('Offer unavailable');
      if (action.accept) {
        const payment = offer.receiveAny
          ? isCardId(action.resource) && action.resource ? { [action.resource]: 1 } : fail('Choose a resource to exchange')
          : offer.receive;
        if (!hasCards(p.hand, payment)) fail('Trade cards changed');
        offer.responses[actorId] = { status: 'accepted', resource: offer.receiveAny ? action.resource : undefined };
      } else offer.responses[actorId] = { status: 'rejected' };
      log(s, `${p.name} ${action.accept ? 'accepted' : 'rejected'} a trade offer.`); break;
    }
    case 'acceptTrade': {
      if (s.phase !== 'action' || !onTurn) fail('Trade unavailable');
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from !== actorId || offer.responses[action.partnerId]?.status !== 'accepted') throw new Error('Offer unavailable');
      const partner = player(s, action.partnerId);
      const chosenResource = offer.responses[action.partnerId]?.resource;
      const payment: Hand = offer.receiveAny
        ? chosenResource && isCardId(chosenResource) ? { [chosenResource]: 1 } : fail('Choose a resource to exchange')
        : offer.receive;
      if (!hasCards(p.hand, offer.give) || !hasCards(partner.hand, payment)) fail('Trade cards changed');
      transfer(p.hand, partner.hand, offer.give); transfer(partner.hand, p.hand, payment);
      s.offers = []; log(s, `${p.name} traded with ${partner.name}.`); break;
    }
    case 'cancelTrade': {
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from !== actorId) fail('Offer unavailable');
      s.offers = s.offers.filter(o => o.id !== action.offerId);
      log(s, `${p.name} cancelled a trade offer.`); break;
    }
    case 'buyDevelopment': {
      if (!onTurn || s.phase !== 'action' || !s.deck.length || (!random && action.card !== undefined && action.card !== s.deck[0])) fail('Cannot buy development card');
      transfer(p.hand, s.bank, hooks.cost(s, p, 'development'));
      const drawn = s.deck.shift()!;
      p.development.push(drawn); p.newDevelopment.push(drawn);
      log(s, `${p.name} bought a development card.`);
      log(s, `You drew a ${DEVELOPMENT_LABELS[drawn]} card.`, [p.id]); break;
    }
    case 'playDevelopment': {
      if (!onTurn || !['roll','action'].includes(s.phase) || s.playedDevelopmentThisTurn || action.card === 'victoryPoint'
        || p.development.filter(d => d === action.card).length <= p.newDevelopment.filter(d => d === action.card).length
        || !hooks.developmentPlayable(s, p, action.card)) fail('Cannot play development card');
      if (action.card === 'yearPlenty' && (!action.resources || action.resources.length !== 2 || action.resources.some(r => !isResource(r)))) fail('Choose two resources');
      if (action.card === 'monopoly' && !isResource(action.resource)) fail('Choose a resource');
      p.development.splice(p.development.indexOf(action.card), 1); s.playedDevelopmentThisTurn = true;
      if (action.card === 'knight') { p.playedKnights++; if (!hooks.onKnight(s, p.id)) { s.afterRobberPhase = s.phase as 'roll' | 'action'; s.phase = 'robber'; } }
      if (action.card === 'roadBuilding') s.freeRoads = roadBuildingRoads(p);
      if (action.card === 'yearPlenty') {
        for (const r of action.resources!) { if (amount(s.bank, r) < 1) fail('Bank lacks resource'); s.bank[r] = amount(s.bank, r) - 1; p.hand[r] = amount(p.hand, r) + 1; }
      }
      if (action.card === 'monopoly') {
        const r = action.resource!;
        for (const other of s.players) if (other.id !== p.id) { p.hand[r] = amount(p.hand, r) + amount(other.hand, r); other.hand[r] = 0; }
      }
      log(s, `${p.name} played a ${DEVELOPMENT_LABELS[action.card]} card.`); break;
    }
    case 'endTurn': {
      if (!onTurn || s.phase !== 'action' || !hooks.canEndTurn(s)) fail('Cannot end turn');
      const next = hooks.nextTurn(s) ?? { turn: (s.turn + 1) % s.players.length, phase: 'roll' };
      s.turn = next.turn; s.phase = next.phase; s.partnerOf = next.partnerOf; s.offers = [];
      if (next.phase === 'roll') s.dice = undefined;
      s.playedDevelopmentThisTurn = false; s.freeRoads = 0; active(s).newDevelopment = [];
      log(s, `${active(s).name}'s turn.`); break;
    }
    default: fail('Unknown action');
  }
  for (const module of hooks.modules) module.afterAction(s, actorId, action, random);
  updateAwards(s); updateScores(s);
  return s;
}
