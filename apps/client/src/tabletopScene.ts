import { Group, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Board } from '@hex/rules';
import type { StandingPiece } from './art';
import { frameOf } from './Board';
import { aim, hull, layOnTable } from './tabletopCamera';
import { diceCup } from './tabletopDice';
import { layHand } from './tabletopHand';
import { buildHarbors } from './tabletopHarbors';
import type { Sitter } from './tabletopPeople';
import { buildPiece, placeOf, type Spots } from './tabletopPieces';
import { ROOM_COLOR, furnish } from './tabletopRoom';
import { laySeats } from './tabletopSeats';
import { seatingOf, spotIn, type Place, type Seating } from './tabletopSeating';
import { openShop } from './tabletopShop';
import { postSign } from './tabletopSign';
import { tileMaker } from './tabletopTiles';
import { HOME, type CameraView } from './useCamera';

/** The 3D table itself: everything that needs three.js, so it is loaded only when the table is first shown. This file joins the parts; each has its own `tabletop*.ts`. */
/** Milliseconds, and how high a piece is lifted on its way. */
const MOVE = { duration: 420, lift: .55 } as const;
/** How far a cardboard figure leans back from upright towards a player looking down on it. */
const LEAN = .45;
/** Pixels of the stage kept free around the table: the buttons lie at its left. */
const MARGIN = { left: 48, right: 8, top: 8, bottom: 8 } as const;
/** Narrower than this for its height, a stage shows the mat first, and the player slides to the rest of the table. */
const UPRIGHT = 1.1;
/**
 * Drawn this many times finer than the screen, which the browser then shrinks: small numbers and prints stay clear from afar. Never more
 * than `pixels` in all, and only as fine as the screen once `patience` moving frames in a row took longer than `slow` milliseconds.
 */
const SHARP = { scale: 2, pixels: 16e6, slow: 40, patience: 8 } as const;
/** Without a graphics card, as in the browser tests, the processor draws: at `SOFT_SCALE` of the screen, or a frame takes most of a second. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i, SOFT_SCALE = .5;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** A box on the table, in board units: `width` along its place, `depth` towards its player, from `bottom` up. */
export interface Block extends Place { width: number; depth: number; bottom?: number; height?: number }
export interface Table3D {
  look: (view: CameraView) => void;
  /** The board, who sits around it (the viewer's place first, then in turn order) and the size of the stage. */
  show: (board: Board, tileArt: Record<string, string>, sitters: readonly Sitter[], stage: { width: number; height: number }) => void;
  /** Where everything lies, once a board is shown. */
  seating: () => Seating | undefined;
  /** Where a block is seen before the player moves the table, in pixels of a stage of this size. */
  firstView: (seating: Seating, stage: { width: number; height: number }, block: Block) => { left: number; top: number; right: number; bottom: number };
  /** Where on the table an element of the page is: the block it is kept over, or the spot below its middle. Nothing for one that is not shown. */
  blockOf: (element: Element) => Block | undefined;
  /** Keeps an element of the page over a block, until the returned function is called. */
  follow: (element: HTMLElement, block: Block) => () => void;
  stand: (pieces: ReadonlyMap<string, StandingPiece>) => void;
  throwDice: ReturnType<typeof diceCup>['throwDice']; inviteRoll: ReturnType<typeof diceCup>['invite']; setSign: ReturnType<typeof postSign>['set'];
  liftCard: ReturnType<typeof layHand>['lift']; flyCard: ReturnType<typeof layHand>['fly'];
  setSeats: ReturnType<typeof laySeats>['set']; setHand: ReturnType<typeof layHand>['set'];
  /** Where the piece under a point of the stage stands, or nothing. */
  pieceAt: (x: number, y: number) => { x: number; y: number } | undefined;
  dispose: () => void;
}

