import type { Resource } from '../cards.js';
import type { HarborPlacement, HexTile, MapBlueprint } from '../board.js';
import { rng, shuffle } from '../random.js';
import type { Terrain } from '../model.js';
import { MAP_DATA, type RawMap } from './mapdata.js';

export type PortType = Resource | 'any';
export type EdgeTokenKind = 'vp' | 'development' | 'port';
/** Where a scenario lets players place their starting settlements. */
export type StartRule = 'largest' | 'large' | 'any';

export interface ScenarioConfig {
  id: string;
  name: string;
  description: string;
  /** Victory points that end the game on the owner's turn. */
  target: number;
  /** Points for the first settlement on each island that is not a home island. */
  islandBonus: number;
  start: StartRule;
  /** Home islands are the islands of a player's starting settlements; otherwise only the largest island is home. */
  homeFromSetup: boolean;
  pirate: boolean;
  longestRoad: boolean;
  largestArmy: boolean;
  /** Hidden fog stacks by player count (terrain of face-down hexes and their number discs). */
  fog?: Record<number, { terrain: Terrain[]; numbers: number[] }>;
}
const SIDES = ['E', 'SE', 'SW', 'W', 'NW', 'NE'] as const;
const PORT_LETTER: Record<string, PortType> = { '3': 'any', b: 'brick', l: 'lumber', w: 'wool', r: 'grain', o: 'ore' };
const TERRAIN_LETTER: Record<string, Terrain> = { b: 'brick', l: 'lumber', w: 'wool', r: 'grain', o: 'ore', d: 'desert', G: 'gold', '?': 'fog', '~': 'sea' };
const RESOURCE_PORTS: PortType[] = ['brick', 'lumber', 'wool', 'grain', 'ore'];

export interface EdgeTokenSpec { hex: string; side: number; kind: EdgeTokenKind; /** Which port a port token carries. */ port?: PortType }
export interface ScenarioMapInfo {
  robber?: string;
  pirate?: string;
  edgeTokens: EdgeTokenSpec[];
  villages: { hex: string; number: number }[];
  /** Named corners (starting pieces, markers) and edges, as hex + index. */
  corners: Record<string, { hex: string; corner: number }>;
  sides: Record<string, { hex: string; side: number }>;
  /** Pirate fleet path, in order. */
  path: string[];
}
export interface ParsedMap { blueprint: MapBlueprint; info: ScenarioMapInfo }

const hexId = (q: number, r: number) => `h:${q},${r}`;

/** Turn a transcribed map (see mapdata.ts) into a blueprint plus the extra scenario features. */
export function parseMap(raw: RawMap, seed: number): ParsedMap {
  const hexes: HexTile[] = [], harbors: HarborPlacement[] = [];
  const info: ScenarioMapInfo = { edgeTokens: [], villages: [], corners: {}, sides: {}, path: [] };
  const random = rng(seed);
  const open: { q: number; r: number; side: number }[] = [];
  const coordinates = (u: number, r: number) => ({ q: (u - r) / 2, r });
  for (const row of raw.rows) {
    const [rText, rest] = row.split('|') as [string, string];
    const [uText, tokens] = rest.split(':') as [string, string];
    const r = Number(rText), u0 = Number(uText);
    tokens.split(' ').forEach((token, index) => {
      const { q } = coordinates(u0 + index * 2, r);
      const match = /^([blwrodG?~])(\d*)(.*)$/.exec(token);
      if (!match) throw new Error(`Bad map token: ${token}`);
      const terrain = TERRAIN_LETTER[match[1]!]!;
      const id = hexId(q, r);
      hexes.push({ q, r, terrain, number: match[2] ? Number(match[2]) : null });
      for (const port of match[3]!.matchAll(/\+(SE|SW|NW|NE|E|W)([3blwro?])/g)) {
        const side = SIDES.indexOf(port[1] as typeof SIDES[number]);
        if (port[2] === '?') open.push({ q, r, side }); else harbors.push({ q, r, side, type: PORT_LETTER[port[2]!]! });
      }
      for (const edge of match[3]!.matchAll(/\*([vdp])(SE|SW|NW|NE|E|W)/g))
        info.edgeTokens.push({ hex: id, side: SIDES.indexOf(edge[2] as typeof SIDES[number]), kind: ({ v: 'vp', d: 'development', p: 'port' } as const)[edge[1] as 'v' | 'd' | 'p'] });
      for (const village of match[3]!.matchAll(/\*n(\d+)/g)) info.villages.push({ hex: id, number: Number(village[1]) });
      if (match[3]!.includes('*R')) info.robber = id;
      if (match[3]!.includes('*S')) info.pirate = id;
    });
  }
  for (const [kind, name, u, r, index] of raw.features as [string, string, number, number, number][]) {
    const { q } = coordinates(u, r);
    if (kind === 'Z') info.corners[name] = { hex: hexId(q, r), corner: index };
    else if (kind === 'E') info.sides[name] = { hex: hexId(q, r), side: index };
    else if (kind === 'W') info.path[Number(name.slice(1))] = hexId(q, r);
  }
  // Random ports (shown as "?"): the five resource ports first, then three-to-one ports.
  const pool = shuffle([...RESOURCE_PORTS, ...Array<PortType>(Math.max(0, open.length + info.edgeTokens.filter(t => t.kind === 'port').length - RESOURCE_PORTS.length)).fill('any')], random);
  for (const slot of open) harbors.push({ ...slot, type: pool.pop()! });
  const portTokenTypes = shuffle(pool, random);
  info.edgeTokens.filter(t => t.kind === 'port').forEach((token, index) => { token.port = portTokenTypes[index % portTokenTypes.length] ?? 'any'; });
  const robber = info.robber ? { q: Number(info.robber.slice(2).split(',')[0]), r: Number(info.robber.split(',')[1]) } : undefined;
  return { blueprint: { hexes, harbors, robberHex: robber }, info };
}

