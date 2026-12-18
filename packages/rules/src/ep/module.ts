import { amount, handCards, type Hand } from '../cards.js';
import { BaseRuleModule, type BuildKind } from '../extensions.js';
import { finishSetupPiece } from '../engine.js';
import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { active, editHex, fail, isLand, log, neighbor, ownerAt, player } from '../util.js';
import { shuffled } from '../tb/common.js';
import {
  EP, EP_RULES, MISSIONS, SCENARIO_FEATURES, act, advance, canPay, cardsOf, ep, fits, freshTurn, give, gold, missionPoints, optional, pay, str,
  take, type Ability, type EpState, type HiddenTile, type Payload, type Piece, type Region, type Ship
} from './common.js';
import { layout, hexKey, REGION_OF } from './map.js';

const PIECES: readonly Piece[] = ['settler', 'crew', 'fish', 'spice'];
const hexOf = (s: GameState, id: string) => s.board.hexes[id] ?? fail('Unknown hex');
/** A ship stands on an edge whose hexes are all open sea. */
export const isShipEdge = (s: GameState, id: string): boolean => { const e = s.board.edges[id]; return Boolean(e) && e!.hexes.every(h => s.board.hexes[h]!.terrain === 'sea'); };
const fogAt = (s: GameState, v: string): string[] => s.board.vertices[v]!.hexes.filter(h => s.board.hexes[h]!.terrain === 'fog');
const touchesFog = (s: GameState, edge: string): boolean => { const e = s.board.edges[edge]!; return fogAt(s, e.a).length > 0 || fogAt(s, e.b).length > 0; };
const ends = (s: GameState, edge: string): string[] => { const e = s.board.edges[edge]!; return [e.a, e.b]; };
const shipEdgesAt = (s: GameState, v: string): string[] => s.board.vertices[v]!.edges.filter(e => isShipEdge(s, e));
const nearby = (s: GameState, edge: string): string[] => ends(s, edge).flatMap(v => shipEdgesAt(s, v)).filter(e => e !== edge);
const shipsOn = (s: GameState, edge: string, except?: string): number => ep(s).ships.filter(x => x.edge === edge && x.id !== except).length;
const isCoastal = (s: GameState, v: string): boolean => shipEdgesAt(s, v).length > 0 && s.board.vertices[v]!.hexes.some(h => isLand(s.board.hexes[h]!.terrain));
const shipOf = (s: GameState, id: string, owner: string): Ship => ep(s).ships.find(x => x.id === id && x.owner === owner) ?? fail('Unknown ship');
const mine = (s: GameState, id: string): Ship[] => ep(s).ships.filter(x => x.owner === id);
const farmCrews = (s: GameState, p: Player, ability: Ability): number => Object.values(ep(s).farms).filter(f => f.ability === ability && f.crews.includes(p.id)).length;
const basePoints = (s: GameState, p: Player): number => EP_RULES.movePoints + farmCrews(s, p, 'swift');
const pointsOf = (s: GameState, p: Player, ship: Ship): number => ship.boosted ? Math.max(EP_RULES.boostPoints, basePoints(s, p)) : basePoints(s, p);
const touches = (s: GameState, ship: Ship, hex: string): boolean => ends(s, ship.edge).some(v => hexOf(s, hex).vertices.includes(v));

/** Corners a settlement may use: no unexplored hex, no unfought lair, no spice farm without the player's crew. */
function vertexOk(s: GameState, v: string, playerId: string): boolean {
  const state = ep(s);
  return s.board.vertices[v]!.hexes.every(id => {
    const h = s.board.hexes[id]!;
    if (h.terrain === 'fog') return false;
    if (h.terrain === 'gold') return Boolean(state.lairs[id]?.resolved);
    const farm = state.farms[id];
    return !farm || farm.crews.includes(playerId);
  });
}
const setupRound = (s: GameState): number => s.setupStep < s.players.length ? 1 : 2;

// ---- exploring and the pirate ----------------------------------------------------------------------------

