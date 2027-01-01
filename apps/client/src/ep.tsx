import { EP_RULES, type EpState } from '@hex/rules';
import type { ReactElement } from 'react';
import { Anchor, Coins, Dices, Footprints, House, PackageMinus, PackagePlus, Swords, Undo2 } from 'lucide-react';
import { TRADE, locate, type ActionSpec, type Point, type Slot } from './actions';
import { registerClientModule, type Info, type ModuleContext } from './modules';
import { Piece, SCALE, Standing, art, headingOf, paintOf, seatOf, type Heading } from './art';
import { skinArt, skinPiece } from './skins';

/** Client side of Explorers & Pirates: one module for all five scenarios. */
const CARD_ART = { gold: { label: 'Gold', asset: art('gold_card') } };
/** By the way a ship lies: how far a second ship on its edge moves aside, and where its two holds are, from its middle. */
const BERTH: Record<Heading, { aside: Point; holds: [Point, Point] }> = {
  falling: { aside: { x: -.17, y: .3 }, holds: [{ x: -.03, y: -.06 }, { x: .14, y: .04 }] },
  rising: { aside: { x: .17, y: .3 }, holds: [{ x: .03, y: -.06 }, { x: -.14, y: .04 }] },
  vertical: { aside: { x: .34, y: 0 }, holds: [{ x: 0, y: -.07 }, { x: 0, y: .11 }] }
};
const CARGO_ART = { settler: 'cargo_settler', crew: 'cargo_crew', fish: 'cargo_fish', spice: 'cargo_spice' } as const;
const MISSION_LABEL = { lairs: 'Pirate lairs', fish: 'Fish', spice: 'Spices' } as const;
const MISSION_ICON = { lairs: 'lair', fish: 'cargo_fish', spice: 'cargo_spice' } as const;
const ABILITY_LABEL = { pirate: 'Pirate Bonus', swift: 'Swift Voyage', gold: 'Fast Gold' } as const;
const REGION_COLOR = { parrot: '#3f9d4a', goose: '#e08a2a' } as const;
const state = (ctx: ModuleContext): EpState & { unexplored: number; features: { lairs: boolean; fish: boolean; spice: boolean } } =>
  ctx.game.moduleState.explorersPirates as never;
/** Hexes that ships have found, and the Council of Catan. */
const tileArt = (ctx: ModuleContext): Record<string, string> => { const s = state(ctx); return {
  [s.council]: 'tile_council', ...Object.fromEntries(Object.keys(s.shoals).map(h => [h, 'tile_shoal'])), ...Object.fromEntries(Object.keys(s.farms).map(h => [h, 'tile_spice'])) }; };

function EpLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const s = state(ctx);
  const layers: ReactElement[] = [];
  for (const [id, region] of Object.entries(s.region)) { const h = game.board.hexes[id]; if (h && h.terrain === 'fog') layers.push(<Standing key={`f${id}`} name="counter" x={h.x} y={h.y} size={.34} paint={REGION_COLOR[region]}><circle cx={h.x} cy={h.y} r=".16" fill={REGION_COLOR[region]} stroke="#fff" strokeWidth=".03" pointerEvents="none"/></Standing>); }
  for (const [id, n] of Object.entries(s.shoals)) { const h = game.board.hexes[id]; if (h) layers.push(<g key={`sh${id}`} pointerEvents="none">
    <Standing name="counter" x={h.x} y={h.y + .2} size={.46} text={String(n)}><circle cx={h.x} cy={h.y + .2} r=".22" fill="#fffdf2" stroke="#6f6246" strokeWidth=".03"/><text x={h.x} y={h.y + .28} textAnchor="middle" fontSize=".22" fill="#1f2a22" fontWeight="700">{n}</text></Standing>
    {s.hauls.includes(id) && <Piece x={h.x + .42} y={h.y + .3} name="cargo_fish" size={SCALE.cargo}/>}</g>); }
  for (const [id, f] of Object.entries(s.farms)) { const h = game.board.hexes[id]; if (h) layers.push(<g key={`fm${id}`} pointerEvents="none">
    <Standing name="sign" x={h.x} y={h.y - .05} size={.17} text={`${ABILITY_LABEL[f.ability]}${f.bonus ? ` ${f.bonus}` : ''}`}><text x={h.x} y={h.y - .02} textAnchor="middle" fontSize=".14" fontWeight="700" fill="#fff" stroke="#4a2c0b" strokeWidth=".025" paintOrder="stroke">{ABILITY_LABEL[f.ability]}{f.bonus ? ` ${f.bonus}` : ''}</text></Standing>
    {f.crews.map((c, i) => <Standing key={c} name="climber" x={h.x - .25 + i * .2} y={h.y + .25} size={.16} seat={seatOf(game.players, c)}><circle cx={h.x - .25 + i * .2} cy={h.y + .25} r=".08" fill={paintOf(game.players, c)} stroke="#111" strokeWidth=".02"/></Standing>)}</g>); }
  for (const [id, l] of Object.entries(s.lairs)) { const h = game.board.hexes[id]; if (h && !l.resolved) layers.push(<g key={`l${id}`} pointerEvents="none"><Piece x={h.x} y={h.y - .1} name="lair" size={SCALE.lair}/>
    <Standing name="sign" x={h.x} y={h.y + .42} size={.2} text={`${Object.values(l.crews).reduce((a, b) => a + b, 0)}/${EP_RULES.lairCrews}`}><text x={h.x} y={h.y + .5} textAnchor="middle" fontSize=".2" fill="#fff" fontWeight="700" stroke="#111" strokeWidth=".025" paintOrder="stroke">{Object.values(l.crews).reduce((a, b) => a + b, 0)}/{EP_RULES.lairCrews}</text></Standing></g>); }
  const ownerAt = (v: string) => seatOf(game.players, game.players.find(p => p.settlements.includes(v) || p.cities.includes(v))?.id);
  for (const v of Object.keys(s.harbors)) { const p = game.board.vertices[v]; if (p) layers.push(<Piece key={`hb${v}`} x={p.x} y={p.y} name="harbor_settlement" size={SCALE.harborSettlement} seat={ownerAt(v)}/>); }
  for (const ship of s.ships) {
    const m = shipPoint(ctx, ship.id); if (!m) continue; const heading = headingOf(game.board, ship.edge);
    layers.push(<g key={ship.id}><Piece x={m.x} y={m.y} name={`ep_ship_${heading}`} size={SCALE.epShip} seat={seatOf(game.players, ship.owner)}/>
      {ship.cargo.map((c, i) => <Piece key={i} x={m.x + BERTH[heading].holds[i]!.x} y={m.y + BERTH[heading].holds[i]!.y} name={CARGO_ART[c]} size={SCALE.cargo}
        seat={c === 'settler' || c === 'crew' ? seatOf(game.players, ship.owner) : undefined}/>)}</g>);
  }
  const pirate = s.pirate && game.board.hexes[s.pirate.hex]; if (pirate && s.pirate) layers.push(<g key="pirate"><title>{`Pirate ship of ${game.players.find(p => p.id === s.pirate!.owner)?.name}`}</title>
    <Piece x={pirate.x} y={pirate.y} name={skinPiece('pirate', game.settings.skins.pirate)} href={skinArt('pirate', game.settings.skins.pirate)} size={SCALE.pirateShip}/></g>);
  return <g className="ep-layer">{layers}</g>;
}

/** Where a ship is drawn: the middle of its edge, moved aside when it shares the edge with an earlier one. */
function shipPoint(ctx: ModuleContext, id: string) {
  const { ships } = state(ctx); const ship = ships.find(x => x.id === id); const m = ship && locate(ctx, ship.edge); if (!ship || !m) return undefined;
  const before = ships.slice(0, ships.indexOf(ship)).filter(x => x.edge === ship.edge).length;
  const { aside } = BERTH[headingOf(ctx.game.board, ship.edge)]; return { x: m.x + before * aside.x, y: m.y + before * aside.y };
}
const seat = (ctx: ModuleContext) => seatOf(ctx.game.players, ctx.viewerId);
/** A holder is a ship or a harbor settlement; the harbor is clicked at its corner. */
const anchorOf = (holder: string) => holder.replace(/^harbor:/, '');
const buySlot = (ctx: ModuleContext, piece: 'settler' | 'crew', holder: string): Slot =>
  ({ at: anchorOf(holder), label: `Buy a ${piece}`, icon: art(`${CARGO_ART[piece]}_${seat(ctx)}`), cost: EP_RULES.cost[piece]!, chosen: { target: holder } });
