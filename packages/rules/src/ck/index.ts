import { registerRuleModule } from '../extensions.js';
import { citiesKnightsModule } from './module.js';

registerRuleModule(citiesKnightsModule);
export { CK, CK_RULES, PROGRESS, TRACKS, ck, progressLabel } from './state.js';
export type { CkState, Track, Knight } from './state.js';
// The expansion becomes selectable only when its tests pass: see ROADMAP Phase 3.
