import { Board as BoardModel, Player, Terrain } from '@hex/rules';
import { BUILD_ASSETS, GAME_ART, PLAYER_PIECE_ASSETS, PORT_ASSETS, TERRAIN, TERRAIN_ATLAS } from './constants';

type VisiblePlayer = Omit<Player, 'hand' | 'development' | 'newDevelopment'> & {
  hand?: Player['hand']; resourceCount?: number; developmentCount?: number;
};
type PlacementKind = 'settlement' | 'road' | 'city' | 'robber';
interface Props {
  board: BoardModel;
  players: VisiblePlayer[];
  legal: { settlements: string[]; roads: string[]; cities: string[] };
  mode: PlacementKind | null;
  selected?: { kind: PlacementKind; id: string } | null;
  viewerId?: string;
  onVertex: (id: string) => void;
  onEdge: (id: string) => void;
  onHex: (id: string) => void;
  onOwnedSettlement?: (id: string) => void;
}
const SEA_RING_RADIUS = 3;
const LAND_RADIUS = 2;
const HEX_WIDTH = Math.sqrt(3);
const HEX_HEIGHT = 2;
const PIECE_SIZE = { settlement: .56, city: .64, robber: .52, roadLength: .86, roadWidth: .22, port: .34 } as const;
const point = (x: number, y: number) => `${x},${y}`;
const hexPoints = (x: number, y: number) =>
  Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI * (index / 3 - 1 / 6);
    return point(x + Math.cos(angle), y + Math.sin(angle));
  }).join(' ');
const SEA_RING = (() => {
  const cells: { id: string; x: number; y: number }[] = [];
  for (let row = -SEA_RING_RADIUS; row <= SEA_RING_RADIUS; row++) {
    for (let column = -SEA_RING_RADIUS; column <= SEA_RING_RADIUS; column++) {
      const distance = Math.max(Math.abs(column), Math.abs(row), Math.abs(column + row));
      if (distance <= LAND_RADIUS || distance > SEA_RING_RADIUS) continue;
      cells.push({ id: `sea:${column},${row}`, x: HEX_WIDTH * (column + row / 2), y: 1.5 * row });
    }
  }
  return cells;
})();
const NUMBER_DOTS: Record<number, number> = {
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1
};

