import { describe, it, expect } from 'vitest';
import {
  computeRowCapacity,
  computeTotalAttacks,
  computeAttackCount,
  determineCombatPosition,
  determineRetaliationPosition,
  getEffectiveCombatPosition,
  isInFrontArc,
  rollD20,
  rollDamage,
  rollDamageDetailed,
  resolveCombatSequence,
  suppressRetaliation,
  combatRollMode,
  attachedDefenderHeroShare,
} from '@/packages/combat/lib/unitCombat';
import { canMeleeTarget } from '@/packages/movement';
import { Unit, Hex, Formation, UnitEffect } from '@/types/gameProtocol';
import { Walls, WallRollFlags } from '@/packages/movement';
import type { CombatOutcome, AttackerHeroProfile } from '@/packages/combat/lib/unitCombat';

function flagEffect(kind: UnitEffect['kind']): UnitEffect {
  return { key: `eff-${kind}`, kind, name: kind, color: '#ffffff', dice: '0', duration: 3, turnsLeft: 3 };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'u1',
    scenarioId: 's1',
    templateId: null,
    unitName: 'Test Unit',
    raceId: '',
    raceName: '',
    armorName: '',
    mountId: null,
    mountName: '',
    isHero: false,
    attachedToUnitId: null,
    attachedPosition: null,
    currentTroopCount: 20,
    maxTroopCount: 20,
    level: 5,
    troopHp: 10,
    maxUnitHp: 200,
    currentUnitHp: 200,
    isShielded: false,
    baselineAc: 14,
    currentAc: 14,
    weaponString: '',
    movementPoints: 3,
    movementPointsAvailable: 3,
    aggressiveness: 7,
    baseMorale: 7,
    currentMoraleModifier: 0,
    moraleBoost: 0,
    sizeCategory: 100,
    visualScale: 100,
    currentFormation: 'Open Order',
    formationAvailability: [],
    equipCostGp: 0,
    raceIconUrl: '',
    unitTypeIconUrl: '',
    customImageUrl: '',
    canCharge: false,
    ignoreMoraleChecks: false,
    hex: { q: 0, r: 0, s: 0 },
    facing: 0,
    team: 'blue',
    hidden: false,
    isDeleted: false,
    isCharging: false,
    chargeDistance: 0,
    commandSeq: 0,
    organizationLevel: 1,
    actionsAvailable: 1,
    attacksUsed: 0,
    archerReactionUsed: false,
    pursuitUsed: false,
    heroicInspirationActive: false,
    activeWeaponIndex: 0,
    strSav: 0,
    dexSav: 0,
    conSav: 0,
    intSav: 0,
    wisSav: 0,
    chaSav: 0,
    str: 0,
    dex: 0,
    con: 0,
    int: 0,
    wis: 0,
    cha: 0,
    ...overrides,
  };
}

function seededRng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0x100000000;
  };
}

describe('computeRowCapacity', () => {
  it('returns 10 for Medium (100) with default multiplier', () => expect(computeRowCapacity(100, 1)).toBe(10));
  it('returns 5 for Large (200) with multiplier 1', () => expect(computeRowCapacity(200, 1)).toBe(5));
  it('returns 2 for Huge (300) with multiplier 1', () => expect(computeRowCapacity(300, 1)).toBe(2));
  it('returns 1 for Gargantuan (400) with multiplier 1', () => expect(computeRowCapacity(400, 1)).toBe(1));
  it('returns 10 for Small (75) with multiplier 1', () => expect(computeRowCapacity(75, 1)).toBe(10));
  it('applies row cap multiplier', () => {
    expect(computeRowCapacity(100, 2)).toBe(20);
    expect(computeRowCapacity(100, 3)).toBe(30);
    expect(computeRowCapacity(200, 2)).toBe(10);
    expect(computeRowCapacity(400, 2)).toBe(2);
  });
  it('clamps to size category ranges', () => {
    expect(computeRowCapacity(199, 1)).toBe(10);
    expect(computeRowCapacity(299, 1)).toBe(5);
    expect(computeRowCapacity(399, 1)).toBe(2);
  });
});

describe('computeTotalAttacks', () => {
  it('multiplies row capacity by number of attacks', () => {
    expect(computeTotalAttacks(10, 1)).toBe(10);
    expect(computeTotalAttacks(10, 2)).toBe(20);
    expect(computeTotalAttacks(5, 1)).toBe(5);
  });
  it('returns 0 for 0 capacity or 0 attacks', () => {
    expect(computeTotalAttacks(0, 10)).toBe(0);
    expect(computeTotalAttacks(10, 0)).toBe(0);
  });
});

describe('isInFrontArc', () => {
  it('returns true for a hex in the front arc facing 0', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 0, { q: 0, r: -1, s: 1 })).toBe(true);
  });
  it('returns true for the other front hex facing 0', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 0, { q: 1, r: -1, s: 0 })).toBe(true);
  });
  it('returns false for a rear hex', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 0, { q: 0, r: 1, s: -1 })).toBe(false);
  });
  it('returns false for a flank hex', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 0, { q: -1, r: 0, s: 1 })).toBe(false);
  });
  it('returns false for non-adjacent hex', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 0, { q: 5, r: -2, s: -3 })).toBe(false);
  });
  it('works with different facing', () => {
    expect(isInFrontArc({ q: 0, r: 0, s: 0 }, 2, { q: 1, r: 0, s: -1 })).toBe(true);
  });
});

describe('determineCombatPosition', () => {
  const center: Hex = { q: 0, r: 0, s: 0 };

  it('returns front when attacker is in front kill zone (facing 0 = up)', () => {
    const frontHex: Hex = { q: 0, r: -1, s: 1 };
    expect(determineCombatPosition(frontHex, center, 0)).toBe('front');
  });

  it('returns rear when attacker is behind defender', () => {
    const rearHex: Hex = { q: 0, r: 1, s: -1 };
    expect(determineCombatPosition(rearHex, center, 0)).toBe('rear');
  });

  it('returns flank when attacker is on the side', () => {
    const flankHex: Hex = { q: -1, r: 0, s: 1 };
    expect(determineCombatPosition(flankHex, center, 0)).toBe('flank');
    const flankHex2: Hex = { q: 1, r: 0, s: -1 };
    expect(determineCombatPosition(flankHex2, center, 0)).toBe('flank');
  });

  it('works with different facing', () => {
    const frontForFacing1: Hex = { q: 1, r: 0, s: -1 };
    expect(determineCombatPosition(frontForFacing1, center, 1)).toBe('front');
    const rearForFacing1: Hex = { q: -1, r: 0, s: 1 };
    expect(determineCombatPosition(rearForFacing1, center, 1)).toBe('rear');
  });

  it('returns front for non-adjacent hex (fallback)', () => {
    const farHex: Hex = { q: 5, r: -2, s: -3 };
    expect(determineCombatPosition(farHex, center, 0)).toBe('front');
  });
});

