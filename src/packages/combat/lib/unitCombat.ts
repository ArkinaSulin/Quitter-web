import { Unit, Hex, Formation, hexDistance } from '@/types/gameProtocol';
import { computeThreatRating, isUnitRouted } from '@/packages/morale';
import { getRetaliationMode, getEffectivePosition, beAttackedModifier, beAttackedModifierNote, Arc } from '@/packages/movement';
import { getSetting } from '@/packages/infra';
import { getRowCapacityBase, effectiveAc, acVsWarMachine } from '@/packages/units';
import { attackDirection } from '@/packages/primitives';
import { arcOf, frontArcIndices, hexDirIndex } from '@/packages/primitives';
import { attackRollFlags, attackRollFlagSources, AttackRollFlags, AttackRollFlagSources } from '@/packages/effects';
import { Walls, WallRollFlags, meleeWallAc, wallBetween } from '@/packages/movement';
import { hexEnteringFrom } from '@/packages/primitives';
import { clampDamage, rollAppliedDamage, rollDamageDetailed, rollDamage, rollD20 } from '@/packages/primitives';
import type { DamageRoll } from '@/packages/primitives';
import { rangedEffectiveDistance } from './verticalReach';

// The damage parser now lives in `damage.ts`; re-exported here so existing
// imports/tests keep working.
export { clampDamage, rollAppliedDamage, rollDamageDetailed, rollDamage, rollD20 };
export type { DamageRoll };

export function isInFrontArc(unitHex: Hex, unitFacing: number, targetHex: Hex): boolean {
  const dirIdx = hexDirIndex(unitHex, targetHex);
  if (dirIdx === -1) return false;
  return frontArcIndices(unitFacing).includes(dirIdx);
}

export function computeRowCapacity(sizeCategory: number, rowCapMultiplier: number): number {
  // Base comes from the shared row_capacity_by_size setting (unitStats) - no
  // duplicate table here.
  return Math.max(1, getRowCapacityBase(sizeCategory) * rowCapMultiplier);
}

export function computeTotalAttacks(rowCapacity: number, numberOfAttacks: number): number {
  return rowCapacity * numberOfAttacks;
}

export function determineCombatPosition(
  attackerHex: Hex,
  defenderHex: Hex,
  defenderFacing: number,
): 'front' | 'flank' | 'rear' {
  return arcOf(defenderHex, defenderFacing, attackerHex);
}

/**
 * Effective combat position for a defender, applying formation rules:
 *   - Hero:     all sides are FRONT (no behind)
 *   - Scattered: all sides are FLANK (side)
 *   - Routed:    all sides are REAR
 *   - otherwise the raw geometric position is used.
 */
export function getEffectiveCombatPosition(
  unit: Pick<Unit, 'isHero' | 'currentFormation'>,
  rawPosition: 'front' | 'flank' | 'rear',
): 'front' | 'flank' | 'rear' {
  if (unit.isHero || unit.currentFormation === 'Hero') return 'front';
  if (unit.currentFormation === 'Routed') return 'rear';
  if (unit.currentFormation === 'Scattered') return 'flank';
  return rawPosition;
}

export function determineRetaliationPosition(defenderFormation: string, rawPosition: 'front' | 'flank' | 'rear'): 'front' | 'flank' | 'rear' {
  if (defenderFormation === 'Scattered') return 'flank';
  if (defenderFormation === 'Routed') return 'rear';
  if (defenderFormation === 'Hero') return 'front';
  return rawPosition;
}
/**
 * Resolve a defender's effective position for retaliation. Prefers the data-driven
 * formation row; falls back to the unit-based rules when the row is unavailable
 * (e.g. callers that don't load the formations table).
 */
export function resolveRetaliationPosition(
  unit: Pick<Unit, 'isHero' | 'currentFormation'>,
  form: Formation | null | undefined,
  rawPosition: 'front' | 'flank' | 'rear',
): 'front' | 'flank' | 'rear' {
  if (form) return getEffectivePosition(form, rawPosition);
  return getEffectiveCombatPosition(unit, rawPosition);
}

/**
 * How a d20 attack roll is made. `advantage` rolls two d20 and takes the higher;
 * `disadvantage` takes the lower. Any advantage source cancels any disadvantage
 * source (count is irrelevant) back to `normal`.
 */
export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export interface RollModeInput {
  /** The acting unit's own `advantage` effect. */
  attackerAdvantage?: boolean;
  /** Named sources for the acting unit's advantage (falls back to a generic label). */
  attackerAdvantageSources?: string[];
  /** The acting unit's own `disadvantage` effect. */
  attackerDisadvantage?: boolean;
  attackerDisadvantageSources?: string[];
  /** The target's `grant_advantage` effect. */
  targetAdvantage?: boolean;
  targetAdvantageSources?: string[];
  /** The target's `grant_disadvantage` effect. */
  targetDisadvantage?: boolean;
  targetDisadvantageSources?: string[];
  /** The weapon's long-range band (beyond `range`, within `maxRange`). */
  rangeDisadvantage?: boolean;
  /** Another unit (friendly or hostile) stands on the shot line - an indirect shot. */
  losDisadvantage?: boolean;
}

export interface RollModeResult {
  mode: RollMode;
  advantage: boolean;
  disadvantage: boolean;
  /** Both an advantage and a disadvantage source were present (cancelled). */
  cancelled: boolean;
  /** Named advantage sources (generic fallback when a caller supplied only booleans). */
  advantageSources: string[];
  /** Named disadvantage sources. */
  disadvantageSources: string[];
  /** Short cause note for the chat message ('' when the roll is normal). */
  note: string;
  /** Verbose tag listing every source, including cancelled advantage/disadvantage pairs. */
  verboseTag: string;
}

/**
 * Combine every advantage/disadvantage source for one attack. D&D 5e: any number
 * of advantage sources cancels any number of disadvantage sources (and vice
 * versa) - the roll is then normal. Both `note` and `verboseTag` list ALL named
 * sources, including both sides of a cancelled roll.
 */
