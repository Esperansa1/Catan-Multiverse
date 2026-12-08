import { registerRuleModule } from '../extensions.js';
import { fishermenModule } from './fishermen.js';
import { riversModule } from './rivers.js';

registerRuleModule(fishermenModule);
registerRuleModule(riversModule);
export { FISH_RULES } from './fishermen.js';
export type { FishState } from './fishermen.js';
export { RIVER_RULES } from './rivers.js';
export type { RiversState } from './rivers.js';
export { TB } from './common.js';
// The expansion becomes selectable only when every scenario passes its tests: see ROADMAP Phase 4.
