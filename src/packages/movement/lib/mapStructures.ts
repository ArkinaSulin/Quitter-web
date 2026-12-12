// src/packages/movement/lib/mapStructures.ts
// Placed map structures (instances) on the library/scenario map layers, keyed by
// anchor: "q,r,dir" for an edge structure, "q,r" for a hex structure. Values are
// StructureInstance (template id + optional runtime overrides).
//
// Edge structures are converted to the runtime `Walls` shape (the movement/combat/
// render model). Movement is direction-relative: the template's `_in` fields apply
// crossing OUTSIDE->INSIDE, `_out` the reverse, mapped onto the canonical edge
// sides by the instance `outside` flag. Durability is two pools (door gates
// passage, HP gates modifiers). Modifiers may be overridden per instance.
import { Walls, Wall, WallFace, WallRollFlags, edgeRef, directionBetween } from '@/packages/movement/lib/walls';
import { StructureTemplate, StructureInstance } from '@/types/structure';
import { EffectModifier, modifierAmount } from '@/packages/effects';
import { templateDoorMax, structureElevation, structureHasLadder } from '@/packages/movement/lib/structureTemplates';
import { GroundEffect, Unit, getOrganizationLevel } from '@/types/gameProtocol';
import { formationAtOrBelow } from '@/packages/movement/lib/formationCost';
import { canFly } from '@/packages/movement/lib/flying';
import { HEX_DIRS } from '@/packages/primitives';

export type MapStructures = Record<string, StructureInstance>;

const EDGE_KEY = /^-?\d+,-?\d+,[0-5]$/;
const HEX_KEY = /^-?\d+,-?\d+$/;

export function isEdgeStructureKey(key: string): boolean {
  return EDGE_KEY.test(key);
}

export function isHexStructureKey(key: string): boolean {
  return !isEdgeStructureKey(key) && HEX_KEY.test(key);
}

/**
 * The walkable top-surface elevation at a hex (0 = bare ground). A HEX structure
 * defines its surface; edge-only walls do not (they only add a climb cost). Used
 * for the dynamic-ground model: a unit whose elevation equals its hex surface is
 * LANDED (moves on the ground pool); higher = flying.
 */
export function structureSurfaceAt(
  hex: { q: number; r: number } | null | undefined,
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): number {
  if (!hex) return 0;
  if (!structures) return 0;
  const inst = structures[`${hex.q},${hex.r}`];
  if (!inst) return 0;
  return structureElevation(templates?.[inst.templateId], inst);
}

/** The floor a unit stands on: 0 when the unit is at ground level, else the hex's
 *  structure surface (dynamic ground). A ground unit inside a tall structure's door
 *  at elevation 0 stands on the ground floor, not the top. */
export function unitStandingSurface(
  unit: { hex: { q: number; r: number }; elevation?: number | null },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): number {
  return (unit.elevation ?? 0) > 0 ? structureSurfaceAt(unit.hex, structures, templates) : 0;
}

/** A non-flying unit that is on a wall: either mid-climb (`climbTo` set) or
 *  hanging above its hex's surface. Such a unit may only climb up/down in place;
 *  horizontal movement along the wall is illegal. A unit standing on a real
 *  structure top (elevation === surface) is NOT climbing and may move normally. */
export function isClimbingUnit(
  unit: { hex: { q: number; r: number }; climbTo?: string | null; elevation?: number | null; flySpeed?: number | null },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): boolean {
  if (canFly({ flySpeed: unit.flySpeed ?? 0 })) return false;
  if (unit.climbTo) return true;
  return (unit.elevation ?? 0) > structureSurfaceAt(unit.hex, structures, templates);
}

/** True when a climbing/hanging unit tries to move to a hex other than its own
 *  (down) or its `climbTo` target (up). */
export function isHorizontalClimbMove(
  unit: { hex: { q: number; r: number }; climbTo?: string | null; elevation?: number | null; flySpeed?: number | null },
  targetHex: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): boolean {
  if (!isClimbingUnit(unit, structures, templates)) return false;
  if (targetHex.q === unit.hex.q && targetHex.r === unit.hex.r) return false;
  if (unit.climbTo) {
    const [q, r] = unit.climbTo.split(',').map(Number);
    if (targetHex.q === q && targetHex.r === r) return false;
  }
  return true;
}

/** The ground floor a GROUND move onto `hex` lands on: 0 when there is no blocking
 *  structure or its door is open/broken (the doorway); otherwise the structure top,
 *  which the different-surface guard rejects (you must climb instead). */
export function groundFloorAt(
  hex: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): number {
  const inst = structures?.[`${hex.q},${hex.r}`];
  const t = inst ? templates?.[inst.templateId] : undefined;
  if (inst && t && structureDoorState(inst, t).openOrBroken) return 0;
  return structureSurfaceAt(hex, structures, templates);
}

/** The authored height (ft) of an edge structure on the shared edge between two
 *  adjacent hexes, or 0 when none. A wall taller than a unit's elevation is what
 *  blocks melee / ground kill-zone across the edge. */
export function edgeStructureHeightBetween(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): number {
  if (!structures) return 0;
  const dir = directionBetween(from, to);
  if (dir < 0) return 0;
  const ref = edgeRef(from.q, from.r, dir);
  const inst = structures[ref.key];
  if (!inst) return 0;
  return structureElevation(templates?.[inst.templateId], inst);
}

/** Hex keys whose structure TOP is above `elevation` - these block a flyer at that
 *  height (it must climb above the top to pass). `excludeKey` keeps a drop
 *  destination reachable so the elevation modal can clear it. */
