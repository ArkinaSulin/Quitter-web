// src/packages/combat/lib/verticalReach.ts
//
// The ONE ranged distance rule: each 10 ft of elevation difference counts as
// one hex. Target higher = +1 effective hex per 10 ft; target lower = -1 per
// 10 ft; the effective distance floors at 1. Use this for BOTH the reach cap
// (maxRange) and the range bands (range / long-range disadvantage), and for
// reactions, hero volleys, war-machine fire and magic ranged attacks.

/** Extra hexes added when the target is higher than the attacker (0 when level or below). */
export function rangedUpHex(fromElevation = 0, toElevation = 0): number {
  return Math.max(0, Math.floor(((toElevation ?? 0) - (fromElevation ?? 0)) / 10));
}

/** Extra hexes subtracted when the target is below the attacker (0 when level or above). */
export function rangedDownHex(fromElevation = 0, toElevation = 0): number {
  return Math.max(0, Math.floor(((fromElevation ?? 0) - (toElevation ?? 0)) / 10));
}

/** The single effective ranged distance: horizontal + upHex - downHex, minimum 1. */
export function rangedEffectiveDistance(dist: number, fromElevation = 0, toElevation = 0): number {
  return Math.max(1, dist + rangedUpHex(fromElevation, toElevation) - rangedDownHex(fromElevation, toElevation));
}

/** Reach-cap alias: the same effective distance (kept for existing callers). */
export function rangedReachDistance(dist: number, fromElevation = 0, toElevation = 0): number {
  return rangedEffectiveDistance(dist, fromElevation, toElevation);
}
