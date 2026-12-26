import type { GameState, Player } from '../model.js';
import { fail, hexEdges, isLand, neighbor, ownerAt } from '../util.js';
import { EP_RULES, ep, gold, type Ability, type Piece, type Ship } from './common.js';

/** Ships that may stand on one edge. */
const SHIPS_PER_EDGE = 2;
/** Cargo holders are named by kind: `harbor:<vertex>` or `ship:<id>`. */
const HARBOR = 'harbor:', SHIP = 'ship:';
export const harborHolder = (vertex: string): string => HARBOR + vertex;
export const shipHolder = (ship: Ship): string => SHIP + ship.id;

// ---- the sea --------------------------------------------------------------------------------------

/** A ship stands on an edge whose hexes are all open sea. */
export const isShipEdge = (s: GameState, id: string): boolean => { const e = s.board.edges[id]; return Boolean(e) && e!.hexes.every(h => s.board.hexes[h]!.terrain === 'sea'); };
export const fogAt = (s: GameState, v: string): string[] => s.board.vertices[v]!.hexes.filter(h => s.board.hexes[h]!.terrain === 'fog');
export const ends = (s: GameState, edge: string): string[] => { const e = s.board.edges[edge]!; return [e.a, e.b]; };
const touchesFog = (s: GameState, edge: string): boolean => ends(s, edge).some(v => fogAt(s, v).length > 0);
const shipEdgesAt = (s: GameState, v: string): string[] => s.board.vertices[v]!.edges.filter(e => isShipEdge(s, e));
export const isCoastal = (s: GameState, v: string): boolean => shipEdgesAt(s, v).length > 0 && s.board.vertices[v]!.hexes.some(h => isLand(s.board.hexes[h]!.terrain));
export const touches = (s: GameState, ship: Ship, hexId: string): boolean => {
  const hex = s.board.hexes[hexId] ?? fail('Unknown hex');
  return ends(s, ship.edge).some(v => hex.vertices.includes(v));
};

// ---- ships and cargo ------------------------------------------------------------------------------

export const shipOf = (s: GameState, id: string, owner: string): Ship => ep(s).ships.find(x => x.id === id && x.owner === owner) ?? fail('Unknown ship');
export const shipsOwned = (s: GameState, owner: string): Ship[] => ep(s).ships.filter(x => x.owner === owner);
/** Ships that can fight the pirate: beside it, and not moved this turn. */
export const battleReady = (s: GameState, playerId: string, pirateHex: string): Ship[] => shipsOwned(s, playerId).filter(x => x.used === 0 && touches(s, x, pirateHex));
const shipsOn = (s: GameState, edge: string, except?: string): number => ep(s).ships.filter(x => x.edge === edge && x.id !== except).length;
export const harborsOf = (s: GameState, p: Player): string[] => Object.keys(ep(s).harbors).filter(v => p.settlements.includes(v));
/** Edges a new ship may take next to the given corners. */
export const shipSpots = (s: GameState, corners: string[]): string[] =>
  [...new Set(corners.flatMap(v => shipEdgesAt(s, v)))].filter(e => !touchesFog(s, e) && shipsOn(s, e) < SHIPS_PER_EDGE);
/** The cargo list of a harbor settlement or ship the player owns. */
export function cargoOf(s: GameState, p: Player, holder: string): Piece[] {
  if (holder.startsWith(HARBOR)) {
    const v = holder.slice(HARBOR.length); const cargo = ep(s).harbors[v];
    return p.settlements.includes(v) && cargo ? cargo : fail('Unknown harbor settlement');
  }
  if (holder.startsWith(SHIP)) return shipOf(s, holder.slice(SHIP.length), p.id).cargo;
  return fail('Unknown target');
}
/** True when one holder is a harbor settlement and the other a ship beside it. */
export function linked(s: GameState, a: string, b: string): boolean {
  const [harbor, ship] = a.startsWith(HARBOR) ? [a, b] : [b, a];
  if (!harbor.startsWith(HARBOR) || !ship.startsWith(SHIP)) return false;
  const found = ep(s).ships.find(x => x.id === ship.slice(SHIP.length));
  return found !== undefined && ends(s, found.edge).includes(harbor.slice(HARBOR.length));
}
export function addShip(s: GameState, p: Player, edge: string, cargo: Piece[]): void {
  const state = ep(s); state.supply[p.id]!.ships--;
  state.ships.push({ id: `s${state.nextShip++}`, owner: p.id, edge, cargo, used: 0, boosted: false, paid: false, stopped: false });
}
/** The ship goes back to the supply, with the settlers and crews aboard. */
export function removeShip(s: GameState, ship: Ship): void {
  const state = ep(s); const supply = state.supply[ship.owner]!;
  supply.ships++; supply.settlers += ship.cargo.filter(c => c === 'settler').length; supply.crews += ship.cargo.filter(c => c === 'crew').length;
  state.ships = state.ships.filter(x => x !== ship);
}

