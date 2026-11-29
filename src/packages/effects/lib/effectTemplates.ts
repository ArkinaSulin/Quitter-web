// src/packages/effects/lib/effectTemplates.ts
// Effects library domain types + row mappers. A template is authored once
// (DM/admin) and applied in any scenario; instances live on units.effects /
// map_data.groundEffects and reference templateId. Each template = a set of
// primitive modifiers so one effect can combine stats or carry special kinds.
import type { EffectModifierKind, EffectModifier, SaveStatName, EffectMode, EffectDirection } from '@/types/effects';

export type { EffectModifierKind, EffectModifier, SaveStatName, EffectMode, EffectDirection };

/** Amount-less kinds (no dice/save) - boolean markers. */
export const FLAG_MODIFIER_KINDS: EffectModifierKind[] = ['advantage', 'disadvantage', 'grant_advantage', 'grant_disadvantage', 'block_attacks', 'save_advantage', 'save_disadvantage', 'forced_stop', 'ignore_climb', 'feather_fall'];

export function isFlagModifierKind(kind: EffectModifierKind): boolean {
  return FLAG_MODIFIER_KINDS.includes(kind);
}

/** Kinds that only ever apply to a UNIT (never a zone). */
export const UNIT_ONLY_MODIFIER_KINDS: EffectModifierKind[] = ['movement', 'hp_borrow'];
/** Kinds that only ever apply to a ZONE / hex (never a unit). */
export const ZONE_ONLY_MODIFIER_KINDS: EffectModifierKind[] = ['entry', 'mp_cost', 'max_org_level_allowed', 'forced_stop'];

/** True when a template mixes unit-only and zone-only modifiers, so it cannot be
 *  applied anywhere without dropping some of its modifiers. */
export function modifierScopeConflict(mods: EffectModifier[]): boolean {
  return mods.some(m => UNIT_ONLY_MODIFIER_KINDS.includes(m.kind))
    && mods.some(m => ZONE_ONLY_MODIFIER_KINDS.includes(m.kind));
}

/** Kinds whose meaning depends on whether the attack crosses at adjacency (melee)
 *  or at range. Every other kind ignores `mode`. */
export const MODE_MODIFIER_KINDS: EffectModifierKind[] = ['ac', 'attack', 'damage', 'advantage', 'disadvantage', 'grant_advantage', 'grant_disadvantage', 'block_attacks'];

export function honorsMode(kind: EffectModifierKind): boolean {
  return MODE_MODIFIER_KINDS.includes(kind);
}

/** Kinds whose amount lands on a target's HP and therefore can take a saving
 *  throw (the Save / DC fields). Everything else (stats, flags, gates) hides
 *  those fields. */
export const SAVE_MODIFIER_KINDS: EffectModifierKind[] = ['dot', 'entry', 'hp_borrow'];

export function modifierUsesSave(kind: EffectModifierKind): boolean {
  return SAVE_MODIFIER_KINDS.includes(kind);
}

/** Parse "XdY+/-Z" (X=0 => flat Z). Returns null when not a valid dice/number. */
export function parseDice(dice: string | null | undefined): { count: number; sides: number; bonus: number } | null {
  if (!dice) return null;
  const s = dice.trim().replace(/\s+/g, '');
  if (/^-?\d+$/.test(s)) return { count: 0, sides: 0, bonus: parseInt(s, 10) };
  const m = s.match(/^(\d*)d(\d+)([+-]\d+)?$/i);
  if (!m) return null;
  return { count: parseInt(m[1] || '1', 10), sides: parseInt(m[2], 10), bonus: parseInt(m[3] || '0', 10) };
}

/** Roll a dice amount (flat when count=0). */
export function rollDice(dice: string | null | undefined, rng: () => number = Math.random): number {
  const p = parseDice(dice);
  if (!p) return 0;
  let total = p.bonus;
  for (let i = 0; i < p.count; i++) total += Math.floor(rng() * p.sides) + 1;
  return total;
}

/** The FLAT amount of a modifier's `dice` string (0 when absent/unparseable).
 *  Used for stat/aura kinds (ac/morale/movement/range/max_org_level_allowed/mp_cost). */
export function modifierAmount(dice: string | null | undefined): number {
  return parseDice(dice)?.bonus ?? 0;
}

/** True when `dice` is a rolled amount (has at least one die), not a flat number. */
export function isDiceAmount(dice: string | null | undefined): boolean {
  return (parseDice(dice)?.count ?? 0) > 0;
}

/** Roll a modifier's amount (a flat number string rolls its constant). */
export function effectAmount(mod: { dice?: string }, rng: () => number = Math.random): number {
  return rollDice(mod.dice, rng);
}

