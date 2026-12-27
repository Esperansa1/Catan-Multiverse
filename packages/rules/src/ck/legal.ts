import { amount, handCards, hasCards, sumHand, type Hand } from '../cards.js';
import type { Action, GameState, PendingDecision, Player } from '../model.js';
import { active, player } from '../util.js';
import { CARDS } from './progress.js';
import {
  CK_RULES, TRACKS, act, canAct, ck, commodities, freeCities, hand, improvementCost, isCkDecision, knightCount, knightsOf, level, metropolisClaim, reach, recruitSpots, resources, wallsOf
} from './state.js';

const MAX_CARD_CHOICES = 8;
/** Every way to pick one or two cards, or a few samples for larger counts (the full set can be huge). */
function cardChoices(from: Hand, count: number): Hand[] {
  const ids = Object.keys(from).filter(id => amount(from, id) > 0); const seen = new Map<string, Hand>();
  const add = (chosen: Hand) => { if (sumHand(chosen) === count && hasCards(from, chosen)) seen.set(JSON.stringify(Object.entries(chosen).sort()), chosen); };
  if (count === 1) for (const id of ids) add({ [id]: 1 });
  else if (count <= 2) for (const a of ids) for (const b of ids) add(a === b ? { [a]: 2 } : { [a]: 1, [b]: 1 });
  else {
    const cards = handCards(from);
    for (let start = 0; start < Math.min(cards.length, MAX_CARD_CHOICES); start++) {
      const chosen: Hand = {};
      for (let i = 0; i < count; i++) { const id = cards[(start * 3 + i) % cards.length]!; chosen[id] = amount(chosen, id) + 1; }
      add(chosen);
    }
  }
  return [...seen.values()];
}

/** Ways to settle one decision this player owes. */
function decisionActions(s: GameState, p: Player, d: PendingDecision): Action[] {
  const state = ck(s);
  switch (d.kind) {
    case 'ckRelocate': {
      const spots = reach(s, p, (d.data as { from: string }).from).empty;
      return spots.length ? spots.map(to => act('relocate', { to })) : [act('relocate', { remove: true })];
    }
    case 'ckDraw': return TRACKS.filter(deck => state.decks[deck].length).map(deck => act('drawDeck', { deck }));
    case 'ckCards': return cardChoices(p.hand, d.count ?? 0).map(cards => act('giveCards', { cards }));
    case 'ckTreason': return knightsOf(s, p.id).map(([vertex]) => act('removeKnight', { vertex }));
    case 'ckPlace': {
      const levels = [1, 2, 3].filter(l => l <= (d.data as { level: number }).level && knightCount(s, p.id, l) < CK_RULES.knightsPerLevel);
      return [...recruitSpots(s, p).flatMap(vertex => levels.map(l => act('placeKnight', { vertex, level: l }))), act('placeKnight', { skip: true })];
    }
    case 'ckHarbor': {
      const gives = commodities(s).filter(c => amount(p.hand, c) > 0);
      return gives.length ? gives.map(card => act('harborReply', { card })) : [act('harborReply', { decline: true })];
    }
    case 'ckTake': {
      const { victim: victimId, kind } = d.data as { victim: string; kind: string }; const victim = player(s, victimId);
      return kind === 'cards' ? cardChoices(victim.hand, d.count ?? 0).map(cards => act('takeCards', { cards }))
        : [...new Set(hand(s, victim))].map(card => act('stealProgress', { card }));
    }
    case 'ckProgDiscard': return discardActions(s, p);
    case 'ckFree': return resources(s).filter(r => amount(s.bank, r) > 0).map(resource => act('freeResource', { resource }));
    default: return [];
  }
}
export const discardActions = (s: GameState, p: Player): Action[] => [...new Set(hand(s, p))].map(card => act('discardProgress', { card }));

function improveActions(s: GameState, p: Player): Action[] {
  if (!p.cities.length) return [];
  return TRACKS.flatMap(track => {
    const next = level(s, p, track) + 1;
    if (next > CK_RULES.maxLevel || amount(p.hand, CK_RULES.trackCommodity[track]) < improvementCost(s, next)) return [];
    const claim = metropolisClaim(s, p, track, next);
    return claim === 'new' || claim === 'steal' ? freeCities(s, p).map(city => act('improve', { track, city })) : [act('improve', { track })];
  });
}
function knightActions(s: GameState, p: Player): Action[] {
  const state = ck(s); const out: Action[] = [];
  if (hasCards(p.hand, CK_RULES.knightCost) && knightCount(s, p.id, 1) < CK_RULES.knightsPerLevel) for (const vertex of recruitSpots(s, p)) out.push(act('recruitKnight', { vertex }));
  for (const [vertex, k] of knightsOf(s, p.id)) {
    if (!k.active && hasCards(p.hand, CK_RULES.activateCost)) out.push(act('activateKnight', { vertex }));
    const to = k.level + 1;
    if (k.level < 3 && !state.turn.promoted.includes(vertex) && (state.turn.freePromotes > 0 || hasCards(p.hand, CK_RULES.promoteCost))
      && (to < 3 || level(s, p, 'politics') >= CK_RULES.abilityLevel) && knightCount(s, p.id, to) < CK_RULES.knightsPerLevel) out.push(act('promoteKnight', { vertex }));
    if (!canAct(s, vertex)) continue;
    const r = reach(s, p, vertex);
    for (const dest of r.empty) out.push(act('moveKnight', { from: vertex, to: dest }));
    for (const dest of r.enemies) if (state.knights[dest]!.level < k.level) out.push(act('displaceKnight', { from: vertex, to: dest }));
    if (state.attacked && s.board.hexes[s.board.robber]?.vertices.includes(vertex)) out.push(act('chaseRobber', { from: vertex }));
  }
  return out;
}

export function legalCommands(s: GameState, playerId: string): Action[] {
  const p = player(s, playerId); const state = ck(s);
  const out: Action[] = [];
  for (const d of s.pending.filter(owed => owed.player === playerId)) {
    out.push(...decisionActions(s, p, d));
    // With every deck empty, choosing any of them settles the decision.
    if (d.kind === 'ckDraw' && !out.length) out.push(act('drawDeck', { deck: 'science' }));
  }
  if (s.pending.some(isCkDecision) || active(s).id !== playerId) return out;
  if (hand(s, p).length > CK_RULES.progressHandLimit && ['roll', 'action'].includes(s.phase)) out.push(...discardActions(s, p));
  for (const card of new Set(hand(s, p))) {
    const def = CARDS[card]; if (!def || s.phase !== (def.roll ? 'roll' : 'action')) continue;
    for (const o of def.options(s, p)) out.push(act('playProgress', { card, ...o }));
  }
  if (s.phase !== 'action') return out;
  out.push(...improveActions(s, p));
  if (wallsOf(s, p) < CK_RULES.wallsMax && hasCards(p.hand, CK_RULES.wallCost)) for (const city of p.cities) if (!state.walls.includes(city)) out.push(act('buildWall', { city }));
  out.push(...knightActions(s, p));
  return out;
}
