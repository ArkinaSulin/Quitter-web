// src/components/ScenarioMap/screenshotBounds.ts
// World-space bounds used by the DM-exit screenshot. Only visible tokens that
// the screenshot actually draws count: standalone living units, their visible
// attached heroes, and non-hidden ships with an image. Deleted, boarded and
// hidden tokens must not pull the fit away from the visible board.

import type { Unit } from '@/types/gameProtocol';
import {
  HEX_SIZE,
  TOKEN_HEIGHT,
  TOKEN_WIDTH,
  getAttachedHeroPos,
  type PlacedShip,
} from '@/packages/world';
import { hexToPixel } from '@/hooks/useHexGrid';
import { shipImageHeightPx, shipImageOffsetPx } from '@/components/ShipRenderer/shipImageScale';
import { shipFacingRadians } from '@/packages/ships';

export interface ScreenshotWorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Point {
  x: number;
  y: number;
}

/** Include one axis-aligned token rectangle (token centre at `x,y`). */
function includeRect(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  bounds.minX = Math.min(bounds.minX, x - width / 2);
  bounds.maxX = Math.max(bounds.maxX, x + width / 2);
  bounds.minY = Math.min(bounds.minY, y - height / 2);
  bounds.maxY = Math.max(bounds.maxY, y + height / 2);
}

/** Include a rotated rectangle given its local corners. */
function includeRotatedRect(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  cx: number,
  cy: number,
  corners: readonly Point[],
  angle: number,
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (const corner of corners) {
    const x = cx + corner.x * cos - corner.y * sin;
    const y = cy + corner.x * sin + corner.y * cos;
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxY = Math.max(bounds.maxY, y);
  }
}

/**
 * World-space bounds of every visible token the screenshot draws. Returns null
 * when there are none (the caller falls back to the full grid).
 */
export function screenshotWorldBounds(params: {
  units: readonly Unit[];
  ships: readonly PlacedShip[];
  /** Ship image width / height. Unknown images use a conservative 2:1 ratio. */
  shipAspect?: (ship: PlacedShip) => number | null;
  /** Extra world-space margin around the union. */
  padding?: number;
}): ScreenshotWorldBounds | null {
  const { units, ships, shipAspect, padding } = params;
  const bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  let any = false;

  const byId = new Map(units.map(unit => [unit.id, unit]));
  const tokenMargin = TOKEN_WIDTH * 0.12;
  for (const unit of units) {
    if (unit.isDeleted || unit.hidden) continue;
    if (unit.attachedToShipId) continue;
    if (unit.attachedToUnitId) {
      // Drawn at the host's rendered attachment point; include it only when the
      // host itself is drawn.
      const host = byId.get(unit.attachedToUnitId);
      if (!host || host.isDeleted || host.hidden || host.attachedToShipId) continue;
      const pos = getAttachedHeroPos(host.hex, host.facing, unit.attachedPosition, host.sizeCategory);
      includeRect(bounds, pos.x, pos.y, TOKEN_WIDTH + tokenMargin, TOKEN_HEIGHT + tokenMargin);
      any = true;
      continue;
    }
    const pos = hexToPixel(unit.hex, HEX_SIZE);
    includeRect(bounds, pos.x, pos.y, TOKEN_WIDTH + tokenMargin, TOKEN_HEIGHT + tokenMargin);
    any = true;
  }

  for (const ship of ships) {
    if (ship.hidden || !ship.imageUrl || !ship.hex) continue;
    const pos = hexToPixel(ship.hex, HEX_SIZE);
    const height = shipImageHeightPx(ship.keelLength, HEX_SIZE);
    const aspect = shipAspect?.(ship);
    const width = height * (aspect != null && Number.isFinite(aspect) && aspect > 0 ? aspect : 2);
    const offset = shipImageOffsetPx(ship.imageOffsetY, HEX_SIZE);
    // The readout sits below the hull; keep a margin so it is not clipped.
    const readoutPad = Math.max(TOKEN_HEIGHT * 0.5, height * 0.15);
    const halfW = width / 2 + readoutPad;
    const halfH = height / 2 + readoutPad;
    includeRotatedRect(
      bounds,
      pos.x,
      pos.y,
      [
        { x: -halfW, y: -halfH - offset },
        { x: halfW, y: -halfH - offset },
        { x: halfW, y: halfH - offset },
        { x: -halfW, y: halfH - offset },
      ],
      shipFacingRadians(ship.facing ?? 0),
    );
    any = true;
  }

  if (!any) return null;
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const pad = padding ?? Math.max(100, spanX * 0.1, spanY * 0.1, TOKEN_WIDTH / 2);
  return {
    minX: bounds.minX - pad,
    minY: bounds.minY - pad,
    maxX: bounds.maxX + pad,
    maxY: bounds.maxY + pad,
  };
}