export function combatRollMode(input: RollModeInput): RollModeResult {
  const adv: string[] = [];
  const dis: string[] = [];
  const addAll = (target: string[], sources: string[] | undefined, fallback: string) => {
    const list = sources && sources.length > 0 ? sources : [fallback];
    for (const s of list) if (s && !target.includes(s)) target.push(s);
  };
  if (input.attackerAdvantage) addAll(adv, input.attackerAdvantageSources, 'advantage effect');
  if (input.targetAdvantage) addAll(adv, input.targetAdvantageSources, 'target grants advantage');
  if (input.attackerDisadvantage) addAll(dis, input.attackerDisadvantageSources, 'disadvantage effect');
  if (input.targetDisadvantage) addAll(dis, input.targetDisadvantageSources, 'target grants disadvantage');
  if (input.rangeDisadvantage) addAll(dis, undefined, 'long range');
  if (input.losDisadvantage) addAll(dis, undefined, 'indirect shot');
  const advantage = adv.length > 0;
  const disadvantage = dis.length > 0;
  const cancelled = advantage && disadvantage;
  const mode: RollMode = advantage && !disadvantage ? 'advantage' : disadvantage && !advantage ? 'disadvantage' : 'normal';
  let note = '';
  let verboseTag = '';
  if (cancelled) {
    note = ` (${adv.join(' + ')} cancelled by ${dis.join(' + ')} - normal roll)`;
    verboseTag = `[adv: ${adv.join(' + ')} | dis: ${dis.join(' + ')} -> normal]`;
  } else if (mode === 'advantage') {
    note = ` (advantage - ${adv.join(' + ')})`;
    verboseTag = `[adv: ${adv.join(' + ')}]`;
  } else if (mode === 'disadvantage') {
    note = ` (disadvantage - ${dis.join(' + ')})`;
    verboseTag = `[dis: ${dis.join(' + ')}]`;
  }
  return { mode, advantage, disadvantage, cancelled, advantageSources: adv, disadvantageSources: dis, note, verboseTag };
}

export interface SingleAttackResult {
  roll: number;
  isCrit: boolean;
  attackValue: number;
  isHit: boolean;
  rawDamage: number;
  actualDamage: number;
  /** Base damage dice faces (before any crit/charge doubling). */
  damageFaces?: number[];
  /** [taken, discarded] d20 pair when the attack rolled advantage/disadvantage. */
  dicePair?: [number, number];
  /** The roll mode this attack was made with (omitted when normal). */
  rollMode?: Exclude<RollMode, 'normal'>;
}

export interface CombatOutcome {
  aggrPassed: boolean;
  aggrRoll: number;
  strikerFirst: 'attacker' | 'defender';
  firstStrikeAttacks: SingleAttackResult[];
  firstStrikeDamage: number;
  firstStrikeHeroDamage: number;
  /** The subset of first-strike rolls directed at a front-attached hero. */
  firstStrikeHeroAttacks: SingleAttackResult[];
  firstStrikeCount: number;
  retaliationAttacks: SingleAttackResult[];
  retaliationDamage: number;
  retaliationHeroDamage: number;
  /** The subset of retaliation rolls directed at a front-attached hero. */
  retaliationHeroAttacks: SingleAttackResult[];
  retaliationCount: number;
  /** The attacking hero's OWN volley merged into the attacker's first strike
   *  (front-attached hero fights with its host). Damage is split by target. */
  firstStrikeAttackerHeroAttacks: SingleAttackResult[];
  firstStrikeAttackerHeroUnitDamage: number;
  firstStrikeAttackerHeroHeroDamage: number;
  /** Same, when the attacker's blow lands as the retaliation (defender first). */
  retaliationAttackerHeroAttacks: SingleAttackResult[];
  retaliationAttackerHeroUnitDamage: number;
  retaliationAttackerHeroHeroDamage: number;
  /** Human-readable explanation of count modifiers on the first strike (e.g. "-50% ranged vs Open Order"). */
  firstStrikeCountNote?: string;
  /** Human-readable explanation of count modifiers on the retaliation. */
  retaliationCountNote?: string;
  /** Roll mode of the first strike (attacker-first or defender-first). */
  firstStrikeRoll: RollModeResult;
  /** Roll mode of the retaliation. */
  retaliationRoll: RollModeResult;
  /** Roll mode of the attacking hero's own volley (null when no hero joins). */
  attackerHeroRoll: RollModeResult | null;
}

export function computeAttackCount(unit: Unit, rowCapacity: number, attackCapacityMultiplier: number, visualDotsPerRow: number, isDefenderSide: boolean, weaponAttacks: number, perUnit = false): number {
  // Heroes and war machines (crew-served weapons) make `weaponAttacks` attacks
  // per UNIT - no row/troop scaling.
  if (unit.isHero || perUnit) return weaponAttacks;
  if (isDefenderSide) {
    const rows = Math.ceil(unit.currentTroopCount / visualDotsPerRow);
    return rows * weaponAttacks;
  }
  // Decimal-safe: the capacity multiplier can be fractional (heroic capacity),
  // so round the troop cap to a whole number of attackers.
  const effectiveCapacity = Math.min(unit.currentTroopCount, Math.round(rowCapacity * attackCapacityMultiplier));
  return effectiveCapacity * weaponAttacks;
}

/**
 * Melee-only troop cap vs a hero: only a fraction of a unit's troops can reach a
 * hero in melee (lone hero as the target, or retaliation against a hero attacker).
 * Ranged attacks against a hero are NOT capped - every trooper can shoot. Returns
 * the capped count and a human-readable note when a cap applied.
 */
