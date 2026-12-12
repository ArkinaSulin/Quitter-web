// src/packages/ships/lib/shipDeclaration.ts
// Wildspace step-0 speed declaration helpers. Declarations are hidden from
// other alliances until the DM ends the declaration phase (UI-level secrecy:
// the value lives on the shared ship row, but public surfaces show last speed).
import { shipIsDestroyed, type ShipRuntime } from './shipRuntime';

type DeclarationShip = Pick<
  ShipRuntime,
  'isDeleted' | 'hidden' | 'hex' | 'snapshot' | 'boxState' | 'shipHp'
>;

/** A ship must declare unless it is deleted, hidden or destroyed. */
export function shipEligibleForDeclaration(ship: DeclarationShip): boolean {
  if (ship.isDeleted || ship.hidden || !ship.hex) return false;
  return !shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp);
}

/** Whether the ship still needs a speed for this round (0 is a valid speed). */
export function shipNeedsDeclaration(
  ship: DeclarationShip & Pick<ShipRuntime, 'declaredRound'>,
  turnNumber: number,
): boolean {
  return shipEligibleForDeclaration(ship) && ship.declaredRound !== turnNumber;
}

export function missingDeclarationShips<T extends DeclarationShip & Pick<ShipRuntime, 'declaredRound'>>(
  ships: T[],
  turnNumber: number,
): T[] {
  return ships.filter(ship => shipNeedsDeclaration(ship, turnNumber));
}

/**
 * First-ever declaration: no last-round speed to accelerate from. A first
 * declaration stores `lastSpeed = -1` until the next round boundary, so a
 * re-declaration inside the same round still allows any 0-12.
 */
export function shipIsFirstDeclaration(
  ship: Pick<ShipRuntime, 'declaredRound' | 'lastSpeed'>,
): boolean {
  return ship.declaredRound === 0 || ship.lastSpeed < 0;
}

/**
 * The speed shown on public surfaces. During the step-0 declaration phase
 * everyone (including the DM) sees the previous round's speed (or null when the
 * ship has never declared); the new declaration is revealed at step 1.
 */
export function displayedShipSpeed(
  ship: Pick<ShipRuntime, 'declaredRound' | 'declaredSpeed' | 'lastSpeed'>,
  shipStep: number,
  turnNumber: number,
): number | null {
  if (shipStep === 0) {
    return ship.declaredRound === 0 || ship.lastSpeed < 0 ? null : ship.lastSpeed;
  }
  return ship.declaredRound === turnNumber ? ship.declaredSpeed : ship.lastSpeed;
}
