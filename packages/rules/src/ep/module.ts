import type { Hand } from '../cards.js';
import type { BuildItem } from '../constants.js';
import { BaseRuleModule } from '../extensions.js';
import { gain } from '../hands.js';
import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { active, shuffled } from '../util.js';
import { applyCommand, cleanPayload } from './commands.js';
import { EP, EP_RULES, SCENARIO_FEATURES, cardsOf, ep, freshTurn, gold, missionPoints, type EpState, type HiddenTile, type Region } from './common.js';
import { resolveLairs } from './events.js';
import { legalCommands } from './legal.js';
import { layout, hexKey, REGION_OF } from './map.js';
import { firstSetupRound, harborsOf, hexOpen, isCoastal, settlementPieces, vertexOpen } from './sea.js';

/** The face-down tiles of one unexplored region. A feature the scenario leaves out is open sea. */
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
    for (const p of s.players) gain(s, p, 'gold', EP_RULES.startGold);
  }
  targetScore(): number { return EP_RULES.targets[this.scenario]!; }
  points(s: GameState, p: Player): number {
    return harborsOf(s, p).length + missionPoints(s, p);
  }
  settlementPieces(s: GameState, p: Player): number { return settlementPieces(s, p); }
  awards() { return { longestRoad: true, largestArmy: false }; }
  /** No cities and no development cards in this expansion. */
  cost(_s: GameState, _p: Player, item: BuildItem, base: Hand): Hand {
    return item === 'city' || item === 'development' ? { unavailable: 1 } : base;
  }
  bankRate(): number { return EP_RULES.tradeRate; }
  robberHexAllowed(): boolean { return false; }
  discardThreshold(s: GameState, p: Player): number { return s.settings.discardLimit + gold(p); }
  vertexAllowed(s: GameState, v: string, playerId: string): boolean {
    if (!vertexOpen(s, v, playerId)) return false;
    if (s.phase !== 'setupSettlement') return true;
    return firstSetupRound(s) ? isCoastal(s, v) && s.board.vertices[v]!.hexes.every(h => ep(s).home.includes(h) || s.board.hexes[h]!.terrain === 'sea')
      : s.board.vertices[v]!.hexes.some(h => ep(s).home.includes(h));
  }
  roadAllowed(s: GameState, edge: string, playerId: string): boolean {
    if (s.phase === 'setupRoad' && firstSetupRound(s)) return false;
    return s.board.edges[edge]!.hexes.every(id => hexOpen(s, id, playerId));
  }
  afterRoll(s: GameState): void { const state = ep(s); state.before = Object.fromEntries(s.players.map(p => [p.id, cardsOf(p) + gold(p)])); }
  afterProduction(s: GameState, total: number): void {
    const state = ep(s);
    for (const hex of Object.values(s.board.hexes)) if (hex.terrain === 'gold' && hex.number === total && state.lairs[hex.id]?.resolved)
      for (const p of s.players) gain(s, p, 'gold', EP_RULES.lairGoldYield * hex.vertices.filter(v => p.settlements.includes(v)).length);
    for (const p of s.players) if (cardsOf(p) + gold(p) <= (state.before[p.id] ?? 0)) gain(s, p, 'gold', 1);
  }
  beforeAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    if (action.type === 'endTurn' && s.phase === 'action' && active(s).id === actorId) resolveLairs(s, random);
  }
  afterAction(s: GameState, actorId: string, action: Action): void {
    const state = ep(s);
    if (action.type === 'placeSettlement' && s.phase === 'setupRoad' && firstSetupRound(s)) {
      state.harbors[action.vertex] = []; state.supply[actorId]!.harbors--;
    }
    if (action.type === 'endTurn') {
      for (const ship of state.ships) { ship.used = 0; ship.boosted = false; ship.paid = false; ship.stopped = false; }
      state.turn = freshTurn();
    }
  }

  validateCommand(command: string, payload: unknown): unknown { return cleanPayload(command, payload); }
  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void { applyCommand(s, actorId, command, payload, random); }
  legalActions(s: GameState, playerId: string): Action[] { return legalCommands(s, playerId); }

  projectState(s: GameState, _viewerId: string): unknown {
    const { hidden, lairNumbers: _lairNumbers, before: _before, ...open } = structuredClone(ep(s));
    return { ...open, unexplored: Object.keys(hidden).length, features: this.features };
  }
}
export const EP_SCENARIO_IDS = Object.keys(SCENARIO_FEATURES);