export function applyHeroCombatCap(count: number, heroInvolved: boolean): { count: number; note?: string } {
  if (!heroInvolved) return { count };
  const cap = getSetting('unit_melee_hero_cap', 0.5);
  const capped = Math.max(1, Math.round(count * cap));
  if (capped >= count) return { count };
  const pct = Math.round(cap * 100);
  return { count: capped, note: `only ${pct}% of troop can reach hero in melee` };
}

function executeAttacks(
  count: number,
  attackBonus: number,
  damageDice: string,
  targetAc: number,
  targetTroopHp: number,
  rng: () => number,
  isCharging: boolean,
  mode: RollMode = 'normal',
  damageBonus = 0,
): { attacks: SingleAttackResult[]; totalDamage: number } {
  const attacks: SingleAttackResult[] = [];
  let totalDamage = 0;
  for (let i = 0; i < count; i++) {
    // Advantage/disadvantage (e.g. long-range shots): roll two d20, take the
    // higher (advantage) or lower (disadvantage). A crit needs the TAKEN roll to
    // be a 20 (advantage: either die; disadvantage: both); a natural 1 on the
    // taken roll is an automatic miss.
    const r1 = rollD20(rng);
    const r2 = mode === 'normal' ? null : rollD20(rng);
    const roll = mode === 'advantage' ? Math.max(r1, r2!) : mode === 'disadvantage' ? Math.min(r1, r2!) : r1;
    const isCrit = roll === 20;
    const attackValue = roll + attackBonus;
    const isHit = roll === 1 ? false : isCrit ? true : attackValue >= targetAc;
    let rawDamage = 0;
    let actualDamage = 0;
    let damageFaces: number[] = [];
    if (isHit) {
      // Doubling applies to the DICE ONLY, never the bonus: crit x2, charge x2,
      // both x4. The universal clamp floors a landed hit at 1 and caps it at one
      // troop's HP (a `1d6-4` that rolls low still deals 1). A flat `damageBonus`
      // (hero aura) is added after the multiplier, so it is never doubled.
      let multiplier = 1;
      if (isCrit) multiplier *= 2;
      if (isCharging) multiplier *= 2;
      const rolled = rollAppliedDamage(damageDice, { rng, multiplier, cap: targetTroopHp, flatBonus: damageBonus });
      rawDamage = rolled.raw;
      actualDamage = rolled.applied;
      damageFaces = rolled.faces;
    }
    totalDamage += actualDamage;
    attacks.push({
      roll,
      isCrit,
      attackValue,
      isHit,
      rawDamage,
      actualDamage,
      damageFaces,
      ...(mode !== 'normal'
        ? {
            dicePair: (mode === 'advantage' ? [Math.max(r1, r2!), Math.min(r1, r2!)] : [Math.min(r1, r2!), Math.max(r1, r2!)]) as [number, number],
            rollMode: mode,
          }
        : {}),
    });
  }
  return { attacks, totalDamage };
}

/**
 * Share of a strike's attacks that reach the DEFENDER's attached hero (the unit
 * + hero volley is split by `executeSplitAttacks`). The hero's attach position
 * decides how exposed it is:
 *  - **front** (Leader, open position): the hero takes `hero_attack_split`
 *    (0.3) from ANY vector.
 *  - **back** (Protected): only an attack from the host's effective **rear**
 *    arc - the exposed side - or **ranged** fire finds the hero. Rear takes
 *    precedence and uses the same `hero_attack_split`; incoming ranged fire uses
 *    `protected_hero_range_split` (0.1); frontal/flank melee can't reach it (0).
 *  - **rider**: the mount/rider split is chosen by the caller, not here (0).
 * A share of `0` means the hero is untouched (the caller passes no hero pool).
 */
export function attachedDefenderHeroShare(
  position: 'front' | 'back' | 'rider' | null,
  isRanged: boolean,
  isRear: boolean,
): number {
  if (position === 'front') return getSetting('hero_attack_split', 0.3);
  if (position === 'back') {
    if (isRear) return getSetting('hero_attack_split', 0.3);
    if (isRanged) return getSetting('protected_hero_range_split', 0.1);
  }
  return 0;
}

function executeSplitAttacks(
  totalCount: number,
  attackBonus: number,
  damageDice: string,
  unitAc: number,
  unitTroopHp: number,
  heroAc: number,
  heroTroopHp: number,
  rng: () => number,
  isCharging: boolean,
  mode: RollMode = 'normal',
  heroShare = getSetting('hero_attack_split', 0.3),
  damageBonus = 0,
): { attacks: SingleAttackResult[]; unitDamage: number; heroDamage: number; heroAttacks: SingleAttackResult[] } {
  const heroCount = Math.round(totalCount * heroShare);
  const unitCount = totalCount - heroCount;

  const unitResult = executeAttacks(unitCount, attackBonus, damageDice, unitAc, unitTroopHp, rng, isCharging, mode, damageBonus);
  const heroResult = executeAttacks(heroCount, attackBonus, damageDice, heroAc, heroTroopHp, rng, isCharging, mode, damageBonus);

  return {
    attacks: [...unitResult.attacks, ...heroResult.attacks],
    unitDamage: unitResult.totalDamage,
    heroDamage: heroResult.totalDamage,
    heroAttacks: heroResult.attacks,
  };
}

/** A front-attached hero that joins its host's attack (its own weapon volley). */
export interface AttackerHeroProfile {
  attackBonus: number;
  damageDice: string;
  numberOfAttacks: number;
  /** The hero's own weapon bands, so it rolls at ITS range (not the host's). */
  range: number;
  maxRange: number;
  /** The hero's own attack-roll flag effects. */
  advantage?: boolean;
  disadvantage?: boolean;
  advantageSources?: string[];
  disadvantageSources?: string[];
}

/**
 * AC a wall face grants the DEFENDER against a strike from `attackerHex`.
 * Melee: the shared edge's defender face. Ranged: the face on the defender's hex
 * along the edge the shot ENTERS through (cube-lerp line).
 */
