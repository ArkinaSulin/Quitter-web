import { describe, it, expect } from 'vitest';
import { parseWeapons, stringifyWeapons, formatWeaponDisplay, isAreaWeapon, isOffensiveWeapon, validateTargetAlliance, weaponIndicesReaching, damageDiceCount, withDamageDiceCount, isWarMachineUnit, warMachineTurnActionCost, canUnitUseWeapon, warMachineDeployBlocker, unitWeaponType, weaponTypePrefix, Weapon } from '@/packages/units/lib/weaponParser';

describe('damageDiceCount / withDamageDiceCount', () => {
  it('reads the leading die count (default 1)', () => {
    expect(damageDiceCount('1d8')).toBe(1);
    expect(damageDiceCount('3d6+2')).toBe(3);
    expect(damageDiceCount('d6')).toBe(1);
    expect(damageDiceCount('1d4+2d6+5')).toBe(1);
    expect(damageDiceCount('')).toBe(1);
  });

  it('replaces ONLY the leading count, preserving every trailing segment', () => {
    expect(withDamageDiceCount('1d6', 3)).toBe('3d6');
    expect(withDamageDiceCount('1d6+2', 4)).toBe('4d6+2');
    expect(withDamageDiceCount('d6+2', 2)).toBe('2d6+2');
    expect(withDamageDiceCount('1d4+2d6+5', 3)).toBe('3d4+2d6+5');
    expect(withDamageDiceCount('2d8', 0)).toBe('1d8'); // clamped to min 1
  });
});

