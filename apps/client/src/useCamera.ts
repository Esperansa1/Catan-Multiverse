import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';

const CAMERA = { minZoom: .65, maxZoom: 2.5, maxLean: 5, zoomStep: 1.18, dragThreshold: 5, /** Zooming is over this many milliseconds after its last step. */ calm: 160,
  /** The 3D table: how near a player may lean in, radians a dragged pixel turns it, how flat and how steep it is seen, and a press of a turn button in frames. */
  turnPerPixel: .006, minTilt: .02, maxTilt: 1.3, turnStep: Math.PI / 6, turnFrames: 14 } as const;
/** `x` and `y` are pixels. `turn` and `tilt` are how the 3D table is seen: walked around it, and away from straight above. */
export const HOME = { x: 0, y: 0, zoom: 1, turn: 0, tilt: .86 };
export type CameraView = typeof HOME;
/** Narrower than this for its height, a page shows the 3D table from higher up: the whole table is as wide as the page, and the board gets the height. */
const UPRIGHT = { below: 1.1, tilt: .42 } as const;
/** The first view of the 3D table on a page of this size. */
export const homeOf = ({ width, height }: { width: number; height: number }): CameraView => width / height < UPRIGHT.below ? { ...HOME, tilt: UPRIGHT.tilt } : HOME;
const pageHome = () => homeOf({ width: innerWidth, height: innerHeight });

/** Where the 3D table goes when it is dragged by some pixels: the way it is seen, a pixel up the screen is a longer way across it. */
function slide({ x, y, turn, tilt }: CameraView, dx: number, dy: number) {
  const away = dy / Math.cos(tilt), cos = Math.cos(turn), sin = Math.sin(turn);
  return { x: x + dx * cos + away * sin, y: y - dx * sin + away * cos };
}

/**
 * Pan and zoom of the board. While dragging, the position goes straight to the element's CSS variables; React state only
 * follows when the drag ends, so the board is not rendered on every move. On the 3D table the right button, or Shift, turns the view.
 */
export function useCamera(onDrag: () => void, tabletop: boolean) {
  const [camera, setCamera] = useState(pageHome);
  const home = useRef(camera), solid = useRef(tabletop); solid.current = tabletop;
  const latest = useRef(camera);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: CameraView; turns: boolean; moved: boolean } | null>(null);
  /** Told of every change at once; the 3D table draws from it. */
  const watch = useRef<((view: CameraView) => void) | null>(null);
  /** True until the click that ends a drag has passed, so it does not also click the board. */
  const justDragged = useRef(false);

  /** Pixels the board has at home, before zooming. */
  const [size, setSize] = useState({ width: 1200, height: 800 });
  useLayoutEffect(() => {
    const box = element.current!;
    const measure = () => { const { offsetWidth: width, offsetHeight: height } = box; if (width && height) setSize(was => was.width === width && was.height === height ? was : { width, height });
      // A phone was turned: the whole table is shown again, from the height that suits the page now.
      const next = pageHome(); if (next.tilt !== home.current.tilt) { home.current = next; moveTo(solid.current ? next : { ...latest.current, tilt: next.tilt }); } };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const apply = (next: typeof camera) => {
    latest.current = next;
    element.current?.style.setProperty('--pan-x', `${next.x}px`);
    element.current?.style.setProperty('--pan-y', `${next.y}px`);
    element.current?.style.setProperty('--zoom', String(next.zoom));
    watch.current?.(next);
  };
  const moveTo = (next: typeof camera) => { apply(next); setCamera(next); };
  const zooming = useRef(0); useEffect(() => () => clearTimeout(zooming.current), []);
  const changeZoom = (factor: number) => {
    const { x, y, zoom: before } = latest.current, zoom = Math.max(CAMERA.minZoom, Math.min(tabletop ? CAMERA.maxLean : CAMERA.maxZoom, before * factor));
    const keep = tabletop ? zoom / before : 1; // leaning in to a 3D table keeps the same spot in the middle
    apply({ ...latest.current, x: x * keep, y: y * keep, zoom });
    // A turn of the wheel is many steps: from the second on the picture there is is stretched, and it is drawn sharp once they stop.
    if (zooming.current) element.current?.classList.add('board-camera-dragging');
    clearTimeout(zooming.current);
    zooming.current = window.setTimeout(() => { zooming.current = 0; if (!drag.current) element.current?.classList.remove('board-camera-dragging'); setCamera(latest.current); }, CAMERA.calm);
  };
  const zoomIn = () => changeZoom(CAMERA.zoomStep);
  const zoomOut = () => changeZoom(1 / CAMERA.zoomStep);

  /** Walk around the 3D table, a few degrees at a time so the eye can follow. */
  const turnBy = (direction: 1 | -1) => {
    onDrag();
    const frames = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : CAMERA.turnFrames; let left: number = frames;
    const step = () => {
      const next = { ...latest.current, turn: latest.current.turn + direction * CAMERA.turnStep / frames };
      if (--left) { apply(next); requestAnimationFrame(step); } else moveTo(next);
    };
    step();
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const turns = tabletop && (event.button === 2 || (event.button === 0 && event.shiftKey));
    if (event.button !== 0 && !turns) return;
    justDragged.current = false; // a new press may come before the next frame, which a slow computer takes long to draw
    drag.current = { x: event.clientX, y: event.clientY, from: latest.current, turns, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active) return;
    const distance = Math.hypot(event.clientX - active.x, event.clientY - active.y);
    if (distance > CAMERA.dragThreshold && !active.moved) {
      active.moved = true;
      element.current?.classList.add('board-camera-dragging');
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (active.moved) {
      onDrag();
      const { from } = active, dx = event.clientX - active.x, dy = event.clientY - active.y;
      apply(active.turns ? { ...latest.current, turn: from.turn - dx * CAMERA.turnPerPixel, tilt: Math.max(CAMERA.minTilt, Math.min(CAMERA.maxTilt, from.tilt - dy * CAMERA.turnPerPixel)) }
        : { ...latest.current, ...(tabletop ? slide(from, dx, dy) : { x: from.x + dx, y: from.y + dy }) });
    }
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.moved) {
      justDragged.current = true;
      requestAnimationFrame(() => { justDragged.current = false; });
      setCamera(latest.current);
    }
    drag.current = null;
    element.current?.classList.remove('board-camera-dragging');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onWheel = (event: WheelEvent<HTMLElement>) => { event.preventDefault(); if (event.deltaY < 0) zoomIn(); else zoomOut(); };

  return {
    element, size, justDragged,
    /** Whether the 3D table is laid for a page held upright. */
    upright: home.current.tilt !== HOME.tilt, latest, watch, turnBy, zoomIn, zoomOut, reset: () => moveTo(home.current),
    style: { '--pan-x': `${camera.x}px`, '--pan-y': `${camera.y}px`, '--zoom': camera.zoom } as CSSProperties,
    /** Listeners for the area that is dragged and scrolled. */
    listeners: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onWheel }
  };
}
