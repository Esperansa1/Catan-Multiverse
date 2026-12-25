import { useLayoutEffect, useRef, useState } from 'react';
import { CK_RULES, TRACKS, type CkState, type Track } from '@hex/rules';
import { GAME_ART, PLAYER_PIECE_ASSETS } from './constants';
import type { VisibleGame } from './types';
import { BoardImage, art, seatOf } from './art';

/** City improvements as three ladders in the sea beside the island. Every player's city climbs them, one platform a level. */
export const TRACK_LABEL: Record<Track, string> = { trade: 'Trade', politics: 'Politics', science: 'Science' };
const TRACK_PAINT: Record<Track, { top: string; front: string; edge: string }> = {
  trade: { top: '#ffd766', front: '#d08f12', edge: '#6b4005' }, politics: { top: '#8fc0ff', front: '#2f6fc4', edge: '#143468' }, science: { top: '#8be3a6', front: '#2b8f53', edge: '#0f4527' }
};
/** A platform the viewer has not reached is bare wood. */
const WOOD = { top: '#d9b98c', front: '#96734a', edge: '#4a2c0b', post: '#a86a2b', rung: '#e0a254' } as const;
/** Board units. `first` is the middle of the first ladder past the island's right corner; `ground` its foot below the island's middle. */
const LADDER = {
  first: 1.68, gap: 1.08, ground: 2.95, pitch: 1, width: .98, inset: .09, depth: .3, front: .25, plinth: .46, cap: .84, capWidth: .74,
  rail: .13, rungs: .19, post: .37, metropolis: .74, marker: { few: .42, many: .36, manyFrom: 5, spread: .54, back: .17 }
} as const;
/** Sea the board leaves free on the right for the ladders. */
export const LADDER_ROOM = 2.5;
/** News of a climb, in the open water below the island. `line` is the room for its title, `letter` a letter's width at size 1. */
const BANNER = { width: 7.2, height: 1.7, small: .72, below: 1, title: .46, line: 5.3, letter: .62 } as const;
/** Milliseconds the news of a climb stays up; levels that bring more than a better card draw stay longer. */
const CLIMB_SHOWN = { small: 2200, big: 3400 } as const;

const redDie = (level: number) => `1–${level + CK_RULES.drawRange}`;
const ABILITY: Record<Track, string> = { trade: `Trade commodities ${CK_RULES.tradeRate}:1 with the bank`, politics: 'Knights can be promoted to the top level', science: 'Empty rolls now give a free resource' };
const [CLAIM_LEVEL, SAFE_LEVEL] = CK_RULES.metropolisLevels as readonly [number, number];
function levelHelp(track: Track, level: number) {
  const more = level === CK_RULES.abilityLevel ? ` ${ABILITY[track]}.` : level === CLAIM_LEVEL ? ` The first player here builds the metropolis: +${CK_RULES.metropolisPoints} points.`
    : level === SAFE_LEVEL ? ' The first player here keeps the metropolis for good, or takes it from a player one level below.' : '';
  return `${TRACK_LABEL[track]} level ${level}. Draw a ${TRACK_LABEL[track]} card when its gate is rolled and the red die shows ${redDie(level)}.${more} Click one of your cities to climb.`;
}

type Claim = 'new' | 'taken' | 'safe' | undefined;
interface Climb { count: number; player: string; track: Track; level: number; claim: Claim }
type Standing = { levels: CkState['tracks']; metro: CkState['metro'] };
const levelsKey = (levels: CkState['tracks']) => JSON.stringify(Object.entries(levels).map(([id, l]) => [id, ...TRACKS.map(t => l[t])]));
/** The one improvement between two standings, or nothing when the game was loaded, restarted or rewound. */
export function climbBetween(before: Standing, after: Standing): Omit<Climb, 'count'> | undefined {
  if (Object.keys(before.levels).join() !== Object.keys(after.levels).join()) return undefined;
  const moved = Object.entries(after.levels).flatMap(([player, levels]) => TRACKS.filter(t => levels[t] !== before.levels[player]![t]).map(track => ({ player, track, level: levels[track] })));
  const [step] = moved; if (moved.length !== 1 || !step || step.level !== before.levels[step.player]![step.track] + 1) return undefined;
  const was = before.metro[step.track], now = after.metro[step.track];
  const claim = now?.owner !== step.player ? undefined : !was ? 'new' : was.owner !== step.player ? 'taken' : now.permanent && !was.permanent ? 'safe' : undefined;
  return { ...step, claim };
}
function news({ track, level, claim }: Climb) {
  if (claim === 'new') return `A metropolis rises: +${CK_RULES.metropolisPoints} points`;
  if (claim === 'taken') return `The metropolis changes hands: +${CK_RULES.metropolisPoints} points`;
  if (claim === 'safe') return 'The metropolis can no longer be taken';
  return level === CK_RULES.abilityLevel ? ABILITY[track] : `${TRACK_LABEL[track]} cards now come on red ${redDie(level)}`;
}

