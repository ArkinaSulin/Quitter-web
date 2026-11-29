import { describe, it, expect } from 'vitest';
import {
  mapStructureRow,
  mapStructureToRow,
  blankStructureTemplate,
  sanitizeStructureTemplate,
  structureModifiers,
  templateDoorMax,
  structureHasDoor,
  structureHasLadder,
} from '@/packages/movement/lib/structureTemplates';

describe('mapStructureRow', () => {
  it('parses a snake_case row with nullable stats and modifiers', () => {
    const t = mapStructureRow({
      id: 's1',
      name: 'Wood Wall',
      description: 'blocks',
      anchor: 'edge',
      color: '#c49a58',
      image_url: 'img.png',
      battlement: true,
      barricade: false,
      sinWave: false,
      mp_climb_up: null,
      mp_climb_down: null,
      mp_mounted_up: -1,
      mp_mounted_down: 2,
      door_hp: null,
      max_hp: 30,
      dt: 15,
      modifiers: [{ kind: 'ac', delta: 2, mode: 'melee' }],
      created_at: 'a',
      updated_at: 'b',
    });
    expect(t?.anchor).toBe('edge');
    expect(t?.mpClimbUp).toBe(4); // null -> default 4 (columns are NOT NULL DEFAULT 4)
    expect(t?.mpClimbDown).toBe(4);
    expect(t?.mpMountedUp).toBe(-1); // kept (hard block)
    expect(t?.mpMountedDown).toBe(2);
    expect(t?.doorHp).toBeNull();
    expect(t?.maxHp).toBe(30);
    expect(t?.ac).toBe(10); // row omits it -> default AC 10
    expect(mapStructureRow({ ac: 15 }).ac).toBe(15);
    expect(t?.hexBorder).toBe(true); // default when the row omits it
    expect(t?.modifiers).toEqual([{ kind: 'ac', dice: '2', mode: 'melee' }]);
    expect(templateDoorMax(t)).toBe(30); // null door defaults to maxHp
  });

  it('reads hex_border when present', () => {
    expect(mapStructureRow({ hex_border: false }).hexBorder).toBe(false);
  });

  it('reads the ladder decoration flag', () => {
    expect(mapStructureRow({ ladder: true }).ladder).toBe(true);
    expect(mapStructureRow({}).ladder).toBe(false);
  });

  it('normalizes a legacy numeric `delta` into `dice`', () => {
    const t = mapStructureRow({ modifiers: [{ kind: 'ac', delta: 2 }] });
    expect(t.modifiers).toEqual([{ kind: 'ac', dice: '2' }]);
  });

  it('defaults unknown anchors to edge and drops junk modifiers', () => {
    const t = mapStructureRow({ anchor: 'triangle', modifiers: [{ kind: 'nope', delta: 3 }, { kind: 'entry', delta: 2 }] });
    expect(t.anchor).toBe('edge');
    expect(t.modifiers).toEqual([{ kind: 'entry', dice: '2' }]);
  });
});

describe('mapStructureToRow', () => {
  const base = blankStructureTemplate();

  it('writes snake_case columns, nulls pass through', () => {
    const row = mapStructureToRow({ ...base, name: '  Gate Tower  ', anchor: 'hex', doorHp: 30, mpClimbUp: 2, maxHp: 100, dt: 15 });
    expect(row.name).toBe('Gate Tower');
    expect(row.anchor).toBe('hex');
    expect(row.door_hp).toBe(30);
    expect(row.mp_climb_up).toBe(2);
    expect(row.max_hp).toBe(100);
    expect(row.ac).toBe(10); // base default
    expect(row.mp_climb_down).toBe(4); // base default (NOT NULL DEFAULT 4)
  });

  it('writes the ladder decoration flag', () => {
    expect(mapStructureToRow({ ...base, ladder: true }).ladder).toBe(true);
    expect(mapStructureToRow({ ...base }).ladder).toBe(false);
  });

  it('keeps negative movement (hard block) and clamps door to [0, maxHp]', () => {
    const row = mapStructureToRow({ ...base, mpClimbUp: -3 as any, mpMountedUp: 2.6, doorHp: 500, maxHp: -5, dt: 15.4 });
    expect(row.mp_climb_up).toBe(-3);
    expect(row.mp_mounted_up).toBe(3);
    expect(row.max_hp).toBe(0);
    expect(row.door_hp).toBe(0); // clamped to maxHp 0
    expect(row.dt).toBe(15);
  });
});

describe('blankStructureTemplate', () => {
  it('uses the agreed defaults', () => {
    const t = blankStructureTemplate();
    expect(t.maxHp).toBe(30);
    expect(t.dt).toBe(15);
    expect(t.doorHp).toBe(30); // defaults to maxHp (no free passage)
    expect(t.ac).toBe(10);
    expect(t.anchor).toBe('edge');
    expect(t.modifiers).toEqual([]);
  });
});

describe('sanitizeStructureTemplate', () => {
  it('clamps DT and door, drops empty modifiers', () => {
    const t = sanitizeStructureTemplate({
      ...blankStructureTemplate(),
      dt: 1000,
      doorHp: 999,
      modifiers: [{ kind: 'advantage', delta: 0 }, null as any, undefined as any],
    });
    expect(t.dt).toBe(999);
    expect(t.doorHp).toBe(30); // clamped to maxHp
    expect(t.modifiers).toHaveLength(1);
  });
});

describe('structureHasDoor', () => {
  it('is true only for a distinct 0 < door_hp < max_hp pool', () => {
    expect(structureHasDoor({ doorHp: 30, maxHp: 100 } as any)).toBe(true);
    expect(structureHasDoor({ doorHp: 30, maxHp: 30 } as any)).toBe(false); // door == max -> no separate door
    expect(structureHasDoor({ doorHp: null, maxHp: 30 } as any)).toBe(false);
    expect(structureHasDoor({ doorHp: 0, maxHp: 30 } as any)).toBe(false);
    expect(structureHasDoor(null)).toBe(false);
  });
});

describe('structureHasLadder', () => {
  it('reads the template flag, instance override wins', () => {
    expect(structureHasLadder({ ladder: true } as any)).toBe(true);
    expect(structureHasLadder({ ladder: false } as any)).toBe(false);
    expect(structureHasLadder({ ladder: false } as any, { templateId: 't', ladder: true })).toBe(true);
    expect(structureHasLadder({ ladder: true } as any, { templateId: 't', ladder: false })).toBe(false);
    expect(structureHasLadder(null)).toBe(false);
  });
});

describe('structureModifiers', () => {
  it('is null-safe', () => {
    expect(structureModifiers(null)).toEqual([]);
    expect(structureModifiers({ modifiers: [{ kind: 'advantage', delta: 0 }] } as any)).toHaveLength(1);
  });
});
