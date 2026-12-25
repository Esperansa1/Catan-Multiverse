import { amount, RESOURCES, sumHand, type Hand } from '../cards.js';
import { DEVELOPMENT_LABELS } from '../constants.js';
import { finishSetupPiece } from '../engine.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, Development, GameState, Player, Terrain } from '../model.js';
import { shuffle, type Random } from '../random.js';
import { active, editHex, editVertex, fail, isLand, isSetup, log, ownerAt, ownsVertex, player } from '../util.js';
import { scenarioConfig, scenarioMapBlueprint, SEAFARERS_SCENARIOS, type EdgeTokenKind, type PortType, type ScenarioConfig, type ScenarioMapInfo } from './scenarios.js';

/** Quantities of the Seafarers rules, kept in one place. */
export const SEA_RULES = {
  maxShips: 15, shipCost: { lumber: 1, wool: 1 } as Hand, goldPerSettlement: 1, goldPerCity: 2,
  shipsPerMovePerTurn: 1, devCardsOnEdges: 4
} as const;
export const SEAFARERS = 'seafarers' as const;

export interface EdgeToken { edge: string; kind: EdgeTokenKind; port?: PortType; card?: Development }
/** The module's slice of `GameState.moduleState`. Fields marked private never reach a player view. */
export interface SeaState {
  regions: Record<string, string>;
  /** Hex id of the pirate, or null when it is off the map. */
  pirate: string | null;
  homes: Record<string, string[]>;
  claimed: Record<string, string[]>;
  /** Ships built this turn; they may not move this turn. */
  built: string[];
  moved: boolean;
  /** private */ fog?: { terrain: Terrain[]; numbers: number[] };
  tokens: EdgeToken[];
  vpTokens: Record<string, number>;
  heldPorts: Record<string, PortType[]>;
  info: ScenarioMapInfo;
  /** Extra per-scenario data (villages, fortresses, wonders). */
  extra: Record<string, unknown>;
}

export const seaState = (s: Pick<GameState, 'moduleState'>): SeaState => s.moduleState[SEAFARERS] as SeaState;
export const ships = (p: Player): string[] => p.pieces.ships ?? [];
const edgeOf = (s: GameState, hexId: string, side: number): string => {
  const hex = s.board.hexes[hexId]!; const a = hex.vertices[side]!, b = hex.vertices[(side + 1) % 6]!;
  return `e:${[a, b].sort().join('|')}`;
};
export const cornerOf = (s: GameState, hexId: string, corner: number): string => s.board.hexes[hexId]!.vertices[corner]!;
export const regionOfVertex = (s: GameState, vertex: string): string | undefined => {
  const regions = seaState(s).regions;
  for (const id of s.board.vertices[vertex]!.hexes) if (regions[id]) return regions[id];
  return undefined;
};

/** Islands: connected groups of land hexes. Deserts divide an island, as the Through the Desert map needs. */
function computeRegions(s: GameState): Record<string, string> {
  const regions: Record<string, string> = {};
  const near = (hexId: string) => Object.values(s.board.edges).filter(e => e.hexes.includes(hexId)).flatMap(e => e.hexes).filter(id => id !== hexId);
  const solid = (id: string) => ['brick', 'lumber', 'wool', 'grain', 'ore', 'gold'].includes(s.board.hexes[id]!.terrain);
  let count = 0;
  for (const hex of Object.values(s.board.hexes)) {
    if (!solid(hex.id) || regions[hex.id]) continue;
    const name = `island${++count}`;
    const stack = [hex.id]; regions[hex.id] = name;
    while (stack.length) for (const n of near(stack.pop()!)) if (solid(n) && !regions[n]) { regions[n] = name; stack.push(n); }
  }
  return regions;
}
const regionSize = (sea: SeaState, region: string) => Object.values(sea.regions).filter(r => r === region).length;
function startRegions(s: GameState, config: ScenarioConfig): string[] {
  const sea = seaState(s);
  const names = [...new Set(Object.values(sea.regions))];
  if (config.start === 'any') return names;
  const biggest = Math.max(...names.map(n => regionSize(sea, n)));
  return names.filter(n => config.start === 'largest' ? regionSize(sea, n) === biggest : regionSize(sea, n) >= LARGE_ISLAND_HEXES);
}
const LARGE_ISLAND_HEXES = 5;

