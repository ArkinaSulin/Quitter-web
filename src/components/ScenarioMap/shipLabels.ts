import type { ShipRuntime } from '@/packages/ships';
import { alphaLabel } from '@/packages/units';

/** Runtime ship label: base name + serial letter, matching the ship window title. */
export function shipDisplayName(ship: Pick<ShipRuntime, 'name' | 'serialNumber'>): string {
  return `${ship.name}${ship.serialNumber > 0 ? ` ${alphaLabel(ship.serialNumber)}` : ''}`;
}
