import { COST, GAME_RULES, HOUSE_RULES } from './constants.js';
import { sumHand, type Hand } from './cards.js';
import { configuredModules, moduleRegistrations, type BuildKind, type RuleHooks, type RuleModule } from './extensions.js';
import type { Action, Development, GameState, Player } from './model.js';
import type { Random } from './random.js';
import { isLand, ownsVertex } from './util.js';

const DICE_OUTCOMES = GAME_RULES.diceSides * GAME_RULES.diceSides;
/**
 * The two production dice. With the balanced-dice house rule they come from a shuffled deck of all 36 outcomes,
 * reshuffled when only a few remain; the deck lives in server-only state.
 */
export function productionDice(s: GameState, random: Random): number[] {
  if (!s.settings?.balancedDice) return Array.from({ length: GAME_RULES.baseDiceCount }, () => 1 + random.int(GAME_RULES.diceSides));
  if (!s.diceDeck || s.diceDeck.length <= HOUSE_RULES.balancedDiceReshuffleAt) {
    const deck = Array.from({ length: DICE_OUTCOMES }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) { const j = random.int(i + 1); [deck[i], deck[j]] = [deck[j]!, deck[i]!]; }
    s.diceDeck = deck;
  }
  const outcome = s.diceDeck.pop()!;
  return [1 + Math.floor(outcome / GAME_RULES.diceSides), 1 + outcome % GAME_RULES.diceSides];
}
/** Friendly robber: points other players can see (victory point cards stay hidden). */
const visiblePoints = (p: Player) => p.victoryPoints - p.development.filter(d => d === 'victoryPoint').length;
const friendlyRobberSpares = (s: GameState, hex: string) => s.board.hexes[hex]!.vertices.some(v =>
  s.players.some(p => ownsVertex(p, v) && visiblePoints(p) <= HOUSE_RULES.friendlyRobberMaxPoints));

/** The base game as the first rule module: its answers are the defaults every expansion builds on. */
export const baseModule = {
  rollDice: productionDice,
  rollTotal: (_s: GameState, dice: number[]) => dice.slice(0, GAME_RULES.baseDiceCount).reduce((a, b) => a + b, 0),
  cost: (_s: GameState, _p: Player, item: BuildKind, base: Hand) => base,
  points: (s: GameState, p: Player) => p.settlements.length + p.cities.length * GAME_RULES.cityPoints + p.development.filter(d => d === 'victoryPoint').length
    + (s.longestRoad === p.id ? GAME_RULES.awardPoints : 0) + (s.largestArmy === p.id ? GAME_RULES.awardPoints : 0),
  targetScore: () => GAME_RULES.targetScore,
  setupOrder: (s: GameState) => {
    const n = s.players.length;
    return Array.from({ length: n * 2 }, (_, step) => step < n ? step : 2 * n - 1 - step);
  },
  robberTargets: (s: GameState, hex: string, actor: string) =>
    s.players.filter(p => p.id !== actor && sumHand(p.hand) > 0 && s.board.hexes[hex]!.vertices.some(v => ownsVertex(p, v))).map(p => p.id)
};

