import { Mesh, MeshStandardMaterial, type Group } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Board } from '@hex/rules';
import { harborsOf } from './Board';
import { PORT_ASSETS } from './constants';
import { buildPiece } from './tabletopPieces';
import type { Shop } from './tabletopShop';

/** The harbours of the 3D table, in board units: two piers to the corners they serve, and the ship that shows what they trade. */
const PIER = { wood: '#b9772f', width: .1, height: .05, reach: .62 } as const;
const HARBOR_SIZE = .86;

export function buildHarbors({ pictures, facing }: Shop, ground: Group, board: Board) {
  const plank = new MeshStandardMaterial({ color: PIER.wood, roughness: .8 });
  for (const harbor of harborsOf(board)) {
    for (const end of harbor.ends) {
      const dx = (harbor.x - end.x) * PIER.reach, dy = (harbor.y - end.y) * PIER.reach;
      const pier = new Mesh(new RoundedBoxGeometry(Math.hypot(dx, dy), PIER.height, PIER.width, 1, .015), plank);
      pier.position.set(end.x + dx / 2, PIER.height / 2, end.y + dy / 2); pier.rotation.y = -Math.atan2(dy, dx); pier.castShadow = pier.receiveShadow = true; ground.add(pier);
    }
    const sign = buildPiece({ name: 'harbor', x: harbor.x, y: harbor.y, size: HARBOR_SIZE }, pictures, false, PORT_ASSETS[harbor.port]);
    sign.position.set(harbor.x, 0, harbor.y); ground.add(sign); facing.add(sign);
  }
}
