// src/packages/units/lib/unitShipAttack.ts
// Classification for unit attacks against Spelljammer ships. Personal weapons
// cannot damage a ship; magic, siege engines and Huge+ units follow the
// ship-damage rules (docs/dev/21, docs/dev/outstanding.md).
import { unitWeaponType, weaponIndicesReaching, type AreaShape, type Weapon } from './weaponParser';

export type UnitShipAttackClass = 'personal' | 'magic-single' | 'magic-aoe' | 'warmachine' | 'huge';

/** Huge and larger units attack ships like ship weapons. */
export const HUGE_SHIP_ATTACK_SIZE = 300;

/**
 * Crew targets for a MAGIC weapon, derived from its shape and AoE dimension so
 * new spells need no per-spell authoring. War machines author `max_targets`
 * instead (one shared field for land and ship engines), and Huge+ units keep a
 * fixed one.
 *
 * - line: always 1 (long, but only 5 ft wide)
 * - circle (dimension = radius): <= 5 ft = 1, <= 10 ft = 3, > 10 ft = 5
 * - cube / cone (dimension = side): <= 10 ft = 1, <= 20 ft = 3, > 20 ft = 5
 * - dimension 0 (single target): 0 (ship HP/components only)
 */
export function unitAreaCrewTargets(magicDimension: number, shape: AreaShape = 'circle'): number {
  const dimension = Math.max(0, Number(magicDimension) || 0);
  if (dimension <= 0) return 0;
  if (shape === 'line') return 1;
  if (shape === 'circle') {
    if (dimension <= 5) return 1;
    if (dimension <= 10) return 3;
    return 5;
  }
  // cube / cone: roughly comparable covered area at the same dimension.
  if (dimension <= 10) return 1;
  if (dimension <= 20) return 3;
  return 5;
}

export function classifyUnitShipAttack(
  unit: { sizeCategory?: number | null },
  weapon: Pick<Weapon, 'warMachine' | 'magicDimension' | 'isHealing' | 'attackClass'>,
): UnitShipAttackClass {
  if (Number(unit.sizeCategory ?? 0) >= HUGE_SHIP_ATTACK_SIZE) return 'huge';
  switch (unitWeaponType(weapon)) {
    case 'personal': return 'personal';
    case 'warmachine': return 'warmachine';
    case 'magic': return (weapon.magicDimension ?? 0) > 0 ? 'magic-aoe' : 'magic-single';
  }
}

/** The best (longest-range) equipped weapon that can reach a target distance. */
export function unitShipAttackWeapon(
  weapons: Weapon[],
  distance: number,
): Weapon | null {
  let best: Weapon | null = null;
  for (const weapon of weapons) {
    const min = Math.max(0, weapon.minRange ?? 0);
    if (distance < min || distance > weapon.maxRange) continue;
    if (!best || weapon.maxRange > best.maxRange) best = weapon;
  }
  return best;
}

/**
 * Offensive weapon indices that can hit a ship `distance` hexes away, in arsenal
 * order. Reuses `weaponIndicesReaching`, so minimum range, maximum range and
 * healing-weapon exclusion are the ordinary weapon rules. The distance is
 * clamped to at least 1 because a unit sharing the ship's hex (beside/under it)
 * counts as adjacent: melee and personal weapons (range 1) are eligible there.
 * A deployed war machine offers ONLY its War Machine weapon (crew-served by the
 * whole unit).
 */
export function shipAttackWeaponIndices(
  unit: { deployedWarMachine?: boolean | null },
  weapons: Weapon[],
  distance: number,
): number[] {
  const reachable = weaponIndicesReaching(weapons, -1, Math.max(1, distance));
  if (unit.deployedWarMachine) {
    // A deployed war machine offers ONLY its War Machine weapon.
    return reachable.filter(i => {
      const w = weapons[i];
      return !!w && (w.attackClass === 'warmachine' || !!w.warMachine);
    });
  }
  // Unit form cannot use a war-machine weapon (only non-war-machine weapons).
  return reachable.filter(i => {
    const w = weapons[i];
    return !!w && !w.warMachine;
  });
}

/**
 * How many independent shots a unit weapon fires at a ship. Every damaging class
 * uses the authored `numberOfAttacks` (magic bolts, war-machine volleys, Huge
 * units); Personal weapons never resolve and default to one.
 */
export function unitShipAttackCount(
  cls: UnitShipAttackClass,
  numberOfAttacks?: number | null,
): number {
  if (cls === 'personal') return 1;
  return Math.max(1, Math.floor(Number(numberOfAttacks ?? 1) || 1));
}

/** Full display name for a unit-vs-ship attack class (see `classifyUnitShipAttack`). */
export function shipAttackClassLabel(cls: UnitShipAttackClass): string {
  switch (cls) {
    case 'personal': return 'Personal';
    case 'magic-single': return 'Magic';
    case 'magic-aoe': return 'Magic (area)';
    case 'warmachine': return 'War Machine';
    case 'huge': return 'Huge';
  }
}