function Platform({ width, height, paint }: { width: number; height: number; paint: { top: string; front: string; edge: string } }) {
  const w = width / 2;
  return <g stroke={paint.edge} strokeWidth=".035" strokeLinejoin="round">
    <path d={`M${-w} 0L${-w + LADDER.inset} ${-LADDER.depth}H${w - LADDER.inset}L${w} 0Z`} fill={paint.top}/>
    <path d={`M${-w} 0H${w}V${height}H${-w}Z`} fill={paint.front}/>
  </g>;
}
function Reward({ track, level }: { track: Track; level: number }) {
  if (level === CK_RULES.abilityLevel) return track === 'trade' ? <text x=".31" y=".185" fontSize=".18" textAnchor="middle">{CK_RULES.tradeRate}:1</text>
    : <BoardImage x={.31} y={.12} href={track === 'politics' ? art('knight_level3_grey') : GAME_ART.resourceBack} size={.27}/>;
  if (level === CLAIM_LEVEL) return <text x=".31" y=".18" fontSize=".155" textAnchor="middle">+{CK_RULES.metropolisPoints}★</text>;
  return level === SAFE_LEVEL ? <BoardImage x={.31} y={.12} href={GAME_ART.lock} size={.2}/> : null;
}

export function Ladders({ game, view, viewerId }: { game: VisibleGame; view: Pick<CkState, 'tracks' | 'metro'> & { deckCounts: Record<Track, number> }; viewerId: string }) {
  const { players, board } = game; const key = levelsKey(view.tracks);
  const [climb, setClimb] = useState<Climb | null>(null); const seen = useRef<Standing>({ levels: view.tracks, metro: view.metro }); const count = useRef(0);
  // Keyed on the levels themselves, so other news from the server never cuts a climb short.
  useLayoutEffect(() => {
    const now = { levels: view.tracks, metro: view.metro }; const step = climbBetween(seen.current, now); seen.current = now;
    if (!step) { setClimb(null); return; }
    setClimb({ ...step, count: ++count.current });
    const timer = setTimeout(() => setClimb(null), step.claim || step.level === CK_RULES.abilityLevel ? CLIMB_SHOWN.big : CLIMB_SHOWN.small);
    return () => clearTimeout(timer);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const corners = Object.values(board.vertices); const xs = corners.map(v => v.x), ys = corners.map(v => v.y);
  const right = Math.max(...xs), middle = { x: (Math.min(...xs) + right) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const ground = middle.y + LADDER.ground; const at = (level: number) => -level * LADDER.pitch; const cap = at(CK_RULES.maxLevel) - LADDER.cap;
  const size = players.length >= LADDER.marker.manyFrom ? LADDER.marker.many : LADDER.marker.few;
  // Seats keep their place on every platform, so climbing never shuffles the others. Every second one stands in front, the viewer's among them.
  const inFront = (seat: number) => (seat - Math.max(0, players.findIndex(p => p.id === viewerId))) % 2 === 0;
  const slot = (seat: number) => ({ x: players.length > 1 ? (seat / (players.length - 1) - .5) * LADDER.marker.spread : 0, y: inFront(seat) ? -.02 : -LADDER.marker.back });
  const seats = players.map((player, seat) => ({ player, seat })).sort((a, b) => Number(inFront(a.seat)) - Number(inFront(b.seat)));
  const climber = climb && players.find(p => p.id === climb.player); const title = climb && climber ? `${climber.name}: ${TRACK_LABEL[climb.track]} level ${climb.level}` : '';
  const big = Boolean(climb && (climb.claim || climb.level === CK_RULES.abilityLevel));
  return <g className="ladders" role="group" aria-label="City improvements" pointerEvents="none">
    <g transform={`translate(${right + LADDER.first + LADDER.gap} ${ground + .34})`}>
      <ellipse cy=".16" rx="1.92" ry=".48" fill="#0b4f7c" opacity=".35"/><ellipse cy=".09" rx="1.84" ry=".44" fill="#b98d4c"/><ellipse rx="1.82" ry=".42" fill="#ecd394"/></g>
    {TRACKS.map((track, i) => { const metro = view.metro[track]; const paint = TRACK_PAINT[track];
      return <g key={track} data-ladder={track} transform={`translate(${right + LADDER.first + i * LADDER.gap} ${ground})`}>
        <g stroke={WOOD.edge} strokeWidth=".03" fill={WOOD.post}>
          {[-LADDER.post, LADDER.post].map(x => <rect key={x} x={x - .045} y={cap} width=".09" height={-cap}/>)}
          {Array.from({ length: Math.floor(-at(CK_RULES.maxLevel) / LADDER.rungs) }, (_, n) => <rect key={n} x={-LADDER.rail} y={-(n + 1) * LADDER.rungs} width={LADDER.rail * 2} height=".055" fill={WOOD.rung}/>)}
          {[-LADDER.rail, LADDER.rail].map(x => <rect key={x} x={x - .03} y={at(CK_RULES.maxLevel)} width=".06" height={-at(CK_RULES.maxLevel)}/>)}
        </g>
        <Platform width={LADDER.width} height={LADDER.plinth} paint={paint}/>
        <BoardImage x={-.28} y={.23} href={art(`track_icon_${track}`)} size={.36}/>
        <g data-deck={track}><title>{`${TRACK_LABEL[track]} cards left: ${view.deckCounts[track]}`}</title>
          <BoardImage x={.08} y={.23} href={art(`progress_back_${track}`)} size={.38}/><text x=".34" y=".3" fontSize=".2" textAnchor="middle">{view.deckCounts[track]}</text></g>
        {Array.from({ length: CK_RULES.maxLevel }, (_, n) => { const level = n + 1; const reached = (view.tracks[viewerId]?.[track] ?? 0) >= level;
          return <g key={level} className={reached ? 'ladder-step ladder-reached' : 'ladder-step'} transform={`translate(0 ${at(level)})`} pointerEvents="all"><title>{levelHelp(track, level)}</title>
            <Platform width={LADDER.width} height={LADDER.front} paint={reached ? paint : WOOD}/>
            {climb?.track === track && climb.level === level && <path key={climb.count} className="ladder-flash" d={`M${-LADDER.width / 2} 0L${-LADDER.width / 2 + LADDER.inset} ${-LADDER.depth}H${LADDER.width / 2 - LADDER.inset}L${LADDER.width / 2} 0V${LADDER.front}H${-LADDER.width / 2}Z`}/>}
            <BoardImage x={-.38} y={.125} href={art(`progress_back_${track}`)} size={.21}/><rect x="-.28" y=".035" width=".34" height=".18" rx=".04" fill="#c8192c" stroke="#5d0a14" strokeWidth=".02"/><text x="-.11" y=".18" fontSize=".15" textAnchor="middle">{redDie(level)}</text>
            <Reward track={track} level={level}/></g>; })}
        <g transform={`translate(0 ${cap})`} data-metropolis={metro ? seatOf(players, metro.owner) : 'free'} pointerEvents="all">
          <title>{metro ? `${TRACK_LABEL[track]} metropolis: ${players.find(p => p.id === metro.owner)?.name}${metro.permanent ? ', for good' : ''}` : `The ${TRACK_LABEL[track]} metropolis is still free`}</title>
          <Platform width={LADDER.capWidth} height={.13} paint={metro?.permanent ? { top: '#ffe58a', front: '#e2a621', edge: '#6b4005' } : WOOD}/>
          <g key={metro?.owner} className={climb?.track === track && climb.claim ? 'ladder-prize ladder-prize-won' : 'ladder-prize'}>
            <BoardImage x={0} y={-.38} href={art(`metropolis_${seatOf(players, metro?.owner)}`)} size={LADDER.metropolis} opacity={metro ? 1 : .6}/></g></g>
        {seats.map(({ player, seat }) => { const level = view.tracks[player.id]?.[track] ?? 0; const { x, y } = slot(seat); const moving = climb?.track === track && climb.player === player.id;
          return <g key={player.id} className="climber" style={{ transform: `translate(${x}px, ${at(level) + y}px)` }} role="img" aria-label={`${player.name}: ${TRACK_LABEL[track]} level ${level}`} data-climber={`${track}:${player.id}`} data-level={level}>
            {moving && <path key={climb.count} className="climber-burst" d="M0 -.62L.12 -.3L.44 -.46L.3 -.14L.62 0L.3 .12L.44 .42L.12 .28L0 .6L-.12 .28L-.44 .42L-.3 .12L-.62 0L-.3 -.14L-.44 -.46L-.12 -.3Z" transform="translate(0 -.14)"/>}
            {player.id === viewerId && <><ellipse cy="-.01" rx={size * .52} ry={size * .2} fill="#ffe066" stroke="#6b4005" strokeWidth=".025"/>
              <path className="climber-you" d={`M-.075 ${-size - .1}H.075L0 ${-size}Z`}/></>}
            <g className={moving ? 'climber-hop' : undefined}><BoardImage x={0} y={-size * .36} href={(PLAYER_PIECE_ASSETS[seat] ?? PLAYER_PIECE_ASSETS[0]).city} size={size}/></g>
          </g>; })}
      </g>; })}
    {climb && climber && <g transform={`translate(${middle.x} ${Math.max(...ys) + BANNER.below}) scale(${big ? 1 : BANNER.small})`}><g key={climb.count} className="climb-banner" role="status" data-climb-news>
      <rect x={-BANNER.width / 2} y={-BANNER.height / 2} width={BANNER.width} height={BANNER.height} rx=".18" fill={TRACK_PAINT[climb.track].edge} stroke={TRACK_PAINT[climb.track].top} strokeWidth=".08"/>
      <BoardImage x={-BANNER.width / 2 + .85} y={0} href={climb.claim ? art(`metropolis_${seatOf(players, climb.player)}`) : art(`track_icon_${climb.track}`)} size={1.2}/>
      <text x={-BANNER.width / 2 + 1.65} y="-.1" fontSize={Math.min(BANNER.title, BANNER.line / (title.length * BANNER.letter))}>{title}</text>
      <text x={-BANNER.width / 2 + 1.65} y=".42" fontSize=".255" className="climb-reward">{news(climb)}</text></g></g>}
  </g>;
}