const carrySlot = (piece: keyof typeof CARGO_ART, load: boolean) => ({ label: `${load ? 'Load' : 'Unload'} ${piece}`, icon: load ? <PackagePlus/> : <PackageMinus/> });
/** What a ship can do besides carrying: the same words whether the option is open or greyed out. */
const SHIP_JOBS = {
  move: { label: 'Move', icon: <Footprints/> }, settle: { label: 'Found a settlement', icon: <House/> },
  unloadCrew: { label: 'Crew onto the lair', icon: <PackageMinus/> }, loadCrew: { label: 'Crew back aboard', icon: <PackagePlus/> },
  loadSpice: { label: 'Load spice', icon: art('cargo_spice') }, loadFish: { label: 'Load fish', icon: art('cargo_fish') },
  deliver: { label: 'Deliver to the Council', icon: <PackageMinus/> }, recall: { label: 'Back to the supply', icon: <Undo2/> }
};
/** Every job of one of the viewer's ships in this scenario, each with the reason it may be closed. */
function idleJobs(ctx: ModuleContext, ship: EpState['ships'][number]) {
  const { lairs, fish, spice } = state(ctx).features; const at = `ship:${ship.id}`; const aboard = (piece: string) => (ship.cargo as string[]).includes(piece);
  const job = (command: keyof typeof SHIP_JOBS, note: string) => ({ at, ...SHIP_JOBS[command], command, note });
  const load = (piece: 'settler' | 'crew') => ({ at, ...carrySlot(piece, true), command: 'carry', note: 'None to load here' });
  return [job('move', 'No movement left'), job('settle', aboard('settler') ? 'No free corner here' : 'No settler aboard'), load('settler'), load('crew'),
    ...(lairs ? [job('unloadCrew', aboard('crew') ? 'Not at an open lair' : 'No crew aboard')] : []),
    ...(spice ? [job('loadSpice', aboard('crew') ? 'None to load here' : 'No crew aboard')] : []),
    ...(fish ? [job('loadFish', 'None to load here')] : []),
    ...(fish || spice ? [job('deliver', aboard('fish') || aboard('spice') ? 'Not at the Council' : 'Nothing to deliver')] : [])];
}

