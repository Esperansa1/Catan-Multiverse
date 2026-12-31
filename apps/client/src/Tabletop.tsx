import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Board, GameSkins } from '@hex/rules';
import { StandContext, type StandingPiece } from './art';
import { frameOf } from './Board';
import type { Paid } from './motion';
import { TableContext } from './table3d';
import type { Sitter } from './tabletopPeople';
import type { Table3D } from './tabletopScene';
import type { useCamera } from './useCamera';

/** The flat board on the table is laid out at this many pixels a board unit, enough to stay sharp when leaned in to. */
const PIXELS = 100;

interface Props {
  /** Who sits around the table, the viewer's place first and then in turn order. */
  sitters: readonly Sitter[];
  /** Their models are fetched before the table is laid, so other skins need another table. */
  skins: GameSkins;
  board: Board; tileArt: Record<string, string>; camera: ReturnType<typeof useCamera>;
  dice: readonly number[]; roll: number; paid: Paid;
  /** There is no 3D here: no WebGL, or its code did not load. */
  fail: () => void;
  /** The board for `frameOf(board)`. It lies on the tiles, and shows only its spots, signs and menus. */
  children: ReactNode;
  /** What tells the table about players, cards and signs, and lies over it unseen (`TableSpot`). */
  parts?: ReactNode;
}

/** The game on a real table: three.js draws it, and the same board as in the flat view lies on it and takes the clicks. */
export function Tabletop({ skins, board, tileArt, sitters, camera, dice, roll, paid, fail, children, parts }: Props) {
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), plane = useRef<HTMLDivElement>(null);
  const [table, setTable] = useState<Table3D>(), [shown, setShown] = useState(false);
  useEffect(() => {
    let closed = false, made: Table3D | undefined;
    Promise.all([import('./tabletopScene'), import('./tabletopSkins').then(({ loadSkins }) => loadSkins(skins))]).then(([{ createTable }]) => {
      if (closed) return;
      made = createTable(canvas.current!, plane.current!, PIXELS, () => setShown(true));
      // The page may answer a click before the table is laid.
      requestAnimationFrame(() => { if (!closed) setTable(made); });
    }).catch(error => { console.error(error); if (!closed) fail(); });
    return () => { closed = true; made?.dispose(); };
  }, []);
  useEffect(() => {
    if (!table) return;
    camera.watch.current = table.look; table.look(camera.latest.current);
    return () => { camera.watch.current = null; };
  }, [table]);

  const pieces = useRef(new Map<string, StandingPiece>()), waiting = useRef(0);
  const deal = () => { waiting.current ||= requestAnimationFrame(() => { waiting.current = 0; table?.stand(pieces.current); }); };
  const latestDeal = useRef(deal); latestDeal.current = deal;
  // One render moves many pieces, and a changed piece is taken off and put back: the table is told once, of the outcome.
  const stand = useCallback((id: string, piece: StandingPiece | null) => { if (piece) pieces.current.set(id, piece); else pieces.current.delete(id); latestDeal.current(); }, []);
  useEffect(() => () => { cancelAnimationFrame(waiting.current); waiting.current = 0; }, []);

  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => { const { offsetWidth: width, offsetHeight: height } = stage.current!; setSize(was => was.width === width && was.height === height ? was : { width, height }); });
    observer.observe(stage.current!); return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!table) return;
    table.show(board, tileArt, sitters, size, camera.upright);
    table.throwDice(dice, roll);
  });
  useEffect(() => { if (table) latestDeal.current(); }, [table]);
  useEffect(() => { if (table) table.pay(paid.hexes); }, [paid]);

  /** A piece stands up from the spot that takes its clicks, so a click on it that meets no spot goes to the foot of the piece. */
  const clickPiece = (event: MouseEvent) => {
    const target = event.target as Element;
    if (!table || camera.justDragged.current || (target !== canvas.current && !target.matches('svg.board'))) return;
    const { left, top } = stage.current!.getBoundingClientRect(), foot = table.pieceAt(event.clientX - left, event.clientY - top);
    const spot = foot && document.elementFromPoint(foot.x + left, foot.y + top);
    if (spot && plane.current!.contains(spot) && !spot.matches('svg.board')) spot.dispatchEvent(new globalThis.MouseEvent('click', { bubbles: true, clientX: foot.x + left, clientY: foot.y + top }));
  };

  const frame = frameOf(board);
  return <TableContext value={table}><div ref={stage} className="tabletop" onClick={clickPiece} data-ready={shown ? '' : undefined}>
    <canvas ref={canvas} aria-hidden="true"/>
    <div ref={plane} className="tabletop-plane" style={{ width: frame.width * PIXELS, height: frame.height * PIXELS }}><StandContext value={stand}>{children}</StandContext></div>
    {table && parts}
  </div></TableContext>;
}
