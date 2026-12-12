// src/components/ScenarioMap/mapGeometry.ts
// Map constants + hex/token geometry shared by the canvas draw hook and the map.
import { Unit, Hex, AllianceGroup, Formation } from '@/types/gameProtocol';
import { canStopEnemyMovement } from '@/packages/movement';
import { isUnitInteractable, isDeadCorpse } from '@/packages/units';
import { imposesKillZone } from '@/packages/morale';
import { isHostile } from '@/packages/primitives';
import { Walls, crossingCost, blockedStep, wallBetween, edgeRef, directionBetween } from '@/packages/movement';
import { MapStructures, structureBlocksOrg, zoneBlocksOrg, structureHexBlocked, structureClimbCostBetween, structureStepClimb, structureEdgeBlocked, crossedClosedDoorBetween, groundFloorAt, hexStructureAt, structureDoorState, structureSurfaceAt } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';
import { GroundEffect } from '@/types/gameProtocol';
import { HEX_DIRS, frontArcIndices } from '@/packages/primitives';
export { HEX_DIRS };
import { modifierAmount } from '@/packages/effects';
import type { CostOfHexFn, BlockedEdgeFn } from '@/packages/movement';

// Re-export the elevation/flying helpers so existing importers keep working
// (the canonical implementations live in src/packages/movement/lib/flying.ts).
import { elevationOffset, elevationGapFeet, elevationGapHexes, airOccupiedHexes, canFly, isAirborne, verticalGapDown } from '@/packages/movement';
export { elevationOffset, elevationGapFeet, elevationGapHexes, airOccupiedHexes, canFly, isAirborne, verticalGapDown };

// Re-export the shared hex/token geometry (canonical: src/packages/primitives/lib/hexGeometry.ts and
// src/packages/units/lib/heroLayout.ts) so existing map importers keep working.
export { HEX_SIZE } from '@/packages/primitives';
export { TOKEN_WIDTH, TOKEN_HEIGHT, getAttachedHeroPos, getHeroSquareSize } from '@/packages/units';

export const DEFAULT_GRID_RADIUS = 12;

/** Is `hex` inside the playable axial grid (max(|q|,|r|,|s|) <= gridRadius)? */
export function isHexOnGrid(hex: Hex, gridRadius: number): boolean {
  return Math.max(Math.abs(hex.q), Math.abs(hex.r), Math.abs(hex.s)) <= gridRadius;
}

/** Painted per-hex terrain entry costs: "q,r" -> MP cost to ENTER (0 free, 1 default, 2..9 costly). */
export type TerrainCosts = Record<string, number>;

/** MP to enter hex (q,r): 1 unless the GM painted a cost there (0 = free entry). */
export function terrainCostOf(terrain: TerrainCosts | null | undefined, q: number, r: number): number {
  const v = terrain ? terrain[`${q},${r}`] : undefined;
  const c = v == null ? 1 : Math.round(v);
  return Number.isFinite(c) && c >= 0 ? c : 1;
}

export interface CostOfHexOpts {
  structures?: MapStructures;
  templates?: Record<string, StructureTemplate>;
  isMounted?: boolean;
  /** The mover ignores climb cost (`ignore_climb` effect). */
  waiveClimb?: boolean;
}

/**
 * Combined step-cost for movement. A RISING structure step (crossing a solid edge
 * wall, or climbing onto a higher hex structure) costs the structure's **climb**
 * (`round(delta ft/10) x mp_climb_*`), which REPLACES the base cost. Otherwise the base
 * is the hex terrain (+ any painted mp_cost effect). `fromQ/fromR` come from the BFS.
 */
export function makeCostOfHex(
  terrain: TerrainCosts | null | undefined,
  walls: Walls | null | undefined,
  opts: CostOfHexOpts = {},
): CostOfHexFn {
  return (q, r, fromQ, fromR) => {
    if (fromQ !== undefined && fromR !== undefined) {
      // A rising structure step -> the structure climb REPLACES terrain/zone/wall.
      const climb = structureStepClimb({ q: fromQ, r: fromR }, { q, r }, opts.structures, opts.templates, { isMounted: !!opts.isMounted, waiveClimb: !!opts.waiveClimb });
      if (climb !== undefined) return climb;
    }
    // Legacy authored walls (not structure-derived) replace the terrain cost.
    if (walls && fromQ !== undefined && fromR !== undefined) {
      const wc = crossingCost(walls, { q: fromQ, r: fromR }, { q, r }, !!opts.isMounted);
      if (wc !== undefined) return wc;
    }
    // Base: terrain, maxed with any painted mp_cost effect ("higher of the two").
    return terrainCostOf(terrain, q, r);
  };
}

