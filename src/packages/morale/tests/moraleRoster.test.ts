import { describe, it, expect } from 'vitest';
import { Unit, Hex, AllianceGroup } from '@/types/gameProtocol';
import { withCombatantSnapshots } from '@/packages/morale/lib/moraleRoster';
import { computeEffectiveMoraleModifier, shouldRout } from '@/packages/morale/lib/unitMorale';

const h = (q: number, r: number): Hex => ({ q, r, s: -q - r });

const makeUnit = (overrides: Partial<Unit> = {}): Unit => ({
  id: 'u1',
  scenarioId: 's1',
  templateId: null,
  unitName: 'Unit',
  raceId: '',
  raceName: '',
  armorName: '',
  mountId: null,
  mountName: '',
  isHero: false,
  attachedToUnitId: null,
  currentTroopCount: 10,
  maxTroopCount: 10,
  level: 1,
  troopHp: 1,
  maxUnitHp: 10,
  currentUnitHp: 10,
  isShielded: false,
  baselineAc: 10,
  currentAc: 10,
  weaponString: '',
  movementPoints: 3,
  movementPointsAvailable: 0,
  aggressiveness: 3,
  baseMorale: 3,
  currentMoraleModifier: 0,
  moraleBoost: 0,
  sizeCategory: 100,
  visualScale: 100,
  currentFormation: 'Open Order',
  organizationLevel: 1,
  formationAvailability: ['Open Order'],
  equipCostGp: 0,
  canCharge: false,
  hex: h(0, 0),
  facing: 0,
  team: 'blue',
  hidden: false,
  isDeleted: false,
  ignoreMoraleChecks: false,
  isCharging: false,
  chargeDistance: 0,
  commandSeq: 0,
  actionsAvailable: 2,
  attacksUsed: 0,
  archerReactionUsed: false,
  pursuitUsed: false,
  heroicInspirationActive: false,
  activeWeaponIndex: 0,
  strSav: 0, dexSav: 0, conSav: 0, intSav: 0, wisSav: 0, chaSav: 0,
  str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0,
  attachedPosition: null,
  ...overrides,
});

const ALLIANCES: Record<string, AllianceGroup> = { blue: 'friendly', red: 'enemy' };

describe('withCombatantSnapshots', () => {
  it('substitutes the given combatants by id and preserves the rest', () => {
    const a = makeUnit({ id: 'a', hex: h(0, 0) });
    const b = makeUnit({ id: 'b', hex: h(1, 0) });
    const aLanded = { ...a, hex: h(2, 0) };
    const roster = withCombatantSnapshots([a, b], [aLanded]);
    expect(roster[0]).toBe(aLanded);
    expect(roster[1]).toBe(b);
  });

  it('ignores missing snapshots and ids not in the roster', () => {
    const a = makeUnit({ id: 'a' });
    expect(withCombatantSnapshots([a], [null, makeUnit({ id: 'ghost' })])).toEqual([a]);
  });
});

describe('morale check uses the post-move attacker position', () => {
  // A swooping flyer on the victim's hex: same-hex vertical kill zone (10 ft up).
  const victim = makeUnit({ id: 'v', team: 'blue', hex: h(0, 0), elevation: 0 });
  const swoopingFlyer = makeUnit({
    id: 'f', team: 'red', hex: h(0, 0), elevation: 10,
    flySpeed: 60, flySpeedAvailable: 60, isCharging: true, currentFormation: 'Open Order',
  });

  it('counts the flyer on the hex and breaks morale where the launch-hex roster does not', () => {
    const staleFlyer = { ...swoopingFlyer, hex: h(6, 0) };
    const landed = [victim, swoopingFlyer];
    const stale = withCombatantSnapshots(
      [victim, swoopingFlyer],
      [{ ...swoopingFlyer, hex: h(6, 0) }],
    );
    const modLanded = computeEffectiveMoraleModifier(victim, landed, ALLIANCES, null);
    const modStale = computeEffectiveMoraleModifier(victim, stale, ALLIANCES, null);
    expect(modLanded).toBeLessThan(modStale);

    // Break exactly when the flyer's threat is counted.
    const breakAt = { ...victim, baseMorale: -modStale + 1 };
    const landedRoster = [breakAt, swoopingFlyer];
    const staleRoster = withCombatantSnapshots(
      [breakAt, swoopingFlyer],
      [{ ...swoopingFlyer, hex: staleFlyer.hex }],
    );
    expect(shouldRout(breakAt, staleRoster, ALLIANCES, null)).toBe(false);
    expect(shouldRout(breakAt, landedRoster, ALLIANCES, null)).toBe(true);
  });
});
