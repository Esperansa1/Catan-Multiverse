import type { Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: the viewer's cards and the cards that fly over the table. */
export interface HandFacts { }

export function layHand(_shop: Shop) {
  return {
    /** Told whenever the table is laid for another board or number of players. */
    place: (_seating: Seating) => { },
    /** Shows these facts from now on, or nothing. */
    set: (_facts: HandFacts | null) => { }
  };
}
