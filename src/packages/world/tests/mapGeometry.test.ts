import { describe, it, expect } from 'vitest';
import { hexMpLabelAt, makeCostOfHex, makeBlockedEdge, mpCostOverrides, mpPairText, computeOccupiedHexes, airOccupiedHexes, tokenDrawOrder, isHexOnGrid } from '@/packages/world/lib/mapGeometry';
import { StructureTemplate } from '@/types/structure';
import { GroundEffect } from '@/types/gameProtocol';
import { directionBetween, edgeRef } from '@/packages/movement';

describe('isHexOnGrid', () => {
  it('uses the axial max coordinate', () => {
    expect(isHexOnGrid({ q: 0, r: 0, s: 0 }, 3)).toBe(true);
    expect(isHexOnGrid({ q: 3, r: -3, s: 0 }, 3)).toBe(true);
    expect(isHexOnGrid({ q: 4, r: -2, s: -2 }, 3)).toBe(false);
    expect(isHexOnGrid({ q: -2, r: 4, s: -2 }, 3)).toBe(false);
  });
});

const template = (over: Partial<StructureTemplate> = {}): StructureTemplate => ({
  id: 't1',
  name: 'Gate',
  description: '',
  anchor: 'hex',
  color: '#c49a58',
  imageUrl: '',
  battlement: false,
  barricade: false,
  sinWave: false,
  ladder: false,
  hexBorder: true,
  mpClimbUp: 4,
  mpClimbDown: 4,
  mpMountedUp: 4,
  mpMountedDown: 4,
  doorHp: null,
  ac: 10,
  maxHp: 30,
  dt: 15,
  modifiers: [],
  createdAt: '',
  updatedAt: '',
  ...over,
});

const zone = (q: number, r: number, dice: string): GroundEffect => ({
  key: `z-${q}-${r}-${dice}`,
  q,
  r,
  name: 'Mud',
  color: '#fff',
  kind: 'mp_cost',
  dice,
  duration: 3,
  turnsLeft: 3,
});

describe('hexMpLabelAt', () => {
  it('is null for a plain hex', () => {
    expect(hexMpLabelAt({ q: 0, r: 0 }, null, null, null)).toBeNull();
    expect(hexMpLabelAt({ q: 0, r: 0 }, {}, {}, [])).toBeNull();
  });

  it('shows a zone mp_cost as a single number (foot == mounted)', () => {
    const label = hexMpLabelAt({ q: 1, r: 0 }, null, null, [zone(1, 0, '2')]);
    expect(label?.text).toBe('2');
    expect(label?.blocked).toBe(false);
  });

  it('ignores a hex structure at the centre - its climb cost is drawn per-edge', () => {
    const t = template({ mpClimbUp: 3, mpMountedUp: -1 });
    expect(hexMpLabelAt({ q: 0, r: 0 }, { '0,0': { templateId: 't1' } }, { t1: t }, null)).toBeNull();
  });

  it('shows the zone mp_cost (foot == mounted) alongside a structure', () => {
    const t = template({ mpClimbUp: 3, mpMountedUp: 3 });
    const label = hexMpLabelAt({ q: 0, r: 0 }, { '0,0': { templateId: 't1' } }, { t1: t }, [zone(0, 0, '5')]);
    expect(label?.text).toBe('5');
  });

  it('takes the highest of multiple terrain-cost zones (not their sum)', () => {
    const label = hexMpLabelAt({ q: 0, r: 0 }, null, null, [zone(0, 0, '4'), zone(0, 0, '2'), zone(0, 0, '7')]);
    expect(label?.text).toBe('7');
  });

  it('waives the structure MP when its door is open/broken', () => {
    const t = template({ mpClimbUp: 3, mpMountedUp: 3, doorHp: 30, maxHp: 30 });
    const label = hexMpLabelAt({ q: 0, r: 0 }, { '0,0': { templateId: 't1', open: true } }, { t1: t }, null);
    expect(label).toBeNull();
  });
});

