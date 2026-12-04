// src/packages/movement/lib/passThrough.ts
// Friendly-unit pass-through: a PASS-ELIGIBLE mover (Open Order / Scattered /
// Routed, or a hero <= Large) may move THROUGH a pass-eligible friendly unit's
// hex - traversal only, never a destination (no stacking). The mover and the
// unit passed must BOTH be pass-eligible, be friendly, and share a layer.
import { Unit, Hex, Formation, AllianceGroup } from '@/types/gameProtocol';
import { sameAlliance } from '@/packages/primitives';
import { isUnitInteractable } from '@/packages/units';
import { isAirborne } from './flying';
import { isPassThroughUnit } from './formationRules';

/**
 * Hexes a mover may TRAVERSE (enter for pathing, but never stop on) because they
 * hold a friendly pass-eligible unit. `layer` selects the pool: `ground` uses the
 * mover's `surface` (matches `computeOccupiedHexes`), `fly` uses the air layer
 * (actually airborne, matching `airOccupiedHexes`).
 */
export function loosePassThroughHexes(
  units: Unit[],
  mover: Pick<Unit, 'id' | 'team' | 'currentFormation' | 'isHero' | 'sizeCategory'>,
  formationsMap: Record<string, Formation>,
  alliances: Record<string, AllianceGroup>,
  layer: 'ground' | 'fly',
  surface = 0,
  surfaceOf?: (hex: Hex) => number,
): Set<string> {
  const out = new Set<string>();
  if (!isPassThroughUnit(mover, formationsMap[mover.currentFormation])) return out;
  for (const u of units) {
    if (!isUnitInteractable(u) || u.id === mover.id) continue;
    if (!sameAlliance(u.team, mover.team, alliances)) continue;
    if (!isPassThroughUnit(u, formationsMap[u.currentFormation])) continue;
    const elev = u.elevation ?? 0;
    const onLayer = layer === 'fly'
      ? isAirborne(elev, surfaceOf ? surfaceOf(u.hex) : 0)
      : elev === surface;
    if (onLayer) out.add(`${u.hex.q},${u.hex.r}`);
  }
  return out;
}
