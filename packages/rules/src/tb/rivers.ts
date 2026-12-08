import { amount } from '../cards.js';
import { baseBlueprint, placeTokens, registerMapDefinition, rng, shuffle } from '../board.js';
import { BASE_NUMBERS } from '../constants.js';
import { bankRate } from '../engine.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, GameState, Player, Terrain } from '../model.js';
import type { MapBlueprint } from '../board.js';
import { active, fail, log, ownsVertex, pieceOwnerAt, player } from '../util.js';
import { RESOURCES } from '../cards.js';
import { TB, act, str, tbState, type Payload } from './common.js';

/** Rivers of Catan. Layout, costs and gold amounts follow the book's pictures and tables. */
export const RIVER_RULES = {
  target: 10, bridgesEach: 3, bridgeCost: { brick: 2, lumber: 1 } as Record<string, number>, bridgeGold: 3, buildGold: 1,
  goldPrice: 2, goldBuysPerTurn: 2, supply: 100, wealthy: 1, poor: -2, doubleNumbers: [2, 12] as readonly number[],
  /** Rivers flow along a row of hexes: the book's four-hex and three-hex river tiles. The last hex is a swamp. */
  rivers: [
    { hexes: [[-1, -1], [0, -1], [1, -1], [2, -1]], terrain: ['ore', 'brick', 'wool', 'desert'] },
    { hexes: [[0, 1], [-1, 1], [-2, 1]], terrain: ['ore', 'brick', 'desert'] }
  ] as { hexes: [number, number][]; terrain: Terrain[] }[],
  landTerrain: ['brick', 'wool', 'wool', 'ore', 'lumber', 'lumber', 'lumber', 'lumber', 'grain', 'grain', 'grain', 'grain'] as Terrain[]
} as const;
export const RIVER_SCENARIO = 'rivers';
const hexId = (q: number, r: number) => `h:${q},${r}`;

export interface RiversState {
  rivers: { hexes: string[]; sites: string[] }[]; swamps: string[]; twoHex: string;
  riverVertices: string[]; riverEdges: string[];
  bridges: Record<string, string>; gold: Record<string, number>; supply: number; spent: number;
}
const rs = (s: GameState) => tbState<RiversState>(s);
export const goldOf = (s: GameState, p: Player): number => rs(s).gold[p.id] ?? 0;
const give = (s: GameState, p: Player, n: number): void => {
  const st = rs(s); const got = Math.min(n, st.supply); st.supply -= got; st.gold[p.id] = (st.gold[p.id] ?? 0) + got;
};
const bridgesOf = (s: GameState, p: Player): string[] => Object.entries(rs(s).bridges).filter(([, o]) => o === p.id).map(([e]) => e);
/** The wealth tiles follow the gold counts: one holder of the most gold, and everyone with the least. */
export function wealth(s: GameState): { wealthy?: string; poor: string[] } {
  const gold = s.players.map(p => ({ id: p.id, n: goldOf(s, p) })); const top = Math.max(...gold.map(g => g.n)), low = Math.min(...gold.map(g => g.n));
  const best = gold.filter(g => g.n === top);
  return { ...(best.length === 1 && top > 0 ? { wealthy: best[0]!.id } : {}), poor: gold.filter(g => g.n === low).map(g => g.id) };
}
export function bridgeSites(s: GameState, p: Player): string[] {
  const st = rs(s); if (bridgesOf(s, p).length >= RIVER_RULES.bridgesEach) return [];
  const linked = (v: string) => ownsVertex(p, v) || (!pieceOwnerAt(s, v) && s.board.vertices[v]!.edges.some(id => p.roads.includes(id) || bridgesOf(s, p).includes(id)));
  return st.rivers.flatMap(r => r.sites).filter(e => !st.bridges[e] && [s.board.edges[e]!.a, s.board.edges[e]!.b].some(linked));
}
const affordable = (p: Player, cost: Record<string, number>) => Object.entries(cost).every(([id, n]) => amount(p.hand, id) >= n);

