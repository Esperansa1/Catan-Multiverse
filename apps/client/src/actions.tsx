import { Fragment, type CSSProperties, type ReactElement } from 'react';
import type { Action, Hand } from '@hex/rules';
import { HexSpot, Standing } from './art';
import { cardAsset, cardLabel } from './constants';
import { clientModulesFor, type ModuleContext } from './modules';

/**
 * Expansion actions are played by clicking the thing they concern. Each module says where a legal action lives (`slots`);
 * this file turns that into click targets, menus, follow-up choices on the board and card pickers.
 */
type Command = Extract<Action, { type: 'extension' }>;
type Payload = Record<string, unknown>;
interface Candidate { action: Command; payload: Payload }
/** The command being played and what has been chosen for it so far; kept in the table's selection as JSON. */
interface Pick { command: string; chosen: Payload }

/** Anchors that are part of the table rather than the board. A hand card uses `card:<id>`. */
export const TRADE = 'trade', DEVELOPMENT = 'development';
export interface Slot {
  /** What to click: a corner, edge or hex id, an id the module can `locate`, or one of the table anchors above. */
  at: string;
  label: string;
  icon?: string | ReactElement;
  cost?: Hand;
  /** Why the option is greyed out, or a short remark. */
  note?: string;
  /** Payload already settled by picking this option; anything left is asked for next. */
  chosen?: Payload;
  /** An empty spot: clickable, but not marked on the board. */
  quiet?: boolean;
}
export interface MenuItem extends Slot { command: string; allowed: boolean }
export interface Point { x: number; y: number }
/** How one option of a follow-up choice looks. Options that all have images are shown as large cards. */
export interface Face { label: string; images?: string[]; note?: string; named?: boolean }
export interface ActionSpec {
  /** Title of the prompt for each command. */
  titles: Record<string, string>;
  slots: (ctx: ModuleContext, command: string, payload: Payload) => Slot[];
  /** Options a piece always lists; shown greyed out with a note while they are not legal. */
  idle?: (ctx: ModuleContext) => (Slot & { command: string })[];
  /** Commands the table is waiting on, asked for without a click on anything. */
  asks?: (ctx: ModuleContext, command: string) => boolean;
  face?: (ctx: ModuleContext, key: string, value: unknown) => Face | undefined;
  /** A line under the title of a card choice. */
  hint?: (ctx: ModuleContext, command: string) => string | undefined;
  /** Board position of ids the board itself does not know. */
  locate?: (ctx: ModuleContext, id: unknown) => Point | undefined;
}

const PICK = 'pick';
const MARKER = .26;
/** Stands for "without this" in a stored pick: JSON drops undefined, and the choice would be asked again. */
const LEFT_OUT = '(left out)';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const specOf = (ctx: ModuleContext) => clientModulesFor(ctx.game.expansions).find(module => module.actions)?.actions;
const legal = (ctx: ModuleContext): Candidate[] =>
  (ctx.game.legal.extensions as Command[]).map(action => ({ action, payload: (action.payload ?? {}) as Payload }));
/** The board mode to fall back to when a choice ends: setup and the robber keep asking for their piece. */
const restMode = (ctx: ModuleContext) => ctx.game.phase === 'robber' ? 'robber' : ctx.game.phase === 'setupRoad' ? 'road' : null;

function currentPick(ctx: ModuleContext): Pick | null {
  if (ctx.mode !== PICK || !ctx.selection) return null;
  try {
    const pick = JSON.parse(ctx.selection) as Pick;
    return { command: pick.command, chosen: Object.fromEntries(Object.entries(pick.chosen).map(([key, value]) => [key, value === LEFT_OUT ? undefined : value])) };
  } catch { return null; }
}
const matching = (ctx: ModuleContext, pick: Pick) => legal(ctx).filter(c => c.action.command === pick.command
  && Object.entries(pick.chosen).every(([key, value]) => same(c.payload[key], value)));
/** Choices on screen now: the picked command, or else one group per command the table is waiting on. */
export function openChoices(ctx: ModuleContext): { pick: Pick; list: Candidate[]; key?: string; asked: boolean }[] {
  const pick = currentPick(ctx); const asks = specOf(ctx)?.asks;
  const picks = pick ? [pick] : asks ? [...new Set(legal(ctx).map(c => c.action.command))].filter(c => asks(ctx, c)).map(command => ({ command, chosen: {} })) : [];
  return picks.map(p => { const list = matching(ctx, p); return { pick: p, list, key: nextKey(list, p), asked: !pick }; }).filter(group => group.list.length);
}
/** The next thing to choose: the first payload key the legal plays still disagree on. */
function nextKey(list: Candidate[], pick: Pick): string | undefined {
  const keys = [...new Set(list.flatMap(c => Object.keys(c.payload)))].filter(key => !(key in pick.chosen));
  return keys.find(key => new Set(list.map(c => JSON.stringify(c.payload[key]))).size > 1) ?? keys[0];
}
const optionsOf = (list: Candidate[], key?: string): unknown[] =>
  key ? [...new Map(list.map(c => [JSON.stringify(c.payload[key]), c.payload[key]])).values()] : [];

