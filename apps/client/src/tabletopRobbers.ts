import type { Mesh, MeshStandardMaterial } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RobberId } from '@hex/rules';
import { robberPiece } from './constants';
import { MODELS, flat, type Part } from './tabletopModels';

/** A robber made in Blender has one mesh a colour, so it is painted and merged like every other piece. Faceted parts come without normals. */
export const robberParts = ({ scene }: Pick<GLTF, 'scene'>): Part[] => (scene.children as Mesh[]).map(({ geometry, material }) =>
  [geometry.getAttribute('normal') ? geometry : flat(geometry), `#${(material as MeshStandardMaterial).color.getHexString()}`]);

/** Fetches the model of the robber the host chose. Without it the table has the classic one. */
export async function loadRobber(id: RobberId): Promise<void> {
  const piece = robberPiece(id); if (MODELS[piece]) return;
  try {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const parts = robberParts(await new GLTFLoader().loadAsync(`/robbers/${id}.glb`));
    MODELS[piece] = () => parts;
  } catch (error) { console.error(error); MODELS[piece] = MODELS.robber!; }
}
