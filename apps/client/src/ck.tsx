import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { CK_RULES, PROGRESS, TRACKS, progressLabel, type Board, type CkState, type Track } from '@hex/rules';
import { Footprints, Swords, Zap } from 'lucide-react';
import type { ActionSpec, Slot } from './actions';
import { DICE_ASSETS } from './constants';
import { robberArt, skinArt, skinPiece, skinsOf } from './skins';
import { registerClientModule, type ModuleContext } from './modules';
import { BoardImage, Piece, SCALE, StandContext, Standing, art, seatOf } from './art';
import { Stones, TRACK_LABEL } from './stones';

/** Client side of Cities & Knights: the pieces, the barbarian voyage, and what each piece offers when clicked. */
const CARD_ART = { paper: { label: 'Paper', asset: art('card_paper') }, cloth: { label: 'Cloth', asset: art('card_cloth') }, coin: { label: 'Coin', asset: art('card_coin') } };
const trackOfCard = (id: string) => TRACKS.find(t => PROGRESS[t].some(c => c.id === id));
const KNIGHT_TOP_LEVEL = 3;
/** The picture of a player's knight: at the top level an active classic one has taken the shirt off. */
const knightPicture = ({ players }: ModuleContext['game'], owner: string | undefined, level: number, active: boolean) => { const look = skinsOf(players, owner).knight;
  return skinArt('knight', look, seatOf(players, owner), `level${level}${active && level === KNIGHT_TOP_LEVEL && look === 'classic' ? '_active' : ''}` as `level${number}`); };
/** Where pieces stand relative to their corner or hex centre. The merchant takes the free side of the tile, opposite the robber. */
const OFFSET = { knight: -.14, wall: .22, metropolis: -.08, merchant: { x: -.44, y: -.24 } } as const;

const state = (ctx: ModuleContext) => ctx.game.moduleState.citiesKnights as CkState & { progress: string[]; progressCounts: Record<string, number>; deckCounts: Record<Track, number> };
const mine = (ctx: ModuleContext) => ctx.game.pending.some(d => d.player === ctx.viewerId && d.kind.startsWith('ck'));

