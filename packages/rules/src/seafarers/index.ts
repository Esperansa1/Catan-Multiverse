import { registerMapDefinition, MAPS } from '../board.js';
import { EXPANSIONS, registerRuleModule } from '../extensions.js';
import { seafarersModule } from './module.js';
import { scenarioConfig, scenarioMapBlueprint, SEAFARERS_LARGE_SCENARIOS, SEAFARERS_PLAYER_COUNTS, SEAFARERS_SCENARIOS } from './scenarios.js';
import './rules.js';

export { seaState, legalShipEdges, movableShips, shipTargets, SEA_RULES, SEAFARERS } from './module.js';
export type { SeaState } from './module.js';
export { scenarioConfig, SEAFARERS_SCENARIOS } from './scenarios.js';
export { WONDER_RULES } from './wonders.js';
export type { WonderState } from './wonders.js';

/** Maps are named by scenario; fixed ones use a stable seed so their random ports never change. */
const FIXED_SEED_BASE = 71000;
registerRuleModule(seafarersModule);
SEAFARERS_SCENARIOS.forEach((scenario, index) => {
  const config = scenarioConfig(scenario);
  registerMapDefinition({
    id: `seafarers-${scenario}`, name: config.name, description: config.description,
    kind: scenario === 'newWorld' ? 'random' : 'fixed', ...(scenario === 'newWorld' ? {} : { fixedSeed: FIXED_SEED_BASE + index }),
    supportedPlayers: SEAFARERS_LARGE_SCENARIOS.includes(scenario) ? [...SEAFARERS_PLAYER_COUNTS, 5, 6] : [...SEAFARERS_PLAYER_COUNTS], expansions: ['seafarers'], scenario
  }, (seed, players) => scenarioMapBlueprint(scenario, players, seed).blueprint);
});
void MAPS;
// The expansion becomes selectable only when every scenario passes its tests: see ROADMAP Phase 2.
export const SEAFARERS_PLAYABLE = true;
void EXPANSIONS;
