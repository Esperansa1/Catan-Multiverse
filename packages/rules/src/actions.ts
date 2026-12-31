import { bankRate, bankCards, finishSetupPiece, legalCityVertices, legalRoadEdges, legalSettlementVertices, producedCard, roadBuildingRoads, roadLength } from './engine.js';
import { hooksFor, robberTargets, rollTotal, type Hooks } from './base.js';
import { amount, cardTypesFor, hasCards, isCardId, isResource, sumHand, type CardId, type Hand } from './cards.js';
import { DEVELOPMENT_LABELS, GAME_RULES } from './constants.js';
import { gain, moveCards, pay, randomCard, stealCard, transfer } from './hands.js';
import type { Action, ActionType, GameState, Player } from './model.js';
import { addPending, settlePending } from './pending.js';
import type { Random } from './random.js';
import { active, canTradeWithPlayers, cloneState, fail, isLand, isSetup, log, player } from './util.js';

/** One action being applied: `s` is the working copy the handlers change. */
interface Turn { s: GameState; p: Player; onTurn: boolean; hooks: Hooks; random?: Random }
type ActionOf<T extends ActionType> = Extract<Action, { type: T }>;

/** Apply an action to a copy of the game. An illegal action throws, and the given state never changes. */
export function applyAction(state: GameState, actorId: string, action: Action, random?: Random): GameState {
  const s = cloneState(state);
  if (s.phase === 'finished') fail('Game is over');
  const p = player(s, actorId);
  const hooks = hooksFor(s);
  const turn: Turn = { s, p, onTurn: p.id === active(s).id, hooks, random };
  hooks.module?.beforeAction(s, actorId, action, random);
  switch (action.type) {
    case 'extension': runExtension(turn, action); break;
    case 'placeSettlement': placeSettlement(turn, action); break;
    case 'placeRoad': placeRoad(turn, action); break;
    case 'upgradeCity': upgradeCity(turn, action); break;
    case 'roll': roll(turn, action); break;
    case 'discard': discard(turn, action); break;
    case 'moveRobber': moveRobber(turn, action); break;
    case 'bankTrade': bankTrade(turn, action); break;
    case 'offerTrade': offerTrade(turn, action); break;
    case 'respondTrade': respondTrade(turn, action); break;
    case 'acceptTrade': acceptTrade(turn, action); break;
    case 'cancelTrade': cancelTrade(turn, action); break;
    case 'buyDevelopment': buyDevelopment(turn, action); break;
    case 'playDevelopment': playDevelopment(turn, action); break;
    case 'endTurn': endTurn(turn); break;
    default: fail('Unknown action');
  }
  hooks.module?.afterAction(s, actorId, action, random);
  updateAwards(s); updateScores(s);
  return s;
}

// ---- scores and awards ----------------------------------------------------------------------------

function updateScores(s: GameState): void {
  const hooks = hooksFor(s);
  for (const p of s.players) p.victoryPoints = hooks.points(s, p);
  const current = active(s);
  if (isSetup(s) || s.phase === 'finished' || !(hooks.winCheck(s, current) ?? current.victoryPoints >= s.targetScore)) return;
  s.winner = current.id; s.phase = 'finished'; log(s, `${current.name} wins!`);
}
function updateAwards(s: GameState): void {
  const { longestRoad, largestArmy } = hooksFor(s).awards(s);
  if (largestArmy) updateLargestArmy(s); else s.largestArmy = undefined;
  if (longestRoad) updateLongestRoad(s); else s.longestRoad = undefined;
}
function updateLargestArmy(s: GameState): void {
  const leader = [...s.players].sort((a, b) => b.playedKnights - a.playedKnights)[0]!;
  if (leader.playedKnights < GAME_RULES.largestArmyMinimum) return;
  if (!s.largestArmy || leader.playedKnights > player(s, s.largestArmy).playedKnights) s.largestArmy = leader.id;
}
/** The holder keeps the award on a tie; when a longer road is shared by several players, nobody has it. */
function updateLongestRoad(s: GameState): void {
  const lengths = s.players.map(p => ({ id: p.id, length: roadLength(s, p) })).sort((a, b) => b.length - a.length);
  const [first, second] = [lengths[0]!, lengths[1]];
  if (first.length < GAME_RULES.longestRoadMinimum) { s.longestRoad = undefined; return; }
  const holder = lengths.find(v => v.id === s.longestRoad);
  if (!holder || first.length > holder.length) s.longestRoad = first.length > (second?.length ?? 0) ? first.id : undefined;
}

// ---- cards ----------------------------------------------------------------------------------------

