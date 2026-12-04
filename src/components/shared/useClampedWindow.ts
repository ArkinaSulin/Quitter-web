'use client';

// src/components/shared/useClampedWindow.ts
//
// The single drag + resize + viewport-clamp engine for every floating window
// (tooltip/menu positioning lives in `useFloatingPosition`). The window is
// measured from the real DOM; never estimate its size.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  clampWindowRect,
  clampWindowSize,
  centeredWindowRect,
  resizeWindowRect,
  WINDOW_MARGIN,
  type ViewportSize,
  type WindowPoint,
  type WindowRect,
  type WindowSize,
} from './windowGeometry';

export interface UseClampedWindowOptions {
  /** Initial top-left. Ignored when `centered` is true. */
  initial?: WindowPoint;
  /** Preferred size when nothing is stored. */
  initialSize?: WindowSize;
  minSize?: WindowSize;
  resizable?: boolean;
  centered?: boolean;
  /** localStorage key for the resized dimensions. */
  persistKey?: string;
  /**
   * Grow/shrink the initial height to the real content on first draw (capped to
   * the viewport). Width stays the preferred width. Ignored for non-resizable
   * windows (they are already content-sized) and ignored after a manual resize.
   */
  autoFit?: boolean;
  /** Re-run the content fit when this value changes (e.g. a result block appears). */
  autoFitKey?: unknown;
  margin?: number;
}

const DEFAULT_SIZE: WindowSize = { w: 420, h: 320 };
const DEFAULT_MIN: WindowSize = { w: 280, h: 180 };

function viewportSize(): ViewportSize {
  return { width: window.innerWidth, height: window.innerHeight };
}

function readStoredSize(persistKey: string | undefined): WindowSize | null {
  if (!persistKey) return null;
  try {
    const raw = window.localStorage.getItem(persistKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { w?: number; h?: number };
    if (Number.isFinite(parsed.w) && Number.isFinite(parsed.h)) {
      return { w: Number(parsed.w), h: Number(parsed.h) };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function useClampedWindow({
  initial,
  initialSize,
  minSize,
  resizable = true,
  centered = true,
  persistKey,
  autoFit = false,
  autoFitKey,
  margin = WINDOW_MARGIN,
}: UseClampedWindowOptions = {}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<WindowRect | null>(null);
  // A manually resized window stops auto-fitting so the user's size wins.
  const [fitted, setFitted] = useState(!autoFit || !resizable);
  const userResizedRef = useRef(false);
  const autoFitKeyRef = useRef(autoFitKey);
  const dragRef = useRef<{ startX: number; startY: number; origin: WindowRect } | null>(null);

  const min = minSize ?? DEFAULT_MIN;
  const minW = min.w;
  const minH = min.h;
  const initW = initialSize?.w;
  const initH = initialSize?.h;
  const initX = initial?.x;
  const initY = initial?.y;

  // First placement: centered, or at the requested initial point.
  useLayoutEffect(() => {
    if (rect) return;
    const vp = viewportSize();
    const size = readStoredSize(persistKey) ?? (initW != null && initH != null ? { w: initW, h: initH } : DEFAULT_SIZE);
    const next = centered
      ? centeredWindowRect(size, vp, { w: minW, h: minH }, margin)
      : clampWindowRect(
          {
            x: initX ?? vp.width - 560,
            y: initY ?? 72,
            ...size,
          },
          vp,
          { w: minW, h: minH },
          margin,
        );
    setRect(next);
  }, [rect, centered, initW, initH, initX, initY, minW, minH, margin, persistKey]);

  // Re-fit when the content key changes (e.g. a result block appears), unless
  // the user has already taken ownership of the size.
  useLayoutEffect(() => {
    if (!autoFit || !resizable) return;
    if (autoFitKeyRef.current === autoFitKey) return;
    autoFitKeyRef.current = autoFitKey;
    if (!userResizedRef.current) setFitted(false);
  }, [autoFitKey, autoFit, resizable]);

  // Initial content fit: render at the preferred width/auto height, measure the
  // real frame (capped by the viewport), then lock that height in.
  useLayoutEffect(() => {
    if (!rect || fitted || !resizable) return;
    const el = frameRef.current;
    if (!el) return;
    const vp = viewportSize();
    const size = clampWindowSize(
      { w: rect.w, h: el.offsetHeight },
      vp,
      { w: minW, h: minH },
      margin,
    );
    const next = centered
      ? centeredWindowRect(size, vp, { w: minW, h: minH }, margin)
      : clampWindowRect({ ...rect, ...size }, vp, { w: minW, h: minH }, margin);
    setRect(next);
    setFitted(true);
  }, [rect, fitted, resizable, centered, minW, minH, margin]);

  // Re-clamp once the real DOM size is known and whenever the browser resizes.
  useLayoutEffect(() => {
    if (!rect || !fitted) return;
    const clampToViewport = () => {
      const el = frameRef.current;
      if (!el) return;
      setRect(current => {
        if (!current) return current;
        const measured = resizable ? { w: current.w, h: current.h } : { w: el.offsetWidth, h: el.offsetHeight };
        const next = clampWindowRect(
          { ...current, ...measured },
          viewportSize(),
          { w: minW, h: minH },
          margin,
        );
        return next.x === current.x && next.y === current.y && next.w === current.w && next.h === current.h
          ? current
          : next;
      });
    };
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    // A non-resizable prompt can grow after its content loads; keep it clamped.
    let observer: ResizeObserver | null = null;
    if (!resizable && frameRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(clampToViewport);
      observer.observe(frameRef.current);
    }
    return () => {
      window.removeEventListener('resize', clampToViewport);
      observer?.disconnect();
    };
  }, [rect !== null, fitted, resizable, minW, minH, margin]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = useCallback((next: WindowRect) => {
    if (!persistKey) return;
    try {
      window.localStorage.setItem(persistKey, JSON.stringify({ w: next.w, h: next.h }));
    } catch {
      /* ignore */
    }
  }, [persistKey]);

  const startDrag = useCallback((e: React.MouseEvent) => {
    if (!rect) return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origin: rect };
    const move = (ev: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      setRect(current => {
        if (!current) return current;
        const next = clampWindowRect(
          {
            ...current,
            x: drag.origin.x + (ev.clientX - drag.startX),
            y: drag.origin.y + (ev.clientY - drag.startY),
          },
          viewportSize(),
          { w: minW, h: minH },
          margin,
        );
        return next;
      });
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [rect, minW, minH, margin]);

  const startResize = useCallback((e: React.MouseEvent, edge: 'bl' | 'br') => {
    if (!rect) return;
    userResizedRef.current = true;
    e.preventDefault();
    e.stopPropagation();
    const origin = rect;
    const startX = e.clientX;
    const startY = e.clientY;
    const move = (ev: MouseEvent) => {
      setRect(current => {
        if (!current) return current;
        return resizeWindowRect(
          origin,
          edge,
          ev.clientX - startX,
          ev.clientY - startY,
          viewportSize(),
          { w: minW, h: minH },
          margin,
        );
      });
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setRect(current => {
        if (current) persist(current);
        return current;
      });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [rect, minW, minH, margin, persist]);

  return { frameRef, rect, resizable, fitted, startDrag, startResize };
}

/** Keep the tooltip helper in one place: viewport size for external callers. */
export function currentViewportSize(): ViewportSize {
  return viewportSize();
}
