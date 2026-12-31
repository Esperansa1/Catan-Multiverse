import { CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Shape, type BufferGeometry, type Material, type Object3D } from 'three';
import { SEAT_PAINT, seatOf } from './art';
import { GAME_ART } from './constants';
import type { Award } from './IsletCard';
import type { Info } from './modules';
import { buildPiece } from './tabletopPieces';
import { SIGN_WIDTH, CARD, bankSlots, placeSlots, signSpot, speechSpot, talkSpot } from './tabletopPlaces';
import { WOOD_TOP } from './tabletopRoom';
import { AREA, spotIn, type Place, type Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: the players' places and the bank. Sizes in board units. */
interface Pile { icon: string; count: string | number }
/** The button that opens the chat, with a dot while something is unread. */
type Talk = 'read' | 'unread' | undefined;
export interface PlaceFacts {
  seat: number; name: string; points: number; current: boolean; offline: boolean; robbable: boolean;
  /** The robber that comes to a place that can be robbed. */
  thief: string;
  /** What the table calls their pieces, in the looks they chose. */
  looks: Record<'road' | 'settlement' | 'city', string>;
  supply: { road: number; settlement: number; city: number }; resources: Pile; developments?: Pile;
  stats: Info[]; awards: Award[]; clock?: { text: string; urgent: boolean };
  /** Words on the button for the host, while the player is away. */
  replace?: string; talk: Talk; says?: string;
}
export interface BankFacts { piles: Pile[]; goal?: number; stats: Info[]; talk: Talk }
/** `places` in the order of `Seating.seats`. */
export interface SeatsFacts { places: PlaceFacts[]; bank: BankFacts }

const COLOR = { sign: '#804a1b', signLit: '#f0dcae', ink: '#fff7e0', inkLit: '#2a1a0c', edge: '#4a2c0b', sand: '#ecd9a6', paper: '#fffdf2', paperInk: '#1f2a22', lit: '#ffd84a', rob: '#fff3a0', brass: '#d9a54a', urgent: '#b02a12', offline: '#7d756b' } as const;
const FONT = "'Figtree Variable', sans-serif";
/** The tray of a place: a glowing band outside, the seat's colour, and the sand the pieces stand on. */
const TRAY = { corner: .24, band: .08, rim: .1, bevel: .02, low: .05, middle: .08, top: .09 } as const;
const SIGN = { width: SIGN_WIDTH, margin: .09, flag: .62, row: .29, head: .47, inRow: 3, thickness: .07, corner: .08, lift: .42 } as const;
const TAG = { width: .44, height: .31, thickness: .035 } as const;
const TAB = { width: .92, height: .33 } as const;
const MEDAL = .4;
const SPEECH = { width: 3.1, letter: .21, line: .27, margin: .16, tail: .16 } as const;
/** Cards of a pile that are really there, and how untidy it is. A pile whose count is hidden shows `hidden` cards. */
const PILE = { most: 25, hidden: 10, slip: .014, twist: .05 } as const;
/** The back row of the bank stands on a step. */
const STEP = .16;
/** Canvas pixels a board unit. */
const PIXELS = 200;
/** Signs grow with a wide board, which is seen from farther away. */
const GROW = { from: 20, most: 1.35 } as const;
const HOP = { duration: 450, height: 1.2 } as const;

/** Changes nothing, but lets these share the graphics program of the landscape (tabletopRelief.ts), whose props differ in shade. Every program less opens the table sooner. */
const AS_PAINTED = new Color('#fff');
type Ink = CanvasRenderingContext2D;
const roundRect = (ink: Ink, x: number, y: number, width: number, height: number, corner: number) => { ink.beginPath(); ink.roundRect(x, y, width, height, corner); };
function rounded(width: number, height: number, corner: number): Shape {
  const x = width / 2, y = height / 2, r = Math.min(corner, x, y), shape = new Shape();
  shape.moveTo(-x + r, -y); shape.absarc(x - r, -y + r, r, -Math.PI / 2, 0); shape.absarc(x - r, y - r, r, 0, Math.PI / 2);
  shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); shape.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return shape;
}
/**
 * A board cut from `shape`, its back at 0 and a picture over the whole of its front (material 0; the edge is material 1). With one material
 * the edge takes the colour the picture has there, for one draw instead of two.
 */
