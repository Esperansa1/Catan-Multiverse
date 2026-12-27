import type { Action, Development, Expansion, GameState, Phase, Player } from './model.js';
import type { Hand } from './cards.js';
import type { Random } from './random.js';
import { fail } from './util.js';

export interface ExpansionDescription {
  id: Expansion;
  name: string;
  scenarios: readonly string[];
  playable: boolean;
  /** Most players the expansion supports (default: the game maximum). */
  maxPlayers?: number;
}

export const EXPANSIONS: readonly ExpansionDescription[] = [
  { id: 'seafarers', name: 'Seafarers', scenarios: ['headingForNewShores','fourIslands','fogIslands','throughTheDesert','forgottenTribe','clothForCatan','pirateIslands','wondersOfCatan','newWorld'], playable: true },
  { id: 'citiesKnights', name: 'Cities & Knights', scenarios: ['citiesKnights'], playable: true },
  { id: 'tradersBarbarians', name: 'Traders & Barbarians', scenarios: ['fishermen','rivers','caravans','barbarianAttack','tradersBarbarians'], playable: true },
  { id: 'explorersPirates', name: 'Explorers & Pirates', scenarios: ['landHo','pirateLairs','fishForCatan','spicesForCatan','explorersPirates'], playable: true }
];

export type BuildKind = 'road' | 'settlement' | 'city' | 'development';

/**
 * Rule points a module may override. Every hook is optional: for a single value the last
 * module that answers wins (expansions come after the base game), and for sums all answers add up.
 */
export interface RuleHooks {
  /** Dice rolled at the start of a turn. Base: two six-sided dice. */
  rollDice?(state: GameState, random: Random): number[];
  /** The number that produces resources, from a roll. */
  rollTotal?(state: GameState, dice: number[]): number | undefined;
  /** Extra production after the normal payout (gold fields, commodities...). */
  afterProduction?(state: GameState, total: number): void;
  /** Cost of a build, given the base cost. */
  cost?(state: GameState, player: Player, item: BuildKind, base: Hand): Hand;
  /** Points a player scores from this module. */
  points?(state: GameState, player: Player): number;
  targetScore?(state: GameState): number;
  /** Player indexes in the order they place during setup. */
  setupOrder?(state: GameState): number[] | undefined;
  /** Players the robber may rob after moving to `hex`. */
  robberTargets?(state: GameState, hex: string, actor: string): string[];
  /** Where the game goes when a player ends their turn (for example a special building phase). */
  nextTurn?(state: GameState): { turn: number; phase: Phase; partnerOf?: number } | undefined;
  /** False while players may not trade with each other. */
  canTradeWithPlayers?(state: GameState): boolean;
  /** Edges a player owns beyond roads (ships); they count toward the longest route. */
  routeEdges?(state: GameState, player: Player): string[];
  /** Edges that act exactly like the player's roads: they join roads and count for the longest route (bridges). */
  roadLikeEdges?(state: GameState, player: Player): string[];
  /** Length an edge adds to the longest route (default 1; a road with a wagon counts 2). */
  edgeLength?(state: GameState, player: Player, edge: string): number | undefined;
  /** True when an edge holds a piece that blocks a road. */
  edgeOccupied?(state: GameState, edge: string): boolean;
  /** Extra legal actions for a player. */
  legalActions?(state: GameState, playerId: string): Action[];
  /** Check and clean the payload of one of the module's commands. */
  validateCommand?(command: string, payload: unknown): unknown;
  /** False when a settlement may not stand on this corner (restricted islands, markers). Any module may veto. */
  vertexAllowed?(state: GameState, vertex: string, playerId: string): boolean;
  /** False when a road may not be built on this edge (unexplored or guarded hexes, setup ships). Any module may veto. */
  roadAllowed?(state: GameState, edge: string, playerId: string): boolean;
  /** False when a hex pays no resources (conquered hexes). Any module may veto. */
  hexProduces?(state: GameState, hex: string): boolean;
  /** False when the port at this corner cannot be used (conquered buildings). Any module may veto. */
  portActive?(state: GameState, vertex: string): boolean;
  /** False when the robber may not move to this hex. Any module may veto. */
  robberHexAllowed?(state: GameState, hex: string): boolean;
  /** Which awards the scenario uses. Base: both. */
  awards?(state: GameState): { longestRoad: boolean; largestArmy: boolean };
  /** Runs right after the dice are known and before production or a 7 (the pirate fleet moves here). */
  afterRoll?(state: GameState, dice: number[], random?: Random): void;
  /** Called when a Knight card is played. Return true when the module handled it, so no robber move follows. */
  onKnight?(state: GameState, playerId: string): boolean;
  /** False while this development card may not be played. Any module may veto. */
  developmentPlayable?(state: GameState, player: Player, card: Development): boolean;
  /** Cards a city collects from a producing hex of this terrain. Base: two of the hex's resource. */
  cityYield?(state: GameState, terrain: string): string[] | undefined;
  /** Hand size above which a player discards on a 7. Base: 7. */
  discardThreshold?(state: GameState, player: Player): number | undefined;
  /** Settlement pieces on the board, counted against the supply. Base: every settlement corner. */
  settlementPieces?(state: GameState, player: Player): number | undefined;
  /** Bank trade rate for giving this card; the lowest answer wins. */
  bankRate?(state: GameState, player: Player, give: string): number | undefined;
  /** False while the active player may not end the turn (too many progress cards). Any module may veto. */
  canEndTurn?(state: GameState): boolean;
  /** What the active player still has to do before the turn can end; a turn timer picks one of these. */
  owedActions?(state: GameState): Action[];
  /** False while a 7 does not move the robber. Any module may veto. */
  robberActive?(state: GameState): boolean;
  /** Replaces the default "points reach the target" win test for the player whose turn it is. */
  winCheck?(state: GameState, current: Player): boolean | undefined;
}