/** Optional extra movement gates beyond wall `block`. */
export interface BlockEdgeOpts {
  /** Placed structures (edge/hex structure hard blocks - MP only, not org). */
  structures?: MapStructures;
  templates?: Record<string, StructureTemplate>;
  /** Ground zones (unused for blocking - org caps break, not block). */
  zones?: GroundEffect[];
  /**
   * The mover's standing surface (ground level). When set, a step whose
   * destination surface differs is not a ground walk - elevation changes are
   * discrete climb/descent actions. Same-surface tops remain walkable.
   */
  surface?: number;
  /** @deprecated org caps now BREAK the formation rather than block entry. */
  orgLevel?: number;
  /** Locomotion for locomotion-specific blocks (negative MP faces / hex). */
  isMounted?: boolean;
  /** The mover ignores climb cost (`ignore_climb` effect) - lifts the mounted climb block. */
  waiveClimb?: boolean;
  /** Free move / DM override: ignore every hard block. */
  ignoreBlocks?: boolean;
}

/**
 * Impassable-edge predicate for the movement BFS (undefined when nothing can
 * block). Hard blocks (negative MP, standing doors, wall `block`) always block.
 * `max_org_level_allowed` gates no longer block here - they break the formation
 * via `computeReachableMap`'s `breakOnEntry`. `ignoreBlocks` disables the whole
 * predicate.
 */
export function makeBlockedEdge(walls: Walls | null | undefined, opts: BlockEdgeOpts = {}): BlockedEdgeFn | undefined {
  const { structures, templates, isMounted, waiveClimb, ignoreBlocks, surface } = opts;
  if (ignoreBlocks) return undefined;
  const hasWalls = !!walls && Object.keys(walls).length > 0;
  const hasStructs = !!structures && Object.keys(structures).length > 0;
  if (!hasWalls && !hasStructs) return undefined;
  return (fromQ, fromR, toQ, toR) => {
    if (walls && blockedStep(walls, fromQ, fromR, toQ, toR, !!isMounted)) return true;
    if (structures && structureHexBlocked({ q: toQ, r: toR }, structures, templates, !!isMounted)) return true;
    // Elevation changes are discrete climb/descent actions, never walk steps. A
    // ground mover uses the door-aware ground floor; a mover on top uses the top
    // surface (so same-height roofs remain walkable).
    if (structures && surface !== undefined) {
      const destSurface = surface === 0
        ? groundFloorAt({ q: toQ, r: toR }, structures, templates)
        : structureSurfaceAt({ q: toQ, r: toR }, structures, templates);
      if (destSurface !== surface) return true;
    }
    // A crossed edge structure with a negative climb MP hard-blocks.
    if (structures && structureEdgeBlocked({ q: fromQ, r: fromR }, { q: toQ, r: toR }, structures, templates, !!isMounted)) return true;
    // A CLOSED door is not a ground passage: the only crossing is a climb action.
    // Open/broken doors and doorless stairs/ladders are unaffected (ground-level
    // only; units on a structure top are not blocked by the door below).
    if (structures && crossedClosedDoorBetween({ q: fromQ, r: fromR }, { q: toQ, r: toR }, structures, templates)) return true;
    // Mounted units cannot climb: block entering a higher-surface hex.
    if (isMounted && structures && structureClimbCostBetween({ q: fromQ, r: fromR }, { q: toQ, r: toR }, structures, templates, !!waiveClimb, isMounted) > 0) return true;
    return false;
  };
}

export interface ChargeBlockOpts {
  structures?: MapStructures;
  templates?: Record<string, StructureTemplate>;
  zones?: GroundEffect[];
  orgLevel?: number;
  isMounted?: boolean;
  /** The charger's standing surface (see BlockEdgeOpts.surface). */
  surface?: number;
}

/**
 * Charges are blocked by any barrier that isn't a low (1 MP) passable structure:
 * any wall edge whose crossing costs 2+ MP (or is a hard block / standing door),
 * any hex structure entered at 2+ MP, and any `max_org_level_allowed` gate (a
 * charge can't barrel through a disorganizing barrier). "Any hex with MP cost 2+
 * will disable charge."
 */
