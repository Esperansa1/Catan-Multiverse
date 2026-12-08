import { registerMapDefinition, rng, shuffle, type HexTile } from '../board.js';
import { renumber } from '../tb/common.js';
import { EP_RULES, SCENARIO_FEATURES, type Region } from './common.js';

/** Our own layout: a two-column home island, the Council hex in the sea to its east, and two unexplored regions of 16 hexes. */
const GRID = [
  'SSSSSSSSSSSSSS',
  'SLLSSSSSPPPPPS',
  'SLLSSSSPPPPPPS',
  'SLLSSSSSPPPPPS',
  'SLLSSSCSSSSSSS',
  'SLLSSSSSGGGGGS',
  'SLLSSSSGGGGGGS',
  'SLLSSSSSGGGGGS',
  'SSSSSSSSSSSSSS'
];
const ROW0 = -4;
export const hexKey = (q: number, r: number) => `h:${q},${r}`;
export interface Cell { q: number; r: number; kind: 'S' | 'L' | 'C' | 'P' | 'G' }
export function layout(): Cell[] {
  const out: Cell[] = [];
  GRID.forEach((row, i) => {
    const r = ROW0 + i;
    [...row].forEach((kind, c) => out.push({ q: c - (r - (r & 1)) / 2, r, kind: kind as Cell['kind'] }));
  });
  return out;
}
export const REGION_OF: Record<string, Region> = { P: 'parrot', G: 'goose' };

function blueprint(seed: number) {
  const random = rng(seed);
  const terrain = shuffle([...EP_RULES.islandTerrain], random);
  let land = 0;
  const hexes: HexTile[] = layout().map(({ q, r, kind }) => ({ q, r, number: null,
    terrain: kind === 'L' ? terrain[land++]! : kind === 'P' || kind === 'G' ? 'fog' : 'sea' }));
  const numbers = shuffle([...EP_RULES.islandNumbers], random); let n = 0;
  for (const h of hexes) if (h.terrain !== 'sea' && h.terrain !== 'fog') h.number = numbers[n++]!;
  renumber(hexes.filter(h => h.number !== null), seed ^ 0x3c1d);
  return { hexes, robberHex: undefined };
}
const NAMES: Record<string, string> = { landHo: 'Land Ho!', pirateLairs: 'Pirate Lairs', fishForCatan: 'Fish for Catan', spicesForCatan: 'Spices for Catan', explorersPirates: 'Explorers & Pirates' };
for (const scenario of Object.keys(SCENARIO_FEATURES)) registerMapDefinition({
  id: `ep-${scenario}`, name: NAMES[scenario]!, description: 'A home island, the Council hex and two unexplored regions.', kind: 'random',
  supportedPlayers: [3, 4], expansions: ['explorersPirates'], scenario
}, blueprint);
