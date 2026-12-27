import { DoubleSide, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GAME_ART } from './constants';
import { CARD, STAND, type HandLayout } from './handLayout';
import { WOOD_TOP } from './tabletopRoom';
import type { Block } from './tabletopScene';
import { AREA, type Place, type Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: the viewer's cards in their stand, and the cards that fly over the table. */
export interface TableCard { asset: string; disabled: boolean; /** Only a pile has a number. */ count?: number; /** Written on a card that shares its picture with others. */ name?: string }
export interface HandFacts {
  layout: HandLayout; piles: TableCard[]; singles: TableCard[];
  /** How wide the stand is, and how high the numbers on it, in board units. */
  room: number; badge: number;
  discarding: boolean;
}
export interface Flight { asset: string; from: Block; to: Block; delay: number; duration: number }

/** A picture's pixels: the front of the card, then its back beside it. */
const FACE = { width: 292, height: 407, edge: '#e9dfc6', paper: '#f3ead2', name: 'rgb(30 18 8 / 86%)' } as const;
const CORNER = .045;
/** How many cards of a pile are drawn, and how each lies behind the one before it. */
const FAN = { most: 5, turn: -.045, aside: .028 } as const;
const LIFT = { up: .1, out: .07, ms: 130 } as const;
const RACK = { wood: '#6b4220', felt: '#1d4b3e', alarm: '#b3261e', plank: .06, lip: .15, share: .8 } as const;
/** How high a card flies: always this, and more the farther it goes. */
const ARC = { rise: .9, slope: .13 } as const;
const GOLD = '#ffd75a', DULL = '#77726a';

function cardShape() {
  const [x, y, r] = [CARD.width / 2, CARD.height, CORNER], shape = new Shape();
  shape.moveTo(-x + r, 0); shape.absarc(x - r, r, r, -Math.PI / 2, 0); shape.absarc(x - r, y - r, r, 0, Math.PI / 2); shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); shape.absarc(-x + r, r, r, Math.PI, Math.PI * 1.5);
  const card = new ExtrudeGeometry(shape, { depth: CARD.thickness, bevelEnabled: false, curveSegments: 5 }), { position, normal, uv } = card.attributes;
  // The front takes the left half of the picture and the back the right half; the paper's edge is the seam between them.
  for (let i = 0; i < uv!.count; i++) { const across = position!.getX(i) / CARD.width + .5, side = normal!.getZ(i);
    uv!.setXY(i, side > .5 ? across * .49 : side < -.5 ? .51 + (1 - across) * .49 : .5, position!.getY(i) / CARD.height); }
  card.clearGroups();
  return card;
}

