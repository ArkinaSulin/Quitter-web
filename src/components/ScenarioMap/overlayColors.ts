// src/components/ScenarioMap/overlayColors.ts
// The ONE overlay colour theme. Keep every map highlight here so the meanings
// cannot drift: red = hazard, green = beneficial/optimal, yellow = beneficial
// but sub-optimal, blue = movement, grey = fog, transparent = invalid.
// Every fill also has a boundary rim (see OVERLAY_RIM) so previews stay legible
// on coloured map art. Yellow extended-range rims are dashed.
export const OVERLAY = {
  /** Hostile kill zone / ZoC. */
  zoc: 'rgba(255, 90, 90, 0.42)',
  /** Structure that actually blocks this mover. */
  structureHazard: 'rgba(255, 90, 90, 0.30)',
  /** Cargo/debris hazard on the ground. */
  debrisHazard: 'rgba(255, 90, 90, 0.36)',
  /** Invalid target emphasis (also the red X). */
  targetInvalid: 'rgba(255, 80, 80, 0.85)',

  /** Optimal weapon range. */
  rangeOptimal: 'rgba(80, 220, 120, 0.30)',
  /** Extended / sub-optimal weapon range (dashed rim). */
  rangeExtended: 'rgba(255, 200, 70, 0.28)',
  /** Valid target in optimal range. */
  targetOptimal: 'rgba(80, 220, 120, 0.80)',
  /** Valid target in extended range (dashed rim). */
  targetExtended: 'rgba(255, 200, 70, 0.80)',

  /** Movement: reachable with the current action and no turning. */
  moveLight: 'rgba(120, 200, 255, 0.52)',
  /** Movement: needs a turn first. */
  moveMedium: 'rgba(85, 160, 240, 0.44)',
  /** Movement: heavy effort (extra action, 180 turn, withdraw, climb). */
  moveHeavy: 'rgba(50, 115, 200, 0.38)',

  /** Charge: a legal full-charge destination. */
  chargeLegal: 'rgba(120, 200, 255, 0.52)',
  /** Charge: legal move but only a speed-up position, not a full charge start. */
  chargeSpeedUp: 'rgba(255, 200, 70, 0.38)',

  /** Climb/hang: the unit's own hex (climb-down point). */
  climbPoint: 'rgba(160, 210, 255, 0.60)',

  /** Hovered unit's own hex (cyan). */
  ownHex: 'rgba(120, 200, 255, 0.50)',
  /** Ship free-move / wreck drag: the whole grid is droppable. */
  freeMove: 'rgba(255, 255, 255, 0.24)',
  /** War-machine fire mode: hexes inside the firing arc and range. */
  warMachineFire: 'rgba(251, 191, 36, 0.32)',
  /** Routed-retreat option hovered in the picker. */
  retreatHover: 'rgba(255, 220, 90, 0.55)',
} as const;

export interface OverlayRim {
  /** Bright inner stroke colour (the dark outer halo is drawn by the renderer). */
  color: string;
  /** Dashed boundary (extended weapon range). */
  dash?: boolean;
  /** Boundary priority: higher values win where two regions share an edge. */
  order: number;
}

/** One rim per overlay role. Keyed by role so TypeScript keeps it complete. */
export const OVERLAY_RIM: Record<keyof typeof OVERLAY, OverlayRim> = {
  zoc: { color: '#ff5a5a', order: 32 },
  structureHazard: { color: '#ff5a5a', order: 30 },
  debrisHazard: { color: '#ff5a5a', order: 31 },
  targetInvalid: { color: '#ff5050', order: 42 },

  rangeOptimal: { color: '#50dc78', order: 20 },
  rangeExtended: { color: '#ffc846', dash: true, order: 22 },
  targetOptimal: { color: '#50dc78', order: 40 },
  targetExtended: { color: '#ffc846', dash: true, order: 41 },

  moveLight: { color: '#78c8ff', order: 10 },
  moveMedium: { color: '#55a0f0', order: 11 },
  moveHeavy: { color: '#3b82f6', order: 12 },

  chargeLegal: { color: '#78c8ff', order: 10 },
  chargeSpeedUp: { color: '#ffc846', order: 21 },

  climbPoint: { color: '#a0d2ff', order: 6 },

  ownHex: { color: '#78c8ff', order: 5 },
  freeMove: { color: '#ffffff', order: 13 },
  warMachineFire: { color: '#fbbf24', order: 25 },
  retreatHover: { color: '#ffdc5a', order: 26 },
};

const RIM_BY_FILL = new Map<string, OverlayRim>();
for (const role of Object.keys(OVERLAY) as Array<keyof typeof OVERLAY>) {
  RIM_BY_FILL.set(OVERLAY[role], OVERLAY_RIM[role]);
}

const FALLBACK_RIM: OverlayRim = { color: '#ffffff', order: 0 };

/** Resolve the rim for an overlay fill string; unknown fills get a white rim. */
export function overlayRim(fill: string): OverlayRim {
  return RIM_BY_FILL.get(fill) ?? FALLBACK_RIM;
}
