import { describe, it, expect } from 'vitest';
import {
  parseStructures, structuresToWalls, isEdgeStructureKey, isHexStructureKey, structureCounts,
  structureTemplatesWithSnapshots,
  structureBlocksOrg, zoneBlocksOrg, structureRangeBonus, structureIsOpen,
  structureStepClimb, structureHexBlocked, structureAuraFlags, structureZones,
  structureClimbProfile,
  structureDoorState, structureDoorHex, canToggleStructureDoor, doorPassThroughHexes,
  structureSurfaceAt, groundFloorAt,
  orgGatesForEntry, describeOrgGateBlock, entryBreakFormation, standingMaxOrg, floatingUnits,
} from '@/packages/movement/lib/mapStructures';
import { meleeWallAc, rangedWallAc, edgeRef } from '@/packages/movement/lib/walls';
import { StructureTemplate } from '@/types/structure';

const template = (over: Partial<StructureTemplate> = {}): StructureTemplate => ({
  id: 't1',
  name: 'Wood Wall',
  description: '',
  anchor: 'edge',
  color: '#c49a58',
  imageUrl: '',
  battlement: true,
  barricade: false,
  sinWave: false,
  ladder: false,
  hexBorder: true,
  mpClimbUp: 1,
  mpClimbDown: 3,
  mpMountedUp: -1,
  mpMountedDown: 4,
  doorHp: 30,
  ac: 10,
  maxHp: 30,
  dt: 15,
  modifiers: [{ kind: 'ac', dice: '2', mode: 'melee' }, { kind: 'ac', dice: '2', mode: 'ranged' }],
  createdAt: '',
  updatedAt: '',
  ...over,
});

describe('key predicates', () => {
  it('distinguishes edge and hex keys', () => {
    expect(isEdgeStructureKey('0,0,3')).toBe(true);
    expect(isHexStructureKey('0,0,3')).toBe(false);
    expect(isHexStructureKey('2,-1')).toBe(true);
    expect(isEdgeStructureKey('2,-1')).toBe(false);
    expect(isEdgeStructureKey('bad')).toBe(false);
  });
});

describe('parseStructures', () => {
  it('keeps valid entries and sanitizes overrides', () => {
    const s = parseStructures({
      '0,0,0': { templateId: 't1', hp: 5.6, doorHp: 20, outside: 'b' },
      '1,-1': { templateId: 't2', open: true },
      'bad': { templateId: 't1' },
      '2,2,9': { templateId: 't1' },
      '3,3,1': { templateId: '' },
      '4,4,1': { hp: 5 },
    });
    expect(Object.keys(s).sort()).toEqual(['0,0,0', '1,-1']);
    expect(s['0,0,0']).toEqual({ templateId: 't1', hp: 6, doorHp: 20, outside: 'b' });
    expect(s['1,-1']).toEqual({ templateId: 't2', open: true });
  });

  it('returns {} for non-objects', () => {
    expect(parseStructures(null)).toEqual({});
    expect(parseStructures([])).toEqual({});
  });

  it('preserves the instance elevation override (round-trip)', () => {
    const s = parseStructures({
      '5,5': { templateId: 't3', elevation: 25 },
      '6,6': { templateId: 't3', elevation: -4.4 },
    });
    expect(s['5,5'].elevation).toBe(25);
    expect(s['6,6'].elevation).toBe(0);
  });

  it('keeps a valid template snapshot and ignores a broken one', () => {
    const snapshot = template({ id: 'snap', name: 'Snapshot Wall' });
    const s = parseStructures({
      '0,0,0': { templateId: 'snap', template: snapshot },
      '1,0,0': { templateId: 'snap', template: { name: 'no id' } },
    });
    expect(s['0,0,0'].template?.name).toBe('Snapshot Wall');
    expect(s['1,0,0'].template).toBeUndefined();
  });
});

