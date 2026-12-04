// src/components/shared/windowGeometry.ts
//
// Pure geometry for floating windows and tooltips. All sizes are measured from
// the real element first; this is the single place that decides how a rect is
// clamped to the browser viewport.

export interface WindowPoint {
  x: number;
  y: number;
}

export interface WindowSize {
  w: number;
  h: number;
}

export interface WindowRect extends WindowPoint, WindowSize {}

export interface ViewportSize {
  width: number;
  height: number;
}

export const WINDOW_MARGIN = 8;

/** Clamp a requested size to the viewport, shrinking the minimum on tiny screens. */
export function clampWindowSize(
  size: WindowSize,
  viewport: ViewportSize,
  min: WindowSize,
  margin = WINDOW_MARGIN,
): WindowSize {
  const maxW = Math.max(1, viewport.width - margin * 2);
  const maxH = Math.max(1, viewport.height - margin * 2);
  const minW = Math.min(Math.max(1, min.w), maxW);
  const minH = Math.min(Math.max(1, min.h), maxH);
  return {
    w: Math.max(minW, Math.min(maxW, size.w)),
    h: Math.max(minH, Math.min(maxH, size.h)),
  };
}

/** Clamp a position so the window stays fully inside the viewport. */
export function clampWindowPosition(
  pos: WindowPoint,
  size: WindowSize,
  viewport: ViewportSize,
  margin = WINDOW_MARGIN,
): WindowPoint {
  const maxX = Math.max(margin, viewport.width - size.w - margin);
  const maxY = Math.max(margin, viewport.height - size.h - margin);
  return {
    x: Math.max(margin, Math.min(maxX, pos.x)),
    y: Math.max(margin, Math.min(maxY, pos.y)),
  };
}

/** Clamp size and position together. */
export function clampWindowRect(
  rect: WindowRect,
  viewport: ViewportSize,
  min: WindowSize,
  margin = WINDOW_MARGIN,
): WindowRect {
  const size = clampWindowSize(rect, viewport, min, margin);
  return { ...clampWindowPosition(rect, size, viewport, margin), ...size };
}

/** Center a window in the viewport (clamped to fit). */
export function centeredWindowRect(
  size: WindowSize,
  viewport: ViewportSize,
  min: WindowSize,
  margin = WINDOW_MARGIN,
): WindowRect {
  const s = clampWindowSize(size, viewport, min, margin);
  return {
    x: Math.round((viewport.width - s.w) / 2),
    y: Math.round((viewport.height - s.h) / 2),
    ...s,
  };
}

/**
 * Resize one window corner. `bl` keeps the top-right anchored; `br` keeps the
 * top-left anchored. Both stay inside the viewport.
 */
export function resizeWindowRect(
  rect: WindowRect,
  edge: 'bl' | 'br',
  dx: number,
  dy: number,
  viewport: ViewportSize,
  min: WindowSize,
  margin = WINDOW_MARGIN,
): WindowRect {
  const maxW = Math.max(1, viewport.width - margin * 2);
  const maxH = Math.max(1, viewport.height - margin * 2);
  const minW = Math.min(Math.max(1, min.w), maxW);
  const minH = Math.min(Math.max(1, min.h), maxH);
  const maxHHere = Math.max(minH, viewport.height - margin - rect.y);
  const h = Math.max(minH, Math.min(maxHHere, rect.h + dy));

  if (edge === 'br') {
    const maxWHere = Math.max(minW, viewport.width - margin - rect.x);
    const w = Math.max(minW, Math.min(maxWHere, rect.w + dx));
    return { x: rect.x, y: rect.y, w, h };
  }

  const right = rect.x + rect.w;
  const maxWHere = Math.max(minW, right - margin);
  const w = Math.max(minW, Math.min(maxWHere, rect.w - dx));
  return { x: right - w, y: rect.y, w, h };
}
