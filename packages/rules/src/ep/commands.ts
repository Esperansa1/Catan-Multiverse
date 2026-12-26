import { amount } from '../cards.js';
import { finishSetupPiece } from '../engine.js';
import { gain, pay } from '../hands.js';
import type { GameState, Player } from '../model.js';
import { str, type Payload } from '../payload.js';
import type { Random } from '../random.js';
import { active, fail, log, player } from '../util.js';
import { EP_RULES, SCENARIO_FEATURES, advance, ep, fits, optional, take, type EpState, type Piece, type Ship } from './common.js';
import { exploreFrom, placePirate } from './events.js';
import { addShip, battleReady, canSettle, cargoOf, ends, farmCrews, firstSetupRound, harborHolder, harborsOf, isCoastal, linked, movePoints, reachable, removeShip, shipOf, shipSpots, touches } from './sea.js';

/** One command being applied by player `p`; `data` holds its checked payload. */
interface Command { s: GameState; p: Player; state: EpState; data: Payload; random?: Random }

const field = (c: Command, key: string): string => str(c.data[key]);
const namedShip = (c: Command): Ship => shipOf(c.s, field(c, 'ship'), c.p.id);
/** The hex a loading or unloading ship names; it must lie beside the ship. */
function hexBeside(c: Command, ship: Ship): string {
  const hex = field(c, 'hex');
  return touches(c.s, ship, hex) ? hex : fail('The ship is not next to that hex');
}
function takePiece(cargo: Piece[], piece: Piece, message: string): void {
  const i = cargo.indexOf(piece); if (i < 0) fail(message);
  cargo.splice(i, 1);
}
/** The server's own dice, or the rolls given with the command when there is no random source (tests and replays). */
const rollDice = ({ random, data }: Command, count: number): number[] =>
  random ? Array.from({ length: count }, () => 1 + random.int(6)) : (data.rolls as number[] | undefined) ?? fail('Invalid dice');

// ---- building -------------------------------------------------------------------------------------

function setupShip(c: Command): void {
  const { s, p, state } = c;
  if (s.phase !== 'setupRoad' || active(s).id !== p.id || !firstSetupRound(s)) fail('Not now');
  const edge = field(c, 'edge');
  if (!shipSpots(s, [s.setupVertex!]).includes(edge)) fail('Illegal ship location');
  addShip(s, p, edge, ['settler']); state.supply[p.id]!.settlers--;
  log(s, `${p.name} placed a ship with a settler.`); finishSetupPiece(s);
}
function buyShip(c: Command): void {
  const { s, p, state } = c; const edge = field(c, 'edge');
  if (state.supply[p.id]!.ships === 0) removeShip(s, shipOf(s, field(c, 'recall'), p.id));
  if (!shipSpots(s, harborsOf(s, p)).includes(edge)) fail('Illegal ship location');
  pay(s, p, EP_RULES.cost.ship!); addShip(s, p, edge, []); log(s, `${p.name} built a ship.`);
}
function recall(c: Command): void {
  const ship = namedShip(c); if (c.state.supply[c.p.id]!.ships > 0 || ship.cargo.length) fail('That ship cannot be recalled');
  removeShip(c.s, ship); log(c.s, `${c.p.name} recalled a ship.`);
}
function buyPiece(c: Command, piece: 'settler' | 'crew'): void {
  const { s, p, state } = c; const supply = state.supply[p.id]!; const stock = piece === 'settler' ? 'settlers' : 'crews';
  if (supply[stock] < 1) fail('None left in the supply');
  const target = field(c, 'target'), cargo = cargoOf(s, p, target);
  if (!harborsOf(s, p).some(v => target === harborHolder(v) || linked(s, harborHolder(v), target))) fail('That ship is not at one of your harbor settlements');
  if (!fits(cargo, piece)) fail('No room there');
  pay(s, p, EP_RULES.cost[piece]!); cargo.push(piece); supply[stock]--;
  log(s, `${p.name} bought a ${piece}.`);
}
function buildHarbor(c: Command): void {
  const { s, p, state } = c; const v = field(c, 'vertex'); const supply = state.supply[p.id]!;
  if (!p.settlements.includes(v) || state.harbors[v] || !isCoastal(s, v) || supply.harbors < 1) fail('Illegal harbor settlement');
  pay(s, p, EP_RULES.cost.harbor!); state.harbors[v] = []; supply.harbors--; log(s, `${p.name} built a harbor settlement.`);
}
function settle(c: Command): void {
  const { s, p } = c; const ship = namedShip(c); const v = field(c, 'vertex');
  if (!ship.cargo.includes('settler') || !ends(s, ship.edge).includes(v) || !canSettle(s, p, v)) fail('Cannot settle there');
  // removeShip returns the ship and the settler aboard to the supply.
  p.settlements.push(v); removeShip(s, ship); log(s, `${p.name} founded a settlement.`);
}

