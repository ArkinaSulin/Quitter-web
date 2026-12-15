// src/packages/ships/lib/shipCombat.ts
// Pure ship combat math: range bands, firing arcs, attack mode, mass-scaled
// damage, ram/collision, weighted component selection, and reload progression.
// The UI/engine slice wires these into commands later.

import { Hex, CargoHazard } from '@/types/gameProtocol';
import { hexDirIndex } from '@/packages/primitives';
import { ShipAreaShape, ShipDeckRegion, ShipSaveChoice, ShipWeapon, WeaponArc } from '@/types/ship';
import { COMPONENT_NAMES, ShipBuild, componentById, componentByName, computeMassBreakdown, effectiveRuddersFromTons } from './shipStats';
import { deckOrderedCardKeys, findCardSlot } from './deckLayout';
import { effectiveWeaponArcs } from './weaponArcs';
import { weaponById, weaponTons } from './shipStats';
import { cardRepairLockActive, type ShipCardStepState } from './cardSteps';

export type ShipRangeBand = 'tooClose' | 'normal' | 'disadvantage' | 'outOfRange' | 'invalid';

export interface ShipAttackMode {
  mode: 'none' | 'normal' | 'disadvantage';
  reason: string;
}

/** Range band for a ship weapon: <=min no shot, >max no shot, >range disadvantage. */
export function shipRangeBand(distance: number, weapon: Pick<ShipWeapon, 'minRange' | 'range' | 'maxRange'>): ShipRangeBand {
  const d = Math.max(0, Math.floor(distance));
  if (!Number.isFinite(d)) return 'invalid';
  if (weapon.minRange > 0 && d <= weapon.minRange) return 'tooClose';
  if (weapon.maxRange > 0 && d > weapon.maxRange) return 'outOfRange';
  if (weapon.range > 0 && d > weapon.range) return 'disadvantage';
  return 'normal';
}

/**
 * Relative sector of a target at any range: four roughly 90deg sectors around the
 * ship's facing. The dial uses the same spans, so bow/starboard/stern/port all
 * cover about a quarter circle. Hex targets near a boundary are assigned by
 * their centre bearing.
 * `arcsEnabled` false = 360deg.
 */
export function shipTargetArc(origin: Hex, facing: number, target: Hex): WeaponArc | null {
  const dq = target.q - origin.q;
  const dr = target.r - origin.r;
  if (dq === 0 && dr === 0) return null;
  // Axial -> screen bearing (0deg = north, clockwise positive).
  const x = dq + dr / 2;
  const y = (dr * Math.sqrt(3)) / 2;
  const bearing = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  const facingAngle = (((Math.floor(facing) || 0) % 6) + 6) % 6 * 60;
  const relative = (bearing - facingAngle + 360) % 360;
  if (relative < 45 || relative >= 315) return 'bow';
  if (relative < 135) return 'starboard';
  if (relative < 225) return 'stern';
  return 'port';
}

export function shipArcAllowed(
  arcs: WeaponArc[],
  targetArc: WeaponArc | null,
  arcsEnabled = true,
): boolean {
  if (!arcsEnabled) return true;
  if (!targetArc) return false;
  return arcs.includes(targetArc);
}

/** Combine range + arc into the attack mode. */
export function shipAttackMode(
  distance: number,
  weapon: Pick<ShipWeapon, 'minRange' | 'range' | 'maxRange'>,
  arcs: WeaponArc[],
  origin: Hex,
  facing: number,
  target: Hex,
  arcsEnabled = true,
): ShipAttackMode {
  const band = shipRangeBand(distance, weapon);
  if (band === 'tooClose') return { mode: 'none', reason: 'Too close (inside minimum range).' };
  if (band === 'outOfRange') return { mode: 'none', reason: 'Out of range.' };
  const arc = shipTargetArc(origin, facing, target);
  if (!shipArcAllowed(arcs, arc, arcsEnabled)) {
    return { mode: 'none', reason: 'Target is outside this weapon\'s firing arc.' };
  }
  return band === 'disadvantage'
    ? { mode: 'disadvantage', reason: 'Beyond normal range (disadvantage).' }
    : { mode: 'normal', reason: '' };
}

