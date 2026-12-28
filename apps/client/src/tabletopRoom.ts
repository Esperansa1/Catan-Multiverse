import { DirectionalLight, ExtrudeGeometry, Fog, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, RepeatWrapping, Shape, Vector2, Vector3, type Material } from 'three';
import { seatPeople } from './tabletopPeople';
import type { Seating } from './tabletopSeating';
import type { Shop } from './tabletopShop';
import { TILE } from './tabletopTiles';
import type { CameraView } from './useCamera';

/** The room of the 3D table: its light, the floor, the table itself and the mat on it. */
export const ROOM_COLOR = '#1d120a';
const MAT = { thickness: .06, corner: 1.1, color: '#123c52', trim: '#c79a4b' } as const;
/** The height of the wood; the tops of the tiles are at 0. */
export const WOOD_TOP = -TILE.thickness - MAT.thickness;
/** A picture of `boards` planks is `picture` board units wide and high, and is laid again and again. */
const TABLE = { thickness: .55, corner: 1.2, edge: .1, frame: .26, picture: 6, boards: 4, apron: { inset: 1, height: 1.1 }, leg: { inset: 1.35, height: 7.2 } } as const;
const FLOOR = { y: WOOD_TOP - TABLE.leg.height - TABLE.thickness, size: 300, picture: 14, boards: 5 } as const;
/** How far it reaches out from under the table. */
const RUG = { reach: 5, corner: 2.5, color: '#6d2f2a', trim: '#c08d56' } as const;
/** Pieces and cards standing on the table rise this high. */
const PIECES = 1.2;
/** What lies lowest is drawn last (`renderOrder`), so that none of it is painted where something else covers it. The sea and its bottom come first (tabletopTiles.ts). */
const LAST = { mat: 5, frame: 6, table: 7, below: 8, rug: 11, floor: 12 } as const;
/** Where the lamp hangs, seen from the middle of the table. */
const LAMP = { x: -.62, y: 1.5, z: .5, away: 60 } as const;

function rounded(width: number, height: number, r: number, path = new Shape() as Path) {
  const x = width / 2, y = height / 2;
  path.moveTo(-x + r, -y); path.lineTo(x - r, -y); path.absarc(x - r, -y + r, r, -Math.PI / 2, 0); path.lineTo(x, y - r); path.absarc(x - r, y - r, r, 0, Math.PI / 2);
  path.lineTo(-x + r, y); path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); path.lineTo(-x, -y + r); path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return path as Shape;
}