describe('structureTemplatesWithSnapshots', () => {
  it('overlays placed snapshots so a deleted library id still resolves', () => {
    const library = { other: template({ id: 'other', name: 'Library Wall' }) };
    const snap = template({ id: 'gone', name: 'Snapshot Wall', maxHp: 99 });
    const merged = structureTemplatesWithSnapshots(
      { '0,0,0': { templateId: 'gone', template: snap } },
      library,
    );
    expect(merged.gone.name).toBe('Snapshot Wall');
    expect(merged.gone.maxHp).toBe(99);
    expect(merged.other.name).toBe('Library Wall');
  });

  it('prefers the snapshot over a changed library row', () => {
    const merged = structureTemplatesWithSnapshots(
      { '0,0,0': { templateId: 't1', template: template({ maxHp: 10, name: 'Old' }) } },
      { t1: template({ maxHp: 30, name: 'New' }) },
    );
    expect(merged.t1.maxHp).toBe(10);
    expect(merged.t1.name).toBe('Old');
  });

  it('returns the library when there is nothing placed', () => {
    expect(structureTemplatesWithSnapshots(undefined, { t1: template() }).t1.id).toBe('t1');
  });
});

describe('structuresToWalls', () => {
  const templates = { t1: template() };

  it('maps in/out onto the canonical sides (outside = a)', () => {
    const walls = structuresToWalls({ '0,0,0': { templateId: 't1', outside: 'a' } }, templates);
    const w = walls['0,0,0'];
    // a = OUTSIDE: no cover/flags. b = INSIDE: cover 2/2. (No face moveCost - the
    // crossing cost is the structure climb, see structureStepClimb.)
    expect(w.a).toEqual({});
    expect(w.b).toEqual({ meleeAc: 2, rangedAc: 2 });
    expect(w.maxHp).toBe(30);
    expect(w.hp).toBe(30);
    expect(w.dt).toBe(15);
    expect(w.doorHp).toBe(30);
    expect(w.doorMax).toBe(30);
    expect(w.source).toBe('map');
  });

  it('swaps faces when outside = b', () => {
    const walls = structuresToWalls({ '0,0,0': { templateId: 't1', outside: 'b' } }, templates);
    // outside = b: a = INSIDE (cover), b = OUTSIDE (no cover).
    expect(walls['0,0,0'].a).toEqual({ meleeAc: 2, rangedAc: 2 });
    expect(walls['0,0,0'].b).toEqual({});
  });

  it('an open/broken door makes the edge a plain passage (no face effects)', () => {
    const g = template({ doorHp: 10, maxHp: 30 });
    const open = structuresToWalls({ '0,0,0': { templateId: 'g', open: true } }, { g });
    expect(open['0,0,0'].a).toEqual({});
    expect(open['0,0,0'].b).toEqual({});
    // A closed door keeps its cover.
    const closed = structuresToWalls({ '0,0,0': { templateId: 'g' } }, { g });
    expect(closed['0,0,0'].b.meleeAc).toBe(2);
  });

  it('carries attack-roll flags on the inside face only (melee vs ranged scope)', () => {
    const aura = template({
      id: 'aura',
      modifiers: [
        { kind: 'advantage', dice: '0', mode: 'melee' },
        { kind: 'grant_disadvantage', dice: '0' },
      ],
    });
    const walls = structuresToWalls({ '0,0,0': { templateId: 'aura', outside: 'a' } }, { aura });
    expect(walls['0,0,0'].a.meleeRoll).toBeUndefined();
    expect(walls['0,0,0'].a.rangedRoll).toBeUndefined();
    expect(walls['0,0,0'].b.meleeRoll).toEqual({ advantage: true, disadvantage: false, grantAdvantage: false, grantDisadvantage: true });
    expect(walls['0,0,0'].b.rangedRoll).toEqual({ advantage: false, disadvantage: false, grantAdvantage: false, grantDisadvantage: true });
  });

  it('applies instance HP/door/open and skips unknown / hex entries', () => {
    const walls = structuresToWalls(
      {
        '0,0,0': { templateId: 't1', hp: 40, doorHp: 10 },
        '1,-1': { templateId: 't1' }, // hex -> ignored
        '2,0,3': { templateId: 'nope' }, // unknown template -> ignored
      },
      templates,
    );
    expect(Object.keys(walls)).toEqual(['0,0,0']);
    expect(walls['0,0,0'].hp).toBe(40);
    expect(walls['0,0,0'].doorHp).toBe(10);
  });

  it('omits HP for a non-destructible template (maxHp 0)', () => {
    const walls = structuresToWalls({ '0,0,0': { templateId: 't1' } }, { t1: template({ maxHp: 0 }) });
    expect(walls['0,0,0'].maxHp).toBeUndefined();
    expect(walls['0,0,0'].hp).toBeUndefined();
  });
});

