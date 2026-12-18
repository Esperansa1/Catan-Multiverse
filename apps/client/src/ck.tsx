import type { Action } from '@hex/rules';
import { CK_RULES, PROGRESS, TRACKS, type CkState, type Track } from '@hex/rules';
import { DEVELOPMENT_ASSETS, GAME_ART, cardLabel, costLabel } from './constants';
import { registerClientModule, spotCommands, type ModuleContext } from './modules';

/** Client side of Cities & Knights. Art is plain SVG shapes and data-URI card faces. */
const card = (text: string, color: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140"><rect x="3" y="3" width="94" height="134" rx="10" fill="${color}" stroke="#2b2b2b" stroke-width="4"/><text x="50" y="82" font-size="26" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">${text}</text></svg>`)}`;
const CARD_ART = { paper: { label: 'Paper', asset: card('Paper', '#3f8f5b') }, cloth: { label: 'Cloth', asset: card('Cloth', '#c9a227') }, coin: { label: 'Coin', asset: card('Coin', '#4c6fb0') } };
const TRACK_LABEL: Record<Track, string> = { trade: 'Trade', politics: 'Politics', science: 'Science' };
const TRACK_COLOR: Record<Track, string> = { trade: '#c9a227', politics: '#4c6fb0', science: '#3f8f5b' };
const EVENT_LABEL: Record<number, string> = { 1: 'Ship', 2: 'Ship', 3: 'Ship', 4: 'Trade', 5: 'Politics', 6: 'Science' };
const COMMAND_LABEL: Record<string, string> = {
  recruitKnight: 'Recruit knight', activateKnight: 'Activate knight', promoteKnight: 'Promote knight', moveKnight: 'Move knight', displaceKnight: 'Displace knight',
  chaseRobber: 'Chase robber', buildWall: 'City wall', improve: 'Improve', playProgress: 'Play card', discardProgress: 'Discard card', relocate: 'Move displaced knight',
  drawDeck: 'Draw a progress card', giveCards: 'Give cards', removeKnight: 'Remove a knight', placeKnight: 'Place a knight', harborReply: 'Give a commodity',
  takeCards: 'Take cards', stealProgress: 'Take a progress card', freeResource: 'Take a free resource'
};
const KNIGHT_ART = { radius: .17, level: .2, wall: .46, metro: .2 } as const;
const label = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

interface Pick { command?: string; card?: string; chosen: Record<string, unknown> }
type Command = Extract<Action, { type: 'extension' }>;
type Candidate = { action: Command; payload: Record<string, unknown> };
const state = (ctx: ModuleContext) => ctx.game.moduleState.citiesKnights as CkState & { progress: string[]; progressCounts: Record<string, number>; deckCounts: Record<Track, number> };
const parse = (ctx: ModuleContext): Pick | null => { try { return ctx.mode === 'ck' && ctx.selection ? JSON.parse(ctx.selection) as Pick : null; } catch { return null; } };
const all = (ctx: ModuleContext): Candidate[] => (ctx.game.legal.extensions as Command[]).map(action => ({ action, payload: (action.payload ?? {}) as Record<string, unknown> }));
const mine = (ctx: ModuleContext) => ctx.game.pending.some(d => d.player === ctx.viewerId && d.kind.startsWith('ck'));
/** Plays that still match what the player has chosen so far. */
function candidates(ctx: ModuleContext, pick: Pick | null): Candidate[] {
  const base = mine(ctx) ? all(ctx) : pick?.command ? all(ctx).filter(c => c.action.command === pick.command && (!pick.card || c.payload.card === pick.card)) : [];
  return base.filter(c => Object.entries(pick?.chosen ?? {}).every(([k, v]) => JSON.stringify(c.payload[k]) === JSON.stringify(v)));
}
/** The next thing to choose: the first payload key that candidates still disagree on. */
function nextKey(list: Candidate[], pick: Pick | null): string | undefined {
  const keys = [...new Set(list.flatMap(c => Object.keys(c.payload)))].filter(k => k !== 'card' && !(pick && k in pick.chosen));
  return keys.find(k => new Set(list.map(c => JSON.stringify(c.payload[k]))).size > 1) ?? keys[0];
}
const isSpot = (v: unknown): v is string => typeof v === 'string' && /^[hve]:/.test(v);
const valueLabel = (ctx: ModuleContext, key: string, v: unknown): string => {
  if (v === true) return key === 'remove' ? 'Remove it' : key === 'skip' ? 'Skip' : 'Decline';
  if (Array.isArray(v)) return v.join(' + ');
  if (v && typeof v === 'object') return Object.entries(v as Record<string, number>).map(([id, n]) => `${n} ${cardLabel(id)}`).join(' + ');
  const name = ctx.game.players.find(p => p.id === v)?.name; if (name) return name;
  if (typeof v === 'string') return cardLabel(v) !== v ? cardLabel(v) : label(v);
  return String(v);
};

function send(ctx: ModuleContext, action: Command) { ctx.act(action); ctx.setMode(null); ctx.setSelection(null); }
function choose(ctx: ModuleContext, pick: Pick | null, key: string, value: unknown) {
  const next: Pick = { ...(pick ?? { chosen: {} }), chosen: { ...(pick?.chosen ?? {}), [key]: value } };
  const left = candidates(ctx, next);
  if (left.length === 1 && Object.keys(left[0]!.payload).every(k => k === 'card' || k in next.chosen)) return send(ctx, left[0]!.action);
  ctx.setMode('ck'); ctx.setSelection(JSON.stringify(next));
}
function begin(ctx: ModuleContext, command: string, cardId?: string) {
  const pick: Pick = { command, ...(cardId ? { card: cardId } : {}), chosen: {} };
  const list = candidates(ctx, pick);
  if (list.length === 1 && !Object.keys(list[0]!.payload).filter(k => k !== 'card').length) return send(ctx, list[0]!.action);
  ctx.setMode('ck'); ctx.setSelection(JSON.stringify(pick));
}

function CkLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const view = state(ctx);
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  const spots = key ? [...new Set(list.map(c => c.payload[key]).filter(isSpot))] : [];
  const spot = (id: string) => id.startsWith('h:') ? game.board.hexes[id] : id.startsWith('v:') ? game.board.vertices[id]
    : (() => { const e = game.board.edges[id]; if (!e) return undefined; const a = game.board.vertices[e.a]!, b = game.board.vertices[e.b]!; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; })();
  const color = (owner: string) => game.players.find(p => p.id === owner)?.color ?? '#888';
  return <g className="ck-layer">
    {view.walls.map(v => { const c = game.board.vertices[v]; return c && <rect key={`w${v}`} x={c.x - KNIGHT_ART.wall / 2} y={c.y - KNIGHT_ART.wall / 2} width={KNIGHT_ART.wall} height={KNIGHT_ART.wall} rx=".05" fill="none" stroke="#6b6b6b" strokeWidth=".06" pointerEvents="none"/>; })}
    {TRACKS.map(t => { const m = view.metro[t]; const c = m && game.board.vertices[m.city]; return c && <g key={`m${t}`} pointerEvents="none">
      <rect x={c.x - KNIGHT_ART.metro / 2} y={c.y - .62} width={KNIGHT_ART.metro} height={KNIGHT_ART.metro} fill={TRACK_COLOR[t]} stroke="#222" strokeWidth=".03"/>
      <text x={c.x} y={c.y - .45} textAnchor="middle" fontSize=".16" fill="#fff" fontWeight="700">M</text></g>; })}
    {Object.entries(view.knights).map(([v, k]) => { const c = game.board.vertices[v]; return c && <g key={`k${v}`} data-knight={v} data-owner-id={k.owner} pointerEvents="none" opacity={k.active ? 1 : .55}>
      <circle cx={c.x} cy={c.y} r={KNIGHT_ART.radius} fill={color(k.owner)} stroke="#111" strokeWidth=".04" strokeDasharray={k.active ? undefined : '.06 .05'}/>
      <text x={c.x} y={c.y + .06} textAnchor="middle" fontSize={KNIGHT_ART.level} fontWeight="800" fill="#fff" stroke="#111" strokeWidth=".012">{k.level}</text></g>; })}
    {view.merchant && game.board.hexes[view.merchant.hex] && <g pointerEvents="none"><circle cx={game.board.hexes[view.merchant.hex]!.x} cy={game.board.hexes[view.merchant.hex]!.y - .55} r=".15" fill={color(view.merchant.owner)} stroke="#111" strokeWidth=".03"/>
      <text x={game.board.hexes[view.merchant.hex]!.x} y={game.board.hexes[view.merchant.hex]!.y - .5} textAnchor="middle" fontSize=".15" fill="#fff">$</text></g>}
    {spots.map(id => { const p = spot(id); return p && <circle key={id} className="placement-marker" data-legal-placement="ck" data-spot={id} cx={p.x} cy={p.y} r=".26" onClick={() => choose(ctx, pick, key!, id)}/>; })}
  </g>;
}

