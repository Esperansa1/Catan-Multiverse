import { Board as BoardModel, Player, Terrain } from '@hex/rules';
import { TERRAIN } from './constants';

type VisiblePlayer = Omit<Player, 'hand' | 'development' | 'newDevelopment'> & { hand?: Player['hand']; resourceCount?: number; developmentCount?: number };
interface Props {
  board: BoardModel; players: VisiblePlayer[]; legal: { settlements: string[]; roads: string[]; cities: string[] };
  mode: 'settlement' | 'road' | 'city' | 'robber' | null; onVertex: (id: string) => void; onEdge: (id: string) => void; onHex: (id: string) => void;
}
const point = (x: number, y: number) => `${x},${y}`;
const TILE_SYMBOLS: Record<Terrain, string> = {
  brick: '▥', lumber: '♠', wool: '♣', grain: '≋', ore: '◆', desert: '♧', sea: '≈', gold: '✦'
};
const NUMBER_DOTS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export function Board({ board, players, legal, mode, onVertex, onEdge, onHex }: Props) {
  const buildingAt = (id: string) => players.find(p => p.settlements.includes(id) || p.cities.includes(id));
  const roadAt = (id: string) => players.find(p => p.roads.includes(id));
  const corners = Object.values(board.vertices);
  const minX = Math.min(...corners.map(v => v.x)) - .95, maxX = Math.max(...corners.map(v => v.x)) + .95;
  const minY = Math.min(...corners.map(v => v.y)) - .95, maxY = Math.max(...corners.map(v => v.y)) + .95;
  return <svg className="board" viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} aria-label="Game board" role="img">
    <defs>
      <pattern id="tile-speckle" width=".23" height=".23" patternUnits="userSpaceOnUse"><circle cx=".04" cy=".05" r=".012" fill="#fff" opacity=".34"/><circle cx=".16" cy=".18" r=".008" fill="#283a24" opacity=".18"/></pattern>
      <filter id="tile-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy=".045" stdDeviation=".035" floodColor="#073b5e" floodOpacity=".5"/></filter>
    </defs>
    {Object.values(board.hexes).map(hex => {
      const vertices = hex.vertices.map(id => board.vertices[id]!);
      const points = vertices.map(v => point(v.x, v.y)).join(' ');
      const clickable = mode === 'robber' && board.robber !== hex.id;
      const hot = hex.number === 6 || hex.number === 8;
      return <g key={hex.id} onClick={() => clickable && onHex(hex.id)} className={clickable ? 'clickable' : ''}>
        <polygon points={points} fill="none" stroke="#b7e2df" strokeWidth=".25" strokeLinejoin="round"/>
        <polygon points={points} fill={TERRAIN[hex.terrain].color} stroke="#f8d072" strokeWidth=".085" strokeLinejoin="round" filter="url(#tile-shadow)"/>
        <polygon points={points} fill="url(#tile-speckle)"/>
        <text x={hex.x} y={hex.y - .18} textAnchor="middle" fontSize=".39" fontFamily="Georgia, serif" fontWeight="700" fill="#224c32" opacity=".65">{TILE_SYMBOLS[hex.terrain]}</text>
        {hex.number && <g><rect x={hex.x - .21} y={hex.y + .015} width=".42" height=".43" rx=".035" fill="#f8f5e8" stroke="#68583f" strokeWidth=".014"/><text x={hex.x} y={hex.y + .31} textAnchor="middle" fontSize=".29" fontWeight="900" fill={hot ? '#cf2633' : '#183f22'}>{hex.number}</text><text x={hex.x} y={hex.y + .39} textAnchor="middle" fontSize=".08" letterSpacing=".015" fill={hot ? '#cf2633' : '#183f22'}>{'•'.repeat(NUMBER_DOTS[hex.number] ?? 0)}</text></g>}
        {board.robber === hex.id && <g><circle cx={hex.x + .43} cy={hex.y - .35} r=".15" fill="#193242" stroke="#f7f5e8" strokeWidth=".025"/><text x={hex.x + .43} y={hex.y - .295} textAnchor="middle" fontSize=".16" fill="white">♟</text></g>}
      </g>;
    })}
    {Object.values(board.edges).map(edge => {
      const a = board.vertices[edge.a]!, b = board.vertices[edge.b]!;
      const owner = roadAt(edge.id), isLegal = mode === 'road' && legal.roads.includes(edge.id);
      return <g key={edge.id} onClick={() => isLegal && onEdge(edge.id)} className={isLegal ? 'clickable' : ''}>
        {isLegal && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#eaffff" strokeWidth=".17" strokeLinecap="round" opacity=".8"/>}
        {owner && <><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#173341" strokeWidth=".16" strokeLinecap="round"/><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={owner.color} strokeWidth=".115" strokeLinecap="round"/></>}
        {isLegal && <><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth=".3"/><circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r=".16" fill="#fff" fillOpacity=".01"/></>}
      </g>;
    })}
    {Object.values(board.vertices).map(vertex => {
      const owner = buildingAt(vertex.id), isCity = owner?.cities.includes(vertex.id);
      const isLegal = mode === 'settlement' ? legal.settlements.includes(vertex.id) : mode === 'city' && legal.cities.includes(vertex.id);
      return <g key={vertex.id} onClick={() => isLegal && onVertex(vertex.id)} className={isLegal ? 'clickable' : ''}>
        {vertex.port && !owner && <g><circle cx={vertex.x} cy={vertex.y} r=".13" fill="#f2d476" stroke="#86682e" strokeWidth=".035"/><circle cx={vertex.x} cy={vertex.y} r=".075" fill="#a1c884" opacity=".75"/></g>}
        {isLegal && <circle cx={vertex.x} cy={vertex.y} r=".2" fill="#edfcff" fillOpacity=".85" stroke="#12658a" strokeWidth=".025"/>}
        {owner && (isCity ? <path d={`M ${vertex.x-.18} ${vertex.y+.12} v-.24 h.1 v-.1 h.16 v.1 h.1 v.24 z`} fill={owner.color} stroke="#14303c" strokeWidth=".035"/> : <path d={`M ${vertex.x-.14} ${vertex.y+.12} v-.16 l.14-.14 .14.14 v.16 z`} fill={owner.color} stroke="#14303c" strokeWidth=".035"/>)}
        {isLegal && <circle cx={vertex.x} cy={vertex.y} r=".25" fill="transparent"/>}
      </g>;
    })}
  </svg>;
}