// ---- ships --------------------------------------------------------------------------------

const shipAt = (s: GameState, edge: string) => s.players.find(p => ships(p).includes(edge));
const edgeHasSea = (s: GameState, edge: string) => s.board.edges[edge]!.hexes.some(id => s.board.hexes[id]!.terrain === 'sea');
const touchesPirate = (s: GameState, edge: string) => { const pirate = seaState(s).pirate; return pirate !== null && s.board.edges[edge]!.hexes.includes(pirate); };
const joinsPlayer = (s: GameState, p: Player, edge: string, mine: readonly string[]) => {
  const e = s.board.edges[edge]!;
  return [e.a, e.b].some(v => ownsVertex(p, v) || (!ownerAt(s, v) && s.board.vertices[v]!.edges.some(id => id !== edge && mine.includes(id))));
};
/** True when a ship of `p` could stand on `edge`, given the player's other ships (`mine`). */
export function shipEdgeLegal(s: GameState, p: Player, edge: string, mine: readonly string[]): boolean {
  const roadOwner = s.players.some(x => x.roads.includes(edge));
  return edgeHasSea(s, edge) && !roadOwner && !shipAt(s, edge) && !touchesPirate(s, edge) && joinsPlayer(s, p, edge, mine)
    && extrasFor(s).shipEdgeAllowed?.(s, p, edge, mine) !== false;
}
/** Edges where `p` could place a new ship now (cost and phase are checked elsewhere). */
export function legalShipEdges(s: GameState, p: Player): string[] {
  if (ships(p).length >= SEA_RULES.maxShips) return [];
  const mine = ships(p);
  return Object.keys(s.board.edges).filter(edge => shipEdgeLegal(s, p, edge, mine)
    && (s.phase !== 'setupRoad' || s.board.edges[edge]!.a === s.setupVertex || s.board.edges[edge]!.b === s.setupVertex));
}
function inLockedLine(s: GameState, p: Player, from: string): boolean {
  const mine = new Set(ships(p)); const seen = new Set([from]); const stack = [from]; const buildings = new Set<string>();
  while (stack.length) {
    const e = s.board.edges[stack.pop()!]!;
    for (const v of [e.a, e.b]) {
      if (ownsVertex(p, v)) buildings.add(v);
      for (const id of s.board.vertices[v]!.edges) if (mine.has(id) && !seen.has(id)) { seen.add(id); stack.push(id); }
    }
  }
  return buildings.size >= 2;
}
/** Ships the player may move this turn, by the ship rules. */
export function movableShips(s: GameState, p: Player): string[] {
  const sea = seaState(s);
  if (sea.moved || s.phase !== 'action' || active(s).id !== p.id) return [];
  const mine = ships(p);
  return mine.filter(from => {
    if (sea.built.includes(from) || touchesPirate(s, from) || extrasFor(s).shipLocked?.(s, p, from)) return false;
    const e = s.board.edges[from]!;
    const open = [e.a, e.b].some(v => !ownsVertex(p, v) && !s.board.vertices[v]!.edges.some(id => id !== from && mine.includes(id)));
    return open && !inLockedLine(s, p, from);
  });
}
export const shipTargets = (s: GameState, p: Player, from: string): string[] => {
  const rest = ships(p).filter(id => id !== from);
  return Object.keys(s.board.edges).filter(edge => edge !== from && shipEdgeLegal(s, p, edge, rest));
};

// ---- tokens, ports, fog --------------------------------------------------------------------------------