describe('mpCostOverrides (terrain cost replaces the base MP)', () => {
  it('replaces, not offsets - "4" is 4 MP, not 5', () => {
    expect(mpCostOverrides([zone(0, 0, '4')])).toEqual({ '0,0': 4 });
  });

  it('highest wins when several terrain-cost zones land on one hex', () => {
    expect(mpCostOverrides([zone(0, 0, '2'), zone(0, 0, '5'), zone(0, 0, '3')])).toEqual({ '0,0': 5 });
  });

  it('clamps to 0..9, drops the default 1, and treats negatives as free (0)', () => {
    expect(mpCostOverrides([zone(0, 0, '15')])).toEqual({ '0,0': 9 });
    expect(mpCostOverrides([zone(0, 0, '1')])).toEqual({});
    expect(mpCostOverrides([zone(0, 0, '-2')])).toEqual({ '0,0': 0 });
  });
});

describe('makeCostOfHex', () => {
  const tower = template({ anchor: 'hex', elevation: 10, mpClimbUp: 3, mpMountedUp: 3 });
  const structures = { '0,0': { templateId: 't1' } };

  it('a rising structure step costs the climb (replaces terrain)', () => {
    const cost = makeCostOfHex({}, null, { structures, templates: { t1: tower }, isMounted: false });
    expect(cost(0, 0, -1, 0)).toBe(3); // entering (0,0) from (-1,0): 1 step x 3
  });

  it('a decorative (elevation 0) structure hex falls back to the base terrain (1)', () => {
    const flat = template({ anchor: 'hex', elevation: 0 });
    const cost = makeCostOfHex({}, null, { structures, templates: { t1: flat }, isMounted: false });
    expect(cost(0, 0, -1, 0)).toBe(1);
  });

  it('falls back to the zone mp_cost when there is no climb', () => {
    const cost = makeCostOfHex({ '0,0': 2 }, null, { isMounted: false });
    expect(cost(0, 0, -1, 0)).toBe(2);
  });

  it('returns the base 1 MP for a plain hex', () => {
    const cost = makeCostOfHex({}, null, { isMounted: false });
    expect(cost(0, 0, -1, 0)).toBe(1);
  });
});

describe('makeBlockedEdge - closed doors', () => {
  it('blocks a ground crossing into a closed hex gate; open/broken passes', () => {
    const gate = template({ anchor: 'hex', elevation: 10, doorHp: 10, maxHp: 30 });
    const closed = { '0,0': { templateId: 't1' } };
    const open = { '0,0': { templateId: 't1', open: true } };
    const blocked = (structures: Record<string, unknown>) =>
      makeBlockedEdge(null, { structures: structures as never, templates: { t1: gate } })!(-1, 0, 0, 0);
    expect(blocked(closed)).toBe(true);
    expect(blocked(open)).toBe(false);
  });

  it('blocks a ground crossing over a closed edge gate; open passes', () => {
    const gate = template({ anchor: 'edge', elevation: 10, doorHp: 10, maxHp: 30 });
    const key = edgeRef(-1, 0, directionBetween({ q: -1, r: 0 }, { q: 0, r: 0 })).key;
    const closed = { [key]: { templateId: 't1', outside: 'a' } };
    const open = { [key]: { templateId: 't1', outside: 'a', open: true } };
    const blocked = (structures: Record<string, unknown>) =>
      makeBlockedEdge(null, { structures: structures as never, templates: { t1: gate } })!(-1, 0, 0, 0);
    expect(blocked(closed)).toBe(true);
    expect(blocked(open)).toBe(false);
  });

  it('blocks a ground path step onto a higher structure (elevation is not a walk)', () => {
    const tower = template({ anchor: 'hex', elevation: 10, mpClimbUp: 4, mpClimbDown: 4 });
    const structures = { '2,1': { templateId: 't1' } };
    const edge = makeBlockedEdge(null, { structures: structures as never, templates: { t1: tower }, surface: 0 })!;
    expect(edge(1, 1, 2, 1)).toBe(true);
  });

  it('keeps same-height structure tops walkable', () => {
    const top = template({ anchor: 'hex', elevation: 10 });
    const structures = { '0,0': { templateId: 't1' }, '1,0': { templateId: 't1' } };
    const edge = makeBlockedEdge(null, { structures: structures as never, templates: { t1: top }, surface: 10 })!;
    expect(edge(0, 0, 1, 0)).toBe(false);
  });

  it('does not block movement on a structure top (door is ground-level only)', () => {
    const gate = template({ anchor: 'hex', elevation: 10, doorHp: 10, maxHp: 30 });
    const structures = { '0,0': { templateId: 't1' }, '1,0': { templateId: 't1' } };
    const edge = makeBlockedEdge(null, { structures: structures as never, templates: { t1: gate } })!;
    expect(edge(0, 0, 1, 0)).toBe(false);
  });
});