export interface Hooks {
  modules: RuleModule[];
  rollDice(s: GameState, random: Random): number[];
  rollTotal(s: GameState, dice: number[]): number;
  afterProduction(s: GameState, total: number): void;
  cost(s: GameState, p: Player, item: BuildKind): Hand;
  points(s: GameState, p: Player): number;
  targetScore(s: GameState): number;
  setupOrder(s: GameState): number[];
  robberTargets(s: GameState, hex: string, actor: string): string[];
  canTradeWithPlayers(s: GameState): boolean;
  nextTurn(s: GameState): ReturnType<NonNullable<RuleHooks['nextTurn']>>;
  routeEdges(s: GameState, p: Player): string[];
  roadLikeEdges(s: GameState, p: Player): string[];
  edgeLength(s: GameState, p: Player, edge: string): number;
  edgeOccupied(s: GameState, edge: string): boolean;
  legalActions(s: GameState, id: string): Action[];
  vertexAllowed(s: GameState, vertex: string, playerId: string): boolean;
  robberHexAllowed(s: GameState, hex: string): boolean;
  roadAllowed(s: GameState, edge: string, playerId: string): boolean;
  hexProduces(s: GameState, hex: string): boolean;
  portActive(s: GameState, vertex: string): boolean;
  awards(s: GameState): { longestRoad: boolean; largestArmy: boolean };
  winCheck(s: GameState, current: Player): boolean | undefined;
  afterRoll(s: GameState, dice: number[], random?: Random): void;
  onKnight(s: GameState, playerId: string): boolean;
  developmentPlayable(s: GameState, p: Player, card: Development): boolean;
  cityYield(s: GameState, terrain: string): string[] | undefined;
  discardThreshold(s: GameState, p: Player): number;
  settlementPieces(s: GameState, p: Player): number;
  bankRate(s: GameState, p: Player, give: string): number | undefined;
  robberActive(s: GameState): boolean;
  canEndTurn(s: GameState): boolean;
}

/** Last module that answers wins, so an expansion overrides the base game. */
function lastAnswer<A extends unknown[], R>(fallback: (...a: A) => R, chain: ((...a: A) => R | undefined)[]): (...a: A) => R {
  return (...a: A) => { for (const f of [...chain].reverse()) { const r = f(...a); if (r !== undefined) return r; } return fallback(...a); };
}

/**
 * The paired players' turn of 5–6 player games. After the first player's turn a second player,
 * three seats on, plays a shortened turn without a roll or player trading; then both move one seat on.
 */
const pairedTurns: RuleHooks = {
  nextTurn: s => {
    const n = s.players.length;
    if (!s.pairedTurns) return undefined;
    if (s.partnerOf === undefined) return { turn: (s.turn + GAME_RULES.partnerSeatOffset) % n, phase: 'action', partnerOf: s.turn };
    return { turn: (s.partnerOf + 1) % n, phase: 'roll', partnerOf: undefined };
  },
  canTradeWithPlayers: s => s.partnerOf === undefined
};

