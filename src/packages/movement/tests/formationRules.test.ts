import { describe, it, expect } from 'vitest';
import {
  canMeleeTarget,
  canRangedTarget,
  formationAllowsRangedWeapons,
  getThreatMode,
  getRetaliationMode,
  canFormationCharge,
  canStopEnemyMovement,
  canChargeThrough,
  beAttackedModifier,
  beAttackedModifierNote,
  getEffectivePosition,
  isLooseFormation,
  isLooseUnit,
  isPassThroughUnit,
  canAdoptFormation,
} from '@/packages/movement/lib/formationRules';
import { Formation } from '@/types/gameProtocol';

function form(partial: Partial<Formation>): Formation {
  return {
    id: 'x',
    name: 'X',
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
    can_charge: false,
    stop_enemy_movement_arcs: ['front'],
    charge_through_arcs: [],
    be_attacked_melee_modifier: 1,
    be_attacked_range_modifier: 1,
    ...partial,
  };
}

describe('formationRules', () => {
  const hero = form({ name: 'Hero', melee_target_arcs: ['front', 'flank', 'rear'], threat_arcs: ['front', 'flank', 'rear'], double_threat_arcs: [], retaliate_arcs: { front: 'full', flank: 'full', rear: 'full' }, stop_enemy_movement_arcs: [], can_charge: false });
  const scattered = form({ name: 'Scattered', melee_target_arcs: ['front', 'flank', 'rear'], threat_arcs: ['front', 'flank', 'rear'], double_threat_arcs: [], retaliate_arcs: { front: 'rows', flank: 'rows', rear: 'rows' }, stop_enemy_movement_arcs: [], be_attacked_melee_modifier: 1.5, be_attacked_range_modifier: 0.5 });
  const routed = form({ name: 'Routed', melee_target_arcs: [], ranged_target_arcs: [], threat_arcs: [], double_threat_arcs: ['front', 'flank', 'rear'], retaliate_arcs: { front: 'none', flank: 'none', rear: 'none' }, stop_enemy_movement_arcs: [], be_attacked_melee_modifier: 2, be_attacked_range_modifier: 0.5 });
  const formed = form({ name: 'Open Order', can_charge: true });

  it('canMeleeTarget respects the melee arc set', () => {
    expect(canMeleeTarget(formed, 'front')).toBe(true);
    expect(canMeleeTarget(formed, 'flank')).toBe(false);
    expect(canMeleeTarget(hero, 'rear')).toBe(true);
    expect(canMeleeTarget(scattered, 'rear')).toBe(true);
    expect(canMeleeTarget(routed, 'front')).toBe(false);
  });

  it('canRangedTarget respects the ranged arc set', () => {
    expect(canRangedTarget(routed, 'front')).toBe(false);
    expect(canRangedTarget(scattered, 'front')).toBe(true);
    expect(canRangedTarget(formed, 'front')).toBe(true);
  });

  it('Phalanx and Shield Wall cannot use ranged weapons at all', () => {
    const phalanx = form({ name: 'Phalanx' });
    const shieldWall = form({ name: 'Shield Wall' });
    expect(formationAllowsRangedWeapons(phalanx)).toBe(false);
    expect(formationAllowsRangedWeapons(shieldWall)).toBe(false);
    expect(formationAllowsRangedWeapons('Phalanx')).toBe(false);
    expect(formationAllowsRangedWeapons('Shield Wall')).toBe(false);
    expect(formationAllowsRangedWeapons(formed)).toBe(true);
    expect(formationAllowsRangedWeapons('Scattered')).toBe(true);
    expect(canRangedTarget(phalanx, 'front')).toBe(false);
    expect(canRangedTarget(shieldWall, 'front')).toBe(false);
    // Even if the DB row still had arcs, the helper blocks them.
    expect(canRangedTarget(form({ name: 'Phalanx', ranged_target_arcs: ['front'] }), 'front')).toBe(false);
  });

  it('getThreatMode returns normal / double / none per arc', () => {
    expect(getThreatMode(formed, 'front')).toBe('normal');
    expect(getThreatMode(formed, 'rear')).toBe('double');
    expect(getThreatMode(hero, 'rear')).toBe('normal');
    expect(getThreatMode(routed, 'front')).toBe('double');
    expect(getThreatMode(routed, 'rear')).toBe('double');
  });

  it('getRetaliationMode per arc', () => {
    expect(getRetaliationMode(formed, 'front')).toBe('full');
    expect(getRetaliationMode(formed, 'flank')).toBe('rows');
    expect(getRetaliationMode(formed, 'rear')).toBe('none');
    expect(getRetaliationMode(scattered, 'front')).toBe('rows');
    expect(getRetaliationMode(routed, 'rear')).toBe('none');
    expect(getRetaliationMode(hero, 'rear')).toBe('full');
  });

  it('canFormationCharge', () => {
    expect(canFormationCharge(formed)).toBe(true);
    expect(canFormationCharge(scattered)).toBe(false);
    expect(canFormationCharge(routed)).toBe(false);
    expect(canFormationCharge(null)).toBe(false);
  });

  it('canStopEnemyMovement', () => {
    expect(canStopEnemyMovement(formed, 'front')).toBe(true);
    expect(canStopEnemyMovement(scattered, 'front')).toBe(false);
    expect(canStopEnemyMovement(hero, 'front')).toBe(false);
  });

  it('canChargeThrough', () => {
    const chargeable = form({ name: 'Open Order', charge_through_arcs: ['front', 'flank', 'rear'] });
    expect(canChargeThrough(chargeable, 'front')).toBe(true);
    expect(canChargeThrough(chargeable, 'rear')).toBe(true);
    expect(canChargeThrough(formed, 'front')).toBe(false);
  });

  it('beAttackedModifier: melee vs ranged', () => {
    expect(beAttackedModifier(scattered, false)).toBe(1.5);
    expect(beAttackedModifier(scattered, true)).toBe(0.5);
    expect(beAttackedModifier(routed, false)).toBe(2);
    expect(beAttackedModifier(formed, false)).toBe(1);
    expect(beAttackedModifier(null, false)).toBe(1);
  });

  it('beAttackedModifierNote explains the count change', () => {
    expect(beAttackedModifierNote(scattered, true)).toContain('ranged');
    expect(beAttackedModifierNote(scattered, true)).toContain('-50%');
    expect(beAttackedModifierNote(scattered, false)).toContain('+50%');
    expect(beAttackedModifierNote(routed, false)).toContain('+100%');
    expect(beAttackedModifierNote(formed, false)).toBeUndefined();
    expect(beAttackedModifierNote(null, false)).toBeUndefined();
  });

  it('getEffectivePosition maps retaliation mode to a coarse label', () => {
    expect(getEffectivePosition(hero, 'rear')).toBe('front');
    expect(getEffectivePosition(scattered, 'rear')).toBe('flank');
    expect(getEffectivePosition(routed, 'front')).toBe('rear');
    expect(getEffectivePosition(formed, 'rear')).toBe('rear');
  });

  it('isLooseFormation / isLooseUnit (org level 0 = loose)', () => {
    const f = (name: string, organization_level: number) => ({ name, organization_level } as Formation);
    expect(isLooseFormation(f('Scattered', 0))).toBe(true);
    expect(isLooseFormation(f('Routed', 0))).toBe(true);
    expect(isLooseFormation(f('Hero', 0))).toBe(true);
    expect(isLooseFormation(f('Open Order', 1))).toBe(false);
    expect(isLooseUnit({ isHero: true }, f('Open Order', 1))).toBe(true);
    expect(isLooseUnit({ isHero: false }, f('Routed', 0))).toBe(true);
    expect(isLooseUnit({ isHero: false }, f('Phalanx', 3))).toBe(false);
  });

  it('isPassThroughUnit (org level <= 1, or a hero <= Large)', () => {
    expect(isPassThroughUnit({ isHero: false, sizeCategory: 100 }, { name: 'Open Order', organization_level: 1 } as Formation)).toBe(true);
    expect(isPassThroughUnit({ isHero: false, sizeCategory: 100 }, { name: 'Scattered', organization_level: 0 } as Formation)).toBe(true);
    expect(isPassThroughUnit({ isHero: false, sizeCategory: 100 }, { name: 'Close Order', organization_level: 2 } as Formation)).toBe(false);
    expect(isPassThroughUnit({ isHero: false, sizeCategory: 100 }, { name: 'Phalanx', organization_level: 3 } as Formation)).toBe(false);
    expect(isPassThroughUnit({ isHero: true, sizeCategory: 200 }, undefined)).toBe(true);
    expect(isPassThroughUnit({ isHero: true, sizeCategory: 300 }, undefined)).toBe(false);
  });

  it('canAdoptFormation: rise at most one org level, unless unrestricted', () => {
    // Open Order (1) may rise to Close Order (2) but not Phalanx/Shield Wall (3).
    expect(canAdoptFormation('Open Order', 'Close Order')).toBe(true);
    expect(canAdoptFormation('Open Order', 'Phalanx')).toBe(false);
    expect(canAdoptFormation('Open Order', 'Shield Wall')).toBe(false);
    // Drops and flat changes are always allowed.
    expect(canAdoptFormation('Phalanx', 'Open Order')).toBe(true);
    expect(canAdoptFormation('Close Order', 'Close Order')).toBe(true);
    expect(canAdoptFormation('Scattered', 'Open Order')).toBe(true);
    // Free move (unrestricted) waives the relative cap entirely.
    expect(canAdoptFormation('Open Order', 'Phalanx', true)).toBe(true);
    expect(canAdoptFormation('Scattered', 'Shield Wall', true)).toBe(true);
  });
});