export function locate(ctx: ModuleContext, id: unknown): Point | undefined {
  const { board } = ctx.game;
  if (typeof id === 'string') {
    if (board.hexes[id]) return board.hexes[id];
    if (board.vertices[id]) return board.vertices[id];
    const edge = board.edges[id];
    if (edge) { const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  }
  return specOf(ctx)?.locate?.(ctx, id);
}

export function cancelPick(ctx: ModuleContext) { ctx.setMode(restMode(ctx)); ctx.setSelection(null); }
/** True when a pick no longer matches any legal play, e.g. after another player's action. */
export const pickIsStale = (ctx: ModuleContext) => ctx.mode === PICK && !openChoices(ctx).length;
export const pickedCommand = (ctx: ModuleContext) => currentPick(ctx)?.command;
/** Starts a command with part of it settled: sent at once when nothing is left to choose, else the board asks for the rest. */
export function begin(ctx: ModuleContext, command: string, chosen: Payload = {}) {
  const pick = { command, chosen }; const left = matching(ctx, pick);
  if (!left.length) return;
  // The rules may list one play twice, so what counts is that no key is left to choose.
  if (left.every(c => Object.keys(c.payload).every(key => key in chosen))) { ctx.act(left[0]!.action); cancelPick(ctx); return; }
  ctx.setMode(PICK); ctx.setSelection(JSON.stringify(pick, (_key, value) => value === undefined ? LEFT_OUT : value));
}

/** Every menu the viewer can open now, by anchor. */
export function menusFor(ctx: ModuleContext): Map<string, MenuItem[]> {
  const menus = new Map<string, MenuItem[]>(); const spec = specOf(ctx);
  if (!spec || !ctx.isTurn || !['roll', 'action'].includes(ctx.game.phase)) return menus;
  const add = (item: MenuItem) => {
    const items = menus.get(item.at) ?? menus.set(item.at, []).get(item.at)!;
    const twin = items.find(i => i.command === item.command && i.label === item.label && (item.at !== TRADE || same(i.chosen, item.chosen)));
    if (!twin) items.push(item);
    // Two plays behind one option: keep what they agree on, and ask for the rest after the click.
    else if (item.allowed) twin.chosen = Object.fromEntries(Object.entries(twin.chosen ?? {}).filter(([key, value]) => same(item.chosen?.[key], value)));
  };
  for (const { action, payload } of legal(ctx)) if (!spec.asks?.(ctx, action.command))
    for (const slot of spec.slots(ctx, action.command, payload)) add({ ...slot, command: action.command, allowed: true });
  const idle = ctx.game.phase === 'action' && !ctx.game.pending.length ? spec.idle?.(ctx) ?? [] : [];
  for (const slot of idle) if (!menus.get(slot.at)?.some(i => i.command === slot.command && i.label === slot.label)) add({ ...slot, allowed: false });
  // A piece lists its options in the same order whether they are open or not.
  const order = (item: MenuItem) => { const i = idle.findIndex(s => s.at === item.at && s.command === item.command && s.label === item.label); return i < 0 ? idle.length : i; };
  for (const items of menus.values()) items.sort((a, b) => order(a) - order(b));
  return menus;
}

/** Click targets over pieces and tiles that have a menu; the ones with something to do now carry a ring. */
export function ActionAnchors({ ctx, menus, onOpen }: { ctx: ModuleContext; menus: Map<string, MenuItem[]>; onOpen: (id: string, element: Element) => void }) {
  return <g className="action-anchors">{[...menus].map(([id, items]) => {
    const point = locate(ctx, id); if (!point) return null;
    const cue = items.some(item => item.allowed && !item.quiet);
    return <Fragment key={id}>{cue && <Standing name="cue" x={point.x} y={point.y} size={.34}/>}<circle className={`action-anchor ${cue ? 'action-anchor-cue' : ''}`} data-anchor={id} data-commands={items.map(item => item.command).join(' ')}
      cx={point.x} cy={point.y} r={cue ? .34 : MARKER} role="button" tabIndex={cue ? 0 : -1} aria-label={items.map(item => item.label).join(', ')}
      onClick={event => { event.stopPropagation(); onOpen(id, event.currentTarget); }}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); onOpen(id, event.currentTarget); } }}/></Fragment>;
  })}</g>;
}

