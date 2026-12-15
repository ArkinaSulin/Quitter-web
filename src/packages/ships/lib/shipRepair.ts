// src/packages/ships/lib/shipRepair.ts
// Repair helpers: damaged deck cards, hull-destruction HP clamp, and the
// combined hull-HP / one-box repair outcome. Pure math; the engine slice in
// ScenarioMap wires these into a SHIP command.

import { ShipBuild } from './shipStats';
import { ShipHitCard, shipHitCards } from './shipCombat';
import { ShipSnapshot, shipHullCardKey } from './shipRuntime';

/**
 * Every card that currently has at least one destroyed box. Hull is included:
 * restoring a hull box is a dry-dock job, never a field repair.
 */
export function shipDamagedCards(
  build: ShipBuild,
  boxState: Record<string, unknown> | null | undefined,
): ShipHitCard[] {
  return shipHitCards(build).filter(card => Number(boxState?.[card.key] ?? 0) > 0);
}

/**
 * Damaged non-Hull cards a field repair may restore. Hull boxes are excluded:
 * a field repair only heals ship HP; restoring a hull box needs a dry dock.
 */
export function shipRepairableComponentCards(
  build: ShipBuild,
  boxState: Record<string, unknown> | null | undefined,
): ShipHitCard[] {
  const hullKey = shipHullCardKey(build);
  return shipDamagedCards(build, boxState).filter(card => card.key !== hullKey);
}

/** Total destroyed boxes on every card (the dry-dock restoration quantity). */
export function destroyedBoxCount(
  boxState: Record<string, unknown> | null | undefined,
): number {
  let total = 0;
  for (const value of Object.values(boxState ?? {})) {
    total += Math.max(0, Math.floor(Number(value) || 0));
  }
  return total;
}

/** Restore one box on a card (never below 0). Returns a new box-state map. */
export function repairOneBox(
  boxState: Record<string, unknown>,
  cardKey: string,
): Record<string, unknown> {
  const next = { ...boxState };
  const destroyed = Math.max(0, Number(next[cardKey] ?? 0));
  if (destroyed <= 0) return next;
  if (destroyed === 1) delete next[cardKey];
  else next[cardKey] = destroyed - 1;
  return next;
}

/**
 * Restore one intact box relative to the card's tonnage. A fully destroyed card
 * (0 intact boxes, even with an over-stored destroyed count) becomes 1 intact
 * box; a partially damaged card gains 1 intact box capped at tons (docs/dev/21).
 */
export function restoreCardBox(
  boxState: Record<string, unknown>,
  cardKey: string,
  tons: number,
): Record<string, unknown> {
  const next = { ...boxState };
  const total = Math.max(0, Math.floor(Number(tons) || 0));
  if (total <= 0) return next;
  const destroyedRaw = Math.floor(Number(next[cardKey]) || 0);
  const destroyed = Math.max(0, Math.min(total, destroyedRaw));
  const intactBefore = total - destroyed;
  const intactAfter = intactBefore <= 0 ? 1 : Math.min(total, intactBefore + 1);
  const destroyedAfter = total - intactAfter;
  if (destroyedAfter <= 0) delete next[cardKey];
  else next[cardKey] = destroyedAfter;
  return next;
}

/** True when a card has no intact boxes (0/n destroyed). */
export function shipCardIsDestroyed(
  build: ShipBuild,
  boxState: Record<string, unknown> | null | undefined,
  cardKey: string,
): boolean {
  const card = shipHitCards(build).find(c => c.key === cardKey);
  if (!card || card.tons <= 0) return false;
  return Number(boxState?.[cardKey] ?? 0) >= card.tons;
}

/** Hull HP repair cap: 80% of max. */
export function repairHpCap(shipHpMax: number): number {
  return Math.floor(Math.max(0, shipHpMax) * 0.8);
}

/**
 * Lowest HP the ship has reached. Field repair kits raise current HP but never
 * this value; only a dry-dock Save resets it to the new maximum.
 */
