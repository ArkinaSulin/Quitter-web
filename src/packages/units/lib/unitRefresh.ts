// src/packages/units/lib/unitRefresh.ts
// Guard for authoritative unit refetches: a command's post-write SELECT can be
// overtaken by a later command (e.g. the AI move assist executing faster than
// the player ends the turn). Applying that older snapshot would restore stale
// values such as `actionsAvailable`. A per-unit revision is captured when the
// query starts; a row is only merged when the unit has not changed since.
import { Unit } from '@/types/gameProtocol';

/** Reads the current local revision for one unit (0 when never seen). */
export type UnitRevisionLookup = (unitId: string) => number;

/** The per-turn resources a turn boundary refreshes (no full unit payload). */
export type TurnResourcePatch = Pick<
  Unit,
  | 'actionsAvailable'
  | 'movementPointsAvailable'
  | 'flySpeedAvailable'
  | 'attacksUsed'
  | 'archerReactionUsed'
  | 'pursuitUsed'
  | 'heroicInspirationActive'
  | 'commandSeq'
>;

/**
 * Merge the authoritative turn-resource columns into local units by id.
 * Everything outside the turn resources is preserved, so the boundary sync
 * stays cheap; units absent from the fetch keep their local copy.
 */
export function mergeTurnResources(
  current: Unit[],
  patches: Map<string, TurnResourcePatch>,
): Unit[] {
  return current.map(unit => {
    const patch = patches.get(unit.id);
    return patch ? { ...unit, ...patch } : unit;
  });
}

/**
 * Merge an authoritative unit refetch into local state without regressing a
 * unit that changed while the query was in flight.
 *
 * `revisionsAtRequest` is the revision snapshot taken immediately before the
 * SELECT. If a unit's current revision is different, a newer optimistic apply
 * or realtime event has landed since, so its fetched row may be older - keep
 * the local copy. Units absent from the fetch keep their local copy too.
 */
export function mergeRefreshedUnits(
  current: Unit[],
  fetched: Map<string, Unit>,
  revisionsAtRequest: Map<string, number>,
  currentRevision: UnitRevisionLookup,
): Unit[] {
  return current.map(unit => {
    const incoming = fetched.get(unit.id);
    if (!incoming) return unit;
    const before = revisionsAtRequest.get(unit.id) ?? 0;
    if (currentRevision(unit.id) !== before) return unit;
    return incoming;
  });
}