/**
 * Human label for a modifier kind, **keyword-first** (the mechanic first, then a
 * short hint). One source shared by the kind dropdown (`KIND_GROUPS`) and
 * `modifierSummary`, so the wording never drifts.
 */
export const EFFECT_MODIFIER_LABELS: Record<EffectModifierKind, string> = {
  ac: 'ac',
  attack: 'attack',
  damage: 'damage',
  morale: 'morale',
  movement: 'movement',
  range: 'range',
  save_bonus: 'save',
  dot: 'dot',
  entry: 'entry',
  hp_borrow: 'hp borrow',
  advantage: 'advantage',
  disadvantage: 'disadvantage',
  grant_advantage: 'grant advantage',
  grant_disadvantage: 'grant disadvantage',
  save_advantage: 'save advantage',
  save_disadvantage: 'save disadvantage',
  block_attacks: 'block attacks',
  mp_cost: 'terrain cost',
  max_org_level_allowed: 'max org level',
  forced_stop: 'forced stop',
  ignore_climb: 'ignore climb',
  feather_fall: 'feather fall',
};

/**
 * The kind dropdown's grouping + order (one place). Groups are rendered as
 * `<optgroup>` headers and each member is indented, so the categories read at a
 * glance. Every `EffectModifierKind` must appear exactly once.
 */
export const KIND_GROUPS: { label: string; kinds: EffectModifierKind[] }[] = [
  { label: 'Stats', kinds: ['ac', 'attack', 'damage', 'morale', 'movement', 'range', 'save_bonus'] },
  { label: 'Damage & HP', kinds: ['dot', 'entry', 'hp_borrow'] },
  { label: 'Roll flags', kinds: ['advantage', 'disadvantage', 'grant_advantage', 'grant_disadvantage', 'save_advantage', 'save_disadvantage'] },
  { label: 'Entry & gates', kinds: ['block_attacks', 'forced_stop', 'max_org_level_allowed'] },
  { label: 'Traversal', kinds: ['feather_fall', 'ignore_climb', 'mp_cost'] },
];

/**
 * Short one-line label for a modifier (used in every list/tooltip/summary).
 * Base text = `EFFECT_MODIFIER_LABELS[kind]` (keyword-first); then:
 *   - `(mode)` shown ONLY for the mode-honouring kinds (ac, attack, damage,
 *     advantage, disadvantage, the grant kinds and block_attacks) - `range` and
 *     friends never print a bogus `(melee)`.
 *   - `/in`-`/out` suffix for `block_attacks`.
 *   - signed amount for stat/aura kinds: `range +2`, `ac -1`; `<=1` for the
 *     `max_org_level_allowed` cap; `heal` suffix preserved.
 *   - flag kinds print just the keyword.
 */
export function modifierSummary(m: EffectModifier): string {
  let s = EFFECT_MODIFIER_LABELS[m.kind] ?? (m.kind as string);
  if (honorsMode(m.kind) && m.mode) s += ` (${m.mode})`;
  if (m.kind === 'block_attacks' && m.direction) s += ` /${m.direction}`;
  if (!isFlagModifierKind(m.kind)) {
    if (m.kind === 'max_org_level_allowed') {
      s += ` <=${modifierAmount(m.dice)}`;
    } else if (isDiceAmount(m.dice)) {
      s += ` ${m.dice}`; // rolled amount: keep the dice string (e.g. `dot 1d6`)
    } else {
      const v = modifierAmount(m.dice);
      s += ` ${v >= 0 ? '+' : ''}${v}`;
    }
    if (m.healing) s += ' heal';
  }
  if (m.aura) s += ` (aura${m.radius != null ? ` ${m.radius}` : ''})`;
  return s;
}

export type EffectScope = 'unit' | 'zone' | 'both';
/** Whether the effect image draws below or above unit tokens on the map. */
export type EffectLayer = 'above' | 'below';

export interface EffectTemplate {
  id: string;
  name: string;
  description: string;
  color: string;
  imageUrl: string;
  /** Image size multiplier in percent (100 = default 1.2-hex-high artwork). */
  imageScale: number;
  /** Skip the zone hex tint so only the artwork/marker show on the map. */
  transparentBackground: boolean;
  layer: EffectLayer;
  scope: EffectScope;
  defaultDuration: number;
  /** Elevation band the effect's artwork/label sits at (0 = ground). */
  elevation?: number;
  /** Never ticks or expires once applied (innate/board-feature effect). */
  permanent?: boolean;
  modifiers: EffectModifier[];
  createdAt: string;
  updatedAt: string;
  /** Authoring owner; null = seeded/system content (admin-only). */
  ownerId?: string | null;
}

