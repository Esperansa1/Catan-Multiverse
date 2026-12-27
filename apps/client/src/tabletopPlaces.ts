import { GAME_RULES } from '@hex/rules';
import { AREA, spotIn, type Place, type Seating } from './tabletopSeating';

/** What lies where in a player's place and in the bank on the 3D table, in board units from the middle of the area: x to the player's right, y towards them. */
interface Spot { x: number; y: number }
export const CARD = { width: .62, height: .865, thickness: .013 } as const;
/** Rows of unbuilt pieces: from middle to middle, and where the rows lie. */
const ROW = { city: .59, settlement: .37, road: .165, tall: -.52, low: .42, gap: .1 } as const;
/** Where a road lies along the player's view, it takes this much of the width. */
const ROAD_WIDTH = .12;
/** A place at the left or right end of the table is seen along its length: what lies in it moves this far towards the viewer, out of the shadow of the sign. */
const NEARER = .5;
const BANK = { rows: 2, pitch: 1.12, room: 4.1, back: -.45, front: .53 } as const;

const line = (count: number, from: number, pitch: number, y: number): Spot[] => Array.from({ length: count }, (_, i) => ({ x: from + i * pitch, y }));

export function placeSlots(side: Seating['seats'][number]['side']) {
  const shift = side === 1 ? NEARER : side === 3 ? -NEARER : 0, { maxCities, maxSettlements, maxRoads } = GAME_RULES;
  const tall = maxCities * ROW.city + maxSettlements * ROW.settlement, low = (maxRoads - 1) * ROW.road + ROAD_WIDTH + 2 * (ROW.gap + CARD.width);
  const cards = shift + low / 2 - CARD.width / 2;
  return {
    city: line(maxCities, shift - tall / 2 + ROW.city / 2, ROW.city, ROW.tall),
    settlement: line(maxSettlements, shift - tall / 2 + maxCities * ROW.city + ROW.settlement / 2, ROW.settlement, ROW.tall),
    road: line(maxRoads, shift - low / 2 + ROAD_WIDTH / 2, ROW.road, ROW.low),
    resources: { x: cards - CARD.width - ROW.gap, y: ROW.low }, developments: { x: cards, y: ROW.low }
  };
}
/** The bank's piles, in two rows. */
export function bankSlots(piles: number): (Spot & { back: boolean })[] {
  const across = Math.ceil(piles / BANK.rows), pitch = Math.min(BANK.pitch, BANK.room / across);
  return Array.from({ length: piles }, (_, i) => { const back = i < across, inRow = back ? across : piles - across;
    return { x: ((back ? i : i - across) - (inRow - 1) / 2) * pitch, y: back ? BANK.back : BANK.front, back }; });
}
export const SIGN_WIDTH = 2.5;
/** The sign of a place always stands at the side of it that is farthest from the player who walks around the table, so it never hides what lies there. */
export const signSpot = (place: Place, area: { width: number; depth: number }, turn: number) =>
  // A larger sign at the left or right end of the table grows towards the board, not off the page.
  spotIn(place, (area.width / 2 - .12) * Math.sin(place.turn - turn), -(area.depth / 2 - .08) * Math.cos(place.turn - turn) - ((place.sign ?? 1) - 1) * SIGN_WIDTH / 2 * Math.abs(Math.sin(place.turn - turn)));
/** The Chat button stands beside the sign. */
export const talkSpot = (place: Place, area: { width: number; depth: number }) => spotIn(place, area.width / 2 - .45, -area.depth / 2 + .15);
/** What a player says stands at the side of their place that is nearest to the board. */
export const speechSpot = (place: Place) => spotIn(place, 0, -AREA.seat.depth / 2 + .3);
