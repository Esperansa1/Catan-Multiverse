import { BufferGeometry, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, RingGeometry, Shape, Vector2, type Group, type Material } from 'three';
import { seededRandom, type Board } from '@hex/rules';
import { HEX, art } from './art';
import { NUMBER_DOTS } from './Board';
import { layRelief } from './tabletopRelief';
import type { Shop } from './tabletopShop';

/** The tiles of the 3D table, the sea around them and the number tokens, in board units. The tops of land tiles are at height 0. */
export const TILE = { thickness: .14, bevel: .03, radius: .985, edge: '#a9763c', rim: '#f6dfa6' } as const;
/** The water lies a little lower, so the coast stands out of it. Ships and piers are placed at height 0. */
export const SEA_TOP = -.045;
const SEA = { deep: '#0c72ac', shallow: '#46b9d0', shelf: .75, side: '#0a5486', wave: .011, steps: 4, ripple: 2.6, line: '#a9dcec' } as const;
/** A beach around every land tile, from its foot into the water: reach, height and colour. Between two tiles only its dark inner ring shows, as the gap. */
const SHORE = [[.95, -.05, '#5b3d1e'], [1.005, -.03, '#8a6636'], [1.02, -.018, '#f3dda0'], [1.075, -.032, '#e2c17c'], [1.1, -.034, '#e9fbff'], [1.135, -.036, '#bfeaf2'], [1.17, -.062, '#46b9d0']] as const;
const TOKEN = { radius: .315, thickness: .085, bevel: .03, y: .36, pixels: 256, number: .43, stretch: 1.12, paper: '#fff3d0', side: '#d9b878', hot: '#c4101f', ink: '#161d1a' } as const;
const PICTURE = 512;
/** The painted ground of each tile, by its art or else its terrain: the colour, and its light and dark patches. Relief stands on it, so it stays calm. */
const GROUND: Record<string, { color: string; light: string; dark: string; lines?: 'furrows' | 'ripples' }> = {
  brick: { color: '#d9743f', light: '#ee9a63', dark: '#b9552a' }, lumber: { color: '#3f9a50', light: '#5cb865', dark: '#2a7a3e' }, wool: { color: '#9ccb35', light: '#bfe261', dark: '#7dab22' },
  grain: { color: '#eaaa2b', light: '#f8c957', dark: '#bd7a14', lines: 'furrows' }, ore: { color: '#9aa6b0', light: '#bcc6cd', dark: '#7b8893' }, desert: { color: '#e6cf96', light: '#f6e6b9', dark: '#c9a965', lines: 'ripples' },
  gold: { color: '#f3c62c', light: '#ffe573', dark: '#c98a12' }, fog: { color: '#c9d6df', light: '#e6eef3', dark: '#a5b7c4' },
  tile_lake: { color: '#6cbd45', light: '#92d768', dark: '#4c9a30' }, tile_swamp: { color: '#75823a', light: '#97a552', dark: '#55622a' }, tile_castle: { color: '#6cbd45', light: '#92d768', dark: '#4c9a30' },
  tile_castle_market: { color: '#d8b475', light: '#ecd09a', dark: '#b8904f' }, tile_quarry: { color: '#d2bd97', light: '#e8dabd', dark: '#ae966c' }, tile_glassworks: { color: '#d8b475', light: '#ecd09a', dark: '#b8904f' },
  tile_council: { color: '#d8b475', light: '#ecd09a', dark: '#b8904f' }, tile_spice: { color: '#a9c23f', light: '#c8dc67', dark: '#84992a' }
};
/** This one is sea with fish in it, not land. */
const SHOAL = 'tile_shoal';
type Spot = { x: number; y: number };
/** Lifts a number token off its tile. A board keeps them in `userData.tokens`, by hex. */
export type Token = (height: number) => void;
type Ink = CanvasRenderingContext2D;

