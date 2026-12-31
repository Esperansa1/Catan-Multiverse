import { FISH_RULES, RIVER_RULES, TRADERS_RULES, type Development } from '@hex/rules';
import type { ReactElement } from 'react';
import { ArrowUpCircle, Coins, Fish, Footprints, Swords, Warehouse } from 'lucide-react';
import { DEVELOPMENT, TRADE, label, locate, type ActionSpec, type Slot } from './actions';
import { BUILD_ASSETS, GAME_ART, cardAsset } from './constants';
import { robberArt } from './skins';
import { developmentText } from './help';
import { registerClientModule, type HandCard, type Info, type ModuleContext } from './modules';
import { Piece, SCALE, Standing, art, seatOf } from './art';

/** Client side of Traders & Barbarians: one module that draws the active scenario and says where its actions are clicked. */
const COMMODITY_TILE: Record<string, string> = { quarry: 'tile_quarry', glassworks: 'tile_glassworks', castle: 'tile_castle_market' };
const COUNT_SIZE = .28;
/** Fish tokens lie this much further from the middle of the island than their sea hex, clear of a harbor ship in it. */
const FISH_OFFSHORE = .5;
const offshore = ({ x, y }: { x: number; y: number }) => { const far = 1 + FISH_OFFSHORE / Math.hypot(x, y); return { x: x * far, y: y * far }; };

const state = (ctx: ModuleContext): any => ctx.game.moduleState.tradersBarbarians;
const mine = (ctx: ModuleContext) => ctx.game.pending.some(d => d.player === ctx.viewerId && d.kind.startsWith('tb'));
/** Special hexes of the active scenario. A river crosses producing hexes, so there it is a band over the terrain. */
function tileArt(ctx: ModuleContext): Record<string, string> {
  const s = state(ctx);
  switch (ctx.game.scenarioId) {
    case 'fishermen': return { [s.lake]: 'tile_lake' };
    case 'rivers': return Object.fromEntries((s.rivers as { hexes: string[] }[]).flatMap(r => r.hexes).map(h => [h, s.swamps.includes(h) ? 'tile_swamp' : 'river_overlay']));
    case 'caravans': return { [s.hole]: 'tile_lake' };
    case 'barbarianAttack': return { [s.castle]: 'tile_castle' };
    case 'tradersBarbarians': return Object.fromEntries((s.commodityHexes as { id: string; kind: string }[]).map(c => [c.id, COMMODITY_TILE[c.kind]!]));
    default: return {};
  }
}

function TbLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const s = state(ctx); const scenario = game.scenarioId;
  const where = (id: string) => locate(ctx, id);
  const layers: ReactElement[] = [];
  if (scenario === 'fishermen') {
    const lake = game.board.hexes[s.lake]; if (lake) layers.push(<Standing key="lake" name="sign" x={lake.x} y={lake.y + .15} size={.24} text={s.lakeNumbers.join(' ')}><text x={lake.x} y={lake.y + .15} textAnchor="middle" fontSize=".28" fill="#fff" fontWeight="700" stroke="#123" strokeWidth=".04" paintOrder="stroke" pointerEvents="none">{s.lakeNumbers.join(' ')}</text></Standing>);
    for (const g of s.grounds as { cell: string; number: number }[]) { const cell = game.board.frame.find(f => f.id === g.cell); const c = cell && offshore(cell); if (c) layers.push(<g key={g.cell} pointerEvents="none">
      <Piece x={c.x} y={c.y} name="fish_token_2" size={SCALE.fishGround}/>
      <Standing name="sign" x={c.x} y={c.y + .5} size={.24} text={String(g.number)}><text x={c.x} y={c.y + .45} textAnchor="middle" fontSize=".22" fill="#fff" fontWeight="700" stroke="#123" strokeWidth=".03" paintOrder="stroke">{g.number}</text></Standing></g>); }
  }
  if (scenario === 'rivers') {
    for (const r of s.rivers as { hexes: string[]; sites: string[] }[]) {
      for (const e of r.sites) { const c = where(e); if (c && !s.bridges[e]) layers.push(<Standing key={`s${e}`} name="counter" x={c.x} y={c.y} size={.2} paint="#2b6cb0"><circle cx={c.x} cy={c.y} r=".08" fill="#2b6cb0" opacity=".8" pointerEvents="none"/></Standing>); }
    }
    for (const [e, owner] of Object.entries(s.bridges as Record<string, string>)) { const c = where(e); if (c) layers.push(<Piece key={`b${e}`} x={c.x} y={c.y} name="bridge" size={SCALE.bridge} seat={seatOf(game.players, owner)}/>); }
    const two = game.board.hexes[s.twoHex]; if (two) layers.push(<Standing key="two" name="sign" x={two.x + .45} y={two.y + .42} size={.2} text="+2"><text x={two.x + .3} y={two.y + .45} fontSize=".16" fill="#111" pointerEvents="none">+2</text></Standing>);
  }
  if (scenario === 'caravans') {
    for (const w of s.wagons as { edge: string }[]) { const c = where(w.edge); if (c) layers.push(<Piece key={w.edge} x={c.x} y={c.y} name="wagon" size={SCALE.wagon} seat="grey"/>); }
  }
  if (scenario === 'barbarianAttack') {
    for (const h of s.coast as string[]) {
      const c = game.board.hexes[h]; if (!c) continue; const n = s.barb[h] ?? 0;
      if (s.conquered.includes(h)) layers.push(<Standing key={`x${h}`} name="sign" x={c.x} y={c.y - .1} size={.34} text="✕" paint="#b91c1c"><text x={c.x} y={c.y + .15} textAnchor="middle" fontSize=".5" fill="#b91c1c" pointerEvents="none">✕</text></Standing>);
      if (n) layers.push(<g key={`b${h}`} pointerEvents="none"><Piece x={c.x} y={c.y - .4} name="barbarian" size={SCALE.barbarian}/>
        {n > 1 && <Standing name="sign" x={c.x + .38} y={c.y - .32} size={.2} text={`×${n}`}><text x={c.x + .25} y={c.y - .5} fontSize={COUNT_SIZE} fontWeight="800" fill="#fff" stroke="#111" strokeWidth=".05" paintOrder="stroke">×{n}</text></Standing>}</g>);
    }
    for (const [e, owner] of Object.entries(s.knights as Record<string, string>)) { const c = where(e); if (c) layers.push(<Piece key={`k${e}`} x={c.x} y={c.y} name="tb_knight" size={SCALE.tbKnight} seat={seatOf(game.players, owner)}/>); }
  }
  if (scenario === 'tradersBarbarians') {
    for (const c of s.commodityHexes as { id: string; kind: string; wants: string[] }[]) { const h = game.board.hexes[c.id]; if (h) layers.push(<g key={c.id} pointerEvents="none">
      {c.wants.map((want, i) => <Piece key={want} x={h.x + (i - (c.wants.length - 1) / 2) * SCALE.want} y={h.y + .35} name={`commodity_${want}`} size={SCALE.want}/>)}</g>); }
    for (const e of s.barbarians as string[]) { const c = where(e); if (c) layers.push(<Piece key={`b${e}`} x={c.x} y={c.y} name="barbarian" size={SCALE.barbarian}/>); }
    for (const [id, w] of Object.entries(s.wagons as Record<string, { at: string; load?: string }>)) { const c = w.at && where(w.at); if (c) layers.push(<g key={`w${id}`}>
      <Piece x={c.x} y={c.y + .1} name="wagon" size={SCALE.wagon} seat={seatOf(game.players, id)}/>
      {w.load && <Piece x={c.x + .24} y={c.y - .08} name={`commodity_${w.load}`} size={SCALE.load}/>}</g>); }
  }
  return <g className="tb-layer">{layers}</g>;
}

const FISH_LABEL: Record<string, string> = { removeRobber: 'Send the robber away', steal: 'Steal a card', resource: 'Take a resource', road: 'Free road', development: 'Development card' };
const FISH_ICON: Record<string, string> = { steal: GAME_ART.resourceBack, resource: GAME_ART.wildcard, road: BUILD_ASSETS.road, development: GAME_ART.developmentBack };
const fishSlot = (ctx: ModuleContext, kind: string): Slot => ({ at: state(ctx).lake, label: FISH_LABEL[kind] ?? label(kind), icon: kind === 'removeRobber' ? robberArt(ctx.game) : FISH_ICON[kind] ?? <Fish/>, note: `${FISH_RULES.costs[kind]} fish`, chosen: { kind } });
/** A wagon stands on a corner; before it is on the road its owner's first building stands in for it. */
const wagonAt = (ctx: ModuleContext): string => { const me = ctx.game.players.find(p => p.id === ctx.viewerId); return state(ctx).wagons[ctx.viewerId]?.at || (me?.cities[0] ?? me?.settlements[0] ?? ''); };
const wagonSlots = (ctx: ModuleContext) => ({
  moveWagon: { at: wagonAt(ctx), label: 'Move the wagon', icon: <Footprints/> },
  upgradeWagon: { at: wagonAt(ctx), label: 'Upgrade the wagon', icon: <ArrowUpCircle/>, cost: TRADERS_RULES.upgradeCost },
  wagonWheat: { at: wagonAt(ctx), label: `Feed it: +${TRADERS_RULES.wheatMp} steps`, icon: cardAsset(TRADERS_RULES.wheat), cost: { [TRADERS_RULES.wheat]: 1 } },
  enterPlaza: { at: wagonAt(ctx), label: 'Enter the plaza', icon: <Warehouse/> },
  driveOff: { at: wagonAt(ctx), label: 'Drive off a barbarian', icon: <Swords/> }
});
const knightSlot = (at: string): Slot => ({ at, label: 'Move the knight', icon: <Footprints/>, chosen: { from: at } });

