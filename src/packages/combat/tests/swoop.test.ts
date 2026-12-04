import { describe, it, expect } from 'vitest';
import { Unit, Hex, AllianceGroup, Formation } from '@/types/gameProtocol';
import { swoopDropVerdict, SwoopContext } from '@/packages/combat/lib/swoop';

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
  formationAvailability: ['Open Order', 'Close Order'],
  equipCostGp: 0,
  raceIconUrl: '',
  unitTypeIconUrl: '',
  customImageUrl: '',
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
  attachedPosition: null,
  ...overrides,
});

const ALLIANCES: Record<string, AllianceGroup> = { blue: 'friendly', red: 'enemy' };
const FORMATIONS: Record<string, Formation> = {};

const swooper = (over: Partial<Unit> = {}) =>
  makeUnit({
    id: 'f',
    team: 'blue',
    hex: h(0, 0),
    facing: 0,
    elevation: 20,
    flySpeed: 60,
    flySpeedAvailable: 60,
    isCharging: true,
    chargeDistance: 0,
    ...over,
  });

const enemy = (over: Partial<Unit> = {}) =>
  makeUnit({ id: 't', team: 'red', hex: h(0, -2), facing: 0, elevation: 0, ...over });

function verdict(attacker: Unit, target: Unit | null, extra: Partial<SwoopContext> = {}) {
  const ctx: SwoopContext = {
    units: extra.units ?? [attacker, ...(target ? [target] : [])],
    alliances: ALLIANCES,
    formations: FORMATIONS,
    ...extra,
  };
  return swoopDropVerdict(attacker, target, ctx);
}

describe('swoopDropVerdict', () => {
  it('accepts a ground enemy two hexes ahead (a full-charge landing)', () => {
    expect(verdict(swooper(), enemy())).toEqual({ ok: true });
  });

  it('refuses an empty hex', () => {
    expect(verdict(swooper(), null).ok).toBe(false);
  });

  it('refuses an ally', () => {
    expect(verdict(swooper(), enemy({ team: 'blue' })).ok).toBe(false);
  });

  it('refuses an adjacent target (a swoop needs a full-charge landing)', () => {
    expect(verdict(swooper(), enemy({ hex: h(0, -1) })).ok).toBe(false);
  });

  it('refuses an airborne target', () => {
    expect(verdict(swooper(), enemy({ elevation: 20 })).ok).toBe(false);
  });

  it('accepts a target standing on a structure top (the roof is its own layer)', () => {
    const roofTarget = enemy({ elevation: 10 });
    const structures = { '0,-2': { templateId: 'tower', elevation: 10 } } as any;
    const templates = { tower: { id: 'tower', name: 'Tower', anchor: 'hex', elevation: 10 } } as any;
    expect(verdict(swooper(), roofTarget, { structures, structureTemplates: templates })).toEqual({ ok: true });
  });

  it('accepts a swoop while a rider is attached (the rider dives with the flyer)', () => {
    const attacker = swooper();
    const rider = makeUnit({
      id: 'r',
      team: 'blue',
      hex: h(0, 0),
      elevation: 20,
      attachedToUnitId: attacker.id,
      attachedPosition: 'rider',
    });
    expect(verdict(attacker, enemy(), { units: [attacker, enemy(), rider] })).toEqual({ ok: true });
  });

  it('ignores an intervening airborne unit on an airborne swoop', () => {
    const attacker = swooper();
    const blocker = makeUnit({ id: 'b', team: 'red', hex: h(0, -1), elevation: 20 });
    expect(verdict(attacker, enemy(), { units: [attacker, enemy(), blocker] })).toEqual({ ok: true });
  });

  it('refuses when the attacker is not actually swooping', () => {
    expect(verdict(swooper({ isCharging: false }), enemy()).ok).toBe(false);
    expect(verdict(swooper({ elevation: 0 }), enemy()).ok).toBe(false);
  });

  it('refuses a target outside the charge wedge', () => {
    // Facing 0 charges only through (0,-1)/(1,-1); a target to the rear is out.
    expect(verdict(swooper(), enemy({ hex: h(0, 2) })).ok).toBe(false);
  });
});