export function flightBlockedHexes(
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  elevation: number,
  excludeKey?: string,
): Set<string> {
  const out = new Set<string>();
  if (!structures) return out;
  for (const key of Object.keys(structures)) {
    if (!isHexStructureKey(key) || key === excludeKey) continue;
    const [q, r] = key.split(',').map(Number);
    if (structureSurfaceAt({ q, r }, structures, templates) > elevation) out.add(key);
  }
  return out;
}

/** Number of 10-ft climb steps for a height in feet (rounded). */
export function climbStepsFromFeet(feet: number): number {
  return feet > 0 ? Math.round(feet / 10) : 0;
}

/**
 * True when an elevated unit is braced against a structure at (or above) its
 * height - a CLIMBING hold, not an unsupported float: an ADJACENT hex structure
 * whose top reaches it, or an EDGE structure on one of its own hex edges. Used
 * by `floatingUnits` so a wall-gripping climber (e.g. after a "climb & attack"
 * that leaves it at the top with `climbTo` cleared) is not treated as floating.
 */
function gripsStructureAtHeight(
  unit: Unit,
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): boolean {
  const elev = unit.elevation ?? 0;
  // Adjacent hex structures whose top reaches the unit's height.
  for (const d of HEX_DIRS) {
    const inst = structures?.[`${unit.hex.q + d.q},${unit.hex.r + d.r}`];
    const t = inst ? templates?.[inst.templateId] : undefined;
    if (inst && t && structureElevation(t, inst) >= elev) return true;
  }
  // Edge structures on the unit's own six edges.
  for (let dir = 0; dir < 6; dir++) {
    const inst = structures?.[edgeRef(unit.hex.q, unit.hex.r, dir).key];
    const t = inst ? templates?.[inst.templateId] : undefined;
    if (inst && t && structureElevation(t, inst) >= elev) return true;
  }
  return false;
}

/**
 * Non-flying units left FLOATING after their support vanished (e.g. a structure was
 * removed): their elevation exceeds their hex's current walkable surface. Hung
 * climbers (`climbTo`), wall-gripping climbers (braced against a structure at
 * their height), and flyers are excluded - they are still supported. Attached
 * riders follow their host, so only hosts are returned. Resolved at end of turn.
 */
export function floatingUnits(
  units: Unit[],
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): Unit[] {
  const out: Unit[] = [];
  for (const u of units) {
    if (u.isDeleted || u.attachedToUnitId) continue;
    if (u.climbTo) continue;
    if (canFly(u)) continue;
    const surf = structureSurfaceAt(u.hex, structures ?? undefined, templates ?? undefined);
    if ((u.elevation ?? 0) <= surf) continue;
    if (gripsStructureAtHeight(u, structures, templates)) continue;
    out.push(u);
  }
  return out;
}

/** Default MP per 10-ft climb step when a structure doesn't author one. */
export const CLIMB_MP_PER_STEP = 4;

/**
 * Authored MP per 10-ft climb step, including negative hard blocks. Kept separate
 * from `structureClimbPerStep10` so movement can distinguish "free" from "blocked".
 */
function structureClimbAuthored(
  template: StructureTemplate | null | undefined,
  instance: StructureInstance | null | undefined,
  up: boolean,
  isMounted: boolean,
): number {
  if (!template) return CLIMB_MP_PER_STEP;
  const authored = isMounted
    ? (up ? (instance?.mpMountedUp ?? template.mpMountedUp) : (instance?.mpMountedDown ?? template.mpMountedDown))
    : (up ? (instance?.mpClimbUp ?? template.mpClimbUp) : (instance?.mpClimbDown ?? template.mpClimbDown));
  return authored === null || authored === undefined ? CLIMB_MP_PER_STEP : authored;
}

/**
 * The MP per 10-ft climb step for a structure, from its DB `mp_climb_up/down`
 * (`NOT NULL DEFAULT 4`). The UNIFORM rule: climbing costs `step A- per-10-ft`.
 * `0` = free. An **edge** picks up/down by `fromIsOutside`; a **hex** by
 * `ascending`. A negative is a hard block (handled elsewhere; treated as 0 here).
 */
export function structureClimbPerStep10(
  template: StructureTemplate | null | undefined,
  instance?: StructureInstance | null,
  opts: { isMounted?: boolean; fromIsOutside?: boolean; ascending?: boolean } = {},
): number {
  if (!template) return CLIMB_MP_PER_STEP;
  const up = template.anchor === 'edge' ? (opts.fromIsOutside ?? true) : (opts.ascending ?? true);
  return Math.max(0, structureClimbAuthored(template, instance, up, !!opts.isMounted));
}

/**
 * Is the step from `from` to `to` blocked by a CLOSED door (a real door pool with
 * `!openOrBroken`), on the crossed edge or the destination hex structure?
 *
 * Ground pathing (routed retreat, AI distance maps) must not treat a closed door
 * as a walkable step: "doors never block" applies to the climb/cost rules, not to
 * pathfinding that has no climb action. Open/broken doors return false, so they
 * remain passable; doorless stairs/ladders are unaffected.
 */
