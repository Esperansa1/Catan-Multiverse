import { Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { eventDieArt } from './art';
import { DICE_ASSETS } from './constants';
import { DIE_SIDES, DIE_SIZE, dieShape, dieShowing } from './tabletopPieces';
import { WOOD_TOP } from './tabletopRoom';
import type { Place } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** The dice of the 3D table. Milliseconds, and where from and how often they tumble. */
const ROLL = { duration: 1100, from: { x: 3.4, y: 2.4, z: 3.2 }, turns: 5 } as const;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function diceCup({ scene, picture, move, moving, stop, discard, draw }: Shop) {
  const spot = new Vector3(0, WOOD_TOP + DIE_SIZE / 2, 0), dice: { mesh: Mesh; value: number; rest: Quaternion }[] = []; let rolled: number | undefined;
  const at = (i: number) => new Vector3(spot.x + (i - (dice.length - 1) / 2) * DIE_SIZE * 1.35, spot.y, spot.z - i * .18);
  const settle = () => dice.forEach(({ mesh, rest }, i) => { if (!moving.has(mesh)) { mesh.position.copy(at(i)); mesh.quaternion.copy(rest); } });
  const cube = dieShape();
  return {
    place: ({ x, y }: Place) => { spot.x = x; spot.z = y; settle(); },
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
        const axis = new Vector3(Math.random() - .2, Math.random() * .4, -1).normalize(), spin = new Quaternion();
        move(die.mesh, ROLL.duration + i * 90, t => { const left = 1 - easeOut(t), hop = Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t) ** 1.6;
          die.mesh.position.copy(at(i)).add(new Vector3(ROLL.from.x * left, ROLL.from.y * hop, ROLL.from.z * left));
          die.mesh.quaternion.copy(spin.setFromAxisAngle(axis, left * ROLL.turns * Math.PI)).multiply(die.rest); });
      });
      settle(); draw();
    }
  };
}
