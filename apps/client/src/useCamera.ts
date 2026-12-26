import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';

const CAMERA = { minZoom: .65, maxZoom: 2.5, zoomStep: 1.18, dragThreshold: 5 } as const;
const HOME = { x: 0, y: 0, zoom: 1 };

/**
 * Pan and zoom of the board. While dragging, the position goes straight to the element's CSS variables; React state only
 * follows when the drag ends, so the board is not rendered on every move.
 */
export function useCamera(onDrag: () => void) {
  const [camera, setCamera] = useState(HOME);
  const latest = useRef(camera);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  /** True until the click that ends a drag has passed, so it does not also click the board. */
  const justDragged = useRef(false);

  /** Pixels the board has at home, before zooming. */
  const [size, setSize] = useState({ width: 1200, height: 800 });
  useLayoutEffect(() => {
    const box = element.current!;
    const measure = () => { const { offsetWidth: width, offsetHeight: height } = box; if (width && height) setSize(was => was.width === width && was.height === height ? was : { width, height }); };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const apply = (next: typeof camera) => {
    latest.current = next;
    element.current?.style.setProperty('--pan-x', `${next.x}px`);
    element.current?.style.setProperty('--pan-y', `${next.y}px`);
    element.current?.style.setProperty('--zoom', String(next.zoom));
  };
  const moveTo = (next: typeof camera) => { apply(next); setCamera(next); };
  const changeZoom = (factor: number) =>
    moveTo({ ...latest.current, zoom: Math.max(CAMERA.minZoom, Math.min(CAMERA.maxZoom, latest.current.zoom * factor)) });
  const zoomIn = () => changeZoom(CAMERA.zoomStep);
  const zoomOut = () => changeZoom(1 / CAMERA.zoomStep);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, panX: latest.current.x, panY: latest.current.y, moved: false };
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
      apply({ ...latest.current, x: active.panX + event.clientX - active.x, y: active.panY + event.clientY - active.y });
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
    element, size, justDragged, zoomIn, zoomOut, reset: () => moveTo(HOME),
    style: { '--pan-x': `${camera.x}px`, '--pan-y': `${camera.y}px`, '--zoom': camera.zoom } as CSSProperties,
    /** Listeners for the area that is dragged and scrolled. */
    listeners: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onWheel }
  };
}
