'use client';
// src/components/ScenarioMap/useCombatActions.ts
// The attack pipeline: request validation (arcs/range/alliance/charge gates),
// the full combat resolution (auto-draw, AGR, first strike, retaliation with
// the soft 5-cap stash, morale/rout), healing weapons, and the charge
// end/overrun helpers. Owns the attack-related soft-enforcement states.
import { useCallback, useRef, useState } from 'react';
import { Unit, AllianceGroup, Formation, SizeCategory, Hex, hexDistance, UnitEffect, GroundEffect, getOrganizationLevel } from '@/types/gameProtocol';
import { resolveCombatSequence, determineCombatPosition, suppressRetaliation, rollDamageDetailed, computeAttackCount, combatRollMode, rollWarMachineHits, CombatOutcome, AttackerHeroProfile, wallCoverAgainst, attachedDefenderHeroShare, protectedHeroHost, inHostRearCone, rangedEffectiveDistance } from '@/packages/combat';
import { canMeleeTarget, canRangedTarget, getEffectivePosition } from '@/packages/movement';
import { isProtectedHero } from '@/packages/units';
import { isChargeOverEligible, computeChargeOverLandingHex, buildSwoopDropPlan as buildSwoopPlan, SwoopDropPlan } from '@/packages/combat';
import { pursuitCandidates, hostilesLeftZoc, imposesZocOn, canMeleeAttack } from '@/packages/morale';
import { selectPursuer, pursuitScatters } from '@/packages/morale';
import { getSetting } from '@/packages/infra';
import { unitAttackCap } from '@/packages/combat';
import { nextLowerFormation } from '@/packages/movement';
import { isUnitRouted, computeEffectiveMoraleModifier, shouldRout, computeThreatRating, isInKillZone, isHeroMoraleBoostEnabled, isZocPursuitEnabled, withCombatantSnapshots } from '@/packages/morale';
import { isHostile, sameAlliance, allianceOf, facingToward } from '@/packages/primitives';
import { FISTS_WEAPON, isMeleeWeapon, findFirstMeleeWeaponIndex, isMeleeReachable, computeWeaponSwitchAc, attackKind, canWeaponAttack, defaultAttackWeaponIndex, isRangedCapableWeapon } from '@/packages/combat';
import { unitCombatPosition, shipExposedDeckHeroes, type ShipRuntime } from '@/packages/ships';
import { meleeElevationFor, flyingFormationCap, flyMax, moveBudgetUnit, parseClimbTo, isAirborne, computeMoveBudget, computeHeroMoveBudget, structureClimbPerStep10, passengerDrain } from '@/packages/movement';
import { isSwooping } from '@/packages/combat';
import { stageDamage } from '@/packages/combat';
import { computeChargeReachable, applyMoveCost, applyHeroMoveCost, isMoveAffordable, isHeroMoveAffordable, isLooseUnit, chargeCancelRefund, formationAllowsRangedWeapons } from '@/packages/movement';
import { parseWeapons, Weapon, validateTargetAlliance, weaponIndicesReaching, formatWeaponDisplay, damageDiceCount, withDamageDiceCount, canUnitUseWeapon, warMachineWeaponIndex, planWarMachineFire } from '@/packages/units';
import { getFormationModifier, getFormationMultiplier, getRowCapacity, getVisualDotsPerRow, effectiveAc, acVsWarMachine, heroAuraBonus } from '@/packages/units';
import { attackDirection, arcOfTarget, inFacingSector } from '@/packages/primitives';
import { attackRollFlags, attackRollFlagSources, rangeBonusAt, effectAcBonus, effectAttackBonus, effectDamageBonus } from '@/packages/effects';
import { hasLineOfSight } from '@/packages/combat';
import { Walls } from '@/packages/movement';
import { MapStructures, structureAuraFlags, hasAuraFlags, StructureAuraFlags, structureSurfaceAt } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';
import { attacksBlocked } from '@/packages/combat';
import { formatStrikeDetail, formatWarMachineToHit } from '@/packages/units';
import { SubStep, UnitChange } from '@/packages/infra';
import { findAttachedHero, heroRideMoveStep } from '@/packages/units';
import { SpellCastTokenSnapshot } from '@/components/TokenRenderer/drawToken';
import { computeOccupiedHexes, computeThreatHexes, isHexOnGrid } from '@/packages/world';
import { ExecuteFn, routeUnit } from './routeUnit';
import { PendingAttack, PendingAttackCap, PendingChargeAttack, PendingChargeThrough, PendingWeaponSwitch } from './SoftEnforcementModals';
import { climbScatterStep } from './climbScatter';
import { useMagicCast } from '@/hooks/useMagicCast';
import { deckMagicTargets } from './deckMagic';
import { shipDisplayName } from './shipLabels';

/** Synthetic unit effects carrying a hex structure's aura flags so the combat
 *  roll-mode reader picks them up (tower: occupant advantage / attacker cover). */
function auraEffects(f: StructureAuraFlags, unitName: string): UnitEffect[] {
  const out: UnitEffect[] = [];
  const add = (kind: UnitEffect['kind']) => out.push({ key: `struct-${kind}-${unitName}`, name: 'Structure', color: '#8d6e63', kind, duration: 1, turnsLeft: 1 });
  if (f.advantage) add('advantage');
  if (f.disadvantage) add('disadvantage');
  if (f.grantAdvantage) add('grant_advantage');
  if (f.grantDisadvantage) add('grant_disadvantage');
  return out;
}

/**
 * Why a same-team HERO dropped on a same-team unit could not attach/ride: a
 * clear reason instead of the misleading friendly-fire "same alliance" message.
 * Mount state is checked FIRST (the reported case is an already-mounted hero
 * dragged onto an eligible hero-mount). Mirrors `handleAttachHero`'s gate order.
 */
function describeAttachBlocker(hero: Unit, target: Unit, targetHasHero: boolean): string {
  if (hero.mountId || hero.mountName) return `${hero.unitName} is already mounted`;
  if (hero.attachedToUnitId) return `${hero.unitName} is already attached`;
  if (target.attachedToUnitId) return `${target.unitName} is already part of a mounted pair`;
  if (target.isHero) {
    if (target.mountId || target.mountName) return `${target.unitName} is already mounted`;
    if ((target.sizeCategory || 100) <= (hero.sizeCategory || 100)) return `${target.unitName} is not large enough to ride`;
  }
  if (targetHasHero) return `${target.unitName} already has a hero attached`;
  if ((hero.sizeCategory || 100) > getSetting('hero_attach_max_size', 200)) return `${hero.unitName} is too large to attach`;
  if ((hero.elevation ?? 0) !== (target.elevation ?? 0)) return `${hero.unitName} and ${target.unitName} are at different elevations`;
  return `${hero.unitName} cannot attach to ${target.unitName}`;
}

/** A resolved swoop drop: the flyer charge-moves onto the ground target's hex,
 *  dives to melee range, and delivers the free melee charge attack atomically. */
export type { SwoopDropPlan } from '@/packages/combat';

interface CombatActionsDeps {
  units: Unit[];
  alliances: Record<string, AllianceGroup>;
  formationsMap: Record<string, Formation>;
  sizeCategories: SizeCategory[];
  walls?: Walls;
  /** Placed structures + templates (tower auras on the occupant's hex). */
  structures?: MapStructures;
  structureTemplates?: Record<string, StructureTemplate>;
  /** Engine zone view (painted zones + hex-structure zones) for block_attacks. */
  groundZones?: GroundEffect[];
  execute: ExecuteFn;
  addMessage: (msg: string, verboseText?: string) => void;
  addError: (msg: string, verboseText?: string) => void;
  unitMaxMP: (unit: Unit) => number;
  /** Current scenario turn number (war-machine 5-step state resets per turn). */
  turnNumber: number;
  maybeAutoReturnToRanged: (unit: Unit) => Promise<void>;
  canControlUnit: (unit: Unit) => boolean;
  flashRangeViolation: (hex: { q: number; r: number; s: number }) => void;
  magicCast: ReturnType<typeof useMagicCast>;
  playerId: string;
  playerName: string;
  setAttachModal: (m: { hero: Unit; target: Unit; canCast?: boolean } | null) => void;
  /** Change a flyer's elevation (command-logged). */
  elevateUnit: (unit: Unit, newElevation: number, opts?: { chained?: boolean; attachedHero?: Unit | null }) => Promise<void>;
  /** Optional fog-of-war gate: whether the attacker's own side can see the target.
   *  Absent when fog is off. */
  canAttackTarget?: (attacker: Unit, target: Unit) => boolean;
  /** Free-move: the climb portion of a climb-attack costs no MP. */
  freeMove?: boolean;
  /** Scenario "Reactive archery": a swoop charge may enter a threat/ZoC hex only
   *  as its first step (stop before it otherwise). */
  archerReactionEnabled?: boolean;
  /** Axial playable radius; off-grid tokens are out of play. */
  gridRadius?: number;
  /** Placed ships: a boarded hero attacks from its ship's hex/elevation. */
  ships?: readonly ShipRuntime[];
}

