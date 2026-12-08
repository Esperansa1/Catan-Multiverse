import type { Action } from '@hex/rules';
import { TRADERS_RULES } from '@hex/rules';
import type { ReactElement } from 'react';
import { cardLabel } from './constants';
import { registerClientModule, type ModuleContext } from './modules';

/** Client side of Traders & Barbarians: one module that draws the active scenario. Art is plain SVG shapes (placeholders). */
const MODE = 'tb';
const COMMAND_LABEL: Record<string, string> = {
  fish: 'Spend fish', giveBoot: 'Give the old boot', bridge: 'Build a bridge', buyGold: 'Buy gold', spendGold: 'Gold for a resource', bid: 'Bid for a wagon', pass: 'No bid',
  placeWagon: 'Place the wagon', buyCard: 'Buy a development card', placeKnight: 'Place a knight', capture: 'Capture a barbarian', moveBarbarian: 'Move a barbarian',
  stealFrom: 'Steal a card', moveKnight: 'Move a knight', playCard: 'Play a card', upgradeWagon: 'Upgrade the wagon', wagonWheat: 'Spend wheat for +2 MP',
  moveWagon: 'Move the wagon', enterPlaza: 'Enter a plaza', driveOff: 'Drive off a barbarian'
};
const label = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const COMMODITY_COLOR: Record<string, string> = { quarry: '#8a7f73', glassworks: '#4aa3b5', castle: '#b5654a' };
const SIZE = { badge: .17, knight: .15, wagon: .13, barbarian: .14, ground: .2 } as const;

