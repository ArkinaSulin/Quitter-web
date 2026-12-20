import { describe, it, expect } from 'vitest';
import { rangedReachDistance, rangedEffectiveDistance, rangedUpHex, rangedDownHex } from '../lib/verticalReach';

describe('ranged vertical reach', () => {
  it('rangedUpHex / rangedDownHex: each 10 ft of elevation difference is 1 hex', () => {
    expect(rangedUpHex(0, 0)).toBe(0);
    expect(rangedUpHex(0, 10)).toBe(1);
    expect(rangedUpHex(0, 25)).toBe(2);
    expect(rangedUpHex(10, 30)).toBe(2);
    expect(rangedUpHex(30, 10)).toBe(0);
    expect(rangedDownHex(30, 10)).toBe(2);
    expect(rangedDownHex(10, 30)).toBe(0);
    expect(rangedDownHex(0, 0)).toBe(0);
  });

  it('shooting up adds effective distance for reach', () => {
    expect(rangedReachDistance(3, 0, 20)).toBe(5);
    expect(rangedReachDistance(1, 10, 10)).toBe(1);
  });

  it('shooting down reduces effective distance for reach too (minimum 1)', () => {
    expect(rangedEffectiveDistance(5, 20, 0)).toBe(3);
    expect(rangedReachDistance(5, 30, 0)).toBe(2);
    expect(rangedEffectiveDistance(1, 30, 0)).toBe(1);
  });

  it('rangedReachDistance is the same effective distance', () => {
    expect(rangedReachDistance(4, 0, 10)).toBe(rangedEffectiveDistance(4, 0, 10));
    expect(rangedReachDistance(4, 20, 0)).toBe(rangedEffectiveDistance(4, 20, 0));
  });
});