/** Spots that finish or continue the current choice. */
export function ActionTargets({ ctx }: { ctx: ModuleContext }) {
  return <g className="action-targets">{openChoices(ctx).flatMap(({ pick, list, key }) => optionsOf(list, key).map(value => {
    const point = locate(ctx, value);
    const spot = { 'data-legal-placement': 'action', 'data-command': pick.command, 'data-spot': String(value), onClick: () => begin(ctx, pick.command, { ...pick.chosen, [key!]: value }) };
    return point && (ctx.game.board.hexes[String(value)]
      ? <g key={`${pick.command}${String(value)}`} className="robber-spot" {...spot}><HexSpot x={point.x} y={point.y}/></g>
      : <Standing key={`${pick.command}${String(value)}`} name="spot" x={point.x} y={point.y} size={MARKER}><circle className="placement-marker" cx={point.x} cy={point.y} r={MARKER} {...spot}/></Standing>);
  }))}</g>;
}

function defaultFace(ctx: ModuleContext, value: unknown): Face {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const cards = Object.entries(value as Hand).filter(([, n]) => n > 0);
    return { label: cards.map(([id, n]) => `${n} ${cardLabel(id)}`).join(' + '), images: cards.flatMap(([id, n]) => Array.from({ length: n }, () => cardAsset(id))) };
  }
  if (Array.isArray(value)) return { label: value.join(' + ') || 'None' };
  const player = ctx.game.players.find(p => p.id === value); if (player) return { label: player.name };
  if (typeof value === 'string' && ctx.game.cardTypes.some(card => card.id === value)) return { label: cardLabel(value), images: [cardAsset(value)] };
  return { label: value === undefined ? 'No' : value === true ? 'Yes' : label(String(value)) };
}
export const label = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

/** Choices that are not places on the board: large `cards` in the middle of the table, or a short `list` of buttons beside the other prompts. */
export function ActionPrompt({ ctx, show }: { ctx: ModuleContext; show: 'cards' | 'list' }) {
  const spec = specOf(ctx); if (!spec) return null;
  return <>{openChoices(ctx).map(({ pick, list, key, asked }) => {
    const title = spec.titles[pick.command] ?? label(pick.command);
    const all = optionsOf(list, key); const values = all.filter(value => !locate(ctx, value));
    const options = values.map(value => ({ value, face: spec.face?.(ctx, key!, value) ?? defaultFace(ctx, value) }));
    const pickValue = (value: unknown) => begin(ctx, pick.command, { ...pick.chosen, [key!]: value });
    const cancel = !asked && <button className="btn-secondary" onClick={() => cancelPick(ctx)}>Cancel</button>;
    const cards = options.length > 0 && options.every(option => option.face.images);
    if (cards !== (show === 'cards')) return null;
    if (cards) return <div key={pick.command} className={`card-choice card-choice-${key}`} role="dialog" aria-label={title}
      onPointerDown={event => event.stopPropagation()}>
      <h2>{title}</h2>{spec.hint?.(ctx, pick.command) && <p>{spec.hint(ctx, pick.command)}</p>}
      <div className="card-choice-row">{options.map(({ value, face }, index) => <button key={JSON.stringify(value)} aria-label={face.label} onClick={() => pickValue(value)}
        style={{ '--tilt': `${(index - (options.length - 1) / 2) * 3}deg`, '--deal': `${index * 90}ms` } as CSSProperties}>
        <span className="card-choice-art">{face.images!.map((src, i) => <img key={i} src={src} alt=""/>)}{face.named && <em>{face.label}</em>}</span>
        {!face.named && <strong>{face.label}</strong>}{face.note && <small>{face.note}</small>}</button>)}</div>
      {cancel}
    </div>;
    return <div key={pick.command} className="phase-popover action-prompt" role="dialog" aria-label={title}>
      <strong>{title}</strong>
      {all.length > values.length && <p>Choose a highlighted spot on the board.</p>}
      {options.length > 0 && <div className="action-options">{options.map(({ value, face }) => <button key={String(JSON.stringify(value))} className="btn-secondary" onClick={() => pickValue(value)}>{face.label}</button>)}</div>}
      {!key && <button className="btn-primary" onClick={() => begin(ctx, pick.command, pick.chosen)}>{title}</button>}
      {cancel}
    </div>;
  })}</>;
}
