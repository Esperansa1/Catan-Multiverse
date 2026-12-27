import { sumHand } from '../cards.js';
import { moveCards, randomCard, stealCard } from '../hands.js';
import type { GameState, Player } from '../model.js';
import { addPending } from '../pending.js';
import type { Random } from '../random.js';
import { active, fail, log, neighbor, ownsVertex, player } from '../util.js';
import { act, cornerOf, edgeOf, regionOfVertex, registerScenarioRules, seaState, ships } from './module.js';

/** Quantities of The Pirate Islands. */
export const PIRATE_RULES = { lairs: 3, retreatLoss: 2, tieLoss: 1, attackDie: 6 } as const;
/** Seat order of the piece colors; the white pieces are left out with 3 players. */
const COLOR_ORDER = ['red', 'white', 'blue', 'orange'] as const;
type PirateColor = typeof COLOR_ORDER[number];

export interface PirateState {
  colors: Record<string, PirateColor>;
  fortresses: Record<string, { vertex: string; lairs: number; owner?: string }>;
  beachheads: Record<string, string>;
  /** Place of the pirate fleet on its loop; null once every fortress is retaken. */
  pathIndex: number | null;
  warships: Record<string, string[]>;
  mainRegion: string;
}
const state = (s: GameState): PirateState => seaState(s).extra.pirates as PirateState;

const touchesMain = (s: GameState, edge: string) => s.board.edges[edge]!.hexes.some(h => seaState(s).regions[h] === state(s).mainRegion);
const vertexTouchesMain = (s: GameState, vertex: string) => s.board.vertices[vertex]!.hexes.some(h => seaState(s).regions[h] === state(s).mainRegion);
/** Ships of the western line: every ship that does not touch the main island, in the order built. */
const lineShips = (s: GameState, p: Player): string[] => ships(p).filter(e => !touchesMain(s, e));
const lineReaches = (s: GameState, p: Player, vertex: string): boolean => lineShips(s, p).some(e => s.board.edges[e]!.a === vertex || s.board.edges[e]!.b === vertex);
const warshipsOf = (s: GameState, p: Player): number => (state(s).warships[p.id] ?? []).length;

const distances = new WeakMap<object, Map<string, Map<string, number>>>();
/** Cached distance maps per board; cleared when this many obstacle layouts pile up. */
const DISTANCE_CACHE_LIMIT = 64;
/**
 * Edges between sea corners, counted from a target corner, going around the blocked edges and never on through a closed corner.
 * The western line must take the shortest path through free sea, so another line can make it detour. Once it has left the
 * main island it stays away from it; `alongCoast` also counts the way there.
 */