type Command = Extract<Action, { type: 'extension' }>;
type Candidate = { action: Command; payload: Record<string, unknown> };
interface Pick { command?: string; chosen: Record<string, unknown> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const state = (ctx: ModuleContext): any => ctx.game.moduleState.tradersBarbarians;
const parse = (ctx: ModuleContext): Pick | null => { try { return ctx.mode === MODE && ctx.selection ? JSON.parse(ctx.selection) as Pick : null; } catch { return null; } };
const all = (ctx: ModuleContext): Candidate[] => (ctx.game.legal.extensions as Command[]).map(action => ({ action, payload: (action.payload ?? {}) as Record<string, unknown> }));
const mine = (ctx: ModuleContext) => ctx.game.pending.some(d => d.player === ctx.viewerId && d.kind.startsWith('tb'));
function candidates(ctx: ModuleContext, pick: Pick | null): Candidate[] {
  const base = mine(ctx) ? all(ctx) : pick?.command ? all(ctx).filter(c => c.action.command === pick.command) : [];
  return base.filter(c => Object.entries(pick?.chosen ?? {}).every(([k, v]) => JSON.stringify(c.payload[k]) === JSON.stringify(v)));
}
function nextKey(list: Candidate[], pick: Pick | null): string | undefined {
  const keys = [...new Set(list.flatMap(c => Object.keys(c.payload)))].filter(k => !(pick && k in pick.chosen));
  return keys.find(k => new Set(list.map(c => JSON.stringify(c.payload[k]))).size > 1) ?? keys[0];
}
const isSpot = (v: unknown): v is string => typeof v === 'string' && /^[hve]:/.test(v);
const valueLabel = (ctx: ModuleContext, v: unknown): string => {
  if (v === true) return 'Yes';
  if (Array.isArray(v)) return v.length ? `${v.join(' + ')} fish` : 'none';
  if (v && typeof v === 'object') return Object.entries(v as Record<string, number>).map(([id, n]) => `${n} ${cardLabel(id)}`).join(' + ');
  const name = ctx.game.players.find(p => p.id === v)?.name; if (name) return name;
  return typeof v === 'string' ? (cardLabel(v) !== v ? cardLabel(v) : label(v)) : String(v);
};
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

function TbLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const s = state(ctx); const scenario = game.scenarioId;
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  const spots = key ? [...new Set(list.map(c => c.payload[key]).filter(isSpot))] : [];
  const where = (id: string) => id.startsWith('h:') ? game.board.hexes[id] : id.startsWith('v:') ? game.board.vertices[id]
    : (() => { const e = game.board.edges[id]; if (!e) return undefined; const a = game.board.vertices[e.a]!, b = game.board.vertices[e.b]!; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; })();
  const color = (owner: string) => game.players.find(p => p.id === owner)?.color ?? '#888';
  const dot = (id: string, fill: string, text: string, r: number = SIZE.badge, dy = 0) => { const c = where(id); return c && <g key={`${id}${text}${dy}`} pointerEvents="none">
    <circle cx={c.x} cy={c.y + dy} r={r} fill={fill} stroke="#111" strokeWidth=".03"/><text x={c.x} y={c.y + dy + r * .38} textAnchor="middle" fontSize={r * 1.1} fill="#fff" fontWeight="700">{text}</text></g>; };
  const layers: ReactElement[] = [];
  if (scenario === 'fishermen') {
    const lake = game.board.hexes[s.lake]; if (lake) layers.push(<g key="lake" pointerEvents="none"><circle cx={lake.x} cy={lake.y} r=".62" fill="#3b82c4" opacity=".75"/>
      <text x={lake.x} y={lake.y + .05} textAnchor="middle" fontSize=".2" fill="#fff" fontWeight="700">{s.lakeNumbers.join(' ')}</text></g>);
    for (const g of s.grounds as { cell: string; number: number }[]) { const c = game.board.frame.find(f => f.id === g.cell); if (c) layers.push(<g key={g.cell} pointerEvents="none">
      <circle cx={c.x} cy={c.y} r={SIZE.ground} fill="#2a9d8f" stroke="#111" strokeWidth=".03"/><text x={c.x} y={c.y + .07} textAnchor="middle" fontSize=".22" fill="#fff" fontWeight="700">{g.number}</text></g>); }
  }
  if (scenario === 'rivers') {
    for (const r of s.rivers as { hexes: string[]; sites: string[] }[]) {
      for (const h of r.hexes) { const c = game.board.hexes[h]; if (c) layers.push(<circle key={`r${h}`} cx={c.x} cy={c.y} r=".78" fill={s.swamps.includes(h) ? '#3d5a3a' : '#5fb3d6'} opacity=".35" pointerEvents="none"/>); }
      for (const e of r.sites) { const c = where(e); if (c && !s.bridges[e]) layers.push(<circle key={`s${e}`} cx={c.x} cy={c.y} r=".08" fill="#2b6cb0" opacity=".8" pointerEvents="none"/>); }
    }
    for (const [e, owner] of Object.entries(s.bridges as Record<string, string>)) { const c = where(e); if (c) layers.push(<rect key={`b${e}`} x={c.x - .16} y={c.y - .08} width=".32" height=".16" rx=".06" fill={color(owner)} stroke="#111" strokeWidth=".03" pointerEvents="none"/>); }
    const two = game.board.hexes[s.twoHex]; if (two) layers.push(<text key="two" x={two.x + .3} y={two.y + .45} fontSize=".16" fill="#111" pointerEvents="none">+2</text>);
  }
  if (scenario === 'caravans') {
    const hole = game.board.hexes[s.hole]; if (hole) layers.push(<circle key="hole" cx={hole.x} cy={hole.y} r=".5" fill="#3b82c4" opacity=".5" pointerEvents="none"/>);
    for (const w of s.wagons as { edge: string }[]) { const c = where(w.edge); if (c) layers.push(<rect key={w.edge} x={c.x - SIZE.wagon} y={c.y - SIZE.wagon / 2} width={SIZE.wagon * 2} height={SIZE.wagon} fill="#8b6b3d" stroke="#111" strokeWidth=".03" pointerEvents="none"/>); }
  }
  if (scenario === 'barbarianAttack') {
    const castle = game.board.hexes[s.castle]; if (castle) layers.push(<text key="castle" x={castle.x} y={castle.y + .08} textAnchor="middle" fontSize=".4" pointerEvents="none">🏰</text>);
    for (const h of s.coast as string[]) {
      const c = game.board.hexes[h]; if (!c) continue; const n = s.barb[h] ?? 0;
      if (s.conquered.includes(h)) layers.push(<text key={`x${h}`} x={c.x} y={c.y + .15} textAnchor="middle" fontSize=".5" fill="#b91c1c" pointerEvents="none">✕</text>);
      if (n) layers.push(dot(h, '#4b5563', String(n), SIZE.barbarian, -.45)!);
    }
    for (const [e, owner] of Object.entries(s.knights as Record<string, string>)) layers.push(dot(e, color(owner), 'K', SIZE.knight)!);
  }
  if (scenario === 'tradersBarbarians') {
    for (const c of s.commodityHexes as { id: string; kind: string; wants: string[] }[]) { const h = game.board.hexes[c.id]; if (h) layers.push(<g key={c.id} pointerEvents="none">
      <circle cx={h.x} cy={h.y} r=".55" fill={COMMODITY_COLOR[c.kind]} opacity=".7"/><text x={h.x} y={h.y + .05} textAnchor="middle" fontSize=".15" fill="#fff" fontWeight="700">{c.kind}</text>
      <text x={h.x} y={h.y + .25} textAnchor="middle" fontSize=".12" fill="#fff">wants {c.wants.join('/')}</text></g>); }
    for (const e of s.barbarians as string[]) layers.push(dot(e, '#4b5563', 'B', SIZE.barbarian)!);
    for (const [id, w] of Object.entries(s.wagons as Record<string, { at: string }>)) if (w.at) layers.push(dot(w.at, color(id), 'W', SIZE.wagon * 1.3, .22)!);
  }
  return <g className="tb-layer">{layers}
    {spots.map(id => { const p = where(id); return p && <circle key={id} className="placement-marker" data-legal-placement="tb" data-spot={id} cx={p.x} cy={p.y} r=".26" onClick={() => choose(ctx, pick, key!, id)}/>; })}</g>;
}

