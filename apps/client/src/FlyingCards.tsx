import { useEffect, type CSSProperties } from 'react';
import { GAME_ART, cardAsset } from './constants';
import type { FlyingCard } from './types';
import { center } from './useRoom';

/** Cards in the air. Each one follows its destination, which can move while it flies. */
export function FlyingCards({ flights }: { flights: FlyingCard[] }) {
  useEffect(() => {
    if (!flights.length) return;
    let frame: number;
    const followHand = () => {
      for (const card of flights) {
        const destination = document.querySelector(card.destination);
        const sprite = document.querySelector<HTMLElement>(`[data-flight-id="${card.id}"]`);
        if (!destination || !sprite) continue;
        const to = center(destination.getBoundingClientRect());
        sprite.style.setProperty('--flight-x', `${to.x - card.x}px`);
        sprite.style.setProperty('--flight-y', `${to.y - card.y}px`);
      }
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
