import { describe, it, expect } from 'vitest';
import { Unit } from '@/types/gameProtocol';
import { mergeRefreshedUnits, mergeTurnResources, mergeUnitDeltas, needsFullUnitResync } from '@/packages/units/lib/unitRefresh';

function unit(id: string, actionsAvailable: number): Unit {
  return { id, actionsAvailable } as Unit;
}

function stampedUnit(id: string, currentUnitHp: number, commandSeq: number): Unit {
  return { id, currentUnitHp, commandSeq } as Unit;
}

describe('mergeRefreshedUnits', () => {
  it('applies a newer command_seq row over the local copy', () => {
    const local = [stampedUnit('a', 0, 3)];
    const fetched = new Map<string, Unit>([['a', stampedUnit('a', 2, 4)]]);
    expect(mergeRefreshedUnits(local, fetched)[0].currentUnitHp).toBe(2);
  });

  it('applies an EQUAL command_seq row (the final state of a command we already know)', () => {
    // Per-field server writes emit several same-seq realtime events and the client
    // keeps only the first, which can carry pre-damage HP. The equal-seq refetch is
    // the correction - it must win (killed-unit "flash back" regression).
    const local = [stampedUnit('a', 10, 7)];
    const fetched = new Map<string, Unit>([['a', stampedUnit('a', 0, 7)]]);
    expect(mergeRefreshedUnits(local, fetched)[0].currentUnitHp).toBe(0);
  });

  it('drops an OLDER command_seq row (stale SELECT overtaken by a newer command)', () => {
    const local = [stampedUnit('a', 0, 9)];
    const fetched = new Map<string, Unit>([['a', stampedUnit('a', 10, 8)]]);
    expect(mergeRefreshedUnits(local, fetched)[0]).toBe(local[0]);
  });

  it('keeps units missing from the fetch', () => {
    const local = [stampedUnit('a', 2, 1), stampedUnit('b', 3, 1)];
    const fetched = new Map<string, Unit>([['a', stampedUnit('a', 0, 1)]]);
    const merged = mergeRefreshedUnits(local, fetched);
    expect(merged.map(u => u.currentUnitHp)).toEqual([0, 3]);
  });

  it('treats a missing command_seq as 0', () => {
    const local = [unit('a', 0)];
    const fetched = new Map<string, Unit>([['a', unit('a', 2)]]);
    expect(mergeRefreshedUnits(local, fetched)[0].actionsAvailable).toBe(2);
  });
});

describe('mergeTurnResources', () => {
  it('overlays only turn resources and preserves every other field', () => {
    const local = [
      { id: 'a', actionsAvailable: 0, movementPointsAvailable: 0, unitName: 'A', currentUnitHp: 7 } as Unit,
      { id: 'b', actionsAvailable: 1, movementPointsAvailable: 2, unitName: 'B' } as Unit,
    ];
    const patches = new Map([['a', {
      actionsAvailable: 2,
      movementPointsAvailable: 0,
      flySpeedAvailable: 0,
      attacksUsed: 0,
      archerReactionUsed: false,
      pursuitUsed: false,
      heroicInspirationActive: false,
      commandSeq: 12,
    }]]);
    const merged = mergeTurnResources(local, patches);
    expect(merged[0]).toMatchObject({
      id: 'a', unitName: 'A', currentUnitHp: 7,
      actionsAvailable: 2, movementPointsAvailable: 0, commandSeq: 12,
    });
    expect(merged[1]).toBe(local[1]);
  });
});

describe('mergeRefreshedUnits (force)', () => {
  it('force applies the fetched row even when its command_seq is older', () => {
    const local = [stampedUnit('a', 0, 5)];
    const fetched = new Map<string, Unit>([['a', stampedUnit('a', 2, 4)]]);
    const merged = mergeRefreshedUnits(local, fetched, true);
    expect(merged[0].currentUnitHp).toBe(2);
  });
});

describe('mergeUnitDeltas', () => {
  it('applies a newer delta row over the local copy', () => {
    const local = [{ id: 'a', actionsAvailable: 2, commandSeq: 3 } as Unit];
    const fetched = new Map<string, Unit>([['a', { id: 'a', actionsAvailable: 1, commandSeq: 4 } as Unit]]);
    expect(mergeUnitDeltas(local, fetched)[0].actionsAvailable).toBe(1);
  });

  it('never regresses a unit carrying a newer optimistic command stamp', () => {
    const local = [{ id: 'a', actionsAvailable: 1, commandSeq: 9 } as Unit];
    const fetched = new Map<string, Unit>([['a', { id: 'a', actionsAvailable: 2, commandSeq: 8 } as Unit]]);
    expect(mergeUnitDeltas(local, fetched)[0]).toBe(local[0]);
  });

  it('leaves units absent from the delta untouched', () => {
    const local = [unit('a', 2), unit('b', 1)];
    const merged = mergeUnitDeltas(local, new Map());
    expect(merged).toEqual(local);
  });
});

describe('needsFullUnitResync', () => {
  it('is true when hydration was incomplete', () => {
    expect(needsFullUnitResync(true, ['a'])).toBe(true);
  });

  it('is true when the payload produced no touched units', () => {
    expect(needsFullUnitResync(false, [])).toBe(true);
  });

  it('is false for a complete payload with touched units', () => {
    expect(needsFullUnitResync(false, ['a'])).toBe(false);
  });
});