describe('structureCounts', () => {
  it('counts edge and hex structures separately', () => {
    expect(structureCounts({ '0,0,0': { templateId: 't' }, '1,-1': { templateId: 't' } })).toEqual({ edges: 1, hexes: 1 });
  });
});

describe('max_org_level_allowed gates', () => {
  const spikes = template({ modifiers: [{ kind: 'max_org_level_allowed', dice: '1' }] });

  it('structureBlocksOrg allows org <= value and blocks above', () => {
    expect(structureBlocksOrg(spikes, 0)).toBe(false);
    expect(structureBlocksOrg(spikes, 1)).toBe(false);
    expect(structureBlocksOrg(spikes, 2)).toBe(true);
    expect(structureBlocksOrg(template({ modifiers: [] }), 3)).toBe(false);
    expect(structureBlocksOrg(null, 3)).toBe(false);
  });

  it('zoneBlocksOrg blocks over-level movers only on the zone hex', () => {
    const zones = [{ key: 'z', q: 0, r: 0, name: 'Spikes', color: '#fff', kind: 'max_org_level_allowed' as const, dice: '1', duration: 3, turnsLeft: 3 }];
    expect(zoneBlocksOrg(zones, 0, 0, 2)).toBe(true);
    expect(zoneBlocksOrg(zones, 0, 0, 1)).toBe(false);
    expect(zoneBlocksOrg(zones, 1, 0, 2)).toBe(false);
    expect(zoneBlocksOrg(null, 0, 0, 2)).toBe(false);
  });

  it('orgGatesForEntry enumerates zone, hex and edge gates with verdicts', () => {
    const zones = [{ key: 'z', q: 1, r: 0, name: 'Spikes', color: '#fff', kind: 'max_org_level_allowed' as const, dice: '0', duration: 3, turnsLeft: 3 }];
    const hexGate = template({ id: 'hg', anchor: 'hex', modifiers: [{ kind: 'max_org_level_allowed', dice: '3' }] });
    const edgeGate = template({ id: 'eg', anchor: 'edge', modifiers: [{ kind: 'max_org_level_allowed', dice: '1' }] });
    const structs = {
      '1,0': { templateId: 'hg' },
      '0,0,0': { templateId: 'eg' }, // edge between (0,0) and (1,0)
    };
    const gates = orgGatesForEntry({ q: 0, r: 0 }, { q: 1, r: 0 }, 2, structs, { hg: hexGate, eg: edgeGate }, zones);
    expect(gates.map(g => [g.source, g.max, g.passes])).toEqual([
      ['edge structure', 1, false],
      ['hex structure', 3, true],
      ['zone', 0, false],
    ]);
  });

  it('orgGatesForEntry skips the edge gate when the hexes are not adjacent', () => {
    const edgeGate = template({ id: 'eg', anchor: 'edge', modifiers: [{ kind: 'max_org_level_allowed', dice: '1' }] });
    const structs = { '0,0,0': { templateId: 'eg' } };
    const gates = orgGatesForEntry({ q: 0, r: 0 }, { q: 2, r: 0 }, 2, structs, { eg: edgeGate }, null);
    expect(gates).toEqual([]);
  });

  it('describeOrgGateBlock names the first blocker and marks each test', () => {
    const gates = [
      { source: 'zone' as const, name: 'Spikes', max: 0, passes: false },
      { source: 'hex structure' as const, name: 'Tower', max: 3, passes: true },
    ];
    const block = describeOrgGateBlock('Goblin Warrior C', 'Close Order', 2, { q: 1, r: 0 }, 'enter', gates);
    expect(block?.plain).toBe('Goblin Warrior C cannot enter (1, 0) - Close Order (org level 2) exceeds the Spikes gate (org <= 0)');
    expect(block?.verbose).toContain('X zone "Spikes": org <= 0 (level 2 exceeds)');
    expect(block?.verbose).toContain('OK hex structure "Tower": org <= 3');
  });

  it('describeOrgGateBlock returns null when nothing blocks', () => {
    expect(describeOrgGateBlock('X', 'Open Order', 1, { q: 0, r: 0 }, 'enter', [{ source: 'zone', name: 'Z', max: 2, passes: true }])).toBeNull();
    expect(describeOrgGateBlock('X', 'Open Order', 1, { q: 0, r: 0 }, 'enter', [])).toBeNull();
  });
});

