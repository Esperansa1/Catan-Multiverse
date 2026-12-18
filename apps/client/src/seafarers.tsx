import type { Action, Board } from '@hex/rules';
import { SEA_RULES } from '@hex/rules';
import { BUILD_ASSETS, cardLabel, costLabel } from './constants';
import { registerClientModule, spotCommands, type ModuleContext } from './modules';

/** Client side of Seafarers: ships, pirate, gold choice and scenario commands. Art is plain SVG shapes. */
const SHIP = { width: .2, outline: .06, marker: .24, pirate: .3, token: .13 } as const;
const COMMAND_LABELS: Record<string, string> = {
  claimWonder: 'Claim wonder', buildWonder: 'Build wonder level', stealAny: 'Steal a card', chooseGold: 'Take gold'
};
type Command = Extract<Action, { type: 'extension' }>;
interface SeaView { pirate: string | null; tokens: { edge: string; kind: string }[]; fogRemaining: number; vpTokens: Record<string, number>; extra: Record<string, unknown> }

const sea = (ctx: ModuleContext) => ctx.game.moduleState.seafarers as SeaView | undefined;
const commands = (ctx: ModuleContext, name: string): { action: Command; payload: Record<string, unknown> }[] =>
  (ctx.game.legal.extensions as Command[]).filter(a => a.command === name).map(action => ({ action, payload: (action.payload ?? {}) as Record<string, unknown> }));
