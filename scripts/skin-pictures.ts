/**
 * Draws the flat board's pictures of the skins that are modelled in `tabletopLooks.ts`, so that both boards show the same piece:
 * `npm run skin-pictures`, or `npm run skin-pictures -- settlement tent` for one kind or one skin. A player's piece gets one file a seat colour.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { GAME_SKINS, PLAYER_SKINS } from '../packages/rules/src/constants.js';
import { SEAT_COLORS, SEAT_PAINT } from '../apps/client/src/seats.js';
import { MODELS, toneOf, type Part } from '../apps/client/src/tabletopModels.js';
import '../apps/client/src/tabletopLooks.js';

/** Raster cells a unit of the drawing: outlines are followed on a raster this fine. */
const FINE = 5;
/** A shade of this many cells or fewer is left out, and an outline may stray this many cells from the raster. */
const SPECK = 45, STRAY = 1.4;
/** A turn of more than this many radians stays a corner. */
const SHARP = .75;
const INK = { player: '#000', game: '#223948' } as const;
/** Darker sides, as in the drawn pictures: a surface turned this far from the light is in shade. */
const LIGHT = normal([-.45, .8, .55]), SHADE = { below: .34, by: .55 } as const;

type Spot = readonly [number, number];
interface View {
  width: number; height: number; outline: number; line: number;
  /** Turn of the model about its height, and how far the viewer looks down, in radians. */
  turn: number; tilt: number;
  /** Units of the drawing a board unit, and where the model's foot is drawn. Without them the piece fills the drawing. */
  scale?: number; foot?: Spot; stretch?: boolean;
}
const deg = (angle: number) => angle * Math.PI / 180;
/** An edge that runs at 30 degrees across the board, seen as slanted as the ships are. */
const SHIP = { width: 160, height: 160, outline: 5, line: .9, tilt: deg(38), scale: 150, foot: [80, 94] as const }, ASLANT = Math.atan(Math.tan(deg(30)) / Math.sin(SHIP.tilt));
const CORNER: View = { width: 128, height: 128, outline: 5, line: .9, turn: -.42, tilt: deg(24) };
/** `heading` is added to the file name (skins.ts, `View`). `piece` is the model's name without its skin, where it is not the kind's. */
const VIEWS: Record<string, (View & { heading?: string; piece?: string })[]> = {
  settlement: [CORNER], city: [CORNER],
  road: [{ width: 40, height: 194, outline: 2.4, line: .55, turn: -Math.PI / 2, tilt: Math.PI / 2, stretch: true }],
  ship: [{ ...SHIP, heading: 'falling', turn: -ASLANT }, { ...SHIP, heading: 'rising', turn: ASLANT - Math.PI }, { ...SHIP, heading: 'vertical', turn: -Math.PI / 2 }],
  // All at one scale, so that a higher level stands taller.
  knight: [1, 2, 3].map(level => ({ ...CORNER, turn: -.3, tilt: deg(12), scale: 148, foot: [64, 119] as const, heading: `level${level}`, piece: `knight_level${level}` })),
  robber: [{ width: 256, height: 256, outline: 9, line: 2.6, turn: -.3, tilt: deg(12) }],
  pirate: [{ width: 256, height: 256, outline: 9, line: 2.6, turn: -.5, tilt: deg(22) }]
};

function normal([x, y, z]: readonly [number, number, number]) { const long = Math.hypot(x, y, z) || 1; return [x / long, y / long, z / long] as const; }