const FOG_STACK: Terrain[] = ['sea', 'sea', 'gold', 'gold', 'brick', 'brick', 'lumber', 'wool', 'grain', 'grain', 'ore', 'ore'];
const SCENARIOS: ScenarioConfig[] = [
  { id: 'headingForNewShores', name: 'Heading for New Shores', description: 'Settle the main island, then the small islands for bonus points.', target: 14, islandBonus: 2, start: 'largest', homeFromSetup: false, pirate: true, longestRoad: true, largestArmy: true },
  { id: 'fourIslands', name: 'The Four Islands', description: 'Four islands, each unexplored one is worth bonus points.', target: 13, islandBonus: 2, start: 'any', homeFromSetup: true, pirate: true, longestRoad: true, largestArmy: true },
  { id: 'fogIslands', name: 'The Fog Islands', description: 'Hidden hexes are revealed as you sail.', target: 12, islandBonus: 0, start: 'any', homeFromSetup: true, pirate: true, longestRoad: true, largestArmy: true,
    fog: {
      3: { terrain: FOG_STACK, numbers: [3, 3, 4, 5, 6, 8, 9, 10, 11, 12] },
      4: { terrain: FOG_STACK, numbers: [3, 4, 5, 6, 8, 9, 10, 11, 11, 12] }
    } },
  { id: 'throughTheDesert', name: 'Through the Desert', description: 'Cross the desert or sail around it.', target: 14, islandBonus: 2, start: 'largest', homeFromSetup: false, pirate: true, longestRoad: true, largestArmy: true },
  { id: 'forgottenTribe', name: 'The Forgotten Tribe', description: 'Sail for points, development cards and ports.', target: 13, islandBonus: 0, start: 'largest', homeFromSetup: false, pirate: true, longestRoad: true, largestArmy: true },
  { id: 'clothForCatan', name: 'Cloth for Catan', description: 'Trade with island villages for cloth.', target: 14, islandBonus: 0, start: 'large', homeFromSetup: false, pirate: true, longestRoad: false, largestArmy: true },
  { id: 'pirateIslands', name: 'The Pirate Islands', description: 'Build a navy and recapture your fortress.', target: 10, islandBonus: 0, start: 'largest', homeFromSetup: false, pirate: true, longestRoad: false, largestArmy: false },
  { id: 'wondersOfCatan', name: 'The Wonders of Catan', description: 'Race to build a wonder.', target: 10, islandBonus: 1, start: 'largest', homeFromSetup: false, pirate: false, longestRoad: true, largestArmy: true },
  { id: 'newWorld', name: 'New World', description: 'A new set of islands every game.', target: 12, islandBonus: 1, start: 'any', homeFromSetup: true, pirate: true, longestRoad: true, largestArmy: true }
];
export const scenarioConfig = (id: string): ScenarioConfig => SCENARIOS.find(s => s.id === id) ?? (() => { throw new Error('Unknown Seafarers scenario'); })();
export const SEAFARERS_SCENARIOS = SCENARIOS.map(s => s.id);
export const SEAFARERS_PLAYER_COUNTS = [3, 4] as const;
/** Scenarios with a map for 5–6 players: only the generated one, as the fixed maps exist for 3 and 4 players in the supplied book. */
export const SEAFARERS_LARGE_SCENARIOS: readonly string[] = ['newWorld'];

