import { CanvasTexture, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Fog, Group, HemisphereLight, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, Scene, Shape, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Material, type Object3D, type Texture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Board } from '@hex/rules';
import { HEX, art, eventDieArt, type StandingPiece } from './art';
import { NUMBER_DOTS, NUMBER_TOKEN, frameOf, harborsOf } from './Board';
import { DICE_ASSETS, PORT_ASSETS, TERRAIN, TERRAIN_ASSETS } from './constants';
import type { Box } from './seaLayout';
import { aim, layOnTable, type Corners } from './tabletopCamera';
import { DIE_SIDES, DIE_SIZE, buildPiece, dieShape, dieShowing, placeOf, type Spots } from './tabletopPieces';
import type { CameraView } from './useCamera';

/** The 3D table itself: everything that needs three.js, so it is loaded only when the table is first shown. */
const ROOM_COLOR = '#1d120a';
/** Board units. Tile tops are at height 0; the mat they lie on and the wooden table are below. */
const TILE = { thickness: .1, bevel: .018, radius: .985, edge: '#c9a874', rim: '#7b5928', gold: '#f3cc78' } as const;
const MAT = { thickness: .06, border: .45, corner: 1.1, color: '#123c52', trim: '#c79a4b' } as const;
const TABLE = { size: 160, plank: 6 } as const;
const TOKEN = { radius: .3, thickness: .05, y: .36, pixels: 256 } as const;
const PIER = { wood: '#b9772f', width: .1, height: .05, reach: .62 } as const;
const HARBOR_SIZE = .86;
/** Kept in view beside the island, from its right side and its middle: the last improvement stones of Cities & Knights (stones.tsx). */
const STONES_END = { x: 1.1, y: 2.2 } as const;
const PICTURE = 512;
/** Milliseconds, and how high a piece is lifted on its way. */
const MOVE = { duration: 420, lift: .55 } as const;
const ROLL = { duration: 1100, from: { x: 3.4, y: 2.4, z: 3.2 }, turns: 5 } as const;
/** How far a cardboard figure leans back from upright towards a player looking down on it. */
const LEAN = .45;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export interface Table3D {
  look: (view: CameraView) => void;
  /** The board, the size of the stage and the part of it that is free for the island. */
  show: (board: Board, tileArt: Record<string, string>, stage: { width: number; height: number }, room: Box) => void;
  stand: (pieces: ReadonlyMap<string, StandingPiece>) => void;
  /** Shows the dice; they are thrown when `roll` is a new one. */
  throwDice: (values: readonly number[], roll: number) => void;
  /** Where the piece under a point of the stage stands, or nothing. */
  pieceAt: (x: number, y: number) => { x: number; y: number } | undefined;
  dispose: () => void;
}