/** Every cell's part colour (its index in `tones`, from 1; 0 is empty) and whether it lies in shade. */
function raster(parts: Part[], view: View) {
  const tones = [...new Set(parts.map(([, tone]) => tone))], { cos, sin } = Math, c = cos(view.turn), s = sin(view.turn), up = cos(view.tilt), down = sin(view.tilt);
  const see = (x: number, y: number, z: number) => { const right = x * c + z * s, near = z * c - x * s; return [right, y * up - near * down, y * down + near * up] as const; };
  const faces = parts.flatMap(([shape, tone]) => {
    const plain = shape.index ? shape.toNonIndexed() : shape, at = plain.getAttribute('position'), lit = plain.getAttribute('normal'), ink = tones.indexOf(tone) + 1;
    return Array.from({ length: at.count / 3 }, (_, i) => ({ ink, spots: [0, 1, 2].map(k => see(at.getX(i * 3 + k), at.getY(i * 3 + k), at.getZ(i * 3 + k))), normals: [0, 1, 2].map(k => [lit.getX(i * 3 + k), lit.getY(i * 3 + k), lit.getZ(i * 3 + k)] as const) }));
  });
  const spots = faces.flatMap(face => face.spots), xs = spots.map(p => p[0]), ys = spots.map(p => p[1]), least = (all: number[]) => all.reduce((a, b) => Math.min(a, b)), most = (all: number[]) => all.reduce((a, b) => Math.max(a, b));
  const [left, right, low, high] = [least(xs), most(xs), least(ys), most(ys)], room = view.outline / 2 + 1.5, fitX = (view.width - 2 * room) / (right - left), fitY = (view.height - 2 * room) / (high - low), fit = Math.min(fitX, fitY);
  const [scaleX, scaleY] = view.scale ? [view.scale, view.scale] : view.stretch ? [fitX, fitY] : [fit, fit];
  const [atX, atY] = view.foot ?? [view.width / 2 - (left + right) / 2 * scaleX, view.height / 2 + (low + high) / 2 * scaleY];
  const wide = view.width * FINE, tall = view.height * FINE, inks = new Uint8Array(wide * tall), shaded = new Uint8Array(wide * tall), depth = new Float32Array(wide * tall).fill(-Infinity);
  for (const { ink, spots: corners, normals } of faces) {
    const [a, b, d] = corners.map(([x, y, near]) => [(atX + x * scaleX) * FINE, (atY - y * scaleY) * FINE, near] as const) as [Point3, Point3, Point3], area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); if (!area) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(tall - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(wide - 1, Math.max(a[0], b[0], d[0])); x++) {
      const px = x + .5, py = y + .5, v = ((px - a[0]) * (d[1] - a[1]) - (py - a[1]) * (d[0] - a[0])) / area, w = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area, u = 1 - v - w; if (u < 0 || v < 0 || w < 0) continue;
      const near = u * a[2] + v * b[2] + w * d[2], cell = y * wide + x; if (near <= depth[cell]!) continue;
      const [nx, ny, nz] = normal([0, 1, 2].map(k => u * normals[0]![k]! + v * normals[1]![k]! + w * normals[2]![k]!) as unknown as Point3);
      depth[cell] = near; inks[cell] = ink; shaded[cell] = nx * c * LIGHT[0] + nz * s * LIGHT[0] + ny * LIGHT[1] + (nz * c - nx * s) * LIGHT[2] < SHADE.below ? 1 : 0;
    }
  }
  return { tones, wide, tall, inks, shaded };
}
type Point3 = readonly [number, number, number];

