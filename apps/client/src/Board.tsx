import { useState, type ReactNode } from 'react';
import { Board as BoardModel, Player } from '@hex/rules';
import { GAME_ART, PLAYER_PIECE_ASSETS, PORT_ASSETS, TERRAIN, TERRAIN_ASSETS } from './constants';

type VisiblePlayer = Omit<Player, 'hand' | 'development' | 'newDevelopment'> & {
  hand?: Player['hand']; resourceCount?: number; developmentCount?: number;
};
type PlacementKind = 'settlement' | 'road' | 'city' | 'robber';
interface Props {
  board: BoardModel;
  players: VisiblePlayer[];
  legal: { settlements: string[]; roads: string[]; cities: string[]; robberHexes: string[] };
  mode: string | null;
  selected?: { kind: PlacementKind; id: string } | null;
  viewerId?: string;
  onVertex: (id: string) => void;
  onEdge: (id: string) => void;
  onHex: (id: string) => void;
  onOwnedSettlement?: (id: string) => void;
  /** Double-click on a legal spot places the piece directly. */
  onPlace?: (kind: PlacementKind, id: string) => void;
  /** Corners and edges that offer a piece when clicked outside a build mode. */
  suggest?: { vertices: ReadonlySet<string>; edges: ReadonlySet<string> };
  onSuggest?: (kind: 'vertex' | 'edge', id: string) => void;
  /** SVG layers added by expansion modules, drawn above the base pieces. */
  layers?: ReactNode;
}
const HEX_WIDTH = Math.sqrt(3);
const HEX_HEIGHT = 2;
const TILE_BORDER = { outer: '#7b5928', gold: '#f3cc78', outerWidth: .07, goldWidth: .035 } as const;
const PIECE_SIZE = { settlement: .56, city: .64, robber: .52, roadLength: .96, roadWidth: .28, port: .34 } as const;
/** Robber art sits up and to the right of the hex centre, clear of the number token. */
const ROBBER_OFFSET = { x: .13, y: -.6 } as const;
/** Ring drawn around a bobbing settlement that is the selected city spot. */
const CITY_SPOT_RING = .36;
const point = (x: number, y: number) => `${x},${y}`;
// Sea inside the map draws like the surrounding frame water, without a land tile border.
const isSea = (hex: { terrain: string }) => hex.terrain === 'sea';
const hexPoints = (x: number, y: number) =>
  Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI * (index / 3 - 1 / 6);
    return point(x + Math.cos(angle), y + Math.sin(angle));
  }).join(' ');
const NUMBER_DOTS: Record<number, number> = {
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1
};
const NUMBER_TOKEN = {
  width: .62, height: .68, top: .02, numberY: .4,
  numberSize: .42, dotsY: .57, dotRadius: .027, dotSpacing: .105
} as const;

