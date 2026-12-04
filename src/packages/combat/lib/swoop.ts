// src/packages/combat/lib/swoop.ts
// Pure "swoop drop" validation shared by the map UI and the AI planner.
import { Unit, Hex, AllianceGroup, Formation } from '@/types/gameProtocol';
import { getSetting } from '@/packages/infra';
import {
  computeChargeReachable,
  flyMax,
  isAirborne,
  isLooseUnit,
  isMoveAffordable,
  isHeroMoveAffordable,
  meleeElevationFor,
  moveBudgetUnit,
  MapStructures,
  structureSurfaceAt,
} from '@/packages/movement';
import { facingToward, isHostile } from '@/packages/primitives';
import { StructureTemplate } from '@/types/structure';
import { isSwooping } from './chargeStance';

export interface SwoopDropPlan {
  landHex: Hex;
  elevation: number;
  cost: number;
  maxMP: number;
  overBudget: boolean;
}

export interface SwoopContext {
  units: Unit[];
  alliances: Record<string, AllianceGroup>;
  formations: Record<string, Formation>;
  structures?: MapStructures;
  structureTemplates?: Record<string, StructureTemplate>;
  archerReactionEnabled?: boolean;
}

/** The swoop plan for this pair, or null when it does not apply. */
export function buildSwoopDropPlan(attacker: Unit, target: Unit, ctx: SwoopContext): SwoopDropPlan | null {
  if (!isSwooping(attacker, structureSurfaceAt(attacker.hex, ctx.structures, ctx.structureTemplates))) return null;
  if (isAirborne(target.elevation, structureSurfaceAt(target.hex, ctx.structures, ctx.structureTemplates))) return null;
  if (target.isDeleted || target.id === attacker.id) return null;

  const maxMP = flyMax(attacker);
  const budgetUnit = moveBudgetUnit(attacker, 'fly');
  const loose = isLooseUnit(attacker, ctx.formations[attacker.currentFormation]);
  const facing = loose ? facingToward(attacker.hex, target.hex) : attacker.facing;
  // An airborne swoop is a dive: ground occupancy, walls, terrain and ZoC do not
  // stop it. Only the flyer's own front wedge, fly pool and full-charge distance
  // constrain the landing.
  const reach = computeChargeReachable(
    { hex: attacker.hex, facing },
    new Set(),
    maxMP,
  );
  const cost = reach.get(`${target.hex.q},${target.hex.r}`);
  if (cost == null) return null;
  if ((attacker.chargeDistance ?? 0) + cost < getSetting('charge_full_distance', 2)) return null;
  const affordable = attacker.isHero
    ? isHeroMoveAffordable(budgetUnit, cost, maxMP)
    : isMoveAffordable(budgetUnit, cost, maxMP);
  return {
    landHex: { ...target.hex },
    elevation: meleeElevationFor(attacker.elevation ?? 0, target.elevation ?? 0),
    cost,
    maxMP,
    overBudget: !affordable,
  };
}

/** Outcome of a swoop drop for the UI's targeting mode. */
export type SwoopDropVerdict = { ok: true } | { ok: false; message: string };

/**
 * Why a swoop drop is (not) allowed. Shared by every UI path so a refused drop
 * always produces the SAME message in the Messages log, without ending the
 * swoop. `target` is the unit on the dropped hex, or null for an empty hex.
 */
export function swoopDropVerdict(attacker: Unit, target: Unit | null, ctx: SwoopContext): SwoopDropVerdict {
  const mustTarget = `${attacker.unitName} must swoop onto an enemy land unit - drop it on a target, or press Esc to end the swoop.`;
  if (!isSwooping(attacker, structureSurfaceAt(attacker.hex, ctx.structures, ctx.structureTemplates))) {
    return { ok: false, message: `${attacker.unitName} is not swooping.` };
  }
  if (!target) return { ok: false, message: mustTarget };
  if (target.id === attacker.id || target.isDeleted) return { ok: false, message: mustTarget };
  if (!isHostile(target.team, attacker.team, ctx.alliances)) {
    return { ok: false, message: `${attacker.unitName} can only swoop an enemy - not ${target.unitName}.` };
  }
  const targetSurface = structureSurfaceAt(target.hex, ctx.structures, ctx.structureTemplates);
  if (isAirborne(target.elevation, targetSurface)) {
    return { ok: false, message: `${target.unitName} is airborne - a swoop can only land on a land target.` };
  }
  if (!buildSwoopDropPlan(attacker, target, ctx)) {
    return { ok: false, message: `${attacker.unitName} cannot swoop ${target.unitName} from here - the landing is outside the charge route or the charge has not travelled far enough.` };
  }
  return { ok: true };
}
