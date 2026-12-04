import { describe, it, expect } from 'vitest';
import {
  clampWindowRect,
  clampWindowPosition,
  clampWindowSize,
  centeredWindowRect,
  resizeWindowRect,
  WINDOW_MARGIN,
} from './windowGeometry';

const viewport = { width: 1000, height: 700 };
const min = { w: 300, h: 200 };
const m = WINDOW_MARGIN;

describe('windowGeometry', () => {
  it('clamps a window position inside the viewport', () => {
    expect(clampWindowPosition({ x: -50, y: -10 }, { w: 400, h: 300 }, viewport)).toEqual({ x: m, y: m });
    expect(clampWindowPosition({ x: 900, y: 600 }, { w: 400, h: 300 }, viewport)).toEqual({
      x: 1000 - 400 - m,
      y: 700 - 300 - m,
    });
  });

  it('clamps size but keeps the usual dimensions when they fit', () => {
    expect(clampWindowSize({ w: 500, h: 400 }, viewport, min)).toEqual({ w: 500, h: 400 });
    expect(clampWindowSize({ w: 5000, h: 4000 }, viewport, min)).toEqual({
      w: 1000 - m * 2,
      h: 700 - m * 2,
    });
  });

  it('shrinks the minimum on a screen smaller than the minimum', () => {
    expect(clampWindowSize({ w: 1200, h: 900 }, { width: 320, height: 240 }, min)).toEqual({
      w: 320 - m * 2,
      h: 240 - m * 2,
    });
  });

  it('centers a window and keeps it inside the viewport', () => {
    const rect = centeredWindowRect({ w: 400, h: 300 }, viewport, min);
    expect(rect).toEqual({ x: 300, y: 200, w: 400, h: 300 });
    const huge = centeredWindowRect({ w: 9000, h: 9000 }, viewport, min);
    expect(huge).toEqual({ x: m, y: m, w: 1000 - m * 2, h: 700 - m * 2 });
  });

  it('clamps a whole rect together', () => {
    expect(clampWindowRect({ x: -100, y: 900, w: 5000, h: 50 }, viewport, min)).toEqual({
      x: m,
      y: 700 - min.h - m,
      w: 1000 - m * 2,
      h: min.h,
    });
  });

  it('resizes from the bottom-right with the top-left fixed', () => {
    const rect = { x: 100, y: 100, w: 400, h: 300 };
    expect(resizeWindowRect(rect, 'br', 50, 20, viewport, min)).toEqual({
      x: 100,
      y: 100,
      w: 450,
      h: 320,
    });
    expect(resizeWindowRect(rect, 'br', 5000, 5000, viewport, min)).toEqual({
      x: 100,
      y: 100,
      w: 1000 - m - 100,
      h: 700 - m - 100,
    });
  });

  it('resizes from the bottom-left with the top-right fixed', () => {
    const rect = { x: 100, y: 100, w: 400, h: 300 };
    expect(resizeWindowRect(rect, 'bl', -50, 20, viewport, min)).toEqual({
      x: 50,
      y: 100,
      w: 450,
      h: 320,
    });
    const wide = resizeWindowRect(rect, 'bl', -5000, 0, viewport, min);
    expect(wide.x).toBe(m);
    expect(wide.w).toBe(500 - m);
    expect(wide.y).toBe(100);
  });

  it('does not let a corner resize below the minimum', () => {
    const rect = { x: 100, y: 100, w: 400, h: 300 };
    expect(resizeWindowRect(rect, 'br', -5000, -5000, viewport, min)).toEqual({
      x: 100,
      y: 100,
      w: min.w,
      h: min.h,
    });
    expect(resizeWindowRect(rect, 'bl', 5000, 0, viewport, min)).toEqual({
      x: 200,
      y: 100,
      w: min.w,
      h: 300,
    });
  });
});
