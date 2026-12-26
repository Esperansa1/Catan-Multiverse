import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { aim, layOnTable } from '../src/tabletopCamera';
import { seaLayout, spreadOut } from '../src/seaLayout';
import { HOME } from '../src/useCamera';

const STAGE = { width: 1600, height: 900 }, ROOM = { x: 300, y: 60, width: 900, height: 700 }, PIXELS = 100, ORIGIN = { x: -6, y: -5 };
const ISLANDS = { round: [[-4, -4], [4, -4], [4, 4], [-4, 4]], wide: [[0, -7], [24, -7], [24, 7], [0, 7]] } as const;
const SEATS = { home: HOME, turned: { ...HOME, turn: 2 }, above: { ...HOME, tilt: .02 }, low: { ...HOME, turn: -.7, tilt: 1.3 }, close: { ...HOME, x: 80, y: -40, zoom: 2.5, turn: 1 } };

/** Where a browser puts a point of a flat element, in pixels of the stage. */
const css = (matrix: string, x: number, y: number) => {
  const m = matrix.slice('matrix3d('.length, -1).split(',').map(Number), w = m[3]! * x + m[7]! * y + m[15]!;
  return [(m[0]! * x + m[4]! * y + m[12]!) / w, (m[1]! * x + m[5]! * y + m[13]!) / w] as const;
};

describe('the 3D table', () => {
  for (const [island, points] of Object.entries(ISLANDS)) for (const [seat, view] of Object.entries(SEATS)) {
    const corners = points.map(([x, y]) => ({ x, y })), camera = new PerspectiveCamera();
    aim(camera, view, corners, ROOM, STAGE);
    const seen = corners.map(({ x, y }) => { const spot = new Vector3(x, 0, y).project(camera); return { x: (spot.x + 1) / 2 * STAGE.width, y: (1 - spot.y) / 2 * STAGE.height }; });

    it(`lays the flat board exactly on the tiles: ${island}, ${seat}`, () => {
      const matrix = layOnTable(camera, ORIGIN, PIXELS, STAGE);
      corners.forEach((corner, i) => {
        const [x, y] = css(matrix, (corner.x - ORIGIN.x) * PIXELS, (corner.y - ORIGIN.y) * PIXELS);
        expect(Math.hypot(x - seen[i]!.x, y - seen[i]!.y)).toBeLessThan(.5);
      });
    });

    if (view.zoom === 1) it(`shows the whole island in its room: ${island}, ${seat}`, () => {
      const xs = seen.map(spot => spot.x), ys = seen.map(spot => spot.y);
      expect(Math.min(...xs)).toBeGreaterThan(ROOM.x); expect(Math.max(...xs)).toBeLessThan(ROOM.x + ROOM.width);
      expect(Math.min(...ys)).toBeGreaterThan(ROOM.y); expect(Math.max(...ys)).toBeLessThan(ROOM.y + ROOM.height);
    });
  }

  it('keeps the spot the player slid to in the middle while they walk around it', () => {
    const corners = ISLANDS.wide.map(([x, y]) => ({ x, y })), camera = new PerspectiveCamera();
    const middle = (turn: number) => {
      aim(camera, { ...HOME, x: 500, zoom: 2, turn }, corners, ROOM, STAGE);
      const way = camera.getWorldDirection(new Vector3()); return camera.position.clone().addScaledVector(way, -camera.position.y / way.y);
    };
    for (const turn of [.5, 1.6, 3.1, -1]) expect(middle(turn).distanceTo(middle(0))).toBeLessThan(2);
  });

  it('moves the islets out to the edges of the stage, and never towards the island', () => {
    const stage = { width: 2000, height: 900 }, near = seaLayout([{ x: 0, y: 0 }, { x: 8.66, y: 8 }], 4, false, stage), far = spreadOut(near, stage);
    expect(far.frame.width * far.pixels).toBeGreaterThanOrEqual(stage.width - 1);
    far.players.forEach((spot, i) => expect(Math.abs(spot.x - 4.33)).toBeGreaterThanOrEqual(Math.abs(near.players[i]!.x - 4.33)));
    expect(far.island.width).toBeGreaterThan(near.island.width);
  });
});