describe('parseWeapons', () => {
  it('parses a single weapon from CSV string', () => {
    const result = parseWeapons('Spear,3,1d6+1,false,1,0,0,false,false,false,false,1,true,Dex,circle');

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      name: 'Spear',
      attackBonus: 3,
      damageDice: '1d6+1',
      isHealing: false,
      range: 1,
      maxRange: 1, // 0 in the string resolves to the weapon's range
      magicDimension: 0,
      shape: 'circle', reach: false,
      noRetaliation: false,
      freeAction: false,
      isTwoHanded: false,
      numberOfAttacks: 1,
      onSaveHalfOrNeg: true,
      savingThrow: 'Dex',
      saveDC: 10,
      warMachine: false,
      reloadSteps: 0,
      minRange: 0,
      minCrew: 0,
    });
  });

  it('parses multiple weapons separated by semicolons', () => {
    const result = parseWeapons('Spear,3,1d6+1,false,1,0,0,false,false,false,false,1,true,Dex;Longbow,3,1d8,false,4,8,0,false,false,false,false,1,true,Dex,circle');

    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Spear');
    expect(result[1].name).toBe('Longbow');
  });

  it('returns empty array for empty string', () => {
    expect(parseWeapons('')).toEqual([]);
    expect(parseWeapons('   ')).toEqual([]);
  });

  it('parses reach flag correctly', () => {
    const withReach = parseWeapons('Pike,2,1d10,false,2,4,0,true,false,false,false,1');
    const withoutReach = parseWeapons('Shortsword,3,1d6,false,1,0,0,false,false,false,false,1');

    expect(withReach[0].reach).toBe(true);
    expect(withoutReach[0].reach).toBe(false);
  });

  it('parses magic radius (area is derived from magicDimension > 0)', () => {
    const result = parseWeapons('Fireball,7,8d6,false,4,8,2,false,false,false,false,2');

    expect(result[0].magicDimension).toBe(2);
    expect(isAreaWeapon(result[0])).toBe(true);
    expect(isAreaWeapon(parseWeapons('Spear,3,1d6+1,false,1,0,0,false,false,false,false,1')[0])).toBe(false);
  });

  it('isOffensiveWeapon = !isHealing', () => {
    expect(isOffensiveWeapon({ isHealing: false })).toBe(true);
    expect(isOffensiveWeapon({ isHealing: true })).toBe(false);
    expect(isOffensiveWeapon(parseWeapons('Sword,3,1d8,false,1,1,0,false,false,false,false,1')[0])).toBe(true);
    expect(isOffensiveWeapon(parseWeapons('Healing Touch,0,2d6,true,1,1,0,false,false,false,false,1')[0])).toBe(false);
  });

  it('validateTargetAlliance hard-blocks friendly fire and healing enemies', () => {
    const sword = { isHealing: false };
    const heal = { isHealing: true };
    expect(validateTargetAlliance('friendly', 'enemy', sword)).toBe('ok');
    expect(validateTargetAlliance('friendly', 'neutral', sword)).toBe('ok');
    expect(validateTargetAlliance('friendly', 'friendly', sword)).toBe('friendly-fire');
    expect(validateTargetAlliance('friendly', 'friendly', heal)).toBe('ok');
    expect(validateTargetAlliance('friendly', 'enemy', heal)).toBe('heal-enemy');
    expect(validateTargetAlliance('neutral', 'neutral', heal)).toBe('ok');
  });

  it('parses maxRange (field 5)', () => {
    const result = parseWeapons('Longbow,3,1d8,false,4,8,0,false,false,false,false,1');

    expect(result[0].range).toBe(4);
    expect(result[0].maxRange).toBe(8);
  });

  it('resolves a stored 0 maxRange to the weapon range', () => {
    const result = parseWeapons('Longbow,3,1d8,false,4,0,0,false,false,false,false,1');

    expect(result[0].range).toBe(4);
    expect(result[0].maxRange).toBe(4);
  });

  it('parses noRetaliation and freeAction flags', () => {
    const flagged = parseWeapons('Butt End,2,1d4,false,1,0,0,false,true,true,false,1');
    const onlyNoRet = parseWeapons('Shield Bash,1,1d4,false,1,0,0,false,true,false,false,1');

    expect(flagged[0].noRetaliation).toBe(true);
    expect(flagged[0].freeAction).toBe(true);
    expect(onlyNoRet[0].noRetaliation).toBe(true);
    expect(onlyNoRet[0].freeAction).toBe(false);
  });

  it('parses isTwoHanded flag (field 10)', () => {
    const twoHanded = parseWeapons('Greatsword,5,2d6,false,1,0,0,false,false,false,true,1');
    const oneHanded = parseWeapons('Longsword,5,1d8,false,1,0,0,false,false,false,false,1');

    expect(twoHanded[0].isTwoHanded).toBe(true);
    expect(oneHanded[0].isTwoHanded).toBe(false);
  });

  it('defaults missing trailing flags for older short strings', () => {
    const old = parseWeapons('Pike,2,1d10,false,2,4,0,true');

    expect(old[0].reach).toBe(true);
    expect(old[0].noRetaliation).toBe(false);
    expect(old[0].freeAction).toBe(false);
    expect(old[0].isTwoHanded).toBe(false);
    expect(old[0].numberOfAttacks).toBe(1);
    expect(old[0].isHealing).toBe(false);
    expect(old[0].onSaveHalfOrNeg).toBe(true);
    expect(old[0].savingThrow).toBe('Dex');
  });

  it('parses the 11th field as numberOfAttacks', () => {
    const result = parseWeapons('Flame Blade,5,2d6,false,1,0,0,false,false,false,false,3');

    expect(result[0].numberOfAttacks).toBe(3);
  });

  it('parses isHealing (field 3)', () => {
    const heal = parseWeapons('Cure Wounds,5,1d8,true,1,0,0,false,false,false,false,1,true,Dex,circle');
    const damage = parseWeapons('Longsword,5,1d8,false,1,0,0,false,false,false,false,1,true,Dex,circle');

    expect(heal[0].isHealing).toBe(true);
    expect(damage[0].isHealing).toBe(false);
  });

  it('parses onSaveHalfOrNeg and savingThrow (fields 12-13)', () => {
    const halfDex = parseWeapons('Fireball,7,8d6,false,4,8,2,false,false,false,false,2,true,Dex,circle');
    const negateCon = parseWeapons('Cone of Cold,7,8d8,false,4,8,2,false,false,false,false,2,false,Con,circle');

    expect(halfDex[0].onSaveHalfOrNeg).toBe(true);
    expect(halfDex[0].savingThrow).toBe('Dex');
    expect(negateCon[0].onSaveHalfOrNeg).toBe(false);
    expect(negateCon[0].savingThrow).toBe('Con');
  });

  it('parses saveDC (field 15), defaulting to 10', () => {
    const dc = parseWeapons('Fireball,7,8d6,false,4,8,2,false,false,false,false,2,true,Dex,circle,15');
    const missing = parseWeapons('Fireball,7,8d6,false,4,8,2,false,false,false,false,2,true,Dex,circle');

    expect(dc[0].saveDC).toBe(15);
    expect(missing[0].saveDC).toBe(10);
  });

  it('parses the area shape (field 14), defaulting to circle', () => {
    const circle = parseWeapons('Fireball,7,8d6,false,4,8,2,false,false,false,false,2,true,Dex');
    const cube = parseWeapons('Web,5,2d6,false,4,8,2,false,false,false,false,1,true,Dex,cube');
    const cone = parseWeapons('Cone of Cold,7,8d8,false,4,8,2,false,false,false,false,2,false,Con,cone');
    const line = parseWeapons('Lightning Bolt,7,8d6,false,4,8,2,false,false,false,false,1,false,Dex,line');

    expect(circle[0].shape).toBe('circle');
    expect(cube[0].shape).toBe('cube');
    expect(cone[0].shape).toBe('cone');
    expect(line[0].shape).toBe('line');
  });

  it('falls back to defaults for missing fields', () => {
    const result = parseWeapons(',,,,,false,false,false,false,1');

    expect(result[0].name).toBe('Unknown');
    expect(result[0].attackBonus).toBe(0);
    expect(result[0].damageDice).toBe('1d2');
    expect(result[0].isHealing).toBe(false);
    expect(result[0].range).toBe(1);
    expect(result[0].maxRange).toBe(1);
    expect(result[0].magicDimension).toBe(0);
    expect(result[0].reach).toBe(false);
    expect(result[0].noRetaliation).toBe(false);
    expect(result[0].freeAction).toBe(false);
    expect(result[0].isTwoHanded).toBe(false);
  });
});