describe('entryBreakFormation / standingMaxOrg', () => {
  const spikes = template({ modifiers: [{ kind: 'max_org_level_allowed', dice: '1' }] });
  const tower = template({ id: 'tower', anchor: 'hex', modifiers: [{ kind: 'max_org_level_allowed', dice: '1' }] });
  const zone = (dice: string, q = 0, r = 0) => ({ key: `z${q},${r}`, q, r, name: 'Spikes', color: '#fff', kind: 'max_org_level_allowed' as const, dice, duration: 3, turnsLeft: 3 });

  it('breaks to the highest formation at or below the strictest gate', () => {
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Shield Wall', { '0,0,0': { templateId: 't1' } }, { t1: spikes }, null)).toBe('Open Order');
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Close Order', { '0,0,0': { templateId: 't1' } }, { t1: spikes }, null)).toBe('Open Order');
  });

  it('returns null when no gate is exceeded', () => {
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Open Order', { '0,0,0': { templateId: 't1' } }, { t1: spikes }, null)).toBeNull();
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Close Order', {}, {}, null)).toBeNull();
  });

  it('uses the strictest cap across zone + hex + edge gates', () => {
    const structs = { '1,0': { templateId: 'tower' }, '0,0,0': { templateId: 't1' } };
    const templates = { tower, t1: spikes };
    // zone (max 0) is strictest -> Scattered
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Phalanx', structs, templates, [zone('0', 1, 0)])).toBe('Scattered');
    // without the zone, edge (max 1) is strictest -> Open Order
    expect(entryBreakFormation({ q: 0, r: 0 }, { q: 1, r: 0 }, 'Phalanx', structs, templates, null)).toBe('Open Order');
  });

  it('standingMaxOrg is the strictest cap from the hex structure and zone, ignoring edges', () => {
    expect(standingMaxOrg({ q: 0, r: 0 }, { '0,0': { templateId: 'tower' } }, { tower }, [zone('1')])).toBe(1);
    expect(standingMaxOrg({ q: 0, r: 0 }, { '0,0': { templateId: 'tower' } }, { tower }, null)).toBe(1);
    expect(standingMaxOrg({ q: 0, r: 0 }, {}, {}, [zone('1')])).toBe(1);
    expect(standingMaxOrg({ q: 0, r: 0 }, {}, {}, null)).toBe(Infinity);
    // an edge structure on the hex is not a standing cap
    expect(standingMaxOrg({ q: 0, r: 0 }, { '0,0,0': { templateId: 't1' } }, { t1: spikes }, null)).toBe(Infinity);
  });
});

