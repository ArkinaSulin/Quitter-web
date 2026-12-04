// src/packages/ships/tests/shipStats.test.ts
// Oracle: the 2026 Spelljammer overhaul rules + the five reference templates
// (Racer, Shuttle, Wasp, Damselfly, Star Moth).
//
//   hullMass  = totalMass x (10% + totalMass / 500)
//   armorMass = totalMass x armor.massPct
//   HP        = (totalMass x 3 + 40) x armor.hpMult
//   accel     = (sails + rudders) / totalMass x 15
//   MC        = x = rudders x 10 / totalMass; x < 1 -> 1/x + 2, else 4 - x
//   effectiveMC = MC + (-1 / 0 / +1) at speeds 0-2 / 3-7 / 8-12, floored at 0
//
// Mass groups round to the nearest whole ton; crew requirements round up
// per component; crew sleep in Deck/Cargo (food & water limits endurance).

import { describe, expect, it } from 'vitest';
import {
  ShipArmor,
  ShipComponent,
  ShipCrew,
  ShipTemplateComponent,
  ShipTemplateWeapon,
  ShipWeapon,
} from '@/types/ship';
import {
  computeAccel,
  computeArmorMass,
  computeBoxGroups,
  computeBuildCost,
  computeCommandBonus,
  computeComponentCrew,
  computeCrewHp,
  computeCrewWeeklyCost,
  computeFullCrew,
  computeHullCost,
  DEFAULT_CREW_STATS,
  computeEffectiveMC,
  computeFittingMass,
  computeHullMass,
  splitHullMass,
  computeMCBands,
  computeMCRaw,
  computeMinCrew,
  computeSailRudderCrew,
  effectiveSailRudderCounts,
  effectiveRuddersFromTons,
  withEffectiveSailsRudders,
  computeRemainingMass,
  computeCargoCapacity,
  computeShipBuild,
  computeShipHp,
  computeMassBreakdown,
  computeUsedMass,
  computeWeaponCapacity,
  computeWeaponMass,
  computeWeeklyOperationCost,
  canPlaceWeapon,
  crewCheckBonus,
  heroCheckBonus,
  bestCheckBonus,
  captaincyBonus,
  captaincyBonusFor,
  signedBonus,
  ShipBuild,
} from '@/packages/ships/lib/shipStats';

const ARMORS: ShipArmor[] = [
  { id: 'wood', name: 'wood', massPct: 0.0, ac: 15, hpMult: 1 },
  { id: 'ceramic', name: 'ceramic', massPct: 0.05, ac: 13, hpMult: 2 },
  { id: 'plated', name: 'plated', massPct: 0.10, ac: 17, hpMult: 1 },
  { id: 'metal', name: 'metal', massPct: 0.20, ac: 19, hpMult: 1 },
  { id: 'stone', name: 'stone', massPct: 0.30, ac: 17, hpMult: 2 },
];

const COMPONENTS: ShipComponent[] = [
  { id: 'comp-hull', name: 'Hull', mass: 0, crew: 0, cost: 0, hittable: false, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'comp-bridge', name: 'Command bridge', mass: 3, crew: 5, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'comp-sail', name: 'Sail', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-rudder', name: 'Rudder', mass: 1.5, crew: 0.5, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-reinforcement', name: 'Reinforcement', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-cargo', name: 'Cargo', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-quarters', name: 'Crew quarters', mass: 1, crew: 5, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'comp-weapon-capacity', name: 'Weapon capacity', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'acc-ram', name: 'Ram', mass: 5, crew: 0, cost: 5000, hittable: true, builtIn: false, canCombine: true, dt: 15 },
  { id: 'acc-low-visibility', name: 'Low visibility', mass: 0, crew: 0, cost: 2000, hittable: false, builtIn: false, canCombine: true, dt: 15 },
];