const actions: ActionSpec = {
  titles: {
    fish: 'Spend fish', giveBoot: 'Give the old boot to', bridge: 'Build a bridge', buyGold: 'Buy a gold coin', spendGold: 'Spend gold', bid: 'Bid for the wagon', pass: 'Do not bid',
    placeWagon: 'Place the wagon', buyCard: 'Buy a development card', placeKnight: 'Place your knight', capture: 'Capture a barbarian', moveBarbarian: 'Move a barbarian',
    stealFrom: 'Steal a card from', moveKnight: 'Move the knight', playCard: 'Play the card', upgradeWagon: 'Upgrade the wagon', wagonWheat: 'Feed the wagon',
    moveWagon: 'Move the wagon', enterPlaza: 'Enter the plaza', driveOff: 'Drive off a barbarian'
  },
  asks: mine,
  slots: (ctx, command, payload) => {
    switch (command) {
      case 'fish': return [fishSlot(ctx, payload.kind as string)];
      case 'giveBoot': return [{ at: BOOT, label: 'Give it away', icon: art('old_boot') }];
      case 'bridge': return [{ at: payload.edge as string, label: 'Bridge', icon: art(`bridge_${seatOf(ctx.game.players, ctx.viewerId)}`), cost: RIVER_RULES.bridgeCost, chosen: payload }];
      case 'buyGold': return [{ at: TRADE, label: 'Buy a coin with', icon: <Coins/>, chosen: payload }];
      case 'spendGold': return [{ at: TRADE, label: 'Spend 2 coins on', icon: <Coins/>, chosen: payload }];
      case 'buyCard': return [{ at: DEVELOPMENT, label: 'Development card' }];
      case 'playCard': return [{ at: `card:${payload.card}`, label: 'Play', icon: GAME_ART.developmentBack, chosen: payload }];
      case 'moveKnight': return [knightSlot(payload.from as string)];
      case 'moveWagon': case 'upgradeWagon': case 'wagonWheat': case 'driveOff': return [wagonSlots(ctx)[command]];
      case 'enterPlaza': return [{ ...wagonSlots(ctx).enterPlaza, chosen: payload }];
      default: return [];
    }
  },
  idle: ctx => {
    const s = state(ctx);
    if (ctx.game.scenarioId === 'fishermen') return Object.keys(FISH_RULES.costs).map(kind => ({ ...fishSlot(ctx, kind), command: 'fish' }));
    if (ctx.game.scenarioId === 'barbarianAttack') return Object.entries(s.knights as Record<string, string>).filter(([, owner]) => owner === ctx.viewerId)
      .map(([at]) => ({ ...knightSlot(at), command: 'moveKnight', note: 'Already moved' }));
    if (ctx.game.scenarioId === 'tradersBarbarians' && s.wagons[ctx.viewerId]?.at) return Object.entries(wagonSlots(ctx)).map(([command, slot]) => ({ ...slot, command,
      ...(command === 'enterPlaza' ? { note: 'Not next to one' } : command === 'driveOff' ? { note: 'None in reach' } : command === 'moveWagon' ? { note: 'No steps left' } : {}) }));
    return [];
  },
  face: (_ctx, key, value) => {
    if (key === 'tokens') return { label: (value as number[]).join(' + '), images: (value as number[]).map(n => art(`fish_token_${n}`)) };
    if (key === 'wheat') return { label: value ? 'Go further (1 grain)' : 'Normal move' };
    return undefined;
  }
};
const BOOT = 'card:oldBoot';
/** What the scenario's own knight and wagon cards do; the others work as in the base game. */
const CARD_TEXT: Record<string, string> = {
  knight: 'Move a barbarian to another road, then take a random card from the owner of that road.',
  swiftJourney: 'Your wagon gets all its steps back, and may move again this turn.'
};
/** Fish tokens and the boot are held like cards; a fish opens the lake's menu. */
function hand(ctx: ModuleContext): HandCard[] {
  const s = state(ctx);
  if (ctx.game.scenarioId === 'fishermen') return [...(s.fish as number[]).map(n => ({ at: s.lake as string, label: `${n} fish`, asset: art(`fish_token_${Math.min(3, Math.max(1, n))}`) })),
    ...(s.boot === ctx.viewerId ? [{ at: BOOT, label: 'The old boot', asset: art('old_boot') }] : [])];
  if (ctx.game.scenarioId === 'tradersBarbarians') return (s.cards as string[]).map(id => ({ at: `card:${id}`, label: label(id), asset: GAME_ART.developmentBack, named: true, text: CARD_TEXT[id] ?? developmentText(id as Development) }));
  return [];
}