function CkPrompt({ ctx }: { ctx: ModuleContext }) {
  const pick = parse(ctx); const list = candidates(ctx, pick); const key = nextKey(list, pick);
  if ((!mine(ctx) && !pick?.command) || !list.length) return null;
  const options = key ? [...new Map(list.map(c => [JSON.stringify(c.payload[key]), c.payload[key]])).values()] : [];
  const buttons = options.filter(v => !isSpot(v));
  const title = pick?.card ? label(pick.card) : COMMAND_LABEL[list[0]!.action.command] ?? list[0]!.action.command;
  const reveal = (ctx.game.moduleState.citiesKnights as { reveal?: { hand?: Record<string, number>; progress?: string[] } }).reveal;
  return <div className="phase-popover ck-prompt" role="dialog" aria-label={title}>
    <strong>{mine(ctx) && !pick?.command ? `Decide: ${title}` : title}</strong>
    {reveal?.progress && <p>Their cards: {reveal.progress.map(label).join(', ')}</p>}
    {options.some(isSpot) && <p>Choose a highlighted spot on the board.</p>}
    <div className="ck-options">{buttons.map(v => <button key={JSON.stringify(v)} className="btn-secondary" onClick={() => choose(ctx, pick, key!, v)}>{valueLabel(ctx, key!, v)}</button>)}</div>
    {!key && <button className="btn-primary" onClick={() => send(ctx, list[0]!.action)}>Confirm</button>}
    {pick?.command && !mine(ctx) && <button className="btn-secondary" onClick={() => { ctx.setMode(null); ctx.setSelection(null); }}>Cancel</button>}
  </div>;
}

