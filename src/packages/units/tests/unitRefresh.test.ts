import { describe, it, expect } from 'vitest';
import { Unit } from '@/types/gameProtocol';
import { mergeRefreshedUnits, mergeTurnResources, mergeUnitDeltas, needsFullUnitResync } from '@/packages/units/lib/unitRefresh';

function unit(id: string, actionsAvailable: number): Unit {
  return { id, actionsAvailable } as Unit;
}

describe('mergeRefreshedUnits', () => {
  it('replaces units whose revision did not change while the fetch was in flight', () => {
    const local = [unit('a', 0), unit('b', 0)];
    const fetched = new Map<string, Unit>([
      ['a', unit('a', 2)],
      ['b', unit('b', 2)],
    ]);
    const snapshot = new Map([['a', 0], ['b', 0]]);
    const merged = mergeRefreshedUnits(local, fetched, snapshot, () => 0);
    expect(merged.map(u => u.actionsAvailable)).toEqual([2, 2]);
  });

  it('keeps a unit that changed after the fetch started (stale response)', () => {
    const local = [unit('a', 2), unit('b', 2)];
    const fetched = new Map<string, Unit>([
      ['a', unit('a', 0)],
      ['b', unit('b', 0)],
    ]);
    // `a` did not change, but `b` was updated optimistically after the query.
    const snapshot = new Map([['a', 0], ['b', 0]]);
    const merged = mergeRefreshedUnits(local, fetched, snapshot, id => (id === 'b' ? 1 : 0));
    expect(merged.map(u => u.actionsAvailable)).toEqual([0, 2]);
  });

  it('keeps units missing from the fetch and never-seen revisions default to 0', () => {
    const local = [unit('a', 2), unit('b', 3)];
    const fetched = new Map<string, Unit>([['a', unit('a', 0)]]);
    const merged = mergeRefreshedUnits(local, fetched, new Map(), () => 0);
    expect(merged.map(u => u.actionsAvailable)).toEqual([0, 3]);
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
  it('force replaces a unit even when its revision changed mid-flight', () => {
    const local = [unit('a', 0)];
    const fetched = new Map<string, Unit>([['a', unit('a', 2)]]);
    const snapshot = new Map([['a', 0]]);
    const merged = mergeRefreshedUnits(local, fetched, snapshot, () => 5, true);
    expect(merged[0].actionsAvailable).toBe(2);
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
