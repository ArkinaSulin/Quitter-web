// src/packages/infra/lib/replayState.ts
// Freshness guard for the persisted co-watch replay state.
//
// `scenario_replay_state` is written on every playback change and read on mount so
// a late joiner lands where the driver is. Without a TTL, a row left behind by a
// previous session re-opens the scenario in read-only replay days later ("the
// interface does not work"). A stale row is ignored; the next explicit replay
// action overwrites it.

export const REPLAY_STATE_TTL_MS = 2 * 60 * 60 * 1000;

export function isReplayStateFresh(
  updatedAt: string | null | undefined,
  now: number = Date.now(),
  ttlMs: number = REPLAY_STATE_TTL_MS,
): boolean {
  if (!updatedAt) return false;
  const stamp = Date.parse(updatedAt);
  if (!Number.isFinite(stamp)) return false;
  const age = now - stamp;
  return age >= 0 && age <= ttlMs;
}
