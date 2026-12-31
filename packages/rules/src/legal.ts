import { amount, handCards, hasCards, isResource, RESOURCES, sumHand, type Hand } from './cards.js';
import { bankCards, bankRater, legalCityVertices, legalRoadEdges, legalSettlementVertices } from './engine.js';
import { hooksFor, robberTargets } from './base.js';
import { GAME_RULES } from './constants.js';
import type { Action, Development, GameState } from './model.js';
import { active, canTradeWithPlayers, isLand, player } from './util.js';

const PLAYABLE: Development[] = ['knight', 'roadBuilding', 'yearPlenty', 'monopoly'];
const MAX_DISCARD_CHOICES = 6;
const MAX_TRADE_OFFERS = 12;

/** A few discard selections that differ in which cards go first (the full set can be huge). */
function discardChoices(hand: Hand, count: number): Hand[] {
  const cards = handCards(hand);
  const choices = new Map<string, Hand>();
  for (let start = 0; start < Math.min(cards.length, MAX_DISCARD_CHOICES); start++) {
    const chosen: Hand = {};
    for (let i = 0; i < count; i++) { const id = cards[(start * 3 + i) % cards.length]!; chosen[id] = amount(chosen, id) + 1; }
    if (sumHand(chosen) === count && hasCards(hand, chosen)) choices.set(JSON.stringify(Object.entries(chosen).sort()), chosen);
  }
  return [...choices.values()];
}

/** Every action the player could take right now, as the engine would accept it. Dice and steals are left to the server. */
export function legalActions(s: GameState, playerId: string): Action[] {
  const p = player(s, playerId);
  if (s.phase === 'finished') return [];
  const out: Action[] = [];
  const onTurn = active(s).id === playerId;
  const hooks = hooksFor(s);
  if (s.phase === 'discard') {
    const owed = s.pending.find(d => d.kind === 'discard' && d.player === playerId);
    if (owed) for (const cards of discardChoices(p.hand, owed.count ?? 0)) out.push({ type: 'discard', cards });
  }
  if (onTurn) {
    for (const vertex of legalSettlementVertices(s, playerId)) out.push({ type: 'placeSettlement', vertex });
    for (const edge of legalRoadEdges(s, playerId)) out.push({ type: 'placeRoad', edge });
    for (const vertex of legalCityVertices(s, playerId)) out.push({ type: 'upgradeCity', vertex });
    if (s.phase === 'roll') out.push({ type: 'roll' });
    if (s.phase === 'robber') {
      for (const hex of Object.values(s.board.hexes)) {
        if (!isLand(hex.terrain) || hex.id === s.board.robber || !hooks.robberHexAllowed(s, hex.id)) continue;
        const victims = robberTargets(s, hex.id, playerId);
        if (victims.length) for (const victim of victims) out.push({ type: 'moveRobber', hex: hex.id, victim });
        else out.push({ type: 'moveRobber', hex: hex.id });
      }
    }
    if (s.phase === 'action') {
      const tradeCards = bankCards(s), rateFor = bankRater(s, p);
      for (const give of tradeCards) {
        const rate = rateFor(give);
        if (amount(p.hand, give) >= rate) for (const receive of tradeCards)
          if (receive !== give && amount(s.bank, receive) > 0) out.push({ type: 'bankTrade', give, receive, rate });
      }
      if (s.deck.length && hasCards(p.hand, hooks.cost(s, p, 'development'))) out.push({ type: 'buyDevelopment' });
      const offers: Action[] = [];
      if (s.offers.length < GAME_RULES.maxOpenOffers && canTradeWithPlayers(s)) for (const give of tradeCards) if (amount(p.hand, give) > 0) for (const receive of tradeCards)
        if (receive !== give) offers.push({ type: 'offerTrade', give: { [give]: 1 }, receive: { [receive]: 1 } });
      out.push(...offers.slice(0, MAX_TRADE_OFFERS));
      for (const offer of s.offers) {
        if (offer.from !== playerId) continue;
        out.push({ type: 'cancelTrade', offerId: offer.id });
        for (const [partnerId, response] of Object.entries(offer.responses)) {
          if (response.status !== 'accepted') continue;
          const payment: Hand = offer.receiveAny ? (response.resource ? { [response.resource]: 1 } : {}) : offer.receive;
          if (hasCards(p.hand, offer.give) && sumHand(payment) > 0 && hasCards(player(s, partnerId).hand, payment)) out.push({ type: 'acceptTrade', offerId: offer.id, partnerId });
        }
      }
      if (hooks.canEndTurn(s)) out.push({ type: 'endTurn' });
    }
    if (['roll', 'action'].includes(s.phase) && !s.playedDevelopmentThisTurn) {
      for (const card of PLAYABLE) {
        if (p.development.filter(d => d === card).length <= p.newDevelopment.filter(d => d === card).length || !hooks.developmentPlayable(s, p, card)) continue;
        if (card === 'yearPlenty') {
          for (const a of RESOURCES) for (const b of RESOURCES) if (a <= b && amount(s.bank, a) > (a === b ? 1 : 0) && amount(s.bank, b) > 0)
            out.push({ type: 'playDevelopment', card, resources: [a, b] });
        } else if (card === 'monopoly') for (const resource of RESOURCES) out.push({ type: 'playDevelopment', card, resource });
        else out.push({ type: 'playDevelopment', card });
      }
    }
  }
  if (s.phase === 'action') for (const offer of s.offers) {
    if (offer.from === playerId || offer.responses[playerId]) continue;
    out.push({ type: 'respondTrade', offerId: offer.id, accept: false });
    if (offer.receiveAny) { for (const id of Object.keys(p.hand)) if (amount(p.hand, id) > 0 && !amount(offer.give, id) && isResource(id)) out.push({ type: 'respondTrade', offerId: offer.id, accept: true, resource: id }); }
    else if (hasCards(p.hand, offer.receive)) out.push({ type: 'respondTrade', offerId: offer.id, accept: true });
  }
  // A pending decision a module owns (gold, port choice...) blocks everything but that decision, and the discards a 7 asked for at the same time.
  if (s.pending.some(d => d.kind !== 'discard')) return [...out.filter(a => a.type === 'discard'), ...hooks.legalActions(s, playerId)];
  out.push(...hooks.legalActions(s, playerId));
  return out;
}
