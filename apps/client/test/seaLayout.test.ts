import { describe, expect, it } from 'vitest';
import { ISLET, seaLayout } from '../src/seaLayout';

const STAGES = { desktop: { width: 1372, height: 796 }, wide: { width: 2492, height: 1300 }, tablet: { width: 700, height: 900 }, phone: { width: 382, height: 520 }, lying: { width: 780, height: 200 } };
const ISLANDS = { base: [8.66, 8], large: [10.4, 11], wide: [26, 14], tall: [9, 20] } as const;

describe('sea layout', () => {
  for (const [stageName, stage] of Object.entries(STAGES)) for (const [name, [width, height]] of Object.entries(ISLANDS)) for (const info of [false, true])
    it(`keeps every islet clear of the island and the others: ${name} on ${stageName}${info ? ' with info' : ''}`, () => {
      for (const players of [3, 4, 5, 6]) {
        const { frame, scale, players: spots, bank } = seaLayout([{ x: 0, y: 0 }, { x: width, y: height }], players, info, stage);
        expect(spots).toHaveLength(players);
        const boxes = [...spots, bank].map(({ x, y }) => ({ left: x - ISLET.width / 2 * scale, right: x + ISLET.width / 2 * scale,
          top: y - ISLET.above * scale, bottom: y + (ISLET.below + (info ? ISLET.info : 0)) * scale }));
        const apart = (a: typeof boxes[number], b: typeof boxes[number]) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);
        boxes.forEach((box, i) => {
          expect(apart(box, { left: 0, right: width, top: 0, bottom: height })).toBeGreaterThan(1);
          expect(Math.min(box.left - frame.x, frame.x + frame.width - box.right, box.top - frame.y, frame.y + frame.height - box.bottom)).toBeGreaterThan(-1e-6);
          boxes.slice(i + 1).forEach(other => expect(apart(box, other)).toBeGreaterThan(-1e-6));
        });
      }
    });

  it('puts the viewer at the lower left and the bank at the lower right on a wide screen', () => {
    const { frame, players, bank } = seaLayout([{ x: 0, y: 0 }, { x: 8.66, y: 8 }], 4, false, STAGES.desktop);
    expect(players[0]!.x).toBe(Math.min(...players.map(spot => spot.x)));
    expect(players[0]!.y).toBe(Math.max(...players.filter(spot => spot.x === players[0]!.x).map(spot => spot.y)));
    expect(bank.x).toBeGreaterThan(frame.x + frame.width / 2);
    expect(bank.y).toBeGreaterThan(frame.y + frame.height / 2);
  });

  it('keeps the bank, with its lower sign, above the dice and the sign over them, however small the board is drawn', () => {
    for (const stage of [STAGES.wide, STAGES.desktop, { width: 1212, height: 616 }]) for (const [width, height] of Object.values(ISLANDS)) for (const players of [3, 4, 5, 6]) {
      const { frame, scale, pixels, bank } = seaLayout([{ x: 0, y: 0 }, { x: width, y: height }], players, true, stage);
      const end = stage.height / 2 + (bank.y + (ISLET.below + ISLET.info) * scale - frame.y - frame.height / 2) * pixels;
      expect(stage.height - end, `${width} x ${height}, ${players} players`).toBeGreaterThan(105); // the top of the sign is 102 pixels up
    }
  });

  it('puts the viewer below the island on an upright screen, and gives the island the room that is there', () => {
    for (const [width, height] of Object.values(ISLANDS)) for (const players of [3, 4, 5, 6]) {
      const { players: [viewer] } = seaLayout([{ x: 0, y: 0 }, { x: width, y: height }], players, true, STAGES.phone);
      expect(viewer!.y).toBeGreaterThan(height);
    }
    // Three islets fit in a row here, although that is wider than the island.
    expect(seaLayout([{ x: 0, y: 0 }, { x: 8.66, y: 8 }], 4, true, STAGES.phone).pixels).toBeGreaterThan(27);
  });
});
