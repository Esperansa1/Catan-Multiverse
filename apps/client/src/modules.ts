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
/** One piece a clicked empty spot could take; the placement menu shows one button per choice. */
export interface SpotChoice { id: string; label: string; icon: string; allowed: boolean; confirm: () => void }
export type SpotKind = 'vertex' | 'edge';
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
  /** Pieces this module can put on a corner or edge the viewer clicked outside any build mode. */
  suggestAt?: (ctx: ModuleContext, kind: SpotKind, id: string) => SpotChoice[];
}

/** Legal module commands whose only argument is the clicked spot, offered as one choice each. */
export function spotCommands(ctx: ModuleContext, id: string, pieces: Record<string, { label: string; icon: string }>): SpotChoice[] {
  return (ctx.game.legal.extensions as Extract<Action, { type: 'extension' }>[]).flatMap(action => {
    const piece = pieces[action.command]; const args = Object.values((action.payload ?? {}) as Record<string, unknown>);
    return piece && args.length === 1 && args[0] === id ? [{ id: action.command, ...piece, allowed: true, confirm: () => ctx.act(action) }] : [];
  });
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
