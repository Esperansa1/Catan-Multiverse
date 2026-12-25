import type { ReactElement, ReactNode } from 'react';
import type { Action, Hand, Player } from '@hex/rules';
import type { ActionSpec } from './actions';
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
/** One thing a clicked spot or piece can do; the placement menu shows one button per choice. */
export interface SpotChoice {
  id: string; label: string; icon?: string | ReactElement; allowed: boolean; confirm: () => void;
  cost?: Hand; note?: string;
}
export type SpotKind = 'vertex' | 'edge';
/** A piece bought from the dock and then placed on the board. */
export interface Purchase { command: string; label: string; icon: (ctx: ModuleContext) => string; cost: Hand }
/** A card or token in the viewer's hand. `at` is the menu it opens (see `actions.tsx`); `named` cards share one picture, so they carry their name. */
export interface HandCard { at: string; label: string; asset: string; named?: boolean }
export interface PlayerPieces { owner: Player | SelfPlayer; pieceArt: number }
/**
 * What an expansion contributes to the client. Each part is optional: board SVG layers, pieces
 * bought from the dock, sidebar panels, clickable actions, and card art.
 */
export interface ClientModule {
  id: string;
  boardLayers?: (ctx: ModuleContext) => ReactNode;
  /** Extra sea to the right of the island, in board units, for what the layers draw there. */
  boardRoom?: number;
  /** Tile art by hex id, for hexes the expansion gives their own look. */
  tileArt?: (ctx: ModuleContext) => Record<string, string>;
  purchases?: Purchase[];
  hand?: (ctx: ModuleContext) => HandCard[];
  /** Where each legal action is clicked, and how its choices look. */
  actions?: ActionSpec;
  /** The base development deck is not used. */
  noDevelopment?: boolean;
  sidebarPanels?: (ctx: ModuleContext) => ReactNode;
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
