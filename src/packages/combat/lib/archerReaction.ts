// src/packages/combat/lib/archerReaction.ts
import { Unit, AllianceGroup, Formation } from '@/types/gameProtocol';
import { Weapon, parseWeapons } from '@/packages/units';
import { isUnitRouted } from '@/packages/morale';
import { isHostile } from '@/packages/primitives';
import { isProtectedHero } from '@/packages/units';
import { protectedHeroHost, inHostRearCone } from '@/packages/combat/lib/protectedHero';
import { canRangedTarget, formationAllowsRangedWeapons } from '@/packages/movement';
import { arcOfTarget } from '@/packages/primitives';
import { computeMovePool, computeHeroMovePool } from '@/packages/movement';
import { hexDistance } from '@/types/gameProtocol';
import { rangedEffectiveDistance } from './verticalReach';

/** A weapon that can shoot beyond adjacency (bow, thrown, magic). */
export function isRangedCapableWeapon(w: Pick<Weapon, 'range' | 'maxRange'> | null | undefined): boolean {
  if (!w) return false;
  const range = w.range ?? 1;
  const maxRange = w.maxRange ?? range;
  return maxRange > 1 || range > 1;
}

/**
 * Can `archer` react at `mover` with `weapon`? Requires a ranged-capable weapon
 * whose **range** (not maxRange - a reaction is a snap shot, no long-range
 * band) covers the mover, and the mover inside the archer's ranged arc.
 */
export function canReactWithWeapon(
  archer: Pick<Unit, 'hex' | 'facing' | 'currentFormation'> & { elevation?: number },
  mover: Pick<Unit, 'hex'> & { elevation?: number },
  weapon: Pick<Weapon, 'range' | 'maxRange'> | null | undefined,
  rangeBonus = 0,
  form?: Formation | null,
): boolean {
  if (!weapon || !isRangedCapableWeapon(weapon)) return false;
  if (!formationAllowsRangedWeapons(form ?? archer.currentFormation)) return false;
  const effectiveDist = rangedEffectiveDistance(
    hexDistance(archer.hex, mover.hex),
    archer.elevation ?? 0,
    mover.elevation ?? 0,
  );
  if (effectiveDist > (weapon.range ?? 1) + rangeBonus) return false;
  return canRangedTarget(form, arcOfTarget(archer.hex, archer.facing, mover.hex));
}

/**
 * Movement available to a reaction reposition: one FULL action's pool (not the
 * old half move) - the leftover MP on hand, or a full pool when MP is exhausted
 * and an action remains. Heroes use the prorated hero pool. Mirrors the reach of
 * a normal single drag (`computeMovePool` / `computeHeroMovePool`).
 */
export function reactionMovePool(
  unit: Pick<Unit, 'isHero' | 'movementPointsAvailable' | 'actionsAvailable'>,
  maxMP: number,
): number {
  return unit.isHero ? computeHeroMovePool(unit, maxMP) : computeMovePool(unit, maxMP);
}

/**
 * The weapon index a unit would use for an archery reaction at `mover`, or -1.
 * A deployed war machine can NEVER react (not even with another ranged weapon),
 * and war-machine weapons are never reaction weapons. Units that are not
 * deployed prefer their active weapon if it qualifies, else the first qualifying
 * non-war-machine weapon.
 */
export function eligibleReactionWeaponIndex(
  unit: Pick<Unit, 'weaponString' | 'activeWeaponIndex' | 'hex' | 'facing' | 'currentFormation' | 'deployedWarMachine'>,
  mover: Pick<Unit, 'hex'>,
  rangeBonus = 0,
  form?: Formation | null,
): number {
  if (unit.deployedWarMachine) return -1;
  const weapons = parseWeapons(unit.weaponString || '');
  const active = unit.activeWeaponIndex ?? 0;
  const usable = (w: Weapon | undefined) =>
    !!w && !w.warMachine && canReactWithWeapon(unit, mover, w, rangeBonus, form);
  if (usable(weapons[active])) return active;
  return weapons.findIndex(w => usable(w));
}

/**
 * Archers that may react to `mover` finishing a move: hostile alliance, has an
 * action, holds a ranged-capable non-war-machine weapon, hasn't used its
 * reaction this turn, and stands within that weapon's `range` (not maxRange) of
 * the mover. A deployed war machine can never react. Formed archers may only
 * react into their front arc (`formationsMap`; absent means all-round). A hero
 * attached BEHIND a unit (Protected) has no forward line of sight - it may only
 * react into its HOST's rear cone. Hidden / deleted / routed units are never
 * eligible on either side.
 */
export function findEligibleReactionArchers(
  mover: Unit,
  units: Unit[],
  alliances: Record<string, AllianceGroup>,
  formationsMap?: Record<string, Formation>,
  /** Optional per-archer weapon-range bonus (e.g. a watch tower). */
  rangeBonus?: (unit: Unit) => number,
): Unit[] {
  if (mover.hidden) return []; // a hidden mover is concealed - archers never react to it
  return units.filter(o => {
    if (o.id === mover.id || o.isDeleted || o.hidden || isUnitRouted(o)) return false;
    if ((o.currentUnitHp ?? 0) <= 0) return false; // corpses never react
    if (!isHostile(o.team, mover.team, alliances)) return false;
    if ((o.actionsAvailable ?? 0) < 1 || o.archerReactionUsed) return false;
    const wi = eligibleReactionWeaponIndex(o, mover, rangeBonus?.(o) ?? 0, formationsMap?.[o.currentFormation] ?? null);
    if (wi < 0) return false;
    // A protected (back-attached) hero may only fire into its host's rear cone.
    if (isProtectedHero(o)) {
      const host = protectedHeroHost(o, units);
      if (!host || !inHostRearCone(host, mover.hex, true)) return false;
    }
    return true;
  });
}
