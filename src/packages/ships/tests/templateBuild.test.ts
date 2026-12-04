import { describe, expect, it } from 'vitest';
import { ShipArmor, ShipComponent, ShipTemplate, ShipWeapon } from '@/types/ship';
import { bodySlots, buildShipFromTemplate, createDefaultDeckLayout, deckOrderedCardKeys, findCardKeyForComponent } from '@/packages/ships';

const ARMORS: ShipArmor[] = [
  { id: 'wood', name: 'wood', massPct: 0, ac: 15, hpMult: 1 },
];

const COMPONENTS: ShipComponent[] = [
  { id: 'hull', name: 'Hull', mass: 0, crew: 0, cost: 0, hittable: false, builtIn: true, canCombine: true, dt: 15 },
  { id: 'helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'sail', name: 'Sail', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'rudder', name: 'Rudder', mass: 1.5, crew: 0.5, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'cargo', name: 'Cargo', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'quarters', name: 'Crew quarters', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
];

const WEAPONS: ShipWeapon[] = [
  { id: 'ballista', name: 'Ballista', mass: 1, damage: '1d10', minRange: 0, range: 5, maxRange: 10, reloadSteps: 1,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, dt: 15, crew: 1, cost: 100, ammoCost: null, ac: 10 },
];

const TEMPLATE: ShipTemplate = {
  id: 't1',
  name: 'Test ship',
  role: 'Scout',
  armorId: 'wood',
  totalMass: 20,
  helm: 1,
  commandBridge: 0,
  sails: 2,
  rudders: 1,
  reinforcement: 1,
  weaponCapacity: 2,
  deckLayout: createDefaultDeckLayout(),
  reinforcements: ['weapon:w1:0', 'component:stale'],
  weaponArcs: {},
  atmosphericSpeed: 4,
  damageThreshold: 15,
  imageUrl: 'ship.png',
  keelLength: 100,
  imageOffsetY: 0,
  cargoArea: 1,
  optionalComponents: [{ componentId: 'cargo', count: 1 }],
  weapons: [{ id: 'w1', weaponId: 'ballista', count: 1 }],
  crews: [],
  manifest: [],
  createdAt: '',
  updatedAt: '',
};

describe('buildShipFromTemplate', () => {
  it('builds catalogs, deck cards, and filters stale reinforcements', () => {
    const build = buildShipFromTemplate(TEMPLATE, ARMORS, COMPONENTS, WEAPONS);
    expect(build).not.toBeNull();
    expect(build!.armor.id).toBe('wood');
    expect(build!.templateComponents).toEqual(TEMPLATE.optionalComponents);
    expect(build!.templateWeapons).toEqual(TEMPLATE.weapons);
    expect(build!.reinforcements).toEqual(['weapon:w1:0']);
    expect(build!.deckLayout!.bow.some(slot => slot.cardKey?.startsWith('weapon:'))).toBe(true);
    expect(bodySlots(build!.deckLayout!).some(slot => slot.cardKey?.startsWith('component:'))).toBe(true);
  });

  it('resolves per-unit and aggregate card keys by component name', () => {
    const build = buildShipFromTemplate(TEMPLATE, ARMORS, COMPONENTS, WEAPONS)!;
    expect(findCardKeyForComponent(build, 'Helm')).toBe('component:helm:0');
    expect(findCardKeyForComponent(build, 'Hull')).toBe('component:hull');
    expect(findCardKeyForComponent(build, 'Missing')).toBeNull();
  });

  it('keeps a no-box Hull card for tiny ships', () => {
    const build = buildShipFromTemplate({ ...TEMPLATE, totalMass: 1 }, ARMORS, COMPONENTS, WEAPONS)!;
    expect(bodySlots(build.deckLayout!).some(s => s.cardKey === 'component:hull')).toBe(true);
  });

  it('gives a one-point hull allocation to the Hull and omits the Deck card', () => {
    // totalMass 9 -> hull allocation 1 -> hull 1 / deck 0 (entry via Cargo).
    const build = buildShipFromTemplate({ ...TEMPLATE, totalMass: 9 }, ARMORS, COMPONENTS, WEAPONS)!;
    const keys = deckOrderedCardKeys(build.deckLayout!);
    expect(keys).toContain('component:hull');
    expect(keys).not.toContain('component:deck');
  });

  it('returns null when no armor is available', () => {
    expect(buildShipFromTemplate(TEMPLATE, [], COMPONENTS, WEAPONS)).toBeNull();
  });
});