function CkPanel({ ctx }: { ctx: ModuleContext }) {
  const view = state(ctx); const { game } = ctx;
  const cities = game.players.reduce((n, p) => n + p.cities.length, 0);
  const strength = Object.values(view.knights).reduce((n, k) => n + (k.active ? k.level : 0), 0);
  const event = game.dice?.[CK_RULES.eventDie];
  const options = all(ctx);
  const can = (command: string, extra?: (p: Record<string, unknown>) => boolean) => options.some(o => o.action.command === command && (!extra || extra(o.payload)));
  return <div className="ck-panel">
    <div className="rail-header"><span className="section-kicker">Barbarians</span><strong>{view.ship} / {CK_RULES.barbarianSteps}</strong></div>
    <div className="ck-track" role="img" aria-label={`Barbarian ship at step ${view.ship} of ${CK_RULES.barbarianSteps}`}>
      {Array.from({ length: CK_RULES.barbarianSteps + 1 }, (_, i) => <span key={i} className={i === view.ship ? 'ck-ship' : ''}>{i === view.ship ? '⛵' : i === CK_RULES.barbarianSteps ? '⚔' : '·'}</span>)}</div>
    <p className="ck-small">Barbarians {cities} · Knights {strength}{view.attacked ? '' : ' · robber waits'}{event ? ` · event: ${EVENT_LABEL[event]}` : ''}</p>
    <div className="rail-header"><span className="section-kicker">Improvements</span></div>
    {TRACKS.map(t => { const lv = view.tracks[ctx.viewerId]?.[t] ?? 0; const open = can('improve', p => p.track === t);
      return <div className="ck-improve" key={t}><span style={{ color: TRACK_COLOR[t] }}>{TRACK_LABEL[t]}</span>
        <span className="ck-level" aria-label={`${TRACK_LABEL[t]} level ${lv}`}>{Array.from({ length: CK_RULES.maxLevel }, (_, i) => i < lv ? '●' : '○').join('')}</span>
        <button className="small-button" disabled={!open || !ctx.isTurn} title={lv < CK_RULES.maxLevel ? `${lv + 1} ${cardLabel(CK_RULES.trackCommodity[t])}` : 'Complete'}
          onClick={() => { const pickTrack: Pick = { command: 'improve', chosen: { track: t } }; const left = candidates(ctx, pickTrack); if (left.length === 1) send(ctx, left[0]!.action); else { ctx.setMode('ck'); ctx.setSelection(JSON.stringify(pickTrack)); } }}>
          {lv < CK_RULES.maxLevel ? `+ ${lv + 1}` : 'Done'}</button></div>; })}
    <div className="rail-header"><span className="section-kicker">Progress cards</span><strong>{view.progress.length} / {CK_RULES.progressHandLimit}</strong></div>
    <div className="ck-hand">{view.progress.map((id, i) => <button key={`${id}${i}`} className="small-button" disabled={!can('playProgress', p => p.card === id)} onClick={() => begin(ctx, 'playProgress', id)}>{label(id)}</button>)}
      {view.progress.length > CK_RULES.progressHandLimit && <button className="small-button" onClick={() => begin(ctx, 'discardProgress')}>Discard one</button>}</div>
    <p className="ck-small">Defender tokens: {view.defender[ctx.viewerId] ?? 0} · decks {TRACKS.map(t => `${TRACK_LABEL[t][0]}${view.deckCounts[t]}`).join(' ')}</p>
  </div>;
}