export function wallCoverAgainst(walls: Walls | null | undefined, attackerHex: Hex, defenderHex: Hex, isRanged: boolean): number {
  if (!walls) return 0;
  if (!isRanged) return meleeWallAc(walls, attackerHex, defenderHex);
  const entering = hexEnteringFrom(attackerHex, defenderHex) ?? attackerHex;
  return wallBetween(walls, entering, defenderHex)?.faceTo.rangedAc ?? 0;
}

const EMPTY_ROLL: WallRollFlags = { advantage: false, disadvantage: false, grantAdvantage: false, grantDisadvantage: false };

/** Attack-roll flags the DEFENDER's wall face grants when attacked from
 *  `attackerHex`. Melee: the shared edge's defender face. Ranged: the face on
 *  the defender's hex along the edge the shot ENTERS through. All-false when no
 *  wall crosses the shot. */
export function wallRollFlags(walls: Walls | null | undefined, attackerHex: Hex, defenderHex: Hex, isRanged: boolean): WallRollFlags {
  if (!walls) return EMPTY_ROLL;
  if (!isRanged) return wallBetween(walls, attackerHex, defenderHex)?.faceTo.meleeRoll ?? EMPTY_ROLL;
  const entering = hexEnteringFrom(attackerHex, defenderHex) ?? attackerHex;
  return wallBetween(walls, entering, defenderHex)?.faceTo.rangedRoll ?? EMPTY_ROLL;
}

/** OR the four booleans of a unit's effect flags with a wall face's flags. */
function mergeRollFlags(base: AttackRollFlags, wall: WallRollFlags): AttackRollFlags {
  return {
    advantage: base.advantage || wall.advantage,
    disadvantage: base.disadvantage || wall.disadvantage,
    grantAdvantage: base.grantAdvantage || wall.grantAdvantage,
    grantDisadvantage: base.grantDisadvantage || wall.grantDisadvantage,
  };
}

