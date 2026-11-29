// src/packages/ships/tests/shipMappers.test.ts
// Locks the snake_case -> camelCase catalog mapping + numeric coercion (PostgREST
// returns `numeric` columns as strings). A raw row fed straight into the editor was
// the NaN bug - camelCase reads of snake_case keys are undefined.

import { describe, expect, it } from 'vitest';
import { bodySlotCount } from '@/packages/ships';
import {
  mapShipArmorRow,
  mapShipComponentRow,
  mapShipCrewRow,
  mapShipTemplateRow,
  mapShipTemplateToRow,
  mapShipWeaponRow,
} from '@/packages/ships/lib/shipMappers';

describe('mapShipArmorRow', () => {
  it('maps id/name/mass_pct/hp_mult and coerces numerics', () => {
    const a = mapShipArmorRow({ id: 'armor-1', name: 'stone', mass_pct: '0.3', ac: 17, hp_mult: '2', cost_per_ton: '450' });
    expect(a).toEqual({ id: 'armor-1', name: 'stone', massPct: 0.3, ac: 17, hpMult: 2, costPerTon: 450, imageUrl: '', ownerId: null });
    expect(typeof a.massPct).toBe('number');
  });

  it('falls back to the pre-overhaul columns while the migration is pending', () => {
    const a = mapShipArmorRow({ id: 'armor-2', name: 'ceramic', mass_factor: '0.05', ac: 13, box_hp: 6 });
    expect(a.massPct).toBe(0.05);
    expect(a.hpMult).toBe(2);
  });
});

describe('mapShipComponentRow', () => {
  it('maps id/name/mass/crew/cost/hittable/effect', () => {
    const c = mapShipComponentRow({
      id: 'comp-1', name: 'sail', mass: '1', crew: '0.5', cost: 0, hittable: true, built_in: true,
      can_combine: true,
    });
    expect(c).toEqual({
      id: 'comp-1', name: 'sail', mass: 1, crew: 0.5, cost: 0,
      hittable: true, dt: 15, builtIn: true, canCombine: true, ac: 10,
      terrainLegs: false, groundMp: 0,
      ownerId: null,
    });
  });

  it('keeps terrain legs + ground MP from the catalog row', () => {
    const c = mapShipComponentRow({
      id: 'comp-legs', name: 'terrain legs', mass: '2', is_terrain_legs: true, ground_mp: '4',
    });
    expect(c.terrainLegs).toBe(true);
    expect(c.groundMp).toBe(4);
  });

  it('keeps fractional rudder crew', () => {
    const c = mapShipComponentRow({
      id: 'comp-2', name: 'rudder', mass: '1.5', crew: '0.5', cost: 0, hittable: true,
    });
    expect(c.mass).toBe(1.5);
    expect(c.crew).toBe(0.5);
  });
});

describe('mapShipWeaponRow', () => {
  it('coerces mass/range/reload and keeps nulls null', () => {
    const w = mapShipWeaponRow({
      id: 'wpn-1', name: 'ballista_light', mass: '1', damage: '2d10', min_range: 0,
      range: 3, max_range: 10, reload_steps: '2', crew: '2', cost: 500,
      ammo_cost: 1,
    });
    expect(w).toEqual({
      id: 'wpn-1', name: 'ballista_light', mass: 1, damage: '2d10', minRange: 0,
      range: 3, maxRange: 10, reloadSteps: 2,
    maxTargets: 0, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, dt: 15, crew: 2, cost: 500,
      ammoCost: 1, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, ac: 10,
      threat: 0,
      ownerId: null,
    });
  });

  it('null ammo_cost stays null', () => {
    const w = mapShipWeaponRow({
      id: 'wpn-2', name: 'cannon', mass: '3', damage: '6d10', min_range: 1,
      range: 5, max_range: 12, reload_steps: 10, crew: 4, cost: 7500,
      ammo_cost: null,
    });
    expect(w.ammoCost).toBeNull();
    expect(w.maxRange).toBe(12);
    expect(w.maxTargets).toBe(0);
    expect(w.numberOfAttacks).toBe(1);
    expect(w.grapple).toBe(false);
    expect(w.ramType).toBe('none');
  });

  it('maps attacks, grapple and ram type', () => {
    const w = mapShipWeaponRow({
      id: 'wpn-3', name: 'Ram - Piercing', mass: '3', damage: '6d10',
      number_of_attacks: '2', grapple: true, ram_type: 'piercing',
      max_targets: '3',
    });
    expect(w.numberOfAttacks).toBe(2);
    expect(w.grapple).toBe(true);
    expect(w.ramType).toBe('piercing');
    expect(w.maxTargets).toBe(3);
  });
});