describe('melee arc-validation frame of reference', () => {
  // Matches migration 027's Close Order row: melee into front only.
  const closeOrder: Formation = {
    id: 'co',
    name: 'Close Order',
    melee_ac_modifier: 0,
    range_ac_modifier: 0,
    movement_multiplier: 1,
    attack_modifier: 0,
    morale_modifier: 0,
    row_capacity_multiplier: 1,
    attack_capacity_multiplier: 1,
    melee_target_arcs: ['front'],
    ranged_target_arcs: ['front', 'flank', 'rear'],
    threat_arcs: ['front', 'flank'],
    double_threat_arcs: ['rear'],
    retaliate_arcs: { front: 'full', flank: 'rows', rear: 'none' },
    retaliate_vs_ranged: false,
    can_charge: true,
    stop_enemy_movement_arcs: ['front'],
    charge_through_arcs: ['flank'],
    be_attacked_melee_modifier: 1,
    be_attacked_range_modifier: 1,
  };

  it('a target in the attacker front arc is meleeable (arcs are attacker-relative)', () => {
    const scoutHex: Hex = { q: 0, r: 0, s: 0 };
    const heroHex: Hex = { q: 0, r: -1, s: 1 }; // in the scout's front arc at facing 0
    const arc = determineCombatPosition(heroHex, scoutHex, 0);
    expect(arc).toBe('front');
    expect(canMeleeTarget(closeOrder, arc)).toBe(true);
  });

  it('uses the attacker facing, not the target facing, for the arc', () => {
    const scoutHex: Hex = { q: 0, r: 0, s: 0 };
    const heroHex: Hex = { q: 1, r: -1, s: 0 }; // right-front of the scout (facing 0)
    // Correct frame: target relative to the ATTACKER (scout) - front, meleeable.
    expect(determineCombatPosition(heroHex, scoutHex, 0)).toBe('front');
    expect(canMeleeTarget(closeOrder, determineCombatPosition(heroHex, scoutHex, 0))).toBe(true);
    // The old code passed the target's facing, making the hero's orientation decide
    // the result - a hero facing away could show 'flank' and wrongly block the attack.
    expect(determineCombatPosition(heroHex, scoutHex, 2)).toBe('flank');
  });
});

describe('determineRetaliationPosition', () => {
  it('passes through front, flank, rear for normal formations', () => {
    expect(determineRetaliationPosition('Open Order', 'front')).toBe('front');
    expect(determineRetaliationPosition('Close Order', 'flank')).toBe('flank');
    expect(determineRetaliationPosition('Phalanx', 'rear')).toBe('rear');
  });
  it('returns flank for Scattered regardless of raw position', () => {
    expect(determineRetaliationPosition('Scattered', 'front')).toBe('flank');
    expect(determineRetaliationPosition('Scattered', 'flank')).toBe('flank');
    expect(determineRetaliationPosition('Scattered', 'rear')).toBe('flank');
  });
  it('returns rear for Routed regardless of raw position', () => {
    expect(determineRetaliationPosition('Routed', 'front')).toBe('rear');
    expect(determineRetaliationPosition('Routed', 'flank')).toBe('rear');
    expect(determineRetaliationPosition('Routed', 'rear')).toBe('rear');
  });
  it('returns front for Hero regardless of raw position', () => {
    expect(determineRetaliationPosition('Hero', 'front')).toBe('front');
    expect(determineRetaliationPosition('Hero', 'flank')).toBe('front');
    expect(determineRetaliationPosition('Hero', 'rear')).toBe('front');
  });
});

describe('getEffectiveCombatPosition', () => {
  const hero = { isHero: true, currentFormation: 'Hero' };
  const scattered = { isHero: false, currentFormation: 'Scattered' };
  const routed = { isHero: false, currentFormation: 'Routed' };
  const formed = { isHero: false, currentFormation: 'Open Order' };

  it('hero: all sides are front (no behind)', () => {
    expect(getEffectiveCombatPosition(hero, 'front')).toBe('front');
    expect(getEffectiveCombatPosition(hero, 'flank')).toBe('front');
    expect(getEffectiveCombatPosition(hero, 'rear')).toBe('front');
  });

  it('scattered: all sides are flank', () => {
    expect(getEffectiveCombatPosition(scattered, 'front')).toBe('flank');
    expect(getEffectiveCombatPosition(scattered, 'flank')).toBe('flank');
    expect(getEffectiveCombatPosition(scattered, 'rear')).toBe('flank');
  });

  it('routed: all sides are rear', () => {
    expect(getEffectiveCombatPosition(routed, 'front')).toBe('rear');
    expect(getEffectiveCombatPosition(routed, 'flank')).toBe('rear');
    expect(getEffectiveCombatPosition(routed, 'rear')).toBe('rear');
  });

  it('passes through raw position for formed units', () => {
    expect(getEffectiveCombatPosition(formed, 'front')).toBe('front');
    expect(getEffectiveCombatPosition(formed, 'flank')).toBe('flank');
    expect(getEffectiveCombatPosition(formed, 'rear')).toBe('rear');
  });

  it('treats the Routed formation as routed', () => {
    expect(getEffectiveCombatPosition({ ...formed, currentFormation: 'Routed' }, 'front')).toBe('rear');
  });
});

describe('rollD20', () => {
  it('returns values between 1 and 20', () => {
    const rng = seededRng(42);
    for (let i = 0; i < 100; i++) {
      const roll = rollD20(rng);
      expect(roll).toBeGreaterThanOrEqual(1);
      expect(roll).toBeLessThanOrEqual(20);
    }
  });

  it('is deterministic with same seed', () => {
    const a = rollD20(seededRng(42));
    const b = rollD20(seededRng(42));
    expect(a).toBe(b);
  });
});

describe('rollDamage', () => {
  it('parses simple dice notation', () => {
    const rng = seededRng(99);
    const result = rollDamage('1d8', rng);
    expect(result).toBeGreaterThanOrEqual(1);
    expect(result).toBeLessThanOrEqual(8);
  });

  it('parses dice with bonus', () => {
    const rng = seededRng(99);
    const result = rollDamage('1d6+2', rng);
    expect(result).toBeGreaterThanOrEqual(3);
    expect(result).toBeLessThanOrEqual(8);
  });

  it('parses multiple dice', () => {
    const rng = seededRng(42);
    const result = rollDamage('2d6', rng);
    expect(result).toBeGreaterThanOrEqual(2);
    expect(result).toBeLessThanOrEqual(12);
  });

  it('returns 0 for invalid format', () => {
    expect(rollDamage('invalid', () => 0.5)).toBe(0);
  });

  it('is deterministic with same seed', () => {
    const a = rollDamage('2d6', seededRng(42));
    const b = rollDamage('2d6', seededRng(42));
    expect(a).toBe(b);
  });
});

describe('rollDamageDetailed', () => {
  it('returns faces, bonus and total separately', () => {
    const rng = seededRng(42);
    const { total, faces, bonus } = rollDamageDetailed('2d6+2', rng);
    expect(faces).toHaveLength(2);
    expect(faces.every(f => f >= 1 && f <= 6)).toBe(true);
    expect(bonus).toBe(2);
    expect(total).toBe(faces.reduce((a, b) => a + b, 0) + 2);
  });

  it('returns empty faces and zero total for invalid format', () => {
    const rng = seededRng(42);
    expect(rollDamageDetailed('invalid', rng)).toEqual({ total: 0, faces: [], bonus: 0 });
  });

  it('sums every segment of multi-segment dice (1d4+2d6+3)', () => {
    const { faces, bonus, total } = rollDamageDetailed('1d4+2d6+3', () => 0.5);
    expect(faces).toHaveLength(3); // 1d4 + 2d6
    expect(faces).toEqual([3, 4, 4]); // d4 -> 3; d6 -> 4, 4
    expect(bonus).toBe(3);
    expect(total).toBe(14);
  });

  it('a flat-only string (no die) rolls 0', () => {
    expect(rollDamageDetailed('1', () => 0.5)).toEqual({ total: 0, faces: [], bonus: 0 });
  });
});

