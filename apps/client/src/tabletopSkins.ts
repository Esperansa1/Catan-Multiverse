import type { Mesh, MeshStandardMaterial } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GameSkins } from '@hex/rules';
import { SKIN_KINDS, gameKinds, skinModel, skinPiece } from './skins';
import './tabletopLooks';
import { MODELS, flat, type Part } from './tabletopModels';

/** A model made in Blender has one mesh a colour, so it is painted and merged like every other piece. Faceted parts come without normals. */
export const skinParts = ({ scene }: Pick<GLTF, 'scene'>): Part[] => (scene.children as Mesh[]).map(({ geometry, material }) =>
  [geometry.getAttribute('normal') ? geometry : flat(geometry), `#${(material as MeshStandardMaterial).color.getHexString()}`]);

/** Fetches the models of the skins the host chose, and no others; those of tabletopLooks.ts are here already. Without its model a piece looks classic. */
export const loadSkins = (skins: GameSkins) => Promise.all(gameKinds.map(async kind => {
  const piece = skinPiece(kind, skins[kind]); if (MODELS[piece]) return;
  try {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const parts = skinParts(await new GLTFLoader().loadAsync(skinModel(kind, skins[kind])));
    MODELS[piece] = () => parts;
  } catch (error) { console.error(error); MODELS[piece] = MODELS[SKIN_KINDS[kind].piece]!; }
}));
