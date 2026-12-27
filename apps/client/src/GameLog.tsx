import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { paintOf } from './art';
import { cardAsset, cardLabel } from './constants';
import type { VisibleGame } from './types';

type Entry = VisibleGame['log'][number];
/** `width` and `height` are the room the open log takes with most lines; a long one may reach `maxWidth`, as in game-log.css. `news` flags of `flag` pixels fly while it is closed. */
const LOG = { shown: 60, keyStep: 24, width: 240, maxWidth: 300, height: 210, news: 3, newsMs: 5000, flag: 30 } as const;
/** A phone, upright or on its side, has room for one flag. */
const newsRoom = () => matchMedia('(max-width: 620px), (max-height: 640px)').matches ? 1 : LOG.news;
/** What the log should not cover, and how bad it is: the board's art, then what must stay in reach. */
const COVERED = { '.islet, .islet-bank, .bubble, .board > image, .board > polygon, [data-harbor], .voyage, .stones': 1,
  '.hud-menu, .chat-box, .board-zoom button, .dice-display, .turn-prompt, .phase-popover, .offer-bubble, .offer-reply, [role="dialog"]': 5 } as const;
/** In pixels. `far` is how many covered square pixels one pixel away from the log's button weighs. */
const SPOT = { step: 8, gap: 8, far: 8 } as const;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where a box covers the least of the table as it is on screen now; near the log's button where that makes no difference. */
function clearSpot(table: HTMLElement, height: number, wanted: number = LOG.width) {
  const box = (element: Element) => element.getBoundingClientRect();
  const home = box(table), stage = box(table.querySelector('.board-stage')!), button = box(table.querySelector('[aria-controls="game-log"]')!);
  const things = Object.entries(COVERED).flatMap(([selector, weight]) => [...table.querySelectorAll(selector)].map(element => ({ weight, ...box(element).toJSON() as DOMRect })));
  const width = Math.min(wanted, stage.width - 2 * SPOT.gap), widest = Math.min(LOG.maxWidth, stage.width - 2 * SPOT.gap);
  const columns: number[] = []; for (let x = stage.left + SPOT.gap; x + widest <= stage.right; x += SPOT.step) columns.push(x);
  // Thousands of places are tried on every move: how wide each thing is covered is worked out once per column, and a place is given up as soon as it is worse.
  const covers = things.map(({ left, right, top, bottom, weight }) => ({ top, bottom, weight, widths: columns.map(x => Math.max(0, Math.min(right, x + width) - Math.max(left, x))) }));
  let best = { x: 0, y: 0, cost: Infinity };
  for (let y = stage.top + SPOT.gap; y <= Math.max(stage.bottom - height, stage.top + SPOT.gap); y += SPOT.step) {
    const row = covers.map(({ top, bottom, weight, widths }) => ({ widths, high: weight * (Math.min(bottom, y + height) - Math.max(top, y)) })).filter(({ high }) => high > 0);
    columns.forEach((x, i) => {
      let cost = SPOT.far * Math.hypot(x - button.right, y - button.top);
      for (let at = 0; at < row.length && cost < best.cost; at++) cost += row[at]!.widths[i]! * row[at]!.high;
      if (cost < best.cost) best = { x: x - home.left, y: y - home.top, cost };
    });
  }
  return { x: Math.round(best.x), y: Math.round(best.y) };
}

/** Splits a log line at the players' names and its card counts ("2 grain"). */
function partsOf(game: VisibleGame, text: string) {
  const names = game.players.filter(player => player.name).map(player => escapeRegExp(player.name)).sort((a, b) => b.length - a.length);
  const cards = game.cardTypes.map(card => escapeRegExp(card.id));
  return text.split(new RegExp(`(${[...names, `\\d+ (?:${cards.join('|')})\\b`].join('|')})`));
}
/** A log line with player names in their colour and card counts drawn as card icons. */
function LogText({ game, parts }: { game: VisibleGame; parts: string[] }) {
  const isCards = (part = '') => /^\d+ /.test(part) && game.cardTypes.some(type => type.id === part.split(' ')[1]);
  return <>{parts.map((part, index) => {
    if (part === ', ' && isCards(parts[index - 1]) && isCards(parts[index + 1])) return ' ';
    const player = game.players.find(entry => entry.name === part);
    if (player) return <b key={index} className="log-name" style={{ '--player-color': paintOf(game.players, player.id) } as CSSProperties}>{part}</b>;
    const [count, card = ''] = part.split(' ');
    if (isCards(part)) return <span key={index} className="log-cards"
      aria-label={part} title={`${count} ${cardLabel(card)}`}>{Array.from({ length: Math.min(Number(count), 10) }, (_, i) =>
        <img key={i} src={cardAsset(card)} alt=""/>)}</span>;
    return part;
  })}</>;
}

