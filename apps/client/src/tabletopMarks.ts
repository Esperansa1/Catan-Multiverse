import type { Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: what the expansions show beside the pieces: tracks, signs and counters. */
export interface MarksFacts { }

export function layMarks(_shop: Shop) {
  return {
    /** Told whenever the table is laid for another board or number of players. */
    place: (_seating: Seating) => { },
    /** Shows these facts from now on, or nothing. */
    set: (_facts: MarksFacts | null) => { }
  };
}
