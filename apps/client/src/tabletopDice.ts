import { ExtrudeGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three';
import { eventDieArt } from './art';
import { DICE_ASSETS } from './constants';
import { TRAY } from './handLayout';
import { DIE_SIDES, DIE_SIZE, dieShape, dieShowing } from './tabletopPieces';
import { WOOD_TOP } from './tabletopRoom';
import { spotIn, type Place } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** The dice of the 3D table and their tray. Milliseconds, and where they are thrown from and how often they tumble. */
const ROLL = { duration: 1150, apart: 110, from: { x: 2.6, z: 3 }, turns: 2.6 } as const;
/** The flight of a thrown die: until when each hop lasts, how high it is, and how much of the way is done by its end. Each is lower and shorter, as a heavy thing bounces. */
const HOPS = [{ until: .4, high: 1.5, way: .74 }, { until: .66, high: .42, way: .9 }, { until: .84, high: .13, way: .975 }, { until: 1, high: 0, way: 1 }] as const;
/** Before a roll the dice hop once, and the rim of the tray shines. */
const INVITE = { ms: 520, high: .4 } as const;
const LOOK = { wood: '#6b4220', felt: '#1d4b3e', ready: '#2f7a5f', glow: '#ffd75a', wall: .1, floor: .03, corner: .3 } as const;

function rounded<T extends Path>(path: T, width: number, depth: number, r: number): T {
  const x = width / 2, y = depth / 2;
  path.moveTo(-x + r, -y); path.absarc(x - r, -y + r, r, -Math.PI / 2, 0); path.absarc(x - r, y - r, r, 0, Math.PI / 2); path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return path;
}
/** How far a thrown die has come, from 0 to 1, and how high it is over its rest. */
export function hopAt(t: number) {
  const i = Math.max(0, HOPS.findIndex(hop => t <= hop.until)), hop = HOPS[i]!, before = HOPS[i - 1], start = before?.until ?? 0, part = (t - start) / (hop.until - start), way = before?.way ?? 0;
  // The first arc starts at its top, in the hand.
  return { way: way + (hop.way - way) * part, high: hop.high * (before ? 4 * part * (1 - part) : 1 - part * part) };
}

export function diceCup({ scene, picture, move, moving, stop, discard, draw }: Shop) {
  const spot = new Vector3(0, WOOD_TOP + LOOK.floor + DIE_SIZE / 2, 0), dice: { mesh: Mesh; value: number; rest: Quaternion }[] = []; let rolled: number | undefined, ready = false;
  const at = (i: number) => { const aside = i - (dice.length - 1) / 2; return new Vector3(spot.x + aside * DIE_SIZE * 1.35, spot.y, spot.z - aside * .16); };
  const settle = () => dice.forEach(({ mesh, rest }, i) => { if (!moving.has(mesh)) { mesh.position.copy(at(i)); mesh.quaternion.copy(rest); } });
  const cube = dieShape(), turned = new Matrix4();
  /** A die on its edge or corner is higher than one that lies: this much. */
  const tipped = (mesh: Mesh) => { const m = turned.makeRotationFromQuaternion(mesh.quaternion).elements; return DIE_SIZE / 2 * (Math.abs(m[1]!) + Math.abs(m[5]!) + Math.abs(m[9]!) - 1) * .86; };

  const wood = new MeshStandardMaterial({ color: LOOK.wood, roughness: .55 }), felt = new MeshStandardMaterial({ color: LOOK.felt, roughness: 1 });
  const wall = rounded(new Shape(), TRAY.width, TRAY.depth, LOOK.corner); wall.holes.push(rounded(new Path(), TRAY.width - 2 * LOOK.wall, TRAY.depth - 2 * LOOK.wall, LOOK.corner - LOOK.wall / 2));
  const ring = rounded(new Shape(), TRAY.width - LOOK.wall * .7, TRAY.depth - LOOK.wall * .7, LOOK.corner - .04); ring.holes.push(rounded(new Path(), TRAY.width - LOOK.wall * 1.5, TRAY.depth - LOOK.wall * 1.5, LOOK.corner - .06));
  const rim = new Mesh(new ExtrudeGeometry(wall, { depth: TRAY.rim - .04, bevelThickness: .02, bevelSize: .02, bevelSegments: 2, curveSegments: 8 }), wood);
  const cloth = new Mesh(new ShapeGeometry(rounded(new Shape(), TRAY.width - LOOK.wall, TRAY.depth - LOOK.wall, LOOK.corner)), felt), glow = new Mesh(new ShapeGeometry(ring), new MeshBasicMaterial({ color: LOOK.glow, toneMapped: false }));
  const tray = [[rim, .02], [cloth, LOOK.floor], [glow, TRAY.rim + .006]] as const;
  for (const [part, up] of tray) { part.rotation.x = -Math.PI / 2; part.position.y = WOOD_TOP + up; part.receiveShadow = true; scene.add(part); }
  rim.castShadow = true; glow.visible = false;
  const hop = () => dice.forEach(({ mesh, rest }, i) => { if (moving.has(mesh)) return;
    move(mesh, INVITE.ms + i * 90, t => { mesh.quaternion.copy(rest); mesh.position.copy(at(i)).y += INVITE.high * Math.sin(Math.PI * t) ** 2; mesh.rotateY(Math.sin(Math.PI * 2 * t) * .3); }); });
  return {
    place: (area: Place) => { const { x, y } = spotIn(area, 0, TRAY.nearer); spot.x = x; spot.z = y; for (const [part] of tray) part.position.set(x, part.position.y, y); settle(); },
    /** Whether the viewer may roll now: the tray shines, and the dice hop when that begins. */
    invite: (may: boolean) => { if (may === ready) return; ready = may; glow.visible = may; felt.color.set(may ? LOOK.ready : LOOK.felt); if (may) hop(); draw(); },
    /** Shows the dice; they are thrown when `roll` is a new one. */
    throwDice: (values: readonly number[], roll: number) => {
      const fresh = rolled !== undefined && roll !== rolled; rolled = roll;
      if (!fresh && values.length === dice.length && values.every((value, i) => dice[i]!.value === value)) return;
      for (const { mesh } of dice.splice(values.length)) { discard(mesh); stop(mesh); }
      values.forEach((value, i) => {
        // The third die of Cities & Knights has pictures instead of dots.
        const faces = DIE_SIDES.map(side => new MeshStandardMaterial({ roughness: .35, map: picture(`die:${i > 1}:${side}`, 256, 256, [i > 1 ? eventDieArt(side) : DICE_ASSETS[side]!], (ink, [image]) => {
          ink.fillStyle = i > 1 ? '#f4ead2' : '#f4f3f0'; ink.fillRect(0, 0, 256, 256); if (image) ink.drawImage(image, -14, -14, 284, 284); }) }));
        if (!dice[i]) { const mesh = new Mesh(cube, faces); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); dice[i] = { mesh, value, rest: new Quaternion() }; }
        const die = dice[i]!; die.value = value;
        die.rest = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (Math.random() - .5) * 1.1).multiply(dieShowing(value));
        if (!fresh) return;
        // It rolls the way it flies, a little askew, and turns as far as it moves.
        const axis = new Vector3(-ROLL.from.z, (Math.random() - .5) * 2, ROLL.from.x).normalize(), spin = new Quaternion(), aside = (Math.random() - .5) * .6;
        move(die.mesh, ROLL.duration + i * ROLL.apart, t => { const { way, high } = hopAt(t), left = 1 - way;
          die.mesh.quaternion.copy(spin.setFromAxisAngle(axis, -left * ROLL.turns * Math.PI * 2)).multiply(die.rest);
          die.mesh.position.copy(at(i)).add(new Vector3((ROLL.from.x + aside) * left, high + tipped(die.mesh), ROLL.from.z * left)); });
      });
      settle(); draw();
    }
  };
}
