import { sumHand } from '../cards.js';
import type { GameState, Player } from '../model.js';
import { log, ownerAt, ownsVertex } from '../util.js';
import { cornerOf, registerScenarioRules, seaState, ships } from './module.js';

/** Quantities of Cloth for Catan. */
export const CLOTH_RULES = { perVillage: 5, generalSupply: 10, clothPerPoint: 2, emptyVillagesToEnd: 5, startingSettlements: 3 } as const;
/** A village's number disc sits at the top corner of its island hex for the first number, the bottom corner for the second. */
const VILLAGE_CORNERS = [5, 2] as const;

export interface Village { id: string; hex: string; number: number; vertex: string; cloth: number }
export interface ClothState { villages: Village[]; supply: number; relations: Record<string, string[]>; held: Record<string, number> }
const cloth = (s: GameState): ClothState => seaState(s).extra.cloth as ClothState;

/** Vertices a player's ships reach from their buildings, never passing an opponent's building. */
function reach(s: GameState, p: Player, starts: string[], skipEdge?: string): Set<string> {
  const mine = new Set(ships(p)); const seen = new Set(starts); const stack = [...starts];
  while (stack.length) {
    const v = stack.pop()!;
    if (!starts.includes(v) && ownerAt(s, v) && !ownsVertex(p, v)) continue;
    for (const id of s.board.vertices[v]!.edges) {
      if (!mine.has(id) || id === skipEdge) continue;
      const e = s.board.edges[id]!; const w = e.a === v ? e.b : e.a;
      if (!seen.has(w)) { seen.add(w); stack.push(w); }
    }
  }
  return seen;
}
const buildings = (p: Player) => [...p.settlements, ...p.cities];

function updateRelations(s: GameState, p: Player): void {
  const state = cloth(s);
  const reached = reach(s, p, buildings(p));
  for (const village of state.villages) {
    const related = state.relations[p.id] ??= [];
    if (related.includes(village.id) || !reached.has(village.vertex)) continue;
    related.push(village.id);
    if (village.cloth > 0) { village.cloth--; state.held[p.id] = (state.held[p.id] ?? 0) + 1; }
    log(s, `${p.name} opened trade with a village.`);
  }
}

registerScenarioRules('clothForCatan', {
  initialize(s) {
    const info = seaState(s).info;
    const perHex = new Map<string, number>();
    const villages = info.villages.map(v => {
      const index = perHex.get(v.hex) ?? 0; perHex.set(v.hex, index + 1);
      return { id: `${v.hex}#${index}`, hex: v.hex, number: v.number, vertex: cornerOf(s, v.hex, VILLAGE_CORNERS[index]!), cloth: CLOTH_RULES.perVillage };
    });
    seaState(s).extra.cloth = { villages, supply: CLOTH_RULES.generalSupply, relations: {}, held: {} } satisfies ClothState;
    // Players choose which 12 starts with the robber; the first one stands in.
    const twelve = Object.values(s.board.hexes).find(h => h.number === 12);
    if (twelve) s.board.robber = twelve.id;
  },
  setupOrder(s) {
    const n = s.players.length;
    return Array.from({ length: n * CLOTH_RULES.startingSettlements }, (_, i) => { const round = Math.floor(i / n), at = i % n; return round % 2 === 1 ? n - 1 - at : at; });
  },
  vertexAllowed: (s, vertex) => !cloth(s).villages.some(v => s.board.vertices[vertex]!.hexes.includes(v.hex)),
  robberHexAllowed: (s, hex) => !cloth(s).villages.some(v => v.hex === hex),
  afterShipChange: (s, p) => updateRelations(s, p),
  afterAction(s, actorId, action) {
    if (action.type === 'placeSettlement' || action.type === 'upgradeCity') updateRelations(s, s.players.find(p => p.id === actorId)!);
  },
  // A route that reaches a village is closed: its ships stay where they are.
  shipLocked(s, p, edge) {
    const e = s.board.edges[edge]!;
    return cloth(s).villages.some(v => {
      if (!(cloth(s).relations[p.id] ?? []).includes(v.id)) return false;
      const fromBuilding = reach(s, p, buildings(p), edge), fromVillage = reach(s, p, [v.vertex], edge);
      return (fromBuilding.has(e.a) && fromVillage.has(e.b)) || (fromBuilding.has(e.b) && fromVillage.has(e.a));
    });
  },
  afterProduction(s, total) {
    const state = cloth(s);
    for (const village of state.villages) {
      if (village.number !== total || village.cloth === 0) continue;
      for (const p of s.players) {
        if (!(state.relations[p.id] ?? []).includes(village.id)) continue;
        if (village.cloth > 0) village.cloth--; else if (state.supply > 0) state.supply--; else continue;
        state.held[p.id] = (state.held[p.id] ?? 0) + 1;
      }
    }
  },
  points: (s, p) => Math.floor((cloth(s).held[p.id] ?? 0) / CLOTH_RULES.clothPerPoint),
  canMovePirate: (s, p) => (cloth(s).relations[p.id] ?? []).length > 0,
  stealOptions: (s, victim) => [...(sumHandOf(victim) > 0 ? ['card'] : []), ...((cloth(s).held[victim.id] ?? 0) > 0 ? ['cloth'] : [])],
  stealCloth(s, thief, victim) {
    const state = cloth(s);
    state.held[victim.id] = (state.held[victim.id] ?? 0) - 1; state.held[thief.id] = (state.held[thief.id] ?? 0) + 1;
    log(s, `${thief.name} took a cloth from ${victim.name}.`);
  },
  endOfTurn(s) {
    const state = cloth(s);
    if (state.villages.filter(v => v.cloth === 0).length < CLOTH_RULES.emptyVillagesToEnd) return;
    const best = [...s.players].sort((a, b) => b.victoryPoints - a.victoryPoints || (state.held[b.id] ?? 0) - (state.held[a.id] ?? 0))[0]!;
    s.winner = best.id; s.phase = 'finished'; log(s, `The villages are empty. ${best.name} wins!`);
  },
  project(s, _viewer, view) { view.cloth = structuredClone(cloth(s)); }
});
const sumHandOf = (p: Player) => sumHand(p.hand);
