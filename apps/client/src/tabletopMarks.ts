import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape, type BufferGeometry, type Material } from 'three';
import type { StandingPiece } from './art';
import type { Pictures } from './tabletopPieces';
import { TILE } from './tabletopTiles';

/**
 * What stands or lies on the 3D table with words or a picture on it, in board units. `sign`: a tag in letters of `size`. `counter`: a round
 * counter `size` across. `board`: a big sign `size` wide and `depth` high; a line may end in a tab and a number, and starts with * to stand out.
 * `plank`: a wooden board of `size` by `depth` that other things lie on.
 */
export const MARK = /^(sign|counter|board|plank)$/;
const INK = '#1f2a22', PAPER = '#fffdf2', WOOD = '#804a1b', EDGE = '#4a2c0b', LIGHT = '#fff7e0', AHEAD = '#ffe066', FONT = "'Figtree Variable', sans-serif";
/** Canvas pixels a board unit. */
const PIXELS = 320;
const SIGN = { thickness: .035, foot: .06, pad: .55, letter: .62 } as const, COUNTER = { height: .045, ring: .08 } as const, BOARD = { thickness: .08, foot: .22, lean: -.16 } as const;

function slab(width: number, height: number, thickness: number, corner: number, bevel = .012) {
  const x = width / 2, r = Math.min(corner, x, height / 2), shape = new Shape();
  shape.moveTo(-x + r, 0); shape.absarc(x - r, r, r, -Math.PI / 2, 0); shape.absarc(x - r, height - r, r, 0, Math.PI / 2);
  shape.absarc(-x + r, height - r, r, Math.PI / 2, Math.PI); shape.absarc(-x + r, r, r, Math.PI, Math.PI * 1.5);
  const cut = new ExtrudeGeometry(shape, { depth: thickness - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, bevel);
  const at = cut.getAttribute('position'), print = cut.getAttribute('uv');
  for (let i = 0; i < at.count; i++) print.setXY(i, at.getX(i) / width + .5, at.getY(i) / height);
  return cut;
}
/** The largest letters up to `size` with which a text fits. */
const fit = (ink: CanvasRenderingContext2D, text: string, room: number, size: number) => { ink.font = `800 ${size}px ${FONT}`; ink.font = `800 ${Math.min(size, size * room / ink.measureText(text).width)}px ${FONT}`; };

export function buildMark({ name, size, depth = 1, text = '', paint, picture }: StandingPiece, pictures: Pictures): Group {
  const group = new Group(), wood = (color: string) => new MeshStandardMaterial({ color, roughness: .7 });
  const add = (geometry: BufferGeometry, material: Material | Material[]) => { const mesh = new Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const print = (width: number, height: number, draw: (ink: CanvasRenderingContext2D, image?: HTMLImageElement) => void) => new MeshStandardMaterial({ roughness: .75,
    map: pictures.print(JSON.stringify([name, size, depth, text, paint, picture]), Math.ceil(width * PIXELS), Math.ceil(height * PIXELS), picture ? [picture] : [],
      (ink, [image]) => { ink.setTransform(PIXELS, 0, 0, PIXELS, 0, 0); draw(ink, image); }) });
  group.userData.still = true;
  if (name === 'plank') { const plank = add(slab(size, depth, TILE.thickness, .16, .025), wood(paint ?? '#8a5a2b')); plank.rotation.x = -Math.PI / 2; plank.position.set(0, -TILE.thickness, depth / 2); return group; }
  group.userData.faces = true;
  if (name === 'counter') {
    const face = print(size, size, (ink, image) => {
      ink.fillStyle = paint ?? PAPER; ink.fillRect(0, 0, size, size);
      ink.strokeStyle = 'rgb(29 18 7 / 55%)'; ink.lineWidth = size * COUNTER.ring; ink.beginPath(); ink.arc(size / 2, size / 2, size / 2 * .9, 0, 7); ink.stroke();
      if (image) ink.drawImage(image, size * .08, size * .08, size * .84, size * .84);
      ink.fillStyle = paint ? LIGHT : INK; ink.textAlign = 'center'; if (text) { fit(ink, text, size * .74, size * .62); ink.fillText(text, size / 2, size * .72); }
    }), side = wood(paint ?? '#d9c9a0');
    // A cylinder's lid is printed the right way up only once it is turned a quarter.
    add(new CylinderGeometry(size / 2 * .96, size / 2, COUNTER.height, 32).rotateY(Math.PI / 2).translate(0, COUNTER.height / 2, 0), [side, face, side]);
    return group;
  }
  if (name === 'sign') {
    const height = size * 1.45, width = Math.max(height, text.length * size * SIGN.letter + size * SIGN.pad);
    const face = print(width, height, ink => {
      ink.fillStyle = paint ?? PAPER; ink.fillRect(0, 0, width, height); ink.strokeStyle = EDGE; ink.lineWidth = size * .1; ink.strokeRect(size * .05, size * .05, width - size * .1, height - size * .1);
      ink.fillStyle = paint ? LIGHT : INK; ink.textAlign = 'center'; fit(ink, text, width - size * .4, size); ink.fillText(text, width / 2, height / 2 + size * .36);
    });
    add(slab(width, height, SIGN.thickness, size * .25).translate(0, SIGN.foot * .6, 0), [face, wood(EDGE)]);
    add(slab(width * .7, SIGN.foot, .14, .02).translate(0, 0, -.055), wood('#6b4220'));
    return group;
  }
  const lines = text.split('\n'), row = depth / (lines.length + .35);
  const face = print(size, depth, ink => {
    ink.fillStyle = paint ?? WOOD; ink.fillRect(0, 0, size, depth); ink.strokeStyle = '#f3cc78'; ink.lineWidth = .05; ink.strokeRect(.06, .06, size - .12, depth - .12);
    lines.forEach((line, i) => {
      const [words, count] = line.replace(/^\*/, '').split('\t') as [string, string?], y = row * (i + .92), ahead = line.startsWith('*'); ink.fillStyle = ahead ? AHEAD : LIGHT;
      if (count === undefined) { ink.textAlign = 'center'; fit(ink, words, size - .4, row * (i ? .5 : .68)); ink.fillText(words, size / 2, y); return; }
      ink.textAlign = 'left'; fit(ink, words, size * .62, row * .52); ink.fillText(words, .16, y); ink.textAlign = 'right'; fit(ink, count, size * .25, row * .85); ink.fillText(count, size - .16, y + row * .06);
    });
  });
  const board = add(slab(size, depth, BOARD.thickness, .1).translate(0, BOARD.foot, 0), [face, wood(EDGE)]); board.rotation.x = BOARD.lean;
  for (const side of [-1, 1]) add(new CylinderGeometry(.05, .06, BOARD.foot + .1, 10).translate(side * size * .35, (BOARD.foot + .1) / 2, 0), wood(EDGE));
  return group;
}
