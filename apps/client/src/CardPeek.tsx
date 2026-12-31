import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import type { HeldCard, HeldCards } from './Dock';
import { placeBeside } from './IsletCard';

/** Which card in hand is under the mouse or has the keyboard's focus, and the same card held up large, with its name and what it does. */
export function useCardPeek(held?: HeldCards) {
  const [over, setOver] = useState<{ key: string; spot: Element; pressed?: boolean }>();
  // Looked up again on every render, because a card can be played or taken while the mouse rests on it.
  const card = held && [...held.developments, ...held.extras].find(({ key }) => key === over?.key);
  const point = (key: string) => ({ currentTarget }: SyntheticEvent) => setOver({ key, spot: currentTarget }), leave = () => setOver(undefined);
  /** For the element around a card's button: a disabled button gets no mouse events in some browsers. A pressed card goes back down, because what it asks opens there. */
  const watch = ({ key, disabled }: HeldCard) => ({ onPointerEnter: point(key), onPointerLeave: leave, onFocus: point(key), onBlur: leave, onClick: () => setOver(was => was && { ...was, pressed: !disabled }) });
  return { over: over?.key, watch, peek: card?.text && !over!.pressed ? <CardPeek key={card.key} card={card} spot={over!.spot}/> : null };
}

/** Lies over the page and lets every click through. Screen readers get the same words from the card's button. */
function CardPeek({ card, spot }: { card: HeldCard; spot: Element }) {
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => placeBeside(element.current!, spot));
  return createPortal(<div ref={element} className="card-peek" aria-hidden>
    <strong>{card.label}</strong><div className="card-peek-art"><img src={card.asset} alt=""/></div><p>{card.text}</p>
  </div>, document.body);
}