/** The barbarians' sea lane above the island, in board units measured from the island's top corners. */
const VOYAGE = {
  above: 1.22, dip: .3, startInset: .35, endInset: 1.5, ship: 1.2, tower: { x: -.58, y: -.62 },
  sign: { x: .12, y: -1.42, width: 1.92, height: 1.02 }, banner: { width: 6.4, height: 1.5 }, defenders: { x: .3, y: .16, gap: .46, size: .44 },
  /** Milliseconds: the last stretch to the coast, then the fight before the ship is back at its start. */
  sail: 900, fight: 3200
} as const;
const VOYAGE_HELP = `The ship sails one step each time the event die shows a ship. After ${CK_RULES.barbarianSteps} steps the barbarians attack: their strength is the number of cities, against all active knights together.`;
/** On the 3D table the voyage lies on a board of its own, behind the harbour ships. */
const VOYAGE_PLANK = { above: 1.72, depth: .84, past: 2.15, sign: { x: 1.02, width: 2, height: .8 }, tower: { x: -.35 } } as const;
function voyageLane(board: Board, solid: boolean) {
  const xs = Object.values(board.vertices).map(v => v.x), top = Math.min(...Object.values(board.vertices).map(v => v.y));
  const left = Math.min(...xs), right = Math.max(...xs); const from = left + VOYAGE.startInset, to = right - VOYAGE.endInset;
  const stops = Array.from({ length: CK_RULES.barbarianSteps + 1 }, (_, i) => { const t = i / CK_RULES.barbarianSteps;
    return { x: from + (to - from) * t, y: solid ? top - VOYAGE_PLANK.above : top - VOYAGE.above + VOYAGE.dip * t * t }; });
  return { stops, left, right, top };
}
function Voyage({ ctx }: { ctx: ModuleContext }) {
  const view = state(ctx); const attack = view.lastAttack; const number = attack?.number ?? 0;
  const solid = !!useContext(StandContext), { stops, left, right, top } = voyageLane(ctx.game.board, solid);
  // The rules put the ship back at the start in the same roll that lands it, so the landing is played out here.
  const [fight, setFight] = useState<'sail' | 'clash' | null>(null); const seen = useRef(number);
  useLayoutEffect(() => {
    const landed = number > seen.current; seen.current = number;
    if (!landed) { setFight(null); return; }
    setFight('sail');
    const timers = [setTimeout(() => setFight('clash'), VOYAGE.sail), setTimeout(() => setFight(null), VOYAGE.sail + VOYAGE.fight)];
    return () => timers.forEach(clearTimeout);
  }, [number]);
  const step = fight ? CK_RULES.barbarianSteps : view.ship; const at = stops[step]!;
  const barbarians = fight && attack ? attack.barbarians : ctx.game.players.reduce((n, p) => n + p.cities.length, 0);
  const knights = fight && attack ? attack.knights : Object.values(view.knights).reduce((n, k) => n + (k.active ? k.level : 0), 0);
  const held = knights >= barbarians, defenders = ctx.game.players.filter(p => (view.defender[p.id] ?? 0) > 0);
  const lane = top - VOYAGE_PLANK.above, tower = solid ? { x: right + VOYAGE_PLANK.tower.x, y: lane } : { x: right + VOYAGE.tower.x, y: top + VOYAGE.tower.y };
  const sign = solid ? { x: right + VOYAGE_PLANK.sign.x - VOYAGE.sign.width / 2, y: lane - VOYAGE.sign.height / 2 } : { x: right + VOYAGE.sign.x, y: top + VOYAGE.sign.y };
  const banner = { x: (left + right) / 2, y: top + 2.6 };
  return <g className={`voyage ${fight ? `voyage-${fight}` : ''}`} role="img" data-voyage-step={step}
    aria-label={`Barbarian ship at step ${step} of ${CK_RULES.barbarianSteps}. Barbarians ${barbarians}, knights ${knights}.`}>
    <title>{VOYAGE_HELP}</title>
    {solid && <Standing name="plank" x={(left + right + VOYAGE_PLANK.past) / 2} y={lane} size={right + VOYAGE_PLANK.past - left} depth={VOYAGE_PLANK.depth} paint="#2f7fa8"/>}
    {!solid && <polyline className="voyage-route" points={[...stops, tower].map(p => `${p.x},${p.y + .3}`).join(' ')}/>}
    {stops.slice(0, -1).map((p, i) => <Standing key={i} name="buoy" x={p.x} y={p.y} size={.24} paint={i < step ? '#c93347' : '#e2a650'}><g className={i < step ? 'voyage-buoy voyage-buoy-passed' : 'voyage-buoy'} transform={`translate(${p.x} ${p.y + .3})`}>
      <ellipse className="voyage-buoy-ripple" cy=".05" rx=".2" ry=".085"/><path d="M-.12 -.06V.03A.12 .055 0 0 0 .12 .03V-.06Z"/><ellipse cy="-.06" rx=".12" ry=".055"/></g></Standing>)}
    <Standing name="watchtower" {...tower} size={1.2}><g className="voyage-tower" transform={`translate(${tower.x} ${tower.y})`}>
      <ellipse cy=".34" rx=".62" ry=".24" fill="#0b4f7c" opacity=".35"/><ellipse cy=".28" rx=".56" ry=".21" fill="#b98d4c"/><ellipse cy=".23" rx=".54" ry=".19" fill="#ecd394"/>
      <g stroke="#2b2f3a" strokeWidth=".04" strokeLinejoin="round">
        <path d="M-.24 -.36L0 -.28V.3L-.24 .2Z" fill="#c9ccd3"/><path d="M0 -.28L.24 -.36V.2L0 .3Z" fill="#868c99"/>
        <path d="M-.32 -.4L0 -.3V-.44L-.32 -.55Z" fill="#dfe2e7"/><path d="M0 -.3L.32 -.4V-.55L0 -.44Z" fill="#9aa0ac"/><path d="M-.32 -.55L0 -.66L.32 -.55L0 -.44Z" fill="#6d7380"/>
        <path d="M.06 .27V.05Q.12 -.04 .18 .01V.23Z" fill="#4a2c0b"/><path d="M0 -.55V-1.02" fill="none"/><path d="M.01 -1.02L.36 -.92L.01 -.8Z" fill="#c8192c"/>
      </g>
    </g></Standing>
    {/* Remounted once a landing is over, so the ship appears at the start instead of sailing backwards. */}
    <Standing key={fight ? number - 1 : number} name="barbarian_ship" x={at.x} y={at.y} size={VOYAGE.ship}><g className="voyage-ship" style={{ transform: `translate(${at.x}px, ${at.y}px)` }} data-voyage-ship>
      <g key={`wake${step}`} className="voyage-wake"><ellipse cx="-.1" cy=".42" rx=".62" ry=".13"/><ellipse cx="-.28" cy=".46" rx=".5" ry=".09"/></g>
      {/* A new key each step: the ship rocks again whenever it sails on. */}<g key={`hull${step}`} className="voyage-hull"><BoardImage x={0} y={0} href={art('barbarian_ship')} size={VOYAGE.ship}/></g>
      <path className="voyage-foam" d="M-.5 .42Q-.38 .33 -.26 .42T-.02 .43T.22 .42T.48 .39"/>
    </g></Standing>
    {fight === 'clash' && !solid && <g transform={`translate(${tower.x - .42} ${tower.y - .1})`}><path className="voyage-burst" d="M0 -.6L.14 -.2L.52 -.34L.26 0L.58 .26L.16 .2L0 .6L-.14 .2L-.56 .28L-.26 0L-.54 -.32L-.14 -.2Z"/></g>}
    <Standing name="board" x={right + VOYAGE_PLANK.sign.x} y={lane + .1} size={VOYAGE_PLANK.sign.width} depth={VOYAGE_PLANK.sign.height}
      text={`${held ? '' : '*'}Barbarians\t${barbarians}\n${held ? '*' : ''}Knights\t${knights}`}><g className="voyage-sign" transform={`translate(${sign.x} ${sign.y})`}>
      <path d={`M.3 ${VOYAGE.sign.height}V${VOYAGE.sign.height + .34}M${VOYAGE.sign.width - .3} ${VOYAGE.sign.height}V${VOYAGE.sign.height + .34}`} stroke="#4a2c0b" strokeWidth=".1"/>
      <rect y=".06" width={VOYAGE.sign.width} height={VOYAGE.sign.height} rx=".1" fill="#4a2c0b"/><rect width={VOYAGE.sign.width} height={VOYAGE.sign.height} rx=".1" fill="#804a1b" stroke="#4a2c0b" strokeWidth=".04"/>
      {([['barbarian', 'Barbarians', barbarians, !held], ['knight_level1_grey', 'Knights', knights, held]] as const).map(([name, text, count, ahead], row) => {
        const y = .28 + row * .46;
        return <g key={text}><BoardImage x={.26} y={y} href={art(name)} size={.42}/><text x=".5" y={y + .06} fontSize=".165">{text}</text>
          <text x={VOYAGE.sign.width - .14} y={y + .12} fontSize=".34" textAnchor="end" className={ahead ? 'voyage-ahead' : ''} data-strength={text}>{count}</text></g>; })}
    </g></Standing>
    {/* Points won by beating the barbarians alone, kept under the sign. */}
    {solid && defenders.length > 0 && <Standing name="plank" x={right + VOYAGE.defenders.x + (defenders.length - 1) / 2 * VOYAGE.defenders.gap} y={top + VOYAGE.defenders.y + .08} size={defenders.length * VOYAGE.defenders.gap + .15} depth={.75}/>}
    {defenders.map((p, i) => <g key={p.id} role="img" aria-label={`${p.name}: defender points ${view.defender[p.id]}`}
      transform={`translate(${right + VOYAGE.defenders.x + i * VOYAGE.defenders.gap} ${top + VOYAGE.defenders.y})`}><title>{`${p.name}: ${view.defender[p.id]} points for defending the island`}</title>
      <Standing name="defender" x={right + VOYAGE.defenders.x + i * VOYAGE.defenders.gap} y={top + VOYAGE.defenders.y} size={VOYAGE.defenders.size} seat={seatOf(ctx.game.players, p.id)}><BoardImage x={0} y={0} href={art(`knight_level1_${seatOf(ctx.game.players, p.id)}`)} size={VOYAGE.defenders.size}/></Standing>
      <Standing name="sign" x={right + VOYAGE.defenders.x + i * VOYAGE.defenders.gap} y={top + VOYAGE.defenders.y + .3} size={.17} text={`+${view.defender[p.id]}`}><text className="voyage-points" x="0" y=".32" fontSize=".2" textAnchor="middle">+{view.defender[p.id]}</text></Standing></g>)}
    {fight === 'clash' && <Standing name="board" {...banner} size={VOYAGE.banner.width} depth={VOYAGE.banner.height} paint={held ? '#1f6b43' : '#8f1d2c'}
      text={`${held ? 'The knights held!' : 'The barbarians won!'}\nKnights ${knights} against barbarians ${barbarians}`}><g transform={`translate(${banner.x} ${banner.y})`}><g className="voyage-banner" role="status">
      <rect x={-VOYAGE.banner.width / 2} y={-VOYAGE.banner.height / 2} width={VOYAGE.banner.width} height={VOYAGE.banner.height} rx=".16" fill={held ? '#1f6b43' : '#8f1d2c'} stroke="#f3cc78" strokeWidth=".07"/>
      <text y="-.08" textAnchor="middle" fontSize=".52">{held ? 'The knights held!' : 'The barbarians won!'}</text>
      <text y=".45" textAnchor="middle" fontSize=".32">{`Knights ${knights} against barbarians ${barbarians}`}</text></g></g></Standing>}
  </g>;
}

