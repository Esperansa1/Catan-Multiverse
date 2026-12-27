import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COPY, GAME_ART, cardAsset } from './constants';
import { clockText, COUNTDOWN_WARNINGS, useSecondsLeft } from './Countdown';
import { withShortcut, type HeldCard, type HeldCards } from './Dock';
import { CARD, cardBlock, layOut, signBlock, trayBlock } from './handLayout';
import { TableSpot, useTable3D } from './table3d';
import { AREA, seatingOf } from './tabletopSeating';
import type { FlyingCard, VisibleGame } from './types';
import { FLIGHT } from './useRoom';

/** Pixels: where the page is small, cards grow to at least this width as far as they have room, and their numbers to this height. */
const READABLE = { card: 40, badge: 17 } as const;
/** In board units: a number on a card, and at most this much of it. */
const BADGE = { least: .25, most: .5 } as const;
/** How far cards may grow beyond their size, what is kept free beside the command buttons, and the least height a prompt gets under the hand, in pixels. */
const ROOM = { grow: 1.5, gap: 12, prompt: 130 } as const;
/** On a sign smaller than this many pixels a board unit only the turn can be read. */
const NOTE_UNIT = 55;

interface Props {
  game: VisibleGame; upright: boolean; held?: HeldCards; flights: FlyingCard[];
  turn: { text: string; mine: boolean }; freeRoads?: string; pairedTurn?: string;
  deadline?: number; clockOffset: number; mayRoll: boolean; roll?: () => void;
}