function slab(shape: Shape, thickness: number, bevel = .012, curveSegments = 4): BufferGeometry {
  const cut = new ExtrudeGeometry(shape, { depth: thickness - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments }).translate(0, 0, bevel);
  cut.computeBoundingBox(); const { min, max } = cut.boundingBox!, at = cut.getAttribute('position'), print = cut.getAttribute('uv');
  for (let i = 0; i < at.count; i++) print.setXY(i, (at.getX(i) - min.x) / (max.x - min.x), (at.getY(i) - min.y) / (max.y - min.y));
  return cut;
}
const lying = (shape: BufferGeometry) => shape.rotateX(-Math.PI / 2);
const solid = (geometry: BufferGeometry, material: Material | Material[]) => { const mesh = new Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; return mesh; };

/** The largest letters, up to `size`, with which a text fits, and if even `least` is too wide the text cut short. */
function fit(ink: Ink, text: string, room: number, size: number, least: number) {
  ink.font = `700 ${size}px ${FONT}`; const letters = Math.max(least, Math.min(size, size * room / ink.measureText(text).width));
  ink.font = `700 ${letters}px ${FONT}`;
  if (ink.measureText(text).width > room * 1.01) { while (text && ink.measureText(`${text}…`).width > room) text = text.slice(0, -1); text = `${text.trimEnd()}…`; }
  return text;
}
/** Breaks a text into lines no wider than `room` with the letters set now; a word that is too long is broken too. */
function wrap(ink: Ink, text: string, room: number): string[] {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (ink.measureText(longer).width <= room) { lines[lines.length - 1] = longer; continue; }
    if (lines.at(-1)) lines.push('');
    for (const letter of word) { if (ink.measureText(lines.at(-1)! + letter).width > room) lines.push(''); lines[lines.length - 1] += letter; }
  }
  return lines;
}