export function crossedClosedDoorBetween(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
): boolean {
  if (!structures) return false;
  // Doors are a GROUND-level feature: a unit walking on a structure top is not
  // blocked by the door below it.
  if (structureSurfaceAt(from, structures, templates) > 0) return false;
  const dir = directionBetween(from, to);
  if (dir >= 0) {
    const ref = edgeRef(from.q, from.r, dir);
    const inst = structures[ref.key];
    const template = inst ? templates?.[inst.templateId] : undefined;
    if (inst && template) {
      const state = structureDoorState(inst, template);
      // A real CLOSED door: a positive door pool that is shut. Missing door
      // fields (undefined) are not a door; door 0 is broken (openOrBroken).
      if (state.hasDoor && state.doorNow > 0 && !state.openOrBroken) return true;
    }
  }
  const hexInst = structures[`${to.q},${to.r}`];
  const hexTemplate = hexInst ? templates?.[hexInst.templateId] : undefined;
  if (hexInst && hexTemplate) {
    const state = structureDoorState(hexInst, hexTemplate);
    if (state.hasDoor && state.doorNow > 0 && !state.openOrBroken) return true;
  }
  return false;
}

/**
 * Per-10-ft climb cost of a closed EDGE structure crossed from `from` to `to`,
 * direction-aware via `fromIsOutside`, or `null` when no closed edge structure
 * crosses that step. Applies to BOTH directions: a ladder's descent is costed
 * from the same crossed edge as its ascent, not from either hex structure.
 */
export function crossedEdgeClimbPerStep10(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  opts: { isMounted?: boolean } = {},
): number | null {
  if (!structures) return null;
  const dir = directionBetween(from, to);
  if (dir < 0) return null;
  const ref = edgeRef(from.q, from.r, dir);
  const inst = structures[ref.key];
  const template = inst ? templates?.[inst.templateId] : undefined;
  if (!inst || !template || structureDoorState(inst, template).openOrBroken) return null;
  const outsideIsA = (inst.outside ?? 'a') === 'a';
  const fromIsOutside = outsideIsA
    ? (from.q === ref.aq && from.r === ref.ar)
    : (from.q === ref.bq && from.r === ref.br);
  return structureClimbPerStep10(template, inst, { isMounted: !!opts.isMounted, fromIsOutside });
}

export interface ClimbPlan {
  /** 10-ft steps this move can afford (0 = none). */
  steps: number;
  cost: number;
  /** Total steps after this move (done + paid). */
  newElevSteps: number;
  /** Reached the top with the target hex free -> move onto it. */
  complete: boolean;
  /** Already at the top (no steps remain). */
  atTop: boolean;
}

/**
 * Resolve one climb move: rise as far as the MP budget allows toward a target
 * surface `diffFeet` above the origin (in 10-ft steps @ `perStep` MP each), up to
 * the target. `complete` only when the top is reached AND the target is free.
 * `perStep` is the structure's DB per-10-ft cost (default 4; `0` = free/instant).
 */
export function climbPlan(diffFeet: number, budgetMp: number, doneSteps: number, targetOccupied: boolean, perStep: number = CLIMB_MP_PER_STEP): ClimbPlan {
  const totalSteps = Math.max(1, Math.round(diffFeet / 10));
  const remaining = totalSteps - doneSteps;
  if (remaining <= 0) return { steps: 0, cost: 0, newElevSteps: doneSteps, complete: false, atTop: true };
  const per = Math.max(0, perStep);
  const steps = per <= 0 ? remaining : Math.min(remaining, Math.max(0, Math.floor(budgetMp / per)));
  const cost = steps * per;
  return {
    steps,
    cost,
    newElevSteps: doneSteps + steps,
    complete: doneSteps + steps >= totalSteps && !targetOccupied,
    atTop: false,
  };
}

export interface StructureClimbProfile {
  /** MP to pay for the climb covered by this profile (remaining steps only). */
  cost: number;
  /** Remaining 10-ft steps from the mover's current elevation. */
  steps: number;
  /** Full height of the crossed wall/structure rise, in steps. */
  totalSteps: number;
  perStep: number;
  height: number;
  fromSurface: number;
  landingSurface: number;
  blocked: boolean;
  source: 'edge' | 'hex';
}

/**
 * The climb profile for a RISING step between two adjacent hexes. A crossed
 * closed EDGE wall overrides the destination hex structure, including its
 * height and per-10-ft cost. `currentElevation` lets a hanging unit pay only
 * the remaining steps while still using the wall's stats.
 */
export function structureClimbProfile(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  opts: { isMounted?: boolean; currentElevation?: number } = {},
): StructureClimbProfile | null {
  if (!structures) return null;
  const isMounted = !!opts.isMounted;
  const dir = directionBetween(from, to);
  const edgeKey = dir >= 0 ? edgeRef(from.q, from.r, dir).key : null;
  const edgeInst = edgeKey ? structures[edgeKey] : undefined;
  const edgeT = edgeInst ? templates?.[edgeInst.templateId] : undefined;
  const fromSurface = structureSurfaceAt(from, structures, templates);
  const remainingFor = (totalSteps: number) => {
    const elevation = opts.currentElevation;
    if (elevation === undefined) return totalSteps;
    const done = Math.max(0, Math.min(totalSteps, Math.round((elevation - fromSurface) / 10)));
    return Math.max(0, totalSteps - done);
  };

  if (edgeInst && edgeT && dir >= 0 && !structureDoorState(edgeInst, edgeT).openOrBroken) {
    const height = structureElevation(edgeT, edgeInst);
    const totalSteps = climbStepsFromFeet(height);
    const ref = edgeRef(from.q, from.r, dir);
    const outsideIsA = (edgeInst.outside ?? 'a') === 'a';
    const fromIsOutside = outsideIsA
      ? (from.q === ref.aq && from.r === ref.ar)
      : (from.q === ref.bq && from.r === ref.br);
    const authored = structureClimbAuthored(edgeT, edgeInst, fromIsOutside, isMounted);
    const steps = remainingFor(totalSteps);
    return {
      cost: steps * Math.max(0, authored),
      steps,
      totalSteps,
      perStep: Math.max(0, authored),
      height,
      fromSurface,
      landingSurface: structureSurfaceAt(to, structures, templates),
      blocked: authored < 0,
      source: 'edge',
    };
  }

  const toSurface = structureSurfaceAt(to, structures, templates);
  if (toSurface <= fromSurface) return null;
  const toInst = structures[`${to.q},${to.r}`];
  const toT = toInst ? templates?.[toInst.templateId] : undefined;
  if (toInst && toT && structureDoorState(toInst, toT).openOrBroken) return null;
  const height = toSurface - fromSurface;
  const totalSteps = climbStepsFromFeet(height);
  const authored = structureClimbAuthored(toT, toInst, true, isMounted);
  const steps = remainingFor(totalSteps);
  return {
    cost: steps * Math.max(0, authored),
    steps,
    totalSteps,
    perStep: Math.max(0, authored),
    height,
    fromSurface,
    landingSurface: toSurface,
    blocked: authored < 0,
    source: 'hex',
  };
}