function riversBlueprint(seed: number, players: number): MapBlueprint {
  const base = baseBlueprint(seed, players); const random = rng(seed ^ 0x71e5);
  const riverKeys = new Set(RIVER_RULES.rivers.flatMap(r => r.hexes.map(([q, r2]) => hexId(q, r2))));
  const free = base.hexes.filter(h => !riverKeys.has(hexId(h.q, h.r)));
  const land = shuffle([...RIVER_RULES.landTerrain], random);
  const tiles = [...RIVER_RULES.rivers.flatMap(r => r.hexes.map(([q, r2], i) => ({ q, r: r2, terrain: r.terrain[i]!, number: null as number | null }))),
    ...free.map((h, i) => ({ q: h.q, r: h.r, terrain: land[i]!, number: null as number | null }))];
  const productive = tiles.filter(t => t.terrain !== 'desert');
  const numbers = [...BASE_NUMBERS]; numbers.splice(numbers.indexOf(2), 1);
  const spread = placeTokens(productive.map(t => [t.q, t.r] as [number, number]), numbers, random);
  productive.forEach((t, i) => { t.number = spread[i]!; });
  const swamps = tiles.filter(t => t.terrain === 'desert');
  return { hexes: tiles, distributeBaseHarbors: true, robberHex: shuffle(swamps, random)[0]! };
}

export class RiversModule extends BaseRuleModule {
  readonly id = TB;
  readonly scenarios = [RIVER_SCENARIO];

