import { expect, it, vi } from 'vitest';
import { casesFor, createCase } from '../../../packages/rules/test/helpers';

vi.stubGlobal('location', new URL('http://localhost'));
const { berth, boardStand } = await import('../src/tabletopHarbors');
const { harborsOf } = await import('../src/Board');

/** How far a marker reaches from its middle, and the least its middle is from a corner that a piece can stand on. */
const REACH = .47, CORNER = .6;
it('keeps the harbours of every map clear of each other and of the corners', () => {
  for (const players of [3, 4, 5, 6]) for (const map of casesFor(players)) for (let seed = 0; seed < 4; seed++) {
    const { board } = createCase(map, seed), harbors = harborsOf(board), berths = harbors.map(harbor => berth(harbor, harbors));
    berths.forEach((at, i) => {
      for (const other of berths.slice(i + 1)) expect(Math.hypot(at.x - other.x, at.y - other.y), map[0]).toBeGreaterThan(REACH * (at.scale + other.scale));
      for (const corner of harbors[i]!.ends) expect(Math.hypot(at.x - corner.x, at.y - corner.y), map[0]).toBeGreaterThan(CORNER);
    });
  }
});

it('puts the numbers before the goods, or above them unless the coast is behind', () => {
  expect(boardStand(-.5)).toEqual(boardStand(-1));
  expect(boardStand(-1).z).toBeGreaterThan(0);
  expect(boardStand(0)).toEqual(boardStand(1));
  expect(boardStand(1).up).toBeGreaterThan(boardStand(-1).up);
  expect(boardStand(1).z).toBeLessThan(0);
});