/** Ram/collision damage dice: min(floor(ton/5), 16)d(min(speed x 2, 10)). */
export function shipRamDamage(ton: number, speed: number): { count: number; faces: number } {
  const count = Math.max(1, Math.min(16, Math.floor(Math.max(0, ton) / 5)));
  const faces = Math.max(1, Math.min(10, Math.floor(Math.max(0, speed) * 2)));
  return { count, faces };
}

/** Collision without a ram: half the ram damage (rounded down). */
export function shipCollisionDamage(ton: number, speed: number): { count: number; faces: number } {
  const ram = shipRamDamage(ton, speed);
  return { count: Math.max(1, Math.floor(ram.count / 2)), faces: ram.faces };
}

/** The `HEX_DIRS` direction used for a ram shift/push. Never pass a facing
 *  sector index here: `facingToward` returns a facing, not a direction. */
export function ramShiftDirection(attacker: Hex, target: Hex): number {
  return hexDirIndex(attacker, target);
}

/** A collision amount at or above the target's DT lands; below it is deflected. */
export function damagePastThreshold(amount: number, dt: number): number {
  return amount >= Math.max(0, dt) ? amount : 0;
}

/**
 * Cargo-hazard damage spec. A normal floating-cargo barrel uses the no-ram
 * collision roll (half the ram dice); a future space mine can use a fixed amount
 * that bypasses the damage threshold.
 */
export function cargoHazardSpec(
  hazard: CargoHazard | undefined,
  ton: number,
  speed: number,
): { dice: string; bypassDt: boolean } {
  if (hazard?.kind === 'dice') {
    return { dice: hazard.dice, bypassDt: hazard.bypassDt ?? true };
  }
  const collision = shipCollisionDamage(ton, speed);
  return { dice: `${collision.count}d${collision.faces}`, bypassDt: false };
}

export function rollShipDamage(count: number, faces: number, rng: () => number = Math.random): number {
  let total = 0;
  for (let i = 0; i < Math.max(0, count); i += 1) {
    total += 1 + Math.floor(rng() * Math.max(1, faces));
  }
  return total;
}

export interface ShipHitCard {
  key: string;
  name: string;
  tons: number;
  /** Card AC (catalog value); combat uses max(ship AC, card AC). */
  ac?: number;
  /** Card Damage Threshold (catalog value); combat uses max(ship DT, card DT). */
  dt?: number;
  safe?: boolean;
  kind?: 'component' | 'weapon';
}

/**
 * Pick an eligible card weighted by tonnage, returning the `1..total` component
 * roll and the eligible box pool as well as the chosen card. Weapons are always
 * eligible; safe/armour cards are excluded.
 */
export function pickShipComponentWithRoll(
  cards: ShipHitCard[],
  rng: () => number = Math.random,
): { card: ShipHitCard | null; roll: number; total: number } {
  const eligible = cards.filter(c => !c.safe && c.tons > 0);
  const total = eligible.reduce((sum, c) => sum + c.tons, 0);
  if (total <= 0) return { card: null, roll: 0, total: 0 };
  const roll = 1 + Math.floor(rng() * total);
  let remaining = roll;
  for (const card of eligible) {
    if (remaining <= card.tons) return { card, roll, total };
    remaining -= card.tons;
  }
  return { card: eligible[eligible.length - 1] ?? null, roll, total };
}

/** Pick an eligible card weighted by tonnage. */
export function pickShipComponent(cards: ShipHitCard[], rng: () => number = Math.random): ShipHitCard | null {
  return pickShipComponentWithRoll(cards, rng).card;
}

