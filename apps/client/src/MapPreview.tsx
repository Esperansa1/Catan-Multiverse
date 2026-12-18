import { createBoard, type Board } from '@hex/rules';

/** Any seed gives the map's shape; terrain is new every game, so the preview draws neutral land. */
const PREVIEW_SEED = 1;
const PAD = 1.1;
const cache = new Map<string, Board>();
const boardFor = (mapId: string, players: number) => {
  const key = `${mapId}:${players}`;
  if (!cache.has(key)) cache.set(key, createBoard(mapId, PREVIEW_SEED, players));
  return cache.get(key)!;
};
const corners = (x: number, y: number) => Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return `${(x + Math.cos(a)).toFixed(3)},${(y + Math.sin(a)).toFixed(3)}`;
}).join(' ');

/** The outline of a map: land, sea and unexplored hexes, with a dot on each harbor corner. */
export function MapPreview({ mapId, players }: { mapId: string; players: number }) {
  const board = boardFor(mapId, players);
  const cells = [...board.frame.map(c => ({ id: c.id, x: c.x, y: c.y, kind: 'sea' })),
    ...Object.values(board.hexes).map(h => ({ id: h.id, x: h.x, y: h.y, kind: h.terrain === 'sea' || h.terrain === 'fog' ? h.terrain : 'land' }))];
  const xs = cells.map(c => c.x), ys = cells.map(c => c.y);
  const box = [Math.min(...xs) - PAD, Math.min(...ys) - PAD, Math.max(...xs) - Math.min(...xs) + 2 * PAD, Math.max(...ys) - Math.min(...ys) + 2 * PAD];
  return <svg className="map-preview" viewBox={box.join(' ')} aria-hidden="true">
    {cells.map(c => <polygon key={c.id} className={`preview-${c.kind}`} points={corners(c.x, c.y)}/>)}
    {Object.values(board.vertices).filter(v => v.port).map(v => <circle key={v.id} className="preview-harbor" cx={v.x} cy={v.y} r=".22"/>)}
  </svg>;
}
