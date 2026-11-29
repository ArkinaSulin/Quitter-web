// src/packages/combat/lib/chargeStance.ts
// Which "declare a charge" command (if any) the context menu should offer for a
// unit. A ground charge and a swoop share the same machinery - both simply set
// `isCharging`, then the charge-move / CHARGE tick / free-attack path runs - so
// they share eligibility here and the same `charge` handler in the engine. The
// only differences are the state (grounded vs airborne) and the label.
import { Unit, Formation } from '@/types/gameProtocol';
import { canFly, isAirborne } from '@/packages/movement';
import { canFormationCharge } from '@/packages/movement';
import { isUnitRouted } from '@/packages/morale';

export type ChargeStance = 'charge' | 'swoop';

/**
 * An already-declared SWOOP: a fly-capable unit charging while actually airborne
 * (pass its own hex surface - `structureSurfaceAt`). The post-declaration half of
 * the charge/swoop rule; `chargeStanceFor` is the pre-declaration half, so both
 * live here.
 */
export function isSwooping(unit: Pick<Unit, 'flySpeed' | 'elevation' | 'isCharging'>, surface = 0): boolean {
  return canFly(unit) && !!unit.isCharging && isAirborne(unit.elevation, surface);
}

export interface ChargeStanceInput {
  unit: Pick<Unit, 'isHero' | 'canCharge' | 'currentFormation' | 'isCharging' | 'actionsAvailable' | 'flySpeed' | 'flySpeedAvailable' | 'elevation'>;
  /** True when the unit stands above its hex surface (`elevation > surfaceAt(hex)`). */
  airborne: boolean;
  form?: Formation | null;
  /** Scenario "Charge and Swoop" toggle. */
  chargeEnabled?: boolean;
}

/**
 * The charge command this unit may declare right now:
 *  - airborne + fly-capable -> `'swoop'` (flying charge);
 *  - grounded, non-hero, charge-capable formation -> `'charge'`;
 *  - otherwise -> `null`.
 *
 * A hanging climber is airborne but can't fly, so it gets nothing (it can't
 * charge along the ground mid-climb).
 */
export function chargeStanceFor({ unit, airborne, form, chargeEnabled = true }: ChargeStanceInput): ChargeStance | null {
  if (!chargeEnabled) return null;
  // Entering the charging state consumes one action and converts it into a full
  // movement pool (see `useGameEngine.charge`). The action is therefore used by
  // the charge move + free attack, not lost. A charge may be declared on the
  // first OR a later action as long as at least one action remains. The
  // target-specific move validation enforces the full-charge distance and
  // affordability; a charge move cannot enter a hex costing > 1 MP, so it can
  // never cost > 2 MP.
  if (unit.isCharging || isUnitRouted(unit) || (unit.actionsAvailable ?? 0) < 1) return null;
  // A hanging climber is airborne but can't fly, so it gets nothing (it can't
  // charge along the ground mid-climb).
  if (airborne) return canFly(unit) ? 'swoop' : null;
  // A hero has no formation arc, so its ground charge is gated on the unit's
  // `canCharge` alone (its corridor is a single wedge aimed at the target; see
  // `movement/moveCost.computeChargeReachable` + `primitives/hexGeometry.facingToward`).
  // Formed units additionally need `canFormationCharge`.
  if (unit.isHero) return unit.canCharge ? 'charge' : null;
  if (!unit.canCharge || !canFormationCharge(form)) return null;
  return 'charge';
}