// ---- moving ships and cargo -----------------------------------------------------------------------

function move(c: Command): void {
  const { s, p, data } = c; const ship = namedShip(c); const to = field(c, 'to');
  if (ship.stopped) fail('That ship has finished exploring');
  if (data.boost === true) {
    if (ship.boosted || EP_RULES.boostPoints <= movePoints(s, p, ship)) fail('The extra move does not help');
    pay(s, p, EP_RULES.cost.boost!); ship.boosted = true;
  }
  const route = reachable(s, p, ship, movePoints(s, p, ship)).get(to) ?? fail('That ship cannot get there');
  if (route.tribute) { take(s, p, 'gold', 1); ship.paid = true; log(s, `${p.name} paid tribute to the pirate.`); }
  ship.edge = to; ship.used += route.steps;
  if (exploreFrom(s, p, ship)) ship.stopped = true;
}
function carry(c: Command): void {
  const { s, p } = c; const piece = c.data.piece as Piece; const from = field(c, 'from'), to = field(c, 'to');
  const source = cargoOf(s, p, from), target = cargoOf(s, p, to);
  if (from === to || !linked(s, from, to)) fail('Pieces move between a harbor settlement and its ship');
  if (!fits(target, piece)) fail('Cannot move that piece');
  takePiece(source, piece, 'Cannot move that piece'); target.push(piece);
}
function unloadCrew(c: Command): void {
  const { s, p, state } = c; const ship = namedShip(c); const hex = hexBeside(c, ship);
  const lair = state.lairs[hex]; if (!lair || lair.captured) return fail('Cannot unload there');
  takePiece(ship.cargo, 'crew', 'Cannot unload there'); lair.crews[p.id] = (lair.crews[p.id] ?? 0) + 1;
  if (Object.values(lair.crews).reduce((a, b) => a + b, 0) >= EP_RULES.lairCrews) { lair.captured = true; log(s, `${p.name} helped capture a pirate lair.`); }
}
function loadCrew(c: Command): void {
  const { p, state } = c; const ship = namedShip(c); const lair = state.lairs[hexBeside(c, ship)];
  if (!lair?.resolved || (lair.crews[p.id] ?? 0) < 1 || !fits(ship.cargo, 'crew')) return fail('Cannot load there');
  lair.crews[p.id]!--; ship.cargo.push('crew');
}
function loadSpice(c: Command): void {
  const { s, p, state } = c; const ship = namedShip(c); const farm = state.farms[hexBeside(c, ship)];
  if (!farm || farm.crews.includes(p.id) || !farm.sacks.includes(p.id)) return fail('Cannot load a spice sack there');
  takePiece(ship.cargo, 'crew', 'Cannot load a spice sack there'); farm.crews.push(p.id); farm.sacks = farm.sacks.filter(x => x !== p.id); ship.cargo.push('spice');
  log(s, `${p.name} left a crew on a spice farm and loaded a sack.`);
}
function loadFish(c: Command): void {
  const { state } = c; const ship = namedShip(c); const hex = hexBeside(c, ship);
  if (!state.hauls.includes(hex) || !fits(ship.cargo, 'fish')) fail('Cannot load there');
  state.hauls.splice(state.hauls.indexOf(hex), 1); ship.cargo.push('fish');
}
function deliver(c: Command): void {
  const { s, p, state } = c; const ship = namedShip(c); if (!touches(s, ship, state.council)) fail('Deliver at the Council of Catan');
  const fish = ship.cargo.filter(x => x === 'fish').length, spice = ship.cargo.filter(x => x === 'spice').length;
  if (!fish && !spice) fail('Nothing to deliver');
  ship.cargo = ship.cargo.filter(x => x !== 'fish' && x !== 'spice');
  if (fish) advance(s, 'fish', p.id, fish); if (spice) advance(s, 'spice', p.id, spice);
  log(s, `${p.name} delivered goods to the Council.`);
}

// ---- dice and the pirate --------------------------------------------------------------------------

