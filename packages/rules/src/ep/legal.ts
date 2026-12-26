import { amount, hasCards } from '../cards.js';
import type { Action, GameState, Player } from '../model.js';
import { active, player } from '../util.js';
import { EP_RULES, SCENARIO_FEATURES, act, ep, fits, gold, type Ship } from './common.js';
import { seaHexesForPirate, victimsAt } from './events.js';
import { battleReady, canSettle, cargoOf, ends, farmCrews, firstSetupRound, harborHolder, harborsOf, isCoastal, movePoints, reachable, shipHolder, shipSpots, shipsOwned, touches } from './sea.js';

function pirateActions(s: GameState, playerId: string): Action[] {
  return seaHexesForPirate(s).flatMap(hex => {
    const victims = victimsAt(s, playerId, hex);
    return victims.length ? victims.map(victim => act('placePirate', { hex, victim })) : [act('placePirate', { hex })];
  });
}
function buildActions(s: GameState, p: Player, ships: Ship[], harbors: string[]): Action[] {
  const state = ep(s); const supply = state.supply[p.id]!; const out: Action[] = [];
  if (hasCards(p.hand, EP_RULES.cost.ship!) && (supply.ships > 0 || ships.length > 0))
    for (const edge of shipSpots(s, harbors)) out.push(act('buyShip', supply.ships > 0 ? { edge } : { edge, recall: ships[0]!.id }));
  const holders = [...harbors.map(harborHolder), ...ships.filter(x => harbors.some(v => ends(s, x.edge).includes(v))).map(shipHolder)];
  for (const [piece, command, stock] of [['settler', 'buySettler', supply.settlers], ['crew', 'buyCrew', supply.crews]] as const)
    if (stock > 0 && hasCards(p.hand, EP_RULES.cost[piece]!)) for (const target of holders) if (fits(cargoOf(s, p, target), piece)) out.push(act(command, { target }));
  if (supply.harbors > 0 && hasCards(p.hand, EP_RULES.cost.harbor!)) for (const v of p.settlements) if (!state.harbors[v] && isCoastal(s, v)) out.push(act('buildHarbor', { vertex: v }));
  return out;
}
function shipActions(s: GameState, p: Player, ship: Ship, harbors: string[]): Action[] {
  const state = ep(s); const out: Action[] = [];
  for (const h of harbors) if (ends(s, ship.edge).includes(h)) {
    const inHarbor = state.harbors[h]!;
    for (const piece of new Set([...inHarbor, ...ship.cargo])) {
      if (inHarbor.includes(piece) && fits(ship.cargo, piece)) out.push(act('carry', { piece, from: harborHolder(h), to: shipHolder(ship) }));
      if (ship.cargo.includes(piece) && fits(inHarbor, piece)) out.push(act('carry', { piece, from: shipHolder(ship), to: harborHolder(h) }));
    }
  }
  if (!ship.stopped) {
    const points = movePoints(s, p, ship);
    const base = reachable(s, p, ship, points); for (const to of base.keys()) out.push(act('move', { ship: ship.id, to }));
    if (!ship.boosted && hasCards(p.hand, EP_RULES.cost.boost!) && EP_RULES.boostPoints > points)
      for (const to of reachable(s, p, { ...ship, boosted: true }, EP_RULES.boostPoints).keys()) if (!base.has(to)) out.push(act('move', { ship: ship.id, to, boost: true }));
  }
  if (ship.cargo.includes('settler')) for (const vertex of ends(s, ship.edge)) if (canSettle(s, p, vertex)) out.push(act('settle', { ship: ship.id, vertex }));
  for (const [hex, lair] of Object.entries(state.lairs)) if (touches(s, ship, hex)) {
    if (!lair.captured && ship.cargo.includes('crew')) out.push(act('unloadCrew', { ship: ship.id, hex }));
    if (lair.resolved && (lair.crews[p.id] ?? 0) > 0 && fits(ship.cargo, 'crew')) out.push(act('loadCrew', { ship: ship.id, hex }));
  }
  for (const [hex, farm] of Object.entries(state.farms))
    if (touches(s, ship, hex) && ship.cargo.includes('crew') && !farm.crews.includes(p.id) && farm.sacks.includes(p.id)) out.push(act('loadSpice', { ship: ship.id, hex }));
  for (const hex of state.hauls) if (touches(s, ship, hex) && fits(ship.cargo, 'fish')) out.push(act('loadFish', { ship: ship.id, hex }));
  if ((ship.cargo.includes('fish') || ship.cargo.includes('spice')) && touches(s, ship, state.council)) out.push(act('deliver', { ship: ship.id }));
  if (ship.cargo.length === 0 && state.supply[p.id]!.ships === 0) out.push(act('recall', { ship: ship.id }));
  return out;
}
function goldActions(s: GameState, p: Player): Action[] {
  const { turn } = ep(s); const out: Action[] = []; const cards = Object.keys(p.hand).filter(c => c !== 'gold');
  if (gold(p) >= EP_RULES.goldToCard && turn.goldToCard < EP_RULES.goldToCardPerTurn)
    for (const resource of cards) if (amount(s.bank, resource) > 0) out.push(act('goldBuy', { resource }));
  if (amount(s.bank, 'gold') < 1) return out;
  for (const give of cards) {
    if (amount(p.hand, give) >= EP_RULES.cardsToGold) out.push(act('goldSell', { give }));
    if (amount(p.hand, give) > 0 && turn.fastGold < farmCrews(s, p, 'gold')) out.push(act('fastGold', { give }));
  }
  return out;
}

export function legalCommands(s: GameState, playerId: string): Action[] {
  const state = ep(s); const p = player(s, playerId);
  if (active(s).id !== playerId) return [];
  if (s.phase === 'setupRoad' && firstSetupRound(s)) return shipSpots(s, [s.setupVertex!]).map(edge => act('setupShip', { edge }));
  if (s.phase === 'robber') return pirateActions(s, playerId);
  if (s.phase !== 'action') return [];
  const ships = shipsOwned(s, playerId); const harbors = harborsOf(s, p);
  const out = buildActions(s, p, ships, harbors);
  for (const ship of ships) out.push(...shipActions(s, p, ship, harbors));
  if (SCENARIO_FEATURES[s.scenarioId]!.fish && !state.turn.fished) out.push(act('fish'));
  const pirate = state.pirate;
  if (pirate && pirate.owner !== playerId && !state.turn.chased && battleReady(s, playerId, pirate.hex).length) out.push(act('chase'));
  out.push(...goldActions(s, p));
  return out;
}
