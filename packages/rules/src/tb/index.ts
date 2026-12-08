import { registerRuleModule } from '../extensions.js';
import { fishermenModule } from './fishermen.js';
import { riversModule } from './rivers.js';
import { caravansModule } from './caravans.js';
import { barbarianAttackModule } from './barbarians.js';
import { tradersBarbariansModule } from './combined.js';

registerRuleModule(fishermenModule);
registerRuleModule(riversModule);
registerRuleModule(caravansModule);
registerRuleModule(barbarianAttackModule);
registerRuleModule(tradersBarbariansModule);
export { FISH_RULES } from './fishermen.js';
export type { FishState } from './fishermen.js';
export { RIVER_RULES } from './rivers.js';
export type { RiversState } from './rivers.js';
export { CARAVAN_RULES } from './caravans.js';
export type { CaravanState } from './caravans.js';
export { BARB_RULES } from './barbarians.js';
export type { BarbState } from './barbarians.js';
export { TRADERS_RULES } from './combined.js';
export type { TradersState } from './combined.js';
export { TB } from './common.js';
// The expansion becomes selectable only when every scenario passes its tests: see ROADMAP Phase 4.
