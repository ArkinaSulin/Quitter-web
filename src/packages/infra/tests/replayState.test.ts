import { describe, it, expect } from 'vitest';
import { isReplayStateFresh, REPLAY_STATE_TTL_MS } from '@/packages/infra/lib/replayState';

describe('isReplayStateFresh', () => {
  const now = Date.parse('2026-12-10T12:00:00.000Z');

  it('accepts a recent stamp', () => {
    expect(isReplayStateFresh('2026-12-10T11:30:00.000Z', now)).toBe(true);
  });

  it('rejects a stamp older than the TTL', () => {
    const old = new Date(now - REPLAY_STATE_TTL_MS - 1000).toISOString();
    expect(isReplayStateFresh(old, now)).toBe(false);
  });

  it('rejects a missing or unparseable stamp', () => {
    expect(isReplayStateFresh(null, now)).toBe(false);
    expect(isReplayStateFresh('', now)).toBe(false);
    expect(isReplayStateFresh('not a date', now)).toBe(false);
  });

  it('rejects a future stamp (clock skew)', () => {
    expect(isReplayStateFresh('2026-12-10T12:10:00.000Z', now)).toBe(false);
  });
});
