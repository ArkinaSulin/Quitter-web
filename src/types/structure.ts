// src/types/structure.ts
// Map structure templates (authored) and instances (placed on a map).
//
// A structure is either EDGE-anchored (walls, barricades, magic barriers) or
// HEX-anchored (gates, towers). Movement is direction-relative: `mpClimbUp/Out` /
// `mpMountedUp/Out`
// are the MP to cross (OUTSIDE->INSIDE for `_in`, INSIDE->OUTSIDE for `_out`;
// a hex uses only `_in`). A negative value is a hard block for that locomotion;
// NULL falls back to the hex terrain cost. Inside/outside is decided when the
// structure is placed (instance `outside`).
//
// Durability is two pools, damaged simultaneously: `doorHp` gates PASSAGE
// (0 = passable) and `maxHp` gates MODIFIERS (<= 0 = destroyed / removed).
// One `modifiers` list carries cover AC, attack-roll flags, the occupant `range`
// aura and the `max_org_level_allowed` cap; per-entry `mode` scopes the
// attack-distance-sensitive kinds (melee vs ranged).
//
// Instances live on the map layers (maps.structures / scenario_runtime_map_data.structures)
// keyed by anchor: "q,r,dir" for edges, "q,r" for hexes. They reference a template
// and may override its runtime state (HP / door HP / outside / open / modifiers).
import { EffectModifier } from '@/types/effects';

export type StructureAnchor = 'edge' | 'hex';

/** Which canonical edge face is the OUTSIDE (battlement side) for a placed edge
 *  structure. The template's `_in` movement fields apply crossing outside->inside. */
export type StructureOutside = 'a' | 'b';

export interface StructureTemplate {
  id: string;
  name: string;
  description: string;
  anchor: StructureAnchor;
  color: string;
  imageUrl: string;
  /** Draw crenellations on the outside face of an edge structure. */
  battlement: boolean;
  /** Draw a line of X marks centred on the edge (barricade - affects both in/out). */
  barricade: boolean;
  /** Draw a magical sine wave centred on the edge (affects both in/out). */
  sinWave: boolean;
  /** Draw a trapezoid ladder decoration on the edge - a purely VISUAL ascend/
   *  descend pathway. It grants no mechanic: the climb cost is the edge's `mp_*`
   *  per 10 ft (`structureClimbCostBetween`), and a free climb is `mp_* = 0`
   *  (`ignore_climb` is a unit/zone effect, not a structure one). */
  ladder: boolean;
  /** Hex structures: draw the thick black hex outline (off for decorative hexes). */
  hexBorder: boolean;
  /** Top surface height in feet where troops stand (0 = decorative / no height).
   *  A wall spans the ground up to this surface. Defaults to 10 when absent. */
  elevation?: number;
  // Climb cost in MP per 10 ft (ascend/descend, foot/mounted). Default 4; 0 = free;
  // negative = hard block. (Not an entry cost - the structure top is terrain.)
  mpClimbUp: number;
  mpClimbDown: number;
  mpMountedUp: number;
  mpMountedDown: number;
  /** Armor Class: an attacker must beat this with each attack (`d20 + attackBonus
   *  >= ac`) for the blow to land; a miss deals no damage. Default 10. */
  ac: number;
  /** Passage gate pool. NULL = no explicit door (app defaults to maxHp). 0 = passable. */
  doorHp: number | null;
  /** Structure pool. <= 0 = destroyed (instance removed). */
  maxHp: number;
  /** Damage Threshold: a single hit at/below this does nothing; above deals full. */
  dt: number;
  modifiers: EffectModifier[];
  createdAt: string;
  updatedAt: string;
  ownerId?: string | null;
}

/** A placed structure: template id + optional runtime overrides. */
export interface StructureInstance {
  templateId: string;
  /**
   * Snapshot of the template taken when the structure was placed. It makes the
   * map self-contained: later template edits/deletes cannot change or break an
   * already placed structure. Older instances have no snapshot and fall back to
   * the shared library.
   */
  template?: StructureTemplate;
  /** Current structure HP (defaults to template maxHp). */
  hp?: number;
  /** Per-instance MAX HP override (defaults to the template's maxHp). */
  maxHp?: number;
  /** Per-instance AC override (defaults to the template's ac). */
  ac?: number;
  /** Per-instance climb-cost overrides (MP per 10 ft; default the template's). */
  mpClimbUp?: number;
  mpClimbDown?: number;
  mpMountedUp?: number;
  mpMountedDown?: number;
  /** Current door HP (defaults to template doorHp, or maxHp when that is null). */
  doorHp?: number;
  /** Edge structures: which canonical face is the outside. */
  outside?: StructureOutside;
  /** Hex structures with a door: the gate is deliberately open (no door gate). */
  open?: boolean;
  /** Per-instance elevation override (inherited from the template when absent). */
  elevation?: number;
  /** Per-instance ladder-decoration override (edge structures). */
  ladder?: boolean;
  /** Per-instance visual lean override for the edge ladder (which side it points
   *  toward). Unset = auto (toward the higher adjacent hex surface). */
  ladderSide?: StructureOutside;
  /** Per-instance modifier override (inherited from the template when absent). */
  modifiers?: EffectModifier[];
}
