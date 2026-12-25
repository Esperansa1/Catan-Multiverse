import { expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, seededRandom, scoreOf, type GameState } from '../src/index.js';
import { people } from './helpers.js';

const SEAFARERS = ['headingForNewShores', 'fourIslands', 'fogIslands', 'throughTheDesert', 'forgottenTribe', 'clothForCatan', 'pirateIslands', 'wondersOfCatan', 'newWorld'];
const TRADERS: [string, string][] = [['fishermen', 'tb-fishermen'], ['rivers', 'tb-rivers'], ['caravans', 'tb-caravans'], ['barbarianAttack', 'tb-barbarians'], ['tradersBarbarians', 'tb-traders']];
const EXPLORERS = ['landHo', 'pirateLairs', 'fishForCatan', 'spicesForCatan', 'explorersPirates'];
/** Every scenario the lobby offers, plus the 5–6 player base game. */
export const CASES: [string, string, number, string[], string | undefined][] = [
  ['base 4p', 'classic', 4, [], undefined], ['base 6p', 'grandIsland', 6, [], undefined],
  ['C&K 3p', 'classic', 3, ['citiesKnights'], 'citiesKnights'],
  ...SEAFARERS.map(sc => [`Seafarers ${sc} 3p`, `seafarers-${sc}`, 3, ['seafarers'], sc] as [string, string, number, string[], string]),
  ...TRADERS.map(([sc, map]) => [`T&B ${sc} 3p`, map, 3, ['tradersBarbarians'], sc] as [string, string, number, string[], string]),
  ...EXPLORERS.map(sc => [`E&P ${sc} 3p`, `ep-${sc}`, 3, ['explorersPirates'], sc] as [string, string, number, string[], string])
];
const MAX_STEPS = 60000;
/** Play every case to a winner for one seed. Each seed has its own zz-finish-<seed>.test.ts so the seeds run in parallel. */
export function finishGames(seed: number): void {
  for (const [name, map, n, exp, sc] of CASES) it(name, () => {
    const random = seededRandom(seed * 31); let s: GameState = createGame(people(n), map, seed, exp as any, sc as any, seed); let steps = 0;
    for (; steps < MAX_STEPS && s.phase !== 'finished'; steps++) {
      const o = s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
      if (!o.length) throw new Error(`${name} seed ${seed}: no legal action in phase ${s.phase}`);
      const prod = o.filter(x => !['endTurn', 'respondTrade', 'offerTrade', 'cancelTrade', 'bankTrade'].includes(x.action.type));
      const c = pick(prod.length && random.int(5) ? prod : o, random);
      s = applyAction(s, c.id, c.action, random);
    }
    console.log(`RESULT ${name} seed ${seed}: ${s.phase}${s.phase === 'finished' ? ` winner ${s.winner} turn ${s.turn}` : ''} after ${steps} steps, target ${s.targetScore}`);
    // A game that never ends is a rules bug (a score ceiling below the target), not slow luck.
    expect(s.phase, `${name} seed ${seed} did not reach a winner in ${MAX_STEPS} steps`).toBe('finished');
  }, 600_000);
}
