// src/packages/ships/lib/shipLocks.ts
// Pair locks created by a ram or a grapple weapon. A lock is stored as an
// outgoing edge on the locker's ship (`locks`); the target's incoming lock is
// derived by scanning every ship. A ship can have several outgoing and several
// incoming locks.
import type { ShipLockEdge, ShipLockKind, ShipRuntime } from './shipRuntime';

export interface ShipLockPartner {
  ship: ShipRuntime;
  kind: ShipLockKind;
  direction: 'outgoing' | 'incoming';
}

export function shipOutgoingLocks(ship: Pick<ShipRuntime, 'locks'>): ShipLockEdge[] {
  return ship.locks ?? [];
}

export function shipIncomingLocks(
  ship: Pick<ShipRuntime, 'id'>,
  ships: ShipRuntime[],
): { ship: ShipRuntime; kind: ShipLockKind }[] {
  const out: { ship: ShipRuntime; kind: ShipLockKind }[] = [];
  for (const other of ships) {
    if (other.id === ship.id || other.isDeleted) continue;
    for (const edge of other.locks ?? []) {
      if (edge.targetShipId === ship.id) out.push({ ship: other, kind: edge.kind });
    }
  }
  return out;
}

/** Every ship this ship is locked to, in either direction (unique per ship). */
export function shipLockPartners(
  ship: Pick<ShipRuntime, 'id' | 'locks'>,
  ships: ShipRuntime[],
): ShipLockPartner[] {
  const byId = new Map<string, ShipLockPartner>();
  for (const edge of shipOutgoingLocks(ship)) {
    const other = ships.find(s => s.id === edge.targetShipId && !s.isDeleted);
    if (other) byId.set(other.id, { ship: other, kind: edge.kind, direction: 'outgoing' });
  }
  for (const incoming of shipIncomingLocks(ship, ships)) {
    if (!byId.has(incoming.ship.id)) {
      byId.set(incoming.ship.id, { ship: incoming.ship, kind: incoming.kind, direction: 'incoming' });
    }
  }
  return Array.from(byId.values());
}

export function shipIsLocked(
  ship: Pick<ShipRuntime, 'id' | 'locks'>,
  ships: ShipRuntime[],
): boolean {
  return shipLockPartners(ship, ships).length > 0;
}

/** Add an outgoing edge (idempotent for the same target + kind). */
export function addShipLock(
  ship: Pick<ShipRuntime, 'locks'>,
  targetShipId: string,
  kind: ShipLockKind,
): ShipLockEdge[] {
  const current = ship.locks ?? [];
  if (current.some(edge => edge.targetShipId === targetShipId && edge.kind === kind)) {
    return current;
  }
  return [...current, { targetShipId, kind }];
}

/** Remove the ship's own outgoing non-grapple (piercing) locks. */
export function withoutPiercingLocks(ship: Pick<ShipRuntime, 'locks'>): ShipLockEdge[] {
  return (ship.locks ?? []).filter(edge => edge.kind !== 'piercing');
}

/** Remove the ship's own outgoing grapple locks. */
export function withoutGrappleLocks(ship: Pick<ShipRuntime, 'locks'>): ShipLockEdge[] {
  return (ship.locks ?? []).filter(edge => edge.kind !== 'grapple');
}

/** Remove edges that target `targetShipId` (used when a target disengages). */
export function withoutLocksTargeting(
  ship: Pick<ShipRuntime, 'locks'>,
  targetShipId: string,
): ShipLockEdge[] {
  return (ship.locks ?? []).filter(edge => edge.targetShipId !== targetShipId);
}
