import { describe, expect, it } from 'vitest';
import {
  componentTemplateToComponentRow,
  componentTemplateToWeaponRow,
  mapComponentToTemplate,
  mapWeaponToTemplate,
  validateShipComponentTemplate,
} from '@/packages/ships/lib/componentMappers';
import { mapShipComponentRow } from '@/packages/ships/lib/shipMappers';

const weaponTemplate = () => ({
  id: 'w1',
  kind: 'weapon' as const,
  name: 'heavy ram',
  mass: 3,
  crew: 2,
  hittable: true,
  cost: 100,
  builtIn: false, canCombine: true, dt: 15,
  damage: '6d10',
  minRange: 0,
  range: 1,
  maxRange: 1,
  reloadSteps: 1,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const,
  magicDimension: 0,
  shape: 'circle' as const,
  savingThrow: 'Dex' as const,
  saveDC: 10,
  onSaveHalfOrNeg: true,
  ac: 10,
  imageUrl: '',
});

describe('component workshop mappers', () => {
  it('maps a built-in component row', () => {
    const t = mapComponentToTemplate({
      id: 'c1', name: 'helm', mass: 1, crew: 1, cost: 0,
      hittable: true, builtIn: true, canCombine: false, dt: 15, ac: 10,
    });
    expect(t.kind).toBe('component');
    expect(t.builtIn).toBe(true);
    expect(t.canCombine).toBe(false);
    expect(t.name).toBe('helm');
  });

  it('maps an optional component row', () => {
    const t = mapComponentToTemplate({
      id: 'c2', name: 'ram', mass: 5, crew: 0, cost: 5000,
      hittable: true, builtIn: false, canCombine: true, dt: 15, ac: 10,
    });
    expect(t.builtIn).toBe(false);
    expect(componentTemplateToComponentRow(t)).toMatchObject({
      name: 'ram',
      mass: 5,
      built_in: false,
      can_combine: true,
    });
  });

  it('maps a weapon row and writes the new weapon columns', () => {
    const t = mapWeaponToTemplate({
      id: 'w1', name: 'heavy ram', mass: 3, damage: '6d10',
      minRange: 0, range: 1, maxRange: 1, reloadSteps: 1,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const,
      magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true,
      dt: 15, crew: 2, cost: 100, ammoCost: null, ac: 10,
    });
    expect(t.kind).toBe('weapon');
    expect(t.builtIn).toBe(false);
    expect(t.reloadSteps).toBe(1);
    expect(t.numberOfAttacks).toBe(1);
    expect(t.ramType).toBe('none');
    expect(componentTemplateToWeaponRow(t)).toMatchObject({
      name: 'heavy ram',
      mass: 3,
      min_range: 0,
      range: 1,
      max_range: 1,
      reload_steps: 1,
      number_of_attacks: 1,
      ram_type: 'none',
      grapple: false,
    });
  });

});

describe('component workshop validation', () => {
  it('requires a name', () => {
    expect(validateShipComponentTemplate({ ...weaponTemplate(), name: '' })).toBe('Name is required.');
  });

  it('rejects negative mass/crew/cost', () => {
    expect(validateShipComponentTemplate({ ...weaponTemplate(), mass: -1 })).toContain('Mass');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), crew: -1 })).toContain('Crew');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), cost: -1 })).toContain('Cost');
  });

  it('validates weapon range order and fire cycle', () => {
    expect(validateShipComponentTemplate({ ...weaponTemplate(), minRange: 2, range: 1 })).toContain('Min range');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), range: 2, maxRange: 1 })).toContain('Range');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), reloadSteps: -1 })).toContain('Reload');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), numberOfAttacks: 0 })).toContain('attacks');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), maxTargets: -1 })).toContain('Max targets');
    expect(validateShipComponentTemplate({ ...weaponTemplate(), maxTargets: 0 })).toBeNull();
    expect(validateShipComponentTemplate(weaponTemplate())).toBeNull();
  });
});

describe('terrain legs catalog round-trip', () => {
  it('keeps terrain legs + ground MP from the DB row through to the editor template', () => {
    const mapped = mapComponentToTemplate(mapShipComponentRow({
      id: 'legs', name: 'Scorpion Legs', mass: 1, is_terrain_legs: true, ground_mp: '4',
    }));
    expect(mapped.terrainLegs).toBe(true);
    expect(mapped.groundMp).toBe(4);
    const row = componentTemplateToComponentRow(mapped);
    expect(row.is_terrain_legs).toBe(true);
    expect(row.ground_mp).toBe(4);
  });
});