export function useCombatActions(deps: CombatActionsDeps) {
  // Late-bound so the AGR-failure branch (declared before performChargeEnd) can
  // finish a failed charge without a dependency cycle.
  const performChargeEndRef = useRef<((attacker: Unit, dropOrg: boolean) => Promise<void>) | null>(null);
  const {
    units,
    alliances,
    formationsMap,
    sizeCategories,
    walls,
    structures,
    structureTemplates,
    groundZones,
    execute,
    addMessage,
    addError,
    unitMaxMP,
    turnNumber,
    maybeAutoReturnToRanged,
    canControlUnit,
    flashRangeViolation,
    magicCast,
    playerId,
    playerName,
    setAttachModal,
    canAttackTarget,
    freeMove = false,
    archerReactionEnabled = false,
    gridRadius,
    ships = [],
  } = deps;

  // Live roster: a long-lived callback (AI batch, resumed confirm) can hold an
  // older render's `units`; the morale check must see units that moved earlier
  // in the same activation. The acting attacker/target are additionally
  // overridden in the morale roster (see `withCombatantSnapshots`).
  const unitsRef = useRef(units);
  unitsRef.current = units;

  const [pendingAttack, setPendingAttack] = useState<PendingAttack | null>(null);
  const [pendingAttackCap, setPendingAttackCap] = useState<PendingAttackCap | null>(null);
  const [pendingChargeAttack, setPendingChargeAttack] = useState<PendingChargeAttack | null>(null);
  const [pendingChargeThrough, setPendingChargeThrough] = useState<PendingChargeThrough | null>(null);
  const [pendingWeaponSwitch, setPendingWeaponSwitch] = useState<PendingWeaponSwitch | null>(null);
  const [pendingMountTarget, setPendingMountTarget] = useState<{ attacker: Unit; target: Unit; rider: Unit } | null>(null);
  /** A hostile drop-attack where >1 weapon (or a mounted pair) needs a choice from
   *  the player - the combined weapon + mount/rider picker. */
  const [pendingAttackChoice, setPendingAttackChoice] = useState<{
    attacker: Unit;
    target: Unit;
    rider: Unit | null;
    weaponIndex: number;
    /** Upcast: leading damage-die count for the chosen weapon. */
    damageDiceCount: number;
    mainTarget: 'mount' | 'rider';
  } | null>(null);

  const performAttack = useCallback(async (attacker: Unit, target: Unit, overBudget: boolean, options?: { isCharging?: boolean; pursuit?: boolean; chained?: boolean; opportunityAttack?: boolean; mainTarget?: 'mount' | 'rider'; onExecuted?: (steps: SubStep[]) => void; deferRouting?: boolean; prependSubSteps?: SubStep[]; damageDice?: string; attackFrom?: Hex; forceRanged?: boolean; deckTarget?: boolean; deployedFire?: boolean }) => {
    if (overBudget) {
      const cap = unitAttackCap();
      if ((attacker.attacksUsed ?? 0) >= cap) {
        addError(`${attacker.unitName} attacked past the ${cap}-attack cap (${(attacker.attacksUsed ?? 0) + 1}/${cap})`);
      } else {
        addError(`${attacker.unitName} attacked with no actions left - over budget`);
      }
    }
    const isChargingAttack = options?.isCharging ?? false;

    const formationAtkMod = getFormationModifier(formationsMap, attacker.currentFormation, 'attack_modifier');
    const attackCapMult = getFormationMultiplier(formationsMap, attacker.currentFormation, 'attack_capacity_multiplier');
    const defAttackCapMult = getFormationMultiplier(formationsMap, target.currentFormation, 'attack_capacity_multiplier');
    const attackerRowCap = getRowCapacity(sizeCategories, attacker.sizeCategory);
    const defenderRowCap = getRowCapacity(sizeCategories, target.sizeCategory);
    const defenderVisualDpr = getVisualDotsPerRow(formationsMap, defenderRowCap, target.currentFormation);
    let weapon = parseWeapons(attacker.weaponString || '')[attacker.activeWeaponIndex ?? 0];
    if (!weapon) return;
    let defWeapon = parseWeapons(target.weaponString || '')[target.activeWeaponIndex ?? 0] || null;
    // Melee resolution at adjacency: a ranged/thrown primary auto-draws the first
    // melee weapon (persistent, undoable WEAPON_SELECT) or fights with Fists when
    // it owns none. Magic weapons always act at range; everything beyond adjacency
    // is a ranged attack (thrown/shot).
    const dist = hexDistance(attacker.hex, target.hex);
    // Effective ranged distance: each 10 ft of elevation difference is 1 hex
    // (up adds, down subtracts, minimum 1). Shared with the attack request.
    const reachDist = rangedEffectiveDistance(dist, attacker.elevation ?? 0, target.elevation ?? 0);
    const isAdjacent = isMeleeReachable(attacker, target, structures, structureTemplates);
    let attackerSwitchIdx: number | null = null;
    let defenderSwitchIdx: number | null = null;
    let usedFists = false;
    // Adjacency forces a MELEE weapon only when the combatant stands in the
    // opponent's kill zone (engaged frontally) OR the weapon is below its own
    // minimum range (a war machine can't fire point-blank). Outside those, a
    // ranged weapon may fire at point-blank; magic always acts at range. A war
    // machine is NOT magic here - it melees like a bow (crew falls back).
    const inTargetKillZone = isInKillZone(target, attacker.hex, attacker.elevation, structureSurfaceAt(target.hex, structures, structureTemplates), structures, structureTemplates);
    const inAttackerKillZone = isInKillZone(attacker, target.hex, target.elevation, structureSurfaceAt(attacker.hex, structures, structureTemplates), structures, structureTemplates);
    const isMagicWeapon = weapon.magicDimension > 0 && !weapon.warMachine;
    if (!options?.forceRanged && !options?.deployedFire && isAdjacent && !isMagicWeapon && (inTargetKillZone || dist < (weapon.minRange ?? 0)) && !isMeleeWeapon(weapon)) {
      const attackerWeapons = parseWeapons(attacker.weaponString || '');
      const meleeIdx = findFirstMeleeWeaponIndex(attackerWeapons);
      if (meleeIdx !== -1) {
        weapon = attackerWeapons[meleeIdx];
        attackerSwitchIdx = meleeIdx;
      } else {
        weapon = FISTS_WEAPON;
        usedFists = true;
      }
    }
    const isRanged = options?.forceRanged || options?.deployedFire
      ? true
      : (isMagicWeapon || !isAdjacent
        || (isAdjacent && !inTargetKillZone && !isMeleeWeapon(weapon)));
    // A deck target always has half cover (+2), maxed with wall cover.
    const deckCover = options?.deckTarget ? 2 : 0;
    // A MELEE exchange also forces the defender's melee weapon when the defender
    // is engaged frontally by the attacker.
    if (!isRanged && isAdjacent && defWeapon && defWeapon.magicDimension <= 0 && inAttackerKillZone && !isMeleeWeapon(defWeapon)) {
      const defenderWeapons = parseWeapons(target.weaponString || '');
      const dMeleeIdx = findFirstMeleeWeaponIndex(defenderWeapons);
      if (dMeleeIdx !== -1) {
        defWeapon = defenderWeapons[dMeleeIdx];
        defenderSwitchIdx = dMeleeIdx;
      } else {
        defWeapon = FISTS_WEAPON;
      }
    }
    // Line of sight: any other unit (friendly or hostile) between the two hex
    // centres turns a ranged shot into an "indirect shot" (disadvantage). Melee
    // is not LoS-gated; the auto-draw already resolved adjacent weapons above.
    // STRUCTURE HEIGHT decides: the shot's side-view line clears a structure whose
    // top the line passes above (a flying attacker is no special case).
    const indirectShot = isRanged && !hasLineOfSight(attacker.hex, target.hex, units, new Set([attacker.id, target.id]), structures, structureTemplates, { fromElevation: attacker.elevation ?? 0, toElevation: target.elevation ?? 0 });
    const hostileTarget = isHostile(attacker.team, target.team, alliances);

    // A leading (front-attached) hero AUTO-joins the host's attack - melee OR
    // ranged - when it has an action and a weapon that reaches, spending that
    // action and triggering Heroic Inspiration. It auto-switches to a suitable
    // weapon (a melee draw at adjacency, else its first reaching ranged weapon),
    // mirroring the host's auto-draw. A protected (back) hero never joins; with
    // no action left it sits out.
    // A deployed war machine never gets the leading-hero joined attack volley
    // (the hero may still grant its aura bonus and act independently).
    const frontAttachedHero = (options?.deployedFire || attacker.deployedWarMachine)
      ? null
      : (units.find(u => u.attachedToUnitId === attacker.id && !u.isDeleted && u.attachedPosition === 'front') ?? null);
    let attackerHeroUnit: Unit | null = null;
    let attackerHeroWeapon: Weapon | null = null;
    let heroWeaponSwitchIdx: number | null = null;
    if (frontAttachedHero && frontAttachedHero.actionsAvailable >= 1) {
      const heroWeapons = parseWeapons(frontAttachedHero.weaponString || '');
      const activeHeroWeapon = heroWeapons[frontAttachedHero.activeWeaponIndex ?? 0];
      if (isAdjacent && weapon.magicDimension <= 0) {
        if (activeHeroWeapon && isMeleeWeapon(activeHeroWeapon)) {
          attackerHeroWeapon = activeHeroWeapon;
        } else {
          const mi = findFirstMeleeWeaponIndex(heroWeapons);
          if (mi !== -1) { attackerHeroWeapon = heroWeapons[mi]; heroWeaponSwitchIdx = mi; }
          else attackerHeroWeapon = FISTS_WEAPON;
        }
      } else {
        const activeMax = activeHeroWeapon ? (activeHeroWeapon.maxRange ?? activeHeroWeapon.range ?? 1) : 0;
        if (activeHeroWeapon && !activeHeroWeapon.isHealing && activeMax >= reachDist) {
          attackerHeroWeapon = activeHeroWeapon;
        } else {
          const reaching = weaponIndicesReaching(heroWeapons, frontAttachedHero.activeWeaponIndex ?? 0, reachDist);
          if (reaching.length > 0) { attackerHeroWeapon = heroWeapons[reaching[0]]; heroWeaponSwitchIdx = reaching[0]; }
        }
      }
      if (attackerHeroWeapon) attackerHeroUnit = frontAttachedHero;
    }
    const attackerHeroProfile: AttackerHeroProfile | null = (attackerHeroUnit && attackerHeroWeapon)
      ? (() => {
          const flags = attackRollFlags(attackerHeroUnit);
          const sources = attackRollFlagSources(attackerHeroUnit);
          return {
            attackBonus: attackerHeroWeapon.attackBonus,
            damageDice: attackerHeroWeapon.damageDice,
            numberOfAttacks: attackerHeroWeapon.numberOfAttacks ?? 1,
            range: attackerHeroWeapon.range,
            maxRange: attackerHeroWeapon.maxRange,
            advantage: flags.advantage,
            disadvantage: flags.disadvantage,
            advantageSources: sources.advantage,
            disadvantageSources: sources.disadvantage,
          };
        })()
      : null;

    // Heroic Inspiration: a hero making a hostile attack - stand-alone (the hero
    // is the attacker) or leading (a front-attached hero joining the volley) -
    // inspires allies until the start of his next alliance turn.
    const inspirationHero = (isHeroMoraleBoostEnabled() && hostileTarget)
      ? (attacker.isHero ? attacker : attackerHeroUnit)
      : null;
    const willInspire = !!inspirationHero && !inspirationHero.heroicInspirationActive;
    // The morale roster must reflect the JUST-RESOLVED combat: an atomic
    // move+attack (swoop, climb, pursuit) passes an attacker/target at a hex or
    // elevation the store has not applied yet. Substituting those snapshots by id
    // is what lets a swooping flyer's same-hex kill zone count for the break.
    const roster = unitsRef.current;
    const motivatedRoster = willInspire
      ? roster.map(u => (u.id === inspirationHero!.id ? { ...u, heroicInspirationActive: true } : u))
      : roster;
    const moraleUnits = withCombatantSnapshots(motivatedRoster, [attacker, target]);
    // Combat uses the post-switch state: a two-handed melee draw drops the shield
    // (-2 AC) before AGR / first-strike / retaliation resolve.
    const effAttacker = attackerSwitchIdx !== null
      ? { ...attacker, activeWeaponIndex: attackerSwitchIdx, currentAc: computeWeaponSwitchAc(attacker, weapon) }
      : attacker;
    const effTarget = defenderSwitchIdx !== null
      ? { ...target, activeWeaponIndex: defenderSwitchIdx, currentAc: computeWeaponSwitchAc(target, defWeapon!) }
      : target;
    // Effective rear attack: hero has no behind (all sides front), scattered is all
    // side, routed is all rear. So a "caught from behind" only applies when the
    // effective position is rear.
    const rawPos = determineCombatPosition(attacker.hex, target.hex, target.facing);
    const effectivePos = getEffectivePosition(formationsMap[target.currentFormation], rawPos);
    const isRear = effectivePos === 'rear';
    // Attached heroes only share damage when attached in FRONT (Leader mode); a
    // back-attached (protected) hero is mostly shielded - it only takes a RANGED
    // share (protected_hero_range_split) or, when the host is struck from its
    // effective REAR arc, the same share a front hero takes (hero_attack_split).
    // The exposure rule lives in `attachedDefenderHeroShare`. A RIDER (mounted on
    // a larger hero) is a targetable pool too - the attacker's chosen main target
    // takes the larger share (mount_main_attack_split, default 0.7), the other the
    // remainder.
    const attachedDefenderHero = (() => {
      const hero = units.find(u => u.attachedToUnitId === target.id && !u.isDeleted);
      if (!hero) return null;
      if (hero.attachedPosition === 'front' || hero.attachedPosition === 'back') {
        const share = attachedDefenderHeroShare(hero.attachedPosition, isRanged, isRear);
        if (share <= 0) return null;
        return { currentAc: hero.currentAc + effectAcBonus(hero, isRanged), troopHp: hero.troopHp, share };
      }
      if (hero.attachedPosition === 'rider') {
        const mainShare = hero.mountSplit ?? getSetting('mount_main_attack_split', 0.7);
        const riderIsMain = options?.mainTarget === 'rider';
        return {
          currentAc: hero.currentAc + effectAcBonus(hero, isRanged),
          troopHp: hero.troopHp,
          share: riderIsMain ? mainShare : 1 - mainShare,
        };
      }
      return null;
    })();
    const attachedAttackerHero = frontAttachedHero
      ? { currentAc: frontAttachedHero.currentAc + effectAcBonus(frontAttachedHero, isRanged), troopHp: frontAttachedHero.troopHp }
      : null;

    // Tower auras: a unit standing on a hex structure gains its effect flags
    // (advantage on its own attacks / grant_* for attackers). Merge them into the
    // combat copies so the roll-mode reader sees them, without persisting effects.
    const attackerAuras = structureAuraFlags(effAttacker.hex, structures, structureTemplates);
    const targetAuras = structureAuraFlags(effTarget.hex, structures, structureTemplates);
    const withAuras = (u: Unit, f: StructureAuraFlags): Unit =>
      hasAuraFlags(f) ? { ...u, effects: [...(u.effects ?? []), ...auraEffects(f, u.unitName)] } : u;
    const combatAttacker = withAuras(effAttacker, attackerAuras);
    const combatTarget = withAuras(effTarget, targetAuras);
    // Upcast: the attack picker may override the resolved weapon's damage dice.
    // Ignored if the engine auto-drew a different melee weapon at adjacency (the
    // chosen weapon isn't the one being used).
    if (options?.damageDice && attackerSwitchIdx === null) {
      weapon = { ...weapon, damageDice: options.damageDice };
    }
    // Range bonus (from effects and from a hex structure's zone membership - see
    // `structureZones`) extends the occupant's reach - but ONLY for ranged
    // weapons (maxRange > 1); a melee weapon gains no reach from a range effect.
    const atkRangeBonusRaw = rangeBonusAt(effAttacker, groundZones);
    const tgtRangeBonusRaw = rangeBonusAt(effTarget, groundZones);
    const atkRangeBonus = (weapon.maxRange ?? 1) > 1 ? atkRangeBonusRaw : 0;
    const tgtRangeBonus = defWeapon && (defWeapon.maxRange ?? 1) > 1 ? tgtRangeBonusRaw : 0;
    const combatWeapon = atkRangeBonus
      ? { ...weapon, range: (weapon.range ?? 1) + atkRangeBonus, maxRange: (weapon.maxRange ?? weapon.range ?? 1) + atkRangeBonus }
      : weapon;
    const combatDefWeapon = defWeapon && tgtRangeBonus
      ? { ...defWeapon, range: (defWeapon.range ?? 1) + tgtRangeBonus, maxRange: (defWeapon.maxRange ?? defWeapon.range ?? 1) + tgtRangeBonus }
      : defWeapon;
    const combatHeroProfile = attackerHeroProfile
      ? {
          ...attackerHeroProfile,
          range: attackerHeroProfile.range + (attackerHeroProfile.maxRange > 1 ? atkRangeBonusRaw : 0),
          maxRange: attackerHeroProfile.maxRange + (attackerHeroProfile.maxRange > 1 ? atkRangeBonusRaw : 0),
          advantage: !!attackerHeroProfile.advantage || attackerAuras.advantage,
          disadvantage: !!attackerHeroProfile.disadvantage || attackerAuras.disadvantage,
        }
      : null;

    // Same effective ranged distance for the long-range band and reach.
    const rangedBandDist = rangedEffectiveDistance(dist, attacker.elevation ?? 0, target.elevation ?? 0);

    // Hero aura + self effect bonuses, per side (mode-scoped to this attack type).
    const atkAura = heroAuraBonus(effAttacker, units, alliances, isRanged);
    const defAura = heroAuraBonus(effTarget, units, alliances, isRanged);
    const attackerBonus = {
      attack: atkAura.attack + effectAttackBonus(effAttacker, isRanged),
      damage: atkAura.damage + effectDamageBonus(effAttacker, isRanged),
      ac: atkAura.ac,
    };
    const defenderBonus = {
      attack: defAura.attack + effectAttackBonus(effTarget, isRanged),
      damage: defAura.damage + effectDamageBonus(effTarget, isRanged),
      ac: defAura.ac,
    };

    const outcome = resolveCombatSequence(
      combatAttacker,
      combatTarget,
      { attackBonus: combatWeapon.attackBonus, damageDice: combatWeapon.damageDice, is_reach: combatWeapon.reach, noRetaliation: combatWeapon.noRetaliation, freeAction: combatWeapon.freeAction, numberOfAttacks: combatWeapon.numberOfAttacks, range: combatWeapon.range, maxRange: combatWeapon.maxRange, warMachine: combatWeapon.warMachine },
      combatDefWeapon ? { attackBonus: combatDefWeapon.attackBonus, damageDice: combatDefWeapon.damageDice, is_reach: combatDefWeapon.reach, numberOfAttacks: combatDefWeapon.numberOfAttacks, warMachine: combatDefWeapon.warMachine } : null,
      formationAtkMod,
      attackCapMult,
      defAttackCapMult,
      attackerRowCap,
      defenderRowCap,
      defenderVisualDpr,
      isRanged,
      isRear,
      attachedDefenderHero,
      attachedAttackerHero,
      Math.random,
      isChargingAttack,
      formationsMap[attacker.currentFormation],
      formationsMap[target.currentFormation],
      options?.opportunityAttack ?? false,
      combatHeroProfile,
      walls,
      indirectShot,
      rangedBandDist,
      attackerBonus,
      defenderBonus,
      deckCover,
    );

    const subSteps: SubStep[] = [];

    // A swoop drop rides its charge MOVE/ELEVATE inside this same ATTACK command
    // (one undo entry): the attacker snapshot above is already at the landing hex.
    if (options?.prependSubSteps) subSteps.push(...options.prependSubSteps);

    // Auto-draw: ranged/thrown primaries switch to a melee weapon at adjacency,
    // before the exchange resolves. Undoable with the attack (same command).
    if (attackerSwitchIdx !== null) {
      const ac = computeWeaponSwitchAc(attacker, weapon);
      subSteps.push({
        type: 'WEAPON_SELECT',
        description: `${attacker.unitName} drew ${weapon.name}`,
        unitId: attacker.id,
        changes: [
          { field: 'activeWeaponIndex', from: attacker.activeWeaponIndex ?? 0, to: attackerSwitchIdx },
          ...(ac !== attacker.currentAc ? [{ field: 'currentAc', from: attacker.currentAc, to: ac }] : []),
        ],
      });
    }
    if (defenderSwitchIdx !== null && defWeapon) {
      const ac = computeWeaponSwitchAc(target, defWeapon);
      subSteps.push({
        type: 'WEAPON_SELECT',
        description: `${target.unitName} drew ${defWeapon.name}`,
        unitId: target.id,
        changes: [
          { field: 'activeWeaponIndex', from: target.activeWeaponIndex ?? 0, to: defenderSwitchIdx },
          ...(ac !== target.currentAc ? [{ field: 'currentAc', from: target.currentAc, to: ac }] : []),
        ],
      });
    }
    // The leading hero auto-switches to a suitable weapon (melee draw at
    // adjacency / first reaching ranged weapon) - persistent, like the host.
    if (heroWeaponSwitchIdx !== null && attackerHeroUnit && attackerHeroWeapon) {
      const heAc = computeWeaponSwitchAc(attackerHeroUnit, attackerHeroWeapon);
      subSteps.push({
        type: 'WEAPON_SELECT',
        description: `${attackerHeroUnit.unitName} drew ${attackerHeroWeapon.name}`,
        unitId: attackerHeroUnit.id,
        changes: [
          { field: 'activeWeaponIndex', from: attackerHeroUnit.activeWeaponIndex ?? 0, to: heroWeaponSwitchIdx },
          ...(heAc !== attackerHeroUnit.currentAc ? [{ field: 'currentAc', from: attackerHeroUnit.currentAc, to: heAc }] : []),
        ],
      });
    }

    if (options?.deployedFire) {
      // Deployed war-machine fire spends only its 5-step state (prepended by the
      // caller); no action or attack-cap cost.
    } else if (!weapon.freeAction && !isChargingAttack && !options?.pursuit) {
      // A war machine is a whole-turn weapon: firing it spends 2 actions (a unit)
      // or 5 (a hero) and ALL 5 attacks, wherever it is resolved.
      const actionCost = weapon.warMachine ? (attacker.isHero ? 5 : 2) : 1;
      const attackCost = weapon.warMachine ? 5 : 1;
      subSteps.push({
        type: 'ATTACK',
        description: `${attacker.unitName} ${weapon.warMachine ? 'fired' : 'spent an action attacking'} ${target.unitName}`,
        unitId: attacker.id,
        changes: [
          { field: 'actionsAvailable', from: attacker.actionsAvailable, to: attacker.actionsAvailable - actionCost },
          // Every ATTACK command counts toward the 5-attack cap (spent even on AGR failure).
          { field: 'attacksUsed', from: attacker.attacksUsed ?? 0, to: (attacker.attacksUsed ?? 0) + attackCost },
        ],
      });
    } else {
      // Free-action / charge / pursuit attacks carry no action cost but still
      // count toward the cap (spent even on AGR failure).
      const freeChanges: UnitChange[] = [
        { field: 'attacksUsed', from: attacker.attacksUsed ?? 0, to: (attacker.attacksUsed ?? 0) + 1 },
      ];
      // A parting shot is once per turn per defender - flag it in the same command.
      if (options?.opportunityAttack) {
        freeChanges.push({ field: 'pursuitUsed', from: attacker.pursuitUsed ?? false, to: true });
      }
      subSteps.push({
        type: 'ATTACK',
        description: `${attacker.unitName} attacked with ${weapon.name} - cap count`,
        unitId: attacker.id,
        changes: freeChanges,
      });
    }

    // Heroic Inspiration: the attacking hero's aura upgrades for allies (until
    // his next alliance turn). A separate sub-step (the hero may be the host's
    // attached hero, not the attacker itself).
    if (willInspire && inspirationHero) {
      subSteps.push({
        type: 'ATTACK',
        description: `${inspirationHero.unitName}'s presence inspires nearby allies`,
        unitId: inspirationHero.id,
        changes: [{ field: 'heroicInspirationActive', from: false, to: true }],
      });
    }

    // The leading hero spends one of its own actions to fight (it only joins with
    // an action left, so this never goes negative).
    if (attackerHeroUnit) {
      subSteps.push({
        type: 'ATTACK',
        description: `${attackerHeroUnit.unitName} joined the attack`,
        unitId: attackerHeroUnit.id,
        changes: [{ field: 'actionsAvailable', from: attackerHeroUnit.actionsAvailable, to: attackerHeroUnit.actionsAvailable - 1 }],
      });
    }

    if (!outcome.aggrPassed) {
      // Threat penalty only applies while the attacker stands in the target's
      // kill zone (front two hexes) - otherwise the target's rating doesn't
      // pressure the attacker's nerve.
      const threatPenalty = isInKillZone(target, attacker.hex, attacker.elevation, structureSurfaceAt(target.hex, structures, structureTemplates), structures, structureTemplates)
        ? Math.max(0, Math.round(computeThreatRating(target) / computeThreatRating(attacker)) - 1)
        : 0;
      // Plain: just the outcome. The dice/bonus breakdown is verbose-only.
      const aggrFailDesc = `${attacker.unitName} AGR failed - no attack`;
      const aggrFailVerbose = `${attacker.unitName} AGR check (AGR ${attacker.aggressiveness}${threatPenalty > 0 ? ` - ${threatPenalty} threat` : ''} -> need <=${attacker.aggressiveness - threatPenalty}, rolled ${outcome.aggrRoll}) - failed, no attack`;
      await execute('ATTACK', subSteps, aggrFailDesc, {
        ...(options?.chained ? { chained: true } : {}),
        verboseMessage: aggrFailVerbose,
      });
      if (isChargingAttack && attacker.isCharging) {
        await performChargeEndRef.current?.(attacker, true);
      }
      return;
    }

    // Combat is simultaneous when both sides have equal reach. In that case both
    // sides exchange blows regardless of killed/routed. When one side holds the
    // reach advantage, the non-reach side is denied its counterattack if the first
    // strike killed or routed it.
    const reachSymmetric = weapon.reach === (defWeapon?.reach ?? false);

    let retaliatorKilled = false;
    let retaliatorRouted = false;
    // First-strike effect on the retaliator
    const retaliatorIsAttacker = outcome.strikerFirst === 'defender';
    const retaliatorFirstStrikeHp = Math.max(0, (retaliatorIsAttacker ? attacker.currentUnitHp : target.currentUnitHp) - outcome.firstStrikeDamage);
    retaliatorKilled = retaliatorFirstStrikeHp <= 0;
    const retaliatorPreMoraleUnit = retaliatorIsAttacker
      ? { ...attacker, currentUnitHp: retaliatorFirstStrikeHp }
      : { ...target, currentUnitHp: retaliatorFirstStrikeHp };
    retaliatorRouted = !retaliatorKilled
      && !retaliatorPreMoraleUnit.ignoreMoraleChecks
      && !isUnitRouted(retaliatorPreMoraleUnit)
      && (retaliatorPreMoraleUnit.baseMorale
        + retaliatorPreMoraleUnit.currentMoraleModifier
        + computeEffectiveMoraleModifier(retaliatorPreMoraleUnit, moraleUnits, alliances, formationsMap[retaliatorPreMoraleUnit.currentFormation] ?? null) <= 0);

    let effectiveOutcome: CombatOutcome = suppressRetaliation(outcome, retaliatorKilled, retaliatorRouted, reachSymmetric);

    // A CLIMBING defender cannot retaliate (both hands on the ladder/rope).
    if (target.climbTo) {
      effectiveOutcome = suppressRetaliation(outcome, retaliatorKilled, retaliatorRouted, reachSymmetric, true);
    }

    // Soft 5-cap: a retaliator that already made 5 attacks+retaliations this
    // turn simply forfeits its retaliation (no pause - one retaliation isn't
    // worth stopping the game for).
    if (effectiveOutcome.retaliationAttacks.length > 0) {
      const retaliator = outcome.strikerFirst === 'attacker' ? target : attacker;
      if ((retaliator.attacksUsed ?? 0) >= unitAttackCap()) {
        effectiveOutcome = suppressRetaliation(outcome, retaliatorKilled, retaliatorRouted, reachSymmetric, true);
      }
    }

    // Final damage both ways
    const damageToDefender = effectiveOutcome.strikerFirst === 'attacker' ? effectiveOutcome.firstStrikeDamage : effectiveOutcome.retaliationDamage;
    const damageToAttacker = effectiveOutcome.strikerFirst === 'defender' ? effectiveOutcome.firstStrikeDamage : effectiveOutcome.retaliationDamage;
    // The front-attached hero fights with its host: its share of the blow the
    // attacker side delivered (first strike or retaliation) is a separate DAMAGE
    // sub-step, so Scenario Statistics credits the hero's own row. Only the
    // attacker side ever has a hero source (the defender's hero only absorbs).
    const attackerHeroUnitDamage = effectiveOutcome.strikerFirst === 'attacker'
      ? effectiveOutcome.firstStrikeAttackerHeroUnitDamage
      : effectiveOutcome.retaliationAttackerHeroUnitDamage;

    // Apply damage to defender (target)
    const newDefenderHp = Math.max(0, target.currentUnitHp - damageToDefender);
    const newDefenderTroops = Math.ceil(newDefenderHp / target.troopHp);
    const defenderTroopsKilled = target.currentTroopCount - newDefenderTroops;
    const defenderKilled = newDefenderHp <= 0;

    if (damageToDefender > 0) {
      const shares = attackerHeroUnit && attackerHeroUnitDamage > 0
        ? [
            { unitId: attacker.id, hp: damageToDefender - attackerHeroUnitDamage },
            { unitId: attackerHeroUnit.id, hp: attackerHeroUnitDamage },
          ].filter(share => share.hp > 0)
        : [{ unitId: attacker.id, hp: damageToDefender }];
      const stages = stageDamage(target.currentUnitHp, target.troopHp, shares.map(share => share.hp), target.currentTroopCount);
      stages.forEach((stage, index) => {
        subSteps.push({
          type: 'DAMAGE',
          description: `${target.unitName} took ${shares[index].hp} damage`,
          unitId: target.id,
          changes: [
            { field: 'currentUnitHp', from: stage.from, to: stage.to },
            { field: 'currentTroopCount', from: stage.troopsFrom, to: stage.troopsTo },
          ],
          payload: { killerUnitId: shares[index].unitId, victimLevel: target.level },
        });
      });
    }

    // Apply damage to attacker
    const newAttackerHp = Math.max(0, attacker.currentUnitHp - damageToAttacker);
    const newAttackerTroops = Math.ceil(newAttackerHp / attacker.troopHp);
    const attackerTroopsKilled = attacker.currentTroopCount - newAttackerTroops;
    if (damageToAttacker > 0) {
      subSteps.push({
        type: 'DAMAGE',
        description: `${attacker.unitName} took ${damageToAttacker} damage`,
        unitId: attacker.id,
        changes: [
          { field: 'currentUnitHp', from: attacker.currentUnitHp, to: newAttackerHp },
          { field: 'currentTroopCount', from: attacker.currentTroopCount, to: newAttackerTroops },
        ],
        payload: { killerUnitId: target.id, victimLevel: attacker.level },
      });
    }

    // Morale check for the defender after taking damage (from the attacker's first
    // strike or the attacker's retaliation) - an attack that breaks morale routs.
    const defModUnit = { ...target, currentUnitHp: newDefenderHp };
    const defFormation = formationsMap[target.currentFormation] ?? null;
    const defEffectiveMod = defModUnit.currentMoraleModifier + computeEffectiveMoraleModifier(defModUnit, moraleUnits, alliances, defFormation);
    const defenderRouted = !defenderKilled && shouldRout(defModUnit, moraleUnits, alliances, defFormation);

    // Build description - unit volley and (when attached front) the hero's own
    // share are reported separately so the hero's AC/HP tanking is visible.
    const firstStriker = outcome.strikerFirst === 'attacker' ? attacker : target;
    const firstStrikeHeroHostId = outcome.strikerFirst === 'attacker' ? target.id : attacker.id;
    const firstStrikeHeroUnit = units.find(u => u.attachedToUnitId === firstStrikeHeroHostId && !u.isDeleted);
    const firstStrikeHeroAttacks = outcome.firstStrikeHeroAttacks;
    const firstStrikeHeroHits = firstStrikeHeroAttacks.filter(a => a.isHit).length;
    const firstStrikeHeroCrits = firstStrikeHeroAttacks.filter(a => a.isCrit).length;
    // The attacking hero's own volley lands with the attacker's blow - which is
    // the first strike only when the attacker strikes first (else it's the
    // retaliation, handled below).
    const firstStrikeJoiner = outcome.firstStrikeAttackerHeroAttacks;
    const firstStrikeJoinerHits = firstStrikeJoiner.filter(a => a.isHit).length;
    const firstStrikeJoinerCrits = firstStrikeJoiner.filter(a => a.isCrit).length;
    const firstStrikeJoinerDamage = outcome.firstStrikeAttackerHeroUnitDamage + outcome.firstStrikeAttackerHeroHeroDamage;
    const firstStrikeHostDamage = outcome.firstStrikeDamage - outcome.firstStrikeAttackerHeroUnitDamage;
    const firstStrikerHits = outcome.firstStrikeAttacks.filter(a => a.isHit).length;
    const firstStrikeCrits = outcome.firstStrikeAttacks.filter(a => a.isCrit).length;
    const firstStrikeUnitCount = outcome.firstStrikeAttacks.length - firstStrikeHeroAttacks.length - firstStrikeJoiner.length;
    const firstStrikeUnitHits = firstStrikerHits - firstStrikeHeroHits - firstStrikeJoinerHits;
    const firstStrikeUnitCrits = firstStrikeCrits - firstStrikeHeroCrits - firstStrikeJoinerCrits;
    const weaponTags: string[] = [];
    if (weapon.freeAction) weaponTags.push('FREE');
    if (weapon.noRetaliation) weaponTags.push('NO RETALIATION');
    if (isChargingAttack) weaponTags.push('CHARGE');
    if (usedFists) weaponTags.push('FISTS - NO MELEE WEAPON');
    const heroTag = attackerHeroUnit ? ` (+ ${attackerHeroUnit.unitName})` : '';
    // Roll-mode causes (advantage/disadvantage effect, long range, or a cancel).
    const firstStrikeRollNote = outcome.firstStrikeRoll.note;
    const retaliationRollNote = outcome.retaliationRoll.note;
    const heroRollNote = outcome.attackerHeroRoll?.note ?? '';
    let desc = `${attacker.unitName}${heroTag} attacks ${target.unitName} with ${weapon.name}${weaponTags.length > 0 ? ` (${weaponTags.join(', ')})` : ''}`;
    let msgDesc = desc;
    // Verbose: mirror the engine's effective (direction-aware) AC and the exact
    // strike-side bonus/dice, then append the dice detail. The verbose text goes
    // ONLY to the chat message (options.message), never to the command log.
    const defenderAcDir = attackDirection(attacker.hex, target.hex, target.facing);
    const attackerAcDir = attackDirection(target.hex, attacker.hex, attacker.facing);
    // Wall cover is a per-attack modifier (not a unit stat): the display shows the
    // same cover-adjusted AC the roll uses, per strike direction (cover is maxed
    // with formation/zone cover inside effectiveAc).
    const targetCover = Math.max(wallCoverAgainst(walls, attacker.hex, target.hex, isRanged), deckCover);
    const targetAcCovered = combatWeapon.warMachine
      ? acVsWarMachine(effTarget, isRanged, targetCover)
      : effectiveAc(effTarget, formationsMap[effTarget.currentFormation] ?? null, defenderAcDir, isRanged, targetCover, defAura.ac);
    const attackerAcCovered = combatDefWeapon?.warMachine
      ? acVsWarMachine(effAttacker, isRanged, wallCoverAgainst(walls, target.hex, attacker.hex, isRanged))
      : effectiveAc(effAttacker, formationsMap[effAttacker.currentFormation] ?? null, attackerAcDir, isRanged, wallCoverAgainst(walls, target.hex, attacker.hex, isRanged), atkAura.ac);
    // A formation gives no AC from the rear - call it out instead of a bare number.
    const defenderForm = formationsMap[target.currentFormation];
    const defenderFormAc = (isRanged ? defenderForm?.range_ac_modifier : defenderForm?.melee_ac_modifier) ?? 0;
    if (defenderAcDir === 'rear' && defenderFormAc !== 0) {
      desc += ' [rear - no formation bonus]';
      msgDesc += ' [rear - no formation bonus]';
    }
    const firstStrikeCountNote = outcome.firstStrikeCountNote ? ` [${outcome.firstStrikeCountNote}]` : '';
    const troopsKilledFirst = outcome.strikerFirst === 'attacker' ? defenderTroopsKilled : attackerTroopsKilled;
    const joinerActive = firstStrikeJoiner.length > 0 && !!attackerHeroUnit && !!attackerHeroWeapon;

    const unitFirstStrikeAttacks = outcome.firstStrikeAttacks.slice(0, firstStrikeUnitCount);
    const unitStrikeDice = formatStrikeDetail(
      unitFirstStrikeAttacks,
      outcome.strikerFirst === 'attacker'
        ? weapon.attackBonus + formationAtkMod
        : (defWeapon?.attackBonus ?? 0) + formationAtkMod,
      outcome.strikerFirst === 'attacker' ? targetAcCovered : attackerAcCovered,
      outcome.strikerFirst === 'attacker' ? weapon.damageDice : (defWeapon?.damageDice ?? '1d2'),
      outcome.strikerFirst === 'attacker' && isChargingAttack,
      firstStrikeHostDamage,
      outcome.firstStrikeRoll.verboseTag,
    );
    const joinerDice = joinerActive
        ? formatStrikeDetail(firstStrikeJoiner, attackerHeroWeapon!.attackBonus + formationAtkMod, targetAcCovered, attackerHeroWeapon!.damageDice, isChargingAttack, firstStrikeJoinerDamage, outcome.attackerHeroRoll?.verboseTag)
      : '';
    // One clause per line. `desc` is the plain log/summary; `msgDesc` is the full
    // verbose text - always recorded, only DISPLAYED when verbose messages is on.
    desc += `\n${firstStriker.unitName} strikes first`;
    msgDesc += `\n${firstStriker.unitName} strikes first`;
    if (joinerActive) {
      desc += `\n${attackerHeroUnit!.unitName}: ${firstStrikeJoiner.length} attacks${heroRollNote}, ${firstStrikeJoinerHits} hits${firstStrikeJoinerCrits > 0 ? `, ${firstStrikeJoinerCrits} critical` : ''}, ${firstStrikeJoinerDamage} damage`;
      msgDesc += `\n${attackerHeroUnit!.unitName}: ${firstStrikeJoiner.length} attacks${heroRollNote}${joinerDice}`;
    }
    desc += `\n${firstStriker.unitName}: ${firstStrikeUnitCount} attacks${firstStrikeCountNote}${firstStrikeRollNote}, ${firstStrikeUnitHits} hits${firstStrikeUnitCrits > 0 ? `, ${firstStrikeUnitCrits} critical` : ''}, ${firstStrikeHostDamage} damage (${troopsKilledFirst} troops)`;
    msgDesc += `\n${firstStriker.unitName}: ${firstStrikeUnitCount} attacks${firstStrikeCountNote}${firstStrikeRollNote}${unitStrikeDice} (${troopsKilledFirst} troops)`;

    // Hero's own share of the first strike (front-attached hero absorbs its volley)
    if (firstStrikeHeroUnit && firstStrikeHeroAttacks.length > 0) {
      const heroDamage = outcome.firstStrikeHeroDamage;
      const heroDice = formatStrikeDetail(
        firstStrikeHeroAttacks,
        outcome.strikerFirst === 'attacker'
          ? weapon.attackBonus + formationAtkMod
          : (defWeapon?.attackBonus ?? 0) + formationAtkMod,
        firstStrikeHeroUnit.currentAc + effectAcBonus(firstStrikeHeroUnit, isRanged),
        outcome.strikerFirst === 'attacker' ? weapon.damageDice : (defWeapon?.damageDice ?? '1d2'),
        outcome.strikerFirst === 'attacker' && isChargingAttack,
        heroDamage,
        outcome.firstStrikeRoll.verboseTag,
      );
      let strikeKilledSuffix = '';
      if (heroDamage > 0) {
        // Damage to an attached hero carries the killer payload too (it used to
        // be missing, so the attacker got no kill credit for it). When the
        // attacker's own hero struck this hero, split the share.
        const heroShare = outcome.strikerFirst === 'attacker'
          ? outcome.firstStrikeAttackerHeroHeroDamage
          : 0;
        const shares = attackerHeroUnit && heroShare > 0
          ? [
              { unitId: firstStriker.id, hp: heroDamage - heroShare },
              { unitId: attackerHeroUnit.id, hp: heroShare },
            ].filter(share => share.hp > 0)
          : [{ unitId: firstStriker.id, hp: heroDamage }];
        const stages = stageDamage(
          firstStrikeHeroUnit.currentUnitHp,
          firstStrikeHeroUnit.troopHp,
          shares.map(share => share.hp),
          firstStrikeHeroUnit.currentTroopCount,
        );
        const heroTroopsKilled = firstStrikeHeroUnit.currentTroopCount - stages[stages.length - 1].troopsTo;
        strikeKilledSuffix = ` (${heroTroopsKilled} troops)`;
        stages.forEach((stage, index) => {
          subSteps.push({
            type: 'DAMAGE',
            description: `${firstStrikeHeroUnit.unitName} took ${shares[index].hp} damage (attached hero)`,
            unitId: firstStrikeHeroUnit.id,
            changes: [
              { field: 'currentUnitHp', from: stage.from, to: stage.to },
              { field: 'currentTroopCount', from: stage.troopsFrom, to: stage.troopsTo },
            ],
            payload: { killerUnitId: shares[index].unitId, victimLevel: firstStrikeHeroUnit.level },
          });
        });
      }
      desc += `\n${firstStrikeHeroUnit.unitName} took ${firstStrikeHeroAttacks.length} attacks, ${firstStrikeHeroHits} hits${firstStrikeHeroCrits > 0 ? `, ${firstStrikeHeroCrits} critical` : ''}, ${heroDamage} damage${strikeKilledSuffix}`;
      msgDesc += `\n${firstStrikeHeroUnit.unitName} took ${firstStrikeHeroAttacks.length} attacks${heroDice}${strikeKilledSuffix}`;
    }

    // Retaliation - reported whenever the actual retaliator attacked, even if every
    // swing missed (0 damage), so an all-miss counterattack isn't invisible.
    const retaliator = effectiveOutcome.strikerFirst === 'attacker' ? target : attacker;
    if (effectiveOutcome.retaliationAttacks.length > 0) {
      // Retaliation counts toward the retaliator's own 5-attack cap.
      subSteps.push({
        type: 'ATTACK',
        description: `${retaliator.unitName} retaliated - cap count`,
        unitId: retaliator.id,
        changes: [
          { field: 'attacksUsed', from: retaliator.attacksUsed ?? 0, to: (retaliator.attacksUsed ?? 0) + 1 },
        ],
      });
      const retaliationHeroAttacks = effectiveOutcome.retaliationHeroAttacks;
      const retaliationHeroHits = retaliationHeroAttacks.filter(a => a.isHit).length;
      const retaliationHeroCrits = retaliationHeroAttacks.filter(a => a.isCrit).length;
      // The attacking hero's blow lands as the retaliation when the defender
      // struck first (attacker-side only - a defending hero never joins).
      const retJoiner = effectiveOutcome.retaliationAttackerHeroAttacks;
      const retJoinerHits = retJoiner.filter(a => a.isHit).length;
      const retJoinerCrits = retJoiner.filter(a => a.isCrit).length;
      const retJoinerDamage = effectiveOutcome.retaliationAttackerHeroUnitDamage + effectiveOutcome.retaliationAttackerHeroHeroDamage;
      const retaliationHostDamage = effectiveOutcome.retaliationDamage - effectiveOutcome.retaliationAttackerHeroUnitDamage;
      const retaliatorHits = effectiveOutcome.retaliationAttacks.filter(a => a.isHit).length;
      const retaliationCrits = effectiveOutcome.retaliationAttacks.filter(a => a.isCrit).length;
      const retaliationUnitCount = effectiveOutcome.retaliationAttacks.length - retaliationHeroAttacks.length - retJoiner.length;
      const retaliationUnitHits = retaliatorHits - retaliationHeroHits - retJoinerHits;
      const retaliationUnitCrits = retaliationCrits - retaliationHeroCrits - retJoinerCrits;
      // The retaliator is the defender when the attacker struck first (defWeapon),
      // or the attacker when the defender struck first (weapon, charge applies).
      const retIsAttacker = effectiveOutcome.strikerFirst === 'defender';
      const retJoinerActive = retJoiner.length > 0 && !!attackerHeroUnit && !!attackerHeroWeapon;
      const retaliationCountNote = effectiveOutcome.retaliationCountNote ? ` [${effectiveOutcome.retaliationCountNote}]` : '';
      const troopsKilledRet = effectiveOutcome.strikerFirst === 'attacker' ? attackerTroopsKilled : defenderTroopsKilled;
      const retaliationDice = formatStrikeDetail(
        effectiveOutcome.retaliationAttacks.slice(0, retaliationUnitCount),
        retIsAttacker
          ? weapon.attackBonus + formationAtkMod
          : (defWeapon?.attackBonus ?? 0) + formationAtkMod,
        retIsAttacker ? targetAcCovered : attackerAcCovered,
        retIsAttacker ? weapon.damageDice : (defWeapon?.damageDice ?? '1d2'),
        retIsAttacker && isChargingAttack,
        retaliationHostDamage,
        effectiveOutcome.retaliationRoll.verboseTag,
      );
      const retJoinerDice = retJoinerActive
        ? formatStrikeDetail(retJoiner, attackerHeroWeapon!.attackBonus + formationAtkMod, retIsAttacker ? targetAcCovered : attackerAcCovered, attackerHeroWeapon!.damageDice, isChargingAttack, retJoinerDamage, effectiveOutcome.attackerHeroRoll?.verboseTag)
        : '';
      // The hero on the receiving side of the retaliation (front-attached). Its
      // "took" line is placed AFTER the retaliator's own volley lines (matching the
      // first-strike block: action -> volley -> the hero that took it).
      const retaliationHeroHostId = effectiveOutcome.strikerFirst === 'attacker' ? attacker.id : target.id;
      const retaliationHeroUnit = units.find(u => u.attachedToUnitId === retaliationHeroHostId && !u.isDeleted);
      let heroTookLine = '';
      let heroTookVerbose = '';
      if (retaliationHeroUnit && retaliationHeroAttacks.length > 0) {
        const heroDamage = effectiveOutcome.retaliationHeroDamage;
        let retKilledSuffix = '';
        if (heroDamage > 0) {
          // Same split as the first strike. Only the attacker side has a hero
          // source, so the split applies when the ATTACKER's blow was the
          // retaliation (defender struck first).
          const heroShare = effectiveOutcome.strikerFirst === 'defender'
            ? effectiveOutcome.retaliationAttackerHeroHeroDamage
            : 0;
          const shares = attackerHeroUnit && heroShare > 0
            ? [
                { unitId: retaliator.id, hp: heroDamage - heroShare },
                { unitId: attackerHeroUnit.id, hp: heroShare },
              ].filter(share => share.hp > 0)
            : [{ unitId: retaliator.id, hp: heroDamage }];
          const stages = stageDamage(
            retaliationHeroUnit.currentUnitHp,
            retaliationHeroUnit.troopHp,
            shares.map(share => share.hp),
            retaliationHeroUnit.currentTroopCount,
          );
          const heroTroopsKilled = retaliationHeroUnit.currentTroopCount - stages[stages.length - 1].troopsTo;
          retKilledSuffix = ` (${heroTroopsKilled} troops)`;
          stages.forEach((stage, index) => {
            subSteps.push({
              type: 'DAMAGE',
              description: `${retaliationHeroUnit.unitName} took ${shares[index].hp} retaliation damage (attached hero)`,
              unitId: retaliationHeroUnit.id,
              changes: [
                { field: 'currentUnitHp', from: stage.from, to: stage.to },
                { field: 'currentTroopCount', from: stage.troopsFrom, to: stage.troopsTo },
              ],
              payload: { killerUnitId: shares[index].unitId, victimLevel: retaliationHeroUnit.level },
            });
          });
        }
        heroTookLine = `${retaliationHeroUnit.unitName} took ${retaliationHeroAttacks.length} attacks, ${retaliationHeroHits} hits${retaliationHeroCrits > 0 ? `, ${retaliationHeroCrits} critical` : ''}, ${heroDamage} damage${retKilledSuffix}`;
        heroTookVerbose = `${retaliationHeroUnit.unitName} took ${retaliationHeroAttacks.length} attacks${formatStrikeDetail(
          retaliationHeroAttacks,
          retIsAttacker
            ? weapon.attackBonus + formationAtkMod
            : (defWeapon?.attackBonus ?? 0) + formationAtkMod,
          retaliationHeroUnit.currentAc + effectAcBonus(retaliationHeroUnit, isRanged),
          retIsAttacker ? weapon.damageDice : (defWeapon?.damageDice ?? '1d2'),
          retIsAttacker && isChargingAttack,
          heroDamage,
          effectiveOutcome.retaliationRoll.verboseTag,
        )}${retKilledSuffix}`;
      }
      // One clause per line, mirroring the first strike: retaliates -> the volley
      // (retaliator's hero joiner, then host) -> the hero that TOOK it last.
      desc += `\n${retaliator.unitName} retaliates`;
      if (retJoinerActive) {
        desc += `\n${attackerHeroUnit!.unitName}: ${retJoiner.length} attacks${heroRollNote}, ${retJoinerHits} hits${retJoinerCrits > 0 ? `, ${retJoinerCrits} critical` : ''}, ${retJoinerDamage} damage`;
      }
      desc += `\n${retaliator.unitName}: ${retaliationUnitCount} attacks${retaliationCountNote}${retaliationRollNote}, ${retaliationUnitHits} hits${retaliationUnitCrits > 0 ? `, ${retaliationUnitCrits} critical` : ''}, ${retaliationHostDamage} damage (${troopsKilledRet} troops)`;
      if (heroTookLine) desc += `\n${heroTookLine}`;
      msgDesc += `\n${retaliator.unitName} retaliates`;
      if (retJoinerActive) msgDesc += `\n${attackerHeroUnit!.unitName}: ${retJoiner.length} attacks${heroRollNote}${retJoinerDice}`;
      msgDesc += `\n${retaliator.unitName}: ${retaliationUnitCount} attacks${retaliationCountNote}${retaliationRollNote}${retaliationDice} (${troopsKilledRet} troops)`;
      if (heroTookVerbose) msgDesc += `\n${heroTookVerbose}`;
    } else if (isUnitRouted(target)) {
      desc += `\n${target.unitName} is routed - no retaliation`;
      msgDesc += `\n${target.unitName} is routed - no retaliation`;
    } else if (!isRanged && !weapon.noRetaliation && !reachSymmetric && (retaliatorKilled || retaliatorRouted)) {
      desc += `\n${retaliator.unitName} ${retaliatorKilled ? 'killed' : 'routed'} by the first strike - no retaliation`;
      msgDesc += `\n${retaliator.unitName} ${retaliatorKilled ? 'killed' : 'routed'} by the first strike - no retaliation`;
    } else if (isRear) {
      desc += `\n${target.unitName} caught from behind - no retaliation`;
      msgDesc += `\n${target.unitName} caught from behind - no retaliation`;
    }

    // Morale check for the attacker after taking damage (from the defender's first strike
    // or from retaliation) - an attack that breaks morale routs regardless of who dealt the blow.
    const attackerKilled = newAttackerHp <= 0;
    let attackerRouted = false;
    let attMoraleBreak = 0;
    if (damageToAttacker > 0) {
      const attModUnit = { ...attacker, currentUnitHp: newAttackerHp };
      attMoraleBreak = attModUnit.baseMorale + attModUnit.currentMoraleModifier + computeEffectiveMoraleModifier(attModUnit, moraleUnits, alliances, formationsMap[attacker.currentFormation] ?? null);
      attackerRouted = !attackerKilled && shouldRout(attModUnit, moraleUnits, alliances, formationsMap[attacker.currentFormation] ?? null);
    }

    // Verbose-only diagnostic: the morale value actually used for the check. The
    // tooltip recomputes live, and later moves can change it, so comparing the
    // two is misleading - state the check-time value explicitly.
    if (!target.ignoreMoraleChecks) {
      msgDesc += `\n${target.unitName} morale ${defModUnit.baseMorale + defEffectiveMod}${defenderRouted ? ' (routed)' : ''}`;
    }
    if (damageToAttacker > 0 && !attacker.ignoreMoraleChecks) {
      msgDesc += `\n${attacker.unitName} morale ${attMoraleBreak}${attackerRouted ? ' (routed)' : ''}`;
    }

    // The full verbose text is always recorded on the message; `chained` preserves
    // cause-chain undo/replay grouping.
    const execOpts = { ...(options?.chained ? { chained: true } : {}), verboseMessage: msgDesc };
    await execute('ATTACK', subSteps, desc, execOpts);
    // Let the caller (parting shots) track the target's post-strike HP so a later
    // attacker in the same chain does not compute damage from a stale snapshot.
    options?.onExecuted?.(subSteps);

    // Only the attacked unit can rout - no morale cascade to nearby units.
    // `deferRouting` (opportunity attacks): the whole volley resolves first and the
    // caller issues a single ROUT afterwards, so an early break can't skip the
    // remaining attackers.
    if (!options?.deferRouting) {
      if (defenderRouted || defenderKilled) {
        await routeUnit(execute, target, defenderKilled ? 'slain in combat' : `morale ${defModUnit.baseMorale + defEffectiveMod} after combat`, defenderKilled, attacker.id, structureSurfaceAt(target.hex, structures, structureTemplates), units, options?.attackFrom);
      }

      if (attackerRouted || attackerKilled) {
        await routeUnit(execute, attacker, attackerKilled ? 'slain in combat' : `morale ${attMoraleBreak} after combat`, attackerKilled, target.id, structureSurfaceAt(attacker.hex, structures, structureTemplates), units);
      }
    }

    // After the exchange, units that drew a melee weapon and are no longer in a
    // hostile kill zone return to their primary ranged weapon.
    await maybeAutoReturnToRanged(attacker);
    await maybeAutoReturnToRanged(target);

    // Post-combat outcome so callers (charge-over eligibility) can react to the
    // attacker surviving and/or the target breaking.
    return { attackerRouted, attackerKilled, defenderRouted, defenderKilled };
  }, [units, alliances, formationsMap, sizeCategories, execute, addMessage, addError, maybeAutoReturnToRanged]);

  /**
   * Zone-of-control pursuit (setting `zoc_pursuit_enabled`).
   *
   * A unit that LEAVES a hostile kill zone is punished: the formed non-hero mover
   * drops to Scattered, then ONE pursuer chases (candidates ordered attacker ->
   * most MaxMP -> most avail MP -> random, each rolling `d10 <= AGR` until one
   * passes; a hero's Commanding Presence holds a unit unless permitted). The
   * pursuer takes a free 1-hex step into the contact hex and makes a free melee
   * attack resolved AT the contact hex, regardless of where the leaver fled.
   *
   * `cornered` (a unit that just routed and cannot move): EVERY eligible ZoC unit
   * strikes in place instead. `throughUnitId` (rout-through): the pursuer attacks
   * the friendly that let the rout pass instead of the router.
   */
  const performPursuits = useCallback(async (
    mover: Unit,
    originHex: Hex,
    destHex: Hex,
    opts?: { attacker?: Unit | null; cornered?: boolean; throughUnitId?: string | null; deferRouting?: boolean },
  ) => {
    if (!isZocPursuitEnabled()) return;
    let live = units.find(u => u.id === mover.id) ?? mover;
    if (live.hidden) return; // hidden units are concealed - no scatter/pursue reaction
    if (isAirborne(live.elevation, structureSurfaceAt(live.hex, structures, structureTemplates))) return; // flyers are never pursued
    // No pursuit off a RAISED surface (a garrison on a wall/worktop): the vacated
    // hex's entry cost is > 1.
    if (structureSurfaceAt(originHex, structures, structureTemplates) > 0) return;

    if (opts?.cornered) {
      // No legal retreat: every eligible ZoC unit strikes the standing router.
      const zoc = units.filter(e =>
        e.id !== live.id && !e.isDeleted &&
        isHostile(e.team, live.team, alliances) &&
        !(e.pursuitUsed ?? false) &&
        canMeleeAttack(e) &&
        imposesZocOn(e, live.hex, formationsMap, live.elevation ?? 0, structureSurfaceAt(e.hex, structures, structureTemplates)),
      );
      if (zoc.length === 0) return;
      let killed = false;
      for (const enemy of zoc) {
        if ((live.currentUnitHp ?? 0) <= 0) break;
        const outcome = await performAttack(enemy, { ...live, hex: { ...originHex } }, false, {
          pursuit: true,
          opportunityAttack: true,
          chained: true,
          deferRouting: true,
          onExecuted: (steps) => {
            for (const s of steps) {
              if (s.unitId !== live.id) continue;
              for (const c of s.changes) {
                if (c.field === 'currentUnitHp') live = { ...live, currentUnitHp: c.to as number };
                else if (c.field === 'currentTroopCount') live = { ...live, currentTroopCount: c.to as number };
              }
            }
          },
        });
        if (outcome?.defenderKilled) { killed = true; break; }
      }
      if (killed) await routeUnit(execute, mover, 'slain by the pursuers', true);
      return;
    }

    // Nothing to do unless a hostile kill zone was actually LEFT. This gates the
    // WHOLE reaction (scatter included): entering a ZoC, or moving in open ground,
    // must NOT scatter the mover - only disengaging does.
    const leftZoc = hostilesLeftZoc(live, originHex, destHex, units, alliances, formationsMap, structures, structureTemplates);
    if (leftZoc.length === 0) return;

    // A formed non-hero mover breaks formation to disengage.
    if (pursuitScatters(live)) {
      await execute('FORMATION', [{
        type: 'FORMATION',
        description: `${live.unitName} scatters on disengaging`,
        unitId: live.id,
        changes: [{ field: 'currentFormation', from: live.currentFormation, to: 'Scattered' }],
      }], `${live.unitName} breaks formation to disengage - Scattered!`, { chained: true });
    }

    const candidates = pursuitCandidates(live, originHex, destHex, units, alliances, formationsMap, structures, structureTemplates);
    const sel = selectPursuer(candidates, opts?.attacker ?? null, units, alliances, formationsMap);
    if (!sel.pursuer) {
      for (const f of sel.failedAgr) {
        addMessage(`${f.unit.unitName} AGR failed (${f.roll} > ${f.aggr}) - does not pursue`);
      }
      if (sel.suppressed.length > 0) {
        const heroes = Array.from(new Set(sel.suppressed.map(s => s.hero.unitName))).join(', ');
        addMessage(`No pursue on ${live.unitName} - held in line by ${heroes}'s Commanding Presence.`);
      }
      return;
    }
    const pursuer = units.find(u => u.id === sel.pursuer!.id) ?? sel.pursuer;
    if (sel.pursuerRoll) {
      addMessage(`${pursuer.unitName} passes AGR (${sel.pursuerRoll.roll} <= ${sel.pursuerRoll.aggr}) and pursues ${live.unitName}`);
    }

    // Free 1-hex step into the contact hex (only if it is empty), then a free
    // melee attack resolved AT the contact hex.
    const contactKey = `${originHex.q},${originHex.r}`;
    if (!computeOccupiedHexes(units, pursuer.id).has(contactKey)) {
      const subSteps: SubStep[] = [{
        type: 'MOVE',
        description: `${pursuer.unitName} pursues into the vacated hex`,
        unitId: pursuer.id,
        changes: [{ field: 'hex', from: pursuer.hex, to: { ...originHex } }],
      }];
      const hero = findAttachedHero(pursuer, units);
      if (hero) subSteps.push(heroRideMoveStep(hero, originHex, `${hero.unitName} pursues with ${pursuer.unitName}`));
      await execute('MOVE', subSteps, `${pursuer.unitName} pursues!`, { chained: true });
    }
    const through = opts?.throughUnitId ? (units.find(u => u.id === opts.throughUnitId) ?? null) : null;
    const target = through ?? { ...live, hex: { ...originHex } };
    await performAttack({ ...pursuer, hex: { ...originHex } }, target, false, {
      pursuit: true,
      opportunityAttack: true,
      chained: true,
      ...(opts?.deferRouting ? { deferRouting: true } : {}),
    });
  }, [units, alliances, formationsMap, performAttack, execute, addMessage]);

  // A healing weapon (isHealing) recovers the target's HP instead of damaging it -
  // same dice mechanic as damage, capped at maxUnitHp. No combat sequence, AGR,
  // retaliation, morale, or LoS requirement (healing never misses). The alliance
  // gate in handleAttackRequest restricts this to same-alliance targets only.
  // Heals with the unit's FULL rank volley (same attack count as combat: rank
  // capacity x weapon attacks), so a full-rank healer heals like a full-rank
  // attacker strikes.
  const performHeal = useCallback(async (healer: Unit, target: Unit, weapon: Weapon) => {
    const rowCap = getRowCapacity(sizeCategories, healer.sizeCategory);
    const capMult = getFormationMultiplier(formationsMap, healer.currentFormation, 'attack_capacity_multiplier');
    const visualDpr = getVisualDotsPerRow(formationsMap, rowCap, healer.currentFormation);
    const count = computeAttackCount(healer, rowCap, capMult, visualDpr, false, weapon.numberOfAttacks, weapon.warMachine ?? false);
    let heal = 0;
    const faces: number[] = [];
    for (let i = 0; i < count; i++) {
      const d = rollDamageDetailed(weapon.damageDice, Math.random);
      heal += d.total;
      faces.push(...d.faces);
    }
    const newHp = Math.min(target.maxUnitHp, target.currentUnitHp + heal);
    const newTroops = Math.min(target.maxTroopCount, Math.ceil(newHp / target.troopHp));
    const subSteps: SubStep[] = [];
    if (!weapon.freeAction) {
      subSteps.push({
        type: 'ATTACK',
        description: `${healer.unitName} spent an action healing ${target.unitName}`,
        unitId: healer.id,
        changes: [{ field: 'actionsAvailable', from: healer.actionsAvailable, to: healer.actionsAvailable - 1 }],
      });
    }
    if (heal > 0) {
      subSteps.push({
        type: 'HEAL',
        description: `${healer.unitName} heals ${target.unitName} for ${heal} HP`,
        unitId: target.id,
        changes: [
          { field: 'currentUnitHp', from: target.currentUnitHp, to: newHp },
          { field: 'currentTroopCount', from: target.currentTroopCount, to: newTroops },
        ],
      });
    }
    const desc = `${healer.unitName} heals ${target.unitName} for ${heal} HP with ${weapon.name}${count > 1 ? ` (${count} attacks)` : ''}`;
    const msg = faces.length > 0 ? `${desc} {${weapon.damageDice}: ${[...faces].sort((a, b) => a - b).join(',')}}` : desc;
    await execute('HEAL', subSteps, desc, msg !== desc ? { verboseMessage: msg } : undefined);
  }, [execute, sizeCategories, formationsMap]);

  const performChargeEnd = useCallback(async (attacker: Unit, dropOrg: boolean) => {
    const changes: UnitChange[] = [
      { field: 'isCharging', from: true, to: false },
      { field: 'chargeDistance', from: attacker.chargeDistance, to: 0 },
    ];
    const airborne = isAirborne(attacker.elevation, structureSurfaceAt(attacker.hex, structures, structureTemplates));
    // A voluntary cancel before any charge movement refunds the declaration:
    // restore the spent action and remove the converted pool. After moving (or
    // on an attack/forfeit end with dropOrg) the action stays spent.
    const refund = dropOrg
      ? null
      : chargeCancelRefund(attacker, {
          airborne,
          rawPool: airborne ? flyMax(attacker) : unitMaxMP(attacker),
        });
    if (refund) {
      changes.push(
        { field: 'actionsAvailable', from: attacker.actionsAvailable, to: refund.actionsAvailable },
        { field: refund.poolField, from: refund.poolFrom, to: refund.poolTo },
      );
    }
    let dropText = '';
    if (dropOrg) {
      const lower = nextLowerFormation(attacker.currentFormation);
      if (lower) {
        changes.push({ field: 'currentFormation', from: attacker.currentFormation, to: lower });
        dropText = ` - dropped to ${lower}`;
      }
    }
    const endText = refund
      ? `${attacker.unitName} cancelled its ${airborne ? 'swoop' : 'charge'} (action refunded)`
      : `${attacker.unitName} ended its charge${dropText}`;
    await execute('CHARGE_END', [{
      type: 'CHARGE_END',
      description: endText,
      unitId: attacker.id,
      changes,
    }], endText, { chained: true });
  }, [execute, structures, structureTemplates, unitMaxMP]);
  performChargeEndRef.current = performChargeEnd;

  /** After a charge attack: offer the ride-over (2 MP, own undo), else end the charge. */
  const finishChargeAfterAttack = useCallback(async (attacker: Unit, target: Unit, result?: { attackerRouted: boolean; attackerKilled: boolean; defenderRouted: boolean; defenderKilled: boolean }) => {
    if (!result) return;
    if (isChargeOverEligible(attacker, target, result, computeOccupiedHexes(units), formationsMap, unitMaxMP(attacker))) {
      const attachedHero = units.find(u => u.attachedToUnitId === attacker.id && !u.isDeleted);
      setPendingChargeThrough({
        attacker,
        target,
        landHex: computeChargeOverLandingHex(attacker.hex, target.hex),
        attachedHero,
      });
      return;
    }
    await performChargeEnd(attacker, true);
  }, [units, formationsMap, performChargeEnd]);

  /**
   * Resolve the swoop drop for `attacker` onto `target`, or null when it does not
   * apply (see `@/packages/combat` `buildSwoopDropPlan`).
   */
  const buildSwoopDropPlan = useCallback((attacker: Unit, target: Unit): SwoopDropPlan | null => {
    if (gridRadius != null && (!isHexOnGrid(attacker.hex, gridRadius) || !isHexOnGrid(target.hex, gridRadius))) return null;
    return buildSwoopPlan(attacker, target, {
      units,
      alliances,
      formations: formationsMap,
      structures,
      structureTemplates,
      archerReactionEnabled,
    });
  },
  [units, alliances, formationsMap, structures, structureTemplates, archerReactionEnabled, gridRadius]);

  /** The plan if a swoop drop applies to this pair, else null (used by the UI to
   *  decide whether to prompt). */
  const planSwoopDrop = useCallback((attackerId: string, targetId: string): SwoopDropPlan | null => {
    const attacker = units.find(u => u.id === attackerId);
    const target = units.find(u => u.id === targetId);
    if (!attacker || !target) return null;
    return buildSwoopDropPlan(attacker, target);
  }, [units, buildSwoopDropPlan]);

  /** A ground unit adjacent to a garrison on a HIGHER structure top may climb up
   *  and melee it. One undoable command; MP-aware (too little MP -> climb to the
   *  last 10-ft step, no attack). Returns false when not a climb-attack case. */
  const performClimbAttack = useCallback(async (attackerId: string, targetId: string): Promise<boolean> => {
    const attacker = units.find(u => u.id === attackerId);
    const target = units.find(u => u.id === targetId);
    if (!attacker || !target || attacker.mountId || attacker.mountName) return false;
    const top = structureSurfaceAt(target.hex, structures, structureTemplates);
    const originSurface = structureSurfaceAt(attacker.hex, structures, structureTemplates);
    const curElev = attacker.elevation ?? 0;
    // Only when the target is the TOP occupant and the attacker is below it.
    if (top <= originSurface || curElev >= top || (target.elevation ?? 0) < top) return false;
    const maxMP = unitMaxMP(attacker);
    const budgetUnit = moveBudgetUnit(attacker, 'ground');
    const budget = freeMove ? Number.POSITIVE_INFINITY : (attacker.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP));
    const need = Math.max(0, Math.round((top - originSurface) / 10));
    const done = Math.max(0, Math.round((curElev - originSurface) / 10));
    // Uniform climb cost: the target structure's DB MP per 10 ft (default 4; 0 = free).
    const tInst = structures?.[`${target.hex.q},${target.hex.r}`];
    const tT = tInst ? structureTemplates?.[tInst.templateId] : undefined;
    const perStep = structureClimbPerStep10(tT, tInst, { isMounted: !!(attacker.mountId || attacker.mountName) });
    const steps = freeMove ? (need - done) : (perStep <= 0 ? (need - done) : Math.min(need - done, Math.max(0, Math.floor(budget / perStep))));
    if (steps <= 0) { addError(`${attacker.unitName} has no movement to climb`); return true; }
    const cost = steps * perStep;
    if (!freeMove) {
      const affordable = attacker.isHero
        ? isHeroMoveAffordable(budgetUnit, cost, maxMP)
        : isMoveAffordable(budgetUnit, cost, maxMP);
      if ((attacker.actionsAvailable ?? 0) < 1 || !affordable) {
        addError(`${attacker.unitName} cannot afford the climb - no action/MP left`);
        return true;
      }
    }
    const spend = freeMove
      ? { movementPointsAvailable: attacker.movementPointsAvailable, actionsAvailable: attacker.actionsAvailable }
      : (attacker.isHero ? applyHeroMoveCost(budgetUnit, cost, maxMP) : applyMoveCost(budgetUnit, cost, maxMP));
    const newElev = Math.min(top, curElev + steps * 10);
    const atTop = newElev >= top;
    const climbChange: UnitChange[] = [
      { field: 'elevation', from: curElev, to: newElev },
      { field: 'climbTo', from: attacker.climbTo ?? null, to: atTop ? null : `${target.hex.q},${target.hex.r}` },
      { field: 'movementPointsAvailable', from: attacker.movementPointsAvailable, to: spend.movementPointsAvailable },
      ...(spend.actionsAvailable !== attacker.actionsAvailable ? [{ field: 'actionsAvailable' as const, from: attacker.actionsAvailable, to: spend.actionsAvailable }] : []),
    ];
    const scatter = climbScatterStep(attacker);
    if (!atTop) {
      // MP short: climb to the last step, no attack.
      await execute('MOVE', [
        ...(scatter ? [scatter] : []),
        { type: 'MOVE', description: `${attacker.unitName} climbs toward the top`, unitId: attacker.id, changes: climbChange },
      ], `${attacker.unitName} climbs to ${newElev} ft`);
      return true;
    }
    const adjusted: Unit = { ...attacker, elevation: newElev, climbTo: null, movementPointsAvailable: spend.movementPointsAvailable, actionsAvailable: spend.actionsAvailable, ...(scatter ? { currentFormation: 'Scattered', organizationLevel: 0 } : {}) };
    await performAttack(adjusted, target, false, { prependSubSteps: [
      ...(scatter ? [scatter] : []),
      { type: 'MOVE', description: `${attacker.unitName} climbs onto the top`, unitId: attacker.id, changes: climbChange },
    ] });
    return true;
  }, [units, structures, structureTemplates, unitMaxMP, execute, addError, freeMove, performAttack]);

  /**
   * Execute the swoop drop as ONE command: charge MOVE (hex + MP/action spend),
   * ELEVATE (dive to melee), CHARGE distance tick, then the free melee attack -
   * all applied atomically so undo never sees a half-moved state.
   */
  const performSwoopDrop = useCallback(async (attackerId: string, targetId: string) => {
    const attacker = units.find(u => u.id === attackerId);
    const target = units.find(u => u.id === targetId);
    if (!attacker || !target) return;
    const plan = buildSwoopDropPlan(attacker, target);
    if (!plan) return;
    const flyBudget = moveBudgetUnit(attacker, 'fly');
    const spend = attacker.isHero
      ? applyHeroMoveCost(flyBudget, plan.cost, plan.maxMP)
      : applyMoveCost(flyBudget, plan.cost, plan.maxMP);
    const currentElev = attacker.elevation ?? 0;
    const prepend: SubStep[] = [{
      type: 'MOVE',
      description: `${attacker.unitName} swoops onto ${target.unitName}`,
      unitId: attacker.id,
      changes: [
        { field: 'hex', from: { ...attacker.hex }, to: { ...plan.landHex } },
        { field: 'flySpeedAvailable', from: attacker.flySpeedAvailable ?? 0, to: spend.movementPointsAvailable },
        { field: 'actionsAvailable', from: attacker.actionsAvailable, to: spend.actionsAvailable },
      ],
    }];
    if (plan.elevation !== currentElev) {
      const elevChanges: UnitChange[] = [{ field: 'elevation', from: currentElev, to: plan.elevation }];
      if (plan.elevation > 0) {
        const capped = flyingFormationCap(attacker.currentFormation);
        if (capped !== attacker.currentFormation) {
          elevChanges.push({ field: 'currentFormation', from: attacker.currentFormation, to: capped });
          elevChanges.push({ field: 'organizationLevel', from: attacker.organizationLevel, to: getOrganizationLevel(capped) });
        }
      }
      prepend.push({
        type: 'ELEVATE',
        description: `${attacker.unitName} dives to ${plan.elevation} ft`,
        unitId: attacker.id,
        changes: elevChanges,
      });
    }
    // A rider/attached hero dives with the flyer. It never limits the swoop and
    // does not get an extra attack; its fly pool drains passively like any fly move.
    const attachedHero = units.find(u => u.attachedToUnitId === attacker.id && !u.isDeleted) ?? null;
    if (attachedHero) {
      const drain = passengerDrain(plan.cost, plan.maxMP, attachedHero, unitMaxMP(attachedHero));
      const heroChanges: UnitChange[] = [
        { field: 'hex', from: { ...attachedHero.hex }, to: { ...plan.landHex } },
      ];
      if ((attachedHero.elevation ?? 0) !== plan.elevation) {
        heroChanges.push({ field: 'elevation', from: attachedHero.elevation ?? 0, to: plan.elevation });
      }
      heroChanges.push({ field: 'movementPointsAvailable', from: attachedHero.movementPointsAvailable, to: drain.movementPointsAvailable });
      if ((attachedHero.flySpeed ?? 0) > 0 || (attachedHero.flySpeedAvailable ?? 0) !== drain.flySpeedAvailable) {
        heroChanges.push({ field: 'flySpeedAvailable', from: attachedHero.flySpeedAvailable ?? 0, to: drain.flySpeedAvailable });
      }
      prepend.push({
        type: 'MOVE',
        description: `${attachedHero.unitName} dives with ${attacker.unitName}`,
        unitId: attachedHero.id,
        changes: heroChanges,
      });
    }
    prepend.push({
      type: 'CHARGE',
      description: `${attacker.unitName} advanced ${plan.cost} hex(es) in its swoop`,
      unitId: attacker.id,
      changes: [{ field: 'chargeDistance', from: attacker.chargeDistance, to: (attacker.chargeDistance ?? 0) + plan.cost }],
    });
    const adjusted: Unit = {
      ...attacker,
      hex: { ...plan.landHex },
      elevation: plan.elevation,
      flySpeedAvailable: spend.movementPointsAvailable,
      actionsAvailable: spend.actionsAvailable,
      chargeDistance: (attacker.chargeDistance ?? 0) + plan.cost,
    };
    // Two separate commands (not one atomic ATTACK): commit the SWOOP LANDING
    // first, then the free charge attack from the landed position. This matches a
    // ground charge, gives each step its own undo, and means the attack's morale
    // check sees the flyer already above the target.
    const landed = await execute('MOVE', prepend, `${attacker.unitName} swoops onto ${target.unitName}`);
    if (!landed) return;
    const result = await performAttack(adjusted, target, plan.overBudget, { isCharging: true, attackFrom: { ...attacker.hex } });
    if (!result) return;
    await finishChargeAfterAttack(adjusted, target, result);
  }, [units, buildSwoopDropPlan, performAttack, finishChargeAfterAttack, execute, unitMaxMP]);

  const handleAttackRequest = useCallback(async (attackerId: string, targetId: string, opts?: { forceCast?: boolean; forceAction?: boolean; weaponIndex?: number; heroJoin?: boolean; heroOverBudget?: boolean; mainTarget?: 'mount' | 'rider'; damageDice?: string; deployedFire?: boolean }) => {
    let attacker = units.find(u => u.id === attackerId);
    let target = units.find(u => u.id === targetId);
    if (!attacker || !target) return;
    if ((target.currentUnitHp ?? 0) <= 0) return;
    // A downed hero may be dragged for recovery, but cannot initiate attacks.
    if ((attacker.currentUnitHp ?? 0) <= 0) return;
    // Hidden units are concealed - they cannot be targeted until unhidden.
    if (target.hidden) {
      addMessage(`${target.unitName} is hidden - cannot attack`);
      return;
    }
    // A boarded hero's stored hex is stale (boarding and ship movement never
    // update it). Resolve both sides at the ship's live hex/elevation. A target
    // aboard a ship is an exposed deck target: ranged only, deck half cover.
    const attackerOrigin = unitCombatPosition(attacker, ships);
    attacker = { ...attacker, hex: attackerOrigin.hex, elevation: attackerOrigin.elevation };
    const targetOrigin = unitCombatPosition(target, ships);
    target = { ...target, hex: targetOrigin.hex, elevation: targetOrigin.elevation };
    const deckTarget = !!target.attachedToShipId;
    if (!canControlUnit(attacker)) return;
    if (gridRadius != null && (!isHexOnGrid(attacker.hex, gridRadius) || !isHexOnGrid(target.hex, gridRadius))) {
      addError('Off-grid tokens are outside the playable area - they cannot be targeted or attack.');
      return;
    }

    // A climbing unit may only attack the defender at the TOP of the wall it is
    // climbing (and only once it has reached that elevation).
    if (attacker.climbTo) {
      const ct = parseClimbTo(attacker.climbTo);
      const top = ct ? structureSurfaceAt(ct, structures, structureTemplates) : 0;
      const atTop = (attacker.elevation ?? 0) >= top;
      const isTopOccupant = !!ct && target.hex.q === ct.q && target.hex.r === ct.r;
      if (!atTop || !isTopOccupant) {
        addMessage(`${attacker.unitName} is climbing - it can only attack the defender at the top of the wall`);
        return;
      }
    }

    const attackerGroup = allianceOf(attacker.team, alliances);
    const targetGroup = allianceOf(target.team, alliances);
    const dist = hexDistance(attacker.hex, target.hex);
    // Ranged vertical rule (distance-side): each 10 ft of CLIMB adds 1 hex of
    // effective range; shooting DOWN never extends the horizontal cap. So the
    // reach cap uses horizontal + climb only. Shared with `performAttack`.
    const reachDist = rangedEffectiveDistance(dist, attacker.elevation ?? 0, target.elevation ?? 0);
    // Melee needs horizontal adjacency AND a vertical gap of at most 10 ft.
    const isAdjacent = isMeleeReachable(attacker, target, structures, structureTemplates);

    const attackerWeapons = parseWeapons(attacker.weaponString || '');
    // A resumed attack (post weapon-switch confirm) carries the chosen index; use
    // it directly so a stale `units` snapshot can't re-trigger the range prompt.
    if (opts?.weaponIndex != null && attackerWeapons[opts.weaponIndex]) {
      attacker = { ...attacker, activeWeaponIndex: opts.weaponIndex };
    }
    let weapon = attackerWeapons[attacker.activeWeaponIndex ?? 0];
    const wmIdx = warMachineWeaponIndex(attackerWeapons);
    if (opts?.deployedFire) {
      // Deployed war-machine fire goes ONLY through the token Fire flow and only
      // with the war-machine weapon.
      if (attacker.isHero) {
        addMessage(`${attacker.unitName} (a Hero) cannot operate a war machine alone`);
        return;
      }
      if (!attacker.deployedWarMachine) {
        addError(`${attacker.unitName} is not deployed - the war machine cannot fire in unit form.`);
        return;
      }
      if (wmIdx < 0) {
        addError(`${attacker.unitName} has no war machine weapon.`);
        return;
      }
      attacker = { ...attacker, activeWeaponIndex: wmIdx };
      weapon = attackerWeapons[wmIdx];
      if (!inFacingSector(attacker.hex, attacker.facing, target.hex)) {
        addError(`${target.unitName} is outside ${attacker.unitName}'s 60deg war-machine fire arc.`);
        return;
      }
      const vmDist = rangedEffectiveDistance(hexDistance(attacker.hex, target.hex), attacker.elevation ?? 0, target.elevation ?? 0);
      if (vmDist < (weapon.minRange ?? 0)) {
        addError(`${target.unitName} is below ${attacker.unitName}'s war-machine minimum range.`);
        return;
      }
    } else if (attacker.deployedWarMachine) {
      addError(`${attacker.unitName} is a deployed war machine - use its Fire button (drag attacks are blocked).`);
      return;
    } else if (weapon && !canUnitUseWeapon(attacker, weapon)) {
      if (attacker.isHero) {
        addMessage(`${attacker.unitName} (a Hero) cannot operate a war machine alone`);
      } else {
        addMessage(`${attacker.unitName} cannot fire ${weapon.name} in unit form - deploy the war machine first`);
      }
      return;
    }
    const isSpellCaster = !!weapon && (weapon.magicDimension > 0 || weapon.isHealing);

    // Attach chooser: a friendly hero adjacent to a same-team unit may attach. When
    // it also holds a spell/heal weapon, offer "Cast spell" alongside the attach.
    // A hero may also RIDE a larger same-team hero (mount), not just non-hero units.
    const targetHasHero = units.some(u => u.attachedToUnitId === targetId && !u.isDeleted);
    // Rider (hero-on-hero): neither may already be mounted.
    const isMountTarget = target.isHero && !attacker.mountId && !attacker.mountName && !target.mountId && !target.mountName && (target.sizeCategory || 100) > (attacker.sizeCategory || 100);
    const canAttach = !opts?.forceCast && attacker.isHero && (attacker.sizeCategory || 100) <= getSetting('hero_attach_max_size', 200) && (!target.isHero || isMountTarget) && !target.attachedToUnitId && !target.isDeleted && !target.hidden && !targetHasHero && attacker.team === target.team && isAdjacent && (attacker.elevation ?? 0) === (target.elevation ?? 0);
    if (canAttach) {
      setAttachModal({ hero: attacker, target, canCast: isSpellCaster });
      return;
    }

    // Hidden units are concealed - they cannot initiate attacks until unhidden.
    if (attacker.hidden) {
      addMessage(`${attacker.unitName} is hidden - cannot attack`);
      return;
    }

    if (!weapon) {
      addMessage(`${attacker.unitName} has no weapon to attack with`);
      return;
    }
    // Hard range cap: beyond maxRange is out of range. Exactly one weapon that can
    // reach -> silently auto-switch to it. Two or more -> confirm the FIRST one
    // (a caster with many spells would flood a picker); Cancel lets the player
    // switch manually and redo the attack. None -> warn and abort.
    // Range effects only extend RANGED weapons (maxRange > 1).
    const deckRangedWeapon = (w: Weapon) => isRangedCapableWeapon(w)
      || ((w.magicDimension ?? 0) > 0 && !w.warMachine);
    const deckWeaponBlocked = deckTarget && !deckRangedWeapon(weapon);
    const rangeBonus = (weapon.maxRange ?? 1) > 1 ? rangeBonusAt(attacker, groundZones) : 0;
    if (reachDist > weapon.maxRange + rangeBonus || deckWeaponBlocked) {
      const reaching = weaponIndicesReaching(attackerWeapons, attacker.activeWeaponIndex ?? 0, Math.max(1, reachDist - rangeBonus))
        .filter(i => validateTargetAlliance(attackerGroup, targetGroup, attackerWeapons[i]) === 'ok')
        .filter(i => !deckTarget || deckRangedWeapon(attackerWeapons[i]))
        .filter(i => {
          const w = attackerWeapons[i];
          return !!w && canUnitUseWeapon(attacker!, w);
        });
      if (reaching.length > 1) {
        const idx = reaching[0];
        const w = attackerWeapons[idx];
        setPendingWeaponSwitch({
          attacker, target, index: idx,
          label: `${formatWeaponDisplay(w)}${w.freeAction ? ' (free)' : ' (1 action)'}`,
          activeName: weapon.name,
          options: { forceCast: opts?.forceCast },
        });
        return;
      }
      if (reaching.length === 1) {
        const suggestIndex = reaching[0];
        weapon = attackerWeapons[suggestIndex];
        await execute('WEAPON_SELECT', [{
          type: 'WEAPON_SELECT',
          description: `${attacker.unitName} switches to ${weapon.name} to reach ${target.unitName}`,
          unitId: attacker.id,
          changes: [{ field: 'activeWeaponIndex', from: attacker.activeWeaponIndex ?? 0, to: suggestIndex }],
        }], `${attacker.unitName} switches to ${weapon.name}`);
        attacker = { ...attacker, activeWeaponIndex: suggestIndex };
      } else if (deckWeaponBlocked) {
        addMessage(`${attacker.unitName} can only attack a deck target with a ranged weapon`);
        return;
      } else if (validateTargetAlliance(attackerGroup, targetGroup, weapon) === 'ok') {
        // No legal weapon reaches and the active one is a valid match: a genuine
        // range miss.
        flashRangeViolation(target.hex);
        addMessage(`${attacker.unitName} cannot reach ${target.unitName} - out of range (max ${weapon.maxRange + rangeBonus} hexes)`);
        return;
      }
      // Otherwise the active weapon is illegal against this target's alliance -
      // fall through so the alliance gate below reports the real blocker.
    }

    // Hard alliance gate: offensive weapons may only target a DIFFERENT
    // alliance, healing weapons only the SAME alliance. No friendly fire and no
    // healing an enemy (the old cross-alliance soft confirm is gone - those are
    // anti-intuitive and near-unused; the DM has explicit tools for them).
    const verdict = validateTargetAlliance(attackerGroup, targetGroup, weapon);
    if (verdict === 'friendly-fire') {
      // A same-team HERO dropped on a same-team unit is an attach/ride attempt,
      // not an attack - report the real blocker (mount state first) instead of
      // the misleading friendly-fire message. Healing is verdict 'ok', so a
      // mounted hero can still heal a friendly (never reaches here).
      if (attacker.isHero && attacker.team === target.team) {
        addMessage(describeAttachBlocker(attacker, target, targetHasHero));
        return;
      }
      addMessage(`${attacker.unitName} cannot attack ${target.unitName} - same alliance`);
      return;
    }
    if (verdict === 'heal-enemy') {
      addMessage(`${attacker.unitName} cannot heal ${target.unitName} - different alliance`);
      return;
    }

    // Healing / non-offensive: recover HP, never-miss, no LoS, no combat. Area heal
    // spells (magicDimension > 0) flow through the magic cast window instead.
    if (weapon.isHealing && weapon.magicDimension <= 0) {
      await performHeal(attacker, target, weapon);
      return;
    }
    // Fog-of-war gate: a unit cannot attack what its OWN side cannot see - even a
    // DM-controlled unit (the DM's translucent overlay is viewer convenience, not
    // the unit's sight). Healing above is LoS-free by design, so it is exempt.
    if (canAttackTarget && !canAttackTarget(attacker, target)) {
      addError(`${attacker.unitName} cannot see ${target.unitName} - it is hidden in the dark beyond the side's sight`);
      return;
    }
    // Magic (area) weapons always act at range. At adjacency a ranged weapon is
    // used only when the attacker is NOT in the target's kill zone (point-blank);
    // in the kill zone the melee fallback runs (in `performAttack`). A melee
    // weapon beyond adjacency cannot reach.
    const inTargetKillZone = isInKillZone(target, attacker.hex, attacker.elevation, structureSurfaceAt(target.hex, structures, structureTemplates), structures, structureTemplates);
    if (deckTarget && !deckRangedWeapon(weapon)) {
      addMessage(`${attacker.unitName} can only attack a deck target with a ranged weapon`);
      return;
    }
    const attackType = deckTarget || opts?.deployedFire ? 'ranged' : attackKind(weapon, isAdjacent, inTargetKillZone);
    if (attackType === 'none') {
      addMessage(`${attacker.unitName} cannot reach ${target.unitName} - get within 10 ft to melee`);
      return;
    }
    const isRangedThisAttack = attackType === 'ranged';

    // Phalanx / Shield Wall have no room to wield ranged weapons (not even
    // thrown daggers or javelins). A melee attack after the normal auto-draw
    // fallback is still allowed.
    if (isRangedThisAttack && !formationAllowsRangedWeapons(formationsMap[attacker.currentFormation])) {
      addMessage(`${attacker.unitName} (${attacker.currentFormation}) cannot use ranged weapons - no space to wield them`);
      return;
    }

    // block_attacks: hard-deny attacks crossing into/out of a unit, a hex (painted
    // zone or hex structure) or a wall. AoE magic casts take the separate cast
    // path below and are NOT blocked.
    if (attacksBlocked(attacker, target, isRangedThisAttack, { structures, templates: structureTemplates, zones: groundZones })) {
      addError(`${attacker.unitName} cannot attack ${target.unitName} - attacks are blocked there`);
      return;
    }

    // A deployed war machine is Scattered by rule but still fires through its
    // token Fire flow (5-step state), so the old "Scattered cannot fire" gate is
    // gone. Unit-form war-machine weapons were already blocked above.

    // War-machine fire is deployed-only and uses its 5-step state as the cost;
    // unit-form/hero war-machine weapons were blocked earlier. (Deployed fire
    // skips the old whole-turn 2-action/5-attack gate.)
    if (weapon.warMachine && isRangedThisAttack && !weapon.freeAction && !opts?.deployedFire) {
      if (opts?.forceAction) {
        // Confirm-resume paths for other attacks; war-machine gating is above.
      } else if (isUnitRouted(attacker)) {
        addMessage(`${attacker.unitName} (Routed) cannot fire`);
        return;
      } else if ((attacker.attacksUsed ?? 0) >= unitAttackCap()) {
        setPendingAttackCap({ attacker, target, bombard: true, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      } else if (attacker.actionsAvailable < 2) {
        setPendingAttack({ attacker, target, bombard: true, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      }
    }

    // War machine: crew-served (per-unit attacks). Against a HERO or a lone
    // survivor it resolves as a normal ranged attack (falls through below).
    // Against a troop unit it BOMBARDS - roll the shots and place one AoE marker
    // per hit over the target's troops.
    if (weapon.warMachine && isRangedThisAttack && reachDist >= (weapon.minRange ?? 0) && !target.isHero && target.currentTroopCount > 1) {
      const deployedPlan = opts?.deployedFire
        ? planWarMachineFire(attacker.warMachineState, turnNumber, Math.max(0, Math.floor(weapon.reloadSteps ?? 1)))
        : null;
      if (opts?.deployedFire && (!deployedPlan || !deployedPlan.fired)) {
        addError(`${attacker.unitName} has no war-machine steps left this turn.`);
        return;
      }
      const shots = Math.max(1, weapon.numberOfAttacks ?? 1);
      const attForm = formationsMap[attacker.currentFormation];
      const atkAura = heroAuraBonus(attacker, units, alliances, true);
      const defAura = heroAuraBonus(target, units, alliances, true);
      const attackBonus = weapon.attackBonus + (attForm?.attack_modifier ?? 0) + atkAura.attack + effectAttackBonus(attacker, true);
      const targetAc = acVsWarMachine(target, true, wallCoverAgainst(walls, attacker.hex, target.hex, true));
      const aFlags = attackRollFlags(attacker);
      const aSources = attackRollFlagSources(attacker);
      const tFlags = attackRollFlags(target);
      const tSources = attackRollFlagSources(target);
      const rangeDis = reachDist > (weapon.range ?? 1) + rangeBonus
        && reachDist <= (weapon.maxRange ?? weapon.range ?? 1) + rangeBonus;
      const losDis = !hasLineOfSight(attacker.hex, target.hex, units, new Set([attacker.id, target.id]), structures, structureTemplates, { fromElevation: attacker.elevation ?? 0, toElevation: target.elevation ?? 0 });
      const rollResult = combatRollMode({
        attackerAdvantage: aFlags.advantage,
        attackerAdvantageSources: aSources.advantage,
        attackerDisadvantage: aFlags.disadvantage,
        attackerDisadvantageSources: aSources.disadvantage,
        targetAdvantage: tFlags.grantAdvantage,
        targetAdvantageSources: tSources.grantAdvantage,
        targetDisadvantage: tFlags.grantDisadvantage,
        targetDisadvantageSources: tSources.grantDisadvantage,
        rangeDisadvantage: rangeDis,
        losDisadvantage: losDis,
      });
      const mode = rollResult.mode;
      const { hits, rolls: toHitRolls } = rollWarMachineHits(shots, attackBonus, targetAc, Math.random, mode);
      if (hits <= 0) {
        const plain = `${attacker.unitName} fires ${weapon.name} at ${target.unitName} - all ${shots} shot(s) missed`;
        addMessage(plain, `${plain} ${formatWarMachineToHit(toHitRolls, attackBonus, targetAc, rollResult.verboseTag)}${rollResult.note}`);
        // The shot was fired - spend the cost even on a total miss. Deployed fire
        // spends only its 5-step state; unit-form fire spends 2 actions / 5 attacks.
        if (opts?.deployedFire && deployedPlan) {
          await execute('ATTACK', [{
            type: 'OTHER_ACTION',
            description: `${attacker.unitName} fired its deployed war machine (all missed)`,
            unitId: attacker.id,
            changes: [{ field: 'warMachineState', from: attacker.warMachineState ?? {}, to: deployedPlan.state }],
          }], `${attacker.unitName} fires ${weapon.name} (all missed)`);
        } else if (!weapon.freeAction) {
          await execute('ATTACK', [{
            type: 'ATTACK',
            description: `${attacker.unitName} fired ${weapon.name} (all missed)`,
            unitId: attacker.id,
            changes: [
              { field: 'actionsAvailable', from: attacker.actionsAvailable, to: attacker.actionsAvailable - (attacker.isHero ? 5 : 2) },
              { field: 'attacksUsed', from: attacker.attacksUsed ?? 0, to: (attacker.attacksUsed ?? 0) + 5 },
            ],
          }], `${attacker.unitName} fires ${weapon.name} (all missed)`);
        }
        return;
      }
      magicCast.openCast({
        casterId: playerId,
        casterName: playerName,
        casterUnitId: attacker.id,
        targetUnitId: target.id,
        targetUnitName: target.unitName,
        weapon: opts?.damageDice ? { ...weapon, damageDice: opts.damageDice } : weapon,
        snapshot: {
          team: target.team,
          currentFormation: target.currentFormation,
          currentTroopCount: target.currentTroopCount,
          maxTroopCount: target.maxTroopCount,
          sizeCategory: target.sizeCategory,
          visualScale: target.visualScale,
          mountId: target.mountId,
          flySpeed: target.flySpeed ?? 0,
        },
        targetStats: {
          str: target.strSav ?? 0,
          dex: target.dexSav ?? 0,
          con: target.conSav ?? 0,
          int: target.intSav ?? 0,
          wis: target.wisSav ?? 0,
          cha: target.chaSav ?? 0,
        },
        maxMarkers: hits,
        warMachine: { toHit: toHitRolls, attackBonus, ac: targetAc, rollTag: rollResult.verboseTag },
        ...(opts?.deployedFire && deployedPlan
          ? { warMachineState: { from: attacker.warMachineState ?? {}, to: deployedPlan.state } }
          : {}),
      });
      addMessage(`${attacker.unitName} fires ${weapon.name} at ${target.unitName} - ${hits}/${shots} hit - place ${hits} blast marker(s)`);
      return;
    }

    // Area-effect weapons (magic radius > 0) open the shared magic targeting window.
    if (weapon.magicDimension > 0 && !weapon.warMachine) {
      if (isUnitRouted(attacker)) {
        addMessage(`${attacker.unitName} (Routed) cannot cast spells`);
        return;
      }
      const snapshot: SpellCastTokenSnapshot = {
        team: target.team,
        currentFormation: target.currentFormation,
        currentTroopCount: target.currentTroopCount,
        maxTroopCount: target.maxTroopCount,
        sizeCategory: target.sizeCategory,
        visualScale: target.visualScale,
        mountId: target.mountId,
        flySpeed: target.flySpeed ?? 0,
      };
      // Upcast: the picker's leading damage-die count overrides the authored dice.
      const castWeapon = opts?.damageDice ? { ...weapon, damageDice: opts.damageDice } : weapon;
      // A damage spell aimed at a deck hero covers EVERY exposed deck hero in the
      // single deck window (each saves separately). Healing stays single-target.
      const targetShip = deckTarget
        ? ships.find(s => s.id === target.attachedToShipId && !s.isDeleted)
        : undefined;
      const exposedHeroes = !weapon.isHealing && targetShip
        ? shipExposedDeckHeroes(targetShip, units)
        : [];
      const deckTargets = exposedHeroes.length > 0 ? deckMagicTargets(exposedHeroes) : undefined;
      magicCast.openCast({
        casterId: playerId,
        casterName: playerName,
        casterUnitId: attacker.id,
        targetUnitId: target.id,
        targetUnitName: deckTargets && targetShip ? `${shipDisplayName(targetShip)} deck` : target.unitName,
        weapon: castWeapon,
        snapshot,
        targetStats: {
          str: target.strSav ?? 0,
          dex: target.dexSav ?? 0,
          con: target.conSav ?? 0,
          int: target.intSav ?? 0,
          wis: target.wisSav ?? 0,
          cha: target.chaSav ?? 0,
        },
        ...(deckTargets ? { deckTargets } : {}),
        // An area spell with N attacks places up to N blast shapes (FIFO above N).
        maxMarkers: Math.max(1, weapon.numberOfAttacks ?? 1),
      });
      return;
    }

    // A back-attached (Protected) hero sits behind its host with no forward line
    // of sight. It may only attack into the HOST's REAR cone - computed from the
    // host's hex/facing, not the hero's stale own facing. Heal/magic (handled
    // above) stay LoS-free. The cone rule is `inHostRearCone` (combat/protectedHero).
    const protectedHost = isProtectedHero(attacker) ? protectedHeroHost(attacker, units) : null;
    if (isProtectedHero(attacker) && !protectedHost) {
      addError(`${attacker.unitName} is attached to no unit - cannot attack`);
      return;
    }

    // Arc / formation validation for attackers. The formations matrix drives which
    // arcs each formation may melee / ranged-attack into. The matrix arcs are
    // relative to the ATTACKER's own body (like threat_arcs / stop_enemy_movement_arcs),
    // so the arc here is where the TARGET sits relative to the attacker's facing -
    // not the target's facing. A protected hero uses its HOST's origin/facing and
    // is further restricted to the host's rear cone.
    const attackerForm = formationsMap[attacker.currentFormation];
    const arcOrigin = protectedHost ? protectedHost.hex : attacker.hex;
    const arcFacing = protectedHost ? protectedHost.facing : attacker.facing;
    const targetPos = determineCombatPosition(target.hex, arcOrigin, arcFacing);
    if (!isRangedThisAttack) {
      if (isUnitRouted(attacker)) {
        addMessage(`${attacker.unitName} (Routed) cannot initiate attacks`);
        return;
      }
      // The formation's melee-target arcs are the single gate (universal rule):
      // normal formations reach only the front ZoC; Scattered/Hero reach all
      // around. Same-hex (a swooping flyer hovering) resolves to 'front', so any
      // formation may strike it. A protected hero instead needs the host's rear cone.
      if (protectedHost ? !inHostRearCone(protectedHost, target.hex, false) : !canMeleeTarget(attackerForm, targetPos)) {
        addMessage(`${attacker.unitName}${protectedHost ? ` is protected behind ${protectedHost.unitName}` : ` (${attacker.currentFormation})`} cannot melee target in that direction`);
        return;
      }
    } else if (protectedHost ? !inHostRearCone(protectedHost, target.hex, true) : !canRangedTarget(attackerForm, arcOfTarget(arcOrigin, arcFacing, target.hex))) {
      addMessage(`${attacker.unitName}${protectedHost ? ` is protected behind ${protectedHost.unitName}` : ` (${attacker.currentFormation})`} cannot ranged-attack target in that direction`);
      return;
    }

    // A mounted pair: when the target carries a rider, ask which to strike first
    // (the chosen main target takes the larger share of the volley). Re-enter with
    // opts.mainTarget once chosen.
    const rider = opts?.mainTarget === undefined
      ? (units.find(u => u.attachedToUnitId === targetId && !u.isDeleted && u.attachedPosition === 'rider') ?? null)
      : null;
    if (rider) {
      setPendingMountTarget({ attacker, target, rider });
      return;
    }

    // A leading hero's participation is resolved inside performAttack (auto-join).
    // Charging attacker: a full MELEE charge (2 hexes moved) grants a free
    // double-damage attack; an early attack is premature and requires confirmation.
    // A RANGED attack never qualifies for the free charge attack (it rides the
    // normal paid path below), and the charge stays active for a later melee.
    if (attacker.isCharging && !isRangedThisAttack && !deckTarget) {
      if (attacker.chargeDistance < getSetting('charge_full_distance', 2)) {
        setPendingChargeAttack({ attacker, target, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      }
      // Soft 5-cap: pause and ask before a charge attack past the cap.
      const cap = unitAttackCap();
      if ((attacker.attacksUsed ?? 0) >= cap) {
        setPendingAttackCap({ attacker, target, isCharging: true, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      }
      const result = await performAttack(attacker, target, false, { isCharging: true, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
      // undefined = the retaliation-cap prompt is open - its handlers resume the
      // attack and finish the charge; don't end the charge here.
      if (!result) return;
      // Charge-over: if the combat left the attacker standing and the target
      // over-run-able, offer to ride over and land on the far side (2 MP, own
      // undo). Otherwise end the charge as usual.
      await finishChargeAfterAttack(attacker, target, result);
      return;
    }

    // Soft 5-cap: pause and ask before an attack past the cap. A war machine was
    // already gated (whole-turn) above, so it skips these 1-action thresholds.
    if (!weapon.warMachine) {
      const attackCap = unitAttackCap();
      if ((attacker.attacksUsed ?? 0) >= attackCap) {
        setPendingAttackCap({ attacker, target, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      }

      if (attacker.actionsAvailable < 1 && !weapon.freeAction) {
        setPendingAttack({ attacker, target, mainTarget: opts?.mainTarget, damageDice: opts?.damageDice });
        return;
      }
    }
    const deployedPlan = opts?.deployedFire
      ? planWarMachineFire(attacker.warMachineState, turnNumber, Math.max(0, Math.floor(weapon.reloadSteps ?? 1)))
      : null;
    if (opts?.deployedFire && (!deployedPlan || !deployedPlan.fired)) {
      addError(`${attacker.unitName} has no war-machine steps left this turn.`);
      return;
    }
    await performAttack(attacker, target, false, {
      mainTarget: opts?.mainTarget,
      damageDice: opts?.damageDice,
      forceRanged: deckTarget || !!opts?.deployedFire,
      deckTarget,
      deployedFire: opts?.deployedFire,
      prependSubSteps: deployedPlan ? [{
        type: 'OTHER_ACTION',
        description: `${attacker.unitName} fired its deployed war machine`,
        unitId: attacker.id,
        changes: [{ field: 'warMachineState', from: attacker.warMachineState ?? {}, to: deployedPlan.state }],
      }] : undefined,
    });
  }, [units, alliances, performAttack, performHeal, addMessage, addError, magicCast, playerId, playerName, formationsMap, unitMaxMP, turnNumber, setAttachModal, canAttackTarget, execute, ships, groundZones, structures, structureTemplates]);

  // Confirm the offered weapon switch, then resume the attack with that weapon.
  const confirmWeaponSwitch = useCallback(async () => {
    const p = pendingWeaponSwitch;
    setPendingWeaponSwitch(null);
    if (!p) return;
    const w = parseWeapons(p.attacker.weaponString || '')[p.index];
    await execute('WEAPON_SELECT', [{
      type: 'WEAPON_SELECT',
      description: `${p.attacker.unitName} switches to ${w?.name ?? 'weapon'} to reach ${p.target.unitName}`,
      unitId: p.attacker.id,
      changes: [{ field: 'activeWeaponIndex', from: p.attacker.activeWeaponIndex ?? 0, to: p.index }],
    }], `${p.attacker.unitName} switches to ${w?.name ?? 'weapon'}`);
    await handleAttackRequest(p.attacker.id, p.target.id, { ...p.options, weaponIndex: p.index });
  }, [pendingWeaponSwitch, execute, handleAttackRequest]);

  const cancelWeaponSwitch = useCallback(() => setPendingWeaponSwitch(null), []);

  // Confirm the mount/rider main-target choice, then resume the attack.
  const confirmMountTarget = useCallback((mainIsMount: boolean) => {
    const p = pendingMountTarget;
    setPendingMountTarget(null);
    if (!p) return;
    void handleAttackRequest(p.attacker.id, p.target.id, { mainTarget: mainIsMount ? 'mount' : 'rider' });
  }, [pendingMountTarget, handleAttackRequest]);

  const cancelMountTarget = useCallback(() => setPendingMountTarget(null), []);

  /**
   * Open the combined weapon + mount/rider picker for a hostile drop-attack when
   * the player has a real choice: MORE THAN ONE weapon can attack the target, or
   * the target carries a rider. Returns whether the picker was opened (the caller
   * then skips the direct `handleAttackRequest`).
   */
  const offerAttackChoice = useCallback((attackerId: string, targetId: string): boolean => {
    const foundAttacker = units.find(u => u.id === attackerId);
    const foundTarget = units.find(u => u.id === targetId);
    if (!foundAttacker || !foundTarget) return false;
    if (foundAttacker.deployedWarMachine) return false;
    if (sameAlliance(foundAttacker.team, foundTarget.team, alliances)) return false;
    const attackerPos = unitCombatPosition(foundAttacker, ships);
    const targetPos = unitCombatPosition(foundTarget, ships);
    const attacker = { ...foundAttacker, hex: attackerPos.hex, elevation: attackerPos.elevation };
    const target = { ...foundTarget, hex: targetPos.hex, elevation: targetPos.elevation };
    const deckTarget = !!target.attachedToShipId;
    const deckRangedWeapon = (w: Weapon) => isRangedCapableWeapon(w)
      || ((w.magicDimension ?? 0) > 0 && !w.warMachine);
    const weapons = parseWeapons(attacker.weaponString || '');
    const bonus = rangeBonusAt(attacker, groundZones);
    const usable = weapons
      .map((w, i) => ({ w, i }))
      .filter(({ w }) => canUnitUseWeapon(attacker, w))
      .filter(({ w }) => !deckTarget || deckRangedWeapon(w))
      .filter(({ w }) => canWeaponAttack(w, attacker, target, bonus, structures, structureTemplates));
    const rider = units.find(u => u.attachedToUnitId === targetId && !u.isDeleted && u.attachedPosition === 'rider') ?? null;
    if (usable.length <= 1 && !rider) return false;
    const weaponIndex = defaultAttackWeaponIndex(attacker.activeWeaponIndex ?? 0, usable.map(u => u.i));
    setPendingAttackChoice({
      attacker,
      target,
      rider,
      weaponIndex,
      damageDiceCount: damageDiceCount(weapons[weaponIndex]?.damageDice ?? ''),
      mainTarget: 'rider',
    });
    return true;
  }, [units, alliances, groundZones, ships, structures, structureTemplates]);

  const confirmAttackChoice = useCallback(() => {
    const p = pendingAttackChoice;
    setPendingAttackChoice(null);
    if (!p) return;
    const weapons = parseWeapons(p.attacker.weaponString || '');
    const chosen = weapons[p.weaponIndex];
    void handleAttackRequest(p.attacker.id, p.target.id, {
      weaponIndex: p.weaponIndex,
      ...(chosen ? { damageDice: withDamageDiceCount(chosen.damageDice, p.damageDiceCount) } : {}),
      ...(p.rider ? { mainTarget: p.mainTarget } : {}),
    });
  }, [pendingAttackChoice, handleAttackRequest]);

  const cancelAttackChoice = useCallback(() => setPendingAttackChoice(null), []);

  return {
    pendingAttack,
    setPendingAttack,
    pendingAttackCap,
    setPendingAttackCap,
    pendingChargeAttack,
    setPendingChargeAttack,
    pendingChargeThrough,
    setPendingChargeThrough,
    pendingWeaponSwitch,
    confirmWeaponSwitch,
    cancelWeaponSwitch,
    pendingMountTarget,
    confirmMountTarget,
    cancelMountTarget,
    pendingAttackChoice,
    setPendingAttackChoice,
    offerAttackChoice,
    confirmAttackChoice,
    cancelAttackChoice,
    performAttack,
    performChargeEnd,
    finishChargeAfterAttack,
    performPursuits,
    handleAttackRequest,
    planSwoopDrop,
    performSwoopDrop,
    performClimbAttack,
  };
}
