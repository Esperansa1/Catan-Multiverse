import { memo, useContext, useState, type ReactNode } from 'react';
import { Board as BoardModel, Player, type Skins } from '@hex/rules';
import { BoardImage, HEX, HexArt, HexSpot, StandContext, Standing, hexPoints, paintOf, seatOf } from './art';
import { PLAYER_PIECE_ASSETS, PORT_ASSETS, TERRAIN, TERRAIN_ASSETS } from './constants';
import { useFresh, usePop, type Paid } from './motion';
import { skinArt, skinPiece } from './skins';

type VisiblePlayer = Omit<Player, 'hand' | 'development' | 'newDevelopment'> & {
  hand?: Player['hand']; resourceCount?: number; developmentCount?: number;
};
type PlacementKind = 'settlement' | 'road' | 'city' | 'robber';
interface Props {
  board: BoardModel;
  players: VisiblePlayer[];
  legal: { settlements: string[]; roads: string[]; cities: string[]; robberHexes: string[] };
  mode: string | null;
  /** The looks the host chose; without them everything is classic. */
  skins?: Skins;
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
  /** Art of expansion hexes by hex id, drawn under the number tokens and pieces. */
  tileArt?: Record<string, string>;
  /** What the drawing shows when more than the island belongs to it; by default the island and its harbours. */
  frame?: { x: number; y: number; width: number; height: number };
  /** The hexes that light up because their number was just rolled. */
  paid?: Paid;
}
/** For a board that is only looked at. */
export const NO_LEGAL: Props['legal'] = { settlements: [], roads: [], cities: [], robberHexes: [] };
const TILE_BORDER = { outer: '#7b5928', gold: '#f3cc78', outerWidth: .07, goldWidth: .035 } as const;
const PIECE_SIZE = { settlement: .56, city: .64, robber: .52, roadLength: .96, roadWidth: .28, harbor: .8 } as const;
/** Robber art sits up and to the right of the hex centre, clear of the number token. */
const ROBBER_OFFSET = { x: .13, y: -.6 } as const;
export const robberAt = (hex: { x: number; y: number }) => ({ name: 'robber', size: PIECE_SIZE.robber,
  x: hex.x + ROBBER_OFFSET.x + PIECE_SIZE.robber / 2, y: hex.y + ROBBER_OFFSET.y + PIECE_SIZE.robber / 2 });
/** How solid the 3D table shows a piece that is only being considered; the flat one is styled by `.placement-ghost`. */
const GHOST = .6;
/** A harbor ship lies this far off its coast edge, joined by a pier to each corner it serves. */
const HARBOR = { offshore: .58, pier: .62, wood: '#dd952f', edge: '#603913', width: .07, edgeWidth: .13 } as const;
/** Ring drawn around a bobbing settlement that is the selected city spot. */
const CITY_SPOT_RING = .36;
/** The ring that spreads from a piece somebody has just placed. */
const NEW_PIECE_RING = .52;
/** The sea is one sheet of water reaching this far past the board, so panning and zooming out never show its edge. */
const SEA_REACH = 40;
/** The waves on it stop sooner, still out of sight: a browser draws far more than the screen shows, and patterns take it long. */
const WAVES_REACH = 16;
/** Solid, and one shape each: see-through ones, a hex at a time, took a third of the time the whole board does. */
const COAST = { shallow: '#1a87b7', shallowWidth: .85, surf: '#54adcf', surfWidth: .34 } as const;
// Sea inside the map draws like the surrounding frame water, without a land tile border.
const isSea = (hex: { terrain: string }) => hex.terrain === 'sea';
/** One entry per harbor: its two corners, and where its ship lies out at sea. */
export function harborsOf(board: BoardModel) {
  const partners = (id: string) => board.vertices[id]!.edges.map(e => board.edges[e]!)
    .filter(e => e.hexes.filter(h => !isSea(board.hexes[h]!)).length === 1 && !used.has(e.a) && !used.has(e.b)
      && board.vertices[e.a]!.port === board.vertices[e.b]!.port);
  const used = new Set<string>(); const open = new Set(Object.values(board.vertices).filter(v => v.port).map(v => v.id));
  const harbors: { id: string; port: keyof typeof PORT_ASSETS; ends: { x: number; y: number }[]; x: number; y: number }[] = [];
  while (open.size) {
    // Two harbors of one kind can touch: a corner with a single partner settles which corners belong together.
    const id = [...open].reduce((best, v) => (partners(v).length || 9) < (partners(best).length || 9) ? v : best);
    const edge = partners(id)[0]; if (!edge) break;
    const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!; const land = board.hexes[edge.hexes.find(h => !isSea(board.hexes[h]!))!]!;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; const reach = Math.hypot(mid.x - land.x, mid.y - land.y);
    harbors.push({ id: edge.id, port: a.port!, ends: [a, b], x: mid.x + (mid.x - land.x) / reach * HARBOR.offshore, y: mid.y + (mid.y - land.y) / reach * HARBOR.offshore });
    for (const v of [a.id, b.id]) { used.add(v); open.delete(v); }
  }
  return harbors;
}
export const NUMBER_DOTS: Record<number, number> = {
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1
};
export const NUMBER_TOKEN = {
  width: .62, height: .68, top: .02, numberY: .4,
  numberSize: .42, dotsY: .57, dotRadius: .027, dotSpacing: .105
} as const;