function distanceTo(s: GameState, target: string, blocked: ReadonlySet<string>, closed: ReadonlySet<string>, alongCoast = false): Map<string, number> {
  let byKey = distances.get(s.board); if (!byKey) { byKey = new Map(); distances.set(s.board, byKey); }
  const key = [target, alongCoast, ...[...blocked].sort(), '|', ...[...closed].sort()].join();
  const known = byKey.get(key); if (known) return known;
  if (byKey.size >= DISTANCE_CACHE_LIMIT) byKey.clear();
  const dist = new Map([[target, 0]]); const queue = [target];
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i]!;
    for (const id of s.board.vertices[v]!.edges) {
      if (blocked.has(id) || !s.board.edges[id]!.hexes.some(h => s.board.hexes[h]!.terrain === 'sea')) continue;
      const w = neighbor(s, id, v);
      if (!dist.has(w)) { dist.set(w, dist.get(v)! + 1); if (!closed.has(w) && (alongCoast || !vertexTouchesMain(s, w))) queue.push(w); }
    }
  }
  byKey.set(key, dist);
  return dist;
}
/** Corners a line may not pass through: a line there would shut another player's line, beachhead or fortress in for good. */
function closedTo(s: GameState, p: Player): Set<string> {
  const mine = state(s), rivals = s.players.filter(o => o.id !== p.id);
  return new Set([...rivals.flatMap(o => [mine.beachheads[mine.colors[o.id]!]!, mine.fortresses[mine.colors[o.id]!]!.vertex]),
    ...rivals.flatMap(o => [...o.settlements, ...o.cities]), ...rivals.flatMap(o => lineShips(s, o)).flatMap(id => [s.board.edges[id]!.a, s.board.edges[id]!.b])]);
}
function nextTarget(s: GameState, p: Player): string | undefined {
  const mine = state(s); const color = mine.colors[p.id];
  if (!color || !mine.fortresses[color]) return undefined;
  const bh = mine.beachheads[color]!;
  return lineReaches(s, p, bh) || ownsVertex(p, bh) ? mine.fortresses[color]!.vertex : bh;
}
function attack(s: GameState, strength: number, random?: Random): void {
  const hex = s.board.hexes[seaState(s).pirate ?? '']; if (!hex) return;
  for (const p of s.players) {
    const homes = hex.vertices.filter(v => ownsVertex(p, v));
    if (!homes.length) continue;
    const defence = warshipsOf(s, p);
    if (strength > defence) {
      let owed = 1 + homes.filter(v => p.cities.includes(v)).length;
      while (owed-- > 0) { const card = randomCard(p.hand, random); if (!card) break; moveCards(p.hand, s.bank, card, 1); }
      log(s, `The pirates attacked ${p.name} with strength ${strength} and took cards.`);
    } else if (defence > strength) {
      addPending(s, 'gold', p.id, { count: 1 });
      log(s, `${p.name} repelled the pirates and may take a card.`);
    } else log(s, `${p.name} held off the pirates.`);
  }
}
function conquer(s: GameState, p: Player, random?: Random): void {
  const mine = state(s); const color = mine.colors[p.id]; const fortress = color ? mine.fortresses[color] : undefined;
  if (!fortress || fortress.owner || !lineReaches(s, p, fortress.vertex)) return;
  const die = random ? 1 + random.int(PIRATE_RULES.attackDie) : 1;
  const power = warshipsOf(s, p);
  if (power > die) {
    fortress.lairs--; log(s, `${p.name} won the battle (${power} warships against ${die}).`);
    if (fortress.lairs === 0) {
      fortress.owner = p.id; p.settlements.push(fortress.vertex); log(s, `${p.name} recaptured their fortress.`);
      if (Object.values(mine.fortresses).every(f => f.owner)) { mine.pathIndex = null; seaState(s).pirate = null; }
    }
    return;
  }
  const lost = power < die ? PIRATE_RULES.retreatLoss : PIRATE_RULES.tieLoss;
  const sunk = lineShips(s, p).slice(-lost);
  p.pieces.ships = ships(p).filter(e => !sunk.includes(e)); mine.warships[p.id] = (mine.warships[p.id] ?? []).filter(e => !sunk.includes(e));
  log(s, `${p.name} lost the battle (${power} warships against ${die}) and lost ${sunk.length} ship${sunk.length === 1 ? '' : 's'}.`);
}