export function makeChargeBlockedEdge(walls: Walls | null | undefined, opts: ChargeBlockOpts = {}): BlockedEdgeFn | undefined {
  const { structures, templates, zones, orgLevel, isMounted, surface } = opts;
  const hasWalls = !!walls && Object.keys(walls).length > 0;
  const hasStructs = !!structures && Object.keys(structures).length > 0;
  const hasOrg = orgLevel !== undefined && ((!!structures && Object.keys(structures).length > 0) || (!!zones && zones.length > 0));
  if (!hasWalls && !hasStructs && !hasOrg) return undefined;
  return (fromQ, fromR, toQ, toR) => {
    if (structures && surface !== undefined) {
      const destSurface = surface === 0
        ? groundFloorAt({ q: toQ, r: toR }, structures, templates)
        : structureSurfaceAt({ q: toQ, r: toR }, structures, templates);
      if (destSurface !== surface) return true;
    }
    if (walls) {
      const hit = wallBetween(walls, { q: fromQ, r: fromR }, { q: toQ, r: toR });
      if (hit) {
        if (hit.wall.source === 'effect') return true; // magic walls always stop charges
        const cost = isMounted ? hit.faceTo.moveCostMounted : hit.faceTo.moveCostFoot;
        // Doors never gate (mirrors movement) - only a hard block or a 2+ MP crossing.
        if (hit.faceFrom.block) return true;
        if (cost !== undefined && (cost < 0 || cost >= 2)) return true;
      }
    }
    const climb = structureStepClimb({ q: fromQ, r: fromR }, { q: toQ, r: toR }, structures, templates, { isMounted: !!isMounted });
    if (climb !== undefined && climb >= 2) return true;
    if (structures && crossedClosedDoorBetween({ q: fromQ, r: fromR }, { q: toQ, r: toR }, structures, templates)) return true;
    if (orgLevel !== undefined) {
      if (structures) {
        const dir = directionBetween({ q: fromQ, r: fromR }, { q: toQ, r: toR });
        if (dir >= 0) {
          const ref = edgeRef(fromQ, fromR, dir);
          const edgeInst = structures[ref.key];
          if (edgeInst && structureBlocksOrg(templates?.[edgeInst.templateId], orgLevel, edgeInst)) return true;
        }
        const hexInst = structures[`${toQ},${toR}`];
        if (hexInst && structureBlocksOrg(templates?.[hexInst.templateId], orgLevel, hexInst)) return true;
      }
      if (zoneBlocksOrg(zones, toQ, toR, orgLevel)) return true;
    }
    return false;
  };
}

/**
 * Canvas fill for a painted terrain cost: green for free (0), a neutral black
 * overlay for costly hexes whose darkness ramps 10% (cost 2) to 80% (cost 9) so
 * the map art stays faintly visible even on a 9. Returns null for cost 1 (clear).
 */
export function costShade(cost: number): string | null {
  if (cost === 0) return 'rgba(76, 175, 80, 0.42)';
  if (cost <= 1) return null;
  const c = Math.min(9, Math.max(2, cost));
  const alpha = 0.1 + ((c - 2) / 7) * 0.7; // 2 -> 0.10, 9 -> 0.80
  return `rgba(0, 0, 0, ${alpha})`;
}

/** The MP cost number painted on a hex: `foot/mounted` when either differs from
 *  the base 1 MP, a lone `X` when both are blocked, and `null` for a plain hex. */
export interface HexMpLabel {
  text: string;
  /** Representative numeric cost for the shade (2..9). */
  cost: number;
  /** True when either locomotion is hard-blocked (negative structure MP). */
  blocked: boolean;
}

/**
 * Effective hex-entry MP for display, from a hex structure's `mp_climb_up` /
 * `mp_mounted_up` and any `mp_cost` ground zones on the hex - "higher of the
 * two" per locomotion, with a negative structure MP as a hard block. An
 * open/broken door waives the structure's MP. Returns null for a base (1 MP)
 * hex.
 */
export function hexMpLabelAt(
  hex: { q: number; r: number },
  _structures: MapStructures | null | undefined,
  _templates: Record<string, StructureTemplate> | null | undefined,
  zones: GroundEffect[] | null | undefined,
): HexMpLabel | null {
  // The hex CENTRE shows only the terrain / mp_cost-effect entry (the move INTO the
  // hex). Structure climb costs are drawn per-EDGE, not here.
  let zoneDelta = 0;
  if (zones) for (const z of zones) if (z.q === hex.q && z.r === hex.r && z.kind === 'mp_cost') zoneDelta = Math.max(zoneDelta, modifierAmount(z.dice));
  const v = Math.max(1, Math.min(9, zoneDelta));
  if (v === 1) return null;
  return { text: String(v), cost: v, blocked: false };
}

