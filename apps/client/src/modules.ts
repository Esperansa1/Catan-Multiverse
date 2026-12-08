import type { ReactNode } from 'react';
import type { Action, Player } from '@hex/rules';
import type { Snapshot, VisibleGame, SelfPlayer } from './types';

/** What the table passes to anything an expansion draws or asks. */
export interface ModuleContext {
  snapshot: Snapshot;
  game: VisibleGame;
  viewerId: string;
  self?: SelfPlayer;
  isTurn: boolean;
  act: (action: Action | object) => void;
  /** Board mode and one selected id (a ship or hex) shared between module layers, buttons and prompts. */
  mode: string | null;
  setMode: (mode: string | null) => void;
  selection: string | null;
  setSelection: (id: string | null) => void;
}
export interface BuildButton { id: string; label: string; icon: string; cost?: string; disabled: boolean; onClick: () => void }
export interface PlayerPieces { owner: Player | SelfPlayer; pieceArt: number }
/**
 * What an expansion contributes to the client. Each part is optional: board SVG layers, build
 * buttons for the dock, sidebar panels, prompts for pending decisions, and card art.
 */
export interface ClientModule {
  id: string;
  boardLayers?: (ctx: ModuleContext) => ReactNode;
  buildButtons?: (ctx: ModuleContext) => BuildButton[];
  sidebarPanels?: (ctx: ModuleContext) => ReactNode;
  /** Prompts for a decision the viewer must make (kind comes from `pending`). */
  prompts?: (ctx: ModuleContext) => ReactNode;
  cardArt?: Record<string, { label: string; asset: string }>;
}

const clientModules = new Map<string, ClientModule>();
export function registerClientModule(module: ClientModule): void {
  if (clientModules.has(module.id)) throw new Error(`Client module already registered: ${module.id}`);
  clientModules.set(module.id, module);
}
export const clientModulesFor = (expansions: readonly string[]): ClientModule[] =>
  expansions.flatMap(id => clientModules.get(id) ?? []);
export function clientCardArt(id: string): { label: string; asset: string } | undefined {
  for (const module of clientModules.values()) if (module.cardArt?.[id]) return module.cardArt[id];
  return undefined;
}
