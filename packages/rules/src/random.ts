/** Randomness the engine may use. Only the server (or a test) supplies one. */
export interface Random { int(maxExclusive: number): number }
export function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => { x += 0x6D2B79F5; let t = x; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function seededRandom(seed: number): Random {
  const next = rng(seed);
  return { int: max => Math.floor(next() * max) };
}
export function shuffle<T>(values: T[], random: () => number): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j]!, result[i]!]; }
  return result;
}
export const pick = <T>(values: readonly T[], random: Random): T => values[random.int(values.length)]!;