describe('hex structure helpers', () => {
  const tower = template({ id: 'tower', anchor: 'hex', mpClimbUp: 2, mpMountedUp: -1, doorHp: 0, modifiers: [{ kind: 'range', dice: '1' }] });
  const gate = template({ id: 'gate', anchor: 'hex', mpClimbUp: 2, mpMountedUp: -1, doorHp: 30, modifiers: [] });
  const templates = { tower, gate };

  it('structureRangeBonus sums range modifiers at the hex', () => {
    expect(structureRangeBonus({ q: 0, r: 0 }, { '0,0': { templateId: 'tower' } }, templates)).toBe(1);
    expect(structureRangeBonus({ q: 0, r: 0 }, { '0,0': { templateId: 'gate' } }, templates)).toBe(0);
    expect(structureRangeBonus({ q: 1, r: 0 }, {}, templates)).toBe(0);
  });

  it('structureStepClimb: a hex rise costs steps x mp_climb_up (undefined for open door / no structure)', () => {
    const templates = { tower: template({ id: 'tower', anchor: 'hex', elevation: 10 }) };
    const structures = { '1,0': { templateId: 'tower' } };
    // Height 10 = 1 step; mp_climb_up default (edge helper) - override to 4 below.
    const t4 = { tower: template({ id: 'tower', anchor: 'hex', elevation: 10, mpClimbUp: 4 }) };
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, structures, t4)).toBe(4);
    // A 20-ft tower = 2 steps.
    const structures20 = { '1,0': { templateId: 'tower' } };
    const t20 = { tower: template({ id: 'tower', anchor: 'hex', elevation: 20, mpClimbUp: 3 }) };
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, structures20, t20)).toBe(6);
    // Open door -> not a climb step.
    const open = { '1,0': { templateId: 'tower', open: true } };
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, open, t4)).toBeUndefined();
    // No structure -> undefined.
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 2, r: 0 }, structures, t4)).toBeUndefined();
  });

  it('structureClimbProfile: a wall on the climbed edge overrides the hex structure stats', () => {
    const tower = template({ id: 'tower', anchor: 'hex', elevation: 20, mpClimbUp: 2, mpClimbDown: 2 });
    const wall = template({ id: 'wall', anchor: 'edge', elevation: 10, mpClimbUp: 1, mpClimbDown: 3 });
    const edgeKey = edgeRef(0, 0, 0).key; // (0,0) -> (1,0)
    const structures = {
      '1,0': { templateId: 'tower' },
      [edgeKey]: { templateId: 'wall' },
    };
    const templates = { tower, wall };

    const profile = structureClimbProfile({ q: 0, r: 0 }, { q: 1, r: 0 }, structures, templates);
    expect(profile).toMatchObject({
      source: 'edge',
      height: 10,
      totalSteps: 1,
      perStep: 1,
      steps: 1,
      cost: 1,
      landingSurface: 20,
      blocked: false,
    });
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, structures, templates)).toBe(1);
  });

  it('structureClimbProfile: hanging on the wall pays only the remaining steps', () => {
    const tower = template({ id: 'tower', anchor: 'hex', elevation: 20, mpClimbUp: 2 });
    const wall = template({ id: 'wall', anchor: 'edge', elevation: 20, mpClimbUp: 2, mpClimbDown: 2 });
    const edgeKey = edgeRef(0, 0, 0).key;
    const structures = {
      '1,0': { templateId: 'tower' },
      [edgeKey]: { templateId: 'wall' },
    };
    const profile = structureClimbProfile(
      { q: 0, r: 0 }, { q: 1, r: 0 }, structures, { tower, wall },
      { currentElevation: 10 },
    );
    expect(profile).toMatchObject({
      source: 'edge',
      totalSteps: 2,
      steps: 1,
      perStep: 2,
      cost: 2,
    });
  });

  it('structureClimbProfile: edge direction picks up vs down stats', () => {
    const wall = template({ id: 'wall', anchor: 'edge', elevation: 10, mpClimbUp: 1, mpClimbDown: 3 });
    const edgeKey = edgeRef(0, 0, 0).key; // a=(0,0) is outside by default
    const structures = { [edgeKey]: { templateId: 'wall' } };
    expect(structureClimbProfile({ q: 0, r: 0 }, { q: 1, r: 0 }, structures, { wall }))
      .toMatchObject({ perStep: 1, cost: 1, source: 'edge' });
    expect(structureClimbProfile({ q: 1, r: 0 }, { q: 0, r: 0 }, structures, { wall }))
      .toMatchObject({ perStep: 3, cost: 3, source: 'edge' });
  });

  it('structureHexBlocked only hard-blocks on a negative MP (doors never gate hex entry)', () => {
    // A closed distinct door (10 < 30) does NOT gate entry - you pay the structure MP.
    const gated = template({ id: 'gated', anchor: 'hex', mpClimbUp: 2, mpMountedUp: -1, doorHp: 10, maxHp: 30 });
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'gated' } }, { gated }, false)).toBe(false);
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'gated', open: false } }, { gated }, false)).toBe(false);
    // The seeded gate fixture (doorHp 30 == maxHp 30) likewise does not gate.
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'gate' } }, templates, false)).toBe(false);
    // Mounted hard-block (mp_mounted_up -1) still blocks.
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'tower' } }, templates, true)).toBe(true);
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'tower' } }, templates, false)).toBe(false);
    // Foot negative hard-block.
    const blockedFoot = template({ id: 'bf', anchor: 'hex', mpClimbUp: -1, mpMountedUp: -1, doorHp: 0 });
    expect(structureHexBlocked({ q: 0, r: 0 }, { '0,0': { templateId: 'bf' } }, { bf: blockedFoot }, false)).toBe(true);
  });

  it('structureIsOpen reflects the instance flag', () => {
    expect(structureIsOpen({ templateId: 'gate' })).toBe(false);
    expect(structureIsOpen({ templateId: 'gate', open: true })).toBe(true);
    expect(structureIsOpen(null)).toBe(false);
  });

  it('structureAuraFlags reads tower modifiers, ignoring open/closed', () => {
    const aura = template({ id: 'a', anchor: 'hex', modifiers: [{ kind: 'advantage', dice: '0' }, { kind: 'grant_disadvantage', dice: '0' }] });
    const f = structureAuraFlags({ q: 0, r: 0 }, { '0,0': { templateId: 'a' } }, { a: aura });
    expect(f).toEqual({ advantage: true, disadvantage: false, grantAdvantage: false, grantDisadvantage: true });
    expect(structureAuraFlags({ q: 2, r: 0 }, {}, {})).toEqual({ advantage: false, disadvantage: false, grantAdvantage: false, grantDisadvantage: false });
  });

  it('instance modifier override beats the template', () => {
    const base = template({ id: 'a', anchor: 'hex', modifiers: [{ kind: 'range', dice: '1' }] });
    const overridden = { '0,0': { templateId: 'a', modifiers: [{ kind: 'range' as const, dice: '3' }] } };
    expect(structureRangeBonus({ q: 0, r: 0 }, overridden, { a: base })).toBe(3);
  });
});