/**
 * The climb MP for a RISING structure step between two adjacent hexes, or
 * `undefined` when the step is not a structure climb (no structure, a same-surface
 * step, or an open/broken door). A crossed **EDGE** structure's climb OVERRIDES the
 * destination **hex** structure's surface rise. This value **replaces** the base
 * (terrain) cost of the step.
 *
 * NOTE: a "10-ft ladder" is relative - the structure spans elevation 0 (base) to X
 * (top), so its 10-ft segments are 0-10, 10-20, ...; the door is the exception
 * (always at elevation 0).
 */
export function structureStepClimb(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  opts: { isMounted?: boolean; waiveClimb?: boolean } = {},
): number | undefined {
  if (opts.waiveClimb) return 0;
  if (!structures) return undefined;
  const profile = structureClimbProfile(from, to, structures, templates, { isMounted: opts.isMounted });
  return profile ? profile.cost : undefined;
}

/**
 * Climb MP to move between two ADJACENT hexes (0 = no climb / waived) - the
 * `structureStepClimb` value, or 0 when the step isn't a structure climb.
 */
export function structureClimbCostBetween(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  waiveClimb = false,
  isMounted = false,
): number {
  return structureStepClimb(from, to, structures, templates, { isMounted, waiveClimb }) ?? 0;
}

/** True when a crossed EDGE structure HARD-BLOCKS (negative climb MP for the mover's
 *  locomotion, direction-relative). Doors never gate. */
export function structureEdgeBlocked(
  from: { q: number; r: number },
  to: { q: number; r: number },
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  isMounted = false,
): boolean {
  if (!structures) return false;
  const dir = directionBetween(from, to);
  if (dir < 0) return false;
  const edgeInst = structures[edgeRef(from.q, from.r, dir).key];
  const edgeT = edgeInst ? templates?.[edgeInst.templateId] : undefined;
  if (!edgeInst || !edgeT) return false;
  if (structureDoorState(edgeInst, edgeT).openOrBroken) return false;
  const ref = edgeRef(from.q, from.r, dir);
  const outsideIsA = (edgeInst.outside ?? 'a') === 'a';
  const fromIsOutside = outsideIsA
    ? (from.q === ref.aq && from.r === ref.ar)
    : (from.q === ref.bq && from.r === ref.br);
  const mp = isMounted
    ? (fromIsOutside ? edgeT.mpMountedUp : edgeT.mpMountedDown)
    : (fromIsOutside ? edgeT.mpClimbUp : edgeT.mpClimbDown);
  return typeof mp === 'number' && mp < 0;
}

const intOr = (v: unknown): number | undefined => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return Math.max(0, Math.round(v));
};

/** Sanitize the jsonb structures blob into a MapStructures record. */
export function parseStructures(raw: any): MapStructures {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: MapStructures = {};
  for (const [key, v] of Object.entries(raw)) {
    if (!isEdgeStructureKey(key) && !isHexStructureKey(key)) continue;
    if (!v || typeof v !== 'object') continue;
    const templateId = (v as any).templateId;
    if (typeof templateId !== 'string' || !templateId) continue;
    const inst: StructureInstance = { templateId };
    const hp = intOr((v as any).hp); if (hp !== undefined) inst.hp = hp;
    const doorHp = intOr((v as any).doorHp); if (doorHp !== undefined) inst.doorHp = doorHp;
    const elevation = intOr((v as any).elevation); if (elevation !== undefined) inst.elevation = elevation;
    const outside = (v as any).outside;
    if (outside === 'a' || outside === 'b') inst.outside = outside;
    if ((v as any).open === true) inst.open = true;
    if ((v as any).ladder === true) inst.ladder = true;
    if ((v as any).ladder === false) inst.ladder = false;
    const ladderSide = (v as any).ladderSide;
    if (ladderSide === 'a' || ladderSide === 'b') inst.ladderSide = ladderSide;
    if (Array.isArray((v as any).modifiers)) inst.modifiers = (v as any).modifiers as EffectModifier[];
    const snapshot = (v as any).template;
    if (snapshot && typeof snapshot === 'object' && typeof snapshot.id === 'string' && snapshot.id) {
      inst.template = snapshot as StructureTemplate;
    }
    out[key] = inst;
  }
  return out;
}

/**
 * Merge the template snapshots carried by placed instances into the shared
 * library map. A snapshot wins for its template id, so a map keeps the rules a
 * structure was placed with even if the library row was edited or deleted.
 *
 * Consumers can keep passing a plain `Record<id, StructureTemplate>` - build it
 * with this helper and every existing lookup becomes snapshot-aware.
 */