const WEAPONS: ShipWeapon[] = [
  { id: 'wpn-ballista', name: 'ballista_light', mass: 1, damage: '2d10', minRange: 0, range: 3, maxRange: 10, reloadSteps: 2,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, dt: 15, crew: 2, cost: 500, ammoCost: 1, },
  { id: 'wpn-catapult', name: 'catapult_medium', mass: 2, damage: '5d10', minRange: 0, range: 4, maxRange: 16, reloadSteps: 5,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, dt: 15, crew: 4, cost: 800, ammoCost: null, },
  { id: 'wpn-claws', name: 'scorpion_claws', mass: 0, damage: '3d10', minRange: 0, range: 1, maxRange: 1, reloadSteps: 1,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, dt: 15, crew: 1, cost: 0, ammoCost: null },
  { id: 'wpn-heavy-ram', name: 'heavy_ram', mass: 3, damage: '6d10', minRange: 0, range: 1, maxRange: 1, reloadSteps: 1,
    maxTargets: 1, numberOfAttacks: 1, grapple: false, ramType: 'none' as const, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10, onSaveHalfOrNeg: true, dt: 15, crew: 3, cost: 0, ammoCost: null },
];

const ARMOR = (id: string) => ARMORS.find(a => a.id === id)!;
const acc = (id: string, count = 1): ShipTemplateComponent => ({ componentId: id, count });
const wpn = (weaponId: string, count = 1, id = weaponId): ShipTemplateWeapon => ({ id, weaponId, count });

function buildBase(opts: {
  armorId: string;
  totalMass: number;
  helm?: number;
  commandBridge?: number;
  sails?: number;
  rudders?: number;
  reinforcement?: number;
  weaponCapacity?: number;
  atmosphericSpeed?: number;
  damageThreshold?: number;
  cargoArea?: number;
  optionalComponents?: ShipTemplateComponent[];
  weapons?: ShipTemplateWeapon[];
}): ShipBuild {
  return {
    armor: ARMOR(opts.armorId),
    components: COMPONENTS,
    weaponsCatalog: WEAPONS,
    totalMass: opts.totalMass,
    helm: opts.helm ?? 1,
    commandBridge: opts.commandBridge ?? 0,
    sails: opts.sails ?? 0,
    rudders: opts.rudders ?? 0,
    reinforcement: opts.reinforcement ?? 0,
    weaponCapacity: opts.weaponCapacity,
    atmosphericSpeed: opts.atmosphericSpeed,
    damageThreshold: opts.damageThreshold,
    cargoArea: opts.cargoArea ?? 0,
    templateComponents: opts.optionalComponents ?? [],
    templateWeapons: opts.weapons ?? [],
  };
}

// --- Reference templates ----------------------------------------------------

const racer = () => buildBase({
  armorId: 'wood', totalMass: 10, helm: 1, sails: 2, rudders: 4, cargoArea: 0,
});

const shuttle = () => buildBase({
  armorId: 'wood', totalMass: 10, helm: 1, sails: 1, rudders: 1, cargoArea: 1,
});

const wasp = () => buildBase({
  armorId: 'wood', totalMass: 20, helm: 1, sails: 1, rudders: 6, weaponCapacity: 1, cargoArea: 3,
  weapons: [wpn('wpn-ballista', 1)],
});

const damselfly = () => buildBase({
  armorId: 'metal', totalMass: 30, helm: 1, sails: 7, rudders: 3, weaponCapacity: 3, cargoArea: 1,
  weapons: [wpn('wpn-catapult', 1, 'Fore'), wpn('wpn-ballista', 1, 'Left')],
});

const starMoth = () => buildBase({
  armorId: 'ceramic', totalMass: 60, helm: 1, commandBridge: 1, sails: 2, rudders: 18, weaponCapacity: 4, cargoArea: 2,
  weapons: [wpn('wpn-ballista', 4)],
});