const bankTotal = (s: GameState) => RESOURCES.reduce((n, r) => n + amount(s.bank, r), 0);
function addPending(s: GameState, playerId: string, count: number): void {
  const need = Math.min(count, bankTotal(s));
  if (need > 0) s.pending.push({ id: s.nextPendingId++, kind: 'gold', player: playerId, count: need });
}
/** A port token goes next to a coastal settlement or city of the player, one edge from any other port. */
function placePorts(s: GameState, p: Player): void {
  const sea = seaState(s);
  const held = sea.heldPorts[p.id] ?? [];
  while (held.length) {
    const spot = [...p.settlements, ...p.cities].flatMap(v => s.board.vertices[v]!.edges).map(id => s.board.edges[id]!).find(e =>
      e.hexes.some(h => isLand(s.board.hexes[h]!.terrain)) && (e.hexes.length === 1 || e.hexes.some(h => !isLand(s.board.hexes[h]!.terrain)))
      && !s.board.vertices[e.a]!.port && !s.board.vertices[e.b]!.port);
    if (!spot) break;
    const type = held.shift()!;
    editVertex(s, spot.a).port = type; editVertex(s, spot.b).port = type;
    log(s, `${p.name} placed a ${type === 'any' ? '3:1' : `2:1 ${type}`} port.`);
  }
  sea.heldPorts[p.id] = held;
}
function takeTokens(s: GameState, p: Player, edge: string): void {
  const sea = seaState(s);
  const hit = sea.tokens.find(t => t.edge === edge);
  if (!hit) return;
  sea.tokens = sea.tokens.filter(t => t !== hit);
  if (hit.kind === 'vp') { sea.vpTokens[p.id] = (sea.vpTokens[p.id] ?? 0) + 1; log(s, `${p.name} took a victory point token.`); }
  else if (hit.kind === 'development') { p.development.push(hit.card!); p.newDevelopment.push(hit.card!); log(s, `${p.name} took a development card.`); log(s, `You drew a ${DEVELOPMENT_LABELS[hit.card!]} card.`, [p.id]); }
  else { (sea.heldPorts[p.id] ??= []).push(hit.port ?? 'any'); placePorts(s, p); }
}
/** Reveal every fog space at the ends of an edge the player just built on. */
function revealFog(s: GameState, p: Player, edge: string): void {
  const sea = seaState(s);
  if (!sea.fog) return;
  const e = s.board.edges[edge]!;
  for (const v of [e.a, e.b]) for (const id of s.board.vertices[v]!.hexes) {
    if (s.board.hexes[id]!.terrain !== 'fog') continue;
    const hex = editHex(s, id);
    const terrain = sea.fog.terrain.shift();
    if (!terrain) { hex.terrain = 'sea'; continue; }
    hex.terrain = terrain;
    if (terrain === 'sea') { log(s, `${p.name} discovered open sea.`); continue; }
    hex.number = sea.fog.numbers.shift() ?? null;
    log(s, `${p.name} discovered ${terrain === 'gold' ? 'a gold field' : `${terrain} land`} (${hex.number ?? 'no number'}).`);
    if (terrain === 'gold') addPending(s, p.id, 1);
    else if (amount(s.bank, terrain) > 0) { s.bank[terrain] = amount(s.bank, terrain) - 1; p.hand[terrain] = amount(p.hand, terrain) + 1; }
  }
}
function afterShipChange(s: GameState, p: Player, edge: string): void {
  revealFog(s, p, edge); takeTokens(s, p, edge); extrasFor(s).afterShipChange?.(s, p, edge);
}

// ---- scenario extras --------------------------------------------------------------------------------

/** Scenario-specific rules. A scenario file fills in what it needs; every field is optional. */
export interface ScenarioRules {
  initialize?(s: GameState, random: Random): void;
  vertexAllowed?(s: GameState, vertex: string, playerId: string): boolean;
  robberHexAllowed?(s: GameState, hex: string): boolean;
  shipEdgeAllowed?(s: GameState, p: Player, edge: string, mine: readonly string[]): boolean;
  shipLocked?(s: GameState, p: Player, edge: string): boolean;
  afterShipChange?(s: GameState, p: Player, edge: string): void;
  setupOrder?(s: GameState): number[];
  points?(s: GameState, p: Player): number;
  winCheck?(s: GameState, current: Player): boolean | undefined;
  afterAction?(s: GameState, actorId: string, action: Action, random?: Random): void;
  beforeAction?(s: GameState, actorId: string, action: Action, random?: Random): void;
  afterRoll?(s: GameState, dice: number[], random?: Random): void;
  onKnight?(s: GameState, playerId: string): boolean;
  developmentPlayable?(s: GameState, p: Player, card: Development): boolean;
  /** What the pirate may take from a player: 'card' and/or 'cloth'. Default: a card when they hold any. */
  stealOptions?(s: GameState, victim: Player): string[];
  stealCloth?(s: GameState, thief: Player, victim: Player): void;
  legalActions?(s: GameState, playerId: string): Action[];
  apply?(s: GameState, actorId: string, command: string, payload: Record<string, unknown>, random?: Random): boolean;
  validate?(command: string, payload: Record<string, unknown>): Record<string, unknown> | undefined;
  project?(s: GameState, viewerId: string, view: Record<string, unknown>): void;
  afterProduction?(s: GameState, total: number): void;
  /** Extra cards a player may steal from a player when the pirate lands (cloth). */
  canMovePirate?(s: GameState, p: Player): boolean;
  /** Replaces the base roll (pirate fleet). */
  rollTotal?(s: GameState, dice: number[]): number | undefined;
  nextTurn?(s: GameState): ReturnType<NonNullable<import('../extensions.js').RuleHooks['nextTurn']>>;
  endOfTurn?(s: GameState): void;
}
const EXTRAS = new Map<string, ScenarioRules>();
export const registerScenarioRules = (scenario: string, rules: ScenarioRules): void => { EXTRAS.set(scenario, rules); };
const NO_EXTRAS: ScenarioRules = {};
function extrasFor(s: Pick<GameState, 'scenarioId'>): ScenarioRules { return EXTRAS.get(s.scenarioId) ?? NO_EXTRAS; }

