import type { Action, EpState } from '@hex/rules';
import { EP_RULES } from '@hex/rules';
import type { ReactElement } from 'react';
import { cardLabel } from './constants';
import { registerClientModule, type ModuleContext } from './modules';

/** Client side of Explorers & Pirates: one module for all five scenarios. Art is plain SVG shapes (placeholders). */
const MODE = 'ep';
const card = (text: string, color: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140"><rect x="3" y="3" width="94" height="134" rx="10" fill="${color}" stroke="#2b2b2b" stroke-width="4"/><text x="50" y="82" font-size="26" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">${text}</text></svg>`)}`;
const CARD_ART = { gold: { label: 'Gold', asset: card('Gold', '#c9a227') } };
const COMMAND_LABEL: Record<string, string> = {
  buyShip: 'Build a ship', buySettler: 'Buy a settler', buyCrew: 'Buy a crew', buildHarbor: 'Harbor settlement', move: 'Move a ship', carry: 'Load or unload',
  settle: 'Found a settlement', unloadCrew: 'Crew onto a lair', loadCrew: 'Crew back aboard', loadSpice: 'Load a spice sack', loadFish: 'Load a fish haul',
  deliver: 'Deliver to the Council', fish: 'Roll for fish', chase: 'Chase the pirate', placePirate: 'Place the pirate ship', goldBuy: '2 gold for a card',
  goldSell: '3 cards for gold', fastGold: 'Fast Gold', recall: 'Recall a ship', setupShip: 'Place your ship'
};
const MISSION_LABEL = { lairs: 'Pirate lairs', fish: 'Fish', spice: 'Spices' } as const;
const ABILITY_LABEL = { pirate: 'Pirate Bonus', swift: 'Swift Voyage', gold: 'Fast Gold' } as const;
const PIECE_LETTER = { settler: 'S', crew: 'C', fish: 'F', spice: 'P' } as const;
const REGION_COLOR = { parrot: '#3f9d4a', goose: '#e08a2a' } as const;
const label = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

type Command = Extract<Action, { type: 'extension' }>;
type Candidate = { action: Command; payload: Record<string, unknown> };
interface Pick { command?: string; chosen: Record<string, unknown> }
const state = (ctx: ModuleContext): EpState & { unexplored: number; features: { lairs: boolean; fish: boolean; spice: boolean } } =>
  ctx.game.moduleState.explorersPirates as never;
const parse = (ctx: ModuleContext): Pick | null => { try { return ctx.mode === MODE && ctx.selection ? JSON.parse(ctx.selection) as Pick : null; } catch { return null; } };
const all = (ctx: ModuleContext): Candidate[] => (ctx.game.legal.extensions as Command[]).map(action => ({ action, payload: (action.payload ?? {}) as Record<string, unknown> }));
/** A decision the table waits on: the starting ship and the pirate ship are asked for without a button. */
const forced = (ctx: ModuleContext) => ctx.isTurn && (ctx.game.phase === 'robber' || ctx.game.phase === 'setupRoad') && all(ctx).length > 0;
function candidates(ctx: ModuleContext, pick: Pick | null): Candidate[] {
  const base = forced(ctx) ? all(ctx) : pick?.command ? all(ctx).filter(c => c.action.command === pick.command) : [];
  return base.filter(c => Object.entries(pick?.chosen ?? {}).every(([k, v]) => JSON.stringify(c.payload[k]) === JSON.stringify(v)));
}
function nextKey(list: Candidate[], pick: Pick | null): string | undefined {
  const keys = [...new Set(list.flatMap(c => Object.keys(c.payload)))].filter(k => !(pick && k in pick.chosen));
  return keys.find(k => new Set(list.map(c => JSON.stringify(c.payload[k]))).size > 1) ?? keys[0];
}
const isSpot = (v: unknown): v is string => typeof v === 'string' && /^([hve]:|ship:|harbor:)/.test(v);
function send(ctx: ModuleContext, action: Command) { ctx.act(action); ctx.setMode(null); ctx.setSelection(null); }
function choose(ctx: ModuleContext, pick: Pick | null, key: string, value: unknown) {
  const next: Pick = { ...(pick ?? { chosen: {} }), chosen: { ...(pick?.chosen ?? {}), [key]: value } };
  const left = candidates(ctx, next);
  if (left.length === 1 && Object.keys(left[0]!.payload).every(k => k in next.chosen)) return send(ctx, left[0]!.action);
  ctx.setMode(MODE); ctx.setSelection(JSON.stringify(next));
}
function begin(ctx: ModuleContext, command: string) {
  const pick: Pick = { command, chosen: {} }; const list = candidates(ctx, pick);
  if (list.length === 1 && !Object.keys(list[0]!.payload).length) return send(ctx, list[0]!.action);
  ctx.setMode(MODE); ctx.setSelection(JSON.stringify(pick));
}
const valueLabel = (ctx: ModuleContext, v: unknown): string => {
  if (v === true) return 'Extra move (1 wool)';
  const name = ctx.game.players.find(p => p.id === v)?.name; if (name) return name;
  return typeof v === 'string' ? (cardLabel(v) !== v ? cardLabel(v) : label(v)) : String(v);
};

function EpLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const s = state(ctx);
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  const spots = key ? [...new Set(list.map(c => c.payload[key]).filter(isSpot))] : [];
  const mid = (edge: string) => { const e = game.board.edges[edge]; if (!e) return undefined; const a = game.board.vertices[e.a]!, b = game.board.vertices[e.b]!; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI }; };
  const where = (id: string) => id.startsWith('h:') ? game.board.hexes[id] : id.startsWith('v:') ? game.board.vertices[id] : id.startsWith('harbor:') ? game.board.vertices[id.slice(7)]
    : id.startsWith('ship:') ? mid(s.ships.find(x => x.id === id.slice(5))?.edge ?? '') : mid(id);
  const color = (owner: string) => game.players.find(p => p.id === owner)?.color ?? '#888';
  const layers: ReactElement[] = [];
  for (const [id, region] of Object.entries(s.region)) { const h = game.board.hexes[id]; if (h && h.terrain === 'fog') layers.push(<circle key={`f${id}`} cx={h.x} cy={h.y} r=".16" fill={REGION_COLOR[region]} stroke="#fff" strokeWidth=".03" pointerEvents="none"/>); }
  const council = game.board.hexes[s.council]; if (council) layers.push(<g key="council" pointerEvents="none"><circle cx={council.x} cy={council.y} r=".5" fill="#f4e3b4" stroke="#6b4e16" strokeWidth=".04"/><text x={council.x} y={council.y + .1} textAnchor="middle" fontSize=".34">⚓</text></g>);
  for (const [id, n] of Object.entries(s.shoals)) { const h = game.board.hexes[id]; if (h) layers.push(<g key={`sh${id}`} pointerEvents="none"><circle cx={h.x} cy={h.y} r=".3" fill="#2a9d8f" stroke="#111" strokeWidth=".03"/><text x={h.x} y={h.y + .08} textAnchor="middle" fontSize=".26" fill="#fff" fontWeight="700">{n}</text>{s.hauls.includes(id) && <text x={h.x + .3} y={h.y - .2} fontSize=".3">🐟</text>}</g>); }
  for (const [id, f] of Object.entries(s.farms)) { const h = game.board.hexes[id]; if (h) layers.push(<g key={`fm${id}`} pointerEvents="none"><text x={h.x} y={h.y - .05} textAnchor="middle" fontSize=".14" fontWeight="700" fill="#4a2c0b">{ABILITY_LABEL[f.ability]}{f.bonus ? ` ${f.bonus}` : ''}</text>
    {f.crews.map((c, i) => <circle key={c} cx={h.x - .25 + i * .2} cy={h.y + .25} r=".08" fill={color(c)} stroke="#111" strokeWidth=".02"/>)}</g>); }
  for (const [id, l] of Object.entries(s.lairs)) { const h = game.board.hexes[id]; if (h && !l.resolved) layers.push(<g key={`l${id}`} pointerEvents="none"><circle cx={h.x} cy={h.y} r=".3" fill="#5a1f1f" stroke="#111" strokeWidth=".03"/><text x={h.x} y={h.y + .08} textAnchor="middle" fontSize=".22" fill="#fff" fontWeight="700">{Object.values(l.crews).reduce((a, b) => a + b, 0)}/{EP_RULES.lairCrews}</text></g>); }
  for (const v of Object.keys(s.harbors)) { const p = game.board.vertices[v]; if (p) layers.push(<circle key={`hb${v}`} cx={p.x} cy={p.y} r=".2" fill="none" stroke="#111" strokeWidth=".05" pointerEvents="none"/>); }
  const seen = new Map<string, number>();
  for (const ship of s.ships) {
    const m = mid(ship.edge); if (!m) continue; const n = seen.get(ship.edge) ?? 0; seen.set(ship.edge, n + 1);
    layers.push(<g key={ship.id} transform={`translate(${m.x} ${m.y + n * .22}) rotate(${m.angle})`} pointerEvents="none">
      <rect x="-.26" y="-.09" width=".52" height=".18" rx=".08" fill={color(ship.owner)} stroke="#111" strokeWidth=".03"/>
      <text x="0" y=".05" textAnchor="middle" fontSize=".14" fill="#fff" fontWeight="700" transform={`rotate(${-m.angle})`}>{ship.cargo.map(c => PIECE_LETTER[c]).join('') || '·'}</text></g>);
  }
  const pirate = s.pirate && game.board.hexes[s.pirate.hex]; if (pirate && s.pirate) layers.push(<text key="pirate" x={pirate.x} y={pirate.y + .12} textAnchor="middle" fontSize=".5" pointerEvents="none">🏴‍☠️<title>{`Pirate ship of ${game.players.find(p => p.id === s.pirate!.owner)?.name}`}</title></text>);
  return <g className="ep-layer">{layers}
    {spots.map(id => { const p = where(id); return p && <circle key={id} className="placement-marker" data-legal-placement="ep" data-spot={id} cx={p.x} cy={p.y} r=".22" onClick={() => choose(ctx, pick, key!, id)}/>; })}</g>;
}