describe('hull + armor mass', () => {
  it('hull mass uses totalMass x (10% + totalMass / 500)', () => {
    expect(computeHullMass(10)).toBeCloseTo(1.2, 6);
    expect(computeHullMass(20)).toBeCloseTo(2.8, 6);
    expect(computeHullMass(30)).toBeCloseTo(4.8, 6);
    expect(computeHullMass(60)).toBeCloseTo(13.2, 6);
  });

  it('splitHullMass puts a one-point hull into the Hull (no Deck card)', () => {
    expect(splitHullMass(0)).toEqual({ hull: 0, deck: 0 });
    expect(splitHullMass(1)).toEqual({ hull: 1, deck: 0 });
    expect(splitHullMass(2)).toEqual({ hull: 1, deck: 1 });
    expect(splitHullMass(3)).toEqual({ hull: 2, deck: 1 });
    expect(splitHullMass(10)).toEqual({ hull: 8, deck: 2 });
  });

  it('rounds hull mass to the nearest whole ton (after the deck split)', () => {
    // A one-point hull allocation goes to the Hull, so the Racer has 1 hull / 0 deck.
    expect(computeMassBreakdown(racer()).hull).toBe(1);
    expect(computeMassBreakdown(wasp()).hull).toBe(2);
    expect(computeMassBreakdown(damselfly()).hull).toBe(4);
    expect(computeMassBreakdown(starMoth()).hull).toBe(10);
  });

  it('armor mass is a percentage of total mass and rounds to tons', () => {
    expect(computeArmorMass(buildBase({ armorId: 'wood', totalMass: 100 }))).toBe(0);
    expect(computeArmorMass(buildBase({ armorId: 'ceramic', totalMass: 20 }))).toBe(1);
    expect(computeArmorMass(buildBase({ armorId: 'stone', totalMass: 100 }))).toBe(30);
    expect(computeMassBreakdown(damselfly()).armor).toBe(6);   // Metal 20% of 30
    expect(computeMassBreakdown(starMoth()).armor).toBe(3);    // Ceramic 5% of 60
  });
});

describe('reference template mass', () => {
  it('Racer: 1 hull + 1 helm + 2 sails + 6 rudders = 10', () => {
    const t = computeMassBreakdown(racer());
    expect(t).toMatchObject({
      hull: 1, deck: 0, armor: 0, helm: 1, commandBridge: 0, sails: 2, rudders: 6,
      weapons: 0, reinforcement: 0, optionalComponents: 0, cargo: 0,
      used: 10, remaining: 0,
    });
  });

  it('Shuttle: 1 hull + 1 helm + 1 sail + 2 rudders + 1 cargo = 6 (4t free)', () => {
    const t = computeMassBreakdown(shuttle());
    expect(t).toMatchObject({
      hull: 1, deck: 0, armor: 0, helm: 1, sails: 1, rudders: 2,
      cargo: 1, used: 6, remaining: 4,
    });
  });

  it('Wasp: 2 hull + 1 deck + 1 helm + 1 sail + 9 rudders + 1 weapon + 3 cargo = 18 (2t free)', () => {
    const t = computeMassBreakdown(wasp());
    expect(t).toMatchObject({
      hull: 2, deck: 1, armor: 0, helm: 1, sails: 1, rudders: 9,
      weapons: 1, cargo: 3, used: 18, remaining: 2,
    });
  });

  it('Damselfly: 4 hull + 1 deck + 6 armor + 1 helm + 7 sails + 5 rudders + 3 weapons + 1 cargo = 28 (2t free)', () => {
    const t = computeMassBreakdown(damselfly());
    expect(t).toMatchObject({
      hull: 4, deck: 1, armor: 6, helm: 1, sails: 7, rudders: 5,
      weapons: 3, cargo: 1, used: 28, remaining: 2,
    });
  });

  it('Star Moth: 10 hull + 3 deck + 3 armor + 1 helm + 3 bridge + 2 sails + 27 rudders + 4 weapons + 2 cargo = 55 (5t free)', () => {
    const t = computeMassBreakdown(starMoth());
    expect(t).toMatchObject({
      hull: 10, deck: 3, armor: 3, helm: 1, commandBridge: 3, sails: 2, rudders: 27,
      weapons: 4, cargo: 2, used: 55, remaining: 5,
    });
  });
});