export function laySeats({ scene, picture, pictures, facing, discard, draw, move, stop, slant }: Shop) {
  // Pictures that say something of the moment, painted again when it changes. `picture` keeps every one it ever made, so it is only for those that come back.
  const prints = new Set<() => void>();
  const print = (width: number, height: number, paint: (ink: Ink) => void) => {
    const sheet = document.createElement('canvas'); sheet.width = Math.round(width * PIXELS); sheet.height = Math.round(height * PIXELS);
    const ink = sheet.getContext('2d')!, texture = new CanvasTexture(sheet); texture.colorSpace = SRGBColorSpace; texture.anisotropy = slant;
    const again = () => { ink.setTransform(PIXELS, 0, 0, PIXELS, 0, 0); ink.clearRect(0, 0, width, height); paint(ink); texture.needsUpdate = true; draw(); };
    again(); prints.add(again); return { texture, again, drop: () => { prints.delete(again); texture.dispose(); } };
  };
  const repaint = () => { for (const again of prints) again(); };
  void document.fonts.load(`700 20px ${FONT}`).then(repaint);
  const ICON = 128;
  /** An icon to draw on a print; every print is painted again when the file is in. */
  const icon = (href: string) => picture(`icon:${href}`, ICON, ICON, [href], (ink, [image]) => {
    if (!image) return;
    const scale = ICON / Math.max(image.width, image.height), width = image.width * scale, height = image.height * scale;
    ink.drawImage(image, (ICON - width) / 2, (ICON - height) / 2, width, height); repaint();
  }).image as HTMLCanvasElement;

  const paint = (color: string, roughness = .7) => new MeshStandardMaterial({ color, roughness });
  const looks = { edge: paint(COLOR.edge), sand: paint(COLOR.sand, .9), paper: paint(COLOR.paper), cards: paint('#efe6d2', .9), brass: paint(COLOR.brass, .4), gold: paint('#f4c430', .35), red: paint('#c3202f', .45), post: paint('#6b4220') };
  const tagShape = slab(rounded(TAG.width, TAG.height, .08), TAG.thickness).translate(0, TAG.height / 2, 0), tabShape = slab(rounded(TAB.width, TAB.height, .12), .05).translate(0, TAB.height / 2, 0);
  const cardShape = lying(slab(rounded(CARD.width, CARD.height, .06), CARD.thickness, 0, 3));

  /** Something that stands upright and turns to the player, wherever they walk to. */
  const stand = (parent: Group, { x, y }: { x: number; y: number }, height: number, scale: number, ...things: [Object3D, ...Object3D[]]) => {
    const group = new Group(); group.position.set(x, height, y); group.scale.setScalar(scale); group.userData.faces = group.userData.tips = true; group.add(...things); parent.add(group); facing.add(group); return group;
  };
  const tagLooks = new Map<string, Material>();
  const tagLook = (text: string) => tagLooks.get(text) ?? tagLooks.set(text, new MeshStandardMaterial({ roughness: .8, map: print(TAG.width, TAG.height, ink => {
    ink.fillStyle = COLOR.paper; ink.fillRect(0, 0, TAG.width, TAG.height); ink.strokeStyle = COLOR.edge; ink.lineWidth = .025; roundRect(ink, .02, .02, TAG.width - .04, TAG.height - .04, .06); ink.stroke();
    ink.fillStyle = COLOR.paperInk; ink.textAlign = 'center'; fit(ink, text, TAG.width - .1, .29, .1); ink.fillText(text, TAG.width / 2, TAG.height / 2 + .1);
  }).texture })).get(text)!;

  /** A pile of real cards with its count on a tag. `flat` lies as the player sees it, `upright` holds the tag. */
  const pile = (flat: Group, upright: Group, place: Place, at: { x: number; y: number }, height: number, href: string, scale: number, tagAt = 0) => {
    const face = new MeshStandardMaterial({ roughness: .6, map: picture(`card:${href}`, 292, 407, [href], (ink, [image]) => { ink.fillStyle = '#efe6d2'; ink.fillRect(0, 0, 292, 407); if (image) ink.drawImage(image, 0, 0, 292, 407); }) });
    const cards = new InstancedMesh(cardShape, [face, looks.cards], PILE.most); cards.castShadow = cards.receiveShadow = true; cards.frustumCulled = false;
    const turned = new Matrix4();
    for (let i = 0; i < PILE.most; i++) cards.setMatrixAt(i, turned.makeRotationY(Math.sin(i * 12.9) * PILE.twist).setPosition(at.x + Math.sin(i * 7.3) * PILE.slip, height + i * CARD.thickness, at.y + Math.sin(i * 4.1) * PILE.slip));
    // An empty pile leaves its picture printed on the tray.
    const empty = new Mesh(cardShape, [new MeshStandardMaterial({ map: face.map, transparent: true, opacity: .3 }), looks.sand]); empty.position.set(at.x, height - CARD.thickness * .7, at.y); empty.receiveShadow = true;
    flat.add(cards, empty);
    const tag = solid(tagShape, looks.paper), sign = stand(upright, spotIn(place, at.x, at.y + tagAt), height, scale, tag);
    return ({ count }: Pile) => {
      cards.count = Math.min(PILE.most, count === '?' ? PILE.hidden : Number(count)); empty.visible = !cards.count;
      tag.material = tagLook(String(count)); sign.position.y = WOOD_TOP + (height + cards.count * CARD.thickness) * (place.scale ?? 1);
    };
  };
  /** A row of a player's wooden pieces, as they stand on the board. */
  const row = (flat: Group, name: string, seat: string, spots: readonly { x: number; y: number }[], turn = 0) => {
    const model = buildPiece({ name, seat, x: 0, y: 0, size: 1 }, pictures), all: InstancedMesh[] = []; model.updateMatrixWorld(true);
    model.traverse(part => {
      if (!(part instanceof Mesh)) return;
      const many = new InstancedMesh(part.geometry as BufferGeometry, part.material as Material, spots.length); many.castShadow = many.receiveShadow = true; many.frustumCulled = false;
      spots.forEach(({ x, y }, i) => { many.setMatrixAt(i, new Matrix4().makeRotationY(turn).setPosition(x, TRAY.top, y).multiply(part.matrixWorld)); many.setColorAt(i, AS_PAINTED); });
      flat.add(many); all.push(many);
    });
    return (count: number) => { for (const many of all) many.count = Math.max(0, Math.min(spots.length, count)); };
  };

  interface SignFacts { flag: { paint: string; text: string; over?: string; picture?: string }; name: string; stats: readonly Info[]; lit: boolean; faded: boolean }
  const signRows = (stats: number) => Math.max(1, Math.ceil(stats / SIGN.inRow));
  /** A leaning wooden sign. Things put in `board` lean with it; its upper edge is at `height`. */
  const sign = (upright: Group, place: Place, area: { width: number; depth: number }, rows: number, scale: number) => {
    const height = SIGN.head + rows * SIGN.row, board = new Group(); let now: SignFacts | undefined;
    const face = print(SIGN.width, height, ink => {
      if (!now) return;
      const { flag, name, stats, lit, faded } = now, dark = lit ? COLOR.inkLit : COLOR.ink, left = SIGN.margin * 2 + SIGN.flag, room = SIGN.width - left - SIGN.margin;
      ink.fillStyle = faded ? COLOR.offline : lit ? COLOR.signLit : COLOR.sign; ink.fillRect(0, 0, SIGN.width, height);
      ink.strokeStyle = COLOR.edge; ink.lineWidth = .05; roundRect(ink, .025, .025, SIGN.width - .05, height - .05, SIGN.corner); ink.stroke();
      ink.fillStyle = flag.paint; roundRect(ink, SIGN.margin, SIGN.margin, SIGN.flag, height - 2 * SIGN.margin, .07); ink.fill(); ink.lineWidth = .03; ink.stroke();
      const middle = SIGN.margin + SIGN.flag / 2; ink.textAlign = 'center'; ink.lineJoin = 'round'; ink.strokeStyle = '#1d1207';
      const flagText = (text: string, y: number, size: number) => { fit(ink, text, SIGN.flag - .08, size, .1); ink.lineWidth = size * .16; ink.strokeText(text, middle, y); ink.fillStyle = '#fff'; ink.fillText(text, middle, y); };
      if (flag.over) flagText(flag.over, height / 2 - .1, .17);
      if (flag.picture) ink.drawImage(icon(flag.picture), middle - .23, height / 2 - .23, .46, .46);
      flagText(flag.text, height / 2 + (flag.over ? .28 : .18), flag.over ? .42 : .52);
      // A long name takes two lines before it is cut short.
      ink.textAlign = 'left'; ink.fillStyle = dark; ink.font = `700 .2px ${FONT}`;
      const words = name.split(' '), half = words.findIndex((_, i) => ink.measureText(words.slice(0, i + 1).join(' ')).width > room), lines = ink.measureText(name).width > room && half > 0 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name];
      lines.forEach((line, i) => { const text = fit(ink, line, room, lines.length > 1 ? .2 : .29, .19); ink.fillText(text, left, lines.length > 1 ? .24 + i * .2 : .35); });
      stats.forEach(({ icon: href, value, tone }, i) => {
        const cell = room / SIGN.inRow, x = left + i % SIGN.inRow * cell, y = SIGN.head + (Math.floor(i / SIGN.inRow) + .42) * SIGN.row;
        ink.drawImage(icon(href), x, y - .125, .25, .25); if (value === undefined) return;
        ink.fillStyle = tone === 'good' ? lit ? '#7a5200' : '#ffe066' : tone === 'bad' ? lit ? '#a02a12' : '#ffc2b0' : dark;
        const text = fit(ink, String(value), cell - .3, .24, .1); ink.fillText(text, x + .28, y + .085);
      });
    });
    board.add(solid(slab(rounded(SIGN.width, height, SIGN.corner), SIGN.thickness).translate(0, height / 2 + SIGN.lift, 0), new MeshStandardMaterial({ map: face.texture, roughness: .8 })));
    // On posts, so the houses in front of it hide nothing.
    const foot = solid(slab(rounded(SIGN.width * .8, .1, .04), .3).translate(0, .05, -.12), looks.post);
    for (const side of [-1, 1]) board.add(solid(new CylinderGeometry(.05, .06, SIGN.lift + .1, 10).translate(side * SIGN.width * .34, (SIGN.lift + .1) / 2, -.03), looks.post));
    const group = stand(upright, signSpot(place, area, 0), WOOD_TOP, scale * (place.sign ?? 1), board, foot);
    group.userData.walk = (turn: number) => { const { x, y } = signSpot(place, area, turn); group.position.x = x; group.position.z = y; };
    return { board, height: height + SIGN.lift, drop: face.drop, show: (facts: SignFacts) => { now = facts; face.again(); } };
  };
  /** The Chat button: a small speech bubble that stands on the table. */
  const talkSign = (upright: Group, at: { x: number; y: number }, scale: number) => {
    let unread = false; const face = print(.7, .5, ink => {
      ink.fillStyle = COLOR.paper; ink.fillRect(0, 0, .7, .5); ink.fillStyle = COLOR.edge; for (const x of [.2, .35, .5]) { ink.beginPath(); ink.arc(x, .25, .05, 0, 7); ink.fill(); }
      if (unread) { ink.fillStyle = '#e0564a'; ink.beginPath(); ink.arc(.59, .11, .08, 0, 7); ink.fill(); }
    });
    const group = stand(upright, at, WOOD_TOP, scale, solid(bubble(.7, .5), new MeshStandardMaterial({ map: face.texture, roughness: .8 })));
    return { drop: face.drop, show: (talk: Talk) => { group.visible = !!talk; if (unread !== (talk === 'unread')) { unread = !unread; face.again(); } } };
  };
  /** A speech bubble with its tail on the table. */
  const bubble = (width: number, height: number) => slab(rounded(width, height, .12), .06).translate(0, height / 2 + SPEECH.tail * .8, 0);
  const tail = () => { const shape = new Shape(); shape.moveTo(-.13, SPEECH.tail); shape.lineTo(0, 0); shape.lineTo(.13, SPEECH.tail); shape.closePath(); return solid(slab(shape, .05, .008), looks.paper); };

  const medal = (award: Award) => {
    const face = picture(`medal:${award}`, 128, 128, [], ink => {
      ink.setTransform(256, 0, 0, 256, 64, 64); ink.fillStyle = award === 'road' ? '#ffd447' : '#c3202f'; ink.fillRect(-1, -1, 2, 2); ink.lineCap = ink.lineJoin = 'round';
      ink.strokeStyle = award === 'road' ? '#a8741a' : '#ffd447'; ink.lineWidth = .025; ink.beginPath(); if (award === 'road') ink.arc(0, 0, .2, 0, 7); ink.stroke();
      ink.strokeStyle = award === 'road' ? '#2b1a0a' : '#fff7e0'; ink.lineWidth = .06; ink.stroke(new Path2D(award === 'road' ? 'M-.12 .09L-.05 -.07L.04 .07L.12 -.09' : 'M0 -.14V.12M-.1 .04H.1'));
    });
    const shape = award === 'road' ? rounded(MEDAL, MEDAL, MEDAL / 2) : (() => { const s = new Shape(), r = MEDAL / 2; s.moveTo(-r, r); s.quadraticCurveTo(0, r * .7, r, r); s.lineTo(r, 0); s.quadraticCurveTo(r * .9, -r * .8, 0, -r); s.quadraticCurveTo(-r * .9, -r * .8, -r, 0); s.closePath(); return s; })();
    const group = new Group();
    group.add(solid(slab(shape, .09, .02).translate(0, MEDAL / 2 + .08, 0), [new MeshStandardMaterial({ map: face, roughness: .35 }), award === 'road' ? looks.gold : looks.red]), solid(new CylinderGeometry(.1, .14, .1, 16).translate(0, .05, .045), looks.gold));
    return group;
  };

  /** The tray and what always lies on it. `glow` lights its edge. */
  const tray = (flat: Group, { width, depth }: { width: number; depth: number }, rim: Material) => {
    const plate = (inset: number, top: number, material: Material) => { const mesh = solid(lying(slab(rounded(width - 2 * inset, depth - 2 * inset, TRAY.corner - inset * .5), top, TRAY.bevel)), material); flat.add(mesh); return mesh; };
    const light = new MeshBasicMaterial({ color: COLOR.lit, toneMapped: false }), band = plate(0, TRAY.low, light); band.castShadow = false;
    plate(TRAY.band, TRAY.middle, rim); plate(TRAY.band + TRAY.rim, TRAY.top, looks.sand);
    const spill = .5, halo = new Mesh(new PlaneGeometry(width + spill * 2, depth + spill * 2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, color: COLOR.lit,
      map: picture(`halo:${width}`, (width + spill * 2) * 50, (depth + spill * 2) * 50, [], ink => { ink.filter = 'blur(9px)'; ink.fillStyle = '#fff'; roundRect(ink, spill * 32, spill * 32, width * 50 + spill * 36, depth * 50 + spill * 36, 14); ink.fill(); }) }));
    halo.position.y = .006; flat.add(halo);
    return (color?: string) => { band.visible = halo.visible = !!color; if (color) { light.color.set(color); halo.material.color.set(color); } };
  };

  interface Laid<Facts = never> { flat: Group; upright: Group; show: (facts: Facts) => void; drop: () => void }
  const groups = (place: Place) => { const flat = new Group(), upright = new Group(); flat.position.set(place.x, WOOD_TOP, place.y); flat.rotation.y = place.turn; flat.scale.setScalar(place.scale ?? 1); scene.add(flat, upright); return { flat, upright }; };

  const layPlace = (place: Seating['seats'][number], first: PlaceFacts, grown: number) => {
    const scale = grown * (place.scale ?? 1);
    const { flat, upright } = groups(place), slots = placeSlots(place.side), color = seatOf(Array.from({ length: first.seat + 1 }, (_, i) => ({ id: String(i) })), String(first.seat));
    const glow = tray(flat, AREA.seat, paint(SEAT_PAINT[first.seat]!, .5));
    const rows = { road: row(flat, first.looks.road, color, slots.road, Math.PI / 2), settlement: row(flat, first.looks.settlement, color, slots.settlement), city: row(flat, first.looks.city, color, slots.city) };
    const resources = pile(flat, upright, place, slots.resources, TRAY.top, first.resources.icon, scale), developments = first.developments && pile(flat, upright, place, slots.developments, TRAY.top, first.developments.icon, scale);
    const name = sign(upright, place, AREA.seat, signRows(first.stats.length), scale), talk = talkSign(upright, talkSpot(place, AREA.seat), scale);
    // Over the sign: the awards at its left, and at its right the time left or that the player is away.
    const awards = new Group(); awards.position.y = name.height; name.board.add(awards);
    let tabText = { text: '', color: '' }; const tabFace = print(TAB.width, TAB.height, ink => {
      ink.fillStyle = tabText.color; ink.fillRect(0, 0, TAB.width, TAB.height); const away = tabText.color === COLOR.urgent; ink.fillStyle = away ? '#fff' : COLOR.inkLit; ink.textAlign = 'center';
      if (!away) ink.drawImage(icon(GAME_ART.hourglass), .06, .035, .26, .26);
      const text = fit(ink, tabText.text, TAB.width - (away ? .14 : .4), .25, .1); ink.fillText(text, away ? TAB.width / 2 : .59, .255);
    });
    const tab = solid(tabShape, [new MeshStandardMaterial({ map: tabFace.texture, roughness: .8 }), looks.edge]); tab.position.set(SIGN.width / 2 - TAB.width / 2 - .08, name.height, .01); name.board.add(tab);
    let replaceText = ''; const replaceFace = print(1.5, .42, ink => { ink.fillStyle = COLOR.brass; ink.fillRect(0, 0, 1.5, .42); ink.fillStyle = COLOR.inkLit; ink.textAlign = 'center'; ink.fillText(fit(ink, replaceText, 1.3, .28, .1), .75, .31); });
    const replace = stand(upright, place, WOOD_TOP + TRAY.top, scale, solid(slab(rounded(1.5, .42, .08), .08).translate(0, .25, 0), [new MeshStandardMaterial({ map: replaceFace.texture, roughness: .6 }), looks.brass]));
    const thief = stand(upright, place, WOOD_TOP + TRAY.top, 1.25, new Group()); thief.children[0]!.add(buildPiece({ name: first.thief, x: 0, y: 0, size: .7 }, pictures)); thief.visible = thief.userData.tips = false;
    let speech: { group: Group; drop: () => void } | undefined, before: Partial<PlaceFacts> = {};
    const say = (text?: string) => {
      if (speech) { stop(speech.group); discard(speech.group); speech.drop(); speech = undefined; }
      if (!text) return;
      const ruler = document.createElement('canvas').getContext('2d')!; ruler.font = `600 ${SPEECH.letter}px ${FONT}`;
      const lines = wrap(ruler, text, SPEECH.width - 2 * SPEECH.margin), width = Math.max(.8, Math.min(SPEECH.width, Math.max(...lines.map(line => ruler.measureText(line).width)) + 2 * SPEECH.margin)), height = lines.length * SPEECH.line + 1.4 * SPEECH.margin;
      const face = print(width, height, ink => { ink.fillStyle = COLOR.paper; ink.fillRect(0, 0, width, height); ink.strokeStyle = COLOR.edge; ink.lineWidth = .05; roundRect(ink, .025, .025, width - .05, height - .05, .12); ink.stroke();
        ink.fillStyle = COLOR.inkLit; ink.font = `600 ${SPEECH.letter}px ${FONT}`; lines.forEach((line, i) => ink.fillText(line, SPEECH.margin, SPEECH.margin * .7 + (i + .76) * SPEECH.line)); });
      const body = new Group(); body.add(solid(bubble(width, height), [new MeshStandardMaterial({ map: face.texture, roughness: .9 }), looks.edge]), tail());
      const group = stand(upright, speechSpot(place), WOOD_TOP + TRAY.top, scale, body);
      speech = { group, drop: face.drop }; move(group, 220, t => group.scale.setScalar(scale * (.4 + .6 * t)));
    };
    const show = (facts: PlaceFacts) => {
      const { supply, robbable, current, offline } = facts;
      rows.road(supply.road); rows.settlement(supply.settlement); rows.city(supply.city); resources(facts.resources); if (facts.developments) developments?.(facts.developments);
      glow(robbable ? COLOR.rob : current ? COLOR.lit : undefined);
      name.show({ flag: { paint: SEAT_PAINT[facts.seat]!, text: String(facts.points) }, name: facts.name, stats: facts.stats, lit: current && !offline, faded: offline });
      const tabbed = offline ? { text: 'Offline', color: COLOR.urgent } : facts.clock ? { text: facts.clock.text, color: facts.clock.urgent ? '#ffb3a1' : COLOR.paper } : undefined;
      tab.visible = !!tabbed; if (tabbed && (tabbed.text !== tabText.text || tabbed.color !== tabText.color)) { tabText = tabbed; tabFace.again(); }
      if (String(before.awards) !== String(facts.awards)) { for (const one of [...awards.children]) discard(one); facts.awards.forEach((award, i) => { const one = medal(award); one.position.x = -SIGN.width / 2 + .3 + i * .5; awards.add(one); }); }
      replace.visible = !!facts.replace; if (facts.replace && facts.replace !== replaceText) { replaceText = facts.replace; replaceFace.again(); }
      talk.show(facts.talk);
      if (robbable && !before.robbable) move(thief, HOP.duration, t => { thief.position.y = WOOD_TOP + TRAY.top + HOP.height * Math.abs(Math.cos(t * Math.PI * 1.5)) * (1 - t); });
      thief.visible = robbable;
      if (before.says !== facts.says) say(facts.says);
      before = facts;
    };
    return { flat, upright, show, drop: () => { say(); stop(thief); name.drop(); talk.drop(); tabFace.drop(); replaceFace.drop(); } };
  };

  const layBank = (place: Place, first: BankFacts, grown: number) => {
    const scale = grown * (place.scale ?? 1);
    const { flat, upright } = groups(place), slots = bankSlots(first.piles.length); tray(flat, AREA.bank, looks.brass)();
    const step = solid(lying(slab(rounded(AREA.bank.width - .4, 1, .1), STEP, TRAY.bevel)).translate(0, TRAY.top - .01, -.44), looks.sand); flat.add(step);
    const piles = first.piles.map(({ icon }, i) => pile(flat, upright, place, slots[i]!, TRAY.top + (slots[i]!.back ? STEP : 0), icon, scale, CARD.height / 2 - .06));
    const name = sign(upright, place, AREA.bank, signRows(first.stats.length), scale), talk = talkSign(upright, talkSpot(place, AREA.bank), scale);
    return { flat, upright, drop: () => { name.drop(); talk.drop(); }, show: (facts: BankFacts) => {
      facts.piles.forEach((one, i) => piles[i]!(one)); talk.show(facts.talk);
      name.show({ flag: facts.goal ? { paint: COLOR.brass, over: 'First to', text: String(facts.goal) } : { paint: COLOR.brass, text: '', picture: GAME_ART.resourceBack }, name: 'Bank', stats: facts.stats, lit: false, faded: false });
    } };
  };

  let seating: Seating | undefined, facts: SeatsFacts | null = null; const laid = new Map<string, Laid & { look: string; said: string }>();
  const clear = (key: string) => { const known = laid.get(key); if (known) { known.drop(); discard(known.flat); discard(known.upright); laid.delete(key); } };
  /** Lays what is new, and tells the rest what changed: `look` is what a place cannot change without being laid again. */
  const renew = () => {
    if (!seating || !facts) { [...laid.keys()].forEach(clear); draw(); return; }
    const scale = Math.max(1, Math.min(GROW.most, seating.table.width / GROW.from));
    const tell = <T,>(key: string, now: T, look: string, lay: () => Laid<T>) => {
      if (laid.get(key)?.look !== look) { clear(key); laid.set(key, { ...lay(), look, said: '' }); }
      const known = laid.get(key)!, said = JSON.stringify(now); if (known.said === said) return;
      known.said = said; known.show(now as never); draw();
    };
    const { seats, bank } = seating, keys = new Set(['bank', ...facts.places.map((_, i) => String(i))]);
    for (const key of [...laid.keys()]) if (!keys.has(key)) clear(key);
    facts.places.forEach((place, i) => { const seat = seats[i]; if (seat) tell(String(i), place, JSON.stringify([seat, scale, place.seat, place.looks, !!place.developments, signRows(place.stats.length)]), () => layPlace(seat, place, scale)); });
    tell('bank', facts.bank, JSON.stringify([bank, scale, facts.bank.piles.map(({ icon }) => icon), signRows(facts.bank.stats.length)]), () => layBank(bank, facts!.bank, scale));
  };
  return {
    /** Told whenever the table is laid for another board or number of players. */
    place: (next: Seating) => { seating = next; renew(); },
    /** Shows these facts from now on, or nothing. */
    set: (next: SeatsFacts | null) => { facts = next; renew(); }
  };
}