const mid = (board: Board, edge: string) => {
  const e = board.edges[edge]!; const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
  return { a, b, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

function SeaLayer({ ctx }: { ctx: ModuleContext }) {
  const { game, mode, selection, setSelection, setMode, act } = ctx;
  const view = sea(ctx); if (!view) return null;
  const builds = commands(ctx, 'buildShip'), moves = commands(ctx, 'moveShip'), pirates = commands(ctx, 'movePirate');
  const showBuild = mode === 'ship'; // a coast edge takes a road or a ship, so ships have their own mode
  const movable = new Set(moves.map(m => m.payload.from as string));
  const hexes = [...new Set(pirates.map(p => p.payload.hex as string | null).filter((h): h is string => h !== null))];
  const send = (action: Command) => { act(action); setMode(null); setSelection(null); };
  return <g className="sea-layer">
    {view.tokens.map(t => { const m = mid(game.board, t.edge); return <g key={t.edge} pointerEvents="none">
      <circle cx={m.x} cy={m.y} r={SHIP.token * 1.4} fill="#f6e7b0" stroke="#7b5928" strokeWidth=".03"/>
      <text x={m.x} y={m.y + .05} textAnchor="middle" fontSize=".16" fontWeight="800" fill="#4a3412">{t.kind === 'vp' ? 'VP' : t.kind === 'port' ? '⚓' : '?'}</text></g>; })}
    {game.players.flatMap(p => (p.pieces.ships ?? []).map(edge => {
      const m = mid(game.board, edge); const own = p.id === ctx.viewerId;
      return <g key={`${p.id}:${edge}`} data-ship-edge={edge} data-owner-id={p.id}>
        <line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke="#14232b" strokeWidth={SHIP.width + SHIP.outline} strokeLinecap="round" pointerEvents="none"/>
        <line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke={p.color} strokeWidth={SHIP.width} strokeLinecap="round" strokeDasharray=".22 .08" pointerEvents="none"/>
        {own && mode === 'moveShip' && movable.has(edge) && <circle className={`placement-marker ${selection === edge ? 'placement-marker-selected' : ''}`}
          data-legal-placement="moveShip" cx={m.x} cy={m.y} r={SHIP.marker} onClick={() => setSelection(edge)}/>}
      </g>;
    }))}
    {showBuild && builds.map(({ action, payload }) => { const m = mid(game.board, payload.edge as string);
      return <circle key={payload.edge as string} className="placement-marker" data-legal-placement="ship" cx={m.x} cy={m.y} r={SHIP.marker} onClick={() => send(action)}/>; })}
    {mode === 'moveShip' && selection && moves.filter(m => m.payload.from === selection).map(({ action, payload }) => { const m = mid(game.board, payload.to as string);
      return <circle key={payload.to as string} className="placement-marker" data-legal-placement="shipTarget" cx={m.x} cy={m.y} r={SHIP.marker} onClick={() => send(action)}/>; })}
    {view.pirate && game.board.hexes[view.pirate] && <g pointerEvents="none" data-pirate={view.pirate}>
      <circle cx={game.board.hexes[view.pirate]!.x} cy={game.board.hexes[view.pirate]!.y} r={SHIP.pirate} fill="#111" stroke="#c8192c" strokeWidth=".04"/>
      <text x={game.board.hexes[view.pirate]!.x} y={game.board.hexes[view.pirate]!.y + .1} textAnchor="middle" fontSize=".3" fill="#fff">☠</text></g>}
    {mode === 'pirate' && hexes.map(id => { const h = game.board.hexes[id]!;
      return <circle key={id} className="placement-marker" data-legal-placement="pirate" cx={h.x} cy={h.y} r=".3" onClick={() => {
        const options = pirates.filter(p => p.payload.hex === id);
        if (options.length === 1) send(options[0]!.action); else setSelection(id);
      }}/>; })}
  </g>;
}

function SeaPrompt({ ctx }: { ctx: ModuleContext }) {
  const { game, selection, act, setMode, setSelection } = ctx;
  const gold = commands(ctx, 'chooseGold'), pirates = commands(ctx, 'movePirate'), steals = commands(ctx, 'stealAny');
  const done = (a: Command) => { act(a); setMode(null); setSelection(null); };
  const cards = (payload: Record<string, unknown>) => Object.entries((payload.cards ?? {}) as Record<string, number>).map(([id, n]) => `${n} ${cardLabel(id)}`).join(' + ');
  if (gold.length) return <div className="phase-popover" role="dialog" aria-label="Choose gold">
    <p>Gold: choose your cards</p>
    <div className="gold-choices">{gold.map(({ action, payload }) => <button key={cards(payload)} className="btn-secondary" onClick={() => done(action)}>{cards(payload)}</button>)}</div></div>;
  if (game.phase !== 'robber' || !ctx.isTurn) return null;
  const chosen = selection ? pirates.filter(p => p.payload.hex === selection) : [];
  const offMap = pirates.find(p => p.payload.hex === null);
  return <div className="phase-popover sea-prompt">
    {pirates.length > 0 && <button className="btn-secondary" onClick={() => { setMode('pirate'); setSelection(null); }}>Move the pirate instead</button>}
    {offMap && <button className="btn-secondary" onClick={() => done(offMap.action)}>Take the pirate off the map</button>}
    {chosen.map(({ action, payload }) => <button key={`${payload.victim}${payload.take}`} className="btn-secondary" onClick={() => done(action)}>
      Steal from {game.players.find(p => p.id === payload.victim)?.name}{payload.take === 'cloth' ? ' (cloth)' : ''}</button>)}
    {steals.map(({ action, payload }) => <button key={String(payload.victim ?? 'none')} className="btn-secondary" onClick={() => done(action)}>
      {payload.victim ? `Steal from ${game.players.find(p => p.id === payload.victim)?.name}` : 'No one to rob'}</button>)}
  </div>;
}

function SeaPanel({ ctx }: { ctx: ModuleContext }) {
  const view = sea(ctx); if (!view) return null;
  const scenario = commands(ctx, 'claimWonder').concat(commands(ctx, 'buildWonder'));
  const mine = view.vpTokens[ctx.viewerId] ?? 0;
  return <div className="sea-panel">
    <div className="rail-header"><span className="section-kicker">Seafarers</span></div>
    {view.fogRemaining > 0 && <p>Unexplored fog: {view.fogRemaining}</p>}
    {mine > 0 && <p>Your bonus tokens: {mine}</p>}
    {Object.keys(view.extra).length > 0 && <details><summary>Scenario state</summary><pre className="sea-extra">{JSON.stringify(view.extra, null, 1)}</pre></details>}
    {scenario.map(({ action, payload }) => <button key={`${action.command}${payload.wonder ?? ''}`} className="btn-secondary" disabled={!ctx.isTurn} onClick={() => ctx.act(action)}>
      {COMMAND_LABELS[action.command]}{payload.wonder ? `: ${String(payload.wonder)}` : ''}</button>)}
  </div>;
}

registerClientModule({
  id: 'seafarers',
  boardLayers: ctx => <SeaLayer ctx={ctx}/>,
  prompts: ctx => <SeaPrompt ctx={ctx}/>,
  sidebarPanels: ctx => <SeaPanel ctx={ctx}/>,
  suggestAt: (ctx, kind, id) => kind === 'edge' ? spotCommands(ctx, id, { buildShip: { label: 'Ship', icon: BUILD_ASSETS.road } }) : [],
  buildButtons: ctx => {
    const active = ctx.isTurn && ctx.game.phase === 'action';
    const canBuild = commands(ctx, 'buildShip').length > 0, canMove = commands(ctx, 'moveShip').length > 0;
    const toggle = (m: string) => () => { ctx.setSelection(null); ctx.setMode(ctx.mode === m ? null : m); };
    return [
      { id: 'ship', label: 'Ship', icon: BUILD_ASSETS.road, cost: costLabel(SEA_RULES.shipCost), disabled: !(ctx.isTurn && canBuild), onClick: toggle('ship') },
      { id: 'moveShip', label: 'Move ship', icon: BUILD_ASSETS.road, disabled: !(active && canMove), onClick: toggle('moveShip') }
    ];
  }
});