describe('reference template performance', () => {
  const cases = [
    { name: 'Racer', build: racer, accel: 9, mc: 0, hp: 70, ac: 15, minCrew: 4, bands: [0, 0, 1] },
    { name: 'Shuttle', build: shuttle, accel: 3, mc: 3, hp: 70, ac: 15, minCrew: 2, bands: [2, 3, 4] },
    { name: 'Wasp', build: wasp, accel: 5.3, mc: 1, hp: 100, ac: 15, minCrew: 5, bands: [0, 1, 2] },
    { name: 'Damselfly', build: damselfly, accel: 5, mc: 3, hp: 130, ac: 19, minCrew: 5, bands: [2, 3, 4] },
    { name: 'Star Moth', build: starMoth, accel: 5, mc: 1, hp: 440, ac: 13, minCrew: 11, bands: [0, 1, 2] },
  ];

  for (const c of cases) {
    it(`${c.name}: accel ${c.accel}, MC ${c.mc}, HP ${c.hp}, AC ${c.ac}`, () => {
      const build = c.build();
      const stats = computeShipBuild(build);
      expect(computeAccel(build)).toBe(c.accel);
      expect(computeMCRaw(build)).toBe(c.mc);
      expect(stats.shipHp).toBe(c.hp);
      expect(stats.ac).toBe(c.ac);
      expect(stats.minCrew).toBe(c.minCrew);
      expect(stats.mcBands.map(b => b.mc)).toEqual(c.bands);
    });
  }

  it('Star Moth doubles 220 base HP to 440 with Ceramic armor', () => {
    expect(computeShipHp(starMoth())).toBe(440);
  });
});

