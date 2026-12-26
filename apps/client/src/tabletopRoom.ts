import { DirectionalLight, ExtrudeGeometry, Fog, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Shape } from 'three';
import type { Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';
import { TILE } from './tabletopTiles';

/** The room of the 3D table: its light, the table itself and the mat on it. */
export const ROOM_COLOR = '#1d120a';
const MAT = { thickness: .06, corner: 1.1, color: '#123c52', trim: '#c79a4b' } as const;
const TABLE = { size: 160, plank: 6 } as const;
/** The height of the wood; the tops of the tiles are at 0. */
export const WOOD_TOP = -TILE.thickness - MAT.thickness;

export function furnish({ scene, picture, discard }: Shop) {
  const dusk = new Fog(ROOM_COLOR); scene.fog = dusk;
  // A warm lamp over the player's left shoulder, and light from everywhere so shadows stay soft.
  const lamp = new DirectionalLight('#ffedd0', 3.4);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -.0004; lamp.shadow.normalBias = .02;
  scene.add(new HemisphereLight('#fff3df', '#7a5432', 1.35), lamp, lamp.target);
  const wood = picture('table', 512, 512, ['/texture_wood.svg'], (ink, [image]) => { ink.fillStyle = '#5a3a20'; ink.fillRect(0, 0, 512, 512); if (image) ink.drawImage(image, 0, 0, 512, 512); });
  wood.wrapS = wood.wrapT = RepeatWrapping; wood.repeat.setScalar(TABLE.size / TABLE.plank);
  const top = new Mesh(new PlaneGeometry(TABLE.size, TABLE.size), new MeshStandardMaterial({ map: wood, roughness: .75 }));
  top.rotation.x = -Math.PI / 2; top.position.y = WOOD_TOP; top.receiveShadow = true; scene.add(top);

  let set = new Group();
  return {
    /** Lays the table for this board and these players. */
    show: ({ mat }: Seating) => {
      discard(set); set = new Group(); scene.add(set);
      const middle = { x: mat.x + mat.width / 2, z: mat.y + mat.height / 2 };
      // A cloth mat with a gold trim: three rounded sheets, each a little smaller and on top of the last.
      for (const [layer, color] of [MAT.color, MAT.trim, MAT.color].entries()) {
        const inset = layer * .11 + (layer ? .1 : 0), x = mat.width / 2 - inset, y = mat.height / 2 - inset, r = MAT.corner - inset, sheet = new Shape();
        sheet.moveTo(-x + r, -y); sheet.lineTo(x - r, -y); sheet.absarc(x - r, -y + r, r, -Math.PI / 2, 0); sheet.lineTo(x, y - r); sheet.absarc(x - r, y - r, r, 0, Math.PI / 2);
        sheet.lineTo(-x + r, y); sheet.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); sheet.lineTo(-x, -y + r); sheet.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
        const cloth = new Mesh(new ExtrudeGeometry(sheet, { depth: MAT.thickness / 2, bevelEnabled: false }), new MeshStandardMaterial({ color, roughness: .95 }));
        cloth.rotation.x = -Math.PI / 2; cloth.position.set(middle.x, WOOD_TOP + layer * .012, middle.z); cloth.receiveShadow = true; cloth.castShadow = !layer; set.add(cloth);
      }
      const span = Math.hypot(mat.width, mat.height) / 2 + 1;
      lamp.position.set(middle.x - span * .75, span * 1.5, middle.z + span * .55); lamp.target.position.set(middle.x, 0, middle.z);
      Object.assign(lamp.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .1, far: span * 4 }); lamp.shadow.camera.updateProjectionMatrix();
    },
    /** Told how far the player is from what they look at. */
    look: (distance: number) => { dusk.near = distance * 1.5; dusk.far = distance * 4; }
  };
}