describe('dice-only doubling', () => {
  // Force the damage dice to roll a known face: 1d6 with rng() => 0.5 rolls a 4.
  // Defender AC 20: only a natural-20 crit hits, so the volley is a single hit.
  const d6 = { attackBonus: 0, damageDice: '1d6+2', is_reach: false, noRetaliation: true, numberOfAttacks: 1 };
  const def = makeUnit({ id: 'd', unitName: 'Defender', sizeCategory: 100, currentAc: 20, troopHp: 100, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: 0, s: 0 }, facing: 0 });

  function rollOneCrit(isCharging: boolean) {
    // First rng() call is the D20: make it a 20 (crit). Then the damage dice.
    let call = 0;
    const rng = () => (call++ === 0 ? 0.95 : 0.5); // 0.95 -> floor(0.95*20)+1 = 20
    const att = makeUnit({ id: 'a', unitName: 'Attacker', aggressiveness: 7, sizeCategory: 100, currentAc: 10, troopHp: 100, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: -1, s: 1 } });
    return resolveCombatSequence(att, def, d6, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng, isCharging);
  }

  it('crit doubles only the dice, not the bonus (1d6+2, face 4 -> 4x2+2 = 10)', () => {
    const result = rollOneCrit(false);
    expect(result.firstStrikeDamage).toBe(10);
    expect(result.firstStrikeAttacks[0].damageFaces).toEqual([4]);
    expect(result.firstStrikeAttacks[0].rawDamage).toBe(10);
  });

  it('crit + charge quadruples only the dice (1d6+2, face 4 -> 4x4+2 = 18)', () => {
    const result = rollOneCrit(true);
    expect(result.firstStrikeDamage).toBe(18);
    expect(result.firstStrikeAttacks[0].rawDamage).toBe(18);
  });

  it('records base damage faces before doubling', () => {
    const result = rollOneCrit(false);
    expect(result.firstStrikeAttacks[0].damageFaces).toEqual([4]);
  });
});

describe('universal damage floor (>=1)', () => {
  it('a hit with a negative-bonus weapon deals at least 1 (raw stays negative)', () => {
    const weapon = { attackBonus: 0, damageDice: '1d6-4', is_reach: false, noRetaliation: true, numberOfAttacks: 1 };
    const att = makeUnit({ id: 'a', currentAc: 10, troopHp: 100, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: -1, s: 1 } });
    const def = makeUnit({ id: 'd', baselineAc: 5, currentAc: 5, troopHp: 100, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: 0, s: 0 } });
    let call = 0;
    const rng = () => (call++ === 0 ? 0.5 : 0); // d20 = 11 (hit); damage d6 = 1 -> raw -3
    const result = resolveCombatSequence(att, def, weapon, null, 0, 1, 1, 1, 1, 20, false, false, null, null, rng);
    expect(result.firstStrikeDamage).toBe(1);
    expect(result.firstStrikeAttacks[0].rawDamage).toBe(-3);
    expect(result.firstStrikeAttacks[0].actualDamage).toBe(1);
  });
});