// ---- pirate --------------------------------------------------------------------------------

/** Players who could be robbed when the pirate lands on `hex`: those with a ship on one of its edges. */
function pirateVictims(s: GameState, hex: string, actor: string): string[] {
  const edges = Object.values(s.board.edges).filter(e => e.hexes.includes(hex)).map(e => e.id);
  return s.players.filter(p => p.id !== actor && stealOptions(s, p).length > 0 && edges.some(e => ships(p).includes(e))).map(p => p.id);
}
const stealOptions = (s: GameState, victim: Player): string[] => extrasFor(s).stealOptions?.(s, victim) ?? (sumHand(victim.hand) > 0 ? ['card'] : []);
const seaHexes = (s: GameState) => Object.values(s.board.hexes).filter(h => h.terrain === 'sea').map(h => h.id);

// ---- the module --------------------------------------------------------------------------------

function goldChoices(count: number): Hand[] {
  const out: Hand[] = [];
  const build = (left: number, from: number, hand: Hand) => {
    if (left === 0) { out.push({ ...hand }); return; }
    for (let i = from; i < RESOURCES.length; i++) { hand[RESOURCES[i]!] = (hand[RESOURCES[i]!] ?? 0) + 1; build(left - 1, i, hand); hand[RESOURCES[i]!]! -= 1; if (!hand[RESOURCES[i]!]) delete hand[RESOURCES[i]!]; }
  };
  build(count, 0, {});
  return out;
}
const MAX_GOLD_CHOICES = 40;
const FOG_RESOLUTION = 1_000_000;

class SeafarersModule extends BaseRuleModule {
  readonly id = SEAFARERS;
  readonly scenarios = SEAFARERS_SCENARIOS;

  initialize(s: GameState, random: Random): void {
    const config = scenarioConfig(s.scenarioId);
    const { info } = scenarioMapBlueprint(s.scenarioId, s.players.length, s.seed);
    const sea: SeaState = { regions: {}, pirate: config.pirate ? info.pirate ?? seaHexes(s)[0] ?? null : null, homes: {}, claimed: {}, built: [], moved: false,
      tokens: [], vpTokens: {}, heldPorts: {}, info, extra: {} };
    s.moduleState[SEAFARERS] = sea;
    sea.regions = computeRegions(s);
    const fog = config.fog?.[s.players.length];
    if (fog) {
      const unit = () => random.int(FOG_RESOLUTION) / FOG_RESOLUTION;
      sea.fog = { terrain: shuffle(fog.terrain, unit), numbers: shuffle(fog.numbers, unit) };
    }
    for (const token of info.edgeTokens) {
      const entry: EdgeToken = { edge: edgeOf(s, token.hex, token.side), kind: token.kind, port: token.port };
      if (token.kind === 'development') entry.card = s.deck.shift();
      sea.tokens.push(entry);
    }
    extrasFor(s).initialize?.(s, random);
  }