/** Turn over a hex: its terrain, number, token and the discoverer's reward. */
function explore(s: GameState, p: Player, hexId: string): void {
  const state = ep(s); const tile = state.hidden[hexId]; if (!tile) return;
  delete state.hidden[hexId];
  const hex = editHex(s, hexId); hex.terrain = tile.terrain; hex.number = tile.number;
  if (tile.shoal !== undefined) { state.shoals[hexId] = tile.shoal; log(s, `${p.name} found a fish shoal (${tile.shoal}).`); }
  else if (tile.farm) { state.farms[hexId] = { ability: tile.farm.ability, bonus: tile.farm.bonus, crews: [], sacks: s.players.map(x => x.id) }; log(s, `${p.name} found a spice farm.`); }
  else if (tile.lair !== undefined) { state.lairs[hexId] = { crews: {}, captured: false, resolved: false }; state.lairNumbers[hexId] = tile.lair; log(s, `${p.name} found a gold field guarded by pirates.`); }
  else log(s, `${p.name} discovered ${tile.terrain === 'sea' ? 'open sea' : tile.terrain}.`);
  if (!(tile.number !== null && give(s, p, tile.terrain, 1) > 0)) give(s, p, 'gold', EP_RULES.goldPerExplore);
}
function exploreFrom(s: GameState, p: Player, ship: Ship): boolean {
  const found = [...new Set(ends(s, ship.edge).flatMap(v => fogAt(s, v)))];
  for (const h of found) explore(s, p, h);
  return found.length > 0;
}
const pirateEdges = (s: GameState, owner: string): Set<string> => {
  const pirate = ep(s).pirate; if (!pirate || pirate.owner === owner) return new Set();
  return new Set(Object.values(s.board.edges).filter(e => e.hexes.includes(pirate.hex)).map(e => e.id));
};

/** Edges one ship could reach, with the steps used and whether tribute is due. */
function reach(s: GameState, p: Player, ship: Ship, mp: number): Map<string, { steps: number; tribute: boolean }> {
  const danger = pirateEdges(s, p.id); const out = new Map<string, { steps: number; tribute: boolean }>();
  const seen = new Set<string>(); const start = { edge: ship.edge, steps: 0, hit: danger.has(ship.edge) };
  const queue = [start]; seen.add(`${start.edge}|${start.hit}`);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    if (cur.steps > 0 && shipsOn(s, cur.edge, ship.id) < 2) {
      const old = out.get(cur.edge);
      if (!old || (old.tribute && !cur.hit)) out.set(cur.edge, { steps: cur.steps, tribute: cur.hit && !ship.paid });
    }
    if (cur.steps >= mp || (cur.steps > 0 && touchesFog(s, cur.edge))) continue;
    for (const next of nearby(s, cur.edge)) {
      const hit = cur.hit || danger.has(next); const key = `${next}|${hit}`;
      if (!seen.has(key)) { seen.add(key); queue.push({ edge: next, steps: cur.steps + 1, hit }); }
    }
  }
  return out;
}
const reachable = (s: GameState, p: Player, ship: Ship, mp: number) => new Map([...reach(s, p, ship, mp - ship.used)].filter(([, v]) => !v.tribute || gold(p) >= 1));

function seaHexesForPirate(s: GameState): string[] {
  const state = ep(s); const home = new Set(state.home);
  return Object.values(s.board.hexes).filter(h => h.terrain === 'sea' && h.id !== state.council && h.id !== state.pirate?.hex
    && !h.vertices.some(v => s.board.vertices[v]!.hexes.some(x => home.has(x)))).map(h => h.id);
}
const victimsAt = (s: GameState, actor: string, hex: string): string[] => {
  const on = new Set(ep(s).ships.filter(x => x.owner !== actor && s.board.edges[x.edge]!.hexes.includes(hex)).map(x => x.owner));
  return s.players.filter(p => on.has(p.id) && (cardsOf(p) > 0 || gold(p) > 0)).map(p => p.id);
};
/** The roller or a chaser puts a pirate ship on the board; the starting island's waters and the Council hex are closed. */
function placePirate(s: GameState, p: Player, hex: string, victimId: string | undefined, stolen: string | undefined, random?: Random): void {
  const state = ep(s);
  if (s.phase !== 'robber' || active(s).id !== p.id || !seaHexesForPirate(s).includes(hex)) fail('Illegal pirate move');
  const victims = victimsAt(s, p.id, hex);
  if (victims.length && (!victimId || !victims.includes(victimId))) fail('Choose a player with a ship there');
  if (!victims.length && victimId) fail('No player to rob');
  state.pirate = { owner: p.id, hex };
  state.hauls = state.hauls.filter(h => h !== hex);
  log(s, `${p.name} placed a pirate ship.`);
  if (victimId) {
    const victim = player(s, victimId); const cards = handCards(victim.hand).filter(c => c !== 'gold');
    const card = cards.length ? (random ? cards[random.int(cards.length)] : stolen) : 'gold';
    if (!card || amount(victim.hand, card) < 1 || (cards.length && !cards.includes(card))) fail('Invalid stolen card');
    victim.hand[card] = amount(victim.hand, card) - 1; p.hand[card] = amount(p.hand, card) + 1;
    log(s, `${p.name} stole a card from ${victim.name}.`);
  }
  s.phase = s.afterRobberPhase;
}

