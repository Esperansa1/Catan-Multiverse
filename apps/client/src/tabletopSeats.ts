import type { Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: the players' places and the bank. */
export interface SeatsFacts { }

export function laySeats(_shop: Shop) {
  return {
    /** Told whenever the table is laid for another board or number of players. */
    place: (_seating: Seating) => { },
    /** Shows these facts from now on, or nothing. */
    set: (_facts: SeatsFacts | null) => { }
  };
}
