// src/packages/morale/lib/moraleRoster.ts
// The roster used for a combat morale check. Atomic move+attacks (swoop,
// climb-and-attack, pursuit/opportunity) pass an attacker and/or target at a
// hex/elevation the store has not applied yet. The morale math must see that
// FINAL position, or the attacker's kill-zone threat is missed and a unit can
// sit at <=0 morale without routing.
import { Unit } from '@/types/gameProtocol';

/**
 * `units` with the given combatant snapshots substituted by id. Snapshots that
 * are absent, or whose id is not in the roster, are ignored. The rest of the
 * roster (threat sources, isolation friends, attached heroes) is preserved.
 */
export function withCombatantSnapshots(units: Unit[], snapshots: Array<Unit | null | undefined>): Unit[] {
  const byId = new Map<string, Unit>();
  for (const s of snapshots) {
    if (s) byId.set(s.id, s);
  }
  if (byId.size === 0) return units;
  return units.map(u => byId.get(u.id) ?? u);
}
