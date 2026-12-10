import { describe, it, expect } from 'vitest';
import { stageDamage } from '@/packages/combat/lib/damageStages';

describe('stageDamage', () => {
  it('walks a single hit exactly like the current one-step damage', () => {
    const [stage] = stageDamage(50, 5, [10]);
    expect(stage).toEqual({ from: 50, to: 40, troopsFrom: 10, troopsTo: 8 });
  });

  it('chains host then hero so both sub-steps sum to the combined hit', () => {
    const stages = stageDamage(50, 5, [4, 6]);
    expect(stages).toEqual([
      { from: 50, to: 46, troopsFrom: 10, troopsTo: 10 },
      { from: 46, to: 40, troopsFrom: 10, troopsTo: 8 },
    ]);
    expect(stages[stages.length - 1].to).toBe(40);
    expect(stages[stages.length - 1].troopsTo).toBe(8);
  });

  it('keeps troop loss on the stage that crosses the boundary', () => {
    const stages = stageDamage(50, 5, [1, 1]);
    expect(stages.map(s => s.troopsFrom - s.troopsTo)).toEqual([0, 0]);
    const crossing = stageDamage(45, 5, [4, 2]);
    expect([crossing[0].troopsFrom, crossing[0].troopsTo]).toEqual([9, 9]);
    expect([crossing[1].troopsFrom, crossing[1].troopsTo]).toEqual([9, 8]);
  });

  it('skips zero shares and clamps at zero HP', () => {
    expect(stageDamage(20, 4, [0, 5])).toHaveLength(1);
    expect(stageDamage(3, 4, [10])).toEqual([{ from: 3, to: 0, troopsFrom: 1, troopsTo: 0 }]);
    expect(stageDamage(0, 4, [5])).toEqual([{ from: 0, to: 0, troopsFrom: 0, troopsTo: 0 }]);
  });

  it('honours an explicit starting troop count for the first boundary', () => {
    const [stage] = stageDamage(46, 5, [4], 9);
    expect(stage).toEqual({ from: 46, to: 42, troopsFrom: 9, troopsTo: 9 });
  });

  it('treats a non-positive troopHp as 1', () => {
    expect(stageDamage(4, 0, [2])).toEqual([{ from: 4, to: 2, troopsFrom: 4, troopsTo: 2 }]);
  });
});
