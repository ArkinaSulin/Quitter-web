'use client';
// src/components/ScenarioMap/useMoveActions.ts
// Movement + formation + team + hero attach/swap handlers, and the auto-return
// to the primary ranged weapon. Owns the move-related soft-enforcement states
// (pendingMove, pendingFormation, hero attach/swap conversion + over-budget).
import { useCallback, useState } from 'react';
import { Unit, Hex, AllianceGroup, Formation, GroundEffect, getOrganizationLevel, hexDistance } from '@/types/gameProtocol';
import { computeReachableMap, isMoveAffordable, isHeroMoveAffordable, heroMovePerAction, computeChargeReachable, computeMoveBudget, computeMovePool, computeHeroMoveBudget, computeHeroMovePool, applyMoveCost, applyHeroMoveCost, isLooseUnit } from '@/packages/movement';
import { isFormationChangeAffordable } from '@/packages/movement';
import { computeEffectiveMovement, getFormationMultiplier } from '@/packages/units';
import { isUnitRouted } from '@/packages/morale';
import { allianceOf, sameAlliance, facingToward } from '@/packages/primitives';
import { isMeleeWeapon, isInAnyHostileKillZone, computeWeaponSwitchAc, canWeaponAttack, defaultAttackWeaponIndex } from '@/packages/combat';
import { modifierAmount } from '@/packages/effects';
import { unitIgnoresClimb, unitHasFeatherFall, rangeBonusAt } from '@/packages/effects';
import { areHexesAdjacent } from '@/packages/morale';
import { WITHDRAW_ACTION_COST } from '@/packages/movement';
import { parseWeapons, damageDiceCount } from '@/packages/units';
import { SubStep, UnitChange } from '@/packages/infra';
import { findAttachedHero, heroRideMoveStep } from '@/packages/units';
import { airOccupiedHexes, computeOccupiedHexes, computeThreatHexes, makeCostOfHex, makeBlockedEdge, makeChargeBlockedEdge, TerrainCosts, type ThreatShip } from '@/packages/world';
import { canFly, elevationSliderRange, carryRule, moveBudgetUnit, movePoolMode, parseClimbTo, rollFallDamage, isAirborne, flyMax, usesFlyPool, loosePassThroughHexes, friendlyAirPassThroughHexes, formationOrgLevels } from '@/packages/movement';
import { Walls, directionBetween, edgeRef } from '@/packages/movement';
import { MapStructures, doorPassThroughHexes, entryBreakFormation, standingMaxOrg, structureSurfaceAt, flightBlockedHexes, climbPlan, CLIMB_MP_PER_STEP, unitStandingSurface, groundFloorAt, structureDoorState, structureHasDoor, edgeStructureHeightBetween, structureElevation, structureClimbCostBetween, structureClimbPerStep10, crossedEdgeClimbPerStep10, climbDownQuote, isClimbingUnit, isHorizontalClimbMove, type FreePlacementOption } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';
import { ExecuteFn, routeUnit } from './routeUnit';
import { PendingMove, PendingFormation, PendingHeroAttachConversion, PendingAttachOverBudget } from './SoftEnforcementModals';
import { climbScatterStep } from './climbScatter';

/** A grounded drop off an adjacent lower surface: Climb down / Drop / Cancel. */
export interface PendingDescent {
  unit: Unit;
  targetHex: Hex;
  /** The unit's hex before the drop (for the pursue/reaction origin). */
  originHex: Hex;
  /** Fall height in feet (`originSurface - endSurface`). */
  feet: number;
  /** False for mounted units - they may only Drop or Cancel. */
  canClimb: boolean;
  /** Free-move: movement is free, so only Climb down is offered (never Drop). */
  noDrop?: boolean;
  /** The descended structure's MP per 10 ft (default 4) for the label. */
  perStep: number;
}

/** A plain drop onto a wall/structure with >=2 legal actions: a pick-one prompt. */
export interface PendingStructureAction {
  unit: Unit;
  targetHex: Hex;
  /** Legal actions (a subset of climb / pass / attack); always >=2 when raised. */
  actions: ('climb' | 'pass' | 'attack')[];
  /** A (hostile) unit garrisoning the structure hex, for climb-attack / attack. */
  occupant: Unit | null;
  structureName: string | null;
  /** The target is across a freestanding EDGE wall (climb OVER, not onto a hex). */
  edge?: boolean;
}

interface MoveActionsDeps {
  units: Unit[];
  displayUnits: Unit[];
  displayAlliances: Record<string, AllianceGroup>;
  alliances: Record<string, AllianceGroup>;
  formationsMap: Record<string, Formation>;
  freeMove: boolean;
  /** Scenario "Reactive archery": a threat/ZoC hex is a valid move destination
   *  only as the first step (stop before it). Off = may stop ON it. */
  archerReactionEnabled: boolean;
  /** Client drag-preview mode: `'one'` = one action's pool per drag (default);
   *  `'all'` = every remaining action. The executed move's reach matches. */
  movePreviewMode: 'one' | 'all';
  turnNumber: number;
  execute: ExecuteFn;
  addMessage: (msg: string, verboseText?: string) => void;
  addError: (msg: string, verboseText?: string) => void;
  unitMaxMP: (unit: Unit) => number;
  moveUnitRecorded: (unit: Unit, targetHex: Hex, cost: number, maxMP: number, attachedHero?: Unit | null, heroMaxMP?: number, description?: string, options?: { chained?: boolean; message?: string; verboseMessage?: string; stopInZoc?: boolean; breakToFormation?: string; elevation?: number; surface?: number }) => Promise<void>;
  moveUnitFree: (unit: Unit, targetHex: Hex, attachedHero?: Unit | null, breakToFormation?: string, elevation?: number) => Promise<void>;
  changeFormation: (unit: Unit, formation: string, formationsMap: Record<string, Formation>, surface?: number) => Promise<void>;
  attachHero: (hero: Unit, targetUnit: Unit, position: 'front' | 'back' | 'rider', heroMaxMP: number, cost?: number, isFree?: boolean) => Promise<void>;
  swapHeroPosition: (hero: Unit) => Promise<void>;
  offerReactionsFor: (mover: Unit) => void;
  pruneReactionOffers: () => void;
  weaponSelectedTurnRef: { current: Record<string, number> };
  setActiveHeroId: (id: string | null) => void;
  terrainCosts?: TerrainCosts;
  walls?: Walls;
  structures?: MapStructures;
  structureTemplates?: Record<string, StructureTemplate>;
  groundZones?: GroundEffect[];
  /** Grounded claw ships contributing melee ZoC threat hexes. */
  threatShips?: ThreatShip[];
  /** Visible ship hexes: blocks units from stacking with or passing through ships. */
  shipObstacles?: { ground: Set<string>; air: Set<string> };
  /** Late-bound opportunity-attack resolver (owned by useCombatActions, assigned
   *  via a ref to break the useMoveActions -> useCombatActions hook-order cycle). */
  pursuitsRef: { current: ((mover: Unit, originHex: Hex, destHex: Hex) => Promise<void>) | null };
  /** Boarding: the drop target contains a ship. Return true when handled (the
   *  normal move must not also happen). `cost`/`maxMP` are the validated path. */
  onBoardShip?: (unit: Unit, targetHex: Hex, cost: number, maxMP: number, isFree: boolean) => Promise<boolean>;
  /** Non-hero drop on a ship: attack when eligible. Return true when handled. */
  onAttackShip?: (unit: Unit, targetHex: Hex, cost: number, maxMP: number, isFree: boolean) => Promise<boolean>;
  /** Free-placement boarding; skips adjacency and same-elevation checks. */
  onBoardShipFree?: (unit: Unit, shipId: string) => Promise<void>;
  /** Resolve the valid levels/hosts at a free-placement hex. */
  buildFreePlacementOptions?: (args: {
    hex: Hex;
    isHero: boolean;
    canFly: boolean;
    team: string;
    excludeUnitId?: string;
    allowAnyUnit?: boolean;
    mountId?: string | null;
    mountName?: string | null;
    sizeCategory?: number;
  }) => FreePlacementOption[];
  /** Open the shared free-placement chooser. */
  requestFreePlacement?: (request: {
    title: string;
    subtitle?: string;
    options: FreePlacementOption[];
    onChoose: (option: FreePlacementOption) => void | Promise<void>;
  }) => void;
}