  initialize(s: GameState): void {
    const rivers = RIVER_RULES.rivers.map(r => {
      const hexes = r.hexes.map(([q, r2]) => hexId(q, r2)); const sites: string[] = [];
      for (let i = 0; i + 1 < hexes.length; i++) sites.push(Object.values(s.board.edges).find(e => e.hexes.includes(hexes[i]!) && e.hexes.includes(hexes[i + 1]!))!.id);
      const last = s.board.hexes[hexes[hexes.length - 1]!]!; const first = s.board.hexes[hexes[0]!]!; const dir = Math.sign(last.x - first.x);
      const mouth = Object.values(s.board.edges).filter(e => e.hexes.length === 1 && e.hexes[0] === last.id)
        .sort((a, b) => dir * ((s.board.vertices[b.a]!.x + s.board.vertices[b.b]!.x) - (s.board.vertices[a.a]!.x + s.board.vertices[a.b]!.x)))[0]!;
      return { hexes, sites: [...sites, mouth.id] };
    });
    const riverHexes = new Set(rivers.flatMap(r => r.hexes));
    const twelve = Object.values(s.board.hexes).find(h => h.number === 12)!.id;
    s.moduleState[TB] = {
      rivers, swamps: Object.values(s.board.hexes).filter(h => riverHexes.has(h.id) && h.terrain === 'desert').map(h => h.id), twoHex: twelve,
      riverVertices: [...new Set([...riverHexes].flatMap(h => s.board.hexes[h]!.vertices))],
      riverEdges: Object.values(s.board.edges).filter(e => e.hexes.some(h => riverHexes.has(h))).map(e => e.id),
      bridges: {}, gold: Object.fromEntries(s.players.map(p => [p.id, 0])), supply: RIVER_RULES.supply, spent: 0
    } satisfies RiversState;
  }
  targetScore(): number { return RIVER_RULES.target; }
  points(s: GameState, p: Player): number { const w = wealth(s); return (w.wealthy === p.id ? RIVER_RULES.wealthy : 0) + (w.poor.includes(p.id) ? RIVER_RULES.poor : 0); }
  roadLikeEdges(s: GameState, p: Player): string[] { return bridgesOf(s, p); }
  edgeOccupied(s: GameState, edge: string): boolean { return rs(s).rivers.some(r => r.sites.includes(edge)); }
  /** The 2 shares the 12's hex, so it also pays out on a 2. */
  afterProduction(s: GameState, total: number): void {
    const st = rs(s); if (!RIVER_RULES.doubleNumbers.includes(total) || total === 12 || s.board.robber === st.twoHex) return;
    const hex = s.board.hexes[st.twoHex]!; const card = hex.terrain as string;
    for (const p of s.players) {
      const n = hex.vertices.filter(v => p.settlements.includes(v)).length + 2 * hex.vertices.filter(v => p.cities.includes(v)).length;
      const got = Math.min(n, amount(s.bank, card)); s.bank[card] = amount(s.bank, card) - got; p.hand[card] = amount(p.hand, card) + got;
    }
  }
  afterAction(s: GameState, actorId: string, action: Action): void {
    const st = rs(s); const p = player(s, actorId);
    if (action.type === 'placeSettlement' && st.riverVertices.includes(action.vertex)) give(s, p, RIVER_RULES.buildGold);
    if (action.type === 'placeRoad' && st.riverEdges.includes(action.edge)) give(s, p, RIVER_RULES.buildGold);
    if (action.type === 'endTurn') st.spent = 0;
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    if (command === 'bridge') out.edge = str(raw.edge);
    else if (command === 'buyGold') out.give = str(raw.give);
    else if (command === 'spendGold') out.resource = str(raw.resource);
    else fail('Unknown command');
    return out;
  }
  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const st = rs(s);
    if (active(s).id !== actorId || s.phase !== 'action') fail('Not your action phase');
    switch (command) {
      case 'bridge': {
        const edge = str(data.edge); if (!bridgeSites(s, p).includes(edge) || !affordable(p, RIVER_RULES.bridgeCost)) fail('Cannot build a bridge there');
        for (const [id, n] of Object.entries(RIVER_RULES.bridgeCost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
        st.bridges[edge] = actorId; give(s, p, RIVER_RULES.bridgeGold); log(s, `${p.name} built a bridge.`); break;
      }
      case 'buyGold': {
        const card = str(data.give); const rate = bankRate(s, p, card);
        if (!(RESOURCES as readonly string[]).includes(card) || amount(p.hand, card) < rate || st.supply < 1) fail('Cannot buy gold');
        p.hand[card] = amount(p.hand, card) - rate; s.bank[card] = amount(s.bank, card) + rate; give(s, p, 1); log(s, `${p.name} bought gold.`); break;
      }
      case 'spendGold': {
        const card = str(data.resource);
        if (!(RESOURCES as readonly string[]).includes(card) || goldOf(s, p) < RIVER_RULES.goldPrice || st.spent >= RIVER_RULES.goldBuysPerTurn || amount(s.bank, card) < 1) fail('Cannot spend gold');
        st.gold[p.id] = goldOf(s, p) - RIVER_RULES.goldPrice; st.supply += RIVER_RULES.goldPrice; st.spent++;
        s.bank[card] = amount(s.bank, card) - 1; p.hand[card] = amount(p.hand, card) + 1; log(s, `${p.name} paid gold for a resource.`); break;
      }
      default: fail('Unknown command');
    }
  }
  legalActions(s: GameState, playerId: string): Action[] {
    if (active(s).id !== playerId || s.phase !== 'action') return [];
    const p = player(s, playerId); const st = rs(s); const out: Action[] = [];
    if (affordable(p, RIVER_RULES.bridgeCost)) for (const edge of bridgeSites(s, p)) out.push(act('bridge', { edge }));
    for (const card of RESOURCES) if (amount(p.hand, card) >= bankRate(s, p, card) && st.supply > 0) out.push(act('buyGold', { give: card }));
    if (goldOf(s, p) >= RIVER_RULES.goldPrice && st.spent < RIVER_RULES.goldBuysPerTurn) for (const card of RESOURCES) if (amount(s.bank, card) > 0) out.push(act('spendGold', { resource: card }));
    return out;
  }
  projectState(s: GameState): unknown { return { ...structuredClone(rs(s)), wealth: wealth(s) }; }
}
export const riversModule = new RiversModule();
registerMapDefinition({ id: 'tb-rivers', name: 'Rivers of Catan', description: 'Two rivers with swamps; build bridges and earn gold.', kind: 'random',
  supportedPlayers: [3, 4], expansions: ['tradersBarbarians'], scenario: RIVER_SCENARIO }, riversBlueprint);
