import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PointerMove, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { GAME_RULES } from '@hex/rules';
import { GAME_ART } from './constants';
import type { Info } from './modules';

/** The mouse rests this long on an islet before its card shows. */
const REST_MS = 350;
/** Space between the card and its islet, and between the card and the edge of the window, in pixels. */
const GAP = 6, EDGE = 8;

export const AWARDS = { road: 'Longest Road', army: 'Largest Army' } as const;
export type Award = keyof typeof AWARDS;
/** Everything one islet says, in words. `points` is for a player; the bank has none. */
export interface IsletFacts { title: string; points?: { value: number; paint: string }; line: string; awards: Award[]; info: Info[] }

/** For something drawn that acts as a button. The key stops here, or the table would also take it as a shortcut. */
export const onPress = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); run(); }
};
/** The flag of a player with the points on it, its pole at the left. */
export const Flag = ({ value, paint }: { value: number; paint: string }) => <><path className="islet-flag" d="M-.33 -1.42H.5L.32 -1.14L.5 -.86H-.33Z" fill={paint}/>
  <text className="islet-points" x=".03" y="-.99" fontSize=".42" textAnchor="middle" role="img" aria-label={`${value} victory points`}>{value}</text></>;
/** A round gold medal for the road, a red shield for the army: told apart by shape and colour, also when tiny. */
export const Medal = ({ award }: { award: Award }) => <g className={`medal medal-${award}`} role="img" aria-label={`${AWARDS[award]}, ${GAME_RULES.awardPoints} points`}>
  <path className="medal-ribbon" d="M-.17 -.23H.17L.09 .02H-.09Z"/>
  {award === 'road' ? <><circle cy=".05" r=".19"/><path className="medal-sign" d="M-.1 .13L-.05 -.01L.04 .1L.1 -.04"/></>
    : <><path className="medal-shield" d="M-.18 -.12Q0 -.06 .18 -.12V.06Q.16 .19 0 .27Q-.16 .19 -.18 .06Z"/><path className="medal-sign" d="M0 -.03V.18M-.08 .09H.08"/></>}</g>;

/** Covers an islet, or without a `height` a place on the 3D table: robs its player while they can be robbed, otherwise shows the card with everything there. */
export function IsletButton({ facts, height, rob, justDragged }: { facts: IsletFacts; height?: number; rob?: () => void; justDragged: { current: boolean } }) {
  const [open, setOpen] = useState<'hovered' | 'pinned' | null>(null);
  /** The timer of this visit of the mouse: one card per visit, so a card that was closed stays closed. */
  const resting = useRef(0), button = useRef<Element>(null), cardId = useId();
  if (rob && open) setOpen(null);
  const press = rob ?? (() => setOpen(was => was === 'pinned' ? null : 'pinned'));
  const acts = { role: 'button', tabIndex: 0, 'aria-label': `${rob ? 'Rob' : 'Look closer at'} ${facts.title}`, 'aria-describedby': open ? cardId : undefined,
    onClick: () => { if (!justDragged.current) press(); }, onKeyDown: onPress(press), onBlur: () => setOpen(null),
    onPointerMove: (event: PointerMove) => { if (!resting.current && event.pointerType === 'mouse' && !event.buttons) resting.current = window.setTimeout(() => setOpen(was => was ?? 'hovered'), REST_MS); },
    onPointerLeave: () => { window.clearTimeout(resting.current); resting.current = 0; setOpen(was => was === 'hovered' ? null : was); } };
  return <>{height === undefined ? <div ref={button as RefObject<HTMLDivElement>} className="table-press" {...acts}/>
    : <rect ref={button as RefObject<SVGRectElement>} className="islet-hit" x="-2.05" y="-1.45" width="4.1" height={height} rx=".3" {...acts}/>}
    {open && <IsletCard id={cardId} facts={facts} button={button} pinned={open === 'pinned'} close={() => setOpen(null)}/>}</>;
}

/** Puts a card that lies over the page above what it belongs to, or where there is room, and always inside the window. */
export function placeBeside(card: HTMLElement, spot: Element): void {
  const box = spot.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = card;
  const inside = (at: number, size: number, room: number) => Math.max(EDGE, Math.min(room - size - EDGE, at));
  const x = (at: number) => inside(at, width, window.innerWidth), y = (at: number) => inside(at, height, window.innerHeight);
  const top = [box.top - GAP - height, box.bottom + GAP].find(at => at === y(at));
  const left = top === undefined ? [box.right + GAP, box.left - GAP - width].find(at => at === x(at)) : undefined;
  card.style.top = `${top ?? y(box.top + box.height / 2 - height / 2)}px`;
  card.style.left = `${left ?? x(box.left + box.width / 2 - width / 2)}px`;
}
/** Lies over the page, not on the board, so the zoom never makes it small. While hovered it lets every click through; a pinned one closes when clicked, and what lies under it is left alone. */
function IsletCard({ id, facts, button, pinned, close }: { id: string; facts: IsletFacts; button: RefObject<Element | null>; pinned: boolean; close: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  // After every render, because zooming and resizing move the islet.
  useLayoutEffect(() => placeBeside(card.current!, button.current!));
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { if (pinned) event.stopPropagation(); close(); } };
    const onDown = (event: PointerEvent) => { if (event.target !== button.current && !card.current!.contains(event.target as Node)) close(); };
    // The board takes the pointer the moment a drag starts.
    const onCapture = (event: PointerEvent) => { if ((event.target as Element).matches('.board-stage')) close(); };
    // Capturing, because some buttons on the table keep their events to themselves.
    document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onDown, true); document.addEventListener('gotpointercapture', onCapture, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('gotpointercapture', onCapture, true); };
  }, [pinned]);
  const { title, points, line, awards, info } = facts;
  return createPortal(<div ref={card} id={id} className={`islet-card ${points ? '' : 'islet-card-bank'} ${pinned ? 'pinned' : ''}`} role="tooltip"
    onClick={close} onPointerDown={event => event.stopPropagation() /* or the board would be dragged */} onMouseDown={event => event.preventDefault() /* the islet keeps the focus */}>
    <header>{points ? <svg viewBox="-.37 -1.46 .92 .64" aria-hidden><Flag {...points}/></svg> : <img src={GAME_ART.bank} alt=""/>}<p><strong>{title}</strong>{line}</p></header>
    <ul>{awards.map(award => <li key={award}><svg viewBox="-.24 -.26 .48 .56" aria-hidden><Medal award={award}/></svg><b>+{GAME_RULES.awardPoints}</b><span>points for {AWARDS[award]}</span></li>)}
      {info.map(({ icon, value, label, tone }) => <li key={label} className={tone && `islet-card-${tone}`}><img src={icon} alt=""/>{value !== undefined && <b>{value}</b>}<span>{label}</span></li>)}</ul>
  </div>, document.body);
}
