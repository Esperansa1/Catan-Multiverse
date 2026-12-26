import { expect, it, vi } from 'vitest';

vi.stubGlobal('location', new URL('http://localhost'));
const { PROP_KINDS, RELIEF_KEYS, RIVER, isFree, propShape, reliefOf } = await import('../src/tabletopRelief');

/** Every way a tile can come up, on many hexes. */
const ids = Array.from({ length: 60 }, (_, i) => `${i % 9 - 4},${Math.floor(i / 9) - 3}`);
const looks = RELIEF_KEYS.flatMap(key => key.startsWith('tile_') ? [{ terrain: 'desert', art: key }] : [{ terrain: key }, { terrain: key, barbarians: true }, ...key === 'fog' ? [] : [{ terrain: key, art: RIVER }]]);

it.each(looks)('keeps the landscape of a tile clear of number, pieces and robber: %o', look => {
  for (const id of ids) {
    const props = reliefOf({ id, ...look });
    expect(props.length, `${id} is bare`).toBeGreaterThan(0);
    for (const { kind, x, y, size } of props) {
      propShape(kind).computeBoundingBox(); const { min, max } = propShape(kind).boundingBox!;
      expect(max.y * size, kind).toBeLessThanOrEqual(.5); expect(min.y, kind).toBeGreaterThan(-.06);
      expect(isFree({ id, ...look }, x, y, 0), `${kind} at ${x}, ${y}`).toBe(true);
    }
    expect(reliefOf({ id, ...look }), 'the same after every redraw').toEqual(props);
  }
});
it('uses every kind of prop', () => expect(new Set(looks.flatMap(look => ids.flatMap(id => reliefOf({ id, ...look }).map(prop => prop.kind))))).toEqual(new Set(PROP_KINDS)));