describe('structureZones (hex structures -> ground zones)', () => {
  it('expands a hex structure\'s modifiers into permanent zones; ignores edges', () => {
    const tower = template({ id: 'tower', anchor: 'hex', modifiers: [{ kind: 'range', dice: '1' }, { kind: 'block_attacks', mode: 'ranged', direction: 'in' }] });
    const zones = structureZones(
      { '2,0': { templateId: 'tower' }, '0,0,0': { templateId: 'tower' } }, // the edge is ignored
      { tower },
    );
    expect(zones).toHaveLength(2);
    expect(zones.map(z => [z.q, z.r])).toEqual([[2, 0], [2, 0]]);
    expect(zones[0]).toMatchObject({ kind: 'range', dice: '1', permanent: true });
    expect(zones[1]).toMatchObject({ kind: 'block_attacks', mode: 'ranged', direction: 'in', permanent: true });
  });

  it('returns [] with no structures', () => {
    expect(structureZones(null, {})).toEqual([]);
  });
});

describe('free-placement surface vs normal ground floor', () => {
  const tower = template({ id: 'tower', anchor: 'hex', elevation: 20, doorHp: 30, maxHp: 100 });
  const templates = { tower };
  const closed = { '0,0': { templateId: 'tower' } };
  const open = { '0,0': { templateId: 'tower', open: true } };

  it('free placement uses the structure top, even with an open door', () => {
    expect(structureSurfaceAt({ q: 0, r: 0 }, closed, templates)).toBe(20);
    expect(structureSurfaceAt({ q: 0, r: 0 }, open, templates)).toBe(20);
  });

  it('normal ground movement still uses the door floor', () => {
    expect(groundFloorAt({ q: 0, r: 0 }, closed, templates)).toBe(20);
    expect(groundFloorAt({ q: 0, r: 0 }, open, templates)).toBe(0);
  });
});