describe('mpPairText', () => {
  it('collapses equal foot/mounted into one value', () => {
    expect(mpPairText(2, 2)).toBe('2');
    expect(mpPairText(null, null)).toBe('-');
    expect(mpPairText(-1, -1)).toBe('block');
  });

  it('shows foot/mtd only when they differ', () => {
    expect(mpPairText(2, 3)).toBe('foot 2 / mtd 3');
    expect(mpPairText(2, null)).toBe('foot 2 / mtd -');
  });
});

describe('computeOccupiedHexes - standing layers + shared air layer', () => {
  const u = (id: string, q: number, r: number, elevation = 0, over: any = {}) => ({
    id, hex: { q, r, s: -q - r }, elevation, isDeleted: false, attachedToUnitId: null, currentUnitHp: 10, isHero: false, flySpeed: 0, ...over,
  });
  const ground = u('g', 0, 0, 0);
  const garrison = u('t', 0, 0, 10);
  const flyer = u('f', 1, 0, 30);
  const rider = u('h', 0, 0, 10, { attachedToUnitId: 'g' });
  // The garrison's hex has a 10-ft structure top.
  const surfaceOf = (hex: { q: number; r: number }) => (hex.q === 0 && hex.r === 0 ? 10 : 0);

  it('the ground layer holds only elevation-0 units', () => {
    expect(computeOccupiedHexes([ground, garrison, flyer, rider], undefined, 0).has('0,0')).toBe(true);
    expect(computeOccupiedHexes([garrison, flyer], undefined, 0).size).toBe(0);
  });

  it('a structure top is its OWN standing layer, not the air slot', () => {
    expect(computeOccupiedHexes([garrison, flyer], undefined, 10).has('0,0')).toBe(true);
    expect(computeOccupiedHexes([ground], undefined, 10).size).toBe(0);
  });

  it('the air layer holds only actually-airborne units (one shared slot)', () => {
    const air = airOccupiedHexes([ground, garrison, flyer], undefined, surfaceOf);
    expect(air.has('0,0')).toBe(false); // garrison stands on the roof
    expect(air.has('1,0')).toBe(true);  // flyer
  });

  it('an attached/rider hero does not occupy a slot', () => {
    expect(computeOccupiedHexes([rider], undefined, 10).size).toBe(0);
    expect(airOccupiedHexes([rider], undefined, surfaceOf).size).toBe(0);
  });
});

describe('tokenDrawOrder', () => {
  const u = (elevation: number, over: any = {}) => ({ elevation, isDeleted: false, attachedToUnitId: null, currentUnitHp: 10, isHero: false, flySpeed: 0, ...over });
  it('lower elevation first; at equal elevation flying after non-flying, attached hero last', () => {
    const nonFly = u(0);
    const fly = u(0, { flySpeed: 5 });
    const attached = u(0, { isHero: true, attachedToUnitId: 'x' });
    const arr = [attached, fly, nonFly];
    arr.sort(tokenDrawOrder);
    expect(arr).toEqual([nonFly, fly, attached]);
  });
  it('elevation dominates the tie-break', () => {
    const low = u(0, { flySpeed: 5 });
    const high = u(10);
    expect([high, low].sort(tokenDrawOrder)).toEqual([low, high]);
  });
  it('dead units (incl. a fallen flyer) sort to the very bottom', () => {
    const live = u(0);
    const deadFlyer = u(0, { flySpeed: 5, currentUnitHp: 0 });
    expect([live, deadFlyer].sort(tokenDrawOrder)).toEqual([deadFlyer, live]);
  });
});