// ---- movement -------------------------------------------------------------------------------------

export const farmCrews = (s: GameState, p: Player, ability: Ability): number => Object.values(ep(s).farms).filter(f => f.ability === ability && f.crews.includes(p.id)).length;
export function movePoints(s: GameState, p: Player, ship: Ship): number {
  const base = EP_RULES.movePoints + farmCrews(s, p, 'swift');
  return ship.boosted ? Math.max(EP_RULES.boostPoints, base) : base;
}
/** Edges beside an opponent's pirate ship, where tribute is due. */
function pirateEdges(s: GameState, playerId: string): Set<string> {
  const pirate = ep(s).pirate;
  return new Set(!pirate || pirate.owner === playerId ? [] : hexEdges(s, pirate.hex));
}
interface Route { steps: number; tribute: boolean }
/** Edges one ship could reach with `mp` steps, with the steps used and whether tribute is due. */
function routes(s: GameState, p: Player, ship: Ship, mp: number): Map<string, Route> {
  const danger = pirateEdges(s, p.id); const out = new Map<string, Route>();
  const start = { edge: ship.edge, steps: 0, hit: danger.has(ship.edge) };
  const queue = [start]; const seen = new Set([`${start.edge}|${start.hit}`]);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    if (cur.steps > 0 && shipsOn(s, cur.edge, ship.id) < SHIPS_PER_EDGE) {
      const old = out.get(cur.edge);
      if (!old || (old.tribute && !cur.hit)) out.set(cur.edge, { steps: cur.steps, tribute: cur.hit && !ship.paid });
    }
    if (cur.steps >= mp || (cur.steps > 0 && touchesFog(s, cur.edge))) continue;
    for (const next of ends(s, cur.edge).flatMap(v => shipEdgesAt(s, v))) {
      const hit = cur.hit || danger.has(next); const key = `${next}|${hit}`;
      if (next === cur.edge || seen.has(key)) continue;
      seen.add(key); queue.push({ edge: next, steps: cur.steps + 1, hit });
    }
  }
  return out;
}
/** Where a ship with `mp` movement points can still go, leaving out routes whose tribute the player cannot pay. */
export const reachable = (s: GameState, p: Player, ship: Ship, mp: number): Map<string, Route> =>
  new Map([...routes(s, p, ship, mp - ship.used)].filter(([, route]) => !route.tribute || gold(p) >= 1));

// ---- building sites -------------------------------------------------------------------------------

/** False for a hex nobody may build beside: unexplored, a lair not yet cleared, or a spice farm without the player's crew. */
export function hexOpen(s: GameState, hexId: string, playerId: string): boolean {
  const state = ep(s); const { terrain } = s.board.hexes[hexId]!;
  if (terrain === 'fog') return false;
  if (terrain === 'gold') return Boolean(state.lairs[hexId]?.resolved);
  const farm = state.farms[hexId];
  return !farm || farm.crews.includes(playerId);
}
export const vertexOpen = (s: GameState, v: string, playerId: string): boolean => s.board.vertices[v]!.hexes.every(id => hexOpen(s, id, playerId));
/** Settlements outside harbor settlements: a harbor settlement replaces its settlement, which goes back to the supply. */
export const settlementPieces = (s: GameState, p: Player): number => p.settlements.filter(v => !ep(s).harbors[v]).length;
export function canSettle(s: GameState, p: Player, v: string): boolean {
  const vertex = s.board.vertices[v]!;
  return settlementPieces(s, p) < EP_RULES.maxSettlements && vertex.hexes.some(h => isLand(s.board.hexes[h]!.terrain)) && vertexOpen(s, v, p.id) && !ownerAt(s, v)
    && vertex.edges.every(e => !ownerAt(s, neighbor(s, e, v)));
}
/** The first setup round places a harbor settlement with a ship; the second a settlement with a road. */
export const firstSetupRound = (s: GameState): boolean => s.setupStep < s.players.length;
