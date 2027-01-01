import { BackSide, DoubleSide, Group, InstancedMesh, Mesh, MeshDepthMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, ShaderLib, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import type { Board } from '@hex/rules';
import type { StandingPiece } from './art';
import { frameOf } from './Board';
import { aim, freeRoom, hull, layOnTable } from './tabletopCamera';
import { diceCup } from './tabletopDice';
import { layHand } from './tabletopHand';
import { buildHarbors } from './tabletopHarbors';
import type { Sitter } from './tabletopPeople';
import { STEPS, newPace } from './tabletopPace';
import { buildPiece, placeOf, replaced, type Spots } from './tabletopPieces';
import { ROOM_COLOR, furnish } from './tabletopRoom';
import { laySeats } from './tabletopSeats';
import { seatingOf, spotIn, type Place, type Seating } from './tabletopSeating';
import { openShop } from './tabletopShop';
import { postSign } from './tabletopSign';
import { tileMaker, type Token } from './tabletopTiles';
import { HOME, homeOf, type CameraView } from './useCamera';

/** The 3D table itself: everything that needs three.js, so it is loaded only when the table is first shown. This file joins the parts; each has its own `tabletop*.ts`. */
/** Milliseconds, and how high a piece is lifted on its way. */
const MOVE = { duration: 420, lift: .55 } as const;
/** A new piece is dropped, bounces once and rests; the tokens of a number that was rolled hop twice. */
const DROP = { duration: 560, lift: .8, lands: .55, bounce: .14 } as const, HOP = { duration: 900, lift: .3, wait: 1250 } as const;
/** How far a cardboard figure leans back from upright towards a player looking down on it. */
const LEAN = .45;
/**
 * The table is drawn `scale` times finer than the screen, which the browser then shrinks: small numbers and prints stay clear from afar. Never
 * more than `pixels` in all. A computer too slow for that draws as fine as the screen, and coarser yet while something moves (tabletopPace.ts).
 */
const SHARP = { scale: 2, pixels: 16e6 } as const;
/** The table rests this many milliseconds after a movement. */
const CALM = 160;
/** Milliseconds of a frame that may go to sending pictures to the graphics card while the table is laid. */
const UPLOAD = 12;
const WISH = { alpha: true, powerPreference: 'high-performance' } as const;
/** Software that draws in place of a graphics card. Browsers do not always own up to it when asked. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i;
let software: boolean | undefined;
/** Whether the processor has to draw, as in the browser tests. Asked of a canvas of its own, because a canvas cannot change its mind about smooth edges. */
function drawsItself() {
  const gl = document.createElement('canvas').getContext('webgl2', { ...WISH, failIfMajorPerformanceCaveat: true }); if (!gl) return true;
  const card = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return SOFTWARE.test(name);
}
/** What this computer has shown so far, kept for the next time the table is laid. */
const pace = newPace(navigator.hardwareConcurrency);

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const dropped = (t: number) => t < DROP.lands ? DROP.lift * (1 - (t / DROP.lands) ** 2) : DROP.bounce * Math.sin(Math.PI * (t - DROP.lands) / (1 - DROP.lands));

/** A box on the table, in board units: `width` along its place, `depth` towards its player, from `bottom` up. */
export interface Block extends Place { width: number; depth: number; bottom?: number; height?: number }
export interface Table3D {
  look: (view: CameraView) => void;
  /** The board, who sits around it (the viewer's place first, then in turn order) and the size of the stage; `upright` as for `seatingOf`. */
  show: (board: Board, tileArt: Record<string, string>, sitters: readonly Sitter[], stage: { width: number; height: number }, upright: boolean) => void;
  /** Where everything lies, once a board is shown. */
  seating: () => Seating | undefined;
  /** Where a block is seen before the player moves the table, in pixels of a stage of this size. */
  firstView: (seating: Seating, stage: { width: number; height: number }, block: Block) => { left: number; top: number; right: number; bottom: number };
  /** Where on the table an element of the page is: the block it is kept over, or the spot below its middle. Nothing for one that is not shown. */
  blockOf: (element: Element) => Block | undefined;
  /** Keeps an element of the page over a block, until the returned function is called. */
  follow: (element: HTMLElement, block: Block) => () => void;
  stand: (pieces: ReadonlyMap<string, StandingPiece>) => void;
  pay: (hexes: readonly string[]) => void;
  throwDice: ReturnType<typeof diceCup>['throwDice']; inviteRoll: ReturnType<typeof diceCup>['invite']; setSign: ReturnType<typeof postSign>['set'];
  liftCard: ReturnType<typeof layHand>['lift']; flyCard: ReturnType<typeof layHand>['fly'];
  setSeats: ReturnType<typeof laySeats>['set']; setHand: ReturnType<typeof layHand>['set'];
  /** Where the piece under a point of the stage stands, or nothing. */
  pieceAt: (x: number, y: number) => { x: number; y: number } | undefined;
  dispose: () => void;
}

/** Draws on `canvas`, and keeps `plane`, which shows the board's frame at `pixels` a unit, lying on the tiles. Tells `shown` once the first picture is there. Throws where there is no WebGL. */
export function createTable(canvas: HTMLCanvasElement, plane: HTMLElement, pixels: number, shown: () => void): Table3D {
  // Smoothing edges costs a processor that draws in place of a graphics card too much.
  const context = canvas.getContext('webgl2', { ...WISH, antialias: !(software ??= drawsItself()) });
  if (!context) throw new Error('No WebGL');
  const renderer = new WebGLRenderer({ canvas, context });
  // Asking for them makes the page wait for the graphics card.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !software; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  // No shadows for software, and the simpler light of three.js, without shine: the processor works that out twice as fast. It takes the same materials.
  if (software) ShaderLib.physical.fragmentShader = `#undef STANDARD\n${ShaderLib.lambert.fragmentShader}`;
  const scene = new Scene(), camera = new PerspectiveCamera(), caster = new Raycaster(); renderer.setClearColor(ROOM_COLOR);
  let view: CameraView | undefined, stage = { width: 0, height: 0 }, seating: Seating | undefined, closed = false;
  const { shop, advance, close } = openShop(scene, camera, draw, software ? 1 : 8), { facing, discard, move, stop } = shop;
  const room = furnish(shop), layTiles = tileMaker(shop), dice = diceCup(shop), sign = postSign(shop), seats = laySeats(shop), hand = layHand(shop);

  // The board: rebuilt only when a tile, a number, a harbour or the number of players is another one.
  let printed = '', jobs: (() => void)[] = [], spots: Spots = { corners: [], edges: [] }, ground = new Group(); scene.add(ground);
  /** Does a part of the board now, or, before the first picture is there, in one of the next frames, so that the page can answer meanwhile. */
  const soon = (job: () => void) => { if (open) job(); else jobs.push(job); };
  const build = (board: Board, tileArt: Record<string, string>, players: number, upright: boolean) => {
    for (const lift of (ground.userData.tokens as Map<string, Token> | undefined)?.values() ?? []) stop(lift);
    discard(ground); ground = new Group(); scene.add(ground); jobs = [];
    layTiles(ground, board, tileArt, soon); soon(() => buildHarbors(shop, ground, board));
    spots = { corners: Object.values(board.vertices), edges: Object.values(board.edges).map(edge => { const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: -Math.atan2(b.y - a.y, b.x - a.x) }; }) };
    seating = seatingOf(board, players, upright);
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
      group.visible = !replaced(piece, spots, all);
      if (!known) { scene.add(group); if (group.userData.faces) facing.add(group); else group.rotation.y = to.angle; }
      else if (known.x === to.x && known.y === to.y && known.height === to.height) continue;
      const from = known ? group.position.clone() : new Vector3(to.x, to.height, to.y), still = group.userData.still || (piece.opacity !== undefined && piece.opacity < 1);
      standing.set(id, { group, look, x: to.x, y: to.y, height: to.height });
      // The first deal, and a piece only being considered, are simply there; later ones are put down by hand.
      if (!dealt || (still && !known)) { group.position.set(to.x, to.height, to.y); continue; }
      move(group, known ? MOVE.duration : DROP.duration, t => { const e = easeOut(t); if (!group.userData.faces) group.rotation.y = to.angle;
        group.position.set(from.x + (to.x - from.x) * e, to.height + (known ? Math.sin(Math.PI * e) * MOVE.lift : dropped(t)), from.z + (to.y - from.z) * e); });
    }
    dealt = true; draw();
  };

  /** The tokens of these hexes hop, once the dice have landed. */
  const pay = (hexes: readonly string[]) => {
    const tokens = ground.userData.tokens as Map<string, Token> | undefined, whole = HOP.wait + HOP.duration;
    for (const hex of hexes) { const lift = tokens?.get(hex); if (lift) move(lift, whole, t => { const hop = Math.max(0, (t * whole - HOP.wait) / HOP.duration); lift(Math.abs(Math.sin(2 * Math.PI * hop)) * (1 - hop / 2) * HOP.lift); }); }
  };

  const ready = () => view && seating && stage.width && stage.height ? { view, seating } : undefined;
  // `coarse` while something moves. What happened since the last frame: something on the table changed, or the player looks another way; `moved` when that frame was one of a movement.
  let frame = 0, pause = 0, coarse = false, changed = false, looked = false, moved = false, sweeping = false, last = 0, turned = '', shades = true, open = false;
  /** Without a graphics card, a frame as fine as the screen takes most of a second. */
  const atRest = software ? 3 : 1; if (software) pace.step = Math.max(pace.step, atRest);
  const wanted = () => {
    const plain = Math.min(devicePixelRatio, 2), step = coarse ? pace.step : Math.min(pace.step, atRest);
    return step ? plain * STEPS[step - 1]! : Math.max(plain, Math.min(SHARP.scale, Math.sqrt(SHARP.pixels / (stage.width * stage.height))));
  };
  /** Draws the next frame, and goes on for as long as something moves. A table where nothing happens costs nothing. */
  function ask() { if (!frame && !closed) frame = requestAnimationFrame(render); }
  function draw() { changed = true; ask(); }
  const rest = () => { coarse = false; if (shades || wanted() !== renderer.getPixelRatio()) draw(); };
  function render(time: number) {
    frame = 0;
    const now = ready(); if (!now || !compiled()) return;
    const busy = advance(performance.now()), moving = busy || looked;
    if (moved) pace.frame(time - last); moved = moving; last = time; coarse ||= moving;
    if (moving || changed) { paint(now, looked && !changed && !busy); clearTimeout(pause); if (coarse) pause = window.setTimeout(rest, CALM); }
    if (!looked && astray) pinAll();
    sweeping = looked; changed = looked = false;
    // Once more after the last movement, to see how long its frame took.
    if (moving) ask();
  }
  const gl = renderer.getContext() as WebGL2RenderingContext; let finished: WebGLSync | undefined;
  let programs: { isReady: () => boolean }[] | undefined; const prints = new Set<Texture>();
  /** Graphics cards take a second or more for their programs. They are asked for all at once, and the page goes on meanwhile. */
  function compiled() {
    const start = performance.now();
    if (finished) {
      if (gl.clientWaitSync(finished, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(ask, 20); return false; }
      finished = undefined; shown();
    }
    if (open) return true;
    if (jobs.length) { do jobs.shift()!(); while (jobs.length && performance.now() - start < UPLOAD); ask(); return false; }
    // Without the flush the last of them may lie unsent for seconds.
    if (!programs) { renderer.compile(scene, camera); if (!software) askForShadows(); gl.flush(); programs = renderer.info.programs as unknown as typeof programs;
      scene.traverse(node => { if (node instanceof Mesh) for (const { map } of [node.material].flat() as MeshStandardMaterial[]) if (map) prints.add(map); }); }
    // Meanwhile the pictures are sent, a few at a time, so the first frame need not send them all.
    for (const print of prints) { if (performance.now() - start > UPLOAD) break; renderer.initTexture(print); prints.delete(print); }
    if (!prints.size && programs!.every(program => program.isReady())) return true;
    setTimeout(ask, 20); return false;
  }
  /** three.js asks for the programs that draw shadows one by one, and waits for each, in the first picture. It finds them ready when the same ones were asked for before. */
  function askForShadows() {
    const kinds = new Map<string, Mesh>(), sheet = new WebGLRenderTarget(1, 1);
    scene.traverse(node => { if (node instanceof Mesh && node.castShadow) for (const { map, side } of [node.material].flat() as MeshStandardMaterial[]) {
      const key = [node instanceof InstancedMesh && (node.instanceColor ? 'shades' : 'many'), !!map, side].join(); if (kinds.has(key)) continue;
      const twin = node.clone(false); twin.material = new MeshDepthMaterial({ map, side: side === DoubleSide ? side : BackSide }); kinds.set(key, twin); } });
    const { fog } = scene; scene.fog = null; renderer.setRenderTarget(sheet); renderer.compile(new Group().add(...kinds.values()), camera, scene); renderer.setRenderTarget(null); scene.fog = fog; sheet.dispose();
  }
  function paint(now: { view: CameraView }, onlyLooked: boolean) {
    const ratio = wanted(), way = `${now.view.turn}:${now.view.tilt}`; if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
    // Shadows are drawn again only when something that casts one has moved. What faces the player moves when they walk around the table.
    if (!onlyLooked || way !== turned) shades = true; turned = way;
    if (shades && !(coarse && pace.shadowsWait)) { renderer.shadowMap.needsUpdate = true; shades = false; }
    // Numbers and cardboard figures face the player wherever they walk to, and signs tip back for one who looks down on them.
    const lean = -(Math.PI / 2 - now.view.tilt) * LEAN, tip = Math.min(0, now.view.tilt - HOME.tilt);
    for (const thing of facing) { thing.rotation.y = now.view.turn; (thing.userData.walk as ((turn: number) => void) | undefined)?.(now.view.turn); if (thing.userData.leans) thing.children[0]!.rotation.x = lean; else if (thing.userData.tips) thing.children[0]!.rotation.x = tip; }
    renderer.render(scene, camera);
    // Showing it sooner makes the page wait for the graphics card, or a second for the software in place of one.
    if (!open) { open = true; finished = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!; gl.flush(); ask(); }
  }

  const followers = new Map<HTMLElement, Block>(); let astray = false;
  /** The pixels a block takes on the stage; `behind` when some of it is behind the player. */
  const boxOf = (block: Block, camera: PerspectiveCamera, stage: { width: number; height: number }) => {
    const { width, depth, bottom = 0, height = 0, scale = 1 } = block;
    const ends = [-width / 2, width / 2].flatMap(right => [-depth / 2, depth / 2].flatMap(nearer => { const { x, y } = spotIn(block, right, nearer); return [bottom, bottom + height * scale].map(up => new Vector3(x, up, y).project(camera)); }));
    const xs = ends.map(end => (end.x + 1) / 2 * stage.width), ys = ends.map(end => (1 - end.y) / 2 * stage.height);
    return { xs, ys, left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys), behind: ends.some(end => end.z > 1) };
  };
  const pin = (element: HTMLElement, block: Block) => {
    const { xs, ys, left, top, right, bottom, behind } = boxOf(block, camera, stage);
    // Seen at an angle, the box around a block covers its neighbours too: what takes clicks can be cut to the block itself.
    element.style.setProperty('--block', `polygon(${hull(xs.map((x, i) => [x - left, ys[i]! - top] as const)).map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`);
    Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`, visibility: behind ? 'hidden' : '' });
  };
  const pinAll = () => { astray = false; followers.forEach((block, element) => pin(element, block)); };
  const point = (camera: PerspectiveCamera, view: CameraView, seating: Seating, stage: { width: number; height: number }) => {
    return aim(camera, view, seating.view, freeRoom(stage), stage);
  };
  /**
   * The camera, the flat board and the followers move together at once, so a click right after always finds its spot. Only the later frames of
   * a long movement leave the followers for its end (`render`): nobody sees or clicks them meanwhile, and laying out dozens took a third of the frame.
   */
  const settle = () => {
    const now = ready(); if (!now) return;
    room.look(point(camera, now.view, now.seating, stage), now.view);
    plane.style.transform = layOnTable(camera, origin, pixels, stage); if (sweeping) astray = true; else pinAll(); looked = true; ask();
  };
  let origin = { x: 0, y: 0 };

  return {
    look: next => { view = next; settle(); },
    show: (board, tileArt, sitters, size, upright) => {
      const key = JSON.stringify([upright, sitters.length, Object.values(board.hexes).map(hex => [hex.id, hex.terrain, hex.number]), Object.values(board.vertices).filter(v => v.port).map(v => [v.id, v.port]), tileArt]);
      if (key !== printed) { printed = key; origin = frameOf(board); build(board, tileArt, sitters.length, upright); }
      else if (size.width === stage.width && size.height === stage.height) { room.sit(seating!, sitters); return; }
      const resized = size.width !== stage.width || size.height !== stage.height; stage = size; if (resized) renderer.setSize(stage.width, stage.height, false);
      room.sit(seating!, sitters); changed = true; settle();
    },
    seating: () => seating,
    firstView: (seating, stage, block) => { const first = new PerspectiveCamera(); point(first, homeOf(stage), seating, stage); return boxOf(block, first, stage); },
    blockOf: element => {
      for (const [spot, block] of followers) if (spot.contains(element) || element.contains(spot)) return block;
      const box = element.getBoundingClientRect(), home = canvas.getBoundingClientRect(); if (!box.width || !stage.width) return undefined;
      caster.setFromCamera(new Vector2((box.x + box.width / 2 - home.x) / stage.width * 2 - 1, 1 - (box.y + box.height / 2 - home.y) / stage.height * 2), camera);
      const hit = caster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), new Vector3()); return hit ? { x: hit.x, y: hit.z, turn: 0, width: 0, depth: 0 } : undefined;
    },
    follow: (element, block) => { followers.set(element, block); if (ready()) pin(element, block); return () => { followers.delete(element); }; },
    stand, pay, throwDice: dice.throwDice, inviteRoll: dice.invite, setSign: sign.set, liftCard: hand.lift, flyCard: hand.fly, setSeats: seats.set, setHand: hand.set,
    pieceAt: (x, y) => {
      caster.setFromCamera(new Vector2(x / stage.width * 2 - 1, 1 - y / stage.height * 2), camera);
      let hit: Object3D | null = caster.intersectObjects([...standing.values()].map(({ group }) => group))[0]?.object ?? null;
      while (hit && hit.parent !== scene) hit = hit.parent;
      const piece = hit && [...standing.values()].find(({ group }) => group === hit); if (!piece) return undefined;
      const base = new Vector3(piece.x, 0, piece.y).project(camera);
      return { x: (base.x + 1) / 2 * stage.width, y: (1 - base.y) / 2 * stage.height };
    },
    /** Browsers allow only a few 3D pictures at a time, so this one is given back at once. */
    dispose: () => { closed = true; cancelAnimationFrame(frame); clearTimeout(pause); sign.dispose(); close(); renderer.dispose(); renderer.forceContextLoss(); }
  };
}
