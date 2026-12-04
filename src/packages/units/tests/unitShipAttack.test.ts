import { describe, expect, it } from 'vitest';
import { classifyUnitShipAttack, unitAreaCrewTargets, unitShipAttackWeapon, shipAttackWeaponIndices, shipAttackClassLabel, unitShipAttackCount } from '@/packages/units';
import type { Weapon } from '@/packages/units';

const weapon = (over: Partial<Weapon>): Weapon => ({
  name: 'w',
  attackBonus: 0,
  damageDice: '1d6',
  isHealing: false,
  range: 1,
  maxRange: 1,
  magicDimension: 0,
  shape: 'circle',
  reach: false,
  noRetaliation: false,
  freeAction: false,
  isTwoHanded: false,
  numberOfAttacks: 1,
  onSaveHalfOrNeg: true,
  savingThrow: 'Dex',
  saveDC: 10,
  ...over,
});

describe('unit ship attack classification', () => {
  it('personal weapons cannot damage ships', () => {
    expect(classifyUnitShipAttack({ sizeCategory: 100 }, weapon({}))).toBe('personal');
  });

  it('war machines are warmachine class, area magic is AoE, flagged magic is single-target', () => {
    expect(classifyUnitShipAttack({ sizeCategory: 100 }, weapon({ warMachine: true }))).toBe('warmachine');
    expect(classifyUnitShipAttack({ sizeCategory: 100 }, weapon({ attackClass: 'warmachine' }))).toBe('warmachine');
    expect(classifyUnitShipAttack({ sizeCategory: 100 }, weapon({ magicDimension: 20 }))).toBe('magic-aoe');
    expect(classifyUnitShipAttack({ sizeCategory: 100 }, weapon({ attackClass: 'magic' }))).toBe('magic-single');
  });

  it('Huge and larger units use the ship-weapon pipeline regardless of weapon', () => {
    expect(classifyUnitShipAttack({ sizeCategory: 300 }, weapon({}))).toBe('huge');
    expect(classifyUnitShipAttack({ sizeCategory: 400 }, weapon({ magicDimension: 20 }))).toBe('huge');
  });

  it('picks the longest-range weapon that reaches the target', () => {
    const melee = weapon({ name: 'claw', maxRange: 1 });
    const bow = weapon({ name: 'bow', maxRange: 6 });
    const far = weapon({ name: 'far', maxRange: 10 });
    expect(unitShipAttackWeapon([melee, bow, far], 3)?.name).toBe('far');
    expect(unitShipAttackWeapon([melee, bow], 5)?.name).toBe('bow');
    expect(unitShipAttackWeapon([melee], 2)).toBeNull();
  });
});

describe('ship attack weapon indices', () => {
  const dagger = weapon({ name: 'Dagger', maxRange: 1, attackClass: 'personal' });
  const trebuchet = weapon({ name: 'Trebuchet', maxRange: 8, minRange: 2, warMachine: true });

  it('lists every offensive weapon in range (min/max range respected)', () => {
    // Only the Trebuchet reaches 5 hexes; the Dagger is left out.
    expect(shipAttackWeaponIndices({}, [dagger, trebuchet], 5)).toEqual([1]);
    // Adjacent: the Dagger reaches, the Trebuchet is below its minimum range.
    expect(shipAttackWeaponIndices({}, [dagger, trebuchet], 1)).toEqual([0]);
    // Same hex (hero directly under the ship) counts as adjacent.
    expect(shipAttackWeaponIndices({}, [dagger, trebuchet], 0)).toEqual([0]);
  });

  it('excludes healing weapons and reports when nothing reaches', () => {
    const heal = weapon({ name: 'Heal', isHealing: true, range: 1, maxRange: 1 });
    expect(shipAttackWeaponIndices({}, [heal, trebuchet], 5)).toEqual([1]);
    expect(shipAttackWeaponIndices({}, [dagger], 5)).toEqual([]);
  });

  it('a deployed war machine offers only its War Machine weapon', () => {
    const bow = weapon({ name: 'Bow', maxRange: 10 });
    expect(shipAttackWeaponIndices({ deployedWarMachine: true }, [bow, dagger, trebuchet], 5)).toEqual([2]);
    expect(shipAttackWeaponIndices({ deployedWarMachine: true }, [bow, dagger], 5)).toEqual([]);
  });
});

describe('unit ship attack count', () => {
  it('every damaging class uses the authored attack count', () => {
    expect(unitShipAttackCount('magic-single', 4)).toBe(4);
    expect(unitShipAttackCount('magic-aoe', 4)).toBe(4);
    expect(unitShipAttackCount('warmachine', 3)).toBe(3);
    expect(unitShipAttackCount('huge', 2)).toBe(2);
  });

  it('defaults to one attack and never returns less', () => {
    expect(unitShipAttackCount('magic-single', undefined)).toBe(1);
    expect(unitShipAttackCount('magic-single', 0)).toBe(1);
    expect(unitShipAttackCount('magic-single', -2)).toBe(1);
    expect(unitShipAttackCount('personal', 4)).toBe(1);
  });
});

describe('ship attack class labels', () => {
  it('uses full names', () => {
    expect(shipAttackClassLabel('personal')).toBe('Personal');
    expect(shipAttackClassLabel('magic-single')).toBe('Magic');
    expect(shipAttackClassLabel('magic-aoe')).toBe('Magic (area)');
    expect(shipAttackClassLabel('warmachine')).toBe('War Machine');
    expect(shipAttackClassLabel('huge')).toBe('Huge');
  });
});

describe('unit area crew targets', () => {
  it('derives 0 / 1 / 2 / 3 from the AoE dimension', () => {
    expect(unitAreaCrewTargets(0)).toBe(0);
    expect(unitAreaCrewTargets(5)).toBe(1);
    expect(unitAreaCrewTargets(6)).toBe(2);
    expect(unitAreaCrewTargets(19)).toBe(2);
    expect(unitAreaCrewTargets(20)).toBe(3);
    expect(unitAreaCrewTargets(60)).toBe(3);
  });
});