/** The island and its harbours. */
export function frameOf(board: BoardModel) {
  const xs = Object.values(board.vertices).map(vertex => vertex.x), ys = Object.values(board.vertices).map(vertex => vertex.y);
  const x = Math.min(...xs) - 2.2, y = Math.min(...ys) - 1.9;
  return { x, y, width: Math.max(...xs) + 2.2 - x, height: Math.max(...ys) + 1.9 - y };
}

/** Sea, tiles, harbours and tile art. They are most of the drawing and rarely change, so React skips them on every other move. */
const Ground = memo(function Ground({ board, tileArt }: Required<Pick<Props, 'board' | 'tileArt'>>) {
  const own = frameOf(board), harbors = harborsOf(board);
  const land = Object.values(board.hexes).filter(hex => !isSea(hex)).map(hex => `M${hexPoints(hex.x, hex.y)}Z`).join('');
  return <><defs>
    <pattern id="sea-lines" width="2.4" height="1.6" patternUnits="userSpaceOnUse">
      <path d="M.2 .4Q.35 .28 .5 .4T.8 .4M1.5 1.15Q1.65 1.03 1.8 1.15T2.1 1.15M1.35 .3Q1.45 .22 1.55 .3M.35 1.3Q.45 1.22 .55 1.3" fill="none" stroke="#b7e4ee" strokeWidth=".025" strokeLinecap="round" opacity=".28"/>
    </pattern>
  </defs>
  <g pointerEvents="none" data-sea>
    {([[TERRAIN.sea.color, SEA_REACH], ['url(#sea-lines)', WAVES_REACH]] as const).map(([fill, reach]) => <rect key={fill} x={own.x - reach} y={own.y - reach}
      width={own.width + 2 * reach} height={own.height + 2 * reach} fill={fill}/>)}
    {([[COAST.shallow, COAST.shallowWidth], [COAST.surf, COAST.surfWidth]] as const).map(([color, width]) => <path key={color} fill={color} stroke={color} strokeWidth={width} strokeLinejoin="round" d={land}/>)}
    {/* Only sea that ships sail on shows its edges. */}
    {Object.values(board.hexes).filter(isSea).map(hex => <polygon key={hex.id} points={hexPoints(hex.x, hex.y)} fill="none" stroke="#a9dcec" strokeWidth=".02" opacity=".35"/>)}
  </g>
  {Object.values(board.hexes).filter(hex => !isSea(hex)).map(hex => {
    const asset = TERRAIN_ASSETS[hex.terrain];
    return asset
      ? <image key={hex.id} href={asset} x={hex.x - HEX.width / 2} y={hex.y - HEX.height / 2}
          width={HEX.width} height={HEX.height} preserveAspectRatio="none" pointerEvents="none"/>
      : <polygon key={hex.id} points={hexPoints(hex.x, hex.y)} fill={TERRAIN[hex.terrain].color}/>;
  })}
  <g pointerEvents="none" fill="none" strokeLinejoin="round">
    <path d={land} stroke={TILE_BORDER.outer} strokeWidth={TILE_BORDER.outerWidth}/>
    <path d={land} stroke={TILE_BORDER.gold} strokeWidth={TILE_BORDER.goldWidth}/>
  </g>
  {harbors.map(h => <g key={h.id} data-harbor={h.port} pointerEvents="none">
    {([[HARBOR.edge, HARBOR.edgeWidth], [HARBOR.wood, HARBOR.width]] as const).map(([color, width]) => h.ends.map((end, i) => <line key={`${color}${i}`}
      x1={end.x} y1={end.y} x2={end.x + (h.x - end.x) * HARBOR.pier} y2={end.y + (h.y - end.y) * HARBOR.pier} stroke={color} strokeWidth={width} strokeLinecap="round"/>))}
    <BoardImage href={PORT_ASSETS[h.port]} x={h.x} y={h.y} size={PIECE_SIZE.harbor}/></g>)}
  {Object.entries(tileArt).map(([id, name]) => { const hex = board.hexes[id]; return hex && <HexArt key={`art:${id}`} x={hex.x} y={hex.y} name={name}/>; })}</>;
}, (before, after) => before.board.hexes === after.board.hexes && before.board.vertices === after.board.vertices
  && Object.keys(before.tileArt).length === Object.keys(after.tileArt).length && Object.entries(after.tileArt).every(([id, name]) => before.tileArt[id] === name));