/** Public log text for cards a player gained, e.g. "1 brick, 2 grain"; empty when nothing was gained. */
const gainedText = (before: Hand, after: Hand) => Object.keys(after).filter(id => amount(after, id) > amount(before, id))
  .map(id => `${amount(after, id) - amount(before, id)} ${id}`).join(', ');
function validHand(s: GameState, cards: Hand): void {
  if (!cards || typeof cards !== 'object' || Object.entries(cards).some(([id, n]) => !isCardId(id) || !Number.isSafeInteger(n) || n < 0)) fail('Invalid cards');
  if (Object.keys(cards).some(id => !cardTypesFor(s.expansions).some(type => type.id === id))) fail('Invalid cards');
}
function rewardSecondSettlement(s: GameState, p: Player, vertexId: string): void {
  for (const hexId of s.board.vertices[vertexId]!.hexes) {
    const card = producedCard(s, s.board.hexes[hexId]!.terrain);
    if (card) gain(s, p, card, 1);
  }
}
/** Pays out a roll. When the bank cannot pay everyone a card, nobody gets it, unless only one player is owed. */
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
    for (const [id, want] of byPlayer) gain(s, player(s, id), card, want);
  }
}

// ---- one handler per action -----------------------------------------------------------------------

function runExtension({ s, p, hooks, random }: Turn, action: ActionOf<'extension'>): void {
  if (hooks.module?.id !== action.module) return fail('Expansion not enabled');
  hooks.module.applyExtensionAction(s, p.id, action.command, action.payload, random);
}
function placeSettlement({ s, p, hooks }: Turn, action: ActionOf<'placeSettlement'>): void {
  if (!legalSettlementVertices(s, p.id).includes(action.vertex)) fail('Illegal settlement location');
  if (s.phase === 'action') pay(s, p, hooks.cost(s, p, 'settlement'));
  p.settlements.push(action.vertex);
  const handBefore = { ...p.hand };
  if (s.phase === 'setupSettlement') {
    if (s.setupStep >= hooks.setupOrder(s).length - s.players.length) rewardSecondSettlement(s, p, action.vertex);
    s.setupVertex = action.vertex; s.phase = 'setupRoad';
  }
  log(s, `${p.name} placed a settlement.`);
  const starting = gainedText(handBefore, p.hand);
  if (starting) log(s, `${p.name} received starting resources: ${starting}.`);
}
function placeRoad({ s, p, hooks }: Turn, action: ActionOf<'placeRoad'>): void {
  if (!legalRoadEdges(s, p.id).includes(action.edge)) fail('Illegal road location');
  if (s.phase === 'action' || s.phase === 'roll') { if (s.freeRoads > 0) s.freeRoads--; else pay(s, p, hooks.cost(s, p, 'road')); }
  p.roads.push(action.edge);
  if (s.phase === 'setupRoad') finishSetupPiece(s);
  else log(s, `${p.name} built a road.`);
}
function upgradeCity({ s, p, hooks }: Turn, action: ActionOf<'upgradeCity'>): void {
  if (!legalCityVertices(s, p.id).includes(action.vertex)) fail('Illegal city location');
  pay(s, p, hooks.cost(s, p, 'city'));
  p.settlements.splice(p.settlements.indexOf(action.vertex), 1); p.cities.push(action.vertex);
  log(s, `${p.name} upgraded a city.`);
}

