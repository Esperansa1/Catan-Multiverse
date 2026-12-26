import type { Board, Hand, WonderState } from '@hex/rules';
import { SEA_RULES, WONDER_RULES } from '@hex/rules';
import { Footprints, Landmark } from 'lucide-react';
import { label, type ActionSpec } from './actions';
import { registerClientModule, type ModuleContext } from './modules';
import { Piece, SCALE, art, headingOf, seatOf } from './art';

/** Client side of Seafarers: ships, pirate, gold choice and scenario commands. */
const TOKEN_RADIUS = .18;
interface SeaView { pirate: string | null; tokens: { edge: string; kind: string }[]; fogRemaining: number; vpTokens: Record<string, number>; extra: Record<string, unknown> & { wonders?: WonderState } }

const sea = (ctx: ModuleContext) => ctx.game.moduleState.seafarers as SeaView | undefined;
const mid = (board: Board, edge: string) => {
  const e = board.edges[edge]!; const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

function SeaLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const view = sea(ctx); if (!view) return null;
  return <g className="sea-layer">
    {view.tokens.map(t => { const m = mid(game.board, t.edge); if (t.kind === 'vp') return <Piece key={t.edge} x={m.x} y={m.y} name="island_bonus" size={SCALE.flag} seat="grey"/>;
      return <g key={t.edge} pointerEvents="none">
      <circle cx={m.x} cy={m.y} r={TOKEN_RADIUS} fill="#f6e7b0" stroke="#7b5928" strokeWidth=".03"/>
      <text x={m.x} y={m.y + .05} textAnchor="middle" fontSize=".16" fontWeight="800" fill="#4a3412">{t.kind === 'port' ? '⚓' : '?'}</text></g>; })}
    {game.players.flatMap(p => (p.pieces.ships ?? []).map(edge => {
      const m = mid(game.board, edge);
      return <g key={`${p.id}:${edge}`} data-ship-edge={edge} data-owner-id={p.id}>
        <Piece x={m.x} y={m.y} name={`ship_${headingOf(game.board, edge)}`} size={SCALE.ship} seat={seatOf(game.players, p.id)}/>
      </g>;
    }))}
    {view.pirate && game.board.hexes[view.pirate] && <g pointerEvents="none" data-pirate={view.pirate}>
      <Piece x={game.board.hexes[view.pirate]!.x} y={game.board.hexes[view.pirate]!.y} name="pirate_ship" size={SCALE.pirateShip}/></g>}
  </g>;
}

const shipArt = (ctx: ModuleContext) => art(`ship_falling_${seatOf(ctx.game.players, ctx.viewerId)}`);
const shipMove = (at: string) => ({ at, label: 'Move ship', icon: <Footprints/>, chosen: { from: at } });
const actions: ActionSpec = {
  titles: { buildShip: 'Build a ship', moveShip: 'Move the ship', movePirate: 'Or move the pirate instead', stealAny: 'Steal a card', chooseGold: 'Gold: choose your cards', claimWonder: 'Claim a wonder', buildWonder: 'Build your wonder' },
  asks: (ctx, command) => command === 'chooseGold' || command === 'stealAny' || (command === 'movePirate' && ctx.isTurn && ctx.game.phase === 'robber'),
  slots: (ctx, command, payload) => {
    const player = ctx.game.players.find(p => p.id === ctx.viewerId)!; const wonders = sea(ctx)?.extra.wonders;
    // A wonder has no place of its own on the map: any of your buildings offers it.
    const buildings = [...player.settlements, ...player.cities]; const wonder = payload.wonder ?? wonders?.claimed[ctx.viewerId];
    const cost = WONDER_RULES.costs[wonder as keyof typeof WONDER_RULES.costs] as Hand | undefined;
    switch (command) {
      case 'buildShip': return [{ at: payload.edge as string, label: 'Ship', icon: shipArt(ctx), cost: SEA_RULES.shipCost, chosen: payload, quiet: true }];
      case 'moveShip': return [shipMove(payload.from as string)];
      case 'claimWonder': return buildings.map(at => ({ at, label: `Claim the ${label(String(wonder))}`, icon: <Landmark/>, ...(cost ? { cost } : {}), chosen: payload }));
      case 'buildWonder': return buildings.map(at => ({ at, label: `${label(String(wonder))} level ${(wonders?.levels[ctx.viewerId] ?? 0) + 1}`, icon: <Landmark/>, ...(cost ? { cost } : {}) }));
      default: return [];
    }
  },
  idle: ctx => (ctx.game.players.find(p => p.id === ctx.viewerId)?.pieces.ships ?? []).map(at => ({ ...shipMove(at), command: 'moveShip', note: 'Only an open end moves, once a turn' })),
  face: (_ctx, key, value) => key === 'take' ? { label: value === 'cloth' ? 'Take cloth' : 'Take a card' } : key === 'victim' && value === undefined ? { label: 'No one to rob' } : undefined,
  // `hex: null` takes the pirate off the map: click the pirate itself.
  locate: (ctx, id) => { const pirate = sea(ctx)?.pirate; return id === null && pirate ? ctx.game.board.hexes[pirate] : undefined; }
};

function SeaPanel({ ctx }: { ctx: ModuleContext }) {
  const view = sea(ctx); if (!view) return null;
  const mine = view.vpTokens[ctx.viewerId] ?? 0;
  return <div className="sea-panel">
    <div className="rail-header"><span className="section-kicker">Seafarers</span></div>
    {view.fogRemaining > 0 && <p>Unexplored fog: {view.fogRemaining}</p>}
    {mine > 0 && <p>Your bonus tokens: {mine}</p>}
    {Object.keys(view.extra).length > 0 && <details><summary>Scenario state</summary><pre className="sea-extra">{JSON.stringify(view.extra, null, 1)}</pre></details>}
  </div>;
}

registerClientModule({
  id: 'seafarers', actions,
  boardLayers: ctx => <SeaLayer ctx={ctx}/>, sidebarPanels: ctx => <SeaPanel ctx={ctx}/>,
  purchases: [{ command: 'buildShip', label: 'Ship', icon: shipArt, cost: SEA_RULES.shipCost }]
});
