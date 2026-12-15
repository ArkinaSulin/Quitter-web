// src/packages/ships/lib/shipCardEdit.ts
// DM runtime card editor: card-level overrides stored in the ship snapshot's
// frozen build (cardOverrides keyed by deck card key), plus admin box edits and
// weapon reload/arc updates. Only this placed ship/card is changed (docs/dev/21).

import type { ShipRamType, WeaponArc } from '@/types/ship';
import {
  ShipBuild,
  ShipCardOverride,
  ShipDerivedStats,
  computeShipBuild,
} from './shipStats';
import { ShipRuntime, ShipSnapshot } from './shipRuntime';
import { ShipCardStepState, clearCardRepairLock } from './cardSteps';
import { ShipWeaponReloadState } from './shipCombat';
import { WEAPON_ARCS, defaultWeaponArcs } from './weaponArcs';
import { findCardSlot } from './deckLayout';

export interface ShipCardEditWeapon {
  damage: string;
  reloadSteps: number;
  reloadProgress: number;
  minRange: number;
  range: number;
  maxRange: number;
  numberOfAttacks: number;
  maxTargets: number;
  grapple: boolean;
  ramType: ShipRamType;
  arcs: WeaponArc[];
}

export interface ShipCardEdit {
  name: string;
  tons: number;
  ac: number;
  dt: number;
  crewRequired: number;
  destroyed: number;
  /** Restore full card also clears the cargo jam flag. */
  clearJam?: boolean;
  weapon?: ShipCardEditWeapon;
}

export interface ShipCardEditResult {
  snapshot: ShipSnapshot;
  boxState: Record<string, unknown>;
  cardState: ShipCardStepState;
  reload: Record<string, ShipWeaponReloadState>;
  stats: ShipDerivedStats;
  cardName: string;
}

function clampInt(value: number, min: number, max?: number): number {
  const n = Math.floor(Number.isFinite(value) ? value : min);
  const lo = Math.max(min, n);
  return max == null ? lo : Math.min(max, lo);
}

export function applyShipCardEdit(
  ship: Pick<ShipRuntime, 'snapshot' | 'boxState' | 'cardState' | 'reload'>,
  cardKey: string,
  edit: ShipCardEdit,
): ShipCardEditResult | null {
  const snapshot = ship.snapshot;
  const build = snapshot?.build;
  if (!snapshot || !build) return null;

  const tons = clampInt(edit.tons, 1);
  const destroyed = clampInt(edit.destroyed, 0, tons);
  const ac = clampInt(edit.ac, 0);
  const dt = clampInt(edit.dt, 0);
  const crewRequired = clampInt(edit.crewRequired, 0);
  const name = edit.name.trim() || cardKey;

  const overrides: Record<string, ShipCardOverride> = { ...(build.cardOverrides ?? {}) };
  const ov: ShipCardOverride = {
    ...(overrides[cardKey] ?? {}),
    name,
    tons,
    ac,
    dt,
    crewRequired,
  };
  let nextBuild: ShipBuild = build;

  let nextReload: Record<string, ShipWeaponReloadState> = { ...(ship.reload ?? {}) };
  if (edit.weapon) {
    const w = edit.weapon;
    const reloadSteps = clampInt(w.reloadSteps, 0);
    const reloadProgress = clampInt(w.reloadProgress, 0, reloadSteps);
    const minRange = clampInt(w.minRange, 0);
    const range = clampInt(w.range, 0);
    const maxRange = clampInt(w.maxRange, 0);
    const numberOfAttacks = clampInt(w.numberOfAttacks, 1);
    const maxTargets = clampInt(w.maxTargets, 0);
    ov.damage = w.damage.trim() || '1d1';
    ov.reloadSteps = reloadSteps;
    ov.minRange = minRange;
    ov.range = range;
    ov.maxRange = maxRange;
    ov.numberOfAttacks = numberOfAttacks;
    ov.maxTargets = maxTargets;
    ov.grapple = !!w.grapple;
    ov.ramType = w.ramType;
    nextReload[cardKey] = {
      progress: reloadSteps === 0 ? 0 : reloadProgress,
      armed: reloadSteps === 0 || reloadProgress >= reloadSteps,
    };
    const region = findCardSlot(build.deckLayout!, cardKey)?.region ?? 'body';
    const defaults = defaultWeaponArcs(region);
    const selected = WEAPON_ARCS.filter(arc => w.arcs.includes(arc));
    const added = selected.filter(arc => !defaults.includes(arc));
    const removed = defaults.filter(arc => !selected.includes(arc));
    const nextArcs = { ...(build.weaponArcs ?? {}) };
    if (added.length === 0 && removed.length === 0) {
      delete nextArcs[cardKey];
    } else {
      nextArcs[cardKey] = {
        ...(added.length > 0 ? { added } : {}),
        ...(removed.length > 0 ? { removed } : {}),
      };
    }
    nextBuild = { ...nextBuild, weaponArcs: nextArcs };
  }
  overrides[cardKey] = ov;
  nextBuild = { ...nextBuild, cardOverrides: overrides };

  const nextBox: Record<string, unknown> = { ...(ship.boxState ?? {}) };
  if (destroyed <= 0) delete nextBox[cardKey];
  else nextBox[cardKey] = destroyed;

  let nextCardState = clearCardRepairLock(ship.cardState ?? {}, cardKey);
  if (edit.clearJam) {
    const entry = nextCardState[cardKey];
    if (entry && entry.jammed != null) {
      const { jammed: _unused, ...rest } = entry;
      nextCardState = { ...nextCardState, [cardKey]: rest };
    }
  }

  const nextSnapshot: ShipSnapshot = {
    ...snapshot,
    build: nextBuild,
    stats: computeShipBuild(nextBuild),
  };
  return {
    snapshot: nextSnapshot,
    boxState: nextBox,
    cardState: nextCardState,
    reload: nextReload,
    stats: nextSnapshot.stats,
    cardName: name,
  };
}