// ---- lairs ---------------------------------------------------------------------------------------------

function resolveLairs(s: GameState, random?: Random): void {
  const state = ep(s); const me = active(s);
  for (const [hex, lair] of Object.entries(state.lairs)) {
    if (!lair.captured || lair.resolved) continue;
    const order = [...s.players.slice(s.turn), ...s.players.slice(0, s.turn)].filter(p => (lair.crews[p.id] ?? 0) > 0);
    for (const p of order) { give(s, p, 'gold', EP_RULES.lairGold); advance(s, 'lairs', p.id); }
    let tied = order; let hero = order[0]!;
    for (let guard = 0; guard < 20 && tied.length > 1; guard++) {
      const rolls = tied.map(p => ({ p, sum: (random ? 1 + random.int(6) : 3) + (lair.crews[p.id] ?? 0), crews: lair.crews[p.id] ?? 0 }));
      const top = Math.max(...rolls.map(r => r.sum)); let best = rolls.filter(r => r.sum === top);
      if (best.length > 1) { const most = Math.max(...best.map(r => r.crews)); best = best.filter(r => r.crews === most); }
      tied = best.map(r => r.p); hero = tied[0]!;
      if (!random) break;
    }
    advance(s, 'lairs', hero.id); lair.crews[hero.id] = Math.max(0, (lair.crews[hero.id] ?? 0) - 1); state.supply[hero.id]!.crews++;
    lair.resolved = true; editHex(s, hex).number = state.lairNumbers[hex] ?? null;
    log(s, `${me.name}'s turn ended: the lair was cleared, ${hero.name} is the hero.`);
  }
}

// ---- the module -------------------------------------------------------------------------------------------

function tilesFor(region: Region, f: { lairs: boolean; fish: boolean; spice: boolean }, random: Random, lairNumbers: number[]): HiddenTile[] {
  const numbers = shuffled([...EP_RULES.regionNumbers[region]], random);
  const tiles: HiddenTile[] = EP_RULES.regionLand[region].map((terrain, i) => ({ terrain, number: numbers[i]! }));
  for (let i = 0; i < EP_RULES.seaPerRegion; i++) tiles.push({ terrain: 'sea', number: null });
  for (let i = 0; i < EP_RULES.goldFieldsPerRegion; i++) tiles.push(f.lairs ? { terrain: 'gold', number: null, lair: lairNumbers.pop() } : { terrain: 'sea', number: null });
  EP_RULES.shoals[region].forEach(n => tiles.push(f.fish ? { terrain: 'sea', number: null, shoal: n } : { terrain: 'sea', number: null }));
  EP_RULES.abilities.forEach(ability => tiles.push(f.spice ? { terrain: 'desert', number: null, farm: { ability, bonus: ability === 'pirate' ? EP_RULES.pirateNumber[region] : undefined } } : { terrain: 'sea', number: null }));
  return shuffled(tiles, random);
}

export class ExplorersPiratesModule extends BaseRuleModule {
  readonly id = EP;
  readonly scenarios: readonly string[];
  constructor(private readonly scenario: string) { super(); this.scenarios = [scenario]; }
  private get features() { return SCENARIO_FEATURES[this.scenario]!; }

