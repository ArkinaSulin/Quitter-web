// src/packages/infra/lib/weaponMappers.ts
// Row <-> object mapping for the `unit_weapons` library table (edited by the Weapon
// Editor page and read by the unit editor / add-weapon modal).
import { Weapon, SaveStat, SAVE_STATS, AreaShape, AREA_SHAPES } from '@/packages/units';

/** A library weapon with its row id + library metadata. */
export interface LibraryWeapon extends Weapon {
  id: string;
  notes: string;
  costGp: number;
  ownerId?: string | null;
}

export function mapWeaponRow(row: any): LibraryWeapon {
  const shape = row?.shape as AreaShape;
  const savingThrow = (row?.saving_throw as string) || 'Dex';
  const attackClass: Weapon['attackClass'] | undefined =
    row?.attack_class === 'personal' || row?.attack_class === 'magic' || row?.attack_class === 'warmachine'
      ? row.attack_class
      // Legacy stored value; normalize on read.
      : row?.attack_class === 'siege'
        ? 'warmachine'
        : row?.war_machine
          ? 'warmachine'
          : undefined;
  const warmachine = attackClass === 'warmachine';
  return {
    id: row?.id,
    name: row?.name || '',
    attackBonus: Number(row?.attack_bonus) || 0,
    damageDice: row?.damage_dice || '1d6',
    isHealing: !!row?.is_healing,
    range: Number(row?.range) || 1,
    maxRange: Number(row?.max_range) || 0,
    magicDimension: Number(row?.magic_dimension) || 0,
    shape: AREA_SHAPES.includes(shape) ? shape : 'circle',
    reach: !!row?.is_reach,
    noRetaliation: !!row?.no_retaliation,
    freeAction: !!row?.free_action,
    isTwoHanded: !!row?.is_two_handed,
    numberOfAttacks: Number(row?.number_of_attacks) || 1,
    onSaveHalfOrNeg: row?.on_save_half_or_neg ?? true,
    savingThrow: (SAVE_STATS.includes(savingThrow as SaveStat) || savingThrow === 'none') ? (savingThrow as SaveStat) : 'Dex',
    saveDC: Number(row?.save_dc) || 10,
    warMachine: attackClass ? attackClass === 'warmachine' : !!row?.war_machine,
    minRange: Math.max(0, Number(row?.min_range) || 0),
    minCrew: Math.max(0, Number(row?.min_crew) || 0),
    ...(attackClass ? { attackClass } : {}),
    reloadSteps: attackClass === 'warmachine'
      ? (row?.reload_steps == null ? 1 : Math.max(0, Number(row.reload_steps) || 0))
      : 0,
    ...(warmachine
      ? { maxTargets: row?.max_targets == null ? 1 : Math.max(0, Number(row.max_targets) || 0) }
      : {}),
    notes: row?.notes || '',
    costGp: Number(row?.cost_gp) || 0,
    ownerId: row?.owner_id || null,
  };
}

/** The writable columns (no id - the DB default supplies it on insert). */
export function mapWeaponToRow(w: LibraryWeapon) {
  const range = Math.max(1, w.range || 1);
  const warmachine = w.attackClass === 'warmachine' || (!w.attackClass && !!w.warMachine);
  return {
    name: w.name.trim(),
    attack_bonus: w.attackBonus || 0,
    damage_dice: w.damageDice.trim(),
    is_healing: !!w.isHealing,
    range,
    max_range: Math.max(w.maxRange || range, range),
    magic_dimension: Math.max(0, w.magicDimension || 0),
    shape: w.shape,
    is_reach: !!w.reach,
    no_retaliation: !!w.noRetaliation,
    free_action: !!w.freeAction,
    is_two_handed: !!w.isTwoHanded,
    number_of_attacks: Math.max(1, w.numberOfAttacks || 1),
    on_save_half_or_neg: w.onSaveHalfOrNeg !== false,
    saving_throw: w.savingThrow || 'Dex',
    save_dc: Math.max(0, w.saveDC ?? 10),
    war_machine: !!w.warMachine,
    min_range: Math.max(0, w.minRange || 0),
    min_crew: Math.max(0, w.minCrew || 0),
    attack_class: w.attackClass ?? (w.warMachine ? 'warmachine' : null),
    reload_steps: warmachine
      ? Math.max(0, Math.floor(w.reloadSteps ?? 1))
      : 0,
    max_targets: warmachine
      ? Math.max(0, Math.floor(w.maxTargets ?? 1))
      : null,
    notes: w.notes || '',
    cost_gp: w.costGp || 0,
  };
}
