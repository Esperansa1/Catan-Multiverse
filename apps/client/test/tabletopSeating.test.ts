import { describe, expect, it, vi } from 'vitest';
import { MAPS, createGame, type Expansion } from '@hex/rules';
import type { Place } from '../src/tabletopSeating';

vi.stubGlobal('location', new URL('http://localhost'));
const { AREA, CROWN, seatingOf, spotIn } = await import('../src/tabletopSeating');
const { HEAD } = await import('../src/tabletopPeople'), { WOOD_TOP } = await import('../src/tabletopRoom');

/** The box around an area; areas are only ever turned by quarters. */
const boxOf = (place: Place, { width, depth }: { width: number; depth: number }) => {
  const ends = [-1, 1].flatMap(x => [-1, 1].map(y => spotIn(place, x * width / 2, y * depth / 2))), xs = ends.map(p => p.x), ys = ends.map(p => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

describe('the seats around the 3D table', () => {
  it('has the head of whoever sits opposite in the first view', () => {
    expect(CROWN.back).toBe(HEAD.z);
    expect(CROWN.up).toBeCloseTo(WOOD_TOP + HEAD.y + HEAD.radius);
    const map = MAPS.find(map => !map.expansions.length && map.supportedPlayers.includes(4))!;
    const heads = (count: number) => seatingOf(createGame(Array.from({ length: count }, (_, i) => ({ id: String(i), name: `P${i}` })), map.id, 1).board, count).view.filter(point => point.up);
    expect([heads(3).length, heads(4).length]).toEqual([0, 1]);
  });

  for (const map of MAPS) for (const count of map.supportedPlayers) for (const upright of [false, true]) it(`keeps everything on the table and apart: ${map.id}, ${count} players${upright ? ', upright' : ''}`, () => {
    const players = Array.from({ length: count }, (_, i) => ({ id: String(i), name: `P${i}` }));
    const { mat, table, seats, bank, dice, hand } = seatingOf(createGame(players, map.id, 1, [...map.expansions] as Expansion[], map.scenario).board, count, upright);
    expect(seats).toHaveLength(count);
    const boxes = [...seats.map(seat => boxOf(seat, AREA.seat)), boxOf(bank, AREA.bank), boxOf(dice, AREA.dice), boxOf(hand, AREA.hand),
      { left: mat.x, right: mat.x + mat.width, top: mat.y, bottom: mat.y + mat.height }];
    boxes.forEach((a, i) => {
      expect(a.left).toBeGreaterThan(table.x); expect(a.right).toBeLessThan(table.x + table.width);
      expect(a.top).toBeGreaterThan(table.y); expect(a.bottom).toBeLessThan(table.y + table.height);
      for (const b of boxes.slice(i + 1)) expect(Math.min(a.right, b.right) - Math.max(a.left, b.left) > .01 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .01).toBe(false);
    });
  });
});