describe('crew', () => {
  it('minimum crew is one helm plus the shared sail/rudder pool', () => {
    // Shuttle: 1 helm + ceil((1 sail + 2 x 1 rudder) / 4) = 2
    expect(computeMinCrew(shuttle())).toBe(2);

    // Damselfly: 1 helm + ceil((7 sails + 2 x 3 rudders) / 4) = 5
    expect(computeMinCrew(damselfly())).toBe(5);

    // Star Moth: 1 helm + ceil((2 sails + 2 x 18 rudders) / 4) = 11 (bridge excluded)
    expect(computeComponentCrew(starMoth())).toBe(16);
    expect(computeMinCrew(starMoth())).toBe(11);
  });

  it('full crew is max(two shifts, every crew slot)', () => {
    expect(computeFullCrew(shuttle())).toBe(4); // min 2 x2 = 4, slots 2
    expect(computeFullCrew(wasp())).toBe(10); // min 5 x2 = 10, slots 7
    expect(computeFullCrew(damselfly())).toBe(11); // min 5 x2 = 10, slots 11
    expect(computeFullCrew(starMoth())).toBe(24); // min 11 x2 = 22, slots 24
  });

  it('sail and rudder share one crew pool (1 crew = 4 sails or 2 rudders)', () => {
    expect(computeSailRudderCrew(0, 0)).toBe(0);
    expect(computeSailRudderCrew(2, 1)).toBe(1); // the same crew covers both
    expect(computeSailRudderCrew(6, 5)).toBe(4);
    expect(computeSailRudderCrew(1, 0)).toBe(1);
    expect(computeSailRudderCrew(0, 1)).toBe(1);
  });

  it('effective counts allocate spare crew capacity to the other group', () => {
    // One crew on Sail covers 2 sails and also the 1 rudder.
    expect(effectiveSailRudderCounts(2, 1, 1, 0)).toEqual({ sails: 2, rudders: 1 });
    // The same crew placed on Rudder covers 1 rudder and the 2 sails.
    expect(effectiveSailRudderCounts(2, 1, 0, 1)).toEqual({ sails: 2, rudders: 1 });
    // Six sails with one crew leaves two sails uncrewed.
    expect(effectiveSailRudderCounts(6, 5, 1, 0)).toEqual({ sails: 4, rudders: 0 });
    // Two crew cover the two separate groups directly.
    expect(effectiveSailRudderCounts(10, 5, 1, 1)).toEqual({ sails: 4, rudders: 2 });
  });

  it('surviving rudders use ceiling: a rudder dies only at 0 HP', () => {
    // 7 rudders = 10.5 t; one ton destroys no full rudder.
    expect(effectiveRuddersFromTons(7, 1.5, 10.5)).toBe(7);
    expect(effectiveRuddersFromTons(7, 1.5, 9.5)).toBe(7); // 6.33 -> 7
    expect(effectiveRuddersFromTons(7, 1.5, 8.5)).toBe(6); // 5.67 -> 6
    expect(effectiveRuddersFromTons(7, 1.5, 7.5)).toBe(5); // 5 exactly
  });

  it('effective stats recalculate acceleration and MC from manned counts', () => {
    const stats = computeShipBuild(buildBase({
      armorId: 'wood', totalMass: 10, sails: 4, rudders: 2, cargoArea: 0,
    }));
    const full = withEffectiveSailsRudders(stats, 4, 2);
    expect(full.accel).toBe(stats.accel);
    const under = withEffectiveSailsRudders(stats, 2, 1);
    expect(under.accel).toBe(4.5);
    expect(under.mcRaw).toBe(3);
  });

  it('cargo capacity is the allocated hold plus any remaining tonnage', () => {
    expect(computeCargoCapacity(shuttle())).toBe(5);
    expect(computeCargoCapacity(wasp())).toBe(5);
    expect(computeCargoCapacity(racer())).toBe(0);
    expect(computeCargoCapacity(buildBase({ armorId: 'wood', totalMass: 100, cargoArea: 5 }))).toBe(69);
  });

  it('defaults generic crew HP, weekly cost, and stat line', () => {
    expect(DEFAULT_CREW_STATS).toEqual({ str: 12, dex: 14, con: 14, int: 10, wis: 12, cha: 8 });
    expect(computeCrewHp(1)).toBe(10);
    expect(computeCrewHp(3)).toBe(24);
  });

  it('generic crew add the CrewSkill feat; heroes do not', () => {
    const actor = { level: 1, str: 12, dex: 14, con: 14, int: 10, wis: 12, cha: 8 };
    expect(crewCheckBonus(actor, 'dex')).toBe(6);
    expect(crewCheckBonus(actor, 'wis')).toBe(5);
    expect(crewCheckBonus(actor, 'int')).toBe(4);
    expect(crewCheckBonus(actor, 'con')).toBe(6);
    expect(crewCheckBonus(actor, 'str')).toBe(5);
    expect(heroCheckBonus(actor, 'dex')).toBe(4);
    expect(computeCrewWeeklyCost(1)).toBe(4);
    expect(computeCrewWeeklyCost(3)).toBe(20);
  });

  it('the Helmsman check takes the higher of Wisdom or Intelligence', () => {
    const actor = { level: 1, str: 12, dex: 14, con: 14, int: 10, wis: 16, cha: 8 };
    // Hero: WIS 16 (+3) beats INT 10 (0); proficiency +2.
    expect(bestCheckBonus(actor, ['wis', 'int'])).toBe(5);
    const clever = { ...actor, int: 18 };
    expect(bestCheckBonus(clever, ['wis', 'int'])).toBe(6);
    // Crew keep the +2 CrewSkill.
    expect(bestCheckBonus(actor, ['wis', 'int'], true)).toBe(7);
  });

  it('Captaincy is Int + proficiency - 5 (crew keep CrewSkill)', () => {
    const hero = { level: 1, str: 12, dex: 14, con: 14, int: 14, wis: 12, cha: 8 };
    // INT 14 (+2) + PB 2 - 5 = -1.
    expect(captaincyBonus(hero)).toBe(-1);
    expect(captaincyBonus({ ...hero, int: 18 })).toBe(1);
    // Crew add their CrewSkill +2.
    expect(captaincyBonus(hero, true)).toBe(1);
    expect(captaincyBonusFor(hero, 'cha')).toBe(-4);
    expect(captaincyBonusFor({ ...hero, cha: 18 }, 'cha')).toBe(1);
    expect(captaincyBonusFor({ ...hero, cha: 18 }, 'int')).toBe(-1);
    // Display never doubles the sign.
    expect(signedBonus(-1)).toBe('-1');
    expect(signedBonus(0)).toBe('0');
    expect(signedBonus(3)).toBe('+3');
  });

  it('weekly operation cost is 0.4% of ship cost plus roster weekly pay', () => {
    const b = buildBase({ armorId: 'wood', totalMass: 40 });
    const crew: ShipCrew = {
      id: 'crew-1', name: null, level: 3, hp: 24,
      str: 12, dex: 14, con: 14, int: 10, wis: 14, cha: 10, cost: 20,
    };
    b.crews = [crew];
    expect(computeWeeklyOperationCost(b)).toBe(180); // 40,000 x 0.4% + 20
  });
});

