import type { Board, ClothState, Hand, WonderState } from '@hex/rules';
import { SEA_RULES, WONDER_RULES } from '@hex/rules';
import { Footprints, Landmark } from 'lucide-react';
import { label, type ActionSpec } from './actions';
import { registerClientModule, type Info, type ModuleContext } from './modules';
import { Piece, SCALE, Standing, art, headingOf, seatOf } from './art';
import { skinArt, skinPiece, skinsOf } from './skins';

/** Client side of Seafarers: ships, pirate, gold choice and scenario commands. */
const TOKEN_RADIUS = .18;
interface SeaView { pirate: string | null; tokens: { edge: string; kind: string }[]; fogRemaining: number; vpTokens: Record<string, number>; extra: Record<string, unknown> & { wonders?: WonderState; cloth?: ClothState } }

const sea = (ctx: ModuleContext) => ctx.game.moduleState.seafarers as SeaView | undefined;
const mid = (board: Board, edge: string) => {
  const e = board.edges[edge]!; const a = board.vertices[e.a]!, b = board.vertices[e.b]!;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

function SeaLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const view = sea(ctx); if (!view) return null;
  return <g className="sea-layer">
    {view.tokens.map(t => { const m = mid(game.board, t.edge); if (t.kind === 'vp') return <Piece key={t.edge} x={m.x} y={m.y} name="island_bonus" size={SCALE.flag} seat="grey"/>;
      return <Standing key={t.edge} name="counter" x={m.x} y={m.y} size={TOKEN_RADIUS * 2.2} text={t.kind === 'port' ? '⚓' : '?'}><g pointerEvents="none">
      <circle cx={m.x} cy={m.y} r={TOKEN_RADIUS} fill="#f6e7b0" stroke="#7b5928" strokeWidth=".03"/>
      <text x={m.x} y={m.y + .05} textAnchor="middle" fontSize=".16" fontWeight="800" fill="#4a3412">{t.kind === 'port' ? '⚓' : '?'}</text></g></Standing>; })}
    {game.players.flatMap(p => (p.pieces.ships ?? []).map(edge => {
      const m = mid(game.board, edge), look = p.skins.ship, seat = seatOf(game.players, p.id);
      return <g key={`${p.id}:${edge}`} data-ship-edge={edge} data-owner-id={p.id}>
        <Piece x={m.x} y={m.y} name={skinPiece('ship', look)} href={skinArt('ship', look, seat, headingOf(game.board, edge))} size={SCALE.ship} seat={seat}/>
      </g>;
    }))}
    {view.pirate && game.board.hexes[view.pirate] && <g pointerEvents="none" data-pirate={view.pirate}>
      <Piece x={game.board.hexes[view.pirate]!.x} y={game.board.hexes[view.pirate]!.y} name={skinPiece('pirate', game.settings.skins.pirate)} href={skinArt('pirate', game.settings.skins.pirate)} size={SCALE.pirateShip}/></g>}
  </g>;
}

const shipArt = (ctx: ModuleContext) => skinArt('ship', skinsOf(ctx.game.players, ctx.viewerId).ship, seatOf(ctx.game.players, ctx.viewerId));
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

/** Bonus tokens, and what the scenario counts, on each player's islet. */
function playerInfo(ctx: ModuleContext, id: string): Info[] {
  const view = sea(ctx); if (!view) return [];
  const { cloth, wonders } = view.extra;
  return [{ icon: art(`island_bonus_${seatOf(ctx.game.players, id)}`), value: view.vpTokens[id] ?? 0, label: 'Bonus tokens' },
    ...(cloth ? [{ icon: art('card_cloth'), value: cloth.held[id] ?? 0, label: 'Cloth' }] : []),
    ...(wonders ? [{ icon: art('track_icon_politics'), value: wonders.levels[id] ?? 0, label: wonders.claimed[id] ? `Levels of the ${label(wonders.claimed[id])}` : 'No wonder claimed yet' }] : [])];
}
function bankInfo(ctx: ModuleContext): Info[] {
  const view = sea(ctx); const cloth = view?.extra.cloth;
  return [...(view && view.fogRemaining > 0 ? [{ icon: art('tile_fog'), value: view.fogRemaining, label: 'Unexplored hexes' }] : []),
    ...(cloth ? [{ icon: art('card_cloth'), value: cloth.supply, label: 'Cloth in the supply' }] : [])];
}

registerClientModule({
  id: 'seafarers', actions,
  boardLayers: ctx => <SeaLayer ctx={ctx}/>, playerInfo, bankInfo,
  cues: [{ field: 'fogRemaining', cue: 'discover' }, { field: 'tokens', cue: 'discover' }, { field: 'claimed', cue: 'discover' }, { field: 'moved', cue: 'sail' }, { field: 'built', cue: 'launch' }, { field: 'pirate', cue: 'pirate' }, { field: 'extra', cue: 'stone' }],
  purchases: [{ command: 'buildShip', label: 'Ship', icon: shipArt, cost: SEA_RULES.shipCost }]
});