/** The closed outlines of the cells for which `within` holds: around them clockwise, and around their holes the other way. */
function outlines(wide: number, tall: number, within: (cell: number) => boolean): Spot[][] {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < tall && within(y * wide + x), next = new Map<number, number[]>(), key = (x: number, y: number) => y * (wide + 1) + x;
  const go = (x: number, y: number, toX: number, toY: number) => { const from = key(x, y); (next.get(from) ?? next.set(from, []).get(from)!).push(key(toX, toY)); };
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) if (inside(x, y)) {
    if (!inside(x, y - 1)) go(x, y, x + 1, y); if (!inside(x + 1, y)) go(x + 1, y, x + 1, y + 1); if (!inside(x, y + 1)) go(x + 1, y + 1, x, y + 1); if (!inside(x - 1, y)) go(x, y + 1, x, y);
  }
  const loops: Spot[][] = [];
  for (const start of next.keys()) while (next.get(start)?.length) { const loop: Spot[] = []; let at = start; do { loop.push([at % (wide + 1), Math.floor(at / (wide + 1))]); at = next.get(at)!.pop()!; } while (at !== start); loops.push(loop); }
  return loops.filter(loop => Math.abs(loop.reduce((sum, [x, y], i) => { const [nx, ny] = loop[(i + 1) % loop.length]!; return sum + x * ny - nx * y; }, 0)) / 2 > SPECK);
}
/** Leaves out the points of a line that lie within `STRAY` of it without them. */
function straighten(line: readonly Spot[]): Spot[] {
  const [first, last] = [line[0]!, line.at(-1)!], long = Math.hypot(last[0] - first[0], last[1] - first[1]); let far = 0, split = 0;
  for (let i = 1; i + 1 < line.length; i++) { const [x, y] = line[i]!, off = long ? Math.abs((last[0] - first[0]) * (first[1] - y) - (first[0] - x) * (last[1] - first[1])) / long : Math.hypot(x - first[0], y - first[1]); if (off > far) { far = off; split = i; } }
  return far > STRAY ? [...straighten(line.slice(0, split + 1)).slice(0, -1), ...straighten(line.slice(split))] : [first, last];
}
const number = (value: number) => String(+(value / FINE).toFixed(1));
/** Flat turns become curves, and sharp ones stay corners. */
function pathOf(loops: Spot[][]): string {
  return loops.map(loop => {
    const half = loop.length >> 1, line = [...straighten(loop.slice(0, half + 1)).slice(0, -1), ...straighten([...loop.slice(half), loop[0]!]).slice(0, -1)], count = line.length, mid = (a: Spot, b: Spot): Spot => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (count < 3) return '';
    const say = ([x, y]: Spot) => `${number(x)} ${number(y)}`, sharp = line.map((spot, i) => { const before = line[(i + count - 1) % count]!, after = line[(i + 1) % count]!, [ax, ay, bx, by] = [spot[0] - before[0], spot[1] - before[1], after[0] - spot[0], after[1] - spot[1]];
      return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > SHARP; });
    return `M${say(mid(line[count - 1]!, line[0]!))}${line.map((spot, i) => { const next = (i + 1) % count, halfway = say(mid(spot, line[next]!));
      return sharp[i] ? `L${say(spot)}${sharp[next] ? '' : `L${halfway}`}` : `Q${say(spot)} ${halfway}`; }).join('')}Z`;
  }).join('');
}

/** Follows the outlines once, for a picture in any seat colour. */
function draw(parts: Part[], view: View, ink: string): (paint: string) => string {
  const { tones, wide, tall, inks, shaded } = raster(parts, view), whole = pathOf(outlines(wide, tall, cell => inks[cell]! > 0));
  const areas = tones.map((tone, i) => ({ tone, area: pathOf(outlines(wide, tall, cell => inks[cell] === i + 1)), shade: pathOf(outlines(wide, tall, cell => inks[cell] === i + 1 && shaded[cell] === 1)) })).filter(({ area }) => area);
  return paint => { const hex = (color: { getHexString: () => string }) => `#${color.getHexString()}`;
    return `<svg width="${view.width}" height="${view.height}" viewBox="0 0 ${view.width} ${view.height}" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="${whole}" fill="${ink}" stroke="${ink}" stroke-width="${view.outline}" stroke-linejoin="round"/>
${areas.map(({ tone, area, shade }) => `<path d="${area}" fill="${hex(toneOf(tone, paint))}"/>${shade && `<path d="${shade}" fill="${hex(toneOf(tone, paint).multiplyScalar(SHADE.by))}"/>`}`).join('\n')}
<path d="${areas.map(({ area }) => area).join('')}" stroke="${ink}" stroke-width="${view.line}" stroke-linejoin="round"/>
</svg>
`; };
}

const [onlyKind, onlySkin] = process.argv.slice(2);
for (const [kind, ids] of Object.entries({ ...GAME_SKINS, ...PLAYER_SKINS } as Record<string, readonly string[]>)) for (const id of ids) {
  if ((onlyKind && kind !== onlyKind) || (onlySkin && id !== onlySkin)) continue;
  const folder = new URL(`../assets/skins/${kind}/`, import.meta.url), own = kind in PLAYER_SKINS; mkdirSync(folder, { recursive: true });
  for (const view of VIEWS[kind]!) {
    const model = MODELS[`${view.piece ?? (kind === 'pirate' ? 'pirate_ship' : kind)}_${id}`]; if (!model) continue;
    const picture = draw(model(false), view, own ? INK.player : INK.game), name = [id, view.heading].filter(Boolean).join('_');
    if (own) SEAT_COLORS.forEach((seat, i) => writeFileSync(new URL(`${name}_${seat}.svg`, folder), picture(SEAT_PAINT[i]!))); else writeFileSync(new URL(`${name}.svg`, folder), picture(''));
  }
}