/** Dice given with the action are read only without a random source (tests). */
function givenDice(dice: number[] | undefined): number[] {
  const { baseDiceCount, diceSides } = GAME_RULES;
  if (!Array.isArray(dice) || dice.length < baseDiceCount || dice.length > baseDiceCount + 1 || !dice.every(n => Number.isInteger(n) && n >= 1 && n <= diceSides)) fail('Invalid dice');
  return dice;
}
function roll({ s, p, onTurn, hooks, random }: Turn, action: ActionOf<'roll'>): void {
  if (!onTurn || s.phase !== 'roll') fail('Not your roll');
  const dice = random ? hooks.rollDice(s, random) : givenDice(action.dice);
  s.dice = dice; s.offers = [];
  hooks.afterRoll(s, dice, random);
  const total = rollTotal(dice);
  const handsBefore = s.players.map(x => ({ ...x.hand }));
  if (total === GAME_RULES.robberRoll) {
    for (const x of s.players) {
      const held = sumHand(x.hand);
      if (held > hooks.discardThreshold(s, x)) addPending(s, 'discard', x.id, { count: Math.floor(held / 2) });
    }
    s.afterRobberPhase = 'action';
    s.phase = s.pending.some(d => d.kind === 'discard') ? 'discard' : hooks.robberActive(s) ? 'robber' : 'action';
  } else { production(s, total); hooks.afterProduction(s, total); s.phase = 'action'; }
  s.diceCounts = { ...s.diceCounts, [total]: (s.diceCounts[total] ?? 0) + 1 };
  log(s, `${p.name} rolled ${total}.`);
  s.players.forEach((x, i) => { const got = gainedText(handsBefore[i]!, x.hand); if (got) log(s, `${x.name} got ${got}.`); });
}
function discard({ s, p, hooks }: Turn, action: ActionOf<'discard'>): void {
  const owed = s.pending.find(d => d.kind === 'discard' && d.player === p.id);
  if (s.phase !== 'discard' || !owed) return fail('No discard required');
  validHand(s, action.cards);
  if (sumHand(action.cards) !== owed.count) fail('Wrong number of cards');
  pay(s, p, action.cards); settlePending(s, owed);
  if (!s.pending.some(d => d.kind === 'discard')) s.phase = hooks.robberActive(s) ? 'robber' : s.afterRobberPhase;
  log(s, `${p.name} discarded cards.`);
}
function moveRobber({ s, p, onTurn, hooks, random }: Turn, action: ActionOf<'moveRobber'>): void {
  const hex = s.board.hexes[action.hex];
  if (!onTurn || s.phase !== 'robber' || !hex || !isLand(hex.terrain) || action.hex === s.board.robber || !hooks.robberHexAllowed(s, action.hex)) fail('Illegal robber move');
  const victims = robberTargets(s, action.hex, p.id);
  if (victims.length && (!action.victim || !victims.includes(action.victim))) fail('Choose an adjacent player');
  if (!victims.length && action.victim) fail('No player to rob');
  s.board.robber = action.hex;
  log(s, `${p.name} moved the robber.`);
  if (action.victim) {
    const target = player(s, action.victim);
    stealCard(s, p, target, random ? randomCard(target.hand, random) : action.stolen);
  }
  s.phase = s.afterRobberPhase;
}

const tradeable = (s: GameState, id: CardId) => bankCards(s).includes(id);
function bankTrade({ s, p, onTurn }: Turn, action: ActionOf<'bankTrade'>): void {
  if (!onTurn || s.phase !== 'action' || action.give === action.receive || !tradeable(s, action.give) || !tradeable(s, action.receive)) fail('Invalid bank trade');
  const rate = bankRate(s, p, action.give);
  if (action.rate !== rate || amount(p.hand, action.give) < rate || amount(s.bank, action.receive) < 1) fail('Bank trade unavailable');
  moveCards(p.hand, s.bank, action.give, rate); gain(s, p, action.receive, 1);
  log(s, `${p.name} traded with the bank.`);
}
const SAME_CARD = 'You cannot trade a card for the same card';
function offerTrade({ s, p, onTurn }: Turn, action: ActionOf<'offerTrade'>): void {
  if (s.phase !== 'action' || !onTurn || !canTradeWithPlayers(s)) fail('Trade unavailable');
  validHand(s, action.give); validHand(s, action.receive);
  if (!sumHand(action.give) || (action.receiveAny ? sumHand(action.receive) !== 0 : !sumHand(action.receive)) || !hasCards(p.hand, action.give)) fail('Invalid trade offer');
  if (Object.keys(action.give).some(id => amount(action.give, id) > 0 && amount(action.receive, id) > 0)) fail(SAME_CARD);
  if (s.offers.length >= GAME_RULES.maxOpenOffers) fail(`You already have ${GAME_RULES.maxOpenOffers} open offers. Cancel one first`);
  s.offers.push({ id: s.nextOfferId++, from: p.id, give: { ...action.give },
    receive: { ...action.receive }, receiveAny: action.receiveAny === true, responses: {} });
  log(s, `${p.name} offered a trade.`);
}
/** What the partner of an offer pays: the asked cards, or one card of their choice for an open offer. */
const offerPayment = (offer: GameState['offers'][number], chosen: CardId | undefined): Hand =>
  !offer.receiveAny ? offer.receive : !chosen || !isCardId(chosen) ? fail('Choose a resource to exchange') : amount(offer.give, chosen) ? fail(SAME_CARD) : { [chosen]: 1 };