/** Draws on `canvas`, and keeps `plane`, which shows the board's frame at `pixels` a unit, lying on the tiles. Throws where there is no WebGL. */
export function createTable(canvas: HTMLCanvasElement, plane: HTMLElement, pixels: number): Table3D {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), dusk = new Fog(ROOM_COLOR); scene.fog = dusk; renderer.setClearColor(ROOM_COLOR);
  const camera = new PerspectiveCamera(), caster = new Raycaster();
  let view: CameraView | undefined, stage = { width: 0, height: 0 }, room: Box = { x: 0, y: 0, width: 0, height: 0 }, island: Corners | undefined;
  let frame = 0, closed = false;

  // Pictures: SVG files painted on canvases, because WebGL takes pixels only. Until a file arrives, and if it never does, the plain colour shows.
  const files = new Map<string, Promise<HTMLImageElement | undefined>>();
  const file = (href: string) => files.get(href) ?? files.set(href, new Promise(done => {
    const image = new Image(); image.onload = () => done(image); image.onerror = () => done(undefined); image.src = href; })).get(href)!;
  const textures = new Map<string, Texture>();
  /** Paints at once with what there is (`images` empty), and again when its files are in. */
  const picture = (key: string, width: number, height: number, hrefs: string[], paint: (ink: CanvasRenderingContext2D, images: (HTMLImageElement | undefined)[]) => void): Texture => {
    const known = textures.get(key); if (known) return known;
    const sheet = document.createElement('canvas'); sheet.width = width; sheet.height = height;
    const ink = sheet.getContext('2d', { willReadFrequently: true })!; paint(ink, []);
    const texture = new CanvasTexture(sheet); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8; textures.set(key, texture);
    if (hrefs.length) void Promise.all(hrefs.map(file)).then(images => { if (closed) return; paint(ink, images); texture.needsUpdate = true; draw(); });
    return texture;
  };
  const paddings = new Map<string, number>();
  const pictures = { figure: (href: string, ready: (padding: number) => void) => {
    if (paddings.has(href)) ready(paddings.get(href)!);
    else void file(href).then(() => { if (paddings.has(href)) { ready(paddings.get(href)!); draw(); } });
    return picture(href, PICTURE, PICTURE, [href], (ink, [image]) => {
      if (!image) return;
      ink.drawImage(image, 0, 0, PICTURE, PICTURE);
      const { data } = ink.getImageData(0, 0, PICTURE, PICTURE); let row = PICTURE - 1;
      while (row > 0 && !data.subarray(row * PICTURE * 4, (row + 1) * PICTURE * 4).some((value, i) => i % 4 === 3 && value > 128)) row--;
      paddings.set(href, (PICTURE - 1 - row) / PICTURE);
    });
  } };

  // The room: a warm lamp over the player's left shoulder, and light from everywhere so shadows stay soft.
  const lamp = new DirectionalLight('#ffedd0', 3.4);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -.0004; lamp.shadow.normalBias = .02;
  scene.add(new HemisphereLight('#fff3df', '#7a5432', 1.35), lamp, lamp.target);
  const wood = picture('table', 512, 512, ['/texture_wood.svg'], (ink, [image]) => { ink.fillStyle = '#5a3a20'; ink.fillRect(0, 0, 512, 512); if (image) ink.drawImage(image, 0, 0, 512, 512); });
  wood.wrapS = wood.wrapT = RepeatWrapping; wood.repeat.setScalar(TABLE.size / TABLE.plank);
  const top = new Mesh(new PlaneGeometry(TABLE.size, TABLE.size), new MeshStandardMaterial({ map: wood, roughness: .75 }));
  top.rotation.x = -Math.PI / 2; top.position.y = -TILE.thickness - MAT.thickness; top.receiveShadow = true; scene.add(top);

  /** Frees what a group holds. A shape that is shared is simply sent to the graphics card again; pictures stay. */
  const discard = (object: Object3D) => { object.removeFromParent(); object.traverse(node => { if (node instanceof Mesh) { node.geometry.dispose(); for (const material of [node.material].flat() as Material[]) material.dispose(); } }); };

  const hexShape = new Shape(Array.from({ length: 6 }, (_, i) => { const angle = Math.PI * (i / 3 - 1 / 6), reach = TILE.radius - TILE.bevel; return new Vector2(reach * Math.cos(angle), reach * Math.sin(angle)); }));
  const tileShape = new ExtrudeGeometry(hexShape, { depth: TILE.thickness - 2 * TILE.bevel, bevelThickness: TILE.bevel, bevelSize: TILE.bevel, bevelSegments: 2 });
  const corners = tileShape.getAttribute('position'), print = tileShape.getAttribute('uv');
  for (let i = 0; i < corners.count; i++) print.setXY(i, corners.getX(i) / HEX.width + .5, corners.getY(i) / HEX.height + .5);
  tileShape.rotateX(-Math.PI / 2).translate(0, TILE.bevel - TILE.thickness, 0);
  const tokenShape = new CylinderGeometry(TOKEN.radius, TOKEN.radius, TOKEN.thickness, 40).rotateY(Math.PI / 2).translate(0, TOKEN.thickness / 2, 0);

  const tilePicture = (terrain: Board['hexes'][string]['terrain'], overlay?: string) => {
    const width = Math.round(PICTURE * HEX.width / HEX.height), base = TERRAIN_ASSETS[terrain];
    return picture(`tile:${terrain}:${overlay ?? ''}`, width, PICTURE, [...base ? [base] : [], ...overlay ? [art(overlay)] : []], (ink, images) => {
      ink.fillStyle = TERRAIN[terrain].color; ink.fillRect(0, 0, width, PICTURE);
      for (const image of images) if (image) ink.drawImage(image, 0, 0, width, PICTURE);
      const hex = (inset: number) => { ink.beginPath(); for (let i = 0; i < 6; i++) { const angle = Math.PI * (i / 3 - 1 / 6), reach = PICTURE / 2 * (1 - inset); ink.lineTo(width / 2 + reach * Math.cos(angle), PICTURE / 2 + reach * Math.sin(angle)); } ink.closePath(); };
      if (terrain !== 'sea') { ink.lineJoin = 'round'; for (const [color, line] of [[TILE.rim, .075], [TILE.gold, .04]] as const) { ink.strokeStyle = color; ink.lineWidth = line * PICTURE / 2; hex(.03); ink.stroke(); } return; }
      // Printed waves, the same on every piece of sea.
      ink.strokeStyle = 'rgb(183 228 238 / 34%)'; ink.lineWidth = 5; ink.lineCap = 'round';
      for (const [x, y] of [[.22, .34], [.56, .24], [.62, .52], [.2, .62], [.44, .8]] as const) { const left = x * width, wave = width * .055; ink.beginPath(); ink.moveTo(left, y * PICTURE);
        for (let i = 0; i < 3; i++) ink.quadraticCurveTo(left + wave * (2 * i + 1), y * PICTURE + (i % 2 ? 14 : -14), left + wave * (2 * i + 2), y * PICTURE); ink.stroke(); }
    });
  };
  const tokenPicture = (number: number) => picture(`token:${number}`, TOKEN.pixels, TOKEN.pixels, [], ink => {
    const middle = TOKEN.pixels / 2, unit = middle / TOKEN.radius, hot = number === 6 || number === 8, dots = NUMBER_DOTS[number] ?? 0;
    ink.fillStyle = '#fff6dc'; ink.fillRect(0, 0, TOKEN.pixels, TOKEN.pixels);
    ink.strokeStyle = '#cbb27c'; ink.lineWidth = 6; ink.beginPath(); ink.arc(middle, middle, middle * .9, 0, 7); ink.stroke();
    ink.fillStyle = hot ? '#c8192c' : '#1c2a22'; ink.textAlign = 'center'; ink.font = `800 ${NUMBER_TOKEN.numberSize * .82 * unit}px 'Figtree Variable', sans-serif`;
    ink.fillText(String(number), middle, middle + .085 * unit);
    for (let i = 0; i < dots; i++) { ink.beginPath(); ink.arc(middle + (i - (dots - 1) / 2) * .075 * unit, middle + .175 * unit, .024 * unit, 0, 7); ink.fill(); }
  });

  // The board: rebuilt only when a tile, a number or a harbour is another one.
  let printed = '', spots: Spots = { corners: [], edges: [] }, ground = new Group(); scene.add(ground);
  const turning: Object3D[] = [];
  const build = (board: Board, tileArt: Record<string, string>, stones: boolean) => {
    discard(ground); ground = new Group(); scene.add(ground); turning.length = 0;
    const cardboard = new MeshStandardMaterial({ color: TILE.edge, roughness: .9 }), seaEdge = new MeshStandardMaterial({ color: '#0a5c8c', roughness: .7 });
    const lay = (x: number, y: number, terrain: Board['hexes'][string]['terrain'], overlay?: string) => {
      const sea = terrain === 'sea' && !overlay;
      const tile = new Mesh(tileShape, [new MeshStandardMaterial({ map: tilePicture(terrain, overlay), roughness: sea ? .38 : .72 }), sea ? seaEdge : cardboard]);
      tile.position.set(x, 0, y); tile.receiveShadow = tile.castShadow = true; ground.add(tile);
    };
    const hexes = Object.values(board.hexes);
    for (const cell of board.frame) lay(cell.x, cell.y, 'sea');
    for (const hex of hexes) lay(hex.x, hex.y, hex.terrain, tileArt[hex.id]);
    const paper = new MeshStandardMaterial({ color: '#e9d8ae', roughness: .8 });
    for (const hex of hexes) if (hex.number) {
      const token = new Mesh(tokenShape, [paper, new MeshStandardMaterial({ map: tokenPicture(hex.number), roughness: .7 }), paper]);
      token.position.set(hex.x, 0, hex.y + TOKEN.y); token.castShadow = token.receiveShadow = true; ground.add(token); turning.push(token);
    }
    const plank = new MeshStandardMaterial({ color: PIER.wood, roughness: .8 });
    for (const harbor of harborsOf(board)) {
      for (const end of harbor.ends) {
        const dx = (harbor.x - end.x) * PIER.reach, dy = (harbor.y - end.y) * PIER.reach;
        const pier = new Mesh(new RoundedBoxGeometry(Math.hypot(dx, dy), PIER.height, PIER.width, 1, .015), plank);
        pier.position.set(end.x + dx / 2, PIER.height / 2, end.y + dy / 2); pier.rotation.y = -Math.atan2(dy, dx); pier.castShadow = pier.receiveShadow = true; ground.add(pier);
      }
      const sign = buildPiece({ name: 'harbor', x: harbor.x, y: harbor.y, size: HARBOR_SIZE }, pictures, false, PORT_ASSETS[harbor.port]);
      sign.position.set(harbor.x, 0, harbor.y); ground.add(sign); turning.push(sign);
    }
    const all = [...hexes, ...board.frame], xs = all.map(cell => cell.x), ys = all.map(cell => cell.y), reach = frameOf(board);
    const left = Math.min(reach.x, Math.min(...xs) - 1) - MAT.border, right = Math.max(reach.x + reach.width, Math.max(...xs) + 1) + MAT.border;
    const far = Math.min(reach.y, Math.min(...ys) - 1) - MAT.border, near = Math.max(reach.y + reach.height, Math.max(...ys) + 1) + MAT.border;
    const middle = { x: (left + right) / 2, z: (far + near) / 2 };
    // A cloth mat with a gold trim: three rounded sheets, each a little smaller and on top of the last.
    for (const [layer, color] of [MAT.color, MAT.trim, MAT.color].entries()) {
      const inset = layer * .11 + (layer ? .1 : 0), x = (right - left) / 2 - inset, y = (near - far) / 2 - inset, r = MAT.corner - inset, sheet = new Shape();
      sheet.moveTo(-x + r, -y); sheet.lineTo(x - r, -y); sheet.absarc(x - r, -y + r, r, -Math.PI / 2, 0); sheet.lineTo(x, y - r); sheet.absarc(x - r, y - r, r, 0, Math.PI / 2);
      sheet.lineTo(-x + r, y); sheet.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); sheet.lineTo(-x, -y + r); sheet.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
      const mat = new Mesh(new ExtrudeGeometry(sheet, { depth: MAT.thickness / 2, bevelEnabled: false }), new MeshStandardMaterial({ color, roughness: .95 }));
      mat.rotation.x = -Math.PI / 2; mat.position.set(middle.x, -TILE.thickness - MAT.thickness + layer * .012, middle.z); mat.receiveShadow = true; mat.castShadow = !layer; ground.add(mat);
    }

    const land = Object.values(board.vertices);
    const top = Math.min(...land.map(c => c.y)), bottom = Math.max(...land.map(c => c.y));
    island = stones ? [...land, { x: Math.max(...land.map(c => c.x)) + STONES_END.x, y: (top + bottom) / 2 + STONES_END.y }] : land;
    spots = { corners: land, edges: Object.values(board.edges).map(edge => { const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: -Math.atan2(b.y - a.y, b.x - a.x) }; }) };
    const span = Math.hypot(right - left, near - far) / 2 + 1;
    lamp.position.set(middle.x - span * .75, span * 1.5, middle.z + span * .55); lamp.target.position.set(middle.x, 0, middle.z);
    Object.assign(lamp.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .1, far: span * 4 }); lamp.shadow.camera.updateProjectionMatrix();
    diceSpot.set(Math.max(...land.map(c => c.x)) + .3, 0, bottom + 1.1);
    // On the mat beside a round board, on the sea of a square one.
    diceSpot.y = DIE_SIZE / 2 - (all.some(cell => Math.hypot(cell.x - diceSpot.x, cell.y - diceSpot.z) < 1.1) ? 0 : TILE.thickness);
    settleDice();
  };

  /** Things on their way: each gets its share of the time from 0 to 1, every frame. */
  const moving = new Map<object, { start: number; duration: number; at: (t: number) => void }>();
  const move = (what: object, duration: number, at: (t: number) => void) => {
    if (still()) { moving.delete(what); at(1); } else { at(0); moving.set(what, { start: performance.now(), duration, at }); }
    draw();
  };

  const standing = new Map<string, { group: Group; look: string; x: number; y: number; height: number }>();
  let dealt = false;
  const stand = (pieces: ReadonlyMap<string, StandingPiece>) => {
    if (!island) return;
    for (const [id, { group }] of standing) if (!pieces.has(id)) { discard(group); moving.delete(group); standing.delete(id); }
    const all = [...pieces.values()];
    for (const [id, piece] of pieces) {
      const look = `${piece.name}:${piece.seat}:${piece.opacity}:${piece.size}`, to = placeOf(piece, spots, all); let known = standing.get(id);
      if (known && known.look !== look) { discard(known.group); moving.delete(known.group); standing.delete(id); known = undefined; }
      const group = known?.group ?? buildPiece(piece, pictures, to.height > 0);
      if (!known) { scene.add(group); if (!group.userData.faces) group.rotation.y = to.angle; }
      else if (known.x === to.x && known.y === to.y && known.height === to.height) continue;
      const from = known ? group.position.clone() : new Vector3(to.x, to.height, to.y), ghost = piece.opacity !== undefined && piece.opacity < 1;
      standing.set(id, { group, look, x: to.x, y: to.y, height: to.height });
      // The first deal, and a piece only being considered, are simply there; later ones are put down by hand.
      if (!dealt || (ghost && !known)) { group.position.set(to.x, to.height, to.y); continue; }
      move(group, MOVE.duration, t => { const e = easeOut(t); if (!group.userData.faces) group.rotation.y = to.angle;
        group.position.set(from.x + (to.x - from.x) * e, to.height + (known ? Math.sin(Math.PI * e) : 1 - e) * MOVE.lift, from.z + (to.y - from.z) * e); });
    }
    dealt = true; draw();
  };

  const diceSpot = new Vector3(), dice: { mesh: Mesh; value: number; rest: Quaternion }[] = []; let rolled: number | undefined;
  const dieAt = (i: number) => new Vector3(diceSpot.x + i * DIE_SIZE * 1.35, diceSpot.y, diceSpot.z - i * .18);
  const settleDice = () => dice.forEach(({ mesh, rest }, i) => { if (!moving.has(mesh)) { mesh.position.copy(dieAt(i)); mesh.quaternion.copy(rest); } });
  const cube = dieShape();
  const throwDice = (values: readonly number[], roll: number) => {
    const fresh = rolled !== undefined && roll !== rolled; rolled = roll;
    if (!fresh && values.length === dice.length && values.every((value, i) => dice[i]!.value === value)) return;
    values.forEach((value, i) => {
      // The third die of Cities & Knights has pictures instead of dots.
      const faces = DIE_SIDES.map(side => new MeshStandardMaterial({ roughness: .35, map: picture(`die:${i > 1}:${side}`, 256, 256, [i > 1 ? eventDieArt(side) : DICE_ASSETS[side]!], (ink, [image]) => {
        ink.fillStyle = i > 1 ? '#f4ead2' : '#f4f3f0'; ink.fillRect(0, 0, 256, 256); if (image) ink.drawImage(image, -14, -14, 284, 284); }) }));
      if (!dice[i]) { const mesh = new Mesh(cube, faces); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); dice[i] = { mesh, value, rest: new Quaternion() }; }
      const die = dice[i]!; die.value = value;
      die.rest = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (Math.random() - .5) * 1.1).multiply(dieShowing(value));
      if (!fresh) return;
      const axis = new Vector3(Math.random() - .2, Math.random() * .4, -1).normalize(), spin = new Quaternion();
      move(die.mesh, ROLL.duration + i * 90, t => { const left = 1 - easeOut(t), hop = Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t) ** 1.6;
        die.mesh.position.copy(dieAt(i)).add(new Vector3(ROLL.from.x * left, ROLL.from.y * hop, ROLL.from.z * left));
        die.mesh.quaternion.copy(spin.setFromAxisAngle(axis, left * ROLL.turns * Math.PI)).multiply(die.rest); });
    });
    for (const { mesh } of dice.splice(values.length)) { discard(mesh); moving.delete(mesh); }
    settleDice(); draw();
  };

  /** Draws the next frame, and goes on for as long as something moves. A table where nothing happens costs nothing. */
  function draw() { if (!frame && !closed) frame = requestAnimationFrame(render); }
  function render() {
    frame = 0;
    if (!view || !island || !stage.width || !stage.height || !room.width || !room.height) return;
    const now = performance.now();
    for (const [what, { start, duration, at }] of moving) { const t = Math.min(1, Math.max(0, (now - start) / duration)); at(t); if (t === 1) moving.delete(what); }
    // Numbers and cardboard figures face the player wherever they walk to.
    const lean = -(Math.PI / 2 - view.tilt) * LEAN;
    for (const group of [...turning, ...[...standing.values()].map(({ group }) => group).filter(group => group.userData.faces)]) {
      group.rotation.y = view.turn; if (group.userData.faces) group.children[0]!.rotation.x = lean; }
    renderer.render(scene, camera);
    if (moving.size) draw();
  }
  /** The camera and the flat board move together at once, so a click right after always finds its spot. */
  const settle = () => {
    if (!view || !island || !stage.width || !stage.height || !room.width || !room.height) return;
    const distance = aim(camera, view, island, room, stage); dusk.near = distance * 1.5; dusk.far = distance * 4;
    plane.style.transform = layOnTable(camera, origin, pixels, stage); draw();
  };
  let origin = { x: 0, y: 0 };

  return {
    look: next => { view = next; settle(); },
    show: (board, tileArt, size, free) => {
      const stones = !!plane.querySelector('.stones');
      const key = JSON.stringify([stones, Object.values(board.hexes).map(hex => [hex.id, hex.terrain, hex.number]), Object.values(board.vertices).filter(v => v.port).map(v => [v.id, v.port]), tileArt]);
      const same = JSON.stringify([size, free]) === JSON.stringify([stage, room]);
      if (key === printed && same) return;
      if (size.width !== stage.width || size.height !== stage.height) renderer.setSize(size.width, size.height, false);
      stage = size; room = free;
      if (key !== printed) { printed = key; origin = frameOf(board); build(board, tileArt, stones); }
      settle();
    },
    stand, throwDice,
    pieceAt: (x, y) => {
      caster.setFromCamera(new Vector2(x / stage.width * 2 - 1, 1 - y / stage.height * 2), camera);
      const hit = caster.intersectObjects([...standing.values()].map(({ group }) => group))[0]?.object;
      const piece = hit && [...standing.values()].find(({ group }) => hit.parent === group); if (!piece) return undefined;
      const base = new Vector3(piece.x, 0, piece.y).project(camera);
      return { x: (base.x + 1) / 2 * stage.width, y: (1 - base.y) / 2 * stage.height };
    },
    /** Browsers allow only a few 3D pictures at a time, so this one is given back at once. */
    dispose: () => { closed = true; cancelAnimationFrame(frame); for (const texture of textures.values()) texture.dispose(); renderer.dispose(); renderer.forceContextLoss(); }
  };
}