  rollTotal(s: GameState, dice: number[]): number | undefined { return extrasFor(s).rollTotal?.(s, dice); }
  setupOrder(s: GameState): number[] | undefined { return extrasFor(s).setupOrder?.(s); }
  targetScore(s: GameState): number { return scenarioConfig(s.scenarioId).target; }
  awards(s: GameState) { const c = scenarioConfig(s.scenarioId); return { longestRoad: c.longestRoad, largestArmy: c.largestArmy }; }
  points(s: GameState, p: Player): number {
    const sea = seaState(s);
    return (sea.claimed[p.id]?.length ?? 0) * scenarioConfig(s.scenarioId).islandBonus + (sea.vpTokens[p.id] ?? 0) + (extrasFor(s).points?.(s, p) ?? 0);
  }
  winCheck(s: GameState, current: Player): boolean | undefined { return extrasFor(s).winCheck?.(s, current); }
  routeEdges(_s: GameState, p: Player): string[] { return ships(p); }
  edgeOccupied(s: GameState, edge: string): boolean { return Boolean(shipAt(s, edge)); }
  robberHexAllowed(s: GameState, hex: string): boolean { return extrasFor(s).robberHexAllowed?.(s, hex) !== false; }
  vertexAllowed(s: GameState, vertex: string, playerId: string): boolean {
    const config = scenarioConfig(s.scenarioId);
    if (s.phase === 'setupSettlement' && !startRegions(s, config).includes(regionOfVertex(s, vertex) ?? '')) return false;
    return extrasFor(s).vertexAllowed?.(s, vertex, playerId) !== false;
  }

  afterProduction(s: GameState, total: number): void {
    for (const hex of Object.values(s.board.hexes)) {
      if (hex.terrain !== 'gold' || hex.number !== total || hex.id === s.board.robber) continue;
      for (const p of s.players) {
        const owed = hex.vertices.reduce((n, v) => n + (p.cities.includes(v) ? SEA_RULES.goldPerCity : p.settlements.includes(v) ? SEA_RULES.goldPerSettlement : 0), 0);
        if (owed) addPending(s, p.id, owed);
      }
    }
    // One decision per player, however many gold hexes paid.
    const merged = new Map<string, number>();
    for (const d of s.pending.filter(d => d.kind === 'gold')) merged.set(d.player, (merged.get(d.player) ?? 0) + (d.count ?? 0));
    s.pending = s.pending.filter(d => d.kind !== 'gold');
    for (const [playerId, count] of merged) addPending(s, playerId, count);
    extrasFor(s).afterProduction?.(s, total);
  }

  beforeAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    if (s.pending.some(d => d.kind === 'gold') && !(action.type === 'extension' && action.command === 'chooseGold')) fail('Choose gold resources first');
    extrasFor(s).beforeAction?.(s, actorId, action, random);
  }
  afterRoll(s: GameState, dice: number[], random?: Random): void { extrasFor(s).afterRoll?.(s, dice, random); }
  onKnight(s: GameState, playerId: string): boolean { return extrasFor(s).onKnight?.(s, playerId) === true; }
  developmentPlayable(s: GameState, p: Player, card: Development): boolean { return extrasFor(s).developmentPlayable?.(s, p, card) !== false; }

  afterAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    const sea = seaState(s);
    const p = player(s, actorId);
    if (action.type === 'placeSettlement') {
      const region = regionOfVertex(s, action.vertex);
      if (isSetupAfter(s)) { if (region) sea.homes[p.id] = [...new Set([...(sea.homes[p.id] ?? []), region])]; }
      else if (region) {
        const config = scenarioConfig(s.scenarioId);
        const home = config.homeFromSetup ? sea.homes[p.id] ?? [] : [largestRegion(sea)];
        const claimed = sea.claimed[p.id] ??= [];
        if (config.islandBonus && !home.includes(region) && !claimed.includes(region)) {
          claimed.push(region); log(s, `${p.name} settled a new island and earns ${config.islandBonus} extra point${config.islandBonus === 1 ? '' : 's'}.`);
        }
      }
    }
    if (action.type === 'placeRoad') { revealFog(s, p, action.edge); extrasFor(s).afterShipChange?.(s, p, action.edge); }
    if (action.type === 'placeSettlement' || action.type === 'upgradeCity') placePorts(s, p);
    if (action.type === 'endTurn') { sea.built = []; sea.moved = false; extrasFor(s).endOfTurn?.(s); }
    extrasFor(s).afterAction?.(s, actorId, action, random);
  }

  projectState(s: GameState, viewerId: string): unknown {
    const sea = seaState(s);
    const view: Record<string, unknown> = { ...structuredClone(sea) };
    delete view.fog; delete view.info;
    view.fogRemaining = sea.fog?.terrain.length ?? 0;
    view.tokens = sea.tokens.map(t => ({ edge: t.edge, kind: t.kind, port: t.port }));
    const viewer = s.players.find(p => p.id === viewerId);
    // A spectator has no ships to move.
    view.shipMoves = viewer ? Object.fromEntries(movableShips(s, viewer).map(from => [from, shipTargets(s, viewer, from)])) : {};
    extrasFor(s).project?.(s, viewerId, view);
    return view;
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => typeof v === 'string' && v.length < 200 ? v : fail('Invalid command');
    switch (command) {
      case 'buildShip': return { edge: str(raw.edge) };
      case 'moveShip': return { from: str(raw.from), to: str(raw.to) };
      case 'movePirate': return { hex: raw.hex === null ? null : str(raw.hex), ...(raw.victim ? { victim: str(raw.victim) } : {}), ...(raw.take === 'cloth' ? { take: 'cloth' } : {}) };
      case 'chooseGold': {
        const cards = (raw.cards ?? {}) as Record<string, unknown>; const out: Hand = {};
        for (const [id, n] of Object.entries(cards)) { if (!(RESOURCES as readonly string[]).includes(id) || !Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > 99) fail('Invalid cards'); if (n) out[id] = n as number; }
        return { cards: out };
      }
      default: for (const rules of EXTRAS.values()) { const clean = rules.validate?.(command, raw); if (clean) return clean; } return fail('Unknown command');
    }
  }

  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const p = player(s, actorId), sea = seaState(s), data = payload as Record<string, unknown>;
    const onTurn = active(s).id === actorId;
    switch (command) {
      case 'buildShip': {
        const edge = data.edge as string;
        const setup = s.phase === 'setupRoad';
        if (!onTurn || !(setup || s.phase === 'action' || (s.phase === 'roll' && s.freeRoads > 0)) || !legalShipEdges(s, p).includes(edge)) fail('Illegal ship location');
        if (!setup) {
          if (s.freeRoads > 0) s.freeRoads--;
          else { for (const [id, n] of Object.entries(SEA_RULES.shipCost)) { if (amount(p.hand, id) < n) fail('Insufficient cards'); } for (const [id, n] of Object.entries(SEA_RULES.shipCost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; } }
        }
        (p.pieces.ships ??= []).push(edge); sea.built.push(edge);
        log(s, `${p.name} built a ship.`);
        afterShipChange(s, p, edge);
        if (setup) finishSetupPiece(s);
        break;
      }
      case 'moveShip': {
        const from = data.from as string, to = data.to as string;
        if (!movableShips(s, p).includes(from) || !shipTargets(s, p, from).includes(to)) fail('Illegal ship move');
        p.pieces.ships = ships(p).map(id => id === from ? to : id); sea.moved = true;
        log(s, `${p.name} moved a ship.`);
        afterShipChange(s, p, to);
        break;
      }
      case 'movePirate': {
        const hex = data.hex as string | null;
        if (!onTurn || s.phase !== 'robber' || !scenarioConfig(s.scenarioId).pirate || hex === sea.pirate) fail('Illegal pirate move');
        if (extrasFor(s).canMovePirate?.(s, p) === false) fail('The pirate cannot move yet');
        if (hex !== null && s.board.hexes[hex]?.terrain !== 'sea') fail('Illegal pirate move');
        if (hex === null && sea.pirate === null) fail('Illegal pirate move');
        const victims = hex === null ? [] : pirateVictims(s, hex, actorId);
        const victim = data.victim as string | undefined;
        if (victims.length && (!victim || !victims.includes(victim))) fail('Choose an adjacent player');
        if (!victims.length && victim) fail('No player to rob');
        sea.pirate = hex; log(s, `${p.name} moved the pirate.`);
        if (victim && data.take === 'cloth') {
          if (!stealOptions(s, player(s, victim)).includes('cloth')) fail('No cloth to take');
          extrasFor(s).stealCloth!(s, p, player(s, victim));
        } else if (victim) {
          const target = player(s, victim);
          const stolen = random ? pickCard(target.hand, random) : data.stolen as string;
          if (!stolen || amount(target.hand, stolen) < 1) fail('Invalid stolen card');
          target.hand[stolen] = amount(target.hand, stolen) - 1; p.hand[stolen] = amount(p.hand, stolen) + 1;
          log(s, `${p.name} stole a card from ${target.name}.`);
          log(s, `${p.name} took 1 ${stolen} from ${target.name}.`, [p.id, target.id]);
        }
        s.phase = s.afterRobberPhase; s.robberVictims = []; break;
      }
      case 'chooseGold': {
        const owed = s.pending.find(d => d.kind === 'gold' && d.player === actorId);
        if (!owed) fail('No gold to choose');
        const cards = data.cards as Hand;
        const need = Math.min(owed!.count ?? 0, bankTotal(s));
        if (sumHand(cards) !== need) fail('Wrong number of cards');
        for (const [id, n] of Object.entries(cards)) if (amount(s.bank, id) < n) fail('Bank lacks resource');
        for (const [id, n] of Object.entries(cards)) { s.bank[id] = amount(s.bank, id) - n; p.hand[id] = amount(p.hand, id) + n; }
        s.pending = s.pending.filter(d => d.id !== owed!.id);
        log(s, `${p.name} chose gold resources.`); break;
      }
      default: if (!extrasFor(s).apply?.(s, actorId, command, data, random)) fail('Unknown command');
    }
  }

  legalActions(s: GameState, playerId: string): Action[] {
    const p = player(s, playerId), sea = seaState(s);
    const act = (command: string, payload: unknown): Action => ({ type: 'extension', module: SEAFARERS, command, payload });
    const out: Action[] = [];
    const owed = s.pending.find(d => d.kind === 'gold' && d.player === playerId);
    if (owed) {
      const need = Math.min(owed.count ?? 0, bankTotal(s));
      const choices = goldChoices(need).filter(c => Object.entries(c).every(([id, n]) => amount(s.bank, id) >= n)).slice(0, MAX_GOLD_CHOICES);
      return choices.map(cards => act('chooseGold', { cards }));
    }
    if (s.pending.some(d => d.kind === 'gold')) return [];
    if (active(s).id === playerId) {
      const setup = s.phase === 'setupRoad';
      const canPay = setup || s.freeRoads > 0 || Object.entries(SEA_RULES.shipCost).every(([id, n]) => amount(p.hand, id) >= n);
      if (canPay && (setup || s.phase === 'action' || (s.phase === 'roll' && s.freeRoads > 0))) for (const edge of legalShipEdges(s, p)) out.push(act('buildShip', { edge }));
      for (const from of movableShips(s, p)) for (const to of shipTargets(s, p, from)) out.push(act('moveShip', { from, to }));
      if (s.phase === 'robber' && scenarioConfig(s.scenarioId).pirate && extrasFor(s).canMovePirate?.(s, p) !== false) {
        const options: (string | null)[] = seaHexes(s).filter(id => id !== sea.pirate);
        if (sea.pirate !== null) options.push(null);
        for (const hex of options) {
          const victims = hex === null ? [] : pirateVictims(s, hex, playerId);
          if (victims.length) for (const victim of victims) for (const take of stealOptions(s, player(s, victim)))
            out.push(act('movePirate', { hex, victim, ...(take === 'cloth' ? { take } : {}) }));
          else out.push(act('movePirate', { hex }));
        }
      }
    }
    out.push(...(extrasFor(s).legalActions?.(s, playerId) ?? []));
    return out;
  }
}
const isSetupAfter = (s: GameState) => isSetup(s);
const largestRegion = (sea: SeaState): string => {
  const names = [...new Set(Object.values(sea.regions))];
  return names.sort((a, b) => regionSize(sea, b) - regionSize(sea, a))[0] ?? '';
};
function pickCard(hand: Hand, random: Random): string {
  const cards = Object.entries(hand).flatMap(([id, n]) => Array<string>(n).fill(id));
  return cards[random.int(cards.length)]!;
}
export const seafarersModule = new SeafarersModule();