export function resolveCombatSequence(
  attacker: Unit,
  defender: Unit,
  attackerWeapon: { attackBonus: number; damageDice: string; is_reach: boolean; noRetaliation?: boolean; freeAction?: boolean; numberOfAttacks?: number; range?: number; maxRange?: number; warMachine?: boolean },
  defenderWeapon: { attackBonus: number; damageDice: string; is_reach: boolean; numberOfAttacks?: number; warMachine?: boolean } | null,
  formationAttackModifier: number,
  attackCapacityMultiplier: number,
  defenderAttackCapacityMultiplier: number,
  attackerRowCapacity: number,
  defenderRowCapacity: number,
  defenderVisualDotsPerRow: number,
  isRanged: boolean,
  isRearAttack: boolean,
  attachedDefenderHero: { currentAc: number; troopHp: number; share?: number } | null,
  attachedAttackerHero: { currentAc: number; troopHp: number } | null,
  rng: () => number,
  isCharging = false,
  attackerForm: Formation | null = null,
  defenderForm: Formation | null = null,
  /** An opportunity attack at a disengaging unit: the attacker always strikes first and
   *  the mover never gets a counter-blow (it is turning away, not fighting). */
  opportunityAttack = false,
  /** A front-attached hero fighting WITH the unit: its own weapon volley is added
   *  to the attacker's blow (first strike or retaliation). */
  attackerHero: AttackerHeroProfile | null = null,
  /** Edge walls: the crossed face grants its melee/ranged AC to the defender. */
  walls: Walls | null = null,
  /** A unit blocks the shot line: the shooter's ranged blow is an indirect shot
   *  and rolls at disadvantage (see lineOfSight.ts). Never applied to the
   *  defender's counter-blow. */
  indirectShot = false,
  /** Vertical-adjusted effective distance for the long-range band (each 10 ft of
   *  climb = +1 hex; shooting down subtracts). Defaults to the horizontal distance. */
  rangedEffectiveDist?: number,
  /** Hero AURA bonus on the ATTACKER: to-hit, flat damage, and AC (aura-only; the
   *  attacker's own effect AC is already inside `effectiveAc`). */
  attackerBonus: { attack?: number; damage?: number; ac?: number } = {},
  /** Hero AURA bonus on the DEFENDER's counter-blow (same shape). */
  defenderBonus: { attack?: number; damage?: number; ac?: number } = {},
  /** Extra cover on the DEFENDER only (e.g. a ship deck's half cover). Maxes
   *  with wall cover; it never stacks. */
  defenderCover = 0,
): CombatOutcome {
  // AGR check: skip if hero, ranged, target routed, rear attack, a free/no-retaliation
  // weapon, when the attacker has a front-attached hero (the hero's presence
  // steadies the troops), or on a REACTION strike (a pursue/opportunity attack
  // already passed its single plain `d10 <= AGR` at selection time - it must not
  // re-roll here, or a pursuer would move and then fail to attack).
  let aggrPassed = true;
  let aggrRoll = 1;
  if (!opportunityAttack && !attacker.isHero && !isRanged && !isUnitRouted(defender) && !isRearAttack && !attackerWeapon.noRetaliation && !attackerWeapon.freeAction && !attachedAttackerHero) {
    const threat = Math.round(computeThreatRating(defender) / computeThreatRating(attacker));
    const penalty = Math.max(0, threat - 1);
    aggrRoll = Math.floor(rng() * 10) + 1;
    aggrPassed = aggrRoll <= attacker.aggressiveness - penalty;
  }
  if (!aggrPassed) {
    return {
      aggrPassed: false,
      aggrRoll,
      strikerFirst: 'attacker',
      firstStrikeAttacks: [],
      firstStrikeDamage: 0,
      firstStrikeHeroDamage: 0,
      firstStrikeHeroAttacks: [],
      firstStrikeCount: 0,
      firstStrikeAttackerHeroAttacks: [],
      firstStrikeAttackerHeroUnitDamage: 0,
      firstStrikeAttackerHeroHeroDamage: 0,
      retaliationAttacks: [],
      retaliationDamage: 0,
      retaliationHeroDamage: 0,
      retaliationHeroAttacks: [],
      retaliationCount: 0,
      retaliationAttackerHeroAttacks: [],
      retaliationAttackerHeroUnitDamage: 0,
      retaliationAttackerHeroHeroDamage: 0,
      firstStrikeRoll: combatRollMode({}),
      retaliationRoll: combatRollMode({}),
      attackerHeroRoll: null,
    };
  }

  // Long-range band: attacks beyond the weapon's normal range (but within
  // maxRange) roll at disadvantage. maxRange is always >= range; distances beyond
  // maxRange are out of range (blocked by the caller). This is folded into the
  // roll mode below so an advantage source can cancel it.
  const attackDist = hexDistance(attacker.hex, defender.hex);
  const attackRange = attackerWeapon.range ?? 1;
  const attackMaxRange = attackerWeapon.maxRange ?? attackRange;
  // The ONE vertical-adjusted effective distance (up adds, down subtracts, min
  // 1) is used for both the reach cap and the long-range band.
  const bandDist = rangedEffectiveDist ?? rangedEffectiveDistance(attackDist, attacker.elevation ?? 0, defender.elevation ?? 0);
  const rangeDisadvantage = bandDist > attackRange && bandDist <= attackMaxRange;

  // Directional formation AC: a formation gives no AC bonus from the REAR
  // (uniform rule); shields are 360deg and stay in `baselineAc`. The shield drops
  // for two-handed weapons / routing are handled inside effectiveAc. The
  // formation term is melee/ranged-aware (`isRanged`).
  const defenderWall = Math.max(
    wallCoverAgainst(walls, attacker.hex, defender.hex, isRanged),
    Math.max(0, defenderCover),
  );
  const attackerWall = wallCoverAgainst(walls, defender.hex, attacker.hex, isRanged);
  // A war machine ignores armour/shield/formation, so its target defends on the
  // unarmoured base AC + cover + direct `ac` effects (`acVsWarMachine`).
  const defenderEffAc = attackerWeapon.warMachine
    ? acVsWarMachine(defender, isRanged, defenderWall)
    : effectiveAc(defender, defenderForm, attackDirection(attacker.hex, defender.hex, defender.facing), isRanged, defenderWall, defenderBonus.ac ?? 0);
  const attackerEffAc = defenderWeapon?.warMachine
    ? acVsWarMachine(attacker, isRanged, attackerWall)
    : effectiveAc(attacker, attackerForm, attackDirection(defender.hex, attacker.hex, attacker.facing), isRanged, attackerWall, attackerBonus.ac ?? 0);

  // Who strikes first? A defender attacked from the rear, a routed defender, noRetaliation
  // weapons, and ranged attacks all let the attacker strike first (the defender can't react).
  let strikerFirst: 'attacker' | 'defender';
  if (attackerWeapon.noRetaliation || isRanged || isRearAttack || opportunityAttack) {
    strikerFirst = 'attacker';
  } else if (isUnitRouted(defender)) {
    strikerFirst = 'attacker';
  } else {
    const attackerReach = attackerWeapon.is_reach;
    const defenderReach = defenderWeapon?.is_reach ?? false;
    strikerFirst = attackerReach === defenderReach ? 'attacker' : attackerReach ? 'attacker' : 'defender';
  }

  const isSymmetricReach = strikerFirst === 'attacker'
    ? (attackerWeapon.is_reach === (defenderWeapon?.is_reach ?? false))
    : (defenderWeapon?.is_reach === attackerWeapon.is_reach);

  // Attack-roll modes (effect-driven advantage/disadvantage + the long-range
  // band). Computed PER ATTACKER: whoever strikes rolls their own flag effects
  // against the target's grant effects. Any advantage cancels any disadvantage.
  const attackerWallFlags = wallRollFlags(walls, defender.hex, attacker.hex, isRanged);
  const defenderWallFlags = wallRollFlags(walls, attacker.hex, defender.hex, isRanged);
  const attackerFlags: AttackRollFlags = mergeRollFlags(attackRollFlags(attacker), attackerWallFlags);
  const defenderFlags: AttackRollFlags = mergeRollFlags(attackRollFlags(defender), defenderWallFlags);
  const mergeSources = (base: AttackRollFlagSources, wall: WallRollFlags): AttackRollFlagSources => {
    const out: AttackRollFlagSources = {
      advantage: [...base.advantage],
      disadvantage: [...base.disadvantage],
      grantAdvantage: [...base.grantAdvantage],
      grantDisadvantage: [...base.grantDisadvantage],
    };
    const add = (arr: string[], on: boolean) => { if (on && !arr.includes('barrier face')) arr.push('barrier face'); };
    add(out.advantage, wall.advantage);
    add(out.disadvantage, wall.disadvantage);
    add(out.grantAdvantage, wall.grantAdvantage);
    add(out.grantDisadvantage, wall.grantDisadvantage);
    return out;
  };
  const attackerSources = mergeSources(attackRollFlagSources(attacker), attackerWallFlags);
  const defenderSources = mergeSources(attackRollFlagSources(defender), defenderWallFlags);
  const modeAgainst = (
    acting: AttackRollFlags,
    target: AttackRollFlags,
    actingSources: AttackRollFlagSources,
    targetSources: AttackRollFlagSources,
    rangeDis: boolean,
    losDis: boolean,
  ): RollModeResult =>
    combatRollMode({
      attackerAdvantage: acting.advantage,
      attackerAdvantageSources: actingSources.advantage,
      attackerDisadvantage: acting.disadvantage,
      attackerDisadvantageSources: actingSources.disadvantage,
      targetAdvantage: target.grantAdvantage,
      targetAdvantageSources: targetSources.grantAdvantage,
      targetDisadvantage: target.grantDisadvantage,
      targetDisadvantageSources: targetSources.grantDisadvantage,
      rangeDisadvantage: rangeDis,
      losDisadvantage: losDis,
    });
  // The attacker's own ranged band / indirect shot only apply when the ATTACKER
  // strikes/retaliates - never to the defender's counter-blow.
  const firstStrikeRoll = strikerFirst === 'attacker'
    ? modeAgainst(attackerFlags, defenderFlags, attackerSources, defenderSources, rangeDisadvantage, indirectShot)
    : modeAgainst(defenderFlags, attackerFlags, defenderSources, attackerSources, false, false);
  const retaliationRoll = strikerFirst === 'attacker'
    ? modeAgainst(defenderFlags, attackerFlags, defenderSources, attackerSources, false, false)
    : modeAgainst(attackerFlags, defenderFlags, attackerSources, defenderSources, rangeDisadvantage, indirectShot);
  const heroBandDist = rangedEffectiveDistance(attackDist, attacker.elevation ?? 0, defender.elevation ?? 0);
  const attackerHeroRoll: RollModeResult | null = attackerHero
    ? combatRollMode({
        attackerAdvantage: !!attackerHero.advantage,
        attackerAdvantageSources: attackerHero.advantageSources,
        attackerDisadvantage: !!attackerHero.disadvantage,
        attackerDisadvantageSources: attackerHero.disadvantageSources,
        targetAdvantage: defenderFlags.grantAdvantage,
        targetAdvantageSources: defenderSources.grantAdvantage,
        targetDisadvantage: defenderFlags.grantDisadvantage,
        targetDisadvantageSources: defenderSources.grantDisadvantage,
        // The hero rolls at ITS OWN weapon bands and the same effective distance.
        rangeDisadvantage: heroBandDist > attackerHero.range && heroBandDist <= attackerHero.maxRange,
        losDisadvantage: indirectShot,
      })
    : null;

  let firstStrikeAttacks: SingleAttackResult[] = [];
  let firstStrikeDamage = 0;
  let firstStrikeHeroDamage = 0;
  let firstStrikeHeroAttacks: SingleAttackResult[] = [];
  let firstStrikeCount = 0;
  let firstStrikeCountNote: string | undefined;
  let firstStrikeAttackerHeroAttacks: SingleAttackResult[] = [];
  let firstStrikeAttackerHeroUnitDamage = 0;
  let firstStrikeAttackerHeroHeroDamage = 0;
  let retaliationAttacks: SingleAttackResult[] = [];
  let retaliationDamage = 0;
  let retaliationHeroDamage = 0;
  let retaliationHeroAttacks: SingleAttackResult[] = [];
  let retaliationCount = 0;
  let retaliationCountNote: string | undefined;
  let retaliationAttackerHeroAttacks: SingleAttackResult[] = [];
  let retaliationAttackerHeroUnitDamage = 0;
  let retaliationAttackerHeroHeroDamage = 0;

  // A front-attached hero joining the attack rolls its own weapon volley against
  // the same target (sharing the defender's front hero split when present).
  const rollAttackerHero = (): { attacks: SingleAttackResult[]; damage: number; heroDamage: number; heroAttacks: SingleAttackResult[]; count: number } | null => {
    if (!attackerHero) return null;
    const count = attackerHero.numberOfAttacks ?? 1;
    if (count <= 0) return null;
    const heroBonus = attackerHero.attackBonus + formationAttackModifier;
    // The hero rolls at ITS OWN weapon bands + flag effects (mode precomputed).
    const heroMode = attackerHeroRoll?.mode ?? 'normal';
    if (attachedDefenderHero) {
      const split = executeSplitAttacks(count, heroBonus, attackerHero.damageDice, defenderEffAc, defender.troopHp, attachedDefenderHero.currentAc, attachedDefenderHero.troopHp, rng, isCharging, heroMode, attachedDefenderHero.share);
      return { attacks: split.attacks, damage: split.unitDamage, heroDamage: split.heroDamage, heroAttacks: split.heroAttacks, count };
    }
    const result = executeAttacks(count, heroBonus, attackerHero.damageDice, defenderEffAc, defender.troopHp, rng, isCharging, heroMode);
    return { attacks: result.attacks, damage: result.totalDamage, heroDamage: 0, heroAttacks: [], count };
  };

  // --- First strike ---
  if (strikerFirst === 'attacker') {
    // The attacker is a unit striking a lone hero: only a fraction of troops can
    // reach the hero in MELEE, so the unit's own attacks are capped. A ranged
    // attack is uncapped - every trooper can shoot the hero.
    const attackerVsHero = !attacker.isHero && defender.isHero;
    let attackerCount = computeAttackCount(attacker, attackerRowCapacity, attackCapacityMultiplier, defenderVisualDotsPerRow, false, attackerWeapon.numberOfAttacks ?? 1, attackerWeapon.warMachine ?? false);
    const atkCountMod = beAttackedModifier(defenderForm, isRanged);
    attackerCount = Math.round(attackerCount * atkCountMod);
    firstStrikeCountNote = beAttackedModifierNote(defenderForm, isRanged);
    if (attackerVsHero && !isRanged) {
      const cap = applyHeroCombatCap(attackerCount, true);
      attackerCount = cap.count;
      firstStrikeCountNote = firstStrikeCountNote ? `${firstStrikeCountNote}; ${cap.note}` : cap.note;
    }
    const effBonus = attackerWeapon.attackBonus + formationAttackModifier + (attackerBonus.attack ?? 0);

    if (attachedDefenderHero) {
      const split = executeSplitAttacks(attackerCount, effBonus, attackerWeapon.damageDice, defenderEffAc, defender.troopHp, attachedDefenderHero.currentAc, attachedDefenderHero.troopHp, rng, isCharging, firstStrikeRoll.mode, attachedDefenderHero.share, attackerBonus.damage ?? 0);
      firstStrikeAttacks = split.attacks;
      firstStrikeDamage = split.unitDamage;
      firstStrikeHeroDamage = split.heroDamage;
      firstStrikeHeroAttacks = split.heroAttacks;
    } else {
      const result = executeAttacks(attackerCount, effBonus, attackerWeapon.damageDice, defenderEffAc, defender.troopHp, rng, isCharging, firstStrikeRoll.mode, attackerBonus.damage ?? 0);
      firstStrikeAttacks = result.attacks;
      firstStrikeDamage = result.totalDamage;
    }
    firstStrikeCount = attackerCount;
    const heroRoll = rollAttackerHero();
    if (heroRoll) {
      firstStrikeAttacks = [...firstStrikeAttacks, ...heroRoll.attacks];
      firstStrikeDamage += heroRoll.damage;
      firstStrikeHeroDamage += heroRoll.heroDamage;
      firstStrikeHeroAttacks = [...firstStrikeHeroAttacks, ...heroRoll.heroAttacks];
      firstStrikeCount += heroRoll.count;
      firstStrikeAttackerHeroAttacks = [...firstStrikeAttackerHeroAttacks, ...heroRoll.attacks];
      firstStrikeAttackerHeroUnitDamage += heroRoll.damage;
      firstStrikeAttackerHeroHeroDamage += heroRoll.heroDamage;
    }
  } else {
    const rawPosition = determineCombatPosition(attacker.hex, defender.hex, defender.facing);
    const retPos = resolveRetaliationPosition(defender, defenderForm, rawPosition);
        let defenderCount = computeAttackCount(defender, defenderRowCapacity, defenderAttackCapacityMultiplier, defenderVisualDotsPerRow, retPos === 'flank', defenderWeapon?.numberOfAttacks ?? 1, defenderWeapon?.warMachine ?? false);
    // Attacker's formation vulnerability boosts the defender's counterattacks against it.
    const defCountMod = beAttackedModifier(attackerForm, false);
    defenderCount = Math.round(defenderCount * defCountMod);
    firstStrikeCountNote = beAttackedModifierNote(attackerForm, false);
    // Cap the defender's volley only against a LONE hero attacker - only 30% of
    // troops can reach a hero in melee. Against a unit with an attached hero,
    // executeSplitAttacks already sends ~30% at the hero and the rest at the unit,
    // so the full volley stands.
    const defenderVsHero = !defender.isHero && attacker.isHero;
    if (defenderVsHero) {
      const cap = applyHeroCombatCap(defenderCount, true);
      defenderCount = cap.count;
      firstStrikeCountNote = firstStrikeCountNote ? `${firstStrikeCountNote}; ${cap.note}` : cap.note;
    }
    const defEffBonus = (defenderWeapon?.attackBonus ?? 0) + formationAttackModifier + (defenderBonus.attack ?? 0);

    if (attachedAttackerHero) {
      const split = executeSplitAttacks(defenderCount, defEffBonus, defenderWeapon?.damageDice ?? '1d2', attackerEffAc, attacker.troopHp, attachedAttackerHero.currentAc, attachedAttackerHero.troopHp, rng, false, firstStrikeRoll.mode, undefined, defenderBonus.damage ?? 0);
      firstStrikeAttacks = split.attacks;
      firstStrikeDamage = split.unitDamage;
      firstStrikeHeroDamage = split.heroDamage;
      firstStrikeHeroAttacks = split.heroAttacks;
    } else {
      const result = executeAttacks(defenderCount, defEffBonus, defenderWeapon?.damageDice ?? '1d2', attackerEffAc, attacker.troopHp, rng, false, firstStrikeRoll.mode, defenderBonus.damage ?? 0);
      firstStrikeAttacks = result.attacks;
      firstStrikeDamage = result.totalDamage;
    }
    firstStrikeCount = defenderCount;
  }

  // --- Retaliation ---
  if (strikerFirst === 'attacker') {
    if (!opportunityAttack && !isUnitRouted(defender) && !attackerWeapon.noRetaliation && !(isRanged && !defenderForm?.retaliate_vs_ranged) && !isRearAttack) {
      const rawPosition = determineCombatPosition(attacker.hex, defender.hex, defender.facing);
      const retPos = resolveRetaliationPosition(defender, defenderForm, rawPosition);
      if (retPos !== 'rear') {
    let defenderCount = computeAttackCount(defender, defenderRowCapacity, defenderAttackCapacityMultiplier, defenderVisualDotsPerRow, retPos === 'flank', defenderWeapon?.numberOfAttacks ?? 1, defenderWeapon?.warMachine ?? false);
        // Attacker's formation vulnerability boosts the defender's retaliation.
        const retMod = beAttackedModifier(attackerForm, false);
        defenderCount = Math.round(defenderCount * retMod);
        retaliationCountNote = beAttackedModifierNote(attackerForm, false);
        // Only a LONE hero attacker caps the defender's MELEE retaliation - only
        // 30% of troops can reach a hero. A unit with an attached hero keeps its
        // full volley (the split routes ~30% to the hero). Ranged is uncapped.
        const defenderVsHeroRet = !defender.isHero && attacker.isHero;
        if (defenderVsHeroRet && !isRanged) {
          const cap = applyHeroCombatCap(defenderCount, true);
          defenderCount = cap.count;
          retaliationCountNote = retaliationCountNote ? `${retaliationCountNote}; ${cap.note}` : cap.note;
        }
        const defEffBonus = (defenderWeapon?.attackBonus ?? 0) + formationAttackModifier + (defenderBonus.attack ?? 0);

        if (attachedAttackerHero) {
          const split = executeSplitAttacks(defenderCount, defEffBonus, defenderWeapon?.damageDice ?? '1d2', attackerEffAc, attacker.troopHp, attachedAttackerHero.currentAc, attachedAttackerHero.troopHp, rng, false, retaliationRoll.mode, undefined, defenderBonus.damage ?? 0);
          retaliationAttacks = split.attacks;
          retaliationDamage = split.unitDamage;
          retaliationHeroDamage = split.heroDamage;
          retaliationHeroAttacks = split.heroAttacks;
        } else {
          const result = executeAttacks(defenderCount, defEffBonus, defenderWeapon?.damageDice ?? '1d2', attackerEffAc, attacker.troopHp, rng, false, retaliationRoll.mode, defenderBonus.damage ?? 0);
          retaliationAttacks = result.attacks;
          retaliationDamage = result.totalDamage;
        }
        retaliationCount = defenderCount;
      }
    }
  } else {
    if (!isUnitRouted(attacker)) {
    let attackerCount = computeAttackCount(attacker, attackerRowCapacity, attackCapacityMultiplier, defenderVisualDotsPerRow, false, attackerWeapon.numberOfAttacks ?? 1, attackerWeapon.warMachine ?? false);
    // Defender's formation vulnerability boosts the attacker's retaliation.
    const retMod = beAttackedModifier(defenderForm, isRanged);
    attackerCount = Math.round(attackerCount * retMod);
    retaliationCountNote = beAttackedModifierNote(defenderForm, isRanged);
    // The attacker is a unit retaliating against a lone hero: only a fraction of
    // troops can reach the hero - cap the attacker's retaliation.
    const attackerVsHeroRet = !attacker.isHero && defender.isHero;
    if (attackerVsHeroRet) {
      const cap = applyHeroCombatCap(attackerCount, true);
      attackerCount = cap.count;
      retaliationCountNote = retaliationCountNote ? `${retaliationCountNote}; ${cap.note}` : cap.note;
    }
      const effBonus = attackerWeapon.attackBonus + formationAttackModifier + (attackerBonus.attack ?? 0);

    if (attachedDefenderHero) {
      const split = executeSplitAttacks(attackerCount, effBonus, attackerWeapon.damageDice, defenderEffAc, defender.troopHp, attachedDefenderHero.currentAc, attachedDefenderHero.troopHp, rng, isCharging, retaliationRoll.mode, attachedDefenderHero.share, attackerBonus.damage ?? 0);
      retaliationAttacks = split.attacks;
      retaliationDamage = split.unitDamage;
      retaliationHeroDamage = split.heroDamage;
      retaliationHeroAttacks = split.heroAttacks;
    } else {
      const result = executeAttacks(attackerCount, effBonus, attackerWeapon.damageDice, defenderEffAc, defender.troopHp, rng, isCharging, retaliationRoll.mode, attackerBonus.damage ?? 0);
      retaliationAttacks = result.attacks;
      retaliationDamage = result.totalDamage;
    }
    retaliationCount = attackerCount;
    const heroRoll = rollAttackerHero();
    if (heroRoll) {
      retaliationAttacks = [...retaliationAttacks, ...heroRoll.attacks];
      retaliationDamage += heroRoll.damage;
      retaliationHeroDamage += heroRoll.heroDamage;
      retaliationHeroAttacks = [...retaliationHeroAttacks, ...heroRoll.heroAttacks];
      retaliationCount += heroRoll.count;
      retaliationAttackerHeroAttacks = [...retaliationAttackerHeroAttacks, ...heroRoll.attacks];
      retaliationAttackerHeroUnitDamage += heroRoll.damage;
      retaliationAttackerHeroHeroDamage += heroRoll.heroDamage;
    }
  }
  }

  return {
    aggrPassed: true,
    aggrRoll,
    strikerFirst,
    firstStrikeAttacks,
    firstStrikeDamage,
    firstStrikeHeroDamage,
    firstStrikeHeroAttacks,
    firstStrikeCount,
    firstStrikeCountNote,
    firstStrikeAttackerHeroAttacks,
    firstStrikeAttackerHeroUnitDamage,
    firstStrikeAttackerHeroHeroDamage,
    retaliationAttacks,
    retaliationDamage,
    retaliationHeroDamage,
    retaliationHeroAttacks,
    retaliationCount,
    retaliationCountNote,
    retaliationAttackerHeroAttacks,
    retaliationAttackerHeroUnitDamage,
    retaliationAttackerHeroHeroDamage,
    firstStrikeRoll,
    retaliationRoll,
    attackerHeroRoll,
  };
}