/** One component ton per full 10 damage (14 -> 1, 21 -> 2, 49 -> 4). */
export function componentTonsForDamage(damage: number): number {
  return Math.max(0, Math.floor((Number(damage) || 0) / 10));
}

/** Component tons actually applied to a card, capped by its remaining boxes. */
export function cappedComponentTons(remainingTons: number, damage: number): number {
  return Math.min(Math.max(0, Math.floor(remainingTons)), componentTonsForDamage(damage));
}

export interface ShipWeaponReloadState {
  progress: number;
  armed: boolean;
}

/** Advance one step of loading. `reloadSteps = 0` is armed immediately. */
export function advanceShipReload(state: ShipWeaponReloadState, reloadSteps: number): ShipWeaponReloadState {
  if (state.armed) return state;
  const needed = Math.max(0, Math.floor(reloadSteps));
  if (needed === 0) return { progress: 0, armed: true };
  const progress = Math.max(0, Math.floor(state.progress)) + 1;
  return { progress, armed: progress >= needed };
}

/** Firing consumes the loaded state. */
export function fireShipWeapon(): ShipWeaponReloadState {
  return { progress: 0, armed: false };
}

/** One hero-ordered load: +1 progress. The card step is tracked separately. */
export function manualShipWeaponLoad(
  state: ShipWeaponReloadState | null | undefined,
  reloadSteps: number,
): ShipWeaponReloadState {
  const needed = Math.max(0, Math.floor(reloadSteps));
  const progress = Math.min(needed, Math.max(0, Math.floor(state?.progress ?? 0)) + 1);
  return {
    progress,
    armed: needed === 0 || progress >= needed,
  };
}

/**
 * Captain-ordered batch load: advance up to `steps` reload progress in one
 * order. The caller has already limited `steps` to the weapon card's remaining
 * card steps and the reload that is still needed.
 */
export function batchShipWeaponLoad(
  state: ShipWeaponReloadState | null | undefined,
  reloadSteps: number,
  steps: number,
): ShipWeaponReloadState {
  const needed = Math.max(0, Math.floor(reloadSteps));
  if (needed === 0) return { progress: 0, armed: true };
  const base = Math.max(0, Math.min(needed, Math.floor(state?.progress ?? 0)));
  const remaining = needed - base;
  const loads = Math.min(Math.max(0, Math.floor(steps)), remaining);
  const progress = base + loads;
  return { progress, armed: progress >= needed };
}

export interface ShipWeaponCard {
  key: string;
  weapon: ShipWeapon;
  region: ShipDeckRegion | null;
  arcs: WeaponArc[];
  crew: number;
  tons: number;
}

/** Every placed weapon card, with its deck region and effective firing arcs. */
export function shipWeaponCards(build: ShipBuild): ShipWeaponCard[] {
  const cards: ShipWeaponCard[] = [];
  if (!build.deckLayout) return cards;
  for (const key of deckOrderedCardKeys(build.deckLayout)) {
    if (!key.startsWith('weapon:')) continue;
    const rowId = key.slice('weapon:'.length).replace(/:\d+$/, '');
    const row = build.templateWeapons.find(w => w.id === rowId);
    const baseWeapon = row ? weaponById(build.weaponsCatalog, row.weaponId) : undefined;
    if (!baseWeapon) continue;
    const ov = build.cardOverrides?.[key];
    const weapon: ShipWeapon = ov ? {
      ...baseWeapon,
      ...(ov.name != null ? { name: ov.name } : {}),
      ...(ov.damage != null ? { damage: ov.damage } : {}),
      ...(ov.reloadSteps != null ? { reloadSteps: Math.max(0, Math.floor(ov.reloadSteps)) } : {}),
      ...(ov.minRange != null ? { minRange: Math.max(0, ov.minRange) } : {}),
      ...(ov.range != null ? { range: Math.max(0, ov.range) } : {}),
      ...(ov.maxRange != null ? { maxRange: Math.max(0, ov.maxRange) } : {}),
      ...(ov.numberOfAttacks != null ? { numberOfAttacks: Math.max(1, Math.floor(ov.numberOfAttacks)) } : {}),
      ...(ov.maxTargets != null ? { maxTargets: Math.max(0, Math.floor(ov.maxTargets)) } : {}),
      ...(ov.grapple != null ? { grapple: ov.grapple } : {}),
      ...(ov.ramType != null ? { ramType: ov.ramType } : {}),
      ...(ov.ac != null ? { ac: ov.ac } : {}),
      ...(ov.dt != null ? { dt: ov.dt } : {}),
      ...(ov.crewRequired != null ? { crew: Math.max(0, ov.crewRequired) } : {}),
    } : baseWeapon;
    const slot = findCardSlot(build.deckLayout, key);
    cards.push({
      key,
      weapon,
      region: slot?.region ?? null,
      arcs: slot ? effectiveWeaponArcs(slot.region, build.weaponArcs?.[key]) : [],
      crew: weapon.crew,
      tons: ov?.tons != null ? Math.max(1, Math.round(ov.tons)) : weaponTons(weapon),
    });
  }
  return cards;
}

