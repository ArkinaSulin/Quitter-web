// src/packages/primitives/lib/hexGeometry.ts
// Pure hex <-> pixel math (pointy-top), shared by the canvas hook, map geometry,
// token layout and hit-testing. Kept dependency-free so any layer can import it
// without creating a cycle (mapGeometry no longer imports from useHexGrid).
import { Hex } from '@/types/gameProtocol';

/** Rendered hex circumradius in world pixels (the canvas `size`). */
export const HEX_SIZE = 100;

/** The six cube-coordinate neighbour directions, indices 0..5 (clockwise). The
 *  ONE canonical copy - import this instead of redeclaring the array. */
export const HEX_DIRS: Hex[] = [
  { q: 1, r: 0, s: -1 },
  { q: 0, r: 1, s: -1 },
  { q: -1, r: 1, s: 0 },
  { q: -1, r: 0, s: 1 },
  { q: 0, r: -1, s: 1 },
  { q: 1, r: -1, s: 0 },
];

/** Arc label relative to a facing (front/flank/rear). */
export type HexArc = 'front' | 'flank' | 'rear';

/** The `HEX_DIRS` index of `to` seen from `from`, or -1 when not one of the six
 *  neighbours (same hex or farther). */
export function hexDirIndex(from: Hex, to: Hex): number {
  return HEX_DIRS.findIndex(d => d.q === to.q - from.q && d.r === to.r - from.r && d.s === to.s - from.s);
}

/** The two hex-direction indices in front of `facing`. */
export function frontArcIndices(facing: number): [number, number] {
  return [(facing + 4) % 6, (facing + 5) % 6];
}

/** The two hex-direction indices behind `facing`. */
export function rearArcIndices(facing: number): [number, number] {
  return [(facing + 1) % 6, (facing + 2) % 6];
}

/** The facing VERTEX direction index the front wedge points at. */
export function frontVertex(facing: number): number {
  return (facing + 5) % 6;
}

/** The facing VERTEX direction index at the unit's back. */
export function rearVertex(facing: number): number {
  return (facing + 2) % 6;
}

/**
 * The vertex FACING (0..5) whose 60deg front sector contains `target`, seen from
 * `origin` - i.e. the facing you'd need for `target` to be dead ahead. Uses the
 * map bearing (front normal `-90 + facing-60` on screen, y down). Lets a loose
 * (facing-less) charger aim its front wedge at a target hex.
 */
export function facingToward(origin: Hex, target: Hex): number {
  const o = hexToPixel(origin, 1);
  const t = hexToPixel(target, 1);
  const bearing = (Math.atan2(t.y - o.y, t.x - o.x) * 180) / Math.PI; // -180..180
  return ((Math.round((bearing + 90) / 60) % 6) + 6) % 6;
}

/**
 * True when `target` lies inside the 60deg front sector (by default +/-30deg) of a
 * unit whose facing points at a hex vertex. Edges are inclusive, so both
 * adjacent hexes directly in front are covered - unlike `facingToward`, whose
 * rounding assigns each boundary hex to only one of the two neighbouring facings.
 */
export function inFacingSector(origin: Hex, facing: number, target: Hex, halfAngleDeg = 30): boolean {
  const o = hexToPixel(origin, 1);
  const t = hexToPixel(target, 1);
  const dx = t.x - o.x;
  const dy = t.y - o.y;
  if (dx === 0 && dy === 0) return false;
  const bearing = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180
  const frontNormal = -90 + (((facing % 6) + 6) % 6) * 60;
  const diff = ((bearing - frontNormal + 540) % 360) - 180; // -180..180
  return Math.abs(diff) <= halfAngleDeg + 1e-6;
}

/** Rotate a facing 60deg left (one `HEX_DIRS` step). */
export function rotateLeft(facing: number): number {
  return (facing + 5) % 6;
}

/** Rotate a facing 60deg right (one `HEX_DIRS` step). */
export function rotateRight(facing: number): number {
  return (facing + 1) % 6;
}

/**
 * Arc of `target` relative to a unit at `origin` facing `facing` (adjacency only).
 * Same hex / off-grid resolves to `'front'` (no bearing), matching the historical
 * `determineCombatPosition` fallback. For ranged bearings use
 * `attackDirection.arcOfTarget`.
 */
export function arcOf(origin: Hex, facing: number, target: Hex): HexArc {
  const dirIdx = hexDirIndex(origin, target);
  if (dirIdx === -1) return 'front';
  if (frontArcIndices(facing).includes(dirIdx)) return 'front';
  if (rearArcIndices(facing).includes(dirIdx)) return 'rear';
  return 'flank';
}

export function hexToPixel(hex: Hex, size: number): { x: number; y: number } {
  const x = size * (Math.sqrt(3) * hex.q + Math.sqrt(3) / 2 * hex.r);
  const y = size * (1.5 * hex.r);
  return { x, y };
}

export function pixelToHex(point: { x: number; y: number }, size: number): Hex {
  const q = (Math.sqrt(3) / 3 * point.x - 1 / 3 * point.y) / size;
  const r = (2 / 3 * point.y) / size;
  return hexRound(q, r);
}

function hexRound(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  let rs = Math.round(s);
  const qDiff = Math.abs(rq - q);
  const rDiff = Math.abs(rr - r);
  const sDiff = Math.abs(rs - s);
  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  } else {
    rs = -rq - rr;
  }
  return { q: rq, r: rr, s: rs };
}