export function Board({ board, players, legal, mode, selected, viewerId, onVertex, onEdge, onHex, onOwnedSettlement }: Props) {
  const buildingAt = (id: string) => players.find(player => player.settlements.includes(id) || player.cities.includes(id));
  const roadAt = (id: string) => players.find(player => player.roads.includes(id));
  const pieceArt = (owner: VisiblePlayer) => PLAYER_PIECE_ASSETS[players.indexOf(owner)] ?? PLAYER_PIECE_ASSETS[0]!;
  const corners = Object.values(board.vertices);
  const minX = Math.min(...corners.map(vertex => vertex.x)) - 2.2;
  const maxX = Math.max(...corners.map(vertex => vertex.x)) + 2.2;
  const minY = Math.min(...corners.map(vertex => vertex.y)) - 1.9;
  const maxY = Math.max(...corners.map(vertex => vertex.y)) + 1.9;
  return <svg className="board" viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
    aria-label="Game board" role="img">
    <defs>
      <pattern id="sea-lines" width=".42" height=".42" patternUnits="userSpaceOnUse">
        <path d="M .02 .2 Q .12 .12 .21 .2 T .4 .2" fill="none" stroke="#b7e4ee" strokeWidth=".013" opacity=".31"/>
      </pattern>
      <filter id="tile-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy=".045" stdDeviation=".04" floodColor="#073b5e" floodOpacity=".52"/>
      </filter>
    </defs>
    {SEA_RING.map(cell => <g key={cell.id}>
      <polygon points={hexPoints(cell.x, cell.y)} fill="#0875ad" stroke="#3c9cba" strokeWidth=".035"/>
      <polygon points={hexPoints(cell.x, cell.y)} fill="url(#sea-lines)"/>
    </g>)}
    {Object.values(board.hexes).map((hex, index) => {
      const vertices = hex.vertices.map(id => board.vertices[id]!);
      const points = vertices.map(vertex => point(vertex.x, vertex.y)).join(' ');
      const clickable = mode === 'robber' && board.robber !== hex.id;
      const atlasCenter = TERRAIN_ATLAS.centers[hex.terrain as keyof typeof TERRAIN_ATLAS.centers];
      const atlasScale = HEX_WIDTH / TERRAIN_ATLAS.tileWidth;
      const hot = hex.number === 6 || hex.number === 8;
      return <g key={hex.id} data-hex-id={hex.id}
        data-legal-placement={clickable ? 'robber' : undefined}
        onClick={() => clickable && onHex(hex.id)}
        className={`${clickable ? 'clickable' : ''} ${selected?.kind === 'robber' && selected.id === hex.id ? 'board-selected' : ''}`}>
        <defs><clipPath id={`tile-clip-${index}`}><polygon points={points}/></clipPath></defs>
        <polygon points={points} fill="#f8edd0" stroke="#b7ebec" strokeWidth=".24" strokeLinejoin="round"/>
        <polygon points={points} fill={TERRAIN[hex.terrain].color} stroke="#e2aa43"
          strokeWidth=".085" strokeLinejoin="round" filter="url(#tile-shadow)"/>
        {atlasCenter && <image href={TERRAIN_ATLAS.image} pointerEvents="none"
          x={hex.x - atlasCenter[0] * atlasScale} y={hex.y - atlasCenter[1] * atlasScale}
          width={TERRAIN_ATLAS.sourceSize * atlasScale} height={TERRAIN_ATLAS.sourceSize * atlasScale}
          clipPath={`url(#tile-clip-${index})`}/>}
        <polygon points={points} fill="none" stroke="#f6c667" strokeWidth=".06" strokeLinejoin="round"/>
        {hex.number && <g className="number-token" pointerEvents="none">
          <rect x={hex.x - .29} y={hex.y + .07} width=".58" height=".76" rx=".055"
            fill="#fffdf2" stroke="#6f6246" strokeWidth=".018"/>
          <text x={hex.x} y={hex.y + .49} textAnchor="middle" fontSize=".28" fontWeight="900"
            fill={hot ? '#c8192c' : '#173c26'}>{hex.number}</text>
          <text x={hex.x} y={hex.y + .63} textAnchor="middle" fontSize=".075"
            fill={hot ? '#c8192c' : '#173c26'}>{'•'.repeat(NUMBER_DOTS[hex.number] ?? 0)}</text>
        </g>}
        {board.robber === hex.id && <image className="board-robber" pointerEvents="none" href={GAME_ART.robber}
          x={hex.x + .13} y={hex.y - .6} width={PIECE_SIZE.robber} height={PIECE_SIZE.robber}/>}
        {clickable && <circle className="hex-hit-target" cx={hex.x} cy={hex.y} r=".32"
          fill="transparent" pointerEvents="all"/>}
      </g>;
    })}
    {Object.values(board.edges).map(edge => {
      const start = board.vertices[edge.a]!, end = board.vertices[edge.b]!;
      const owner = roadAt(edge.id);
      const isLegal = mode === 'road' && legal.roads.includes(edge.id);
      const isSelected = selected?.kind === 'road' && selected.id === edge.id;
      const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI - 90;
      return <g key={edge.id} data-edge-id={edge.id} data-owner-id={owner?.id}
        data-legal-placement={isLegal ? 'road' : undefined}
        onClick={() => isLegal && onEdge(edge.id)}
        className={isLegal ? 'clickable placement-option' : ''}>
        {(owner || isLegal) && <image className={`${isLegal ? 'placement-ghost' : 'board-piece'} ${isSelected ? 'placement-selected' : ''}`}
            href={owner ? pieceArt(owner).road : BUILD_ASSETS.road}
            x={midpoint.x - PIECE_SIZE.roadWidth / 2}
            y={midpoint.y - PIECE_SIZE.roadLength / 2}
            width={PIECE_SIZE.roadWidth} height={PIECE_SIZE.roadLength}
            transform={`rotate(${angle} ${midpoint.x} ${midpoint.y})`}/>}
        {isLegal && <><line x1={start.x} y1={start.y} x2={end.x} y2={end.y}
          stroke="transparent" strokeWidth=".32"/>
          </>}
      </g>;
    })}
    {Object.values(board.vertices).map(vertex => {
      const owner = buildingAt(vertex.id);
      const isCity = owner?.cities.includes(vertex.id);
      const isLegal = mode === 'settlement'
        ? legal.settlements.includes(vertex.id)
        : mode === 'city' && legal.cities.includes(vertex.id);
      const ownedSettlement = owner?.id === viewerId && !isCity;
      const isSelected = selected?.id === vertex.id;
      const size = isCity ? PIECE_SIZE.city : PIECE_SIZE.settlement;
      return <g key={vertex.id} data-vertex-id={vertex.id} data-owner-id={owner?.id}
        data-legal-placement={isLegal ? mode : undefined}
        onClick={() => {
          if (isLegal) onVertex(vertex.id);
          else if (ownedSettlement) onOwnedSettlement?.(vertex.id);
        }}
        className={isLegal || ownedSettlement ? 'clickable placement-option' : ''}>
        {vertex.port && !owner && <image href={PORT_ASSETS[vertex.port]}
          x={vertex.x - PIECE_SIZE.port / 2} y={vertex.y - PIECE_SIZE.port / 2}
          width={PIECE_SIZE.port} height={PIECE_SIZE.port}/>}
        {isLegal && !owner && <image className={`placement-ghost ${isSelected ? 'placement-selected' : ''}`}
          href={BUILD_ASSETS.settlement} x={vertex.x - size / 2} y={vertex.y - size / 2}
          width={size} height={size}/>}
        {owner && <image className={`board-piece ${ownedSettlement && mode === 'city' ? 'upgrade-option' : ''}`}
            href={isCity ? pieceArt(owner).city : pieceArt(owner).settlement}
            x={vertex.x - size / 2} y={vertex.y - size / 2}
            width={size} height={size}/>}
        {(isLegal || ownedSettlement) && <circle cx={vertex.x} cy={vertex.y} r=".26" fill="transparent"/>}
      </g>;
    })}
  </svg>;
}
