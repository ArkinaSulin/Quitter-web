// src/packages/ships/lib/shipDamage.ts
// Ship weapon damage is the authored `damage` string. Ram damage is the special
// case (docs/dev/21): floor(effective mass / 5) dice, each with faces equal to
// twice the hexes travelled without turning, capped by the authored ram damage
// string (currently 16d10).

import { ShipWeapon } from '@/types/ship';

/** Dice expression for a normal ship weapon (its authored Damage field). */
export function resolveShipWeaponDamage(
  weapon: Pick<ShipWeapon, 'damage'>,
): string {
  return weapon.damage || '-';
}

export const RAM_DICE_MIN = 1;
export const RAM_DICE_MAX = 16;
export const RAM_FACES_MIN = 1;
export const RAM_FACES_MAX = 10;

export interface RamDamageDice {
  /** Number of dice: floor(effective mass / 5), capped by the authored max. */
  count: number;
  /** Die faces: hexes travelled without turning x 2, capped by the authored max. */
  faces: number;
  /** `NdF` expression. */
  dice: string;
}

/** Parse the authored ram damage cap (`16d10` -> {16, 10}). */
export function ramDamageCap(damage: string | null | undefined): { maxDice: number; maxFaces: number } {
  const match = /^\s*(\d+)\s*d\s*(\d+)\s*$/i.exec(damage ?? '');
  if (!match) return { maxDice: RAM_DICE_MAX, maxFaces: RAM_FACES_MAX };
  return {
    maxDice: Math.max(RAM_DICE_MIN, Math.floor(Number(match[1]) || RAM_DICE_MAX)),
    maxFaces: Math.max(RAM_FACES_MIN, Math.floor(Number(match[2]) || RAM_FACES_MAX)),
  };
}

/**
 * Ram damage dice: `[effective mass / 5] d [traveled distance without turning x 2]`,
 * capped by the authored damage dice/faces (default 16d10).
 */
export function ramDamageDice(
  effectiveMass: number,
  distance: number,
  damageCap?: string | null,
): RamDamageDice {
  const mass = Number.isFinite(effectiveMass) ? Math.max(0, effectiveMass) : 0;
  const travelled = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  const cap = ramDamageCap(damageCap);
  const count = Math.max(RAM_DICE_MIN, Math.min(cap.maxDice, Math.floor(mass / 5)));
  const faces = Math.max(RAM_FACES_MIN, Math.min(cap.maxFaces, Math.floor(travelled * 2)));
  return { count, faces, dice: `${count}d${faces}` };
}
