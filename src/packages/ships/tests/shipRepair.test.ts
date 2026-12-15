import { describe, expect, it } from 'vitest';
import { ShipArmor, ShipComponent, ShipTemplate, ShipWeapon } from '@/types/ship';
import {
  buildShipFromTemplate,
  computeMassBreakdown,
  computeShipPatchDamage,
  createDefaultDeckLayout,
  destroyedBoxCount,
  effectiveShipHp,
  ensureCardSlot,
  minHpAfterDamage,
  repairHpCap,
  repairOneBox,
  restoreCardBox,
  shipCardIsDestroyed,
  resolveHullRepair,
  shipDamagedCards,
  shipHasRepairableDamage,
  shipHitCards,
  shipHullBoxes,
  shipHullCardKey,
  shipHullDestroyed,
  shipRepairableComponentCards,
} from '@/packages/ships';

const ARMORS: ShipArmor[] = [
  { id: 'wood', name: 'wood', massPct: 0, ac: 15, hpMult: 1 },
];

const COMPONENTS: ShipComponent[] = [
  { id: 'hull', name: 'Hull', mass: 0, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'sail', name: 'Sail', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'rudder', name: 'Rudder', mass: 1.5, crew: 0.5, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'cargo', name: 'Cargo', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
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
  reinforcements: [],
  weaponArcs: {},
  atmosphericSpeed: 4,
  damageThreshold: 15,
  imageUrl: '',
  keelLength: 100,
  imageOffsetY: 0,
  cargoArea: 1,
  optionalComponents: [],
  weapons: [],
  crews: [],
  manifest: [],
  createdAt: '',
  updatedAt: '',
};

function build() {
  const value = buildShipFromTemplate(TEMPLATE, ARMORS, COMPONENTS, WEAPONS);
  if (!value) throw new Error('build failed');
  return value;
}

function snapshot(value = build()) {
  return { template: TEMPLATE, build: value, stats: { shipHp: 100 } as any };
}

describe('shipRepair', () => {
  it('finds the hull card and its box count', () => {
    const b = build();
    const key = shipHullCardKey(b);
    expect(key).toBe(`component:${b.components.find(c => c.name === 'Hull')!.id}`);
    expect(shipHullBoxes(b)).toBe(Math.round(computeMassBreakdown(b).hull));
  });

  it('a destroyed hull forces ship HP to 0', () => {
    const b = build();
    const hullKey = shipHullCardKey(b)!;
    const boxState = { [hullKey]: shipHullBoxes(b) };
    expect(shipHullDestroyed(snapshot(b), boxState)).toBe(true);
    expect(effectiveShipHp(snapshot(b), boxState, 50)).toBe(0);
    expect(effectiveShipHp(snapshot(b), {}, 50)).toBe(50);
  });

  it('lists damaged cards and restores one box, reviving a destroyed card', () => {
    const b = build();
    const hullKey = shipHullCardKey(b)!;
    const boxState = { [hullKey]: 2 };
    expect(shipDamagedCards(b, boxState).map(c => c.key)).toContain(hullKey);
    expect(repairOneBox(boxState, hullKey)).toEqual({ [hullKey]: 1 });
    expect(repairOneBox({ [hullKey]: 1 }, hullKey)).toEqual({});
    expect(repairOneBox({}, hullKey)).toEqual({});
  });

  it('restores one intact box relative to card tons (handles over-stored counts)', () => {
    // 1-ton Helm stored as destroyed 2 -> fully destroyed -> 1 intact box (key removed).
    expect(restoreCardBox({ helm: 2 }, 'helm', 1)).toEqual({});
    // 2-ton card destroyed 2 (0 intact) -> 1 intact, 1 destroyed.
    expect(restoreCardBox({ part: 2 }, 'part', 2)).toEqual({ part: 1 });
    // Over-stored destroyed 3 on a 2-ton card clamps to 0 intact -> 1 intact.
    expect(restoreCardBox({ part: 3 }, 'part', 2)).toEqual({ part: 1 });
    // Partially damaged 2-ton card: 1 intact -> 2 intact.
    expect(restoreCardBox({ part: 1 }, 'part', 2)).toEqual({});
    // Intact card stays intact.
    expect(restoreCardBox({}, 'part', 2)).toEqual({});
  });

  it('detects a card with no intact boxes', () => {
    const b = build();
    const helmKey = `component:${b.components.find(c => c.name === 'Helm')!.id}`;
    b.deckLayout = ensureCardSlot(b.deckLayout!, helmKey);
    expect(shipCardIsDestroyed(b, { [helmKey]: 1 }, helmKey)).toBe(true);
    expect(shipCardIsDestroyed(b, { [helmKey]: 2 }, helmKey)).toBe(true);
    expect(shipCardIsDestroyed(b, {}, helmKey)).toBe(false);
  });

  it('tracks the lowest HP reached and never raises it', () => {
    expect(minHpAfterDamage(undefined, 70)).toBe(70);
    expect(minHpAfterDamage(70, 40)).toBe(40);
    expect(minHpAfterDamage(40, 75)).toBe(40);
    expect(minHpAfterDamage(40, 0)).toBe(0);
  });

  it('separates patched HP from underlying damage at dry dock', () => {
    expect(computeShipPatchDamage({ currentHp: 80, minHp: 30, maxHp: 100 })).toMatchObject({
      currentHp: 80,
      minHp: 30,
      maxHp: 100,
      patchedHp: 50,
      damageHp: 70,
    });
    expect(computeShipPatchDamage({ currentHp: 80, minHp: null, maxHp: 100 })).toMatchObject({
      patchedHp: 0,
      damageHp: 20,
    });
    expect(computeShipPatchDamage({ currentHp: 120, minHp: -5, maxHp: 100 })).toMatchObject({
      currentHp: 100,
      minHp: 0,
      patchedHp: 100,
      damageHp: 100,
    });
  });

  it('repair is available below the 80% cap or when a non-hull box is damaged', () => {
    const b = build();
    const snap = snapshot(b);
    expect(repairHpCap(100)).toBe(80);
    expect(shipHasRepairableDamage(snap, {}, 79, 100)).toBe(true);
    expect(shipHasRepairableDamage(snap, {}, 80, 100)).toBe(false);
    const hullKey = shipHullCardKey(b)!;
    // Hull boxes are dry-dock only, so hull damage alone never enables a field repair.
    expect(shipHasRepairableDamage(snap, { [hullKey]: 1 }, 80, 100)).toBe(false);
    // A destroyed hull still has HP 0, which is repairable in principle; the
    // caller additionally blocks the hull wreck (dry dock only).
    expect(shipHasRepairableDamage(snap, { [hullKey]: shipHullBoxes(b) }, 0, 100)).toBe(true);
    // A damaged non-Hull card enables repair at the HP cap.
    const helmKey = shipHitCards(b).find(card => card.key !== hullKey)!.key;
    expect(shipHasRepairableDamage(snap, { [helmKey]: 1 }, 80, 100)).toBe(true);
    expect(shipRepairableComponentCards(b, { [helmKey]: 1, [hullKey]: 2 }).map(c => c.key)).toEqual([helmKey]);
  });

  it('resolves the 80% cap and the first-repair skill bonus', () => {
    expect(resolveHullRepair({ currentHp: 40, maxHp: 100, rollTotal: 5, skillBonus: 3, bonusUsedThisTurn: false }))
      .toEqual({ newHp: 48, gained: 8, bonusApplied: true, capped: false });
    expect(resolveHullRepair({ currentHp: 40, maxHp: 100, rollTotal: 5, skillBonus: 3, bonusUsedThisTurn: true }))
      .toEqual({ newHp: 45, gained: 5, bonusApplied: false, capped: false });
    // The cap clamps the heal and the bonus is still consumed by the first heal.
    expect(resolveHullRepair({ currentHp: 79, maxHp: 100, rollTotal: 8, skillBonus: 3, bonusUsedThisTurn: false }))
      .toEqual({ newHp: 80, gained: 1, bonusApplied: true, capped: true });
    expect(resolveHullRepair({ currentHp: 80, maxHp: 100, rollTotal: 8, skillBonus: 3, bonusUsedThisTurn: false }))
      .toEqual({ newHp: 80, gained: 0, bonusApplied: false, capped: true });
    // A negative skill never damages the ship.
    expect(resolveHullRepair({ currentHp: 50, maxHp: 100, rollTotal: 1, skillBonus: -5, bonusUsedThisTurn: false }))
      .toEqual({ newHp: 50, gained: 0, bonusApplied: true, capped: false });
  });

  it('counts destroyed boxes for the dry-dock bill', () => {
    expect(destroyedBoxCount({ a: 2, b: 1, c: 0 })).toBe(3);
    expect(destroyedBoxCount({ a: -2, b: 'x' })).toBe(0);
    expect(destroyedBoxCount(null)).toBe(0);
  });
});
