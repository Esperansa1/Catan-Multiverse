import type { Block } from './tabletopScene';
import { AREA, spotIn, type Place } from './tabletopSeating';

/** Where the viewer's cards stand on the 3D table, in board units. Free of three.js, so the page can lay its buttons over them before that has loaded. */
export const CARD = { width: .78, height: 1.087, thickness: .014 } as const;
/** Radians between a card in its stand and the table top, and where its foot is: this far towards the player, and above the wood. */
export const STAND = { lean: .8, foot: .56, up: .09 } as const;
/** The wood of the table: `WOOD_TOP` of tabletopRoom.ts, which needs three.js (handLayout.test.ts compares them). */
export const WOOD = -.16;
/** At full size: the room of a pile with its fanned cards, the gap before the single cards, and how far apart those stand; `named` ones must show their name. */
const PILE = 1, GAP = .16, STEP = { most: .44, named: .8, spread: 2.6 } as const;

export interface HandLayout { scale: number; /** The middle of each card, or of the front one of a pile. */ piles: number[]; singles: number[] }
/** Piles that keep their place whatever they hold, then single cards, from the left end of the area on. They shrink together to fit `room`, and grow to `most` times their size. */
export function layOut(piles: number, singles: number, named: boolean, room: number, most = 1): HandLayout {
  const step = named ? STEP.named : Math.min(STEP.most, STEP.spread / Math.max(1, singles - 1)), first = piles * PILE + GAP;
  const width = piles * PILE + (singles ? GAP + CARD.width + (singles - 1) * step : 0);
  const scale = Math.min(most, room / Math.max(width, 1)), at = (x: number) => -AREA.hand.width / 2 + (x + CARD.width / 2) * scale;
  return { scale, piles: Array.from({ length: piles }, (_, i) => at(i * PILE)), singles: Array.from({ length: singles }, (_, i) => at(first + i * step)) };
}
/** The block a leaning card fills. */
export function cardBlock(hand: Place, x: number, scale: number): Block {
  const depth = CARD.height * Math.cos(STAND.lean) * scale;
  return { ...spotIn(hand, x, STAND.foot - depth / 2), turn: hand.turn, width: CARD.width * scale, depth, bottom: WOOD + STAND.up, height: CARD.height * Math.sin(STAND.lean) * scale };
}
/** The dice in their tray, and the sign that stands behind it: how far they are from the middle of the dice's area. */
export const TRAY = { width: 2.4, depth: 1.36, nearer: .38, rim: .14 } as const;
export const SIGN = { width: 2.56, height: .98, lean: .5, nearer: -.5, up: .07 } as const;
export const trayBlock = (dice: Place): Block => ({ ...spotIn(dice, 0, TRAY.nearer), turn: dice.turn, width: TRAY.width, depth: TRAY.depth, bottom: WOOD, height: .4 });
export function signBlock(dice: Place): Block {
  const depth = SIGN.height * Math.sin(SIGN.lean);
  return { ...spotIn(dice, 0, SIGN.nearer - depth / 2), turn: dice.turn, width: SIGN.width, depth, bottom: WOOD + SIGN.up, height: SIGN.height * Math.cos(SIGN.lean) };
}
