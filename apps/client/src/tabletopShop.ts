import { CanvasTexture, InstancedMesh, Mesh, SRGBColorSpace, ShaderChunk, type Camera, type Material, type Object3D, type Scene, type Texture } from 'three';
import type { Pictures } from './tabletopPieces';

/** What every part of the 3D table (tabletopScene.ts) is built with. */
export interface Shop {
  scene: Scene; camera: Camera;
  /** A picture painted on a canvas. Paints at once with what there is (`images` empty), and again when its files are in. The same `key` is the same picture. */
  picture: (key: string, width: number, height: number, hrefs: string[], paint: (ink: CanvasRenderingContext2D, images: (HTMLImageElement | undefined)[]) => void) => Texture;
  pictures: Pictures;
  /** Samples a slanted picture is read with (`Texture.anisotropy`). */
  slant: number;
  /** Asks for the next frame. */
  draw: () => void;
  /** Runs `at` every frame with the share of `duration` that has passed, from 0 to 1. A second move of the same thing replaces the first. */
  move: (what: object, duration: number, at: (t: number) => void) => void;
  moving: ReadonlyMap<object, unknown>; stop: (what: object) => void;
  /** Frees what an object holds. A shape that is shared is simply sent to the graphics card again; pictures stay. */
  discard: (object: Object3D) => void;
  /** Things that turn with the player who walks around the table. */
  facing: Set<Object3D>;
}
/** Graphics cards pick a smaller, blurrier copy of a picture that lies slanted or far off. This has them pick a finer one, in halvings of its size: numbers stay crisp. */
const FINER = -.7;
ShaderChunk.map_fragment = ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', `texture2D( map, vMapUv, ${FINER} )`);
const PICTURE = 512;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function openShop(scene: Scene, camera: Camera, draw: () => void, slant: number) {
  let closed = false;
  // Pictures: SVG files painted on canvases, because WebGL takes pixels only. Until a file arrives, and if it never does, the plain colour shows.
  const files = new Map<string, Promise<HTMLImageElement | undefined>>();
  const file = (href: string) => files.get(href) ?? files.set(href, new Promise(done => {
    const image = new Image(); image.onload = () => done(image); image.onerror = () => done(undefined); image.src = href; })).get(href)!;
  const textures = new Map<string, Texture>();
  const picture: Shop['picture'] = (key, width, height, hrefs, paint) => {
    const known = textures.get(key); if (known) return known;
    const sheet = document.createElement('canvas'); sheet.width = width; sheet.height = height;
    const ink = sheet.getContext('2d', { willReadFrequently: true })!; paint(ink, []);
    const texture = new CanvasTexture(sheet); texture.colorSpace = SRGBColorSpace; texture.anisotropy = slant; textures.set(key, texture);
    if (hrefs.length) void Promise.all(hrefs.map(file)).then(images => { if (closed) return; paint(ink, images); texture.needsUpdate = true; draw(); });
    return texture;
  };
  const paddings = new Map<string, number>();
  const pictures: Pictures = { print: picture, figure: (href, ready) => {
    if (paddings.has(href)) ready(paddings.get(href)!);
    else void file(href).then(() => { if (paddings.has(href)) { ready(paddings.get(href)!); draw(); } });
    return picture(href, PICTURE, PICTURE, [href], (ink, [image]) => {
      if (!image) return;
      ink.drawImage(image, 0, 0, PICTURE, PICTURE);
      const { data } = ink.getImageData(0, 0, PICTURE, PICTURE); let row = PICTURE - 1;
      while (row > 0 && !data.subarray(row * PICTURE * 4, (row + 1) * PICTURE * 4).some((value, i) => i % 4 === 3 && value > 128)) row--;
      paddings.set(href, (PICTURE - 1 - row) / PICTURE);
    });
  } };
  const moving = new Map<object, { start: number; duration: number; at: (t: number) => void }>(), facing = new Set<Object3D>();
  const shop: Shop = { scene, camera, picture, pictures, slant, draw, moving, facing, stop: what => { moving.delete(what); },
    move: (what, duration, at) => { if (still()) { moving.delete(what); at(1); } else { at(0); moving.set(what, { start: performance.now(), duration, at }); } draw(); },
    discard: object => { object.removeFromParent(); object.traverse(node => { facing.delete(node); if (node instanceof InstancedMesh) node.dispose(); if (node instanceof Mesh) { node.geometry.dispose(); for (const material of [node.material].flat() as Material[]) material.dispose(); } }); } };
  return { shop,
    /** Moves everything on its way; true while something still is. */
    advance: (now: number) => { for (const [what, { start, duration, at }] of moving) { const t = Math.min(1, Math.max(0, (now - start) / duration)); at(t); if (t === 1) moving.delete(what); } return moving.size > 0; },
    close: () => { closed = true; for (const texture of textures.values()) texture.dispose(); } };
}