registerClientModule({
  id: 'citiesKnights', cardArt: CARD_ART,
  boardLayers: ctx => <CkLayer ctx={ctx}/>, prompts: ctx => <CkPrompt ctx={ctx}/>, sidebarPanels: ctx => <CkPanel ctx={ctx}/>,
  suggestAt: (ctx, kind, id) => kind === 'vertex' && !mine(ctx) ? spotCommands(ctx, id, {
    recruitKnight: { label: 'Knight', icon: DEVELOPMENT_ASSETS.knight }, buildWall: { label: 'Wall', icon: GAME_ART.longestRoad }
  }) : [],
  buildButtons: ctx => {
    const options = all(ctx); const has = (c: string) => options.some(o => o.action.command === c);
    const button = (id: string, text: string, cost?: string) => ({ id, label: text, icon: DEVELOPMENT_ASSETS.knight, ...(cost ? { cost } : {}), disabled: !ctx.isTurn || !has(id), onClick: () => begin(ctx, id) });
    return [
      button('recruitKnight', 'Knight', costLabel(CK_RULES.knightCost)), button('activateKnight', 'Activate', costLabel(CK_RULES.activateCost)),
      button('promoteKnight', 'Promote', costLabel(CK_RULES.promoteCost)), button('moveKnight', 'Move'), button('displaceKnight', 'Displace'),
      { ...button('chaseRobber', 'Chase robber'), icon: GAME_ART.robber }, { ...button('buildWall', 'Wall', costLabel(CK_RULES.wallCost)), icon: GAME_ART.longestRoad }
    ];
  }
});
void PROGRESS;
