// src/components/ScenarioMap/deckMagic.ts
// Shared deck-magic helpers: the exposed-deck-hero targets shown in the area
// window, the compact single-line marker layout (with a small automatic margin),
// and the per-hero save/damage resolution used by ship weapons and by hero casts
// aimed at a ship's exposed deck.
import { Unit } from '@/types/gameProtocol';
import { SubStep } from '@/packages/infra';
import { resolveSpellDamage, rollDamageDetailed } from '@/packages/combat';
import type { DeckMarkerPosition, MagicDeckTarget } from '@/hooks/useMagicCast';

/** One hero shown in a deck area window (save stats captured at cast open). */
export function deckMagicTarget(hero: Unit): MagicDeckTarget {
  return {
    unitId: hero.id,
    name: hero.unitName,
    imageUrl: hero.customImageUrl || hero.raceIconUrl || '',
    snapshot: {
      team: hero.team,
      currentFormation: hero.currentFormation,
      currentTroopCount: hero.currentTroopCount,
      maxTroopCount: hero.maxTroopCount,
      sizeCategory: hero.sizeCategory,
      visualScale: hero.visualScale,
      mountId: hero.mountId,
      flySpeed: hero.flySpeed ?? 0,
    },
    stats: {
      str: hero.strSav ?? 0,
      dex: hero.dexSav ?? 0,
      con: hero.conSav ?? 0,
      int: hero.intSav ?? 0,
      wis: hero.wisSav ?? 0,
      cha: hero.chaSav ?? 0,
    },
  };
}

export function deckMagicTargets(heroes: readonly Unit[]): MagicDeckTarget[] {
  return heroes.map(deckMagicTarget);
}

/** Fraction of the canvas kept clear at each side of the hero line. */
export const DECK_MARKER_MARGIN = 0.08;

/**
 * The automatic compressed line formation used by a deck area window: every
 * exposed hero is placed in one horizontal row, evenly spread across the usable
 * width (arrival order). All heroes always fit on the one canvas.
 */
export function deckMarkerLayout(unitIds: readonly string[]): DeckMarkerPosition[] {
  const count = unitIds.length;
  if (count === 0) return [];
  const usable = 1 - 2 * DECK_MARKER_MARGIN;
  return unitIds.map((unitId, index) => ({
    unitId,
    x: DECK_MARKER_MARGIN + (usable * (index + 0.5)) / count,
    y: 0.5,
  }));
}

/** Marker diameter in canvas pixels; shrinks as the line fills so all fit. */
export function deckMarkerSize(count: number, canvasWidth: number): number {
  const usable = canvasWidth * (1 - 2 * DECK_MARKER_MARGIN);
  const raw = (usable / Math.max(1, count)) * 0.62;
  return Math.max(12, Math.min(40, raw));
}

/** One exposed deck hero's save profile for the shared damage roll. */
export interface DeckHeroSaveProfile {
  unitId: string;
  name: string;
  saveBonus: number;
  saveMode: 'advantage' | 'disadvantage' | 'normal';
  troopHp: number;
  currentUnitHp: number;
  currentTroopCount: number;
  level: number;
}

/** One hero's resolved share of a deck blast. */
export interface DeckHeroHit {
  unitId: string;
  name: string;
  fromHp: number;
  toHp: number;
  fromTroops: number;
  toTroops: number;
  damage: number;
  saved: boolean;
  downed: boolean;
  level: number;
}

export interface DeckHeroDamageResult {
  hits: DeckHeroHit[];
  totalBase: number;
  totalDamage: number;
  saved: Set<string>;
  failed: Set<string>;
  downed: Set<string>;
  steps: SubStep[];
  lines: string[];
  /** Per-marker roll detail for verbose messages. */
  details: DeckMarkerDetail[];
}

/** One covered hero's save outcome for verbose output. */
export interface DeckMarkerSaveDetail {
  unitId: string;
  name: string;
  saveResult: number;
  success: boolean;
  damage: number;
}

/** One blast marker's shared damage roll and each covered hero's save. */
export interface DeckMarkerDetail {
  base: number;
  faces: number[];
  saves: DeckMarkerSaveDetail[];
}

/**
 * Verbose roll line for a deck area blast: each marker's shared damage roll
 * (faces) and every covered hero's save total -> damage. Mirrors the unit-spell
 * `formatSpellRollLine` style. e.g.
 * `{16d10: 1,2,3} base 32 DC 15 -> Aria 18->16, Borin 9->32`
 */