/**
 * Retaliation is resolved from pre-attack state, so when the first strike kills
 * or routs the retaliator it must be suppressed post-hoc.
 *
 * In ordered combat (one side holds the reach advantage) the non-reach side is
 * denied its counterattack if the first strike killed or routed it. In
 * simultaneous combat (equal reach, or both sides lacking reach) the exchange
 * happens anyway - a unit that is killed or routed still gets its swings in -
 * so nothing is suppressed.
 */
export function suppressRetaliation(
  outcome: CombatOutcome,
  retaliatorKilled: boolean,
  retaliatorRouted: boolean,
  simultaneous: boolean,
  atCap = false,
): CombatOutcome {
  // Hard-capped retaliator (5-attack limit, declined to exceed): the counter is
  // denied regardless of reach symmetry - the unit is out of budget.
  if (atCap) {
    return {
      ...outcome,
      retaliationAttacks: [],
      retaliationDamage: 0,
      retaliationHeroDamage: 0,
      retaliationHeroAttacks: [],
      retaliationCount: 0,
      retaliationAttackerHeroAttacks: [],
      retaliationAttackerHeroUnitDamage: 0,
      retaliationAttackerHeroHeroDamage: 0,
    };
  }
  if (simultaneous) return outcome;
  if (!retaliatorKilled && !retaliatorRouted) return outcome;
  return {
    ...outcome,
    retaliationAttacks: [],
    retaliationDamage: 0,
    retaliationHeroDamage: 0,
    retaliationHeroAttacks: [],
    retaliationCount: 0,
    retaliationAttackerHeroAttacks: [],
    retaliationAttackerHeroUnitDamage: 0,
    retaliationAttackerHeroHeroDamage: 0,
  };
}