function TbPrompt({ ctx }: { ctx: ModuleContext }) {
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  if ((!mine(ctx) && !pick?.command) || !list.length) return null;
  const options = key ? [...new Map(list.map(c => [JSON.stringify(c.payload[key]), c.payload[key]])).values()] : [];
  const title = COMMAND_LABEL[list[0]!.action.command] ?? list[0]!.action.command;
  return <div className="phase-popover ck-prompt" role="dialog" aria-label={title}>
    <strong>{mine(ctx) && !pick?.command ? `Decide: ${title}` : title}</strong>
    {options.some(isSpot) && <p>Choose a highlighted spot on the board.</p>}
    <div className="ck-options">{options.filter(v => !isSpot(v)).map(v => <button key={JSON.stringify(v)} className="btn-secondary" onClick={() => choose(ctx, pick, key!, v)}>{valueLabel(ctx, v)}</button>)}</div>
    {!key && <button className="btn-primary" onClick={() => send(ctx, list[0]!.action)}>Confirm</button>}
    {pick?.command && !mine(ctx) && <button className="btn-secondary" onClick={() => { ctx.setMode(null); ctx.setSelection(null); }}>Cancel</button>}
  </div>;
}

function TbPanel({ ctx }: { ctx: ModuleContext }) {
  const s = state(ctx); const g = ctx.game; const me = ctx.viewerId; const scenario = g.scenarioId;
  const commands = [...new Set(all(ctx).map(c => c.action.command))];
  const name = (id: string) => g.players.find(p => p.id === id)?.name ?? id;
  let info: ReactElement | null = null;
  if (scenario === 'fishermen') info = <p className="ck-small">Fish {s.fish.join(', ') || 'none'} · boot {s.boot ? name(s.boot) : 'in the supply'} · {s.stackCount} tokens left</p>;
  if (scenario === 'rivers') info = <p className="ck-small">Gold {s.gold[me] ?? 0} · wealthiest {s.wealth.wealthy ? name(s.wealth.wealthy) : 'nobody'} · poor {s.wealth.poor.map(name).join(', ')}</p>;
  if (scenario === 'caravans') info = <p className="ck-small">Wagons left {s.supply} · bids {Object.keys(s.bids).length}{s.bids[me] ? ` (yours ${s.bids[me].votes})` : ''}</p>;
  if (scenario === 'barbarianAttack') info = <p className="ck-small">Gold {s.gold[me] ?? 0} · prisoners {s.prisoners[me] ?? 0} · barbarians in supply {s.reserve} · conquered {s.conquered.length}</p>;
  if (scenario === 'tradersBarbarians') { const w = s.wagons[me]; const lv = TRADERS_RULES.levels[w?.level ?? 0]!;
    info = <p className="ck-small">Gold {s.gold[me] ?? 0} · wagon level {(w?.level ?? 0) + 1}/5 · {lv.mp} MP{s.turn.mp !== undefined ? ` (${s.turn.mp} left)` : ''} · carrying {w?.load ?? 'nothing'} · delivered {w?.delivered ?? 0} · cards {s.cards.length}</p>; }
  return <div className="ck-panel">
    <div className="rail-header"><span className="section-kicker">{ctx.snapshot.expansions.find(e => e.id === 'tradersBarbarians')?.name ?? 'Traders & Barbarians'}</span></div>
    {info}
    <div className="ck-options">{commands.filter(c => !mine(ctx) || false).map(c => <button key={c} className="small-button" disabled={!ctx.isTurn && !mine(ctx)} onClick={() => begin(ctx, c)}>{COMMAND_LABEL[c] ?? label(c)}</button>)}</div>
  </div>;
}

registerClientModule({ id: 'tradersBarbarians', boardLayers: ctx => <TbLayer ctx={ctx}/>, prompts: ctx => <TbPrompt ctx={ctx}/>, sidebarPanels: ctx => <TbPanel ctx={ctx}/> });