describe('stringifyWeapons', () => {
  it('converts a weapon back to CSV string', () => {
    const weapons: Weapon[] = [
      { name: 'Spear', attackBonus: 3, damageDice: '1d6+1', isHealing: false, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 },
    ];

    expect(stringifyWeapons(weapons)).toBe('Spear,3,1d6+1,false,1,0,0,false,false,false,false,1,true,Dex,circle,10,false,0,0');
  });

  it('roundtrips a long-range weapon', () => {
    const weapons: Weapon[] = [
      { name: 'Longbow', attackBonus: 3, damageDice: '1d8', isHealing: false, range: 4, maxRange: 8, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: true, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 },
    ];

    expect(stringifyWeapons(weapons)).toBe('Longbow,3,1d8,false,4,8,0,false,true,false,false,1,true,Dex,circle,10,false,0,0');
  });

  it('roundtrips isTwoHanded', () => {
    const weapons: Weapon[] = [
      { name: 'Greatsword', attackBonus: 5, damageDice: '2d6', isHealing: false, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: true, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 },
    ];

    expect(stringifyWeapons(weapons)).toBe('Greatsword,5,2d6,false,1,0,0,false,false,false,true,1,true,Dex,circle,10,false,0,0');
  });

  it('roundtrips a healing weapon', () => {
    const weapons: Weapon[] = [
      { name: 'Cure Wounds', attackBonus: 5, damageDice: '1d8', isHealing: true, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 },
    ];

    expect(stringifyWeapons(weapons)).toBe('Cure Wounds,5,1d8,true,1,0,0,false,false,false,false,1,true,Dex,circle,10,false,0,0');
  });

  it('roundtrips the war-machine fields (warMachine, minRange, minCrew, maxTargets)', () => {
    const weapons: Weapon[] = [
      { name: 'Ballista', attackBonus: 3, damageDice: '2d6', isHealing: false, range: 2, maxRange: 8, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: true, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10, warMachine: true, minRange: 2, minCrew: 3 },
    ];
    const s = stringifyWeapons(weapons);
    expect(s).toBe('Ballista,3,2d6,false,2,8,0,false,false,false,true,1,true,Dex,circle,10,true,2,3,warmachine,1,1');
    const back = parseWeapons(s)[0];
    expect(back.warMachine).toBe(true);
    expect(back.minRange).toBe(2);
    expect(back.minCrew).toBe(3);
    expect(back.maxTargets).toBe(1);
  });

  it('returns empty string for empty array', () => {
    expect(stringifyWeapons([])).toBe('');
  });

  it('roundtrips: stringify(parse(input)) === input for canonical input', () => {
    const input = 'Spear,3,1d6+1,false,1,1,0,false,false,false,false,1,true,Dex,circle,10,false,0,0;Longbow,3,1d8,false,4,8,0,false,true,false,false,1,false,Con,circle,15,false,0,0';
    expect(stringifyWeapons(parseWeapons(input))).toBe(input);
  });
});