export function Board({ board, players, legal, mode, skins, selected, viewerId, onVertex, onEdge, onHex, onOwnedSettlement, onPlace, suggest, onSuggest, layers, tileArt = {}, frame, paid }: Props) {
  const robber = skins?.robber ?? 'classic';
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
  const isFresh = useFresh(players.flatMap(player => [...player.roads, ...player.settlements, ...player.cities.map(city => `city:${city}`)]));
  const robberHop = usePop(board.robber);
  const ring = (piece: string, { x, y }: { x: number; y: number }, owner: string) => flat && isFresh(piece) &&
    <circle key={piece} className="piece-ring" cx={x} cy={y} r={NEW_PIECE_RING} stroke={paintOf(players, owner)}/>;
  const shown = frame ?? frameOf(board);
  // The 3D table prints the sea, tiles and harbors itself, and this board lies on it for its spots and signs.
  const flat = !useContext(StandContext);
  return <svg className={`board ${selected ? 'board-has-selection' : ''}`} viewBox={`${shown.x} ${shown.y} ${shown.width} ${shown.height}`}
    aria-label="Game board" role="group">
    {flat && <Ground board={board} tileArt={tileArt}/>}
    {/* Unseen, and tells the game log what not to cover (GameLog.tsx). */}
    {!flat && Object.values(board.hexes).filter(hex => !isSea(hex)).map(hex => <polygon key={hex.id} points={hexPoints(hex.x, hex.y)} fill="none"/>)}
    {Object.values(board.hexes).map(hex => {
      const clickable = mode === 'robber' && legal.robberHexes.includes(hex.id);
      const hot = hex.number === 6 || hex.number === 8;
      const dotCount = NUMBER_DOTS[hex.number ?? 0] ?? 0, pays = flat && !!paid?.hexes.includes(hex.id);
      return <g key={hex.id} data-hex-id={hex.id}>
        {clickable && <g className={`robber-spot ${selected?.kind === 'robber' && selected.id === hex.id ? 'robber-spot-selected' : ''}`}
          data-legal-placement="robber" onClick={() => onHex(hex.id)} {...spotEvents('robber', hex.id)}>
          <HexSpot x={hex.x} y={hex.y}/></g>}
        {pays && <polygon key={`paid:${paid!.roll}`} className="hex-paid" points={hexPoints(hex.x, hex.y, .96)}/>}
        {hex.number && <g key={pays ? `token:${paid!.roll}` : 'token'} className={`number-token ${pays ? 'number-token-paid' : ''}`} pointerEvents="none" opacity={flat ? undefined : 0}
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
        {clickable && previewing('robber', hex.id) && <Standing {...robberAt(hex)} name={skinPiece('robber', robber)} opacity={GHOST}><image className="placement-ghost" pointerEvents="none"
          href={skinArt('robber', robber)} x={hex.x + ROBBER_OFFSET.x} y={hex.y + ROBBER_OFFSET.y}
          width={PIECE_SIZE.robber} height={PIECE_SIZE.robber}/></Standing>}
      </g>;
    })}
    {/* Drawn once and moved by a CSS transform so it slides between hexes. */}
    {robberHex && <Standing {...robberAt(robberHex)} name={skinPiece('robber', robber)}><g className="board-robber-slide" pointerEvents="none"
      style={{ transform: `translate(${robberHex.x + ROBBER_OFFSET.x}px, ${robberHex.y + ROBBER_OFFSET.y}px)` }}>
      <image className={`board-robber ${robberHop ?? ''}`} href={skinArt('robber', robber)} width={PIECE_SIZE.robber} height={PIECE_SIZE.robber}/>
    </g></Standing>}
    {Object.values(board.edges).map(edge => {
      const start = board.vertices[edge.a]!, end = board.vertices[edge.b]!;
      const owner = roadAt(edge.id);
      const isLegal = mode === 'road' && legal.roads.includes(edge.id);
      const suggested = !mode && !!suggest?.edges.has(edge.id);
      const isSelected = selected?.kind === 'road' && selected.id === edge.id;
      const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI - 90;
      return <g key={edge.id} data-edge-id={edge.id} data-owner-id={owner?.id}>
        {owner && <Standing name="road" {...midpoint} size={PIECE_SIZE.roadLength} seat={seatOf(players, owner.id)}><g className="board-road" data-road-piece={edge.id} pointerEvents="none"
          transform={`translate(${midpoint.x} ${midpoint.y}) rotate(${angle}) scale(${PIECE_SIZE.roadWidth} ${PIECE_SIZE.roadLength})`}>
          <image href={pieceArt(owner).road}
            x="-.5" y="-.5" width="1" height="1"
            preserveAspectRatio="none"/>
        </g></Standing>}
        {owner && ring(edge.id, midpoint, owner.id)}
        {isLegal && <Standing name={isSelected ? 'spot_chosen' : 'spot'} {...midpoint} size={.23}><circle className={`placement-marker ${isSelected ? 'placement-marker-selected' : ''}`}
          data-legal-placement="road" cx={midpoint.x} cy={midpoint.y} r=".23"
          onClick={() => onEdge(edge.id)} {...spotEvents('road', edge.id)}/></Standing>}
        {suggested && <circle className="suggest-spot" data-suggest-spot="edge" cx={midpoint.x} cy={midpoint.y} r=".23"
          onClick={() => onSuggest?.('edge', edge.id)}/>}
        {(isLegal || suggested) && previewing('road', edge.id) && <Standing name="road" {...midpoint} size={PIECE_SIZE.roadLength} seat={seatOf(players, viewerId)} opacity={GHOST}><g className="placement-ghost" pointerEvents="none"
          transform={`translate(${midpoint.x} ${midpoint.y}) rotate(${angle}) scale(${PIECE_SIZE.roadWidth} ${PIECE_SIZE.roadLength})`}>
          <image href={viewerArt.road}
            x="-.5" y="-.5" width="1" height="1"
            preserveAspectRatio="none"/>
        </g></Standing>}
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
        {citySpot && <Standing name="cue" x={vertex.x} y={vertex.y} size={CITY_SPOT_RING}>{isSelected && <circle className="placement-ring" pointerEvents="none"
          cx={vertex.x} cy={vertex.y} r={CITY_SPOT_RING}/>}</Standing>}
        {/* The wrapper stays mounted so toggling the city spot never replays the piece fade-in. */}
        {owner && <g className={citySpot ? `placement-marker-piece ${isSelected ? 'placement-marker-selected' : ''}` : undefined}
          data-legal-placement={citySpot ? 'city' : undefined}
          onClick={citySpot ? event => { event.stopPropagation(); onVertex(vertex.id); } : undefined}
          {...(citySpot ? spotEvents('city', vertex.id) : {})}>
          <Standing name={isCity ? 'city' : 'settlement'} x={vertex.x} y={vertex.y} size={size} seat={seatOf(players, owner.id)}><image key={isCity ? 'city' : 'settlement'} className="board-piece"
            href={isCity ? pieceArt(owner).city : pieceArt(owner).settlement}
            x={vertex.x - size / 2} y={vertex.y - size / 2}
            width={size} height={size}/></Standing>
        </g>}
        {owner && ring(isCity ? `city:${vertex.id}` : vertex.id, vertex, owner.id)}
        {isLegal && !citySpot && <Standing name={isSelected ? 'spot_chosen' : 'spot'} x={vertex.x} y={vertex.y} size={.26}><circle className={`placement-marker ${isSelected ? 'placement-marker-selected' : ''}`}
          data-legal-placement={mode ?? undefined} cx={vertex.x} cy={vertex.y} r=".26"
          onClick={event => { event.stopPropagation(); onVertex(vertex.id); }} {...spotEvents(kind, vertex.id)}/></Standing>}
        {suggested && !owner && <circle className="suggest-spot" data-suggest-spot="vertex" cx={vertex.x} cy={vertex.y} r=".26"
          onClick={event => { event.stopPropagation(); onSuggest?.('vertex', vertex.id); }}/>}
        {(isLegal || (suggested && !owner)) && previewing(kind, vertex.id) && <Standing name={kind} x={vertex.x} y={vertex.y} size={ghostSize} seat={seatOf(players, viewerId)} opacity={GHOST}><image className="placement-ghost" pointerEvents="none"
          href={kind === 'city' ? viewerArt.city : viewerArt.settlement}
          x={vertex.x - ghostSize / 2} y={vertex.y - ghostSize / 2} width={ghostSize} height={ghostSize}/></Standing>}
      </g>;
    })}
    {layers}
  </svg>;
}
