// Scenario-placed ship markers. Stored in `scenario_runtime_map_data.ships`; this is
// the placement layer only (no ship engine/combat state yet).

import { Hex } from '@/types/gameProtocol';

export interface PlacedShip {
  id: string;
  templateId: string;
  name: string;
  role: string | null;
  imageUrl: string;
  keelLength: number;
  imageOffsetY: number;
  hex: Hex;
  /** Derived from the helm occupant (render-only); null = unmanned/no alliance. */
  alliance?: 'friendly' | 'enemy' | 'neutral' | null;
  /** Crew roster alliance (render-only); contrasts with the helmsman glow. */
  crewAlliance?: 'friendly' | 'enemy' | 'neutral' | null;
  /** DM-hidden (players do not see or interact with it). */
  hidden?: boolean;
  /** Ship facing (0 = nose north; +1 = 60deg clockwise). */
  facing?: number;
  /** Whole-turn remaining movement (current + later steps, or atmosphere pool). */
  movementRemaining?: number;
  /** Declared wildspace speed, or atmospheric speed. */
  speedThisTurn?: number;
  /** Wildspace step 0 declaration: show "-/{last speed}", hide unspent movement. */
  declarationStep?: boolean;
  /** Ship is in a ram/grapple lock (draw the anchor). */
  locked?: boolean;
  /** Temporary speed bonus this turn (sail maxing / spelljamming). */
  speedBonus?: number;
  /** Current / maximum hull HP, for the bar under the readout. */
  shipHp?: number;
  shipHpMax?: number;
  /** Ship altitude in feet (atmosphere). */
  elevation?: number;
  /** Render/hit-test with the flying-unit elevation offset (atmosphere only). */
  airborne?: boolean;
  /** Scenario setting: draw the atmospheric elevation offset + shadow. Default
   *  true; false renders the ship centred on its hex (still drawn on top). */
  elevationOffset?: boolean;
  /** Hexes travelled since the last facing change. */
  turnsSinceFacing?: number;
  /** Effective MC turn gate (base MC - rudder trim). */
  turnDistance?: number;
  /** Destroyed (hull gone or HP 0): greyed, immobile, no speed readout. */
  destroyed?: boolean;
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parsePlacedShips(raw: unknown): PlacedShip[] {
  if (!Array.isArray(raw)) return [];
  const ships: PlacedShip[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, any>;
    const hex = row.hex;
    if (!hex || !Number.isFinite(Number(hex.q)) || !Number.isFinite(Number(hex.r))) continue;
    const id = typeof row.id === 'string' ? row.id : '';
    const name = typeof row.name === 'string' ? row.name : '';
    if (!id || !name) continue;
    const q = Number(hex.q);
    const r = Number(hex.r);
    ships.push({
      id,
      templateId: typeof row.templateId === 'string' ? row.templateId : '',
      name,
      role: typeof row.role === 'string' ? row.role : null,
      imageUrl: typeof row.imageUrl === 'string' ? row.imageUrl : '',
      keelLength: numberOr(row.keelLength, 100),
      imageOffsetY: numberOr(row.imageOffsetY, 0),
      hex: { q, r, s: -q - r },
      hidden: !!row.hidden,
      facing: numberOr(row.facing, 0),
    });
  }
  return ships;
}
