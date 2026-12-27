import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { CK_RULES, TRACKS, type CkState, type Track } from '@hex/rules';
import type { VisibleGame } from './types';
import { BoardImage, SEAT_PAINT, StandContext, Standing, art, seatOf } from './art';

/** City improvements as three rows of stepping stones beside the island: one stone a level, one marker a player. */
export const TRACK_LABEL: Record<Track, string> = { trade: 'Trade', politics: 'Politics', science: 'Science' };
const TRACK_PAINT: Record<Track, { stone: string; dark: string }> = {
  trade: { stone: '#e8ae2c', dark: '#6b4005' }, politics: { stone: '#4a8be0', dark: '#143468' }, science: { stone: '#3fae6a', dark: '#0f4527' }
};
/** Board units. `x` is the middle of the first icon past the island's right corner, `y` the first row below the island's middle. */
const STONES = { x: -.08, y: 1.3, row: .7, first: .46, pitch: .39, rise: .035, rx: .18, ry: .135, icon: .36 } as const;
/** On the 3D table the rows lie on a board of their own, clear of the harbour ships. */
const PLANK = { x: .22, y: .45, width: 2.6, depth: 2.2 } as const;
const UNREACHED = '#a99f8c';
/** Markers stand in two lines on a stone, so everyone keeps one place on it. */
const MARKER = { few: { columns: 2, r: .066, dx: .16, dy: .15 }, many: { columns: 3, r: .054, dx: .118, dy: .135 }, manyFrom: 5 } as const;
/** News of a level that changes the game, in the open water below the island. `line` is the room for its title, `letter` a letter's width at size 1. */
const BANNER = { width: 7.2, height: 1.7, below: 1, title: .46, line: 5.3, letter: .62 } as const;
/** Milliseconds a climb stays lit: a plain step, or one with news. */
const CLIMB_SHOWN = { step: 1600, news: 3400 } as const;

const ABILITY: Record<Track, string> = { trade: `Trade commodities ${CK_RULES.tradeRate}:1 with the bank`, politics: 'Knights can be promoted to the top level', science: 'Empty rolls now give a free resource' };
const [CLAIM_LEVEL, SAFE_LEVEL] = CK_RULES.metropolisLevels as readonly [number, number];
function levelHelp(track: Track, level: number) {
  const more = level === CK_RULES.abilityLevel ? ` ${ABILITY[track]}.` : level === CLAIM_LEVEL ? ` The first player here builds the metropolis: +${CK_RULES.metropolisPoints} points.`
    : level === SAFE_LEVEL ? ' The first player here keeps the metropolis for good, or takes it from a player one level below.' : '';
  return `${TRACK_LABEL[track]} level ${level}. Draw a ${TRACK_LABEL[track]} card when its gate is rolled and the red die shows 1–${level + CK_RULES.drawRange}.${more} Click one of your cities to improve.`;
}

type Claim = 'new' | 'taken' | 'safe' | undefined;
interface Climb { count: number; player: string; track: Track; level: number; claim: Claim }
type Levels = { levels: CkState['tracks']; metro: CkState['metro'] };
const levelsKey = (levels: CkState['tracks']) => JSON.stringify(Object.entries(levels).map(([id, l]) => [id, ...TRACKS.map(t => l[t])]));
/** The one improvement between two standings, or nothing when the game was loaded, restarted or rewound. */
export function climbBetween(before: Levels, after: Levels): Omit<Climb, 'count'> | undefined {
  if (Object.keys(before.levels).join() !== Object.keys(after.levels).join()) return undefined;
  const moved = Object.entries(after.levels).flatMap(([player, levels]) => TRACKS.filter(t => levels[t] !== before.levels[player]![t]).map(track => ({ player, track, level: levels[track] })));
  const [step] = moved; if (moved.length !== 1 || !step || step.level !== before.levels[step.player]![step.track] + 1) return undefined;
  const was = before.metro[step.track], now = after.metro[step.track];
  const claim = now?.owner !== step.player ? undefined : !was ? 'new' : was.owner !== step.player ? 'taken' : now.permanent && !was.permanent ? 'safe' : undefined;
  return { ...step, claim };
}
/** Only a new ability or a change of metropolis is worth a banner. */
function news({ track, level, claim }: Climb) {
  if (claim === 'new') return `A metropolis rises: +${CK_RULES.metropolisPoints} points`;
  if (claim === 'taken') return `The metropolis changes hands: +${CK_RULES.metropolisPoints} points`;
  if (claim === 'safe') return 'The metropolis can no longer be taken';
  return level === CK_RULES.abilityLevel ? ABILITY[track] : undefined;
}