/** Draws on `canvas`, and keeps `plane`, which shows the board's frame at `pixels` a unit, lying on the tiles. Throws where there is no WebGL. */
export function createTable(canvas: HTMLCanvasElement, plane: HTMLElement, pixels: number): Table3D {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const gl = renderer.getContext(), card = gl.getExtension('WEBGL_debug_renderer_info');
  const software = SOFTWARE.test(String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER))); let coarse = software, drawn = 0, late = 0;
  /** Gives the canvas its pixels for the stage it has. */
  const fit = () => {
    const plain = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(software ? SOFT_SCALE : coarse ? plain : Math.max(plain, Math.min(SHARP.scale, Math.sqrt(SHARP.pixels / (stage.width * stage.height)))));
    renderer.setSize(stage.width, stage.height, false);
  };
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(), caster = new Raycaster(); renderer.setClearColor(ROOM_COLOR);
  let view: CameraView | undefined, stage = { width: 0, height: 0 }, seating: Seating | undefined, frame = 0, closed = false;
  const { shop, advance, close } = openShop(scene, camera, draw), { facing, discard, move, stop } = shop;
  const room = furnish(shop), layTiles = tileMaker(shop), dice = diceCup(shop), sign = postSign(shop), seats = laySeats(shop), hand = layHand(shop);

  // The board: rebuilt only when a tile, a number, a harbour or the number of players is another one.
  let printed = '', spots: Spots = { corners: [], edges: [] }, ground = new Group(); scene.add(ground);
  const build = (board: Board, tileArt: Record<string, string>, players: number) => {
    discard(ground); ground = new Group(); scene.add(ground);
    layTiles(ground, board, tileArt); buildHarbors(shop, ground, board);
    spots = { corners: Object.values(board.vertices), edges: Object.values(board.edges).map(edge => { const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: -Math.atan2(b.y - a.y, b.x - a.x) }; }) };
    seating = seatingOf(board, players);
    for (const part of [seats, hand]) part.place(seating);
    room.show(seating); dice.place(seating.dice); sign.place(seating.dice);
  };

  const standing = new Map<string, { group: Group; look: string; x: number; y: number; height: number }>();
  let dealt = false;
  const stand = (pieces: ReadonlyMap<string, StandingPiece>) => {
    if (!seating) return;
    for (const [id, { group }] of standing) if (!pieces.has(id)) { discard(group); stop(group); standing.delete(id); }
    const all = [...pieces.values()];
    for (const [id, piece] of pieces) {
      const look = `${piece.name}:${piece.seat}:${piece.opacity}:${piece.size}:${piece.text}:${piece.paint}:${piece.depth}`, to = placeOf(piece, spots, all); let known = standing.get(id);
      if (known && known.look !== look) { discard(known.group); stop(known.group); standing.delete(id); known = undefined; }
      const group = known?.group ?? buildPiece(piece, shop.pictures, to.height > 0);
      if (!known) { scene.add(group); if (group.userData.faces) facing.add(group); else group.rotation.y = to.angle; }
      else if (known.x === to.x && known.y === to.y && known.height === to.height) continue;
      const from = known ? group.position.clone() : new Vector3(to.x, to.height, to.y), still = group.userData.still || (piece.opacity !== undefined && piece.opacity < 1);
      standing.set(id, { group, look, x: to.x, y: to.y, height: to.height });
      // The first deal, and a piece only being considered, are simply there; later ones are put down by hand.
      if (!dealt || (still && !known)) { group.position.set(to.x, to.height, to.y); continue; }
      move(group, MOVE.duration, t => { const e = easeOut(t); if (!group.userData.faces) group.rotation.y = to.angle;
        group.position.set(from.x + (to.x - from.x) * e, to.height + (known ? Math.sin(Math.PI * e) : 1 - e) * MOVE.lift, from.z + (to.y - from.z) * e); });
    }
    dealt = true; draw();
  };

  const ready = () => view && seating && stage.width && stage.height ? { view, seating } : undefined;
  /** Draws the next frame, and goes on for as long as something moves. A table where nothing happens costs nothing. */
  function draw() { if (!frame && !closed) frame = requestAnimationFrame(render); }
  function render() {
    frame = 0;
    const now = ready(); if (!now) return;
    const time = performance.now(), gap = time - drawn, busy = advance(time);
    late = drawn && gap > SHARP.slow ? late + 1 : 0; drawn = busy ? time : 0;
    if (!coarse && late >= SHARP.patience) { coarse = true; fit(); }
    // Numbers and cardboard figures face the player wherever they walk to.
    const lean = -(Math.PI / 2 - now.view.tilt) * LEAN;
    for (const thing of facing) { thing.rotation.y = now.view.turn; (thing.userData.walk as ((turn: number) => void) | undefined)?.(now.view.turn); if (thing.userData.leans) thing.children[0]!.rotation.x = lean; }
    renderer.render(scene, camera);
    if (busy) draw();
  }

  const followers = new Map<HTMLElement, Block>();
  /** The pixels a block takes on the stage; `behind` when some of it is behind the player. */
  const boxOf = (block: Block, camera: PerspectiveCamera, stage: { width: number; height: number }) => {
    const { width, depth, bottom = 0, height = 0 } = block;
    const ends = [-width / 2, width / 2].flatMap(right => [-depth / 2, depth / 2].flatMap(nearer => { const { x, y } = spotIn(block, right, nearer); return [bottom, bottom + height].map(up => new Vector3(x, up, y).project(camera)); }));
    const xs = ends.map(end => (end.x + 1) / 2 * stage.width), ys = ends.map(end => (1 - end.y) / 2 * stage.height);
    return { xs, ys, left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys), behind: ends.some(end => end.z > 1) };
  };
  const pin = (element: HTMLElement, block: Block) => {
    const { xs, ys, left, top, right, bottom, behind } = boxOf(block, camera, stage);
    // Seen at an angle, the box around a block covers its neighbours too: what takes clicks can be cut to the block itself.
    element.style.setProperty('--block', `polygon(${hull(xs.map((x, i) => [x - left, ys[i]! - top] as const)).map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`);
    Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`, visibility: behind ? 'hidden' : '' });
  };
  const point = (camera: PerspectiveCamera, view: CameraView, seating: Seating, stage: { width: number; height: number }) => {
    const { x, y, width, height } = seating.mat;
    const corners = stage.width / stage.height < UPRIGHT ? [{ x, y }, { x: x + width, y }, { x, y: y + height }, { x: x + width, y: y + height }] : seating.view;
    return aim(camera, view, corners, { x: MARGIN.left, y: MARGIN.top, width: stage.width - MARGIN.left - MARGIN.right, height: stage.height - MARGIN.top - MARGIN.bottom }, stage);
  };
  /** The camera, the flat board and the followers move together at once, so a click right after always finds its spot. */
  const settle = () => {
    const now = ready(); if (!now) return;
    room.look(point(camera, now.view, now.seating, stage), now.view);
    plane.style.transform = layOnTable(camera, origin, pixels, stage); followers.forEach((block, element) => pin(element, block)); draw();
  };
  let origin = { x: 0, y: 0 };

  return {
    look: next => { view = next; settle(); },
    show: (board, tileArt, sitters, size) => {
      const key = JSON.stringify([sitters.length, Object.values(board.hexes).map(hex => [hex.id, hex.terrain, hex.number]), Object.values(board.vertices).filter(v => v.port).map(v => [v.id, v.port]), tileArt]);
      if (key !== printed) { printed = key; origin = frameOf(board); build(board, tileArt, sitters.length); }
      else if (size.width === stage.width && size.height === stage.height) { room.sit(seating!, sitters); return; }
      const resized = size.width !== stage.width || size.height !== stage.height; stage = size; if (resized) fit();
      room.sit(seating!, sitters); settle();
    },
    seating: () => seating,
    firstView: (seating, stage, block) => { const first = new PerspectiveCamera(); point(first, HOME, seating, stage); return boxOf(block, first, stage); },
    blockOf: element => {
      for (const [spot, block] of followers) if (spot.contains(element) || element.contains(spot)) return block;
      const box = element.getBoundingClientRect(), home = canvas.getBoundingClientRect(); if (!box.width || !stage.width) return undefined;
      caster.setFromCamera(new Vector2((box.x + box.width / 2 - home.x) / stage.width * 2 - 1, 1 - (box.y + box.height / 2 - home.y) / stage.height * 2), camera);
      const hit = caster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), new Vector3()); return hit ? { x: hit.x, y: hit.z, turn: 0, width: 0, depth: 0 } : undefined;
    },
    follow: (element, block) => { followers.set(element, block); if (ready()) pin(element, block); return () => { followers.delete(element); }; },
    stand, throwDice: dice.throwDice, inviteRoll: dice.invite, setSign: sign.set, liftCard: hand.lift, flyCard: hand.fly, setSeats: seats.set, setHand: hand.set,
    pieceAt: (x, y) => {
      caster.setFromCamera(new Vector2(x / stage.width * 2 - 1, 1 - y / stage.height * 2), camera);
      let hit = caster.intersectObjects([...standing.values()].map(({ group }) => group))[0]?.object ?? null;
      while (hit && hit.parent !== scene) hit = hit.parent;
      const piece = hit && [...standing.values()].find(({ group }) => group === hit); if (!piece) return undefined;
      const base = new Vector3(piece.x, 0, piece.y).project(camera);
      return { x: (base.x + 1) / 2 * stage.width, y: (1 - base.y) / 2 * stage.height };
    },
    /** Browsers allow only a few 3D pictures at a time, so this one is given back at once. */
    dispose: () => { closed = true; cancelAnimationFrame(frame); sign.dispose(); close(); renderer.dispose(); renderer.forceContextLoss(); }
  };
}
