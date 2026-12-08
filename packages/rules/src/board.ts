import type { Board, Edge, FrameCell, Hex, Resource, Terrain, Vertex } from './model.js';
import { rng, shuffle } from './random.js';
export { rng, shuffle } from './random.js';
import { BASE_TILES, BASE_NUMBERS, BASE_HARBORS, BOARD_GEOMETRY, EXTENDED_HARBORS, EXTENDED_NUMBERS, EXTENDED_ROWS, EXTENDED_TILES } from './constants.js';

export interface MapDefinition { id: string; name: string; description: string; kind: 'fixed' | 'random'; fixedSeed?: number; supportedPlayers: number[]; expansions: string[]; /** Set when the map belongs to one scenario of its expansion. */ scenario?: string }
export interface HexTile { q: number; r: number; terrain: Terrain; number: number | null }
export interface HarborPlacement { q: number; r: number; side: number; type: Resource | 'any' }
export interface MapBlueprint { hexes: HexTile[]; harbors?: HarborPlacement[]; distributeBaseHarbors?: boolean; harborTypes?: (Resource | 'any')[]; robberHex?: { q: number; r: number }; frame?: { q: number; r: number }[] }
/** Builds a map. `players` lets one map definition differ by player count. */
export type MapBuilder = (seed: number, players: number) => MapBlueprint;
export const MAPS: MapDefinition[] = [
  { id: 'beginner', name: 'First Island', description: 'A familiar 19-hex starting board.', kind: 'fixed', fixedSeed: 28601, supportedPlayers: [3, 4], expansions: [] },
  { id: 'amberCoast', name: 'Amber Coast', description: 'A second fixed island for a fresh opening.', kind: 'fixed', fixedSeed: 53119, supportedPlayers: [3, 4], expansions: [] },
  { id: 'greenValley', name: 'Green Valley', description: 'A different mix of terrain and harbors.', kind: 'fixed', fixedSeed: 82439, supportedPlayers: [3, 4], expansions: [] },
  { id: 'westernReach', name: 'Western Reach', description: 'A fourth fixed island.', kind: 'fixed', fixedSeed: 108223, supportedPlayers: [3, 4], expansions: [] },
  { id: 'grandIsland', name: 'Grand Island', description: 'A larger fixed island for five or six players.', kind: 'fixed', fixedSeed: 40417, supportedPlayers: [5, 6], expansions: [] },
  { id: 'grandRandom', name: 'Grand Shores', description: 'A larger new board for five or six players, from a shareable seed.', kind: 'random', supportedPlayers: [5, 6], expansions: [] },
  { id: 'random', name: 'New Shores', description: 'A new board from a shareable seed.', kind: 'random', supportedPlayers: [3, 4], expansions: [] }
];
const mapBuilders = new Map<string, MapBuilder>();
const adjacent = (a: [number, number], b: [number, number]) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs((a[0] + a[1]) - (b[0] + b[1]))) === 1;
/** Shuffle number tokens so no two red numbers (6 or 8) touch. */
export function placeTokens(land: [number, number][], numbers: readonly number[], random: () => number): number[] {
  let tokens: number[];
  do { tokens = shuffle([...numbers], random); }
  while (land.some((a, i) => [6, 8].includes(tokens[i]!) && land.some((b, j) => j > i && [6, 8].includes(tokens[j]!) && adjacent(a, b))));
  return tokens;
}
/** Land coordinates of the 5–6 player board: rows of 3,4,5,6,5,4,3 hexes, each row centred. */
function extendedCoordinates(): [number, number][] {
  const out: [number, number][] = [];
  const middle = Math.floor(EXTENDED_ROWS.length / 2);
  EXTENDED_ROWS.forEach((count, row) => {
    const r = row - middle;
    const start = Math.ceil(-(count - 1) / 2 - r / 2);
    for (let i = 0; i < count; i++) out.push([start + i, r]);
  });
  return out;
}
function extendedBlueprint(seed: number, _players?: number): MapBlueprint {
  const random = rng(seed);
  const layout = shuffle(EXTENDED_TILES, random);
  const coordinates = extendedCoordinates();
  const land = coordinates.filter((_, index) => layout[index] !== 'desert');
  const tokens = placeTokens(land, EXTENDED_NUMBERS, random);
  let token = 0;
  return { hexes: coordinates.map(([q, r], index) => ({ q, r, terrain: layout[index]!, number: layout[index] === 'desert' ? null : tokens[token++]! })),
    distributeBaseHarbors: true, harborTypes: EXTENDED_HARBORS };
}
export function registerMapDefinition(definition: MapDefinition, builder: MapBuilder): void {
  if (MAPS.some(map => map.id === definition.id)) throw new Error(`Duplicate map: ${definition.id}`);
  MAPS.push(definition);
  mapBuilders.set(definition.id, builder);
}


/** The base island; five or six players get the larger board of Phase 1, so scenario maps built on it grow with the table. */
export function baseBlueprint(seed: number, players = 4): MapBlueprint {
  if (players >= 5) return extendedBlueprint(seed);
  const random = rng(seed);
  const layout = shuffle(BASE_TILES, random);
  const coordinates: [number, number][] = [];
  for (let r = -BOARD_GEOMETRY.radius; r <= BOARD_GEOMETRY.radius; r++) for (let q = -BOARD_GEOMETRY.radius; q <= BOARD_GEOMETRY.radius; q++) {
    if (Math.abs(q + r) <= BOARD_GEOMETRY.radius) coordinates.push([q, r]);
  }
  const land = coordinates.filter((_, index) => layout[index] !== 'desert');
  const tokens = placeTokens(land, BASE_NUMBERS, random);
  let token = 0;
  return { hexes: coordinates.map(([q, r], index) => ({ q, r, terrain: layout[index]!, number: layout[index] === 'desert' ? null : tokens[token++]! })), distributeBaseHarbors: true };
}

