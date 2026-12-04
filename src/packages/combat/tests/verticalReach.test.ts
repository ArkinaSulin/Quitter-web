import { describe, it, expect } from 'vitest';
import { rangedReachDistance, rangedUpHex } from '../lib/verticalReach';

describe('verticalReach', () => {
  it('adds one hex per 10 ft climbed', () => {
    expect(rangedUpHex(0, 0)).toBe(0);
    expect(rangedUpHex(0, 10)).toBe(1);
    expect(rangedUpHex(0, 25)).toBe(2);
    expect(rangedUpHex(10, 30)).toBe(2);
  });

  it('never extends reach when shooting down', () => {
    expect(rangedUpHex(30, 10)).toBe(0);
    expect(rangedReachDistance(3, 30, 10)).toBe(3);
    expect(rangedReachDistance(3, 10, 0)).toBe(3);
  });

  it('combines horizontal and upward distance', () => {
    expect(rangedReachDistance(3, 0, 20)).toBe(5);
    expect(rangedReachDistance(1, 10, 10)).toBe(1);
  });
});
