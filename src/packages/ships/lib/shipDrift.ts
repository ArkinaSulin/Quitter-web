// src/packages/ships/lib/shipDrift.ts
// Helmless ship drift in wildspace (docs/dev/21): a ship without a functional
// piloted helm keeps its last direction (facing) and last speed, cannot turn or
// declare a new speed, and is moved only by the DM along a straight line during
// its crew-side alliance step.

import { Hex } from '@/types/gameProtocol';
import { HEX_DIRS } from '@/packages/primitives';
import type { Unit } from '@/types/gameProtocol';
import { displayedShipSpeed } from './shipDeclaration';
import { splitSpeedAcrossSteps, shipIsDestroyed, type ShipRuntime } from './shipRuntime';
import { shipHasPilot } from './shipAccess';

/** Flat uncontrolled collision check: d20, no modifiers, 9-20 hits (60%). */
export const SHIP_DRIFT_COLLISION_DC = 9;

/** Last declared speed the helmless ship drifts at (no new declaration). */
export function shipDriftSpeed(
  ship: Pick<ShipRuntime, 'declaredRound' | 'declaredSpeed' | 'lastSpeed'>,
  shipStep: number,
  turnNumber: number,
): number {
  const shown = displayedShipSpeed(ship, shipStep, turnNumber);
  return Math.max(0, Math.floor(shown ?? ship.lastSpeed ?? 0));
}

/** Remaining straight drift hexes this wildspace step (last speed split 5 ways). */
export function shipDriftStepRemaining(
  ship: Pick<ShipRuntime, 'declaredRound' | 'declaredSpeed' | 'lastSpeed' | 'speedSpent'>,
  shipStep: number,
  turnNumber: number,
): number {
  const speed = shipDriftSpeed(ship, shipStep, turnNumber);
  const budgets = splitSpeedAcrossSteps(speed);
  const s = Math.max(1, Math.min(5, Math.floor(shipStep)));
  return Math.max(0, budgets[s - 1] - Math.max(0, ship.speedSpent ?? 0));
}

/** Straight-line hexes ahead of the ship along its current facing. */
export function shipDriftHexes(origin: Hex, facing: number, count: number): Hex[] {
  const dir = HEX_DIRS[((Math.floor(facing) % 6) + 6) % 6];
  const out: Hex[] = [];
  let q = origin.q;
  let r = origin.r;
  for (let i = 0; i < Math.max(0, Math.floor(count)); i += 1) {
    q += dir.q;
    r += dir.r;
    out.push({ q, r, s: -q - r });
  }
  return out;
}

/** A ship that can drift: alive, on the map, visible, and with no pilot. */
export function shipCanDrift(
  ship: Pick<ShipRuntime, 'isDeleted' | 'hidden' | 'hex' | 'snapshot' | 'boxState' | 'shipHp'>,
  units: Unit[],
): boolean {
  if (ship.isDeleted || ship.hidden || !ship.hex) return false;
  if (shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp)) return false;
  return !shipHasPilot(ship as ShipRuntime, units);
}
