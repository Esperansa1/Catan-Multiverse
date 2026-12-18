import { it } from 'vitest';
import { applyAction, createGame, legalActions, pick, seededRandom, scoreOf, type GameState } from '../src/index.js';
import { people } from './helpers.js';

const CASES: [string, string, number, string[], string | undefined][] = [
  ['base 4p', 'beginner', 4, [], undefined], ['base 6p', 'grandIsland', 6, [], undefined],
  ['C&K 3p', 'beginner', 3, ['citiesKnights'], 'citiesKnights'],
  ['Seafarers NewShores 3p', 'seafarers-headingForNewShores', 3, ['seafarers'], 'headingForNewShores'],
  ['T&B combined 3p', 'tb-traders', 3, ['tradersBarbarians'], 'tradersBarbarians'],
  ['E&P landHo 3p', 'ep-landHo', 3, ['explorersPirates'], 'landHo']
];
/** Play every case to the end for one seed. Each seed has its own zz-finish-<seed>.test.ts so the seeds run in parallel. */
export function finishGames(seed: number): void {
  for (const [name, map, n, exp, sc] of CASES) it(name, () => {
    const random = seededRandom(seed * 31); let s: GameState = createGame(people(n), map, seed, exp as any, sc as any, seed); let steps = 0;
    for (; steps < 60000 && s.phase !== 'finished'; steps++) {
      const o = s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
      const prod = o.filter(x => !['endTurn', 'respondTrade', 'offerTrade', 'bankTrade'].includes(x.action.type));
      const c = pick(prod.length && random.int(5) ? prod : o, random);
      s = applyAction(s, c.id, c.action, random);
    }
    console.log(`RESULT ${name} seed ${seed}: ${s.phase}${s.phase === 'finished' ? ` winner ${s.winner} turn ${s.turn}` : ''} after ${steps} steps, target ${s.targetScore}`);
  }, 600_000);
}