export function formatDeckMagicDetail(
  details: readonly DeckMarkerDetail[],
  damageDice: string,
  saveDC: number,
  noSave: boolean,
): string {
  const sorted = (nums: readonly number[]) => [...nums].sort((a, b) => a - b);
  return details.map(detail => {
    const roll = detail.faces.length > 0
      ? `{${damageDice}: ${sorted(detail.faces).join(',')}} base ${detail.base}`
      : `base ${detail.base}`;
    if (detail.saves.length === 0) return roll;
    if (noSave) {
      return `${roll} -> ${detail.saves.map(s => `${s.name} ${s.damage}`).join(', ')}`;
    }
    return `${roll} DC ${saveDC} -> ${detail.saves.map(s => `${s.name} ${s.saveResult}->${s.damage}`).join(', ')}`;
  }).join('; ');
}

/**
 * Resolve an area blast against the exposed deck heroes. For each placed marker
 * the base damage is rolled ONCE and every hero covered by that marker saves
 * against the shared roll (each covered hero takes the same base, half or none
 * on a successful save). A hero covered by several markers accumulates damage in
 * marker order and is not damaged again once downed.
 */
export function resolveDeckHeroDamage(params: {
  markers: readonly { affectedIds?: readonly string[] }[];
  profiles: readonly DeckHeroSaveProfile[];
  damageDice: string;
  saveDC: number;
  halfOnSave: boolean;
  noSave: boolean;
  killerUnitId: string;
  /** Name used in the damage sub-step description (default: "the deck blast"). */
  label?: string;
  rng?: () => number;
}): DeckHeroDamageResult {
  const { markers, profiles, damageDice, saveDC, halfOnSave, noSave, killerUnitId, label = 'the deck blast', rng = Math.random } = params;
  const byId = new Map(profiles.map(p => [p.unitId, p]));
  const hp = new Map(profiles.map(p => [p.unitId, p.currentUnitHp]));
  const troops = new Map(profiles.map(p => [p.unitId, p.currentTroopCount]));
  const hits: DeckHeroHit[] = [];
  const saved = new Set<string>();
  const failed = new Set<string>();
  const downed = new Set<string>();
  const steps: SubStep[] = [];
  const lines: string[] = [];
  const details: DeckMarkerDetail[] = [];
  let totalBase = 0;
  let totalDamage = 0;

  for (const marker of markers) {
    const ids = marker.affectedIds ?? [];
    if (ids.length === 0) continue;
    const rolled = rollDamageDetailed(damageDice, rng);
    const base = Math.max(1, rolled.total);
    totalBase += base;
    const detail: DeckMarkerDetail = { base, faces: [...rolled.faces], saves: [] };
    for (const unitId of ids) {
      const profile = byId.get(unitId);
      if (!profile) continue;
      const fromHp = hp.get(unitId) ?? profile.currentUnitHp;
      if (fromHp <= 0) continue;
      const result = resolveSpellDamage({
        damageDice,
        saveBonus: noSave ? 0 : profile.saveBonus,
        saveDC,
        halfOnSave,
        noSave,
        affectedCount: 1,
        troopHp: profile.troopHp,
        saveMode: profile.saveMode,
        rng,
        baseDamageOverride: base,
        baseFacesOverride: rolled.faces,
      });
      const damage = result.totalDamage;
      const fromTroops = troops.get(unitId) ?? profile.currentTroopCount;
      const toHp = Math.max(0, fromHp - damage);
      const toTroops = Math.max(0, Math.ceil(toHp / Math.max(1, profile.troopHp)));
      const defeated = toHp <= 0;
      hp.set(unitId, toHp);
      troops.set(unitId, toTroops);
      if (defeated) downed.add(unitId);
      if (noSave) failed.add(unitId);
      else if (result.perTroop.some(t => t.success)) saved.add(unitId);
      else failed.add(unitId);
      totalDamage += damage;
      const hitLine = `${profile.name} ${damage}${defeated ? ' (downed)' : ''}`;
      lines.push(hitLine);
      hits.push({
        unitId,
        name: profile.name,
        fromHp,
        toHp,
        fromTroops,
        toTroops,
        damage,
        saved: result.perTroop.some(t => t.success),
        downed: defeated,
        level: profile.level,
      });
      const save = result.perTroop[0];
      detail.saves.push({
        unitId,
        name: profile.name,
        saveResult: save?.saveResult ?? 0,
        success: save?.success ?? false,
        damage,
      });
      steps.push({
        type: 'DAMAGE',
        unitId,
        description: `${profile.name} took ${damage} from ${label}`,
        changes: [
          { field: 'currentUnitHp', from: fromHp, to: toHp },
          { field: 'currentTroopCount', from: fromTroops, to: toTroops },
        ],
        payload: { killerUnitId, victimLevel: profile.level },
      });
    }
    details.push(detail);
  }

  return { hits, totalBase, totalDamage, saved, failed, downed, steps, lines, details };
}