/**
 * Per-hex MP-cost overrides from `mp_cost` ("Terrain cost") ground zones. A
 * zone's amount REPLACES the base 1 MP for that hex (clamped 0..9; 1 = default,
 * so it is dropped); when several terrain-cost zones land on one hex the HIGHEST
 * wins. Movement feeds this map into `makeCostOfHex` (then "higher of the two"
 * with a hex structure's entry MP).
 */
export function mpCostOverrides(zones: GroundEffect[] | null | undefined): TerrainCosts {
  const best: Record<string, number> = {};
  for (const z of zones ?? []) {
    if (z.kind !== 'mp_cost') continue;
    const k = `${z.q},${z.r}`;
    const v = Math.max(0, Math.min(9, modifierAmount(z.dice)));
    const cur = best[k];
    if (cur === undefined || v > cur) best[k] = v;
  }
  const out: TerrainCosts = {};
  for (const [k, v] of Object.entries(best)) {
    if (v !== 1) out[k] = v;
  }
  return out;
}

/**
 * Format a foot/mounted MP pair for tooltips: `-` for null (falls back to
 * terrain), `block` for a negative (hard block), a plain number when foot and
 * mounted agree, and `foot X / mtd Y` only when they differ.
 */
export function mpPairText(foot: number | null | undefined, mounted: number | null | undefined): string {
  const f = foot === null || foot === undefined ? '-' : foot < 0 ? 'block' : `${foot}`;
  const m = mounted === null || mounted === undefined ? '-' : mounted < 0 ? 'block' : `${mounted}`;
  return f === m ? f : `foot ${f} / mtd ${m}`;
}

export interface MapBackgroundConfig {
  imageUrl: string;
  offsetX: number;
  offsetY: number;
  scale: number;
  gridRadius: number;
}

/** Corpses (HP <= 0) sort first so live tokens stacked on their hex render on top. */
export const corpseLast = (a: Unit, b: Unit) =>
  ((a.currentUnitHp ?? 0) <= 0 ? 0 : 1) - ((b.currentUnitHp ?? 0) <= 0 ? 0 : 1);

/** Token draw order: corpses first, then live tokens by ELEVATION ascending. At the
 *  same elevation, non-flying tokens draw first, then flying, then an attached /
 *  riding hero last. */
export const tokenDrawOrder = (a: Unit, b: Unit) => {
  const corpse = corpseLast(a, b);
  if (corpse) return corpse;
  const elev = (a.elevation ?? 0) - (b.elevation ?? 0);
  if (elev) return elev;
  const tier = (u: Unit) => (u.attachedToUnitId || u.attachedToShipId ? 2 : canFly(u) ? 1 : 0);
  return tier(a) - tier(b);
};

/** All hexes exactly at `radius` hexes from `center` (a hexagonal ring). */
export function hexRing(center: Hex, radius: number): Hex[] {
  const results: Hex[] = [];
  if (radius <= 0) return results;
  const add = (a: Hex, b: { q: number; r: number; s: number }): Hex => ({ q: a.q + b.q, r: a.r + b.r, s: a.s + b.s });
  let hex = add(center, { q: HEX_DIRS[4].q * radius, r: HEX_DIRS[4].r * radius, s: HEX_DIRS[4].s * radius });
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < radius; j++) {
      results.push(hex);
      hex = add(hex, HEX_DIRS[i]);
    }
  }
  return results;
}

/**
 * Hexes occupied for a mover standing on `surface` - the SINGLE occupancy check.
 * A hex has exactly two slots: a **ground** slot (`elevation === 0`) and an **air**
 * slot (`elevation > 0`). A mover on the ground (`surface === 0`) is blocked only by
 * a unit at elevation 0; a mover on/above a structure (`surface > 0`) is blocked by
 * ANY elevated unit (one air occupant per hex, regardless of altitude). Attached
 * heroes ride the host and never occupy (`isUnitInteractable` excludes them), so a
 * host + its rider counts as one occupant.
 */
export function computeOccupiedHexes(allUnits: Unit[], excludeUnitId?: string, surface = 0): Set<string> {
  // Standing layer: units whose (stored) elevation EQUALS the walkable surface.
  // The ground layer is surface 0; a structure top is its own layer (10/20 ft),
  // so a roof garrison no longer occupies the air slot. Airborne units are
  // handled by `airOccupiedHexes` (one shared air layer).
  return new Set(
    allUnits
      .filter(u => isUnitInteractable(u) && !u.hidden && u.id !== excludeUnitId && (u.elevation ?? 0) === surface)
      .map(u => `${u.hex.q},${u.hex.r}`),
  );
}