describe('war machine helpers', () => {
  const wm = 'Ballista,3,2d6,false,2,8,0,false,false,false,true,1,true,Dex,circle,10,true,2,3';
  const bow = 'Longbow,3,1d8,false,4,8,0,false,true,false,false,1,false,Con,circle,15,false,0,0';

  it('isWarMachineUnit: true when any equipped weapon is a war machine', () => {
    expect(isWarMachineUnit({ weaponString: wm })).toBe(true);
    expect(isWarMachineUnit({ weaponString: `${bow};${wm}` })).toBe(true);
    expect(isWarMachineUnit({ weaponString: bow })).toBe(false);
    expect(isWarMachineUnit({ weaponString: '' })).toBe(false);
  });

  it('warMachineTurnActionCost: 2 actions per 60deg ONLY while deployed; no 180', () => {
    expect(warMachineTurnActionCost({ weaponString: wm, deployedWarMachine: true, currentFormation: 'Scattered' }, 1)).toBe(2);
    expect(warMachineTurnActionCost({ weaponString: wm, deployedWarMachine: true, currentFormation: 'Open Order' }, 1)).toBe(2);
    expect(warMachineTurnActionCost({ weaponString: wm, deployedWarMachine: true }, 3)).toBeNull();
    expect(warMachineTurnActionCost({ weaponString: wm, currentFormation: 'Open Order' }, 1)).toBeNull();
    expect(warMachineTurnActionCost({ weaponString: bow, deployedWarMachine: true, currentFormation: 'Scattered' }, 1)).toBeNull();
  });

  it('canUnitUseWeapon: deployed uses only the war-machine weapon; unit form never does', () => {
    expect(canUnitUseWeapon({ deployedWarMachine: true }, { warMachine: true })).toBe(true);
    expect(canUnitUseWeapon({ deployedWarMachine: true }, { warMachine: false })).toBe(false);
    expect(canUnitUseWeapon({}, { warMachine: true })).toBe(false);
    expect(canUnitUseWeapon({}, { warMachine: false })).toBe(true);
    expect(canUnitUseWeapon({ isHero: true }, { warMachine: true })).toBe(false);
    expect(canUnitUseWeapon({}, null)).toBe(false);
  });

  it('warMachineDeployBlocker: unit, actions, already deployed, hostile ZoC', () => {
    const base = { weaponString: wm, actionsAvailable: 2 };
    expect(warMachineDeployBlocker(base, false)).toBeNull();
    expect(warMachineDeployBlocker({ ...base, isHero: true }, false)).toContain('no crew-served');
    expect(warMachineDeployBlocker({ ...base, actionsAvailable: 1 }, false)).toContain('2 actions');
    expect(warMachineDeployBlocker({ ...base, deployedWarMachine: true }, false)).toContain('already deployed');
    expect(warMachineDeployBlocker(base, true)).toContain('hostile zone of control');
    expect(warMachineDeployBlocker({ weaponString: bow, actionsAvailable: 2 }, false)).toContain('no crew-served');
  });
});