const KINDS: EffectModifierKind[] = ['ac', 'morale', 'movement', 'attack', 'damage', 'save_bonus', 'dot', 'hp_borrow', 'entry', 'mp_cost', 'max_org_level_allowed', 'range', ...FLAG_MODIFIER_KINDS];

/** Legacy identifier aliases mapped to their current name on read (no migration). */
const LEGACY_MODIFIER_KINDS: Record<string, string> = {
  enter_org_max: 'max_org_level_allowed',
};

/** Normalize a stored modifier kind string to its current identifier. */
export function normalizeModifierKind(kind: unknown): string {
  if (typeof kind !== 'string') return '';
  return LEGACY_MODIFIER_KINDS[kind] ?? kind;
}

export function parseModifiers(raw: unknown): EffectModifier[] {
  if (!Array.isArray(raw)) return [];
  const out: EffectModifier[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const kind = normalizeModifierKind((m as { kind?: unknown }).kind);
    const isKind = !!kind && KINDS.includes(kind as EffectModifierKind);
    if (!isKind) continue;
    const out2: EffectModifier = { kind: kind as EffectModifierKind };
    const dice = (m as any).dice;
    if (typeof dice === 'string' && dice.trim()) {
      out2.dice = dice;
    } else {
      // Backward compat: old rows stored the amount as a numeric `delta`.
      const legacy = Number((m as any).delta);
      if (Number.isFinite(legacy) && legacy !== 0) out2.dice = String(legacy);
    }
    if ((m as any).healing === true) out2.healing = true;
    // Legacy Regen: a NEGATIVE flat `dot` amount meant healing. Normalize on read
    // (amount is now always positive damage; healing is the `healing` flag).
    if (out2.kind === 'dot' && !out2.healing && out2.dice && /^-\d+$/.test(out2.dice.trim())) {
      out2.dice = String(Math.abs(parseInt(out2.dice, 10)));
      out2.healing = true;
    }
    const st = (m as any).savingThrow;
    if (typeof st === 'string') out2.savingThrow = st as SaveStatName;
    if (Number.isFinite((m as any).saveDC)) out2.saveDC = Number((m as any).saveDC);
    if (typeof (m as any).onSaveHalfOrNeg === 'boolean') out2.onSaveHalfOrNeg = (m as any).onSaveHalfOrNeg;
    if ((m as any).mode === 'melee' || (m as any).mode === 'ranged') out2.mode = (m as any).mode;
    if ((m as any).direction === 'in' || (m as any).direction === 'out' || (m as any).direction === 'both') out2.direction = (m as any).direction;
    if ((m as any).aura === true) out2.aura = true;
    if (Number.isFinite((m as any).radius)) out2.radius = Math.max(0, Math.round(Number((m as any).radius)));
    out.push(out2);
  }
  return out;
}

export function mapEffectRow(row: any): EffectTemplate {
  return {
    id: row.id,
    name: row.name || '',
    description: row.description || '',
    color: row.color || '#cccccc',
    imageUrl: row.image_url || '',
    imageScale: Number(row.image_scale) || 100,
    transparentBackground: !!row.transparent_background,
    layer: row.layer === 'above' ? 'above' : 'below',
    scope: row.scope === 'zone' ? 'zone' : row.scope === 'both' ? 'both' : 'unit',
    defaultDuration: Number(row.default_duration) || 3,
    elevation: Math.max(0, Math.round(Number(row.elevation) || 0)),
    permanent: !!row.permanent,
    modifiers: parseModifiers(row.modifiers),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ownerId: row.owner_id || null,
  };
}

export function mapEffectToRow(
  t: Pick<EffectTemplate, 'name' | 'description' | 'color' | 'imageUrl' | 'imageScale' | 'transparentBackground' | 'layer' | 'scope' | 'defaultDuration' | 'elevation' | 'permanent' | 'modifiers'>,
) {
  return {
    name: t.name,
    description: t.description,
    color: t.color,
    image_url: t.imageUrl,
    image_scale: Math.max(1, Math.round(t.imageScale || 100)),
    transparent_background: !!t.transparentBackground,
    layer: t.layer,
    scope: t.scope,
    default_duration: t.defaultDuration,
    elevation: Math.max(0, Math.round(t.elevation || 0)),
    permanent: !!t.permanent,
    modifiers: t.modifiers,
  };
}

export function blankEffectTemplate(): Omit<EffectTemplate, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: '',
    description: '',
    color: '#ffd54d',
    imageUrl: '',
    imageScale: 100,
    transparentBackground: false,
    layer: 'below',
    scope: 'unit',
    defaultDuration: 3,
    elevation: 0,
    permanent: false,
    modifiers: [{ kind: 'ac', dice: '1' }],
  };
}
