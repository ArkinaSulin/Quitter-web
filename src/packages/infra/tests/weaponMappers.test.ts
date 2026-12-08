import { describe, it, expect } from 'vitest';
import { mapWeaponRow, mapWeaponToRow, LibraryWeapon } from '@/packages/infra/lib/weaponMappers';
import { validateWeapon, blankWeapon, isValidDamageDice } from '@/packages/units';

describe('weaponMappers', () => {
  it('maps a row with sane defaults', () => {
    const w = mapWeaponRow({
      id: 'w1', name: 'Longsword', damage_dice: '1d8', attack_bonus: 2,
      range: 1, max_range: 0, magic_dimension: 0, shape: 'circle',
      saving_throw: 'Dex', cost_gp: 15, notes: 'sharp',
    });
    expect(w.id).toBe('w1');
    expect(w.name).toBe('Longsword');
    expect(w.damageDice).toBe('1d8');
    expect(w.attackBonus).toBe(2);
    expect(w.range).toBe(1);
    expect(w.numberOfAttacks).toBe(1);
    expect(w.onSaveHalfOrNeg).toBe(true);
    expect(w.savingThrow).toBe('Dex');
    expect(w.saveDC).toBe(10);
    expect(w.costGp).toBe(15);
    expect(w.notes).toBe('sharp');
  });

  it('falls back for bad shape/save and missing numbers', () => {
    const w = mapWeaponRow({ id: 'w2', name: 'X', shape: 'blob', saving_throw: 'Luck' });
    expect(w.shape).toBe('circle');
    expect(w.savingThrow).toBe('Dex');
    expect(w.range).toBe(1);
    expect(w.costGp).toBe(0);
  });

  it('mapWeaponToRow clamps ranges/attacks and trims', () => {
    const w: LibraryWeapon = {
      ...blankWeapon(), id: '', notes: 'n', costGp: 3,
      name: '  Axe  ', damageDice: ' 1d6 ', range: 0, maxRange: 0, numberOfAttacks: 0,
    };
    const row = mapWeaponToRow(w);
    expect(row.name).toBe('Axe');
    expect(row.damage_dice).toBe('1d6');
    expect(row.range).toBe(1);
    expect(row.max_range).toBe(1);
    expect(row.number_of_attacks).toBe(1);
    expect(row.cost_gp).toBe(3);
  });

  it('round-trips save_dc (defaults to 10, clamps at 0)', () => {
    expect(mapWeaponRow({ id: 'w', name: 'X', save_dc: 15 }).saveDC).toBe(15);
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, saveDC: 15 }).save_dc).toBe(15);
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, saveDC: -3 }).save_dc).toBe(0);
  });

  it('round-trips attack class and reload steps', () => {
    const mapped = mapWeaponRow({ id: 'w', name: 'Ballista', attack_class: 'warmachine', reload_steps: 2 });
    expect(mapped.attackClass).toBe('warmachine');
    expect(mapped.reloadSteps).toBe(2);
    const row = mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'warmachine', reloadSteps: 3 });
    expect(row.attack_class).toBe('warmachine');
    expect(row.reload_steps).toBe(3);
    // Personal/magic never load; their step count is forced to 0.
    const magicRow = mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'magic', reloadSteps: 3 });
    expect(magicRow.attack_class).toBe('magic');
    expect(magicRow.reload_steps).toBe(0);
    expect(mapWeaponRow({ id: 'w', name: 'Wand', attack_class: 'magic', reload_steps: 4 }).reloadSteps).toBe(0);
    expect(mapWeaponRow({ id: 'w', name: 'Sword', attack_class: 'personal', reload_steps: 4 }).reloadSteps).toBe(0);
    // Personal is written explicitly; absent class stays NULL so old rows keep
    // inferring from warMachine / magicDimension.
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'personal' }).attack_class).toBe('personal');
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0 }).attack_class).toBeNull();
    expect(mapWeaponRow({ id: 'w', name: 'X', attack_class: 'nonsense' }).attackClass).toBeUndefined();
    // Legacy 'siege' and the bare flag normalize to warmachine.
    expect(mapWeaponRow({ id: 'w', name: 'X', attack_class: 'siege' }).attackClass).toBe('warmachine');
    expect(mapWeaponRow({ id: 'w', name: 'X', war_machine: true }).attackClass).toBe('warmachine');
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, warMachine: true }).attack_class).toBe('warmachine');
  });

  it('maps max_targets for war machines only', () => {
    expect(mapWeaponRow({ id: 'w', name: 'Trebuchet', attack_class: 'warmachine', max_targets: 5 }).maxTargets).toBe(5);
    // Legacy war-machine rows without a stored value default to 1.
    expect(mapWeaponRow({ id: 'w', name: 'Ballista', war_machine: true }).maxTargets).toBe(1);
    // Magic derives its own ceiling from shape + dimension; no authored value.
    expect(mapWeaponRow({ id: 'w', name: 'Fireball', attack_class: 'magic', max_targets: 3 }).maxTargets).toBeUndefined();
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'warmachine', maxTargets: 5 }).max_targets).toBe(5);
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'warmachine' }).max_targets).toBe(1);
    expect(mapWeaponToRow({ ...blankWeapon(), id: '', notes: '', costGp: 0, attackClass: 'magic', maxTargets: 5 }).max_targets).toBeNull();
  });

  it('reads snake_case only - re-mapping an already-mapped object wipes fields', () => {
    const mapped = mapWeaponRow({
      id: 'w1', name: 'Long bow', damage_dice: '1d8', attack_bonus: 4,
      range: 3, max_range: 12, shape: 'circle', saving_throw: 'Dex', cost_gp: 10,
    });
    expect(mapped.maxRange).toBe(12);
    expect(mapped.range).toBe(3);
    // The Add-Weapon modal pre-maps the library; running mapWeaponRow again on the
    // camelCase result finds no snake_case keys and resets maxRange/dice/bonus to
    // defaults (`range` survives only because it uses the same key in both forms).
    // (Regression guard for the library-pick double-map bug.)
    const again = mapWeaponRow(mapped as any);
    expect(again.maxRange).toBe(0);
    expect(again.range).toBe(3);
    expect(again.damageDice).toBe('1d6');
  });
});

describe('weapon validation', () => {
  it('accepts a blank weapon dice default', () => {
    expect(isValidDamageDice('1d6')).toBe(true);
    expect(isValidDamageDice('2d6+2')).toBe(true);
    expect(isValidDamageDice('1d4+2d6')).toBe(true);
    expect(isValidDamageDice('nope')).toBe(false);
  });

  it('requires a name and valid dice', () => {
    expect(validateWeapon(blankWeapon())).toMatch(/name/i);
    expect(validateWeapon({ ...blankWeapon(), name: 'Bow', damageDice: 'x' })).toMatch(/dice/i);
    expect(validateWeapon({ ...blankWeapon(), name: 'Bow', damageDice: '1d8' })).toBeNull();
  });
});
