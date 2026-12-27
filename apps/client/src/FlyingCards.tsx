import { useEffect, type CSSProperties } from 'react';
import { GAME_ART, cardAsset } from './constants';
import type { FlyingCard } from './types';
import { center } from './useRoom';

/** Cards in the air. Each one follows its destination, which can move while it flies. */
export function FlyingCards({ flights }: { flights: FlyingCard[] }) {
  useEffect(() => {
    if (!flights.length) return;
    let frame: number, before = '';
    const followHand = () => {
      // Everything is measured before anything is moved, and only where a destination did move: each switch makes the browser lay out the table again.
      const goals = [...new Set(flights.map(card => card.destination))].map(selector => [selector, document.querySelector(selector)?.getBoundingClientRect()] as const);
      const now = goals.map(([, box]) => box ? `${box.x},${box.y}` : '').join(' ');
      if (now !== before) for (const card of flights) {
        const box = goals.find(([selector]) => selector === card.destination)![1];
        const sprite = document.querySelector<HTMLElement>(`[data-flight-id="${card.id}"]`);
        if (!box || !sprite) continue;
        const to = center(box);
        sprite.style.setProperty('--flight-x', `${to.x - card.x}px`);
        sprite.style.setProperty('--flight-y', `${to.y - card.y}px`);
      }
      before = now;
      frame = requestAnimationFrame(followHand);
    };
    frame = requestAnimationFrame(followHand);
    return () => cancelAnimationFrame(frame);
  }, [flights]);
  return <>{flights.map(card => <div className="resource-flight" key={card.id} data-flight-id={card.id}
    style={{ left: card.x, top: card.y, '--flight-x': `${card.dx}px`, '--flight-y': `${card.dy}px`, animationDelay: `${card.delay}ms` } as CSSProperties}>
    <img src={card.asset ?? (card.resource ? cardAsset(card.resource) : GAME_ART.resourceBack)} alt=""/>
  </div>)}</>;
}