function respondTrade({ s, p }: Turn, action: ActionOf<'respondTrade'>): void {
  if (s.phase !== 'action') fail('Trade unavailable');
  const offer = s.offers.find(o => o.id === action.offerId);
  if (!offer || offer.from === p.id) return fail('Offer unavailable');
  if (action.accept) {
    if (!hasCards(p.hand, offerPayment(offer, action.resource))) fail('Trade cards changed');
    offer.responses[p.id] = { status: 'accepted', resource: offer.receiveAny ? action.resource : undefined };
  } else offer.responses[p.id] = { status: 'rejected' };
  log(s, `${p.name} ${action.accept ? 'accepted' : 'rejected'} a trade offer.`);
}
function acceptTrade({ s, p, onTurn }: Turn, action: ActionOf<'acceptTrade'>): void {
  if (s.phase !== 'action' || !onTurn) fail('Trade unavailable');
  const offer = s.offers.find(o => o.id === action.offerId);
  const response = offer?.responses[action.partnerId];
  if (!offer || offer.from !== p.id || response?.status !== 'accepted') return fail('Offer unavailable');
  const partner = player(s, action.partnerId);
  const payment = offerPayment(offer, response.resource);
  if (!hasCards(p.hand, offer.give) || !hasCards(partner.hand, payment)) fail('Trade cards changed');
  transfer(p.hand, partner.hand, offer.give); transfer(partner.hand, p.hand, payment);
  // Offers may count on the same cards: those the trade used up are withdrawn, and so is a yes the partner can no longer pay for.
  s.offers = s.offers.filter(o => o !== offer && hasCards(p.hand, o.give));
  for (const o of s.offers) {
    const said = o.responses[partner.id];
    if (said?.status === 'accepted' && !hasCards(partner.hand, offerPayment(o, said.resource))) delete o.responses[partner.id];
  }
  log(s, `${p.name} traded with ${partner.name}.`);
}
function cancelTrade({ s, p }: Turn, action: ActionOf<'cancelTrade'>): void {
  const offer = s.offers.find(o => o.id === action.offerId);
  if (!offer || offer.from !== p.id) fail('Offer unavailable');
  s.offers = s.offers.filter(o => o.id !== action.offerId);
  log(s, `${p.name} cancelled a trade offer.`);
}

function buyDevelopment({ s, p, onTurn, hooks, random }: Turn, action: ActionOf<'buyDevelopment'>): void {
  if (!onTurn || s.phase !== 'action' || !s.deck.length || (!random && action.card !== undefined && action.card !== s.deck[0])) fail('Cannot buy development card');
  pay(s, p, hooks.cost(s, p, 'development'));
  const drawn = s.deck.shift()!;
  p.development.push(drawn); p.newDevelopment.push(drawn);
  log(s, `${p.name} bought a development card.`);
  log(s, `You drew a ${DEVELOPMENT_LABELS[drawn]} card.`, [p.id]);
}
function playDevelopment({ s, p, onTurn, hooks }: Turn, action: ActionOf<'playDevelopment'>): void {
  if (!onTurn || !['roll', 'action'].includes(s.phase) || s.playedDevelopmentThisTurn || action.card === 'victoryPoint'
    || p.development.filter(d => d === action.card).length <= p.newDevelopment.filter(d => d === action.card).length
    || !hooks.developmentPlayable(s, p, action.card)) fail('Cannot play development card');
  if (action.card === 'yearPlenty' && (!action.resources || action.resources.length !== 2 || action.resources.some(r => !isResource(r)))) fail('Choose two resources');
  if (action.card === 'monopoly' && !isResource(action.resource)) fail('Choose a resource');
  p.development.splice(p.development.indexOf(action.card), 1); s.playedDevelopmentThisTurn = true;
  switch (action.card) {
    case 'knight':
      p.playedKnights++;
      if (!hooks.onKnight(s, p.id)) { s.afterRobberPhase = s.phase as 'roll' | 'action'; s.phase = 'robber'; }
      break;
    case 'roadBuilding': s.freeRoads = roadBuildingRoads(p); break;
    case 'yearPlenty': for (const r of action.resources!) if (gain(s, p, r, 1) < 1) fail('Bank lacks resource'); break;
    case 'monopoly': for (const other of s.players) if (other.id !== p.id) moveCards(other.hand, p.hand, action.resource!, amount(other.hand, action.resource!)); break;
  }
  log(s, `${p.name} played a ${DEVELOPMENT_LABELS[action.card]} card.`);
}
/**
 * Ends the turn. In a game with paired turns (5–6 players) a second player, three seats on, then plays a shortened
 * turn without a roll or player trading; after it both move one seat on.
 */
function endTurn({ s, onTurn, hooks }: Turn): void {
  if (!onTurn || s.phase !== 'action' || !hooks.canEndTurn(s)) fail('Cannot end turn');
  const seats = s.players.length;
  if (s.pairedTurns && s.partnerOf === undefined) { s.partnerOf = s.turn; s.turn = (s.turn + GAME_RULES.partnerSeatOffset) % seats; }
  else { s.turn = ((s.partnerOf ?? s.turn) + 1) % seats; s.partnerOf = undefined; s.phase = 'roll'; s.dice = undefined; }
  s.offers = [];
  s.playedDevelopmentThisTurn = false; s.freeRoads = 0; active(s).newDevelopment = [];
  log(s, `${active(s).name}'s turn.`);
}
