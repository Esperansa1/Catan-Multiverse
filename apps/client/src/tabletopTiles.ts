import { CylinderGeometry, ExtrudeGeometry, Mesh, MeshStandardMaterial, Shape, Vector2, type Group } from 'three';
import type { Board } from '@hex/rules';
import { HEX, art } from './art';
import { NUMBER_DOTS, NUMBER_TOKEN } from './Board';
import { TERRAIN, TERRAIN_ASSETS } from './constants';
import type { Shop } from './tabletopShop';

/** The tiles of the 3D table and their number tokens, in board units. Tile tops are at height 0. */
export const TILE = { thickness: .1, bevel: .018, radius: .985, edge: '#c9a874', rim: '#7b5928', gold: '#f3cc78' } as const;
const TOKEN = { radius: .3, thickness: .05, y: .36, pixels: 256 } as const;
const PICTURE = 512;

export function tileMaker({ picture, facing }: Shop) {
  const hexShape = new Shape(Array.from({ length: 6 }, (_, i) => { const angle = Math.PI * (i / 3 - 1 / 6), reach = TILE.radius - TILE.bevel; return new Vector2(reach * Math.cos(angle), reach * Math.sin(angle)); }));
  const tileShape = new ExtrudeGeometry(hexShape, { depth: TILE.thickness - 2 * TILE.bevel, bevelThickness: TILE.bevel, bevelSize: TILE.bevel, bevelSegments: 2 });
  const corners = tileShape.getAttribute('position'), print = tileShape.getAttribute('uv');
  for (let i = 0; i < corners.count; i++) print.setXY(i, corners.getX(i) / HEX.width + .5, corners.getY(i) / HEX.height + .5);
  tileShape.rotateX(-Math.PI / 2).translate(0, TILE.bevel - TILE.thickness, 0);
  const tokenShape = new CylinderGeometry(TOKEN.radius, TOKEN.radius, TOKEN.thickness, 40).rotateY(Math.PI / 2).translate(0, TOKEN.thickness / 2, 0);

  const tilePicture = (terrain: Board['hexes'][string]['terrain'], overlay?: string) => {
    const width = Math.round(PICTURE * HEX.width / HEX.height), base = TERRAIN_ASSETS[terrain];
    return picture(`tile:${terrain}:${overlay ?? ''}`, width, PICTURE, [...base ? [base] : [], ...overlay ? [art(overlay)] : []], (ink, images) => {
      ink.fillStyle = TERRAIN[terrain].color; ink.fillRect(0, 0, width, PICTURE);
      for (const image of images) if (image) ink.drawImage(image, 0, 0, width, PICTURE);
      const hex = (inset: number) => { ink.beginPath(); for (let i = 0; i < 6; i++) { const angle = Math.PI * (i / 3 - 1 / 6), reach = PICTURE / 2 * (1 - inset); ink.lineTo(width / 2 + reach * Math.cos(angle), PICTURE / 2 + reach * Math.sin(angle)); } ink.closePath(); };
      if (terrain !== 'sea') { ink.lineJoin = 'round'; for (const [color, line] of [[TILE.rim, .075], [TILE.gold, .04]] as const) { ink.strokeStyle = color; ink.lineWidth = line * PICTURE / 2; hex(.03); ink.stroke(); } return; }
      // Printed waves, the same on every piece of sea.
      ink.strokeStyle = 'rgb(183 228 238 / 34%)'; ink.lineWidth = 5; ink.lineCap = 'round';
      for (const [x, y] of [[.22, .34], [.56, .24], [.62, .52], [.2, .62], [.44, .8]] as const) { const left = x * width, wave = width * .055; ink.beginPath(); ink.moveTo(left, y * PICTURE);
        for (let i = 0; i < 3; i++) ink.quadraticCurveTo(left + wave * (2 * i + 1), y * PICTURE + (i % 2 ? 14 : -14), left + wave * (2 * i + 2), y * PICTURE); ink.stroke(); }
    });
  };
  const tokenPicture = (number: number) => picture(`token:${number}`, TOKEN.pixels, TOKEN.pixels, [], ink => {
    const middle = TOKEN.pixels / 2, unit = middle / TOKEN.radius, hot = number === 6 || number === 8, dots = NUMBER_DOTS[number] ?? 0;
    ink.fillStyle = '#fff6dc'; ink.fillRect(0, 0, TOKEN.pixels, TOKEN.pixels);
    ink.strokeStyle = '#cbb27c'; ink.lineWidth = 6; ink.beginPath(); ink.arc(middle, middle, middle * .9, 0, 7); ink.stroke();
    ink.fillStyle = hot ? '#c8192c' : '#1c2a22'; ink.textAlign = 'center'; ink.font = `800 ${NUMBER_TOKEN.numberSize * .82 * unit}px 'Figtree Variable', sans-serif`;
    ink.fillText(String(number), middle, middle + .085 * unit);
    for (let i = 0; i < dots; i++) { ink.beginPath(); ink.arc(middle + (i - (dots - 1) / 2) * .075 * unit, middle + .175 * unit, .024 * unit, 0, 7); ink.fill(); }
  });

  /** Lays all tiles and tokens of a board in `ground`. */
  return (ground: Group, board: Board, tileArt: Record<string, string>) => {
    const cardboard = new MeshStandardMaterial({ color: TILE.edge, roughness: .9 }), seaEdge = new MeshStandardMaterial({ color: '#0a5c8c', roughness: .7 });
    const lay = (x: number, y: number, terrain: Board['hexes'][string]['terrain'], overlay?: string) => {
      const sea = terrain === 'sea' && !overlay;
      const tile = new Mesh(tileShape, [new MeshStandardMaterial({ map: tilePicture(terrain, overlay), roughness: sea ? .38 : .72 }), sea ? seaEdge : cardboard]);
      tile.position.set(x, 0, y); tile.receiveShadow = tile.castShadow = true; ground.add(tile);
    };
    const hexes = Object.values(board.hexes);
    for (const cell of board.frame) lay(cell.x, cell.y, 'sea');
    for (const hex of hexes) lay(hex.x, hex.y, hex.terrain, tileArt[hex.id]);
    const paper = new MeshStandardMaterial({ color: '#e9d8ae', roughness: .8 });
    for (const hex of hexes) if (hex.number) {
      const token = new Mesh(tokenShape, [paper, new MeshStandardMaterial({ map: tokenPicture(hex.number), roughness: .7 }), paper]);
      token.position.set(hex.x, 0, hex.y + TOKEN.y); token.castShadow = token.receiveShadow = true; ground.add(token); facing.add(token);
    }
  };
}