export function useMoveActions(deps: MoveActionsDeps) {
  const {
    units,
    displayUnits,
    displayAlliances,
    alliances,
    formationsMap,
    freeMove,
    archerReactionEnabled,
    movePreviewMode,
    turnNumber,
    execute,
    addMessage,
    addError,
    unitMaxMP,
    moveUnitRecorded,
    moveUnitFree,
    changeFormation,
    attachHero,
    swapHeroPosition,
    offerReactionsFor,
    pruneReactionOffers,
    weaponSelectedTurnRef,
    setActiveHeroId,
    terrainCosts,
    walls,
    structures,
    structureTemplates,
    groundZones,
    threatShips,
    shipObstacles,
    pursuitsRef,
    onBoardShip,
    onAttackShip,
    onBoardShipFree,
    buildFreePlacementOptions,
    requestFreePlacement,
  } = deps;

  const withShipObstacles = (occupied: Set<string>, flying: boolean): Set<string> => {
    const ships = flying ? shipObstacles?.air : shipObstacles?.ground;
    if (!ships || ships.size === 0) return occupied;
    const out = new Set(occupied);
    ships.forEach(key => out.add(key));
    return out;
  };  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [pendingDescent, setPendingDescent] = useState<PendingDescent | null>(null);
  const [pendingFormation, setPendingFormation] = useState<PendingFormation | null>(null);
  const [pendingHeroAttachConversion, setPendingHeroAttachConversion] = useState<PendingHeroAttachConversion | null>(null);
  const [pendingAttachOverBudget, setPendingAttachOverBudget] = useState<PendingAttachOverBudget | null>(null);
  const [pendingElevation, setPendingElevation] = useState<{
    unit: Unit;
    targetHex: Hex;
    cost: number;
    maxMP: number;
    attachedHero: Unit | null;
    heroMaxMP: number | undefined;
    breakToFormation: string | undefined;
    range: { min: number; max: number; defaultValue: number };
    /** Origin was airborne (a grounded origin taking off still pays fly points). */
    originAir: boolean;
    /** Walkable surface at the origin / destination hex (dynamic ground). */
    originSurface: number;
    endSurface: number;
    /** A ground unit already occupying the target hex (a flyer may hover above it). */
    occupant: Unit | null;
    /** The occupant is a hostile swoop target (the unified modal offers Swoop). */
    canSwoop: boolean;
    /** The occupant is hostile (the unified modal offers the attack choice). */
    isHostile: boolean;
    /** Selected weapon index for the occupant attack (defaults to the active one). */
    weaponIndex: number;
    /** Upcast: leading damage-die count for the chosen weapon. */
    damageDiceCount: number;
    /** Main target of a mounted pair (defaults to the rider). */
    mainTarget: 'mount' | 'rider';
  } | null>(null);
  const [pendingLeaveHero, setPendingLeaveHero] = useState<{ unit: Unit; targetHex: Hex; cost: number; maxMP: number; hero: Unit; heroMaxMP: number | undefined; breakToFormation: string | undefined; elevation: number } | null>(null);
  /** A non-flying hero detaching from an airborne host must fall (d6 per 10 ft). */
  const [pendingHeroFall, setPendingHeroFall] = useState<{ hero: Unit; elevation: number } | null>(null);
  /** A plain drop onto a structure with more than one legal action. */
  const [pendingStructureAction, setPendingStructureAction] = useState<PendingStructureAction | null>(null);

  /**
   * After a melee exchange (or a move that left all hostile kill zones), a unit
   * holding a melee weapon it auto-selected returns to its primary weapon (index
   * 0). Skips units the player manually switched this turn, and units still in a
   * hostile kill zone.
   */
  const maybeAutoReturnToRanged = useCallback(async (unit: Unit) => {
    if (isUnitRouted(unit)) return;
    const weapons = parseWeapons(unit.weaponString || '');
    const active = weapons[unit.activeWeaponIndex ?? 0];
    // Nothing to return: not holding a melee weapon, or already on the primary.
    if (!active || !isMeleeWeapon(active) || unit.activeWeaponIndex === 0) return;
    if (weaponSelectedTurnRef.current[unit.id] === turnNumber) return;
    if (isInAnyHostileKillZone(unit, displayUnits, displayAlliances)) return;
    const primary = weapons[0];
    if (!primary) return;
    // `currentAc` is only the shield-adjusted base; `ac` effects are derived
    // auras (effectiveAc), so a weapon switch never needs to rebase them.
    const ac = computeWeaponSwitchAc(unit, primary);
    const acChanges = ac !== unit.currentAc
      ? [{ field: 'currentAc', from: unit.currentAc, to: ac }]
      : [];
    await execute('WEAPON_SELECT', [{
      type: 'WEAPON_SELECT',
      description: `${unit.unitName} returned to ${primary.name}`,
      unitId: unit.id,
      changes: [
        { field: 'activeWeaponIndex', from: unit.activeWeaponIndex ?? 0, to: 0 },
        ...acChanges,
      ],
    }], `${unit.unitName} returned to ${primary.name}`);
  }, [displayUnits, displayAlliances, turnNumber, execute]);

  const performMove = useCallback(async (unit: Unit, targetHex: Hex, cost: number, overBudget: boolean, maxMP: number, attachedHero?: Unit | null, heroMaxMP?: number, breakToFormation?: string, elevation?: number, surface?: number) => {
    if (isHorizontalClimbMove(unit, targetHex, structures, structureTemplates)) {
      addError(`${unit.unitName} cannot climb horizontally along the wall - climb up or down first.`);
      return;
    }
    if (overBudget) {
      const actionNote = unit.isHero
        ? `${Math.ceil(cost / heroMovePerAction(maxMP))} action(s) at ${heroMovePerAction(maxMP)} MP/action`
        : `${Math.ceil(cost / Math.max(1, maxMP))} action(s)`;
      const heroNote = attachedHero
        ? `, ${attachedHero.unitName} has ${attachedHero.actionsAvailable} action(s) left`
        : '';
      addError(`${unit.unitName} moved over budget - path costs ${cost} MP (${actionNote}), but ${unit.unitName} has ${unit.actionsAvailable} action(s) left${heroNote}`);
    }
    // Movement alone never routs - only an attack (combat or a spell) can break
    // a unit's morale into a rout, even when threat drops morale to zero.
    // Entering a hostile kill zone ends the move: the leftover MP is spent.
    const stopInZoc = computeThreatHexes(units, unit.id, alliances, formationsMap, structures, structureTemplates, threatShips).has(`${targetHex.q},${targetHex.r}`);
    await moveUnitRecorded(unit, targetHex, cost, maxMP, attachedHero, heroMaxMP, undefined, { stopInZoc, breakToFormation, elevation, surface });
    // The unit may have left every hostile kill zone - return to its primary
    // ranged weapon (only reverts a melee weapon, and never a manual pick).
    await maybeAutoReturnToRanged(unit);
    // Opportunity fire: offer a reaction to any hostile archer whose weapon range
    // covers the move's end hex (the shared command-log listener does the same on
    // every client; this optimistic add is just for the mover's own snappiness).
    offerReactionsFor({ ...unit, hex: targetHex });
    pruneReactionOffers();
  }, [units, alliances, formationsMap, structures, structureTemplates, moveUnitRecorded, addError, maybeAutoReturnToRanged, offerReactionsFor, pruneReactionOffers]);

  // An attached hero dragged away separates from its host (drag-away = the only
  // way to detach) - the move's undo chain also undoes the separation.
  const finishHeroMove = useCallback(async (moved: Unit): Promise<void> => {
    if (!moved.attachedToUnitId) return;
    await execute('DETACH_HERO', [{
      type: 'DETACH_HERO',
      description: `${moved.unitName} moved away from its host`,
      unitId: moved.id,
      changes: [
        { field: 'attachedToUnitId', from: moved.attachedToUnitId, to: null },
        { field: 'attachedPosition', from: moved.attachedPosition, to: null },
      ],
    }], `${moved.unitName} moved away from its host`, { chained: true });
    setActiveHeroId(null);
  }, [execute, setActiveHeroId]);

  /**
   * The full consequence of a paid move: the MOVE itself (performMove already
   * runs auto-return + reactions), then the charge-distance tick, then the
   * drag-away hero detach. Both the normal drop AND the over-budget confirm
   * must run this - the confirm path used to call performMove alone, silently
   * skipping the charge tick and the detach (the intermittent "can't detach" /
   * "charge-over never offered" bugs).
   */
  const completeMove = useCallback(async (
    unit: Unit,
    targetHex: Hex,
    cost: number,
    overBudget: boolean,
    maxMP: number,
    attachedHero?: Unit | null,
    heroMaxMP?: number,
    breakToFormation?: string,
    elevation?: number,
    surface?: number,
  ): Promise<void> => {
    await performMove(unit, targetHex, cost, overBudget, maxMP, attachedHero, heroMaxMP, breakToFormation, elevation, surface);
    // Disengagement: a move that leaves a hostile kill zone provokes one melee
    // opportunity attack from each formed enemy whose kill zone was left (routed
    // retreats and the charge-over overrun use separate paths and are exempt).
    await pursuitsRef.current?.(unit, unit.hex, targetHex);
    // Track distance moved during this charge (2 hexes = full charge).
    if (unit.isCharging) {
      await execute('CHARGE', [{
        type: 'CHARGE',
        description: `${unit.unitName} advanced ${cost} hex(es) in its charge`,
        unitId: unit.id,
        changes: [{ field: 'chargeDistance', from: unit.chargeDistance, to: unit.chargeDistance + cost }],
      }], `${unit.unitName} advanced ${cost} hex(es) in its charge`, { chained: true });
    }
    await finishHeroMove(unit);
  }, [performMove, execute, finishHeroMove, pursuitsRef]);

  /**
   * Price/affordability for climbing down a wall (shared by the context-menu
   * action and the drag onto an adjacent lower hex). The per-step rate comes from
   * the climbed edge (a ladder's own cost), not the hex default.
   */
  const climbDownInfo = useCallback((unit: Unit) => {
    if (!isClimbingUnit(unit, structures, structureTemplates)) return null;
    const quote = climbDownQuote(unit, structures, structureTemplates);
    if (!quote) return null;
    const freeClimb = freeMove || unitIgnoresClimb(unit, groundZones);
    if (freeClimb || quote.perStep <= 0) return { ...quote, affordable: true };
    const budgetUnit = moveBudgetUnit(unit, 'ground');
    const maxMP = unitMaxMP(unit);
    const capacity = unit.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP);
    // Partial descents are legal: the item only needs one affordable 10-ft step.
    return { ...quote, affordable: capacity >= quote.perStep };
  }, [structures, structureTemplates, freeMove, groundZones, unitMaxMP]);

  /**
   * Climb / hang movement. A climbing unit stays in its pre-climb hex; only its
   * elevation changes. Up = drop on the target hex (`climbTo`); down = drop on the
   * bottom of its own hex. Costs 4 MP per 10 ft; when the climb can't finish (out
   * of MP) or the target is occupied, the unit HANGS at the height reached.
   */
  const handleClimbMove = useCallback(async (unit: Unit, targetHex: Hex, originSurface: number, overBudget = false) => {
    const maxMP = unitMaxMP(unit);
    const budgetUnit = moveBudgetUnit(unit, 'ground');
    const curElev = unit.elevation ?? originSurface;
    const climbTarget = parseClimbTo(unit.climbTo);
    const descend = !!climbTarget && targetHex.q === unit.hex.q && targetHex.r === unit.hex.r;
    const ascendTarget = climbTarget ?? targetHex;
    // A mover's own `ignore_climb` effect (or free-move) waives the whole climb -
    // the mover still climbs (elevation bookkeeping intact) but pays no MP.
    // (`ignore_climb` is a UNIT/zone effect now - not a structure one; a structure's
    // free climb is a `mp_*` of 0, handled by `structureClimbCostBetween`.)
    const freeClimb = freeMove || unitIgnoresClimb(unit, groundZones);
    const budget = freeClimb ? Number.POSITIVE_INFINITY
      : (unit.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP));
    const spendMp = (cost: number): { movementPointsAvailable: number; actionsAvailable: number } =>
      freeClimb
        ? { movementPointsAvailable: unit.movementPointsAvailable, actionsAvailable: unit.actionsAvailable }
        : (unit.isHero ? applyHeroMoveCost(budgetUnit, cost, maxMP) : applyMoveCost(budgetUnit, cost, maxMP));
    // Soft gate - the SAME as a normal move: a climb that needs more MP/actions
    // than the unit has asks first (the shared over-budget confirm) rather than
    // hard-blocking. Returns false when affordable (partial climbs just hang).
    const unaffordable = (cost: number): boolean =>
      !freeClimb && cost > 0 &&
      (unit.isHero ? !isHeroMoveAffordable(budgetUnit, cost, maxMP) : !isMoveAffordable(budgetUnit, cost, maxMP));
    const gateClimb = (cost: number): boolean => {
      if (!unaffordable(cost)) return false;
      if (!overBudget) {
        setPendingMove({ unit, targetHex, cost, climb: { originSurface } });
        return true;
      }
      addError(`${unit.unitName} climbed over budget - MP/actions may go negative`);
      return false;
    };
    const attachedHero = units.find(u => u.attachedToUnitId === unit.id && !u.isDeleted) ?? null;

    const run = async (changes: UnitChange[], desc: string) => {
      const scatter = climbScatterStep(unit);
      const subSteps: SubStep[] = [
        ...(scatter ? [scatter] : []),
        { type: 'MOVE', description: desc, unitId: unit.id, changes },
      ];
      const elevChange = changes.find(c => c.field === 'elevation');
      const hexChange = changes.find(c => c.field === 'hex');
      if (attachedHero && elevChange) {
        const heroChanges: UnitChange[] = [];
        if (hexChange) heroChanges.push({ field: 'hex', from: { ...attachedHero.hex }, to: { ...(hexChange.to as Hex) } });
        heroChanges.push({ field: 'elevation', from: attachedHero.elevation ?? 0, to: elevChange.to });
        subSteps.push({ type: 'MOVE', description: `${attachedHero.unitName} climbs with ${unit.unitName}`, unitId: attachedHero.id, changes: heroChanges });
      }
      await execute('MOVE', subSteps, desc);
    };

    // IN-PLACE: drop / Climb down on the unit's own hex while hanging -> return
    // to the origin surface. Also covers units elevated above the surface with no
    // `climbTo` marker (Air placement, structure removed under them).
    // `perStep` = the structure's DB MP per 10 ft (default 4).
    if (targetHex.q === unit.hex.q && targetHex.r === unit.hex.r) {
      const delta = originSurface - curElev;
      const totalSteps = Math.max(0, Math.round(Math.abs(delta) / 10));
      if (totalSteps <= 0) { addMessage(`${unit.unitName} is already there`); return; }
      const ascending = delta > 0;
      const ownInst = structures?.[`${unit.hex.q},${unit.hex.r}`];
      const ownT = ownInst ? structureTemplates?.[ownInst.templateId] : undefined;
      const perStep = climbDownQuote(unit, structures, structureTemplates, originSurface)?.perStep
        ?? structureClimbPerStep10(ownT, ownInst, { isMounted: !!(unit.mountId || unit.mountName) });
      const afford = perStep <= 0 ? totalSteps : Math.min(totalSteps, Math.floor(budget / perStep));
      // Over-budget gate (uniform with a move); can't afford even one step -> still confirm.
      if (afford > 0 ? gateClimb(afford * perStep) : gateClimb(perStep)) return;
      const steps = afford > 0 ? afford : (perStep > 0 ? 1 : 0);
      if (steps <= 0) { addMessage(`${unit.unitName} has no movement to ${ascending ? 'climb up' : 'climb down'}`); return; }
      const spend = spendMp(steps * perStep);
      const dir = ascending ? 1 : -1;
      let newElev = curElev + dir * steps * 10;
      let climbTo = unit.climbTo ?? null;
      if (newElev === originSurface) {
        const occupied = units.some(u => u.id !== unit.id && !u.isDeleted && !u.attachedToUnitId && (u.elevation ?? 0) === originSurface && u.hex.q === unit.hex.q && u.hex.r === unit.hex.r);
        // Hover one step SHORT of the occupied surface (below when climbing up,
        // above when climbing down).
        if (occupied) newElev = originSurface - dir * 10;
        else climbTo = null;
      }
      await run([
        { field: 'elevation', from: curElev, to: newElev },
        { field: 'climbTo', from: unit.climbTo ?? null, to: climbTo },
        { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: spend.movementPointsAvailable },
        ...(spend.actionsAvailable !== unit.actionsAvailable ? [{ field: 'actionsAvailable', from: unit.actionsAvailable, to: spend.actionsAvailable }] : []),
      ], `${unit.unitName} climbs ${ascending ? 'up' : 'down'} ${steps * 10} ft`);
      return;
    }

    // TARGET: climb toward `tHex` (the drop target, or the in-progress target).
    // `parseClimbTo` yields only {q,r}, so rebuild the full hex (with `s`) before
    // it is written to the units table (hex_s is NOT NULL). `diff` may be + (up
    // onto a higher surface) or - (DOWN off a higher surface onto this one).
    const tHex: Hex = climbTarget
      ? { q: climbTarget.q, r: climbTarget.r, s: -climbTarget.q - climbTarget.r }
      : targetHex;
    const endSurface = structureSurfaceAt(tHex, structures, structureTemplates);
    const diff = endSurface - originSurface;
    if (diff === 0) { addMessage(`${unit.unitName} cannot climb there`); return; }
    const ascending = diff > 0;
    // Steps are anchored at `originSurface` (the climb's top or bottom).
    const doneSteps = ascending
      ? Math.max(0, Math.round((curElev - originSurface) / 10))
      : Math.max(0, Math.round((originSurface - curElev) / 10));
    const targetOccupied = units.some(u => u.id !== unit.id && !u.isDeleted && !u.attachedToUnitId && (u.elevation ?? 0) === endSurface && u.hex.q === tHex.q && u.hex.r === tHex.r);
    // The structure being climbed is the HIGHER one: the target hex when ascending,
    // the origin hex when descending. ASCENDING, a crossed EDGE structure OVERRIDES
    // the destination hex structure (mirrors structureStepClimb) - so a ladder's
    // per-10-ft cost (e.g. 0) applies to the climb, not the hex structure's.
    const isMountedNow = !!(unit.mountId || unit.mountName);
    let perStep: number;
    if (ascending) {
      const destInst = structures?.[`${tHex.q},${tHex.r}`];
      perStep = crossedEdgeClimbPerStep10(unit.hex, tHex, structures, structureTemplates, { isMounted: isMountedNow })
        ?? structureClimbPerStep10(destInst ? structureTemplates?.[destInst.templateId] : undefined, destInst, { isMounted: isMountedNow });
    } else {
      const oInst = structures?.[`${unit.hex.q},${unit.hex.r}`];
      // A crossed edge structure overrides the origin hex's per-step in BOTH
      // directions (a ladder's descent costs the ladder, not the rampart).
      perStep = crossedEdgeClimbPerStep10(unit.hex, tHex, structures, structureTemplates, { isMounted: isMountedNow })
        ?? structureClimbPerStep10(oInst ? structureTemplates?.[oInst.templateId] : undefined, oInst, { isMounted: isMountedNow });
    }
    const plan = climbPlan(Math.abs(diff), budget, doneSteps, targetOccupied, perStep);
    if (plan.atTop) { addMessage(`${unit.unitName} is already ${ascending ? 'at the top' : 'down'}`); return; }
    // Over-budget gate (uniform with a move): if the climb can't be paid it asks first
    // (may go negative) - and a climb the unit can't even afford one step for still
    // offers the confirm (one step) rather than hard-refusing.
    if (plan.steps > 0 ? gateClimb(plan.cost) : gateClimb(perStep)) return;
    const steps = plan.steps > 0 ? plan.steps : (perStep > 0 ? 1 : 0);
    if (steps <= 0) { addMessage(`${unit.unitName} has no movement to ${ascending ? 'climb' : 'climb down'}`); return; }
    const spend = spendMp(steps * perStep);
    const newElevSteps = doneSteps + steps;
    const newElev = ascending ? originSurface + newElevSteps * 10 : originSurface - newElevSteps * 10;
    const complete = newElevSteps >= Math.max(1, Math.round(Math.abs(diff) / 10)) && !targetOccupied;
    await run([
      ...(complete ? [{ field: 'hex', from: { ...unit.hex }, to: { ...tHex } }] : []),
      { field: 'elevation', from: curElev, to: complete ? endSurface : newElev },
      { field: 'climbTo', from: unit.climbTo ?? null, to: complete ? null : `${tHex.q},${tHex.r}` },
      { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: spend.movementPointsAvailable },
      ...(spend.actionsAvailable !== unit.actionsAvailable ? [{ field: 'actionsAvailable', from: unit.actionsAvailable, to: spend.actionsAvailable }] : []),
    ], complete
      ? (ascending ? `${unit.unitName} climbs over onto (${tHex.q}, ${tHex.r})` : `${unit.unitName} climbs down onto (${tHex.q}, ${tHex.r})`)
      : `${unit.unitName} climbs ${ascending ? 'to' : 'down to'} ${newElev} ft`);
    // A COMPLETED DESCENT moves the unit off the structure onto the target hex -
    // provoke archer reactions (and the pursue gate, which skips a raised origin)
    // exactly like a move. Ascents keep their existing (reaction-free) behavior.
    if (complete && !ascending) {
      offerReactionsFor({ ...unit, hex: { ...tHex } });
      pruneReactionOffers();
      await pursuitsRef.current?.(unit, unit.hex, tHex);
    }
  }, [units, structures, structureTemplates, unitMaxMP, execute, addMessage, freeMove, groundZones, offerReactionsFor, pruneReactionOffers, pursuitsRef, setPendingMove]);

  /**
   * Climb down off the wall onto an adjacent lower, empty hex. Used when the
   * unit's own base is blocked (a friendly standing under the climber) or the
   * player deliberately steps off. Follows the climb rule: descend as many
   * affordable 10-ft steps as the budget allows; a partial descent hangs in the
   * own hex and retargets `climbTo` so the next action continues.
   */
  const handleClimbDownTo = useCallback(async (unit: Unit, targetHex: Hex) => {
    const destSurface = structureSurfaceAt(targetHex, structures, structureTemplates);
    const quote = climbDownQuote(unit, structures, structureTemplates, destSurface);
    if (!quote) { addMessage(`${unit.unitName} is already down`); return; }
    const occupied = units.some(u =>
      u.id !== unit.id && !u.isDeleted && !u.attachedToUnitId &&
      (u.elevation ?? 0) === destSurface && u.hex.q === targetHex.q && u.hex.r === targetHex.r,
    );
    if (occupied) { addMessage(`${unit.unitName} cannot climb down there - the hex is occupied`); return; }

    const freeClimb = freeMove || unitIgnoresClimb(unit, groundZones);
    const maxMP = unitMaxMP(unit);
    const budgetUnit = moveBudgetUnit(unit, 'ground');
    const perStep = freeClimb ? 0 : quote.perStep;
    const capacity = freeClimb ? Number.POSITIVE_INFINITY
      : (unit.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP));
    const steps = perStep <= 0 ? quote.steps : Math.min(quote.steps, Math.floor(capacity / perStep));
    if (steps <= 0) {
      addError(`${unit.unitName} cannot climb down - needs ${quote.perStep} MP for one 10-ft step but only ${capacity} MP/action capacity remains`);
      return;
    }
    const cost = steps * perStep;
    const complete = steps >= quote.steps;
    const spend = cost <= 0
      ? { movementPointsAvailable: unit.movementPointsAvailable, actionsAvailable: unit.actionsAvailable }
      : (unit.isHero ? applyHeroMoveCost(budgetUnit, cost, maxMP) : applyMoveCost(budgetUnit, cost, maxMP));
    const curElev = unit.elevation ?? 0;
    const newElev = complete ? destSurface : curElev - steps * 10;

    const scatter = climbScatterStep(unit);
    const attachedHero = units.find(u => u.attachedToUnitId === unit.id && !u.isDeleted) ?? null;
    const desc = complete
      ? `${unit.unitName} climbs down onto (${targetHex.q}, ${targetHex.r})`
      : `${unit.unitName} climbs down to ${newElev} ft`;
    const subSteps: SubStep[] = [
      ...(scatter ? [scatter] : []),
      {
        type: 'MOVE',
        description: desc,
        unitId: unit.id,
        changes: [
          ...(complete ? [{ field: 'hex' as const, from: { ...unit.hex }, to: { ...targetHex } }] : []),
          { field: 'elevation', from: curElev, to: newElev },
          { field: 'climbTo', from: unit.climbTo ?? null, to: complete ? null : `${targetHex.q},${targetHex.r}` },
          { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: spend.movementPointsAvailable },
          ...(spend.actionsAvailable !== unit.actionsAvailable
            ? [{ field: 'actionsAvailable' as const, from: unit.actionsAvailable, to: spend.actionsAvailable }]
            : []),
        ],
      },
    ];
    if (attachedHero) {
      subSteps.push({
        type: 'MOVE',
        description: `${attachedHero.unitName} climbs down with ${unit.unitName}`,
        unitId: attachedHero.id,
        changes: [
          ...(complete ? [{ field: 'hex' as const, from: { ...attachedHero.hex }, to: { ...targetHex } }] : []),
          { field: 'elevation', from: attachedHero.elevation ?? 0, to: newElev },
        ],
      });
    }
    await execute('MOVE', subSteps, desc);
    if (complete) {
      // A completed descent is a move: archer reactions fire; the pursue gate
      // skips a raised origin.
      offerReactionsFor({ ...unit, hex: { ...targetHex } });
      pruneReactionOffers();
      await pursuitsRef.current?.(unit, unit.hex, targetHex);
    }
  }, [units, structures, structureTemplates, freeMove, groundZones, unitMaxMP, execute, addMessage, addError, offerReactionsFor, pruneReactionOffers, pursuitsRef]);

  const handleUnitMove = useCallback(async (unitId: string, targetHex: Hex, entry: 'ground' | 'climb' = 'ground', skipPrompt = false) => {
    const unit = units.find(u => u.id === unitId);
    if (!unit) return;

    // A deployed war machine cannot move; the crew must first leave deployed form
    // by changing to Open Order or Scattered (or be scattered/routed by the enemy).
    if (unit.deployedWarMachine && !freeMove) {
      addError(`${unit.unitName} is a deployed war machine and cannot move - change formation to Open Order or Scattered first.`);
      return;
    }

    // A non-flying hero detaching from an AIRBORNE host cannot glide: it simply
    // falls. It drops on its own (host's) hex - if a ground unit already occupies
    // that hex it cannot land. A flying hero is exempt (normal elevation modal).
    // Under FREE MOVE the DM detaches freely (no fall prompt / occupancy refusal) -
    // the free-move path below handles the drop (attach to a friendly, else float).
    if (!freeMove && unit.attachedToUnitId && (unit.elevation ?? 0) > 0 && !canFly(unit)) {
      const below = units.find(u =>
        u.id !== unit.id && !u.isDeleted && !u.attachedToUnitId &&
        (u.elevation ?? 0) <= 0 && u.hex.q === unit.hex.q && u.hex.r === unit.hex.r && u.hex.s === unit.hex.s,
      );
      if (below) {
        addError(`${unit.unitName} cannot dismount - ${below.unitName} occupies the hex below`);
        return;
      }
      setPendingHeroFall({ hero: unit, elevation: unit.elevation ?? 0 });
      return;
    }

    // Attached heroes dismount only onto an adjacent hex (same-hex detach is
    // still allowed); this aligns detach with attach and ship disembark.
    if (
      unit.attachedToUnitId &&
      (unit.hex.q !== targetHex.q || unit.hex.r !== targetHex.r) &&
      !areHexesAdjacent(unit.hex, targetHex)
    ) {
      addError(`${unit.unitName} must dismount to an adjacent hex.`);
      return;
    }

    // A host dragging with an attached hero moves the combined unit: the hero
    // shares the move cost (its own MP/actions) and its hex follows the host.
    // The hero itself (attached) is a drag-away detach, not a combined move.
    const attachedHero = unit.attachedToUnitId ? undefined : units.find(u => u.attachedToUnitId === unit.id && !u.isDeleted);
    const heroMax = attachedHero ? unitMaxMP(attachedHero) : undefined;
    // A RIDER rides free: the mount's MP is the sole budget; the rider's MP still
    // drains proportionally (tracked) but never limits the move.
    const isRider = !!attachedHero && attachedHero.attachedPosition === 'rider';
    // Dynamic ground: a unit is FLYING when its elevation exceeds the surface it
    // stands on (a garrison at elevation == a platform's surface moves on the
    // ground). The move draws from the FLY pool while airborne, else the ground
    // pool; the preview/budget is chosen by ORIGIN surface. The mover's OWN floor
    // (`unitStandingSurface`): 0 at ground level, else the hex's structure surface.
    const originSurface = unitStandingSurface(unit, structures, structureTemplates);
    // A GROUND entry lands on the destination's GROUND floor (0 for a doorway of an
    // open/broken-door structure, else the hex's structure top - which the
    // different-surface guard below rejects, so you must Climb instead).
    const endSurface = entry === 'climb'
      ? structureSurfaceAt(targetHex, structures, structureTemplates)
      : groundFloorAt(targetHex, structures, structureTemplates);
    const flying = isAirborne(unit.elevation, originSurface);

    // A drop where more than one structure action is legal asks the player first
    // (Climb / Pass door). Exactly one legal action auto-resolves; a plain ground
    // move (no structure) is unaffected.
    if (!skipPrompt && !freeMove && entry === 'ground' && !flying && !unit.isCharging && !unit.attachedToUnitId && !unit.climbTo && areHexesAdjacent(unit.hex, targetHex)) {
      const inst = structures?.[`${targetHex.q},${targetHex.r}`];
      const t = inst ? structureTemplates?.[inst.templateId] : undefined;
      // The destination top (a hex structure's surface). Ascent (top > origin) is
      // handled by the climb path below; descent by the descent modal; only a LEVEL
      // crossing with a wall is a climb-over.
      const destTop = structureSurfaceAt(targetHex, structures, structureTemplates);
      if (inst && t && t.anchor === 'hex') {
        const top = structureElevation(t, inst);
        const canClimb = !unit.mountId && !unit.mountName && top > originSurface;
        // A "pass through the door" option needs a REAL door (open/broken) - an empty
        // door pool (door_hp = 0) is not a door.
        const canPass = structureHasDoor(t) && structureDoorState(inst, t).openOrBroken;
        if (canClimb && canPass) {
          setPendingStructureAction({ unit, targetHex, actions: ['climb', 'pass'], occupant: null, structureName: t.name });
          return;
        }
      }
      // A FREESTANDING edge wall between two LEVEL hexes: offer Climb over (and Pass
      // door when a real door is open). Ascent/descent onto/off a different surface
      // never raises this (the climb/descent paths handle them).
      const edgeH = edgeStructureHeightBetween(unit.hex, targetHex, structures, structureTemplates);
      if (edgeH > originSurface && destTop === originSurface && !unit.mountId && !unit.mountName) {
        const eDir = directionBetween(unit.hex, targetHex);
        const eRef = eDir >= 0 ? edgeRef(unit.hex.q, unit.hex.r, eDir) : null;
        const eInst = eRef ? structures?.[eRef.key] : undefined;
        const eT = eInst ? structureTemplates?.[eInst.templateId] : undefined;
        const doorOpen = !!(eInst && eT && structureHasDoor(eT) && structureDoorState(eInst, eT).openOrBroken);
        const actions: ('climb' | 'pass')[] = ['climb'];
        if (doorOpen) actions.push('pass');
        setPendingStructureAction({ unit, targetHex, actions, occupant: null, structureName: eT?.name ?? null, edge: true });
        return;
      }
    }
    // Explicit Climb: scale the target's structure.
    if (entry === 'climb') { await handleClimbMove(unit, targetHex, originSurface); return; }
    // A GROUNDED move onto a same-or-lower surface steps the unit down to that
    // surface (stepping off a wall/tower lowers its elevation instead of leaving
    // it floating at the old height). Ascending moves are handled by the climb
    // action; a flyer keeps its chosen altitude.
    const descendElev = !flying && endSurface <= originSurface ? endSurface : undefined;
    const originMax = flying ? (unit.flySpeed ?? 0) : unitMaxMP(unit);
    const unitBudget = moveBudgetUnit(unit, flying ? 'fly' : 'ground');
    // Air occupancy for a fly move: other flyers + structure hexes whose TOP is
    // above the flyer's height (it can't pass them at this elevation). The drop
    // DESTINATION is kept reachable so the elevation modal can clear it (checked
    // on confirm); blocked intermediate hexes are avoided.
    const flyOccupied = withShipObstacles(airOccupiedHexes(units, unitId, h => structureSurfaceAt(h, structures, structureTemplates)), true);
    for (const k of Array.from(flightBlockedHexes(structures, structureTemplates, unit.elevation ?? 0, `${targetHex.q},${targetHex.r}`))) flyOccupied.add(k);
    // Friendly pass-through: a pass-eligible mover may TRAVERSE pass-eligible
    // friendly hexes (Open Order/Scattered/Routed, or a hero <= Large) - never
    // stop on them (the search excludes pass hexes from its results -> no stacking).
    const loosePass = loosePassThroughHexes(units, unit, formationsMap, alliances, flying ? 'fly' : 'ground', originSurface, h => structureSurfaceAt(h, structures, structureTemplates));
    // Airborne friendly units may always be crossed (never landed on), regardless
    // of their formation: the air slot only blocks a STOP.
    if (flying) for (const k of Array.from(friendlyAirPassThroughHexes(units, unit, alliances, h => structureSurfaceAt(h, structures, structureTemplates)))) loosePass.add(k);

    // Climb / hang movement (mounted units cannot climb). A climbing unit moves
    // linearly: up toward `climbTo`, down on its own hex, or - when its own base
    // is blocked - climbing down onto an adjacent EMPTY lower hex. A grounded
    // non-mounted unit dropped on an adjacent HIGHER-surface hex climbs instead.
    if (isClimbingUnit(unit, structures, structureTemplates)) {
      if (unit.mountId || unit.mountName) { addMessage(`${unit.unitName} (mounted) cannot climb`); return; }
      const t = parseClimbTo(unit.climbTo);
      const down = targetHex.q === unit.hex.q && targetHex.r === unit.hex.r;
      if (t && targetHex.q === t.q && targetHex.r === t.r) {
        // The recorded target: continue UP when it is higher, otherwise it is a
        // retargeted descent (a partial climb-down) - finish onto that hex.
        if (structureSurfaceAt(t, structures, structureTemplates) > originSurface) {
          await handleClimbMove(unit, targetHex, originSurface);
        } else {
          await handleClimbDownTo(unit, targetHex);
        }
        return;
      }
      if (down) { await handleClimbMove(unit, targetHex, originSurface); return; }
      // Adjacent lower empty hex = climb down onto it (hard affordability gate
      // inside). Anything else is still an illegal horizontal wall move.
      if (areHexesAdjacent(unit.hex, targetHex)) {
        const targetSurface = structureSurfaceAt(targetHex, structures, structureTemplates);
        if (targetSurface < (unit.elevation ?? 0)) { await handleClimbDownTo(unit, targetHex); return; }
      }
      addError(`${unit.unitName} cannot climb horizontally along the wall - climb up or down first.`);
      return;
    }
    if (!freeMove && !flying && !unit.isCharging && !unit.mountId && !unit.mountName && !unit.attachedToUnitId && endSurface > originSurface && areHexesAdjacent(unit.hex, targetHex)) {
      await handleClimbMove(unit, targetHex, originSurface);
      return;
    }
    // A grounded, non-flyable unit dropped on an ADJACENT LOWER surface steps off
    // the edge: prompt Climb down / Drop / Cancel (elevation only ever changes
    // across an adjacent edge). This runs under free-move too (movement is free,
    // but the height-change choice is still part of moving); under free-move only
    // Climb down is offered (never Drop).
    if (!freeMove && !flying && !unit.isCharging && !unit.attachedToUnitId && !canFly(unit)
        && endSurface < originSurface && areHexesAdjacent(unit.hex, targetHex)) {
      const ownInst = structures?.[`${unit.hex.q},${unit.hex.r}`];
      const ownT = ownInst ? structureTemplates?.[ownInst.templateId] : undefined;
      // A crossed edge structure overrides the hex structure's per-step (mirrors
      // structureStepClimb / the ascent path), in both directions.
      const isMountedNow = !!(unit.mountId || unit.mountName);
      setPendingDescent({
        unit, targetHex,
        originHex: { ...unit.hex },
        feet: originSurface - endSurface,
        canClimb: !unit.mountId && !unit.mountName,
        noDrop: freeMove,
        perStep: crossedEdgeClimbPerStep10(unit.hex, targetHex, structures, structureTemplates, { isMounted: isMountedNow })
          ?? structureClimbPerStep10(ownT, ownInst, { isMounted: isMountedNow }),
      });
      return;
    }
    // A move may not end on a different surface without the adjacent edge
    // transition - you must move on/off the edge first, then continue.
    if (!flying && !freeMove && !unit.climbTo && !canFly(unit) && !unit.attachedToUnitId && endSurface !== originSurface) {
      addMessage(`${unit.unitName} must move onto/off the structure edge first - (${targetHex.q}, ${targetHex.r}) is at a different height`);
      return;
    }

    // Charging units may only move through their charge corridor (a formed unit's
    // front wedge, a loose unit's all-direction cone), cannot enter broken terrain
    // (painted MP cost > 1), and are stopped by enemy kill zones (a threat hex may
    // be the final step, but is never passed through). A swooping flyer charges on
    // the air layer (over terrain/walls, air-occupied only).
    const waiveClimb = unitIgnoresClimb(unit, groundZones);
    if (unit.isCharging) {
      const occupied = flying ? flyOccupied : withShipObstacles(computeOccupiedHexes(units, unitId, originSurface), false);
      const threatHexes = computeThreatHexes(units, unitId, alliances, formationsMap, structures, structureTemplates, threatShips);
      const maxMP = originMax;
      const mounted = !!unit.mountId || !!unit.mountName;
      // A loose (facing-less) unit - e.g. a hero - has no front of its own, so its
      // wedge is aimed at the target hex; a formed unit keeps its own facing.
      const loose = isLooseUnit(unit, formationsMap[unit.currentFormation]);
      const facing = loose ? facingToward(unit.hex, targetHex) : unit.facing;
      const chargeReach = computeChargeReachable(
        { hex: unit.hex, facing }, occupied, maxMP,
        flying ? undefined : makeCostOfHex(terrainCosts, walls, { structures, templates: structureTemplates, isMounted: mounted, waiveClimb }),
        flying ? undefined : makeChargeBlockedEdge(walls, { structures, templates: structureTemplates, zones: groundZones, orgLevel: getOrganizationLevel(unit.currentFormation), isMounted: mounted, surface: originSurface }),
        threatHexes,
        archerReactionEnabled,
      );
      const cost = chargeReach.get(`${targetHex.q},${targetHex.r}`);
      if (!cost) {
        addMessage(`${unit.unitName} cannot move there - outside the charge route`);
        return;
      }
      const overBudget = !isMoveAffordable(unitBudget, cost, maxMP) || (attachedHero && heroMax && !isRider ? (attachedHero.isHero ? !isHeroMoveAffordable(attachedHero, cost, heroMax) : !isMoveAffordable(attachedHero, cost, heroMax)) : false);
      if (overBudget) {
        setPendingMove({ unit, targetHex, cost, attachedHero });
        return;
      }
      await completeMove(unit, targetHex, cost, false, maxMP, attachedHero, heroMax, undefined, descendElev, originSurface);
      return;
    }

    if (freeMove) {
      // A hero already attached to a unit keeps the existing detach/attach
      // behavior; the chooser handles independent tokens.
      if (unit.attachedToUnitId) {
        const occupant = units.find(u =>
          u.id !== unitId && !u.isDeleted && !u.attachedToUnitId &&
          u.hex.q === targetHex.q && u.hex.r === targetHex.r &&
          (u.elevation ?? 0) === (unit.elevation ?? 0));
        if (occupant) {
          if (sameAlliance(unit.team, occupant.team, alliances)) {
            const mountOk = occupant.isHero && !unit.mountId && !unit.mountName && !occupant.mountId && !occupant.mountName
              && (occupant.sizeCategory || 100) > (unit.sizeCategory || 100)
              && !units.some(h => h.attachedToUnitId === occupant.id && !h.isDeleted);
            const position: 'rider' | 'back' = mountOk ? 'rider' : 'back';
            await finishHeroMove(unit);   // detach (DETACH_HERO)
            await attachHero(unit, occupant, position, unitMaxMP(unit), 1, true);
            addMessage(`${unit.unitName} attached to ${occupant.unitName} (${position})`);
            return;
          }
          await finishHeroMove(unit);     // hostile: detach, stay floating for the DM
          addMessage(`${unit.unitName} detached - cannot land on ${occupant.unitName}; resolve it (Drop to ground)`);
          return;
        }
      }

      const targetTop = structureSurfaceAt(targetHex, structures, structureTemplates);
      const raisedTarget = targetTop > 0;

      if (!unit.attachedToUnitId) {
        const options = buildFreePlacementOptions?.({
          hex: targetHex,
          isHero: unit.isHero,
          canFly: canFly(unit),
          team: unit.team,
          excludeUnitId: unit.id,
          allowAnyUnit: false,
          mountId: unit.mountId,
          mountName: unit.mountName,
          sizeCategory: unit.sizeCategory,
        }) ?? [];
        if (options.length === 0) {
          addMessage(`${unit.unitName}: no free level at (${targetHex.q}, ${targetHex.r})`);
          return;
        }

        const applyChoice = async (option: FreePlacementOption) => {
          if (option.kind === 'board' && option.shipId) {
            await onBoardShipFree?.(unit, option.shipId);
            return;
          }
          if ((option.kind === 'attach' || option.kind === 'ride') && option.hostId) {
            const host = units.find(u => u.id === option.hostId);
            if (!host) return;
            await attachHero(unit, host, option.position ?? 'back', unitMaxMP(unit), 1, true);
            addMessage(`${unit.unitName} ${option.kind === 'ride' ? 'rides' : 'attaches to'} ${host.unitName}`);
            return;
          }
          if (option.kind === 'air') {
            const groundOccupied = units.some(u => u.id !== unitId && !u.isDeleted && !u.attachedToUnitId && (u.elevation ?? 0) === endSurface && u.hex.q === targetHex.q && u.hex.r === targetHex.r);
            const range = elevationSliderRange(unit.elevation ?? 0, hexDistance(unit.hex, targetHex), groundOccupied, endSurface);
            const rangeWithTop = raisedTarget
              ? {
                ...range,
                max: Math.max(range.max, targetTop),
                defaultValue: Math.min(
                  Math.max(range.min, targetTop),
                  Math.max(range.max, targetTop),
                ),
              }
              : range;
            setPendingElevation({ unit, targetHex, cost: 0, maxMP: unit.flySpeed ?? 0, attachedHero: attachedHero ?? null, heroMaxMP: heroMax, breakToFormation: undefined, range: rangeWithTop, originAir: flying, originSurface, endSurface, occupant: null, canSwoop: false, isHostile: false, weaponIndex: unit.activeWeaponIndex ?? 0, damageDiceCount: damageDiceCount(parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0]?.damageDice ?? ''), mainTarget: 'rider' });
            return;
          }
          const breakToFormation = flying ? undefined : (entryBreakFormation(unit.hex, targetHex, unit.currentFormation, structures, structureTemplates, groundZones) ?? undefined);
          await moveUnitFree(unit, targetHex, attachedHero, breakToFormation, option.elevation ?? 0);
          await maybeAutoReturnToRanged(unit);
          offerReactionsFor({ ...unit, hex: targetHex });
          pruneReactionOffers();
          await finishHeroMove(unit);
        };

        if (options.length === 1 || !requestFreePlacement) {
          await applyChoice(options[0]);
          return;
        }
        requestFreePlacement({
          title: `Place ${unit.unitName}`,
          subtitle: `(${targetHex.q}, ${targetHex.r})`,
          options,
          onChoose: applyChoice,
        });
        return;
      }

      const shipDropKey = `${targetHex.q},${targetHex.r}`;
      const targetIsShip = !!shipObstacles
        && (shipObstacles.ground.has(shipDropKey) || shipObstacles.air.has(shipDropKey));
      if (targetIsShip) {
        if (await onBoardShip?.(unit, targetHex, 0, unitMaxMP(unit), true)) return;
        if (await onAttackShip?.(unit, targetHex, 0, unitMaxMP(unit), true)) return;
        addMessage(`${unit.unitName} cannot enter ${targetHex.q}, ${targetHex.r} - ship occupied`);
        return;
      }

      // Attached-hero fallthrough keeps the existing occupancy / flyer / move
      // behavior (detach is handled above).
      const occupied = flying
        ? flyOccupied
        : withShipObstacles(computeOccupiedHexes(units, unitId, raisedTarget ? targetTop : 0), raisedTarget);
      if (occupied.has(`${targetHex.q},${targetHex.r}`)) {
        addMessage(`${unit.unitName} cannot move to (${targetHex.q}, ${targetHex.r}) - hex occupied`);
        return;
      }
      if (canFly(unit)) {
        const groundOccupied = units.some(u => u.id !== unitId && !u.isDeleted && !u.attachedToUnitId && (u.elevation ?? 0) === endSurface && u.hex.q === targetHex.q && u.hex.r === targetHex.r);
        const range = elevationSliderRange(unit.elevation ?? 0, hexDistance(unit.hex, targetHex), groundOccupied, endSurface);
        const rangeWithTop = raisedTarget
          ? {
            ...range,
            max: Math.max(range.max, targetTop),
            defaultValue: Math.min(
              Math.max(range.min, targetTop),
              Math.max(range.max, targetTop),
            ),
          }
          : range;
        setPendingElevation({ unit, targetHex, cost: 0, maxMP: unit.flySpeed ?? 0, attachedHero: attachedHero ?? null, heroMaxMP: heroMax, breakToFormation: undefined, range: rangeWithTop, originAir: flying, originSurface, endSurface, occupant: null, canSwoop: false, isHostile: false, weaponIndex: unit.activeWeaponIndex ?? 0, damageDiceCount: damageDiceCount(parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0]?.damageDice ?? ''), mainTarget: 'rider' });
        return;
      }
      const breakToFormation = flying ? undefined : (entryBreakFormation(unit.hex, targetHex, unit.currentFormation, structures, structureTemplates, groundZones) ?? undefined);
      if (await onBoardShip?.(unit, targetHex, 0, unitMaxMP(unit), true)) return;
      if (await onAttackShip?.(unit, targetHex, 0, unitMaxMP(unit), true)) return;
      await moveUnitFree(unit, targetHex, attachedHero, breakToFormation, raisedTarget ? targetTop : descendElev);
      await maybeAutoReturnToRanged(unit);
      offerReactionsFor({ ...unit, hex: targetHex });
      pruneReactionOffers();
      await finishHeroMove(unit);
      return;
    }

    const movementMult = getFormationMultiplier(formationsMap, unit.currentFormation, 'movement_multiplier');
    const effectiveMax = flying ? originMax : computeEffectiveMovement(unit, movementMult);
    const shipDropKey = `${targetHex.q},${targetHex.r}`;
    const targetIsShip = !!shipObstacles
      && (shipObstacles.ground.has(shipDropKey) || shipObstacles.air.has(shipDropKey));
    if (targetIsShip) {
      if (await onBoardShip?.(unit, targetHex, 1, unitMaxMP(unit), false)) return;
      if (await onAttackShip?.(unit, targetHex, 0, unitMaxMP(unit), false)) return;
      addMessage(`${unit.unitName} cannot enter ${targetHex.q}, ${targetHex.r} - ship occupied`);
      return;
    }
    const occupied = flying ? flyOccupied : withShipObstacles(computeOccupiedHexes(units, unitId, originSurface), false);
    const threatHexes = computeThreatHexes(units, unitId, alliances, formationsMap, structures, structureTemplates, threatShips);
    const mounted = !!unit.mountId || !!unit.mountName;
    const costOfHex = flying ? undefined : makeCostOfHex(terrainCosts, walls, { structures, templates: structureTemplates, isMounted: mounted, waiveClimb });
    const blockedEdge = flying ? undefined : makeBlockedEdge(walls, {
      structures,
      templates: structureTemplates,
      zones: groundZones,
      isMounted: mounted,
      waiveClimb,
      ignoreBlocks: freeMove,
      surface: originSurface,
    });
    // The drop search is bounded by the PHYSICAL hex-hop limit (a unit can't walk
    // more hexes than its move), but NOT by MP: painted hexes are found at their
    // TRUE entry cost even when that cost exceeds the pool, so affordability (and
    // the soft over-budget confirm) use the real number instead of a hard block.
    // The preview mode sets the reach: 'one' = a single action (units: one pool;
    // heroes: the convertible one-action pool), 'all' = every remaining action;
    // `budget = hopCap` keeps distance <-> MP consistent.
    const modePool = (bu: { movementPointsAvailable: number; actionsAvailable: number }, effMax: number, isHero: boolean): number =>
      movePreviewMode === 'all'
        ? (isHero ? computeHeroMoveBudget(bu, effMax) : computeMoveBudget(bu, effMax))
        : (isHero ? computeHeroMovePool(bu, effMax) : computeMovePool(bu, effMax));
    const moveBudget = modePool(unitBudget, effectiveMax, unit.isHero);
    let hopCap = Math.max(0, moveBudget);
    if (!flying && attachedHero && heroMax && !isRider) {
      const heroPool = modePool(moveBudgetUnit(attachedHero, 'ground'), heroMax, attachedHero.isHero);
      hopCap = Math.min(hopCap, Math.max(0, heroPool));
    }
    // Occupied hex structures whose door is open/broken may be TRAVERSED (not
    // stopped on) - pass them to the reachability search.
    const passThrough = new Set<string>(Array.from(loosePass));
    if (!flying) for (const k of Array.from(doorPassThroughHexes(structures, structureTemplates, occupied))) passThrough.add(k);
    // Org-gate context: a `max_org_level_allowed` gate breaks the formation at the
    // crossing point, rescaling the movement budget by the new multiplier.
    const movementMultipliers: Record<string, number> = {};
    for (const [name, f] of Object.entries(formationsMap)) movementMultipliers[name] = f.movement_multiplier;
    const breakOnEntry = flying
      ? () => null
      : (fq: number, fr: number, tq: number, tr: number, formation: string) =>
          entryBreakFormation({ q: fq, r: fr }, { q: tq, r: tr }, formation, structures, structureTemplates, groundZones);
    const reachableMap = computeReachableMap(unit, hopCap, occupied, threatHexes, costOfHex, true, blockedEdge, hopCap, passThrough, { movementMultipliers, breakOnEntry, orgLevels: formationOrgLevels(formationsMap) }, true);
    const reachEntry = reachableMap.get(`${targetHex.q},${targetHex.r}`);
    if (!reachEntry) {
      // A threat/ZoC hex is only enterable as the move's first step (Reactive
      // archery) - otherwise the move must stop on the last non-threat hex.
      if (threatHexes.has(`${targetHex.q},${targetHex.r}`)) {
        addMessage(`${unit.unitName} must move adjacent to the kill zone first, then enter it on a later move`);
        return;
      }
      // Beyond the physical hop limit - genuinely can't walk that far.
      addMessage(`${unit.unitName} cannot make that move - (${targetHex.q}, ${targetHex.r}) is out of reach`);
      return;
    }
    // Movement only pays distance; turning is a separate paid ROTATE. A grey
    // (turn-required) hex is not droppable - the unit must turn first.
    if (reachEntry.needsTurn) {
      addMessage(`${unit.unitName} must turn first (1 MP) to move to (${targetHex.q}, ${targetHex.r})`);
      return;
    }

    // A gate broke the formation: the move's affordability uses the NEW maxMP.
    const breakToFormation = reachEntry.finalFormation;
    const finalMax = breakToFormation
      ? computeEffectiveMovement(unit, getFormationMultiplier(formationsMap, breakToFormation, 'movement_multiplier'))
      : effectiveMax;
    const unitAffordable = unit.isHero ? isHeroMoveAffordable(unitBudget, reachEntry.cost, finalMax) : isMoveAffordable(unitBudget, reachEntry.cost, finalMax);
    // A fly move never lets the passenger's pool limit it (passive drain), so the
    // combined-cap check only applies to ground moves.
    const heroAffordable = flying || isRider ? true : (attachedHero && heroMax ? (attachedHero.isHero ? isHeroMoveAffordable(attachedHero, reachEntry.cost, heroMax) : isMoveAffordable(attachedHero, reachEntry.cost, heroMax)) : true);
    const overBudget = !unitAffordable || !heroAffordable;
    if (overBudget) {
      setPendingMove({ unit, targetHex, cost: reachEntry.cost, attachedHero, breakToFormation });
      return;
    }
    // A flyable unit dropping on an empty hex picks its destination elevation
    // before the move commits (climb is free, bounded to 10 ft per hex moved).
    if (canFly(unit)) {
      const groundOccupied = units.some(u => u.id !== unitId && !u.isDeleted && !u.attachedToUnitId && (u.elevation ?? 0) === endSurface && u.hex.q === targetHex.q && u.hex.r === targetHex.r);
      const range = elevationSliderRange(unit.elevation ?? 0, reachEntry.cost, groundOccupied, endSurface);
      setPendingElevation({ unit, targetHex, cost: reachEntry.cost, maxMP: finalMax, attachedHero: attachedHero ?? null, heroMaxMP: heroMax, breakToFormation, range, originAir: flying, originSurface, endSurface, occupant: null, canSwoop: false, isHostile: false, weaponIndex: unit.activeWeaponIndex ?? 0, damageDiceCount: damageDiceCount(parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0]?.damageDice ?? ''), mainTarget: 'rider' });
      return;
    }
    if (await onBoardShip?.(unit, targetHex, reachEntry.cost, finalMax, false)) return;
    if (await onAttackShip?.(unit, targetHex, reachEntry.cost, finalMax, false)) return;
    await completeMove(unit, targetHex, reachEntry.cost, false, finalMax, attachedHero, heroMax, breakToFormation, descendElev, originSurface);
  }, [units, formationsMap, alliances, completeMove, addMessage, freeMove, moveUnitFree, isMoveAffordable, isHeroMoveAffordable, unitMaxMP, terrainCosts, walls, structures, structureTemplates, handleClimbMove, handleClimbDownTo, maybeAutoReturnToRanged, offerReactionsFor, pruneReactionOffers, finishHeroMove, attachHero, onBoardShip, onAttackShip, onBoardShipFree, buildFreePlacementOptions, requestFreePlacement]);

  /**
   * Atomic climb OVER a freestanding edge wall: climb up to the top (near side),
   * cross at the top to the far hex, then descend the far side by climbing down
   * (`steps x 4` MP, no damage) or dropping (`rollFallDamage`, `feather_fall`
   * waives). One undoable command. Too little MP to reach the top -> partial climb
   * (hang on the near side, `climbTo` = far hex).
   */
  const performClimbOver = useCallback(async (unitId: string, farHex: Hex, descent: 'climb' | 'drop') => {
    const unit = units.find(u => u.id === unitId);
    if (!unit) return;
    if (unit.mountId || unit.mountName) { addError(`${unit.unitName} (mounted) cannot climb`); return; }
    if (units.some(u => u.attachedToUnitId === unit.id && !u.isDeleted)) { addError(`${unit.unitName} cannot climb over carrying an attached hero`); return; }
    const from = { ...unit.hex };
    const originSurface = structureSurfaceAt(from, structures, structureTemplates);
    const H = edgeStructureHeightBetween(from, farHex, structures, structureTemplates);
    if (H <= originSurface) { addMessage(`${unit.unitName} - no wall to climb there`); return; }
    const steps = Math.max(1, Math.round(H / 10));
    const upTotal = structureClimbCostBetween(from, farHex, structures, structureTemplates, false, false);
    const perStep = steps > 0 ? upTotal / steps : CLIMB_MP_PER_STEP;
    const maxMP = unitMaxMP(unit);
    const budgetUnit = moveBudgetUnit(unit, 'ground');
    // Free-move waives the MP cost (movement is free) but keeps the mechanic.
    const budget = freeMove ? Number.POSITIVE_INFINITY : (unit.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP));
    const spendOf = (cost: number) => freeMove
      ? { movementPointsAvailable: unit.movementPointsAvailable, actionsAvailable: unit.actionsAvailable }
      : (unit.isHero ? applyHeroMoveCost(budgetUnit, cost, maxMP) : applyMoveCost(budgetUnit, cost, maxMP));
    const curElev = unit.elevation ?? 0;
    const doneSteps = Math.max(0, Math.round((curElev - originSurface) / 10));
    const remainingUpSteps = Math.max(0, steps - doneSteps);
    const affordSteps = freeMove ? remainingUpSteps : Math.max(0, Math.floor(budget / perStep));
    const climbSteps = Math.min(remainingUpSteps, affordSteps);
    if (remainingUpSteps > 0 && climbSteps <= 0) { addError(`${unit.unitName} has no movement to climb`); return; }
    const upCost = climbSteps * perStep;
    const upSpend = spendOf(upCost);
    const newElev = Math.min(H, curElev + climbSteps * 10);
    // Partial: not enough to reach the top -> hang on the near side.
    if (newElev < H) {
      const scatter = climbScatterStep(unit);
      await execute('MOVE', [
        ...(scatter ? [scatter] : []),
        { type: 'MOVE', description: `${unit.unitName} climbs the wall`, unitId: unit.id, changes: [
          { field: 'elevation', from: curElev, to: newElev },
          { field: 'climbTo', from: unit.climbTo ?? null, to: `${farHex.q},${farHex.r}` },
          { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: upSpend.movementPointsAvailable },
          ...(upSpend.actionsAvailable !== unit.actionsAvailable ? [{ field: 'actionsAvailable' as const, from: unit.actionsAvailable, to: upSpend.actionsAvailable }] : []),
        ] },
      ], `${unit.unitName} climbs to ${newElev} ft`);
      return;
    }
    // The far-side descent: climb down (pay per-step) or drop (fall damage). When a
    // chosen climb-down is unaffordable, HANG at the top on the far hex (`climbTo`
    // set) and resolve next action - never coerce to a drop.
    const endSurface = structureSurfaceAt(farHex, structures, structureTemplates);
    const downSteps = Math.max(0, Math.round((newElev - endSurface) / 10));
    // Descending the same wall is costed from the edge crossed in the opposite
    // direction (direction-relative `_in`/`_out`), mirroring a ladder descent.
    const downPerStep = crossedEdgeClimbPerStep10(farHex, from, structures, structureTemplates, { isMounted: false }) ?? perStep;
    const downCost = downSteps * downPerStep;
    const canAffordDown = descent === 'drop' || freeMove || (unit.isHero
      ? isHeroMoveAffordable({ movementPointsAvailable: upSpend.movementPointsAvailable, actionsAvailable: upSpend.actionsAvailable }, downCost, maxMP)
      : isMoveAffordable({ movementPointsAvailable: upSpend.movementPointsAvailable, actionsAvailable: upSpend.actionsAvailable }, downCost, maxMP));
    const hangAtTop = descent === 'climb' && !canAffordDown;
    const used = upCost + (descent === 'climb' && !hangAtTop ? downCost : 0);
    const spend = spendOf(used);
    const feathers = unitHasFeatherFall(unit);
    const fallRoll = descent === 'drop' && !feathers ? rollFallDamage(H) : null;
    const dmg = (fallRoll ? fallRoll.total : 0) * unit.currentTroopCount;
    const fallDice = fallRoll ? `(${Math.max(0, Math.floor(H / 10))}d6: ${fallRoll.faces.join(',')})` : '';
    const newHp = Math.max(0, (unit.currentUnitHp ?? 0) - dmg);
    const newTroops = dmg > 0 ? Math.max(0, Math.ceil(newHp / Math.max(1, unit.troopHp))) : unit.currentTroopCount;
    const troopsLost = Math.max(0, unit.currentTroopCount - newTroops);
    const fallBreakdown = `${unit.unitName} fell ${H} ft - ${fallDice} per troop x ${unit.currentTroopCount} = ${dmg} HP (${troopsLost} troop${troopsLost === 1 ? '' : 's'} lost)`;
    const scatter = climbScatterStep(unit);
    const subSteps: SubStep[] = [
      ...(scatter ? [scatter] : []),
      { type: 'MOVE', description: `${unit.unitName} climbs the wall`, unitId: unit.id, changes: [
        { field: 'elevation', from: curElev, to: H },
        { field: 'climbTo', from: unit.climbTo ?? null, to: null },
        { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: spend.movementPointsAvailable },
        ...(spend.actionsAvailable !== unit.actionsAvailable ? [{ field: 'actionsAvailable' as const, from: unit.actionsAvailable, to: spend.actionsAvailable }] : []),
      ] },
      { type: 'MOVE', description: `${unit.unitName} crosses the wall top to (${farHex.q}, ${farHex.r})`, unitId: unit.id, changes: [
        { field: 'hex', from, to: { ...farHex } },
      ] },
    ];
    if (hangAtTop) {
      subSteps.push({ type: 'MOVE', description: `${unit.unitName} holds on the wall top`, unitId: unit.id, changes: [
        { field: 'climbTo', from: unit.climbTo ?? null, to: `${farHex.q},${farHex.r}` },
      ] });
    } else {
      subSteps.push({ type: 'MOVE', description: `${unit.unitName} ${descent === 'climb' ? 'climbs down' : 'drops'} to the ground`, unitId: unit.id, changes: [
        { field: 'elevation', from: H, to: descent === 'climb' ? endSurface : 0 },
      ] });
    }
    if (dmg > 0) {
      subSteps.push({ type: 'DAMAGE', description: fallBreakdown, unitId: unit.id, changes: [
        { field: 'currentUnitHp', from: unit.currentUnitHp, to: newHp },
        { field: 'currentTroopCount', from: unit.currentTroopCount, to: newTroops },
      ] });
    }
    await execute('MOVE', subSteps, hangAtTop
      ? `${unit.unitName} climbs to the wall top and holds (no MP to climb down)`
      : `${unit.unitName} climbs over the wall${dmg > 0 ? ` - ${fallBreakdown}` : ''}`);
    if (!hangAtTop) {
      offerReactionsFor({ ...unit, hex: { ...farHex } });
      pruneReactionOffers();
      await pursuitsRef.current?.(unit, from, farHex);
      if (dmg > 0 && newHp <= 0) await routeUnit(execute, { ...unit, currentUnitHp: newHp }, 'fell', true, null, 0, units);
    }
  }, [units, structures, structureTemplates, unitMaxMP, execute, addMessage, addError, freeMove, offerReactionsFor, pruneReactionOffers, pursuitsRef]);

  /** Resolve a structure-action prompt: Climb onto / Pass door (hex) or Climb over (edge). */
  const confirmStructureAction = useCallback(async (action: 'climb' | 'pass') => {
    const p = pendingStructureAction;
    if (!p) return;
    setPendingStructureAction(null);
    if (action === 'pass') { await handleUnitMove(p.unit.id, p.targetHex, 'ground', true); return; }
    if (p.edge) { await performClimbOver(p.unit.id, p.targetHex, 'drop'); return; }
    await handleUnitMove(p.unit.id, p.targetHex, 'climb', true);
  }, [pendingStructureAction, handleUnitMove, performClimbOver]);

  /** Climb over an edge wall with an explicit far-side descent. */
  const confirmClimbOver = useCallback(async (descent: 'climb' | 'drop') => {
    const p = pendingStructureAction;
    if (!p || !p.edge) return;
    setPendingStructureAction(null);
    await performClimbOver(p.unit.id, p.targetHex, descent);
  }, [pendingStructureAction, performClimbOver]);

  const handleChangeFormation = useCallback(async (unit: Unit, formation: string) => {
    // A deployed war machine may only change to Open Order or Scattered; either
    // ends deployment using the existing formation-change cost.
    if (unit.deployedWarMachine && formation !== 'Open Order' && formation !== 'Scattered') {
      addMessage(`${unit.unitName} (deployed war machine) can only change to Open Order or Scattered`);
      return;
    }
    // Standing cap: a hex structure or zone with `max_org_level_allowed` caps the
    // formation while the unit stands on it.
    const cap = standingMaxOrg(unit.hex, structures, structureTemplates, groundZones);
    if (getOrganizationLevel(formation) > cap) {
      addMessage(`${unit.unitName} cannot form ${formation} - the hex caps organization at level ${cap}`);
      return;
    }
    if (unit.isHero || freeMove) {
      await changeFormation(unit, formation, formationsMap, structureSurfaceAt(unit.hex, structures, structureTemplates));
      return;
    }
    const surface = structureSurfaceAt(unit.hex, structures, structureTemplates);
    // Airborne FLYERS pay the formation change from the fly pool (raw flySpeed);
    // grounded units - and elevated non-flyers (a climber) - from ground MP.
    // Mirrors useGameEngine.changeFormation.
    const fly = usesFlyPool(unit, surface);
    const oldForm = formationsMap[unit.currentFormation];
    const oldMult = oldForm?.movement_multiplier ?? 1;
    const oldEffectiveMax = fly ? flyMax(unit) : computeEffectiveMovement(unit, oldMult);
    const budget = moveBudgetUnit(unit, fly ? 'fly' : 'ground');
    if (isFormationChangeAffordable(budget, oldEffectiveMax)) {
      await changeFormation(unit, formation, formationsMap, surface);
      return;
    }
    setPendingFormation({ unit, formation, mode: fly ? 'fly' : 'ground' });
  }, [changeFormation, formationsMap, freeMove, isFormationChangeAffordable, structures, structureTemplates, groundZones, addMessage]);

  const handleMoveTeam = useCallback(async (team: string, targetGroup: AllianceGroup) => {
    const currentGroup = allianceOf(team, alliances);
    if (currentGroup === targetGroup) return;
    await execute('ALLIANCE', [{
      type: 'ALLIANCE',
      description: `Changed ${team} team to ${targetGroup}`,
      unitId: team,
      changes: [{ field: 'alliance_group', from: currentGroup, to: targetGroup }],
    }], `${team} -> ${targetGroup}`);
  }, [alliances, execute]);

  const handleAttachHero = useCallback(async (heroId: string, targetUnitId: string, position: 'front' | 'back' | 'rider') => {
    const hero = units.find(u => u.id === heroId);
    const target = units.find(u => u.id === targetUnitId);
    if (!hero || !target) return;
    if (target.hidden) {
      addMessage(`${target.unitName} is hidden - cannot attach`);
      return;
    }
    if (hero.team !== target.team) {
      addMessage(`Can't attach: ${hero.unitName} and ${target.unitName} are on different teams`);
      return;
    }
    if (!areHexesAdjacent(hero.hex, target.hex)) {
      addError(`Can't attach: ${hero.unitName} must be adjacent to ${target.unitName}`);
      return;
    }
    if ((hero.elevation ?? 0) !== (target.elevation ?? 0)) {
      addError(`Can't attach: ${hero.unitName} and ${target.unitName} are at different elevations`);
      return;
    }
    if (units.some(u => u.attachedToUnitId === targetUnitId && !u.isDeleted)) {
      addMessage(`${target.unitName} already has a hero attached`);
      return;
    }
    // Rider (hero-on-hero mount): neither the mount nor the rider may already be
    // mounted. Front/back attach (hero on a unit) has no mount requirement.
    if (position === 'rider' && (hero.mountId || hero.mountName || target.mountId || target.mountName || target.attachedToUnitId)) {
      addMessage(`${hero.unitName} cannot ride ${target.unitName} - neither the mount nor the rider may already be mounted`);
      return;
    }
    if (target.attachedToUnitId) {
      addMessage(`${target.unitName} is already part of a mounted pair`);
      return;
    }
    // Attaching moves the hero into the host's hex, so it pays that hex's ENTRY
    // cost (terrain/structure - same `makeCostOfHex` as a move), always from the
    // hero's GROUND pool (attach is a same-level step, not flight). When the MP
    // is short, ask to convert actions at the prorated rate; only if even that
    // can't cover it, fall back to the over-budget confirm.
    const mounted = !!hero.mountId || !!hero.mountName;
    const cost = makeCostOfHex(terrainCosts, walls, { structures, templates: structureTemplates, isMounted: mounted })(target.hex.q, target.hex.r, hero.hex.q, hero.hex.r);
    const maxMP = unitMaxMP(hero);
    if (!freeMove) {
      const after = applyHeroMoveCost({ movementPointsAvailable: hero.movementPointsAvailable, actionsAvailable: hero.actionsAvailable }, cost, maxMP);
      if (after.actionsAvailable < 0) {
        setPendingAttachOverBudget({ hero, target, position, cost });
        return;
      }
      if (hero.movementPointsAvailable < cost) {
        const actionsNeeded = hero.actionsAvailable - after.actionsAvailable;
        setPendingHeroAttachConversion({ hero, target, position, cost, actionsNeeded });
        return;
      }
    }
    await attachHero(hero, target, position, maxMP, cost);
    addMessage(`${hero.unitName} attached to ${target.unitName} (${position})`);
  }, [units, attachHero, addMessage, unitMaxMP, freeMove, terrainCosts, walls, structures, structureTemplates]);

  const handleSwapHeroPosition = useCallback(async (hero: Unit) => {
    // Swapping front/back is a reposition WITHIN the same hex - free (ground or
    // air), no MP/action cost.
    await swapHeroPosition(hero);
  }, [swapHeroPosition]);

  // ---- Descent drop: Climb down / Drop (fall) / Cancel ----------------------
  const confirmDescentClimb = useCallback(async () => {
    const p = pendingDescent;
    setPendingDescent(null);
    if (!p) return;
    const originSurface = structureSurfaceAt(p.unit.hex, structures, structureTemplates);
    await handleClimbMove(p.unit, p.targetHex, originSurface);
  }, [pendingDescent, handleClimbMove, structures, structureTemplates]);

  const performDescentDrop = useCallback(async (unit: Unit, targetHex: Hex, feet: number, originHex: Hex = unit.hex) => {
    const endSurface = structureSurfaceAt(targetHex, structures, structureTemplates);
    const occupied = units.some(u =>
      u.id !== unit.id && !u.isDeleted && !u.attachedToUnitId &&
      (u.elevation ?? 0) === endSurface && u.hex.q === targetHex.q && u.hex.r === targetHex.r,
    );
    if (occupied) { addMessage(`${unit.unitName} cannot drop there - the hex is occupied`); return; }
    const feather = unitHasFeatherFall(unit);
    const { total, faces } = feather ? { total: 0, faces: [] as number[] } : rollFallDamage(feet);
    const newHp = Math.max(0, (unit.currentUnitHp ?? 0) - total);
    const newTroops = total > 0 ? Math.max(0, Math.ceil(newHp / Math.max(1, unit.troopHp))) : unit.currentTroopCount;
    const subSteps: SubStep[] = [
      {
        type: 'MOVE',
        description: `${unit.unitName} dropped ${feet} ft onto (${targetHex.q}, ${targetHex.r})`,
        unitId: unit.id,
        changes: [
          { field: 'hex', from: { ...unit.hex }, to: { ...targetHex } },
          { field: 'elevation', from: unit.elevation ?? 0, to: endSurface },
          { field: 'climbTo', from: unit.climbTo ?? null, to: null },
        ],
      },
    ];
    if (total > 0) {
      subSteps.push({
        type: 'DAMAGE',
        description: `${unit.unitName} took ${total} falling damage`,
        unitId: unit.id,
        changes: [
          { field: 'currentUnitHp', from: unit.currentUnitHp, to: newHp },
          { field: 'currentTroopCount', from: unit.currentTroopCount, to: newTroops },
        ],
      });
    }
    const roll = faces.length ? ` (${faces.length}d6: ${faces.join(',')})` : (feather ? ' (feather fall)' : '');
    await execute('MOVE', subSteps, `${unit.unitName} dropped ${feet} ft${total > 0 ? ` - ${total} damage` : ''}${roll}`);
    // A fall is still a move: archer reactions fire; the pursue gate skips it (a
    // descent always starts on a raised surface).
    offerReactionsFor({ ...unit, hex: { ...targetHex } });
    pruneReactionOffers();
    await pursuitsRef.current?.(unit, originHex, targetHex);
    if (newHp <= 0) await routeUnit(execute, { ...unit, currentUnitHp: newHp }, 'fell', true, null, 0, units);
  }, [structures, structureTemplates, units, execute, addMessage, offerReactionsFor, pruneReactionOffers, pursuitsRef]);

  const confirmDescentDrop = useCallback(async () => {
    const p = pendingDescent;
    setPendingDescent(null);
    if (!p) return;
    await performDescentDrop(p.unit, p.targetHex, p.feet, p.originHex);
  }, [pendingDescent, performDescentDrop]);

  const cancelDescent = useCallback(() => setPendingDescent(null), []);

  /**
   * Execute a Withdraw: step one hex into a rear-arc hex, keeping facing, for
   * `WITHDRAW_ACTION_COST` actions (free under free-move). Never scatters and
   * never provokes a pursue; reactions (archer) still fire off the MOVE command.
   * `overBudget` only controls the red warning (the actions may go negative).
   */
  const performWithdraw = useCallback(async (unit: Unit, destHex: Hex, overBudget = false) => {
    if (isAirborne(unit.elevation, structureSurfaceAt(unit.hex, structures, structureTemplates))) { addError('Cannot withdraw during flight.'); return; }
    const changes: { field: string; from: any; to: any }[] = [
      { field: 'hex', from: unit.hex, to: { ...destHex } },
    ];
    if (!freeMove) {
      changes.push({ field: 'actionsAvailable', from: unit.actionsAvailable, to: unit.actionsAvailable - WITHDRAW_ACTION_COST });
    }
    const desc = `${unit.unitName} withdraws to (${destHex.q}, ${destHex.r})${freeMove ? '' : ` (${WITHDRAW_ACTION_COST} actions)`}`;
    const subSteps: SubStep[] = [{ type: 'MOVE', description: desc, unitId: unit.id, changes }];
    const hero = findAttachedHero(unit, units);
    if (hero) subSteps.push(heroRideMoveStep(hero, destHex, `${hero.unitName} withdraws with ${unit.unitName}`));
    await execute('MOVE', subSteps, `${unit.unitName} withdraws in good order`);
    if (overBudget) addError(`${unit.unitName} withdrew with only ${unit.actionsAvailable} action(s) left, over budget`);
    await maybeAutoReturnToRanged(unit);
  }, [execute, freeMove, addError, maybeAutoReturnToRanged, units]);

  /**
   * Fly-move reach onto a hex (used for the occupied-hex drop): air layer, no
   * terrain/walls, only other airborne units block. Returns the cost + the mover's
   * fly budget context, or null when the hex is not a legal destination.
   */
  const flyerOccupyReach = useCallback((unit: Unit, targetHex: Hex):
    | { kind: 'ok'; cost: number; maxMP: number; attachedHero: Unit | null; heroMaxMP: number | undefined }
    | { kind: 'needsTurn' }
    | { kind: 'blocked' } => {
    const attachedHero = unit.attachedToUnitId ? null : (units.find(u => u.attachedToUnitId === unit.id && !u.isDeleted) ?? null);
    const maxMP = unit.flySpeed ?? 0;
    const budgetUnit = moveBudgetUnit(unit, 'fly');
    const occupied = withShipObstacles(airOccupiedHexes(units, unit.id, h => structureSurfaceAt(h, structures, structureTemplates)), true);
    for (const k of Array.from(flightBlockedHexes(structures, structureTemplates, unit.elevation ?? 0, `${targetHex.q},${targetHex.r}`))) occupied.add(k);
    const threatHexes = computeThreatHexes(units, unit.id, alliances, formationsMap, structures, structureTemplates, threatShips);
    const hopCap = unit.isHero ? computeHeroMovePool(budgetUnit, maxMP) : computeMovePool(budgetUnit, maxMP);
    const budget = unit.isHero ? computeHeroMoveBudget(budgetUnit, maxMP) : computeMoveBudget(budgetUnit, maxMP);
    const reachable = computeReachableMap(unit, budget, occupied, threatHexes, undefined, false, undefined, hopCap, undefined, undefined, true);
    const entry = reachable.get(`${targetHex.q},${targetHex.r}`);
    if (!entry) return { kind: 'blocked' };
    if (entry.needsTurn) return { kind: 'needsTurn' };
    return { kind: 'ok', cost: entry.cost, maxMP, attachedHero, heroMaxMP: attachedHero ? unitMaxMP(attachedHero) : undefined };
  }, [units, alliances, formationsMap, unitMaxMP, structures, structureTemplates]);

  /** Open the unified flyer-drop modal for a hex occupied by a ground unit.
   *  A turn-required destination reports the move error (a move intent, not an
   *  attack); a truly unreachable hex returns false (falls back to attack). */
  const beginFlyerDrop = useCallback((unit: Unit, occupant: Unit, opts: { canSwoop: boolean; isHostile: boolean }): boolean => {
    const reach = flyerOccupyReach(unit, occupant.hex);
    if (reach.kind === 'needsTurn') {
      addMessage(`${unit.unitName} must turn first (1 MP) to move to (${occupant.hex.q}, ${occupant.hex.r})`);
      return true;
    }
    if (reach.kind === 'blocked') return false;
    const originSurface = structureSurfaceAt(unit.hex, structures, structureTemplates);
    const endSurface = structureSurfaceAt(occupant.hex, structures, structureTemplates);
    // The occupant stands on `endSurface`; the hover minimum is one 10-ft step above it.
    const range = elevationSliderRange(unit.elevation ?? 0, reach.cost, true, endSurface);
    // Default the attack picker to the ACTIVE weapon when it can reach the
    // occupant, else the first reachable weapon (mirrors the other pickers).
    const weapons = parseWeapons(unit.weaponString || '');
    const rangeBonus = rangeBonusAt(unit, groundZones);
    const usableIndices = weapons.map((_, i) => i).filter(i => canWeaponAttack(weapons[i], unit, occupant, rangeBonus, structures, structureTemplates));
    setPendingElevation({
      unit, targetHex: occupant.hex, cost: reach.cost, maxMP: reach.maxMP,
      attachedHero: reach.attachedHero, heroMaxMP: reach.heroMaxMP, breakToFormation: undefined,
      range, originAir: isAirborne(unit.elevation, originSurface), originSurface, endSurface, occupant,
      canSwoop: opts.canSwoop, isHostile: opts.isHostile,
      weaponIndex: defaultAttackWeaponIndex(unit.activeWeaponIndex ?? 0, usableIndices),
      damageDiceCount: damageDiceCount(parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0]?.damageDice ?? ''),
      mainTarget: 'rider',
    });
    return true;
  }, [flyerOccupyReach, addMessage, structures, structureTemplates, groundZones]);

  const confirmElevation = useCallback((newElevation: number) => {
    const p = pendingElevation;
    setPendingElevation(null);
    if (!p) return;
    // Defensive clamp: never commit an elevation outside the modal's range. A
    // grounded flyable dropped on a ground-occupied hex has min 10 (hover), so a
    // stale default of 0 can't stack it with the occupant.
    const elev = Math.min(Math.max(newElevation, p.range.min), p.range.max);
    // A grounded origin taking off pays fly points; an airborne origin always does.
    // Relative to the destination SURFACE (dynamic ground).
    const finalAir = p.originAir || elev > p.endSurface;
    const finalMax = finalAir ? (p.unit.flySpeed ?? 0) : p.maxMP;
    // A flying unit landing on/over a structure must clear its top, else it is
    // blocked ("structure blocked flight passage").
    if (p.originAir && elev < structureSurfaceAt(p.targetHex, structures, structureTemplates)) {
      addError(`structure blocked flight passage`);
      return;
    }
    // A non-flying attached hero too large to carry must be left behind on take-off.
    if (p.attachedHero && elev > p.endSurface && carryRule(p.unit, p.attachedHero) === 'leave') {
      setPendingLeaveHero({ unit: p.unit, targetHex: p.targetHex, cost: p.cost, maxMP: finalMax, hero: p.attachedHero, heroMaxMP: p.heroMaxMP, breakToFormation: p.breakToFormation, elevation: elev });
      return;
    }
    if (p.occupant) {
      // Fly move onto the occupied hex (passenger drains passively, never limits).
      if (freeMove) { void moveUnitFree(p.unit, p.targetHex, p.attachedHero, undefined, elev); return; }
      void completeMove(p.unit, p.targetHex, p.cost, false, finalMax, p.attachedHero, p.heroMaxMP, undefined, elev, p.endSurface);
      return;
    }
    // Free-move: the elevation choice is honoured but the move costs nothing.
    if (freeMove) { void moveUnitFree(p.unit, p.targetHex, p.attachedHero, p.breakToFormation, elev); return; }
    const budgetUnit = moveBudgetUnit(p.unit, finalAir ? 'fly' : 'ground');
    const affordable = p.unit.isHero ? isHeroMoveAffordable(budgetUnit, p.cost, finalMax) : isMoveAffordable(budgetUnit, p.cost, finalMax);
    void completeMove(p.unit, p.targetHex, p.cost, !affordable, finalMax, p.attachedHero, p.heroMaxMP, p.breakToFormation, elev, p.endSurface);
  }, [pendingElevation, completeMove, moveUnitFree, freeMove, structures, structureTemplates, addError]);

  const confirmLeaveHero = useCallback(async () => {
    const p = pendingLeaveHero;
    setPendingLeaveHero(null);
    if (!p) return;
    // Detach the hero at the origin, then the host takes off alone.
    await execute('DETACH_HERO', [{
      type: 'DETACH_HERO',
      description: `${p.hero.unitName} is left behind as ${p.unit.unitName} takes off`,
      unitId: p.hero.id,
      changes: [
        { field: 'attachedToUnitId', from: p.hero.attachedToUnitId, to: null },
        { field: 'attachedPosition', from: p.hero.attachedPosition, to: null },
      ],
    }], `${p.hero.unitName} is left behind`, { chained: true });
    await completeMove(p.unit, p.targetHex, p.cost, false, p.maxMP, null, p.heroMaxMP, p.breakToFormation, p.elevation);
  }, [pendingLeaveHero, execute, completeMove]);

  const cancelLeaveHero = useCallback(() => setPendingLeaveHero(null), []);

  const cancelElevation = useCallback(() => setPendingElevation(null), []);

  /** Confirm a non-flying hero's fall off an airborne host: drop to the host's
   *  hex at elevation 0, detach, and take `N`d6 (N = feet/10) falling damage. */
  const confirmHeroFall = useCallback(async () => {
    const p = pendingHeroFall;
    setPendingHeroFall(null);
    if (!p) return;
    const hero = p.hero;
    const n = Math.max(0, Math.floor(p.elevation / 10));
    const feather = unitHasFeatherFall(hero);
    let total = 0;
    const faces: number[] = [];
    if (!feather) {
      for (let i = 0; i < n; i++) {
        const r = 1 + Math.floor(Math.random() * 6);
        faces.push(r);
        total += r;
      }
    }
    const newHp = Math.max(0, (hero.currentUnitHp ?? 0) - total);
    const newTroops = Math.max(0, Math.ceil(newHp / Math.max(1, hero.troopHp)));
    const troopsLost = Math.max(0, (hero.currentTroopCount ?? 0) - newTroops);
    const lossText = total > 0 ? ` (${troopsLost} troop${troopsLost === 1 ? '' : 's'} lost)` : '';
    const subSteps: SubStep[] = [
      {
        type: 'ELEVATE',
        description: `${hero.unitName} falls to the ground`,
        unitId: hero.id,
        changes: [{ field: 'elevation', from: p.elevation, to: 0 }],
      },
      {
        type: 'DETACH_HERO',
        description: `${hero.unitName} dismounts and falls`,
        unitId: hero.id,
        changes: [
          { field: 'attachedToUnitId', from: hero.attachedToUnitId, to: null },
          { field: 'attachedPosition', from: hero.attachedPosition, to: null },
        ],
      },
    ];
    if (total > 0) {
      subSteps.push({
        type: 'DAMAGE',
        description: `${hero.unitName} took ${total} falling damage${lossText}`,
        unitId: hero.id,
        changes: [
          { field: 'currentUnitHp', from: hero.currentUnitHp, to: newHp },
          { field: 'currentTroopCount', from: hero.currentTroopCount, to: newTroops },
        ],
      });
    }
    const roll = n > 0 ? ` (${n}d6: ${[...faces].sort((a, b) => a - b).join(',')})` : '';
    await execute('DETACH_HERO', subSteps, `${hero.unitName} fell ${p.elevation} ft${total > 0 ? ` - ${total} damage${lossText}` : ''}${roll}`);
    if (newHp <= 0) await routeUnit(execute, { ...hero, currentUnitHp: newHp }, 'fell', true, null, 0, units);
    setActiveHeroId(null);
  }, [pendingHeroFall, execute, setActiveHeroId]);

  const cancelHeroFall = useCallback(() => setPendingHeroFall(null), []);

  return {
    pendingMove,
    setPendingMove,
    pendingDescent,
    setPendingDescent,
    confirmDescentClimb,
    confirmDescentDrop,
    performDescentDrop,
    cancelDescent,
    pendingFormation,
    setPendingFormation,
    pendingHeroAttachConversion,
    setPendingHeroAttachConversion,
    pendingAttachOverBudget,
    setPendingAttachOverBudget,
    pendingElevation,
    setPendingElevation,
    confirmElevation,
    beginFlyerDrop,
    cancelElevation,
    pendingLeaveHero,
    confirmLeaveHero,
    cancelLeaveHero,
    pendingHeroFall,
    confirmHeroFall,
    cancelHeroFall,
    pendingStructureAction,
    setPendingStructureAction,
    confirmStructureAction,
    confirmClimbOver,
    performClimbOver,
    maybeAutoReturnToRanged,
    performMove,
    completeMove,
    handleClimbMove,
    climbDownInfo,
    handleUnitMove,
    handleChangeFormation,
    handleMoveTeam,
    handleAttachHero,
    handleSwapHeroPosition,
    performWithdraw,
  };
}