export function createBoard(mapId: string, seed: number, players = 4): Board {
  const definition = MAPS.find(m => m.id === mapId);
  if (!definition) throw new Error('Unknown map');
  const blueprint = (mapBuilders.get(mapId) ?? (definition.supportedPlayers.includes(5) ? extendedBlueprint : baseBlueprint))(definition.fixedSeed ?? seed, players);
  const hexes: Record<string, Hex> = {};
  const vertices: Record<string, Vertex> = {};
  const edges: Record<string, Edge> = {};
  for (const tile of blueprint.hexes) {
    const { q, r, terrain, number } = tile;
    const id = `h:${q},${r}`;
    if (hexes[id]) throw new Error(`Duplicate hex coordinate: ${id}`);
    const x = Math.sqrt(3) * (q + r / 2), y = 1.5 * r;
    const corners: string[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      const vx = Math.round((x + Math.cos(a)) * BOARD_GEOMETRY.coordinatePrecision) / BOARD_GEOMETRY.coordinatePrecision;
      const vy = Math.round((y + Math.sin(a)) * BOARD_GEOMETRY.coordinatePrecision) / BOARD_GEOMETRY.coordinatePrecision;
      const key = `v:${vx},${vy}`;
      vertices[key] ??= { id: key, x: vx, y: vy, hexes: [], edges: [] };
      vertices[key]!.hexes.push(id);
      corners.push(key);
    }
    hexes[id] = { id, q, r, x, y, terrain, number, vertices: corners };
    for (let i = 0; i < 6; i++) {
      const a = corners[i]!, b = corners[(i + 1) % 6]!;
      const edgeId = `e:${[a, b].sort().join('|')}`;
      edges[edgeId] ??= { id: edgeId, a, b, hexes: [] };
      edges[edgeId]!.hexes.push(id);
      if (!vertices[a]!.edges.includes(edgeId)) vertices[a]!.edges.push(edgeId);
      if (!vertices[b]!.edges.includes(edgeId)) vertices[b]!.edges.push(edgeId);
    }
  }
  const coast = Object.values(edges).filter(e => e.hexes.length === 1).sort((a, b) => {
    const ma = { x: (vertices[a.a]!.x + vertices[a.b]!.x) / 2, y: (vertices[a.a]!.y + vertices[a.b]!.y) / 2 };
    const mb = { x: (vertices[b.a]!.x + vertices[b.b]!.x) / 2, y: (vertices[b.a]!.y + vertices[b.b]!.y) / 2 };
    return Math.atan2(ma.y, ma.x) - Math.atan2(mb.y, mb.x);
  });
  const harborTypes = blueprint.harborTypes ?? BASE_HARBORS;
  if (blueprint.distributeBaseHarbors) for (let i = 0; i < harborTypes.length; i++) {
    const e = coast[Math.floor((i + BOARD_GEOMETRY.harborOffset) * coast.length / harborTypes.length)]!;
    vertices[e.a]!.port = harborTypes[i]; vertices[e.b]!.port = harborTypes[i];
  }
  for (const harbor of blueprint.harbors ?? []) {
    const hex = hexes[`h:${harbor.q},${harbor.r}`];
    if (!hex || !Number.isInteger(harbor.side) || harbor.side < 0 || harbor.side > 5) throw new Error('Invalid harbor');
    vertices[hex.vertices[harbor.side]!]!.port = harbor.type;
    vertices[hex.vertices[(harbor.side + 1) % 6]!]!.port = harbor.type;
  }
  const frame = buildFrame(hexes, blueprint.frame);
  const robber = blueprint.robberHex ? `h:${blueprint.robberHex.q},${blueprint.robberHex.r}` : Object.values(hexes).find(h => h.terrain === 'desert')?.id ?? '';
  return { hexes, vertices, edges, frame, robber };
}

const NEIGHBORS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** Sea cells around the map, kept in the state so the client draws what the rules know. */
function buildFrame(hexes: Record<string, Hex>, explicit?: { q: number; r: number }[]): FrameCell[] {
  const cells = new Map<string, { q: number; r: number }>();
  const add = (q: number, r: number) => { if (!hexes[`h:${q},${r}`]) cells.set(`sea:${q},${r}`, { q, r }); };
  if (explicit) for (const c of explicit) add(c.q, c.r);
  else {
    let layer = Object.values(hexes).map(h => ({ q: h.q, r: h.r }));
    const seen = new Set(Object.keys(hexes));
    for (let depth = 0; depth < BOARD_GEOMETRY.frameDepth; depth++) {
      const next: { q: number; r: number }[] = [];
      for (const c of layer) for (const [dq, dr] of NEIGHBORS) {
        const q = c.q + dq, r = c.r + dr, id = `h:${q},${r}`;
        if (seen.has(id)) continue;
        seen.add(id); next.push({ q, r }); add(q, r);
      }
      layer = next;
    }
  }
  return [...cells].map(([id, { q, r }]) => ({ id, q, r, x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r }));
}