describe('door state & control (instance-relative)', () => {
  it('no-door stays no-door after equal damage; a real door keeps its gap', () => {
    const nd = template({ id: 'nd', anchor: 'hex', doorHp: null, maxHp: 100 });
    expect(structureDoorState({ templateId: 'nd' }, nd).noDoor).toBe(true);
    expect(structureDoorState({ templateId: 'nd', hp: 60, doorHp: 60 }, nd).noDoor).toBe(true); // damaged equally
    const g = template({ id: 'g', anchor: 'hex', doorHp: 30, maxHp: 100 });
    expect(structureDoorState({ templateId: 'g' }, g).hasDoor).toBe(true);
    expect(structureDoorState({ templateId: 'g' }, g).intact).toBe(true);
    expect(structureDoorState({ templateId: 'g', hp: 60, doorHp: 0 }, g).openOrBroken).toBe(true);
  });

  it('structureDoorHex: hex is itself; edge is the inside hex (opposite outside)', () => {
    expect(structureDoorHex('2,3', { templateId: 'x' })).toEqual({ q: 2, r: 3 });
    const ref = edgeRef(0, 0, 0);
    expect(structureDoorHex(ref.key, { templateId: 'x', outside: 'a' })).toEqual({ q: ref.bq, r: ref.br });
    expect(structureDoorHex(ref.key, { templateId: 'x', outside: 'b' })).toEqual({ q: ref.aq, r: ref.ar });
  });

  it('canToggleStructureDoor needs an intact door + the owner on the door hex', () => {
    const t = template({ id: 'g', anchor: 'hex', doorHp: 30, maxHp: 100 });
    const templates = { g: t };
    const structs = { '1,0': { templateId: 'g' } };
    const owner = { id: 'u', isDeleted: false, hex: { q: 1, r: 0, s: -1 } } as any;
    const allow = () => true;
    const deny = () => false;
    expect(canToggleStructureDoor('1,0', structs, templates, [owner], false, allow)).toBe(true);
    expect(canToggleStructureDoor('1,0', structs, templates, [owner], false, deny)).toBe(false);
    expect(canToggleStructureDoor('1,0', structs, templates, [], false, allow)).toBe(false);
    expect(canToggleStructureDoor('1,0', structs, templates, [], true, deny)).toBe(true); // DM
    const nd = { nd: template({ id: 'nd', anchor: 'hex', doorHp: null, maxHp: 30 }) };
    expect(canToggleStructureDoor('1,0', { '1,0': { templateId: 'nd' } }, nd, [owner], true, allow)).toBe(false);
  });

  it('doorPassThroughHexes: occupied hex structure with an open/broken door', () => {
    const t = template({ id: 'g', anchor: 'hex', doorHp: 30, maxHp: 100 });
    const t2 = template({ id: 'g2', anchor: 'hex', doorHp: 30, maxHp: 100 });
    const occupied = new Set(['1,0', '2,0']);
    const s = { '1,0': { templateId: 'g', open: true }, '2,0': { templateId: 'g2' } };
    const pt = doorPassThroughHexes(s as any, { g: t, g2: t2 } as any, occupied);
    expect(pt.has('1,0')).toBe(true); // open door
    expect(pt.has('2,0')).toBe(false); // intact door
  });

  it('waives the structure climb when the door is open/broken', () => {
    const t = template({ id: 'g', anchor: 'edge', elevation: 10, mpClimbUp: 4, doorHp: 30, maxHp: 100 });
    const key = edgeRef(0, 0, 0).key; // edge (0,0) -> (1,0)
    const closed = { [key]: { templateId: 'g' } };
    // Closed door -> a solid wall: 1 step x 4.
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, closed, { g: t })).toBe(4);
    // Open door -> a plain passage: no climb.
    const open = { [key]: { templateId: 'g', open: true } };
    expect(structureStepClimb({ q: 0, r: 0 }, { q: 1, r: 0 }, open, { g: t })).toBeUndefined();
  });
});