describe('weapons', () => {
  it('large weapons take 2 tons and small weapons 1 ton', () => {
    expect(computeWeaponMass(damselfly())).toBe(3);
    expect(computeWeaponMass(starMoth())).toBe(4);
    expect(computeMassBreakdown(damselfly()).weapons).toBe(3);
  });

  it('counts the allocated capacity even when fewer weapons are placed', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 20, weaponCapacity: 4,
      weapons: [wpn('wpn-ballista', 1)],
    });
    expect(computeWeaponMass(b)).toBe(1);
    expect(computeWeaponCapacity(b)).toBe(4);
    expect(computeMassBreakdown(b).weapons).toBe(4);
    expect(computeShipBuild(b).weaponPlacedTons).toBe(1);
    expect(computeShipBuild(b).weaponCapacity).toBe(4);
  });

  it('falls back to placed tons when no capacity is authored', () => {
    const b = buildBase({ armorId: 'wood', totalMass: 20, weapons: [wpn('wpn-ballista', 2)] });
    expect(computeWeaponCapacity(b)).toBe(2);
  });

  it('detects when a weapon does not fit the capacity', () => {
    expect(canPlaceWeapon(3, 4, 1)).toBe(true);
    expect(canPlaceWeapon(3, 4, 2)).toBe(false);
  });

  it('uses the authored weapon mass for ship mass', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 20, weaponCapacity: 3,
      weapons: [wpn('wpn-heavy-ram', 1, 'Ram')],
    });
    expect(computeWeaponMass(b)).toBe(3);
    expect(computeMassBreakdown(b).weapons).toBe(3);
  });

});

describe('HP', () => {
  it('is totalMass x 3 + 40', () => {
    expect(computeShipHp(buildBase({ armorId: 'wood', totalMass: 20 }))).toBe(100);
    expect(computeShipHp(buildBase({ armorId: 'wood', totalMass: 100 }))).toBe(340);
  });

  it('armor doubles HP for ceramic and stone', () => {
    expect(computeShipHp(buildBase({ armorId: 'ceramic', totalMass: 20 }))).toBe(200);
    expect(computeShipHp(buildBase({ armorId: 'stone', totalMass: 100 }))).toBe(680);
    expect(computeShipHp(buildBase({ armorId: 'metal', totalMass: 100 }))).toBe(340);
  });
});

describe('acceleration', () => {
  it('is (sails + rudders) / totalMass x 15, one decimal', () => {
    expect(computeAccel(buildBase({ armorId: 'wood', totalMass: 20, sails: 1, rudders: 6 }))).toBe(5.3);
    expect(computeAccel(racer())).toBe(9);
    expect(computeAccel(shuttle())).toBe(3);
    expect(computeAccel(buildBase({ armorId: 'wood', totalMass: 20 }))).toBe(0);
  });

  it('uses the cargo-simulation performance mass when provided', () => {
    const b = buildBase({ armorId: 'wood', totalMass: 20, sails: 1, rudders: 6 });
    expect(computeAccel({ ...b, performanceMass: 10 })).toBe(10.5);
    expect(computeMCRaw({ ...b, performanceMass: 40 })).toBe(2.5);
  });
});