export function minHpAfterDamage(
  previousMin: number | null | undefined,
  newHp: number,
): number {
  const hp = Math.max(0, Math.round(Number(newHp) || 0));
  const min = previousMin == null ? hp : Math.max(0, Math.round(Number(previousMin) || 0));
  return Math.min(min, hp);
}

export interface ShipPatchDamage {
  /** HP currently covered by an emergency field patch. */
  patchedHp: number;
  /** Underlying damage from the worst point to full HP. */
  damageHp: number;
  currentHp: number;
  minHp: number;
  maxHp: number;
  /** Destroyed boxes restored at the dock (Hull included). */
  lostBoxes: number;
}

/**
 * Dry-dock repair amounts. The crew patched the ship up with repair kits, so the
 * dock must strip the patch (current above the worst point) and then repair the
 * real damage (worst point to max). Destroyed boxes are restored separately.
 */
export function computeShipPatchDamage(args: {
  currentHp: number;
  minHp: number | null | undefined;
  maxHp: number;
  lostBoxes?: number;
}): ShipPatchDamage {
  const maxHp = Math.max(0, Math.round(Number(args.maxHp) || 0));
  const currentHp = Math.max(0, Math.min(maxHp, Math.round(Number(args.currentHp) || 0)));
  const minHp = args.minHp == null
    ? currentHp
    : Math.max(0, Math.min(maxHp, Math.round(Number(args.minHp) || 0)));
  return {
    currentHp,
    minHp,
    maxHp,
    patchedHp: Math.max(0, currentHp - minHp),
    damageHp: Math.max(0, maxHp - minHp),
    lostBoxes: Math.max(0, Math.floor(Number(args.lostBoxes) || 0)),
  };
}

export interface HullRepairOutcome {
  newHp: number;
  gained: number;
  /** The repair skill bonus was added to this roll. */
  bonusApplied: boolean;
  /** The repaired HP reached the 80% cap. */
  capped: boolean;
}

/**
 * Resolve one field repair's HP healing. `bonusUsedThisTurn` comes from the
 * repair-bonus turn field: only the first HP-healing repair of the turn adds the
 * repair skill. HP never exceeds the 80% cap and never falls below the current
 * value (a negative skill cannot damage the ship).
 */
export function resolveHullRepair(args: {
  currentHp: number;
  maxHp: number;
  rollTotal: number;
  skillBonus: number;
  bonusUsedThisTurn: boolean;
}): HullRepairOutcome {
  const maxHp = Math.max(0, Math.round(Number(args.maxHp) || 0));
  const currentHp = Math.max(0, Math.min(maxHp, Math.round(Number(args.currentHp) || 0)));
  const cap = repairHpCap(maxHp);
  if (currentHp >= cap) {
    return { newHp: currentHp, gained: 0, bonusApplied: false, capped: true };
  }
  const bonusApplied = !args.bonusUsedThisTurn;
  const roll = Math.max(0, Math.round(Number(args.rollTotal) || 0));
  const bonus = bonusApplied ? Math.round(Number(args.skillBonus) || 0) : 0;
  const newHp = Math.max(currentHp, Math.min(cap, currentHp + roll + bonus));
  return { newHp, gained: newHp - currentHp, bonusApplied, capped: newHp >= cap };
}

/**
 * Whether a field repair would change anything: HP below the 80% cap, or at
 * least one damaged non-Hull card. Hull boxes are dry-dock only, so a hull that
 * is merely damaged at full HP does not enable a field repair. A hull wreck has
 * HP 0 and is blocked by the caller because the dry dock is its only recovery.
 */
export function shipHasRepairableDamage(
  snapshot: ShipSnapshot | null | undefined,
  boxState: Record<string, unknown> | null | undefined,
  shipHp: number,
  shipHpMax: number,
): boolean {
  const build = snapshot?.build;
  if (!build) return false;
  if (shipHp < repairHpCap(shipHpMax)) return true;
  return shipRepairableComponentCards(build, boxState).length > 0;
}
