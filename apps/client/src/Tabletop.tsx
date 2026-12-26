import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Board } from '@hex/rules';
import { StandContext, type StandingPiece } from './art';
import { frameOf } from './Board';
import type { SeaLayout } from './seaLayout';
import type { Table3D } from './tabletopScene';
import type { useCamera } from './useCamera';

/** The flat board on the table is laid out at this many pixels a board unit, enough to stay sharp when leaned in to. */
const PIXELS = 100;

interface Props {
  board: Board; tileArt: Record<string, string>; layout: SeaLayout; camera: ReturnType<typeof useCamera>;
  dice: readonly number[]; roll: number;
  /** There is no 3D here: no WebGL, or its code did not load. */
  fail: () => void;
  /** The board for `frameOf(board)`. It lies on the tiles, and shows only its spots, signs and menus. */
  children: ReactNode;
}

/** The game on a real table: three.js draws it, and the same board as in the flat view lies on it and takes the clicks. */
export function Tabletop({ board, tileArt, layout, camera, dice, roll, fail, children }: Props) {
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), plane = useRef<HTMLDivElement>(null);
  const [table, setTable] = useState<Table3D>();
  useEffect(() => {
    let closed = false, made: Table3D | undefined;
    import('./tabletopScene').then(({ createTable }) => {
      if (closed) return;
      made = createTable(canvas.current!, plane.current!, PIXELS); setTable(made);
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
    // The islets' drawing is centred in the camera's box; the island goes where that drawing has no islets.
    const box = camera.element.current!, { frame, island, pixels } = layout;
    table.show(board, tileArt, size, { width: island.width * pixels, height: island.height * pixels,
      x: box.offsetLeft + box.offsetWidth / 2 + (island.x - frame.x - frame.width / 2) * pixels, y: box.offsetTop + box.offsetHeight / 2 + (island.y - frame.y - frame.height / 2) * pixels });
    table.throwDice(dice, roll);
  });
  useEffect(() => { if (table) latestDeal.current(); }, [table]);

  /** A piece stands up from the spot that takes its clicks, so a click on it that meets no spot goes to the foot of the piece. */
  const clickPiece = (event: MouseEvent) => {
    const target = event.target as Element;
    if (!table || camera.justDragged.current || (target !== canvas.current && !target.matches('svg.board'))) return;
    const { left, top } = stage.current!.getBoundingClientRect(), foot = table.pieceAt(event.clientX - left, event.clientY - top);
    const spot = foot && document.elementFromPoint(foot.x + left, foot.y + top);
    if (spot && plane.current!.contains(spot) && !spot.matches('svg.board')) spot.dispatchEvent(new globalThis.MouseEvent('click', { bubbles: true, clientX: foot.x + left, clientY: foot.y + top }));
  };

  const frame = frameOf(board);
  return <div ref={stage} className="tabletop" onClick={clickPiece} data-ready={table ? '' : undefined}>
    <canvas ref={canvas} aria-hidden="true"/>
    <div ref={plane} className="tabletop-plane" style={{ width: frame.width * PIXELS, height: frame.height * PIXELS }}><StandContext value={stand}>{children}</StandContext></div>
  </div>;
}