const actions: ActionSpec = {
  titles: {
    buyShip: 'Build a ship', buySettler: 'Buy a settler', buyCrew: 'Buy a crew', buildHarbor: 'Build a harbor settlement', move: 'Move the ship', carry: 'Load or unload',
    settle: 'Found a settlement', unloadCrew: 'Put a crew on the lair', loadCrew: 'Take a crew aboard', loadSpice: 'Load spice', loadFish: 'Load fish',
    deliver: 'Deliver to the Council', fish: 'Roll for fish', chase: 'Chase the pirate', placePirate: 'Place the pirate ship', goldBuy: 'Spend gold',
    goldSell: 'Sell cards for gold', fastGold: 'Fast Gold', recall: 'Recall the ship', setupShip: 'Place your ship'
  },
  // The starting ship and the pirate ship are asked for without a click.
  asks: ctx => ctx.isTurn && (ctx.game.phase === 'robber' || ctx.game.phase === 'setupRoad'),
  slots: (ctx, command, payload) => {
    const s = state(ctx); const ship = `ship:${payload.ship}`; const at = { at: ship, chosen: payload };
    switch (command) {
      case 'buyShip': return [{ at: payload.edge as string, label: 'Ship', icon: art(`ep_ship_falling_${seat(ctx)}`), cost: EP_RULES.cost.ship!, chosen: payload, quiet: true }];
      case 'buySettler': return [buySlot(ctx, 'settler', payload.target as string)];
      case 'buyCrew': return [buySlot(ctx, 'crew', payload.target as string)];
      case 'buildHarbor': return [{ at: payload.vertex as string, label: 'Harbor settlement', icon: <Anchor/>, cost: EP_RULES.cost.harbor!, chosen: payload }];
      case 'carry': { const load = (payload.to as string).startsWith('ship:'); const piece = payload.piece as keyof typeof CARGO_ART;
        // Offered at both ends: the ship and the harbor it lies in.
        return [payload.from, payload.to].map(holder => ({ at: anchorOf(holder as string), ...carrySlot(piece, load), chosen: payload })); }
      case 'move': return [{ at: ship, ...SHIP_JOBS.move, chosen: { ship: payload.ship } }];
      case 'settle': case 'unloadCrew': case 'loadCrew': case 'loadSpice': case 'loadFish': case 'deliver': case 'recall': return [{ ...at, ...SHIP_JOBS[command] }];
      // Shoals are found by exploring; the Council is always on the map.
      case 'fish': return [s.council, ...Object.keys(s.shoals)].map(hex => ({ at: hex, label: 'Roll for fish', icon: <Dices/> }));
      case 'chase': return s.pirate ? [{ at: s.pirate.hex, label: 'Chase the pirate', icon: <Swords/> }] : [];
      case 'goldBuy': return [{ at: TRADE, label: `${EP_RULES.goldToCard} gold for`, icon: <Coins/>, chosen: payload }];
      case 'goldSell': return [{ at: TRADE, label: `1 gold for ${EP_RULES.cardsToGold}`, icon: <Coins/>, chosen: payload }];
      case 'fastGold': return [{ at: TRADE, label: 'Fast Gold: 1 gold for', icon: <Coins/>, chosen: payload }];
      default: return [];
    }
  },
  idle: ctx => {
    const s = state(ctx); const harbors = (ctx.game.players.find(p => p.id === ctx.viewerId)?.settlements ?? []).filter(v => s.harbors[v]);
    return [...harbors.flatMap(v => [{ ...buySlot(ctx, 'settler', `harbor:${v}`), command: 'buySettler' }, { ...buySlot(ctx, 'crew', `harbor:${v}`), command: 'buyCrew' }]),
      ...s.ships.filter(x => x.owner === ctx.viewerId).flatMap(x => idleJobs(ctx, x))];
  },
  face: (_ctx, key, value) => key === 'boost' ? { label: value ? 'Sail further (1 wool)' : 'Normal move' } : undefined,
  locate: (ctx, id) => typeof id !== 'string' ? undefined : id.startsWith('ship:') ? shipPoint(ctx, id.slice('ship:'.length)) : id.startsWith('harbor:') ? ctx.game.board.vertices[anchorOf(id)] : undefined
};

/** Missions, the pirate and the fleet, as numbers on each player's islet. */
function playerInfo(ctx: ModuleContext, id: string): Info[] {
  const s = state(ctx); const own = seatOf(ctx.game.players, id);
  return [...(Object.keys(MISSION_LABEL) as (keyof typeof MISSION_LABEL)[]).filter(m => s.features[m]).map((m): Info => ({ icon: art(MISSION_ICON[m]), value: s.tracks[m][id] ?? 0,
    label: `${MISSION_LABEL[m]}${s.bonus[m] === id ? ' · holds the bonus' : ''}`, ...(s.bonus[m] === id ? { tone: 'good' } : {}) })),
  { icon: art(`ep_ship_falling_${own}`), value: s.ships.filter(x => x.owner === id).length, label: `Ships built, of ${EP_RULES.supply.ships}` },
  ...(s.pirate?.owner === id ? [{ icon: skinArt('pirate', ctx.game.settings.skins.pirate), label: 'Commands the pirate ship' }] : [])];
}
const bankInfo = (ctx: ModuleContext): Info[] => [{ icon: art('tile_fog'), value: state(ctx).unexplored, label: 'Unexplored hexes' }];

registerClientModule({
  id: 'explorersPirates', cardArt: CARD_ART, actions, tileArt, noDevelopment: true,
  boardLayers: ctx => <EpLayer ctx={ctx}/>, playerInfo, bankInfo,
  cues: [{ field: 'tracks', cue: 'award' }, { field: 'unexplored', cue: 'discover' }, { field: 'lairs', cue: 'steel' }, { field: 'hauls', cue: 'splash' }, { field: 'pirate', cue: 'pirate' },
    { field: 'ships', cue: 'sail' }, { field: 'harbors', cue: 'stone' }, { field: 'supply', cue: 'load' }],
  purchases: [{ command: 'buyShip', label: 'Ship', icon: ctx => art(`ep_ship_falling_${seat(ctx)}`), cost: EP_RULES.cost.ship! }]
});