export function Board({ board, players, legal, mode, selected, viewerId, onVertex, onEdge, onHex, onOwnedSettlement, onPlace, suggest, onSuggest, layers }: Props) {
  const [hovered, setHovered] = useState<{ kind: PlacementKind; id: string } | null>(null);
  // A spot shows its ghost piece while hovered or selected.
  const previewing = (kind: PlacementKind, id: string) =>
    (hovered?.kind === kind && hovered.id === id) || (selected?.kind === kind && selected.id === id);
  const spotEvents = (kind: PlacementKind, id: string) => ({
    onPointerEnter: () => setHovered({ kind, id }),
    onPointerLeave: () => setHovered(current => current?.id === id ? null : current),
    onDoubleClick: () => onPlace?.(kind, id)
  });
  const viewerIndex = players.findIndex(player => player.id === viewerId);
  const viewerArt = PLAYER_PIECE_ASSETS[viewerIndex] ?? PLAYER_PIECE_ASSETS[0]!;
  const robberHex = board.robber ? board.hexes[board.robber] : undefined;
  const buildingAt = (id: string) => players.find(player => player.settlements.includes(id) || player.cities.includes(id));
  const roadAt = (id: string) => players.find(player => player.roads.includes(id));
  const pieceArt = (owner: VisiblePlayer) => PLAYER_PIECE_ASSETS[players.indexOf(owner)] ?? PLAYER_PIECE_ASSETS[0]!;
  const corners = Object.values(board.vertices);
  const minX = Math.min(...corners.map(vertex => vertex.x)) - 2.2;
  const maxX = Math.max(...corners.map(vertex => vertex.x)) + 2.2;
  const minY = Math.min(...corners.map(vertex => vertex.y)) - 1.9;
  const maxY = Math.max(...corners.map(vertex => vertex.y)) + 1.9;
  return <svg className={`board ${selected ? 'board-has-selection' : ''}`} viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
    aria-label="Game board" role="img">
    <defs>
      <pattern id="sea-lines" width=".42" height=".42" patternUnits="userSpaceOnUse">
        <path d="M .02 .2 Q .12 .12 .21 .2 T .4 .2" fill="none" stroke="#b7e4ee" strokeWidth=".013" opacity=".31"/>
      </pattern>
    </defs>
    {[...board.frame, ...Object.values(board.hexes).filter(isSea)].map(cell => <g key={cell.id}>
      <polygon points={hexPoints(cell.x, cell.y)} fill={TERRAIN.sea.color} stroke="#3c9cba" strokeWidth=".035"/>
      <polygon points={hexPoints(cell.x, cell.y)} fill="url(#sea-lines)"/>
    </g>)}
    {Object.values(board.hexes).filter(hex => !isSea(hex)).map(hex => {
      const asset = TERRAIN_ASSETS[hex.terrain];
      return asset
        ? <image key={hex.id} href={asset} x={hex.x - HEX_WIDTH / 2} y={hex.y - HEX_HEIGHT / 2}
            width={HEX_WIDTH} height={HEX_HEIGHT} preserveAspectRatio="none" pointerEvents="none"/>
        : <polygon key={hex.id} points={hexPoints(hex.x, hex.y)} fill={TERRAIN[hex.terrain].color}/>;
    })}
    {Object.values(board.hexes).filter(hex => !isSea(hex)).map(hex => <g key={`border:${hex.id}`} pointerEvents="none">
      <polygon points={hexPoints(hex.x, hex.y)} fill="none" stroke={TILE_BORDER.outer}
        strokeWidth={TILE_BORDER.outerWidth} strokeLinejoin="round"/>
      <polygon points={hexPoints(hex.x, hex.y)} fill="none" stroke={TILE_BORDER.gold}
        strokeWidth={TILE_BORDER.goldWidth} strokeLinejoin="round"/>
    </g>)}
    {Object.values(board.hexes).map(hex => {
      const clickable = mode === 'robber' && legal.robberHexes.includes(hex.id);
      const hot = hex.number === 6 || hex.number === 8;
      const dotCount = NUMBER_DOTS[hex.number ?? 0] ?? 0;
      return <g key={hex.id} data-hex-id={hex.id}>
        {hex.number && <g className="number-token" pointerEvents="none"
          shapeRendering="geometricPrecision" textRendering="optimizeLegibility">
          <rect x={hex.x - NUMBER_TOKEN.width / 2} y={hex.y + NUMBER_TOKEN.top}
            width={NUMBER_TOKEN.width} height={NUMBER_TOKEN.height} rx=".055"
            fill="#fffdf2" stroke="#6f6246" strokeWidth=".018"/>
          <text x={hex.x} y={hex.y + NUMBER_TOKEN.numberY} textAnchor="middle"
            fontSize={NUMBER_TOKEN.numberSize} fontWeight="900"
            fill={hot ? '#c8192c' : '#173c26'}>{hex.number}</text>
          {Array.from({ length: dotCount }, (_, index) => <circle key={index}
            cx={hex.x + (index - (dotCount - 1) / 2) * NUMBER_TOKEN.dotSpacing}
            cy={hex.y + NUMBER_TOKEN.dotsY} r={NUMBER_TOKEN.dotRadius}
            fill={hot ? '#c8192c' : '#173c26'}/>)}
        </g>}
        {clickable && <circle className={`placement-marker ${selected?.kind === 'robber' && selected.id === hex.id ? 'placement-marker-selected' : ''}`}
          data-legal-placement="robber" cx={hex.x} cy={hex.y} r=".3"
          onClick={() => onHex(hex.id)} {...spotEvents('robber', hex.id)}/>}
        {clickable && previewing('robber', hex.id) && <image className="placement-ghost" pointerEvents="none"
          href={GAME_ART.robber} x={hex.x + ROBBER_OFFSET.x} y={hex.y + ROBBER_OFFSET.y}
          width={PIECE_SIZE.robber} height={PIECE_SIZE.robber}/>}
      </g>;
    })}
    {/* Drawn once and moved by a CSS transform so it slides between hexes. */}
    {robberHex && <g className="board-robber-slide" pointerEvents="none"
      style={{ transform: `translate(${robberHex.x + ROBBER_OFFSET.x}px, ${robberHex.y + ROBBER_OFFSET.y}px)` }}>
      <image className="board-robber" href={GAME_ART.robber} width={PIECE_SIZE.robber} height={PIECE_SIZE.robber}/>
    </g>}
    {Object.values(board.edges).map(edge => {
      const start = board.vertices[edge.a]!, end = board.vertices[edge.b]!;
      const owner = roadAt(edge.id);
      const isLegal = mode === 'road' && legal.roads.includes(edge.id);
      const suggested = !mode && !!suggest?.edges.has(edge.id);
      const isSelected = selected?.kind === 'road' && selected.id === edge.id;
      const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI - 90;
      return <g key={edge.id} data-edge-id={edge.id} data-owner-id={owner?.id}>
        {owner && <g className="board-road" data-road-piece={edge.id} pointerEvents="none"
          transform={`translate(${midpoint.x} ${midpoint.y}) rotate(${angle})`}>
          <image href={pieceArt(owner).road}
            x={-PIECE_SIZE.roadWidth / 2} y={-PIECE_SIZE.roadLength / 2}
            width={PIECE_SIZE.roadWidth} height={PIECE_SIZE.roadLength}
            preserveAspectRatio="none"/>
        </g>}
        {isLegal && <circle className={`placement-marker ${isSelected ? 'placement-marker-selected' : ''}`}
          data-legal-placement="road" cx={midpoint.x} cy={midpoint.y} r=".23"
          onClick={() => onEdge(edge.id)} {...spotEvents('road', edge.id)}/>}
        {suggested && <circle className="suggest-spot" data-suggest-spot="edge" cx={midpoint.x} cy={midpoint.y} r=".23"
          onClick={() => onSuggest?.('edge', edge.id)}/>}
        {(isLegal || suggested) && previewing('road', edge.id) && <g className="placement-ghost" pointerEvents="none"
          transform={`translate(${midpoint.x} ${midpoint.y}) rotate(${angle})`}>
          <image href={viewerArt.road}
            x={-PIECE_SIZE.roadWidth / 2} y={-PIECE_SIZE.roadLength / 2}
            width={PIECE_SIZE.roadWidth} height={PIECE_SIZE.roadLength}
            preserveAspectRatio="none"/>
        </g>}
      </g>;
    })}
    {Object.values(board.vertices).map(vertex => {
      const owner = buildingAt(vertex.id);
      const isCity = owner?.cities.includes(vertex.id);
      const isLegal = mode === 'settlement'
        ? legal.settlements.includes(vertex.id)
        : mode === 'city' && legal.cities.includes(vertex.id);
      // A city spot is the settlement itself, so it bobs instead of drawing a circle.
      const citySpot = isLegal && mode === 'city' && !!owner;
      const kind: PlacementKind = mode === 'city' ? 'city' : 'settlement';
      const ownedSettlement = owner?.id === viewerId && !isCity;
      const isSelected = selected?.id === vertex.id;
      const suggested = !mode && !!suggest?.vertices.has(vertex.id);
      const size = isCity ? PIECE_SIZE.city : PIECE_SIZE.settlement;
      const ghostSize = kind === 'city' ? PIECE_SIZE.city : PIECE_SIZE.settlement;
      return <g key={vertex.id} data-vertex-id={vertex.id} data-owner-id={owner?.id}
        onClick={() => {
          if (suggested && owner) onSuggest?.('vertex', vertex.id);
          else if (ownedSettlement && !isLegal) onOwnedSettlement?.(vertex.id);
        }}
        className={ownedSettlement || (suggested && owner) ? 'clickable' : ''}>
        {vertex.port && !owner && <image href={PORT_ASSETS[vertex.port]}
          x={vertex.x - PIECE_SIZE.port / 2} y={vertex.y - PIECE_SIZE.port / 2}
          width={PIECE_SIZE.port} height={PIECE_SIZE.port}/>}
        {citySpot && isSelected && <circle className="placement-ring" pointerEvents="none"
          cx={vertex.x} cy={vertex.y} r={CITY_SPOT_RING}/>}
        {/* The wrapper stays mounted so toggling the city spot never replays the piece fade-in. */}
        {owner && <g className={citySpot ? `placement-marker-piece ${isSelected ? 'placement-marker-selected' : ''}` : undefined}
          data-legal-placement={citySpot ? 'city' : undefined}
          onClick={citySpot ? event => { event.stopPropagation(); onVertex(vertex.id); } : undefined}
          {...(citySpot ? spotEvents('city', vertex.id) : {})}>
          <image className="board-piece"
            href={isCity ? pieceArt(owner).city : pieceArt(owner).settlement}
            x={vertex.x - size / 2} y={vertex.y - size / 2}
            width={size} height={size}/>
        </g>}
        {isLegal && !citySpot && <circle className={`placement-marker ${isSelected ? 'placement-marker-selected' : ''}`}
          data-legal-placement={mode ?? undefined} cx={vertex.x} cy={vertex.y} r=".26"
          onClick={event => { event.stopPropagation(); onVertex(vertex.id); }} {...spotEvents(kind, vertex.id)}/>}
        {suggested && !owner && <circle className="suggest-spot" data-suggest-spot="vertex" cx={vertex.x} cy={vertex.y} r=".26"
          onClick={event => { event.stopPropagation(); onSuggest?.('vertex', vertex.id); }}/>}
        {(isLegal || (suggested && !owner)) && previewing(kind, vertex.id) && <image className="placement-ghost" pointerEvents="none"
          href={kind === 'city' ? viewerArt.city : viewerArt.settlement}
          x={vertex.x - ghostSize / 2} y={vertex.y - ghostSize / 2} width={ghostSize} height={ghostSize}/>}
      </g>;
    })}
    {layers}
  </svg>;
}