function fish(c: Command): void {
  const { s, p, state } = c;
  if (!SCENARIO_FEATURES[s.scenarioId]!.fish || state.turn.fished) fail('Cannot fish now');
  const [rolled] = rollDice(c, 1);
  state.turn.fished = true;
  const hex = Object.entries(state.shoals).find(([, n]) => n === rolled)?.[0];
  const haulsOut = state.hauls.length + state.ships.filter(x => x.cargo.includes('fish')).length;
  if (hex && !state.hauls.includes(hex) && state.pirate?.hex !== hex && haulsOut < EP_RULES.haulCount) { state.hauls.push(hex); log(s, `${p.name} stirred up a fish haul.`); }
  else log(s, `${p.name} caught nothing.`);
}
function chase(c: Command): void {
  const { s, p, state } = c;
  const pirate = state.pirate; if (!pirate || pirate.owner === p.id || state.turn.chased) return fail('Nothing to chase');
  const ready = battleReady(s, p.id, pirate.hex);
  if (!ready.length) fail('No battle-ready ship');
  const rolls = rollDice(c, ready.length);
  state.turn.chased = true;
  const farms = Object.values(state.farms).filter(f => f.ability === 'pirate' && f.crews.includes(p.id));
  const wins = (n: number) => n >= EP_RULES.chaseRoll || (farms.length >= 2 ? n >= EP_RULES.bothBonusFrom : farms.some(f => f.bonus === n));
  if (rolls.slice(0, ready.length).some(wins)) { log(s, `${p.name} chased the pirate away.`); s.afterRobberPhase = 'action'; s.phase = 'robber'; }
  else log(s, `${p.name} failed to chase the pirate away.`);
}

// ---- gold -----------------------------------------------------------------------------------------

const isTradeable = (p: Player, card: string) => card !== 'gold' && Object.hasOwn(p.hand, card);
function goldBuy(c: Command): void {
  const { s, p, state } = c; const card = field(c, 'resource');
  if (!isTradeable(p, card) || state.turn.goldToCard >= EP_RULES.goldToCardPerTurn || amount(s.bank, card) < 1) fail('Cannot buy that');
  take(s, p, 'gold', EP_RULES.goldToCard); gain(s, p, card, 1); state.turn.goldToCard++;
}
function goldSell(c: Command): void {
  const { s, p } = c; const card = field(c, 'give'); if (!isTradeable(p, card)) fail('Cannot sell that');
  take(s, p, card, EP_RULES.cardsToGold); if (gain(s, p, 'gold', 1) === 0) fail('The bank has no gold');
}
function fastGold(c: Command): void {
  const { s, p, state } = c; const card = field(c, 'give');
  if (!isTradeable(p, card) || state.turn.fastGold >= farmCrews(s, p, 'gold')) fail('Cannot use Fast Gold');
  take(s, p, card, 1); gain(s, p, 'gold', 1); state.turn.fastGold++;
}

const ACTION_PHASE: Record<string, (c: Command) => void> = {
  buyShip, recall, buySettler: c => buyPiece(c, 'settler'), buyCrew: c => buyPiece(c, 'crew'), buildHarbor, move, carry, settle, unloadCrew, loadCrew, loadSpice, loadFish,
  deliver, fish, chase, goldBuy, goldSell, fastGold
};
export function applyCommand(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
  const p = player(s, actorId); const c: Command = { s, p, state: ep(s), data: (payload ?? {}) as Payload, random };
  if (command === 'setupShip') { setupShip(c); return; }
  if (command === 'placePirate') { placePirate(s, p, field(c, 'hex'), optional(c.data.victim), optional(c.data.stolen), random); return; }
  if (active(s).id !== actorId || s.phase !== 'action') fail('Not your turn');
  if (!Object.hasOwn(ACTION_PHASE, command)) fail('Unknown command');
  ACTION_PHASE[command]!(c);
}

const PIECES: readonly Piece[] = ['settler', 'crew', 'fish', 'spice'];
/** The text fields each command needs. */
const FIELDS: Record<string, string[]> = {
  setupShip: ['edge'], buyShip: ['edge'], buySettler: ['target'], buyCrew: ['target'], buildHarbor: ['vertex'], move: ['ship', 'to'],
  carry: ['piece', 'from', 'to'], settle: ['ship', 'vertex'], unloadCrew: ['ship', 'hex'], loadCrew: ['ship', 'hex'], loadSpice: ['ship', 'hex'],
  loadFish: ['ship', 'hex'], deliver: ['ship'], recall: ['ship'], fish: [], chase: [], placePirate: ['hex'], goldBuy: ['resource'], goldSell: ['give'], fastGold: ['give']
};
export function cleanPayload(command: string, payload: unknown): Payload {
  const raw = (payload ?? {}) as Payload; const out: Payload = {};
  if (!Object.hasOwn(FIELDS, command)) fail('Unknown command');
  for (const k of FIELDS[command]!) out[k] = str(raw[k]);
  if (command === 'carry' && !PIECES.includes(out.piece as Piece)) fail('Invalid command');
  if (command === 'buyShip' && raw.recall !== undefined) out.recall = str(raw.recall);
  if (command === 'move' && raw.boost === true) out.boost = true;
  if (command === 'placePirate') { for (const k of ['victim', 'stolen'] as const) if (raw[k] !== undefined) out[k] = optional(raw[k]); }
  if (command === 'fish' || command === 'chase') {
    if (Array.isArray(raw.rolls) && raw.rolls.length <= 12 && raw.rolls.every(n => Number.isInteger(n) && n >= 1 && n <= 6)) out.rolls = raw.rolls;
  }
  return out;
}