export interface ThreatShip {
  team: string | null;
  hex: Hex;
  elevation: number;
  surface: number;
  hidden?: boolean;
  threat: number;
}

export function computeThreatHexes(
  allUnits: Unit[],
  draggedUnitId: string,
  alliances: Record<string, AllianceGroup>,
  formationsMap: Record<string, Formation>,
  structures?: MapStructures,
  templates?: Record<string, StructureTemplate>,
  threatShips?: ThreatShip[],
): Set<string> {
  const draggedUnit = allUnits.find(u => u.id === draggedUnitId);
  const moverElev = draggedUnit?.elevation ?? 0;
  // Walkable surface of a hex (0 without structures). Used to evaluate each
  // DESTINATION at its own elevation (a grounded unit stepping onto a structure
  // is threatened by hostiles up there, not at its origin elevation).
  const surfaceOf = (h: Hex) => (structures ? structureSurfaceAt(h, structures, templates ?? {}) : 0);
  const moverAirborne = !!draggedUnit && isAirborne(moverElev, surfaceOf(draggedUnit.hex));
  // Elevation a unit standing on `h` would occupy: an airborne mover keeps its
  // flight altitude; a grounded mover stands on the hex's surface (falling back
  // to its own elevation when no structures are provided).
  const destElevOf = (h: Hex) => (moverAirborne ? moverElev : structures ? surfaceOf(h) : moverElev);

  // A flyer's vertical ZoC is only drawn when a hostile unit is actually under it.
  const hostileUnder = (flyer: Unit): boolean => {
    const fe = flyer.elevation ?? 0;
    return allUnits.some(v => {
      if (v.id === flyer.id || v.isDeleted || isDeadCorpse(v)) return false;
      if (v.hex.q !== flyer.hex.q || v.hex.r !== flyer.hex.r) return false;
      if (!isHostile(v.team, flyer.team, alliances)) return false;
      return verticalGapDown(fe, v.elevation);
    });
  };

  const threats = new Set<string>();
  for (const unit of allUnits) {
    if (unit.id === draggedUnitId) continue;
    if (!draggedUnit || !isHostile(unit.team, draggedUnit.team, alliances)) continue;
    const ownSurface = surfaceOf(unit.hex);
    // Heroes / attached units impose no movement ZoC (morale uses heroThreatAgainst).
    const exclude = (u: Unit) => u.isHero || !!u.attachedToUnitId || !!u.attachedToShipId;

    // Horizontal ZoC: the two front hexes, at the destination's elevation.
    for (const dirIdx of frontArcIndices(unit.facing)) {
      const dir = HEX_DIRS[dirIdx];
      const H = { q: unit.hex.q + dir.q, r: unit.hex.r + dir.r, s: -unit.hex.q - dir.q - unit.hex.r - dir.r };
      const destElev = destElevOf(H);
      if (!imposesKillZone(unit, H, { targetElevation: destElev, ownSurface, exclude, requireFormed: true, structures, templates })) continue;
      if (!canStopEnemyMovement(formationsMap[unit.currentFormation], 'front')) continue;
      const key = `${H.q},${H.r}`;
      const occupied = moverAirborne
        ? airOccupiedHexes(allUnits, draggedUnitId, h => surfaceOf(h))
        : computeOccupiedHexes(allUnits, draggedUnitId, destElev);
      if (occupied.has(key)) continue;
      threats.add(key);
    }

    // Vertical: an actually-airborne formed flyer dominates its own hex 1..10 ft
    // below - facing-independent - but only when a hostile is actually under it.
    const ownHex = unit.hex;
    if (
      imposesKillZone(unit, ownHex, { targetElevation: destElevOf(ownHex), ownSurface, exclude, requireFormed: true, structures, templates }) &&
      hostileUnder(unit)
    ) {
      threats.add(`${ownHex.q},${ownHex.r}`);
    }
  }

  // Grounded melee ships (terrain legs / claws): all six adjacent hexes while
  // the ship sits on the surface and carries a melee threat component.
  if (draggedUnit && threatShips) {
    for (const ship of threatShips) {
      if (!ship.team || ship.hidden || ship.threat <= 0) continue;
      if (!isHostile(ship.team, draggedUnit.team, alliances)) continue;
      if (ship.elevation > ship.surface) continue;
      if ((draggedUnit.elevation ?? 0) > ship.surface) continue;
      for (const dir of HEX_DIRS) {
        const q = ship.hex.q + dir.q;
        const r = ship.hex.r + dir.r;
        threats.add(`${q},${r}`);
      }
    }
  }
  return threats;
}