export interface RuleModule extends RuleHooks {
  readonly id: Expansion;
  readonly scenarios: readonly string[];
  /** Called once when a game is created. `random` is the server-only source, used for hidden stacks. */
  initialize(state: GameState, random: Random): void;
  beforeAction(state: GameState, actorId: string, action: Action, random?: Random): void;
  afterAction(state: GameState, actorId: string, action: Action, random?: Random): void;
  applyExtensionAction(state: GameState, actorId: string, command: string, payload: unknown, random?: Random): void;
  projectState(state: GameState, viewerId: string): unknown;
}

export abstract class BaseRuleModule implements RuleModule {
  abstract readonly id: Expansion;
  abstract readonly scenarios: readonly string[];
  initialize(_state: GameState, _random: Random): void {}
  beforeAction(_state: GameState, _actorId: string, _action: Action, _random?: Random): void {}
  afterAction(_state: GameState, _actorId: string, _action: Action, _random?: Random): void {}
  applyExtensionAction(_state: GameState, _actorId: string, _command: string, _payload: unknown, _random?: Random): void {
    throw new Error('Expansion action unavailable');
  }
  projectState(_state: GameState, _viewerId: string): unknown { return undefined; }
  validateCommand(_command: string, _payload: unknown): unknown { throw new Error('Unknown command'); }
}

/** An expansion may register several modules, one per scenario (Traders & Barbarians); a game uses the one for its scenario. */
const modules = new Map<Expansion, RuleModule[]>();
export function registerRuleModule(module: RuleModule): void {
  const same = modules.get(module.id) ?? [];
  if (same.some(m => m.scenarios.some(sc => module.scenarios.includes(sc)))) throw new Error(`Rule module already registered: ${module.id}`);
  modules.set(module.id, [...same, module]); registrations++;
}
let registrations = 0;
/** Changes whenever a module is registered, so anything cached from the registry knows to rebuild. */
export const moduleRegistrations = (): number => registrations;
/** The expansion modules of a game. A game uses at most one expansion. */
export function configuredModules(expansions: Expansion[], scenarioId: string): RuleModule[] {
  if (expansions.length > 1) throw new Error('A game uses at most one expansion');
  const selected = expansions.map(id => {
    const list = modules.get(id);
    if (!list) throw new Error(`Expansion not implemented: ${id}`);
    return list.find(module => module.scenarios.includes(scenarioId)) ?? fail('Scenario unavailable');
  });
  return selected;
}
/** True when an expansion may be chosen in the lobby: registered and marked playable. */
export const isPlayableExpansion = (id: Expansion): boolean =>
  modules.has(id) && EXPANSIONS.some(entry => entry.id === id && entry.playable);