  initialize(s: GameState, random: Random): void {
    const cells = layout(s.players.length); const home = cells.filter(c => c.kind === 'L').map(c => hexKey(c.q, c.r));
    const hub = cells.find(c => c.kind === 'C')!; const council = hexKey(hub.q, hub.r);
    const region: Record<string, Region> = {}; const hidden: Record<string, HiddenTile> = {}; const lairNumbers = shuffled([...EP_RULES.lairNumbers], random);
    for (const r of ['parrot', 'goose'] as const) {
      const ids = cells.filter(c => REGION_OF[c.kind] === r).map(c => hexKey(c.q, c.r)); ids.forEach(id => { region[id] = r; });
      tilesFor(r, this.features, random, lairNumbers).forEach((t, i) => { hidden[ids[i]!] = t; });
    }
    s.moduleState[EP] = {
      region, home, council, harbors: {}, ships: [], nextShip: 1, shoals: {}, hauls: [], farms: {}, lairs: {},
      supply: Object.fromEntries(s.players.map(p => [p.id, { ...EP_RULES.supply }])),
      tracks: { lairs: {}, fish: {}, spice: {} }, bonus: {}, turn: freshTurn(), before: {}, hidden, lairNumbers: {}
    } satisfies EpState;
    s.board.robber = ''; s.deck = [];
    for (const p of s.players) give(s, p, 'gold', EP_RULES.startGold);
  }
  targetScore(): number { return EP_RULES.targets[this.scenario]!; }
  points(s: GameState, p: Player): number {
    return Object.keys(ep(s).harbors).filter(v => p.settlements.includes(v)).length + missionPoints(s, p);
  }
  /** A harbor settlement replaces its settlement, which goes back to the supply. */
  settlementPieces(s: GameState, p: Player): number { return p.settlements.filter(v => !ep(s).harbors[v]).length; }
  awards() { return { longestRoad: true, largestArmy: false }; }
  /** No cities and no development cards in this expansion. */
  cost(_s: GameState, _p: Player, item: BuildKind, base: Hand): Hand {
    return item === 'city' || item === 'development' ? { unavailable: 1 } : base;
  }
  bankRate(): number { return EP_RULES.tradeRate; }
  robberHexAllowed(): boolean { return false; }
  discardThreshold(s: GameState, p: Player): number { return s.settings.discardLimit + gold(p); }
  vertexAllowed(s: GameState, v: string, playerId: string): boolean {
    if (!vertexOk(s, v, playerId)) return false;
    if (s.phase !== 'setupSettlement') return true;
    return setupRound(s) === 1 ? isCoastal(s, v) && s.board.vertices[v]!.hexes.every(h => ep(s).home.includes(h) || s.board.hexes[h]!.terrain === 'sea')
      : s.board.vertices[v]!.hexes.some(h => ep(s).home.includes(h));
  }
  roadAllowed(s: GameState, edge: string, playerId: string): boolean {
    if (s.phase === 'setupRoad' && setupRound(s) === 1) return false;
    return s.board.edges[edge]!.hexes.every(id => vertexOkHex(s, id, playerId));
  }
  afterRoll(s: GameState): void { const state = ep(s); state.before = Object.fromEntries(s.players.map(p => [p.id, cardsOf(p) + gold(p)])); }
  afterProduction(s: GameState, total: number): void {
    const state = ep(s);
    for (const hex of Object.values(s.board.hexes)) if (hex.terrain === 'gold' && hex.number === total && state.lairs[hex.id]?.resolved)
      for (const p of s.players) give(s, p, 'gold', EP_RULES.lairGoldYield * hex.vertices.filter(v => p.settlements.includes(v)).length);
    for (const p of s.players) if (cardsOf(p) + gold(p) <= (state.before[p.id] ?? 0)) give(s, p, 'gold', 1);
  }
  beforeAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    if (action.type === 'endTurn' && s.phase === 'action' && active(s).id === actorId) resolveLairs(s, random);
  }
  afterAction(s: GameState, actorId: string, action: Action): void {
    const state = ep(s);
    if (action.type === 'placeSettlement' && s.phase === 'setupRoad' && setupRound(s) === 1) {
      state.harbors[action.vertex] = []; state.supply[actorId]!.harbors--;
    }
    if (action.type === 'endTurn') {
      for (const ship of state.ships) { ship.used = 0; ship.boosted = false; ship.paid = false; ship.stopped = false; }
      state.turn = freshTurn();
    }
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    const keys: Record<string, string[]> = {
      setupShip: ['edge'], buyShip: ['edge'], buySettler: ['target'], buyCrew: ['target'], buildHarbor: ['vertex'], move: ['ship', 'to'],
      carry: ['piece', 'from', 'to'], settle: ['ship', 'vertex'], unloadCrew: ['ship', 'hex'], loadCrew: ['ship', 'hex'], loadSpice: ['ship', 'hex'],
      loadFish: ['ship', 'hex'], deliver: ['ship'], recall: ['ship'], fish: [], chase: [], placePirate: ['hex'], goldBuy: ['resource'], goldSell: ['give'], fastGold: ['give']
    };
    const required = keys[command] ?? fail('Unknown command');
    for (const k of required) out[k] = str(raw[k]);
    if (command === 'carry' && !PIECES.includes(out.piece as Piece)) fail('Invalid command');
    if (command === 'buyShip' && raw.recall !== undefined) out.recall = str(raw.recall);
    if (command === 'move' && raw.boost === true) out.boost = true;
    if (command === 'placePirate') { for (const k of ['victim', 'stolen'] as const) if (raw[k] !== undefined) out[k] = optional(raw[k]); }
    if (command === 'fish' || command === 'chase') {
      if (Array.isArray(raw.rolls) && raw.rolls.length <= 12 && raw.rolls.every(n => Number.isInteger(n) && n >= 1 && n <= 6)) out.rolls = raw.rolls;
    }
    return out;
  }

  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const state = ep(s);
    if (command === 'setupShip') {
      if (s.phase !== 'setupRoad' || active(s).id !== actorId || setupRound(s) !== 1) fail('Not now');
      const edge = str(data.edge);
      if (!this.shipSpots(s, p, [s.setupVertex!]).includes(edge)) fail('Illegal ship location');
      this.addShip(s, p, edge, ['settler']); state.supply[actorId]!.settlers--;
      log(s, `${p.name} placed a ship with a settler.`); finishSetupPiece(s); return;
    }
    if (command === 'placePirate') { placePirate(s, p, str(data.hex), optional(data.victim), optional(data.stolen), random); return; }
    if (active(s).id !== actorId || s.phase !== 'action') fail('Not your turn');
    const ship = (): Ship => shipOf(s, str(data.ship), actorId);
    const touching = (sh: Ship, hex: string): void => { if (!touches(s, sh, hex)) fail('The ship is not next to that hex'); };
    switch (command) {
      case 'buyShip': {
        const edge = str(data.edge); const supply = state.supply[actorId]!;
        if (supply.ships === 0) { const old = shipOf(s, str(data.recall), actorId); this.removeShip(s, old); }
        if (!this.shipSpots(s, p, this.harborsOf(s, p)).includes(edge)) fail('Illegal ship location');
        pay(s, p, EP_RULES.cost.ship!); this.addShip(s, p, edge, []); log(s, `${p.name} built a ship.`); break;
      }
      case 'recall': { this.removeShip(s, ship()); log(s, `${p.name} recalled a ship.`); break; }
      case 'buySettler': case 'buyCrew': {
        const piece: Piece = command === 'buySettler' ? 'settler' : 'crew'; const supply = state.supply[actorId]!;
        if ((piece === 'settler' ? supply.settlers : supply.crews) < 1) fail('None left in the supply');
        const cargo = this.holder(s, p, str(data.target));
        if (!fits(cargo, piece)) fail('No room there');
        pay(s, p, EP_RULES.cost[piece === 'settler' ? 'settler' : 'crew']!); cargo.push(piece);
        if (piece === 'settler') supply.settlers--; else supply.crews--;
        log(s, `${p.name} bought a ${piece}.`); break;
      }
      case 'buildHarbor': {
        const v = str(data.vertex); const supply = state.supply[actorId]!;
        if (!p.settlements.includes(v) || state.harbors[v] || !isCoastal(s, v) || supply.harbors < 1) fail('Illegal harbor settlement');
        pay(s, p, EP_RULES.cost.harbor!); state.harbors[v] = []; supply.harbors--; log(s, `${p.name} built a harbor settlement.`); break;
      }
      case 'move': {
        const sh = ship(); const to = str(data.to);
        if (sh.stopped) fail('That ship has finished exploring');
        let mp = pointsOf(s, p, sh);
        if (data.boost === true) {
          if (sh.boosted || EP_RULES.boostPoints <= mp) fail('The extra move does not help'); pay(s, p, EP_RULES.cost.boost!); sh.boosted = true; mp = pointsOf(s, p, sh);
        }
        const route = reachable(s, p, sh, mp).get(to); if (!route) fail('That ship cannot get there');
        if (route!.tribute) { take(s, p, 'gold', 1); sh.paid = true; log(s, `${p.name} paid tribute to the pirate.`); }
        sh.edge = to; sh.used += route!.steps;
        if (exploreFrom(s, p, sh)) sh.stopped = true;
        break;
      }
      case 'carry': {
        const piece = data.piece as Piece; const from = this.holder(s, p, str(data.from)); const to = this.holder(s, p, str(data.to));
        const [a, b] = [str(data.from), str(data.to)]; if (a === b || !this.linked(s, a, b)) fail('Pieces move between a harbor settlement and its ship');
        const i = from.indexOf(piece); if (i < 0 || !fits(to, piece)) fail('Cannot move that piece');
        from.splice(i, 1); to.push(piece); break;
      }
      case 'settle': {
        const sh = ship(); const v = str(data.vertex);
        if (!sh.cargo.includes('settler') || !ends(s, sh.edge).includes(v) || !this.settleOk(s, p, v)) fail('Cannot settle there');
        // removeShip returns the ship and the settler aboard to the supply.
        p.settlements.push(v); this.removeShip(s, sh); log(s, `${p.name} founded a settlement.`); break;
      }
      case 'unloadCrew': {
        const sh = ship(); const hex = str(data.hex); const lair = state.lairs[hex]; touching(sh, hex);
        const i = sh.cargo.indexOf('crew'); if (!lair || lair.captured || i < 0) fail('Cannot unload there');
        sh.cargo.splice(i, 1); lair!.crews[actorId] = (lair!.crews[actorId] ?? 0) + 1;
        if (Object.values(lair!.crews).reduce((a, b) => a + b, 0) >= EP_RULES.lairCrews) { lair!.captured = true; log(s, `${p.name} helped capture a pirate lair.`); }
        break;
      }
      case 'loadCrew': {
        const sh = ship(); const hex = str(data.hex); const lair = state.lairs[hex]; touching(sh, hex);
        if (!lair?.resolved || (lair.crews[actorId] ?? 0) < 1 || !fits(sh.cargo, 'crew')) fail('Cannot load there');
        lair.crews[actorId]!--; sh.cargo.push('crew'); break;
      }
      case 'loadSpice': {
        const sh = ship(); const hex = str(data.hex); const farm = state.farms[hex]; touching(sh, hex);
        const i = sh.cargo.indexOf('crew'); if (!farm || i < 0 || farm.crews.includes(actorId) || !farm.sacks.includes(actorId)) fail('Cannot load a spice sack there');
        sh.cargo.splice(i, 1); farm!.crews.push(actorId); farm!.sacks = farm!.sacks.filter(x => x !== actorId); sh.cargo.push('spice');
        log(s, `${p.name} left a crew on a spice farm and loaded a sack.`); break;
      }
      case 'loadFish': {
        const sh = ship(); const hex = str(data.hex); touching(sh, hex);
        if (!state.hauls.includes(hex) || !fits(sh.cargo, 'fish')) fail('Cannot load there');
        state.hauls.splice(state.hauls.indexOf(hex), 1); sh.cargo.push('fish'); break;
      }
      case 'deliver': {
        const sh = ship(); if (!ends(s, sh.edge).some(v => hexOf(s, state.council).vertices.includes(v))) fail('Deliver at the Council of Catan');
        const fish = sh.cargo.filter(c => c === 'fish').length, spice = sh.cargo.filter(c => c === 'spice').length;
        if (!fish && !spice) fail('Nothing to deliver');
        sh.cargo = sh.cargo.filter(c => c !== 'fish' && c !== 'spice');
        if (fish) advance(s, 'fish', actorId, fish); if (spice) advance(s, 'spice', actorId, spice);
        log(s, `${p.name} delivered goods to the Council.`); break;
      }
      case 'fish': {
        if (!this.features.fish || state.turn.fished) fail('Cannot fish now');
        const rolls = random ? [1 + random.int(6)] : (data.rolls as number[] | undefined) ?? fail('Invalid dice');
        state.turn.fished = true;
        const hex = Object.entries(state.shoals).find(([, n]) => n === rolls[0])?.[0];
        if (hex && !state.hauls.includes(hex) && state.pirate?.hex !== hex && state.hauls.length + state.ships.filter(x => x.cargo.includes('fish')).length < EP_RULES.haulCount) { state.hauls.push(hex); log(s, `${p.name} stirred up a fish haul.`); }
        else log(s, `${p.name} caught nothing.`);
        break;
      }
      case 'chase': {
        const pirate = state.pirate; if (!pirate || pirate.owner === actorId || state.turn.chased) fail('Nothing to chase');
        const ready = mine(s, actorId).filter(x => x.used === 0 && ends(s, x.edge).some(v => hexOf(s, pirate.hex).vertices.includes(v)));
        if (!ready.length) fail('No battle-ready ship');
        const rolls = random ? ready.map(() => 1 + random.int(6)) : (data.rolls as number[] | undefined) ?? fail('Invalid dice');
        state.turn.chased = true;
        const bonus = Object.values(state.farms).filter(f => f.ability === 'pirate' && f.crews.includes(actorId));
        const wins = (n: number) => n >= EP_RULES.chaseRoll || (bonus.length >= 2 ? n >= EP_RULES.bothBonusFrom : bonus.some(f => f.bonus === n));
        if (rolls.slice(0, ready.length).some(wins)) { log(s, `${p.name} chased the pirate away.`); s.afterRobberPhase = 'action'; s.phase = 'robber'; }
        else log(s, `${p.name} failed to chase the pirate away.`);
        break;
      }
      case 'goldBuy': {
        const r = str(data.resource);
        if (!(r in p.hand) || r === 'gold' || state.turn.goldToCard >= EP_RULES.goldToCardPerTurn || amount(s.bank, r) < 1) fail('Cannot buy that');
        take(s, p, 'gold', EP_RULES.goldToCard); give(s, p, r, 1); state.turn.goldToCard++; break;
      }
      case 'goldSell': {
        const c = str(data.give); if (c === 'gold' || !(c in p.hand)) fail('Cannot sell that');
        take(s, p, c, EP_RULES.cardsToGold); if (give(s, p, 'gold', 1) === 0) fail('The bank has no gold'); break;
      }
      case 'fastGold': {
        const c = str(data.give); const allowed = farmCrews(s, p, 'gold');
        if (c === 'gold' || !(c in p.hand) || state.turn.fastGold >= allowed) fail('Cannot use Fast Gold');
        take(s, p, c, 1); give(s, p, 'gold', 1); state.turn.fastGold++; break;
      }
      default: fail('Unknown command');
    }
  }

  // ---- helpers shared by rules and legal actions ----
  private harborsOf(s: GameState, p: Player): string[] { return Object.keys(ep(s).harbors).filter(v => p.settlements.includes(v)); }
  /** Edges a new ship may take next to the given corners. */
  private shipSpots(s: GameState, _p: Player, corners: string[]): string[] {
    return [...new Set(corners.flatMap(v => shipEdgesAt(s, v)))].filter(e => !touchesFog(s, e) && shipsOn(s, e) < 2);
  }
  /** The cargo list of a harbor settlement ('harbor:<vertex>') or ship ('ship:<id>') the player owns. */
  private holder(s: GameState, p: Player, id: string): Piece[] {
    const state = ep(s);
    if (id.startsWith('harbor:')) { const v = id.slice(7); return p.settlements.includes(v) && state.harbors[v] ? state.harbors[v]! : fail('Unknown harbor settlement'); }
    if (id.startsWith('ship:')) return shipOf(s, id.slice(5), p.id).cargo;
    return fail('Unknown target');
  }
  private linked(s: GameState, a: string, b: string): boolean {
    const [h, sh] = a.startsWith('harbor:') ? [a, b] : [b, a];
    if (!h.startsWith('harbor:') || !sh.startsWith('ship:')) return false;
    const ship = ep(s).ships.find(x => x.id === sh.slice(5)); return Boolean(ship) && ends(s, ship!.edge).includes(h.slice(7));
  }
  private addShip(s: GameState, p: Player, edge: string, cargo: Piece[]): void {
    const state = ep(s); state.supply[p.id]!.ships--;
    state.ships.push({ id: `s${state.nextShip++}`, owner: p.id, edge, cargo, used: 0, boosted: false, paid: false, stopped: false });
  }
  private removeShip(s: GameState, ship: Ship): void {
    const state = ep(s); const sup = state.supply[ship.owner]!;
    sup.ships++; sup.settlers += ship.cargo.filter(c => c === 'settler').length; sup.crews += ship.cargo.filter(c => c === 'crew').length;
    state.ships = state.ships.filter(x => x !== ship);
  }
  private settleOk(s: GameState, p: Player, v: string): boolean {
    const vertex = s.board.vertices[v]!;
    return this.settlementPieces(s, p) < EP_RULES.maxSettlements && vertex.hexes.some(h => isLand(s.board.hexes[h]!.terrain)) && vertexOk(s, v, p.id) && !ownerAt(s, v)
      && vertex.edges.every(e => !ownerAt(s, neighbor(s, e, v)));
  }

  legalActions(s: GameState, playerId: string): Action[] {
    const state = ep(s); const p = player(s, playerId); const out: Action[] = [];
    if (active(s).id !== playerId) return out;
    if (s.phase === 'setupRoad' && setupRound(s) === 1) return this.shipSpots(s, p, [s.setupVertex!]).map(edge => act('setupShip', { edge }));
    if (s.phase === 'robber') {
      for (const hex of seaHexesForPirate(s)) { const v = victimsAt(s, playerId, hex); if (v.length) v.forEach(victim => out.push(act('placePirate', { hex, victim }))); else out.push(act('placePirate', { hex })); }
      return out;
    }
    if (s.phase !== 'action') return out;
    const supply = state.supply[playerId]!; const ships = mine(s, playerId); const harbors = this.harborsOf(s, p);
    const holders = [...harbors.map(v => `harbor:${v}`), ...ships.filter(x => harbors.some(v => ends(s, x.edge).includes(v))).map(x => `ship:${x.id}`)];
    const cargoOf = (id: string) => this.holder(s, p, id);
    const spots = this.shipSpots(s, p, harbors);
    if (canPay(p, EP_RULES.cost.ship!) && spots.length && (supply.ships > 0 || ships.length > 0))
      for (const edge of spots) { if (supply.ships > 0) out.push(act('buyShip', { edge })); else if (ships[0]) out.push(act('buyShip', { edge, recall: ships[0].id })); }
    for (const [piece, command, stock] of [['settler', 'buySettler', supply.settlers], ['crew', 'buyCrew', supply.crews]] as const)
      if (stock > 0 && canPay(p, EP_RULES.cost[piece]!)) for (const target of holders) if (fits(cargoOf(target), piece)) out.push(act(command, { target }));
    if (supply.harbors > 0 && canPay(p, EP_RULES.cost.harbor!)) for (const v of p.settlements) if (!state.harbors[v] && isCoastal(s, v)) out.push(act('buildHarbor', { vertex: v }));
    for (const ship of ships) {
      for (const h of harbors) if (ends(s, ship.edge).includes(h)) for (const piece of new Set([...state.harbors[h]!, ...ship.cargo])) {
        if (state.harbors[h]!.includes(piece) && fits(ship.cargo, piece)) out.push(act('carry', { piece, from: `harbor:${h}`, to: `ship:${ship.id}` }));
        if (ship.cargo.includes(piece) && fits(state.harbors[h]!, piece)) out.push(act('carry', { piece, from: `ship:${ship.id}`, to: `harbor:${h}` }));
      }
      if (!ship.stopped) {
        const base = reachable(s, p, ship, pointsOf(s, p, ship)); for (const to of base.keys()) out.push(act('move', { ship: ship.id, to }));
        if (!ship.boosted && canPay(p, EP_RULES.cost.boost!) && EP_RULES.boostPoints > pointsOf(s, p, ship))
          for (const to of reachable(s, p, { ...ship, boosted: true }, EP_RULES.boostPoints).keys()) if (!base.has(to)) out.push(act('move', { ship: ship.id, to, boost: true }));
      }
      if (ship.cargo.includes('settler')) for (const vertex of ends(s, ship.edge)) if (this.settleOk(s, p, vertex)) out.push(act('settle', { ship: ship.id, vertex }));
      const nearHex = (id: string) => touches(s, ship, id);
      for (const [hex, lair] of Object.entries(state.lairs)) if (nearHex(hex)) {
        if (!lair.captured && ship.cargo.includes('crew')) out.push(act('unloadCrew', { ship: ship.id, hex }));
        if (lair.resolved && (lair.crews[playerId] ?? 0) > 0 && fits(ship.cargo, 'crew')) out.push(act('loadCrew', { ship: ship.id, hex }));
      }
      for (const [hex, farm] of Object.entries(state.farms)) if (nearHex(hex) && ship.cargo.includes('crew') && !farm.crews.includes(playerId) && farm.sacks.includes(playerId)) out.push(act('loadSpice', { ship: ship.id, hex }));
      for (const hex of state.hauls) if (nearHex(hex) && fits(ship.cargo, 'fish')) out.push(act('loadFish', { ship: ship.id, hex }));
      if ((ship.cargo.includes('fish') || ship.cargo.includes('spice')) && nearHex(state.council)) out.push(act('deliver', { ship: ship.id }));
      if (ship.cargo.length === 0 && supply.ships === 0) out.push(act('recall', { ship: ship.id }));
    }
    if (this.features.fish && !state.turn.fished) out.push(act('fish'));
    const pirate = state.pirate;
    if (pirate && pirate.owner !== playerId && !state.turn.chased && ships.some(x => x.used === 0 && ends(s, x.edge).some(v => hexOf(s, pirate.hex).vertices.includes(v)))) out.push(act('chase'));
    const cards = Object.keys(p.hand).filter(c => c !== 'gold' && amount(p.hand, c) > 0);
    if (gold(p) >= EP_RULES.goldToCard && state.turn.goldToCard < EP_RULES.goldToCardPerTurn)
      for (const r of Object.keys(p.hand)) if (r !== 'gold' && amount(s.bank, r) > 0) out.push(act('goldBuy', { resource: r }));
    for (const c of cards) {
      if (amount(p.hand, c) >= EP_RULES.cardsToGold && amount(s.bank, 'gold') > 0) out.push(act('goldSell', { give: c }));
      if (state.turn.fastGold < farmCrews(s, p, 'gold') && amount(s.bank, 'gold') > 0) out.push(act('fastGold', { give: c }));
    }
    return out;
  }

  projectState(s: GameState, _viewerId: string): unknown {
    const { hidden, lairNumbers, before, ...open } = structuredClone(ep(s));
    void before; void lairNumbers;
    return { ...open, unexplored: Object.keys(hidden).length, features: this.features, missions: MISSIONS };
  }
}
function vertexOkHex(s: GameState, hexId: string, playerId: string): boolean {
  const h = s.board.hexes[hexId]!; const state = ep(s);
  if (h.terrain === 'fog') return false;
  if (h.terrain === 'gold') return Boolean(state.lairs[hexId]?.resolved);
  const farm = state.farms[hexId]; return !farm || farm.crews.includes(playerId);
}
export const EP_SCENARIO_IDS = Object.keys(SCENARIO_FEATURES);