// Modules are registered once at load, so a game's hooks depend only on its expansions and scenario.
// Keyed by scenario, then the one expansion (configuredModules rejects more), to avoid building a key per call.
const hooksByGame = new Map<string, Map<string, Hooks>>();
let cachedRegistrations = 0;
export function hooksFor(s: Pick<GameState, 'expansions' | 'scenarioId'>): Hooks {
  if (s.expansions.length > 1) return buildHooks(s);
  if (cachedRegistrations !== moduleRegistrations()) { hooksByGame.clear(); cachedRegistrations = moduleRegistrations(); }
  let byExpansion = hooksByGame.get(s.scenarioId);
  if (!byExpansion) hooksByGame.set(s.scenarioId, byExpansion = new Map());
  const expansion = s.expansions[0] ?? '';
  let hooks = byExpansion.get(expansion);
  if (!hooks) byExpansion.set(expansion, hooks = buildHooks(s));
  return hooks;
}
function buildHooks(s: Pick<GameState, 'expansions' | 'scenarioId'>): Hooks {
  const modules = configuredModules(s.expansions, s.scenarioId);
  const pick = <K extends keyof RuleHooks>(key: K) =>
    modules.filter(m => typeof m[key] === 'function').map(m => (m[key] as (...a: never[]) => unknown).bind(m));
  return {
    modules,
    rollDice: lastAnswer(baseModule.rollDice, pick('rollDice') as never) as Hooks['rollDice'],
    rollTotal: lastAnswer(baseModule.rollTotal, pick('rollTotal') as never) as Hooks['rollTotal'],
    afterProduction: (st, total) => { for (const m of modules) m.afterProduction?.(st, total); },
    cost: (st, p, item) => modules.reduce((hand, m) => m.cost?.(st, p, item, hand) ?? hand, baseModule.cost(st, p, item, COST[item])),
    points: (st, p) => baseModule.points(st, p) + modules.reduce((sum, m) => sum + (m.points?.(st, p) ?? 0), 0),
    targetScore: lastAnswer(baseModule.targetScore, pick('targetScore') as never) as Hooks['targetScore'],
    setupOrder: lastAnswer(baseModule.setupOrder, pick('setupOrder') as never) as Hooks['setupOrder'],
    robberTargets: lastAnswer(baseModule.robberTargets, pick('robberTargets') as never) as Hooks['robberTargets'],
    canTradeWithPlayers: st => pairedTurns.canTradeWithPlayers!(st) && modules.every(m => m.canTradeWithPlayers?.(st) !== false),
    nextTurn: (st) => { for (const m of [...modules, { nextTurn: pairedTurns.nextTurn } as RuleHooks].reverse()) { const r = m.nextTurn?.(st); if (r) return r; } return undefined; },
    routeEdges: (st, p) => modules.flatMap(m => m.routeEdges?.(st, p) ?? []),
    roadLikeEdges: (st, p) => modules.flatMap(m => m.roadLikeEdges?.(st, p) ?? []),
    edgeLength: (st, p, edge) => modules.reduce((n, m) => m.edgeLength?.(st, p, edge) ?? n, 1),
    edgeOccupied: (st, edge) => modules.some(m => m.edgeOccupied?.(st, edge) === true),
    legalActions: (st, id) => modules.flatMap(m => m.legalActions?.(st, id) ?? []),
    vertexAllowed: (st, v, id) => modules.every(m => m.vertexAllowed?.(st, v, id) !== false),
    roadAllowed: (st, edge, id) => modules.every(m => m.roadAllowed?.(st, edge, id) !== false),
    hexProduces: (st, hex) => modules.every(m => m.hexProduces?.(st, hex) !== false),
    portActive: (st, v) => modules.every(m => m.portActive?.(st, v) !== false),
    robberHexAllowed: (st, hex) => {
      const allowed = (h: string) => modules.every(m => m.robberHexAllowed?.(st, h) !== false);
      if (!allowed(hex) || !st.settings?.friendlyRobber || !friendlyRobberSpares(st, hex)) return allowed(hex);
      // Friendly robber: a spared hex is open again only when every hex the robber could otherwise take is spared.
      return Object.values(st.board.hexes).every(h => h.id === st.board.robber || !isLand(h.terrain) || !allowed(h.id) || friendlyRobberSpares(st, h.id));
    },
    awards: st => modules.reduce<{ longestRoad: boolean; largestArmy: boolean }>((a, m) => { const x = m.awards?.(st); return x ? { longestRoad: a.longestRoad && x.longestRoad, largestArmy: a.largestArmy && x.largestArmy } : a; }, { longestRoad: true, largestArmy: true }),
    afterRoll: (st, dice, random) => { for (const m of modules) m.afterRoll?.(st, dice, random); },
    cityYield: (st, terrain) => { for (const m of [...modules].reverse()) { const r = m.cityYield?.(st, terrain); if (r) return r; } return undefined; },
    discardThreshold: (st, p) => { for (const m of [...modules].reverse()) { const r = m.discardThreshold?.(st, p); if (r !== undefined) return r; } return st.settings?.discardLimit ?? GAME_RULES.discardThreshold; },
    bankRate: (st, p, give) => { const rates = modules.map(m => m.bankRate?.(st, p, give)).filter((r): r is number => r !== undefined); return rates.length ? Math.min(...rates) : undefined; },
    settlementPieces: lastAnswer((_st: GameState, p: Player) => p.settlements.length, pick('settlementPieces') as never) as Hooks['settlementPieces'],
    canEndTurn: st => modules.every(m => m.canEndTurn?.(st) !== false),
    robberActive: st => modules.every(m => m.robberActive?.(st) !== false),
    developmentPlayable: (st, p, card) => modules.every(m => m.developmentPlayable?.(st, p, card) !== false),
    onKnight: (st, id) => modules.some(m => m.onKnight?.(st, id) === true),
    winCheck: (st, p) => { for (const m of [...modules].reverse()) { const r = m.winCheck?.(st, p); if (r !== undefined) return r; } return undefined; }
  };
}