function EpPrompt({ ctx }: { ctx: ModuleContext }) {
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  if ((!forced(ctx) && !pick?.command) || !list.length) return null;
  const options = key ? [...new Map(list.map(c => [JSON.stringify(c.payload[key]), c.payload[key]])).values()] : [];
  const title = COMMAND_LABEL[list[0]!.action.command] ?? list[0]!.action.command;
  return <div className="phase-popover ck-prompt" role="dialog" aria-label={title}>
    <strong>{title}</strong>
    {options.some(isSpot) && <p>Choose a highlighted spot on the board.</p>}
    <div className="ck-options">{options.filter(v => !isSpot(v)).map(v => <button key={JSON.stringify(v)} className="btn-secondary" onClick={() => choose(ctx, pick, key!, v)}>{valueLabel(ctx, v)}</button>)}</div>
    {!key && <button className="btn-primary" onClick={() => send(ctx, list[0]!.action)}>Confirm</button>}
    {pick?.command && !forced(ctx) && <button className="btn-secondary" onClick={() => { ctx.setMode(null); ctx.setSelection(null); }}>Cancel</button>}
  </div>;
}

function EpPanel({ ctx }: { ctx: ModuleContext }) {
  const s = state(ctx); const g = ctx.game; const me = ctx.viewerId;
  const commands = [...new Set(all(ctx).map(c => c.action.command))].filter(c => c !== 'setupShip' && c !== 'placePirate');
  const name = (id: string) => g.players.find(p => p.id === id)?.name ?? id;
  const missions = (Object.keys(MISSION_LABEL) as (keyof typeof MISSION_LABEL)[]).filter(m => s.features[m === 'lairs' ? 'lairs' : m === 'fish' ? 'fish' : 'spice']);
  return <div className="ck-panel">
    <div className="rail-header"><span className="section-kicker">Explorers &amp; Pirates</span></div>
    <p className="ck-small">Unexplored hexes {s.unexplored} · pirate {s.pirate ? `${name(s.pirate.owner)}'s` : 'not on the board'} · your ships {s.ships.filter(x => x.owner === me).length}/{EP_RULES.supply.ships}</p>
    {missions.map(m => <p key={m} className="ck-small">{MISSION_LABEL[m]}: {g.players.map(p => `${p.name} ${s.tracks[m][p.id] ?? 0}`).join(' · ')}{s.bonus[m] ? ` · bonus ${name(s.bonus[m]!)}` : ''}</p>)}
    <div className="ck-options">{commands.map(c => <button key={c} className="small-button" disabled={!ctx.isTurn} onClick={() => begin(ctx, c)}>{COMMAND_LABEL[c] ?? label(c)}</button>)}</div>
  </div>;
}

registerClientModule({ id: 'explorersPirates', cardArt: CARD_ART, boardLayers: ctx => <EpLayer ctx={ctx}/>, prompts: ctx => <EpPrompt ctx={ctx}/>, sidebarPanels: ctx => <EpPanel ctx={ctx}/> });