/** What each scenario counts per player, on their islet. */
function playerInfo(ctx: ModuleContext, id: string): Info[] {
  const s = state(ctx); const own = seatOf(ctx.game.players, id);
  const gold: Info = { icon: art('coin'), value: s.gold?.[id] ?? 0, label: 'Gold' };
  switch (ctx.game.scenarioId) {
    case 'fishermen': return [{ icon: art('fish_token_1'), value: s.fishCounts[id] ?? 0, label: 'Fish tokens' }, ...(s.boot === id ? [{ icon: art('old_boot'), label: 'Has the old boot' }] : [])];
    case 'rivers': return [s.wealth.wealthy === id ? { ...gold, label: 'Gold · the wealthiest settler', tone: 'good' } : s.wealth.poor.includes(id) ? { ...gold, label: 'Gold · a poor settler', tone: 'bad' } : gold];
    case 'caravans': return [{ icon: art(`wagon_${own}`), value: s.bids[id]?.votes ?? '–', label: 'Votes bid for the next wagon' }];
    case 'barbarianAttack': return [gold, { icon: art('barbarian'), value: s.prisoners[id] ?? 0, label: 'Prisoners' }];
    case 'tradersBarbarians': { const wagon = s.wagons[id]; const level = wagon?.level ?? 0;
      return [gold, { icon: art(`wagon_${own}`), value: `${level + 1}/${TRADERS_RULES.levels.length}`, label: `Wagon level, ${TRADERS_RULES.levels[level]!.mp} movement points${wagon?.load ? `, carrying ${wagon.load}` : ''}` },
        { icon: art('commodity_marble'), value: wagon?.delivered ?? 0, label: 'Goods delivered' },
        ...(ctx.game.players[ctx.game.turn]?.id === id && s.turn.mp !== undefined ? [{ icon: art('bridge_grey'), value: s.turn.mp, label: 'Movement points left this turn' }] : [])]; }
    default: return [];
  }
}
/** What is left in the supply, on the bank's islet. */
function bankInfo(ctx: ModuleContext): Info[] {
  const s = state(ctx);
  switch (ctx.game.scenarioId) {
    case 'fishermen': return [{ icon: art('fish_token_1'), value: s.stackCount, label: 'Fish tokens left' }];
    case 'caravans': return [{ icon: art('wagon_grey'), value: s.supply, label: 'Wagons left' }];
    case 'barbarianAttack': return [{ icon: art('barbarian'), value: s.reserve, label: 'Barbarians in the supply' }, { icon: art('tile_castle'), value: s.conquered.length, label: 'Conquered hexes' }];
    default: return [];
  }
}

registerClientModule({ id: 'tradersBarbarians', actions, hand, tileArt, boardLayers: ctx => <TbLayer ctx={ctx}/>, playerInfo, bankInfo,
  cues: [{ field: 'conquered', cue: 'drums', atTurnEnd: true }, { field: 'barb', cue: 'drum', atTurnEnd: true }, { field: 'barbarians', cue: 'drum' }, { field: 'heads', cue: 'camel' }, { field: 'wagons', cue: 'wagon' }, { field: 'bridges', cue: 'stone' }, { field: 'boot', cue: 'boot' },
    { field: 'knights', cue: 'steel' }, { field: 'fishCounts', cue: 'splash' }, { field: 'gold', cue: 'coin' }] });
