import { describe, it, expect } from 'vitest';
import { Unit, Hex, Formation, AllianceGroup } from '@/types/gameProtocol';
import { imposesZocOn, pursuitCandidates, hostilesLeftZoc, unitInHostileZoc, deployedWarMachinesInHostileZoc } from '@/packages/morale/lib/zocDisengage';

const h = (q: number, r: number): Hex => ({ q, r, s: -q - r });

const form = (name: string, stop: string[] = ['front']): Formation => ({
  id: name, name,
  melee_ac_modifier: 0, range_ac_modifier: 0, movement_multiplier: 1, attack_modifier: 0, morale_modifier: 0,
  row_capacity_multiplier: 1, attack_capacity_multiplier: 1,
  melee_target_arcs: ['front'], ranged_target_arcs: ['front', 'flank', 'rear'],
  threat_arcs: ['front', 'flank'], double_threat_arcs: ['rear'],
  retaliate_arcs: { front: 'full', flank: 'rows', rear: 'none' },
  retaliate_vs_ranged: false, can_charge: false,
  stop_enemy_movement_arcs: stop, charge_through_arcs: [],
  be_attacked_melee_modifier: 1, be_attacked_range_modifier: 1,
} as Formation);

const FORMS: Record<string, Formation> = {
  'Close Order': form('Close Order', ['front']),
  Scattered: form('Scattered', []),
  Routed: form('Routed', []),
  Hero: form('Hero', []),
};

function unit(over: Partial<Unit> & { id: string; team: string }): Unit {
  return {
    scenarioId: 's', templateId: null, unitName: over.id, raceId: '', raceName: '', armorName: '',
    mountId: null, mountName: '', isHero: false, attachedToUnitId: null, attachedPosition: null,
    currentTroopCount: 10, maxTroopCount: 10, level: 1, troopHp: 1, maxUnitHp: 10, currentUnitHp: 10,
    isShielded: false, baselineAc: 10, currentAc: 10, weaponString: '', movementPoints: 3,
    movementPointsAvailable: 0, aggressiveness: 5, baseMorale: 5, currentMoraleModifier: 0,
    sizeCategory: 100, visualScale: 100, currentFormation: 'Close Order', formationAvailability: [],
    equipCostGp: 0, canCharge: false, hex: h(0, 0), facing: 0, hidden: false, isDeleted: false,
    ignoreMoraleChecks: false, isCharging: false, chargeDistance: 0, commandSeq: 0,
    organizationLevel: 2, actionsAvailable: 2, attacksUsed: 0, archerReactionUsed: false,
    pursuitUsed: false,
    heroicInspirationActive: false, activeWeaponIndex: 0, str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0,
    ...over,
  } as Unit;
}

const ALLIANCES: Record<string, AllianceGroup> = { red: 'enemy', blue: 'friendly' };

describe('imposesZocOn', () => {
  // Enemy at (0,0) facing 0 -> front hexes (0,-1) and (1,-1).
  const enemy = unit({ id: 'e', team: 'red', hex: h(0, 0), facing: 0 });
  it('covers the two front hexes for a formed unit', () => {
    expect(imposesZocOn(enemy, h(0, -1), FORMS)).toBe(true);
    expect(imposesZocOn(enemy, h(1, -1), FORMS)).toBe(true);
    expect(imposesZocOn(enemy, h(-1, 0), FORMS)).toBe(false); // rear
    expect(imposesZocOn(enemy, h(3, 0), FORMS)).toBe(false); // not adjacent
  });
  it('Scattered, Routed and Heroes impose none', () => {
    expect(imposesZocOn({ ...enemy, currentFormation: 'Scattered' }, h(0, -1), FORMS)).toBe(false);
    expect(imposesZocOn({ ...enemy, currentFormation: 'Routed' }, h(0, -1), FORMS)).toBe(false);
    expect(imposesZocOn({ ...enemy, isHero: true, currentFormation: 'Hero' }, h(0, -1), FORMS)).toBe(false);
  });
  it('hidden / attached impose none', () => {
    expect(imposesZocOn({ ...enemy, hidden: true }, h(0, -1), FORMS)).toBe(false);
    expect(imposesZocOn({ ...enemy, attachedToUnitId: 'host' }, h(0, -1), FORMS)).toBe(false);
  });

  it('vertical: a formed, actually-airborne flyer dominates its own hex <=10 ft below', () => {
    const flyer = unit({ id: 'fly', team: 'red', hex: h(0, 0), facing: 0, elevation: 10, flySpeed: 60 });
    expect(imposesZocOn(flyer, h(0, 0), FORMS, 0, 0)).toBe(true);
    // Grounded on a 10-ft structure (ownSurface 10) -> not airborne.
    expect(imposesZocOn(flyer, h(0, 0), FORMS, 0, 10)).toBe(false);
    // Target above the flyer -> no vertical ZoC.
    expect(imposesZocOn(flyer, h(0, 0), FORMS, 20, 0)).toBe(false);
    // Scattered / hero flyers impose none.
    expect(imposesZocOn({ ...flyer, currentFormation: 'Scattered' }, h(0, 0), FORMS, 0, 0)).toBe(false);
    expect(imposesZocOn({ ...flyer, isHero: true, currentFormation: 'Hero' }, h(0, 0), FORMS, 0, 0)).toBe(false);
  });
});

