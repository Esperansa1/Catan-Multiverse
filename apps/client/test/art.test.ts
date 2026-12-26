import { expect, it } from 'vitest';
import type { Board } from '@hex/rules';
import { COLORS } from '../../server/src/config';
import { SEAT_PAINT, headingOf } from '../src/art';

it('a ship lies along its edge, whichever corner the edge names first', () => {
  const corners = { top: { x: 0, y: -1 }, right: { x: .87, y: -.5 }, low: { x: .87, y: .5 }, bottom: { x: 0, y: 1 } };
  const heading = (a: string, b: string) => headingOf({ vertices: corners, edges: { e: { a, b } } } as unknown as Board, 'e');
  for (const [a, b, expected] of [['top', 'right', 'falling'], ['right', 'low', 'vertical'], ['low', 'bottom', 'rising']] as const)
    expect([heading(a, b), heading(b, a)]).toEqual([expected, expected]);
});

it('the server hands out the colours the pieces are painted in', () => { expect(COLORS).toEqual(SEAT_PAINT); });