/** The ground of a tile, the same for every tile of a kind. Works in hex sides from the middle of the tile. */
function paintGround(ink: Ink, key: string) {
  const { color, light, dark, lines } = GROUND[key]!, random = seededRandom(key.length * 7919 + key.charCodeAt(key.length - 1)), at = () => random.int(2000) / 1000 - 1;
  ink.fillStyle = color; ink.fillRect(-1, -1, 2, 2);
  for (let i = 0; i < 46; i++) { const x = at(), y = at(), reach = .1 + Math.abs(at()) * .22, tone = i % 2 ? light : dark, patch = ink.createRadialGradient(x, y, 0, x, y, reach); patch.addColorStop(0, `${tone}66`); patch.addColorStop(1, `${tone}00`); ink.fillStyle = patch; ink.fillRect(x - reach, y - reach, 2 * reach, 2 * reach); }
  ink.lineCap = 'round';
  if (lines) { const furrows = lines === 'furrows'; ink.lineWidth = furrows ? .028 : .014;
    for (let row = -9; row < 10; row++) { ink.strokeStyle = `${row % 2 ? dark : light}${furrows ? 'aa' : '77'}`; ink.beginPath(); for (let x = -1; x <= 1; x += .1) ink.lineTo(x, row * .105 + (furrows ? .01 * Math.sin(x * 5) : .035 * Math.sin(x * 5 + row * 1.9))); ink.stroke(); } }
  else { ink.lineWidth = .012; for (let i = 0; i < 34; i++) { const x = at(), y = at(); ink.strokeStyle = `${i % 3 ? dark : light}88`; ink.beginPath(); ink.moveTo(x, y); ink.lineTo(x + .012, y - .035); ink.moveTo(x + .014, y); ink.lineTo(x + .04, y - .03); ink.stroke(); } }
  const pool = (x: number, y: number, rx: number, ry: number, water: string, bank: string) => { for (const [grow, paint] of [[.045, bank], [0, water]] as const) { ink.fillStyle = paint; ink.beginPath(); ink.ellipse(x, y, rx + grow, ry + grow, 0, 0, 7); ink.fill(); }
    ink.strokeStyle = 'rgb(255 255 255 / 45%)'; ink.lineWidth = .02; ink.beginPath(); ink.ellipse(x, y, rx * .72, ry * .68, 0, 3.5, 4.6); ink.stroke(); };
  if (key === 'tile_lake') pool(0, 0, .56, .43, '#2f9fd6', '#e3cf94');
  if (key === 'tile_swamp') for (const [x, y, rx, ry] of [[-.4, .12, .2, .12], [.42, .2, .17, .11], [.1, .72, .2, .09]] as const) pool(x, y, rx, ry, '#3f7a6a', '#4d5a24');
  if (key === 'tile_castle' || key === 'tile_council') { ink.strokeStyle = '#ead6a4'; ink.lineWidth = .17; ink.beginPath(); ink.moveTo(0, -.2); ink.bezierCurveTo(-.12, .2, .16, .4, 0, .95); ink.stroke(); }
}