export function layHand({ scene, picture, move, stop, draw }: Shop) {
  const shape = cardShape();
  const materials = new Map<string, MeshStandardMaterial>();
  const paper = ({ asset, name, disabled }: Pick<TableCard, 'asset' | 'name' | 'disabled'>) => {
    const key = `card:${asset}:${name ?? ''}`, known = materials.get(key + disabled); if (known) return known;
    const { width, height, edge, paper } = FACE;
    const map = picture(key, width * 2, height, [asset, GAME_ART.resourceBack], (ink, [front, back]) => {
      ink.fillStyle = paper; ink.fillRect(0, 0, width * 2, height);
      // Round tokens are held like cards too: they keep their shape on a plain card.
      if (front) { const scale = Math.min(width / front.width, height / front.height), round = front.width / front.height > .9; if (round) ink.drawImage(front, (width - front.width * scale) / 2, (height - front.height * scale) / 2, front.width * scale, front.height * scale); else ink.drawImage(front, 0, 0, width, height); }
      if (back) ink.drawImage(back, width, 0, width, height);
      ink.fillStyle = edge; ink.fillRect(width - 4, 0, 8, height);
      if (!name) return;
      ink.font = "700 44px 'Figtree Variable', sans-serif"; ink.textAlign = 'center';
      const lines = name.split(' ').reduce<string[]>((lines, word) => { const last = lines.at(-1); if (last && ink.measureText(`${last} ${word}`).width < width - 40) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); return lines; }, []);
      ink.fillStyle = FACE.name; ink.fillRect(16, height - 28 - lines.length * 46, width - 32, lines.length * 46 + 12);
      ink.fillStyle = '#fff'; lines.forEach((line, i) => ink.fillText(line, width / 2, height - 26 - (lines.length - 1 - i) * 46, width - 40));
    });
    const material = new MeshStandardMaterial({ map, roughness: .6, color: disabled ? DULL : '#fff' }); materials.set(key + disabled, material); return material;
  };
  const badges = new Map<number, MeshBasicMaterial>(), plate = new PlaneGeometry(1, 1);
  const badge = (count: number) => badges.get(count) ?? badges.set(count, new MeshBasicMaterial({ transparent: true, toneMapped: false, map: picture(`count:${count}`, 128, 96, [], ink => {
    ink.fillStyle = '#6f6246'; ink.beginPath(); ink.roundRect(2, 2, 124, 92, 22); ink.fill(); ink.fillStyle = '#fffdf2'; ink.beginPath(); ink.roundRect(8, 8, 112, 80, 17); ink.fill();
    ink.fillStyle = '#1f2a22'; ink.font = "700 78px 'Figtree Variable', sans-serif"; ink.textAlign = 'center'; ink.fillText(String(count), 64, 76, 104); }) })).get(count)!;
  const gold = new MeshBasicMaterial({ color: GOLD, toneMapped: false });
  const wood = new MeshStandardMaterial({ color: RACK.wood, roughness: .6 }), felt = new MeshStandardMaterial({ roughness: 1, side: DoubleSide });

  /** The stand and its cards. Everything on `slope` is built upright, its foot at the origin, and leans back with it. */
  const stand = new Group(), slope = new Group(), cards = new Group(); let rack: Mesh[] = [], built = '', racked = '', lifted: number | undefined;
  stand.add(slope); slope.add(cards); slope.rotation.x = STAND.lean - Math.PI / 2; slope.position.set(0, STAND.up, STAND.foot); stand.visible = false; scene.add(stand);
  const buildRack = (room: number, scale: number) => {
    for (const part of rack) { part.removeFromParent(); part.geometry.dispose(); } const middle = (room - AREA.hand.width) / 2 + .02, height = CARD.height * RACK.share * scale;
    const back = new Mesh(new RoundedBoxGeometry(room + .16, height, RACK.plank, 2, .025), wood), cloth = new Mesh(new PlaneGeometry(room + .06, height - .08), felt), lip = new Mesh(new RoundedBoxGeometry(room + .16, RACK.lip, .12, 2, .035), wood);
    back.position.set(middle, height / 2, -RACK.plank / 2 - .012); cloth.position.set(middle, height / 2, -.008); lip.position.set(middle, RACK.lip / 2, STAND.foot + .1);
    slope.add(back, cloth); stand.add(lip); rack = [back, cloth, lip];
    for (const part of rack) part.castShadow = part.receiveShadow = true;
  };
  const raise = (index: number | undefined, on: boolean, at = 1) => {
    const card = index === undefined ? undefined : cards.children[index]; if (!card) return;
    card.position.y = LIFT.up * (on ? at : 1 - at); card.position.z = card.userData.z + LIFT.out * (on ? at : 1 - at); card.getObjectByName('rim')!.visible = on;
  };
  const build = ({ layout: { scale, piles, singles }, badge: high, ...facts }: HandFacts) => {
    for (const card of [...cards.children]) { stop(card); card.traverse(part => { if (part instanceof InstancedMesh) part.dispose(); }); card.removeFromParent(); }
    [...facts.piles, ...facts.singles].forEach((card, i) => {
      const group = new Group(), x = piles[i] ?? singles[i - piles.length]!, shown = Math.min(card.count ?? 1, FAN.most);
      // Single cards overlap: each lies on the one before it.
      group.userData.z = .01 + Math.max(0, i - piles.length) * CARD.thickness * 1.6; group.position.set(x, 0, group.userData.z); group.scale.setScalar(scale);
      // An empty pile is only a dull print on the cloth, so its place is known.
      const pack = new InstancedMesh(shape, paper({ ...card, disabled: card.disabled || !shown }), Math.max(1, shown));
      for (let j = 0; j < pack.count; j++) pack.setMatrixAt(j, shown ? new Matrix4().makeRotationZ(j * FAN.turn).setPosition(j * FAN.aside, 0, (shown - 1 - j) * CARD.thickness * 1.3) : new Matrix4().makeScale(1, 1, .1));
      pack.castShadow = shown > 0; pack.receiveShadow = true;
      const rim = new Mesh(shape, gold); rim.name = 'rim'; rim.visible = false; rim.scale.set(1.09, 1.065, .3); rim.position.set(0, -.035, Math.max(0, shown - 1) * CARD.thickness * 1.3 - .002);
      group.add(pack, rim);
      if (card.count !== undefined) { const tag = new Mesh(plate, badge(card.count)), size = high / scale; tag.scale.set(size * 4 / 3, size, 1);
        tag.position.set(CARD.width / 2 - size * .5, CARD.height - size * .42, shown * CARD.thickness * 1.3 + .02); group.add(tag); }
      cards.add(group);
    });
    raise(lifted, true);
  };
  return {
    /** Told whenever the table is laid for another board or number of players. */
    place: ({ hand }: Seating) => { stand.position.set(hand.x, WOOD_TOP, hand.y); stand.rotation.y = hand.turn; stand.scale.setScalar(hand.scale ?? 1); },
    /** Shows these facts from now on, or nothing. */
    set: (facts: HandFacts | null) => {
      const look = JSON.stringify(facts); if (look === built) return; built = look;
      stand.visible = !!facts;
      if (facts) {
        const size = `${facts.room}:${facts.layout.scale}`; if (size !== racked) { racked = size; buildRack(facts.room, facts.layout.scale); }
        felt.color.set(facts.discarding ? RACK.alarm : RACK.felt); felt.emissive.set(facts.discarding ? '#7a0f0a' : '#000'); build(facts);
      }
      draw();
    },
    /** Lifts one card, or pile, out of the stand: piles first, then single cards. */
    lift: (index: number | undefined) => {
      if (index === lifted) return;
      const before = lifted; lifted = index;
      for (const [which, on] of [[before, false], [index, true]] as const) { const card = which === undefined ? undefined : cards.children[which]; if (card) move(card, LIFT.ms, t => raise(cards.children.indexOf(card), on, t)); }
    },
    /** A card goes from one block of the table to another, in an arc, and lands as the cards there lie. */
    fly: ({ asset, from, to, delay, duration }: Flight) => {
      const card = new Mesh(shape, paper({ asset, disabled: false })), all = delay + duration; card.castShadow = true; card.visible = false; card.rotation.order = 'YXZ'; scene.add(card);
      const end = (block: Block) => ({ x: block.x, y: (block.bottom ?? 0) + (block.height ?? 0) * .5 * (block.scale ?? 1) + .06, z: block.y, turn: block.turn, tip: (block.height ?? 0) > .3 ? STAND.lean - Math.PI / 2 : -Math.PI / 2, size: Math.min(1, Math.max(.5, block.width ? block.width / CARD.width : .8)) * (block.scale ?? 1) });
      const a = end(from), b = end(to), rise = ARC.rise + Math.hypot(b.x - a.x, b.z - a.z) * ARC.slope, spin = Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn));
      const body = shape.boundingBox ?? (shape.computeBoundingBox(), shape.boundingBox!), middle = (body.min.y + body.max.y) / 2;
      move(card, all, passed => {
        if (passed === 1) { card.removeFromParent(); return; }
        const t = (passed * all - delay) / duration; card.visible = t > 0; if (t <= 0) return;
        const e = t * t * (3 - 2 * t), up = Math.sin(Math.PI * t), blend = (from: number, to: number) => from + (to - from) * e, size = blend(a.size, b.size) * Math.min(1, .4 + t * 6);
        card.scale.setScalar(size); card.rotation.set(blend(a.tip, b.tip) + up * .5, a.turn + spin * e, Math.sin(Math.PI * 2 * t) * .35);
        card.position.set(blend(a.x, b.x), blend(a.y, b.y) + up * rise, blend(a.z, b.z)); card.translateY(-middle * size);
      });
    }
  };
}