export function Stones({ game, view, viewerId }: { game: VisibleGame; view: Pick<CkState, 'tracks' | 'metro'> & { deckCounts: Record<Track, number> }; viewerId: string }) {
  const { players, board } = game, solid = !!useContext(StandContext); const key = levelsKey(view.tracks);
  const [climb, setClimb] = useState<Climb | null>(null); const seen = useRef<Levels>({ levels: view.tracks, metro: view.metro }); const count = useRef(0);
  // Keyed on the levels themselves, so other news from the server never cuts a climb short.
  useLayoutEffect(() => {
    const now = { levels: view.tracks, metro: view.metro }; const step = climbBetween(seen.current, now); seen.current = now;
    if (!step) { setClimb(null); return; }
    const next = { ...step, count: ++count.current }; setClimb(next);
    const timer = setTimeout(() => setClimb(null), news(next) ? CLIMB_SHOWN.news : CLIMB_SHOWN.step);
    return () => clearTimeout(timer);
  }, [key]);

  const corners = Object.values(board.vertices); const xs = corners.map(v => v.x), ys = corners.map(v => v.y);
  const right = Math.max(...xs), bottom = Math.max(...ys), middle = { x: (Math.min(...xs) + right) / 2, y: (Math.min(...ys) + bottom) / 2 };
  const marker = players.length >= MARKER.manyFrom ? MARKER.many : MARKER.few;
  const start = { x: right + STONES.x + (solid ? PLANK.x : 0), y: middle.y + STONES.y + (solid ? PLANK.y : 0) };
  const stone = (level: number) => ({ x: STONES.first + (level - 1) * STONES.pitch, y: -(level - 1) * STONES.rise });
  // Before the first stone a marker waits, unseen, on the row's icon.
  const place = (seat: number, level: number) => { const at = level ? stone(level) : { x: 0, y: 0 };
    return { x: at.x + (seat % marker.columns - (marker.columns - 1) / 2) * marker.dx, y: at.y + (Math.floor(seat / marker.columns) - .5) * marker.dy }; };
  const text = climb && news(climb); const title = climb ? `${players.find(p => p.id === climb.player)?.name}: ${TRACK_LABEL[climb.track]} level ${climb.level}` : '';
  return <g className="stones" role="group" aria-label="City improvements">
    {solid && <Standing name="plank" x={start.x + STONES.first + 1.5 * STONES.pitch} y={start.y + STONES.row} size={PLANK.width} depth={PLANK.depth}/>}
    {TRACKS.map((track, row) => { const top = start.y + row * STONES.row; const metro = view.metro[track]; const mine = view.tracks[viewerId]?.[track] ?? 0;
      return <g key={track} data-track={track} transform={`translate(${start.x} ${top})`}>
        <g><title>{`${TRACK_LABEL[track]}. Cards left: ${view.deckCounts[track]}. Metropolis: ${metro ? players.find(p => p.id === metro.owner)?.name : 'still free'}.`}</title>
          <circle r={STONES.icon / 2} fill="transparent"/><Standing name="counter" x={start.x} y={top} size={STONES.icon * 1.15} picture={art(`track_icon_${track}`)}><BoardImage x={0} y={0} href={art(`track_icon_${track}`)} size={STONES.icon}/></Standing></g>
        {Array.from({ length: CK_RULES.maxLevel }, (_, i) => { const level = i + 1; const { x, y } = stone(level);
          return <g key={level} className={level <= mine ? 'stone stone-reached' : 'stone'} transform={`translate(${x} ${y})`}><title>{levelHelp(track, level)}</title>
            <Standing name="stone" x={start.x + x} y={top + y} size={STONES.rx} paint={level <= mine ? TRACK_PAINT[track].stone : UNREACHED}><ellipse cy=".05" rx={STONES.rx} ry={STONES.ry} className="stone-side"/><ellipse rx={STONES.rx} ry={STONES.ry} className="stone-top" style={level <= mine ? { fill: TRACK_PAINT[track].stone } : undefined}/></Standing>
            {climb?.track === track && climb.level === level && <ellipse key={climb.count} className="stone-glow" rx={STONES.rx} ry={STONES.ry}/>}</g>; })}
        {/* The viewer's marker is drawn last, so no other hides it. */}
        {players.map((player, seat) => ({ player, seat })).sort((a, b) => Number(a.player.id === viewerId) - Number(b.player.id === viewerId)).map(({ player, seat }) => {
          const level = view.tracks[player.id]?.[track] ?? 0; const { x, y } = place(seat, level);
          const drawn = <circle r={marker.r} className={player.id === viewerId ? 'climber climber-you' : 'climber'} fill={SEAT_PAINT[seat]} style={{ transform: `translate(${x}px, ${y}px)`, opacity: level ? 1 : 0 }}
            role="img" aria-label={`${player.name}: ${TRACK_LABEL[track]} level ${level}`} data-climber={`${track}:${player.id}`} data-level={level}/>;
          return <Standing key={player.id} name="climber" x={start.x + x} y={top + y} size={marker.r} seat={seatOf(players, player.id)} opacity={level ? undefined : 0}>{drawn}</Standing>; })}
      </g>; })}
    {climb && text && <Standing name="board" x={middle.x} y={bottom + BANNER.below} size={BANNER.width} depth={BANNER.height} paint={TRACK_PAINT[climb.track].dark} text={`${title}\n${text}`}><g transform={`translate(${middle.x} ${bottom + BANNER.below})`} pointerEvents="none"><g key={climb.count} className="climb-banner" role="status" data-climb-news>
      <rect x={-BANNER.width / 2} y={-BANNER.height / 2} width={BANNER.width} height={BANNER.height} rx=".18" fill={TRACK_PAINT[climb.track].dark} stroke={TRACK_PAINT[climb.track].stone} strokeWidth=".08"/>
      <BoardImage x={-BANNER.width / 2 + .85} y={0} href={climb.claim ? art(`metropolis_${seatOf(players, climb.player)}`) : art(`track_icon_${climb.track}`)} size={1.2}/>
      <text x={-BANNER.width / 2 + 1.65} y="-.1" fontSize={Math.min(BANNER.title, BANNER.line / (title.length * BANNER.letter))}>{title}</text>
      <text x={-BANNER.width / 2 + 1.65} y=".42" fontSize=".255" className="climb-reward">{text}</text></g></g></Standing>}
  </g>;
}