export function furnish(shop: Shop) {
  const { scene, picture, discard } = shop, dusk = new Fog(ROOM_COLOR); scene.fog = dusk;
  // A warm lamp over the player's left shoulder, and light from everywhere so shadows stay soft.
  const lamp = new DirectionalLight('#ffedd0', 3.4);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -.0004; lamp.shadow.normalBias = .02;
  scene.add(new HemisphereLight('#fff3df', '#7a5432', 1.35), lamp, lamp.target);

  /** Boards side by side, each cut from another part of the grain and jointed somewhere else. */
  let grain: HTMLCanvasElement | undefined;
  const planks = (key: string, boards: number, size: number, tint: string, gap: number) => {
    const wood = picture(key, 1024, 1024, ['/texture_wood.svg'], (ink, [file]) => {
      ink.fillStyle = '#5a3a20'; ink.fillRect(0, 0, 1024, 1024); if (!file) return;
      // Drawn from its file once: that takes as long as all the boards together.
      if (!grain) { grain = document.createElement('canvas'); grain.width = grain.height = 1024; grain.getContext('2d', { willReadFrequently: true })!.drawImage(file, 0, 0, 1024, 1024); }
      const high = 1024 / boards;
      for (let i = 0; i < boards; i++) {
        ink.save(); ink.beginPath(); ink.rect(0, i * high, 1024, high); ink.clip();
        for (const x of [-1, 0]) ink.drawImage(grain, x * 1024 + i * 397 % 1024, i * high - i * 61 % 200);
        ink.fillStyle = `rgb(${i % 2 ? '255 220 170' : '20 8 0'} / ${[.02, .1, .14, .05][i % 4]})`; ink.fillRect(0, i * high, 1024, high);
        ink.fillStyle = 'rgb(18 8 2 / 75%)'; ink.fillRect(0, i * high, 1024, gap); ink.fillRect((i * 389 + 200) % 1024, i * high, gap, high);
        ink.fillStyle = 'rgb(255 225 180 / 14%)'; ink.fillRect(0, i * high + gap, 1024, gap / 2);
        ink.restore();
      }
      ink.fillStyle = tint; ink.fillRect(0, 0, 1024, 1024);
    });
    wood.wrapS = wood.wrapT = RepeatWrapping; wood.repeat.setScalar(1 / size); return wood;
  };
  const wood = planks('table', TABLE.boards, TABLE.picture, 'rgb(255 176 96 / 12%)', 5), boards = planks('floor', FLOOR.boards, FLOOR.picture, 'rgb(24 12 6 / 45%)', 5);
  boards.repeat.setScalar(FLOOR.size / FLOOR.picture);
  const floor = new Mesh(new PlaneGeometry(FLOOR.size, FLOOR.size), new MeshStandardMaterial({ map: boards, roughness: .8 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR.y; floor.renderOrder = LAST.floor; scene.add(floor);
  // The table's shadow on the floor is painted, so the lamp's own shadows can be kept to what lies on the table.
  const shade = picture('shade', 256, 256, [], ink => { ink.filter = 'blur(22px)'; ink.fillStyle = 'rgb(0 0 0 / 80%)'; ink.fillRect(56, 56, 144, 144); });

  const people = seatPeople(shop, WOOD_TOP, FLOOR.y);
  let set = new Group(), span = 0;
  return {
    /** Lays the table for this board and these players. */
    show: ({ mat, table }: Seating) => {
      discard(set); set = new Group(); scene.add(set);
      const middle = { x: mat.x + mat.width / 2, z: mat.y + mat.height / 2 }, centre = { x: table.x + table.width / 2, z: table.y + table.height / 2 };
      /** A flat thing with its top at height `top`. */
      const lay = (shape: Shape, thickness: number, top: number, at: { x: number; z: number }, material: Material, order: number, bevel = 0) => {
        const thing = new Mesh(new ExtrudeGeometry(shape, { depth: thickness - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 }), material);
        thing.rotation.x = -Math.PI / 2; thing.position.set(at.x, top - thickness + bevel, at.z); thing.receiveShadow = true; thing.renderOrder = order; set.add(thing); return thing;
      };
      const { width, height } = table, { thickness, corner, frame, apron, leg } = TABLE;
      const plain = (color: string, roughness = .95) => new MeshStandardMaterial({ color, roughness }), dark = new MeshStandardMaterial({ map: wood, color: '#a57a5a', roughness: .6 });
      for (const [layer, color] of [RUG.color, RUG.trim, RUG.color].entries()) { const inset = layer ? .5 + layer * .3 : 0;
        lay(rounded(width + 2 * (RUG.reach - inset), height + 2 * (RUG.reach - inset), RUG.corner - inset / 2), .06, FLOOR.y + .06 + layer * .02, centre, plain(color), LAST.rug - layer).receiveShadow = false; }
      const below = new Mesh(new PlaneGeometry(width * 256 / 144, height * 256 / 144), new MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, toneMapped: false }));
      below.rotation.x = -Math.PI / 2; below.position.set(centre.x, FLOOR.y + .14, centre.z); set.add(below);

      lay(rounded(width, height, corner), thickness, WOOD_TOP, centre, new MeshStandardMaterial({ map: wood, roughness: .6 }), LAST.table, TABLE.edge);
      // A frame of darker wood holds the boards together.
      const ring = rounded(width - .06, height - .06, corner); ring.holes.push(rounded(width - 2 * frame, height - 2 * frame, corner - frame, new Path()));
      lay(ring, .1, WOOD_TOP + .015, centre, dark, LAST.frame, .015);
      lay(rounded(width - 2 * apron.inset, height - 2 * apron.inset, corner / 2), apron.height, WOOD_TOP - thickness, centre, dark, LAST.below);
      const legs = new InstancedMesh(new LatheGeometry([[0, 0], [.34, 0], [.42, .3], [.3, .55], [.42, 2.4], [.52, 4.6], [.36, 4.9], [.56, 5.2], [.56, leg.height], [0, leg.height]].map(([x, y]) => new Vector2(x, y)), 20), dark, 4);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z], i) => legs.setMatrixAt(i, new Matrix4().makeTranslation(centre.x + x! * (width / 2 - leg.inset), FLOOR.y, centre.z + z! * (height / 2 - leg.inset))));
      legs.renderOrder = LAST.below; set.add(legs);
      // A cloth mat with a gold trim: three rounded sheets, each a little smaller and on top of the last.
      for (const [layer, color] of [MAT.color, MAT.trim, MAT.color].entries()) { const inset = layer * .11 + (layer ? .1 : 0);
        lay(rounded(mat.width - 2 * inset, mat.height - 2 * inset, MAT.corner - inset), MAT.thickness / 2, WOOD_TOP + MAT.thickness / 2 + layer * .012, middle, plain(color), LAST.mat - layer).castShadow = !layer; }

      // The lamp's shadows cover the table and what stands on it, and not a bit more: that keeps them sharp.
      span = Math.hypot(width, height);
      lamp.target.position.set(centre.x, 0, centre.z); lamp.position.copy(lamp.target.position).addScaledVector(new Vector3(LAMP.x, LAMP.y, LAMP.z).normalize(), LAMP.away);
      lamp.updateMatrixWorld(); lamp.target.updateMatrixWorld();
      const eye = lamp.shadow.camera; eye.position.copy(lamp.position); eye.lookAt(lamp.target.position); eye.updateMatrixWorld();
      const ends = [-1, 1].flatMap(x => [-1, 1].flatMap(z => [WOOD_TOP, PIECES].map(y => new Vector3(centre.x + x * width / 2, y, centre.z + z * height / 2).applyMatrix4(eye.matrixWorldInverse))));
      const xs = ends.map(end => end.x), ys = ends.map(end => end.y), zs = ends.map(end => -end.z);
      Object.assign(eye, { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys), near: Math.min(...zs) - 5, far: Math.max(...zs) + 1 }); eye.updateProjectionMatrix();
    },
    sit: people.sit,
    /** Told how far the player is from what they look at, and how they look at it. */
    look: (distance: number, { turn }: CameraView) => { dusk.near = distance + span * .7; dusk.far = dusk.near + 70; people.look(turn); }
  };
}