function CkLayer({ ctx }: { ctx: ModuleContext }) {
  const { game } = ctx; const view = state(ctx);
  return <g className="ck-layer">
    {view.walls.map(v => { const c = game.board.vertices[v]; return c && <Piece key={`w${v}`} x={c.x} y={c.y + OFFSET.wall} name="wall" size={SCALE.wall}
      seat={seatOf(game.players, game.players.find(p => p.cities.includes(v))?.id)}/>; })}
    {TRACKS.map(t => { const m = view.metro[t]; const c = m && game.board.vertices[m.city];
      return c && <Piece key={`m${t}`} x={c.x} y={c.y + OFFSET.metropolis} name="metropolis" size={SCALE.metropolis} seat={seatOf(game.players, m.owner)}/>; })}
    {Object.entries(view.knights).map(([v, k]) => { const c = game.board.vertices[v], seat = seatOf(game.players, k.owner); if (!c) return null;
      const at = { x: c.x, y: c.y + OFFSET.knight, size: SCALE.knight, opacity: k.active ? 1 : .55 }; return <g key={`k${v}`} data-knight={v} data-owner-id={k.owner}>
      <Standing {...at} name={skinPiece('knight', skinsOf(game.players, k.owner).knight, `knight_level${k.level}`)} seat={seat}><g key={k.level} className="board-arrival"><BoardImage {...at} href={knightPicture(game, k.owner, k.level, k.active)}/></g></Standing></g>; })}
    {view.merchant && game.board.hexes[view.merchant.hex] && <Piece x={game.board.hexes[view.merchant.hex]!.x + OFFSET.merchant.x} y={game.board.hexes[view.merchant.hex]!.y + OFFSET.merchant.y}
      name="merchant" size={SCALE.merchant} seat={seatOf(game.players, view.merchant.owner)}/>}
    <Stones game={game} view={view} viewerId={ctx.viewerId}/>
    <Voyage ctx={ctx}/>
  </g>;
}