/** One flag per event in its player's colour, newest on top. */
const Flags = ({ game, entries }: { game: VisibleGame; entries: readonly Entry[] }) => <>{[...entries].reverse().map(entry => {
  const parts = partsOf(game, entry.text); const actor = parts.map(part => game.players.find(player => player.name === part)).find(Boolean); // the first one named
  return <li key={entry.id} data-log-id={entry.id} className={`${entry.to ? 'log-private' : ''} ${/ rolled \d/.test(entry.text) ? 'log-roll' : /'s turn\.$/.test(entry.text) ? 'log-turn' : ''}`}
    style={{ '--player-color': actor ? paintOf(game.players, actor.id) : 'var(--brass)' } as CSSProperties}><LogText game={game} parts={parts}/></li>; })}</>;

/** The newest events while the log is closed: a few flags that leave by themselves. The table's status line speaks the public ones. */
function LogNews({ game, open, writing }: { game: VisibleGame; open: boolean; writing: boolean }) {
  const element = useRef<HTMLOListElement>(null);
  const [news, setNews] = useState<Entry[]>([]);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const last = game.log.at(-1)?.id ?? 0;
  const seen = useRef(last);
  useEffect(() => {
    const replaced = last < seen.current; // another game's log starts again at a lower id
    const fresh = open || replaced ? [] : game.log.filter(entry => entry.id > seen.current);
    seen.current = last;
    if (open || replaced) setNews([]);
    if (!fresh.length) return;
    // More than fit: the oldest goes at once, but what only this player is told stays longest.
    setNews(shown => { const all = [...shown, ...fresh]; while (all.length > newsRoom()) all.splice(Math.max(0, all.findIndex(entry => !entry.to)), 1); return all; });
    window.setTimeout(() => setNews(shown => shown.filter(entry => !fresh.includes(entry))), LOG.newsMs); // not cancelled by the next event
  }, [last, open]);
  // Again with each event: it may be a long line, or bring a prompt to that spot. The chat box may open there too.
  useLayoutEffect(() => {
    const line = element.current; if (!line) return;
    setAt(clearSpot(line.parentElement!, LOG.flag * newsRoom(), Math.max(LOG.width, ...[...line.children].map(flag => (flag as HTMLElement).offsetWidth))));
  }, [news, writing]);
  return news.length > 0 && <ol ref={element} className="log-news" aria-hidden style={{ left: at.x, top: at.y }}><Flags game={game} entries={news}/></ol>;
}

/** The game log as a signal line of flags. Hold it to move it. `quiet` leaves the news to the sign on the 3D table. */
export function GameLog({ game, roomId, open, writing, quiet }: { game: VisibleGame; roomId: string; open: boolean; writing: boolean; quiet: boolean }) {
  const element = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moveTo = (x: number, y: number) => {
    const line = element.current!, table = line.parentElement!;
    const next = { x: Math.max(0, Math.min(x, table.clientWidth - line.offsetWidth)), y: Math.max(0, Math.min(y, table.clientHeight - line.offsetHeight)) };
    setAt(was => was?.x === next.x && was.y === next.y ? was : next);
  };
  // A smaller window must not leave the line out of reach.
  useLayoutEffect(() => {
    if (!at || !open) return;
    const keepInside = () => moveTo(at.x, at.y);
    keepInside(); // the window may have shrunk, or the line grown, since it was last placed
    window.addEventListener('resize', keepInside);
    return () => window.removeEventListener('resize', keepInside);
  }, [at, open]);
  // Until the player moves it, it opens where it covers the least; after the effect above, which would put it back.
  useLayoutEffect(() => { if (open && !moved.current) setAt(clearSpot(element.current!.parentElement!, LOG.height)); }, [open]);
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    // A finger on the flags scrolls them, and so does the mouse on the scrollbar.
    const onScrollbar = target.classList.contains('scroll') && event.nativeEvent.offsetX >= target.clientWidth;
    if (event.button !== 0 || (event.pointerType === 'touch' && !target.closest('.log-handle')) || onScrollbar) return;
    drag.current = { x: event.clientX, y: event.clientY, left: element.current!.offsetLeft, top: element.current!.offsetTop };
    event.currentTarget.setPointerCapture(event.pointerId); // a quick flick leaves the log before its first move
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held) return;
    moved.current = true;
    moveTo(held.left + event.clientX - held.x, held.top + event.clientY - held.y);
  };
  const letGo = () => { drag.current = null; };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = ARROWS[event.key]; if (!step) return;
    event.preventDefault(); event.stopPropagation();
    moved.current = true;
    moveTo(element.current!.offsetLeft + step[0] * LOG.keyStep, element.current!.offsetTop + step[1] * LOG.keyStep);
  };
  return <>{!quiet && <LogNews game={game} open={open} writing={writing}/>}<section ref={element} id="game-log" className="game-log" aria-label="Game log" hidden={!open} style={at ? { left: at.x, top: at.y } : undefined}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={letGo} onPointerCancel={letGo}>
    <button className="log-handle" aria-label="Move the game log" title="Hold and drag to move. Arrow keys work too." onKeyDown={onKeyDown}><GripVertical/>Game log</button>
    <ol className="log-entries scroll" aria-label="Events, newest first"><Flags game={game} entries={game.log.slice(-LOG.shown)}/>
      <li className="log-room">Room {roomId}</li></ol>
  </section></>;
}