describe('formatWeaponDisplay', () => {
  it('formats a melee weapon', () => {
    const weapon: Weapon = { name: 'Spear', attackBonus: 3, damageDice: '1d6+1', isHealing: false, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(p) Spear 1x +3 1d6+1 1hex');
  });

  it('formats a ranged weapon with max range as range-maxRange', () => {
    const weapon: Weapon = { name: 'Longbow', attackBonus: 3, damageDice: '1d8', isHealing: false, range: 4, maxRange: 8, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(p) Longbow 1x +3 1d8 4-8hex');
  });

  it('shows a single range when maxRange equals range', () => {
    const weapon: Weapon = { name: 'Spell', attackClass: 'magic', attackBonus: 5, damageDice: '8d6', isHealing: false, range: 3, maxRange: 3, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(m) Spell 1x +5 8d6 3hex');
  });

  it('formats an area weapon with radius', () => {
    const weapon: Weapon = { name: 'Fireball', attackBonus: 7, damageDice: '8d6', isHealing: false, range: 4, maxRange: 8, magicDimension: 2, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 2, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(m) Fireball 2x +7 8d6 4-8hex 2ft');
  });

  it('shows a (h) appendix for healing weapons', () => {
    const weapon: Weapon = { name: 'Cure Wounds', attackBonus: 5, damageDice: '1d8', isHealing: true, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(m) Cure Wounds 1x +5 1d8(h) 1hex');
  });

  it('shows attacks when a weapon makes more than one per round', () => {
    const weapon: Weapon = { name: 'Flame Blade', attackBonus: 5, damageDice: '2d6', isHealing: false, range: 1, maxRange: 0, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 3, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

    expect(formatWeaponDisplay(weapon)).toBe('(p) Flame Blade 3x +5 2d6 1hex');
  });
});

describe('unitWeaponType and weaponTypePrefix', () => {
  const base: Weapon = { name: 'w', attackBonus: 0, damageDice: '1d6', isHealing: false, range: 1, maxRange: 1, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10 };

  it('uses an explicit attack class', () => {
    expect(unitWeaponType({ ...base, attackClass: 'personal' })).toBe('personal');
    expect(unitWeaponType({ ...base, attackClass: 'magic' })).toBe('magic');
    expect(unitWeaponType({ ...base, attackClass: 'warmachine' })).toBe('warmachine');
  });

  it('infers legacy war machines, area magic and healing', () => {
    expect(unitWeaponType({ ...base, warMachine: true })).toBe('warmachine');
    expect(unitWeaponType({ ...base, magicDimension: 5 })).toBe('magic');
    expect(unitWeaponType({ ...base, isHealing: true })).toBe('magic');
  });

  it('falls back to personal for an unclassified weapon', () => {
    expect(unitWeaponType(base)).toBe('personal');
  });

  it('renders the runtime display tags', () => {
    expect(weaponTypePrefix({ ...base, attackClass: 'personal' })).toBe('(p) ');
    expect(weaponTypePrefix({ ...base, attackClass: 'magic' })).toBe('(m) ');
    expect(weaponTypePrefix({ ...base, attackClass: 'warmachine' })).toBe('(w) ');
  });
});

describe('weaponIndicesReaching', () => {
  const w = (over: Partial<Weapon>): Weapon => ({
    name: 'W', attackBonus: 0, damageDice: '1d6', isHealing: false, range: 1, maxRange: 0,
    magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false,
    isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10, ...over,
  });

  it('returns reaching offensive weapons in arsenal order, excluding the active one', () => {
    const weapons = [
      w({ name: 'Sword', range: 1, maxRange: 1 }),                 // active
      w({ name: 'Longbow', range: 4, maxRange: 8 }),               // reaches
      w({ name: 'Sling', range: 2, maxRange: 6 }),                 // reaches
      w({ name: 'Heal', range: 5, maxRange: 9, isHealing: true }), // excluded (healing)
    ];
    expect(weaponIndicesReaching(weapons, 0, 5)).toEqual([1, 2]);
  });

  it('returns nothing when no weapon reaches', () => {
    const weapons = [w({ name: 'Sword', range: 1, maxRange: 1 }), w({ name: 'Dagger', range: 1, maxRange: 1 })];
    expect(weaponIndicesReaching(weapons, 0, 4)).toEqual([]);
  });

  it('returns a single index when only one weapon reaches', () => {
    const weapons = [w({ name: 'Sword', range: 1, maxRange: 1 }), w({ name: 'Longbow', range: 4, maxRange: 8 })];
    expect(weaponIndicesReaching(weapons, 0, 6)).toEqual([1]);
  });

  it('excludes a weapon whose minRange is above the distance', () => {
    const weapons = [
      w({ name: 'Sword', range: 1, maxRange: 1 }),                       // active
      w({ name: 'Ballista', range: 2, maxRange: 8, minRange: 2 }),       // too far? reaches at 3+
      w({ name: 'Longbow', range: 4, maxRange: 8 }),                     // reaches everywhere to 8
    ];
    expect(weaponIndicesReaching(weapons, 0, 1)).toEqual([2]); // Ballista (min 2) excluded at dist 1
    expect(weaponIndicesReaching(weapons, 0, 3)).toEqual([1, 2]);
  });
});

describe('weapon attack class', () => {
  it('round-trips attackClass in the extended CSV column', () => {
    const w: Weapon = { name: 'Wand', attackBonus: 5, damageDice: '2d6', isHealing: false, range: 4, maxRange: 8, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10, attackClass: 'magic' };
    const s = stringifyWeapons([w]);
    expect(s).toContain(',magic');
    expect(parseWeapons(s)[0].attackClass).toBe('magic');
  });

  it('leaves old weapon strings without an attack class', () => {
    expect(parseWeapons('Spear,3,1d6,false,1,0,0,false,false,false,false,1')[0].attackClass).toBeUndefined();
  });
});

describe('war machine reload steps', () => {
  it('round-trips an explicit reload step count and max targets', () => {
    const w: Weapon = { name: 'Ballista', attackBonus: 3, damageDice: '2d6', isHealing: false, range: 2, maxRange: 8, magicDimension: 0, shape: 'circle', reach: false, noRetaliation: false, freeAction: false, isTwoHanded: false, numberOfAttacks: 1, onSaveHalfOrNeg: true, savingThrow: 'Dex', saveDC: 10, warMachine: true, attackClass: 'warmachine', reloadSteps: 3, maxTargets: 5 };
    const s = stringifyWeapons([w]);
    expect(parseWeapons(s)[0].reloadSteps).toBe(3);
    expect(parseWeapons(s)[0].maxTargets).toBe(5);
    expect(parseWeapons(s)[0].attackClass).toBe('warmachine');
    expect(parseWeapons(s)[0].warMachine).toBe(true);
    // Personal and magic weapons never load: 0 even when the stored column says
    // otherwise, and 0 by default.
    expect(parseWeapons('Spear,3,1d6,false,1,0,0,false,false,false,false,1,true,Dex,circle,10,false,0,0,personal,3')[0].reloadSteps).toBe(0);
    expect(parseWeapons('Wand,5,2d6,false,4,8,0,false,false,false,false,1,true,Dex,circle,10,false,0,0,magic,3')[0].reloadSteps).toBe(0);
    expect(parseWeapons('Spear,3,1d6,false,1,0,0,false,false,false,false,1,true,Dex,circle,10,false,0,0')[0].reloadSteps).toBe(0);
  });

  it('normalizes the legacy siege value and the bare war-machine flag', () => {
    const legacySiege = parseWeapons('Ballista,3,2d6,false,2,8,0,false,false,false,false,1,true,Dex,circle,10,true,0,0,siege')[0];
    expect(legacySiege.attackClass).toBe('warmachine');
    expect(legacySiege.warMachine).toBe(true);
    const legacyFlag = parseWeapons('Ballista,3,2d6,false,2,8,0,false,false,false,false,1,true,Dex,circle,10,true,0,0')[0];
    expect(legacyFlag.attackClass).toBe('warmachine');
    expect(legacyFlag.warMachine).toBe(true);
    // An explicit personal/magic class clears the legacy flag.
    const personal = parseWeapons('Spear,3,1d6,false,1,0,0,false,false,false,false,1,true,Dex,circle,10,true,0,0,personal')[0];
    expect(personal.warMachine).toBe(false);
  });

  it('reads explicit max-target data', () => {
    const wm = parseWeapons('Ballista,3,2d6,false,2,8,0,false,false,false,false,1,true,Dex,circle,10,true,0,0,warmachine,2,3')[0];
    expect(wm.reloadSteps).toBe(2);
    expect(wm.maxTargets).toBe(3);
  });

  it('defaults war-machine maxTargets to 1 and omits it for other classes', () => {
    expect(parseWeapons('Ballista,3,2d6,false,2,8,0,false,false,false,false,1,true,Dex,circle,10,true,0,0,warmachine,2')[0].maxTargets).toBe(1);
    expect(parseWeapons('Ballista,3,2d6,false,2,8,0,false,false,false,false,1,true,Dex,circle,10,true,0,0')[0].maxTargets).toBe(1);
    expect(parseWeapons('Wand,5,2d6,false,4,8,0,false,false,false,false,1,true,Dex,circle,10,false,0,0,magic,0')[0].maxTargets).toBeUndefined();
  });
});