/** The New World island set: 23 land hexes among 19 sea hexes in a frame of 6 rows of 7. */
const NEW_WORLD_SMALL = {
  rows: 6, columns: 7,
  land: [...Array<Terrain>(4).fill('brick'), ...Array<Terrain>(5).fill('lumber'), ...Array<Terrain>(5).fill('wool'), ...Array<Terrain>(5).fill('grain'), ...Array<Terrain>(4).fill('ore')],
  seaHexes: 19,
  numbers: [2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 12],
  threeToOnePorts: 5
};
/** The larger New World for 5–6 players: our own set (the extension book is not among the supplied rulebooks). */
const NEW_WORLD_LARGE = {
  rows: 7, columns: 9,
  land: [...Array<Terrain>(6).fill('brick'), ...Array<Terrain>(7).fill('lumber'), ...Array<Terrain>(7).fill('wool'), ...Array<Terrain>(7).fill('grain'), ...Array<Terrain>(6).fill('ore')],
  seaHexes: 63 - 33,
  numbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 3, 4, 5, 9, 10],
  threeToOnePorts: 8
};
export const NEW_WORLD_LARGE_FROM = 5;
const NEIGHBORS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** Random New World map: shuffled hexes, red numbers kept apart, ports spaced by at least one edge. */
export function newWorldBlueprint(seed: number, players = 4): MapBlueprint {
  const random = rng(seed); const NEW_WORLD: typeof NEW_WORLD_SMALL = players >= NEW_WORLD_LARGE_FROM ? NEW_WORLD_LARGE : NEW_WORLD_SMALL;
  for (let attempt = 0; attempt < 200; attempt++) {
    const cells: [number, number][] = [];
    for (let r = 0; r < NEW_WORLD.rows; r++) for (let i = 0; i < NEW_WORLD.columns; i++) cells.push([i - Math.floor(r / 2), r]);
    const layout = shuffle<Terrain>([...NEW_WORLD.land, ...Array<Terrain>(NEW_WORLD.seaHexes).fill('sea')], random);
    const key = (q: number, r: number) => `${q},${r}`;
    const index = new Map(cells.map(([q, r], i) => [key(q, r), i]));
    const landCells = cells.filter((_, i) => layout[i] !== 'sea');
    const tokens = shuffle([...NEW_WORLD.numbers], random);
    const isRed = (n: number) => n === 6 || n === 8;
    const at = new Map(landCells.map((c, i) => [key(c[0], c[1]), tokens[i]!]));
    const clash = landCells.some(([q, r]) => isRed(at.get(key(q, r))!) && NEIGHBORS.some(([dq, dr]) => { const n = at.get(key(q + dq, r + dr)); return n !== undefined && isRed(n); }));
    if (clash) continue;
    const hexes: HexTile[] = cells.map(([q, r], i) => ({ q, r, terrain: layout[i]!, number: layout[i] === 'sea' ? null : at.get(key(q, r))! }));
    // Ports sit on land/sea edges; two ports may not share a corner.
    const coast: HarborPlacement[] = [];
    for (const [q, r] of landCells) NEIGHBORS.forEach(([dq, dr], side) => {
      const n = index.get(key(q + dq, r + dr));
      if (n !== undefined && layout[n] === 'sea') coast.push({ q, r, side, type: 'any' });
    });
    const corner = (h: HarborPlacement, k: number) => { const a = (Math.PI / 180) * (60 * ((h.side + k) % 6) - 30); const x = Math.sqrt(3) * (h.q + h.r / 2) + Math.cos(a), y = 1.5 * h.r + Math.sin(a); return `${Math.round(x * 100)},${Math.round(y * 100)}`; };
    const types: PortType[] = shuffle([...RESOURCE_PORTS, ...Array<PortType>(NEW_WORLD.threeToOnePorts).fill('any')], random);
    const used = new Set<string>(), harbors: HarborPlacement[] = [];
    for (const spot of shuffle(coast, random)) {
      if (harbors.length === types.length) break;
      const ends = [corner(spot, 0), corner(spot, 1)];
      if (ends.some(e => used.has(e))) continue;
      ends.forEach(e => used.add(e)); harbors.push({ ...spot, type: types[harbors.length]! });
    }
    if (harbors.length < types.length) continue;
    const landIds = hexes.filter(h => h.terrain !== 'sea');
    const robber = landIds[random() * landIds.length | 0]!;
    return { hexes, harbors, robberHex: { q: robber.q, r: robber.r } };
  }
  throw new Error('Could not build a New World map');
}

export function scenarioMapBlueprint(scenario: string, players: number, seed: number): ParsedMap {
  if (scenario === 'newWorld') { const blueprint = newWorldBlueprint(seed, players); return { blueprint, info: { edgeTokens: [], villages: [], corners: {}, sides: {}, path: [], robber: undefined, pirate: pickSea(blueprint, seed) } }; }
  const raw = MAP_DATA[scenario]?.[players];
  if (!raw) throw new Error(`No ${scenario} map for ${players} players`);
  return parseMap(raw, seed);
}
function pickSea(blueprint: MapBlueprint, seed: number): string | undefined {
  const sea = blueprint.hexes.filter(h => h.terrain === 'sea');
  const hex = sea[Math.floor(rng(seed ^ 0x9e37)() * sea.length)];
  return hex && hexId(hex.q, hex.r);
}