export function structureTemplatesWithSnapshots(
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): Record<string, StructureTemplate> {
  const out: Record<string, StructureTemplate> = { ...(templates ?? {}) };
  if (!structures) return out;
  for (const inst of Object.values(structures)) {
    if (inst?.template) out[inst.templateId] = inst.template;
  }
  return out;
}

/** The modifier list a placed instance actually uses (override else template). */
export function instanceModifiers(inst: StructureInstance | null | undefined, t: StructureTemplate | null | undefined): EffectModifier[] {
  return inst?.modifiers ?? t?.modifiers ?? [];
}

/** True when an edge structure renders a ladder: the `ladder` decoration flag. The
 *  shared renderer and the re-click flip both key off this. (`ignore_climb` is no
 *  longer a structure concept - a free climb is a `mp_*` of 0.) */
export function edgeShowsLadder(inst: StructureInstance | null | undefined, t: StructureTemplate | null | undefined): boolean {
  return structureHasLadder(t, inst);
}

/** The effective door max of a placed instance: a null template door defaults to
 *  the instance's (or template's) max HP. */
export function instanceDoorMax(inst: StructureInstance, t: StructureTemplate): number {
  return t.doorHp === null ? (inst.maxHp ?? t.maxHp) : t.doorHp;
}

/** Current door pool of a placed instance (null door defaults to maxHp). */
export function instanceDoorState(inst: StructureInstance, t: StructureTemplate): { doorMax: number; doorHp: number; open: boolean; standing: boolean } {
  const doorMax = instanceDoorMax(inst, t);
  const doorHp = inst.doorHp ?? doorMax;
  const open = inst.open === true;
  return { doorMax, doorHp, open, standing: !open && doorHp > 0 };
}

/**
 * Instance-relative door state. Damage reduces BOTH the door pool and the
 * structure HP together, so "no door" is `doorNow >= hpNow` (equal stays equal
 * through equal damage) - comparing to the template max would falsely turn a
 * no-door structure into "has a door" once damaged.
 */
export interface StructureDoorState {
  hpNow: number;
  doorNow: number;
  noDoor: boolean;
  hasDoor: boolean;
  /** Toggleable: a real door with `0 < doorNow < hpNow`. */
  intact: boolean;
  open: boolean;
  /** Open or broken (`doorNow <= 0`): crossable at BASE cost. */
  openOrBroken: boolean;
}

export function structureDoorState(inst: StructureInstance, t: StructureTemplate): StructureDoorState {
  const hpNow = inst.hp ?? t.maxHp;
  const doorNow = inst.doorHp ?? templateDoorMax(t);
  const open = inst.open === true;
  const noDoor = doorNow >= hpNow;
  return {
    hpNow,
    doorNow,
    noDoor,
    hasDoor: !noDoor,
    intact: doorNow > 0 && doorNow < hpNow,
    open,
    openOrBroken: open || doorNow <= 0,
  };
}

/** The hex a structure's DOOR belongs to: hex structure = its hex; edge = the
 *  INSIDE hex (opposite the instance's `outside`). */
export function structureDoorHex(key: string, inst: StructureInstance): { q: number; r: number } | null {
  if (isHexStructureKey(key)) {
    const [q, r] = key.split(',').map(Number);
    return { q, r };
  }
  if (!isEdgeStructureKey(key)) return null;
  const [q, r, dir] = key.split(',').map(Number);
  const ref = edgeRef(q, r, dir);
  const outsideIsA = (inst.outside ?? 'a') === 'a';
  return outsideIsA ? { q: ref.bq, r: ref.br } : { q: ref.aq, r: ref.ar };
}

/**
 * May this viewer toggle the door? Only a structure with an INTACT door, and
 * only the DM or the owner of the unit on the door hex (on that unit's turn,
 * via `canControlUnit`). Dynamic - lost as soon as the unit leaves.
 */
export function canToggleStructureDoor(
  key: string,
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  units: Unit[],
  isGM: boolean,
  canControlUnit: (u: Unit) => boolean,
): boolean {
  const inst = structures?.[key];
  if (!inst) return false;
  const t = templates?.[inst.templateId];
  if (!t) return false;
  if (!structureDoorState(inst, t).intact) return false;
  if (isGM) return true;
  const hex = structureDoorHex(key, inst);
  if (!hex) return false;
  const unit = units.find(u => !u.isDeleted && u.hex.q === hex.q && u.hex.r === hex.r);
  return !!unit && canControlUnit(unit);
}

/**
 * Occupied hexes that may be TRAVERSED (entered, not stopped on) because a hex
 * structure there has a door that is open/broken and the structure still stands.
 */
export function doorPassThroughHexes(
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  occupied: Set<string>,
): Set<string> {
  const out = new Set<string>();
  if (!structures) return out;
  for (const [key, inst] of Object.entries(structures)) {
    if (!isHexStructureKey(key) || !occupied.has(key)) continue;
    const t = templates?.[inst.templateId];
    if (!t) continue;
    const st = structureDoorState(inst, t);
    if (st.hpNow > 0 && st.hasDoor && st.openOrBroken) out.add(key);
  }
  return out;
}

/** AC (melee / ranged) a template's `ac` modifiers grant across its edge. */
function coverAc(mods: EffectModifier[]): { melee: number; ranged: number } {
  let melee = 0;
  let ranged = 0;
  for (const m of mods) {
    if (m.kind !== 'ac') continue;
    const d = modifierAmount(m.dice);
    if (m.mode === 'melee') melee += d;
    else if (m.mode === 'ranged') ranged += d;
    else { melee += d; ranged += d; }
  }
  return { melee, ranged };
}