/** On the 3D table: the viewer's cards, the cards in the air, the dice, and the sign that says whose turn it is. */
export function TableHand({ game, upright, held, flights, turn, freeRoads, pairedTurn, deadline, clockOffset, mayRoll, roll }: Props) {
  const table = useTable3D()!, element = useRef<HTMLDivElement>(null);
  const seating = useMemo(() => seatingOf(game.board, game.players.length, upright), [game.board, game.players.length, upright]);
  // The first view decides how large things are, and how much of the hand's area the command buttons leave free.
  const [view, setView] = useState<{ unit: number; room: number }>({ unit: 100, room: AREA.hand.width });
  useLayoutEffect(() => {
    const stage = element.current!.closest<HTMLElement>('.tabletop')!, screen = stage.closest<HTMLElement>('.game-screen')!, commands = screen.querySelector('.dock-actions');
    const measure = () => {
      const { width, height, left, top } = stage.getBoundingClientRect(); if (!width) return;
      const hand = table.firstView(seating, { width, height }, { ...seating.hand, ...AREA.hand, bottom: cardBlock(seating.hand, 0, 1).bottom, height: cardBlock(seating.hand, 0, 1).height });
      const unit = (hand.right - hand.left) / AREA.hand.width, buttons = commands?.getBoundingClientRect();
      const free = buttons && buttons.top - top < hand.bottom ? (buttons.left - left - ROOM.gap - hand.left) / unit : AREA.hand.width;
      setView(was => { const next = { unit, room: Math.max(AREA.hand.width / 3, Math.min(AREA.hand.width, free)) }; return was.unit === next.unit && was.room === next.room ? was : next; });
      // Prompts stay above the hand, or below it on a page with room there.
      const under = screen.querySelector('.board-stage')!.getBoundingClientRect().bottom - top;
      screen.style.setProperty('--over-hand', `${under - hand.bottom > ROOM.prompt ? 0 : Math.max(0, Math.round(under - hand.top))}px`);
    };
    const observer = new ResizeObserver(measure); observer.observe(stage); if (commands) observer.observe(commands);
    return () => { observer.disconnect(); screen.style.removeProperty('--over-hand'); };
  }, [table, seating]);

  const singles = held ? [...held.developments, ...held.extras] : [], all = held ? [...held.resources, ...singles] : [];
  const layout = layOut(held?.resources.length ?? 0, singles.length, singles.some(card => card.named), view.room, Math.min(ROOM.grow, Math.max(1, READABLE.card / (CARD.width * view.unit))));
  const badge = Math.min(BADGE.most, Math.max(BADGE.least, READABLE.badge / view.unit));
  const show = ({ asset, disabled, count, label, named }: HeldCard) => ({ asset, disabled, count, name: named ? label : undefined });
  useLayoutEffect(() => { table.setHand(held ? { layout, piles: held.resources.map(show), singles: singles.map(show), room: view.room, badge, discarding: held.discarding } : null); });
  useEffect(() => () => table.setHand(null), [table]);

  // The card under the mouse or with the keyboard's focus stands out; one that can do nothing stays put.
  const [over, setOver] = useState<string>();
  const lifted = all.findIndex(card => card.key === over && !card.disabled);
  useLayoutEffect(() => table.liftCard(lifted < 0 ? undefined : lifted), [table, lifted]);
  const spot = (card: HeldCard, x: number) => <TableSpot key={card.key} block={cardBlock(seating.hand, x, layout.scale)} onPointerEnter={() => setOver(card.key)} onPointerLeave={() => setOver(undefined)}
    onFocus={() => setOver(card.key)} onBlur={() => setOver(undefined)}>
    <button data-self-resource={card.resource} disabled={card.disabled} title={card.title} aria-label={card.count === undefined ? card.label : `${card.label} ${card.count}`} onClick={event => card.press(event.currentTarget)}>
      {card.count !== undefined && <strong className="sr-only">{card.count}</strong>}</button></TableSpot>;

  const flown = useRef(flights.at(-1)?.id ?? -1);
  useEffect(() => {
    for (const { id, source, destination, delay, asset, resource } of flights) {
      if (id <= flown.current) continue;
      flown.current = id;
      const target = document.querySelector(destination), from = table.blockOf(source), to = target && table.blockOf(target);
      if (from && to) table.flyCard({ from, to, delay, duration: FLIGHT.durationMs * FLIGHT.landingFraction, asset: asset ?? (resource ? cardAsset(resource) : GAME_ART.resourceBack) });
    }
  }, [table, flights]);

  useLayoutEffect(() => table.inviteRoll(!!roll), [table, !!roll]);
  // What only this viewer may know is news to them alone, and the last entry of their log.
  const last = game.log.at(-1), note = pairedTurn ?? (last?.to ? last.text : game.lastEvent);
  const text = game.phase === 'finished' ? COPY.finished : turn.mine && !game.pending.length && freeRoads || turn.text;
  return <div ref={element} className="table-hand">
    {held && <div className="table-cards" role="group" aria-label={held.discarding ? 'Your hand: choose cards to discard' : 'Your hand'}>
      {held.resources.map((card, i) => spot(card, layout.piles[i]!))}
      <div className="table-cards development-cards">{held.developments.map((card, i) => spot(card, layout.singles[i]!))}</div>
      <div className="table-cards development-cards module-cards">{held.extras.map((card, i) => spot(card, layout.singles[held.developments.length + i]!))}</div>
    </div>}
    <TableSpot block={trayBlock(seating.dice)}><button aria-label={mayRoll ? 'Roll dice' : 'Dice result'} title={mayRoll ? withShortcut('Roll dice', 'roll') : undefined} disabled={!roll} onClick={roll}/></TableSpot>
    <TableSpot block={signBlock(seating.dice)} title={note}><p className="sr-only" role="status">{text}</p></TableSpot>
    <SignTime text={text} mine={turn.mine && game.phase !== 'finished'} note={view.unit / (seating.hand.scale ?? 1) < NOTE_UNIT ? undefined : note} deadline={game.phase === 'finished' ? undefined : deadline} offset={clockOffset}/>
  </div>;
}
/** Writes the sign, again every second while time runs. */
function SignTime({ deadline, offset, ...facts }: { text: string; mine: boolean; note?: string; deadline?: number; offset: number }) {
  const table = useTable3D()!, seconds = useSecondsLeft(deadline, offset);
  useLayoutEffect(() => table.setSign({ ...facts, time: seconds === undefined ? undefined : clockText(seconds), urgent: seconds !== undefined && seconds <= COUNTDOWN_WARNINGS[0] }));
  return null;
}