const knightArt = (ctx: ModuleContext, level: number, active = false) => knightPicture(ctx.game, ctx.viewerId, level, active);
/** What a knight at a corner, a city, and a card in hand offer. The same entries serve the legal and the greyed-out options. */
const option = {
  activate: (at: string): Slot => ({ at, label: 'Activate', icon: <Zap/>, cost: CK_RULES.activateCost, chosen: { vertex: at } }),
  promote: (ctx: ModuleContext, at: string): Slot => ({ at, label: 'Promote', icon: knightArt(ctx, Math.min(KNIGHT_TOP_LEVEL, (state(ctx).knights[at]?.level ?? 1) + 1), state(ctx).knights[at]?.active),
    ...(state(ctx).turn.freePromotes > 0 ? { note: 'Free' } : { cost: CK_RULES.promoteCost }), chosen: { vertex: at } }),
  move: (at: string): Slot => ({ at, label: 'Move', icon: <Footprints/>, chosen: { from: at } }),
  displace: (at: string): Slot => ({ at, label: 'Displace a knight', icon: <Swords/>, chosen: { from: at } }),
  chase: (ctx: ModuleContext, at: string): Slot => ({ at, label: 'Chase the robber', icon: robberArt(ctx.game), chosen: { from: at } }),
  wall: (ctx: ModuleContext, at: string): Slot => ({ at, label: 'City wall', icon: art(`wall_${seatOf(ctx.game.players, ctx.viewerId)}`), cost: CK_RULES.wallCost, chosen: { city: at } }),
  improve: (ctx: ModuleContext, at: string, track: Track): Slot => {
    const level = state(ctx).tracks[ctx.viewerId]?.[track] ?? 0; const need = level + 1 - (state(ctx).turn.crane ? 1 : 0);
    return { at, label: level < CK_RULES.maxLevel ? `${TRACK_LABEL[track]} level ${level + 1}` : TRACK_LABEL[track], icon: art(`track_icon_${track}`),
      ...(level < CK_RULES.maxLevel && need > 0 ? { cost: { [CK_RULES.trackCommodity[track]]: need } } : {}), chosen: { track } };
  }
} as const;
const ownCities = (ctx: ModuleContext) => ctx.game.players.find(p => p.id === ctx.viewerId)?.cities ?? [];

