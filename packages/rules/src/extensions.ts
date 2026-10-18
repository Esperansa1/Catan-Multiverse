import type { Action, Expansion, GameState } from './model.js';

export interface ExpansionDescription {
  id: Expansion;
  name: string;
  scenarios: readonly string[];
  playable: boolean;
}

export const EXPANSIONS: readonly ExpansionDescription[] = [
  { id: 'seafarers', name: 'Seafarers', scenarios: ['headingForNewShores','fourIslands','fogIslands','throughTheDesert','forgottenTribe','clothForCatan','pirateIslands','wondersOfCatan','newWorld'], playable: false },
  { id: 'citiesKnights', name: 'Cities & Knights', scenarios: ['citiesKnights'], playable: false },
  { id: 'tradersBarbarians', name: 'Traders & Barbarians', scenarios: ['fishermen','rivers','caravans','barbarianAttack','tradersBarbarians'], playable: false },
  { id: 'explorersPirates', name: 'Explorers & Pirates', scenarios: ['landHo','pirateLairs','fishForCatan','spicesForCatan','explorersPirates'], playable: false }
];

export interface RuleModule {
  readonly id: Expansion;
  readonly scenarios: readonly string[];
  supports(other: Expansion): boolean;
  initialize(state: GameState): void;
  beforeAction(state: GameState, actorId: string, action: Action): void;
  afterAction(state: GameState, actorId: string, action: Action): void;
  applyExtensionAction(state: GameState, actorId: string, command: string, payload: unknown): void;
  projectState(state: GameState, viewerId: string): unknown;
}

export abstract class BaseRuleModule implements RuleModule {
  abstract readonly id: Expansion;
  abstract readonly scenarios: readonly string[];
  supports(other: Expansion): boolean {
    return !((this.id === 'seafarers' && other === 'explorersPirates') || (this.id === 'explorersPirates' && other === 'seafarers'));
  }
  initialize(_state: GameState): void {}
  beforeAction(_state: GameState, _actorId: string, _action: Action): void {}
  afterAction(_state: GameState, _actorId: string, _action: Action): void {}
  applyExtensionAction(_state: GameState, _actorId: string, _command: string, _payload: unknown): void {
    throw new Error('Expansion action unavailable');
  }
  projectState(_state: GameState, _viewerId: string): unknown { return undefined; }
}

const modules = new Map<Expansion, RuleModule>();
export function registerRuleModule(module: RuleModule): void {
  if (modules.has(module.id)) throw new Error(`Rule module already registered: ${module.id}`);
  modules.set(module.id, module);
}
export function configuredModules(expansions: Expansion[], scenarioId: string): RuleModule[] {
  const selected = expansions.map(id => {
    const module = modules.get(id);
    if (!module) throw new Error(`Expansion not implemented: ${id}`);
    return module;
  });
  if (selected.length && !selected.some(module => module.scenarios.includes(scenarioId))) throw new Error('Scenario unavailable');
  for (const module of selected) for (const other of selected) if (other !== module && !module.supports(other.id)) throw new Error('Incompatible expansions');
  return selected;
}
