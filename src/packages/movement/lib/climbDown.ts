// src/packages/movement/lib/climbDown.ts
// Shared climb-down quote: the context-menu action and the "drag onto an
// adjacent lower hex" descent use the same steps/per-step arithmetic, so the
// displayed price and the charged price can never diverge.
import { Unit } from '@/types/gameProtocol';
import { StructureTemplate } from '@/types/structure';
import { parseClimbTo } from './flying';
import {
  MapStructures,
  crossedEdgeClimbPerStep10,
  structureClimbPerStep10,
  structureSurfaceAt,
} from './mapStructures';

export interface ClimbDownQuote {
  /** 10-ft steps from the current elevation down to the destination surface. */
  steps: number;
  /** MP per 10-ft step (the ascent edge/structure cost, direction-relative). */
  perStep: number;
  cost: number;
  /** Surface the descent lands on (own hex by default). */
  baseSurface: number;
}

/**
 * Price a climb down for a climbing (`climbTo` set) unit.
 *
 * `destSurface` defaults to the unit's own-hex surface (in-place climb down).
 * The per-step rate comes from the edge that was climbed (a ladder's own
 * direction-relative `mp_*`), falling back to the own hex structure - the same
 * rule the ascent uses. Returns `null` when the unit is already at the surface.
 */
export function climbDownQuote(
  unit: Pick<Unit, 'hex' | 'elevation' | 'climbTo' | 'mountId' | 'mountName'>,
  structures: MapStructures | undefined,
  templates: Record<string, StructureTemplate> | undefined,
  destSurface?: number,
): ClimbDownQuote | null {
  const baseSurface = destSurface ?? structureSurfaceAt(unit.hex, structures, templates);
  const curElev = unit.elevation ?? 0;
  const steps = Math.max(0, Math.round((curElev - baseSurface) / 10));
  if (steps <= 0) return null;

  const isMounted = !!(unit.mountId || unit.mountName);
  const target = parseClimbTo(unit.climbTo);
  const ownInst = structures?.[`${unit.hex.q},${unit.hex.r}`];
  const ownT = ownInst ? templates?.[ownInst.templateId] : undefined;
  const edgePerStep = target
    ? crossedEdgeClimbPerStep10(
        unit.hex,
        { q: target.q, r: target.r },
        structures,
        templates,
        { isMounted },
      )
    : null;
  const perStep = edgePerStep ?? structureClimbPerStep10(ownT, ownInst, { isMounted });
  return { steps, perStep, cost: steps * perStep, baseSurface };
}