/** Attack-roll flags a template's `advantage`/`disadvantage`/`grant_*` modifiers
 *  grant, scoped melee/ranged. `advantage`/`disadvantage` affect the inside
 *  unit's OWN attacks across the wall; `grant_*` affect attackers from outside. */
function rollFlagsOf(mods: EffectModifier[]): { melee: WallRollFlags; ranged: WallRollFlags } {
  const none = (): WallRollFlags => ({ advantage: false, disadvantage: false, grantAdvantage: false, grantDisadvantage: false });
  const melee = none();
  const ranged = none();
  for (const m of mods) {
    const apply = (f: WallRollFlags) => {
      if (m.kind === 'advantage') f.advantage = true;
      else if (m.kind === 'disadvantage') f.disadvantage = true;
      else if (m.kind === 'grant_advantage') f.grantAdvantage = true;
      else if (m.kind === 'grant_disadvantage') f.grantDisadvantage = true;
    };
    if (m.mode === 'melee') apply(melee);
    else if (m.mode === 'ranged') apply(ranged);
    else { apply(melee); apply(ranged); }
  }
  return { melee, ranged };
}

function rollFlagsEmpty(f: WallRollFlags): boolean {
  return !f.advantage && !f.disadvantage && !f.grantAdvantage && !f.grantDisadvantage;
}

/** One template side -> a runtime wall face. When the door is open/broken the
 *  crossing cost is WAIVED (falls back to the destination hex's MP). Modifiers
 *  are oriented on the INSIDE only: the inside face carries cover AC + attack-roll
 *  flags for the unit holding it; the outside face carries only the crossing cost. */
function faceFromTemplate(t: StructureTemplate, mods: EffectModifier[], which: 'inside' | 'outside', openOrBroken: boolean): WallFace {
  // A door that is open/broken makes the edge a plain passage: it contributes NO
  // face effects (crossing MP, cover AC, attack-roll flags) - only HP/door pools
  // remain (handled on the Wall, not the face).
  if (openOrBroken) return {};
  // NB: no face `moveCost` - the crossing cost is the structure's CLIMB
  // (`structureStepClimb`), not a flat MP. The face carries only cover + roll flags.
  const f: WallFace = {};
  if (which === 'inside') {
    const ac = coverAc(mods);
    if (ac.melee) f.meleeAc = ac.melee;
    if (ac.ranged) f.rangedAc = ac.ranged;
    const roll = rollFlagsOf(mods);
    if (!rollFlagsEmpty(roll.melee)) f.meleeRoll = roll.melee;
    if (!rollFlagsEmpty(roll.ranged)) f.rangedRoll = roll.ranged;
  }
  return f;
}

/**
 * Derive the runtime `Walls` map from edge structures. `outside` chooses which
 * canonical side is the outside: template `_in` applies crossing into the inside
 * face, `_out` into the outside face. Durability/door come from the instance.
 */
export function structuresToWalls(
  structures: MapStructures,
  templates: Record<string, StructureTemplate>,
): Walls {
  const walls: Walls = {};
  for (const [key, inst] of Object.entries(structures)) {
    if (!isEdgeStructureKey(key)) continue;
    const t = templates[inst.templateId];
    if (!t) continue;
    const [q, r, dir] = key.split(',').map(Number);
    const ref = edgeRef(q, r, dir);
    const mods = instanceModifiers(inst, t);
    const outsideIsA = (inst.outside ?? 'a') === 'a';
    const st = structureDoorState(inst, t);
    // Face A (canonical hex): inside when outsideIsA? No - outsideIsA means the
    // canonical face IS the outside, so its cost is the `_out` ("enter outside").
    const aFace = outsideIsA ? faceFromTemplate(t, mods, 'outside', st.openOrBroken) : faceFromTemplate(t, mods, 'inside', st.openOrBroken);
    const bFace = outsideIsA ? faceFromTemplate(t, mods, 'inside', st.openOrBroken) : faceFromTemplate(t, mods, 'outside', st.openOrBroken);
    const maxHp = inst.maxHp ?? t.maxHp;
    const door = instanceDoorState(inst, t);
    const wall: Wall = { a: aFace, b: bFace, source: 'map', ac: inst.ac ?? t.ac };
    if (maxHp > 0) {
      wall.maxHp = maxHp;
      wall.hp = inst.hp ?? maxHp;
      wall.dt = t.dt;
    }
    if (door.doorMax > 0) {
      wall.doorHp = door.doorHp;
      wall.doorMax = door.doorMax;
      if (door.open) wall.open = true;
    }
    walls[ref.key] = wall;
  }
  return walls;
}

/** Count edge/hex structures (for the editor summary). */
export function structureCounts(s: MapStructures): { edges: number; hexes: number } {
  let edges = 0;
  let hexes = 0;
  for (const key of Object.keys(s)) {
    if (isEdgeStructureKey(key)) edges++;
    else if (isHexStructureKey(key)) hexes++;
  }
  return { edges, hexes };
}

/** True when a structure's modifiers gate entry for a unit of this org level
 *  (`max_org_level_allowed`: only formations with org level <= value may enter). */
export function structureBlocksOrg(t: StructureTemplate | null | undefined, orgLevel: number, inst?: StructureInstance | null): boolean {
  return instanceModifiers(inst, t).some(m => m.kind === 'max_org_level_allowed' && orgLevel > modifierAmount(m.dice));
}