/** Every hittable card with its box tonnage (used for per-card damage). */
export function shipHitCards(build: ShipBuild): ShipHitCard[] {
  const out: ShipHitCard[] = [];
  if (!build.deckLayout) return out;
  const m = computeMassBreakdown(build);
  const weaponMap = new Map(shipWeaponCards(build).map(c => [c.key, c]));
  for (const key of deckOrderedCardKeys(build.deckLayout)) {
    const weaponCard = weaponMap.get(key);
    if (weaponCard) {
      out.push({
        key,
        name: weaponCard.weapon.name,
        tons: weaponCard.tons,
        ac: weaponCard.weapon.ac,
        dt: weaponCard.weapon.dt,
        safe: false,
        kind: 'weapon',
      });
      continue;
    }
    if (key.startsWith('component:')) {
      const raw = key.slice('component:'.length);
      const perUnit = /:\d+$/.test(raw);
      const id = raw.replace(/:\d+$/, '');
      const component = componentById(build.components, id);
      if (!component.name) continue;
      let tons = 0;
      switch (component.name) {
        case COMPONENT_NAMES.hull: tons = m.hull; break;
        case COMPONENT_NAMES.deck: tons = m.deck; break;
        case COMPONENT_NAMES.sail: tons = perUnit ? Math.round(component.mass) : m.sails; break;
        case COMPONENT_NAMES.rudder: tons = perUnit ? Math.round(component.mass) : m.rudders; break;
        case COMPONENT_NAMES.cargo: tons = m.cargo; break;
        case COMPONENT_NAMES.helm: tons = perUnit ? Math.round(component.mass) : Math.round(build.helm * component.mass); break;
        case COMPONENT_NAMES.commandBridge: tons = perUnit ? Math.round(component.mass) : Math.round(build.commandBridge * component.mass); break;
        default: tons = Math.round(component.mass); break;
      }
      const ov = build.cardOverrides?.[key];
      out.push({
        key,
        name: ov?.name ?? component.name,
        tons: ov?.tons != null ? Math.max(1, Math.round(ov.tons)) : tons,
        ac: ov?.ac ?? component.ac,
        dt: ov?.dt ?? component.dt,
        safe: !component.hittable,
        kind: 'component',
      });
      continue;
    }
    if (key.startsWith('optional:')) {
      const parts = key.slice('optional:'.length).split(':');
      const id = parts[0];
      const component = componentById(build.components, id);
      if (!component.name) continue;
      const count = parts.length > 1 ? 1 : (build.templateComponents.find(r => r.componentId === id)?.count ?? 1);
      const ov = build.cardOverrides?.[key];
      out.push({
        key,
        name: ov?.name ?? component.name,
        tons: ov?.tons != null ? Math.max(1, Math.round(ov.tons)) : Math.round(component.mass * count),
        ac: ov?.ac ?? component.ac,
        dt: ov?.dt ?? component.dt,
        safe: !component.hittable,
        kind: 'component',
      });
    }
  }
  return out.filter(c => c.tons > 0 && !c.safe);
}

