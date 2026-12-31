import type { ReactElement, ReactNode } from 'react';
import type { Action, Hand } from '@hex/rules';
import type { ActionSpec } from './actions';
import type { SoundCue } from './sound';
import type { Snapshot, VisibleGame } from './types';

/** What the table passes to anything an expansion draws or asks. */
export interface ModuleContext {
  snapshot: Snapshot;
  game: VisibleGame;
  viewerId: string;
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
/** A card or token in the viewer's hand. `at` is the menu it opens (see `actions.tsx`); `named` cards share one picture, so they carry their name. `text` says what a card does, on the large card that pops up. */
export interface HandCard { at: string; label: string; asset: string; named?: boolean; text?: string }
/** One small number with its picture; `label` says what it is on hover. `good` and `bad` stand out. */
export interface Info { icon: string; label: string; value?: string | number; tone?: 'good' | 'bad' }
/**
 * What an expansion contributes to the client. Each part is optional: board SVG layers, pieces
 * bought from the dock, numbers on the players' and the bank's islets, clickable actions, and card art.
 */
export interface ClientModule {
  id: string;
  boardLayers?: (ctx: ModuleContext) => ReactNode;
  /** Tile art by hex id, for hexes the expansion gives their own look. */
  tileArt?: (ctx: ModuleContext) => Record<string, string>;
  purchases?: Purchase[];
  hand?: (ctx: ModuleContext) => HandCard[];
  /** Where each legal action is clicked, and how its choices look. */
  actions?: ActionSpec;
  /** The base development deck is not used. */
  noDevelopment?: boolean;
  /** Shown on a player's islet, and on the bank's. Give a player the same entries all game, so the islets keep their size. */
  playerInfo?: (ctx: ModuleContext, playerId: string) => Info[];
  bankInfo?: (ctx: ModuleContext) => Info[];
  cardArt?: Record<string, { label: string; asset: string }>;
  /** What a change in the expansion's public state sounds like; the first one that applies is heard. */
  cues?: readonly { field: string; cue: SoundCue; /** Also when the change comes with the end of a turn. */ atTurnEnd?: boolean }[];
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