describe('resolveCombatSequence', () => {
  // Minimal formation that CAN retaliate vs ranged (allows testing the hero-cap
  // ranged-retaliation path in isolation).
  const retaliateRangedForm: Formation = {
    id: 'rr',
    name: 'Retaliate Ranged',
    melee_ac_modifier: 0,
    range_ac_modifier: 0,
    movement_multiplier: 1,
    attack_modifier: 0,
    morale_modifier: 0,
    row_capacity_multiplier: 1,
    attack_capacity_multiplier: 1,
    melee_target_arcs: ['front', 'flank', 'rear'],
    ranged_target_arcs: ['front', 'flank', 'rear'],
    threat_arcs: ['front', 'flank'],
    double_threat_arcs: [],
    retaliate_arcs: { front: 'full', flank: 'full', rear: 'full' },
    retaliate_vs_ranged: true,
    can_charge: false,
    stop_enemy_movement_arcs: [],
    charge_through_arcs: [],
    be_attacked_melee_modifier: 1,
    be_attacked_range_modifier: 1,
  };
  const attacker = makeUnit({
    id: 'att',
    unitName: 'Attacker',
    aggressiveness: 7,
    sizeCategory: 100,
    currentAc: 14,
    troopHp: 10,
    currentTroopCount: 80,
    maxTroopCount: 80,
    hex: { q: 0, r: -1, s: 1 },
  });

  const defender = makeUnit({
    id: 'def',
    unitName: 'Defender',
    sizeCategory: 100,
    currentAc: 14,
    troopHp: 10,
    currentTroopCount: 80,
    maxTroopCount: 80,
    hex: { q: 0, r: 0, s: 0 },
    facing: 0,
  });

  const aw = { attackBonus: 3, damageDice: '1d8', is_reach: false, numberOfAttacks: 1 };
  const dw = { attackBonus: 2, damageDice: '1d6', is_reach: false, numberOfAttacks: 1 };
  const rowCap = 10;
  const visualDotsPerRow = 20;

  // Helper to call with default extra params
  type WeaponArg = { attackBonus: number; damageDice: string; is_reach: boolean; noRetaliation?: boolean; freeAction?: boolean; numberOfAttacks?: number; range?: number; maxRange?: number; warMachine?: boolean };
  function callCombat(
    att: Unit,
    def: Unit,
    atkW: WeaponArg = aw,
    defW: WeaponArg | null = dw,
    formationAtkMod = 0,
    attackCapMult = 1,
    isRanged = false,
    isRear = false,
    attachedDefHero: { currentAc: number; troopHp: number; share?: number } | null = null,
    attachedAtkHero: { currentAc: number; troopHp: number } | null = null,
    attackerForm: Formation | null = null,
    defenderForm: Formation | null = null,
    opportunityAttack = false,
    attackerHero: AttackerHeroProfile | null = null,
    isCharging = false,
  ) {
    return resolveCombatSequence(
      att, def, atkW, defW,
      formationAtkMod, attackCapMult, attackCapMult,
      rowCap, rowCap, visualDotsPerRow,
      isRanged, isRear, attachedDefHero, attachedAtkHero, seededRng(42), isCharging,
      attackerForm, defenderForm, opportunityAttack, attackerHero,
    );
  }

  it('AGR failure returns no attacks', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const result = callCombat(lowAggrAttacker, defender);
    expect(result.aggrPassed).toBe(false);
    expect(result.aggrRoll).toBeGreaterThan(1);
    expect(result.firstStrikeAttacks).toHaveLength(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('adds the attacker aura to-hit bonus', () => {
    const att = { ...attacker, aggressiveness: 100 };
    const base = resolveCombatSequence(att, defender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7));
    const aura = resolveCombatSequence(att, defender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7), false, null, null, false, null, null, false, undefined, { attack: 2 });
    expect(base.firstStrikeAttacks.length).toBeGreaterThan(0);
    expect(aura.firstStrikeAttacks.map(a => a.attackValue)).toEqual(base.firstStrikeAttacks.map(a => a.attackValue + 2));
  });

  it('adds a flat aura damage bonus per landed hit (never doubled)', () => {
    const att = { ...attacker, aggressiveness: 100 };
    const base = resolveCombatSequence(att, defender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7));
    const aura = resolveCombatSequence(att, defender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7), false, null, null, false, null, null, false, undefined, { damage: 1 });
    // Same rolls => identical hit/miss pattern; each landed hit gains exactly +1
    // (clamped at troop HP, since a crit can already cap).
    base.firstStrikeAttacks.forEach((a, i) => {
      const b = aura.firstStrikeAttacks[i];
      expect(b.isHit).toBe(a.isHit);
      expect(b.actualDamage).toBe(a.isHit ? Math.min(a.actualDamage + 1, defender.troopHp) : 0);
    });
  });

  it('raises the defender AC with a defender aura bonus', () => {    const att = { ...attacker, aggressiveness: 100 };
    const lowAcDefender = { ...defender, currentAc: 2 };
    const base = resolveCombatSequence(att, lowAcDefender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7));
    const aura = resolveCombatSequence(att, lowAcDefender, aw, dw, 0, 1, 1, rowCap, rowCap, visualDotsPerRow, false, false, null, null, seededRng(7), false, null, null, false, null, null, false, undefined, undefined, { ac: 100 });
    const baseHits = base.firstStrikeAttacks.filter(a => a.isHit).length;
    const auraHits = aura.firstStrikeAttacks.filter(a => a.isHit).length;
    expect(baseHits).toBeGreaterThan(0);
    expect(auraHits).toBeLessThan(baseHits); // AC 100 -> only natural-20 crits still land
  });

  it('a war machine makes numberOfAttacks attacks per UNIT (not per troop)', () => {
    // 80 troops x row cap 10 -> a normal weapon would roll 10 x 3 = 30; per-unit = 3.
    const result = callCombat(attacker, defender, { ...aw, numberOfAttacks: 3, warMachine: true });
    expect(result.firstStrikeCount).toBe(3);
    expect(result.firstStrikeAttacks.length).toBe(3);
  });

  it('AGR passes for normal unit with sufficient AGR', () => {
    const result = callCombat(attacker, defender);
    expect(result.aggrPassed).toBe(true);
  });

  it('AGR skips for hero attacker', () => {
    const heroAttacker = { ...attacker, isHero: true, aggressiveness: 1 };
    const result = callCombat(heroAttacker, defender);
    expect(result.aggrPassed).toBe(true);
  });

  it('a pursue (opportunityAttack) skips the internal AGR - it strikes even vs a high-threat target', () => {
    // Low-AGR attacker vs a much scarier (non-routed) defender: the combat AGR
    // would fail (penalty drives it to 0), so a normal attack gets no blows.
    const weakAttacker = { ...attacker, aggressiveness: 1 };
    const scaryDefender = { ...defender, level: 20, sizeCategory: 300, currentTroopCount: 80, maxTroopCount: 80 };
    const normal = callCombat(weakAttacker, scaryDefender, aw, dw, 0, 1, false, false, null, null, null, null, false);
    expect(normal.aggrPassed).toBe(false);
    expect(normal.firstStrikeAttacks).toHaveLength(0);
    // As a pursue/reaction strike the AGR is skipped at the combat layer (the
    // single plain AGR happened at pursuit selection) -> it always strikes.
    const pursue = callCombat(weakAttacker, scaryDefender, aw, dw, 0, 1, false, false, null, null, null, null, true);
    expect(pursue.aggrPassed).toBe(true);
    expect(pursue.firstStrikeAttacks.length).toBeGreaterThan(0);
  });

  it('AGR skips for ranged attacker', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const result = callCombat(lowAggrAttacker, defender, aw, dw, 0, 1, true);
    expect(result.aggrPassed).toBe(true);
  });

  it('AGR skips when target is routed', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const result = callCombat(lowAggrAttacker, { ...defender, currentFormation: 'Routed' });
    expect(result.aggrPassed).toBe(true);
  });

  it('AGR skips for rear attack', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const result = callCombat(lowAggrAttacker, defender, aw, dw, 0, 1, false, true);
    expect(result.aggrPassed).toBe(true);
  });

  it('AGR skips when the attacker has a front-attached hero', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const result = callCombat(lowAggrAttacker, defender, aw, dw, 0, 1, false, false, null, { currentAc: 16, troopHp: 12 });
    expect(result.aggrPassed).toBe(true);
  });

  it('caps a unit\'s attacks when it strikes a lone hero', () => {
    const loneHero = { ...defender, isHero: true };
    const result = callCombat(attacker, loneHero);
    // Base 10 attacks x 0.5 cap = 5.
    expect(result.firstStrikeCount).toBe(5);
    expect(result.firstStrikeCountNote).toContain('50% of troop can reach hero in melee');
  });

  it('does NOT cap a unit\'s ranged attacks when it strikes a lone hero', () => {
    const loneHero = { ...defender, isHero: true };
    const result = callCombat(attacker, loneHero, { ...aw, range: 4, maxRange: 8 }, dw, 0, 1, true);
    // Ranged: every trooper can shoot the hero - no 50% cap.
    expect(result.firstStrikeCount).toBe(10);
    expect(result.firstStrikeCountNote).toBeUndefined();
  });

  it('caps a defender\'s retaliation when a hero attacks it', () => {
    const heroAttacker = { ...attacker, isHero: true };
    const result = callCombat(heroAttacker, defender);
    // Defender strikes back; base 10 attacks x 0.5 cap = 5.
    expect(result.retaliationCount).toBe(5);
    expect(result.retaliationCountNote).toContain('50% of troop can reach hero in melee');
  });

  it('does NOT cap a defender\'s retaliation when a ranged hero attacks it', () => {
    const heroAttacker = { ...attacker, isHero: true };
    // A null defenderForm suppresses ranged retaliation entirely (retaliate_vs_ranged
    // defaults false), so pass a form that CAN retaliate vs ranged to isolate the cap.
    // Hero shoots from range; the defender unit's retaliation is uncapped (ranged).
    const result = callCombat(heroAttacker, defender, { ...aw, range: 4, maxRange: 8 }, dw, 0, 1, true, false, null, null, null, retaliateRangedForm);
    expect(result.retaliationCount).toBe(10);
    expect(result.retaliationCountNote).toBeUndefined();
  });

  it('hero vs hero always attacks at full power (no troop cap on either side)', () => {
    const loneHero = { ...defender, isHero: true };
    const heroAttacker = { ...attacker, isHero: true };
    const result = callCombat(heroAttacker, loneHero);
    // Heroes use weapon numberOfAttacks directly (1 here), never troop-scaled - and
    // never capped by the unit-melee-hero cap.
    expect(result.firstStrikeCount).toBe(1);
    expect(result.firstStrikeCountNote).toBeUndefined();
  });

  it('does not cap attacks when attacking a unit with a front-attached hero (hero_attack_split handles it)', () => {
    const result = callCombat(attacker, defender, aw, dw, 0, 1, false, false, { currentAc: 16, troopHp: 12 }, null);
    expect(result.firstStrikeCount).toBe(10);
  });

  it('hero attacker uses weapon numberOfAttacks directly, not scaled', () => {
    const heroAttacker = { ...attacker, isHero: true };
    const result = callCombat(heroAttacker, defender, { ...aw, numberOfAttacks: 1 });
    expect(result.firstStrikeCount).toBe(1);
  });

  it('hero attacker with a weapon of numberOfAttacks 3 makes 3 attacks', () => {
    const heroAttacker = { ...attacker, isHero: true };
    const result = callCombat(heroAttacker, defender, { ...aw, numberOfAttacks: 3 });
    expect(result.firstStrikeCount).toBe(3);
  });

  it('non-hero attack count scales with weapon numberOfAttacks', () => {
    const result = callCombat(attacker, defender, { ...aw, numberOfAttacks: 2 });
    // min(80, 10 * 1) * 2 = 20
    expect(result.firstStrikeCount).toBe(20);
  });

  it('attack count caps at currentTroopCount', () => {
    const fewTroops = { ...attacker, currentTroopCount: 5, maxTroopCount: 5 };
    const result = callCombat(fewTroops, defender);
    // min(5, 10*1) * 1 = 5
    expect(result.firstStrikeCount).toBe(5);
  });

  it('applies attack capacity multiplier to attack count', () => {
    const result = callCombat(attacker, defender, aw, dw, 0, 2);
    // min(80, 10*2) * 1 = 20
    expect(result.firstStrikeCount).toBe(20);
  });

  it('ranged attack strikes first and provokes no retaliation', () => {
    const result = callCombat(attacker, defender, aw, dw, 0, 1, true);
    expect(result.aggrPassed).toBe(true);
    expect(result.strikerFirst).toBe('attacker');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationCount).toBe(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('reach defender cannot strike first or retaliate against a ranged attack', () => {
    const noReach = { ...aw, is_reach: false };
    const withReach = { ...dw, is_reach: true };
    const result = callCombat(attacker, defender, noReach, withReach, 0, 1, true);
    expect(result.strikerFirst).toBe('attacker');
    expect(result.retaliationCount).toBe(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('long-range shots beyond the weapon range are made at disadvantage (roll two, take lower)', () => {
    // Hero attacker at distance 4, weapon range 2 / maxRange 6 -> disadvantage.
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const farDefender = { ...defender, hex: { q: 0, r: -4, s: 4 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.3]; // roll1 = 15, roll2 = 7 -> taken 7
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, farDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeAttacks).toHaveLength(1);
    expect(result.firstStrikeAttacks[0].roll).toBe(7); // min(15, 7)
    expect(result.firstStrikeAttacks[0].isHit).toBe(false); // 7 + 0 < AC 10
    expect(result.firstStrikeAttacks[0].dicePair).toEqual([7, 15]); // [taken, discarded]
  });

  it('shots within range are not disadvantaged', () => {
    // Distance 1 <= range 2 -> a single roll, normal hit.
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.5]; // single roll = 15 -> hit; 0.5 feeds the damage roll
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeAttacks).toHaveLength(1);
    expect(result.firstStrikeAttacks[0].roll).toBe(15);
    expect(result.firstStrikeAttacks[0].isHit).toBe(true); // 15 + 0 >= AC 10
    expect(result.firstStrikeAttacks[0].dicePair).toBeUndefined(); // no disadvantage pair
  });

  it('a climb (vertical-adjusted distance) pushes a shot into the long-range band', () => {
    // Horizontal 1 (within range 2) but a climb makes the effective distance 4.
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.3]; // roll1 = 15, roll2 = 7 -> taken 7
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng, false, null, null, false, null, null, false, 4);
    expect(result.firstStrikeAttacks[0].roll).toBe(7); // disadvantaged
    expect(result.firstStrikeAttacks[0].dicePair).toEqual([7, 15]);
  });

  it('shooting down (shorter vertical-adjusted distance) removes the long-range band', () => {
    // Horizontal 4 (beyond range 2, within maxRange 6) but downhill effective 1.
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const farDefender = { ...defender, hex: { q: 0, r: -4, s: 4 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.5];
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, farDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng, false, null, null, false, null, null, false, 1);
    expect(result.firstStrikeAttacks[0].roll).toBe(15); // normal roll
    expect(result.firstStrikeAttacks[0].dicePair).toBeUndefined();
  });

  it('a melee-range weapon thrown beyond reach (range 1, maxRange 3) is disadvantaged', () => {
    // Distance 2 > range 1, <= maxRange 3 -> disadvantage (two rolls, take lower).
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const midDefender = { ...defender, hex: { q: 0, r: -2, s: 2 }, currentAc: 10 };
    const thrownWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 1, maxRange: 3 };
    const seq = [0.7, 0.3]; // roll1 = 15, roll2 = 7 -> taken 7
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, midDefender, thrownWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeAttacks).toHaveLength(1);
    expect(result.firstStrikeAttacks[0].roll).toBe(7); // min(15, 7)
    expect(result.firstStrikeAttacks[0].isHit).toBe(false); // 7 + 0 < AC 10
  });

  it('an advantage effect on the attacker rolls two d20 and takes the higher', () => {
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 }, effects: [flagEffect('advantage')] };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.3, 0.7]; // roll1 = 7, roll2 = 15 -> taken 15
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeAttacks[0].roll).toBe(15); // max(7, 15)
    expect(result.firstStrikeAttacks[0].dicePair).toEqual([15, 7]); // [taken, discarded]
    expect(result.firstStrikeAttacks[0].rollMode).toBe('advantage');
    expect(result.firstStrikeRoll.mode).toBe('advantage');
    expect(result.firstStrikeRoll.note).toContain('advantage effect');
  });

  it('a disadvantage effect on the attacker rolls two d20 and takes the lower', () => {
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 }, effects: [flagEffect('disadvantage')] };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.3]; // roll1 = 15, roll2 = 7 -> taken 7
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeAttacks[0].roll).toBe(7); // min(15, 7)
    expect(result.firstStrikeAttacks[0].dicePair).toEqual([7, 15]);
    expect(result.firstStrikeRoll.mode).toBe('disadvantage');
  });

  it('grant_advantage on the target gives the attacker advantage', () => {
    const granted = { ...defender, effects: [flagEffect('grant_advantage')] };
    const result = callCombat(attacker, granted);
    expect(result.firstStrikeRoll.mode).toBe('advantage');
    expect(result.firstStrikeAttacks.every(a => a.rollMode === 'advantage')).toBe(true);
  });

  it('grant_disadvantage on the target gives the attacker disadvantage', () => {
    const granted = { ...defender, effects: [flagEffect('grant_disadvantage')] };
    const result = callCombat(attacker, granted);
    expect(result.firstStrikeRoll.mode).toBe('disadvantage');
  });

  it('any advantage cancels any disadvantage back to a normal roll', () => {
    const cancellingTarget = { ...defender, effects: [flagEffect('grant_advantage')] };
    const disadvantagedAttacker = { ...attacker, effects: [flagEffect('disadvantage')] };
    const result = callCombat(disadvantagedAttacker, cancellingTarget);
    expect(result.firstStrikeRoll.mode).toBe('normal');
    expect(result.firstStrikeRoll.cancelled).toBe(true);
    expect(result.firstStrikeRoll.note).toContain('cancelled');
    expect(result.firstStrikeAttacks.every(a => a.dicePair === undefined)).toBe(true);
  });

  it('advantage cancels the long-range band back to a normal roll', () => {
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 }, effects: [flagEffect('advantage')] };
    const farDefender = { ...defender, hex: { q: 0, r: -4, s: 4 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.5]; // single roll = 15 -> hit; 0.5 feeds the damage roll
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, farDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng);
    expect(result.firstStrikeRoll.mode).toBe('normal');
    expect(result.firstStrikeRoll.cancelled).toBe(true);
    expect(result.firstStrikeAttacks[0].roll).toBe(15);
    expect(result.firstStrikeAttacks[0].dicePair).toBeUndefined();
  });

  it('an indirect shot (blocked line) rolls the attacker at disadvantage', () => {
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 } };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.3]; // roll1 = 15, roll2 = 7 -> taken 7
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng, false, null, null, false, null, null, true);
    expect(result.firstStrikeAttacks).toHaveLength(1);
    expect(result.firstStrikeAttacks[0].roll).toBe(7); // min(15, 7)
    expect(result.firstStrikeAttacks[0].dicePair).toEqual([7, 15]);
    expect(result.firstStrikeRoll.mode).toBe('disadvantage');
    expect(result.firstStrikeRoll.note).toContain('indirect shot');
  });

  it('advantage cancels an indirect shot back to a normal roll', () => {
    const heroAttacker = { ...attacker, isHero: true, hex: { q: 0, r: 0, s: 0 }, effects: [flagEffect('advantage')] };
    const nearDefender = { ...defender, hex: { q: 0, r: -1, s: 1 }, currentAc: 10 };
    const rangedWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1, range: 2, maxRange: 6 };
    const seq = [0.7, 0.5]; // single roll = 15 -> hit; 0.5 feeds the damage roll
    const rng = () => seq.shift() ?? 0.5;
    const result = resolveCombatSequence(heroAttacker, nearDefender, rangedWeapon, null, 0, 1, 1, 10, 10, 20, true, false, null, null, rng, false, null, null, false, null, null, true);
    expect(result.firstStrikeRoll.mode).toBe('normal');
    expect(result.firstStrikeRoll.cancelled).toBe(true);
    expect(result.firstStrikeAttacks[0].dicePair).toBeUndefined();
  });

  it('the defender counter-blow ignores an indirect-shot penalty', () => {
    // A melee exchange with the (ranged-only) flag forced on: the attacker's own
    // blow is disadvantaged, but the defender's retaliation rolls normally.
    const meleeWeapon = { attackBonus: 0, damageDice: '1d6', is_reach: false, numberOfAttacks: 1 };
    const rng = () => 0.5;
    const result = resolveCombatSequence(attacker, defender, meleeWeapon, meleeWeapon, 0, 1, 1, 10, 10, 20, false, false, null, null, rng, false, null, null, false, null, null, true);
    expect(result.firstStrikeRoll.mode).toBe('disadvantage');
    expect(result.retaliationRoll.mode).toBe('normal');
  });

  it('a wall face grants its melee AC to the defender across the edge', () => {
    // Hero attacker (skips AGR), fixed roll 12 + bonus 3 = 15 vs defender AC 14.
    const heroAttacker = { ...attacker, isHero: true };
    const meleeWeapon = { attackBonus: 3, damageDice: '1d8', is_reach: false, numberOfAttacks: 1 };
    const rng = () => 0.55; // d20 = 12
    const clean = resolveCombatSequence(heroAttacker, defender, meleeWeapon, null, 0, 1, 1, 10, 10, 20, false, false, null, null, rng);
    expect(clean.firstStrikeAttacks[0].isHit).toBe(true);
    // The edge (0,-1) ? (0,0): the defender's face grants +5 AC -> 15 < 19.
    const walls = { '0,-1,1': { a: {}, b: { meleeAc: 5 } } };
    const walled = resolveCombatSequence(heroAttacker, defender, meleeWeapon, null, 0, 1, 1, 10, 10, 20, false, false, null, null, rng, false, null, null, false, null, walls);
    expect(walled.firstStrikeAttacks[0].isHit).toBe(false);
    expect(walled.firstStrikeDamage).toBe(0);
  });

  const meleeWallRoll = (b: Partial<WallRollFlags>) => ({ '0,-1,1': { a: {}, b: { meleeRoll: b } } } as Walls);

  it('a wall face grants advantage to the inside defender on its own retaliation (melee)', () => {
    const walls = meleeWallRoll({ advantage: true });
    const result = resolveCombatSequence(attacker, defender, aw, dw, 0, 1, 1, 10, 10, 20, false, false, null, null, seededRng(42), false, null, null, false, null, walls);
    expect(result.firstStrikeRoll.mode).toBe('normal');
    expect(result.retaliationRoll.mode).toBe('advantage');
  });

  it('a wall face grant_disadvantage disadvantages an attacker from outside (melee)', () => {
    const walls = meleeWallRoll({ grantDisadvantage: true });
    const result = resolveCombatSequence(attacker, defender, aw, dw, 0, 1, 1, 10, 10, 20, false, false, null, null, seededRng(42), false, null, null, false, null, walls);
    expect(result.firstStrikeRoll.mode).toBe('disadvantage');
    expect(result.retaliationRoll.mode).toBe('normal');
  });

  it('melee-scoped wall flags are ignored for a ranged shot', () => {
    const walls = meleeWallRoll({ grantDisadvantage: true });
    const result = resolveCombatSequence(attacker, defender, { ...aw, range: 4, maxRange: 8 }, dw, 0, 1, 1, 10, 10, 20, true, false, null, null, seededRng(42), false, null, null, false, null, walls);
    expect(result.firstStrikeRoll.mode).toBe('normal');
  });

  it('the outside unit gains no flags - only the inside face carries them', () => {
    // Flags live on the defender's face (b); the attacker's face (a) is empty, so
    // the attacker's own first strike stays normal even though the defender gains advantage.
    const walls = meleeWallRoll({ advantage: true });
    const result = resolveCombatSequence(attacker, defender, aw, dw, 0, 1, 1, 10, 10, 20, false, false, null, null, seededRng(42), false, null, null, false, null, walls);
    expect(result.firstStrikeRoll.mode).toBe('normal');
  });

  it('no wall between the units leaves roll modes unaffected', () => {
    const result = resolveCombatSequence(attacker, defender, aw, dw, 0, 1, 1, 10, 10, 20, false, false, null, null, seededRng(42), false, null, null, false, null, null);
    expect(result.firstStrikeRoll.mode).toBe('normal');
    expect(result.retaliationRoll.mode).toBe('normal');
  });

  describe('combatRollMode', () => {
    it('advantage only -> advantage; disadvantage only -> disadvantage', () => {
      expect(combatRollMode({ attackerAdvantage: true }).mode).toBe('advantage');
      expect(combatRollMode({ targetAdvantage: true }).mode).toBe('advantage');
      expect(combatRollMode({ attackerDisadvantage: true }).mode).toBe('disadvantage');
      expect(combatRollMode({ rangeDisadvantage: true }).mode).toBe('disadvantage');
      expect(combatRollMode({ losDisadvantage: true }).mode).toBe('disadvantage');
    });
    it('an indirect shot names its cause', () => {
      const indirect = combatRollMode({ losDisadvantage: true });
      expect(indirect.note).toContain('indirect shot');
    });
    it('any advantage cancels any disadvantage regardless of count', () => {
      const both = combatRollMode({ attackerAdvantage: true, targetDisadvantage: true, rangeDisadvantage: true, losDisadvantage: true });
      expect(both.mode).toBe('normal');
      expect(both.cancelled).toBe(true);
      expect(both.note).toContain('long range');
      expect(both.note).toContain('indirect shot');
      expect(both.verboseTag).toContain('advantage effect');
      expect(both.verboseTag).toContain('long range');
      expect(both.verboseTag).toContain('indirect shot');
      expect(both.verboseTag).toContain('-> normal');

      const named = combatRollMode({
        targetAdvantage: true,
        targetDisadvantage: true,
        rangeDisadvantage: true,
        losDisadvantage: true,
        targetAdvantageSources: ['High Ground'],
        targetDisadvantageSources: ['Shaken', 'Cursed'],
      });
      expect(named.advantageSources).toEqual(['High Ground']);
      expect(named.disadvantageSources).toEqual(['Shaken', 'Cursed', 'long range', 'indirect shot']);
      expect(named.verboseTag).toBe('[adv: High Ground | dis: Shaken + Cursed + long range + indirect shot -> normal]');
    });
    it('no sources -> normal with an empty note', () => {
      const none = combatRollMode({});
      expect(none.mode).toBe('normal');
      expect(none.note).toBe('');
    });
  });

  it('rear attack skips AGR and retaliation', () => {
    const rearAttacker = { ...attacker, hex: { q: 0, r: 1, s: -1 } };
    const result = callCombat(rearAttacker, defender, aw, dw, 0, 1, false, true);
    expect(result.aggrPassed).toBe(true);
    expect(result.strikerFirst).toBe('attacker');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('rear attack strikes first even when the defender has reach', () => {
    const rearAttacker = { ...attacker, hex: { q: 0, r: 1, s: -1 } };
    const noReach = { ...aw, is_reach: false };
    const withReach = { ...dw, is_reach: true };
    const result = callCombat(rearAttacker, defender, noReach, withReach, 0, 1, false, true);
    expect(result.strikerFirst).toBe('attacker');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationCount).toBe(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('flank retaliation uses rows formula', () => {
    const flankAttacker = { ...attacker, hex: { q: -1, r: 0, s: 1 } };
    const result = callCombat(flankAttacker, defender);
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    // flank: ceil(80/20) * 1 = 4 rows
    expect(result.retaliationCount).toBe(4);
  });

  it('defender strikes first when defender has reach and attacker does not', () => {
    const noReach = { ...aw, is_reach: false };
    const withReach = { ...dw, is_reach: true };
    const result = callCombat(attacker, defender, noReach, withReach);
    expect(result.strikerFirst).toBe('defender');
  });

  it('attacker strikes first when both have or both lack reach', () => {
    const bothNoReach = callCombat(attacker, defender, aw, dw);
    expect(bothNoReach.strikerFirst).toBe('attacker');

    const bothReach = callCombat(attacker, defender, { ...aw, is_reach: true }, { ...dw, is_reach: true });
    expect(bothReach.strikerFirst).toBe('attacker');
  });

  it('routed defender never strikes first', () => {
    const routedDef = { ...defender, currentFormation: 'Routed' };
    const result = callCombat(attacker, routedDef, { ...aw, is_reach: false }, { ...dw, is_reach: true });
    expect(result.strikerFirst).toBe('attacker');
  });

  it('opportunity attack: attacker always strikes first and the mover never retaliates', () => {
    // Even with defender Reach (which would normally let the defender strike
    // first), an opportunity attack is attacker-first with no counter-blow.
    const result = callCombat(attacker, defender, { ...aw, is_reach: false }, { ...dw, is_reach: true }, 0, 1, false, false, null, null, null, null, true);
    expect(result.strikerFirst).toBe('attacker');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationAttacks).toHaveLength(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('a front-attached hero joins the volley with its own attacks', () => {
    const without = callCombat(attacker, defender);
    const withHero = callCombat(attacker, defender, aw, dw, 0, 1, false, false, null, null, null, null, false, { attackBonus: 5, damageDice: '1d8', numberOfAttacks: 2, range: 1, maxRange: 1 });
    expect(withHero.firstStrikeCount).toBe(without.firstStrikeCount + 2);
    expect(withHero.firstStrikeAttacks.length).toBeGreaterThanOrEqual(without.firstStrikeAttacks.length + 2);
    // The joining hero's own rolls are exposed separately for the log breakdown.
    expect(withHero.firstStrikeAttackerHeroAttacks).toHaveLength(2);
    expect(withHero.firstStrikeAttackerHeroUnitDamage).toBeGreaterThanOrEqual(0);
  });

  it('a unit with a front-attached hero keeps its FULL defender retaliation (no lone-hero cap)', () => {
    const heroPool = { currentAc: 15, troopHp: 10 };
    const without = callCombat(attacker, defender);
    const withHero = callCombat(attacker, defender, aw, dw, 0, 1, false, false, null, heroPool);
    // Full volley (split ~30% to the hero), not capped to 30% of the whole.
    expect(withHero.retaliationAttacks.length).toBe(without.retaliationAttacks.length);
    expect(withHero.retaliationHeroAttacks.length).toBeGreaterThan(0);
    expect(withHero.retaliationCountNote).toBeUndefined();
  });

  it('a LONE hero attacker still caps the defender retaliation', () => {
    const unitAtk = callCombat(attacker, defender);
    const heroAtk = callCombat({ ...attacker, isHero: true }, defender);
    expect(heroAtk.retaliationAttacks.length).toBeLessThan(unitAtk.retaliationAttacks.length);
  });

  it('the joining hero volley is doubled during a charge', () => {
    const hero = { attackBonus: 20, damageDice: '1d1', numberOfAttacks: 4, range: 1, maxRange: 1 };
    const normal = callCombat(attacker, defender, aw, dw, 0, 1, false, false, null, null, null, null, false, hero, false);
    const charge = callCombat(attacker, defender, aw, dw, 0, 1, false, false, null, null, null, null, false, hero, true);
    expect(normal.firstStrikeAttackerHeroUnitDamage).toBeGreaterThan(0);
    expect(charge.firstStrikeAttackerHeroUnitDamage).toBe(normal.firstStrikeAttackerHeroUnitDamage * 2);
  });

  it('routed defender cannot retaliate', () => {
    const routedDefender = { ...defender, currentFormation: 'Routed' };
    const result = callCombat(attacker, routedDefender);
    expect(result.aggrPassed).toBe(true);
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('routed attacker cannot retaliate when defender strikes first', () => {
    const routedAttacker = { ...attacker, currentFormation: 'Routed' };
    const result = callCombat(routedAttacker, defender, { ...aw, is_reach: false }, { ...dw, is_reach: true });
    expect(result.strikerFirst).toBe('defender');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('Scattered defender always uses flank retaliation', () => {
    const scatteredDef = { ...defender, currentFormation: 'Scattered' };
    const result = callCombat(attacker, scatteredDef);
    // Ceil(80/20) = 4 rows
    expect(result.retaliationCount).toBe(4);
  });

  it('Scattered defender can still be attacked from any position', () => {
    const scatteredDef = { ...defender, currentFormation: 'Scattered' };
    // rear hex + non-rear flag = defender can retaliate but at flank rate
    const rearAttacker = { ...attacker, hex: { q: 0, r: 1, s: -1 } };
    const result = callCombat(rearAttacker, scatteredDef, aw, dw, 0, 1, false, false);
    expect(result.retaliationCount).toBe(4);
  });

  it('Routed defender gives no retaliation from any position', () => {
    const routedDef = { ...defender, currentFormation: 'Routed' };
    const result = callCombat(attacker, routedDef);
    expect(result.retaliationDamage).toBe(0);
  });

  it('first strike damage is capped at troopHp per hit', () => {
    const highDmg = { ...aw, damageDice: '1d100' };
    const result = callCombat(attacker, defender, highDmg);
    for (const atk of result.firstStrikeAttacks) {
      if (atk.isHit) {
        expect(atk.actualDamage).toBeLessThanOrEqual(defender.troopHp);
      }
    }
  });

  it('uses formation attack modifier', () => {
    const withFormation = callCombat(attacker, defender, aw, dw, 2);
    const withoutFormation = callCombat(attacker, defender, aw, dw, 0);
    expect(withFormation.firstStrikeAttacks.length).toBe(withoutFormation.firstStrikeAttacks.length);
  });

  it('when defender strikes first, attacker retaliates', () => {
    const result = callCombat(
      attacker, defender,
      { ...aw, is_reach: false }, { ...dw, is_reach: true },
    );
    expect(result.strikerFirst).toBe('defender');
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationCount).toBeGreaterThan(0);
  });

  it('attacker gets no retaliation from rear', () => {
    const rearAttacker = { ...attacker, hex: { q: 0, r: 1, s: -1 } };
    const result = callCombat(rearAttacker, defender, aw, dw, 0, 1, false, true);
    expect(result.retaliationDamage).toBe(0);
  });

  it('attached hero takes 30% of first strike attacks', () => {
    const heroDef: Unit & { heroAc: number; heroHp: number } = { ...defender } as any;
    const attachedHero = { currentAc: 12, troopHp: 8 };
    const result = callCombat(attacker, defender, aw, dw, 0, 1, false, false, attachedHero);
    // min(80, 10*1) * 1 = 10 attacks -> ceil(10 * 0.30) = 3 to hero, 7 to unit
    expect(result.firstStrikeAttacks.length).toBe(10);
    expect(result.firstStrikeHeroAttacks.length).toBe(3);
    expect(result.firstStrikeHeroDamage).toBeGreaterThanOrEqual(0);
  });

  it('an explicit hero share routes that fraction to the attached hero', () => {
    const hero10 = { currentAc: 12, troopHp: 8, share: 0.1 };
    const r10 = callCombat(attacker, defender, aw, dw, 0, 1, false, false, hero10);
    // 10 attacks x 0.1 = 1 to the hero (a protected hero reached by ranged fire)
    expect(r10.firstStrikeHeroAttacks.length).toBe(1);
    const hero30 = { currentAc: 12, troopHp: 8, share: 0.3 };
    const r30 = callCombat(attacker, defender, aw, dw, 0, 1, false, false, hero30);
    expect(r30.firstStrikeHeroAttacks.length).toBe(3);
  });

  it('the attacking front-hero volley honours the defender hero share too', () => {
    const attackerHero: AttackerHeroProfile = { attackBonus: 5, damageDice: '1d8', numberOfAttacks: 4, range: 1, maxRange: 1 };
    const small = callCombat(attacker, defender, aw, dw, 0, 1, false, false, { currentAc: 12, troopHp: 8, share: 0.1 }, null, null, null, false, attackerHero);
    const large = callCombat(attacker, defender, aw, dw, 0, 1, false, false, { currentAc: 12, troopHp: 8, share: 0.5 }, null, null, null, false, attackerHero);
    // The joiner's own volley (4 attacks) is split by the same share: 0.1 -> 0,
    // 0.5 -> 2 rolls at the hero.
    expect(small.firstStrikeAttackerHeroHeroDamage).toBeLessThan(large.firstStrikeAttackerHeroHeroDamage);
  });

  it('AGR skips when attacker weapon has freeAction', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const freeW = { ...aw, freeAction: true };
    const result = callCombat(lowAggrAttacker, defender, freeW);
    expect(result.aggrPassed).toBe(true);
  });

  it('AGR skips when attacker weapon has noRetaliation', () => {
    const lowAggrAttacker = { ...attacker, aggressiveness: 1 };
    const safeW = { ...aw, noRetaliation: true };
    const result = callCombat(lowAggrAttacker, defender, safeW);
    expect(result.aggrPassed).toBe(true);
  });

  it('noRetaliation forces attacker to strike first even when defender has reach', () => {
    const safeW = { ...aw, noRetaliation: true, is_reach: false };
    const reachDefW = { ...dw, is_reach: true };
    const result = callCombat(attacker, defender, safeW, reachDefW);
    expect(result.strikerFirst).toBe('attacker');
  });

  it('noRetaliation suppresses retaliation entirely', () => {
    const safeW = { ...aw, noRetaliation: true };
    // Front attack, defender not routed -> would normally retaliate at full capacity
    const result = callCombat(attacker, defender, safeW);
    expect(result.aggrPassed).toBe(true);
    expect(result.firstStrikeCount).toBeGreaterThan(0);
    expect(result.retaliationCount).toBe(0);
    expect(result.retaliationDamage).toBe(0);
  });

  it('flagged noRetaliation attack still splits 30% to an attached hero', () => {
    const safeW = { ...aw, noRetaliation: true };
    const attachedHero = { currentAc: 12, troopHp: 8 };
    const result = callCombat(attacker, defender, safeW, dw, 0, 1, false, false, attachedHero);
    expect(result.firstStrikeAttacks.length).toBe(10);
    expect(result.retaliationDamage).toBe(0);
  });
});

describe('suppressRetaliation', () => {
  function makeOutcome(): CombatOutcome {
    const att = makeUnit({ id: 'a', unitName: 'A', aggressiveness: 7, sizeCategory: 100, currentAc: 14, troopHp: 10, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: -1, s: 1 } });
    const def = makeUnit({ id: 'd', unitName: 'D', sizeCategory: 100, currentAc: 14, troopHp: 10, currentTroopCount: 80, maxTroopCount: 80, hex: { q: 0, r: 0, s: 0 }, facing: 0 });
    const result = resolveCombatSequence(
      att, def,
      { attackBonus: 3, damageDice: '1d8', is_reach: false },
      { attackBonus: 2, damageDice: '1d6', is_reach: false },
      0, 1, 1, 10, 10, 20, false, false, null, null, seededRng(42),
    );
    return { ...result, retaliationAttacks: [{ roll: 12, isCrit: false, attackValue: 15, isHit: true, rawDamage: 5, actualDamage: 5 }], retaliationDamage: 5, retaliationCount: 2 };
  }

  it('suppresses retaliation in ordered combat when the retaliator was killed', () => {
    const result = suppressRetaliation(makeOutcome(), true, false, false);
    expect(result.retaliationDamage).toBe(0);
    expect(result.retaliationHeroDamage).toBe(0);
    expect(result.retaliationAttacks).toHaveLength(0);
    expect(result.retaliationCount).toBe(0);
    expect(result.firstStrikeDamage).toBeGreaterThan(0);
  });

  it('suppresses retaliation in ordered combat when the retaliator routed', () => {
    const result = suppressRetaliation(makeOutcome(), false, true, false);
    expect(result.retaliationDamage).toBe(0);
    expect(result.retaliationCount).toBe(0);
  });

  it('keeps retaliation in ordered combat when the retaliator survived', () => {
    const result = suppressRetaliation(makeOutcome(), false, false, false);
    expect(result.retaliationDamage).toBe(5);
    expect(result.retaliationCount).toBe(2);
  });

  it('keeps retaliation in simultaneous combat even when the retaliator was killed', () => {
    const result = suppressRetaliation(makeOutcome(), true, false, true);
    expect(result.retaliationDamage).toBe(5);
    expect(result.retaliationCount).toBe(2);
  });

  it('keeps retaliation in simultaneous combat even when the retaliator routed', () => {
    const result = suppressRetaliation(makeOutcome(), false, true, true);
    expect(result.retaliationDamage).toBe(5);
    expect(result.retaliationCount).toBe(2);
  });

  it('suppresses retaliation when the retaliator is at the attack cap, even in simultaneous combat', () => {
    const result = suppressRetaliation(makeOutcome(), false, false, true, true);
    expect(result.retaliationDamage).toBe(0);
    expect(result.retaliationCount).toBe(0);
    expect(result.retaliationAttacks).toHaveLength(0);
    expect(result.firstStrikeDamage).toBeGreaterThan(0);
  });

  it('keeps retaliation when at the cap flag is false', () => {
    const result = suppressRetaliation(makeOutcome(), false, false, true, false);
    expect(result.retaliationDamage).toBe(5);
  });
});

describe('attachedDefenderHeroShare', () => {
  it('a front (Leader) hero takes the hero_attack_split from any vector', () => {
    expect(attachedDefenderHeroShare('front', false, false)).toBe(0.3);
    expect(attachedDefenderHeroShare('front', true, false)).toBe(0.3);
    expect(attachedDefenderHeroShare('front', false, true)).toBe(0.3);
  });

  it('a back (protected) hero is only reached from the rear or by ranged fire', () => {
    // Front/flank melee cannot reach the hero behind the host.
    expect(attachedDefenderHeroShare('back', false, false)).toBe(0);
    // Ranged fire finds it for the small protected share.
    expect(attachedDefenderHeroShare('back', true, false)).toBe(0.1);
    // Rear takes precedence: any rear strike uses the front-hero share.
    expect(attachedDefenderHeroShare('back', false, true)).toBe(0.3);
    expect(attachedDefenderHeroShare('back', true, true)).toBe(0.3);
  });

  it('a rider share is chosen by the caller, not here', () => {
    expect(attachedDefenderHeroShare('rider', false, false)).toBe(0);
    expect(attachedDefenderHeroShare(null, false, false)).toBe(0);
  });
});

describe('computeAttackCount', () => {
  const unit = (over: Partial<Unit> = {}) => makeUnit({ sizeCategory: 100, currentTroopCount: 80, maxTroopCount: 80, ...over });

  it('scales a normal weapon by the troop rows', () => {
    // min(80, round(10 * 1)) = 10 attackers x 2 = 20
    expect(computeAttackCount(unit(), 10, 1, 20, false, 2)).toBe(20);
  });

  it('makes a war machine fire once per unit (perUnit), not per troop', () => {
    expect(computeAttackCount(unit(), 10, 1, 20, false, 3, true)).toBe(3);
  });

  it('heroes already fire per unit', () => {
    expect(computeAttackCount(unit({ isHero: true }), 10, 1, 20, false, 2)).toBe(2);
  });
});