/** Sail/rudder counts that survive destroyed component boxes (1 ton = 1 box). */
export interface SurvivingSailRudder {
  sails: number;
  rudders: number;
}

/**
 * Physical sails/rudders remaining after box damage. A Sail box is one sail; a
 * Rudder is not destroyed until its full mass is gone, so surviving rudder
 * tonnage is divided by the authored rudder mass and rounded up
 * (`effectiveRuddersFromTons`). Per-unit cards count one unit unless their card
 * is destroyed.
 */
export function survivingSailRudder(
  build: ShipBuild,
  boxState: Record<string, unknown> | null | undefined,
  cardState?: ShipCardStepState | null,
): SurvivingSailRudder {
  const designSails = Math.max(0, build.sails);
  const designRudders = Math.max(0, build.rudders);
  if (designSails <= 0 && designRudders <= 0) return { sails: 0, rudders: 0 };
  // Legacy snapshots without a deck layout cannot express box damage; the
  // designed counts stand in.
  if (!build.deckLayout) return { sails: designSails, rudders: designRudders };

  const sailMass = Math.max(0.01, componentByName(build.components, COMPONENT_NAMES.sail).mass || 1);
  const rudderMass = Math.max(0.01, componentByName(build.components, COMPONENT_NAMES.rudder).mass || 1.5);
  let sails = 0;
  let rudders = 0;
  let sawSail = false;
  let sawRudder = false;

  for (const card of shipHitCards(build)) {
    if (card.kind !== 'component') continue;
    if (card.name !== COMPONENT_NAMES.sail && card.name !== COMPONENT_NAMES.rudder) continue;
    const perUnit = /:\d+$/.test(card.key.slice('component:'.length));
    const destroyed = Math.max(0, Number(boxState?.[card.key] ?? 0));
    const repairing = cardRepairLockActive(cardState, card.key);

    if (card.name === COMPONENT_NAMES.sail) {
      sawSail = true;
      if (repairing) continue;
      if (perUnit) {
        if (destroyed < Math.max(1, card.tons)) sails += 1;
      } else {
        const survivingTons = Math.max(0, designSails * sailMass - destroyed);
        sails += survivingTons / sailMass;
      }
    } else if (perUnit) {
      sawRudder = true;
      if (!repairing && destroyed < Math.max(1, card.tons)) rudders += 1;
    } else {
      sawRudder = true;
      if (repairing) continue;
      const survivingTons = Math.max(0, designRudders * rudderMass - destroyed);
      rudders += effectiveRuddersFromTons(designRudders, rudderMass, survivingTons);
    }
  }

  return {
    sails: Math.min(designSails, Math.max(0, Math.ceil(sawSail ? sails : designSails))),
    rudders: Math.min(designRudders, Math.max(0, Math.ceil(sawRudder ? rudders : designRudders))),
  };
}

export function weaponArea(weapon: Pick<ShipWeapon, 'magicDimension' | 'shape' | 'savingThrow' | 'saveDC' | 'onSaveHalfOrNeg'>): {
  dimension: number;
  shape: ShipAreaShape;
  savingThrow: ShipSaveChoice;
  saveDC: number;
  halfOnSave: boolean;
} {
  return {
    dimension: Math.max(0, Math.floor(weapon.magicDimension)),
    shape: weapon.shape,
    savingThrow: weapon.savingThrow,
    saveDC: Math.max(0, Math.floor(weapon.saveDC)),
    halfOnSave: weapon.onSaveHalfOrNeg,
  };
}
