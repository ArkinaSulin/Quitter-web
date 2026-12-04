// src/packages/combat/lib/verticalReach.ts
//
// The ranged reach rule: each 10 ft climbed adds one hex of range; shooting DOWN
// never extends reach. Keep this formula in one place so the attack request,
// leading-hero auto-switch and fallback checks cannot drift apart.

/** Extra hexes added when the target is higher than the attacker (0 when level or below). */
export function rangedUpHex(fromElevation = 0, toElevation = 0): number {
  return Math.max(0, Math.floor(((toElevation ?? 0) - (fromElevation ?? 0)) / 10));
}

/** Horizontal distance plus the upward climb adjustment (never subtracts for a descent). */
export function rangedReachDistance(dist: number, fromElevation = 0, toElevation = 0): number {
  return dist + rangedUpHex(fromElevation, toElevation);
}
