import { registerRuleModule } from '../extensions.js';
import { fishermenModule } from './fishermen.js';

registerRuleModule(fishermenModule);
export { FISH_RULES } from './fishermen.js';
export type { FishState } from './fishermen.js';
export { TB } from './common.js';
// The expansion becomes selectable only when every scenario passes its tests: see ROADMAP Phase 4.
