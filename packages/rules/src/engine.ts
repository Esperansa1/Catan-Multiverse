import { createBoard, MAPS, rng, shuffle } from './board.js';
import { Action, GameState, Hand, Player, RESOURCES, Resource, emptyHand, hasCards, sumHand } from './model.js';
import { COST, DEVELOPMENT_COUNTS, GAME_RULES } from './constants.js';
import { configuredModules } from './extensions.js';

const deckCards = Object.entries(DEVELOPMENT_COUNTS).flatMap(([card, count]) => Array(count).fill(card)) as GameState['deck'];
const fail = (reason: string): never => { throw new Error(reason); };
const active = (s: GameState): Player => s.players[s.turn]!;
const player = (s: GameState, id: string): Player => s.players.find(p => p.id === id) ?? fail('Unknown player');
const isSetup = (s: GameState) => s.phase === 'setupSettlement' || s.phase === 'setupRoad';
const ownsVertex = (p: Player, id: string) => p.settlements.includes(id) || p.cities.includes(id);
const ownerAt = (s: GameState, id: string) => s.players.find(p => ownsVertex(p, id));
const ownedRoad = (s: GameState, id: string) => s.players.find(p => p.roads.includes(id));
const neighbor = (s: GameState, edgeId: string, vertexId: string) => {
  const e = s.board.edges[edgeId]!; return e.a === vertexId ? e.b : e.a;
};
function transfer(from: Hand, to: Hand, cards: Hand): void {
  if (!hasCards(from, cards)) fail('Insufficient cards');
  for (const r of RESOURCES) { from[r] -= cards[r]; to[r] += cards[r]; }
}
function validHand(cards: Hand): void {
  if (!cards || RESOURCES.some(r => !Number.isSafeInteger(cards[r]) || cards[r] < 0)) fail('Invalid cards');
}
function updateScores(s: GameState): void {
  for (const p of s.players) {
    p.victoryPoints = p.settlements.length + p.cities.length * 2 + p.development.filter(d => d === 'victoryPoint').length
      + (s.longestRoad === p.id ? 2 : 0) + (s.largestArmy === p.id ? 2 : 0);
  }
  const winner = active(s);
  if (!isSetup(s) && winner.victoryPoints >= s.targetScore) { s.winner = winner.id; s.phase = 'finished'; s.lastEvent = `${winner.name} wins!`; }
}
export function roadLength(s: GameState, p: Player): number {
  const dfs = (vertexId: string, used: Set<string>): number => {
    if (ownerAt(s, vertexId) && !ownsVertex(p, vertexId)) return 0;
    let longest = 0;
    for (const edgeId of s.board.vertices[vertexId]!.edges) {
      if (!p.roads.includes(edgeId) || used.has(edgeId)) continue;
      used.add(edgeId);
      longest = Math.max(longest, 1 + dfs(neighbor(s, edgeId, vertexId), used));
      used.delete(edgeId);
    }
    return longest;
  };
  return Math.max(0, ...p.roads.flatMap(id => {
    const e = s.board.edges[id]!; return [dfs(e.a, new Set()), dfs(e.b, new Set())];
  }));
}
function updateAwards(s: GameState): void {
  const armyLeader = [...s.players].sort((a, b) => b.playedKnights - a.playedKnights)[0];
  if (armyLeader && armyLeader.playedKnights >= GAME_RULES.largestArmyMinimum) {
    if (!s.largestArmy || armyLeader.playedKnights > player(s, s.largestArmy).playedKnights) s.largestArmy = armyLeader.id;
  }
  const lengths = s.players.map(p => ({ id: p.id, length: roadLength(s, p) })).sort((a, b) => b.length - a.length);
  if ((lengths[0]?.length ?? 0) >= GAME_RULES.longestRoadMinimum) {
    const incumbent = lengths.find(v => v.id === s.longestRoad);
    if (!incumbent || lengths[0]!.length > incumbent.length) {
      s.longestRoad = lengths[0]!.length > (lengths[1]?.length ?? 0) ? lengths[0]!.id : undefined;
    }
  } else s.longestRoad = undefined;
}
function rewardSecondSettlement(s: GameState, p: Player, vertexId: string): void {
  for (const hid of s.board.vertices[vertexId]!.hexes) {
    const terrain = s.board.hexes[hid]!.terrain;
    if (RESOURCES.some(r => r === terrain)) { const r = terrain as Resource; if (s.bank[r] > 0) { s.bank[r]--; p.hand[r]++; } }
  }
}
export function createGame(names: { id: string; name: string; color: string }[], mapId: string, seed: number, expansions: GameState['expansions'] = [], scenarioId = 'base', deckSeed = seed): GameState {
  if (names.length < GAME_RULES.minPlayers || names.length > GAME_RULES.maxPlayers || new Set(names.map(n => n.id)).size !== names.length) fail('Requires 3–4 distinct players');
  const map = MAPS.find(m => m.id === mapId);
  if (!map || !map.supportedPlayers.includes(names.length) || map.expansions.some(id => !expansions.includes(id as GameState['expansions'][number]))) fail('Map unavailable for this game');
  const board = createBoard(mapId, seed);
  const state: GameState = {
    board, players: names.map(n => ({ ...n, hand: emptyHand(), development: [], newDevelopment: [], playedKnights: 0,
      roads: [], settlements: [], cities: [], victoryPoints: 0, connected: true })),
    phase: 'setupSettlement', turn: 0, setupStep: 0, discards: {}, robberVictims: [], bank: Object.fromEntries(RESOURCES.map(r => [r, GAME_RULES.startingBankPerResource])) as Hand,
    deck: shuffle(deckCards, rng(deckSeed)), offers: [], nextOfferId: 1, lastEvent: 'Place your first settlement.',
    mapId, seed, targetScore: GAME_RULES.targetScore, expansions, scenarioId, playedDevelopmentThisTurn: false, freeRoads: 0, afterRobberPhase: 'action', moduleState: {}
  };
  for (const module of configuredModules(expansions, scenarioId)) module.initialize(state);
  return state;
}
export function legalSettlementVertices(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  const setup = s.phase === 'setupSettlement';
  if (!setup && (s.phase !== 'action' || active(s).id !== p.id || p.settlements.length >= GAME_RULES.maxSettlements || !hasCards(p.hand, COST.settlement))) return [];
  if (setup && active(s).id !== p.id) return [];
  return Object.values(s.board.vertices).filter(v => v.hexes.some(id => s.board.hexes[id]!.terrain !== 'sea') && !ownerAt(s, v.id)
    && v.edges.every(eid => !ownerAt(s, neighbor(s, eid, v.id)))
    && (setup || v.edges.some(eid => p.roads.includes(eid)))).map(v => v.id);
}
export function legalRoadEdges(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  const setup = s.phase === 'setupRoad';
  if (!setup && ((s.phase !== 'action' && !(s.phase === 'roll' && s.freeRoads > 0)) || active(s).id !== p.id || p.roads.length >= GAME_RULES.maxRoads || (s.freeRoads === 0 && !hasCards(p.hand, COST.road)))) return [];
  if (setup && active(s).id !== p.id) return [];
  return Object.values(s.board.edges).filter(e => e.hexes.some(id => s.board.hexes[id]!.terrain !== 'sea') && !ownedRoad(s, e.id) && (setup
    ? e.a === s.setupVertex || e.b === s.setupVertex
    : [e.a, e.b].some(v => ownsVertex(p, v) || (!ownerAt(s, v) && s.board.vertices[v]!.edges.some(id => p.roads.includes(id)))))).map(e => e.id);
}
export function legalCityVertices(s: GameState, playerId: string): string[] {
  const p = player(s, playerId);
  return s.phase === 'action' && active(s).id === p.id && p.cities.length < GAME_RULES.maxCities && hasCards(p.hand, COST.city) ? [...p.settlements] : [];
}
function production(s: GameState, value: number): void {
  for (const r of RESOURCES) {
    const awards = s.players.map(p => ({ p, amount: Object.values(s.board.hexes).filter(h => h.number === value && h.terrain === r && h.id !== s.board.robber)
      .reduce((n, h) => n + h.vertices.reduce((a, v) => a + (p.cities.includes(v) ? 2 : p.settlements.includes(v) ? 1 : 0), 0), 0) }));
    const total = awards.reduce((a, b) => a + b.amount, 0);
    if (total > s.bank[r] && awards.filter(a => a.amount > 0).length > 1) continue;
    for (const { p, amount } of awards) { const n = Math.min(amount, s.bank[r]); p.hand[r] += n; s.bank[r] -= n; }
  }
}
function robberVictims(s: GameState, hex: string, actor: string): string[] {
  return s.players.filter(p => p.id !== actor && sumHand(p.hand) > 0 && s.board.hexes[hex]!.vertices.some(v => ownsVertex(p, v))).map(p => p.id);
}
export function applyAction(s: GameState, actorId: string, action: Action): GameState {
  s = structuredClone(s);
  if (s.phase === 'finished') fail('Game is over');
  const p = player(s, actorId);
  const current = active(s);
  const onTurn = p.id === current.id;
  const modules = configuredModules(s.expansions, s.scenarioId);
  for (const module of modules) module.beforeAction(s, actorId, action);
  switch (action.type) {
    case 'extension': {
      if (!s.expansions.includes(action.module)) fail('Expansion not enabled');
      modules.find(module => module.id === action.module)!.applyExtensionAction(s, actorId, action.command, action.payload);
      break;
    }
    case 'placeSettlement': {
      if (!legalSettlementVertices(s, actorId).includes(action.vertex)) fail('Illegal settlement location');
      if (s.phase === 'action') transfer(p.hand, s.bank, COST.settlement);
      p.settlements.push(action.vertex);
      if (s.phase === 'setupSettlement') {
        if (s.setupStep >= s.players.length) rewardSecondSettlement(s, p, action.vertex);
        s.setupVertex = action.vertex; s.phase = 'setupRoad';
      }
      s.lastEvent = `${p.name} placed a settlement.`; break;
    }
    case 'placeRoad': {
      if (!legalRoadEdges(s, actorId).includes(action.edge)) fail('Illegal road location');
      if (s.phase === 'action' || s.phase === 'roll') { if (s.freeRoads > 0) s.freeRoads--; else transfer(p.hand, s.bank, COST.road); }
      p.roads.push(action.edge);
      if (s.phase === 'setupRoad') {
        s.setupStep++;
        if (s.setupStep === s.players.length * 2) { s.turn = 0; s.phase = 'roll'; s.lastEvent = 'Setup complete. Roll the dice.'; }
        else { s.turn = s.setupStep < s.players.length ? s.setupStep : 2 * s.players.length - 1 - s.setupStep; s.phase = 'setupSettlement'; }
      } else s.lastEvent = `${p.name} built a road.`;
      break;
    }
    case 'upgradeCity': {
      if (!legalCityVertices(s, actorId).includes(action.vertex)) fail('Illegal city location');
      transfer(p.hand, s.bank, COST.city); p.settlements.splice(p.settlements.indexOf(action.vertex), 1); p.cities.push(action.vertex);
      s.lastEvent = `${p.name} upgraded a city.`; break;
    }
    case 'roll': {
      if (!onTurn || s.phase !== 'roll') fail('Not your roll');
      const [a, b] = action.dice;
      if (![a, b].every(n => Number.isInteger(n) && n >= 1 && n <= GAME_RULES.diceSides)) fail('Invalid dice');
      s.dice = [a, b]; s.offers = [];
      if (a + b === GAME_RULES.robberRoll) {
        s.discards = Object.fromEntries(s.players.filter(x => sumHand(x.hand) > GAME_RULES.discardThreshold).map(x => [x.id, Math.floor(sumHand(x.hand) / 2)]));
        s.afterRobberPhase = 'action';
        s.phase = Object.keys(s.discards).length ? 'discard' : 'robber';
      } else { production(s, a + b); s.phase = 'action'; }
      s.lastEvent = `${p.name} rolled ${a + b}.`; break;
    }
    case 'discard': {
      if (s.phase !== 'discard' || !s.discards[p.id]) fail('No discard required');
      validHand(action.cards);
      if (sumHand(action.cards) !== s.discards[p.id]) fail('Wrong number of cards');
      transfer(p.hand, s.bank, action.cards); delete s.discards[p.id];
      if (!Object.keys(s.discards).length) s.phase = 'robber';
      s.lastEvent = `${p.name} discarded cards.`; break;
    }
    case 'moveRobber': {
      if (!onTurn || s.phase !== 'robber' || !s.board.hexes[action.hex] || action.hex === s.board.robber) fail('Illegal robber move');
      const victims = robberVictims(s, action.hex, actorId);
      if (victims.length && (!action.victim || !victims.includes(action.victim))) fail('Choose an adjacent player');
      if (!victims.length && action.victim) fail('No player to rob');
      s.board.robber = action.hex;
      if (action.victim) {
        const target = player(s, action.victim);
        const stolen = action.stolen;
        if (!stolen || target.hand[stolen] < 1) throw new Error('Invalid stolen card');
        target.hand[stolen]--; p.hand[stolen]++;
      }
      s.phase = s.afterRobberPhase; s.robberVictims = []; s.lastEvent = `${p.name} moved the robber.`; break;
    }
    case 'bankTrade': {
      if (!onTurn || s.phase !== 'action' || action.give === action.receive || !RESOURCES.includes(action.give) || !RESOURCES.includes(action.receive)) fail('Invalid bank trade');
      const ports = [...p.settlements, ...p.cities].map(v => s.board.vertices[v]?.port);
      const rate = ports.includes(action.give) ? GAME_RULES.resourcePortRate : ports.includes('any') ? GAME_RULES.genericPortRate : GAME_RULES.defaultTradeRate;
      if (action.rate !== rate || p.hand[action.give] < rate || s.bank[action.receive] < 1) fail('Bank trade unavailable');
      p.hand[action.give] -= rate; s.bank[action.give] += rate; s.bank[action.receive]--; p.hand[action.receive]++;
      s.lastEvent = `${p.name} traded with the bank.`; break;
    }
    case 'offerTrade': {
      if (s.phase !== 'action' || !onTurn) fail('Trade unavailable');
      validHand(action.give); validHand(action.receive);
      if (!sumHand(action.give) || (action.receiveAny ? sumHand(action.receive) !== 0 : !sumHand(action.receive)) || !hasCards(p.hand, action.give)) fail('Invalid trade offer');
      s.offers = [{ id: s.nextOfferId++, from: actorId, give: { ...action.give },
        receive: { ...action.receive }, receiveAny: action.receiveAny === true, responses: {} }];
      s.lastEvent = `${p.name} offered a trade.`; break;
    }
    case 'respondTrade': {
      if (s.phase !== 'action') fail('Trade unavailable');
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from === actorId) throw new Error('Offer unavailable');
      if (action.accept) {
        const payment = offer.receiveAny
          ? RESOURCES.includes(action.resource as Resource) && action.resource
            ? { ...emptyHand(), [action.resource]: 1 } : fail('Choose a resource to exchange')
          : offer.receive;
        if (!hasCards(p.hand, payment)) fail('Trade cards changed');
        offer.responses[actorId] = { status: 'accepted', resource: offer.receiveAny ? action.resource : undefined };
      } else offer.responses[actorId] = { status: 'rejected' };
      s.lastEvent = `${p.name} ${action.accept ? 'accepted' : 'rejected'} a trade offer.`; break;
    }
    case 'acceptTrade': {
      if (s.phase !== 'action' || !onTurn) fail('Trade unavailable');
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from !== actorId || offer.responses[action.partnerId]?.status !== 'accepted') throw new Error('Offer unavailable');
      const partner = player(s, action.partnerId);
      const chosenResource = offer.responses[action.partnerId]?.resource;
      const payment = offer.receiveAny
        ? chosenResource && RESOURCES.includes(chosenResource)
          ? { ...emptyHand(), [chosenResource]: 1 } : fail('Choose a resource to exchange')
        : offer.receive;
      if (!hasCards(p.hand, offer.give) || !hasCards(partner.hand, payment)) fail('Trade cards changed');
      transfer(p.hand, partner.hand, offer.give); transfer(partner.hand, p.hand, payment);
      s.offers = []; s.lastEvent = `${p.name} traded with ${partner.name}.`; break;
    }
    case 'cancelTrade': {
      const offer = s.offers.find(o => o.id === action.offerId);
      if (!offer || offer.from !== actorId) fail('Offer unavailable');
      s.offers = s.offers.filter(o => o.id !== action.offerId);
      s.lastEvent = `${p.name} cancelled a trade offer.`; break;
    }
    case 'buyDevelopment': {
      if (!onTurn || s.phase !== 'action' || !s.deck.length || action.card !== s.deck[0]) fail('Cannot buy development card');
      transfer(p.hand, s.bank, COST.development);
      p.development.push(s.deck.shift()!); p.newDevelopment.push(action.card);
      s.lastEvent = `${p.name} bought a development card.`; break;
    }
    case 'playDevelopment': {
      if (!onTurn || !['roll','action'].includes(s.phase) || s.playedDevelopmentThisTurn || action.card === 'victoryPoint'
        || p.development.filter(d => d === action.card).length <= p.newDevelopment.filter(d => d === action.card).length) fail('Cannot play development card');
      p.development.splice(p.development.indexOf(action.card), 1); s.playedDevelopmentThisTurn = true;
      if (action.card === 'knight') { p.playedKnights++; s.afterRobberPhase = s.phase as 'roll' | 'action'; s.phase = 'robber'; }
      if (action.card === 'roadBuilding') s.freeRoads = Math.min(GAME_RULES.freeRoadsCard, GAME_RULES.maxRoads - p.roads.length);
      if (action.card === 'yearPlenty') {
        if (!action.resources || action.resources.some(r => !RESOURCES.includes(r))) throw new Error('Choose two resources');
        for (const r of action.resources) { if (s.bank[r] < 1) fail('Bank lacks resource'); s.bank[r]--; p.hand[r]++; }
      }
      if (action.card === 'monopoly') {
        if (!action.resource || !RESOURCES.includes(action.resource)) throw new Error('Choose a resource');
        for (const other of s.players) if (other.id !== p.id) { p.hand[action.resource] += other.hand[action.resource]; other.hand[action.resource] = 0; }
      }
      s.lastEvent = `${p.name} played a ${action.card} card.`; break;
    }
    case 'endTurn': {
      if (!onTurn || s.phase !== 'action') fail('Cannot end turn');
      s.turn = (s.turn + 1) % s.players.length; s.phase = 'roll'; s.dice = undefined; s.offers = [];
      s.playedDevelopmentThisTurn = false; s.freeRoads = 0; active(s).newDevelopment = [];
      s.lastEvent = `${active(s).name}'s turn.`; break;
    }
    default: fail('Unknown action');
  }
  for (const module of modules) module.afterAction(s, actorId, action);
  updateAwards(s); updateScores(s);
  return s;
}