describe('edge structure cover (wood wall regression)', () => {
  const woodWall = template({ id: 'wood-wall', anchor: 'edge' });
  const templates = { 'wood-wall': woodWall };

  it('grants AC only to the inside defender (never the outside)', () => {
    // outside = a: (0,0) outside, (1,0) inside.
    const wA = structuresToWalls({ '0,0,0': { templateId: 'wood-wall', outside: 'a' } }, templates);
    expect(meleeWallAc(wA, { q: 0, r: 0 }, { q: 1, r: 0 })).toBe(2); // defender inside
    expect(rangedWallAc(wA, { q: 0, r: 0 }, { q: 1, r: 0 })).toBe(2);
    expect(meleeWallAc(wA, { q: 1, r: 0 }, { q: 0, r: 0 })).toBe(0); // defender outside
    // outside = b: (0,0) inside, (1,0) outside.
    const wB = structuresToWalls({ '0,0,0': { templateId: 'wood-wall', outside: 'b' } }, templates);
    expect(meleeWallAc(wB, { q: 1, r: 0 }, { q: 0, r: 0 })).toBe(2); // defender inside
    expect(meleeWallAc(wB, { q: 0, r: 0 }, { q: 1, r: 0 })).toBe(0); // defender outside
  });
});

describe('floatingUnits (units left unsupported after a structure is removed)', () => {
  const unit = (over: any = {}) => ({
    id: 'u', isDeleted: false, attachedToUnitId: null, climbTo: null, elevation: 0,
    flySpeed: 0, hex: { q: 0, r: 0, s: 0 }, ...over,
  });

  it('reports a non-flyer whose elevation exceeds the hex surface only after removal', () => {
    const structures = { '0,0': { templateId: 'tower' } };
    const templates = { tower: template({ id: 'tower', anchor: 'hex', elevation: 10 }) };
    const onTop = unit({ elevation: 10 });
    const grounded = unit({ id: 'g', elevation: 0 });
    // Tower still stands -> nobody floats.
    expect(floatingUnits([onTop, grounded] as any, structures, templates)).toEqual([]);
    // Tower gone -> the unit on top is floating.
    expect(floatingUnits([onTop, grounded] as any, {}, templates).map(u => u.id)).toEqual(['u']);
  });

  it('ignores flyers, hung climbers, and attached riders', () => {
    const list = [
      unit({ id: 'fly', elevation: 20, flySpeed: 6 }),
      unit({ id: 'climb', elevation: 10, climbTo: '1,0' }),
      unit({ id: 'rider', elevation: 10, attachedToUnitId: 'host' }),
    ];
    expect(floatingUnits(list as any, {}, {})).toEqual([]);
  });

  it('exempts a climber braced on an ADJACENT hex structure at its height', () => {
    const tower = template({ id: 'tower', anchor: 'hex', elevation: 10 });
    // Unit elevated at 10 in (0,0), gripping the tower on the neighbour (1,0).
    const climber = unit({ elevation: 10 });
    expect(floatingUnits([climber] as any, { '1,0': { templateId: 'tower' } }, { tower })).toEqual([]);
    // A SHORTER structure does not support it -> still floating.
    const short = template({ id: 'short', anchor: 'hex', elevation: 5 });
    expect(floatingUnits([climber] as any, { '1,0': { templateId: 'short' } }, { short }).map(u => u.id)).toEqual(['u']);
  });

  it('exempts a climber gripping an EDGE structure on its own edge', () => {
    const wall = template({ id: 'wall', anchor: 'edge', elevation: 10 });
    const climber = unit({ elevation: 10 });
    const key = edgeRef(0, 0, 0).key;
    expect(floatingUnits([climber] as any, { [key]: { templateId: 'wall' } }, { wall })).toEqual([]);
  });
});