registerScenarioRules('pirateIslands', {
  initialize(s) {
    const sea = seaState(s); const info = sea.info;
    const colors = COLOR_ORDER.filter(c => s.players.length > 3 || c !== 'white');
    const mine: PirateState = { colors: {}, fortresses: {}, beachheads: {}, pathIndex: 0, warships: {}, mainRegion: '' };
    const sizes = new Map<string, number>(); for (const r of Object.values(sea.regions)) sizes.set(r, (sizes.get(r) ?? 0) + 1);
    mine.mainRegion = [...sizes].sort((a, b) => b[1] - a[1])[0]![0];
    sea.extra.pirates = mine;
    s.players.forEach((p, i) => {
      const color = colors[i]!; mine.colors[p.id] = color;
      const start = info.corners[`${color}_start`]!, ship = info.sides[`${color}_ship`]!, fort = info.corners[`${color}_fort`]!, bh = info.corners[`${color}_bh`]!;
      p.settlements.push(cornerOf(s, start.hex, start.corner));
      p.pieces.ships = [edgeOf(s, ship.hex, ship.side)];
      mine.fortresses[color] = { vertex: cornerOf(s, fort.hex, fort.corner), lairs: PIRATE_RULES.lairs };
      mine.beachheads[color] = cornerOf(s, bh.hex, bh.corner);
    });
    sea.pirate = info.path[0] ?? null;
    s.board.robber = '';
    // No Victory Point cards with 3 players; with 4 they count as Knights.
    s.deck = s.players.length === 3 ? s.deck.filter(c => c !== 'victoryPoint') : s.deck.map(c => c === 'victoryPoint' ? 'knight' : c);
  },
  robberHexAllowed: () => false,
  canMovePirate: () => false,
  afterRoll(s, dice, random) {
    const mine = state(s); const path = seaState(s).info.path;
    if (mine.pathIndex === null) return;
    const strength = Math.min(...dice);
    mine.pathIndex = (mine.pathIndex + strength) % path.length;
    seaState(s).pirate = path[mine.pathIndex]!;
    log(s, `The pirate fleet sailed ${strength}.`);
    attack(s, strength, random);
  },
  // A Knight card turns the line's first ordinary ship into a warship and does nothing else, so it waits until there is one.
  developmentPlayable(s, p, card) {
    const owned = state(s).warships[p.id] ?? [];
    return card !== 'knight' || lineShips(s, p).some(e => !owned.includes(e));
  },
  onKnight(s, playerId) {
    const p = player(s, playerId); const mine = state(s); const owned = mine.warships[p.id] ??= [];
    const ship = lineShips(s, p).find(e => !owned.includes(e));
    if (ship) { owned.push(ship); log(s, `${p.name} turned a ship into a warship.`); } else log(s, `${p.name} had no ship to turn into a warship.`);
    return true;
  },
  shipLocked: (s, _p, edge) => !touchesMain(s, edge),
  // Around the main island ships are free. The western line is one unbranched path that always gets closer to its goal.
  shipEdgeAllowed(s, p, edge, mine) {
    if (touchesMain(s, edge)) return true;
    const target = nextTarget(s, p); if (!target) return false;
    const line = mine.filter(e => !touchesMain(s, e));
    const fortress = state(s).fortresses[state(s).colors[p.id]!]!;
    if (lineReaches(s, p, fortress.vertex) && line.some(e => s.board.edges[e]!.a === fortress.vertex || s.board.edges[e]!.b === fortress.vertex)) return false;
    // The line can neither cross another ship or a road nor double back over itself, so measure the way on from its end without them.
    const blocked = new Set([...s.players.flatMap(o => o.id === p.id ? o.roads : [...o.roads, ...ships(o)]), ...line]);
    const e = s.board.edges[edge]!; const closed = closedTo(s, p); const dist = distanceTo(s, target, blocked, closed);
    const degree = (v: string) => line.filter(id => s.board.edges[id]!.a === v || s.board.edges[id]!.b === v).length;
    // It leaves from the building with the shortest way, or from a ship on that way.
    const startsHere = (v: string) => {
      const way = distanceTo(s, target, blocked, closed, true); const far = (id: string) => way.get(id) ?? Infinity;
      return vertexTouchesMain(s, v) && far(v) <= Math.min(...[...p.settlements, ...p.cities].filter(b => vertexTouchesMain(s, b)).map(far));
    };
    return [[e.a, e.b], [e.b, e.a]].some(([from, to]) => (line.length === 0 ? startsHere(from!) : degree(from!) === 1 && !vertexTouchesMain(s, from!))
      && !closed.has(to!) && (dist.get(to!) ?? Infinity) < (dist.get(from!) ?? Infinity));
  },
  vertexAllowed(s, vertex, playerId) {
    const mine = state(s); const p = player(s, playerId);
    for (const f of Object.values(mine.fortresses)) {
      if (f.owner) continue;
      const near = [f.vertex, ...s.board.vertices[f.vertex]!.edges.map(id => neighbor(s, id, f.vertex))];
      if (near.includes(vertex)) return false;
    }
    if (s.phase === 'setupSettlement') return true;
    if (regionOfVertex(s, vertex) === mine.mainRegion) return true;
    const color = mine.colors[p.id]; const bh = color ? mine.beachheads[color] : undefined;
    return vertex === bh && lineReaches(s, p, bh!);
  },
  beforeAction(s, actorId, action, random) {
    if (action.type !== 'endTurn') return;
    conquer(s, player(s, actorId), random);
  },
  winCheck(s, current) {
    const mine = state(s); const color = mine.colors[current.id];
    return Boolean(color && mine.fortresses[color]?.owner === current.id) && current.victoryPoints >= s.targetScore;
  },
  // With no robber, a 7 lets the roller take a card from any other player.
  legalActions(s, playerId) {
    if (s.phase !== 'robber' || active(s).id !== playerId) return [];
    const victims = s.players.filter(p => p.id !== playerId && sumHand(p.hand) > 0);
    return victims.length ? victims.map(v => act('stealAny', { victim: v.id })) : [act('stealAny', {})];
  },
  validate: (command, payload) => command === 'stealAny' ? (typeof payload.victim === 'string' ? { victim: payload.victim } : {}) : undefined,
  apply(s, actorId, command, payload, random) {
    if (command !== 'stealAny') return false;
    if (s.phase !== 'robber' || active(s).id !== actorId) fail('Not your 7');
    const thief = player(s, actorId); const victim = payload.victim ? player(s, payload.victim as string) : undefined;
    const open = s.players.some(p => p.id !== actorId && sumHand(p.hand) > 0);
    if (open !== Boolean(victim) || (victim && (victim.id === actorId || sumHand(victim.hand) === 0))) fail('Choose a player to rob');
    if (victim) {
      stealCard(s, thief, victim, random ? randomCard(victim.hand, random) : (payload.stolen as string | undefined) ?? randomCard(victim.hand));
    }
    s.phase = s.afterRobberPhase; return true;
  }
});