/** One sheet of water over all sea hexes: small swells that run on from hex to hex, lighter near land and over shoals, and still at the shore. */
function water(cells: readonly Spot[], land: readonly Spot[], shoals: readonly Spot[]) {
  const spots: number[] = [], colors: number[] = [], prints: number[] = [], normals: number[] = [], deep = new Color(SEA.deep), shallow = new Color(SEA.shallow);
  /** How far a spot is outside a hex, or less than nothing inside it. */
  const away = (x: number, y: number, hex: Spot) => Math.max(...[0, 1, 2].map(i => Math.abs((x - hex.x) * Math.cos(i * Math.PI / 3) + (y - hex.y) * Math.sin(i * Math.PI / 3)))) - HEX.width / 2;
  const swell = (x: number, y: number) => .5 * Math.sin(2.3 * x + 1.1 * y) + .5 * Math.sin(-1.3 * x + 2.9 * y + 1), nudge = .01;
  for (const cell of cells) {
    const near = land.filter(hex => Math.hypot(hex.x - cell.x, hex.y - cell.y) < 3), shoal = shoals.includes(cell);
    const spot = (x: number, y: number) => {
      const calm = Math.max(0, Math.min(SEA.shelf, ...near.map(hex => away(x, y, hex)))) / SEA.shelf, rise = SEA.wave * calm;
      const right = rise * (swell(x + nudge, y) - swell(x - nudge, y)) / (2 * nudge), down = rise * (swell(x, y + nudge) - swell(x, y - nudge)) / (2 * nudge), long = Math.hypot(right, down, 1);
      spots.push(x, SEA_TOP + rise * swell(x, y), y); normals.push(-right / long, 1 / long, -down / long); prints.push(x / SEA.ripple, y / SEA.ripple);
      colors.push(...shallow.clone().lerp(deep, (shoal ? Math.min(calm, 1 + away(x, y, cell) / (HEX.width / 2)) : calm) ** .7).toArray());
    };
    for (let side = 0; side < 6; side++) {
      const [a, b] = [side, side + 1].map(i => ({ x: Math.cos(Math.PI * (i / 3 - 1 / 6)) / SEA.steps, y: Math.sin(Math.PI * (i / 3 - 1 / 6)) / SEA.steps })) as [Spot, Spot];
      const at = (i: number, j: number) => spot(cell.x + a.x * i + b.x * j, cell.y + a.y * i + b.y * j);
      for (let i = 0; i < SEA.steps; i++) for (let j = 0; i + j < SEA.steps; j++) { at(i, j); at(i, j + 1); at(i + 1, j); if (i + j + 1 < SEA.steps) { at(i + 1, j); at(i, j + 1); at(i + 1, j + 1); } }
    }
  }
  const sheet = new BufferGeometry();
  for (const [name, values, size] of [['position', spots, 3], ['normal', normals, 3], ['color', colors, 3], ['uv', prints, 2]] as const) sheet.setAttribute(name, new Float32BufferAttribute(values, size));
  return sheet;
}
/** The rings of `SHORE` around a hex, with its corners rounded off. */
function shoreShape() {
  const around = 24, spots: number[] = [], colors: number[] = [], half = HEX.width / 2;
  const at = (ring: number, step: number) => { const [reach, height, color] = SHORE[ring]!, angle = step / around * Math.PI * 2;
    // Corners point away at every sixth of the way around, starting at the viewer's side.
    const fromSide = Math.abs(angle % (Math.PI / 3) - Math.PI / 6), far = Math.min(half / Math.cos(fromSide) * reach, 1 + (reach - 1) * .6);
    spots.push(Math.sin(angle) * far, height, Math.cos(angle) * far); colors.push(...new Color(color).toArray()); };
  for (let ring = 0; ring + 1 < SHORE.length; ring++) for (let step = 0; step < around; step++) { at(ring, step); at(ring + 1, step); at(ring, step + 1); at(ring, step + 1); at(ring + 1, step); at(ring + 1, step + 1); }
  const shape = new BufferGeometry(); shape.setAttribute('position', new Float32BufferAttribute(spots, 3)); shape.setAttribute('color', new Float32BufferAttribute(colors, 3)); shape.computeVertexNormals();
  return shape;
}

