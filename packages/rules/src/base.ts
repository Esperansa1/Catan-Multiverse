import { COST, GAME_RULES, HOUSE_RULES, type BuildItem } from './constants.js';
import { sumHand, type Hand } from './cards.js';
import { moduleFor, type RuleHooks, type RuleModule } from './extensions.js';
import type { Action, Development, GameState, Player } from './model.js';
import type { Random } from './random.js';
import { isLand, ownsVertex, shuffled } from './util.js';

const DICE_OUTCOMES = GAME_RULES.diceSides * GAME_RULES.diceSides;
/**
 * The two production dice. With the balanced-dice house rule they come from a shuffled deck of all 36 outcomes,
 * reshuffled when only a few remain; the deck lives in server-only state.
 */
export function productionDice(s: GameState, random: Random): number[] {
  if (!s.settings.balancedDice) return Array.from({ length: GAME_RULES.baseDiceCount }, () => 1 + random.int(GAME_RULES.diceSides));
  if (!s.diceDeck || s.diceDeck.length <= HOUSE_RULES.balancedDiceReshuffleAt) {
    s.diceDeck = shuffled(Array.from({ length: DICE_OUTCOMES }, (_, i) => i), random);
  }
  const outcome = s.diceDeck.pop()!;
  return [1 + Math.floor(outcome / GAME_RULES.diceSides), 1 + outcome % GAME_RULES.diceSides];
}
/** Points a player shows on the table, without hidden victory point cards. */
export const visiblePoints = (s: GameState, p: Player): number => p.victoryPoints - hooksFor(s).hiddenPoints(s, p);
/** Friendly robber: only points other players can see count (victory point cards stay hidden). */
const friendlyRobberSpares = (s: GameState, hex: string) => s.board.hexes[hex]!.vertices.some(v =>
  s.players.some(p => ownsVertex(p, v) && visiblePoints(s, p) <= HOUSE_RULES.friendlyRobberMaxPoints));

/** The number a roll stands for: the two production dice, without an expansion's third. */
export const rollTotal = (dice: readonly number[]): number => dice.slice(0, GAME_RULES.baseDiceCount).reduce((a, b) => a + b, 0);
/** Players the robber may rob after moving to `hex`. */
export const robberTargets = (s: GameState, hex: string, actor: string): string[] =>
  s.players.filter(p => p.id !== actor && sumHand(p.hand) > 0 && s.board.hexes[hex]!.vertices.some(v => ownsVertex(p, v))).map(p => p.id);
const victoryPointCards = (p: Player): number => p.development.filter(d => d === 'victoryPoint').length;
const basePoints = (s: GameState, p: Player): number =>
  p.settlements.length + p.cities.length * GAME_RULES.cityPoints + victoryPointCards(p)
  + (s.longestRoad === p.id ? GAME_RULES.awardPoints : 0) + (s.largestArmy === p.id ? GAME_RULES.awardPoints : 0);

/** The base game's answer to every hook that an expansion may answer instead. */
const BASE = {
  rollDice: productionDice,
  afterRoll: (_s: GameState, _dice: number[], _random?: Random): void => {},
  afterProduction: (_s: GameState, _total: number): void => {},
  targetScore: (_s: GameState): number => GAME_RULES.targetScore,
  setupOrder: (s: GameState): number[] => {
    const n = s.players.length;
    return Array.from({ length: n * 2 }, (_, step) => step < n ? step : 2 * n - 1 - step);
  },
  routeEdges: (_s: GameState, _p: Player): string[] => [],
  roadLikeEdges: (_s: GameState, _p: Player): string[] => [],
  edgeLength: (_s: GameState, _p: Player, _edge: string): number => 1,
  edgeOccupied: (_s: GameState, _edge: string): boolean => false,
  legalActions: (_s: GameState, _playerId: string): Action[] => [],
  vertexAllowed: (_s: GameState, _vertex: string, _playerId: string): boolean => true,
  roadAllowed: (_s: GameState, _edge: string, _playerId: string): boolean => true,
  hexProduces: (_s: GameState, _hex: string): boolean => true,
  portActive: (_s: GameState, _vertex: string): boolean => true,
  robberHexAllowed: (_s: GameState, _hex: string): boolean => true,
  robberActive: (_s: GameState): boolean => true,
  awards: (_s: GameState): { longestRoad: boolean; largestArmy: boolean } => ({ longestRoad: true, largestArmy: true }),
  onKnight: (_s: GameState, _playerId: string): boolean => false,
  developmentPlayable: (_s: GameState, _p: Player, _card: Development): boolean => true,
  cityYield: (_s: GameState, _terrain: string): string[] | undefined => undefined,
  discardThreshold: (s: GameState, _p: Player): number => s.settings.discardLimit,
  settlementPieces: (_s: GameState, p: Player): number => p.settlements.length,
  bankRate: (_s: GameState, _p: Player, _give: string): number | undefined => undefined,
  canEndTurn: (_s: GameState): boolean => true,
  turnEnding: (_s: GameState, _p: Player, _random?: Random): void => {},
  owedActions: (_s: GameState): Action[] => [],
  winCheck: (_s: GameState, _current: Player): boolean | undefined => undefined
} satisfies RuleHooks;

export type Hooks = typeof BASE & {
  /** The game's expansion, if it has one. */
  module?: RuleModule;
  cost(s: GameState, p: Player, item: BuildItem): Hand;
  points(s: GameState, p: Player): number;
  hiddenPoints(s: GameState, p: Player): number;
};

// Modules are registered once at load, so each one's hooks are put together once.
const hooksByModule = new Map<RuleModule | undefined, Hooks>();
export function hooksFor(s: Pick<GameState, 'expansions' | 'scenarioId'>): Hooks {
  const module = moduleFor(s.expansions, s.scenarioId);
  let hooks = hooksByModule.get(module);
  if (!hooks) hooksByModule.set(module, hooks = buildHooks(module));
  return hooks;
}
/** The expansion answers first; where it has no answer, the base game does. */
function buildHooks(module?: RuleModule): Hooks {
  const answers = Object.fromEntries(Object.entries(BASE).map(([name, base]) => {
    const own = module?.[name as keyof RuleHooks] as ((...args: unknown[]) => unknown) | undefined;
    return [name, own ? (...args: unknown[]) => own.apply(module, args) ?? (base as typeof own)(...args) : base];
  })) as typeof BASE;
  return {
    ...answers, module,
    cost: (s, p, item) => module?.cost?.(s, p, item, COST[item]) ?? COST[item],
    points: (s, p) => basePoints(s, p) + (module?.points?.(s, p) ?? 0),
    hiddenPoints: (s, p) => victoryPointCards(p) + (module?.hiddenPoints?.(s, p) ?? 0),
    robberHexAllowed: (s, hex) => {
      const allowed = answers.robberHexAllowed(s, hex);
      if (!allowed || !s.settings.friendlyRobber || !friendlyRobberSpares(s, hex)) return allowed;
      // Friendly robber: a spared hex is open again only when every hex the robber could otherwise take is spared.
      return Object.values(s.board.hexes).every(h => h.id === s.board.robber || !isLand(h.terrain) || !answers.robberHexAllowed(s, h.id) || friendlyRobberSpares(s, h.id));
    }
  };
}