describe('mapShipCrewRow', () => {
  it('maps HP and required weekly cost, falling back to level defaults', () => {
    const crew = mapShipCrewRow({
      id: 'crew-1', name: 'Pilot', level: 3, hp: 24,
      str: 12, dex: 14, con: 14, int: 10, wis: 14, cha: 10, cost: 20,
    });
    expect(crew.hp).toBe(24);
    expect(crew.cost).toBe(20);

    const legacy = mapShipCrewRow({ id: 'crew-2', level: 2, str: 12, dex: 14, con: 14, int: 10, wis: 14, cha: 10 });
    expect(legacy.hp).toBe(17);
    expect(legacy.cost).toBe(10);
  });
});

describe('mapShipTemplateRow', () => {
  it('maps the mass-first columns + UUID join rows', () => {
    const t = mapShipTemplateRow({
      id: 'wasp', name: 'Wasp Ship', role: 'Shuttle', armor_id: 'armor-wood',
      total_mass: '20', helm: 1, command_bridge: 0, rudders: 2, sails: 6,
      reinforcement: 0, cargo_area: 8,
      keel_length: 150, image_offset_y: -5,
      ship_template_components: [{ component_id: 'acc-ram', count: 1 }],
      ship_template_weapons: [
        { id: 'row-1', weapon_id: 'wpn-ballista', count: 2, sort_order: 2 },
        { id: 'row-2', weapon_id: 'wpn-catapult', count: 1, sort_order: 1 },
      ],
    });
    expect(t.totalMass).toBe(20);
    expect(t.helm).toBe(1);
    expect(t.commandBridge).toBe(0);
    expect(t.sails).toBe(6);
    expect(t.reinforcement).toBe(0);
    expect(t.weaponCapacity).toBe(0);
    expect(t.atmosphericSpeed).toBe(0);
    expect(t.damageThreshold).toBe(15);
    expect(t.imageUrl).toBe('');
    expect(t.keelLength).toBe(150);
    expect(t.imageOffsetY).toBe(-5);
    expect(t.optionalComponents).toEqual([{ componentId: 'acc-ram', count: 1 }]);
    expect(t.weapons).toEqual([
      { id: 'row-2', weaponId: 'wpn-catapult', count: 1 },
      { id: 'row-1', weaponId: 'wpn-ballista', count: 2 },
    ]);
    expect(t.deckLayout.bow).toHaveLength(3);
    expect(bodySlotCount(t.deckLayout)).toBe(8);
  });
});

describe('mapShipTemplateToRow', () => {
  it('round-trips to snake_case for the DB', () => {
    const row = mapShipTemplateToRow({
      id: 'wasp', name: 'Wasp Ship', role: null, armorId: 'armor-wood',
      totalMass: 20, helm: 1, commandBridge: 0, sails: 6, rudders: 2,
      reinforcement: 0,
      weaponCapacity: 2, atmosphericSpeed: 5, damageThreshold: 15, imageUrl: 'https://x/ship.png',
      keelLength: 140, imageOffsetY: 4,
      cargoArea: 8, deckLayout: { bow: [], stern: [], port: [], body: [], starboard: [] },
      reinforcements: [], weaponArcs: {}, optionalComponents: [], weapons: [], crews: [],
      manifest: [{ name: 'Crate', category: 'general_cargo' as const, quantity: 1.5 }],
      createdAt: '', updatedAt: '',
    });
    expect(row.total_mass).toBe(20);
    expect(row.helm).toBe(1);
    expect(row.command_bridge).toBe(0);
    expect(row.reinforcement).toBe(0);
    expect(row.weapon_capacity).toBe(2);
    expect(row.atmospheric_speed).toBe(5);
    expect(row.damage_threshold).toBe(15);
    expect(row.image_url).toBe('https://x/ship.png');
    expect(row.keel_length).toBe(140);
    expect(row.image_offset_y).toBe(4);
    expect(row.cargo_area).toBe(8);
    expect(row.deck_layout).toEqual({ bow: [], stern: [], port: [], body: [], starboard: [] });
    expect(row.manifest).toEqual([{ name: 'Crate', category: 'general_cargo', quantity: 1.5 }]);
    expect(row.weapon_arcs).toEqual({});
  });
});