/** True when a ground zone on (q,r) gates entry for this org level. */
export function zoneBlocksOrg(zones: GroundEffect[] | null | undefined, q: number, r: number, orgLevel: number): boolean {
  if (!zones) return false;
  return zones.some(z => z.q === q && z.r === r && z.kind === 'max_org_level_allowed' && orgLevel > modifierAmount(z.dice));
}

/** One `max_org_level_allowed` gate governing entry into a hex, with its verdict for a
 *  mover of a given organization level (`passes` = orgLevel <= max). */
export interface OrgGateCheck {
  source: 'zone' | 'hex structure' | 'edge structure';
  name: string;
  max: number;
  passes: boolean;
}

/**
 * Enumerate every `max_org_level_allowed` gate that governs entering `toHex` from
 * `fromHex`, mirroring `makeBlockedEdge`: an edge structure on the crossed edge
 * (only when the two hexes are adjacent), a hex structure on the destination
 * hex, and any ground zone there. Empty when nothing gates the entry. Used to
 * explain a move that was rejected as unreachable.
 */
export function orgGatesForEntry(
  fromHex: { q: number; r: number },
  toHex: { q: number; r: number },
  orgLevel: number,
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  zones: GroundEffect[] | null | undefined,
): OrgGateCheck[] {
  const out: OrgGateCheck[] = [];
  const push = (source: OrgGateCheck['source'], name: string, dice: string | undefined) => {
    const max = modifierAmount(dice);
    out.push({ source, name, max, passes: orgLevel <= max });
  };
  const dir = directionBetween(fromHex, toHex);
  if (dir >= 0 && structures) {
    const ref = edgeRef(fromHex.q, fromHex.r, dir);
    const edgeInst = structures[ref.key];
    if (edgeInst) {
      const t = templates?.[edgeInst.templateId];
      // An open/broken door makes the edge a plain passage - its org gate is bypassed.
      const doorOpen = !!(t && structureDoorState(edgeInst, t).openOrBroken);
      if (!doorOpen) for (const m of instanceModifiers(edgeInst, t)) if (m.kind === 'max_org_level_allowed') push('edge structure', t?.name ?? edgeInst.templateId, m.dice);
    }
  }
  const hexInst = structures?.[`${toHex.q},${toHex.r}`];
  if (hexInst) {
    const t = templates?.[hexInst.templateId];
    for (const m of instanceModifiers(hexInst, t)) if (m.kind === 'max_org_level_allowed') push('hex structure', t?.name ?? hexInst.templateId, m.dice);
  }
  if (zones) {
    for (const z of zones) if (z.q === toHex.q && z.r === toHex.r && z.kind === 'max_org_level_allowed') push('zone', z.name, z.dice);
  }
  return out;
}

/**
 * Explain a move that failed because of an `max_org_level_allowed` gate. Returns null
 * when no gate blocks (the caller falls back to the generic unreachable message).
 * `plain` is the normal-mode line naming the first blocking gate; `verbose` is
 * the per-test breakdown (lines are `X`/`OK`-prefixed so the messages panel can
 * tint the failing ones).
 */
export function describeOrgGateBlock(
  unitName: string,
  formation: string,
  orgLevel: number,
  toHex: { q: number; r: number },
  verb: string,
  gates: OrgGateCheck[],
): { plain: string; verbose: string } | null {
  const blocked = gates.filter(g => !g.passes);
  if (blocked.length === 0) return null;
  const first = blocked[0];
  const label = first.name || first.source;
  const plain = `${unitName} cannot ${verb} (${toHex.q}, ${toHex.r}) - ${formation} (org level ${orgLevel}) exceeds the ${label} gate (org <= ${first.max})`;
  const verbose = [
    `${unitName} (${formation}, org level ${orgLevel}) - ${verb} (${toHex.q}, ${toHex.r}) blocked by organization gate:`,
    ...gates.map(g => {
      const tag = g.source + (g.name ? ` "${g.name}"` : '');
      return `${g.passes ? 'OK' : 'X'} ${tag}: org <= ${g.max}${g.passes ? '' : ` (level ${orgLevel} exceeds)`}`;
    }),
  ].join('\n');
  return { plain, verbose };
}

/**
 * The formation to break to when entering `toHex` from `fromHex`, or null when
 * no `max_org_level_allowed` gate is exceeded. The strictest cap across every
 * governing gate (edge structure on the crossed edge, hex structure on the
 * destination, and any ground zone there) wins; the unit breaks to the highest
 * formation at or below that cap.
 */
export function entryBreakFormation(
  fromHex: { q: number; r: number },
  toHex: { q: number; r: number },
  currentFormation: string,
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  zones: GroundEffect[] | null | undefined,
): string | null {
  const orgLevel = getOrganizationLevel(currentFormation);
  const gates = orgGatesForEntry(fromHex, toHex, orgLevel, structures, templates, zones);
  if (gates.length === 0) return null;
  const minMax = Math.min(...gates.map(g => g.max));
  if (orgLevel <= minMax) return null;
  return formationAtOrBelow(currentFormation, minMax);
}

/**
 * The persistent org cap a unit must respect while STANDING on `hex`: the
 * strictest `max_org_level_allowed` across the hex structure there and any
 * ground zone there (edge structures are a one-time crossing gate, not a
 * standing cap). Returns Infinity when nothing caps the hex.
 */
