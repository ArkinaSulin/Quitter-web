// src/packages/units/lib/unitRefresh.ts
// Guard for authoritative unit refetches: a command's post-write SELECT can be
// overtaken by a later command (e.g. the AI move assist executing faster than
// the player ends the turn). Applying that older snapshot would restore stale
// values such as `actionsAvailable`. `command_seq` (the monotonic command stamp)
// is the same authority the realtime stream and the optimistic apply use, so a
// fetched row is accepted only when its stamp is not older than the local one.
import { Unit } from '@/types/gameProtocol';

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
 * The rule is `command_seq`, not a wall-clock revision:
 * - an OLDER stamp means the SELECT predates a command the client already has,
 *   so keep the local copy (the undo "snaps back" / lost END_TURN cases);
 * - an EQUAL stamp is the final row of a command the client already knows
 *   about. Per-field server writes emit several realtime events with the same
 *   stamp and the client keeps the first one, which can carry an intermediate
 *   value (e.g. pre-damage HP). An equal-stamp refetch is the only correction
 *   available, so it MUST win - this is the killed-unit "flash back" fix.
 * Units absent from the fetch keep their local copy too.
 */
export function mergeRefreshedUnits(
  current: Unit[],
  fetched: Map<string, Unit>,
  force = false,
): Unit[] {
  return current.map(unit => {
    const incoming = fetched.get(unit.id);
    if (!incoming) return unit;
    if (force) return incoming;
    if ((incoming.commandSeq ?? 0) < (unit.commandSeq ?? 0)) return unit;
    return incoming;
  });
}

/**
 * Merge a watermark delta (rows changed since the last sync) into local state.
 * These rows are authoritative, but an older row must not regress a unit that
 * already carries a newer command stamp (an optimistic command still in flight).
 */
export function mergeUnitDeltas(current: Unit[], fetched: Map<string, Unit>): Unit[] {
  return current.map(unit => {
    const incoming = fetched.get(unit.id);
    if (!incoming) return unit;
    if (incoming.commandSeq < (unit.commandSeq ?? 0)) return unit;
    return incoming;
  });
}

/**
 * Decide whether an undo/redo must fall back to a FULL unit resync (what a page
 * reload does). The command payload can fail to hydrate (query error or missing
 * substeps), which leaves no deltas and no touched ids - the undo is consumed
 * server-side but the client paints nothing. A second undo then "fixes" it.
 */
export function needsFullUnitResync(hydrationIncomplete: boolean, touched: string[]): boolean {
  return hydrationIncomplete || touched.length === 0;
}
