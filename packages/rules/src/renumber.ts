import { placeTokens, rng, type HexTile } from './board.js';

/** Deal the number discs again over the hexes that carry one, so no two red numbers touch. */
export function renumber(hexes: HexTile[], seed: number): void {
  const land = hexes.filter(h => h.number !== null);
  const tokens = placeTokens(land.map(h => [h.q, h.r] as [number, number]), land.map(h => h.number!), rng(seed));
  land.forEach((h, i) => { h.number = tokens[i]!; });
}