export function standingMaxOrg(
  hex: { q: number; r: number },
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  zones: GroundEffect[] | null | undefined,
): number {
  let cap = Infinity;
  const hexInst = structures?.[`${hex.q},${hex.r}`];
  if (hexInst) {
    const t = templates?.[hexInst.templateId];
    for (const m of instanceModifiers(hexInst, t)) {
      if (m.kind === 'max_org_level_allowed') cap = Math.min(cap, modifierAmount(m.dice));
    }
  }
  if (zones) {
    for (const z of zones) {
      if (z.q === hex.q && z.r === hex.r && z.kind === 'max_org_level_allowed') {
        cap = Math.min(cap, modifierAmount(z.dice));
      }
    }
  }
  return cap;
}

/** The hex structure instance at a hex (keyed "q,r"), if any. */
export function hexStructureAt(
  structures: MapStructures | null | undefined,
  hex: { q: number; r: number },
): StructureInstance | null {
  return structures?.[`${hex.q},${hex.r}`] ?? null;
}

/**
 * Attack-roll flags a unit standing on a hex structure gains from its effect
 * modifiers (tower auras). `advantage`/`disadvantage` affect the occupant's own
 * attacks; `grant_advantage`/`grant_disadvantage` affect attackers targeting it.
 */
export interface StructureAuraFlags {
  advantage: boolean;
  disadvantage: boolean;
  grantAdvantage: boolean;
  grantDisadvantage: boolean;
}

export function structureAuraFlags(
  hex: { q: number; r: number },
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): StructureAuraFlags {
  const flags: StructureAuraFlags = { advantage: false, disadvantage: false, grantAdvantage: false, grantDisadvantage: false };
  const inst = hexStructureAt(structures, hex);
  const t = inst ? templates?.[inst.templateId] : undefined;
  for (const m of instanceModifiers(inst, t)) {
    if (m.kind === 'advantage') flags.advantage = true;
    else if (m.kind === 'disadvantage') flags.disadvantage = true;
    else if (m.kind === 'grant_advantage') flags.grantAdvantage = true;
    else if (m.kind === 'grant_disadvantage') flags.grantDisadvantage = true;
  }
  return flags;
}

/** True when any aura flag is set. */
export function hasAuraFlags(f: StructureAuraFlags): boolean {
  return f.advantage || f.disadvantage || f.grantAdvantage || f.grantDisadvantage;
}

/**
 * Expand every HEX structure's modifiers into PERMANENT ground zones so the one
 * ground-effect runtime engine applies them (membership auras, `range`, `ac`,
 * `block_attacks`, `max_org_level_allowed`, entry/dot). Edge structures have no hex-zone
 * equivalent (their effects are per-crossing) and stay on the edge path.
 */
export function structureZones(
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): import('@/types/gameProtocol').GroundEffect[] {
  const out: import('@/types/gameProtocol').GroundEffect[] = [];
  if (!structures) return out;
  for (const [key, inst] of Object.entries(structures)) {
    if (!isHexStructureKey(key)) continue;
    const t = templates?.[inst.templateId];
    if (!t) continue;
    const [q, r] = key.split(',').map(Number);
    instanceModifiers(inst, t).forEach((m, i) => {
      out.push({
        key: `struct-${key}-${i}`,
        q,
        r,
        name: t.name,
        color: t.color,
        ...(t.imageUrl ? { imageUrl: t.imageUrl } : {}),
        kind: m.kind as import('@/types/gameProtocol').GroundEffect['kind'],
        ...(m.dice ? { dice: m.dice } : {}),
        ...(m.healing ? { healing: true } : {}),
        ...(m.savingThrow ? { savingThrow: m.savingThrow } : {}),
        ...(m.saveDC !== undefined ? { saveDC: m.saveDC } : {}),
        ...(m.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: m.onSaveHalfOrNeg } : {}),
        ...(m.mode ? { mode: m.mode } : {}),
        ...(m.direction ? { direction: m.direction } : {}),
        permanent: true,
        duration: 0,
        turnsLeft: 0,
        casterUnitId: null,
        casterTeam: null,
        casterPlayerId: null,
      });
    });
  }
  return out;
}

/** Open/closed state of a hex structure (edge structures are never "open"). */
export function structureIsOpen(inst: StructureInstance | null | undefined): boolean {
  return inst?.open === true;
}

/**
 * True only when a hex structure HARD-BLOCKS entry (negative MP for the mover's
 * locomotion). Doors never gate hex entry: "If a unit can pay the structure's MP
 * and the hex is not occupied, it may enter - a closed door (0 < door_hp < max_hp)
 * is NOT a gate for hex structures; passage is governed by the structure MP, not
 * the base hex MP." Edge structures keep the door gate (see `isBlockedEdge`).
 */
export function structureHexBlocked(
  hex: { q: number; r: number },
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
  isMounted: boolean,
): boolean {
  const inst = hexStructureAt(structures, hex);
  const t = inst ? templates?.[inst.templateId] : undefined;
  if (!inst || !t) return false;
  const cost = isMounted ? t.mpMountedUp : t.mpClimbUp;
  return cost !== null && cost !== undefined && cost < 0;
}

/** Weapon-range bonus (hexes) a unit standing on this hex gains from a structure. */
export function structureRangeBonus(
  hex: { q: number; r: number },
  structures: MapStructures | null | undefined,
  templates: Record<string, StructureTemplate> | null | undefined,
): number {
  const inst = hexStructureAt(structures, hex);
  const t = inst ? templates?.[inst.templateId] : undefined;
  let sum = 0;
  for (const m of instanceModifiers(inst, t)) if (m.kind === 'range') sum += modifierAmount(m.dice);
  return sum;
}
