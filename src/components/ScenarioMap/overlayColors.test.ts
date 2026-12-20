import { describe, it, expect } from 'vitest';
import { OVERLAY, OVERLAY_RIM, overlayRim } from './overlayColors';

describe('overlay rim theme', () => {
  it('resolves a rim for every overlay role', () => {
    for (const role of Object.keys(OVERLAY) as Array<keyof typeof OVERLAY>) {
      const rim = overlayRim(OVERLAY[role]);
      expect(rim, role).toStrictEqual(OVERLAY_RIM[role]);
      expect(rim.color).toMatch(/^#/);
    }
  });

  it('dashes only the extended weapon range rims', () => {
    expect(overlayRim(OVERLAY.rangeExtended).dash).toBe(true);
    expect(overlayRim(OVERLAY.targetExtended).dash).toBe(true);
    expect(overlayRim(OVERLAY.rangeOptimal).dash).toBeFalsy();
    expect(overlayRim(OVERLAY.targetOptimal).dash).toBeFalsy();
  });

  it('falls back to a neutral white rim for an unknown fill', () => {
    expect(overlayRim('rgba(1, 2, 3, 0.5)')).toEqual({ color: '#ffffff', order: 0 });
  });
});
