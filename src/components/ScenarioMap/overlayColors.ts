// src/components/ScenarioMap/overlayColors.ts
// The ONE overlay colour theme. Keep every map highlight here so the meanings
// cannot drift: red = hazard, green = beneficial/optimal, yellow = beneficial
// but sub-optimal, blue = movement, grey = fog, transparent = invalid.
export const OVERLAY = {
  /** Hostile kill zone / ZoC. */
  zoc: 'rgba(255, 90, 90, 0.42)',
  /** Structure that actually blocks this mover. */
  structureHazard: 'rgba(255, 90, 90, 0.26)',
  /** Cargo/debris hazard on the ground. */
  debrisHazard: 'rgba(255, 90, 90, 0.32)',
  /** Invalid target emphasis (also the red X). */
  targetInvalid: 'rgba(255, 80, 80, 0.85)',

  /** Optimal weapon range. */
  rangeOptimal: 'rgba(80, 220, 120, 0.18)',
  /** Extended / sub-optimal weapon range. */
  rangeExtended: 'rgba(255, 200, 70, 0.22)',
  /** Valid target in optimal range. */
  targetOptimal: 'rgba(80, 220, 120, 0.80)',
  /** Valid target in extended range. */
  targetExtended: 'rgba(255, 200, 70, 0.80)',

  /** Movement: reachable with the current action and no turning. */
  moveLight: 'rgba(120, 200, 255, 0.50)',
  /** Movement: needs a turn first. */
  moveMedium: 'rgba(85, 160, 240, 0.40)',
  /** Movement: heavy effort (extra action, 180 turn, withdraw, climb). */
  moveHeavy: 'rgba(50, 115, 200, 0.32)',

  /** Charge: a legal full-charge destination. */
  chargeLegal: 'rgba(120, 200, 255, 0.50)',
  /** Charge: legal move but only a speed-up position, not a full charge start. */
  chargeSpeedUp: 'rgba(255, 200, 70, 0.35)',

  /** Climb/hang: the unit's own hex (climb-down point). */
  climbPoint: 'rgba(160, 210, 255, 0.60)',
} as const;