describe('MC', () => {
  it('uses x = rudders x 10 / totalMass and clamps at 0', () => {
    expect(computeMCRaw(shuttle())).toBe(3);        // x = 1 -> 4 - 1
    expect(computeMCRaw(wasp())).toBe(1);          // x = 3 -> 4 - 3
    expect(computeMCRaw(damselfly())).toBe(3);     // x = 1 -> 4 - 1
    expect(computeMCRaw(starMoth())).toBe(1);      // x = 3 -> 4 - 3
    expect(computeMCRaw(racer())).toBe(0);         // x = 4 -> 4 - 4
    expect(computeMCRaw(buildBase({ armorId: 'wood', totalMass: 100, rudders: 3 }))).toBe(5.3); // x = 0.3
  });

  it('clamps negative raw MC at 0', () => {
    const heavyRudder = buildBase({ armorId: 'wood', totalMass: 10, rudders: 5 }); // x = 5 -> -1
    expect(computeMCRaw(heavyRudder)).toBe(0);
  });

  it('cannot turn without a rudder', () => {
    expect(computeMCRaw(buildBase({ armorId: 'wood', totalMass: 20, rudders: 0 }))).toBe(Number.POSITIVE_INFINITY);
    expect(computeEffectiveMC(buildBase({ armorId: 'wood', totalMass: 20, rudders: 0 }), 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('effective MC adds the speed band modifier and floors at 0', () => {
    const b = racer(); // raw 0
    expect(computeEffectiveMC(b, 0)).toBe(0);
    expect(computeEffectiveMC(b, 2)).toBe(0);
    expect(computeEffectiveMC(b, 3)).toBe(0);
    expect(computeEffectiveMC(b, 7)).toBe(0);
    expect(computeEffectiveMC(b, 8)).toBe(1);
    expect(computeEffectiveMC(b, 12)).toBe(1);
  });

  it('reports the three speed bands', () => {
    expect(computeMCBands(racer()).map(b => b.mc)).toEqual([0, 0, 1]);
    expect(computeMCBands(shuttle()).map(b => b.mc)).toEqual([2, 3, 4]);
    expect(computeMCBands(wasp()).map(b => b.mc)).toEqual([0, 1, 2]);
  });
});

describe('hit boxes', () => {
  it('matches the Wasp mass row', () => {
    const byId = Object.fromEntries(computeBoxGroups(wasp()).map(g => [g.id, g]));
    expect(byId.hull.boxes).toBe(2);
    expect(byId.deck.boxes).toBe(1);
    expect(byId.hull.safe).toBe(true);
    expect(byId.helm.boxes).toBe(1);
    expect(byId.sails.boxes).toBe(1);
    expect(byId.rudders.boxes).toBe(9);
    expect(byId.weapons.boxes).toBe(1);
    expect(byId.cargo.boxes).toBe(3);
    expect(byId.reserve.boxes).toBe(2);
  });

  it('treats hull boxes as hittable when the catalog hull is hittable', () => {
    const b = wasp();
    b.components = b.components.map(c => c.name === 'Hull' ? { ...c, hittable: true } : c);
    const byId = Object.fromEntries(computeBoxGroups(b).map(g => [g.id, g]));
    expect(byId.hull.safe).toBe(false);
  });

  it('armor takes safe boxes for heavier armors', () => {
    const byId = Object.fromEntries(computeBoxGroups(damselfly()).map(g => [g.id, g]));
    expect(byId.armor.boxes).toBe(6);
    expect(byId.armor.safe).toBe(true);
    expect(byId.hull.boxes).toBe(4);
    expect(byId.deck.boxes).toBe(1);
  });

  it('shows unfurnished mass as reserve', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 20, sails: 4, rudders: 2, cargoArea: 2,
    });
    const byId = Object.fromEntries(computeBoxGroups(b).map(g => [g.id, g]));
    expect(byId.reserve.boxes).toBe(7); // 20 - (3 hull+deck +1 helm +4 sails +3 rudders +2 cargo)
  });
});

describe('mass helpers + overload', () => {
  it('reports used/remaining/fitting in whole tons', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 20, sails: 4, rudders: 2, cargoArea: 2,
    });
    expect(computeUsedMass(b)).toBe(13);       // 3 hull+deck + 1 helm + 4 sails + 3 rudders + 2 cargo
    expect(computeRemainingMass(b)).toBe(7);
    expect(computeFittingMass(b)).toBe(10);
  });

  it('surfaces overload as negative remaining mass', () => {
    const b = buildBase({ armorId: 'stone', totalMass: 20, sails: 10, rudders: 4, cargoArea: 10 });
    expect(computeRemainingMass(b)).toBeLessThan(0);
    expect(computeShipBuild(b).overload).toBe(true);
  });
});

