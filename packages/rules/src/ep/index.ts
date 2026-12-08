import { registerRuleModule } from '../extensions.js';
import { ExplorersPiratesModule, EP_SCENARIO_IDS } from './module.js';
import './map.js';

for (const scenario of EP_SCENARIO_IDS) registerRuleModule(new ExplorersPiratesModule(scenario));
export { EP, EP_RULES, SCENARIO_FEATURES } from './common.js';
export type { EpState, Ship, Piece, Mission } from './common.js';
export { EP_SCENARIO_IDS } from './module.js';