export function tileMaker({ picture, facing }: Shop) {
  const hexShape = new Shape(Array.from({ length: 6 }, (_, i) => { const angle = Math.PI * (i / 3 - 1 / 6), reach = TILE.radius - TILE.bevel; return new Vector2(reach * Math.cos(angle), reach * Math.sin(angle)); }));
  const tileShape = new ExtrudeGeometry(hexShape, { depth: TILE.thickness - 2 * TILE.bevel, bevelThickness: TILE.bevel, bevelSize: TILE.bevel, bevelSegments: 2 });
  const corners = tileShape.getAttribute('position'), print = tileShape.getAttribute('uv');
  for (let i = 0; i < corners.count; i++) print.setXY(i, corners.getX(i) / HEX.width + .5, corners.getY(i) / HEX.height + .5);
  tileShape.rotateX(-Math.PI / 2).translate(0, TILE.bevel - TILE.thickness, 0);
  const seaBottom = SEA_TOP - SEA.wave, seaBody = new CylinderGeometry(1, 1, TILE.thickness + seaBottom, 6).translate(0, (seaBottom - TILE.thickness) / 2, 0), seaLine = new RingGeometry(.975, 1, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2), shore = shoreShape();
  const { radius, thickness, bevel } = TOKEN, bend = Array.from({ length: 3 }, (_, i) => new Vector2(radius - bevel + bevel * Math.cos(i * Math.PI / 4), thickness - bevel + bevel * Math.sin(i * Math.PI / 4)));
  const tokenShape = new LatheGeometry([new Vector2(radius, 0), ...bend, new Vector2(0, thickness)], 28), tokenFace = new CircleGeometry(radius - bevel * .4, 28).rotateX(-Math.PI / 2).translate(0, thickness + .001, 0);

  const tilePicture = (key: string, overlay?: string) => {
    const width = Math.round(PICTURE * HEX.width / HEX.height);
    return picture(`tile:${key}:${overlay ?? ''}`, width, PICTURE, overlay ? [art(overlay)] : [], (ink, images) => {
      ink.save(); ink.translate(width / 2, PICTURE / 2); ink.scale(PICTURE / 2, PICTURE / 2);
      paintGround(ink, key);
      for (const image of images) if (image) ink.drawImage(image, -HEX.width / 2, -1, HEX.width, HEX.height);
      // Darker towards the edge, then a light rim, so each tile reads as one block.
      ink.lineJoin = 'round'; ink.beginPath(); for (let i = 0; i < 6; i++) { const angle = Math.PI * (i / 3 - 1 / 6); ink.lineTo(.965 * Math.cos(angle), .965 * Math.sin(angle)); } ink.closePath();
      for (const [color, line] of [['rgb(60 30 0 / 9%)', .3], ['rgb(60 30 0 / 14%)', .16], ['rgb(60 30 0 / 45%)', .095], [TILE.rim, .07]] as const) { ink.strokeStyle = color; ink.lineWidth = line; ink.stroke(); }
      ink.restore();
    });
  };
  const tokenPicture = (number: number) => picture(`token:${number}`, TOKEN.pixels, TOKEN.pixels, [], ink => {
    const middle = TOKEN.pixels / 2, unit = middle / TOKEN.radius, hot = number === 6 || number === 8, dots = NUMBER_DOTS[number] ?? 0;
    ink.fillStyle = TOKEN.paper; ink.fillRect(0, 0, TOKEN.pixels, TOKEN.pixels);
    // Seen at a slant a number looks lower than it is, so it is drawn taller.
    ink.fillStyle = hot ? TOKEN.hot : TOKEN.ink; ink.textAlign = 'center'; ink.save(); ink.translate(middle, middle + .085 * unit); ink.scale(1, TOKEN.stretch);
    ink.font = `900 ${TOKEN.number * unit}px 'Figtree Variable', sans-serif`; ink.fillText(String(number), 0, 0, TOKEN.radius * 1.62 * unit); ink.restore();
    for (let i = 0; i < dots; i++) { ink.beginPath(); ink.arc(middle + (i - (dots - 1) / 2) * .082 * unit, middle + .18 * unit, .03 * unit, 0, 7); ink.fill(); }
  });
  /** Ripples as grey heights. They repeat without a seam: every wave fits the sheet a whole number of times. */
  const ripples = () => {
    const size = 256, sheet = picture('ripples', size, size, [], ink => { const heights = ink.createImageData(size, size), step = 2 * Math.PI / size;
      for (let i = 0; i < size * size; i++) { const x = i % size * step, y = Math.floor(i / size) * step, rise = Math.sin(3 * x + 5 * y + Math.sin(2 * x - y)) + Math.sin(-4 * x + 7 * y + 1.3 * Math.sin(3 * x)) + .6 * Math.sin(9 * x + 4 * y + 2 * Math.sin(2 * y)), grey = 128 + rise * 45; heights.data.set([grey, grey, grey, 255], i * 4); }
      ink.putImageData(heights, 0, 0); });
    sheet.wrapS = sheet.wrapT = RepeatWrapping; return sheet;
  };

  /** Lays all tiles and tokens of a board in `ground`, in jobs for `soon`. */
  return (ground: Group, board: Board, tileArt: Record<string, string>, soon: (job: () => void) => void) => {
    /** One shape at many spots, drawn at once. */
    const spread = (shape: BufferGeometry, material: Material | Material[], spots: readonly Spot[], height = 0) => { const mesh = new InstancedMesh(shape, material, spots.length); mesh.receiveShadow = true; ground.add(mesh); spots.forEach(({ x, y }, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, height, y))); return mesh; };
    const hexes = Object.values(board.hexes), isWater = (hex: (typeof hexes)[number]) => tileArt[hex.id] === SHOAL || (hex.terrain === 'sea' && !tileArt[hex.id]);
    const land = hexes.filter(hex => !isWater(hex)), open = hexes.filter(isWater), cells = [...board.frame, ...open], numbered = hexes.filter(hex => hex.number);

    // Art that is a ground of its own replaces the terrain's; any other, such as a river, is drawn over it.
    const kinds = new Map<string, Spot[]>();
    for (const hex of land) { const named = tileArt[hex.id], look = !named ? hex.terrain : GROUND[named] ? named : `${hex.terrain}:${named}`; kinds.set(look, [...kinds.get(look) ?? [], hex]); }
    const wood = new MeshStandardMaterial({ color: TILE.edge, roughness: .7 });
    for (const [look, spots] of kinds) soon(() => { const [key, overlay] = look.split(':'); spread(tileShape, [new MeshStandardMaterial({ map: tilePicture(key!, overlay), roughness: .82 }), wood], spots).castShadow = true; });
    if (cells.length) soon(() => {
      spread(shore, new MeshStandardMaterial({ vertexColors: true, roughness: .9 }), land);
      const sheet = new Mesh(water(cells, land, open.filter(hex => tileArt[hex.id])), new MeshStandardMaterial({ vertexColors: true, roughness: .26, bumpMap: ripples(), bumpScale: 1.2 })); sheet.receiveShadow = true; sheet.renderOrder = 1; ground.add(sheet);
      // Its top touches the troughs of the waves: the offset keeps it under them.
      spread(seaBody, new MeshStandardMaterial({ color: SEA.side, roughness: .6, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }), cells).renderOrder = 2;
      // Only sea that ships sail on shows its edges.
      if (open.length) spread(seaLine, new MeshStandardMaterial({ color: SEA.line, transparent: true, opacity: .4, depthWrite: false }), open, SEA_TOP + SEA.wave);
    });
    const barbarians = Object.values(tileArt).includes('tile_castle');
    layRelief(ground, hexes.map(hex => ({ ...hex, art: tileArt[hex.id], barbarians, height: isWater(hex) ? SEA_TOP : 0 })), soon);

    if (!numbered.length) return;
    const discs = spread(tokenShape, new MeshStandardMaterial({ color: TOKEN.side, roughness: .6 }), numbered.map(({ x, y }) => ({ x, y: y + TOKEN.y }))); discs.castShadow = true;
    const tokens = new Map<string, Token>(); ground.userData.tokens = tokens;
    soon(() => { for (const [i, hex] of numbered.entries()) {
      const face = new Mesh(tokenFace, new MeshStandardMaterial({ map: tokenPicture(hex.number!), roughness: .75 }));
      face.position.set(hex.x, 0, hex.y + TOKEN.y); face.receiveShadow = true; ground.add(face); facing.add(face);
      // The discs are one mesh, so each is lifted by its number in it.
      tokens.set(hex.id, height => { face.position.y = height; discs.setMatrixAt(i, new Matrix4().makeTranslation(hex.x, height, hex.y + TOKEN.y)); discs.instanceMatrix.needsUpdate = true; });
    } });
  };
}