describe('command bridge', () => {
  it('adds +5 command per bridge', () => {
    expect(computeCommandBonus(starMoth())).toBe(5);
    expect(computeCommandBonus(buildBase({ armorId: 'wood', totalMass: 20, commandBridge: 2 }))).toBe(10);
  });
});

describe('build cost', () => {
  it('sums hull + weapon + optional component costs', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 40,
      weapons: [wpn('wpn-ballista', 2), wpn('wpn-catapult', 1)],
      optionalComponents: [acc('acc-ram')],
    });
    expect(computeHullCost(40)).toBe(40000);
    expect(computeBuildCost(b)).toBe(46800); // hull 40A-1000 + 2A-500 + 800 + 5000
  });

  it('includes the first helm in hull price and charges only extra helms', () => {
    const b = buildBase({ armorId: 'wood', totalMass: 20, helm: 2 });
    b.components = b.components.map(c => c.name === 'Helm' ? { ...c, cost: 500 } : c);
    expect(computeBuildCost(b)).toBe(20500); // hull 20,000 + one extra helm 500
  });
});

describe('computeShipBuild aggregate', () => {
  it('returns the full mass-first stat block', () => {
    const b = buildBase({
      armorId: 'wood', totalMass: 20, sails: 4, rudders: 2, cargoArea: 2,
    });
    const s = computeShipBuild(b);
    expect(s.totalMass).toBe(20);
    expect(s.hullMass).toBe(2);
    expect(s.hullMassExact).toBeCloseTo(2.8, 6);
    expect(s.deckMass).toBe(1);
    expect(s.armorMass).toBe(0);
    expect(s.fittingMass).toBe(10);
    expect(s.usedMass).toBe(13);
    expect(s.remainingMass).toBe(7);
    expect(s.overload).toBe(false);
    expect(s.crew).toBe(0);
    expect(s.minCrew).toBe(3);
    expect(s.fullCrew).toBe(6);
    expect(s.ac).toBe(15);
    expect(s.shipHp).toBe(100);
    expect(s.accel).toBe(4.5);
    expect(s.atmosphericSpeed).toBe(4); // 0 = acceleration, floored
    expect(s.damageThreshold).toBe(15);
    expect(s.mcRaw).toBe(3);
    expect(s.mcBands.map(b => b.mc)).toEqual([2, 3, 4]);
    expect(s.commandBonus).toBe(0);
    expect(s.massBreakdown.used).toBe(13);
    expect(s.boxGroups.length).toBeGreaterThan(0);
  });

  it('passes authored atmospheric speed and damage threshold through', () => {
    const s = computeShipBuild(buildBase({
      armorId: 'wood', totalMass: 20, atmosphericSpeed: 6, damageThreshold: 20,
    }));
    expect(s.atmosphericSpeed).toBe(6);
    expect(s.damageThreshold).toBe(20);
  });
});