const actions: ActionSpec = {
  titles: {
    recruitKnight: 'Recruit a knight', activateKnight: 'Activate the knight', promoteKnight: 'Promote the knight', moveKnight: 'Move the knight', displaceKnight: 'Displace a knight',
    chaseRobber: 'Chase the robber', buildWall: 'Build a city wall', improve: 'Choose a city for the metropolis', playProgress: 'Play the card', discardProgress: 'Discard a progress card',
    relocate: 'Move your displaced knight', drawDeck: 'Choose a progress card', giveCards: 'Choose the cards you give', removeKnight: 'Remove one of your knights', placeKnight: 'Place a knight',
    harborReply: 'Give a commodity', takeCards: 'Choose the cards you take', stealProgress: 'Take one of their progress cards', freeResource: 'Take a free resource'
  },
  asks: mine,
  hint: (_ctx, command) => command === 'drawDeck' ? 'Your knights were among the strongest defenders. Pick a deck and take its top card.'
    : command === 'freeResource' ? 'The dice gave you nothing, so your science lets you pick one.' : undefined,
  slots: (ctx, command, payload) => {
    const v = (payload.vertex ?? payload.from ?? payload.city) as string;
    switch (command) {
      case 'recruitKnight': return [{ at: v, label: 'Knight', icon: knightArt(ctx, 1), cost: CK_RULES.knightCost, chosen: payload, quiet: true }];
      case 'activateKnight': return [option.activate(v)];
      case 'promoteKnight': return [option.promote(ctx, v)];
      case 'moveKnight': return [option.move(v)];
      case 'displaceKnight': return [option.displace(v)];
      case 'chaseRobber': return [option.chase(ctx, v)];
      case 'buildWall': return [option.wall(ctx, v)];
      // A level that brings a metropolis names its city; any other level is the same from every city.
      case 'improve': return (payload.city ? [payload.city as string] : ownCities(ctx)).map(at => ({ ...option.improve(ctx, at, payload.track as Track), chosen: payload }));
      case 'playProgress': return [{ at: `card:${payload.card}`, label: 'Play', icon: art(`progress_${trackOfCard(payload.card as string)}`), chosen: { card: payload.card } }];
      case 'discardProgress': return [{ at: `card:${payload.card}`, label: 'Discard', icon: art(`progress_back_${trackOfCard(payload.card as string)}`), chosen: payload }];
      default: return [];
    }
  },
  idle: ctx => {
    const view = state(ctx); const tracks = view.tracks[ctx.viewerId]; const walls = ownCities(ctx).filter(c => view.walls.includes(c)).length;
    const knights = Object.entries(view.knights).filter(([, k]) => k.owner === ctx.viewerId).flatMap(([at, k]) => {
      const rest = !k.active ? 'Activate it first' : view.turn.activated.includes(at) ? 'Ready next turn' : undefined;
      const promote = k.level >= KNIGHT_TOP_LEVEL ? 'Top level' : view.turn.promoted.includes(at) ? 'Once a turn'
        : k.level + 1 === KNIGHT_TOP_LEVEL && (tracks?.politics ?? 0) < CK_RULES.abilityLevel ? `Needs Politics ${CK_RULES.abilityLevel}`
          : Object.values(view.knights).filter(o => o.owner === ctx.viewerId && o.level === k.level + 1).length >= CK_RULES.knightsPerLevel ? `Only ${CK_RULES.knightsPerLevel} per level` : undefined;
      return [{ ...option.activate(at), command: 'activateKnight', ...(k.active ? { note: 'Already active' } : {}) }, { ...option.promote(ctx, at), command: 'promoteKnight', ...(promote ? { note: promote } : {}) },
        { ...option.move(at), command: 'moveKnight', note: rest ?? 'No free corner' }, { ...option.displace(at), command: 'displaceKnight', note: rest ?? 'No weaker knight near' },
        { ...option.chase(ctx, at), command: 'chaseRobber', note: rest ?? 'Robber not next to it' }];
    });
    return [...knights, ...ownCities(ctx).flatMap(at => [
      { ...option.wall(ctx, at), command: 'buildWall', ...(view.walls.includes(at) ? { note: 'Already walled' } : walls >= CK_RULES.wallsMax ? { note: `${CK_RULES.wallsMax} walls at most` } : {}) },
      ...TRACKS.map(track => ({ ...option.improve(ctx, at, track), command: 'improve', ...((tracks?.[track] ?? 0) >= CK_RULES.maxLevel ? { note: 'Complete' } : {}) }))])];
  },
  face: (ctx, key, value) => {
    if (key === 'deck') return { label: TRACK_LABEL[value as Track], images: [art(`progress_back_${value as Track}`)], note: `${state(ctx).deckCounts[value as Track]} left` };
    if (key === 'card' && trackOfCard(value as string)) return { label: progressLabel(value as string), images: [art(`progress_${trackOfCard(value as string)}`)], named: true };
    if (key === 'red' || key === 'yellow') return { label: `${key === 'red' ? 'Red' : 'Yellow'} die ${value}`, images: [DICE_ASSETS[value as number]!] };
    if (key === 'level') return { label: `Level ${value}`, images: [knightArt(ctx, value as number)] };
    if (key === 'track') return { label: TRACK_LABEL[value as Track], images: [art(`track_icon_${value as Track}`)] };
    if (value === true) return { label: key === 'remove' ? 'Remove it' : key === 'skip' ? 'Do not place it' : 'Give the resource back' };
    return undefined;
  }
};

registerClientModule({
  id: 'citiesKnights', cardArt: CARD_ART, actions, noDevelopment: true,
  boardLayers: ctx => <CkLayer ctx={ctx}/>,
  cues: [{ field: 'lastAttack', cue: 'drums' }, { field: 'metro', cue: 'award' }, { field: 'tracks', cue: 'learn' }, { field: 'ship', cue: 'drum' }, { field: 'walls', cue: 'stone' },
    { field: 'knights', cue: 'steel' }, { field: 'merchant', cue: 'coin' }, { field: 'progressCounts', cue: 'card' }],
  playerInfo: (ctx, id) => [{ icon: art('progress_back_politics'), value: state(ctx).progressCounts[id] ?? 0, label: 'Progress cards' }],
  hand: ctx => state(ctx).progress.map(id => ({ at: `card:${id}`, label: progressLabel(id), asset: art(`progress_${trackOfCard(id)}`), named: true })),
  purchases: [{ command: 'recruitKnight', label: 'Knight', icon: ctx => knightArt(ctx, 1), cost: CK_RULES.knightCost }]
});