describe('pursuitCandidates', () => {
  const mover = unit({ id: 'm', team: 'blue', hex: h(0, -1) });
  const enemy = unit({ id: 'e', team: 'red', hex: h(0, 0), facing: 0, weaponString: 'Sword,3,1d8,false,1,1,0,false,false,false,false,1,true,Dex,circle' });

  it('returns a formed hostile whose kill zone is being left', () => {
    const out = pursuitCandidates(mover, h(0, -1), h(0, -2), [mover, enemy], ALLIANCES, FORMS);
    expect(out.map(u => u.id)).toEqual(['e']);
  });

  it('does not fire when the mover stays inside the kill zone', () => {
    // (0,-1) -> (1,-1) is still one of the enemy's front hexes.
    const out = pursuitCandidates(mover, h(0, -1), h(1, -1), [mover, enemy], ALLIANCES, FORMS);
    expect(out).toEqual([]);
  });

  it('ignores enemies whose kill zone only covers the destination', () => {
    const out = pursuitCandidates(mover, h(-2, 0), h(0, -1), [mover, enemy], ALLIANCES, FORMS);
    expect(out).toEqual([]);
  });

  it('Scattered / Routed / Hero enemies never part', () => {
    const scattered = { ...enemy, id: 's', currentFormation: 'Scattered' };
    const routed = { ...enemy, id: 'r', currentFormation: 'Routed' };
    const hero = { ...enemy, id: 'h', isHero: true, currentFormation: 'Hero' };
    const out = pursuitCandidates(mover, h(0, -1), h(0, -2), [mover, scattered, routed, hero], ALLIANCES, FORMS);
    expect(out).toEqual([]);
  });

  it('a unit that already parted this turn is skipped', () => {
    const used = { ...enemy, pursuitUsed: true };
    const out = pursuitCandidates(mover, h(0, -1), h(0, -2), [mover, used], ALLIANCES, FORMS);
    expect(out).toEqual([]);
  });

  it('same-alliance enemies never part', () => {
    const friendly = { ...enemy, id: 'f', team: 'blue' };
    const out = pursuitCandidates(mover, h(0, -1), h(0, -2), [mover, friendly], ALLIANCES, FORMS);
    expect(out).toEqual([]);
  });
});

describe('hostilesLeftZoc', () => {
  const mover = unit({ id: 'm', team: 'blue', hex: h(0, -1) });
  const enemy = unit({ id: 'e', team: 'red', hex: h(0, 0), facing: 0, weaponString: '' });

  it('is empty when the mover only ENTERS a kill zone (no scatter/pursue)', () => {
    // (0,-2) -> (0,-1): enters the enemy's front hex, leaves nothing.
    expect(hostilesLeftZoc(mover, h(0, -2), h(0, -1), [mover, enemy], ALLIANCES, FORMS)).toEqual([]);
  });

  it('reports a hostile whose kill zone was left, regardless of weapon/used', () => {
    // No melee weapon and already pursued: still a "left a ZoC" (drives the scatter).
    const rangedUsed = { ...enemy, weaponString: '', pursuitUsed: true };
    const out = hostilesLeftZoc(mover, h(0, -1), h(0, -2), [mover, rangedUsed], ALLIANCES, FORMS);
    expect(out.map(u => u.id)).toEqual(['e']);
  });

  it('ignores hostiles at a DIFFERENT elevation (ZoC does not cross elevation)', () => {
    const airMover = { ...mover, elevation: 10 };
    const ground = unit({ id: 'g', team: 'red', hex: h(0, 0), facing: 0, weaponString: '', elevation: 0 });
    expect(hostilesLeftZoc(airMover, h(0, -1), h(0, -2), [airMover, ground], ALLIANCES, FORMS)).toEqual([]);
    const air = unit({ id: 'a', team: 'red', hex: h(0, 0), facing: 0, weaponString: '', elevation: 10 });
    expect(hostilesLeftZoc(airMover, h(0, -1), h(0, -2), [airMover, air], ALLIANCES, FORMS).map(u => u.id)).toEqual(['a']);
  });
});

describe('deployed war-machine hostile ZoC', () => {
  const enemy = unit({ id: 'e', team: 'red', hex: h(0, 0), facing: 0 });
  const wm = (over: Partial<Unit> = {}) => unit({
    id: 'wm', team: 'blue', hex: h(0, -1), facing: 0, currentFormation: 'Scattered',
    organizationLevel: 0, deployedWarMachine: true, ...over,
  });

  it('a deployed war machine exerts no ZoC even if its data says formed', () => {
    const deployed = unit({ id: 'd', team: 'red', hex: h(0, 0), facing: 0, deployedWarMachine: true });
    expect(imposesZocOn(deployed, h(0, -1), FORMS)).toBe(false);
  });

  it('detects a deployed war machine inside a hostile horizontal ZoC', () => {
    const target = wm();
    expect(unitInHostileZoc(target, [target, enemy], ALLIANCES, FORMS)).toBe(true);
    expect(deployedWarMachinesInHostileZoc([target, enemy], ALLIANCES, FORMS).map(u => u.id)).toEqual(['wm']);
  });

  it('detects a deployed war machine under an airborne flyer (vertical ZoC)', () => {
    const flyer = unit({ id: 'fly', team: 'red', hex: h(0, 0), facing: 0, elevation: 10, flySpeed: 60 });
    const target = wm({ hex: h(0, 0) });
    expect(unitInHostileZoc(target, [target, flyer], ALLIANCES, FORMS)).toBe(true);
    expect(deployedWarMachinesInHostileZoc([target, flyer], ALLIANCES, FORMS).map(u => u.id)).toEqual(['wm']);
  });

  it('ignores undeployed war machines and units outside the ZoC', () => {
    const undeployed = wm({ deployedWarMachine: false, hex: h(0, -1) });
    expect(deployedWarMachinesInHostileZoc([undeployed, enemy], ALLIANCES, FORMS)).toEqual([]);
    const safe = wm({ hex: h(0, 2) });
    expect(deployedWarMachinesInHostileZoc([safe, enemy], ALLIANCES, FORMS)).toEqual([]);
  });
});
