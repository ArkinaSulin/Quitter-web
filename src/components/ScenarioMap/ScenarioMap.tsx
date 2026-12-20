// src/components/ScenarioMap/ScenarioMap.tsx
'use client';

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useHexGrid, hexToPixel, type TargetFilter } from '@/hooks/useHexGrid';
import { parseSubSteps, CommandLogRow, SubStep } from '@/packages/infra';
import { Hex, Unit, UnitTemplate, AllianceGroup, Formation, ScenarioRole, ShipActionPayer, getOrganizationLevel, GroundEffect, EffectKind, hexDistance } from '@/types/gameProtocol';
import { routRetreatPath, type RoutPath, deployedWarMachinesInHostileZoc, unitInHostileZoc } from '@/packages/morale';
import { findAttachedHero, heroRideMoveStep, heroDetachStep } from '@/packages/units';
import { applyMoveCost, applyHeroMoveCost, moveBudgetUnit, isLooseUnit, canAdoptFormation } from '@/packages/movement';
import { nextLowerFormation } from '@/packages/movement';
import { parseWeapons, damageDiceCount, withDamageDiceCount, warMachineTurnActionCost, warMachineWeapon, warMachineWeaponIndex, warMachineDeployBlocker, canUnitUseWeapon, classifyUnitShipAttack, unitAreaCrewTargets, isWarMachineUnit, normalizeWarMachineState, planWarMachineFire, planWarMachineLoad, shipAttackWeaponIndices, unitShipAttackCount, type Weapon } from '@/packages/units';
import { canReactWithWeapon, resolveSpellDamage, isSwooping, swoopDropVerdict, isMeleeReachable, defaultAttackWeaponIndex, rangedEffectiveDistance } from '@/packages/combat';
import { getFormations } from '@/packages/infra';
import { loadSettings, getSetting } from '@/packages/infra';
import { useSupabaseSync } from '@/hooks/useSupabaseSync';
import { fetchUnitTemplates } from '@/hooks/useUnitTemplates';
import { useScenarios, DM_HEARTBEAT_INTERVAL_MS, DM_HEARTBEAT_STALE_MS, DM_HEARTBEAT_POLL_MS } from '@/hooks/useScenarios';
import { computeReachableMap } from '@/packages/movement';
import { getFormationChangeMpCost } from '@/packages/movement';
import { useGameEngine } from '@/hooks/useGameEngine';
import { useTeamAlliances } from '@/hooks/useTeamAlliances';
import { useMessageSync } from '@/hooks/useMessageSync';
import { useScenarioToast } from '@/hooks/useScenarioToast';
import { useSharedStats } from '@/hooks/useSharedStats';
import Toast from '@/components/Toast';
import { useProfile } from '@/hooks/useProfile';
import { useReplay } from '@/hooks/useReplay';
import { useParticipants } from '@/hooks/useParticipants';
import { useParticipantNames } from '@/hooks/useParticipantNames';
import { useScenarioCapabilities } from '@/hooks/useScenarioCapabilities';
import { usePing } from '@/hooks/usePing';
import { canActOnUnit, canAdjustUnit, allTrueCapabilities } from '@/packages/world';
import { isUnitInteractable } from '@/packages/units';
import { LeftPanel } from './LeftPanel';
import { type ShipLibraryEntry } from '@/hooks/useShipTemplates';
import { useShips } from '@/hooks/useShips';
import { useCampaignShips } from '@/hooks/useCampaignShips';
import { DryDockWindow } from './DryDockWindow';
import { CampaignDropModal } from './CampaignDropModal';
import { FreePlacementModal, type FreePlacementRequest } from './FreePlacementModal';
import { FreePlacementAirModal, type FreePlacementAirRequest } from './FreePlacementAirModal';
import {
  shipRowFromParts,
  computeShipReachable,
  shipTurnDistance,
  declareSpeed,
  shipStepRemaining,
  shipRoundRemaining,
  shipRoundSpent,
  shipHasPilot,
  shipHasLivingHero,
  shipHasLivingHeroOfTeam,
  shipEligibleForDeclaration,
  missingDeclarationShips,
  shipIsFirstDeclaration,
  displayedShipSpeed,
  rebuildStepBudgetPreservingMoved,
  resolveShipWeaponDamage,
  ramDamageDice,
  shipCollisionDamage,
  damagePastThreshold,
  cargoHazardSpec,
  ramShiftDirection,
  shipWeaponCards,
  fireShipWeapon,
  shipAttackMode,
  pickShipComponent,
  pickShipComponentWithRoll,
  shipHitCards,
  findCardKeyForComponent,
  findCardKeysForComponent,
  shipStationCards,
  shipStationStats,
  bestCheckBonus,
  cardCommandBonus,
  addHelmSpellSlots,
  helmSpellSlotsUsed,
  applyShipCardEdit,
  type ShipCardEdit,
  setCardCommandBonus,
  clearCardCommandBonus,
  shipCaptainHero,
  shipHelmsmanHero,
  shipRamPayer,
  shipIsLocked,
  shipLockPartners,
  shipIncomingLocks,
  addShipLock,
  withoutPiercingLocks,
  withoutGrappleLocks,
  withoutLocksTargeting,
  type ShipLockEdge,
  shipCanDrift,
  shipDriftSpeed,
  shipDriftStepRemaining,
  shipDriftHexes,
  SHIP_DRIFT_COLLISION_DC,
  spellSlotCostForHexes,
  shipCardStepsRemaining,
  helmTurnWindowActive,
  EMPTY_HELM_TURN_WINDOW,
  type ShipHelmTurnWindow,
  needsStationReplacement,
  effectiveShipStats,
  shipSailRudderManning,
  shipAtmospherePools,
  shipAtmosphereSpend,
  shipIsGrounded,
  shipMeleeThreat,
  type ShipReachEntry,  type ShipDerivedStats,
  shipHelmOwner,
  captaincyBonus,
  captaincyBonusFor,
  signedBonus,
  computeShipBuild,
  shipViewerAccess,
  shipCardFunctionHeroes,
  shipCommandHero,
  shipHeroesOnCard,
  shipCardCrewCount,
  shipCanSpendCardStep,
  shipCardRepairLocked,
  cardLockedByRepair,
  cardRepairLockActive,
  setCardRepairLock,
  spendCardSteps,
  manualShipWeaponLoad,
  adjustStepBudget,
  SHIP_HULL_REPAIR_CAPACITY,
  shipHullCardKey,
  shipHullDestroyed,
  shipHullBoxes,
  shipDeckCardKey,
  shipIsDestroyed,
  shipRepairableComponentCards,
  restoreCardBox,
  resolveHullRepair,
  cargoManifestMass,
  cargoQuantity,
  cargoUnitMass,
  cargoUnitLabel,
  updateCargoLine,
  removeCargoLine,
  computeCargoCapacity,
  consumeCargoQuantity,
  normalizeCargoManifest,
  minHpAfterDamage,
  pruneShipCrewState,
  pruneShipStations,
  shipCrewIds,
  type ShipRuntime,
  type CampaignShip,
  campaignBaseName,
  campaignDisplayName,
  campaignFamily,
  campaignFamilyOf,
  campaignNextNumeral,
  campaignSlotTaken,
  type ShipCardStepState,
  type ShipViewerAccess,
  survivingSailRudder,
  componentTonsForDamage,
  cappedComponentTons,
  packCargoBoxes,
  rollDestroyedCargoBoxes,
  removeCargoBoxes,
  cargoDamageSummary,
  mergeCargoItems,
  shipCardCrewTargets,
  pickDistinct,
  rollMaxTargets,
  formatShipAttackDetail,
  formatShipCheckDetail,
  formatShipDamageDetail,
  formatShipMaxTargetDetail,
  shipExposedDeckHeroes,
  unitCombatPosition,
} from '@/packages/ships';
import { ShipWindow } from './ShipWindow';
import { SpeedDeclarationPanel } from './SpeedDeclarationPanel';
import { ShipDeclarationWindow, type DeclarationRow } from './ShipDeclarationWindow';
import { shipDisplayName } from './shipLabels';
import type { CrewDraft } from '@/components/ShipRenderer/CrewAdjustDialog';
import type { CargoManifestItem } from '@/types/ship';
import { shipImageHeightPx, shipImageOffsetPx } from '@/components/ShipRenderer/shipImageScale';
import { SailingShipIcon } from './ShipSelector';
import { AiPanel } from './AiPanel';
import { AiOverlayData } from './aiTypes';
import { isAiControllable } from '@/packages/ai';
import { ContextMenu } from './ContextMenu';
import { ShipContextMenu } from './ShipContextMenu';
import { TeamContextMenu } from './TeamContextMenu';
import { WeaponSelect } from './WeaponSelect';
import { MountTargetChoice } from './MountTargetChoice';
import { UnitTooltip } from './UnitTooltip';
import { ShipTooltip } from './ShipTooltip';
import { MapInfoTooltip } from './MapInfoTooltip';
import { ReplayOverlay } from './ReplayOverlay';
import { Floating } from './Floating';
import { WindowFrame } from '@/components/shared/WindowFrame';
import { UnitEditorModal } from './UnitEditorModal';
import { PingLayer } from './PingLayer';
import { TEAM_COLORS, TEAMS, Team } from '@/packages/units';
import { TeamChip } from '@/components/TokenRenderer/TeamChip';
import { isUnitRouted, areHexesAdjacent, setHeroMoraleBoostEnabled as setHeroMoraleBoostAmbient, setZocPursuitEnabled as setZocPursuitAmbient } from '@/packages/morale';
import { isHostile, allianceOf, sameAlliance, facingToward, inFacingSector, HEX_DIRS, hexDirIndex, rollDamageDetailed } from '@/packages/primitives';
import { canRally } from '@/packages/morale';
import { computeVisibleHexes, computeFog, hexKey, DEFAULT_SIGHT_RADIUS, FOG_UNSEEN_GM_ALPHA, FOG_UNSEEN_PLAYER_ALPHA } from '@/packages/world';
import { supabase } from '@/packages/infra/supabase';
import { getFormationMultiplier, getFormationModifier, computeEffectiveMovement, getRowCapacity, acVsWarMachine } from '@/packages/units';
import { computeAttackCount } from '@/packages/combat';
import { useMagicCast } from '@/hooks/useMagicCast';
import type { MagicCastState } from '@/hooks/useMagicCast';
import { MagicCastModal } from './MagicCastModal';
import { HEX_SIZE, TOKEN_WIDTH, TOKEN_HEIGHT, DEFAULT_GRID_RADIUS, MapBackgroundConfig, TerrainCosts, PlacedShip, airOccupiedHexes, computeOccupiedHexes, computeThreatHexes, makeCostOfHex, mpCostOverrides, isHexOnGrid, type ThreatShip } from '@/packages/world';
import { withdrawDestinations, canWithdraw, WITHDRAW_ACTION_COST, isRotationAffordable } from '@/packages/movement';
import { canReachStructure, canFly, parseClimbTo, isAirborne, flyMax, elevationOffset, hexDirection } from '@/packages/movement';
import { Walls, edgeRef, nearestEdge, isDestructibleWall, wallHp, type EdgeRef } from '@/packages/movement';
import { MapStructures, parseStructures, structuresToWalls, structureRangeBonus, structureZones, isHexStructureKey, canToggleStructureDoor, structureSurfaceAt, edgeShowsLadder, structureElevation, edgeKeysAroundHex, floatingUnits, structureDoorState, structureHasDoor, buildFreePlacementOptions, structureTemplatesWithSnapshots, type FreePlacementOption } from '@/packages/movement';
import { StructureTemplate, StructureInstance } from '@/types/structure';
import { getStructureTemplates } from '@/packages/infra';
import { wallAttackKind, resolveWallAttack, edgeHexes } from '@/packages/combat';
import { hexStructureAttackKind, resolveHexStructureAttack, isAttackableHexStructure, structureDoorMax } from '@/packages/combat';
import { formatStructureAttackRolls, formatStructureToHit, formatSpellRollLine, heroAuraBonus } from '@/packages/units';
import type { SaveStat } from '@/packages/units';
import { StructureEditModal, StructureInstancePatch } from '@/components/StructureEditModal';
import { unitAttackCap } from '@/packages/combat';
import { newEffectKey, rangeBonusAt, saveRollFlags, effectSaveBonus } from '@/packages/effects';
import { canWeaponAttack, isRangedCapableWeapon } from '@/packages/combat';
import { MapEntity } from '@/packages/world';
import { getActiveGroups, advanceTurn, advanceShipStep } from '@/packages/world';
import {
  beginNextWave,
  completedWaveForPhase,
  defaultHalloweenSiegeConfig,
  isHalloweenSiegeConfigValid,
  parseHalloweenSiegeConfig,
  planSiegeSpawn,
  shouldAnnounceWaveCompletion,
  siegePhaseForTurn,
  toggleNextWaveArm,
  type HalloweenSiegeConfig,
  type SiegePhase,
} from '@/packages/world';
import { HalloweenSiegeWindow } from './HalloweenSiegeWindow';
import { OVERLAY } from './overlayColors';
import { AddEffectModal } from './AddEffectModal';
import { EffectFormModal, EffectFormValue } from './EffectFormModal';
import { EffectCatalogTemplate, templateById } from '@/packages/effects';
import { EffectModifier, EffectTemplate as EffectLibraryTemplate, mapEffectRow, modifierAmount } from '@/packages/effects';
import { expandHexEffects, normalizeGroundEffectKinds } from '@/packages/effects';
import { routeUnit, fallSteps, detachOnDeath } from './routeUnit';
import { ScenarioStatsModal } from './ScenarioStatsModal';
import { parseDragPayload } from './EffectsPanel';
import { useCommandLogRows, fetchCommandRowsWithSubSteps } from '@/hooks/useCommandLogRows';
import { buildFallen } from '@/packages/battle';
import { useCanvasDraw } from './useCanvasDraw';
import { useReactionActions } from './useReactionActions';
import { useMoveActions } from './useMoveActions';
import { useCastActions } from './useCastActions';
import { useCombatActions } from './useCombatActions';
import { deckMagicTargets, resolveDeckHeroDamage, formatDeckMagicDetail } from './deckMagic';
import { computeOverlayMap } from './useOverlay';
import { TopBar } from './TopBar';
import { SoftEnforcementModals, type PendingWallAttack, type PendingRotate } from './SoftEnforcementModals';

interface ScenarioMapProps {
  scenarioId: string;
  /** Standalone replay session (Mode 1). When true, the map opens in replay mode. */
  replayMode?: boolean;
}

function DragGhost({ x, y, zoom, offsetX, offsetY }: { x: number; y: number; zoom: number; offsetX: number; offsetY: number }) {
  return (
    <div
      className="absolute pointer-events-none border-2 border-dashed border-yellow-400 rounded-full"
      style={{
        left: `${x * zoom + offsetX}px`,
        top: `${y * zoom + offsetY}px`,
        width: `${TOKEN_WIDTH * zoom}px`,
        height: `${TOKEN_HEIGHT * zoom}px`,
        transform: 'translate(-50%, -50%)',
        background: 'rgba(250,204,21,0.2)',
      }}
    />
  );
}

function ShipDragGhost({
  x,
  y,
  zoom,
  offsetX,
  offsetY,
  imageUrl,
  keelLength,
  imageOffsetY,
  name,
}: {
  x: number;
  y: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  imageUrl: string;
  keelLength: number;
  imageOffsetY: number;
  name: string;
}) {
  const height = shipImageHeightPx(keelLength, HEX_SIZE) * zoom;
  const imageOffset = shipImageOffsetPx(imageOffsetY, HEX_SIZE) * zoom;
  return (
    <div
      className="absolute pointer-events-none"
      style={{
        left: `${x * zoom + offsetX}px`,
        top: `${y * zoom + offsetY}px`,
        transform: 'translate(-50%, -50%)',
      }}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          className="max-w-none opacity-75"
          style={{
            height: `${height}px`,
            width: 'auto',
            transform: `translateY(${-imageOffset}px)`,
            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.9))',
          }}
        />
      ) : (
        <div className="flex flex-col items-center text-yellow-300/80">
          <SailingShipIcon size={Math.max(16, Math.min(48, height * 0.4))} />
          <span className="text-[10px] whitespace-nowrap">{name}</span>
        </div>
      )}
    </div>
  );
}

/** The drag-target filter a held modifier selects. Shift/1 -> structure,
 *  Space/2 -> ground, 3 -> air (first pressed wins). */
const FILTER_KIND: Record<string, Exclude<TargetFilter, null>> = {
  shift: 'structure',
  d1: 'structure',
  space: 'ground',
  d2: 'ground',
  d3: 'air',
};

/** A stable id for a filter-modifier keydown/keyup (aliases share the kind), or null. */
function filterKeyId(e: KeyboardEvent): string | null {
  if (e.key === 'Shift') return 'shift';
  if (e.code === 'Space') return 'space';
  if (e.code === 'Digit1' || e.key === '1') return 'd1';
  if (e.code === 'Digit2' || e.key === '2') return 'd2';
  if (e.code === 'Digit3' || e.key === '3') return 'd3';
  return null;
}

type DroppedEffect = {
  id?: string;
  name: string;
  color: string;
  imageUrl: string;
  imageScale: number;
  transparentBackground: boolean;
  layer: 'above' | 'below';
  scope: 'unit' | 'zone' | 'both';
  defaultDuration: number;
  permanent: boolean;
  modifiers: {
    kind: string;
    dice?: string;
    healing?: boolean;
    savingThrow?: 'Str' | 'Dex' | 'Con' | 'Int' | 'Wis' | 'Cha' | null;
    saveDC?: number | null;
    onSaveHalfOrNeg?: boolean;
    mode?: 'melee' | 'ranged';
    direction?: 'in' | 'out' | 'both';
  }[];
};

/** Build an editable form value from a dropped template. */
function formFromDrop(t: DroppedEffect, casterTeam: string): EffectFormValue {
  return {
    name: t.name,
    color: t.color,
    imageUrl: t.imageUrl,
    imageScale: t.imageScale ?? 100,
    transparentBackground: t.transparentBackground ?? false,
    layer: t.layer,
    duration: t.defaultDuration,
    elevation: (t as any).elevation ?? 0,
    casterTeam,
    scope: t.scope,
    permanent: t.permanent,
    modifiers: t.modifiers.map(m => ({
      kind: m.kind as EffectModifier['kind'],
      ...(m.dice ? { dice: m.dice } : {}),
      ...(m.healing ? { healing: true } : {}),
      ...(m.savingThrow ? { savingThrow: m.savingThrow } : {}),
      ...(m.saveDC != null ? { saveDC: m.saveDC } : {}),
      ...(m.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: m.onSaveHalfOrNeg } : {}),
      ...(m.mode ? { mode: m.mode } : {}),
      ...(m.direction ? { direction: m.direction } : {}),
    })),
  };
}

/** Build an editable form value from a placed ground zone. */
function formFromZone(z: GroundEffect): EffectFormValue {
  return {
    name: z.name,
    color: z.color,
    imageUrl: z.imageUrl ?? '',
    imageScale: z.imageScale ?? 100,
    transparentBackground: z.transparentBackground ?? false,
    layer: z.layer ?? 'below',
    duration: z.turnsLeft,
    elevation: z.elevation ?? 0,
    casterTeam: z.casterTeam ?? '',
    permanent: !!z.permanent,
    modifiers: [{
      kind: z.kind as EffectModifier['kind'],
      ...(z.dice ? { dice: z.dice } : {}),
      ...(z.healing ? { healing: true } : {}),
      ...(z.savingThrow ? { savingThrow: z.savingThrow } : {}),
      ...(z.saveDC != null ? { saveDC: z.saveDC } : {}),
      ...(z.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: z.onSaveHalfOrNeg } : {}),
      ...(z.mode ? { mode: z.mode } : {}),
      ...(z.direction ? { direction: z.direction } : {}),
    }],
  };
}

/** Build an editable form value from a placed unit effect. */
function formFromUnitEffect(e: import('@/types/gameProtocol').UnitEffect): EffectFormValue {
  return {
    name: e.name,
    color: e.color,
    imageUrl: e.imageUrl ?? '',
    imageScale: e.imageScale ?? 100,
    transparentBackground: e.transparentBackground ?? false,
    layer: e.layer ?? 'below',
    duration: Math.max(1, e.turnsLeft),
    elevation: (e as any).elevation ?? 0,
    casterTeam: e.casterTeam ?? '',
    permanent: !!e.permanent,
    modifiers: [{
      kind: e.kind as EffectModifier['kind'],
      ...(e.dice ? { dice: e.dice } : {}),
      ...(e.healing ? { healing: true } : {}),
      ...(e.savingThrow ? { savingThrow: e.savingThrow } : {}),
      ...(e.saveDC != null ? { saveDC: e.saveDC } : {}),
      ...(e.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: e.onSaveHalfOrNeg } : {}),
      ...(e.mode ? { mode: e.mode } : {}),
      ...(e.direction ? { direction: e.direction } : {}),
    }],
  };
}

/** Free Move auto-disables after this long once explicitly turned ON mid-session. */
const FREE_MOVE_AUTO_OFF_MS = 60_000;

/** Best Helmsman actor on the ship's helm cards (higher of Wis or Int). */
function bestHelmActorBonus(
  ship: ShipRuntime,
  units: Unit[],
): { bonus: number; name: string } | null {
  return shipFunctionalCardKeys(ship, 'Helm')
    .map(key => bestShipActorBonus(ship, key, ['wis', 'int'], units))
    .filter((v): v is { bonus: number; name: string } => !!v)
    .sort((a, b) => b.bonus - a.bonus)[0] ?? null;
}

/** The two forward hexes a ship can ram into. */
function shipRamFrontHexes(ship: ShipRuntime): Hex[] {
  if (!ship.hex) return [];
  return [4, 5].map(delta => {
    const dir = HEX_DIRS[(ship.facing + delta) % 6];
    return {
      q: ship.hex!.q + dir.q,
      r: ship.hex!.r + dir.r,
      s: -(ship.hex!.q + dir.q) - (ship.hex!.r + dir.r),
    };
  });
}

/** Card keys for a component that still have at least one box (not destroyed). */
function shipFunctionalCardKeys(ship: ShipRuntime, name: string): string[] {
  const build = ship.snapshot?.build;
  if (!build) return [];
  const keys = findCardKeysForComponent(build, name);
  const hitCards = new Map(shipHitCards(build).map(c => [c.key, c.tons]));
  return keys.filter(key => {
    if (cardRepairLockActive(ship.cardState, key)) return false;
    const tons = hitCards.get(key) ?? 0;
    const destroyed = Number(ship.boxState?.[key] ?? 0);
    return tons - destroyed > 0;
  });
}

function shipHelmOccupant(ship: ShipRuntime, units: Unit[], alliances: Record<string, AllianceGroup>): {
  hero: Unit | null;
  crewCount: number;
  team: string | null;
  alliance: AllianceGroup | null;
} {
  const owner = shipHelmOwner(ship, units);
  return {
    ...owner,
    alliance: owner.team ? allianceOf(owner.team, alliances) : null,
  };
}

function shipBridgeHero(ship: ShipRuntime, units: Unit[]): Unit | null {
  for (const key of shipFunctionalCardKeys(ship, 'Command bridge')) {
    const station = ship.stations?.[key];
    const heroId = station?.heroIds?.[0] ?? station?.heroId;
    const hero = heroId ? units.find(u => u.id === heroId && !u.isDeleted) ?? null : null;
    if (hero) return hero;
  }
  return null;
}

/** Ship colour/owner alliance: helm hero -> helm crew team -> none. */
function shipOwnerAlliance(ship: ShipRuntime, units: Unit[], alliances: Record<string, AllianceGroup>): AllianceGroup | null {
  return shipHelmOccupant(ship, units, alliances).alliance;
}

/** A hostile ship in one of the attacker's two forward hexes. */
function isHostileRamTarget(
  attacker: ShipRuntime,
  target: ShipRuntime,
  units: Unit[],
  alliances: Record<string, AllianceGroup>,
): boolean {
  if (!attacker.hex || !target.hex) return false;
  if (!shipRamFrontHexes(attacker).some(h => h.q === target.hex!.q && h.r === target.hex!.r)) return false;
  const targetAlliance = shipOwnerAlliance(target, units, alliances);
  return targetAlliance !== null && targetAlliance !== shipOwnerAlliance(attacker, units, alliances);
}

/** Who may declare speed: helm hero -> same-alliance bridge hero -> null (DM). */
function shipControlTeam(ship: ShipRuntime, units: Unit[], alliances: Record<string, AllianceGroup>): string | null {
  const helm = shipHelmOccupant(ship, units, alliances);
  if (helm.hero?.team) return helm.hero.team;
  const bridge = shipBridgeHero(ship, units);
  if (bridge?.team && helm.alliance && allianceOf(bridge.team, alliances) === helm.alliance) {
    return bridge.team;
  }
  return null;
}

/**
 * The side a ship acts for: helm hero, else the same-alliance bridge hero, else
 * its NPC crew team. Used where a merchant/crew-only ship has no hero (the DM
 * operating it, the ship's own turn gate and its pool refill).
 */
function shipOperatingTeam(ship: ShipRuntime, units: Unit[], alliances: Record<string, AllianceGroup>): string | null {
  return shipControlTeam(ship, units, alliances)
    ?? shipHelmOwner(ship, units).team
    ?? ship.crewTeam
    ?? null;
}

/** A ship may act during its own alliance's turn or in free play. The GM does
 *  not bypass the turn gate; control is rule-based for everyone. */
function canControlShip(
  ship: ShipRuntime,
  units: Unit[],
  alliances: Record<string, AllianceGroup>,
  myTeam: string | null,
  isGM: boolean,
  currentTurnAlliance: AllianceGroup | null,
): boolean {
  if (isGM) {
    if (currentTurnAlliance === null) return true;
    return shipOwnerAlliance(ship, units, alliances) === currentTurnAlliance;
  }
  const controlTeam = shipControlTeam(ship, units, alliances);
  if (!controlTeam || !myTeam || controlTeam !== myTeam) return false;
  // Free play keeps the piloting rule but has no alliance turn/limits.
  if (currentTurnAlliance === null) return true;
  return shipOwnerAlliance(ship, units, alliances) === currentTurnAlliance;
}

/** A ship card action may be ordered when its side holds the turn. */
function canActOnShipCard(
  actorTeam: string | null | undefined,
  alliances: Record<string, AllianceGroup>,
  currentTurnAlliance: AllianceGroup | null,
): boolean {
  if (currentTurnAlliance === null) return true;
  return !!actorTeam && allianceOf(actorTeam, alliances) === currentTurnAlliance;
}

/** Straight-line distance since the last facing change at a path index. The
 *  walk backwards stops at a turn; if the whole prefix is one straight line, the
 *  ship's pre-move `startTurns` is added. */
function straightDistanceAtPath(path: Hex[], index: number, startTurns: number): number {
  if (index <= 0) return Math.max(1, startTurns);
  let dist = 1;
  for (let j = index; j >= 2; j -= 1) {
    const nextDir = hexDirIndex(path[j - 1], path[j]);
    const prevDir = hexDirIndex(path[j - 2], path[j - 1]);
    if (nextDir !== prevDir) break;
    dist += 1;
  }
  let reachesStart = true;
  for (let j = 2; j <= index; j += 1) {
    if (hexDirIndex(path[j - 2], path[j - 1]) !== hexDirIndex(path[j - 1], path[j])) {
      reachesStart = false;
      break;
    }
  }
  return Math.max(1, dist + (reachesStart ? Math.max(0, startTurns) : 0));
}

/**
 * Occupied hexes for a ship's movement layer, using the SAME ground/roof/air
 * stacking rule as units: a grounded or roofed ship is blocked only by tokens
 * standing on that same surface; an airborne ship shares the single air slot
 * with every airborne unit/ship. Hidden tokens never block.
 */
function shipOccupiedHexes(
  ship: ShipRuntime,
  ships: ShipRuntime[],
  units: Unit[],
  structures: MapStructures,
  templates: Record<string, StructureTemplate>,
): Set<string> {
  const elevation = Math.max(0, Math.round(ship.elevation ?? 0));
  const surface = structureSurfaceAt(ship.hex, structures, templates);
  const airborne = elevation > surface;
  const occupied = airborne
    ? airOccupiedHexes(units)
    : computeOccupiedHexes(units, undefined, elevation);
  for (const other of ships) {
    if (other.id === ship.id || !other.hex || other.isDeleted || other.hidden) continue;
    const otherElevation = Math.max(0, Math.round(other.elevation ?? 0));
    const otherSurface = structureSurfaceAt(other.hex, structures, templates);
    const otherAirborne = otherElevation > otherSurface;
    if (airborne ? otherAirborne : (!otherAirborne && otherElevation === elevation)) {
      occupied.add(`${other.hex.q},${other.hex.r}`);
    }
  }
  return occupied;
}

/** Dry dock: clear every cargo-mechanism jam for free. */
function clearCardJams(cardState: ShipCardStepState | null | undefined): ShipCardStepState {
  const next: ShipCardStepState = {};
  for (const [key, entry] of Object.entries(cardState ?? {})) {
    next[key] = entry.jammed ? { ...entry, jammed: false } : entry;
  }
  return next;
}

function shipCardDestroyed(ship: ShipRuntime, cardKey: string): boolean {
  const build = ship.snapshot?.build;
  if (!build) return false;
  const card = shipHitCards(build).find(c => c.key === cardKey);
  const hullKey = shipHullCardKey(build);
  const tons = card?.tons ?? (cardKey === hullKey ? shipHullBoxes(build) : 0);
  if (tons <= 0) return false;
  return Number(ship.boxState?.[cardKey] ?? 0) >= tons;
}

/**
 * Clear the occupants of a destroyed station. Crew return to reserve; heroes
 * stay aboard with no station so the ship window falls back to Deck/Cargo.
 * Mutates the supplied next-state objects and returns the hero edit sub-steps.
 */
function clearDestroyedCardOccupants(
  ship: ShipRuntime,
  cardKey: string,
  units: Unit[],
  nextStations: ShipRuntime['stations'],
  nextCrewState: ShipRuntime['crewState'],
): SubStep[] {
  const station = nextStations[cardKey];
  if (!station) return [];
  for (const crewId of station.crewIds ?? []) {
    nextCrewState[crewId] = { ...(nextCrewState[crewId] ?? {}), station: null };
  }
  const heroIds = new Set([
    ...(station.heroIds ?? []),
    ...(station.heroId ? [station.heroId] : []),
  ]);
  const steps: SubStep[] = [];
  for (const heroId of Array.from(heroIds)) {
    const hero = units.find(u => u.id === heroId && !u.isDeleted);
    if (!hero) continue;
    steps.push({
      type: 'EDIT_UNIT',
      unitId: heroId,
      description: `${hero.unitName} left a destroyed station`,
      changes: [{ field: 'shipStationKey', from: hero.shipStationKey ?? null, to: null }],
    });
  }
  nextStations[cardKey] = {
    ...station,
    heroId: null,
    heroIds: [],
    crewIds: [],
    heroPositions: {},
  };
  return steps;
}

/** Hero capacity of a card: its crew requirement; Deck + Cargo are unlimited. */
function shipCardHeroCapacity(ship: ShipRuntime, cardKey: string): number {
  const build = ship.snapshot?.build;
  if (!build) return 1;
  if (shipCardDestroyed(ship, cardKey)) return 0;
  // Station cards (Helm/Bridge/Sail/Rudder/Weapon) shrink with box damage for
  // Sail/Rudder; use the same visible capacity the deck renders.
  const stationCard = shipStationCards(build, { boxState: ship.boxState }).find(c => c.key === cardKey);
  if (stationCard) return stationCard.crewRequired;
  const hullKey = shipHullCardKey(build);
  if (cardKey === hullKey) return SHIP_HULL_REPAIR_CAPACITY;
  const deckKey = shipComponentCardKey(ship, 'Deck');
  const cargoKey = shipComponentCardKey(ship, 'Cargo');
  if (cardKey === deckKey) return Number.POSITIVE_INFINITY;
  if (cardKey === cargoKey) return 3;

  const weapon = shipWeaponCards(build).find(c => c.key === cardKey);
  if (weapon) return Math.max(0, Math.ceil(weapon.crew));

  if (cardKey.startsWith('component:')) {
    const rawId = cardKey.slice('component:'.length);
    const perUnit = /:\d+$/.test(rawId);
    const id = rawId.replace(/:\d+$/, '');
    const component = build.components.find(c => c.id === id);
    if (!component) return 0;
    if (component.name === 'Sail') return perUnit ? 1 : Math.max(1, Math.floor(build.sails / 4));
    if (component.name === 'Rudder') return perUnit ? 1 : Math.max(1, Math.ceil(build.rudders / 2));
    // Helm and Command bridge cards use their own crew requirement. Multiplying
    // by the ship-wide count made a per-unit Helm card (one visible slot) accept
    // two occupants when the ship had two helms.
    return Math.max(0, Math.ceil(component.crew));
  }

  if (cardKey.startsWith('optional:')) {
    const parts = cardKey.slice('optional:'.length).split(':');
    const id = parts[0];
    const component = build.components.find(c => c.id === id);
    if (!component) return 0;
    const count = parts.length > 1 ? 1 : (build.templateComponents.find(r => r.componentId === id)?.count ?? 1);
    return Math.max(0, Math.ceil(component.crew * count));
  }

  return 1;
}

/** Card key for a built-in component name (Helm, Command bridge, Cargo...). */
function shipComponentCardKey(ship: ShipRuntime, name: string): string | null {
  const build = ship.snapshot?.build;
  if (!build) return null;
  // A one-point hull has no Deck card (entry via Cargo); do not return a phantom key.
  if (name === 'Deck') return shipDeckCardKey(build);
  return findCardKeyForComponent(build, name);
}

/** Best Dex-based attack bonus among the PC/crew assigned to a weapon card. */
function shipWeaponBestAttacker(ship: ShipRuntime, cardKey: string, units: Unit[]): number | null {
  const best = bestShipActorBonus(ship, cardKey, 'dex', units);
  return best ? best.bonus : null;
}



const SHIP_REGION_LABELS: Record<string, string> = {
  bow: 'Bow',
  port: 'Port',
  body: 'Body',
  starboard: 'Starboard',
  stern: 'Stern',
};

/**
 * Human station label for command/undo messages. Weapons include their deck
 * region when the same weapon name appears more than once; a region with
 * several identical weapons also shows an ordinal.
 */
function shipStationLabel(ship: ShipRuntime, cardKey: string): string {
  const build = ship.snapshot?.build;
  if (!build) return cardKey;
  const cards = shipStationCards(build, { boxState: ship.boxState });
  const card = cards.find(c => c.key === cardKey);
  if (!card) return cardKey;
  if (card.kind !== 'weapon') return card.name;
  const sameName = cards.filter(c => c.kind === 'weapon' && c.name === card.name);
  if (sameName.length <= 1) return card.name;
  const region = card.region ? (SHIP_REGION_LABELS[card.region] ?? card.region) : 'Unknown';
  const sameRegion = sameName.filter(c => c.region === card.region);
  const ordinal = sameRegion.findIndex(c => c.key === cardKey) + 1;
  return `${card.name} (${region}${sameRegion.length > 1 ? ` ${ordinal}` : ''})`;
}

type ShipCheckStat = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

function bestShipActorBonus(
  ship: ShipRuntime,
  cardKey: string,
  stat: ShipCheckStat | ShipCheckStat[],
  units: Unit[],
): { bonus: number; name: string } | null {
  const stats = Array.isArray(stat) ? stat : [stat];
  const station = ship.stations?.[cardKey];
  if (!station) return null;
  let best: { bonus: number; name: string } | null = null;
  for (const crewId of station.crewIds ?? []) {
    if (ship.crewState?.[crewId]?.dead) continue;
    const crew = ship.snapshot?.template?.crews?.find(c => c.id === crewId);
    if (!crew) continue;
    const bonus = bestCheckBonus(crew, stats, true);
    if (!best || bonus > best.bonus) best = { bonus, name: crew.name || 'Crew' };
  }
  const heroIds = new Set([
    ...(station.heroIds ?? []),
    ...(station.heroId ? [station.heroId] : []),
  ]);
  for (const heroId of Array.from(heroIds)) {
    const hero = units.find(u => u.id === heroId && !u.isDeleted);
    if (!hero) continue;
    const bonus = bestCheckBonus(hero, stats);
    if (!best || bonus > best.bonus) best = { bonus, name: hero.unitName };
  }
  return best;
}

/** Card-step gate for one card function use. `approvedNegative` bypasses a full ledger. */
function beginCardUse(
  ship: ShipRuntime,
  cardKey: string,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
  approvedNegative: boolean,
): { next: ShipCardStepState; spent: boolean } | null {
  // A card repaired from destroyed this turn is hard-locked (negative approval
  // cannot bypass it).
  if (cardLockedByRepair(ship.cardState, cardKey, turn)) return null;
  const canSpend = shipCanSpendCardStep(ship, cardKey, turn, step, mode);
  if (!canSpend && !approvedNegative) return null;
  return {
    next: canSpend ? spendCardSteps(ship.cardState, cardKey, turn, step, mode) : (ship.cardState ?? {}),
    spent: canSpend,
  };
}

/**
 * Spend the payer's home-card step first, then the controlled card's step. A
 * hero's home card is fixed, so this enforces at most one ship-card action per
 * hero per step. The home step is a hard block (negative approval does not
 * bypass it); negative approval only bypasses the controlled card's ledger.
 */
function beginShipCardAction(
  ship: ShipRuntime,
  cardKey: string,
  payer: Unit | null,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
  approvedNegative = false,
): { next: ShipCardStepState; spent: boolean } | null {
  const homeKey = payer?.shipStationKey ?? null;
  if (homeKey && homeKey !== cardKey) {
    const homeUse = beginCardUse(ship, homeKey, turn, step, mode, false);
    if (!homeUse) return null;
    const cardUse = beginCardUse({ ...ship, cardState: homeUse.next }, cardKey, turn, step, mode, approvedNegative);
    if (!cardUse) return null;
    return { next: cardUse.next, spent: homeUse.spent || cardUse.spent };
  }
  // Hero on the controlled card (or no hero payer): the card is the home card,
  // so an exhausted ledger is a hard block.
  return beginCardUse(ship, cardKey, turn, step, mode, false);
}

/** Message when the payer's home card has no step left this ship step. */
function homeStepBlocked(
  ship: ShipRuntime,
  payer: Unit | null,
  cardKey: string,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
): string | null {
  const homeKey = payer?.shipStationKey ?? null;
  if (!homeKey || homeKey === cardKey) return null;
  if (shipCanSpendCardStep(ship, homeKey, turn, step, mode)) return null;
  return `No ${shipStationLabel(ship, homeKey)} card step left for this action this step.`;
}

/** Set a ship's remaining movement to 0 for the current round (ram stop). */
function stoppedShipChanges(
  ship: ShipRuntime,
  mode: 'atmosphere' | 'wildspace',
  units: Unit[],
): { field: string; from: unknown; to: unknown }[] {
  if (mode === 'wildspace') {
    return [
      { field: 'stepBudget', from: ship.stepBudget ?? [0, 0, 0, 0, 0], to: [0, 0, 0, 0, 0] },
      { field: 'speedSpent', from: ship.speedSpent ?? 0, to: 0 },
    ];
  }
  const stats = effectiveShipStats(ship, units);
  const pools = shipAtmospherePools(ship, stats);
  return [
    { field: 'mpSpent', from: ship.mpSpent ?? 0, to: pools.mpMax },
    { field: 'fpSpent', from: ship.fpSpent ?? 0, to: pools.fpMax },
  ];
}

/** Clear every lock involving a destroyed/deleted ship (pair edges). */
function lockClearStepsForDestroyed(
  victim: ShipRuntime,
  ships: ShipRuntime[],
): SubStep[] {
  const steps: SubStep[] = [];
  for (const other of ships) {
    if (other.id === victim.id || other.isDeleted) continue;
    const next = withoutLocksTargeting(other, victim.id);
    if (next.length === (other.locks ?? []).length) continue;
    steps.push({
      type: 'SHIP',
      unitId: other.id,
      description: `${shipDisplayName(other)} released its lock on destroyed ${shipDisplayName(victim)}`,
      changes: [{ field: 'locks', from: other.locks ?? [], to: next }],
    });
  }
  if ((victim.locks ?? []).length > 0) {
    steps.push({
      type: 'SHIP',
      unitId: victim.id,
      description: `${shipDisplayName(victim)} locks cleared (destroyed)`,
      changes: [{ field: 'locks', from: victim.locks ?? [], to: [] }],
    });
  }
  return steps;
}

/** Heroes who pay for a weapon action by payer kind. Crew has no hero payer. */
function shipPayerHeroes(
  ship: ShipRuntime,
  units: Unit[],
  cardKey: string,
  payer: ShipActionPayer,
): Unit[] {
  if (payer === 'local') return shipHeroesOnCard(ship, units, cardKey);
  if (payer === 'command') {
    const captain = shipCaptainHero(ship, units);
    return captain ? [captain] : [];
  }
  if (payer === 'helm') {
    const helmsman = shipHelmsmanHero(ship, units);
    return helmsman ? [helmsman] : [];
  }
  return [];
}

/** The home card step a command/helm order spends (null for local/crew). */
function shipPayerHomeKey(ship: ShipRuntime, units: Unit[], payer: ShipActionPayer): string | null {
  if (payer === 'command') return shipCaptainHero(ship, units)?.shipStationKey ?? null;
  if (payer === 'helm') return shipHelmsmanHero(ship, units)?.shipStationKey ?? null;
  return null;
}

/** Where a destroyed Cargo box's barrels land. In atmosphere they fall onto a
 *  structure top when the ship is over one, otherwise the ground. Space has no
 *  elevation, so barrels land at 0 and carry no elevation mark. */
function cargoDebrisElevation(
  hex: Hex | null,
  mode: 'atmosphere' | 'wildspace',
  structures: MapStructures,
  templates: Record<string, StructureTemplate>,
): number {
  if (mode !== 'atmosphere' || !hex) return 0;
  return Math.max(0, Math.round(structureSurfaceAt(hex, structures, templates)));
}

/** One floating space mine object (AC 15 / 10 HP, 16d10 DT-gated). */
function spaceMineZone(hex: Hex, elevation: number, cargo: CargoManifestItem[], salvageFraction: number): GroundEffect {
  return {
    key: newEffectKey(),
    q: hex.q,
    r: hex.r,
    name: 'Space mine',
    color: '#b91c1c',
    kind: 'cargo_debris',
    transparentBackground: true,
    layer: 'above',
    elevation,
    zIndex: 50,
    duration: 0,
    turnsLeft: 0,
    permanent: true,
    cargo,
    barrelCount: 1,
    salvageFraction,
    hazard: { kind: 'dice', dice: '16d10', bypassDt: false },
    ac: 15,
    hp: 10,
    maxHp: 10,
    mine: true,
    armed: false,
    ownerShipId: null,
  };
}

/** The single ship-deck drop prompt: weapon + upcast damage + which exposed
 *  deck hero (or the ship itself) is the target. */
interface ShipDropState {
  unit: Unit;
  ship: ShipRuntime;
  cost: number;
  maxMP: number;
  isFree: boolean;
  canBoard: boolean;
  /** Offensive weapon indices that can reach the ship (arsenal order). */
  weaponIndices: number[];
  /** Currently selected weapon index (never written back to the unit). */
  selectedWeaponIndex: number;
  /** Upcast: leading damage-die count for the selected weapon. */
  damageDiceCount: number;
  /** Living heroes on the target ship's open Deck (visible/targetable). */
  exposedHeroes: Unit[];
}

/** Open the prompt when the player has a real choice (more than one weapon or an
 *  exposed deck hero) or could upcast a spell; mundane single-weapon shots fire
 *  directly. */
function shipDropNeedsPicker(pending: ShipDropState): boolean {
  if (pending.weaponIndices.length !== 1 || pending.exposedHeroes.length > 0) return true;
  const weapon = parseWeapons(pending.unit.weaponString || '')[pending.weaponIndices[0]];
  return !!weapon && weapon.magicDimension > 0 && !weapon.warMachine;
}

export function ScenarioMap({ scenarioId, replayMode = false }: ScenarioMapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedHex, setSelectedHex] = useState<Hex | null>(null);
  const { units, loading, error, addUnitFromTemplate, deleteUnit, applyLocalUnit, refreshUnitsByIds, refreshAllUnits, syncUnitDeltas, refreshTurnResources, sizeCategories } = useSupabaseSync(scenarioId);
  const { getMyRole, updateScreenshot, fetchScenarios, currentUser, fetchScenarioMapData, updateScenarioField, updateScenarioMapData } = useScenarios();
  const { addMessage, addError } = useMessageSync(scenarioId);
  const { toast: scenarioToast, showToast, dismissToast } = useScenarioToast(scenarioId);
  const { sharedStats, shareStats, clearSharedStats } = useSharedStats(scenarioId);
  const [isGM, setIsGM] = useState(false);
  // DM can assume a player role (effective GM off, SuperPlayer caps) so they don't
  // accidentally make GM-only changes. Real isGM stays for End Turn / heartbeat /
  // replay. A team is required to enter player mode (blocking picker).
  const [gmAsPlayer, setGmAsPlayer] = useState(false);
  const [showGmTeamPick, setShowGmTeamPick] = useState(false);
  // Interactive/editorial GM privileges are off while playing as a player; real
  // isGM stays for End Turn / heartbeat / replay. Declared early (used by
  // useTeamAlliances and the permission gates below).
  const effectiveIsGM = isGM && !gmAsPlayer;
  const [dmGone, setDmGone] = useState(false);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [currentTurnAlliance, setCurrentTurnAlliance] = useState<AllianceGroup | null>(null);
  const [turnNumber, setTurnNumber] = useState(0);
  // Tracks which units had a weapon manually selected this turn (turn number per
  // unit id) - auto-return to the primary ranged weapon skips those for the rest
  // of the turn so it never overrides a deliberate choice.
  const weaponSelectedTurnRef = useRef<Record<string, number>>({});
  const [freeMove, setFreeMove] = useState(false);
  // Free Move auto-off: when the GM explicitly turns free move ON mid-session, a
  // countdown starts and the toggle flips itself back OFF after 1 minute (the
  // Turn-0 default free_move stays permanent - only an explicit toggle arms it).
  const [freeMoveRemaining, setFreeMoveRemaining] = useState<number | null>(null);
  const freeMoveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const freeMoveTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isEndingTurn, setIsEndingTurn] = useState(false);
  // Defensive-archer reactions (opportunity fire), per-scenario GM toggle.
  const [archerReactionEnabled, setArcherReactionEnabled] = useState(false);
  const [mountedChargeEnabled, setMountedChargeEnabled] = useState(true);
  const [verboseMessages, setVerboseMessages] = useState(false);
  // Fog of war (per scenario): off by default; sight radius is the base each unit
  // reveals beyond its own hex (night vision raises it).
  const [fogOfWar, setFogOfWar] = useState(false);
  const [sightRadius, setSightRadius] = useState(DEFAULT_SIGHT_RADIUS);
  // AI Assist (GM tool): hands teams to a plotted (preview -> execute) enemy AI.
  const [aiAssistEnabled, setAiAssistEnabled] = useState(false);
  const [aiAssistPlayers, setAiAssistPlayers] = useState(false);
  // Hero morale boost (Commanding Presence / Heroic Inspiration) + heroic capacity.
  const [heroMoraleBoostEnabled, setHeroMoraleBoostEnabled] = useState(true);
  const [zocPursuitEnabled, setZocPursuitEnabled] = useState(true);
  // Spelljammer (DM-only): atmosphere vs wildspace, firing arcs, current step.
  const [shipMode, setShipMode] = useState<'atmosphere' | 'wildspace'>('atmosphere');
  const [shipFiringArcs, setShipFiringArcs] = useState(true);
  const [shipAtmosphereOffset, setShipAtmosphereOffset] = useState(true);
  const [shipStep, setShipStep] = useState(1);
  // AI selection state lives here so canvas clicks can toggle per-unit opt-out.
  const [aiTeams, setAiTeams] = useState<string[]>([]);
  const [aiExcluded, setAiExcluded] = useState<Record<string, boolean>>({});
  const [aiBusy, setAiBusy] = useState(false);
  // Last turn/round key whose turn-resource micro-sync has run.
  const turnResourceKeyRef = useRef<string | null>(null);
  // Overlay (checkmarks + preview routes) pushed by the AI panel to the canvas.
  const [aiOverlay, setAiOverlay] = useState<AiOverlayData | null>(null);
  const [showScenarioSettings, setShowScenarioSettings] = useState(false);
  const [halloweenSiege, setHalloweenSiege] = useState<HalloweenSiegeConfig | null>(null);
  const [showHalloweenSiege, setShowHalloweenSiege] = useState(false);
  const siegeSpawnTurnRef = useRef<number | null>(null);
  // Client-only display pref (this device): label EVERY move-preview hex with its
  // leftover MP, not just the movement-border hexes. Persisted per browser.
  const [showAllMoveMp, setShowAllMoveMp] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('quitter.showAllMoveMp') === '1',
  );
  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('quitter.showAllMoveMp', showAllMoveMp ? '1' : '0');
  }, [showAllMoveMp]);
  // Client-only drag-preview mode (this device): 'one' action per drag (default)
  // or 'all' remaining actions. Persisted per browser.
  const [movePreviewMode, setMovePreviewMode] = useState<'one' | 'all'>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('quitter.movePreviewMode') === 'all' ? 'all' : 'one',
  );
  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('quitter.movePreviewMode', movePreviewMode);
  }, [movePreviewMode]);
  // Client-only ship-deck rotation (this device, default on): turn the whole deck
  // and its cards with ship facing, or keep the layout always pointing up.
  const [shipLayoutRotates, setShipLayoutRotates] = useState<boolean>(() =>
    typeof window === 'undefined' || window.localStorage.getItem('quitter.shipLayoutRotates') !== '0',
  );
  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('quitter.shipLayoutRotates', shipLayoutRotates ? '1' : '0');
  }, [shipLayoutRotates]);

  // AI opt-outs reset at each turn change - every alliance activation starts fresh.
  const aiLastTurnKeyRef = useRef('');
  useEffect(() => {
    const key = `${currentTurnAlliance ?? 'fp'}:${turnNumber}:${shipMode === 'wildspace' ? shipStep : 0}`;
    if (aiLastTurnKeyRef.current && aiLastTurnKeyRef.current !== key) setAiExcluded({});
    aiLastTurnKeyRef.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTurnAlliance, turnNumber, shipMode, shipStep]);

  // One per-unit AI opt-out toggle, shared by canvas token clicks and the AI
  // panel roster. Keyed by unit id, so stacked ground/air units stay independent.
  const toggleAiExcluded = useCallback((unitId: string) => {
    setAiExcluded(prev => {
      const next = { ...prev };
      if (next[unitId]) delete next[unitId];
      else next[unitId] = true;
      return next;
    });
  }, []);

  // Command-log rows -> corpse piles + battle statistics (derived, undo-safe).
  const commandRows = useCommandLogRows(scenarioId);
  const corpseCounts = useMemo(() => buildFallen(commandRows), [commandRows]);
  const [showStats, setShowStats] = useState(false);
  const [statsRows, setStatsRows] = useState<CommandLogRow[] | null>(null);

  // Statistics need the command payloads; normal corpse piles use the compact
  // notice summary. Fetch the full log only while the stats modal is open.
  useEffect(() => {
    if (!showStats || sharedStats) {
      setStatsRows(null);
      return;
    }
    let cancelled = false;
    setStatsRows(null);
    void fetchCommandRowsWithSubSteps(scenarioId).then(rows => {
      if (!cancelled) setStatsRows(rows);
    });
    return () => { cancelled = true; };
  }, [showStats, sharedStats, scenarioId]);
  const [zoneMenu, setZoneMenu] = useState<{ hex: Hex; x: number; y: number } | null>(null);
  // Persistent per-hex effect editor (Shift + double-click) - Edit/Clone/Remove
  // per zone + "Remove all", staying open after each remove.
  const [hexEffectsModal, setHexEffectsModal] = useState<Hex | null>(null);
  const [backgroundConfig, setBackgroundConfig] = useState<MapBackgroundConfig | null>(null);
  // Edge walls authored/snapshotted (map_data.walls).
  const [walls, setWalls] = useState<Walls>({});
  // Placed structures (map_data.structures) - the source of truth; edge structures
  // are converted to `walls` for the runtime until the scenario is fully migrated.
  const [structures, setStructures] = useState<MapStructures>({});
  // Optimistic per-key apply for STRUCTURE commands (undo/redo/realtime).
  const setStructureLocal = useCallback((key: string, value: unknown | null) => {
    setStructures(prev => {
      const next = { ...prev };
      if (value === null || value === undefined) delete next[key];
      else next[key] = value as any;
      return next;
    });
  }, []);
  const [structureTemplateLibrary, setStructureTemplateLibrary] = useState<Record<string, StructureTemplate>>({});
  /**
   * Runtime template view: the shared library overlaid with each placed
   * structure's snapshot. Every rules/rendering consumer uses this, so a map is
   * self-contained even if a library template is later edited or deleted.
   */
  const structureTemplates = useMemo(
    () => structureTemplatesWithSnapshots(structures, structureTemplateLibrary),
    [structures, structureTemplateLibrary],
  );
  const [groundZones, setGroundZones] = useState<GroundEffect[]>([]);
  // Provenance of the snapshot currently loaded from a reusable map (maps.id).
  const [mapId, setMapId] = useState<string | null>(null);

  // Hex-structure modifiers are expanded into permanent ground zones so the ONE
  // ground-effect engine applies them (auras/range/ac/block_attacks/max_org_level_allowed/
  // entry/mp_cost). Edge structures stay on the edge path. Painted `groundZones`
  // remains the persisted/rendered list; `effectiveZones` is the engine view.
  const effectiveZones = useMemo(
    () => [...groundZones, ...structureZones(structures, structureTemplates)],
    [groundZones, structures, structureTemplates],
  );

  // Per-hex MP cost overrides from 'mp_cost' ("Terrain cost") ground zones -
  // a REPLACEMENT of the base 1 MP, highest wins (see `mpCostOverrides`). Uses
  // `effectiveZones` so a hex structure's own terrain-cost modifier counts too.
  // (Hex structure ENTRY MP is applied by `makeCostOfHex` directly.)
  const zoneMpCosts = useMemo(() => mpCostOverrides(effectiveZones), [effectiveZones]);
  // GM map-edit brushes: zone = template armed for placement (null = off).
  const [structurePaletteId, setStructurePaletteId] = useState<string | null>(null);
  const [selectedStructureKey, setSelectedStructureKey] = useState<string | null>(null);
  // Shift + double-click opens the instance editor for a placed structure.
  const [structureEditKey, setStructureEditKey] = useState<string | null>(null);
  const [zoneTemplate, setZoneTemplate] = useState<EffectCatalogTemplate | null>(null);
  // Temporary-effect modal target (context menu -> "Effects...").
  const [effectMenuUnit, setEffectMenuUnit] = useState<Unit | null>(null);
  // Routed retreat: deterministic path (see `routRetreatPath`); the card is
  // informational - the owner only picks whether an attached hero moves along.
  const [retreatPick, setRetreatPick] = useState<{
    unit: Unit;
    attacker: Unit | null;
    path: RoutPath;
    hero: Unit | null;
  } | null>(null);
  const [retreatHeroChoice, setRetreatHeroChoice] = useState<'move' | 'stay'>('move');
  const [retreatHoverHex, setRetreatHoverHex] = useState<string | null>(null);
  const routBusy = useRef(false);
  const routedHandled = useRef(new Set<string>());
  const routFlowRef = useRef<{ handle: (row: CommandLogRow) => Promise<void> } | null>(null);
  // Persist the docked side per scenario + user, like the open-tab state. Restore
  // only once the user id is known (auth settles after the first render), and only
  // persist on an explicit toggle - otherwise the default 'left' would overwrite a
  // saved 'right' during the pre-auth render.
  const [panelSide, setPanelSide] = useState<'left' | 'right'>('left');
  const [topBarHeight, setTopBarHeight] = useState(56);
  const appliedSideKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentUser?.id) return;
    const key = `leftPanelSide:${scenarioId}:${currentUser.id}`;
    if (appliedSideKeyRef.current === key) return;
    appliedSideKeyRef.current = key;
    try {
      setPanelSide(window.localStorage.getItem(key) === 'right' ? 'right' : 'left');
    } catch {
      setPanelSide('left');
    }
  }, [scenarioId, currentUser?.id]);
  const togglePanelSide = () => {
    setPanelSide(s => {
      const next = s === 'left' ? 'right' : 'left';
      if (currentUser?.id) {
        try {
          window.localStorage.setItem(`leftPanelSide:${scenarioId}:${currentUser.id}`, next);
        } catch {
          // ignore storage failures
        }
      }
      return next;
    });
  };

  // Default dry-dock placement keeps the game left panel visible (Messages etc.).
  const dryDockInitial = useMemo(
    () => ({ x: panelSide === 'left' ? 424 : 24, y: 56 }),
    [panelSide],
  );
  const dryDockInitialSize = useMemo(() => {
    if (typeof window === 'undefined') return { w: 1280, h: 820 };
    return {
      w: Math.max(720, Math.min(1280, window.innerWidth - 456)),
      h: Math.max(520, Math.min(820, window.innerHeight - 96)),
    };
  }, []);
  const [formationsMap, setFormationsMap] = useState<Record<string, Formation>>({});

  const unitMaxMP = (unit: Unit) =>
    computeEffectiveMovement(unit, getFormationMultiplier(formationsMap, unit.currentFormation, 'movement_multiplier'));
  const [overlayMap, setOverlayMap] = useState<Record<string, string>>({});
  // Leftover-MP text on the boundary of the drag preview (see `computeOverlayMap`).
  const [overlayLabels, setOverlayLabels] = useState<Record<string, string>>({});
  const [overlayInvalidTargetHex, setOverlayInvalidTargetHex] = useState<Hex | null>(null);
  // Free-placement level chooser (Unit Selector / Free Move / turn 0).
  const [freePlacement, setFreePlacement] = useState<FreePlacementRequest | null>(null);
  const [freePlacementAir, setFreePlacementAir] = useState<FreePlacementAirRequest | null>(null);
  // DM right-click on a boarded hero token in the ship window.
  const [shipHeroTeamMenu, setShipHeroTeamMenu] = useState<{ heroId: string; x: number; y: number } | null>(null);

  // Red flash on the target hex when an attack drop is out of range.
  const [rangeViolationHex, setRangeViolationHex] = useState<Hex | null>(null);
  const flashRangeViolation = useCallback((hex: Hex) => {
    setRangeViolationHex(hex);
    window.setTimeout(() => {
      setRangeViolationHex(prev => (prev && prev.q === hex.q && prev.r === hex.r && prev.s === hex.s ? null : prev));
    }, 1200);
  }, []);

  // Drag from panel
  const [isDraggingFromPanel, setIsDraggingFromPanel] = useState(false);
  const [draggingTemplate, setDraggingTemplate] = useState<UnitTemplate | null>(null);
  const [draggingShip, setDraggingShip] = useState<ShipLibraryEntry | null>(null);
  const [draggingCampaign, setDraggingCampaign] = useState<CampaignShip | null>(null);
  const [campaignDrop, setCampaignDrop] = useState<{ root: CampaignShip; hex: Hex } | null>(null);
  // Scenario ship instances live in `ship_spelljammer` (one row per placed ship).
  const { ships: shipRuntime, setShipLocal, refresh: refreshShips, refreshByIds: refreshShipsByIds } = useShips(scenarioId);
  // A shared dry-dock session focuses the campaign family on EVERY client, even
  // though the campaign rows are owned by the DM. Without this, players get the
  // locked table but no window (their owner-scoped store does not contain it).
  const activeDryDockCampaignId = shipRuntime.find(
    s => s.dryDockOpen && !!s.campaignId && !s.isDeleted,
  )?.campaignId ?? null;
  const campaignStore = useCampaignShips(scenarioId, currentUser?.id ?? null, activeDryDockCampaignId);
  const [scenarioName, setScenarioName] = useState('');

  useEffect(() => {
    void supabase
      .from('scenarios')
      .select('name')
      .eq('id', scenarioId)
      .single()
      .then(({ data }) => { if (data?.name) setScenarioName(data.name); });
  }, [scenarioId]);

  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);
  const [shipWindowId, setShipWindowId] = useState<string | null>(null);
  const [pendingDriftForfeit, setPendingDriftForfeit] = useState<{
    blockers: { id: string; label: string }[];
  } | null>(null);
  const [pendingShipElevation, setPendingShipElevation] = useState<{
    shipId: string;
    targetHex: Hex;
    currentElevation: number;
    elevation: number;
    min: number;
    max: number;
  } | null>(null);
  const [ghostHex, setGhostHex] = useState<Hex | null>(null);

  // Tooltip
  const [hoveredUnit, setHoveredUnit] = useState<Unit | null>(null);
  const [hoveredShip, setHoveredShip] = useState<{ shipId: string; x: number; y: number } | null>(null);
  const [pendingShipDrop, setPendingShipDrop] = useState<ShipDropState | null>(null);
  /** Late-bound ram-drop resolver (defined after handleShipMove). */
  const resolveShipRamRef = useRef<((shipId: string, targetHex: Hex) => Promise<boolean>) | null>(null);
  const [warMachineFireMode, setWarMachineFireMode] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  // Context menu
  const [contextMenuUnit, setContextMenuUnit] = useState<Unit | null>(null);
  const [contextMenuShip, setContextMenuShip] = useState<ShipRuntime | null>(null);
  const [makeCampaignTarget, setmakeCampaignTarget] = useState<ShipRuntime | null>(null);
  const [makeCampaignName, setmakeCampaignName] = useState('');
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);

  // Left-click selected token (Q/E keyboard rotation targets this; persists until
  // an empty hex click or Escape clears it).
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);
  // Armed swoop targeting mode (set by Swoop! on an airborne flyer). It persists
  // through invalid clicks/drops and ends only on a legal swoop attack or
  // Esc / End swoop. See `swoopActive` below.
  const [swoopUnitId, setSwoopUnitId] = useState<string | null>(null);

  // The attached hero currently "in focus" (via the context-menu Switch to Hero).
  // While set, that hero is the grabbable entity at its host's hex.
  const [activeHeroId, setActiveHeroId] = useState<string | null>(null);

  // Attach position modal (canCast = the hero also holds a spell/heal weapon, so
  // offer "Cast spell" alongside Leader/Protected modes).
  const [attachModal, setAttachModal] = useState<{
    hero: Unit;
    target: Unit;
    canCast?: boolean;
  } | null>(null);

  const playerId = currentUser?.id || '';
  const { displayName, access } = useProfile(playerId || null);
  const playerName =
    displayName ||
    currentUser?.user_metadata?.full_name ||
    currentUser?.user_metadata?.name ||
    currentUser?.email ||
    'Unknown';

  const magicCast = useMagicCast(scenarioId);

  const replay = useReplay(scenarioId, { initialMode: replayMode ? 'replay' : 'play', playerId });
  const inReplay = replay.mode === 'replay';
  // A shared dry-dock session pauses the table: no map actions, End Turn or
  // hotkeys until the DM ends it. Local dismissal only hides the window.
  const dryDockSessionActive = shipRuntime.some(s => s.dryDockOpen && !!s.campaignId && !s.isDeleted);
  const controlsLocked = inReplay || dmGone || dryDockSessionActive;
  const replayCurrentTurnAlliance = replay.replayCurrentTurnAlliance;
  // Wildspace step 0 is the common, alliance-less speed declaration phase.
  const declarationPhase = shipMode === 'wildspace' && shipStep === 0;

  const { alliances, setAlliance, setAllianceLocal } = useTeamAlliances(scenarioId, effectiveIsGM);

  // Rendering bridge: the canvas still consumes the lightweight PlacedShip shape.
  const ships: PlacedShip[] = shipRuntime
    .filter(s => !!s.hex && !s.isDeleted)
    .map(s => {
      const stats = effectiveShipStats(s, units);
      const destroyed = shipIsDestroyed(s.snapshot, s.boxState, s.shipHp);
      const speedSpent = s.speedSpent ?? 0;
      const atmosPools = shipMode === 'atmosphere' ? shipAtmospherePools(s, stats) : null;
      const grounded = shipIsGrounded(
        s.elevation,
        structureSurfaceAt(s.hex!, structures ?? {}, structureTemplates),
      );
      const declarationStep = shipMode === 'wildspace' && shipStep === 0;
      const displayedWildspaceSpeed = shipMode === 'wildspace'
        ? displayedShipSpeed(s, shipStep, turnNumber)
        : null;
      const movementRemaining = declarationStep
        ? undefined
        : stats && !destroyed
          ? shipMode === 'wildspace'
            ? shipRoundRemaining({ stepBudget: s.stepBudget, step: shipStep, speedSpent }, shipStep)
            : Math.max(0, Math.floor(grounded ? (atmosPools?.mpRemaining ?? 0) : (atmosPools?.fpRemaining ?? 0)))
          : stats ? 0 : undefined;
      const speedThisTurn = stats
        ? shipMode === 'wildspace'
          ? (displayedWildspaceSpeed == null
            ? undefined
            : Math.max(0, displayedWildspaceSpeed + Math.trunc(s.speedBonus ?? 0)))
          : Math.max(0, Math.floor(grounded ? (atmosPools?.mpMax ?? 0) : (atmosPools?.fpMax ?? 0)))
        : undefined;
      const turnDistance = stats && speedThisTurn != null
        ? shipTurnDistance(stats, speedThisTurn, shipMode, s.mcReduction ?? 0)
        : undefined;
      return {
        id: s.id,
        templateId: s.templateId || '',
        name: s.name,
        role: s.snapshot?.template?.role ?? null,
        imageUrl: s.imageUrl || s.snapshot?.template?.imageUrl || '',
        keelLength: s.keelLength,
        imageOffsetY: s.imageOffsetY,
        hex: s.hex!,
        alliance: shipOwnerAlliance(s, units, alliances),
        crewAlliance: s.crewTeam ? allianceOf(s.crewTeam, alliances) : null,
        hidden: s.hidden,
        facing: s.facing,
        movementRemaining,
        speedThisTurn,
        declarationStep,
        locked: shipIsLocked(s, shipRuntime),
        speedBonus: Math.trunc(s.speedBonus ?? 0),
        shipHp: s.shipHp,
        shipHpMax: s.shipHpMax,
        elevation: s.elevation ?? 0,
        airborne: shipMode === 'atmosphere' && (s.elevation ?? 0) > 0,
        elevationOffset: shipAtmosphereOffset,
        turnsSinceFacing: s.turnsSinceFacing ?? 0,
        turnDistance,
        destroyed,
      };
    });

  // Players cannot hit-test/click/drag a hidden ship; the DM keeps the full list
  // so hidden ships can be unhidden/rotated/deleted.
  const interactiveShips: PlacedShip[] = effectiveIsGM ? ships : ships.filter(s => !s.hidden);

  // Grounded claw ships for unit movement ZoC (threat ships are not units).
  const threatShips: ThreatShip[] = useMemo(() => shipRuntime
    .filter(s => !!s.hex && !s.isDeleted && !s.hidden)
    .map(s => ({
      team: shipControlTeam(s, units, alliances),
      hex: s.hex!,
      elevation: Math.max(0, Math.round(s.elevation ?? 0)),
      surface: structureSurfaceAt(s.hex!, structures ?? {}, structureTemplates),
      hidden: s.hidden,
      threat: shipIsDestroyed(s.snapshot, s.boxState, s.shipHp) ? 0 : shipMeleeThreat(s),
    }))
    .filter(s => s.threat > 0), [shipRuntime, units, alliances, structures, structureTemplates]);

  const shipObstacles = useMemo(() => {
    const ground = new Set<string>();
    const air = new Set<string>();
    for (const ship of shipRuntime) {
      if (!ship.hex || ship.isDeleted) continue;
      if (ship.hidden) continue;
      const surface = structureSurfaceAt(ship.hex, structures ?? {}, structureTemplates);
      const key = `${ship.hex.q},${ship.hex.r}`;
      if ((ship.elevation ?? 0) <= surface) ground.add(key);
      else air.add(key);
    }
    return { ground, air };
  }, [shipRuntime, structures, structureTemplates, effectiveIsGM]);

  // Player management + role capabilities (feature: teams, roles, room, kick).
  const participantsSync = useParticipants(scenarioId, currentUser?.id);
  const participantLabel = useParticipantNames(participantsSync.participants, currentUser?.id);
  const { getRoleCapabilities } = useScenarioCapabilities();
  const myRole = participantsSync.myParticipant?.role ?? null;
  const myTeam = participantsSync.myParticipant?.team ?? null;
  // AI assist access: the scenario master switch, plus either the GM or (when
  // the GM allows it) a team-assigned player on the active side's turn. Replay
  // and DM-offline stay locked.
  const canUseAiAssist =
    aiAssistEnabled && !controlsLocked && (
      effectiveIsGM ||
      (aiAssistPlayers && !!myTeam && alliances[myTeam] === currentTurnAlliance)
    );
  // Assigned players (any role with a team) may paint effect zones; unassigned
  // spectators cannot. Terrain (MP-cost) painting stays GM-only.
  const canPaintZones = effectiveIsGM || !!myTeam;
  // Pings render in the pinger's team color; the DM (no team) pings white.
  const pingColor = myTeam ? TEAM_COLORS[myTeam as Team] : '#ffffff';
  const roleLabel =
    myRole === 'GM' ? 'DM'
    : myRole === 'AssistGM' ? 'Assist GM'
    : myRole === 'SuperPlayer' ? 'Super Player'
    : 'Player';

  // DM-as-player mode: interactive GM privileges drop to a full player (SuperPlayer
  // caps - control + adjust the DM's own alliance), while the real isGM stays for
  // End Turn, the heartbeat, replay and the label toggle.
  const effectiveRole = gmAsPlayer ? ('SuperPlayer' as ScenarioRole) : myRole;
  const headerRoleLabel = gmAsPlayer ? 'Player (DM)' : roleLabel;

  // Permission gates read from a ref so their identity stays stable across renders
  // (caps/team/alliances update live when the GM reassigns a player). Turn state is
  // folded in too: from turn 1 on, non-GM players may only act on the current
  // alliance group's units.
  const permRef = useRef({
    caps: allTrueCapabilities(),
    team: myTeam,
    alliances,
    currentTurnAlliance,
    freeMove,
    isGM,
    gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
  });
  permRef.current = {
    caps: getRoleCapabilities(effectiveRole),
    team: myTeam,
    alliances,
    currentTurnAlliance,
    freeMove,
    isGM: effectiveIsGM,
    gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
  };
  const canControlUnit = useCallback((unit: Unit): boolean => {
    const { caps, team, alliances: al, currentTurnAlliance: turn, freeMove: fm, isGM: gm, gridRadius: radius } = permRef.current;
    // Off-grid tokens are out of play for non-DM players; the DM can recover them.
    if (!gm && !isHexOnGrid(unit.hex, radius)) return false;
    // The GM (scenario creator) can always override any gate. From turn 1 on,
    // non-GM players may only act during their own alliance's turn, and only on
    // that alliance's units (see canActOnUnit).
    return canActOnUnit(caps, team, unit.team, al, turn, fm, gm);
  }, []);
  const canEditUnit = useCallback((unit: Unit): boolean => {
    const { caps, team, alliances: al } = permRef.current;
    return canAdjustUnit(caps, team, unit.team, al);
  }, []);

  // Reactions are opportunity fire - the archer's OWNER reacts even during the
  // opponent's turn, so ownership (same team) is enough; the turn gate does not
  // apply (canControlUnit would block the owner outside their own turn).
  const canReactToUnit = useCallback((unit: Unit): boolean => {
    return effectiveIsGM || unit.team === myTeam;
  }, [effectiveIsGM, myTeam]);

  // Toggle DM <-> player mode. Entering player mode requires a team; without one a
  // blocking team-picker opens (Cancel keeps the DM in DM mode).
  const togglePlayerMode = useCallback(() => {
    if (gmAsPlayer) {
      setGmAsPlayer(false);
      return;
    }
    if (!myTeam) {
      setShowGmTeamPick(true);
      return;
    }
    setGmAsPlayer(true);
  }, [gmAsPlayer, myTeam]);

  // Attention ping (feature #4).
  const { pings, pingAtHex } = usePing(scenarioId);

  // Double-click unit editor.
  const [editUnit, setEditUnit] = useState<Unit | null>(null);

  // Display state: live units/alliances in play mode, replay cursor state in replay mode.
  const displayUnits = inReplay ? replay.replayUnits : units;
  // A crewed ship is a sight source too: its operating side sees from the hull,
  // with the best boarded hero's darkvision (else the scenario base sight).
  // Hidden, destroyed or unpiloted ships reveal nothing.
  const shipSightUnits = useMemo(() => shipRuntime.flatMap(s => {
    if (!s.hex || s.isDeleted || s.hidden || s.shipHp <= 0) return [];
    const helm = shipHelmOwner(s, units);
    if (!helm.team) return [];
    const aboard = units.filter(u => !u.isDeleted && u.attachedToShipId === s.id);
    const darkvision = aboard.reduce((max, u) => Math.max(max, u.darkvision ?? 0), 0);
    return [{ team: helm.team, hex: s.hex, isDeleted: false, hidden: false, currentUnitHp: s.shipHp, darkvision }];
  }), [shipRuntime, units]);
  const fogSightUnits = useMemo(() => [...displayUnits, ...shipSightUnits], [displayUnits, shipSightUnits]);
  const displayAlliances = inReplay ? replay.replayAlliances : alliances;
  const displayTurnNumber = inReplay ? replay.replayTurnNumber : turnNumber;

  // Fog of war: which alliance's sight drives the reveal. A player sees their own
  // alliance; the DM (and replay) sees the current/acting alliance so the boundary
  // follows whoever acts - the DM/reviewer sees THROUGH it (translucent overlay).
  const fogGroup: AllianceGroup | null = (() => {
    if (!fogOfWar) return null;
    if (inReplay) return replayCurrentTurnAlliance;
    if (effectiveIsGM) return currentTurnAlliance;
    return myTeam ? displayAlliances[myTeam] || 'friendly' : null;
  })();
  const fog = useMemo(() => {
    if (!fogGroup) return null;
    return computeFog(fogSightUnits, fogGroup, displayAlliances, sightRadius);
  }, [fogGroup, fogSightUnits, displayAlliances, sightRadius]);
  const fogReveal = fog?.reveal ?? null;
  const fogDim = fog?.dim ?? null;
  const canSeeHex = useCallback((h: { q: number; r: number; s: number }): boolean => {
    if (!fogReveal) return true;
    return fogReveal.has(hexKey(h));
  }, [fogReveal]);

  // A unit may only attack a target its OWN side can currently see - even for the
  // DM's units. The DM sees through the fog (translucent overlay), but that is
  // viewer convenience, not the unit's sight: sight is the alliance group's reveal
  // of the target's hex, independent of who is watching.
  const canAttackInFog = useCallback((attacker: Unit, target: Unit): boolean => {
    if (!fogOfWar || attacker.isDeleted || target.isDeleted) return true;
    const group = displayAlliances[attacker.team] || 'friendly';
    const targetHex = unitCombatPosition(target, shipRuntime).hex;
    return computeVisibleHexes(fogSightUnits, group, displayAlliances, sightRadius).has(hexKey(targetHex));
  }, [fogOfWar, fogSightUnits, displayAlliances, sightRadius, shipRuntime]);

  // ---- GM map data (background + ground zones + structures + source map) ----
  // Whole-object writer: every save merges the CURRENT local state, so no writer
  // ever drops another layer. (Structures/ground effects also ride the command
  // log; this writer handles the non-undoable background/mapId fields.)
  const persistMapData = useCallback(async (next: {
    backgroundConfig?: MapBackgroundConfig | null;
    structures?: MapStructures;
    groundEffects?: GroundEffect[];
    mapId?: string | null;
  }) => {
    const bg = next.backgroundConfig !== undefined ? next.backgroundConfig : backgroundConfig;
    await updateScenarioMapData(scenarioId, {
      backgroundImageUrl: bg?.imageUrl ?? '',
      bgOffsetX: bg?.offsetX ?? 0,
      bgOffsetY: bg?.offsetY ?? 0,
      bgScale: bg?.scale ?? 1,
      gridRadius: bg?.gridRadius ?? DEFAULT_GRID_RADIUS,
      structures: next.structures !== undefined ? next.structures : structures,
      groundEffects: next.groundEffects !== undefined ? next.groundEffects : groundZones,
      mapId: next.mapId !== undefined ? next.mapId : mapId,
    });
  }, [scenarioId, updateScenarioMapData, backgroundConfig, structures, groundZones, mapId]);

  // Most-recently-applied `scenario_runtime_map_data` version (`scenarios.map_data_version`).
  // Realtime turn/settings updates are cheap; a newer version triggers one map fetch.
  const mapDataVersionRef = useRef<number>(0);

  const applyMapData = useCallback((data: any) => {
    const md = data ?? {};
    setBackgroundConfig({
      imageUrl: md.backgroundImageUrl ?? '',
      offsetX: md.bgOffsetX ?? 0,
      offsetY: md.bgOffsetY ?? 0,
      scale: md.bgScale ?? 1,
      gridRadius: md.gridRadius ?? DEFAULT_GRID_RADIUS,
    });
    setStructures(parseStructures(md.structures));
    setGroundZones(normalizeGroundEffectKinds(Array.isArray(md.groundEffects) ? md.groundEffects : []));
    setMapId(md.mapId ?? null);
  }, []);

  const applyLoadedMapData = useCallback((loaded: { mapData: any | null; version: number } | null) => {
    if (!loaded) return;
    if (loaded.version < mapDataVersionRef.current) return;
    mapDataVersionRef.current = loaded.version;
    applyMapData(loaded.mapData);
  }, [applyMapData]);

  /** Authoritative re-read of `scenario_runtime_map_data` (called after STRUCTURE
   *  commands so the client converges to the DB truth, like `refreshUnitsByIds`). */
  const refreshMapData = useCallback(async () => {
    applyLoadedMapData(await fetchScenarioMapData(scenarioId));
  }, [scenarioId, fetchScenarioMapData, applyLoadedMapData]);

  // Load the structure template library (palette + walls derivation).
  useEffect(() => {
    let cancelled = false;
    getStructureTemplates().then(t => { if (!cancelled) setStructureTemplateLibrary(t); });
    return () => { cancelled = true; };
  }, []);

  // Derive the runtime walls from edge structures (the scenario's source of truth).
  useEffect(() => {
    let cancelled = false;
    getStructureTemplates().then(library => {
      if (!cancelled) setWalls(structuresToWalls(structures, structureTemplatesWithSnapshots(structures, library)));
    });
    return () => { cancelled = true; };
  }, [structures]);

  /** Direction (0..5) of the hex edge nearest a screen point (wall brush). */
  function edgeDirAtClient(hex: Hex, clientX: number, clientY: number): number | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const world = { x: (clientX - rect.left - offsetX) / zoom, y: (clientY - rect.top - offsetY) / zoom };
    return nearestEdge(hex, world, HEX_SIZE).dir;
  }

  // Assign a reusable map: snapshot its image + terrain + structures into the
  // scenario copy. Edge structures are converted to the runtime `walls` so wall
  // movement/combat keeps working until the scenario is fully structure-native.
  const assignMap = useCallback(async (entity: MapEntity) => {
    const bg: MapBackgroundConfig = {
      imageUrl: entity.imageUrl,
      offsetX: entity.offsetX,
      offsetY: entity.offsetY,
      scale: entity.scale,
      gridRadius: entity.gridRadius,
    };
    // Expand authored per-hex effects into PERMANENT ground zones.
    let authoredZones: GroundEffect[] = [];
    if ((entity.hexEffects ?? []).length > 0) {
      const { data } = await supabase.from('map_effect_templates').select('*');
      const lib: Record<string, EffectLibraryTemplate> = {};
      for (const row of (data ?? []) as any[]) {
        const t = mapEffectRow(row);
        lib[t.id] = t;
      }
      authoredZones = expandHexEffects(entity.hexEffects, lib);
    }
    setBackgroundConfig(bg);
    setStructures(entity.structures ?? {});
    setGroundZones(authoredZones);
    setMapId(entity.id);
    await persistMapData({ backgroundConfig: bg, structures: entity.structures ?? {}, groundEffects: authoredZones, mapId: entity.id });
    addMessage(`Loaded map "${entity.name}" - snapshot copied to this scenario`);
  }, [persistMapData, addMessage]);

  const clearMap = useCallback(async () => {
    setBackgroundConfig(null);
    setStructures({});
    setGroundZones([]);
    setMapId(null);
    await persistMapData({ backgroundConfig: null, structures: {}, groundEffects: [], mapId: null });
    addMessage('Map cleared - plain board');
  }, [persistMapData, addMessage]);

  // Optimistic local update for SCENARIO sub-steps (turn tracking). Paints the
  // result on screen; the END_TURN RPC is the DB writer, realtime confirms.
  const setScenarioLocal = useCallback((fields: Record<string, any>) => {
    if ('current_turn_alliance' in fields) setCurrentTurnAlliance(fields.current_turn_alliance || null);
    if ('turn_number' in fields) setTurnNumber(fields.turn_number);
    if ('free_move' in fields) setFreeMove(fields.free_move);
    if ('archer_reaction_enabled' in fields) setArcherReactionEnabled(fields.archer_reaction_enabled);
    if ('mounted_charge_enabled' in fields) setMountedChargeEnabled(fields.mounted_charge_enabled ?? true);
    if ('verbose_messages' in fields) setVerboseMessages(fields.verbose_messages ?? false);
    if ('fog_of_war' in fields) setFogOfWar(!!fields.fog_of_war);
    if ('sight_radius' in fields) setSightRadius(fields.sight_radius ?? DEFAULT_SIGHT_RADIUS);
    if ('ai_assist_enabled' in fields) setAiAssistEnabled(!!fields.ai_assist_enabled);
    if ('ai_assist_players' in fields) setAiAssistPlayers(!!fields.ai_assist_players);
    if ('hero_morale_boost_enabled' in fields) setHeroMoraleBoostEnabled(fields.hero_morale_boost_enabled ?? true);
    if ('zoc_pursuit_enabled' in fields) setZocPursuitEnabled(fields.zoc_pursuit_enabled ?? true);
  }, []);

  // Mirror the scenario toggles into the pure libs' ambient flags.
  useEffect(() => {
    setHeroMoraleBoostAmbient(heroMoraleBoostEnabled);
  }, [heroMoraleBoostEnabled]);
  useEffect(() => {
    setZocPursuitAmbient(zocPursuitEnabled);
  }, [zocPursuitEnabled]);


  // Entry-zone troop-count prompt: the engine awaits this while resolving a move
  // that lands on an 'entry' zone.
  const [entryPrompt, setEntryPrompt] = useState<{ actor: Unit; zone: GroundEffect; resolve: (n: number) => void } | null>(null);
  const [entryCount, setEntryCount] = useState(0);
  const requestEntryTroops = useCallback(
    (actor: Unit, zone: GroundEffect) =>
      new Promise<number>(resolve => {
        setEntryCount(Math.max(0, actor.currentTroopCount ?? 0));
        setEntryPrompt({ actor, zone, resolve });
      }),
    [],
  );
  const resolveEntryPrompt = useCallback((n: number) => {
    setEntryPrompt(prev => {
      if (prev) prev.resolve(Math.max(0, Math.floor(n)));
      return null;
    });
  }, []);

  const {
      execute, moveUnitRecorded, moveUnitFree, rotateUnit, changeFormation, rallyUnit, selectWeapon, assignTeam, toggleHide, setRouting, placeUnit, attachHero, swapHeroPosition, elevateUnit, otherAction, endTurn, applyEffect, removeEffect, editEffect, applyZoneChange, charge, undo, canUndo, redo, canRedo, peekUndoChainLength, refreshUndoState, subscribeToCommandLog, syncZoneEffects,
  } = useGameEngine({
    scenarioId,
    playerId,
    playerName,
    isGM,
    freeMove,
    applyLocalUnit,
    refreshUnitsByIds,
    setAllianceLocal,
    setScenarioLocal,
    setZonesLocal: setGroundZones,
    setWallsLocal: setWalls,
    setStructureLocal,
    setShipLocal,
    refreshMapData,
    refreshShipsByIds,
    refreshAllUnits,
    requestEntryTroops,
  });

  // Charge conversion needs the current formation pool and whether this is an
  // airborne swoop (fly pool) rather than a grounded charge (move pool).
  const chargeWithPool = useCallback((unit: Unit) => {
    const airborne = isAirborne(unit.elevation, structureSurfaceAt(unit.hex, structures, structureTemplates));
    return charge(unit, { airborne, maxMP: unitMaxMP(unit), flyMax: flyMax(unit) });
  }, [charge, structures, structureTemplates, formationsMap]);

  // Helmless drift (wildspace): straight ahead along facing, last speed only,
  // DM controlled on the crew side's step. Reuses no-Ram collision damage and
  // adds flat d20 checks for uncontrolled targets/structures and Helm dodges
  // for moving target ships (docs/dev/21).
  const handleHelmlessDriftMove = useCallback(async (shipId: string, targetHex: Hex): Promise<boolean> => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship || !ship.hex || !ship.snapshot?.build) return false;
    const stats = effectiveShipStats(ship, units);
    if (!stats) return false;
    const remaining = shipDriftStepRemaining(ship, shipStep, turnNumber);
    if (remaining <= 0) {
      addError(shipDriftSpeed(ship, shipStep, turnNumber) <= 0
        ? `${shipDisplayName(ship)} has speed 0 and is not drifting.`
        : 'No drift movement left this step.');
      return true;
    }
    const line = shipDriftHexes(ship.hex, ship.facing, remaining).filter(h =>
      isHexOnGrid(h, backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS));
    const targetIndex = line.findIndex(h => h.q === targetHex.q && h.r === targetHex.r);
    if (targetIndex < 0) {
      addError('A helmless ship can only drift straight ahead along its current facing; that hex is not on the drift line.');
      return true;
    }
    const distance = targetIndex + 1;
    const path = line.slice(0, distance);

    type DriftDamageState = { hp: number; boxState: Record<string, unknown>; destroyedKey: string | null };
    const subSteps: SubStep[] = [];
    const normalNotes: string[] = [];
    const verboseNotes: string[] = [];
    const rollD20 = () => 1 + Math.floor(Math.random() * 20);
    const applyDriftDamage = (victim: ShipRuntime, state: DriftDamageState, amount: number): DriftDamageState => {
      const boxState = { ...state.boxState };
      const cards = victim.snapshot?.build
        ? shipHitCards(victim.snapshot.build)
            .map(c => ({ ...c, tons: Math.max(0, c.tons - Number(boxState[c.key] ?? 0)) }))
            .filter(c => c.tons > 0)
        : [];
      const card = pickShipComponent(cards);
      let destroyedKey: string | null = null;
      if (card) {
        boxState[card.key] = Number(boxState[card.key] ?? 0) + 1;
        if (card.tons <= 1) destroyedKey = card.key;
      }
      const hp = shipHullDestroyed(victim.snapshot, boxState)
        ? 0
        : Math.max(0, state.hp - amount);
      return { hp, boxState, destroyedKey };
    };
    const clearDestroyedStation = (victim: ShipRuntime, destroyedKey: string | null) => {
      if (!destroyedKey) return;
      const nextStations = { ...(victim.stations ?? {}) };
      const nextCrewState = { ...(victim.crewState ?? {}) };
      const heroSteps = clearDestroyedCardOccupants(victim, destroyedKey, units, nextStations, nextCrewState);
      subSteps.push({
        type: 'SHIP',
        unitId: victim.id,
        description: `${shipDisplayName(victim)}: destroyed station cleared`,
        changes: [
          { field: 'crewState', from: victim.crewState ?? {}, to: nextCrewState },
          { field: 'stations', from: victim.stations ?? {}, to: nextStations },
        ],
      });
      subSteps.push(...heroSteps);
    };
    const driftMass = Math.max(1, stats.performanceMass || stats.totalMass || 1);
    const selfDt = ship.snapshot?.stats?.damageThreshold ?? 15;
    const rollCollision = (speed: number) => {
      const dice = shipCollisionDamage(driftMass, Math.max(1, speed));
      const rolled = rollDamageDetailed(`${dice.count}d${dice.faces}`, Math.random);
      return { raw: Math.max(0, rolled.total), dice: `${dice.count}d${dice.faces}`, faces: rolled.faces };
    };

    let selfState: DriftDamageState = {
      hp: ship.shipHp,
      boxState: { ...(ship.boxState ?? {}) },
      destroyedKey: null,
    };
    let finalHex: Hex = ship.hex;
    let moved = 0;
    let stopped = false;

    for (let i = 0; i < path.length && !stopped; i += 1) {
      const hex = path[i];
      const speed = i + 1;
      const key = `${hex.q},${hex.r}`;

      // 1. Structures: flat d20 DC 9 (9-20 collides, 1-8 passes through).
      const inst = structures?.[key];
      const surface = structureSurfaceAt(hex, structures ?? {}, structureTemplates);
      if (inst && surface > (ship.elevation ?? 0)) {
        const roll = rollD20();
        const hit = roll >= SHIP_DRIFT_COLLISION_DC;
        const tpl = inst.templateId ? structureTemplates[inst.templateId] : undefined;
        normalNotes.push(`collision check vs structure at ${key} DC ${SHIP_DRIFT_COLLISION_DC} (60%): ${roll >= SHIP_DRIFT_COLLISION_DC ? 'collision' : 'miss, passes through'}`);
        verboseNotes.push(`structure ${key} collision check ${formatShipCheckDetail([roll], 0, SHIP_DRIFT_COLLISION_DC)}${hit ? ' -> hit' : ' -> miss'}`);
        if (!hit) {
          finalHex = hex;
          moved = speed;
          continue;
        }
        const dmg = rollCollision(speed);
        const ownApplied = damagePastThreshold(dmg.raw, selfDt);
        if (ownApplied > 0) selfState = applyDriftDamage(ship, selfState, ownApplied);
        const hpNow = inst.hp ?? tpl?.maxHp ?? 0;
        const structureApplied = damagePastThreshold(dmg.raw, tpl?.dt ?? 0);
        const hpAfter = Math.max(0, hpNow - structureApplied);
        if (structureApplied > 0) {
          subSteps.push({
            type: 'STRUCTURE', unitId: scenarioId,
            description: `Structure at ${key} took ${structureApplied} drift collision damage`,
            changes: [{ field: 'structures', key, from: inst, to: { ...inst, hp: hpAfter } }],
          });
        }
        const destroyed = hpAfter <= 0;
        normalNotes.push(`${shipDisplayName(ship)} hit the structure at ${key} for ${structureApplied}${structureApplied === 0 ? ` (deflected by DT ${tpl?.dt ?? 0})` : ''}, self ${ownApplied}${ownApplied === 0 ? ` (deflected by DT ${selfDt})` : ''}${destroyed ? '; structure destroyed, ship enters the hex and stops' : '; structure holds, ship stops before it'}`);
        verboseNotes.push(`collision ${dmg.dice}: ${dmg.faces.join(',')} = ${dmg.raw} to structure ${structureApplied} and ${shipDisplayName(ship)} ${ownApplied}${destroyed ? '; destroyed' : ''}`);
        if (destroyed) {
          finalHex = hex;
          moved = speed;
        }
        stopped = true;
        break;
      }

      // 2. Ships: uncontrolled (speed 0 or no pilot) -> flat d20 DC 9;
      //    moving target -> target Helm dodge (d20 + best Helm vs DC 15).
      const other = shipRuntime.find(s =>
        s.id !== ship.id && !s.isDeleted && !s.hidden && s.hex
        && s.hex.q === hex.q && s.hex.r === hex.r);
      if (other) {
        const otherSpeed = shipDriftSpeed(other, shipStep, turnNumber);
        const otherUncontrolled = otherSpeed <= 0 || !shipHasPilot(other, units);
        let collide = false;
        let consumedCardState: { from: Record<string, unknown>; to: Record<string, unknown> } | null = null;
        if (otherUncontrolled) {
          const roll = rollD20();
          collide = roll >= SHIP_DRIFT_COLLISION_DC;
          normalNotes.push(`collision check vs ${shipDisplayName(other)} at ${key} DC ${SHIP_DRIFT_COLLISION_DC} (60%): ${collide ? 'collision' : 'miss, passes through'}`);
          verboseNotes.push(`${shipDisplayName(other)} collision check ${formatShipCheckDetail([roll], 0, SHIP_DRIFT_COLLISION_DC)}${collide ? ' -> hit' : ' -> miss'}`);
        } else {
          const otherBuild = other.snapshot?.build;
          const helmKey = otherBuild ? findCardKeyForComponent(otherBuild, 'Helm') : null;
          const dodgeBonus = helmKey ? bestShipActorBonus(other, helmKey, ['wis', 'int'], units)?.bonus ?? 0 : 0;
          const pending = helmKey ? (cardCommandBonus(other.cardState, helmKey, turnNumber) ?? 0) : 0;
          const roll = rollD20();
          const total = roll + dodgeBonus + pending;
          const dodged = total >= 15;
          collide = !dodged;
          const bonusNote = pending !== 0 ? ` (command ${pending > 0 ? '+' : ''}${pending})` : '';
          normalNotes.push(`${shipDisplayName(other)} Helm dodge vs drift at ${key} (DC 15): ${dodged ? 'dodged, drift continues past' : 'failed, collision'}`);
          verboseNotes.push(`${shipDisplayName(other)} Helm dodge ${formatShipCheckDetail([roll], dodgeBonus + pending, 15)}${bonusNote} -> ${dodged ? 'dodged' : 'failed'}`);
          if (pending !== 0 && helmKey) {
            consumedCardState = {
              from: other.cardState ?? {},
              to: clearCardCommandBonus(other.cardState, helmKey, turnNumber) as Record<string, unknown>,
            };
          }
        }
        if (!collide) {
          if (consumedCardState) {
            subSteps.push({
              type: 'SHIP', unitId: other.id,
              description: `${shipDisplayName(other)}: command bonus spent on Helm dodge`,
              changes: [{ field: 'cardState', from: consumedCardState.from, to: consumedCardState.to }],
            });
          }
          finalHex = hex;
          moved = speed;
          continue;
        }
        const dmg = rollCollision(speed);
        const ownApplied = damagePastThreshold(dmg.raw, selfDt);
        if (ownApplied > 0) selfState = applyDriftDamage(ship, selfState, ownApplied);
        const otherDt = other.snapshot?.stats?.damageThreshold ?? 15;
        const otherApplied = damagePastThreshold(dmg.raw, otherDt);
        const otherState = otherApplied > 0
          ? applyDriftDamage(other, { hp: other.shipHp, boxState: { ...(other.boxState ?? {}) }, destroyedKey: null }, otherApplied)
          : null;
        const otherChanges: { field: string; from: unknown; to: unknown }[] = [];
        if (otherState) {
          otherChanges.push(
            { field: 'shipHp', from: other.shipHp, to: otherState.hp },
            { field: 'minHpAttained', from: other.minHpAttained, to: minHpAfterDamage(other.minHpAttained, otherState.hp) },
            { field: 'boxState', from: other.boxState ?? {}, to: otherState.boxState },
          );
        }
        if (consumedCardState) otherChanges.push({ field: 'cardState', from: consumedCardState.from, to: consumedCardState.to });
        if (otherChanges.length > 0) {
          subSteps.push({
            type: 'SHIP', unitId: other.id,
            description: `${shipDisplayName(other)}: drift collision damage ${otherApplied}`,
            changes: otherChanges,
          });
        }
        if (otherState?.destroyedKey) clearDestroyedStation(other, otherState.destroyedKey);
        if (otherState && otherState.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(other, shipRuntime));
        normalNotes.push(`${shipDisplayName(ship)} collided with ${shipDisplayName(other)} for ${otherApplied}${otherApplied === 0 ? ` (deflected by DT ${otherDt})` : ''}, self ${ownApplied}${ownApplied === 0 ? ` (deflected by DT ${selfDt})` : ''}; drift stops before ${key}`);
        verboseNotes.push(`collision ${dmg.dice}: ${dmg.faces.join(',')} = ${dmg.raw} to ${shipDisplayName(other)} ${otherApplied} and ${shipDisplayName(ship)} ${ownApplied}`);
        stopped = true;
        break;
      }

      // 3. Land units: collision damage to every unit in the hex, drift continues.
      const hexUnits = units.filter(u =>
        !u.isDeleted && !u.attachedToShipId && !u.attachedToUnitId
        && u.hex.q === hex.q && u.hex.r === hex.r);
      if (hexUnits.length > 0) {
        const dmg = rollCollision(speed);
        for (const unit of hexUnits) {
          const nextHp = Math.max(0, (unit.currentUnitHp ?? 0) - dmg.raw);
          const changes: { field: string; from: unknown; to: unknown }[] = [
            { field: 'currentUnitHp', from: unit.currentUnitHp, to: nextHp },
          ];
          if (!unit.isHero) {
            changes.push({
              field: 'currentTroopCount',
              from: unit.currentTroopCount,
              to: Math.ceil(nextHp / Math.max(1, unit.troopHp)),
            });
          }
          subSteps.push({
            type: 'OTHER_ACTION', unitId: unit.id,
            description: `${unit.unitName} took ${dmg.raw} drift collision damage`,
            changes,
          });
        }
        normalNotes.push(`drift hit ${hexUnits.length} unit${hexUnits.length === 1 ? '' : 's'} at ${key} for ${dmg.raw} collision damage`);
        verboseNotes.push(`unit collision ${dmg.dice}: ${dmg.faces.join(',')} = ${dmg.raw} at ${key}`);
      }
      finalHex = hex;
      moved = speed;
    }

    const nextSpeedSpent = Math.max(0, ship.speedSpent ?? 0) + moved;
    const ownChanges: { field: string; from: unknown; to: unknown }[] = [];
    if (finalHex.q !== ship.hex.q || finalHex.r !== ship.hex.r) {
      ownChanges.push({ field: 'hex', from: ship.hex, to: finalHex });
    }
    if (moved > 0) {
      ownChanges.push(
        { field: 'speedSpent', from: ship.speedSpent ?? 0, to: nextSpeedSpent },
        { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: (ship.turnsSinceFacing ?? 0) + moved },
      );
    }
    if (selfState.hp !== ship.shipHp) {
      ownChanges.push(
        { field: 'shipHp', from: ship.shipHp, to: selfState.hp },
        { field: 'minHpAttained', from: ship.minHpAttained, to: minHpAfterDamage(ship.minHpAttained, selfState.hp) },
        { field: 'boxState', from: ship.boxState ?? {}, to: selfState.boxState },
      );
    }
    if (ownChanges.length > 0) {
      subSteps.push({
        type: 'SHIP', unitId: ship.id,
        description: `${shipDisplayName(ship)} drifted ${moved} hex${moved === 1 ? '' : 'es'}`,
        changes: ownChanges,
      });
      if (selfState.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(ship, shipRuntime));
    }
    if (subSteps.length === 0) return true;
    const moveText = `${shipDisplayName(ship)} drifted ${moved} hex${moved === 1 ? '' : 'es'} straight ahead (speed ${shipDriftSpeed(ship, shipStep, turnNumber)})${normalNotes.length > 0 ? ` - ${normalNotes.join('; ')}` : ''}`;
    const verbose = `${shipDisplayName(ship)} helmless drift (${moved} hex${moved === 1 ? '' : 'es'}, speed ${shipDriftSpeed(ship, shipStep, turnNumber)})${verboseNotes.length > 0 ? `; ${verboseNotes.join('; ')}` : ''}`;
    await execute('MOVE', subSteps, `${shipDisplayName(ship)} drifted`, { message: moveText, verboseMessage: verbose });
    return true;
  }, [shipRuntime, units, structures, structureTemplates, shipMode, shipStep, turnNumber, execute, addError, backgroundConfig, scenarioId]);

  // Ship drag: spend the current pool (step budget / atmospheric FP) and write a
  // SHIP command (undo/replay/realtime all ride it).
  const handleShipMove = useCallback(async (shipId: string, targetHex: Hex, chosenElevation?: number) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship || !ship.hex) return;
    if (declarationPhase) {
      addError('Ships cannot move during the declaration phase.');
      return;
    }
    if (shipIsLocked(ship, shipRuntime)) {
      addError('A locked ship cannot move. Disengage first.');
      return;
    }
    const helmlessDrift = shipCanDrift(ship, units);
    if (helmlessDrift) {
      if (ship.dryDockOpen) { addError('This ship is in dry dock and cannot move.'); return; }
      if (!effectiveIsGM) {
        addError('A helmless ship cannot be moved by players; only the DM can drift it on its crew side\'s step.');
        return;
      }
      if (shipMode !== 'wildspace') {
        addError('A helmless ship in atmosphere stops and does not drift.');
        return;
      }
      if (currentTurnAlliance === null) {
        addError('A helmless ship can only drift during its crew side\'s step.');
        return;
      }
      const crewAlliance = ship.crewTeam ? allianceOf(ship.crewTeam, alliances) : null;
      if (crewAlliance !== currentTurnAlliance) {
        addError(`${shipDisplayName(ship)} can only drift during its crew side's step.`);
        return;
      }
      if (targetHex.q === ship.hex.q && targetHex.r === ship.hex.r) return;
      await handleHelmlessDriftMove(shipId, targetHex);
      return;
    }
    if (!canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)) {
      addError('Only the helm hero\'s player, the captain of a same-alliance helm crew, or the DM can move this ship during its alliance turn.');
      return;
    }
    if (ship.dryDockOpen) { addError('This ship is in dry dock and cannot move.'); return; }
    // A destroyed ship is immobile; only the DM may reposition the wreck (free,
    // no pool/HP/dodge) for board management.
    const destroyed = shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp);
    if (destroyed && !effectiveIsGM) {
      addError('This ship is destroyed and cannot move.');
      return;
    }
    // Dropping back on the origin is not a move: no command, message, or dice.
    if (targetHex.q === ship.hex.q && targetHex.r === ship.hex.r) return;
    const stats = effectiveShipStats(ship, units);
    if (!stats) { addError('This ship has no frozen template snapshot.'); return; }

    // Free Move / turn 0 free play (and a DM repositioning a wreck): pick up and
    // drop anywhere on the grid. This is pure repositioning - no facing, speed,
    // step or declaration change.
    if (freeMove || currentTurnAlliance === null || destroyed) {
      if (!isHexOnGrid(targetHex, backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS)) {
        addError('That hex is off the grid.');
        return;
      }
      if (shipRuntime.some(s => s.id !== shipId && s.hex && !s.isDeleted && s.hex.q === targetHex.q && s.hex.r === targetHex.r)) {
        addError('Another ship is already on that hex.');
        return;
      }
      const currentElevation = ship.elevation ?? 0;
      const distance = hexDistance(ship.hex, targetHex);
      const minElevation = Math.max(0, currentElevation - distance * 10);
      const maxElevation = currentElevation + distance * 10;
      if (shipMode === 'atmosphere' && chosenElevation === undefined && distance > 0) {
        setPendingShipElevation({
          shipId,
          targetHex,
          currentElevation,
          elevation: currentElevation,
          min: minElevation,
          max: maxElevation,
        });
        return;
      }
      const nextElevation = shipMode === 'atmosphere'
        ? Math.max(minElevation, Math.min(maxElevation, Math.round(chosenElevation ?? currentElevation)))
        : currentElevation;
      const changes: { field: string; from: unknown; to: unknown }[] = [
        { field: 'hex', from: ship.hex, to: targetHex },
        ...(ship.helmTurnState?.hex
          ? [{ field: 'helmTurnState', from: ship.helmTurnState, to: { ...EMPTY_HELM_TURN_WINDOW } }]
          : []),
        ...(nextElevation !== currentElevation
          ? [{ field: 'elevation', from: currentElevation, to: nextElevation }]
          : []),
      ];
      const freeMines = groundZones.filter(z =>
        z.mine && !z.armed && z.ownerShipId === ship.id
        && z.q === ship.hex!.q && z.r === ship.hex!.r);
      const freeSubSteps: SubStep[] = [{
        type: 'SHIP',
        unitId: shipId,
        description: `${shipDisplayName(ship)} placed`,
        changes,
      }];
      if (freeMines.length > 0) {
        freeSubSteps.push({
          type: 'ZONE',
          unitId: scenarioId,
          description: `${shipDisplayName(ship)}: space mine armed`,
          changes: [{
            field: 'ground_effects',
            from: groundZones,
            to: groundZones.map(z => freeMines.some(mine => mine.key === z.key) ? { ...z, armed: true } : z),
          }],
        });
      }
      await execute('MOVE', freeSubSteps, `${shipDisplayName(ship)} placed`, { localOnly: isGM });
      return;
    }

    if (shipMode === 'wildspace' && ship.declaredRound !== turnNumber) {
      addError(`Declare ${shipDisplayName(ship)}'s speed before moving.`);
      return;
    }
    const speedSpent = ship.speedSpent ?? 0;
    const startSurface = structureSurfaceAt(ship.hex!, structures ?? {}, structureTemplates);
    const startGrounded = shipIsGrounded(ship.elevation, startSurface);
    const pools = shipAtmospherePools(ship, stats);
    const pool = shipMode === 'wildspace'
      ? shipStepRemaining({ stepBudget: ship.stepBudget, step: shipStep, speedSpent }, shipStep)
      : Math.max(0, Math.floor(startGrounded ? pools.mpRemaining : pools.fpRemaining));
    if (shipMode === 'wildspace' && pool <= 0) {
      addError('No ship movement left this step.');
      return;
    }
    if (shipMode !== 'wildspace' && pools.mpRemaining <= 0 && pools.fpRemaining <= 0) {
      addError('No ship movement left this turn.');
      return;
    }
    // A drop onto a hostile ship or a structure is a ram: the normal move would
    // reject the occupied/blocked hex. The late-bound resolver handles the
    // movement spend, contest, damage and push/lock.
    const ramShip = shipRuntime.find(s =>
      s.id !== shipId && !s.isDeleted && !s.hidden && s.hex
      && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    const ramStructure = structures?.[`${targetHex.q},${targetHex.r}`];
    const structureBlocks = !!ramStructure
      && structureSurfaceAt(targetHex, structures ?? {}, structureTemplates) > (ship.elevation ?? 0);
    const ramShipAlliance = ramShip ? shipOwnerAlliance(ramShip, units, alliances) : null;
    const ownAlliance = shipOwnerAlliance(ship, units, alliances);
    const hostileRamShip = ramShip && ramShipAlliance !== null && ramShipAlliance !== ownAlliance;
    if (hostileRamShip || structureBlocks) {
      const handled = await resolveShipRamRef.current?.(shipId, targetHex);
      if (handled) return;
    }
    const speedForMC = shipMode === 'wildspace'
      ? (ship.declaredRound === turnNumber ? ship.declaredSpeed : (ship.lastSpeed ?? 5)) + Math.trunc(ship.speedBonus ?? 0)
      : (stats.atmosphericSpeed ?? 5);
    const airTurnDistance = shipTurnDistance(stats, speedForMC, shipMode, ship.mcReduction ?? 0);
    const groundTurnDistance = startGrounded && pools.mcZero ? 0 : airTurnDistance;
    const shipElevation = Math.max(0, Math.round(ship.elevation ?? 0));
    const blocked = (q: number, r: number) => {
      const inst = structures?.[`${q},${r}`];
      if (!inst) return false;
      return structureSurfaceAt({ q, r }, structures ?? {}, structureTemplates) > shipElevation;
    };
    const occupied = shipOccupiedHexes(ship, shipRuntime, units, structures ?? {}, structureTemplates);
    const start = { hex: ship.hex, facing: ship.facing, turnsSinceFacing: ship.turnsSinceFacing };
    const groundReach: Map<string, ShipReachEntry> = shipMode !== 'wildspace' && startGrounded && pools.mpRemaining > 0
      ? computeShipReachable(start, Math.floor(pools.mpRemaining), groundTurnDistance, { occupied, blocked })
      : new Map();
    const airReach: Map<string, ShipReachEntry> = shipMode !== 'wildspace' && pools.fpRemaining > 0
      ? computeShipReachable(start, Math.floor(pools.fpRemaining), airTurnDistance, { occupied, blocked })
      : new Map();
    let reach: Map<string, ShipReachEntry>;
    if (shipMode === 'wildspace') {
      reach = computeShipReachable(start, pool, airTurnDistance, { occupied, blocked });
    } else {
      reach = new Map();
      groundReach.forEach((v, k) => reach.set(k, v));
      airReach.forEach((v, k) => reach.set(k, v));
    }
    let entry: ShipReachEntry | undefined = reach.get(`${targetHex.q},${targetHex.r}`);
    if (!entry || !entry.endable) {
      const targetKey = `${targetHex.q},${targetHex.r}`;
      if (occupied.has(targetKey)) {
        const sameAllianceShip = !!ramShip
          && ramShipAlliance !== null
          && ramShipAlliance === ownAlliance;
        addError(sameAllianceShip
          ? 'That hex is occupied by a unit or ship of same alliance; you can pass through but not stop there.'
          : 'That hex is occupied by a unit or ship; you can pass through but not stop there.');
      } else if (blocked(targetHex.q, targetHex.r)) {
        addError('A structure blocks that hex for this ship.');
      } else if (!entry) {
        addError(shipMode === 'wildspace'
          ? 'That hex is beyond this step\'s legal movement; turn-potential previews are not moveable until a later step.'
          : 'That hex is not reachable with the remaining movement.');
      } else {
        addError('That hex cannot be a destination for this ship.');
      }
      return;
    }
    const currentElevation = ship.elevation ?? 0;
    const hexesMoved = Math.max(0, entry.path.length - 1);
    const minElevation = Math.max(0, currentElevation - hexesMoved * 10);
    const maxElevation = currentElevation + hexesMoved * 10;
    if (shipMode === 'atmosphere' && chosenElevation === undefined && hexesMoved > 0) {
      setPendingShipElevation({
        shipId,
        targetHex,
        currentElevation,
        elevation: currentElevation,
        min: minElevation,
        max: maxElevation,
      });
      return;
    }
    const nextElevation = shipMode === 'atmosphere'
      ? Math.max(minElevation, Math.min(maxElevation, Math.round(chosenElevation ?? currentElevation)))
      : currentElevation;
    let atmosphereMode: 'mp' | 'fp' = 'fp';
    if (shipMode === 'atmosphere') {
      const endSurface = structureSurfaceAt(targetHex, structures ?? {}, structureTemplates);
      const endGrounded = shipIsGrounded(nextElevation, endSurface);
      atmosphereMode = startGrounded && endGrounded ? 'mp' : 'fp';
      const modeEntry = atmosphereMode === 'mp'
        ? groundReach.get(`${targetHex.q},${targetHex.r}`)
        : airReach.get(`${targetHex.q},${targetHex.r}`);
      if (!modeEntry || !modeEntry.endable) {
        addError(atmosphereMode === 'mp'
          ? 'That ground move exceeds this ship\'s MP.'
          : 'That flight exceeds this ship\'s FP.');
        return;
      }
      entry = modeEntry;
    }

    // Floating cargo barrels: one Helm dodge per crate hex entered. A failed
    // dodge takes mass d speed damage and destroys every crate in that hex;
    // the crate is too small to stop the ship.
    const crateHexes = entry.path.slice(1)
      .map(h => ({
        hex: h,
        crates: groundZones.filter(z =>
          z.kind === 'cargo_debris' && z.q === h.q && z.r === h.r),
      }))
      .filter(x => x.crates.length > 0);
    let dodgeDamage = 0;
    let cratesDestroyed = 0;
    const destroyedCrateKeys = new Set<string>();
    const dodgeNotes: string[] = [];
    const helmKey = ship.snapshot?.build
      ? findCardKeyForComponent(ship.snapshot.build, 'Helm')
      : null;
    const dodgeCommandBonus = helmKey
      ? cardCommandBonus(ship.cardState, helmKey, turnNumber)
      : undefined;
    let dodgeCommandBonusUsed = false;
    for (const { hex, crates } of crateHexes) {
      const mines = crates.filter(z => z.mine);
      const cargoCrates = crates.filter(z => !z.mine);
      // An armed mine detonates on entry or pass-through; no Helm dodge. An
      // unarmed mine is inert until its jettisoning ship leaves the hex.
      for (const mine of mines) {
        if (!mine.armed) continue;
        const mineHazard = mine.hazard;
        const spec = cargoHazardSpec(mineHazard, stats.performanceMass, 1);
        const rolled = rollDamageDetailed(spec.dice, Math.random);
        const raw = Math.max(0, rolled.total);
        const dt = ship.snapshot?.stats?.damageThreshold ?? 15;
        const applied = spec.bypassDt ? raw : damagePastThreshold(raw, dt);
        dodgeDamage += applied;
        destroyedCrateKeys.add(mine.key);
        const dtText = spec.bypassDt ? '' : applied > 0 ? ` vs DT ${dt}` : ` deflected by DT ${dt}`;
        dodgeNotes.push(`space mine detonated at ${hex.q},${hex.r}; ${spec.dice}: ${rolled.faces.join(',')} = ${raw}${dtText}`);
      }
      if (cargoCrates.length === 0) continue;
      const dodgeBonus = helmKey
        ? bestShipActorBonus(ship, helmKey, ['wis', 'int'], units)?.bonus ?? 0
        : 0;
      const pending = dodgeCommandBonusUsed ? 0 : (dodgeCommandBonus ?? 0);
      const roll = 1 + Math.floor(Math.random() * 20);
      const bonusLabel = dodgeBonus + pending;
      const dodgeDetail = `D20${signedBonus(bonusLabel)} vs DC 15: ${roll}`;
      const commandNote = pending !== 0 ? ` (command ${pending > 0 ? '+' : ''}${pending})` : '';
      if (roll + dodgeBonus + pending >= 15) {
        dodgeNotes.push(`dodged floating cargo at ${hex.q},${hex.r} (${dodgeDetail}${commandNote})`);
        if (pending !== 0) dodgeCommandBonusUsed = true;
        continue;
      }
      if (pending !== 0) dodgeCommandBonusUsed = true;
      const pathIndex = entry.path.findIndex((h, index) => index > 0 && h.q === hex.q && h.r === hex.r);
      const speed = straightDistanceAtPath(entry.path, pathIndex, ship.turnsSinceFacing ?? 0);
      const spec = cargoHazardSpec(cargoCrates[0]?.hazard, stats.performanceMass, speed);
      const dt = ship.snapshot?.stats?.damageThreshold ?? 15;
      const rolled = rollDamageDetailed(spec.dice, Math.random);
      const raw = Math.max(0, rolled.total);
      const applied = spec.bypassDt ? raw : damagePastThreshold(raw, dt);
      dodgeDamage += applied;
      cratesDestroyed += cargoCrates.reduce(
        (sum, z) => sum + Math.max(1, Number(z.barrelCount ?? 1)),
        0,
      );
      for (const crate of cargoCrates) destroyedCrateKeys.add(crate.key);
      const rollText = `${spec.dice}: ${rolled.faces.join(',')} = ${raw}`;
      const dtText = spec.bypassDt
        ? ''
        : applied > 0
          ? ` vs DT ${dt}`
          : ` deflected by DT ${dt}`;
      dodgeNotes.push(`barrel collision at ${hex.q},${hex.r} (${dodgeDetail}${commandNote}); ${rollText}${dtText}`);
    }
    const departedMines = groundZones.filter(z =>
      z.mine && !z.armed && z.ownerShipId === ship.id
      && z.q === ship.hex!.q && z.r === ship.hex!.r);
    const armedBase = departedMines.length > 0
      ? groundZones.map(z => departedMines.some(mine => mine.key === z.key) ? { ...z, armed: true } : z)
      : groundZones;
    const zonesAfter = destroyedCrateKeys.size > 0
      ? armedBase.filter(z => !destroyedCrateKeys.has(z.key))
      : armedBase;
    const zonesChanged = destroyedCrateKeys.size > 0 || departedMines.length > 0;
    const dodgeHp = dodgeDamage > 0
      ? (shipHullDestroyed(ship.snapshot, ship.boxState)
        ? 0
        : Math.max(0, (ship.shipHp || 0) - dodgeDamage))
      : ship.shipHp;

    const spentPools = shipMode === 'atmosphere'
      ? shipAtmosphereSpend(pools, atmosphereMode, entry.cost, Number(getSetting('ship_atmosphere_pool_ratio', 1)) || 1)
      : null;
    const moveChanges: { field: string; from: unknown; to: unknown }[] = [
      { field: 'hex', from: ship.hex, to: targetHex },
      ...(ship.helmTurnState?.hex
        ? [{ field: 'helmTurnState', from: ship.helmTurnState, to: { ...EMPTY_HELM_TURN_WINDOW } }]
        : []),
      { field: 'facing', from: ship.facing, to: entry.finalFacing },
      ...(spentPools
        ? [
            { field: 'mpSpent', from: ship.mpSpent ?? 0, to: spentPools.mpSpent },
            { field: 'fpSpent', from: ship.fpSpent ?? 0, to: spentPools.fpSpent },
          ]
        : [{ field: 'speedSpent', from: speedSpent, to: speedSpent + entry.cost }]),
      { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: entry.distanceSinceFacing },
      ...(nextElevation !== currentElevation
        ? [{ field: 'elevation', from: currentElevation, to: nextElevation }]
        : []),
      ...(dodgeDamage > 0
        ? [
            { field: 'shipHp', from: ship.shipHp, to: dodgeHp },
            {
              field: 'minHpAttained',
              from: ship.minHpAttained,
              to: minHpAfterDamage(ship.minHpAttained, dodgeHp),
            },
          ]
        : []),
      ...(dodgeCommandBonusUsed && helmKey
        ? [{
            field: 'cardState',
            from: ship.cardState ?? {},
            to: clearCardCommandBonus(ship.cardState, helmKey, turnNumber),
          }]
        : []),
    ];
    const moveSubSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: shipId,
      description: `${shipDisplayName(ship)} moved`,
      changes: moveChanges,
    }];
    if (zonesChanged) {
      moveSubSteps.push({
        type: 'ZONE',
        unitId: scenarioId,
        description: `${shipDisplayName(ship)}: floating cargo / mine update`,
        changes: [{ field: 'ground_effects', from: groundZones, to: zonesAfter }],
      });
    }
    const armedNote = departedMines.length > 0 ? '; space mine armed' : '';
    const moveText = dodgeNotes.length > 0
      ? `${shipDisplayName(ship)} moved - ${dodgeNotes.join('; ')}${cratesDestroyed > 0 ? ` (${cratesDestroyed} barrel${cratesDestroyed === 1 ? '' : 's'} destroyed)` : ''}${armedNote}`
      : `${shipDisplayName(ship)} moved${armedNote}`;
    await execute('MOVE', moveSubSteps, moveText, { message: moveText });
  }, [shipRuntime, units, structures, shipMode, shipStep, turnNumber, freeMove, execute, addError, currentTurnAlliance, backgroundConfig, isGM, effectiveIsGM, myTeam, alliances, groundZones, scenarioId, declarationPhase, handleHelmlessDriftMove]);

  const handleDeclareShipSpeed = useCallback(async (shipId: string, args: {
    declaredSpeed: number;
    accelDelta: number;
    extraHexes: number;
  }): Promise<boolean> => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return false;
    if (!shipHasPilot(ship, units)) {
      addError('A helmless ship cannot declare speed; it keeps drifting at its last speed. The DM can Stop drift (speed 0).');
      return false;
    }
    const canDeclare = declarationPhase
      ? (effectiveIsGM
        || (!!myTeam && (shipControlTeam(ship, units, alliances) === myTeam
          || shipHasLivingHeroOfTeam(ship, units, myTeam))))
      : (canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)
        || (effectiveIsGM && !shipHasLivingHero(ship, units)));
    if (!canDeclare) {
      addError('Only the helm hero\'s player, the captain of a same-alliance helm crew, or the DM can declare this ship\'s speed.');
      return false;
    }
    const first = shipIsFirstDeclaration(ship);
    let declared: number;
    if (first) {
      // No previous speed: any legal speed is allowed (0..12).
      declared = Math.max(0, Math.min(12, Math.floor(args.declaredSpeed)));
      if (declared !== Math.floor(args.declaredSpeed)) {
        addError('The first declaration may be any speed from 0 to 12.');
        return false;
      }
    } else {
      const stats = effectiveShipStats(ship, units);
      declared = declareSpeed({
        previousSpeed: ship.lastSpeed ?? 5,
        accelDelta: args.accelDelta,
        extraHexes: args.extraHexes,
        acceleration: stats?.accel ?? 0,
      });
      if (declared !== Math.floor(args.declaredSpeed)) {
        addError('Declared speed must be previous speed +/- acceleration +/- helmsman adjustment.');
        return false;
      }
    }
    const spent = !declarationPhase && ship.declaredRound === turnNumber
      ? shipRoundSpent(ship.declaredSpeed, ship, shipStep)
      : 0;
    if (declared < spent) {
      addError(`Cannot declare ${declared}: ${shipDisplayName(ship)} has already moved ${spent} hexes this turn (minimum ${spent}).`);
      return false;
    }
    const budget = rebuildStepBudgetPreservingMoved({
      newSpeed: declared,
      ship,
      step: declarationPhase ? 1 : shipStep,
    });
    const declStats = effectiveShipStats(ship, units);
    const declaredSlots = args.extraHexes !== 0
      ? spellSlotCostForHexes(args.extraHexes, declStats?.totalMass ?? 0)
      : 0;
    const activeHelmKey = shipHelmOwner(ship, units).cardKey;
    const nextDeclCardState = declaredSlots > 0 && activeHelmKey
      ? addHelmSpellSlots(ship.cardState, activeHelmKey, turnNumber, declaredSlots)
      : ship.cardState;
    // During the declaration phase the value is secret: the broadcast message
    // must not carry it (the ship row still holds it; the UI hides it).
    const text = declarationPhase
      ? `${shipDisplayName(ship)} declares speed for the round`
      : `${shipDisplayName(ship)} declares speed ${declared}`;
    const row = await execute('OTHER_ACTION', [{
      type: 'SHIP',
      unitId: shipId,
      description: text,
      changes: [
        { field: 'declaredSpeed', from: ship.declaredSpeed, to: declared },
        { field: 'declaredRound', from: ship.declaredRound ?? 0, to: turnNumber },
        // Sentinel: keep "no previous speed" until the next round boundary so a
        // same-round re-declaration can still pick any 0-12.
        ...(first && ship.lastSpeed >= 0
          ? [{ field: 'lastSpeed', from: ship.lastSpeed, to: -1 }]
          : []),
        { field: 'stepBudget', from: ship.stepBudget, to: budget },
        ...(declaredSlots > 0 && activeHelmKey
          ? [
              { field: 'spelljamTurn', from: ship.spelljamTurn ?? 0, to: turnNumber },
              { field: 'cardState', from: ship.cardState ?? {}, to: nextDeclCardState },
            ]
          : []),
      ],
    }], text);
    return !!row;
  }, [shipRuntime, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance, execute, turnNumber, shipStep, declarationPhase, addError]);

  /** DM: stop a helmless ship's drift by setting its speed to 0. */
  const handleStopDrift = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!effectiveIsGM) { addError('Only the DM can stop a ship\'s drift.'); return; }
    const text = `${shipDisplayName(ship)} stops drifting (speed 0)`;
    await execute('OTHER_ACTION', [{
      type: 'SHIP',
      unitId: shipId,
      description: text,
      changes: [
        { field: 'lastSpeed', from: ship.lastSpeed, to: 0 },
        { field: 'declaredSpeed', from: ship.declaredSpeed, to: 0 },
        { field: 'declaredRound', from: ship.declaredRound ?? 0, to: turnNumber },
        { field: 'stepBudget', from: ship.stepBudget, to: [0, 0, 0, 0, 0] },
        { field: 'speedSpent', from: ship.speedSpent ?? 0, to: 0 },
      ],
    }], text, { message: text });
  }, [shipRuntime, effectiveIsGM, execute, addError, turnNumber]);

  const handleRotateShip = useCallback(async (shipId: string, direction: 'left' | 'right') => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship || !ship.hex) return;
    if (declarationPhase) {
      addError('Ships cannot turn during the declaration phase.');
      return;
    }
    if (shipIsLocked(ship, shipRuntime)) {
      addError('A locked ship cannot turn. Disengage first.');
      return;
    }
    if (!canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)) {
      addError('Only the helm hero\'s player, the captain of a same-alliance helm crew, or the DM can turn this ship.');
      return;
    }
    if (ship.dryDockOpen) { addError('This ship is in dry dock and cannot turn.'); return; }
    if (shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp)) {
      addError('This ship is destroyed and cannot turn.');
      return;
    }
    const delta = direction === 'right' ? 1 : -1;
    const facing = ((ship.facing + delta) % 6 + 6) % 6;
    if (freeMove || currentTurnAlliance === null) {
      // Free Move/turn-0 rotation changes heading only - no movement spend,
      // no facing-distance counter reset.
      await execute('MOVE', [{
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)} turned ${direction}`,
        changes: [{ field: 'facing', from: ship.facing, to: facing }],
      }], `${shipDisplayName(ship)} turned ${direction}`);
      return;
    }
    const stats = effectiveShipStats(ship, units);
    if (!stats) return;
    if (shipMode === 'wildspace' && ship.declaredRound !== turnNumber) {
      addError(`Declare ${shipDisplayName(ship)}'s speed before turning.`);
      return;
    }
    const speedForMC = shipMode === 'wildspace'
      ? (ship.declaredRound === turnNumber ? ship.declaredSpeed : (ship.lastSpeed ?? 5)) + Math.trunc(ship.speedBonus ?? 0)
      : (stats.atmosphericSpeed ?? 5);
    const startSurface = structureSurfaceAt(ship.hex!, structures ?? {}, structureTemplates);
    const grounded = shipIsGrounded(ship.elevation, startSurface);
    const pools = shipAtmospherePools(ship, stats);
    const airTurnDistance = shipTurnDistance(stats, speedForMC, shipMode, ship.mcReduction ?? 0);
    const turnDistance = shipMode === 'atmosphere' && grounded && pools.mcZero ? 0 : airTurnDistance;
    if (turnDistance > 0 && (ship.turnsSinceFacing ?? 0) < turnDistance) {
      addError(`Turn after travelling ${turnDistance} more hex${turnDistance === 1 ? '' : 'es'} (MC).`);
      return;
    }
    // MC 0: the first turn in a window pays the normal pool/step/action; later
    // 60-degree changes in the same window are free. The window ends when the
    // ship leaves the hex, or when the alliance turn (and, in wildspace, the
    // ship step) advances.
    const shipHexKey = `${ship.hex.q},${ship.hex.r}`;
    const mcZero = turnDistance === 0;
    const freeWindow = mcZero
      && helmTurnWindowActive(ship.helmTurnState, turnNumber, shipStep, shipHexKey, shipMode);
    const helm = shipHelmOwner(ship, units);
    const helmKey = helm.cardKey;
    if (!helmKey) { addError('No functional helm to turn this ship.'); return; }
    if (freeWindow) {
      await execute('MOVE', [{
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)} turned ${direction}`,
        changes: [
          { field: 'facing', from: ship.facing, to: facing },
          { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: 0 },
        ],
      }], `${shipDisplayName(ship)} turned ${direction}`);
      return;
    }
    const speedSpent = ship.speedSpent ?? 0;
    const pool = shipMode === 'wildspace'
      ? shipStepRemaining({ stepBudget: ship.stepBudget, step: shipStep, speedSpent }, shipStep)
      : Math.max(0, Math.floor(grounded ? pools.mpRemaining : pools.fpRemaining));
    if (pool < 1) { addError('No ship movement left to turn.'); return; }
    const helmHero = helm.hero;
    const captain = shipCaptainHero(ship, units);
    // With an NPC helm, the captain on a fully crewed Bridge orders the turn and
    // pays its action; the Bridge and Helm cards each spend a step. With a PC
    // helmsman, the helmsman pays and only the Helm step is spent.
    const captainTurn = !helmHero && !!captain?.shipStationKey;
    const payer = captainTurn ? captain : helmHero;
    if (payer && (payer.actionsAvailable ?? 0) < 1) {
      addError(`${payer.unitName} has no actions left to turn the ship.`);
      return;
    }
    let bridgeUse: { next: ShipCardStepState; spent: boolean } | null = null;
    let cardUse: { next: ShipCardStepState; spent: boolean } | null;
    if (captainTurn && captain?.shipStationKey) {
      bridgeUse = beginCardUse(ship, captain.shipStationKey, turnNumber, shipStep, shipMode, false);
      if (!bridgeUse) { addError('No Bridge card steps left this turn.'); return; }
      cardUse = beginCardUse(
        { ...ship, cardState: bridgeUse.next },
        helmKey,
        turnNumber,
        shipStep,
        shipMode,
        false,
      );
    } else {
      cardUse = beginCardUse(ship, helmKey, turnNumber, shipStep, shipMode, false);
    }
    if (!cardUse) { addError('No helm card steps left this turn.'); return; }
    const nextHelmTurnState: ShipHelmTurnWindow = mcZero
      ? { turn: turnNumber, step: shipStep, hex: shipHexKey }
      : { ...EMPTY_HELM_TURN_WINDOW };
    const helmTurnChanged = JSON.stringify(ship.helmTurnState) !== JSON.stringify(nextHelmTurnState);
    const spentPools = shipMode === 'atmosphere'
      ? shipAtmosphereSpend(pools, grounded ? 'mp' : 'fp', 1, Number(getSetting('ship_atmosphere_pool_ratio', 1)) || 1)
      : null;
    const turnSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} turned ${direction}`,
      changes: [
        { field: 'facing', from: ship.facing, to: facing },
        ...(spentPools
          ? [
              { field: 'mpSpent', from: ship.mpSpent ?? 0, to: spentPools.mpSpent },
              { field: 'fpSpent', from: ship.fpSpent ?? 0, to: spentPools.fpSpent },
            ]
          : [{ field: 'speedSpent', from: speedSpent, to: speedSpent + 1 }]),
        { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: 0 },
        ...(helmTurnChanged
          ? [{ field: 'helmTurnState', from: ship.helmTurnState, to: nextHelmTurnState }]
          : []),
        ...(bridgeUse?.spent || cardUse.spent
          ? [{ field: 'cardState', from: ship.cardState ?? {}, to: cardUse.next }]
          : []),
      ],
    }];
    if (payer) {
      turnSteps.push({
        type: 'OTHER_ACTION',
        unitId: payer.id,
        description: `${payer.unitName} turns the ship (1 action)`,
        changes: [{ field: 'actionsAvailable', from: payer.actionsAvailable, to: payer.actionsAvailable - 1 }],
      });
    }
    await execute('MOVE', turnSteps, `${shipDisplayName(ship)} turned ${direction}`);
  }, [shipRuntime, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance, freeMove, shipMode, shipStep, turnNumber, execute, addError, structures, structureTemplates, declarationPhase]);

  const handleToggleShipHidden = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!effectiveIsGM) { addError('Only the DM can hide or unhide a ship.'); return; }
    const next = !ship.hidden;
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} ${next ? 'hidden' : 'revealed'}`,
      changes: [{ field: 'hidden', from: ship.hidden, to: next }],
    }], `${shipDisplayName(ship)} ${next ? 'hidden' : 'revealed'}`);
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  const handleDeleteShip = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!effectiveIsGM) { addError('Only the DM can delete a ship.'); return; }
    const heroes = units.filter(u => !u.isDeleted && u.attachedToShipId === ship.id);
    if (heroes.length > 0) {
      addError(`Cannot delete ${shipDisplayName(ship)} - hero${heroes.length === 1 ? '' : 'es'} aboard: ${heroes.map(u => u.unitName).join(', ')}.`);
      return;
    }
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} deleted`,
      changes: [{ field: 'isDeleted', from: ship.isDeleted, to: true }],
    }];
    for (const other of shipRuntime) {
      if (other.id === ship.id || other.isDeleted) continue;
      const next = withoutLocksTargeting(other, ship.id);
      if (next.length === (other.locks ?? []).length) continue;
      subSteps.push({
        type: 'SHIP',
        unitId: other.id,
        description: `${shipDisplayName(other)} released its lock on ${shipDisplayName(ship)}`,
        changes: [{ field: 'locks', from: other.locks ?? [], to: next }],
      });
    }
    if (ship.hex) {
      const departingMines = groundZones.filter(z =>
        z.mine && !z.armed && z.ownerShipId === ship.id
        && z.q === ship.hex!.q && z.r === ship.hex!.r);
      if (departingMines.length > 0) {
        subSteps.push({
          type: 'ZONE',
          unitId: scenarioId,
          description: `${shipDisplayName(ship)}: space mine armed`,
          changes: [{
            field: 'ground_effects',
            from: groundZones,
            to: groundZones.map(z => departingMines.some(mine => mine.key === z.key) ? { ...z, armed: true } : z),
          }],
        });
      }
    }
    await execute('SHIP', subSteps, `${shipDisplayName(ship)} deleted`);
  }, [shipRuntime, units, effectiveIsGM, execute, addError, groundZones, scenarioId]);

  const handleMakeCampaignShip = useCallback(async (shipId: string, name: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!effectiveIsGM) { addError('Only the DM can make a campaign ship.'); return; }
    if (ship.campaignId && ship.campaignCarrier) return;
    const shipName = name.trim() || ship.name;
    const campaignId = ship.campaignId
      ? await campaignStore.convert(shipId, shipName)
      : await campaignStore.declare(shipId, shipName);
    if (!campaignId) {
      addError(campaignStore.error || 'Could not create the campaign ship.');
      return;
    }
    await refreshShips();
    await campaignStore.reload();
    addMessage(ship.campaignId
      ? `${shipName} is now its own campaign version.`
      : `${shipName} is now a campaign ship.`);
  }, [shipRuntime, effectiveIsGM, addError, addMessage, refreshShips, campaignStore]);

  const handleOpenDryDock = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!effectiveIsGM) { addError('Only the DM can open a dry dock.'); return; }
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} entered dry dock`,
      changes: [{ field: 'dryDockOpen', from: ship.dryDockOpen, to: true }],
    }], `${shipDisplayName(ship)} entered dry dock`);
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  const handleCloseDryDock = useCallback(async (shipId: string, campaignId: string | null) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} left dry dock`,
      changes: [{ field: 'dryDockOpen', from: ship.dryDockOpen, to: false }],
    }], `${shipDisplayName(ship)} left dry dock`);
    if (campaignId) await campaignStore.releaseEditor(campaignId, true);
  }, [shipRuntime, execute, campaignStore]);

  const handleBoardHero = useCallback(async (
    hero: Unit,
    shipId: string,
    cost = 0,
    maxMP = unitMaxMP(hero),
    isFree = freeMove,
    options?: { freePlacement?: boolean },
  ) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (!hero.isHero) { addError('Only heroes can board a ship.'); return; }
    if (hero.attachedToUnitId || hero.attachedToShipId) { addError('That hero is already attached.'); return; }
    // Boarding uses the universal melee-reach rule: beside the ship at the same
    // elevation, or directly above/below it within 10 ft (ships hover).
    if (!options?.freePlacement && (!ship.hex || !isMeleeReachable(
      { hex: hero.hex, elevation: hero.elevation },
      { hex: ship.hex, elevation: ship.elevation },
      structures, structureTemplates,
    ))) {
      addError('Board from a hex adjacent to the ship or directly above or below it.');
      return;
    }
    const maxSize = getSetting('hero_attach_max_size', 200);
    if ((hero.sizeCategory ?? 100) > maxSize) { addError('That hero is too large to board.'); return; }
    const spent = isFree ? null : applyHeroMoveCost(moveBudgetUnit(hero, 'ground'), cost, maxMP);
    // Boarded heroes default to the Deck; if it is destroyed, the Cargo hold.
    const deckKey = shipComponentCardKey(ship, 'Deck');
    const cargoKey = shipComponentCardKey(ship, 'Cargo');
    const station = deckKey && !shipCardDestroyed(ship, deckKey)
      ? deckKey
      : cargoKey && !shipCardDestroyed(ship, cargoKey)
        ? cargoKey
        : null;
    if (!station) { addError('No accessible deck or cargo space on this ship.'); return; }
    const nextStations: Record<string, { heroId?: string | null; heroIds?: string[]; crewIds?: string[] }> = { ...ship.stations };
    if (station) {
      const entry = nextStations[station] ?? {};
      nextStations[station] = { ...entry, heroIds: [...(entry.heroIds ?? []), hero.id] };
    }
    const changes: { field: string; from: unknown; to: unknown }[] = [
      { field: 'attachedToShipId', from: hero.attachedToShipId ?? null, to: shipId },
      { field: 'shipStationKey', from: hero.shipStationKey ?? null, to: station },
    ];
    if (spent) {
      changes.push({ field: 'movementPointsAvailable', from: hero.movementPointsAvailable, to: spent.movementPointsAvailable });
      changes.push({ field: 'actionsAvailable', from: hero.actionsAvailable, to: spent.actionsAvailable });
    }
    const subSteps = [
      {
        type: 'ATTACH_HERO' as const,
        unitId: hero.id,
        description: `${hero.unitName} boarded ${shipDisplayName(ship)}`,
        changes,
      },
      ...(station ? [{
        type: 'SHIP' as const,
        unitId: ship.id,
        description: `${shipDisplayName(ship)} station changed`,
        changes: [{ field: 'stations', from: ship.stations, to: nextStations }],
      }] : []),
    ];
    await execute('ATTACH_HERO', subSteps, `${hero.unitName} boarded ${shipDisplayName(ship)}`);
    setSelectedShipId(shipId);
    setShipWindowId(shipId);
  }, [shipRuntime, freeMove, unitMaxMP, execute, addError, structures, structureTemplates]);

  const handleDeployWarMachine = useCallback(async (unit: Unit) => {
    const inHostileZoc = unitInHostileZoc(unit, units, alliances, formationsMap, structures, structureTemplates);
    const blocker = warMachineDeployBlocker(unit, inHostileZoc);
    if (blocker) { addError(blocker); return; }
    // Deploying is a readiness check (2 actions), not setting up the machine:
    // the machine never moves and setup/pack-up takes days, not a turn. Deployment
    // forces the unit to Scattered (a special Scattered state) for its duration.
    const text = `${unit.unitName} deploys its war machine (2 actions).`;
    const changes: { field: string; from: unknown; to: unknown }[] = [
      { field: 'actionsAvailable', from: unit.actionsAvailable, to: unit.actionsAvailable - 2 },
      { field: 'deployedWarMachine', from: unit.deployedWarMachine ?? false, to: true },
    ];
    if (unit.currentFormation !== 'Scattered') {
      changes.push({ field: 'currentFormation', from: unit.currentFormation, to: 'Scattered' });
    }
    if ((unit.organizationLevel ?? 0) !== 0) {
      changes.push({ field: 'organizationLevel', from: unit.organizationLevel, to: 0 });
    }
    await execute('OTHER_ACTION', [{
      type: 'OTHER_ACTION',
      unitId: unit.id,
      description: text,
      changes,
    }], text, { message: text });
  }, [execute, addError, units, alliances, formationsMap, structures, structureTemplates]);

  const handleWarMachineFireClick = useCallback(async (unit: Unit) => {
    if (!unit.deployedWarMachine) return;
    const weapon = warMachineWeapon(parseWeapons(unit.weaponString || ''));
    if (!weapon) { addError('No war machine weapon is equipped.'); return; }
    const reload = Math.max(0, Math.floor(weapon.reloadSteps ?? 1));
    const state = normalizeWarMachineState(unit.warMachineState, turnNumber);
    if (5 - state.stepsUsed <= 0) { addError('No war machine steps left this turn.'); return; }
    if (!state.armed) {
      const load = planWarMachineLoad(state, turnNumber, reload);
      const text = `${unit.unitName} loads ${weapon.name} (${load.state.reloadProgress}/${reload || 0}, ${5 - load.state.stepsUsed} steps left).`;
      await execute('OTHER_ACTION', [{
        type: 'OTHER_ACTION',
        unitId: unit.id,
        description: text,
        changes: [{ field: 'warMachineState', from: unit.warMachineState ?? {}, to: load.state }],
      }], text, { message: text });
      if (!load.state.armed) return;
      if (5 - load.state.stepsUsed <= 0) return;
    }
    setWarMachineFireMode(unit.id);
    addMessage(`Select a hostile unit, ship, or structure in ${unit.unitName}'s 60deg fire arc.`);
  }, [turnNumber, execute, addError, addMessage]);

  const resolvePendingShipAttack = useCallback(async (pendingArg?: ShipDropState) => {
    const pending = pendingArg ?? pendingShipDrop;
    if (!pending) return;
    if (!pendingArg) setPendingShipDrop(null);
    const { unit, ship } = pending;
    if (!ship.hex) return;
    const deployed = !!unit.deployedWarMachine;
    const weapons = parseWeapons(unit.weaponString);
    const origin = unitCombatPosition(unit, shipRuntime);
    const indices = shipAttackWeaponIndices(unit, weapons, hexDistance(origin.hex, ship.hex));
    if (indices.length === 0) {
      addError(`${unit.unitName} has no weapon that can reach ${shipDisplayName(ship)}.`);
      return;
    }
    const chosenIndex = pending.selectedWeaponIndex != null && indices.includes(pending.selectedWeaponIndex)
      ? pending.selectedWeaponIndex
      : defaultAttackWeaponIndex(unit.activeWeaponIndex ?? 0, indices);
    const weapon = weapons[chosenIndex];
    if (!weapon) { addError(`${unit.unitName} has no weapon that can reach ${ship.name}.`); return; }
    // Upcast: the picker's leading damage-die count overrides the authored dice.
    const upcastDice = withDamageDiceCount(weapon.damageDice, pending.damageDiceCount ?? damageDiceCount(weapon.damageDice));
    const cls = classifyUnitShipAttack(unit, weapon);
    const reloadSteps = Math.max(0, Math.floor(weapon.reloadSteps ?? 1));
    const wmPlan = deployed
      ? planWarMachineFire(unit.warMachineState, turnNumber, reloadSteps)
      : null;
    if (deployed && (!wmPlan || !wmPlan.fired)) {
      addError(`${unit.unitName} has no war-machine steps left this turn.`);
      return;
    }
    const actionCost = deployed || weapon.freeAction ? 0 : 1;
    const actionSteps: SubStep[] = deployed
      ? [{
          type: 'OTHER_ACTION',
          unitId: unit.id,
          description: `${unit.unitName} fired its deployed war machine`,
          changes: [{ field: 'warMachineState', from: unit.warMachineState ?? {}, to: wmPlan?.state ?? {} }],
        }]
      : actionCost > 0
        ? [{
            type: 'OTHER_ACTION',
            unitId: unit.id,
            description: `${unit.unitName} spent an action attacking ${ship.name}`,
            changes: [{ field: 'actionsAvailable', from: unit.actionsAvailable, to: unit.actionsAvailable - actionCost }],
          }]
        : [];
    if (cls === 'personal') {
      const text = `${unit.unitName}'s personal weapons cannot damage ${shipDisplayName(ship)}.`;
      await execute('ATTACK', actionSteps, text, { message: text });
      return;
    }
    const ac = ship.snapshot?.stats?.ac ?? 10;
    const dt = ship.snapshot?.stats?.damageThreshold ?? 15;
    const attackBonus = weapon.attackBonus + (deployed ? heroAuraBonus(unit, units, alliances, true).attack : 0);
    const autoHit = cls === 'magic-aoe';
    const attackCount = unitShipAttackCount(cls, weapon.numberOfAttacks);
    const attackRolls: number[] = [];
    /** Per-hit damage rolls, so verbose mode can show the dice even when the
     *  damage threshold deflects every hit. */
    const damageRolls: { attack: number; faces: number[]; total: number; deflected: boolean }[] = [];
    let totalDamage = 0;
    let hitCount = 0;
    let penetrated = false;
    let bestDamage = 0;
    const boxState = { ...(ship.boxState ?? {}) };
    const crewState = { ...(ship.crewState ?? {}) };
    const stations = { ...(ship.stations ?? {}) };
    const extraSteps: SubStep[] = [];
    const detail: string[] = [];
    let nextSnapshot = ship.snapshot;
    let nextLoadedCargo = ship.loadedCargo ?? 0;
    let cargoChanged = false;
    let cargoLost = '';
    let nextGroundZones = groundZones;
    let cargoDebrisChanged = false;
    const componentHits = cls === 'warmachine' || cls === 'huge' || cls === 'magic-aoe';
    const cards = ship.snapshot?.build
      ? shipHitCards(ship.snapshot.build)
        .map(c => ({ ...c, tons: Math.max(0, c.tons - Number(boxState[c.key] ?? 0)) }))
        .filter(c => c.tons > 0)
      : [];
    const hitCrewOnCard = (cardKey: string, count: number, damage: number) => {
      const targets = shipCardCrewTargets(ship, units, cardKey);
      const picked = pickDistinct(targets, Math.min(count, targets.length), Math.random);
      if (picked.length === 0) return;
      const station = stations[cardKey];
      if (station) stations[cardKey] = { ...station, crewIds: [...(station.crewIds ?? [])] };
      const names: string[] = [];
      for (const target of picked) {
        names.push(target.name);
        if (target.kind === 'crew') {
          const hp = Math.max(0, target.hp - damage);
          crewState[target.id] = {
            ...(crewState[target.id] ?? { hp: target.hp }),
            hp,
            dead: hp <= 0,
            ...(hp <= 0 ? { station: null } : {}),
          };
          if (hp <= 0) {
            const s = stations[cardKey];
            if (s) s.crewIds = (s.crewIds ?? []).filter(id => id !== target.id);
          }
        } else {
          const hero = units.find(u => u.id === target.id);
          if (!hero) continue;
          const hp = Math.max(0, (hero.currentUnitHp ?? 1) - damage);
          extraSteps.push({
            type: 'DAMAGE',
            unitId: hero.id,
            description: `${hero.unitName} wounded aboard ${shipDisplayName(ship)}`,
            changes: [{ field: 'currentUnitHp', from: hero.currentUnitHp, to: hp }],
          });
        }
      }
      detail.push(`${names.length} crew hit (${names.join(', ')})`);
    };
    for (let i = 0; i < attackCount; i += 1) {
      const roll = 1 + Math.floor(Math.random() * 20);
      attackRolls.push(roll);
      const hit = autoHit || roll === 20 || (roll !== 1 && roll + attackBonus >= ac);
      if (!hit) continue;
      hitCount += 1;
      const damageRoll = rollDamageDetailed(upcastDice, Math.random);
      bestDamage = Math.max(bestDamage, damageRoll.total);
      damageRolls.push({
        attack: i + 1,
        faces: damageRoll.faces,
        total: damageRoll.total,
        deflected: damageRoll.total < dt,
      });
      if (damageRoll.total < dt) continue;
      penetrated = true;
      totalDamage += damageRoll.total;
      if (componentHits) {
        const card = pickShipComponent(cards.filter(c => c.tons > 0));
        if (card) {
          const destroyedBefore = Number(boxState[card.key] ?? 0);
          const tons = cappedComponentTons(card.tons, damageRoll.total);
          if (tons > 0) {
            boxState[card.key] = Number(boxState[card.key] ?? 0) + tons;
            card.tons -= tons;
            detail.push(`${tons} ${card.name} box${tons === 1 ? '' : 'es'} destroyed`);
          }
          if (cls === 'magic-aoe' && tons <= 0) {
            // AoE always affects a component even when the /10 ton roll is 0.
            boxState[card.key] = destroyedBefore + 1;
            detail.push(`1 ${card.name} box destroyed`);
          }
          if (card.name === 'Cargo' && ship.snapshot?.build) {
            const build = ship.snapshot.build;
            const manifest = normalizeCargoManifest(build.manifest ?? ship.snapshot.template.manifest ?? []);
            const capacity = computeCargoCapacity(build);
            const effectiveCapacity = Math.max(0, capacity - destroyedBefore);
            const boxes = packCargoBoxes(manifest, effectiveCapacity);
            const destroyedBoxes = rollDestroyedCargoBoxes(boxes, Math.max(1, tons), Math.random);
            const result = removeCargoBoxes(manifest, destroyedBoxes);
            const manifestMass = cargoManifestMass(result.items);
            const nextBuild = {
              ...build,
              manifest: result.items,
              performanceMass: Math.max(1, build.totalMass - capacity + manifestMass),
            };
            nextSnapshot = {
              ...ship.snapshot,
              template: { ...ship.snapshot.template, manifest: result.items },
              build: nextBuild,
              stats: computeShipBuild(nextBuild),
            };
            nextLoadedCargo = manifestMass;
            cargoLost = cargoDamageSummary(result.destroyedItems);
            cargoChanged = true;
            if (cargoLost) detail.push(`cargo lost: ${cargoLost}`);
            if (ship.hex && result.destroyedItems.length > 0) {
              const hex = ship.hex;
              const destroyedCargo = result.destroyedItems.filter(item => item.category !== 'space_mine');
              const destroyedMines = result.destroyedItems.filter(item => item.category === 'space_mine');
              const existing = groundZones.filter(z =>
                z.kind === 'cargo_debris' && !z.mine && z.q === hex.q && z.r === hex.r);
              const cargoBoxCount = result.destroyedBoxes
                .filter(items => items.some(item => item.category !== 'space_mine')).length;
              const kept = groundZones.filter(z => !(z.kind === 'cargo_debris' && !z.mine && z.q === hex.q && z.r === hex.r));
              const next: GroundEffect[] = [...kept];
              const barrelCount = existing.reduce((sum, z) => sum + Math.max(1, Number(z.barrelCount ?? 1)), 0)
                + cargoBoxCount;
              if (destroyedCargo.length > 0) {
                next.push({
                  key: existing[0]?.key ?? newEffectKey(),
                  q: hex.q,
                  r: hex.r,
                  name: 'Floating cargo barrel',
                  color: '#b45309',
                  kind: 'cargo_debris',
                  transparentBackground: true,
                  layer: 'above',
                  elevation: existing[0]?.elevation ?? cargoDebrisElevation(hex, shipMode, structures, structureTemplates),
                  zIndex: existing[0]?.zIndex ?? 50,
                  duration: 0,
                  turnsLeft: 0,
                  permanent: true,
                  cargo: mergeCargoItems([
                    ...existing.flatMap(z => z.cargo ?? []),
                    ...destroyedCargo,
                  ]),
                  barrelCount,
                  salvageFraction: 0.5,
                  ac: 15,
                  hp: existing[0]?.hp ?? 10,
                  maxHp: existing[0]?.maxHp ?? 10,
                });
              }
              const mineElevation = existing[0]?.elevation ?? cargoDebrisElevation(hex, shipMode, structures, structureTemplates);
              for (const mine of destroyedMines) {
                const count = Math.max(1, Math.round(mine.quantity));
                for (let i = 0; i < count; i += 1) {
                  next.push(spaceMineZone(hex, mineElevation, [{ ...mine, quantity: 1 }], 0.5));
                }
              }
              nextGroundZones = next;
              cargoDebrisChanged = true;
              if (cargoBoxCount > 0) detail.push(`${cargoBoxCount} floating barrel${cargoBoxCount === 1 ? '' : 's'}`);
              if (destroyedMines.length > 0) detail.push(`${destroyedMines.length} inert space mine${destroyedMines.length === 1 ? '' : 's'}`);
            }
          }
          if (cls === 'magic-aoe') {
            // Magic derives its crew ceiling from shape + area, so new spells
            // need no per-spell authoring.
            const crewCount = unitAreaCrewTargets(weapon.magicDimension, weapon.shape);
            if (crewCount > 0) hitCrewOnCard(card.key, crewCount, damageRoll.total);
          } else if (cls === 'warmachine') {
            // War machines author one shared crew-target ceiling (land and ship).
            // Huge+ units keep their fixed one.
            const crewCount = Math.max(0, Math.floor(weapon.maxTargets ?? 1));
            if (crewCount > 0) {
              hitCrewOnCard(card.key, rollMaxTargets(crewCount, Math.random), damageRoll.total);
            }
          } else if (cls === 'huge') {
            hitCrewOnCard(card.key, 1, damageRoll.total);
          }
        }
      }
    }
    const newHp = penetrated ? Math.max(0, ship.shipHp - totalDamage) : ship.shipHp;
    const attackNote = attackCount > 1 ? ` (${hitCount}/${attackCount} attacks)` : '';
    const text = penetrated
      ? `${unit.unitName} hit ${shipDisplayName(ship)} with ${weapon.name}${attackNote} for ${totalDamage}${detail.length > 0 ? ` - ${detail.join('; ')}` : ''}.`
      : hitCount > 0
        ? `${unit.unitName} hit ${shipDisplayName(ship)} with ${weapon.name}${attackNote}, but no hit beat damage threshold ${dt} (best ${bestDamage}).`
        : `${unit.unitName} missed ${shipDisplayName(ship)} with ${weapon.name}${attackNote}.`;
    const damageLines = damageRolls.map(entry => {
      const prefix = attackCount > 1 ? `attack ${entry.attack}: ` : '';
      return `${prefix}${formatShipDamageDetail(upcastDice, entry.faces, entry.total)}${entry.deflected ? ` deflected by damage threshold ${dt}` : ''}`;
    });
    const verbose = [
      text,
      autoHit
        ? '(area spell auto-hit)'
        : attackRolls.map(r => `{D20${attackBonus >= 0 ? '+' : ''}${attackBonus} vs AC ${ac}: ${r}}`).join(' '),
      ...damageLines,
      penetrated ? `${totalDamage} total damage vs DT ${dt}` : '',
    ].filter(Boolean).join('\n');
    const shipSteps: SubStep[] = penetrated
      ? [{
          type: 'SHIP',
          unitId: ship.id,
          description: `${shipDisplayName(ship)} took ${totalDamage}`,
          changes: [
            { field: 'shipHp', from: ship.shipHp, to: newHp },
            { field: 'minHpAttained', from: ship.minHpAttained, to: minHpAfterDamage(ship.minHpAttained, newHp) },
            ...(componentHits ? [{ field: 'boxState', from: ship.boxState ?? {}, to: boxState }] : []),
            ...(cargoChanged
              ? [
                  { field: 'snapshot', from: ship.snapshot, to: nextSnapshot },
                  { field: 'loadedCargo', from: ship.loadedCargo ?? 0, to: nextLoadedCargo },
                ]
              : []),
            ...(componentHits
              ? [
                  { field: 'crewState', from: ship.crewState ?? {}, to: crewState },
                  { field: 'stations', from: ship.stations ?? {}, to: stations },
                ]
              : []),
          ],
          payload: { killerUnitId: unit.id, victimLevel: 0 },
        }]
      : [];
    const zoneSteps: SubStep[] = cargoDebrisChanged
      ? [{
          type: 'ZONE',
          unitId: scenarioId,
          description: `${shipDisplayName(ship)}: floating cargo barrels`,
          changes: [{ field: 'ground_effects', from: groundZones, to: nextGroundZones }],
        }]
      : [];
    await execute('ATTACK', [...actionSteps, ...extraSteps, ...shipSteps, ...zoneSteps], text, { message: text, verboseMessage: verbose });
  }, [pendingShipDrop, execute, units, groundZones, scenarioId, turnNumber, shipMode, structures, structureTemplates]);

  /** Build the ship-drop prompt state: eligible weapons + the default selection. */
  const buildShipDrop = useCallback((
    unit: Unit,
    ship: ShipRuntime,
    cost: number,
    maxMP: number,
    isFree: boolean,
    canBoard: boolean,
  ) => {
    const weapons = parseWeapons(unit.weaponString || '');
    const origin = unitCombatPosition(unit, shipRuntime);
    const indices = ship.hex
      ? shipAttackWeaponIndices(unit, weapons, hexDistance(origin.hex, ship.hex))
      : [];
    const unitAlliance = allianceOf(unit.team, alliances);
    const shipAlliance = shipOwnerAlliance(ship, units, alliances);
    const hostileShip = shipAlliance !== null && unitAlliance !== shipAlliance;
    const selectedWeaponIndex = defaultAttackWeaponIndex(unit.activeWeaponIndex ?? 0, indices);
    return {
      unit, ship, cost, maxMP, isFree, canBoard,
      weaponIndices: indices,
      selectedWeaponIndex,
      damageDiceCount: damageDiceCount(weapons[selectedWeaponIndex]?.damageDice ?? ''),
      exposedHeroes: hostileShip ? shipExposedDeckHeroes(ship, units) : [],
    };
  }, [shipRuntime, units, alliances]);

  /** Hero drop on a ship: board when in reach, otherwise attack with a reaching weapon. */
  const onBoardShip = useCallback(async (
    unit: Unit,
    targetHex: Hex,
    cost: number,
    maxMP: number,
    isFree: boolean,
  ): Promise<boolean> => {
    if (!unit.isHero || unit.attachedToUnitId || unit.attachedToShipId) return false;
    const ship = shipRuntime.find(s =>
      !s.isDeleted && s.hex && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    if (!ship?.hex) return false;
    // Reach = board: beside at the same elevation, or directly above/below
    // within 10 ft (the ships hover, so this mirrors the melee reach rule).
    const engaged = isMeleeReachable(
      { hex: unit.hex, elevation: unit.elevation },
      { hex: ship.hex, elevation: ship.elevation },
      structures, structureTemplates,
    );
    const unitAlliance = allianceOf(unit.team, alliances);
    const shipAlliance = shipOwnerAlliance(ship, units, alliances);
    const hostile = shipAlliance !== null && unitAlliance !== shipAlliance;
    if (engaged) {
      if (hostile) {
        const maxSize = getSetting('hero_attach_max_size', 200);
        const canBoard = (unit.sizeCategory ?? 100) <= maxSize;
        setPendingShipDrop(buildShipDrop(unit, ship, cost, maxMP, isFree, canBoard));
        return true;
      }
      const maxSize = getSetting('hero_attach_max_size', 200);
      if ((unit.sizeCategory ?? 100) > maxSize) { addError('That hero is too large to board.'); return true; }
      await handleBoardHero(unit, ship.id, cost, maxMP, isFree);
      return true;
    }
    if (!hostile) {
      addError('Board from a hex adjacent to the ship or directly above or below it.');
      return true;
    }
    // Hostile hero out of boarding reach: attack with a weapon that reaches.
    const pending = buildShipDrop(unit, ship, cost, maxMP, isFree, false);
    if (pending.weaponIndices.length === 0 && pending.exposedHeroes.length === 0) {
      addError(`${unit.unitName} has no weapon that can reach ${shipDisplayName(ship)}.`);
      return true;
    }
    if (!shipDropNeedsPicker(pending)) {
      await resolvePendingShipAttack({
        ...pending,
        selectedWeaponIndex: pending.weaponIndices[0],
      });
      return true;
    }
    setPendingShipDrop(pending);
    return true;
  }, [shipRuntime, handleBoardHero, resolvePendingShipAttack, buildShipDrop, addError, units, alliances, structures, structureTemplates]);

  /** Non-hero drop on a ship: fire the only reaching weapon, or offer a choice. */
  const onAttackShip = useCallback(async (
    unit: Unit,
    targetHex: Hex,
    cost: number,
    maxMP: number,
    isFree: boolean,
  ): Promise<boolean> => {
    if (unit.isHero) return false;
    if (unit.deployedWarMachine) {
      addError(`${unit.unitName} is a deployed war machine - use its Fire button to attack a ship.`);
      return true;
    }
    const ship = shipRuntime.find(s =>
      !s.isDeleted && s.hex && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    if (!ship?.hex) return false;
    const pending = buildShipDrop(unit, ship, cost, maxMP, isFree, false);
    if (pending.weaponIndices.length === 0 && pending.exposedHeroes.length === 0) {
      addError(`${unit.unitName} has no weapon that can reach ${shipDisplayName(ship)}.`);
      return true;
    }
    if (!shipDropNeedsPicker(pending)) {
      await resolvePendingShipAttack({
        ...pending,
        selectedWeaponIndex: pending.weaponIndices[0],
      });
      return true;
    }
    setPendingShipDrop(pending);
    return true;
  }, [shipRuntime, resolvePendingShipAttack, buildShipDrop, addError]);

  /** A deck hero dragged onto a hostile ship: fire a reaching ship weapon. */
  const onDeckHeroAttackShip = useCallback(async (hero: Unit, targetHex: Hex): Promise<boolean> => {
    if (!hero.isHero || !hero.attachedToShipId) return false;
    const target = shipRuntime.find(s =>
      !s.isDeleted && s.hex && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    if (!target?.hex) return false;
    const pending = buildShipDrop(hero, target, 0, unitMaxMP(hero), freeMove, false);
    if (pending.weaponIndices.length === 0 && pending.exposedHeroes.length === 0) {
      addError(`${hero.unitName} has no weapon that can reach ${shipDisplayName(target)}.`);
      return true;
    }
    if (!shipDropNeedsPicker(pending)) {
      await resolvePendingShipAttack({
        ...pending,
        selectedWeaponIndex: pending.weaponIndices[0],
      });
      return true;
    }
    setPendingShipDrop(pending);
    return true;
  }, [shipRuntime, buildShipDrop, unitMaxMP, freeMove, resolvePendingShipAttack, addError]);

  /** Dragged onto its own hex over a ship: board from directly above/below (1 MP). */
  const onBoardShipDrop = useCallback(async (unitId: string) => {
    const unit = units.find(u => u.id === unitId && !u.isDeleted);
    if (!unit?.isHero) return;
    const ship = shipRuntime.find(s =>
      !s.isDeleted && s.hex && s.hex.q === unit.hex.q && s.hex.r === unit.hex.r,
    );
    if (!ship?.hex) return;
    await onBoardShip(unit, unit.hex, 1, unitMaxMP(unit), freeMove);
  }, [units, shipRuntime, onBoardShip, unitMaxMP, freeMove]);

  /** Free-placement boarding: adjacency and same-elevation checks are waived. */
  const onBoardShipFree = useCallback(async (unit: Unit, shipId: string) => {
    await handleBoardHero(unit, shipId, 0, unitMaxMP(unit), true, { freePlacement: true });
  }, [handleBoardHero]);


  const handleMoveHeroToken = useCallback(async (heroId: string, toCardKey: string, xPct: number, yPct: number) => {
    const hero = units.find(u => u.id === heroId && !u.isDeleted);
    const shipId = hero?.attachedToShipId;
    const ship = shipId ? shipRuntime.find(s => s.id === shipId) : undefined;
    if (!hero || !ship) return;
    if (shipCardDestroyed(ship, toCardKey)) {
      addError('That card is destroyed and cannot be manned.');
      return;
    }
    if (!effectiveIsGM && hero.team !== myTeam) {
      addError('You can only move your own heroes.');
      return;
    }
    const fromKey = hero.shipStationKey ?? null;
    const nextStations: Record<string, {
      heroId?: string | null;
      heroIds?: string[];
      crewIds?: string[];
      heroPositions?: Record<string, { xPct: number; yPct: number }>;
    }> = {};
    for (const [key, entry] of Object.entries(ship.stations ?? {})) {
      nextStations[key] = {
        ...entry,
        heroIds: [...(entry.heroIds ?? [])],
        crewIds: [...(entry.crewIds ?? [])],
        heroPositions: { ...(entry.heroPositions ?? {}) },
      };
    }
    const nextCrewState = { ...(ship.crewState ?? {}) };
    const target = nextStations[toCardKey] ?? { heroIds: [], crewIds: [], heroPositions: {} };
    const targetHeroIds = new Set([...(target.heroIds ?? []), ...(target.heroId ? [target.heroId] : [])]);
    const capacity = shipCardHeroCapacity(ship, toCardKey);

    if (fromKey !== toCardKey) {
      // A stale reference to the incoming hero must not count against the target.
      targetHeroIds.delete(heroId);
      const targetCrew = [...(target.crewIds ?? [])];
      if (Number.isFinite(capacity)) {
        if (targetHeroIds.size + 1 > capacity) {
          addError('That card is full.');
          return;
        }
        // Remove enough crew to make room for the hero (also repairs legacy overfill).
        const maxCrew = Math.max(0, capacity - targetHeroIds.size - 1);
        while (targetCrew.length > maxCrew) {
          const lastCrew = targetCrew.pop()!;
          const templateCrew = ship.snapshot?.template?.crews?.find(c => c.id === lastCrew);
          nextCrewState[lastCrew] = {
            ...(nextCrewState[lastCrew] ?? { hp: templateCrew?.hp ?? 1 }),
            station: null,
          };
        }
      }
      target.crewIds = targetCrew;
      if (fromKey && nextStations[fromKey]) {
        const old = nextStations[fromKey];
        old.heroIds = (old.heroIds ?? []).filter(id => id !== heroId);
        if (old.heroPositions) delete old.heroPositions[heroId];
        if (old.heroId === heroId) old.heroId = null;
        // Auto-fill the vacated card with exactly one reserve crew, only when the
        // card has exactly one empty slot.
        const oldCapacity = shipCardHeroCapacity(ship, fromKey);
        const fromIsHull = !!ship.snapshot?.build && fromKey === shipHullCardKey(ship.snapshot.build);
        const oldOccupants =
          (old.heroIds?.length ?? 0) +
          (old.heroId ? 1 : 0) +
          (old.crewIds?.length ?? 0);
        if (fromIsHull || !needsStationReplacement(oldCapacity, oldOccupants)) {
          // no replacement
        } else {
          const assigned = new Set<string>();
          for (const entry of Object.values(nextStations)) {
            for (const id of entry.crewIds ?? []) assigned.add(id);
          }
          const reserve = (ship.snapshot?.template?.crews ?? []).find(c => {
            const st = nextCrewState[c.id];
            return !st?.dead && !st?.station && !assigned.has(c.id);
          });
          if (reserve) {
            old.crewIds = [...(old.crewIds ?? []), reserve.id];
            nextCrewState[reserve.id] = { ...(nextCrewState[reserve.id] ?? { hp: reserve.hp }), station: fromKey };
          }
        }
      }
      target.heroIds = Array.from(new Set([...(target.heroIds ?? []), heroId]));
      if (capacity === 1) target.heroId = heroId;
      target.heroPositions = { ...(target.heroPositions ?? {}), [heroId]: { xPct, yPct } };
      nextStations[toCardKey] = target;
    } else {
      target.heroPositions = { ...(target.heroPositions ?? {}), [heroId]: { xPct, yPct } };
      nextStations[toCardKey] = target;
    }

    const stationLabel = shipStationLabel(ship, toCardKey);
    const subSteps: SubStep[] = [
      ...(fromKey !== toCardKey ? [{
        type: 'ATTACH_HERO' as const,
        unitId: hero.id,
        description: `${hero.unitName} moved to ${stationLabel}`,
        changes: [{ field: 'shipStationKey', from: fromKey, to: toCardKey }],
      }] : []),
      {
        type: 'SHIP' as const,
        unitId: ship.id,
        description: `${shipDisplayName(ship)} hero moved`,
        changes: [
          { field: 'stations', from: ship.stations ?? {}, to: nextStations },
          { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        ],
      },
    ];
    const moveDescription = fromKey !== toCardKey
      ? `${hero.unitName} moved to ${stationLabel} on ${shipDisplayName(ship)}`
      : `${hero.unitName} repositioned on ${stationLabel} on ${shipDisplayName(ship)}`;
    await execute('ATTACH_HERO', subSteps, moveDescription, { silent: true });
  }, [units, shipRuntime, execute, addError, effectiveIsGM, myTeam]);

  const handleDisembarkHero = useCallback(async (heroId: string, targetHex?: Hex) => {
    const hero = units.find(u => u.id === heroId && !u.isDeleted);
    const shipId = hero?.attachedToShipId;
    const ship = shipId ? shipRuntime.find(s => s.id === shipId) : undefined;
    if (!hero || !ship?.hex) return;
    if (!effectiveIsGM && hero.team !== myTeam) {
      addError('You can only disembark your own heroes.');
      return;
    }
    const radius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
    const shipSurface = structureSurfaceAt(ship.hex, structures, structureTemplates);
    const occupied = isAirborne(ship.elevation, shipSurface)
      ? airOccupiedHexes(units, hero.id, h => structureSurfaceAt(h, structures, structureTemplates))
      : computeOccupiedHexes(units, hero.id, shipSurface);
    const dest = targetHex ?? HEX_DIRS
      .map(d => ({ q: ship.hex!.q + d.q, r: ship.hex!.r + d.r, s: -ship.hex!.q - d.q - ship.hex!.r - d.r }))
      .find(h =>
        isHexOnGrid(h, radius) &&
        !occupied.has(`${h.q},${h.r}`) &&
        !shipRuntime.some(s => s.id !== ship.id && s.hex && !s.isDeleted && s.hex.q === h.q && s.hex.r === h.r),
      );
    if (!dest) { addError('No free adjacent hex to disembark.'); return; }
    if (!areHexesAdjacent(ship.hex, dest)) {
      addError('Disembark onto a hex next to the ship.');
      return;
    }
    if (!isHexOnGrid(dest, radius) || occupied.has(`${dest.q},${dest.r}`) ||
        shipRuntime.some(s => s.id !== ship.id && s.hex && !s.isDeleted && s.hex.q === dest.q && s.hex.r === dest.r)) {
      addError('That hex is not available for disembarking.');
      return;
    }
    const rawCost = makeCostOfHex(zoneMpCosts, walls, {
      structures,
      templates: structureTemplates,
      isMounted: false,
    })(dest.q, dest.r, ship.hex.q, ship.hex.r);
    if (rawCost < 0) { addError('That hex is blocked.'); return; }
    const spent = freeMove ? null : applyHeroMoveCost(moveBudgetUnit(hero, 'ground'), rawCost, unitMaxMP(hero));
    const nextStations: Record<string, { heroId?: string | null; heroIds?: string[]; crewIds?: string[]; heroPositions?: Record<string, { xPct: number; yPct: number }> }> = { ...ship.stations };
    for (const key of Object.keys(nextStations)) {
      const entry = nextStations[key] ?? {};
      const heroPositions = { ...(entry.heroPositions ?? {}) };
      delete heroPositions[heroId];
      nextStations[key] = {
        ...entry,
        heroId: entry.heroId === heroId ? null : entry.heroId,
        heroIds: (entry.heroIds ?? []).filter(id => id !== heroId),
        heroPositions,
      };
    }
    const changes: { field: string; from: unknown; to: unknown }[] = [
      { field: 'attachedToShipId', from: hero.attachedToShipId ?? null, to: null },
      { field: 'shipStationKey', from: hero.shipStationKey ?? null, to: null },
      { field: 'hex', from: hero.hex, to: dest },
    ];
    if (spent) {
      changes.push({ field: 'movementPointsAvailable', from: hero.movementPointsAvailable, to: spent.movementPointsAvailable });
      changes.push({ field: 'actionsAvailable', from: hero.actionsAvailable, to: spent.actionsAvailable });
    }
    await execute('DETACH_HERO', [
      {
        type: 'DETACH_HERO',
        unitId: hero.id,
        description: `${hero.unitName} disembarked`,
        changes,
      },
      {
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)} station changed`,
        changes: [{ field: 'stations', from: ship.stations, to: nextStations }],
      },
    ], `${hero.unitName} disembarked`);
  }, [units, shipRuntime, backgroundConfig, execute, addError, effectiveIsGM, myTeam, zoneMpCosts, walls, structures, structureTemplates, freeMove, unitMaxMP]);

  const handleFillStation = useCallback(async (shipId: string, cardKey: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    if (shipCardDestroyed(ship, cardKey) && cardKey !== (build ? shipHullCardKey(build) : null)) {
      addError('That card is destroyed and cannot be manned.');
      return;
    }
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    const captain = shipCaptainHero(ship, units);
    const helmsman = shipHelmsmanHero(ship, units);
    const captainAuthority = !!captain && !effectiveIsGM && !!myTeam && captain.team === myTeam;
    const isHelmsmanViewer = !!helmsman && !effectiveIsGM && !!myTeam && helmsman.team === myTeam;
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey) && !isHelmsmanViewer) {
      addError('Only the captain, a helmsman, or the DM can fill this station.');
      return;
    }
    // A crew operation is free when a living hero is physically on the target
    // card ("local" control). A helmsman working another card is remote and pays
    // one action + one Helm step, unless a same-team captain's free authority
    // applies.
    const station = ship.stations?.[cardKey] ?? {};
    const stationHeroIds = Array.from(new Set([
      ...(station.heroIds ?? []),
      ...(station.heroId ? [station.heroId] : []),
    ]));
    const hasLocalHero = stationHeroIds.some(id => {
      const h = units.find(u => u.id === id && !u.isDeleted);
      return !!h && (h.currentUnitHp ?? 1) > 0;
    });
    const chargeHelmsman = isHelmsmanViewer && !captainAuthority && !hasLocalHero;
    if (chargeHelmsman && (helmsman?.actionsAvailable ?? 0) < 1) {
      addError(`${helmsman?.unitName ?? 'The helmsman'} has no action left to send crew.`);
      return;
    }
    const stationCard = shipStationCards(build, { boxState: ship.boxState }).find(c => c.key === cardKey);
    const capacity = stationCard ? stationCard.crewRequired : shipCardHeroCapacity(ship, cardKey);
    if (!Number.isFinite(capacity) || capacity <= 0) return;
    const heroes = new Set([...(station.heroIds ?? []), ...(station.heroId ? [station.heroId] : [])]);
    const present = (station.crewIds?.length ?? 0) + heroes.size;
    const free = Math.max(0, capacity - present);
    if (free === 0) return;

    const assigned = new Set<string>();
    for (const entry of Object.values(ship.stations ?? {})) {
      for (const id of entry.crewIds ?? []) assigned.add(id);
    }
    for (const [id, state] of Object.entries(ship.crewState ?? {})) {
      if (state.station) assigned.add(id);
    }
    const reserve = (ship.snapshot?.template?.crews ?? [])
      .filter(c => !ship.crewState?.[c.id]?.dead && !assigned.has(c.id));
    if (reserve.length === 0) {
      addError('No reserve crew available.');
      return;
    }
    const stats = stationCard
      ? shipStationStats(stationCard.kind)
      : cardKey === shipHullCardKey(build) ? ['str' as const] : ['dex' as const];
    const chosen = [...reserve]
      .sort((a, b) => bestCheckBonus(b, stats, true) - bestCheckBonus(a, stats, true))
      .slice(0, free)
      .map(c => c.id);

    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const id of chosen) {
      const crew = reserve.find(c => c.id === id);
      nextCrewState[id] = { ...(nextCrewState[id] ?? { hp: crew?.hp ?? 1 }), station: cardKey };
    }
    const nextStations = {
      ...ship.stations,
      [cardKey]: { ...station, crewIds: [...(station.crewIds ?? []), ...chosen] },
    };
    const stationLabel = shipStationLabel(ship, cardKey);
    let cardUse: { next: ShipCardStepState; spent: boolean } | null = null;
    if (chargeHelmsman && helmsman?.shipStationKey) {
      cardUse = beginCardUse(ship, helmsman.shipStationKey, turnNumber, shipStep, shipMode, false);
      if (!cardUse) {
        addError('No Helm card steps left this turn.');
        return;
      }
    }
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: filled ${stationLabel}`,
      changes: [
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
        ...(cardUse?.spent ? [{ field: 'cardState', from: ship.cardState ?? {}, to: cardUse.next }] : []),
      ],
    }];
    if (chargeHelmsman && helmsman) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: helmsman.id,
        description: `${helmsman.unitName} sends crew to ${stationLabel}`,
        changes: [{ field: 'actionsAvailable', from: helmsman.actionsAvailable, to: helmsman.actionsAvailable - 1 }],
      });
    }
    await execute('SHIP', subSteps, `${shipDisplayName(ship)}: filled ${stationLabel}`, { silent: true });
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError, turnNumber, shipStep, shipMode]);

  const handleEmptyStation = useCallback(async (shipId: string, cardKey: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    const captain = shipCaptainHero(ship, units);
    const helmsman = shipHelmsmanHero(ship, units);
    const captainAuthority = !!captain && !effectiveIsGM && !!myTeam && captain.team === myTeam;
    const isHelmsmanViewer = !!helmsman && !effectiveIsGM && !!myTeam && helmsman.team === myTeam;
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey) && !isHelmsmanViewer) {
      addError('Only the captain, a helmsman, or the DM can empty this station.');
      return;
    }
    // Same local/remote rule as Fill: a living hero on the target card makes the
    // recall free; a remote helmsman pays one action + one Helm step, unless a
    // same-team captain's free authority applies.
    const station = ship.stations?.[cardKey] ?? {};
    const stationHeroIds = Array.from(new Set([
      ...(station.heroIds ?? []),
      ...(station.heroId ? [station.heroId] : []),
    ]));
    const hasLocalHero = stationHeroIds.some(id => {
      const h = units.find(u => u.id === id && !u.isDeleted);
      return !!h && (h.currentUnitHp ?? 1) > 0;
    });
    const chargeHelmsman = isHelmsmanViewer && !captainAuthority && !hasLocalHero;
    if (chargeHelmsman && (helmsman?.actionsAvailable ?? 0) < 1) {
      addError(`${helmsman?.unitName ?? 'The helmsman'} has no action left to recall crew.`);
      return;
    }
    const crewIds = station.crewIds ?? [];
    if (crewIds.length === 0) return;
    const nextStations = { ...ship.stations, [cardKey]: { ...station, crewIds: [] } };
    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const id of crewIds) {
      nextCrewState[id] = { ...(nextCrewState[id] ?? {}), station: null };
    }
    const stationLabel = shipStationLabel(ship, cardKey);
    let cardUse: { next: ShipCardStepState; spent: boolean } | null = null;
    if (chargeHelmsman && helmsman?.shipStationKey) {
      cardUse = beginCardUse(ship, helmsman.shipStationKey, turnNumber, shipStep, shipMode, false);
      if (!cardUse) {
        addError('No Helm card steps left this turn.');
        return;
      }
    }
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: emptied ${stationLabel}`,
      changes: [
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
        ...(cardUse?.spent ? [{ field: 'cardState', from: ship.cardState ?? {}, to: cardUse.next }] : []),
      ],
    }];
    if (chargeHelmsman && helmsman) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: helmsman.id,
        description: `${helmsman.unitName} recalls crew from ${stationLabel}`,
        changes: [{ field: 'actionsAvailable', from: helmsman.actionsAvailable, to: helmsman.actionsAvailable - 1 }],
      });
    }
    await execute('SHIP', subSteps, `${shipDisplayName(ship)}: emptied ${stationLabel}`, { silent: true });
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError, turnNumber, shipStep, shipMode]);

  const handleUpdateManifest = useCallback(async (shipId: string, items: CargoManifestItem[]) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship || !snapshot) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards) {
      addError('Only the captain, a helmsman (when no captain exists), or the DM can edit the cargo manifest.');
      return;
    }
    const manifest = normalizeCargoManifest(items);
    const capacity = computeCargoCapacity(snapshot.build);
    const manifestMass = cargoManifestMass(manifest);
    const build = {
      ...snapshot.build,
      manifest,
      performanceMass: Math.max(1, snapshot.build.totalMass - capacity + manifestMass),
    };
    const nextSnapshot = {
      ...snapshot,
      template: { ...snapshot.template, manifest },
      build,
      stats: computeShipBuild(build),
    };
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: cargo manifest updated`,
      changes: [
        { field: 'snapshot', from: snapshot, to: nextSnapshot },
        { field: 'loadedCargo', from: ship.loadedCargo ?? 0, to: manifestMass },
      ],
    }], `${shipDisplayName(ship)}: cargo manifest updated`);
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError]);

  /** Jettison 1 ton of manifest cargo into the ship's hex. Cargo crew = 3 crew or
   *  2 crew + a hero (three hidden slots like Hull); cost = Cargo step + one hero
   *  action (local Cargo hero, else captain, else helmsman). Wildspace jettisons
   *  have a 10% chance to jam the mechanism until a component repair/dry dock. */
  const handleJettisonCargo = useCallback(async (shipId: string, index: number) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship || !snapshot || !ship.hex) return;
    const shipHex = ship.hex;
    if (controlsLocked || declarationPhase) {
      addError('Cargo cannot be jettisoned right now.');
      return;
    }
    const build = snapshot.build;
    const cargoKey = findCardKeyForComponent(build, 'Cargo');
    if (!cargoKey) { addError('This ship has no Cargo card.'); return; }
    if (shipCardDestroyed(ship, cargoKey)) { addError('The Cargo card is destroyed.'); return; }
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cargoKey)) {
      addError('Only a hero on the Cargo card, the captain, a helmsman, or the DM can jettison.');
      return;
    }
    if (ship.cardState?.[cargoKey]?.jammed) {
      addError('The cargo mechanism is jammed; repair it before jettisoning again.');
      return;
    }
    if (ship.cardState?.[cargoKey]?.jettisonTurn === turnNumber) {
      addError('This Cargo card already jettisoned cargo this turn.');
      return;
    }
    const cargoHeroes = units.filter(u =>
      !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
      && u.shipStationKey === cargoKey && (u.currentUnitHp ?? 1) > 0,
    );
    const cargoCrew = (ship.stations?.[cargoKey]?.crewIds ?? []).filter(id => !ship.crewState?.[id]?.dead);
    if (!(cargoCrew.length >= 3 || (cargoCrew.length >= 2 && cargoHeroes.length >= 1))) {
      addError('Jettison needs 3 crew or 2 crew + a hero on the Cargo card.');
      return;
    }
    const captain = shipCaptainHero(ship, units);
    const helmsman = shipHelmsmanHero(ship, units);
    const localHero = cargoHeroes.find(h =>
      (h.actionsAvailable ?? 0) >= 1 && (effectiveIsGM || h.team === myTeam));
    const captainPayer = captain && (captain.actionsAvailable ?? 0) >= 1
      && (effectiveIsGM || captain.team === myTeam) ? captain : null;
    const helmPayer = helmsman && (helmsman.actionsAvailable ?? 0) >= 1
      && (effectiveIsGM || helmsman.team === myTeam) ? helmsman : null;
    const payer = localHero ?? captainPayer ?? helmPayer;
    if (!payer) {
      addError('No Cargo, captain or helm hero has an action available to jettison.');
      return;
    }
    if (!effectiveIsGM && payer.team !== myTeam) {
      addError(`Only ${payer.unitName}'s player or the DM can spend that hero's action.`);
      return;
    }
    const cardUse = beginShipCardAction(ship, cargoKey, payer, turnNumber, shipStep, shipMode, false);
    if (!cardUse) {
      addError(payer.shipStationKey && payer.shipStationKey !== cargoKey
        ? `No ${shipStationLabel(ship, payer.shipStationKey)} card step, or no Cargo card step, is left for the jettison.`
        : 'No Cargo card step left for the jettison this turn.');
      return;
    }
    const manifest = normalizeCargoManifest(snapshot.template?.manifest);
    const item = manifest[index];
    if (!item || item.quantity <= 0) { addError('That cargo line is no longer aboard.'); return; }
    const ejectQuantity = Math.min(item.quantity, 1 / Math.max(0.0001, cargoUnitMass(item.category)));
    const jettisoned: CargoManifestItem = { ...item, quantity: ejectQuantity };
    const remaining = Math.round((item.quantity - ejectQuantity) * 10) / 10;
    const nextManifest = remaining <= 0
      ? removeCargoLine(manifest, index)
      : updateCargoLine(manifest, index, { ...item, quantity: remaining });
    const manifestMass = cargoManifestMass(nextManifest);
    const capacity = computeCargoCapacity(build);
    const nextBuild = {
      ...build,
      manifest: nextManifest,
      performanceMass: Math.max(1, build.totalMass - capacity + manifestMass),
    };
    const nextSnapshot = {
      ...snapshot,
      template: { ...snapshot.template, manifest: nextManifest },
      build: nextBuild,
      stats: computeShipBuild(nextBuild),
    };

    const zonesAtHex = groundZones.filter(z =>
      z.kind === 'cargo_debris' && z.q === shipHex.q && z.r === shipHex.r);
    let nextGroundZones = groundZones;
    if (jettisoned.category === 'space_mine') {
      const mine: GroundEffect = {
        ...spaceMineZone(shipHex, cargoDebrisElevation(shipHex, shipMode, structures, structureTemplates), [jettisoned], 1),
        ownerShipId: ship.id,
      };
      nextGroundZones = [...groundZones, mine];
    } else {
      const existing = zonesAtHex.filter(z => !z.mine);
      const merged: GroundEffect = {
        key: existing[0]?.key ?? newEffectKey(),
        q: shipHex.q,
        r: shipHex.r,
        name: 'Floating cargo barrel',
        color: '#b45309',
        kind: 'cargo_debris',
        transparentBackground: true,
        layer: 'above',
        elevation: existing[0]?.elevation ?? cargoDebrisElevation(shipHex, shipMode, structures, structureTemplates),
        zIndex: existing[0]?.zIndex ?? 50,
        duration: 0,
        turnsLeft: 0,
        permanent: true,
        cargo: mergeCargoItems([
          ...existing.flatMap(z => z.cargo ?? []),
          jettisoned,
        ]),
        barrelCount: existing.reduce((sum, z) => sum + Math.max(1, Number(z.barrelCount ?? 1)), 0) + 1,
        salvageFraction: 1,
        hazard: { kind: 'collision' },
        ac: existing[0]?.ac ?? 15,
        hp: existing[0]?.hp ?? 10,
        maxHp: existing[0]?.maxHp ?? 10,
      };
      nextGroundZones = [
        ...groundZones.filter(z => !(z.kind === 'cargo_debris' && !z.mine && z.q === shipHex.q && z.r === shipHex.r)),
        merged,
      ];
    }

    const jammed = shipMode === 'wildspace' && Math.random() < 0.1;
    const baseState = cardUse.next;
    const nextCardState = {
      ...baseState,
      [cargoKey]: {
        ...(baseState[cargoKey] ?? {}),
        jettisonTurn: turnNumber,
        ...(jammed ? { jammed: true } : {}),
      },
    };
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: jettisoned cargo`,
      changes: [
        { field: 'snapshot', from: snapshot, to: nextSnapshot },
        { field: 'loadedCargo', from: ship.loadedCargo ?? 0, to: manifestMass },
        { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
      ],
    }, {
      type: 'ZONE',
      unitId: scenarioId,
      description: `${shipDisplayName(ship)}: jettisoned cargo`,
      changes: [{ field: 'ground_effects', from: groundZones, to: nextGroundZones }],
    }];
    if (payer) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: payer.id,
        description: `${payer.unitName} jettisoned cargo`,
        changes: [{ field: 'actionsAvailable', from: payer.actionsAvailable, to: payer.actionsAvailable - 1 }],
      });
    }
    const text = `${shipDisplayName(ship)} jettisoned ${Math.round(ejectQuantity * 10) / 10} ${cargoUnitLabel(item.category)} of ${item.name}${jammed ? ' - the cargo mechanism jammed' : ''}.`;
    await execute('SHIP', subSteps, text, { message: text });
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError, controlsLocked, declarationPhase, turnNumber, shipStep, shipMode, structures, structureTemplates, groundZones, scenarioId]);

  /** Area magic auto-hits a floating cargo/mine object (no attack roll/window). */
  const handleAreaObjectAttack = useCallback(async (caster: Unit, object: GroundEffect, weapon: Weapon) => {
    if (controlsLocked || declarationPhase) return;
    if (!canControlUnit(caster)) return;
    if ((caster.actionsAvailable ?? 0) < 1 && !weapon.freeAction) {
      addError(`${caster.unitName} has no action left to cast at the floating object.`);
      return;
    }
    const objectAc = object.ac ?? 15;
    const objectMaxHp = object.maxHp ?? 10;
    const fromHp = object.hp ?? objectMaxHp;
    const rolled = rollDamageDetailed(weapon.damageDice, Math.random);
    const objectHp = Math.max(0, fromHp - rolled.total);
    const destroyed = objectHp <= 0;
    const subSteps: SubStep[] = [];
    const casterChanges: { field: string; from: unknown; to: unknown }[] = [];
    if (!weapon.freeAction) casterChanges.push({ field: 'actionsAvailable', from: caster.actionsAvailable, to: caster.actionsAvailable - 1 });
    casterChanges.push({ field: 'attacksUsed', from: caster.attacksUsed ?? 0, to: (caster.attacksUsed ?? 0) + 1 });
    subSteps.push({
      type: 'CAST',
      unitId: caster.id,
      description: `${caster.unitName} cast ${weapon.name} at floating ${object.mine ? 'mine' : 'cargo'}`,
      changes: casterChanges,
    });
    let nextGroundZones = destroyed
      ? groundZones.filter(z => z.key !== object.key)
      : groundZones.map(z => z.key === object.key ? { ...z, hp: objectHp } : z);
    let explosionNote = '';
    if (destroyed && object.mine && object.armed) {
      const spec = cargoHazardSpec(object.hazard, 0, 0);
      const exploded = rollDamageDetailed(spec.dice, Math.random);
      const raw = exploded.total;
      const shipInHex = shipRuntime.find(s =>
        !s.isDeleted && s.hex && s.hex.q === object.q && s.hex.r === object.r,
      );
      const dt = shipInHex?.snapshot?.stats?.damageThreshold ?? 15;
      const applied = spec.bypassDt ? raw : damagePastThreshold(raw, dt);
      if (shipInHex && applied > 0) {
        const hpTo = Math.max(0, shipInHex.shipHp - applied);
        subSteps.push({
          type: 'SHIP',
          unitId: shipInHex.id,
          description: `${shipDisplayName(shipInHex)} caught in the space mine blast for ${applied}`,
          changes: [
            { field: 'shipHp', from: shipInHex.shipHp, to: hpTo },
            { field: 'minHpAttained', from: shipInHex.minHpAttained, to: minHpAfterDamage(shipInHex.minHpAttained, hpTo) },
          ],
        });
      }
      explosionNote = `; mine detonated ${spec.dice}: ${exploded.faces.join(',')} = ${raw}${spec.bypassDt || applied === raw ? '' : ` (${applied} after DT ${dt})`}`;
    }
    subSteps.push({
      type: 'ZONE',
      unitId: scenarioId,
      description: `${caster.unitName}: floating ${object.mine ? 'mine' : 'cargo'} hit`,
      changes: [{ field: 'ground_effects', from: groundZones, to: nextGroundZones }],
    });
    const targetAc = objectAc;
    const text = `${caster.unitName} cast ${weapon.name} at floating ${object.mine ? 'mine' : 'cargo'} (AC ${targetAc}) - ${rolled.total} damage${destroyed ? ' (destroyed)' : ` (${objectHp}/${objectMaxHp} HP)`}${explosionNote}`;
    const verbose = `${text}; ${weapon.damageDice}: ${rolled.faces.join(',')} = ${rolled.total}`;
    await execute('CAST', subSteps, text, { message: text, verboseMessage: verbose });
  }, [controlsLocked, declarationPhase, canControlUnit, execute, addError, groundZones, shipRuntime, scenarioId]);

  const handleSetCrewTeam = useCallback(async (shipId: string, team: string | null) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards) {
      addError('Only the captain, a helmsman (when no captain exists), or the DM can set the crew team.');
      return;
    }
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} crew assigned to ${team ?? 'no team'}`,
      changes: [{ field: 'crewTeam', from: ship.crewTeam ?? null, to: team }],
    }], `${shipDisplayName(ship)} crew assigned to ${team ?? 'no team'}`);
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError]);

  const logNegativeActions = useCallback(async (label: string, payers: Unit[]) => {
    if (payers.length === 0) return;
    const subSteps: SubStep[] = payers.map(hero => ({
      type: 'OTHER_ACTION',
      unitId: hero.id,
      description: `${hero.unitName} spent an extra action`,
      changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
    }));
    await execute('OTHER_ACTION', subSteps, `${label}: extra action`);
  }, [execute]);

  const handleSailSpeed = useCallback(async (shipId: string, cardKey: string, delta: 1 | -1, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a player with a hero on the sail card, the captain, a helmsman (when no captain exists), or the DM can trim the sails.');
      return;
    }
    if (shipMode === 'atmosphere'
      && shipIsGrounded(ship.elevation, structureSurfaceAt(ship.hex!, structures ?? {}, structureTemplates))) {
      addError('Sails cannot be used while the ship is on the ground.');
      return;
    }
    if (turnNumber > 0 && ship.sailMaxStep === turnNumber) {
      addMessage('Sail maxing already succeeded this turn.');
      return;
    }
    const payers = shipCardFunctionHeroes(ship, units, cardKey);
    if (payers.length === 0 && !effectiveIsGM) {
      addError('No hero on the card, captain, or helmsman to spend an action.');
      return;
    }
    const actor = bestShipActorBonus(ship, cardKey, 'con', units);
    if (!actor) { addError('No crew or hero is manning the sail.'); return; }
    const homePayer = payers[0] ?? null;
    const homeBlock = homeStepBlocked(ship, homePayer, cardKey, turnNumber, shipStep, shipMode);
    if (homeBlock) { addError(homeBlock); return; }
    const cardUse = beginShipCardAction(ship, cardKey, homePayer, turnNumber, shipStep, shipMode, approvedNegative);
    if (!cardUse) { addError('No card steps left on that card this turn.'); return; }
    const commandBonus = cardCommandBonus(ship.cardState, cardKey, turnNumber);
    const commandNote = commandBonus != null
      ? ` (command ${commandBonus > 0 ? '+' : ''}${commandBonus})`
      : '';
    const statsForSpeed = effectiveShipStats(ship, units);
    const baseSpeed = shipMode === 'atmosphere'
      ? (statsForSpeed?.atmosphericSpeed ?? 0)
      : (ship.declaredSpeed || ship.lastSpeed || 0);
    const speed = baseSpeed + Math.trunc(ship.speedBonus ?? 0);
    const dc = speed + 10;
    const roll = 1 + Math.floor(Math.random() * 20);
    const total = roll + actor.bonus + (commandBonus ?? 0);
    const success = total >= dc;
    const subSteps: SubStep[] = [];
    const changes: { field: string; from: unknown; to: unknown }[] = [];
    const nextSpeedBonus = success ? Math.trunc(ship.speedBonus ?? 0) + delta : ship.speedBonus ?? 0;
    // Wildspace also shifts this step's budget (the movement the +1 buys now);
    // atmosphere reads the bonus through the FP pool max instead.
    const stepBudget = success && shipMode === 'wildspace'
      ? adjustStepBudget(ship.stepBudget, shipStep, delta)
      : null;
    const stepValue = stepBudget ? stepBudget[Math.max(0, Math.min(4, shipStep - 1))] : 0;
    const warning = success && stepValue > 13 ? ` Warning: step speed ${stepValue} exceeds 13.` : '';
    if (success) {
      changes.push({ field: 'speedBonus', from: ship.speedBonus ?? 0, to: nextSpeedBonus });
      if (stepBudget) changes.push({ field: 'stepBudget', from: ship.stepBudget, to: stepBudget });
      changes.push({ field: 'sailMaxStep', from: ship.sailMaxStep ?? 0, to: turnNumber });
    }
    const nextCardState = commandBonus != null
      ? clearCardCommandBonus(cardUse.next, cardKey, turnNumber)
      : cardUse.next;
    if (cardUse.spent || commandBonus != null) {
      changes.push({ field: 'cardState', from: ship.cardState ?? {}, to: nextCardState });
    }
    if (changes.length > 0) {
      subSteps.push({
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)}: Sail maxing ${success ? (delta > 0 ? '+1 speed' : '-1 speed') : 'failed'}`,
        changes,
      });
    }
    if (!approvedNegative) {
      for (const hero of payers) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action on the sails`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }
    const summary = success
      ? `${shipDisplayName(ship)}: Sail maxing ${delta > 0 ? '+1 speed' : '-1 speed'} - ${actor.name} ${total} vs DC ${dc}, speed now ${baseSpeed + nextSpeedBonus}.${warning}`
      : `${shipDisplayName(ship)}: Sail maxing failed - ${actor.name} ${total} vs DC ${dc} (1 card step spent).`;
    const verbose = `${shipDisplayName(ship)}: Sail maxing ${delta > 0 ? '+1 speed' : '-1 speed'} - ${actor.name}: ${formatShipCheckDetail([roll], actor.bonus + (commandBonus ?? 0), dc)}${commandNote} = ${total} ${success ? '(success)' : '(failed)'}`;
    await execute('SHIP', subSteps, `${shipDisplayName(ship)} sail check`, { message: summary, verboseMessage: verbose });
    if (approvedNegative) await logNegativeActions(`${shipDisplayName(ship)} sail check`, payers);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipStep, turnNumber, shipMode, execute, addError, addMessage, logNegativeActions, structures, structureTemplates]);

  const handleRudderTrim = useCallback(async (shipId: string, cardKey: string, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a player with a hero on the rudder card, the captain, a helmsman (when no captain exists), or the DM can trim the rudder.');
      return;
    }
    if (shipMode === 'atmosphere'
      && shipIsGrounded(ship.elevation, structureSurfaceAt(ship.hex!, structures ?? {}, structureTemplates))) {
      addError('Rudder trim cannot be used while the ship is on the ground.');
      return;
    }
    if (turnNumber > 0 && ship.sailTrimStep === turnNumber) {
      addMessage('Sail trimming already succeeded this turn.');
      return;
    }
    const payers = shipCardFunctionHeroes(ship, units, cardKey);
    if (payers.length === 0 && !effectiveIsGM) {
      addError('No hero on the card, captain, or helmsman to spend an action.');
      return;
    }
    const actor = bestShipActorBonus(ship, cardKey, 'int', units);
    if (!actor) { addError('No crew or hero is manning the rudder.'); return; }
    const homePayer = payers[0] ?? null;
    const homeBlock = homeStepBlocked(ship, homePayer, cardKey, turnNumber, shipStep, shipMode);
    if (homeBlock) { addError(homeBlock); return; }
    const cardUse = beginShipCardAction(ship, cardKey, homePayer, turnNumber, shipStep, shipMode, approvedNegative);
    if (!cardUse) { addError('No card steps left on that card this turn.'); return; }
    const commandBonus = cardCommandBonus(ship.cardState, cardKey, turnNumber);
    const commandNote = commandBonus != null
      ? ` (command ${commandBonus > 0 ? '+' : ''}${commandBonus})`
      : '';
    const stats = effectiveShipStats(ship, units);
    if (!stats) { addError('This ship has no stats.'); return; }
    const speed = shipMode === 'wildspace'
      ? (ship.declaredSpeed || ship.lastSpeed || 0) + Math.trunc(ship.speedBonus ?? 0)
      : (stats.atmosphericSpeed ?? 0);
    const mc = shipTurnDistance(stats, speed, shipMode, ship.mcReduction ?? 0);
    const dc = 20 - mc;
    const roll = 1 + Math.floor(Math.random() * 20);
    const total = roll + actor.bonus + (commandBonus ?? 0);
    const success = total >= dc;
    const subSteps: SubStep[] = [];
    const changes: { field: string; from: unknown; to: unknown }[] = [];
    if (success) {
      changes.push({ field: 'mcReduction', from: ship.mcReduction ?? 0, to: (ship.mcReduction ?? 0) + 1 });
      changes.push({ field: 'sailTrimStep', from: ship.sailTrimStep ?? 0, to: turnNumber });
    }
    const nextCardState = commandBonus != null
      ? clearCardCommandBonus(cardUse.next, cardKey, turnNumber)
      : cardUse.next;
    if (cardUse.spent || commandBonus != null) {
      changes.push({ field: 'cardState', from: ship.cardState ?? {}, to: nextCardState });
    }
    if (changes.length > 0) {
      subSteps.push({
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)}: Sail trimming ${success ? 'succeeded (MC -1)' : 'trim check failed'}`,
        changes,
      });
    }
    if (!approvedNegative) {
      for (const hero of payers) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action on the rudder`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }
    const summary = success
      ? `${shipDisplayName(ship)}: Sail trimming - ${actor.name} ${total} vs DC ${dc}, MC reduced by 1 this turn.`
      : `${shipDisplayName(ship)}: Sail trimming failed - ${actor.name} ${total} vs DC ${dc} (1 card step spent).`;
    const verbose = `${shipDisplayName(ship)}: Sail trimming - ${actor.name}: ${formatShipCheckDetail([roll], actor.bonus + (commandBonus ?? 0), dc)}${commandNote} = ${total} ${success
      ? '(success - MC reduced by 1 this turn)'
      : '(trim check failed)'}`;
    await execute('SHIP', subSteps, `${shipDisplayName(ship)} sail trim check`, { message: summary, verboseMessage: verbose });
    if (approvedNegative) await logNegativeActions(`${shipDisplayName(ship)} sail trim check`, payers);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipStep, turnNumber, shipMode, execute, addError, addMessage, logNegativeActions, structures, structureTemplates]);

  /**
   * Helmsman Spelljamming (once per turn): spend spell slots for a +/- speed
   * change. Wildspace: own alliance step (speed can also be bought in the step 0
   * declaration); atmosphere: own turn. Hero Helm: 1 helmsman action + 1 Helm
   * card step. NPC Helm: also 1 captain action + 1 Bridge card step. Declaration
   * use marks spelljamTurn and records slots on the active Helm.
   */
  const handleSpelljam = useCallback(async (shipId: string, cardKey: string, extraHexes: number) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    if (declarationPhase || (shipMode === 'wildspace' && shipStep === 0)) {
      addError('Spelljamming in step 0 is handled by the speed declaration; the Helm Spelljamming action starts in step 1.');
      return;
    }
    if (turnNumber > 0 && ship.spelljamTurn === turnNumber) {
      addError('Spelljamming was already used this turn (declaration or Helm).');
      return;
    }
    const build = ship.snapshot?.build;
    const hitCard = build ? shipHitCards(build).find(card => card.key === cardKey) : null;
    if (hitCard && Number(ship.boxState?.[cardKey] ?? 0) >= hitCard.tons) {
      addError('That Helm is destroyed.');
      return;
    }
    if (shipCardRepairLocked(ship, cardKey, turnNumber)) {
      addError('That Helm is repairing - usable next turn.');
      return;
    }
    const helmHero = shipHeroesOnCard(ship, units, cardKey)[0] ?? null;
    const npcHelm = !helmHero && shipCardCrewCount(ship, units, cardKey) > 0;
    let captain: Unit | null = null;
    let payer: Unit | null = helmHero;
    if (!payer && npcHelm) {
      captain = shipCaptainHero(ship, units);
      if (!captain) {
        addError('NPC Helm crew need a captain on the Bridge to order Spelljamming.');
        return;
      }
      payer = captain;
    }
    if (!payer) {
      addError('No helmsman on that Helm.');
      return;
    }
    if (!effectiveIsGM && (!myTeam || payer.team !== myTeam)) {
      addError(`Only ${payer.unitName}'s player or the DM can use Spelljamming.`);
      return;
    }
    const actorTeam = helmHero ? helmHero.team : (captain?.team ?? shipOperatingTeam(ship, units, alliances));
    if (!canActOnShipCard(actorTeam, alliances, currentTurnAlliance)) {
      addError('Spelljamming can only be used during this ship\'s own alliance step/turn.');
      return;
    }
    if ((payer.actionsAvailable ?? 0) < 1) {
      addError(`${payer.unitName} has no actions left to use Spelljamming.`);
      return;
    }
    const homeBlock = homeStepBlocked(ship, payer, cardKey, turnNumber, shipStep, shipMode);
    if (homeBlock) { addError(homeBlock); return; }
    const cardUse = beginShipCardAction(ship, cardKey, payer, turnNumber, shipStep, shipMode, false);
    if (!cardUse) {
      addError(npcHelm ? 'No Helm or Bridge card step left for Spelljamming.' : 'No Helm card step left for Spelljamming.');
      return;
    }
    const amount = Math.trunc(extraHexes);
    if (amount === 0) return;
    const stats = effectiveShipStats(ship, units);
    const slots = spellSlotCostForHexes(amount, stats?.totalMass ?? 0);
    const nextCardState = addHelmSpellSlots(cardUse.next, cardKey, turnNumber, slots);
    const totalHelmSlots = helmSpellSlotsUsed(nextCardState, cardKey);
    const change = `${amount > 0 ? '+' : ''}${amount}`;
    const actor = helmHero
      ? `${helmHero.unitName} on the Helm`
      : `${captain!.unitName} orders the NPC Helm crew`;
    const text = `${shipDisplayName(ship)}: Spelljamming ${change} speed - ${actor} spends ${slots} spell slot${slots === 1 ? '' : 's'} (Helm total ${totalHelmSlots}).`;
    const changes: { field: string; from: unknown; to: unknown }[] = [
      { field: 'speedBonus', from: ship.speedBonus ?? 0, to: Math.trunc(ship.speedBonus ?? 0) + amount },
      { field: 'spelljamTurn', from: ship.spelljamTurn ?? 0, to: turnNumber },
      { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
      ...(shipMode === 'wildspace'
        ? [{ field: 'stepBudget', from: ship.stepBudget, to: adjustStepBudget(ship.stepBudget, shipStep, amount) }]
        : []),
    ];
    await execute('SHIP', [
      {
        type: 'SHIP',
        unitId: ship.id,
        description: `${shipDisplayName(ship)}: Spelljamming ${change} speed`,
        changes,
      },
      {
        type: 'OTHER_ACTION',
        unitId: payer.id,
        description: `${payer.unitName} spent an action on Spelljamming`,
        changes: [{ field: 'actionsAvailable', from: payer.actionsAvailable, to: payer.actionsAvailable - 1 }],
      },
    ], text, { message: text });
  }, [shipRuntime, shipMode, shipStep, turnNumber, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance, declarationPhase, execute, addError]);

  const handleRepair = useCallback(async (shipId: string, cardKey: string, targetCardKey?: string | null, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship) return;
    if (!snapshot) { addError('No cargo manifest on this ship.'); return; }
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a player with a hero on the hull card, the captain, a helmsman (when no captain exists), or the DM can repair.');
      return;
    }
    const station = ship.stations?.[cardKey];
    const heroIds = new Set([
      ...(station?.heroIds ?? []),
      ...(station?.heroId ? [station.heroId] : []),
    ]);
    const livingCrew = (station?.crewIds ?? []).filter(id => !ship.crewState?.[id]?.dead).length;
    const livingHeroIds = Array.from(heroIds).filter(id => {
      const hero = units.find(u => u.id === id && !u.isDeleted);
      return !!hero && (hero.currentUnitHp ?? 1) > 0;
    });
    if (livingCrew + livingHeroIds.length < SHIP_HULL_REPAIR_CAPACITY) {
      addError(`Repair needs ${SHIP_HULL_REPAIR_CAPACITY} heroes or crew on the hull card.`);
      return;
    }
    const manifest = normalizeCargoManifest(snapshot.template?.manifest);
    if (cargoQuantity(manifest, 'ship_repair_kit') < 1) {
      addError('No ship repair kit in cargo.');
      return;
    }
    const actor = bestShipActorBonus(ship, cardKey, 'str', units);
    if (!actor) { addError('No crew or hero is manning the hull.'); return; }
    const payers = shipCardFunctionHeroes(ship, units, cardKey);
    const homePayer = payers[0] ?? null;
    const homeBlock = homeStepBlocked(ship, homePayer, cardKey, turnNumber, shipStep, shipMode);
    if (homeBlock) { addError(homeBlock); return; }
    const cardUse = beginShipCardAction(ship, cardKey, homePayer, turnNumber, shipStep, shipMode, approvedNegative);
    if (!cardUse) { addError('No card steps left on that card this turn.'); return; }
    const build = snapshot.build;
    if (shipHullDestroyed(ship.snapshot, ship.boxState)) {
      addError('The hull is destroyed; only a dry dock can restore it.');
      return;
    }
    const boxState = { ...(ship.boxState ?? {}) };
    const componentUsedThisTurn = turnNumber > 0 && ship.componentRepairTurn === turnNumber;
    const jammedRepairKeys = Object.entries(ship.cardState ?? {})
      .filter(([, entry]) => !!entry.jammed)
      .map(([key]) => key);
    const damaged = componentUsedThisTurn ? [] : [
      ...shipRepairableComponentCards(build, boxState),
      ...jammedRepairKeys
        .map(key => shipHitCards(build).find(card => card.key === key))
        .filter((card): card is NonNullable<typeof card> => !!card),
    ].filter((card, index, all) => all.findIndex(other => other.key === card.key) === index);
    const hullKey = shipHullCardKey(build);
    const explicitHpOnly = targetCardKey === hullKey;
    const damageTarget = explicitHpOnly ? null : (targetCardKey ?? null);
    if (damageTarget) {
      if (componentUsedThisTurn) {
        addError('A component was already repaired this turn; no more components can be repaired until the next turn.');
        return;
      }
      if (!damaged.some(card => card.key === damageTarget)) {
        addError('That card has no damaged ton or jammed mechanism to repair.');
        return;
      }
    } else if (!explicitHpOnly && targetCardKey == null && damaged.length > 0) {
      addError('Choose a damaged card to restore one ton or clear a jam, or click the Hull card to repair HP only.');
      return;
    }
    const jamTarget = !!damageTarget && !!ship.cardState?.[damageTarget]?.jammed;
    const commandBonus = damageTarget
      ? cardCommandBonus(ship.cardState, cardKey, turnNumber)
      : undefined;
    const commandNote = commandBonus != null
      ? ` (command ${commandBonus > 0 ? '+' : ''}${commandBonus})`
      : '';
    const componentRoll = damageTarget ? 1 + Math.floor(Math.random() * 20) : null;
    const componentTotal = componentRoll != null
      ? componentRoll + actor.bonus + (commandBonus ?? 0)
      : null;
    const componentSuccess = componentRoll == null || (componentTotal ?? 0) >= 15;
    const jamCleared = !!damageTarget && jamTarget && componentSuccess;
    const targetCard = damageTarget ? shipHitCards(build).find(card => card.key === damageTarget) : null;
    const targetWasDestroyed = !!damageTarget && !!targetCard && targetCard.tons > 0
      && Number(boxState[damageTarget] ?? 0) >= targetCard.tons;
    const canRestoreBox = !!damageTarget && !!targetCard && targetCard.tons > 0;
    const nextBox = canRestoreBox && componentSuccess && !jamTarget
      ? restoreCardBox(boxState, damageTarget!, targetCard!.tons)
      : boxState;
    const boxRestored = canRestoreBox && componentSuccess && !jamTarget;
    const restoredIntact = boxRestored && !!damageTarget && !!targetCard
      && Number(nextBox[damageTarget] ?? 0) < targetCard.tons;
    const repairedFromDestroyed = boxRestored && targetWasDestroyed && restoredIntact;

    // First HP-healing repair of the turn adds the repair skill; later repairs
    // that turn only roll 1d8. HP never exceeds the 80% cap.
    const bonusUsedThisTurn = turnNumber > 0 && ship.repairBonusTurn === turnNumber;
    const hpRoll = rollDamageDetailed('1d8', Math.random);
    const repairOutcome = resolveHullRepair({
      currentHp: ship.shipHp || 0,
      maxHp: ship.shipHpMax || 0,
      rollTotal: hpRoll.total,
      skillBonus: actor.bonus,
      bonusUsedThisTurn,
    });
    const newHp = repairOutcome.newHp;
    const hpGain = repairOutcome.gained;
    // A component attempt always resolves (and consumes the kit) even when HP is
    // at the cap; a pure HP repair with nothing to heal is a no-op.
    if (!damageTarget && hpGain <= 0) { addError('Nothing to repair.'); return; }

    const nextManifest = consumeCargoQuantity(manifest, 'ship_repair_kit', 1);
    const manifestMass = cargoManifestMass(nextManifest);
    const nextBuild = {
      ...build,
      manifest: nextManifest,
      performanceMass: Math.max(1, build.totalMass - computeCargoCapacity(build) + manifestMass),
    };
    const nextSnapshot = {
      ...snapshot,
      template: { ...snapshot.template, manifest: nextManifest },
      build: nextBuild,
      stats: computeShipBuild(nextBuild),
    };
    const restoredName = damageTarget
      ? (jamTarget ? 'cargo mechanism' : shipHitCards(build).find(card => card.key === damageTarget)?.name ?? 'equipment')
      : null;
    const detail = [
      hpGain > 0
        ? `+${hpGain} HP (1d8${repairOutcome.bonusApplied ? ' + repair skill, first repair this turn' : ''})`
        : null,
      jamCleared ? 'cleared the cargo mechanism jam (no further component repairs this turn)' : null,
      boxRestored
        ? `restored 1 ton of ${restoredName} (no further component repairs this turn${repairedFromDestroyed ? '; repairing - usable next turn' : ''})`
        : null,
      damageTarget && !componentSuccess ? 'component repair check failed (DC 15)' : null,
    ].filter(Boolean).join(' and ');
    const summary = `${shipDisplayName(ship)}: Repair - ${detail} (-1 repair kit)`;
    const hpDice = hpRoll.faces.length > 0
      ? `{1d8: ${hpRoll.faces.join(',')}}${repairOutcome.bonusApplied ? ` ${signedBonus(actor.bonus)}` : ''}`
      : signedBonus(actor.bonus);
    const verboseParts = [
      `${shipDisplayName(ship)} repaired +${hpGain} HP ${hpDice}${repairOutcome.bonusApplied ? ' (first repair this turn)' : ''}`,
    ];
    if (damageTarget && componentRoll != null) {
      verboseParts.push(
        `component repair check ${formatShipCheckDetail([componentRoll], actor.bonus + (commandBonus ?? 0), 15)}${commandNote} ${componentSuccess
          ? (jamTarget
            ? 'cleared the cargo mechanism jam (no further component repairs this turn)'
            : `restored 1 ton of ${restoredName} (no further component repairs this turn${repairedFromDestroyed ? '; repairing - usable next turn' : ''})`)
          : 'component repair check failed'}`,
      );
    }
    const verbose = `${verboseParts.join(' and ')} (-1 repair kit)`;
    let nextCardState = commandBonus != null
      ? clearCardCommandBonus(cardUse.next, cardKey, turnNumber)
      : cardUse.next;
    if (jamCleared && damageTarget) {
      nextCardState = {
        ...nextCardState,
        [damageTarget]: { ...(nextCardState[damageTarget] ?? {}), jammed: false },
      };
    }
    if (repairedFromDestroyed && damageTarget) {
      nextCardState = setCardRepairLock(nextCardState, damageTarget, turnNumber);
    }
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: summary,
      changes: [
        { field: 'shipHp', from: ship.shipHp, to: newHp },
        { field: 'boxState', from: ship.boxState ?? {}, to: nextBox },
        { field: 'snapshot', from: snapshot, to: nextSnapshot },
        { field: 'loadedCargo', from: ship.loadedCargo ?? 0, to: manifestMass },
        ...(repairOutcome.bonusApplied
          ? [{ field: 'repairBonusTurn', from: ship.repairBonusTurn, to: turnNumber }]
          : []),
        ...(damageTarget && componentSuccess
          ? [{ field: 'componentRepairTurn', from: ship.componentRepairTurn, to: turnNumber }]
          : []),
        ...(cardUse.spent || commandBonus != null || jamCleared || repairedFromDestroyed
          ? [{ field: 'cardState', from: ship.cardState ?? {}, to: nextCardState }]
          : []),
      ],
    }];
    // No hero on the hull card: the captain (or helmsman when no captain
    // exists) pays the action instead.
    if (!approvedNegative) {
      for (const hero of payers) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action repairing ${shipDisplayName(ship)}`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }
    await execute('SHIP', subSteps, summary, { verboseMessage: verbose });
    if (approvedNegative) await logNegativeActions(summary, payers);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipStep, turnNumber, shipMode, execute, addError, logNegativeActions]);

  /** DM runtime card admin edit: spec overrides + box/reload/arc state (undoable SHIP). */
  const handleEditShipCard = useCallback(async (shipId: string, cardKey: string, edit: ShipCardEdit) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship || !ship.snapshot) return;
    if (!effectiveIsGM) { addError('Only the DM can edit ship cards.'); return; }
    const result = applyShipCardEdit(ship, cardKey, edit);
    if (!result) return;
    const text = `${shipDisplayName(ship)}: DM edit card "${result.cardName}"`;
    const changes: { field: string; from: unknown; to: unknown }[] = [
      { field: 'snapshot', from: ship.snapshot, to: result.snapshot },
      { field: 'boxState', from: ship.boxState ?? {}, to: result.boxState },
      { field: 'cardState', from: ship.cardState ?? {}, to: result.cardState },
      { field: 'reload', from: ship.reload ?? {}, to: result.reload },
    ];
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes,
    }], text, { message: text });
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  /**
   * Intelligence captaincy: the captain (a hero on a fully crewed Bridge) awards
   * a pending `Int + PB - 5` bonus to one card. It costs one Bridge card step
   * (5 per turn in atmosphere, one per step in wildspace) and one captain action.
   * The captain needs a positive Int bonus; the bonus applies to that card's next
   * d20 card roll.
   */
  const handleAwardCommandBonus = useCallback(async (shipId: string, targetCardKey: string, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship || !snapshot) return;
    const captain = shipCaptainHero(ship, units);
    if (!captain || !captain.shipStationKey) {
      addError('Only a captain on a fully crewed Command bridge can award a command bonus.');
      return;
    }
    if (!effectiveIsGM && (!myTeam || captain.team !== myTeam)) {
      addError('Only the captain\'s player or the DM can award a command bonus.');
      return;
    }
    if (targetCardKey === captain.shipStationKey) {
      addError('The captain cannot award a bonus to the bridge card itself.');
      return;
    }
    if (cardCommandBonus(ship.cardState, targetCardKey, turnNumber) !== undefined) {
      addError('That card already has a pending command bonus.');
      return;
    }
    const bonus = captaincyBonus(captain);
    if (bonus <= 0) {
      addError(`${captain.unitName} needs a positive Int bonus (Int + PB - 5) to award a command bonus.`);
      return;
    }
    if (!approvedNegative && (captain.actionsAvailable ?? 0) < 1) {
      addError('The captain has no action available to award a command bonus.');
      return;
    }
    const cardUse = beginCardUse(ship, captain.shipStationKey, turnNumber, shipStep, shipMode, false);
    if (!cardUse) { addError('No Bridge card steps left this turn.'); return; }
    const nextCardState = setCardCommandBonus(
      cardUse.next,
      targetCardKey,
      turnNumber,
      shipStep,
      bonus,
    );
    const targetLabel = shipStationLabel(ship, targetCardKey);
    const text = `${shipDisplayName(ship)}: command bonus ${bonus > 0 ? '+' : ''}${bonus} awarded to ${targetLabel}`;
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes: [{ field: 'cardState', from: ship.cardState ?? {}, to: nextCardState }],
    }];
    if (!approvedNegative) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: captain.id,
        description: `${captain.unitName} spent an action awarding a command bonus`,
        changes: [{ field: 'actionsAvailable', from: captain.actionsAvailable, to: captain.actionsAvailable - 1 }],
      });
    }
    await execute('SHIP', subSteps, text, { message: text });
    if (approvedNegative) await logNegativeActions(text, [captain]);
  }, [shipRuntime, units, effectiveIsGM, myTeam, turnNumber, shipStep, shipMode, execute, addError, logNegativeActions]);

  const applyCrewAdjust = useCallback(async (
    shipId: string,
    args: { ids: string[]; draft: CrewDraft; count: number },
  ) => {
    if (!effectiveIsGM) { addError('Only the DM can edit the crew roster.'); return; }
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship || !snapshot) return;
    const templateCrews = [...(snapshot.template.crews ?? [])];
    const group = new Set(args.ids);
    const kept = templateCrews.filter(c => group.has(c.id));
    const others = templateCrews.filter(c => !group.has(c.id));
    const targetCount = Math.max(0, Math.floor(args.count));
    const makeCrew = (base?: { id?: string; name?: string | null }) => ({
      id: base?.id ?? crypto.randomUUID(),
      name: (args.draft.name.trim() || base?.name || `Crew Level ${args.draft.level}`),
      level: args.draft.level,
      hp: args.draft.hp,
      str: args.draft.str,
      dex: args.draft.dex,
      con: args.draft.con,
      int: args.draft.int,
      wis: args.draft.wis,
      cha: args.draft.cha,
      cost: args.draft.cost,
    });
    const updated = kept.slice(0, targetCount).map(c => makeCrew(c));
    const added = Array.from({ length: Math.max(0, targetCount - kept.length) }, () => makeCrew());
    const removedIds = kept.slice(targetCount).map(c => c.id);
    const nextCrews = [...others, ...updated, ...added];
    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const c of [...updated, ...added]) nextCrewState[c.id] = { ...(nextCrewState[c.id] ?? {}), hp: c.hp };
    for (const id of removedIds) delete nextCrewState[id];
    const nextStations: Record<string, any> = { ...(ship.stations ?? {}) };
    for (const [key, entry] of Object.entries(nextStations)) {
      const crewIds = (entry?.crewIds ?? []).filter((id: string) => !removedIds.includes(id));
      nextStations[key] = { ...entry, crewIds };
    }
    const build = { ...snapshot.build, crews: nextCrews };
    const nextSnapshot = {
      ...snapshot,
      template: { ...snapshot.template, crews: nextCrews },
      build,
      stats: computeShipBuild(build),
    };
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} crew roster adjusted`,
      changes: [
        { field: 'snapshot', from: snapshot, to: nextSnapshot },
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
      ],
    }], `${shipDisplayName(ship)} crew roster adjusted`, { localOnly: true });
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  const handleReviveCrew = useCallback(async (shipId: string, crewIds: string[], hp: number) => {
    if (!effectiveIsGM) { addError('Only the DM can revive crew.'); return; }
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const crewId of crewIds) {
      const crew = ship.snapshot?.template?.crews?.find(c => c.id === crewId);
      const nextHp = Math.max(1, Math.min(crew?.hp ?? 1, Math.floor(hp)));
      nextCrewState[crewId] = { ...(nextCrewState[crewId] ?? {}), dead: false, hp: nextHp };
    }
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `Crew revived`,
      changes: [{ field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState }],
    }], `Crew revived on ${shipDisplayName(ship)}`, { localOnly: true });
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  const handleDiscardCrew = useCallback(async (shipId: string, crewIds: string[]) => {
    if (!effectiveIsGM) { addError('Only the DM can discard crew.'); return; }
    const ship = shipRuntime.find(s => s.id === shipId);
    const snapshot = ship?.snapshot;
    if (!ship || !snapshot) return;
    const discarding = new Set(crewIds);
    const nextCrews = (snapshot.template.crews ?? []).filter(c => !discarding.has(c.id));
    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const crewId of Array.from(discarding)) delete nextCrewState[crewId];
    const nextStations: Record<string, any> = { ...(ship.stations ?? {}) };
    for (const [key, entry] of Object.entries(nextStations)) {
      nextStations[key] = {
        ...entry,
        crewIds: (entry?.crewIds ?? []).filter((id: string) => !discarding.has(id)),
      };
    }
    const build = { ...snapshot.build, crews: nextCrews };
    const nextSnapshot = {
      ...snapshot,
      template: { ...snapshot.template, crews: nextCrews },
      build,
      stats: computeShipBuild(build),
    };
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `Crew discarded`,
      changes: [
        { field: 'snapshot', from: snapshot, to: nextSnapshot },
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
      ],
    }], `Crew discarded from ${shipDisplayName(ship)}`, { localOnly: true });
  }, [shipRuntime, effectiveIsGM, execute, addError]);

  const handleAutoAssignCrew = useCallback(async (shipId: string, enabledKeys: string[]) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards) {
      addError('Only the captain, a helmsman (when no captain exists), or the DM can manage crew.');
      return;
    }
    const nextCrewState = { ...(ship.crewState ?? {}) };
    const nextStations: Record<string, any> = {};
    for (const [key, entry] of Object.entries(ship.stations ?? {})) {
      nextStations[key] = { ...entry, crewIds: [...(entry.crewIds ?? [])] };
    }
    const assigned = new Set<string>();
    for (const entry of Object.values(nextStations)) {
      for (const id of entry.crewIds ?? []) assigned.add(id);
    }
    for (const [id, state] of Object.entries(nextCrewState)) {
      if (state.station) assigned.add(id);
    }
    const templateCrews = ship.snapshot?.template?.crews ?? [];
    const templateById = new Map(templateCrews.map(c => [c.id, c]));
    const reserve = templateCrews
      .filter(c => !nextCrewState[c.id]?.dead && !assigned.has(c.id));
    const enabled = new Set(enabledKeys);
    const cards = shipStationCards(build, { boxState: ship.boxState })
      .filter(card => !shipCardDestroyed(ship, card.key));

    const takeBest = (stats: ShipCheckStat[]): string | null => {
      let bestIdx = -1;
      let bestBonus = -Infinity;
      for (let i = 0; i < reserve.length; i += 1) {
        const bonus = bestCheckBonus(reserve[i], stats, true);
        if (bonus > bestBonus) { bestBonus = bonus; bestIdx = i; }
      }
      if (bestIdx < 0) return null;
      return reserve.splice(bestIdx, 1)[0].id;
    };
    const presentOn = (key: string): number => {
      const entry = nextStations[key];
      const heroes = new Set([...(entry?.heroIds ?? []), ...(entry?.heroId ? [entry.heroId] : [])]);
      return (entry?.crewIds?.length ?? 0) + heroes.size;
    };
    const fillCard = (card: { key: string; crewRequired: number }, stats: ShipCheckStat[], maxSlots = Infinity): number => {
      const empty = Math.max(0, card.crewRequired - presentOn(card.key));
      const take = Math.min(empty, maxSlots, reserve.length);
      if (take <= 0) return 0;
      const entry = nextStations[card.key] ?? {};
      const crewIds = [...(entry.crewIds ?? [])];
      for (let i = 0; i < take; i += 1) {
        const id = takeBest(stats);
        if (!id) break;
        crewIds.push(id);
        nextCrewState[id] = { ...(nextCrewState[id] ?? { hp: templateById.get(id)?.hp ?? 1 }), station: card.key };
      }
      nextStations[card.key] = { ...entry, crewIds };
      return take;
    };
    const fillKinds = (kind: string, stats: ShipCheckStat[]) => {
      for (const card of cards) {
        if (card.kind === kind && enabled.has(card.key)) fillCard(card, stats);
      }
    };

    fillKinds('helm', ['wis', 'int']);
    fillKinds('bridge', ['int']);

    // Sail + rudder share one crew pool: one crew mans 4 sails or 2 rudders.
    // Fill up to the combined requirement, preferring an empty side, then rudder.
    const sailCards = cards.filter(card =>
      card.kind === 'sail' && enabled.has(card.key) && card.crewRequired > 0);
    const rudderCards = cards.filter(card =>
      card.kind === 'rudder' && enabled.has(card.key) && card.crewRequired > 0);
    const surviving = survivingSailRudder(build, ship.boxState, ship.cardState);
    const sailNeed = surviving.sails > 0 ? Math.max(1, Math.ceil(surviving.sails / 4)) : 0;
    const rudderNeed = surviving.rudders > 0 ? Math.max(1, Math.ceil(surviving.rudders / 2)) : 0;
    const combinedNeed = (surviving.sails > 0 || surviving.rudders > 0)
      ? Math.max(1, Math.ceil((surviving.sails + surviving.rudders * 2) / 4))
      : 0;
    let presentSail = sailCards.reduce((sum, card) => sum + presentOn(card.key), 0);
    let presentRudder = rudderCards.reduce((sum, card) => sum + presentOn(card.key), 0);
    let remaining = Math.max(0, combinedNeed - presentSail - presentRudder);

    const addOne = (card: { key: string; kind: string }): boolean => {
      if (presentOn(card.key) >= (cards.find(c => c.key === card.key)?.crewRequired ?? 0)) return false;
      const id = takeBest(shipStationStats(card.kind as Parameters<typeof shipStationStats>[0]));
      if (!id) return false;
      const entry = nextStations[card.key] ?? {};
      nextStations[card.key] = { ...entry, crewIds: [...(entry.crewIds ?? []), id] };
      nextCrewState[id] = { ...(nextCrewState[id] ?? { hp: templateById.get(id)?.hp ?? 1 }), station: card.key };
      return true;
    };

    while (remaining > 0) {
      const sailEmpty = presentSail === 0;
      const rudderEmpty = presentRudder === 0;
      let card = (sailEmpty && sailNeed > 0)
        ? sailCards.find(c => presentOn(c.key) < c.crewRequired)
        : undefined;
      if (!card && rudderEmpty && rudderNeed > 0) {
        card = rudderCards.find(c => presentOn(c.key) < c.crewRequired);
      }
      if (!card) card = rudderCards.find(c => presentOn(c.key) < c.crewRequired);
      if (!card) card = sailCards.find(c => presentOn(c.key) < c.crewRequired);
      if (!card || !addOne(card)) break;
      if (card.kind === 'sail') presentSail += 1;
      else presentRudder += 1;
      remaining -= 1;
    }

    // Left-side guns first: if the target is off the port side and crew are
    // short, manning the port battery lets those guns bear while the starboard
    // battery stays uncrewed. Then the best gunner goes to each enabled weapon's
    // first slot before any second slots, so every manned weapon can use its
    // best-crew check.
    const regionRank: Record<string, number> = { port: 0, bow: 1, body: 2, stern: 3, starboard: 4 };
    const weapons = cards
      .filter(card => card.kind === 'weapon' && enabled.has(card.key))
      .sort((a, b) => (regionRank[a.region ?? ''] ?? 99) - (regionRank[b.region ?? ''] ?? 99));
    for (const card of weapons) fillCard(card, ['dex'], 1);
    for (const card of weapons) fillCard(card, ['dex']);
    // Any remaining enabled vacancies outside the shared sail/rudder pool.
    for (const card of cards) {
      if (card.kind === 'sail' || card.kind === 'rudder') continue;
      if (enabled.has(card.key)) fillCard(card, shipStationStats(card.kind));
    }

    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: auto-assigned crew`,
      changes: [
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
      ],
    }], `${shipDisplayName(ship)}: auto-assigned crew`);
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError]);

  const handleClearCrew = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    if (!ship) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards) {
      addError('Only the captain, a helmsman (when no captain exists), or the DM can manage crew.');
      return;
    }
    const nextStations: Record<string, any> = {};
    for (const [key, entry] of Object.entries(ship.stations ?? {})) {
      nextStations[key] = { ...entry, crewIds: [] };
    }
    const nextCrewState = { ...(ship.crewState ?? {}) };
    for (const id of Object.keys(nextCrewState)) {
      nextCrewState[id] = { ...(nextCrewState[id] ?? {}), station: null };
    }
    for (const crew of ship.snapshot?.template?.crews ?? []) {
      nextCrewState[crew.id] = { ...(nextCrewState[crew.id] ?? { hp: crew.hp }), station: null };
    }
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)}: crew cleared from stations`,
      changes: [
        { field: 'crewState', from: ship.crewState ?? {}, to: nextCrewState },
        { field: 'stations', from: ship.stations ?? {}, to: nextStations },
      ],
    }], `${shipDisplayName(ship)}: crew cleared from stations`);
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError]);

  const [shipFireMode, setShipFireMode] = useState<{ shipId: string; cardKey: string; payer: ShipActionPayer; approvedNegative: boolean } | null>(null);
  const [pendingShipWeaponDeck, setPendingShipWeaponDeck] = useState<{
    shipId: string;
    cardKey: string;
    targetHex: Hex;
    payer: ShipActionPayer;
    approvedNegative: boolean;
    exposedHeroes: Unit[];
  } | null>(null);
  /** Floating cargo/mine target picker for a ship shot. */
  const [pendingShipObjectTarget, setPendingShipObjectTarget] = useState<{
    shipId: string;
    cardKey: string;
    targetHex: Hex;
    payer: ShipActionPayer;
    approvedNegative: boolean;
    objects: GroundEffect[];
    hasShip: boolean;
  } | null>(null);
  /** Hover a weapon card in the Ship Window to preview its firing area on the map. */
  const [shipHoverWeapon, setShipHoverWeapon] = useState<{ shipId: string; cardKey: string } | null>(null);
  useEffect(() => {
    setShipHoverWeapon(null);
  }, [shipWindowId]);

  /** Free release of one outgoing grapple lock (grappler side or DM). */
  const handleReleaseLock = useCallback(async (shipId: string, partnerShipId: string, kind: 'piercing' | 'grapple') => {
    const ship = shipRuntime.find(s => s.id === shipId && !s.isDeleted);
    const partner = shipRuntime.find(s => s.id === partnerShipId && !s.isDeleted);
    if (!ship || !partner) return;
    const edge = (ship.locks ?? []).find(e => e.targetShipId === partnerShipId && e.kind === kind);
    if (!edge) return;
    const grappler = shipRamPayer(ship, units);
    const isGrapplerSide = !!grappler && !!myTeam && grappler.team === myTeam;
    if (!effectiveIsGM && !(kind === 'grapple' && isGrapplerSide)) {
      addError(kind === 'grapple'
        ? 'Only the grappler side or the DM can release this grapple.'
        : 'A piercing lock must be broken with the Helm Disengage action.');
      return;
    }
    const nextLocks = (ship.locks ?? []).filter(e => !(e.targetShipId === partnerShipId && e.kind === kind));
    const text = `${shipDisplayName(ship)} released the ${kind} lock on ${shipDisplayName(partner)}`;
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes: [{ field: 'locks', from: ship.locks ?? [], to: nextLocks }],
    }], text, { message: text });
  }, [shipRuntime, units, myTeam, effectiveIsGM, execute, addError]);

  /**
   * Helm Disengage / Break lock. Target or piercing locker uses a pilot check;
   * a grappler with only outgoing grapple locks releases for free. One roll
   * against the highest helm check among all ships it is locked to; success
   * removes all incoming locks and the ship's own non-grapple outgoing locks,
   * keeping outgoing grapple locks.
   */
  const handleShipDisengage = useCallback(async (shipId: string) => {
    const ship = shipRuntime.find(s => s.id === shipId && !s.isDeleted);
    if (!ship) return;
    const partners = shipLockPartners(ship, shipRuntime);
    if (partners.length === 0) return;
    const incoming = shipIncomingLocks(ship, shipRuntime);
    const outgoing = ship.locks ?? [];

    // Pure grappler: cancel outgoing grapple locks for free.
    if (incoming.length === 0 && outgoing.length > 0 && outgoing.every(e => e.kind === 'grapple')) {
      const nextLocks = withoutGrappleLocks(ship);
      const names = partners.map(p => shipDisplayName(p.ship)).join(', ');
      const text = `${shipDisplayName(ship)} released the grapple lock${partners.length === 1 ? '' : 's'} on ${names}`;
      await execute('SHIP', [{
        type: 'SHIP',
        unitId: ship.id,
        description: text,
        changes: [{ field: 'locks', from: ship.locks ?? [], to: nextLocks }],
      }], text, { message: text });
      return;
    }

    const actor = bestHelmActorBonus(ship, units);
    if (!actor) { addError('No crew or hero is manning the helm.'); return; }
    const payer = shipRamPayer(ship, units);
    if (!effectiveIsGM && !payer) {
      addError('No helm or bridge hero can perform the disengage.');
      return;
    }
    if (!effectiveIsGM && (!payer || (payer.actionsAvailable ?? 0) < 1)) {
      addError('No helm or bridge hero has an action available to disengage.');
      return;
    }
    const helmKey = shipHelmOwner(ship, units).cardKey;
    if (!helmKey) { addError('No functional Helm card to disengage from.'); return; }
    const helmUse = beginCardUse(ship, helmKey, turnNumber, shipStep, shipMode, false);
    if (!helmUse) { addError('No Helm card step left to disengage this step.'); return; }
    const partnerBonus = partners.reduce((max, partner) => {
      const bonus = bestHelmActorBonus(partner.ship, units)?.bonus ?? 0;
      return Math.max(max, bonus);
    }, 0);
    const dc = 8 + partnerBonus;
    const roll = 1 + Math.floor(Math.random() * 20);
    const total = roll + actor.bonus;
    const success = total >= dc;
    const subSteps: SubStep[] = [];
    const shipChanges: { field: string; from: unknown; to: unknown }[] = [
      { field: 'cardState', from: ship.cardState ?? {}, to: helmUse.next },
    ];
    const released: string[] = [];
    if (success) {
      const incomingIds = new Set(incoming.map(i => i.ship.id));
      for (const other of shipRuntime) {
        if (!incomingIds.has(other.id) || other.isDeleted) continue;
        const next = withoutLocksTargeting(other, ship.id);
        if (next.length === (other.locks ?? []).length) continue;
        released.push(`${shipDisplayName(other)} (incoming)`);
        subSteps.push({
          type: 'SHIP',
          unitId: other.id,
          description: `${shipDisplayName(other)} released its lock on ${shipDisplayName(ship)}`,
          changes: [{ field: 'locks', from: other.locks ?? [], to: next }],
        });
      }
      const nextOwn = withoutPiercingLocks(ship);
      if (nextOwn.length !== outgoing.length) {
        for (const edge of outgoing) {
          if (edge.kind === 'piercing') {
            const target = shipRuntime.find(s => s.id === edge.targetShipId);
            released.push(`${shipDisplayName(ship)} -> ${target ? shipDisplayName(target) : 'target'} (outgoing piercing)`);
          }
        }
        shipChanges.push({ field: 'locks', from: ship.locks ?? [], to: nextOwn });
      }
    }
    subSteps.push({
      type: 'SHIP',
      unitId: ship.id,
      description: success
        ? `${shipDisplayName(ship)} disengaged locks`
        : `${shipDisplayName(ship)} failed to disengage`,
      changes: shipChanges,
    });
    if (payer) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: payer.id,
        description: `${payer.unitName} spent an action disengaging`,
        changes: [{ field: 'actionsAvailable', from: payer.actionsAvailable, to: payer.actionsAvailable - 1 }],
      });
    }
    const text = success
      ? `${shipDisplayName(ship)} disengaged: helm ${roll}${signedBonus(actor.bonus)} vs DC ${dc} - released ${released.length > 0 ? released.join(', ') : 'the lock'}`
      : `${shipDisplayName(ship)} disengage failed: helm ${roll}${signedBonus(actor.bonus)} vs DC ${dc} - locks remain`;
    const verbose = `${shipDisplayName(ship)} disengage: ${formatShipCheckDetail([roll], actor.bonus, dc)} (highest engaged helm DC); ${success ? 'success' : 'failure'}; ${released.length > 0 ? `released ${released.join(', ')}` : 'no locks removed'}; outgoing grapple locks are kept.`;
    await execute('SHIP', subSteps, text, { message: text, verboseMessage: verbose });
  }, [shipRuntime, units, effectiveIsGM, turnNumber, shipStep, shipMode, execute, addError]);

  const resolveShipRam = useCallback(async (shipId: string, targetShipId: string | null, dropHex?: Hex): Promise<boolean> => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const target = targetShipId
      ? shipRuntime.find(s => s.id === targetShipId && !s.isDeleted) ?? null
      : null;
    const structureKey = dropHex ? `${dropHex.q},${dropHex.r}` : null;
    const structureInst = structureKey ? structures?.[structureKey] : undefined;
    const structureTpl = structureInst?.templateId ? structureTemplates[structureInst.templateId] : undefined;
    if (!ship?.hex || !ship.snapshot) return false;
    if (!target?.hex && !structureInst) return false;
    const targetHex = target?.hex ?? dropHex!;
    const shipBuild = ship.snapshot.build;
    if (!canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)) {
      addError('Only the ship\'s helmsman or controller can ram.');
      return true;
    }
    if (shipIsLocked(ship, shipRuntime)) {
      addError('A locked ship cannot start a ram. Disengage first.');
      return true;
    }
    const inFront = shipRamFrontHexes(ship).some(h => h.q === targetHex.q && h.r === targetHex.r);
    if (!inFront) {
      addError(target ? 'That ship is not a hostile target in the two forward hexes.' : 'That structure is not in the two forward hexes.');
      return true;
    }
    if (target && !isHostileRamTarget(ship, target, units, alliances)) {
      return false;
    }
    const actor = bestHelmActorBonus(ship, units);
    if (!actor) { addError('No crew or hero is manning the helm.'); return true; }
    const helm = shipHelmOwner(ship, units);
    const helmKey = helm.cardKey;
    if (!helmKey) { addError('This ship has no functional Helm card to ram from.'); return true; }
    const payer = shipRamPayer(ship, units);
    if (payer && (payer.actionsAvailable ?? 0) < 1) {
      addError(`${payer.unitName} has no action left to ram.`);
      return true;
    }
    if (!payer && !effectiveIsGM) {
      addError('No helmsman or captain is available to order the ram.');
      return true;
    }
    const helmUse = beginCardUse(ship, helmKey, turnNumber, shipStep, shipMode, false);
    if (!helmUse) { addError('No Helm card step left for this ram this step.'); return true; }
    let cardState = helmUse.next;
    if (payer?.shipStationKey && payer.shipStationKey !== helmKey) {
      const bridgeUse = beginCardUse({ ...ship, cardState }, payer.shipStationKey, turnNumber, shipStep, shipMode, false);
      if (!bridgeUse) {
        addError(`No ${shipStationLabel(ship, payer.shipStationKey)} card step left for this ram.`);
        return true;
      }
      cardState = bridgeUse.next;
    }
    const ramWeaponCard = shipWeaponCards(shipBuild)
      .find(c => !shipCardDestroyed(ship, c.key) && c.weapon.ramType !== 'none');
    const ramWeapon = ramWeaponCard?.weapon ?? null;
    const commandBonus = ramWeaponCard
      ? cardCommandBonus(ship.cardState, ramWeaponCard.key, turnNumber)
      : undefined;
    const commandNote = commandBonus != null
      ? ` (command ${commandBonus > 0 ? '+' : ''}${commandBonus})`
      : '';
    const nextCardState = commandBonus != null && ramWeaponCard
      ? clearCardCommandBonus(cardState, ramWeaponCard.key, turnNumber)
      : cardState;
    const targetHelm = target
      ? shipFunctionalCardKeys(target, 'Helm')
        .map(key => bestShipActorBonus(target, key, ['wis', 'int'], units))
        .filter((v): v is { bonus: number; name: string } => !!v)
        .sort((a, b) => b.bonus - a.bonus)[0]
      : undefined;
    const dc = target ? (targetHelm?.bonus ?? 0) + 8 : 0;
    const roll = target ? 1 + Math.floor(Math.random() * 20) : 20;
    const total = target ? roll + actor.bonus + (commandBonus ?? 0) : 999;
    const hit = !target || total >= dc;
    const dir = ramShiftDirection(ship.hex, targetHex);
    if (dir < 0) {
      addError('The ram target is not adjacent.');
      return true;
    }
    const attackerStats = effectiveShipStats(ship, units);
    if (!attackerStats) { addError('This ship has no frozen template snapshot.'); return true; }
    const attackerMass = attackerStats.performanceMass ?? ship.snapshot.stats?.performanceMass ?? ship.snapshot.stats?.totalMass ?? 0;
    const targetStats = target ? effectiveShipStats(target, units) : null;
    const targetMass = target
      ? targetStats?.performanceMass ?? target?.snapshot?.stats?.performanceMass ?? target?.snapshot?.stats?.totalMass ?? 0
      : 0;
    const ramType = ramWeapon?.ramType ?? 'none';
    const postDistance = (ship.turnsSinceFacing ?? 0) + 1;
    const ramDice = ramDamageDice(attackerMass, postDistance, ramWeapon?.damage);
    const ramRoll = rollDamageDetailed(ramDice.dice, Math.random);
    const baseRoll = ramRoll.total;
    const hasRam = !!ramWeapon;
    const targetDamage = hasRam ? baseRoll : Math.floor(baseRoll / 2);
    const selfDamage = Math.floor(baseRoll / 2);
    const piercing = ramType === 'piercing';
    const bludgeoning = ramType === 'bludgeoning' || !hasRam;

    const startSurface = structureSurfaceAt(ship.hex, structures ?? {}, structureTemplates);
    const startGrounded = shipIsGrounded(ship.elevation, startSurface);
    const pools = shipAtmospherePools(ship, attackerStats);
    const pool = shipMode === 'wildspace'
      ? shipStepRemaining({ stepBudget: ship.stepBudget, step: shipStep, speedSpent: ship.speedSpent ?? 0 }, shipStep)
      : Math.max(0, Math.floor(startGrounded ? pools.mpRemaining : pools.fpRemaining));
    if (pool < 1) {
      addError(shipMode === 'wildspace' ? 'No ship movement left this step to ram.' : 'No ship movement left to ram.');
      return true;
    }
    const spentPools = shipMode === 'atmosphere'
      ? shipAtmosphereSpend(pools, startGrounded ? 'mp' : 'fp', 1, Number(getSetting('ship_atmosphere_pool_ratio', 1)) || 1)
      : null;
    const turnStateChange = ship.helmTurnState?.hex
      ? [{ field: 'helmTurnState', from: ship.helmTurnState, to: { ...EMPTY_HELM_TURN_WINDOW } }]
      : [];
    const movementOneStep = [
      ...(spentPools
        ? [
            { field: 'mpSpent', from: ship.mpSpent ?? 0, to: spentPools.mpSpent },
            { field: 'fpSpent', from: ship.fpSpent ?? 0, to: spentPools.fpSpent },
          ]
        : [{ field: 'speedSpent', from: ship.speedSpent ?? 0, to: (ship.speedSpent ?? 0) + 1 }]),
      ...turnStateChange,
    ];

    const subSteps: SubStep[] = [];
    if (payer) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: payer.id,
        description: `${payer.unitName} spent an action ramming`,
        changes: [{ field: 'actionsAvailable', from: payer.actionsAvailable, to: payer.actionsAvailable - 1 }],
      });
    }

    if (!hit) {
      subSteps.push({
        type: 'SHIP', unitId: ship.id, description: `${shipDisplayName(ship)} ram missed`,
        changes: [
          ...movementOneStep,
          { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
        ],
      });
      const ramText = `${shipDisplayName(ship)} ram missed ${shipDisplayName(target!)}`;
      const ramVerbose = `${shipDisplayName(ship)} ram missed ${shipDisplayName(target!)}: ram contest ${formatShipCheckDetail([roll], actor.bonus + (commandBonus ?? 0), dc)}${commandNote}`;
      await execute('ATTACK', subSteps, `${shipDisplayName(ship)} ram`, { message: ramText, verboseMessage: ramVerbose });
      return true;
    }

    type ShipDamageState = { hp: number; boxState: Record<string, unknown>; destroyedKey: string | null };
    const damageState = (victim: ShipRuntime, state: ShipDamageState, amount: number): ShipDamageState => {
      const boxState = { ...state.boxState };
      const cards = victim.snapshot?.build
        ? shipHitCards(victim.snapshot.build)
            .map(c => ({ ...c, tons: Math.max(0, c.tons - Number(boxState[c.key] ?? 0)) }))
            .filter(c => c.tons > 0)
        : [];
      const card = pickShipComponent(cards);
      let destroyedKey: string | null = null;
      if (card) {
        boxState[card.key] = Number(boxState[card.key] ?? 0) + 1;
        if (card.tons <= 1) destroyedKey = card.key;
      }
      const hp = shipHullDestroyed(victim.snapshot, boxState)
        ? 0
        : Math.max(0, state.hp - amount);
      return { hp, boxState, destroyedKey };
    };
    const clearDestroyed = (victim: ShipRuntime, destroyedKey: string | null) => {
      if (!destroyedKey) return;
      const nextStations = { ...(victim.stations ?? {}) };
      const nextCrewState = { ...(victim.crewState ?? {}) };
      const heroSteps = clearDestroyedCardOccupants(victim, destroyedKey, units, nextStations, nextCrewState);
      subSteps.push({
        type: 'SHIP',
        unitId: victim.id,
        description: `${shipDisplayName(victim)}: destroyed station cleared`,
        changes: [
          { field: 'crewState', from: victim.crewState ?? {}, to: nextCrewState },
          { field: 'stations', from: victim.stations ?? {}, to: nextStations },
        ],
      });
      subSteps.push(...heroSteps);
    };

    // Structure ram: no contest, structure does not yield. The ship enters the
    // structure hex only when it is destroyed; otherwise it stops in the
    // approach hex.
    if (structureInst) {
      const structureHp = structureInst.hp ?? structureTpl?.maxHp ?? 0;
      const structureDt = structureTpl?.dt ?? 0;
      const structureRaw = hasRam ? baseRoll : Math.floor(baseRoll / 2);
      const structureApplied = damagePastThreshold(structureRaw, structureDt);
      const selfApplied = damagePastThreshold(selfDamage, ship.snapshot?.stats?.damageThreshold ?? 15);
      const hpAfter = Math.max(0, structureHp - structureApplied);
      const destroyed = hpAfter <= 0;
      let attackerState: ShipDamageState = {
        hp: ship.shipHp,
        boxState: { ...(ship.boxState ?? {}) },
        destroyedKey: null,
      };
      if (selfApplied > 0) attackerState = damageState(ship, attackerState, selfApplied);
      clearDestroyed(ship, attackerState.destroyedKey);
      const attackerChanges: { field: string; from: unknown; to: unknown }[] = [
        ...(destroyed
          ? [{ field: 'hex', from: ship.hex, to: targetHex }]
          : []),
        ...stoppedShipChanges(ship, shipMode, units),
        ...turnStateChange,
        { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: postDistance },
        { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
        ...(selfApplied > 0
          ? [
              { field: 'shipHp', from: ship.shipHp, to: attackerState.hp },
              { field: 'minHpAttained', from: ship.minHpAttained, to: minHpAfterDamage(ship.minHpAttained, attackerState.hp) },
              { field: 'boxState', from: ship.boxState ?? {}, to: attackerState.boxState },
            ]
          : []),
      ];
      if (structureApplied > 0) {
        subSteps.push({
          type: 'STRUCTURE', unitId: scenarioId,
          description: `${shipDisplayName(ship)} rammed a structure for ${structureApplied}`,
          changes: [{ field: 'structures', key: structureKey!, from: structureInst, to: { ...structureInst, hp: hpAfter } }],
        });
      }
      subSteps.push({
        type: 'SHIP', unitId: ship.id,
        description: `${shipDisplayName(ship)} ram damage ${selfApplied}`,
        changes: attackerChanges,
      });
      if (attackerState.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(ship, shipRuntime));
      if (destroyed && (targetHex.q !== ship.hex!.q || targetHex.r !== ship.hex!.r)) {
        const departingMines = groundZones.filter(z =>
          z.mine && !z.armed && z.ownerShipId === ship.id
          && z.q === ship.hex!.q && z.r === ship.hex!.r);
        if (departingMines.length > 0) {
          subSteps.push({
            type: 'ZONE',
            unitId: scenarioId,
            description: `${shipDisplayName(ship)}: space mine armed`,
            changes: [{
              field: 'ground_effects',
              from: groundZones,
              to: groundZones.map(z => departingMines.some(mine => mine.key === z.key) ? { ...z, armed: true } : z),
            }],
          });
        }
      }
      const deflectNote = structureApplied === 0 && structureRaw > 0 ? ` (deflected by DT ${structureDt})` : '';
      const selfNote = selfApplied === 0 && selfDamage > 0 ? ' (deflected by DT)' : '';
      const ramText = `${shipDisplayName(ship)} rammed a structure for ${structureApplied}${deflectNote}, self ${selfApplied}${selfNote}${destroyed ? '; structure destroyed, ship entered the hex' : '; structure holds, ship stopped before it'}`;
      const ramVerbose = `${shipDisplayName(ship)} structure ram: ${ramDice.dice}: ${ramRoll.faces.join(',')} = ${baseRoll}; structure ${structureApplied}${deflectNote}, self ${selfApplied}${selfNote}${destroyed ? '; destroyed' : '; survives'}`;
      await execute('ATTACK', subSteps, `${shipDisplayName(ship)} ram`, { message: ramText, verboseMessage: ramVerbose });
      return true;
    }

    const targetShip = target!;
    const targetDt = targetShip.snapshot?.stats?.damageThreshold ?? 15;
    const targetApplied = damagePastThreshold(targetDamage, targetDt);
    const selfDt = ship.snapshot?.stats?.damageThreshold ?? 15;
    const selfApplied = damagePastThreshold(selfDamage, selfDt);
    let targetState: ShipDamageState = {
      hp: targetShip.shipHp,
      boxState: { ...(targetShip.boxState ?? {}) },
      destroyedKey: null,
    };
    if (targetApplied > 0) targetState = damageState(targetShip, targetState, targetApplied);
    let attackerState: ShipDamageState = {
      hp: ship.shipHp,
      boxState: { ...(ship.boxState ?? {}) },
      destroyedKey: null,
    };
    if (selfApplied > 0) attackerState = damageState(ship, attackerState, selfApplied);
    // Clear the first ram hit's destroyed card before any collision overwrites it.
    clearDestroyed(targetShip, targetState.destroyedKey);
    clearDestroyed(ship, attackerState.destroyedKey);
    targetState = { ...targetState, destroyedKey: null };
    attackerState = { ...attackerState, destroyedKey: null };

    const targetChanges: { field: string; from: unknown; to: unknown }[] = [];
    const attackerChanges: { field: string; from: unknown; to: unknown }[] = [];
    const collisionNotes: string[] = [];
    const collisionVerbose: string[] = [];

    const blockedAt = (hex: Hex, exclude: Set<string>) => {
      if (!isHexOnGrid(hex, backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS)) return { kind: 'offgrid' as const };
      const otherShip = shipRuntime.find(s => s.id !== ship.id && !s.isDeleted && s.hex
        && s.hex.q === hex.q && s.hex.r === hex.r && !exclude.has(s.id));
      if (otherShip) return { kind: 'ship' as const, ship: otherShip };
      const otherUnit = units.find(u => !u.isDeleted && u.hex && !u.attachedToShipId && !u.attachedToUnitId
        && u.hex.q === hex.q && u.hex.r === hex.r);
      if (otherUnit) return { kind: 'unit' as const, unit: otherUnit };
      const key = `${hex.q},${hex.r}`;
      const inst = structures?.[key];
      if (inst) {
        const surface = structureSurfaceAt(hex, structures ?? {}, structureTemplates);
        if (surface > (ship.elevation ?? 0)) return { kind: 'structure' as const, key, inst };
      }
      return null;
    };

    const collisionDamage = (speed: number): { amount: number; dice: string; faces: number[] } => {
      const dice = shipCollisionDamage(targetMass, speed);
      const rolled = rollDamageDetailed(`${dice.count}d${dice.faces}`, Math.random);
      return { amount: rolled.total, dice: `${dice.count}d${dice.faces}`, faces: rolled.faces };
    };

    const applyCollision = (obstacle: NonNullable<ReturnType<typeof blockedAt>>, speed: number, where: string) => {
      const damage = collisionDamage(speed);
      const targetApplied = damagePastThreshold(damage.amount, targetDt);
      if (targetApplied > 0) {
        const collide = damageState(targetShip, targetState, targetApplied);
        targetState = collide;
        clearDestroyed(targetShip, collide.destroyedKey);
      }
      const targetDeflect = targetApplied === 0 ? ` (deflected by DT ${targetDt})` : '';
      collisionNotes.push(`${shipDisplayName(targetShip)} collided with ${where} (${targetApplied} collision damage${targetDeflect}, speed ${speed})`);
      collisionVerbose.push(`collision ${damage.dice}: ${damage.faces.join(',')} = ${damage.amount}${targetDeflect} to ${shipDisplayName(targetShip)} and ${where}`);
      if (obstacle.kind === 'ship' && obstacle.ship) {
        const other = obstacle.ship;
        const otherDt = other.snapshot?.stats?.damageThreshold ?? 15;
        const otherApplied = damagePastThreshold(damage.amount, otherDt);
        if (otherApplied > 0) {
          const next = damageState(other, { hp: other.shipHp, boxState: { ...(other.boxState ?? {}) }, destroyedKey: null }, otherApplied);
          subSteps.push({
            type: 'SHIP', unitId: other.id, description: `${shipDisplayName(other)}: collision damage ${otherApplied}`,
            changes: [
              { field: 'shipHp', from: other.shipHp, to: next.hp },
              { field: 'minHpAttained', from: other.minHpAttained, to: minHpAfterDamage(other.minHpAttained, next.hp) },
              { field: 'boxState', from: other.boxState ?? {}, to: next.boxState },
            ],
          });
          clearDestroyed(other, next.destroyedKey);
          if (next.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(other, shipRuntime));
        } else {
          collisionNotes.push(`${shipDisplayName(other)} deflected the collision (DT ${otherDt})`);
        }
      } else if (obstacle.kind === 'structure' && obstacle.key && obstacle.inst) {
        const inst = obstacle.inst as { hp?: number; templateId?: string };
        const tpl = inst.templateId ? structureTemplates[inst.templateId] : undefined;
        const hpNow = inst.hp ?? tpl?.maxHp ?? 0;
        const structureApplied = damagePastThreshold(damage.amount, tpl?.dt ?? 0);
        if (structureApplied > 0) {
          subSteps.push({
            type: 'STRUCTURE', unitId: scenarioId,
            description: `Structure at ${obstacle.key} took ${structureApplied} collision damage`,
            changes: [{ field: 'structures', key: obstacle.key, from: inst, to: { ...inst, hp: Math.max(0, hpNow - structureApplied) } }],
          });
        } else if (damage.amount > 0) {
          collisionNotes.push(`structure at ${obstacle.key} deflected the collision (DT ${tpl?.dt ?? 0})`);
        }
      } else if (obstacle.kind === 'unit' && obstacle.unit) {
        const unit = obstacle.unit;
        const nextHp = Math.max(0, (unit.currentUnitHp ?? 0) - damage.amount);
        const changes: { field: string; from: unknown; to: unknown }[] = [
          { field: 'currentUnitHp', from: unit.currentUnitHp, to: nextHp },
        ];
        if (!unit.isHero) {
          changes.push({
            field: 'currentTroopCount',
            from: unit.currentTroopCount,
            to: Math.ceil(nextHp / Math.max(1, unit.troopHp)),
          });
        }
        subSteps.push({
          type: 'OTHER_ACTION', unitId: unit.id,
          description: `${unit.unitName} took ${damage.amount} collision damage`,
          changes,
        });
      }
    };

    const arrowDir = HEX_DIRS[dir];
    const step = (hex: Hex) => ({ q: hex.q + arrowDir.q, r: hex.r + arrowDir.r, s: -hex.q - arrowDir.q - hex.r - arrowDir.r });

    if (piercing) {
      const targetDest = step(targetShip.hex!);
      const blocked = blockedAt(targetDest, new Set([targetShip.id, ship.id]));
      let targetMoved = false;
      if (blocked) {
        applyCollision(blocked, 1, blocked.kind === 'ship' && blocked.ship ? shipDisplayName(blocked.ship) : blocked.kind);
      } else {
        targetChanges.push({ field: 'hex', from: targetShip.hex, to: targetDest });
        targetMoved = true;
      }
      if (targetMoved) attackerChanges.push({ field: 'hex', from: ship.hex, to: targetShip.hex });
      if (targetState.hp > 0) {
        attackerChanges.push({ field: 'locks', from: ship.locks ?? [], to: addShipLock(ship, targetShip.id, 'piercing') });
      }
      targetChanges.push(...stoppedShipChanges(targetShip, shipMode, units));
      attackerChanges.push(...stoppedShipChanges(ship, shipMode, units));
    } else if (bludgeoning) {
      const pushDistance = attackerMass < targetMass ? 2 : 3;
      const rel = ((dir - targetShip.facing) % 6 + 6) % 6;
      const pushedFromFront = rel === 4 || rel === 5;
      const pushedFromRear = rel === 1 || rel === 2;
      const collisionSpeed = pushedFromRear
        ? Math.max(1, targetShip.turnsSinceFacing ?? 0)
        : pushDistance;
      let pushed = 0;
      let finalHex = targetShip.hex!;
      for (let i = 0; i < pushDistance; i += 1) {
        const next = step(finalHex);
        const blocked = blockedAt(next, new Set([targetShip.id, ship.id]));
        if (blocked) {
          applyCollision(blocked, collisionSpeed, blocked.kind === 'ship' && blocked.ship ? shipDisplayName(blocked.ship) : blocked.kind);
          break;
        }
        finalHex = next;
        pushed += 1;
      }
      if (pushed > 0) {
        targetChanges.push({ field: 'hex', from: targetShip.hex, to: finalHex });
        collisionNotes.push(`${shipDisplayName(targetShip)} pushed ${pushed} hex${pushed === 1 ? '' : 'es'} away`);
      }
      const speedDelta = pushedFromRear ? pushed : pushedFromFront ? -pushed : 0;
      if (speedDelta !== 0) {
        const newSpeed = Math.max(0, Math.min(12, targetShip.declaredSpeed + speedDelta));
        const budget = rebuildStepBudgetPreservingMoved({ newSpeed, ship: targetShip, step: shipStep });
        targetChanges.push({ field: 'declaredSpeed', from: targetShip.declaredSpeed, to: newSpeed });
        targetChanges.push({ field: 'stepBudget', from: targetShip.stepBudget, to: budget });
        collisionNotes.push(`${shipDisplayName(targetShip)} speed ${speedDelta > 0 ? '+' : ''}${speedDelta} (${pushedFromRear ? 'rear' : 'front'} push) -> ${newSpeed}`);
      }
      if (pushed > 0) attackerChanges.push({ field: 'hex', from: ship.hex, to: targetShip.hex });
      attackerChanges.push(...stoppedShipChanges(ship, shipMode, units));
    } else {
      targetChanges.push(...stoppedShipChanges(targetShip, shipMode, units));
      attackerChanges.push(...stoppedShipChanges(ship, shipMode, units));
    }
    attackerChanges.push(
      ...turnStateChange,
      { field: 'turnsSinceFacing', from: ship.turnsSinceFacing ?? 0, to: postDistance },
      { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
    );

    clearDestroyed(targetShip, targetState.destroyedKey);
    clearDestroyed(ship, attackerState.destroyedKey);

    const targetRamChanges: { field: string; from: unknown; to: unknown }[] = [
      { field: 'shipHp', from: targetShip.shipHp, to: targetState.hp },
      { field: 'minHpAttained', from: targetShip.minHpAttained, to: minHpAfterDamage(targetShip.minHpAttained, targetState.hp) },
      { field: 'boxState', from: targetShip.boxState ?? {}, to: targetState.boxState },
      ...targetChanges,
    ];
    subSteps.push({
      type: 'SHIP', unitId: targetShip.id,
      description: `${shipDisplayName(targetShip)} ram damage ${targetApplied}`,
      changes: targetRamChanges,
    });
    const attackerRamChanges: { field: string; from: unknown; to: unknown }[] = [
      { field: 'shipHp', from: ship.shipHp, to: attackerState.hp },
      { field: 'minHpAttained', from: ship.minHpAttained, to: minHpAfterDamage(ship.minHpAttained, attackerState.hp) },
      { field: 'boxState', from: ship.boxState ?? {}, to: attackerState.boxState },
      ...attackerChanges,
    ];
    subSteps.push({
      type: 'SHIP', unitId: ship.id,
      description: `${shipDisplayName(ship)} ram damage ${selfApplied}`,
      changes: attackerRamChanges,
    });
    if (targetState.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(targetShip, shipRuntime));
    if (attackerState.hp <= 0) subSteps.push(...lockClearStepsForDestroyed(ship, shipRuntime));
    const attackerFinalHex = (attackerChanges.find(c => c.field === 'hex')?.to as Hex | undefined) ?? ship.hex;
    const targetFinalHex = (targetChanges.find(c => c.field === 'hex')?.to as Hex | undefined) ?? targetShip.hex;
    const attackerOriginHex = ship.hex!;
    const targetOriginHex = targetShip.hex!;
    const departureMines = groundZones.filter(z =>
      z.mine && !z.armed
      && ((z.ownerShipId === ship.id && z.q === attackerOriginHex.q && z.r === attackerOriginHex.r && (attackerFinalHex!.q !== attackerOriginHex.q || attackerFinalHex!.r !== attackerOriginHex.r))
        || (z.ownerShipId === targetShip.id && z.q === targetOriginHex.q && z.r === targetOriginHex.r && (targetFinalHex!.q !== targetOriginHex.q || targetFinalHex!.r !== targetOriginHex.r))));
    if (departureMines.length > 0) {
      subSteps.push({
        type: 'ZONE',
        unitId: scenarioId,
        description: `${shipDisplayName(ship)} ram: space mine armed`,
        changes: [{
          field: 'ground_effects',
          from: groundZones,
          to: groundZones.map(z => departureMines.some(mine => mine.key === z.key) ? { ...z, armed: true } : z),
        }],
      });
    }

    const targetDeflect = targetApplied === 0 && targetDamage > 0 ? ` (deflected by DT ${targetDt})` : '';
    const selfDeflect = selfApplied === 0 && selfDamage > 0 ? ` (deflected by DT ${selfDt})` : '';
    const lockNote = piercing ? '; both ships locked (anchor)' : '';
    const shiftNote = piercing ? '; both shifted 1 hex' : '';
    const stopNote = piercing
      ? '; both ships movement set to 0 for the round'
      : bludgeoning ? '; attacker movement set to 0 for the round' : '';
    const ramText = `${shipDisplayName(ship)} rammed ${shipDisplayName(targetShip)} (${piercing ? 'piercing' : bludgeoning ? 'blunt' : 'ram'}) for ${targetApplied}${targetDeflect}, self ${selfApplied}${selfDeflect}${shiftNote}${lockNote}${stopNote}${collisionNotes.length ? `; ${collisionNotes.join('; ')}` : ''}`;
    const ramVerbose = `${shipDisplayName(ship)} ram ${shipDisplayName(targetShip)}: ram contest ${formatShipCheckDetail([roll], actor.bonus + (commandBonus ?? 0), dc)}${commandNote}; ${ramDice.dice}: ${ramRoll.faces.join(',')} = ${baseRoll}; target ${targetApplied}${targetDeflect}, self ${selfApplied}${selfDeflect}${piercing ? '; both ships locked and shifted 1 hex; movement set to 0' : bludgeoning ? '; attacker movement set to 0' : ''}${collisionVerbose.length ? `; ${collisionVerbose.join('; ')}` : ''}`;
    await execute('ATTACK', subSteps, `${shipDisplayName(ship)} ram`, { message: ramText, verboseMessage: ramVerbose });
    return true;
  }, [shipRuntime, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance, execute, addError, turnNumber, shipStep, shipMode, structures, structureTemplates, backgroundConfig, scenarioId]);

  resolveShipRamRef.current = (shipId, hex) => {
    const target = shipRuntime.find(s =>
      s.id !== shipId && !s.isDeleted && !s.hidden && s.hex
      && s.hex.q === hex.q && s.hex.r === hex.r,
    );
    return resolveShipRam(shipId, target?.id ?? null, hex);
  };

  const shipWindow = shipWindowId ? shipRuntime.find(s => s.id === shipWindowId && !s.isDeleted && !!s.hex) ?? null : null;
  const activeDryDockShip = shipRuntime.find(s => s.dryDockOpen && !!s.campaignId && !s.isDeleted) ?? null;
  // No local hide state: the window stays open while the session is active.
  const dryDockShip = activeDryDockShip;
  const dryDockCampaign = dryDockShip
    ? campaignStore.ships.find(p => p.id === dryDockShip.campaignId) ?? null
    : null;
  // The DM owns the dry dock: take the editor lease automatically when it is free.
  const dryDockCampaignId = dryDockCampaign?.id ?? null;
  const dryDockEditorId = dryDockCampaign?.editorUserId ?? null;
  const acquireCampaignEditor = campaignStore.acquireEditor;
  useEffect(() => {
    if (!effectiveIsGM || !dryDockCampaignId || dryDockEditorId) return;
    void acquireCampaignEditor(dryDockCampaignId);
  }, [effectiveIsGM, dryDockCampaignId, dryDockEditorId, acquireCampaignEditor]);
  const shipWindowReadOnly = inReplay || controlsLocked || declarationPhase;
  const shipWindowAccess: ShipViewerAccess | null = shipWindow
    ? shipViewerAccess(shipWindow, units, myTeam, effectiveIsGM)
    : null;
  const shipWindowCanManageCrew = !!shipWindowAccess?.manageAllCards;
  const shipWindowHelmsman = shipWindow ? shipHelmsmanHero(shipWindow, units) : null;
  const shipWindowCanRedirectCrew = !!shipWindowAccess?.manageAllCards
    || (!!shipWindowHelmsman && (effectiveIsGM || (!!myTeam && shipWindowHelmsman.team === myTeam)));
  // Intelligence captaincy: only the captain's player (or the DM) may award.
  const shipCommandCaptain = shipWindow ? shipCaptainHero(shipWindow, units) : null;
  const shipCommandBonusValue = shipCommandCaptain
    ? captaincyBonus(shipCommandCaptain)
    : 0;
  const shipCanAwardCommandBonus = !!shipWindow && !shipWindowReadOnly && !!shipCommandCaptain
    && shipCommandBonusValue > 0
    && (effectiveIsGM || (!!myTeam && shipCommandCaptain.team === myTeam));
  // Weapon buttons disable outside the viewer's alliance turn; handlers below
  // still enforce the paying actor's side.
  // The ship acts on its own alliance's turn. The gate is rule-based for the
  // DM too: it follows the ship's operating side (helm/crew), never the viewer.
  const shipOperatingAlliance = shipWindow
    ? (() => {
        const team = shipOperatingTeam(shipWindow, units, alliances);
        return team ? allianceOf(team, alliances) : null;
      })()
    : null;
  const shipWeaponActionsAllowed = !declarationPhase
    && (currentTurnAlliance === null
      || (!!shipOperatingAlliance && shipOperatingAlliance === currentTurnAlliance));
  const shipWindowLockPartners = shipWindow ? shipLockPartners(shipWindow, shipRuntime) : [];
  const shipWindowLocked = shipWindowLockPartners.length > 0;
  const shipWindowDisengagePayer = shipWindow ? shipRamPayer(shipWindow, units) : null;
  const shipWindowCanDisengage = !!shipWindow && !shipWindowReadOnly
    && (effectiveIsGM || (!!myTeam && !!shipWindowDisengagePayer && shipWindowDisengagePayer.team === myTeam));
  const shipWindowLockRows = shipWindow
    ? shipWindowLockPartners.map(partner => {
        const outgoing = (shipWindow.locks ?? []).find(edge =>
          edge.targetShipId === partner.ship.id && edge.kind === partner.kind);
        const grappler = shipRamPayer(shipWindow, units);
        const isGrapplerSide = !!grappler && !!myTeam && grappler.team === myTeam;
        return {
          partnerShipId: partner.ship.id,
          partnerName: shipDisplayName(partner.ship),
          kind: partner.kind,
          direction: (outgoing ? 'outgoing' : 'incoming') as 'outgoing' | 'incoming',
          canRelease: effectiveIsGM || (!!outgoing && partner.kind === 'grapple' && isGrapplerSide),
        };
      })
    : [];
  const shipWindowHasIncoming = !!shipWindow && shipIncomingLocks(shipWindow, shipRuntime).length > 0;
  const shipWindowHasOutgoingPiercing = !!shipWindow
    && (shipWindow.locks ?? []).some(edge => edge.kind === 'piercing');
  const shipWindowDisengageTitle = !shipWindowCanDisengage
    ? 'Only the helmsman, captain, or DM can disengage.'
    : shipWindowHasIncoming
      ? 'Pilot check against the highest engaged helm; success releases every incoming lock and your own piercing locks.'
      : shipWindowHasOutgoingPiercing
        ? 'Pilot check against the target; success releases your piercing lock. Grapple locks are released from the summary.'
        : 'Release the grapple lock for free.';
  const shipCanEditSpeed = !!shipWindow && shipMode === 'wildspace' && (
    declarationPhase
      ? (effectiveIsGM
        || (!!myTeam && (shipControlTeam(shipWindow, units, alliances) === myTeam
          || shipHasLivingHeroOfTeam(shipWindow, units, myTeam))))
      : !shipWindowReadOnly && (canControlShip(shipWindow, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)
        || (effectiveIsGM && !shipHasLivingHero(shipWindow, units)))
  );

  // Speed declaration. We no longer auto-open a single panel: the DM gets the
  // multi-ship declaration window at step 0; everyone else uses the manual link.
  const [speedPanelShipId, setSpeedPanelShipId] = useState<string | null>(null);
  const [declarationOpen, setDeclarationOpen] = useState(false);
  const [declarationAutoKey, setDeclarationAutoKey] = useState<string | null>(null);
  const [declarationDismissedKey, setDeclarationDismissedKey] = useState<string | null>(null);
  useEffect(() => {
    if (speedPanelShipId) {
      const pinned = shipRuntime.find(s => s.id === speedPanelShipId && !s.isDeleted);
      if (!pinned) setSpeedPanelShipId(null);
    }
  }, [shipRuntime, speedPanelShipId]);

  // Declaration rows for the viewer. The DM gets every ship (values hidden for
  // other alliances' hero ships); a player gets only their own ships, with their
  // own declared values visible.
  const dmAlliance = myTeam ? allianceOf(myTeam, alliances) : null;
  const playerCanDeclare = (ship: ShipRuntime) => !!myTeam && (
    shipControlTeam(ship, units, alliances) === myTeam
    || shipHasLivingHeroOfTeam(ship, units, myTeam)
  );
  const declarationRows: DeclarationRow[] = declarationPhase
    ? shipRuntime.filter(ship => {
        if (!shipEligibleForDeclaration(ship)) return false;
        if (!shipHasPilot(ship, units)) return false;
        return effectiveIsGM || playerCanDeclare(ship);
      }).map(ship => {
        const heroLess = !shipHasLivingHero(ship, units);
        const team = shipOperatingTeam(ship, units, alliances);
        const shipAlliance = team ? allianceOf(team, alliances) : null;
        const canSee = effectiveIsGM
          ? (heroLess
            || (!!dmAlliance && shipAlliance === dmAlliance)
            || (!!myTeam && shipHasLivingHeroOfTeam(ship, units, myTeam)))
          : true; // players see their own declarations
        const assigned = ship.declaredRound === turnNumber;
        return {
          shipId: ship.id,
          name: shipDisplayName(ship),
          previousSpeed: shipIsFirstDeclaration(ship) ? null : ship.lastSpeed,
          assigned,
          declaredSpeed: assigned && canSee ? ship.declaredSpeed : null,
          hidden: assigned && !canSee,
          first: shipIsFirstDeclaration(ship),
        };
      })
    : [];

  // Auto-open once per round when this viewer still has a missing declaration.
  useEffect(() => {
    if (!declarationPhase || declarationRows.length === 0) {
      setDeclarationOpen(false);
      return;
    }
    const key = `${turnNumber}:0`;
    if (declarationDismissedKey === key || declarationAutoKey === key) return;
    if (declarationRows.some(row => !row.assigned)) {
      setDeclarationAutoKey(key);
      setDeclarationOpen(true);
    }
  }, [declarationPhase, turnNumber, declarationRows, declarationDismissedKey, declarationAutoKey]);

  const speedPanelShip = speedPanelShipId ? shipRuntime.find(s => s.id === speedPanelShipId) ?? null : null;
  const speedPanelSpent = !declarationPhase && speedPanelShip && speedPanelShip.declaredRound === turnNumber
    ? shipRoundSpent(speedPanelShip.declaredSpeed, speedPanelShip, shipStep)
    : 0;
  const openSpeedPanel = useCallback((shipId: string) => {
    setSpeedPanelShipId(shipId);
  }, []);
  const closeSpeedPanel = useCallback(() => {
    setSpeedPanelShipId(null);
  }, []);
  const openDeclarations = useCallback(() => {
    setDeclarationDismissedKey(null);
    setDeclarationOpen(true);
  }, []);
  const closeDeclarations = useCallback(() => {
    setDeclarationDismissedKey(`${turnNumber}:0`);
    setDeclarationOpen(false);
  }, [turnNumber]);

  // A hidden ship drops out of player interaction entirely. The DM keeps the
  // window/menu (so it can be revealed again).
  useEffect(() => {
    if (effectiveIsGM) return;
    if (shipWindowId) {
      const ship = shipRuntime.find(s => s.id === shipWindowId);
      if (!ship || ship.isDeleted || ship.hidden) setShipWindowId(null);
    }
    if (speedPanelShipId) {
      const ship = shipRuntime.find(s => s.id === speedPanelShipId);
      if (!ship || ship.isDeleted || ship.hidden) setSpeedPanelShipId(null);
    }
  }, [shipRuntime, shipWindowId, speedPanelShipId, effectiveIsGM]);

  const handleFireWeapon = useCallback((shipId: string, cardKey: string, payer: ShipActionPayer, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const card = ship?.snapshot?.build ? shipWeaponCards(ship.snapshot.build).find(c => c.key === cardKey) : undefined;
    if (!ship || !card) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a hero on the weapon card, the captain, a helmsman (when no captain exists), or the DM can fire this weapon.');
      return;
    }
    const reload = ship.reload?.[cardKey] ?? { progress: 0, armed: false };
    if (!reload.armed && card.weapon.reloadSteps !== 0) {
      addError('That weapon is not loaded yet.');
      return;
    }
    if (!card.weapon.grapple && shipCardCrewCount(ship, units, cardKey) <= 0) {
      addError('No crew is manning that weapon.');
      return;
    }
    const payers = shipPayerHeroes(ship, units, cardKey, payer);
    if (payer === 'crew') {
      if (!effectiveIsGM) { addError('Only the DM can order a crew fire.'); return; }
      if (units.some(u => !u.isDeleted && (u.currentUnitHp ?? 1) > 0 && u.attachedToShipId === ship.id)) {
        addError('A hero is aboard; a hero on the card must fire it.');
        return;
      }
    } else if (payers.length === 0) {
      addError(payer === 'command'
        ? 'No captain on the Bridge to order this shot.'
        : payer === 'helm'
          ? 'No helmsman at the Helm to order this shot.'
          : 'No hero on the weapon card to fire it.');
      return;
    }
    if ((payer === 'command' || payer === 'helm') && payers.length > 0
      && shipHeroesOnCard(ship, units, cardKey).some(hero => hero.team === payers[0].team)) {
      addError('A same-team hero on the weapon card controls this weapon; use Fire.');
      return;
    }
    if (!effectiveIsGM && !payers.every(hero => hero.team === myTeam)) {
      addError('Only the firing hero\'s player or the DM can spend that hero\'s action.');
      return;
    }
    if (!canActOnShipCard(payers[0]?.team ?? shipOperatingTeam(ship, units, alliances), alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      return;
    }
    if (!shipCanSpendCardStep(ship, cardKey, turnNumber, shipStep, shipMode)) {
      const left = shipCardStepsRemaining(ship, cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      return;
    }
    const homeKey = shipPayerHomeKey(ship, units, payer);
    if (homeKey && !shipCanSpendCardStep(ship, homeKey, turnNumber, shipStep, shipMode)) {
      addError(`No ${shipStationLabel(ship, homeKey)} card step left to order this shot.`);
      return;
    }
    setShipFireMode({ shipId, cardKey, payer, approvedNegative });
    addMessage(`Select a target for ${shipDisplayName(ship)}'s ${card.weapon.name}.`);
  }, [shipRuntime, units, myTeam, effectiveIsGM, turnNumber, shipStep, shipMode, alliances, currentTurnAlliance, addMessage, addError]);

  const handleWeaponLoad = useCallback(async (shipId: string, cardKey: string, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    const card = shipWeaponCards(build).find(c => c.key === cardKey);
    if (!card) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a hero on the weapon card, the captain, a helmsman (when no captain exists), or the DM can load this weapon.');
      return;
    }
    const heroes = shipHeroesOnCard(ship, units, cardKey);
    if (heroes.length === 0 && !effectiveIsGM) {
      addError('Crew auto-load this weapon; a hero is needed to order a manual load.');
      return;
    }
    if (!effectiveIsGM && !heroes.every(hero => hero.team === myTeam)) {
      addError('Only the hero\'s player or the DM can spend that hero\'s action.');
      return;
    }
    if (!canActOnShipCard(heroes[0]?.team ?? shipOperatingTeam(ship, units, alliances), alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      return;
    }
    if (shipCardCrewCount(ship, units, cardKey) < Math.ceil(card.weapon.crew)) {
      addError('The weapon needs its full crew to load.');
      return;
    }
    const reload = ship.reload?.[cardKey] ?? { progress: 0, armed: false };
    if (reload.armed || card.weapon.reloadSteps === 0) {
      addError('That weapon is already loaded.');
      return;
    }
    const cardUse = beginCardUse(ship, cardKey, turnNumber, shipStep, shipMode, false);
    if (!cardUse) {
      addError('No card steps left on that card this turn.');
      return;
    }
    const nextReload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: `${shipDisplayName(ship)} loaded ${card.weapon.name}`,
      changes: [
        { field: 'reload', from: ship.reload ?? {}, to: { ...(ship.reload ?? {}), [cardKey]: nextReload } },
        ...(cardUse.spent ? [{ field: 'cardState', from: ship.cardState ?? {}, to: cardUse.next }] : []),
      ],
    }];
    if (!approvedNegative) {
      for (const hero of heroes) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action loading ${card.weapon.name}`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }
    const text = `${shipDisplayName(ship)} loaded ${card.weapon.name} (${nextReload.progress}/${card.weapon.reloadSteps}${nextReload.armed ? ', armed' : ''})`;
    await execute('SHIP', subSteps, text, { message: text });
    if (approvedNegative) await logNegativeActions(text, heroes);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipStep, turnNumber, shipMode, alliances, currentTurnAlliance, execute, addError, logNegativeActions]);

  const handleCommandLoad = useCallback(async (shipId: string, cardKey: string, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    const card = shipWeaponCards(build).find(c => c.key === cardKey);
    if (!card) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only the captain or the DM can order this load.');
      return;
    }
    const heroes = shipHeroesOnCard(ship, units, cardKey);
    const captain = shipCaptainHero(ship, units);
    const fullCrew = card.weapon.grapple
      || shipCardCrewCount(ship, units, cardKey) >= Math.ceil(card.weapon.crew);
    const reload = ship.reload?.[cardKey] ?? { progress: 0, armed: false };
    const captainCardKey = captain?.shipStationKey ?? null;
    if (!captain || !captainCardKey) {
      addError('A captain is required to order the load.');
      return;
    }
    if (!effectiveIsGM && captain.team !== myTeam) {
      addError(`Only ${captain.unitName}'s player or the DM can spend the captain's action.`);
      return;
    }
    if (!card.weapon.grapple && heroes.some(hero => hero.team === captain.team)) {
      addError('A same-team hero on the weapon card controls this weapon; use Load instead.');
      return;
    }
    if (!canActOnShipCard(captain.team ?? shipOperatingTeam(ship, units, alliances), alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      return;
    }
    if (!fullCrew) {
      addError('The weapon needs its full crew to load.');
      return;
    }
    if (reload.armed || card.weapon.reloadSteps === 0) {
      addError('That weapon is already loaded.');
      return;
    }
    const remainingReload = Math.max(0, card.weapon.reloadSteps - Math.max(0, Math.floor(reload.progress ?? 0)));
    if (remainingReload <= 0) {
      addError('That weapon is already loaded.');
      return;
    }
    if (!shipCanSpendCardStep(ship, cardKey, turnNumber, shipStep, shipMode)) {
      const left = shipCardStepsRemaining(ship, cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      return;
    }
    // One reload step per command order. The Cha check waives the captain action
    // and Bridge step on success; failure spends both.
    const chaBonus = captaincyBonusFor(captain, 'cha');
    const chaRoll = chaBonus > 0 ? 1 + Math.floor(Math.random() * 20) : null;
    const chaWaived = chaRoll != null && chaRoll + chaBonus >= 15;
    const bridgeUse = chaWaived
      ? null
      : beginCardUse(ship, captainCardKey, turnNumber, shipStep, shipMode, false);
    if (!chaWaived && !bridgeUse) {
      addError('No Bridge card steps left this turn.');
      return;
    }
    if (!chaWaived && !approvedNegative && (captain.actionsAvailable ?? 0) < 1) {
      addError(`${captain.unitName} has no actions left to order the load.`);
      return;
    }
    const nextReload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
    const nextCardState = spendCardSteps(
      chaWaived ? (ship.cardState ?? {}) : bridgeUse!.next,
      cardKey,
      turnNumber,
      shipStep,
      shipMode,
      1,
    );
    const chaNote = chaRoll != null
      ? ` (Cha ${chaRoll}${signedBonus(chaBonus)} vs DC 15 ${chaWaived ? '- free order' : '- action spent'})`
      : '';
    const text = `${shipDisplayName(ship)} Command Load ${card.weapon.name} (+1, ${nextReload.progress}/${card.weapon.reloadSteps}${nextReload.armed ? ', armed' : ''})${chaNote}`;
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes: [
        { field: 'reload', from: ship.reload ?? {}, to: { ...(ship.reload ?? {}), [cardKey]: nextReload } },
        { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
      ],
    }];
    if (!chaWaived && !approvedNegative) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: captain.id,
        description: `${captain.unitName} orders ${card.weapon.name} loaded`,
        changes: [{ field: 'actionsAvailable', from: captain.actionsAvailable, to: captain.actionsAvailable - 1 }],
      });
    }
    await execute('SHIP', subSteps, text, { message: text });
    if (approvedNegative && !chaWaived) await logNegativeActions(text, [captain]);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipMode, turnNumber, shipStep, alliances, currentTurnAlliance, execute, addError, logNegativeActions]);

  /** Helmsman load order: plain cost, 1 action + Helm step + weapon step. */
  const handleHelmLoad = useCallback(async (shipId: string, cardKey: string, approvedNegative = false) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    const card = shipWeaponCards(build).find(c => c.key === cardKey);
    if (!card) return;
    const access = shipViewerAccess(ship, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only the helmsman or the DM can order this load.');
      return;
    }
    const helmsman = shipHelmsmanHero(ship, units);
    if (!helmsman) { addError('No helmsman at the Helm to order the load.'); return; }
    if (!effectiveIsGM && helmsman.team !== myTeam) {
      addError(`Only ${helmsman.unitName}'s player or the DM can spend the helmsman's action.`);
      return;
    }
    const heroes = shipHeroesOnCard(ship, units, cardKey);
    if (heroes.some(hero => hero.team === helmsman.team)) {
      addError('A same-team hero on the weapon card controls this weapon; use Load instead.');
      return;
    }
    if (!canActOnShipCard(helmsman.team ?? shipOperatingTeam(ship, units, alliances), alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      return;
    }
    if (!card.weapon.grapple && shipCardCrewCount(ship, units, cardKey) < Math.ceil(card.weapon.crew)) {
      addError('The weapon needs its full crew to load.');
      return;
    }
    const reload = ship.reload?.[cardKey] ?? { progress: 0, armed: false };
    if (reload.armed || card.weapon.reloadSteps === 0) {
      addError('That weapon is already loaded.');
      return;
    }
    if (!shipCanSpendCardStep(ship, cardKey, turnNumber, shipStep, shipMode)) {
      const left = shipCardStepsRemaining(ship, cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      return;
    }
    const helmKey = helmsman.shipStationKey;
    if (!helmKey || !shipCanSpendCardStep(ship, helmKey, turnNumber, shipStep, shipMode)) {
      addError('No Helm card step left to order the load.');
      return;
    }
    const helmUse = beginCardUse(ship, helmKey, turnNumber, shipStep, shipMode, false);
    if (!helmUse) { addError('No Helm card step left to order the load.'); return; }
    const cardUse = beginCardUse({ ...ship, cardState: helmUse.next }, cardKey, turnNumber, shipStep, shipMode, false);
    if (!cardUse) { addError('No card steps left on that card this turn.'); return; }
    const nextReload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
    const text = `${shipDisplayName(ship)} Helm Load ${card.weapon.name} (+1, ${nextReload.progress}/${card.weapon.reloadSteps}${nextReload.armed ? ', armed' : ''})`;
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes: [
        { field: 'reload', from: ship.reload ?? {}, to: { ...(ship.reload ?? {}), [cardKey]: nextReload } },
        { field: 'cardState', from: ship.cardState ?? {}, to: cardUse.next },
      ],
    }];
    if (!approvedNegative) {
      subSteps.push({
        type: 'OTHER_ACTION',
        unitId: helmsman.id,
        description: `${helmsman.unitName} orders ${card.weapon.name} loaded`,
        changes: [{ field: 'actionsAvailable', from: helmsman.actionsAvailable, to: helmsman.actionsAvailable - 1 }],
      });
    }
    await execute('SHIP', subSteps, text, { message: text });
    if (approvedNegative) await logNegativeActions(text, [helmsman]);
  }, [shipRuntime, units, myTeam, effectiveIsGM, shipMode, turnNumber, shipStep, alliances, currentTurnAlliance, execute, addError, logNegativeActions]);

  /** DM hero-less ship: the crew act as the loaders. Weapon step only. */
  const handleCrewLoad = useCallback(async (shipId: string, cardKey: string) => {
    const ship = shipRuntime.find(s => s.id === shipId);
    const build = ship?.snapshot?.build;
    if (!ship || !build) return;
    const card = shipWeaponCards(build).find(c => c.key === cardKey);
    if (!card) return;
    if (!effectiveIsGM) { addError('Only the DM can order a crew load.'); return; }
    if (units.some(u => !u.isDeleted && (u.currentUnitHp ?? 1) > 0 && u.attachedToShipId === ship.id)) {
      addError('A hero is aboard; a hero on the card must load it.');
      return;
    }
    if (shipCardCrewCount(ship, units, cardKey) < Math.ceil(card.weapon.crew)) {
      addError('The weapon needs its full crew to load.');
      return;
    }
    const reload = ship.reload?.[cardKey] ?? { progress: 0, armed: false };
    if (reload.armed || card.weapon.reloadSteps === 0) {
      addError('That weapon is already loaded.');
      return;
    }
    if (!shipCanSpendCardStep(ship, cardKey, turnNumber, shipStep, shipMode)) {
      const left = shipCardStepsRemaining(ship, cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      return;
    }
    if (!canActOnShipCard(shipOperatingTeam(ship, units, alliances), alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      return;
    }
    const nextReload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
    const nextCardState = spendCardSteps(ship.cardState, cardKey, turnNumber, shipStep, shipMode, 1);
    const text = `${shipDisplayName(ship)} crew loads ${card.weapon.name} (+1, ${nextReload.progress}/${card.weapon.reloadSteps}${nextReload.armed ? ', armed' : ''})`;
    await execute('SHIP', [{
      type: 'SHIP',
      unitId: ship.id,
      description: text,
      changes: [
        { field: 'reload', from: ship.reload ?? {}, to: { ...(ship.reload ?? {}), [cardKey]: nextReload } },
        { field: 'cardState', from: ship.cardState ?? {}, to: nextCardState },
      ],
    }], text, { message: text });
  }, [shipRuntime, units, effectiveIsGM, shipMode, turnNumber, shipStep, alliances, currentTurnAlliance, execute, addError]);

  /** One entry point for the weapon Load buttons. */
  const handlePayerLoad = useCallback((shipId: string, cardKey: string, payer: ShipActionPayer, approvedNegative = false) => {
    if (payer === 'command') return handleCommandLoad(shipId, cardKey, approvedNegative);
    if (payer === 'helm') return handleHelmLoad(shipId, cardKey, approvedNegative);
    if (payer === 'crew') return handleCrewLoad(shipId, cardKey);
    return handleWeaponLoad(shipId, cardKey, approvedNegative);
  }, [handleCommandLoad, handleHelmLoad, handleCrewLoad, handleWeaponLoad]);

  const resolveShipShot = useCallback(async (
    shipId: string,
    cardKey: string,
    targetHex: Hex,
    approvedNegative = false,
    payer: ShipActionPayer = 'local',
    deckChoice?: { kind: 'ship' } | { kind: 'hero'; heroId: string },
    objectKey?: string,
  ) => {
    const attacker = shipRuntime.find(s => s.id === shipId && !s.isDeleted);
    const stats = attacker ? effectiveShipStats(attacker, units) : null;
    const build = attacker?.snapshot?.build;
    if (!attacker?.hex || !stats || !build) return;
    const card = shipWeaponCards(build).find(c => c.key === cardKey);
    if (!card) return;
    const access = shipViewerAccess(attacker, units, myTeam, effectiveIsGM);
    if (!access.manageAllCards && !access.manageableCardKeys.includes(cardKey)) {
      addError('Only a hero on the weapon card, the captain, a helmsman (when no captain exists), or the DM can fire this weapon.');
      setShipFireMode(null);
      return;
    }
    const reload = attacker.reload?.[cardKey] ?? { progress: 0, armed: false };
    if (!reload.armed && card.weapon.reloadSteps !== 0) {
      addError('That weapon is not loaded yet.');
      setShipFireMode(null);
      return;
    }
    const payers = shipPayerHeroes(attacker, units, cardKey, payer);
    if (payer === 'crew') {
      if (!effectiveIsGM) {
        addError('Only the DM can order a crew fire.');
        setShipFireMode(null);
        return;
      }
      if (units.some(u => !u.isDeleted && (u.currentUnitHp ?? 1) > 0 && u.attachedToShipId === attacker.id)) {
        addError('A hero is aboard; a hero on the card must fire it.');
        setShipFireMode(null);
        return;
      }
    }
    if (payer !== 'crew' && payers.length === 0) {
      addError('No hero can pay for that shot.');
      setShipFireMode(null);
      return;
    }
    if ((payer === 'command' || payer === 'helm') && payers.length > 0
      && shipHeroesOnCard(attacker, units, cardKey).some(hero => hero.team === payers[0].team)) {
      addError('A same-team hero on the weapon card controls this weapon; use Fire.');
      setShipFireMode(null);
      return;
    }
    if (!effectiveIsGM && !payers.every(hero => hero.team === myTeam)) {
      addError('Only the firing hero\'s player or the DM can spend that hero\'s action.');
      setShipFireMode(null);
      return;
    }
    const actorTeam = payers[0]?.team ?? shipOperatingTeam(attacker, units, alliances);
    if (!canActOnShipCard(actorTeam, alliances, currentTurnAlliance)) {
      addError('You can only load or fire ship weapons during your alliance\'s turn.');
      setShipFireMode(null);
      return;
    }
    const objectTargetsAtHex = groundZones.filter(z =>
      z.kind === 'cargo_debris' && z.q === targetHex.q && z.r === targetHex.r && (z.hp ?? 10) > 0);
    const shipAtTargetHex = shipRuntime.find(s =>
      s.id !== shipId && !s.isDeleted && s.hex
      && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    if (objectTargetsAtHex.length > 0 && !objectKey && !deckChoice
      && (!!shipAtTargetHex || objectTargetsAtHex.length > 1)) {
      setPendingShipObjectTarget({
        shipId,
        cardKey,
        targetHex,
        payer,
        approvedNegative,
        objects: objectTargetsAtHex,
        hasShip: !!shipAtTargetHex,
      });
      setShipFireMode(null);
      return;
    }
    const cardUse = beginCardUse(attacker, cardKey, turnNumber, shipStep, shipMode, false);
    if (!cardUse) {
      const left = shipCardStepsRemaining(attacker, cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      setShipFireMode(null);
      return;
    }
    // A command/helm order also spends one step on that hero's home card.
    const homeKey = shipPayerHomeKey(attacker, units, payer);
    let homeUse: { next: ShipCardStepState; spent: boolean } | null = null;
    if (homeKey) {
      homeUse = beginCardUse({ ...attacker, cardState: cardUse.next }, homeKey, turnNumber, shipStep, shipMode, false);
      if (!homeUse) {
        addError(`No ${shipStationLabel(attacker, homeKey)} card step left to order this shot.`);
        setShipFireMode(null);
        return;
      }
    }
    const targetShip = shipRuntime.find(s =>
      s.id !== shipId && !s.isDeleted && s.hex && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
    );
    const targetUnit = units.find(u =>
      !u.isDeleted &&
      !u.attachedToUnitId &&
      !u.attachedToShipId &&
      u.hex.q === targetHex.q &&
      u.hex.r === targetHex.r,
    );
    if (!targetShip && !targetUnit) {
      addError('No target on that hex.');
      setShipFireMode(null);
      return;
    }
    // Weapon control is separate from ship control: hostility follows the firing
    // actor's side, while the target ship's side is its helmsman's. A DM (no
    // team) or an ownerless target is not treated as allied.
    const shooterAlliance = effectiveIsGM
      ? null
      : (actorTeam ? allianceOf(actorTeam, alliances) : null);
    const targetShipAlliance = targetShip ? shipOwnerAlliance(targetShip, units, alliances) : null;
    if (
      targetShip &&
      shooterAlliance !== null &&
      targetShipAlliance !== null &&
      shooterAlliance === targetShipAlliance
    ) {
      addError('Cannot fire on an allied ship.');
      setShipFireMode(null);
      return;
    }
    if (targetUnit && shooterAlliance !== null && allianceOf(targetUnit.team, alliances) === shooterAlliance) {
      addError('Cannot fire on an allied unit.');
      setShipFireMode(null);
      return;
    }
    const mode = shipAttackMode(
      hexDistance(attacker.hex, targetHex),
      card.weapon,
      card.arcs,
      attacker.hex,
      attacker.facing,
      targetHex,
      shipFiringArcs,
    );
    if (mode.mode === 'none') {
      addError(mode.reason);
      setShipFireMode(null);
      return;
    }
    // A grapple weapon is operated from the Helm/Bridge (no weapon-card crew):
    // its attack uses the best Dex actor on the controlling Helm card.
    const helmKeyForGrapple = card.weapon.grapple ? shipHelmOwner(attacker, units).cardKey : null;
    const bonus = card.weapon.grapple
      ? (helmKeyForGrapple
        ? bestShipActorBonus(attacker, helmKeyForGrapple, 'dex', units)?.bonus ?? null
        : null)
      : shipWeaponBestAttacker(attacker, cardKey, units);
    if (bonus == null) {
      addError(card.weapon.grapple
        ? 'No crew or hero is manning the Helm for the grapple.'
        : 'No PC or crew is manning that weapon.');
      setShipFireMode(null);
      return;
    }
    // Exposed Deck heroes are visible and targetable. Ask which target the shot
    // takes before any component pick or attack roll. A grapple only locks hulls,
    // so it never offers people. Allied ships never reach this point.
    const exposedDeckHeroes = targetShip ? shipExposedDeckHeroes(targetShip, units) : [];
    if (targetShip && exposedDeckHeroes.length > 0 && !deckChoice && !card.weapon.grapple) {
      setPendingShipWeaponDeck({
        shipId,
        cardKey,
        targetHex,
        payer,
        approvedNegative,
        exposedHeroes: exposedDeckHeroes,
      });
      setShipFireMode(null);
      return;
    }
    const deckTargetUnit = deckChoice?.kind === 'hero'
      ? (exposedDeckHeroes.find(h => h.id === deckChoice.heroId) ?? null)
      : null;
    if (deckChoice?.kind === 'hero' && !deckTargetUnit) {
      addError('That deck hero is no longer exposed - shot cancelled.');
      setShipFireMode(null);
      return;
    }
    const commandBonus = cardCommandBonus(attacker.cardState, cardKey, turnNumber);
    const attackBonus = bonus + (commandBonus ?? 0);
    const commandNote = commandBonus != null
      ? ` (command ${commandBonus > 0 ? '+' : ''}${commandBonus})`
      : '';
    const baseCardState = homeUse ? homeUse.next : cardUse.next;
    const nextCardState = commandBonus != null
      ? clearCardCommandBonus(baseCardState, cardKey, turnNumber)
      : baseCardState;
    const objectTarget = objectTargetsAtHex.find(z => z.key === objectKey) ?? objectTargetsAtHex[0];
    if (objectTarget && (objectKey || (!targetShip && !targetUnit))) {
      const objectAc = objectTarget.ac ?? 15;
      const objectMaxHp = objectTarget.maxHp ?? 10;
      let objectHp = objectTarget.hp ?? objectMaxHp;
      const area = (card.weapon.magicDimension ?? 0) > 0;
      const dice = resolveShipWeaponDamage(card.weapon);
      const shots = area ? 1 : Math.max(1, Math.floor(card.weapon.numberOfAttacks || 1));
      const objectDisadvantage = mode.mode === 'disadvantage';
      const rollLines: string[] = [];
      let totalDamage = 0;
      let hits = 0;
      for (let i = 0; i < shots && objectHp > 0; i += 1) {
        let hit = area;
        if (!area) {
          const roll = 1 + Math.floor(Math.random() * 20);
          const roll2 = objectDisadvantage ? 1 + Math.floor(Math.random() * 20) : null;
          const value = roll2 == null ? roll : Math.min(roll, roll2);
          hit = value === 20 || (value !== 1 && value + attackBonus >= objectAc);
          rollLines.push(`{D20${attackBonus >= 0 ? '+' : ''}${attackBonus} vs AC ${objectAc}${objectDisadvantage ? ' (disadvantage)' : ''}: ${roll2 == null ? roll : `${roll},${roll2} -> ${value}`}}`);
        }
        if (!hit) continue;
        hits += 1;
        const damageRoll = rollDamageDetailed(dice, Math.random);
        const damage = damageRoll.total;
        totalDamage += damage;
        objectHp = Math.max(0, objectHp - damage);
        rollLines.push(`${dice}: ${damageRoll.faces.join(',')} = ${damage}`);
      }
      const destroyed = objectHp <= 0;
      let nextGroundZones = destroyed
        ? groundZones.filter(z => z.key !== objectTarget.key)
        : groundZones.map(z => z.key === objectTarget.key ? { ...z, hp: objectHp } : z);
      const subSteps: SubStep[] = [{
        type: 'SHIP',
        unitId: attacker.id,
        description: `${shipDisplayName(attacker)} fired ${card.weapon.name} at floating ${objectTarget.mine ? 'mine' : 'cargo'}`,
        changes: [
          { field: 'reload', from: attacker.reload ?? {}, to: { ...(attacker.reload ?? {}), [cardKey]: fireShipWeapon() } },
          { field: 'cardState', from: attacker.cardState ?? {}, to: nextCardState },
        ],
      }];
      if (!approvedNegative) {
        for (const hero of payers) {
          subSteps.push({
            type: 'OTHER_ACTION',
            unitId: hero.id,
            description: `${hero.unitName} spent an action firing ${card.weapon.name}`,
            changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
          });
        }
      }
      let explosionNote = '';
      if (destroyed && objectTarget.mine && objectTarget.armed) {
        const spec = cargoHazardSpec(objectTarget.hazard, 0, 0);
        const exploded = rollDamageDetailed(spec.dice, Math.random);
        const raw = exploded.total;
        const shipInHex = shipRuntime.find(s =>
          !s.isDeleted && s.hex
          && s.hex.q === targetHex.q && s.hex.r === targetHex.r,
        );
        const dt = shipInHex?.snapshot?.stats?.damageThreshold ?? 15;
        const applied = spec.bypassDt ? raw : damagePastThreshold(raw, dt);
        if (shipInHex && applied > 0) {
          const hpTo = Math.max(0, shipInHex.shipHp - applied);
          subSteps.push({
            type: 'SHIP',
            unitId: shipInHex.id,
            description: `${shipDisplayName(shipInHex)} caught in the space mine blast for ${applied}`,
            changes: [
              { field: 'shipHp', from: shipInHex.shipHp, to: hpTo },
              { field: 'minHpAttained', from: shipInHex.minHpAttained, to: minHpAfterDamage(shipInHex.minHpAttained, hpTo) },
            ],
          });
        }
        explosionNote = `; mine detonated ${spec.dice}: ${exploded.faces.join(',')} = ${raw}${spec.bypassDt || applied === raw ? '' : ` (${applied} after DT ${dt})`}`;
      }
      subSteps.push({
        type: 'ZONE',
        unitId: scenarioId,
        description: `${shipDisplayName(attacker)}: floating ${objectTarget.mine ? 'mine' : 'cargo'} hit`,
        changes: [{ field: 'ground_effects', from: groundZones, to: nextGroundZones }],
      });
      const text = `${shipDisplayName(attacker)} fired ${card.weapon.name} at floating ${objectTarget.mine ? 'mine' : 'cargo'} - ${totalDamage} damage${destroyed ? ' (destroyed)' : ` (${objectHp}/${objectMaxHp} HP)`}${explosionNote}`;
      const verbose = [text, ...rollLines].join('\n');
      await execute('ATTACK', subSteps, text, { message: text, verboseMessage: verbose });
      if (approvedNegative) await logNegativeActions(text, payers);
      setShipFireMode(null);
      return;
    }
    const deckTarget = !!deckTargetUnit;
    const shotUnit = deckTargetUnit ?? targetUnit;
    // Pick the struck component before the attack roll. Card AC/DT are the
    // higher of the ship value and the catalog value, so the targeted card can
    // raise the defence (e.g. a metal-cased helm on a wooden ship). A deck hero
    // is hit directly: no component pick and no ship DT.
    let targetHitCard: ReturnType<typeof pickShipComponent> = null;
    let targetHitRoll = 0;
    let targetHitTotal = 0;
    let targetBoxState: Record<string, unknown> = {};
    if (targetShip && !deckTarget) {
      targetBoxState = { ...(targetShip.boxState ?? {}) };
      if (targetShip.snapshot?.build) {
        const cards = shipHitCards(targetShip.snapshot.build)
          .map(c => ({ ...c, tons: Math.max(0, c.tons - Number(targetBoxState[c.key] ?? 0)) }))
          .filter(c => c.tons > 0);
        const picked = pickShipComponentWithRoll(cards);
        targetHitCard = picked.card;
        targetHitRoll = picked.roll;
        targetHitTotal = picked.total;
      }
    }
    const targetAc = deckTargetUnit
      ? acVsWarMachine(deckTargetUnit, true, 2)
      : targetShip
        ? Math.max(targetShip.snapshot?.stats?.ac ?? 10, targetHitCard?.ac ?? 10)
        : (targetUnit?.currentAc ?? 10);
    const targetShipDt = targetShip && !deckTarget
      ? Math.max(targetShip.snapshot?.stats?.damageThreshold ?? 15, targetHitCard?.dt ?? 15)
      : 0;
    const firstRoll = 1 + Math.floor(Math.random() * 20);
    const secondRoll = mode.mode === 'disadvantage'
      ? 1 + Math.floor(Math.random() * 20)
      : null;
    const attackRolls = secondRoll == null ? [firstRoll] : [firstRoll, secondRoll];
    const roll = secondRoll == null ? firstRoll : Math.min(firstRoll, secondRoll);
    const hit = roll !== 1 && (roll === 20 || roll + attackBonus >= targetAc);
    const dice = resolveShipWeaponDamage(card.weapon);
    // Area ship weapons: a hit on a unit token opens the shared magic window so
    // the blast shape/rotation, affected troops and saves can be placed. A deck
    // shot places EVERY exposed deck hero in the window.
    if (shotUnit && card.weapon.magicDimension > 0 && hit) {
      magicCast.openCast({
        casterId: playerId,
        casterName: shipDisplayName(attacker),
        casterUnitId: attacker.id,
        targetUnitId: shotUnit.id,
        targetUnitName: deckTarget ? `${shipDisplayName(targetShip!)} deck` : shotUnit.unitName,
        ...(deckTarget ? {
          deckTargets: deckMagicTargets(exposedDeckHeroes),
        } : {}),
        weapon: {
          name: card.weapon.name,
          attackBonus: 0,
          damageDice: dice,
          isHealing: false,
          range: card.weapon.range,
          maxRange: card.weapon.maxRange,
          magicDimension: card.weapon.magicDimension,
          shape: card.weapon.shape,
          reach: false,
          noRetaliation: true,
          freeAction: true,
          isTwoHanded: false,
          numberOfAttacks: 1,
          onSaveHalfOrNeg: card.weapon.onSaveHalfOrNeg,
          savingThrow: card.weapon.savingThrow as SaveStat,
          saveDC: card.weapon.saveDC,
        },
        snapshot: {
          team: shotUnit.team,
          currentFormation: shotUnit.currentFormation,
          currentTroopCount: shotUnit.currentTroopCount,
          maxTroopCount: shotUnit.maxTroopCount,
          sizeCategory: shotUnit.sizeCategory,
          visualScale: shotUnit.visualScale,
          mountId: shotUnit.mountId,
          flySpeed: shotUnit.flySpeed ?? 0,
        },
        targetStats: {
          str: shotUnit.strSav ?? 0,
          dex: shotUnit.dexSav ?? 0,
          con: shotUnit.conSav ?? 0,
          int: shotUnit.intSav ?? 0,
          wis: shotUnit.wisSav ?? 0,
          cha: shotUnit.chaSav ?? 0,
        },
        maxMarkers: 1,
        shipShot: {
          shipId,
          cardKey,
          payer,
          approvedNegative,
          attackRolls,
          attackBonus,
          targetAc,
          disadvantage: mode.mode === 'disadvantage',
        },
      });
      addMessage(`${shipDisplayName(attacker)} hit ${deckTarget ? 'the deck' : shotUnit.unitName} with ${card.weapon.name} - place the ${card.weapon.magicDimension}ft blast.`);
      setShipFireMode(null);
      return;
    }
    const reloadAfter = fireShipWeapon();
    const shots = shotUnit && card.weapon.magicDimension > 0
      ? 1
      : Math.max(1, Math.floor(card.weapon.numberOfAttacks || 1));
    const shotResults: { rolls: number[]; hit: boolean; faces: number[]; damage: number; attackBonus: number }[] = [];
    for (let shotIndex = 0; shotIndex < shots; shotIndex += 1) {
      const shotBonus = shotIndex === 0 ? attackBonus : bonus;
      let rolls = attackRolls;
      let shotHit = hit;
      if (shotIndex > 0) {
        const r1 = 1 + Math.floor(Math.random() * 20);
        const r2 = mode.mode === 'disadvantage' ? 1 + Math.floor(Math.random() * 20) : null;
        rolls = r2 == null ? [r1] : [r1, r2];
        const value = r2 == null ? r1 : Math.min(r1, r2);
        shotHit = value !== 1 && (value === 20 || value + shotBonus >= targetAc);
      }
      const damageRoll = shotHit ? rollDamageDetailed(dice, Math.random) : null;
      shotResults.push({
        rolls,
        hit: shotHit,
        faces: damageRoll?.faces ?? [],
        damage: damageRoll?.total ?? 0,
        attackBonus: shotBonus,
      });
    }
    const hitShots = shotResults.filter(s => s.hit).length;
    const volleyHit = hitShots > 0;
    const penetratingShots = shotResults.filter(s => s.hit && (!targetShip || s.damage >= targetShipDt));
    const damage = penetratingShots.reduce((sum, s) => sum + s.damage, 0);
    const lastDamage = shotResults.filter(s => s.hit).at(-1)?.damage ?? 0;

    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: attacker.id,
      description: `${shipDisplayName(attacker)} fired ${card.weapon.name}`,
      changes: [
        {
          field: 'reload',
          from: attacker.reload ?? {},
          to: { ...(attacker.reload ?? {}), [cardKey]: reloadAfter },
        },
        ...(cardUse.spent || homeUse?.spent || commandBonus != null
          ? [{ field: 'cardState', from: attacker.cardState ?? {}, to: nextCardState }]
          : []),
      ],
    }];
    if (!approvedNegative) {
      for (const hero of payers) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action firing ${card.weapon.name}`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }

    let shipDeflected = !!targetShip && !deckTarget && volleyHit && penetratingShots.length === 0;
    let grappleLocked = false;
    let damageDetails = '';
    const verboseExtra: string[] = [];
    if (penetratingShots.length > 0 && targetShip && !deckTarget) {
      shipDeflected = false;
      {
        const nextBox = { ...targetBoxState };
        let componentTons = 0;
        let remainingTons = targetHitCard?.tons ?? 0;
        for (const shot of penetratingShots) {
          if (!targetHitCard) break;
          const tons = cappedComponentTons(remainingTons, shot.damage);
          remainingTons = Math.max(0, remainingTons - tons);
          componentTons += tons;
        }
        if (targetHitCard && componentTons > 0) {
          nextBox[targetHitCard.key] = Number(nextBox[targetHitCard.key] ?? 0) + componentTons;
        }
        const cardDestroyed = !!targetHitCard && componentTons >= targetHitCard.tons;

        // Crew targets are independent of component tons: one 1..maxTargets
        // roll, capped by the living occupants on the struck card.
        let nextCrewState = { ...(targetShip.crewState ?? {}) };
        let nextStations = { ...(targetShip.stations ?? {}) };
        const crewHitNames: string[] = [];
        const crewKills: string[] = [];
        const crewSteps: SubStep[] = [];
        const crewRolls: { roll: number; hits: number; available: number }[] = [];
        const heroHp: Record<string, number> = {};
        const crewMaxTargets = Math.max(0, Math.floor(card.weapon.maxTargets || 0));
        if (crewMaxTargets > 0 && targetHitCard) {
          for (const shot of penetratingShots) {
            const crewUnits = Object.keys(heroHp).length === 0
              ? units
              : units.map(u => heroHp[u.id] != null ? { ...u, currentUnitHp: heroHp[u.id] } : u);
            const crewShip = { ...targetShip, crewState: nextCrewState, stations: nextStations };
            const targets = shipCardCrewTargets(crewShip, crewUnits, targetHitCard.key);
            if (targets.length === 0) {
              crewRolls.push({ roll: 0, hits: 0, available: 0 });
              break;
            }
            const roll = rollMaxTargets(crewMaxTargets, Math.random);
            const count = Math.min(roll, targets.length);
            const picked = pickDistinct(targets, count, Math.random);
            crewRolls.push({ roll, hits: picked.length, available: targets.length });
            if (picked.length === 0) continue;
            const station = nextStations[targetHitCard.key];
            if (station) {
              nextStations[targetHitCard.key] = { ...station, crewIds: [...(station.crewIds ?? [])] };
            }
            for (const target of picked) {
              crewHitNames.push(target.name);
              if (target.kind === 'crew') {
                const hp = Math.max(0, target.hp - shot.damage);
                nextCrewState[target.id] = {
                  ...(nextCrewState[target.id] ?? { hp: target.hp }),
                  hp,
                  dead: hp <= 0,
                  ...(hp <= 0 ? { station: null } : {}),
                };
                if (hp <= 0) {
                  crewKills.push(target.name);
                  const s = nextStations[targetHitCard.key];
                  if (s) s.crewIds = (s.crewIds ?? []).filter(id => id !== target.id);
                }
              } else {
                const hero = crewUnits.find(u => u.id === target.id);
                if (!hero) continue;
                const fromHp = hero.currentUnitHp ?? 1;
                const hp = Math.max(0, fromHp - shot.damage);
                heroHp[hero.id] = hp;
                if (hp <= 0) crewKills.push(target.name);
                crewSteps.push({
                  type: 'DAMAGE',
                  unitId: hero.id,
                  description: `${hero.unitName} wounded aboard ${shipDisplayName(targetShip)}`,
                  changes: [{ field: 'currentUnitHp', from: fromHp, to: hp }],
                });
              }
            }
          }
        }

        if (cardDestroyed && targetHitCard) {
          crewSteps.push(...clearDestroyedCardOccupants(
            targetShip,
            targetHitCard.key,
            units,
            nextStations,
            nextCrewState,
          ));
        }

        // Cargo: effective capacity is the hold minus every destroyed Cargo
        // card box (cumulative across hits). Each cargo ton rolls one box from
        // the shrinking pool.
        let nextSnapshot = targetShip.snapshot;
        let nextLoadedCargo = targetShip.loadedCargo ?? 0;
        let cargoLost = '';
        let cargoDebrisChanged = false;
        let addedBarrels = 0;
        let nextGroundZones = groundZones;
        if (
          targetHitCard?.name === 'Cargo'
          && componentTons > 0
          && targetShip.snapshot?.build
        ) {
          const build = targetShip.snapshot.build;
          const manifest = normalizeCargoManifest(build.manifest ?? targetShip.snapshot.template.manifest ?? []);
          const capacity = computeCargoCapacity(build);
          const destroyedBefore = Number(targetBoxState[targetHitCard.key] ?? 0);
          const effectiveCapacity = Math.max(0, capacity - destroyedBefore);
          const boxes = packCargoBoxes(manifest, effectiveCapacity);
          const destroyedBoxes = rollDestroyedCargoBoxes(boxes, componentTons, Math.random);
          const result = removeCargoBoxes(manifest, destroyedBoxes);
          const manifestMass = cargoManifestMass(result.items);
          const nextBuild = {
            ...build,
            manifest: result.items,
            performanceMass: Math.max(1, build.totalMass - capacity + manifestMass),
          };
          nextSnapshot = {
            ...targetShip.snapshot,
            template: { ...targetShip.snapshot.template, manifest: result.items },
            build: nextBuild,
            stats: computeShipBuild(nextBuild),
          };
          nextLoadedCargo = manifestMass;
          cargoLost = cargoDamageSummary(result.destroyedItems);
          const destroyedWithCargo = result.destroyedBoxes.filter(items => items.length > 0);
          addedBarrels = destroyedWithCargo.length;
          if (targetShip.hex && result.destroyedItems.length > 0) {
            const hex = targetShip.hex;
            const destroyedCargo = result.destroyedItems.filter(item => item.category !== 'space_mine');
            const destroyedMines = result.destroyedItems.filter(item => item.category === 'space_mine');
            const existing = groundZones.filter(z =>
              z.kind === 'cargo_debris' && !z.mine && z.q === hex.q && z.r === hex.r);
            const cargoBoxCount = result.destroyedBoxes
              .filter(items => items.some(item => item.category !== 'space_mine')).length;
            addedBarrels = cargoBoxCount;
            const kept = groundZones.filter(z => !(z.kind === 'cargo_debris' && !z.mine && z.q === hex.q && z.r === hex.r));
            const next: GroundEffect[] = [...kept];
            if (destroyedCargo.length > 0) {
              next.push({
                key: existing[0]?.key ?? newEffectKey(),
                q: hex.q,
                r: hex.r,
                name: 'Floating cargo barrel',
                color: '#b45309',
                kind: 'cargo_debris',
                transparentBackground: true,
                layer: 'above',
                elevation: existing[0]?.elevation ?? cargoDebrisElevation(hex, shipMode, structures, structureTemplates),
                zIndex: existing[0]?.zIndex ?? 50,
                duration: 0,
                turnsLeft: 0,
                permanent: true,
                cargo: mergeCargoItems([
                  ...existing.flatMap(z => z.cargo ?? []),
                  ...destroyedCargo,
                ]),
                barrelCount: existing.reduce((sum, z) => sum + Math.max(1, Number(z.barrelCount ?? 1)), 0)
                  + cargoBoxCount,
                salvageFraction: 0.5,
                ac: 15,
                hp: existing[0]?.hp ?? 10,
                maxHp: existing[0]?.maxHp ?? 10,
              });
            }
            const mineElevation = existing[0]?.elevation ?? cargoDebrisElevation(hex, shipMode, structures, structureTemplates);
            for (const mine of destroyedMines) {
              const count = Math.max(1, Math.round(mine.quantity));
              for (let i = 0; i < count; i += 1) {
                next.push(spaceMineZone(hex, mineElevation, [{ ...mine, quantity: 1 }], 0.5));
              }
            }
            nextGroundZones = next;
            cargoDebrisChanged = true;
          }
        }

        const newHp = shipHullDestroyed(targetShip.snapshot, nextBox)
          ? 0
          : Math.max(0, targetShip.shipHp - damage);
        const changes: { field: string; from: unknown; to: unknown }[] = [
          { field: 'shipHp', from: targetShip.shipHp, to: newHp },
          {
            field: 'minHpAttained',
            from: targetShip.minHpAttained,
            to: minHpAfterDamage(targetShip.minHpAttained, newHp),
          },
          { field: 'boxState', from: targetShip.boxState ?? {}, to: nextBox },
        ];
        if (crewHitNames.length > 0 || cardDestroyed) {
          changes.push(
            { field: 'crewState', from: targetShip.crewState ?? {}, to: nextCrewState },
            { field: 'stations', from: targetShip.stations ?? {}, to: nextStations },
          );
        }
        if (nextSnapshot !== targetShip.snapshot) {
          changes.push(
            { field: 'snapshot', from: targetShip.snapshot, to: nextSnapshot },
            { field: 'loadedCargo', from: targetShip.loadedCargo ?? 0, to: nextLoadedCargo },
          );
        }
        subSteps.push({
          type: 'SHIP',
          unitId: targetShip.id,
          description: `${shipDisplayName(targetShip)} took ${damage}${targetHitCard ? ` (${targetHitCard.name})` : ''}`,
          changes,
          payload: { killerUnitId: attacker.id, victimLevel: 0 },
        });
        subSteps.push(...crewSteps);
        if (cargoDebrisChanged) {
          subSteps.push({
            type: 'ZONE',
            unitId: scenarioId,
            description: `${shipDisplayName(targetShip)}: floating cargo barrels`,
            changes: [{
              field: 'ground_effects',
              from: groundZones,
              to: nextGroundZones,
            }],
          });
        }

        const details: string[] = [];
        if (componentTons > 0 && targetHitCard) {
          details.push(`${componentTons} ${targetHitCard.name} box${componentTons === 1 ? '' : 'es'} destroyed`);
        }
        if (cardDestroyed && targetHitCard) {
          details.push(`${targetHitCard.name} card destroyed - crew and heroes removed`);
        }
        if (crewHitNames.length > 0) {
          details.push(`${crewHitNames.length} crew hit${crewKills.length > 0 ? ` (${crewKills.join(', ')} killed)` : ''}`);
        }
        if (cargoLost) details.push(`cargo lost: ${cargoLost}`);
        if (addedBarrels > 0) {
          details.push(`${addedBarrels} floating barrel${addedBarrels === 1 ? '' : 's'}`);
        }
        damageDetails = details.length > 0 ? ` - ${details.join('; ')}` : '';
        if (componentTons > 0 && targetHitCard) {
          verboseExtra.push(`${componentTons} ${targetHitCard.name} box${componentTons === 1 ? '' : 'es'} destroyed;`);
        }
        if (cardDestroyed && targetHitCard) {
          verboseExtra.push(`${targetHitCard.name} card destroyed - crew and heroes removed;`);
        }
        for (const crewRoll of crewRolls) {
          const hitNames = crewHitNames.length > 0 ? ` (${crewHitNames.join(', ')})` : '';
          const killed = crewKills.length > 0 ? ` ${crewKills.length} killed` : '';
          verboseExtra.push(`${formatShipMaxTargetDetail(card.weapon.maxTargets, crewRoll.roll, crewRoll.hits, crewRoll.available)}${hitNames}${killed}`);
        }
        if (cargoLost) verboseExtra.push(`cargo lost: ${cargoLost}`);
        if (addedBarrels > 0) {
          verboseExtra.push(`floating barrels: ${addedBarrels}`);
        }
      }
    } else if (volleyHit && shotUnit) {
      const newHp = Math.max(0, shotUnit.currentUnitHp - damage);
      const troops = Math.ceil(newHp / Math.max(1, shotUnit.troopHp));
      subSteps.push({
        type: 'DAMAGE',
        unitId: shotUnit.id,
        description: `${shotUnit.unitName} took ${damage}`,
        changes: [
          { field: 'currentUnitHp', from: shotUnit.currentUnitHp, to: newHp },
          { field: 'currentTroopCount', from: shotUnit.currentTroopCount, to: troops },
        ],
        payload: { killerUnitId: attacker.id, victimLevel: shotUnit.level },
      });
    }

    // A grapple weapon locks both ships only when the hit penetrates DT and the
    // target survives. (Piercing/blunt ram locks are handled by the ram resolver.)
    if (card.weapon.grapple && targetShip && !deckTarget && penetratingShots.length > 0
      && targetShip.shipHp - damage > 0) {
      grappleLocked = true;
      subSteps.push({
        type: 'SHIP',
        unitId: targetShip.id,
        description: `${shipDisplayName(targetShip)} locked by a grapple`,
        changes: stoppedShipChanges(targetShip, shipMode, units),
      });
      subSteps.push({
        type: 'SHIP',
        unitId: attacker.id,
        description: `${shipDisplayName(attacker)} grapple lock`,
        changes: [
          { field: 'locks', from: attacker.locks ?? [], to: addShipLock(attacker, targetShip.id, 'grapple') },
          ...stoppedShipChanges(attacker, shipMode, units),
        ],
      });
    }

    const targetName = deckTargetUnit
      ? `${deckTargetUnit.unitName} (deck)`
      : targetShip
        ? shipDisplayName(targetShip)
        : (shotUnit?.unitName ?? 'target');
    const hitComponent = targetShip && !deckTarget && volleyHit
      ? ` (${targetHitCard?.name ?? 'no component'})`
      : '';
    const shotWord = hitShots > 1 ? ` ${hitShots} times` : '';
    if (targetShip && !deckTarget && targetShip.shipHp - damage <= 0) {
      subSteps.push(...lockClearStepsForDestroyed(targetShip, shipRuntime));
    }
    const lockNote = grappleLocked ? '; both ships locked (grapple, anchor) and movement set to 0' : '';
    const text = (volleyHit
      ? targetShip && shipDeflected
        ? `${shipDisplayName(attacker)} hit ${targetName} with ${card.weapon.name}${shotWord} for ${lastDamage}${hitComponent} deflected, no damage`
        : `${shipDisplayName(attacker)} hit ${targetName} with ${card.weapon.name}${shotWord} for ${damage}${hitComponent}${damageDetails}`
      : `${shipDisplayName(attacker)} missed ${targetName} with ${card.weapon.name}`) + lockNote;
    const verboseHeader = volleyHit && targetShip && !deckTarget
      ? shipDeflected
        ? `${shipDisplayName(attacker)} hit ${targetName} with ${card.weapon.name} hit ${targetHitCard?.name ?? 'no component'} - deflected`
        : `${shipDisplayName(attacker)} hit ${targetName} with ${card.weapon.name} hit ${targetHitCard?.name ?? 'no component'}`
      : text;
    const verboseLines = [verboseHeader];
    if (targetShip && targetHitCard && !deckTarget) {
      verboseLines.push(`component roll {1d${targetHitTotal}: ${targetHitRoll}} -> ${targetHitCard.name} (${targetHitCard.tons} box${targetHitCard.tons === 1 ? '' : 'es'})`);
    }
    shotResults.forEach((shot, index) => {
      verboseLines.push(
        `shot ${index + 1}: ${formatShipAttackDetail(
          shot.rolls,
          shot.attackBonus,
          targetAc,
          mode.mode === 'disadvantage',
        )}`,
      );
      if (!shot.hit) {
        verboseLines.push(`shot ${index + 1}: miss`);
      } else if (targetShip && shot.damage < targetShipDt) {
        verboseLines.push(`shot ${index + 1}: ${formatShipDamageDetail(dice, shot.faces, shot.damage)} deflected by damage threshold ${targetShipDt}`);
      } else {
        verboseLines.push(`shot ${index + 1}: ${formatShipDamageDetail(dice, shot.faces, shot.damage)}`);
      }
    });
    if (commandBonus != null) {
      verboseLines.push(`command bonus ${commandBonus > 0 ? '+' : ''}${commandBonus}`);
    }
    if (volleyHit) {
      verboseLines.push(...verboseExtra);
    } else {
      verboseLines.push('outcome: miss');
    }
    if (grappleLocked) verboseLines.push('grapple lock: both ships movement set to 0 (anchor)');
    const verbose = verboseLines.join('\n');
    await execute('ATTACK', subSteps, text, { message: text, verboseMessage: verbose });
    if (approvedNegative) await logNegativeActions(text, payers);
    setShipFireMode(null);
  }, [shipRuntime, units, myTeam, effectiveIsGM, turnNumber, shipStep, shipMode, shipFiringArcs, alliances, currentTurnAlliance, execute, addError, logNegativeActions, groundZones, scenarioId, structures, structureTemplates]);

  /** Resolve a ship area window (shared magic channel) through the ship flow. */
  const resolveShipAreaCast = useCallback(async (cast: MagicCastState) => {
    const shot = cast.shipShot;
    if (!shot) return;
    const attacker = shipRuntime.find(s => s.id === shot.shipId && !s.isDeleted);
    const target = units.find(u => u.id === cast.targetUnitId && !u.isDeleted);
    const build = attacker?.snapshot?.build;
    if (!attacker || !target || !build) {
      addError('Ship or target is no longer on the map - area shot cancelled.');
      magicCast.cancelCast();
      return;
    }
    const card = shipWeaponCards(build).find(c => c.key === shot.cardKey);
    if (!card) {
      addError('That weapon card is gone - area shot cancelled.');
      magicCast.cancelCast();
      return;
    }
    const marker = cast.markers[0];
    const affected = marker?.affectedCount ?? 0;
    if (affected <= 0) {
      addError('Place the blast over at least one troop.');
      return;
    }
    const cardUse = beginCardUse(attacker, shot.cardKey, turnNumber, shipStep, shipMode, false);
    if (!cardUse) {
      const left = shipCardStepsRemaining(attacker, shot.cardKey, turnNumber);
      addError(left > 0
        ? 'That card already acted this ship step; it can act again next step.'
        : 'No card steps left on that card this turn.');
      magicCast.cancelCast();
      return;
    }
    const homeKey = shipPayerHomeKey(attacker, units, shot.payer);
    let homeUse: { next: ShipCardStepState; spent: boolean } | null = null;
    if (homeKey) {
      homeUse = beginCardUse({ ...attacker, cardState: cardUse.next }, homeKey, turnNumber, shipStep, shipMode, false);
      if (!homeUse) {
        addError(`No ${shipStationLabel(attacker, homeKey)} card step left to order this shot.`);
        magicCast.cancelCast();
        return;
      }
    }
    // Deck area window: every exposed hero in the blast is resolved separately.
    if (cast.deckTargets?.length) {
      const noSave = cast.saveStat === 'none';
      const profiles = cast.deckTargets.flatMap(entry => {
        const hero = units.find(u => u.id === entry.unitId && !u.isDeleted);
        if (!hero) return [];
        const flags = saveRollFlags(hero);
        const saveMode: 'advantage' | 'disadvantage' | 'normal' = flags.advantage && !flags.disadvantage
          ? 'advantage'
          : flags.disadvantage && !flags.advantage ? 'disadvantage' : 'normal';
        const saveBonus = (noSave ? 0 : (entry.stats[cast.saveStat.toLowerCase() as keyof typeof entry.stats] ?? 0))
          + effectSaveBonus(hero)
          + heroAuraBonus(hero, units, alliances).save;
        return [{
          unitId: entry.unitId,
          name: hero.unitName,
          saveBonus,
          saveMode,
          troopHp: hero.troopHp,
          currentUnitHp: hero.currentUnitHp,
          currentTroopCount: hero.currentTroopCount,
          level: hero.level,
        }];
      });
      const deckWeaponDice = resolveShipWeaponDamage(card.weapon);
      const deckDamage = resolveDeckHeroDamage({
        markers: cast.markers,
        profiles,
        damageDice: deckWeaponDice,
        saveDC: cast.saveDC,
        halfOnSave: cast.halfOnSave,
        noSave,
        killerUnitId: attacker.id,
        label: card.weapon.name,
        rng: Math.random,
      });
      const { lines, totalBase, totalDamage, downed, saved, failed } = deckDamage;
      if (lines.length === 0) {
        addError('Place the blast over at least one exposed deck hero.');
        return;
      }
      const payers = shipPayerHeroes(attacker, units, shot.cardKey, shot.payer);
      const pendingBonus = cardCommandBonus(attacker.cardState, shot.cardKey, turnNumber);
      const baseCardState = homeUse ? homeUse.next : cardUse.next;
      const nextCardState = pendingBonus != null
        ? clearCardCommandBonus(baseCardState, shot.cardKey, turnNumber)
        : baseCardState;
      const subSteps: SubStep[] = [{
        type: 'SHIP',
        unitId: attacker.id,
        description: `${shipDisplayName(attacker)} fired ${card.weapon.name}`,
        changes: [
          {
            field: 'reload',
            from: attacker.reload ?? {},
            to: { ...(attacker.reload ?? {}), [shot.cardKey]: fireShipWeapon() },
          },
          ...(cardUse.spent || homeUse?.spent || pendingBonus != null
            ? [{ field: 'cardState', from: attacker.cardState ?? {}, to: nextCardState }]
            : []),
        ],
      }];
      if (!shot.approvedNegative) {
        for (const hero of payers) {
          subSteps.push({
            type: 'OTHER_ACTION',
            unitId: hero.id,
            description: `${hero.unitName} spent an action firing ${card.weapon.name}`,
            changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
          });
        }
      }
      subSteps.push(...deckDamage.steps);
      const desc = `${shipDisplayName(attacker)} hit the deck with ${card.weapon.name} - ${lines.join(', ')}`;
      const verbose = [
        desc,
        formatShipAttackDetail(shot.attackRolls, shot.attackBonus, shot.targetAc, shot.disadvantage),
        formatDeckMagicDetail(deckDamage.details, deckWeaponDice, cast.saveDC, noSave),
      ].join('\n');
      await execute('ATTACK', subSteps, desc, { message: desc, verboseMessage: verbose });
      if (shot.approvedNegative) await logNegativeActions(desc, payers);
      magicCast.sendResolve({
        baseDamage: totalBase,
        totalDamage,
        troopsKilled: downed.size,
        newHp: 0,
        savedCount: saved.size,
        failedCount: failed.size,
        description: desc,
      });
      return;
    }

    const noSave = cast.saveStat === 'none';
    const flags = saveRollFlags(target);
    const saveMode: 'advantage' | 'disadvantage' | 'normal' = flags.advantage && !flags.disadvantage
      ? 'advantage'
      : flags.disadvantage && !flags.advantage ? 'disadvantage' : 'normal';
    const saveBonus = (noSave ? 0 : (cast.targetStats[cast.saveStat.toLowerCase() as keyof typeof cast.targetStats] ?? 0))
      + effectSaveBonus(target)
      + heroAuraBonus(target, units, alliances).save;
    const damageDice = resolveShipWeaponDamage(card.weapon);
    const result = resolveSpellDamage({
      damageDice,
      saveBonus,
      saveDC: cast.saveDC,
      halfOnSave: cast.halfOnSave,
      noSave,
      affectedCount: affected,
      troopHp: target.troopHp,
      saveMode,
      rng: Math.random,
    });
    const newHp = Math.max(0, target.currentUnitHp - result.totalDamage);
    const newTroops = Math.max(0, Math.ceil(newHp / Math.max(1, target.troopHp)));
    const troopsKilled = Math.max(0, target.currentTroopCount - newTroops);
    const payers = shipPayerHeroes(attacker, units, shot.cardKey, shot.payer);
    const pendingBonus = cardCommandBonus(attacker.cardState, shot.cardKey, turnNumber);
    const baseCardState = homeUse ? homeUse.next : cardUse.next;
    const nextCardState = pendingBonus != null
      ? clearCardCommandBonus(baseCardState, shot.cardKey, turnNumber)
      : baseCardState;
    const subSteps: SubStep[] = [{
      type: 'SHIP',
      unitId: attacker.id,
      description: `${shipDisplayName(attacker)} fired ${card.weapon.name}`,
      changes: [
        {
          field: 'reload',
          from: attacker.reload ?? {},
          to: { ...(attacker.reload ?? {}), [shot.cardKey]: fireShipWeapon() },
        },
        ...(cardUse.spent || homeUse?.spent || pendingBonus != null
          ? [{ field: 'cardState', from: attacker.cardState ?? {}, to: nextCardState }]
          : []),
      ],
    }];
    if (!shot.approvedNegative) {
      for (const hero of payers) {
        subSteps.push({
          type: 'OTHER_ACTION',
          unitId: hero.id,
          description: `${hero.unitName} spent an action firing ${card.weapon.name}`,
          changes: [{ field: 'actionsAvailable', from: hero.actionsAvailable, to: hero.actionsAvailable - 1 }],
        });
      }
    }
    subSteps.push({
      type: 'DAMAGE',
      unitId: target.id,
      description: `${target.unitName} took ${result.totalDamage} from ${card.weapon.name}`,
      changes: [
        { field: 'currentUnitHp', from: target.currentUnitHp, to: newHp },
        { field: 'currentTroopCount', from: target.currentTroopCount, to: newTroops },
      ],
      payload: { killerUnitId: attacker.id, victimLevel: target.level },
    });
    const desc = `${shipDisplayName(attacker)} hit ${target.unitName} with ${card.weapon.name} - 1 blast, ${affected} troop${affected === 1 ? '' : 's'} caught, ${result.totalDamage} damage (${troopsKilled} killed)`;
    const verbose = [
      desc,
      formatShipAttackDetail(
        shot.attackRolls,
        shot.attackBonus,
        shot.targetAc,
        shot.disadvantage,
      ),
      formatSpellRollLine(result, cast.saveDC),
    ].join('\n');
    await execute('ATTACK', subSteps, desc, { message: desc, verboseMessage: verbose });
    if (shot.approvedNegative) await logNegativeActions(desc, payers);
    magicCast.sendResolve({
      baseDamage: result.baseDamage,
      totalDamage: result.totalDamage,
      troopsKilled,
      newHp,
      savedCount: result.perTroop.filter(t => t.success).length,
      failedCount: result.perTroop.filter(t => !t.success).length,
      description: desc,
    });
  }, [shipRuntime, units, alliances, magicCast, turnNumber, shipStep, shipMode, execute, addError, logNegativeActions]);

  const tryShipFire = useCallback((hex: Hex): boolean => {
    if (!shipFireMode) return false;
    void resolveShipShot(shipFireMode.shipId, shipFireMode.cardKey, hex, shipFireMode.approvedNegative, shipFireMode.payer);
    return true;
  }, [shipFireMode, resolveShipShot]);

  // Player door toggle: command-logged (undo/realtime ride the STRUCTURE sub-step).
  const toggleStructureDoor = useCallback(async (key: string, open: boolean) => {
    const inst = structures[key];
    if (!inst) return;
    const t = structureTemplates[inst.templateId];
    const to = { ...inst, open };
    const label = `${t?.name ?? 'Structure'} ${open ? 'opened' : 'closed'}`;
    await execute('STRUCTURE', [{
      type: 'STRUCTURE',
      description: label,
      unitId: scenarioId,
      changes: [{ field: 'structures', key, from: inst, to }],
    }], label);
  }, [structures, structureTemplates, execute, scenarioId]);

  // ---- Structure brush (GM live edit) ----
  // Structure placement/removal/edit ride the STRUCTURE command (server merges
  // { key, from, to } into scenario_runtime_map_data.structures), so they are undoable
  // and appear in replay. A null `to` deletes the key; null `from` places it.
  const structureCommand = useCallback(async (key: string, from: StructureInstance | null, to: StructureInstance | null, description: string) => {
    return execute('STRUCTURE', [{
      type: 'STRUCTURE',
      description,
      unitId: scenarioId,
      changes: [{ field: 'structures', key, from, to }],
    }], description);
  }, [execute, scenarioId]);

  const placeStructureCommand = useCallback(async (key: string, inst: StructureInstance) => {
    const t = structureTemplates[inst.templateId];
    await structureCommand(key, null, inst, `${t?.name ?? 'Structure'} placed at ${key}`);
  }, [structureTemplates, structureCommand]);

  const editStructureCommand = useCallback(async (key: string, next: StructureInstance, description = 'Structure updated') => {
    const from = structures[key];
    if (!from) return;
    await structureCommand(key, from, next, description);
  }, [structures, structureCommand]);

  const removeStructureCommand = useCallback(async (key: string) => {
    const from = structures[key];
    if (!from) return;
    const t = structureTemplates[from.templateId];
    await structureCommand(key, from, null, `${t?.name ?? 'Structure'} removed at ${key}`);
  }, [structures, structureTemplates, structureCommand]);

  const paintStructureEdge = useCallback(async (q: number, r: number, dir: number) => {
    if (!structurePaletteId) return;
    const ref = edgeRef(q, r, dir);
    const existing = structures[ref.key];
    if (!existing) {
      const snapshot = structureTemplateLibrary[structurePaletteId];
      await placeStructureCommand(ref.key, { templateId: structurePaletteId, ...(snapshot ? { template: snapshot } : {}) });
      setSelectedStructureKey(ref.key);
      return;
    }
    if (selectedStructureKey === ref.key) {
      const t = structureTemplates[existing.templateId];
      if (edgeShowsLadder(existing, t)) {
        // Stairs edge: flip only the ladder's lean (the wall face stays as placed).
        const effSide = existing.ladderSide
          ?? (structureSurfaceAt({ q: ref.bq, r: ref.br }, structures, structureTemplates)
              >= structureSurfaceAt({ q: ref.aq, r: ref.ar }, structures, structureTemplates) ? 'b' : 'a');
        await editStructureCommand(ref.key, { ...existing, ladderSide: effSide === 'a' ? 'b' : 'a' }, 'Stairs direction flipped');
        return;
      }
      const outside = (existing.outside ?? 'a') === 'a' ? 'b' : 'a';
      await editStructureCommand(ref.key, { ...existing, outside }, 'Battlement side flipped');
      return;
    }
    setSelectedStructureKey(ref.key);
  }, [structures, structurePaletteId, selectedStructureKey, placeStructureCommand, editStructureCommand]);

  const paintStructureHex = useCallback(async (q: number, r: number) => {
    if (!structurePaletteId) return;
    const key = `${q},${r}`;
    if (!structures[key]) {
      const snapshot = structureTemplateLibrary[structurePaletteId];
      await placeStructureCommand(key, { templateId: structurePaletteId, ...(snapshot ? { template: snapshot } : {}) });
    }
    setSelectedStructureKey(key);
  }, [structures, structurePaletteId, structureTemplateLibrary, placeStructureCommand]);

  const clearStructureKey = useCallback(async (key: string) => {
    if (!structures[key]) return;
    setSelectedStructureKey(sel => (sel === key ? null : sel));
    await removeStructureCommand(key);
  }, [structures, removeStructureCommand]);

  const patchScenarioStructure = useCallback(async (patch: { hp?: number; doorHp?: number; outside?: 'a' | 'b'; open?: boolean; modifiers?: any[] }) => {
    if (!selectedStructureKey) return;
    const inst = structures[selectedStructureKey];
    if (!inst) return;
    const next: StructureInstance = { ...inst };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete (next as any)[k];
      else (next as any)[k] = v;
    }
    await editStructureCommand(selectedStructureKey, next);
  }, [structures, selectedStructureKey, editStructureCommand]);

  // Edit any placed structure instance by key (Shift + double-click modal).
  const patchStructureAt = useCallback(async (key: string, patch: StructureInstancePatch) => {
    const inst = structures[key];
    if (!inst) return;
    const next: StructureInstance = { ...inst };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete (next as any)[k];
      else (next as any)[k] = v;
    }
    await editStructureCommand(key, next);
  }, [structures, editStructureCommand]);

  // "Other Action..." (hero roleplay): spend 1 action; the table resolves it by
  // hand. Zero actions -> the standard soft-enforcement confirm.
  const [otherActionHero, setOtherActionHero] = useState<Unit | null>(null);
  const handleOtherAction = useCallback((hero: Unit) => {
    if (freeMove || (hero.actionsAvailable ?? 0) >= 1) void otherAction(hero);
    else setOtherActionHero(hero);
  }, [freeMove, otherAction]);
  const confirmOtherAction = useCallback(async () => {
    const hero = otherActionHero;
    setOtherActionHero(null);
    if (!hero || controlsLocked) return;
    await otherAction(hero);
    addError(`${hero.unitName} used an Other Action with no actions left - over budget`);
  }, [otherActionHero, controlsLocked, otherAction, addError]);

  // Keep the engine's zone list in sync so landing on an 'entry' zone deals damage.
  useEffect(() => {
    syncZoneEffects(effectiveZones);
  }, [effectiveZones, syncZoneEffects]);

  const {
    reactionOffers,
    setReactionOffers,
    reactionMode,
    setReactionMode,
    pendingReactionChoice,
    setPendingReactionChoice,
    requestReactionAttack,
    confirmReactionChoice,
    cancelReactionChoice,
    reactionFormationPicker,
    setReactionFormationPicker,
    bowBlinkOn,
    offerReactionsFor,
    pruneReactionOffers,
    handleReactionMove,
    performReactionFormation,
    endReaction,
  } = useReactionActions({
    units,
    displayUnits,
    displayAlliances,
    alliances,
    formationsMap,
    sizeCategories,
    archerReactionEnabled,
    freeMove,
    execute,
    addMessage,
    addError,
    unitMaxMP,
    flashRangeViolation,
    canAttackTarget: canAttackInFog,
    terrainCosts: zoneMpCosts,
    walls,
    structures,
    structureTemplates,
    groundZones: effectiveZones,
    threatShips,
    shipObstacles,
    magicCast,
    playerId,
    playerName,
    gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
  });

  // A reaction that opened the spell window ends the locked reaction session once
  // the cast resolves.
  useEffect(() => {
    const c = magicCast.cast;
    if (reactionMode && c?.reaction && c.resolved) endReaction();
  }, [magicCast.cast, reactionMode, endReaction]);

  // Wall edge under the pointer while dragging a unit (drag-to-attack hint).
  const [hoveredWallEdge, setHoveredWallEdge] = useState<EdgeRef | null>(null);
  // Hex structure under the pointer while Shift-dragging a unit (overlay hint).
  const [hoveredStructureHex, setHoveredStructureHex] = useState<Hex | null>(null);
  /** Ground attacker vs a garrison on a higher structure top: Climb & attack / Attack. */
  const [pendingClimbAttack, setPendingClimbAttack] = useState<{ attackerId: string; targetId: string; garrison: string } | null>(null);
  // Target-filter modes (first pressed wins, read live): Shift/1 -> structure
  // (only structures targetable, all unit tokens hidden), Space/2 -> ground (only
  // elevation-0 units), 3 -> air (only elevation>0 units, aerial offset cancelled).
  const [heldFilterIds, setHeldFilterIds] = useState<string[]>([]);
  const targetFilter: TargetFilter = heldFilterIds.length ? FILTER_KIND[heldFilterIds[0]] : null;
  // Hex/edge info-hover (structure + effect tooltip), from useHexGrid.
  const [infoHover, setInfoHover] = useState<{ kind: 'hex' | 'edge'; hex?: Hex; edge?: EdgeRef; x: number; y: number } | null>(null);

  // --- Tooltip lifecycle (design rule) --------------------------------------
  // A tooltip shows ONLY on idle hover. Any key press, pointer-down, drag or
  // opened modal dismisses it - it must never linger over a drag or another
  // window. EXCEPTION: the target-filter modifiers (Shift/Space/1/2/3) do NOT
  // dismiss, since they gate hovering and their per-mode tooltip must show.
  // `dismissTooltips` is the single clear used by every suppression point
  // (mouse-leave, modals, and the global key/pointer listeners).
  const dismissTooltips = useCallback(() => {
    setHoveredUnit(null);
    setTooltipPos(null);
    setInfoHover(null);
  }, []);
  const dismissUnitTooltip = useCallback(() => {
    setHoveredUnit(null);
    setTooltipPos(null);
  }, []);

  useEffect(() => {
    // The target-filter modifiers (Shift/Space/1/2/3) must NOT dismiss - they gate
    // hovering/aiming, so their per-mode tooltip has to stay/again show; every
    // other key press (and pointer-down) drops the tooltip.
    const onKeyDown = (e: KeyboardEvent) => { if (!filterKeyId(e)) dismissTooltips(); };
    const onPointerDown = () => dismissTooltips();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [dismissTooltips]);

  // Target-filter modifiers: Shift / 1 -> structure, Space / 2 -> ground, 3 -> air.
  // Held keys keep a press-ordered id list (FIRST pressed wins); ignored while
  // typing in a text field; blur clears everything.
  useEffect(() => {
    const typing = (t: EventTarget | null): boolean => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      const id = filterKeyId(e);
      if (!id || typing(e.target)) return;
      if (e.code === 'Space') e.preventDefault();
      setHeldFilterIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    };
    const up = (e: KeyboardEvent) => {
      const id = filterKeyId(e);
      if (!id) return;
      setHeldFilterIds(prev => prev.filter(k => k !== id));
    };
    const blur = () => setHeldFilterIds([]);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // AI assist overlay comes straight from the panel (route + marks).
  const mergedAiOverlay = aiOverlay;

  // The currently dragged unit id, exposed to `useCanvasDraw` (called before
  // `useHexGrid` owns the state) so its token stays visible in every filter mode.
  const draggedUnitIdRef = useRef<string | null>(null);
  const { customDraw, captureAndUploadScreenshot } = useCanvasDraw({
    canvasRef,
    units,
    displayUnits,
    displayAlliances,
    displayTurnNumber,
    isGM: effectiveIsGM,
    fogReveal,
    fogDim,
    fogUnseenAlpha: fogReveal
      ? inReplay || effectiveIsGM
        ? FOG_UNSEEN_GM_ALPHA
        : FOG_UNSEEN_PLAYER_ALPHA
      : null,
    formationsMap,
    sizeCategories,
    activeHeroId,
    reactionOffers,
    reactionMode,
    bowBlinkOn,
    canReactToUnit,
    alliances,
    backgroundConfig,
    walls,
    structures,
    templates: structureTemplates,
    ships,
    // Highlight the edge under the cursor in structure mode (the Shift + double-click
    // edit target), alongside the drag-to-attack cap.
    hoveredWallEdge: hoveredWallEdge ?? (targetFilter === 'structure' && infoHover?.kind === 'edge' ? infoHover.edge ?? null : null),
    hoveredStructureHex,
    targetFilter,
    keepVisibleUnitIdRef: draggedUnitIdRef,
    groundZones,
    mpZones: effectiveZones,
    scenarioId,
    updateScreenshot,
    corpseCounts,
    aiOverlay: mergedAiOverlay,
    aiHoveredUnitId: hoveredUnit?.id ?? null,
    overlayLabels,
    invalidTargetHex: overlayInvalidTargetHex,
  });

  // Parting-shot resolver is owned by useCombatActions (declared later); this ref
  // bridges the hook-order cycle - useMoveActions reads it at move time.
  const pursuitsRef = useRef<((mover: Unit, originHex: Hex, destHex: Hex) => Promise<void>) | null>(null);

  const openFreePlacement = useCallback((request: Omit<FreePlacementRequest, 'onCancel'>) => {
    setFreePlacement({ ...request, onCancel: () => setFreePlacement(null) });
  }, []);

  /** Resolve every valid free-placement home at a hex for a mover/template. */
  const buildFreePlacementOptionsFor = useCallback((args: {
    hex: Hex;
    isHero: boolean;
    canFly: boolean;
    team: string;
    excludeUnitId?: string;
    allowAnyUnit?: boolean;
    mountId?: string | null;
    mountName?: string | null;
    sizeCategory?: number;
  }): FreePlacementOption[] => {
    const key = `${args.hex.q},${args.hex.r}`;
    const inst = structures?.[key];
    const template = inst ? structureTemplates?.[inst.templateId] : undefined;
    const hasStructure = !!inst && !!template && template.anchor === 'hex';
    const structureTop = hasStructure
      ? structureSurfaceAt(args.hex, structures, structureTemplates)
      : 0;
    const doorOpenOrBroken = hasStructure && !!template && structureHasDoor(template)
      && structureDoorState(inst!, template!).openOrBroken;
    const groundFree = !computeOccupiedHexes(units, args.excludeUnitId, 0).has(key);
    const topFree = !computeOccupiedHexes(units, args.excludeUnitId, structureTop).has(key);
    const occupants = units
      .filter(u =>
        isUnitInteractable(u) && u.id !== args.excludeUnitId
        && u.hex.q === args.hex.q && u.hex.r === args.hex.r && u.hex.s === args.hex.s)
      .map(u => {
        const riderExists = units.some(h => h.attachedToUnitId === u.id && !h.isDeleted);
        return {
          id: u.id,
          name: u.unitName,
          team: u.team,
          elevation: u.elevation ?? 0,
          friendly: sameAlliance(args.team, u.team, alliances),
          canRide: u.isHero
            && !args.mountId && !args.mountName
            && !u.mountId && !u.mountName
            && (u.sizeCategory || 100) > (args.sizeCategory || 100)
            && !riderExists,
        };
      });
    const ships = args.isHero
      ? shipRuntime
        .filter(s => !s.isDeleted && !!s.hex && s.hex.q === args.hex.q && s.hex.r === args.hex.r)
        .filter(s => {
          const deckKey = shipComponentCardKey(s, 'Deck');
          const cargoKey = shipComponentCardKey(s, 'Cargo');
          return !!((deckKey && !shipCardDestroyed(s, deckKey))
            || (cargoKey && !shipCardDestroyed(s, cargoKey)));
        })
        .filter(() => (args.sizeCategory ?? 100) <= getSetting('hero_attach_max_size', 200))
        .map(s => ({ id: s.id, name: s.name }))
      : [];
    return buildFreePlacementOptions({
      isHero: args.isHero,
      canFly: args.canFly,
      hasStructure,
      structureTop,
      doorOpenOrBroken,
      groundFree,
      topFree,
      ships,
      occupants,
      allowAnyUnit: !!args.allowAnyUnit,
    });
  }, [structures, structureTemplates, units, shipRuntime, alliances]);

  const {
    pendingMove,
    setPendingMove,
    pendingDescent,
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
    completeMove,
    handleUnitMove,
    handleClimbMove,
    climbDownInfo,
    handleChangeFormation,
    handleMoveTeam,
    handleAttachHero,
    handleSwapHeroPosition,
    performWithdraw,
  } = useMoveActions({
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
    terrainCosts: zoneMpCosts,
    walls,
    structures,
    structureTemplates,
    groundZones: effectiveZones,
    threatShips,
    shipObstacles,
    pursuitsRef,
    onBoardShip,
    onAttackShip,
    onBoardShipFree,
    buildFreePlacementOptions: buildFreePlacementOptionsFor,
    requestFreePlacement: openFreePlacement,
  });

  /** Insert a Unit Selector token at the chosen free-placement level/host. */
  const placeUnitFromSelector = useCallback(async (
    template: UnitTemplate,
    hex: Hex,
    option: FreePlacementOption,
  ) => {
    const place = async (elevation: number, team = 'black') => {
      const unit = await addUnitFromTemplate(template, hex, team, elevation);
      if (!unit) {
        addMessage(`Failed to place ${template.unitName}`);
        return null;
      }
      await placeUnit(unit);
      return unit;
    };

    if (option.kind === 'board' && option.shipId) {
      const unit = await place(0);
      if (unit) await handleBoardHero(unit, option.shipId, 0, unitMaxMP(unit), true, { freePlacement: true });
      return;
    }

    if ((option.kind === 'attach' || option.kind === 'ride') && option.hostId) {
      const host = units.find(u => u.id === option.hostId && !u.isDeleted);
      if (!host) { addMessage('That host unit is no longer on the map.'); return; }
      // Keep the selector team; the DM can right-click the attached hero to
      // assign a team (host menu or ship-window token).
      const unit = await place(host.elevation ?? 0);
      if (unit) {
        await attachHero(unit, host, option.position ?? 'back', unitMaxMP(unit), 1, true);
        addMessage(`${unit.unitName} ${option.kind === 'ride' ? 'rides' : 'attaches to'} ${host.unitName}`);
      }
      return;
    }

    if (option.kind === 'air') {
      const structureTop = structureSurfaceAt(hex, structures, structureTemplates);
      setFreePlacementAir({
        title: `Air placement - ${template.unitName}`,
        min: structureTop > 0 ? structureTop : 0,
        max: Math.max(200, structureTop + 100),
        defaultValue: Math.max(10, structureTop),
        onConfirm: async elevation => {
          setFreePlacementAir(null);
          await place(elevation);
        },
        onCancel: () => setFreePlacementAir(null),
      });
      return;
    }

    await place(option.elevation ?? 0);
  }, [addUnitFromTemplate, placeUnit, addMessage, handleBoardHero, unitMaxMP, units, attachHero, structures, structureTemplates]);

  // ---- Withdraw (drag one hex into a rear hex; always warns the action cost) ----
  const [withdrawConfirm, setWithdrawConfirm] = useState<{ unit: Unit; dest: Hex } | null>(null);



  // Number of damage rolls a structure attack lands, mirroring unit combat:
  // eligible attackers (row capacity x capacity multiplier, capped by troops) x
  // weapon attacks, plus a front-attached hero's own volley. DT gates each roll.
  const structureAttackCount = useCallback((attacker: Unit, weaponAttacks: number, warMachine = false): number => {
    const capMult = getFormationMultiplier(formationsMap, attacker.currentFormation, 'attack_capacity_multiplier');
    const rowCap = getRowCapacity(sizeCategories, attacker.sizeCategory);
    let count = computeAttackCount(attacker, rowCap, capMult, 0, false, Math.max(1, weaponAttacks || 1), warMachine);
    const hero = findAttachedHero(attacker, units);
    if (hero) {
      const hw = parseWeapons(hero.weaponString || '')[hero.activeWeaponIndex ?? 0];
      if (hw) count += Math.max(1, hw.numberOfAttacks || 1);
    }
    return Math.max(1, count);
  }, [formationsMap, units, alliances, sizeCategories]);

  // ---- Barrier attacks (drag a unit onto a destructible wall edge) ----
  // No to-hit roll: reaching the edge is the hit; the wall's DT gates the blow.
  // Costs 1 action and counts toward the attack cap (soft-enforced).
  const [pendingWallAttack, setPendingWallAttack] = useState<PendingWallAttack | null>(null);
  const performWallAttack = useCallback(async (attacker: Unit, ref: EdgeRef, force = false, deployedFire = false) => {
    const wall = walls[ref.key];
    const inst = structures[ref.key];
    if (!wall || !inst || !isDestructibleWall(wall)) {
      addMessage(`${attacker.unitName} has no barrier to attack there`);
      return;
    }
    // Structures stand 10 ft tall - a flyer more than 10 ft away vertically can't reach.
    if (!canReachStructure(attacker.elevation)) {
      addMessage(`${attacker.unitName} cannot reach that barrier - wrong elevation`);
      return;
    }
    const weapons = parseWeapons(attacker.weaponString || '');
    const weapon = deployedFire ? warMachineWeapon(weapons) : weapons[attacker.activeWeaponIndex ?? 0];
    if (deployedFire && !attacker.deployedWarMachine) {
      addError(`${attacker.unitName} is not deployed - the war machine cannot fire in unit form.`);
      return;
    }
    if (!deployedFire && attacker.deployedWarMachine) {
      addError(`${attacker.unitName} is a deployed war machine - use its Fire button (drag attacks are blocked).`);
      return;
    }
    if (!deployedFire && weapon && !canUnitUseWeapon(attacker, weapon)) {
      addMessage(attacker.isHero
        ? `${attacker.unitName} (a Hero) cannot operate a war machine alone`
        : `${attacker.unitName} cannot fire ${weapon.name} in unit form - deploy the war machine first`);
      return;
    }
    const [edgeHa, edgeHb] = edgeHexes(ref);
    const wallTargetElev = Math.max(
      structureSurfaceAt(edgeHa, structures, structureTemplates),
      structureSurfaceAt(edgeHb, structures, structureTemplates),
    );
    const wallRangeBonus = weapon && (weapon.maxRange ?? 1) > 1 ? rangeBonusAt(attacker, groundZones) : 0;
    const kind = wallAttackKind(attacker, ref, weapon, formationsMap[attacker.currentFormation], { rangeBonus: wallRangeBonus, targetElevation: wallTargetElev });
    if (!weapon || !kind) {
      addMessage(`${attacker.unitName} cannot reach or face that barrier`);
      return;
    }
    const cap = unitAttackCap();
    const overCap = (attacker.attacksUsed ?? 0) >= cap;
    const overBudget = (attacker.actionsAvailable ?? 0) < 1;
    const [ha, hb] = edgeHexes(ref);
    const label = `(${ha.q}, ${ha.r}) <-> (${hb.q}, ${hb.r})`;
    if (!deployedFire && (overCap || overBudget) && !force) {
      setPendingWallAttack({ attacker, ref, label, overCap, overBudget });
      return;
    }
    if (!deployedFire && overBudget) addError(`${attacker.unitName} attacked a barrier with no actions left - over budget`);
    if (!deployedFire && overCap) addError(`${attacker.unitName} attacked past the ${cap}-attack cap (${(attacker.attacksUsed ?? 0) + 1}/${cap})`);
    const wmPlan = deployedFire
      ? planWarMachineFire(attacker.warMachineState, turnNumber, Math.max(0, Math.floor(weapon.reloadSteps ?? 1)))
      : null;
    if (deployedFire && (!wmPlan || !wmPlan.fired)) {
      addError(`${attacker.unitName} has no war-machine steps left this turn.`);
      return;
    }

    const attacks = structureAttackCount(attacker, weapon.numberOfAttacks ?? 1, weapon.warMachine ?? false);
    const attackBonus = weapon.attackBonus + getFormationModifier(formationsMap, attacker.currentFormation, 'attack_modifier')
      + (deployedFire ? heroAuraBonus(attacker, units, alliances, true).attack : 0);
    const result = resolveWallAttack(wall, weapon, Math.random, attacks, attackBonus);
    const to = result.destroyed
      ? null
      : { ...inst, hp: result.wall.hp, ...(result.doorHpAfter !== undefined ? { doorHp: result.doorHpAfter } : {}) };

    const doorNote = result.doorHpAfter !== undefined && result.doorHpAfter > 0 ? ` (door ${result.doorHpAfter}/${wall.doorMax ?? 0})` : '';
    // Chronological: [attacked -> to-hit -> damage past DT] - [outcome].
    const attackPlain = `${attacker.unitName} attacked the barrier at ${label} -> ${result.hits}/${attacks} hit -> ${result.applied} past DT`;
    const attackVerbose = `${attacker.unitName} attacked the barrier at ${label} -> ${formatStructureToHit(result.toHit, attackBonus, wall.ac ?? 10)} - ${formatStructureAttackRolls(result.rolls, wall.dt ?? 0, weapon.damageDice)}`;
    const outcome = result.hits === 0
      ? `all attacks missed (AC ${wall.ac ?? 10})`
      : result.deflected
        ? `the blow is shrugged off (DT ${wall.dt ?? 0})`
        : result.destroyed
          ? 'destroyed'
          : `${wallHp(result.wall)}/${wall.maxHp} HP left${doorNote}`;
    const message = [attackPlain, outcome].join(' - ');
    const verbose = [attackVerbose, outcome].join(' - ');
    await execute('ATTACK', [
      {
        type: 'ATTACK',
        description: deployedFire
          ? `${attacker.unitName} fired its deployed war machine at the barrier at ${label} (${kind})`
          : `${attacker.unitName} attacked the barrier at ${label} (${kind})`,
        unitId: attacker.id,
        changes: deployedFire && wmPlan
          ? [{ field: 'warMachineState', from: attacker.warMachineState ?? {}, to: wmPlan.state }]
          : [
              { field: 'actionsAvailable', from: attacker.actionsAvailable, to: attacker.actionsAvailable - 1 },
              { field: 'attacksUsed', from: attacker.attacksUsed ?? 0, to: (attacker.attacksUsed ?? 0) + 1 },
            ],
      },
      {
        type: 'STRUCTURE',
        description: result.destroyed ? `Barrier at ${label} destroyed` : `Barrier at ${label} damaged`,
        unitId: scenarioId,
        changes: [{ field: 'structures', key: ref.key, from: inst, to }],
      },
    ], `${attacker.unitName} attacked the barrier at ${label}`, { message, verboseMessage: verbose });
  }, [walls, structures, structureTemplates, execute, addError, addMessage, scenarioId, structureAttackCount, formationsMap, turnNumber, units, alliances, groundZones]);

  // Drag-gate handed to useHexGrid: only a wall edge the dragged unit can reach
  // is hinted as an attack target (overlay highlight).
  const canAttackWallEdge = useCallback((unitId: string, edge: EdgeRef): boolean => {
    const unit = units.find(u => u.id === unitId);
    if (!unit || !canControlUnit(unit)) return false;
    if (!canReachStructure(unit.elevation)) return false;
    const wall = walls[edge.key];
    if (!wall || !isDestructibleWall(wall)) return false;
    const weapon = parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0];
    const [ha, hb] = edgeHexes(edge);
    const targetElev = Math.max(structureSurfaceAt(ha, structures, structureTemplates), structureSurfaceAt(hb, structures, structureTemplates));
    const rangeBonus = weapon && (weapon.maxRange ?? 1) > 1 ? rangeBonusAt(unit, groundZones) : 0;
    return !!weapon && wallAttackKind(unit, edge, weapon, formationsMap[unit.currentFormation], { rangeBonus, targetElevation: targetElev }) !== null;
  }, [units, walls, structures, structureTemplates, groundZones, canControlUnit, formationsMap]);

  // Identity gate for the Shift-drop router: a destructible wall edge EXISTS here
  // (no reach/range/vertical check - the attack command reports "cannot reach").
  const canAttemptWallEdge = useCallback((unitId: string, edge: EdgeRef): boolean => {
    const unit = units.find(u => u.id === unitId);
    if (!unit || !canControlUnit(unit)) return false;
    const wall = walls[edge.key];
    return !!wall && isDestructibleWall(wall);
  }, [units, walls, canControlUnit]);

  // ---- Hex structure attacks (drag a unit onto a gate/tower hex) ----
  const performStructureAttack = useCallback(async (attacker: Unit, hex: Hex, force = false, deployedFire = false) => {
    const key = `${hex.q},${hex.r}`;
    const inst = structures[key];
    const template = inst ? structureTemplates[inst.templateId] : undefined;
    if (!inst || !template || !isAttackableHexStructure(template, inst)) {
      addMessage(`${attacker.unitName} has no structure to attack there`);
      return;
    }
    // Structures stand 10 ft tall - a flyer more than 10 ft away vertically can't reach.
    if (!canReachStructure(attacker.elevation)) {
      addMessage(`${attacker.unitName} cannot reach that structure - wrong elevation`);
      return;
    }
    const weapons = parseWeapons(attacker.weaponString || '');
    const weapon = deployedFire ? warMachineWeapon(weapons) : weapons[attacker.activeWeaponIndex ?? 0];
    if (deployedFire && !attacker.deployedWarMachine) {
      addError(`${attacker.unitName} is not deployed - the war machine cannot fire in unit form.`);
      return;
    }
    if (!deployedFire && attacker.deployedWarMachine) {
      addError(`${attacker.unitName} is a deployed war machine - use its Fire button (drag attacks are blocked).`);
      return;
    }
    if (!deployedFire && weapon && !canUnitUseWeapon(attacker, weapon)) {
      addMessage(attacker.isHero
        ? `${attacker.unitName} (a Hero) cannot operate a war machine alone`
        : `${attacker.unitName} cannot fire ${weapon.name} in unit form - deploy the war machine first`);
      return;
    }
    const rangeBonus = weapon && (weapon.maxRange ?? 1) > 1 ? rangeBonusAt(attacker, groundZones) : 0;
    const kind = hexStructureAttackKind(attacker, hex, weapon, formationsMap[attacker.currentFormation], {
      rangeBonus,
      targetElevation: structureSurfaceAt(hex, structures, structureTemplates),
    });
    if (!weapon || !kind) {
      addMessage(`${attacker.unitName} cannot reach or face that structure`);
      return;
    }
    const cap = unitAttackCap();
    const overCap = (attacker.attacksUsed ?? 0) >= cap;
    const overBudget = (attacker.actionsAvailable ?? 0) < 1;
    const label = `(${hex.q}, ${hex.r})`;
    if (!deployedFire && (overCap || overBudget) && !force) {
      setPendingWallAttack({ attacker, hex, label, overCap, overBudget });
      return;
    }
    if (!deployedFire && overBudget) addError(`${attacker.unitName} attacked a structure with no actions left - over budget`);
    if (!deployedFire && overCap) addError(`${attacker.unitName} attacked past the ${cap}-attack cap (${(attacker.attacksUsed ?? 0) + 1}/${cap})`);
    const wmPlan = deployedFire
      ? planWarMachineFire(attacker.warMachineState, turnNumber, Math.max(0, Math.floor(weapon.reloadSteps ?? 1)))
      : null;
    if (deployedFire && (!wmPlan || !wmPlan.fired)) {
      addError(`${attacker.unitName} has no war-machine steps left this turn.`);
      return;
    }

    const attacks = structureAttackCount(attacker, weapon.numberOfAttacks ?? 1, weapon.warMachine ?? false);
    const attackBonus = weapon.attackBonus + getFormationModifier(formationsMap, attacker.currentFormation, 'attack_modifier')
      + (deployedFire ? heroAuraBonus(attacker, units, alliances, true).attack : 0);
    const result = resolveHexStructureAttack(template, inst, weapon, Math.random, attacks, attackBonus);
    // A destroyed structure (0 HP) is REMOVED from the map (hex and edge alike).
    const to = result.destroyed ? null : { ...inst, hp: result.hpAfter, doorHp: result.doorHpAfter };

    const subSteps: SubStep[] = [
      {
        type: 'ATTACK',
        description: deployedFire
          ? `${attacker.unitName} fired its deployed war machine at the structure at ${label} (${kind})`
          : `${attacker.unitName} attacked the structure at ${label} (${kind})`,
        unitId: attacker.id,
        changes: deployedFire && wmPlan
          ? [{ field: 'warMachineState', from: attacker.warMachineState ?? {}, to: wmPlan.state }]
          : [
              { field: 'actionsAvailable', from: attacker.actionsAvailable, to: attacker.actionsAvailable - 1 },
              { field: 'attacksUsed', from: attacker.attacksUsed ?? 0, to: (attacker.attacksUsed ?? 0) + 1 },
            ],
      },
      {
        type: 'STRUCTURE',
        description: result.destroyed ? `Structure at ${label} destroyed` : `Structure at ${label} damaged`,
        unitId: scenarioId,
        changes: [{ field: 'structures', key, from: inst, to }],
      },
    ];

    // Collapse: units standing on the (now gone) top - and their riders - fall.
    // The falls ride the SAME command (ELEVATE + per-troop DAMAGE per unit).
    const fallNotes: string[] = [];
    const deadHosts: { host: Unit; newHp: number }[] = [];
    if (result.destroyed) {
      // Clear the whole asset: a destroyed HEX structure also erases every edge
      // structure on its 6 edges (same command, one undo).
      if (isHexStructureKey(key)) {
        for (const ekey of edgeKeysAroundHex(hex.q, hex.r)) {
          const edgeInst = structures[ekey];
          if (!edgeInst) continue;
          subSteps.push({
            type: 'STRUCTURE',
            description: `Edge structure at ${ekey} cleared with ${label}`,
            unitId: scenarioId,
            changes: [{ field: 'structures', key: ekey, from: edgeInst, to: null }],
          });
        }
      }
      const top = structureElevation(template, inst);
      const onTop = units.filter(u =>
        !u.isDeleted && !u.attachedToUnitId &&
        u.hex.q === hex.q && u.hex.r === hex.r &&
        (u.elevation ?? 0) > 0 && (u.elevation ?? 0) <= top);
      const handled = new Set<string>();
      for (const host of onTop) {
        let hostNewHp: number | null = null;
        if (!handled.has(host.id)) {
          handled.add(host.id);
          const f = fallSteps(host, 0);
          if (f.steps.length > 0) { subSteps.push(...f.steps); fallNotes.push(f.note); hostNewHp = f.newHp; }
        }
        const riders = units.filter(h => h.attachedToUnitId === host.id && !h.isDeleted);
        for (const hero of riders) {
          if (handled.has(hero.id)) continue;
          handled.add(hero.id);
          const f = fallSteps(hero, 0);
          if (f.steps.length > 0) { subSteps.push(...f.steps); fallNotes.push(f.note); }
        }
        // Host annihilated by the collapse -> its riders auto-detach (already fell).
        if (hostNewHp !== null && hostNewHp <= 0) {
          for (const hero of riders) {
            subSteps.push(heroDetachStep(hero, `${hero.unitName} detaches - ${host.unitName} was crushed`));
            fallNotes.push(`${hero.unitName} detached`);
          }
          deadHosts.push({ host, newHp: hostNewHp });
        }
      }
    }

    const doorNow = result.doorHpAfter;
    // Chronological: [attacked -> to-hit -> damage past DT] - [outcome] - [falls].
    const attackPlain = `${attacker.unitName} attacked the structure at ${label} -> ${result.hits}/${attacks} hit -> ${result.applied} past DT`;
    const attackVerbose = `${attacker.unitName} attacked the structure at ${label} -> ${formatStructureToHit(result.toHit, attackBonus, template.ac ?? 10)} - ${formatStructureAttackRolls(result.rolls, template.dt ?? 0, weapon.damageDice)}`;
    const outcome = result.hits === 0
      ? `all attacks missed (AC ${template.ac ?? 10})`
      : result.deflected
        ? `the blow is shrugged off (DT ${template.dt})`
        : result.destroyed
          ? 'destroyed'
          : result.hitDoor
            ? `door ${doorNow}/${structureDoorMax(template)} HP left`
            : `${result.hpAfter}/${template.maxHp} HP left`;
    const message = [attackPlain, outcome, ...fallNotes].join(' - ');
    const verbose = [attackVerbose, outcome, ...fallNotes].join(' - ');
    await execute('ATTACK', subSteps, `${attacker.unitName} attacked the structure at ${label}`, { message, verboseMessage: verbose });

    // A host annihilated by the fall routes through the standard death flow. Pass an
    // empty roster so the rider isn't detached twice (already handled above).
    for (const { host, newHp } of deadHosts) {
      await routeUnit(execute, { ...host, currentUnitHp: newHp }, 'crushed by the collapsing structure', true, attacker.id, 0, []);
    }
  }, [structures, structureTemplates, units, alliances, execute, addError, addMessage, scenarioId, structureAttackCount, formationsMap, turnNumber, groundZones]);

  // Identity gate for the Shift-drop router: an attackable structure EXISTS on
  // this hex (no reach/range/vertical check - the attack reports "cannot reach").
  const canAttemptStructure = useCallback((unitId: string, hex: Hex): boolean => {
    const unit = units.find(u => u.id === unitId);
    if (!unit || !canControlUnit(unit)) return false;
    const inst = structures[`${hex.q},${hex.r}`];
    const template = inst ? structureTemplates[inst.templateId] : undefined;
    return !!inst && !!template && isAttackableHexStructure(template, inst);
  }, [units, structures, structureTemplates, canControlUnit]);

  // ---- Temporary-effect apply/remove handlers (opened from the context menu) ----
  const teamOptions = Object.keys(alliances).length > 0 ? Object.keys(alliances) : TEAMS;

  const handleRemoveUnitEffect = useCallback((key: string) => {
    const target = units.find(u => u.id === effectMenuUnit?.id) ?? effectMenuUnit;
    if (!target) return;
    void removeEffect(target, key);
  }, [units, effectMenuUnit, removeEffect]);

  // ---- Effects tab: drag & drop an effect onto the board ----
  // One editable pre-apply form (no radius; zones land on the dropped hex only).
  const [effectDrop, setEffectDrop] = useState<{ unit: Unit | null; hex: Hex; form: EffectFormValue } | null>(null);
  // Instance edit (placed ground zone or a unit's own effect).
  const [effectEdit, setEffectEdit] = useState<
    | { target: 'zone'; key: string; form: EffectFormValue }
    | { target: 'unit'; unit: Unit; key: string; form: EffectFormValue }
    | null
  >(null);
  // Armed clone: the next left-click places a copy of this zone.
  const [cloneZone, setCloneZone] = useState<GroundEffect | null>(null);

  const UNIT_KINDS = ['ac', 'morale', 'movement', 'dot', 'hp_borrow', 'range', 'advantage', 'disadvantage', 'grant_advantage', 'grant_disadvantage', 'save_advantage', 'save_disadvantage'];
  const ZONE_KINDS = ['ac', 'morale', 'dot', 'entry', 'mp_cost', 'max_org_level_allowed', 'range', 'advantage', 'disadvantage', 'grant_advantage', 'grant_disadvantage', 'save_advantage', 'save_disadvantage', 'forced_stop'];

  const applyUnitDrop = async (d: { unit: Unit; form: EffectFormValue }) => {
    if (d.form.scope === 'zone') {
      addMessage(`${d.form.name} is hex-only - drop it on the map (hold Shift to place under a unit)`);
      return;
    }
    for (const m of d.form.modifiers) {
      if (!UNIT_KINDS.includes(m.kind)) {
        addMessage(`${d.form.name}: '${m.kind}' is not unit-applicable - skipped`);
        continue;
      }
      if (m.kind === 'hp_borrow' && modifierAmount(m.dice) <= 0) {
        addMessage(`${d.form.name}: enter a borrowed HP amount to Sleep the unit`);
        continue;
      }
      await applyEffect(d.unit, {
        name: d.form.name,
        color: d.form.color,
        ...(d.form.imageUrl ? { imageUrl: d.form.imageUrl } : {}),
        imageScale: d.form.imageScale,
        transparentBackground: d.form.transparentBackground,
        layer: d.form.layer,
        kind: m.kind,
        ...(m.dice ? { dice: m.dice } : {}),
        ...(m.healing ? { healing: true } : {}),
        ...(m.savingThrow ? { savingThrow: m.savingThrow } : {}),
        ...(m.saveDC != null ? { saveDC: m.saveDC } : {}),
        ...(m.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: m.onSaveHalfOrNeg } : {}),
        ...(m.mode ? { mode: m.mode } : {}),
        ...(m.direction ? { direction: m.direction } : {}),
        ...(d.form.permanent ? { permanent: true } : {}),
        casterTeam: d.form.casterTeam || null,
      }, d.form.duration, playerId);
    }
  };

  const applyZoneDrop = async (d: { hex: Hex; form: EffectFormValue }) => {
    if (d.form.scope === 'unit') {
      addMessage(`${d.form.name} is unit-only - drop it on a unit`);
      return;
    }
    const next = [...groundZones];
    for (const m of d.form.modifiers) {
      if (!ZONE_KINDS.includes(m.kind)) {
        addMessage(`${d.form.name}: '${m.kind}' is not zone-applicable - skipped`);
        continue;
      }
      next.push({
        key: newEffectKey(),
        q: d.hex.q,
        r: d.hex.r,
        name: d.form.name,
        color: d.form.color,
        ...(d.form.imageUrl ? { imageUrl: d.form.imageUrl } : {}),
        imageScale: d.form.imageScale,
        transparentBackground: d.form.transparentBackground,
        layer: d.form.layer,
        elevation: d.form.elevation,
        kind: m.kind as GroundEffect['kind'],
        dice: m.dice,
        healing: m.healing,
        savingThrow: m.savingThrow,
        saveDC: m.saveDC,
        onSaveHalfOrNeg: m.onSaveHalfOrNeg,
        mode: m.mode,
        direction: m.direction,
        zIndex: next.length,
        duration: d.form.duration,
        turnsLeft: d.form.duration,
        ...(d.form.permanent ? { permanent: true } : {}),
        casterUnitId: null,
        casterTeam: d.form.casterTeam || null,
        casterPlayerId: playerId,
      });
    }
    // Nothing actually placed (every modifier was skipped) - don't log a "Placed".
    if (next.length === groundZones.length) return;
    await applyZoneChange(groundZones, next, `Placed ${d.form.name} at (${d.hex.q}, ${d.hex.r}) (${d.form.duration} turns)`);
  };

  const confirmEffectDrop = async () => {
    const d = effectDrop;
    setEffectDrop(null);
    if (!d) return;
    if (d.unit) await applyUnitDrop({ unit: d.unit, form: d.form });
    else await applyZoneDrop({ hex: d.hex, form: d.form });
  };

  // Unit context "Effects..." actions (library template -> shared apply paths).
  const handleApplyUnitForm = (form: EffectFormValue) => {
    if (!effectMenuUnit) return;
    void applyUnitDrop({ unit: effectMenuUnit, form });
    setEffectMenuUnit(null);
  };
  const handlePlaceZoneForm = (form: EffectFormValue) => {
    if (!effectMenuUnit) return;
    void applyZoneDrop({ hex: effectMenuUnit.hex, form });
    setEffectMenuUnit(null);
  };

  const saveZoneEdit = async (key: string, form: EffectFormValue) => {
    const z = groundZones.find(g => g.key === key);
    if (!z) return;
    const m = form.modifiers[0] ?? { kind: z.kind, dice: z.dice };
    const updated: GroundEffect = {
      ...z,
      name: form.name,
      color: form.color,
      imageUrl: form.imageUrl,
      imageScale: form.imageScale,
      transparentBackground: form.transparentBackground,
      layer: form.layer,
      elevation: form.elevation,
      kind: (m.kind as GroundEffect['kind']) ?? z.kind,
      dice: m.dice,
      healing: m.healing,
      savingThrow: m.savingThrow,
      saveDC: m.saveDC,
      onSaveHalfOrNeg: m.onSaveHalfOrNeg,
      mode: m.mode,
      direction: m.direction,
      duration: form.duration,
      turnsLeft: Math.min(form.duration, z.turnsLeft),
      casterTeam: form.casterTeam || null,
    };
    const next = groundZones.map(g => (g.key === key ? updated : g));
    await applyZoneChange(groundZones, next, `Effect ${form.name} updated`);
  };

  const saveUnitEffectEdit = async (unit: Unit, key: string, form: EffectFormValue) => {
    const m = form.modifiers[0];
    if (!m) return;
    const orig = (unit.effects ?? []).find(e => e.key === key);
    await editEffect(unit, key, {
      name: form.name,
      color: form.color,
      imageUrl: form.imageUrl,
      imageScale: form.imageScale,
      transparentBackground: form.transparentBackground,
      layer: form.layer,
      kind: m.kind as EffectKind,
      ...(m.dice ? { dice: m.dice } : {}),
      ...(m.healing ? { healing: true } : {}),
      ...(m.savingThrow ? { savingThrow: m.savingThrow } : {}),
      ...(m.saveDC != null ? { saveDC: m.saveDC } : {}),
      ...(m.onSaveHalfOrNeg !== undefined ? { onSaveHalfOrNeg: m.onSaveHalfOrNeg } : {}),
      ...(m.mode ? { mode: m.mode } : {}),
      ...(m.direction ? { direction: m.direction } : {}),
      ...(form.permanent ? { permanent: true } : {}),
      casterUnitId: orig?.casterUnitId ?? null,
      casterTeam: form.casterTeam || null,
    }, form.duration);
  };

  const confirmEffectEdit = async () => {
    const d = effectEdit;
    setEffectEdit(null);
    if (!d) return;
    if (d.target === 'zone') await saveZoneEdit(d.key, d.form);
    else await saveUnitEffectEdit(d.unit, d.key, d.form);
  };

  const placeClone = async (hex: Hex) => {
    const src = cloneZone;
    setCloneZone(null);
    if (!src) return;
    const clone: GroundEffect = {
      ...src,
      key: newEffectKey(),
      q: hex.q,
      r: hex.r,
      turnsLeft: src.duration,
      zIndex: groundZones.length,
    };
    const next = [...groundZones, clone];
    await applyZoneChange(groundZones, next, `Cloned ${src.name} to (${hex.q}, ${hex.r})`);
  };

  /** If a clone is armed, place it on `hex` and consume the click. */
  const handleCloneClick = (hex: Hex): boolean => {
    if (!cloneZone || !canPaintZones) return false;
    void placeClone(hex);
    return true;
  };

  // Esc cancels an armed clone.
  useEffect(() => {
    if (!cloneZone) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCloneZone(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cloneZone]);


  // ---- "Effects at hex" menu: reorder (Move up/down) and Drop Effect ----
  const canManageZone = (z: GroundEffect) => effectiveIsGM || z.casterPlayerId === playerId;

  const dropZone = async (key: string) => {
    const z = groundZones.find(g => g.key === key);
    if (!z || !canManageZone(z)) return;
    const next = groundZones.filter(g => g.key !== key);
    await applyZoneChange(groundZones, next, `Dropped effect ${z.name}`);
  };

  /** Drop every zone on one hex the viewer may manage (GM = all), as one undoable ZONE command. */
  const dropAllZonesAt = async (hex: Hex) => {
    const kept = groundZones.filter(z => !(z.q === hex.q && z.r === hex.r && canManageZone(z)));
    if (kept.length === groundZones.length) return;
    await applyZoneChange(groundZones, kept, `Cleared all effects at (${hex.q}, ${hex.r})`);
  };

  // GM/assigned-player zone brush: click toggles the armed template's zone on a
  // hex (log-backed so it is undoable).
  const placeOrToggleZone = useCallback(async (q: number, r: number) => {
    if (!zoneTemplate) return;
    const existing = groundZones.find(z => z.q === q && z.r === r && z.name === zoneTemplate.name);
    if (existing) {
      const next = groundZones.filter(z => !(z.q === q && z.r === r && z.name === zoneTemplate.name));
      await applyZoneChange(groundZones, next, `Cleared ${zoneTemplate.name} at (${q}, ${r})`);
      return;
    }
    const duration = Math.max(1, zoneTemplate.defaultDuration);
    const zone: GroundEffect = {
      key: newEffectKey(),
      q,
      r,
      name: zoneTemplate.name,
      color: zoneTemplate.color,
      kind: zoneTemplate.kind,
      ...(zoneTemplate.defaultDelta ? { dice: String(zoneTemplate.defaultDelta) } : {}),
      ...(zoneTemplate.healing ? { healing: true } : {}),
      duration,
      turnsLeft: duration,
      casterUnitId: null,
      casterTeam: myTeam ?? null,
      casterPlayerId: playerId,
    };
    const next = [...groundZones, zone];
    await applyZoneChange(groundZones, next, `${zoneTemplate.name} ground effect placed at (${q}, ${r})`);
  }, [zoneTemplate, groundZones, applyZoneChange, myTeam, playerId]);

  const handleEffectDrop = async (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (controlsLocked || !canPaintZones) return;
    const t = parseDragPayload(e.dataTransfer.getData('application/json'));
    if (!t) return;
    const hex = getHexFromScreen(e.clientX, e.clientY);
    if (!hex) return;
    const unit = getUnitAt(hex);
    const form = formFromDrop(t as DroppedEffect, currentTurnAlliance ?? 'friendly');
    const unitAlive = !!unit && (unit.currentUnitHp ?? 0) > 0;
    // Scope-aware routing: hex-only effects place a zone (reject on a unit unless
    // Shift is held to see the map beneath); unit-only effects need a unit.
    if (t.scope === 'zone') {
      if (unitAlive && !e.shiftKey) {
        addMessage(`${t.name} is hex-only - hold Shift to place it on the map under ${unit.unitName}`);
        return;
      }
      setEffectDrop({ unit: null, hex, form });
      return;
    }
    if (t.scope === 'unit' && !unitAlive) {
      addMessage(`${t.name} is unit-only - drop it on a unit`);
      return;
    }
    if (unitAlive) {
      setEffectDrop({ unit, hex, form });
    } else {
      setEffectDrop({ unit: null, hex, form });
    }
  };

  const siegeEnemyTeams = useMemo(
    () => TEAMS.filter(team => allianceOf(team, alliances) === 'enemy'),
    [alliances],
  );

  const helmlessDriftBlockers = useCallback((): { id: string; label: string }[] => {
    if (shipMode !== 'wildspace' || declarationPhase || currentTurnAlliance === null) return [];
    const out: { id: string; label: string }[] = [];
    for (const ship of shipRuntime) {
      if (!shipCanDrift(ship, units)) continue;
      const crewAlliance = ship.crewTeam ? allianceOf(ship.crewTeam, alliances) : null;
      if (crewAlliance !== currentTurnAlliance) continue;
      const remaining = shipDriftStepRemaining(ship, shipStep, turnNumber);
      if (remaining <= 0) continue;
      out.push({
        id: ship.id,
        label: `${shipDisplayName(ship)} (${remaining} drift hex${remaining === 1 ? '' : 'es'} left)`,
      });
    }
    return out;
  }, [shipMode, declarationPhase, currentTurnAlliance, shipRuntime, units, alliances, shipStep, turnNumber]);

  const performEndTurn = useCallback(async (opts?: { forfeitDrift?: boolean }) => {
    if (isEndingTurn) return;
    // Block End Turn while the AI move assist is executing (or its plan preview is
    // still computing): finishing the turn mid-batch makes the batch's refetches
    // race the turn refresh and can leave units without actions.
    if (aiBusy) {
      addError('Cannot end turn - finish or cancel the AI execute first.');
      return;
    }
    if (declarationPhase) {
      if (!effectiveIsGM) {
        addError('Only the DM can end the speed declaration.');
        return;
      }
      const missing = missingDeclarationShips(shipRuntime.filter(ship => shipHasPilot(ship, units)), turnNumber);
      if (missing.length > 0) {
        addError(`Cannot end declaration - declare a speed for: ${missing.map(shipDisplayName).join(', ')}.`);
        return;
      }
    }
    // Block End Turn while any non-flying unit/hero is left floating (e.g. a hero
    // pulled off a flying mount, or a unit orphaned by a removed structure) - the DM
    // must ground it (context menu: Drop / Lower to ground).
    const floaters = floatingUnits(units, structures, structureTemplates);
    if (floaters.length > 0) {
      addError(`Cannot end turn - resolve floating unit(s) first: ${floaters.map(u => u.unitName).join(', ')}`);
      return;
    }
    // Wildspace: a piloted ship with movement left (or an undeclared speed)
    // must be resolved before the step can pass. Atmosphere is free to spend
    // none/part/all, and free play has no movement gate.
    if (shipMode === 'wildspace' && !declarationPhase && currentTurnAlliance !== null) {
      const blockers: string[] = [];
      for (const ship of shipRuntime) {
        if (ship.isDeleted || !ship.hex || shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp)) continue;
        if (!shipHasPilot(ship, units)) continue;
        if (shipOwnerAlliance(ship, units, alliances) !== currentTurnAlliance) continue;
        const speed = ship.declaredRound === turnNumber
          ? ship.declaredSpeed
          : (ship.lastSpeed ?? 5);
        if (speed <= 0) continue;
        if (ship.declaredRound !== turnNumber) {
          blockers.push(`${shipDisplayName(ship)} (declare speed)`);
          continue;
        }
        const remaining = shipStepRemaining(
          { stepBudget: ship.stepBudget, step: shipStep, speedSpent: ship.speedSpent ?? 0 },
          shipStep,
        );
        if (remaining > 0) blockers.push(`${shipDisplayName(ship)} (${remaining} MP left)`);
      }
      if (blockers.length > 0) {
        addError(`Cannot end step - finish ship movement first: ${blockers.join(', ')}`);
        return;
      }
    }
    if (!opts?.forfeitDrift) {
      const driftBlockers = helmlessDriftBlockers();
      if (driftBlockers.length > 0) {
        addError(`Cannot end step - resolve helmless ship drift first: ${driftBlockers.map(b => b.label).join(', ')}. The DM can drift them, forfeit the remaining drift, hide them, or use Stop drift (speed 0).`);
        return;
      }
    }
    if (halloweenSiege?.enabled && halloweenSiege.waveStartTurns.some(start => start != null)) {
      const phase = siegePhaseForTurn(halloweenSiege, currentTurnAlliance === null ? turnNumber + 1 : turnNumber);
      if (phase.kind !== 'complete') {
        if (siegeEnemyTeams.length === 0) {
          addError('Halloween Siege: assign at least one team to the Enemy alliance before ending the turn.');
          return;
        }
        const { next: nextAlliance, wrapped: allianceWrapped } = advanceTurn(currentTurnAlliance, getActiveGroups(alliances));
        const willWrap = shipMode === 'wildspace'
          ? advanceShipStep(shipStep, allianceWrapped, currentTurnAlliance === null).wrapped
          : allianceWrapped;
        const upcomingTurnNumber = (currentTurnAlliance === null || willWrap) ? turnNumber + 1 : turnNumber;
        if (nextAlliance === 'enemy') {
          const upcomingPhase = siegePhaseForTurn(halloweenSiege, upcomingTurnNumber);
          if (upcomingPhase.kind === 'wave' && !isHalloweenSiegeConfigValid(halloweenSiege)) {
            addError('Halloween Siege: the wave configuration is invalid - open the minigame and save a valid setup.');
            return;
          }
        }
      }
    }
    setIsEndingTurn(true);
    try {
      const { next, wrapped, turnNumber: newTurnNumber, shipStep: newShipStep, freeMoveEnded, ok, zonesAfter } = await endTurn({
        currentAlliance: currentTurnAlliance,
        alliances,
        units,
        formationsMap,
        turnNumber,
        freeMove,
        shipMode,
        shipStep,
        ships: shipRuntime,
        zones: effectiveZones,
        structures,
        structureTemplates,
      });
      // Only advance the client's turn state when the server actually committed -
      // otherwise the UI shows a turn that never happened (and units never reset).
      if (!ok) {
        console.warn('[EndTurn] server rejected the END_TURN command', { currentTurnAlliance, next });
        return;
      }
      setCurrentTurnAlliance(next);
      if (wrapped || freeMoveEnded) setTurnNumber(newTurnNumber);
      setShipStep(newShipStep);
      // Turn 0 free play ends when the first real turn begins.
      if (freeMoveEnded) setFreeMove(false);
      // Ground zones ticked/expired inside the END_TURN command (ZONE sub-step),
      // so undo restores them and no separate map_data write is needed.
      setGroundZones(zonesAfter);
      // Authoritative convergence: re-read the scenario turn fields so a missed
      // realtime event can't leave the header on the previous alliance.
      const { data: turnRow } = await supabase
        .from('scenarios')
        .select('current_turn_alliance, turn_number, free_move, ship_step')
        .eq('id', scenarioId)
        .single();
      if (turnRow) {
        setCurrentTurnAlliance(turnRow.current_turn_alliance || null);
        setTurnNumber(turnRow.turn_number || 0);
        if (turnRow.ship_step !== undefined) setShipStep(Math.min(5, Math.max(0, Number(turnRow.ship_step) || 0)));
        if (turnRow.free_move !== undefined) setFreeMove(!!turnRow.free_move);
      }
      // Reactions are once-per-turn - clear all markers at the turn boundary.
      setReactionOffers(new Map());
      setReactionMode(null);
      setReactionFormationPicker(null);
    } finally {
      setIsEndingTurn(false);
    }
  }, [endTurn, currentTurnAlliance, alliances, units, formationsMap, turnNumber, freeMove, isEndingTurn, effectiveZones, persistMapData, scenarioId, structures, structureTemplates, addError, halloweenSiege, siegeEnemyTeams, shipMode, shipStep, shipRuntime, aiBusy, effectiveIsGM, declarationPhase, helmlessDriftBlockers]);

  const handleEndTurn = useCallback(async () => {
    if (isEndingTurn) return;
    const driftBlockers = helmlessDriftBlockers();
    if (driftBlockers.length > 0 && effectiveIsGM) {
      setPendingDriftForfeit({ blockers: driftBlockers });
      return;
    }
    await performEndTurn();
  }, [isEndingTurn, performEndTurn, helmlessDriftBlockers, effectiveIsGM]);

  const saveHalloweenSiege = useCallback(async (next: HalloweenSiegeConfig | null): Promise<boolean> => {
    setHalloweenSiege(next);
    const ok = await updateScenarioField(scenarioId, { halloween_siege: next });
    if (!ok) addError('Failed to save Halloween Siege settings.');
    return ok;
  }, [scenarioId, updateScenarioField, addError]);

  const handleSaveHalloweenSiege = useCallback((next: HalloweenSiegeConfig) => {
    void saveHalloweenSiege(next).then(ok => {
      if (ok) setShowHalloweenSiege(false);
    });
  }, [saveHalloweenSiege]);

  const handleToggleHalloweenSiege = useCallback(async (enabled: boolean) => {
    const base = halloweenSiege ?? defaultHalloweenSiegeConfig();
    const next = { ...base, enabled };
    const ok = await saveHalloweenSiege(next);
    if (ok && enabled && (!isHalloweenSiegeConfigValid(next) || !next.waveStartTurns.some(start => start != null))) {
      setShowHalloweenSiege(true);
    }
  }, [halloweenSiege, saveHalloweenSiege]);

  const siegeStatus = useMemo<SiegePhase | null>(() => {
    if (!halloweenSiege?.enabled) return null;
    if (!halloweenSiege.waveStartTurns.some(start => start != null)) return null;
    if (currentTurnAlliance == null || replayMode || inReplay) return null;
    const phase = siegePhaseForTurn(halloweenSiege, turnNumber);
    return phase.kind === 'wave' || phase.kind === 'break' ? phase : null;
  }, [halloweenSiege, currentTurnAlliance, turnNumber, replayMode, inReplay]);

  const siegeSettingsLabel = useMemo(() => {
    if (!halloweenSiege?.enabled) return 'Off';
    if (!halloweenSiege.waveStartTurns.some(start => start != null)) return 'Configure and save to arm';
    if (currentTurnAlliance == null) return 'Armed - starts on the first Enemy turn';
    const phase = siegePhaseForTurn(halloweenSiege, turnNumber);
    if (phase.kind === 'before') return 'Armed - waiting for the first Enemy turn';
    if (phase.kind === 'complete') return 'Siege complete';
    if (phase.kind === 'break') {
      return halloweenSiege.nextWaveStartTurn != null
        ? `Break - Wave ${phase.waveNumber} armed for the next Enemy turn`
        : `Break - Wave ${phase.waveNumber} ready`;
    }
    return `Wave ${phase.waveNumber} - turn ${phase.turnInWave}/${phase.turnsPerWave}`;
  }, [halloweenSiege, currentTurnAlliance, turnNumber]);

  const canToggleNextWave = !!(
    effectiveIsGM &&
    !replayMode &&
    !inReplay &&
    halloweenSiege?.enabled &&
    siegeStatus?.kind === 'break'
  );
  const nextWaveArmed = halloweenSiege?.nextWaveStartTurn != null;

  const handleToggleNextSiegeWave = useCallback(() => {
    if (!effectiveIsGM || !halloweenSiege?.enabled || siegeStatus?.kind !== 'break') return;
    const arming = halloweenSiege.nextWaveStartTurn == null;
    if (arming && siegeEnemyTeams.length === 0) {
      addError('Halloween Siege: assign at least one team to the Enemy alliance before starting the next wave.');
      return;
    }
    const next = toggleNextWaveArm(halloweenSiege, currentTurnAlliance, turnNumber);
    void saveHalloweenSiege(next).then(ok => {
      if (!ok) return;
      addMessage(
        arming
          ? `Halloween Siege - Wave ${siegeStatus.waveNumber} armed for the next Enemy turn.`
          : `Halloween Siege - Wave ${siegeStatus.waveNumber} start cancelled.`,
      );
    });
  }, [effectiveIsGM, halloweenSiege, siegeStatus, siegeEnemyTeams, currentTurnAlliance, turnNumber, saveHalloweenSiege, addError, addMessage]);

  const spawnHalloweenWave = useCallback(async (
    config: HalloweenSiegeConfig,
    phase: Extract<SiegePhase, { kind: 'wave' }>,
  ) => {
    const wave = config.waves[phase.waveIndex];
    if (!wave) return;
    const enemyTeams = TEAMS.filter(team => allianceOf(team, alliances) === 'enemy');
    if (enemyTeams.length === 0) {
      addError('Halloween Siege: no team is assigned to the Enemy alliance - assign one in the Alliances tab.');
      return;
    }

    try {
      const templates = await fetchUnitTemplates();
      const byId = new Map(templates.map(template => [template.id, template]));
      const entries = wave.entries.filter(entry => {
        const template = byId.get(entry.templateId);
        return !!template && !template.isHero && entry.percent > 0;
      });
      const plan = planSiegeSpawn({
        wave: { ...wave, entries },
        enemyTeams,
        gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
        occupied: computeOccupiedHexes(units, undefined, 0),
      });
      if (plan.length === 0) {
        addError(`Halloween Siege - Wave ${phase.waveNumber}: no free rim hex or valid monster template.`);
        return;
      }

      let spawned = 0;
      const teamCounts: Record<string, number> = {};
      for (const row of plan) {
        const template = byId.get(row.templateId);
        if (!template) continue;
        const unit = await addUnitFromTemplate(template, row.hex, row.team);
        if (!unit) continue;
        await placeUnit(unit);
        spawned += 1;
        teamCounts[row.team] = (teamCounts[row.team] ?? 0) + 1;
      }

      if (spawned === 0) {
        addError(`Halloween Siege - Wave ${phase.waveNumber}: failed to spawn any monsters.`);
        return;
      }

      const split = Object.entries(teamCounts).map(([team, count]) => `${team} ${count}`).join(' - ');
      addMessage(
        `Halloween Siege - Wave ${phase.waveNumber}: ${spawned} monster${spawned === 1 ? '' : 's'} spawned${split ? ` (${split})` : ''}.`,
      );
      if (spawned < wave.count) {
        addError(`Halloween Siege - Wave ${phase.waveNumber}: only ${spawned}/${wave.count} monsters could be placed.`);
      }
    } catch (err) {
      console.error('[HalloweenSiege] spawn failed', err);
      addError(`Halloween Siege - Wave ${phase.waveNumber}: spawn failed.`);
    }
  }, [alliances, backgroundConfig, units, addUnitFromTemplate, placeUnit, addMessage, addError]);

  useEffect(() => {
    if (!effectiveIsGM || replayMode || inReplay) return;
    const config = halloweenSiege;
    if (!config?.enabled) return;
    if (currentTurnAlliance !== 'enemy') return;

    const phase = siegePhaseForTurn(config, turnNumber);
    const spawnDue = phase.kind === 'wave' && config.lastSpawnedTurn !== turnNumber;
    const shouldStart = phase.kind === 'break'
      && config.nextWaveStartTurn != null
      && turnNumber >= config.nextWaveStartTurn;
    if ((spawnDue || shouldStart) && siegeSpawnTurnRef.current === turnNumber) return;

    const hasUnroutedEnemy = units.some(unit =>
      !unit.isDeleted &&
      (unit.currentUnitHp ?? 0) > 0 &&
      !isUnitRouted(unit) &&
      allianceOf(unit.team, alliances) === 'enemy',
    );
    const completedWave = completedWaveForPhase(config, phase, config.lastSpawnedTurn);
    const shouldAnnounce = !spawnDue
      && shouldAnnounceWaveCompletion(config, completedWave)
      && !hasUnroutedEnemy;

    if (!spawnDue && !shouldStart && !shouldAnnounce) return;

    let nextConfig = config;
    let spawnPhase: Extract<SiegePhase, { kind: 'wave' }> | null = null;

    if (shouldAnnounce && completedWave != null) {
      nextConfig = { ...nextConfig, announcedWave: completedWave, announcedWaveTurn: turnNumber };
    }
    if (shouldStart) {
      const started = beginNextWave(nextConfig, turnNumber);
      if (started) {
        nextConfig = { ...started.config, lastSpawnedTurn: turnNumber };
        spawnPhase = {
          kind: 'wave',
          waveIndex: started.waveIndex,
          waveNumber: started.waveIndex + 1,
          turnInWave: 1,
          turnsPerWave: Math.max(1, Math.floor(nextConfig.turnsPerWave) || 1),
        };
      }
    } else if (spawnDue && phase.kind === 'wave') {
      nextConfig = { ...nextConfig, lastSpawnedTurn: turnNumber };
      spawnPhase = phase;
    }

    if (!shouldAnnounce && !spawnPhase) return;
    if (spawnPhase) siegeSpawnTurnRef.current = turnNumber;

    void saveHalloweenSiege(nextConfig).then(ok => {
      if (!ok) {
        if (spawnPhase && siegeSpawnTurnRef.current === turnNumber) siegeSpawnTurnRef.current = null;
        return;
      }
      if (shouldAnnounce && completedWave != null) {
        showToast(`Congratulations! You completed wave ${completedWave}.`);
      }
      if (spawnPhase) {
        void spawnHalloweenWave(nextConfig, spawnPhase).finally(() => {
          if (siegeSpawnTurnRef.current === turnNumber) siegeSpawnTurnRef.current = null;
        });
      }
    });
  }, [effectiveIsGM, replayMode, inReplay, halloweenSiege, currentTurnAlliance, turnNumber, units, alliances, saveHalloweenSiege, spawnHalloweenWave, showToast]);

  const clearFreeMoveTimer = useCallback(() => {
    if (freeMoveTimeoutRef.current) { clearTimeout(freeMoveTimeoutRef.current); freeMoveTimeoutRef.current = null; }
    if (freeMoveTickRef.current) { clearInterval(freeMoveTickRef.current); freeMoveTickRef.current = null; }
    setFreeMoveRemaining(null);
  }, []);

  // Whenever free move flips off (manual toggle, auto-off, or End Turn) clear the
  // countdown. Unmount cleanup clears both timers too.
  useEffect(() => {
    if (!freeMove) clearFreeMoveTimer();
  }, [freeMove, clearFreeMoveTimer]);
  useEffect(() => () => clearFreeMoveTimer(), [clearFreeMoveTimer]);

  const handleToggleFreeMove = useCallback(async () => {
    if (!effectiveIsGM) return;
    const next = !freeMove;
    if (next) {
      // Arming the countdown on an explicit ON (the Turn-0 default is untouched).
      clearFreeMoveTimer();
      const endsAt = Date.now() + FREE_MOVE_AUTO_OFF_MS;
      const tick = () => setFreeMoveRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
      tick();
      freeMoveTickRef.current = setInterval(tick, 500);
      freeMoveTimeoutRef.current = setTimeout(() => {
        clearFreeMoveTimer();
        setFreeMove(false);
        void updateScenarioField(scenarioId, { free_move: false });
        addMessage(`Free Move auto-disabled after ${FREE_MOVE_AUTO_OFF_MS / 1000}s`);
      }, FREE_MOVE_AUTO_OFF_MS);
    } else {
      clearFreeMoveTimer();
    }
    setFreeMove(next);
    await updateScenarioField(scenarioId, { free_move: next });
    addMessage(`Free Move ${next ? 'enabled' : 'disabled'} - ${next ? 'all moves are free' : 'normal movement restored'}`);
  }, [effectiveIsGM, freeMove, scenarioId, updateScenarioField, addMessage, clearFreeMoveTimer]);

  const handleSaveBackground = useCallback((config: MapBackgroundConfig) => {
    setBackgroundConfig(config);
    void persistMapData({ backgroundConfig: config });
  }, [persistMapData]);

  const handlePreviewMapConfig = useCallback((config: Partial<MapBackgroundConfig>) => {
    setBackgroundConfig(prev => ({
      imageUrl: prev?.imageUrl ?? '',
      offsetX: prev?.offsetX ?? 0,
      offsetY: prev?.offsetY ?? 0,
      scale: prev?.scale ?? 1,
      gridRadius: prev?.gridRadius ?? DEFAULT_GRID_RADIUS,
      ...config,
    }));
  }, []);

  // Shared reaction-offer source: every client derives offers from the command
  // log (the move is a logged MOVE command), so the archer's OWNER sees the bow
  // even though the mover is on another client. Runs on INSERT and UPDATE (undo
  // sets deleted_at / redo clears it), prunes markers that became invalid, clears
  // a consumed archer's marker everywhere, and resets everything on END_TURN.
  const offerRef = useRef(offerReactionsFor);
  offerRef.current = offerReactionsFor;
  const unitsRef = useRef(units);
  unitsRef.current = units;
  // Guards the automatic deployed-war-machine ZoC scatter command.
  const warMachineScatterBusy = useRef(false);
  // Per-unit last MOVE origin, kept from the live command stream so a rout can flee
  // the attacker's actual incoming direction even when the attack carried no explicit
  // launch hex (a hover/charge-move + attack): the atomic swoop's prepended MOVE and
  // an earlier hover MOVE both land here.
  const lastMoveFromRef = useRef(new Map<string, Hex>());
  const handleCommandLogEventRef = useRef((row: CommandLogRow) => {});
  // Debounced watermark delta catch-up (see useSupabaseSync.syncUnitDeltas). A
  // command burst fires many log events; one trailing query after 400 ms covers
  // them all and returns rows only when a unit event was actually missed.
  const unitDeltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncUnitDeltasRef = useRef(syncUnitDeltas);
  syncUnitDeltasRef.current = syncUnitDeltas;
  const scheduleUnitDeltaSync = useCallback(() => {
    if (unitDeltaTimerRef.current) clearTimeout(unitDeltaTimerRef.current);
    unitDeltaTimerRef.current = setTimeout(() => {
      unitDeltaTimerRef.current = null;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void syncUnitDeltasRef.current();
    }, 400);
  }, []);
  useEffect(() => () => {
    if (unitDeltaTimerRef.current) clearTimeout(unitDeltaTimerRef.current);
  }, []);
  handleCommandLogEventRef.current = (row) => {
    const steps = parseSubSteps(row.sub_steps);
    if (row.deleted_at == null) {
      for (const step of steps) {
        if (step.type !== 'MOVE' || !step.unitId) continue;
        const hc = step.changes.find(c => c.field === 'hex');
        if (hc && hc.from && typeof hc.from === 'object') lastMoveFromRef.current.set(step.unitId, hc.from as Hex);
      }
    }
    if (row.action_type === 'ROUT') {
      // Routed-retreat + pursuit orchestration (owner modal when multiple options).
      void routFlowRef.current?.handle(row);
      return;
    }
    if (row.action_type === 'END_TURN') {
      setReactionOffers(new Map());
      setReactionMode(null);
      setReactionFormationPicker(null);
    } else {
      for (const step of steps) {
        if (step.type !== 'MOVE') continue;
        // Only live rows re-offer (INSERT and redo; an undone move is skipped).
        if (row.deleted_at != null) continue;
        const hexChange = step.changes.find(c => c.field === 'hex');
        if (!hexChange || typeof hexChange.to !== 'object' || hexChange.to === null) continue;
        const mover = unitsRef.current.find(u => u.id === step.unitId);
        if (!mover) continue;
        // Use the logged end hex as the mover's position (authoritative, and not
        // racy with the units realtime stream). NO immediate prune here: the local
        // `units` may not have the mover's new hex yet, and a stale-position prune
        // would delete a just-created valid offer (the 4-hex-vs-range boundary bug).
        // Re-validation happens via the useEffect below once `units` lands.
        offerRef.current({ ...mover, hex: hexChange.to as Hex });
      }
    }

    // Authoritative convergence on EVERY client: refetch the units this command
    // wrote so the DB's final state always wins. The per-change server writes emit
    // multiple realtime events per unit with the SAME command_seq, and the client's
    // stale-guard drops all but the first - leaving non-actors (e.g. the DM) on an
    // intermediate state (stale formation / archerReactionUsed -> bow still shown).
    // This is the same refetch the executing client does in execute() and undo/redo.
    const touched: string[] = [];
    for (const step of steps) {
      if (step.unitId && step.type !== 'ALLIANCE' && step.type !== 'SCENARIO') touched.push(step.unitId);
    }
    if (touched.length > 0) refreshUnitsByIds(Array.from(new Set(touched)));
    // Belt-and-braces catch-up for MISSED realtime unit events: fetch only rows
    // whose updated_at is newer than the last seen stamp. Empty when nothing was
    // missed, so it costs almost no egress. Debounced to collapse command bursts.
    scheduleUnitDeltaSync();
  };

  useEffect(() => {
    const handler = (payload: any) => handleCommandLogEventRef.current(payload.new as CommandLogRow);
    const channel = supabase
      .channel(`command-reactions:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scenario_command_log', filter: `scenario_id=eq.${scenarioId}` },
        handler,
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scenario_command_log', filter: `scenario_id=eq.${scenarioId}` },
        handler,
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [scenarioId]);

  // Delta catch-up also runs on focus, on tab visibility, and every 15 s while
  // visible, so a client that was backgrounded (or lost realtime events) converges
  // without a reload. Empty result = nothing changed, so the cost stays tiny.
  useEffect(() => {
    const onWake = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void syncUnitDeltasRef.current();
    };
    const interval = setInterval(onWake, 15000);
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, []);


  const {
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
  } = useCombatActions({
    units,
    alliances,
    formationsMap,
    sizeCategories,
    walls,
    structures,
    structureTemplates,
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
    elevateUnit,
    canAttackTarget: canAttackInFog,
    groundZones: effectiveZones,
    freeMove,
    archerReactionEnabled,
    gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
    ships: shipRuntime,
  });

  /** A deck hero (or any attacker) attacks a ground unit/hero from its ship. */
  const handleUnitAttackDrop = useCallback((attackerId: string, targetId: string) => {
    if (controlsLocked || declarationPhase) return;
    if (offerAttackChoice(attackerId, targetId)) return;
    void handleAttackRequest(attackerId, targetId);
  }, [controlsLocked, declarationPhase, offerAttackChoice, handleAttackRequest]);

  /** The single ship-deck prompt's "Attack <hero>" action: fire the selected
   *  weapon (with its upcast damage) at that exposed deck hero directly, without
   *  reopening a second weapon picker. */
  const handleDeckHeroAttack = useCallback((heroId: string) => {
    const pending = pendingShipDrop;
    if (!pending || controlsLocked || declarationPhase) return;
    const weapons = parseWeapons(pending.unit.weaponString || '');
    const chosen = weapons[pending.selectedWeaponIndex];
    if (!chosen) return;
    setPendingShipDrop(null);
    void handleAttackRequest(pending.unit.id, heroId, {
      weaponIndex: pending.selectedWeaponIndex,
      damageDice: withDamageDiceCount(chosen.damageDice, pending.damageDiceCount),
    });
  }, [pendingShipDrop, controlsLocked, declarationPhase, handleAttackRequest]);

  pursuitsRef.current = performPursuits;

  // ---- Routed retreat + pursuit orchestration (deterministic path) ----
  const applyRoutedFlow = useCallback(async (routed: Unit, path: RoutPath, attacker?: Unit | null, heroChoice: 'move' | 'stay' = 'move') => {
    if (routBusy.current) { console.warn('[RoutFlow] busy - skipped', routed.unitName); return; }
    routBusy.current = true;
    setRetreatPick(null);
    setRetreatHoverHex(null);
    console.info('[RoutFlow] begin', routed.unitName, path.dest ? 'move' : 'none');
    try {
      const cur = unitsRef.current;
      const start = cur.find(u => u.id === routed.id);
      if (!start || start.isDeleted) { console.warn('[RoutFlow] unit gone', routed.id); return; }
      const vacated = { ...start.hex };
      const sim = cur.map(u => ({ ...u }));
      let live = sim.find(u => u.id === routed.id)!;

      const throughAll: string[] = [];
      let finalDest: Hex | null = null;
      let blockedReason = path.reason;

      // Re-evaluate after every hop. The pure path may pass through friendlies to
      // reach an empty hex, but if a new empty opens up after one push-through we
      // stop there instead of executing the old precomputed tail.
      for (let hop = 0; hop < 64; hop++) {
        let stepPath: RoutPath;
        try {
          stepPath = routRetreatPath({
            routed: live,
            units: sim,
            alliances,
            formationsMap,
            structures,
            templates: structureTemplates,
            terrainCosts: zoneMpCosts,
            walls,
            allowPassThrough: throughAll.length === 0,
            attacker,
            attackerFrom: null,
            gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
          });
        } catch (err) {
          console.error('[RoutFlow] step error:', err);
          break;
        }
        blockedReason = stepPath.reason ?? blockedReason;
        if (!stepPath.dest) break;
        if (stepPath.through.length === 0) {
          finalDest = stepPath.dest;
          break;
        }
        const hopHex = stepPath.path[0];
        const throughId = stepPath.through[0];
        if (!hopHex || !throughId) break;
        const through = sim.find(u => u.id === throughId);
        const subSteps: SubStep[] = [{
          type: 'MOVE',
          description: `${live.unitName} routs through ${through?.unitName ?? 'a friendly unit'}`,
          unitId: live.id,
          changes: [{ field: 'hex', from: live.hex, to: hopHex }],
        }];
        if (through && stepPath.scatters.includes(throughId)) {
          subSteps.push({
            type: 'FORMATION',
            description: `${through.unitName} disrupted by the rout - Scattered`,
            unitId: through.id,
            changes: [{ field: 'currentFormation', from: through.currentFormation, to: 'Scattered' }],
          });
          through.currentFormation = 'Scattered';
        }
        await execute('MOVE', subSteps, `${live.unitName} routs!`, { chained: true });
        live.hex = hopHex;
        throughAll.push(throughId);
      }

      const didMove = !!finalDest || throughAll.length > 0;
      if (finalDest) {
        const dest = finalDest;
        if (throughAll.length > 0) {
          const names = throughAll.map(id => cur.find(u => u.id === id)?.unitName ?? 'a friendly unit').join(', ');
          addMessage(`${live.unitName} routs through ${names} to (${dest.q}, ${dest.r}).`);
        }
        const subSteps: SubStep[] = [{
          type: 'MOVE',
          description: `${live.unitName} routs to (${dest.q}, ${dest.r})`,
          unitId: live.id,
          changes: [{ field: 'hex', from: live.hex, to: dest }],
        }];
        const hero = findAttachedHero(live, cur);
        if (hero) {
          if (heroChoice === 'stay') {
            subSteps.push(heroDetachStep(hero, `${hero.unitName} stays behind as ${live.unitName} routs`));
          } else {
            subSteps.push(heroRideMoveStep(hero, dest, `${hero.unitName} routs with ${live.unitName}`));
          }
        }
        await execute('MOVE', subSteps, `${live.unitName} routs!`, { chained: true });
        live.hex = dest;
        addMessage(`${live.unitName} routed to (${dest.q}, ${dest.r})`);
      } else {
        addMessage(`${live.unitName} has nowhere to retreat: ${blockedReason ?? 'no legal hex'}. It stands, routed.`);
        addMessage(`${live.unitName} cannot move - it will face a FREE pursue attack if an enemy is in reach.`);
      }

      // Pursuit: leaving the kill zone is resolved by performPursuits. The router
      // is already Routed (no scatter); a rout-through makes the pursuer strike
      // the friendly that let it pass; the roll preference prefers `attacker`.
      // A router with no legal retreat (`!didMove`) is CORNERED - every eligible
      // ZoC unit strikes it in place.
      await performPursuits(live, vacated, didMove ? live.hex : vacated, {
        attacker: attacker ?? null,
        cornered: !didMove,
        throughUnitId: throughAll[0] ?? undefined,
        deferRouting: true,
      });
    } finally {
      routBusy.current = false;
      console.info('[RoutFlow] done');
    }
  }, [unitsRef, alliances, formationsMap, zoneMpCosts, walls, execute, addMessage, performPursuits, verboseMessages]);

  const handleRoutRow = useCallback(async (row: CommandLogRow) => {
    if (row.deleted_at != null) return;
    if (routedHandled.current.has(row.id)) return;
    const steps = parseSubSteps(row.sub_steps);
    const rStep = steps.find(s => s.type === 'ROUT');
    if (!rStep || !rStep.unitId) return;
    console.info('[RoutFlow] ROUT row', row.id, rStep.unitId);
    const routed = unitsRef.current.find(u => u.id === rStep.unitId);
    if (!routed || routed.isDeleted || routed.isHero || (routed.currentUnitHp ?? 1) <= 0) {
      console.warn('[RoutFlow] skip routed guard', routed?.isDeleted, routed?.currentUnitHp);
      return;
    }
    if (routBusy.current || retreatPick) { console.warn('[RoutFlow] busy/pick open'); return; }
    routedHandled.current.add(row.id);
    // Who caused the rout (attacker/caster/archer) so the pursuer prefers them.
    const causePayload = rStep.payload as { cause?: string; causeFrom?: { q: number; r: number; s: number } } | undefined;
    const causeId = causePayload?.cause;
    const attacker = causeId ? unitsRef.current.find(u => u.id === causeId && !u.isDeleted) ?? null : null;
    // A swoop lands the attacker on the victim's hex; its launch hex is the real
    // "incoming direction" the rout flees away from. Fall back to the attacker's
    // last MOVE origin (a hover/charge-move approach) when the payload has none.
    const attackerFrom = causePayload?.causeFrom ?? (causeId ? lastMoveFromRef.current.get(causeId) ?? null : null);
    // Which client orchestrates: the routed unit's owner; the DM fills in when no
    // non-GM participant controls the team.
    const ownerPeers = participantsSync.participants.filter(p => p.role !== 'GM' && p.team === routed.team);
    const isOwner = !effectiveIsGM && myTeam === routed.team;
    const dmActs = effectiveIsGM && ownerPeers.length === 0;
    if (!isOwner && !dmActs) { console.warn('[RoutFlow] not owner/dm', myTeam, routed.team, ownerPeers.length); return; }
    let pathOut: RoutPath = { dest: null, scatters: [], through: [], path: [], reason: 'no legal hex' };
    try {
      pathOut = routRetreatPath({
        routed,
        units: unitsRef.current,
        alliances,
        formationsMap,
        structures,
        templates: structureTemplates,
        terrainCosts: zoneMpCosts,
        walls,
        attacker,
        attackerFrom,
        gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
      });
      console.info('[RoutFlow] path', pathOut.dest, pathOut.through.length, pathOut.scatters.length);
    } catch (err) {
      console.error('[RoutFlow] path error:', err);
    }
    setRetreatHoverHex(null);
    setRetreatHeroChoice('move');
    setRetreatPick({ unit: routed, attacker, path: pathOut, hero: findAttachedHero(routed, unitsRef.current) });
  }, [unitsRef, alliances, formationsMap, structures, structureTemplates, backgroundConfig, participantsSync.participants, myTeam, effectiveIsGM, retreatPick, applyRoutedFlow]);
  routFlowRef.current = { handle: handleRoutRow };

  // Local-window rout event (dispatched by routeUnit on the acting client): open
  // the retreat modal immediately instead of waiting on realtime.
  useEffect(() => {
    const onLocalRout = (e: Event) => {
      const d = (e as CustomEvent<{ unitId: string; causeId?: string | null; causeFrom?: { q: number; r: number; s: number } | null }>).detail;
      if (!d?.unitId) return;
      const pseudo: CommandLogRow = {
        id: `local-rout-${d.unitId}`,
        scenario_id: scenarioId,
        player_id: playerId,
        player_name: '',
        action_type: 'ROUT',
        description: 'local rout',
        sub_steps: [{ type: 'ROUT', description: 'local rout', unitId: d.unitId, changes: [], payload: (d.causeId || d.causeFrom) ? { ...(d.causeId ? { cause: d.causeId } : {}), ...(d.causeFrom ? { causeFrom: d.causeFrom } : {}) } : undefined }],
        chained: true,
        created_at: new Date().toISOString(),
        deleted_at: null,
        seq: 0,
      };
      void routFlowRef.current?.handle(pseudo);
    };
    window.addEventListener('quitter:rout', onLocalRout);
    return () => window.removeEventListener('quitter:rout', onLocalRout);
  }, [scenarioId, playerId]);

  // Deployed war machines scatter the instant they are in a hostile ZoC (for any
  // reason, including an airborne flyer's vertical ZoC). The war machine's team
  // owner (or the DM when no player owns that team) issues one undoable command;
  // deployment is cleared, formation becomes Scattered, and load state is KEPT.
  useEffect(() => {
    if (warMachineScatterBusy.current) return;
    const targets = deployedWarMachinesInHostileZoc(units, alliances, formationsMap, structures, structureTemplates);
    if (targets.length === 0) return;
    const mine = targets.filter(u => {
      const hasPlayerOwner = participantsSync.participants.some(p => p.role !== 'GM' && p.team === u.team);
      if (effectiveIsGM) return !hasPlayerOwner;
      return myTeam === u.team;
    });
    if (mine.length === 0) return;
    warMachineScatterBusy.current = true;
    const subSteps: SubStep[] = mine.map(u => ({
      type: 'FORMATION',
      description: `${u.unitName} scatters - deployment lost`,
      unitId: u.id,
      changes: [
        { field: 'deployedWarMachine', from: true, to: false },
        { field: 'currentFormation', from: u.currentFormation, to: 'Scattered' },
        { field: 'organizationLevel', from: u.organizationLevel, to: 0 },
      ],
    }));
    const text = mine.length === 1
      ? `${mine[0].unitName} scatters in a hostile zone of control - deployment lost`
      : `${mine.length} deployed war machines scatter in hostile zones of control - deployment lost`;
    void execute('FORMATION', subSteps, text, { message: text, chained: true })
      .finally(() => { warMachineScatterBusy.current = false; });
  }, [units, alliances, formationsMap, structures, structureTemplates, myTeam, effectiveIsGM, participantsSync.participants, execute]);


  const {
    pendingCastOverBudget,
    setPendingCastOverBudget,
    handleResolveCast,
    requestResolveCast,
  } = useCastActions({
    magicCast,
    units,
    alliances,
    formationsMap,
    isGM: effectiveIsGM,
    playerId,
    execute,
    addError,
    resolveShipAreaCast,
  });

  // ---- Swoop targeting mode ------------------------------------------------
  // Armed by Swoop! on an airborne flyer. The mode is derived from the live
  // unit, so it ends implicitly the moment the charge no longer holds (attack,
  // undo, turn change); an invalid drop never clears it.
  const swoopUnit = swoopUnitId
    ? (units.find(u => u.id === swoopUnitId && !u.isDeleted) ?? null)
    : null;
  const swoopActive = !!swoopUnit && isSwooping(swoopUnit, structureSurfaceAt(swoopUnit.hex, structures, structureTemplates));
  const swoopCtx = { units, alliances, formations: formationsMap, structures, structureTemplates, archerReactionEnabled };
  const endCharge = useCallback(async (unit: Unit | null) => {
    if (!unit) return;
    if (swoopUnitId === unit.id) setSwoopUnitId(null);
    if (unit.isCharging) await performChargeEnd(unit, false);
  }, [swoopUnitId, performChargeEnd]);
  const endSwoop = useCallback(async () => {
    await endCharge(swoopUnit);
  }, [endCharge, swoopUnit]);
  // Arm only for a Swoop! (airborne flyer), never a grounded Charge!.
  const startChargeFromMenu = useCallback(async (unit: Unit) => {
    const willSwoop = isAirborne(unit.elevation, structureSurfaceAt(unit.hex, structures, structureTemplates)) && canFly(unit);
    await chargeWithPool(unit);
    if (willSwoop) setSwoopUnitId(unit.id);
  }, [chargeWithPool, structures, structureTemplates]);

  const {
    handleMouseMove,
    handleMouseLeave,
    handleMouseDown,
    handleMouseUp,
    handleRightClick,
    hoveredHex,
    draggingUnitId,
    draggingShipId,
    getShipAtScreen,
    offsetX,
    offsetY,
    zoom,
    getHexFromScreen,
    getUnitAt,
    getUnitAtScreen,
    getWallEdgeAt,
    centerMap,
    centerOn,
    panBy,
  } = useHexGrid({
    canvasRef,
    size: HEX_SIZE,
    gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS,
    units: displayUnits,
    ships: interactiveShips,
    onShipMove: (controlsLocked || declarationPhase) ? () => {} : handleShipMove,
    onBoardShipDrop: (controlsLocked || declarationPhase) ? () => {} : (unitId) => { void onBoardShipDrop(unitId); },
    onShipRightClick: (grabbable, clientX, clientY) => {
      if (controlsLocked) return;
      if (declarationPhase && !effectiveIsGM) return;
      if (shipFireMode) { setShipFireMode(null); return; }
      const ship = shipRuntime.find(s => s.id === grabbable.id);
      if (!ship) return;
      if (!effectiveIsGM && !canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)) return;
      const estW = 200;
      const estH = 220;
      const px = Math.max(8, Math.min(clientX, (typeof window !== 'undefined' ? window.innerWidth : 0) - estW - 8));
      const py = Math.max(8, Math.min(clientY, (typeof window !== 'undefined' ? window.innerHeight : 0) - estH - 8));
      setContextMenuUnit(null);
      setContextMenuShip(ship);
      setContextMenuPos({ x: px, y: py });
    },
    onShipClick: (ship, clientX, clientY) => {
      if (controlsLocked) return;
      if (declarationPhase) {
        setShipFireMode(null);
                  const live = shipRuntime.find(s => s.id === ship.id && !s.isDeleted);
        if (live && live.declaredRound !== turnNumber
          && (effectiveIsGM
            || (!!myTeam && (shipControlTeam(live, units, alliances) === myTeam
              || shipHasLivingHeroOfTeam(live, units, myTeam))))) {
          openSpeedPanel(live.id);
        }
        setSelectedShipId(ship.id);
        setSelectedHex(null);
        setSelectedUnit(null);
        void clientX; void clientY;
        return;
      }
      if (swoopActive && swoopUnit) {
        const verdict = swoopDropVerdict(swoopUnit, null, swoopCtx);
        addError(verdict.ok ? `${swoopUnit.unitName} must swoop onto a target.` : verdict.message);
        return;
      }
      if (warMachineFireMode) {
        const unit = units.find(u => u.id === warMachineFireMode && !u.isDeleted);
        const live = shipRuntime.find(s => s.id === ship.id && !s.isDeleted);
        if (!unit || !live?.hex || !unit.hex) { setWarMachineFireMode(null); return; }
        const weapon = warMachineWeapon(parseWeapons(unit.weaponString || ''));
        const dist = rangedEffectiveDistance(hexDistance(unit.hex, live.hex), unit.elevation ?? 0, live.elevation ?? 0);
        const inArc = inFacingSector(unit.hex, unit.facing, live.hex);
        const rangeBonus = rangeBonusAt(unit, groundZones);
        if (!weapon || !inArc || dist < (weapon.minRange ?? 0) || dist > weapon.maxRange + rangeBonus) {
          addError('That ship is outside the war machine\'s 60deg arc or range.');
          setWarMachineFireMode(null);
          return;
        }
        setWarMachineFireMode(null);
        void resolvePendingShipAttack(buildShipDrop(unit, live, 0, 0, true, false));
        return;
      }
      if (tryShipFire(ship.hex)) return;
      const live = shipRuntime.find(s => s.id === ship.id);
      if (live && shipMode === 'wildspace' && live.declaredRound !== turnNumber
          && (declarationPhase
            ? (effectiveIsGM || (!!myTeam && shipControlTeam(live, units, alliances) === myTeam))
            : canControlShip(live, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance))) {
        openSpeedPanel(live.id);
      }
      if (declarationPhase) {
        setSelectedShipId(ship.id);
        setSelectedHex(null);
        setSelectedUnit(null);
        return;
      }
      setSelectedShipId(ship.id);
      setSelectedHex(null);
      setSelectedUnit(null);
      void clientX; void clientY;
    },
    canGrabShip: grabbable => {
      if (controlsLocked || swoopActive || declarationPhase) return false;
      const ship = shipRuntime.find(s => s.id === grabbable.id);
      if (!ship) return false;
      if (shipIsLocked(ship, shipRuntime)) return false;
      // A destroyed wreck is DM-drag only (free reposition); players cannot move it.
      if (shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp)) return effectiveIsGM;
      return canControlShip(ship, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance);
    },
    onUnitMove: (controlsLocked || declarationPhase)
      ? () => {}
      : reactionMode
        ? (unitId, targetHex) => { if (unitId === reactionMode.archer.id) handleReactionMove(unitId, targetHex); }
        : (unitId, targetHex) => {
            // A declared swoop is locked to its target: an empty/other hex drop
            // posts an error and leaves the swoop armed (Esc / End swoop ends it).
            if (swoopActive && swoopUnit && unitId === swoopUnit.id) {
              const verdict = swoopDropVerdict(swoopUnit, null, swoopCtx);
              addError(verdict.ok ? `${swoopUnit.unitName} must swoop onto a target.` : verdict.message);
              return;
            }
            const u = units.find(x => x.id === unitId);
            if (!u || !canControlUnit(u)) return;
            // Withdraw is disabled while airborne: a drop onto a would-be withdraw
            // hex reports the error instead of moving.
            if (isAirborne(u.elevation, structureSurfaceAt(u.hex, structures, structureTemplates)) && !freeMove && canWithdraw(u) && !u.isCharging) {
              const occupied = computeOccupiedHexes(units, unitId);
              const threatHexes = computeThreatHexes(units, unitId, alliances, formationsMap, structures, structureTemplates, threatShips);
              const dests = withdrawDestinations(u, occupied, threatHexes);
              if (dests.some(hx => hx.q === targetHex.q && hx.r === targetHex.r)) {
                addError('Cannot withdraw during flight.');
                return;
              }
            }
            // A drag one hex into a rear hex is a WITHDRAW (2 actions, no face
            // change, no scatter/pursue) - not a normal move. Confirm the cost.
            // Under free-move there is no cost, so it is just a free move.
            if (!freeMove && canWithdraw(u) && !u.isCharging) {
              const occupied = computeOccupiedHexes(units, unitId);
              const threatHexes = computeThreatHexes(units, unitId, alliances, formationsMap, structures, structureTemplates, threatShips);
              const dests = withdrawDestinations(u, occupied, threatHexes);
              if (dests.some(hx => hx.q === targetHex.q && hx.r === targetHex.r)) {
                setWithdrawConfirm({ unit: u, dest: targetHex });
                return;
              }
            }
            handleUnitMove(unitId, targetHex);
          },
    onHexClick: (hex, unit, clientX, clientY) => {
      // Swoop mode: only a legal ground swoop target is accepted. A target unit
      // under the click is a valid drop even though it is not grabbable (only the
      // swooping flyer is), so use the clicked unit here.
      if (swoopActive && swoopUnit) {
        const target = unit && unit.id !== swoopUnit.id && !unit.isDeleted ? unit : null;
        const verdict = swoopDropVerdict(swoopUnit, target, swoopCtx);
        if (!verdict.ok) { addError(verdict.message); return; }
        if (target && !canAttackInFog(swoopUnit, target)) {
          addError(`${swoopUnit.unitName} cannot see ${target.unitName} - it is hidden in the dark beyond the side's sight`);
          return;
        }
        if (target) { void performSwoopDrop(swoopUnit.id, target.id); return; }
        addError(`${swoopUnit.unitName} must swoop onto a target.`);
        return;
      }
      // Deployed war-machine Fire mode: hostile unit targets are resolved in
      // onUnitClick; here resolve destructible wall edges and hex structures.
      if (warMachineFireMode) {
        if (unit && unit.id !== warMachineFireMode && !unit.isDeleted) return;
        const attacker = units.find(u => u.id === warMachineFireMode && !u.isDeleted);
        const weapon = attacker ? warMachineWeapon(parseWeapons(attacker.weaponString || '')) : null;
        if (!attacker?.hex || !weapon) { setWarMachineFireMode(null); return; }
        const rangeBonus = rangeBonusAt(attacker, groundZones);
        const inFireZone = (h: Hex) => {
          const dist = rangedEffectiveDistance(
            hexDistance(attacker.hex, h),
            attacker.elevation ?? 0,
            structureSurfaceAt(h, structures, structureTemplates),
          );
          return inFacingSector(attacker.hex, attacker.facing, h)
            && dist >= (weapon.minRange ?? 0)
            && dist <= weapon.maxRange + rangeBonus;
        };
        const ship = shipRuntime.find(s => !s.isDeleted && s.hex && s.hex.q === hex.q && s.hex.r === hex.r);
        if (ship?.hex) {
          const ownAlliance = allianceOf(attacker.team, alliances);
          const shipAlliance = shipOwnerAlliance(ship, units, alliances);
          if (shipAlliance !== null && shipAlliance === ownAlliance) {
            addError('That ship is not hostile.');
            setWarMachineFireMode(null);
            return;
          }
          if (!inFireZone(ship.hex)) {
            addError('That ship is outside the war machine\'s 60deg arc or range.');
            setWarMachineFireMode(null);
            return;
          }
          setWarMachineFireMode(null);
          void resolvePendingShipAttack(buildShipDrop(attacker, ship, 0, 0, true, false));
          return;
        }
        const edge = clientX !== undefined && clientY !== undefined ? getWallEdgeAt(clientX, clientY) : null;
        if (edge && walls[edge.key] && isDestructibleWall(walls[edge.key])) {
          const [ha, hb] = edgeHexes(edge);
          if (!inFireZone(ha) && !inFireZone(hb)) {
            addError('That barrier is outside the war machine\'s 60deg arc or range.');
            setWarMachineFireMode(null);
            return;
          }
          setWarMachineFireMode(null);
          void performWallAttack(attacker, edge, false, true);
          return;
        }
        const key = `${hex.q},${hex.r}`;
        const inst = structures[key];
        const template = inst ? structureTemplates[inst.templateId] : undefined;
        if (inst && template && isAttackableHexStructure(template, inst)) {
          if (!inFireZone(hex)) {
            addError('That structure is outside the war machine\'s 60deg arc or range.');
            setWarMachineFireMode(null);
            return;
          }
          setWarMachineFireMode(null);
          void performStructureAttack(attacker, hex, false, true);
          return;
        }
        addError('Select a hostile unit, ship, or structure in the war machine\'s 60deg fire arc.');
        setWarMachineFireMode(null);
        return;
      }
      // A ship weapon is armed for targeting: this click is the target.
      if (tryShipFire(hex)) return;
      // Locked reaction mode: only Esc ends it; clicks are inert.
      if (reactionMode) return;
      // A clone is armed: this click places it (consumes the click).
      if (handleCloneClick(hex)) return;
      // GM structure brush: place (or select) a structure on the nearest edge / hex.
      if (effectiveIsGM && structurePaletteId && clientX !== undefined && clientY !== undefined) {
        const anchor = structureTemplates[structurePaletteId]?.anchor;
        if (anchor === 'edge') {
          const dir = edgeDirAtClient(hex, clientX, clientY);
          if (dir !== null) void paintStructureEdge(hex.q, hex.r, dir);
        } else if (anchor === 'hex') {
          void paintStructureHex(hex.q, hex.r);
        }
        return;
      }
      // Effect zones: GM or any assigned player may paint.
      if (zoneTemplate && canPaintZones) { void placeOrToggleZone(hex.q, hex.r); return; }
      setSelectedHex(hex);
      setSelectedUnit(null);
    },
    onUnitClick: (unit, clientX, clientY) => {
      if (controlsLocked || reactionMode) return;
      // In swoop mode a click on the target is resolved by `onHexClick` (the
      // target is not grabbable, so the click is routed as a hex click).
      if (swoopActive) return;
      if (warMachineFireMode) {
        const attacker = units.find(u => u.id === warMachineFireMode && !u.isDeleted);
        if (!attacker?.hex || !unit.hex || !isHostile(attacker.team, unit.team, alliances)) {
          setWarMachineFireMode(null);
          return;
        }
        const weapon = warMachineWeapon(parseWeapons(attacker.weaponString || ''));
        const dist = rangedEffectiveDistance(hexDistance(attacker.hex, unit.hex), attacker.elevation ?? 0, unit.elevation ?? 0);
        const inArc = inFacingSector(attacker.hex, attacker.facing, unit.hex);
        const rangeBonus = rangeBonusAt(attacker, groundZones);
        if (!weapon || !inArc || dist < (weapon.minRange ?? 0) || dist > weapon.maxRange + rangeBonus) {
          addError('That unit is outside the war machine\'s 60deg arc or range.');
          setWarMachineFireMode(null);
          return;
        }
        setWarMachineFireMode(null);
        const wmIdx = warMachineWeaponIndex(parseWeapons(attacker.weaponString || ''));
        if (wmIdx < 0) { addError(`${attacker.unitName} has no war machine weapon.`); return; }
        void handleAttackRequest(attacker.id, unit.id, { weaponIndex: wmIdx, deployedFire: true });
        return;
      }
      if (unit.deployedWarMachine) {
        const w = TOKEN_WIDTH * zoom;
        const h = TOKEN_HEIGHT * zoom;
        const p = hexToPixel(unit.hex, HEX_SIZE);
        const cx = p.x * zoom + offsetX;
        const cy = p.y * zoom + offsetY;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const a = (((Math.floor(unit.facing) || 0) % 6) * Math.PI) / 3;
        const lx = dx * Math.cos(a) + dy * Math.sin(a);
        const ly = -dx * Math.sin(a) + dy * Math.cos(a);
        const onFire = lx >= -w * 0.22 && lx <= w * 0.22 && ly >= h * 0.34 && ly <= h * 0.5;
        if (onFire) {
          void handleWarMachineFireClick(unit);
          return;
        }
        setSelectedUnit(unit);
        return;
      }
      if (tryShipFire(unit.hex)) return;
      if (handleCloneClick(unit.hex)) return;
      setSelectedUnit(unit);
      // Clicking an archer's reaction button arms that archer's reaction mode.
      if (!unit.isDeleted && !unit.archerReactionUsed && reactionOffers.has(unit.id) && canReactToUnit(unit)) {
        setReactionMode({ archer: unit, moverId: reactionOffers.get(unit.id)! });
        return;
      }
      // A front- or back-attached hero reacts from its host's click when the host
      // itself has no offer (its bow is drawn on the hero's sub-token). A back
      // hero only has an offer when the mover is in its host's rear cone.
      const reactingHero = units.find(u =>
        u.attachedToUnitId === unit.id && (u.attachedPosition === 'front' || u.attachedPosition === 'back') && !u.isDeleted &&
        !u.archerReactionUsed && reactionOffers.has(u.id) && canReactToUnit(u));
      if (reactingHero) {
        setReactionMode({ archer: reactingHero, moverId: reactionOffers.get(reactingHero.id)! });
        return;
      }
      // AI assist: a plain click on an AI-eligible token toggles its opt-out
      // (OK included <-> grey "skipped" badge). Clicks are ignored mid-Execute.
      if (canUseAiAssist && !aiBusy) {
        const aiHostedBy = new Set<string>();
        for (const u of units) if (u.attachedToUnitId && !u.isDeleted) aiHostedBy.add(u.attachedToUnitId);
        if (
          !unit.isDeleted &&
          isAiControllable(unit, { alliances, teams: aiTeams, activeAlliance: currentTurnAlliance, gridRadius: backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS }, aiHostedBy)
        ) {
          toggleAiExcluded(unit.id);
        }
      }
    },
    onHexRightClick: (hex, unit, clientX, clientY) => {
      if (controlsLocked) return;
      if (shipFireMode) { setShipFireMode(null); return; }
      if (cloneZone) { setCloneZone(null); return; }
      // GM structure brush: right-click removes the nearest structure.
      if (effectiveIsGM && structurePaletteId) {
        const anchor = structureTemplates[structurePaletteId]?.anchor;
        if (anchor === 'edge') {
          const dir = edgeDirAtClient(hex, clientX, clientY);
          if (dir !== null) void clearStructureKey(edgeRef(hex.q, hex.r, dir).key);
        } else if (anchor === 'hex') {
          void clearStructureKey(`${hex.q},${hex.r}`);
        }
        return;
      }
      if (reactionMode) {
        // Locked: only the reacting archer's right-click changes formation.
        if (unit && unit.id === reactionMode.archer.id) {
          setReactionFormationPicker(unit);
        }
        return;
      }
      if (unit && !unit.isDeleted && !(declarationPhase && !effectiveIsGM)
        && (effectiveIsGM || ((!unit.hidden && canControlUnit(unit)) && canSeeHex(unit.hex)))) {
        setContextMenuShip(null);
        setContextMenuUnit(unit);
        // Keep the menu on-screen (tooltip-style clamp).
        const estW = 260;
        const estH = 460;
        const px = Math.max(8, Math.min(clientX, (typeof window !== 'undefined' ? window.innerWidth : 0) - estW - 8));
        const py = Math.max(8, Math.min(clientY, (typeof window !== 'undefined' ? window.innerHeight : 0) - estH - 8));
        setContextMenuPos({ x: px, y: py });
        return;
      }
      // Empty hex with ground-effect zones -> "Effects at hex" menu.
      if (hex && groundZones.some(z => z.q === hex.q && z.r === hex.r)) {
        const px = Math.max(8, Math.min(clientX, (typeof window !== 'undefined' ? window.innerWidth : 0) - 240));
        const py = Math.max(8, Math.min(clientY, (typeof window !== 'undefined' ? window.innerHeight : 0) - 260));
        setZoneMenu({ hex, x: px, y: py });
      }
    },
    onUnitHover: (unit, screenX, screenY) => {
      if (retreatPick) return; // suppress tooltips while the rout modal is open
      if (unit.isDeleted || (unit.hidden && !effectiveIsGM)) return;
      if (!effectiveIsGM && !canSeeHex(unit.hex)) return;
      setHoveredShip(null);
      setHoveredUnit(unit);
      setTooltipPos({ x: screenX, y: screenY });
    },
    onUnitLeave: () => {
      dismissUnitTooltip();
    },
    onShipHover: (grabbable, screenX, screenY) => {
      if (retreatPick) return;
      const ship = shipRuntime.find(s => s.id === grabbable.id && !s.isDeleted);
      if (!ship?.hex) return;
      if (ship.hidden && !effectiveIsGM) return;
      if (!effectiveIsGM && !canSeeHex(ship.hex)) return;
      setHoveredUnit(null);
      setHoveredShip({ shipId: ship.id, x: screenX, y: screenY });
    },
    onShipLeave: () => setHoveredShip(null),
    onAttack: (controlsLocked || declarationPhase) ? undefined : (attackerId, targetId) => {
      if (reactionMode) { requestReactionAttack(attackerId, targetId); return; }
      // Swoop targeting mode: only a legal ground swoop target is accepted. Any
      // other drop posts the shared refusal message and keeps the mode armed.
      if (swoopActive && swoopUnit) {
        if (attackerId !== swoopUnit.id) return;
        const swoopTarget = units.find(u => u.id === targetId && !u.isDeleted) ?? null;
        const verdict = swoopDropVerdict(swoopUnit, swoopTarget, swoopCtx);
        if (!verdict.ok) { addError(verdict.message); return; }
        if (swoopTarget && !canAttackInFog(swoopUnit, swoopTarget)) {
          addError(`${swoopUnit.unitName} cannot see ${swoopTarget.unitName} - it is hidden in the dark beyond the side's sight`);
          return;
        }
        if (swoopTarget) { void performSwoopDrop(swoopUnit.id, swoopTarget.id); return; }
      }
      const attacker = units.find(u => u.id === attackerId);
      const target = units.find(u => u.id === targetId);
      // A CLIMBING unit dropped on its target occupant, while still below the wall
      // top, continues climbing (it only stops at the top). At/above the top it
      // falls through to a normal attack (gated to the wall top in combat).
      if (attacker && target && attacker.climbTo) {
        const t = parseClimbTo(attacker.climbTo);
        if (t && target.hex.q === t.q && target.hex.r === t.r) {
          const topSurf = structureSurfaceAt(target.hex, structures, structureTemplates);
          if ((attacker.elevation ?? 0) < topSurf) { void handleUnitMove(attackerId, target.hex); return; }
        }
      }
      // A fly-capable unit dropped on a HEX occupied by a STANDING unit (ground or
      // a structure top) opens the unified flyer modal (Move / Swoop attack /
      // Range attack) when the hex is a legal fly destination. An airborne
      // occupant is not a destination -> plain attack.
      if (attacker && target && canFly(attacker)
          && !isAirborne(target.elevation, structureSurfaceAt(target.hex, structures, structureTemplates))) {
        const hostile = isHostile(attacker.team, target.team, alliances);
        const hostileVisible = hostile && canAttackInFog(attacker, target);
        const canSwoop = hostileVisible && !!planSwoopDrop(attackerId, targetId);
        if ((hostileVisible || !hostile) && beginFlyerDrop(attacker, target, { canSwoop, isHostile: hostileVisible })) return;
      }
      // Ground attacker vs a garrison on a HIGHER structure top: offer Climb & attack
      // (melee after scaling the wall) or attack from the ground (ranged).
      if (attacker && target && !attacker.climbTo && !canFly(attacker) && !attacker.mountId && !attacker.mountName
          && isHostile(attacker.team, target.team, alliances)
          && areHexesAdjacent(attacker.hex, target.hex)) {
        const top = structureSurfaceAt(target.hex, structures, structureTemplates);
        if (top > (attacker.elevation ?? 0) && (target.elevation ?? 0) >= top) {
          setPendingClimbAttack({ attackerId, targetId, garrison: target.unitName });
          return;
        }
      }
      // Ground / airborne drop: offer the combined weapon + mount/rider picker
      // when there is a real choice (>1 weapon can attack, or the target rides a
      // rider); otherwise attack directly.
      if (offerAttackChoice(attackerId, targetId)) return;
      void handleAttackRequest(attackerId, targetId);
    },
    walls,
    canAttackWallEdge: (unitId, edge) => (reactionMode ? false : canAttackWallEdge(unitId, edge)),
    canAttemptWallEdge: (unitId, edge) => (reactionMode ? false : canAttemptWallEdge(unitId, edge)),
    onAttackWall: (unitId, edge) => {
      const unit = units.find(u => u.id === unitId);
      if (unit) void performWallAttack(unit, edge);
    },
    canAttemptStructure: (unitId, hex) => (reactionMode ? false : canAttemptStructure(unitId, hex)),
    onAttackStructure: (unitId, hex) => {
      const unit = units.find(u => u.id === unitId);
      if (unit) void performStructureAttack(unit, hex);
    },
    onHoverWallEdge: setHoveredWallEdge,
    onHoverStructureHex: setHoveredStructureHex,
    targetFilter,
    onHexHover: (hex, x, y) => setInfoHover({ kind: 'hex', hex, x, y }),
    onEdgeHover: (edge, x, y) => setInfoHover({ kind: 'edge', edge, x, y }),
    onHexLeave: () => setInfoHover(null),
    onEdgeLeave: () => setInfoHover(null),
    canGrabUnit: (unit) => (swoopActive
      ? unit.id === swoopUnit!.id
      : reactionMode
        ? unit.id === reactionMode.archer.id
        : canControlUnit(unit) && !(unit.deployedWarMachine && !freeMove)),
    onGrabUnit: (unit) => { if (unit.attachedToUnitId) setActiveHeroId(unit.id); },
    onPing: (hex) => pingAtHex(hex, playerName, pingColor),
    activeHeroId,
    customDraw,
    autoCenter: isInitialLoad,
    backgroundImage: backgroundConfig ? { url: backgroundConfig.imageUrl, offsetX: backgroundConfig.offsetX, offsetY: backgroundConfig.offsetY, scale: backgroundConfig.scale } : null,
    overlayMap,
    readOnly: controlsLocked,
  });
  // Keep the dragged unit visible in every filter mode (read by useCanvasDraw).
  draggedUnitIdRef.current = draggingUnitId;

  const handleHeroDropToMap = useCallback((heroId: string, clientX: number, clientY: number, shiftKey = false) => {
    const hero = units.find(u => u.id === heroId && !u.isDeleted);
    const shipId = hero?.attachedToShipId;
    const ship = shipId ? shipRuntime.find(s => s.id === shipId) : undefined;
    if (!hero || !ship?.hex) return;
    if (!canControlUnit(hero)) {
      addError('You can only command your own heroes on your alliance turn.');
      return;
    }
    const hex = getHexFromScreen(clientX, clientY);
    const origin = unitCombatPosition(hero, shipRuntime);
    const attackerFromDeck: Unit = { ...hero, hex: origin.hex, elevation: origin.elevation };

    // Enemy unit/hero token under the cursor: normal ranged attack from the deck.
    const targetUnit = getUnitAtScreen(clientX, clientY);
    if (targetUnit && targetUnit.id !== hero.id && isHostile(hero.team, targetUnit.team, alliances)) {
      handleUnitAttackDrop(hero.id, targetUnit.id);
      return;
    }

    // Enemy ship sprite: fire the hero's own weapon at it (its picker offers any
    // exposed deck heroes as targets).
    const grabbableShip = !targetUnit ? getShipAtScreen(clientX, clientY) : undefined;
    if (grabbableShip) {
      const targetShip = shipRuntime.find(s => s.id === grabbableShip.id && !s.isDeleted);
      if (targetShip && targetShip.id !== ship.id && targetShip.hex) {
        const heroAlliance = allianceOf(hero.team, alliances);
        const targetAlliance = shipOwnerAlliance(targetShip, units, alliances);
        if (targetAlliance !== null && heroAlliance !== targetAlliance) {
          void onDeckHeroAttackShip(hero, targetShip.hex);
          return;
        }
      }
    }

    // Shift + drop: attack a wall/gate/tower, reusing the normal structure rules.
    if (shiftKey) {
      const wallEdge = getWallEdgeAt(clientX, clientY);
      if (wallEdge) {
        void performWallAttack(attackerFromDeck, wallEdge);
        return;
      }
      if (hex && structures[`${hex.q},${hex.r}`]) {
        void performStructureAttack(attackerFromDeck, hex);
        return;
      }
    }

    // Empty ground: the existing disembark behaviour.
    if (!hex) return;
    void handleDisembarkHero(heroId, hex);
  }, [units, shipRuntime, getHexFromScreen, getUnitAtScreen, getShipAtScreen, getWallEdgeAt, canControlUnit, addError, alliances, handleUnitAttackDrop, onDeckHeroAttackShip, performWallAttack, performStructureAttack, structures, handleDisembarkHero]);

  // When the rout modal opens: center the map on the routed unit and clear hover
  // so the tooltip never covers it.
  useEffect(() => {
    if (retreatPick) {
      dismissTooltips();
      setRetreatHoverHex(null);
      centerOn(retreatPick.unit.hex);
    }
  }, [retreatPick, centerOn, dismissTooltips]);

  // Any modal/dialog opened over the canvas must hide the hover tooltips so they
  // never cover (or float above) the dialog. The canvas has no reliable leave
  // event while an overlay is under the cursor, so clear on the open edge too.
  // Rotate / about-turn soft gate: a rotate costs 1 MP (2 for a mounted
  // about-turn, plus an org drop); when the unit has neither the pool nor a
  // convertible action, confirm first (MP/actions may go negative). Free
  // rotations (Scattered/Routed/free-move) never prompt.
  const [pendingRotate, setPendingRotate] = useState<PendingRotate | null>(null);
  const requestRotate = useCallback((unit: Unit, direction: 'left' | 'right', steps: number) => {
    // A deployed war machine may only turn 60deg (2 actions); 180deg is not allowed.
    if (unit.deployedWarMachine && steps === 3) {
      addMessage(`${unit.unitName} (deployed war machine) cannot about-turn - only a 60deg turn is allowed`);
      return;
    }
    const surface = structureSurfaceAt(unit.hex, structures, structureTemplates);
    const freeRotate = unit.isHero || freeMove || unit.currentFormation === 'Scattered' || isUnitRouted(unit);
    // A mounted Close-Order about-turn is blocked - let rotateUnit report it.
    if (steps === 3 && (unit.mountId || unit.mountName) && unit.currentFormation === 'Close Order') {
      void rotateUnit(unit, direction, unitMaxMP(unit), steps, surface);
      return;
    }
    // War machine in Open Order: each 60deg step costs 2 actions (no MP).
    const wmActionCost = warMachineTurnActionCost(unit, steps);
    if (wmActionCost != null) {
      if ((unit.actionsAvailable ?? 0) >= wmActionCost) {
        void rotateUnit(unit, direction, unitMaxMP(unit), steps, surface);
      } else {
        setPendingRotate({ unit, direction, steps, cost: wmActionCost, poolLabel: 'actions', kind: 'actions' });
      }
      return;
    }
    const fly = isAirborne(unit.elevation, surface) && canFly(unit);
    const pool = fly ? (unit.flySpeedAvailable ?? 0) : unit.movementPointsAvailable;
    const cost = steps === 3
      ? (unit.mountId || unit.mountName ? getSetting('about_turn_cost_mounted', 2) : getSetting('about_turn_cost_foot', 1))
      : 1;
    if (isRotationAffordable(pool, unit.actionsAvailable ?? 0, cost, freeRotate)) {
      void rotateUnit(unit, direction, unitMaxMP(unit), steps, surface);
    } else {
      setPendingRotate({ unit, direction, steps, cost, poolLabel: fly ? 'FP' : 'MP' });
    }
  }, [structures, structureTemplates, freeMove, rotateUnit, unitMaxMP, addMessage]);

  const anyModalOpen = !!(
    contextMenuUnit || withdrawConfirm || effectMenuUnit || retreatPick ||
    reactionFormationPicker || showScenarioSettings || showHalloweenSiege || attachModal ||
    pendingMountTarget || pendingAttackChoice || pendingReactionChoice || freePlacement || freePlacementAir || pendingElevation || pendingHeroFall ||
    pendingStructureAction || pendingClimbAttack ||
    pendingLeaveHero || showGmTeamPick || magicCast.cast || editUnit || effectDrop ||
    effectEdit || entryPrompt || zoneMenu || hexEffectsModal || showStats || sharedStats ||
    otherActionHero || structureEditKey ||
    pendingDescent ||
    pendingMove || pendingAttack || pendingAttackCap || pendingShipWeaponDeck || pendingShipObjectTarget || pendingHeroAttachConversion ||
    pendingAttachOverBudget ||
    pendingFormation || pendingCastOverBudget || pendingChargeAttack ||
    pendingRotate ||
    pendingChargeThrough || pendingWeaponSwitch || pendingWallAttack
  );
  useEffect(() => {
    if (anyModalOpen) dismissTooltips();
  }, [anyModalOpen, dismissTooltips]);

  // The aim facing for a loose (facing-less) charger's single front wedge - from
  // its hex toward the cursor hex. Recomputed only when the aim crosses a 60deg
  // sector, so the heavier overlay below recomputes only then.
  const chargeAimFacing = useMemo(() => {
    if (!draggingUnitId || !hoveredHex) return null;
    const u = units.find(x => x.id === draggingUnitId);
    if (!u || !u.isCharging || !isLooseUnit(u, formationsMap[u.currentFormation])) return null;
    if (u.hex.q === hoveredHex.q && u.hex.r === hoveredHex.r) return null;
    return facingToward(u.hex, hoveredHex);
  }, [draggingUnitId, hoveredHex, units, formationsMap]);

  // The drag-ghost target follows the MOUSE-OVER HITBOX: an offset token when the
  // cursor sits on one, else the hovered hex (a ground unit / structure / empty hex
  // all resolve to the hex centre). Suppressed for structure/edge drops, which use
  // their own yellow highlight instead (one indicator per drop).
  const dragGhostPos = useMemo<{ x: number; y: number } | null>(() => {
    if (!draggingUnitId || !hoveredHex) return null;
    if (hoveredStructureHex || hoveredWallEdge) return null;
    const dragged = units.find(u => u.id === draggingUnitId);
    if (!dragged) return null;
    if (dragged.hex.q === hoveredHex.q && dragged.hex.r === hoveredHex.r) return null;
    if (hoveredUnit && !hoveredUnit.isDeleted) {
      const climb = parseClimbTo(hoveredUnit.climbTo);
      const off = elevationOffset(hoveredUnit.elevation, HEX_SIZE, canFly(hoveredUnit) && !climb, climb ? hexDirection(hoveredUnit.hex, climb, HEX_SIZE) : undefined);
      const p = hexToPixel(hoveredUnit.hex, HEX_SIZE);
      return { x: p.x + off.dx, y: p.y + off.dy };
    }
    const p = hexToPixel(hoveredHex, HEX_SIZE);
    return { x: p.x, y: p.y };
  }, [draggingUnitId, hoveredHex, hoveredUnit, hoveredStructureHex, hoveredWallEdge, units]);

  // Drag-overlay highlight (reachable hexes, threat zones, range/reaction rings,
  // and the routed-retreat option being hovered in the picker).
  useEffect(() => {
    setOverlayInvalidTargetHex(null);
    if (shipFireMode || shipHoverWeapon) {
      const preview = shipFireMode ?? shipHoverWeapon!;
      const ship = shipRuntime.find(s => s.id === preview.shipId);
      const build = ship?.snapshot?.build;
      const card = build
        ? shipWeaponCards(build).find(c => c.key === preview.cardKey)
        : undefined;
      if (ship?.hex && card) {
        const radius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
        const fills: Record<string, string> = {};
        for (let q = -radius; q <= radius; q += 1) {
          for (let r = -radius; r <= radius; r += 1) {
            const hex = { q, r, s: -q - r };
            if (!isHexOnGrid(hex, radius)) continue;
            const mode = shipAttackMode(
              hexDistance(ship.hex, hex),
              card.weapon,
              card.arcs,
              ship.hex,
              ship.facing,
              hex,
              shipFiringArcs,
            );
            if (mode.mode === 'normal') fills[`${q},${r}`] = OVERLAY.rangeOptimal;
            else if (mode.mode === 'disadvantage') fills[`${q},${r}`] = OVERLAY.rangeExtended;
          }
        }
        setOverlayMap(fills);
        setOverlayLabels({});
        return;
      }
    }
    if (draggingShipId) {
      const ship = shipRuntime.find(s => s.id === draggingShipId);
      const destroyedDrag = !!ship && effectiveIsGM && shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp);
      if (freeMove || currentTurnAlliance === null || destroyedDrag) {
        // Free Move / turn 0 / DM dragging a wreck: show the whole grid as droppable.
        const radius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
        const freeFills: Record<string, string> = {};
        for (let q = -radius; q <= radius; q += 1) {
          for (let r = -radius; r <= radius; r += 1) {
            const s = -q - r;
            const hex = { q, r, s };
            if (isHexOnGrid(hex, radius)) freeFills[`${q},${r}`] = OVERLAY.freeMove;
          }
        }
        setOverlayMap(freeFills);
        setOverlayLabels({});
        return;
      }
      if (ship && shipCanDrift(ship, units)) {
        const crewAlliance = ship.crewTeam ? allianceOf(ship.crewTeam, alliances) : null;
        const canDrift = effectiveIsGM && shipMode === 'wildspace' && currentTurnAlliance !== null
          && crewAlliance === currentTurnAlliance && !!ship.hex;
        const driftFills: Record<string, string> = {};
        const driftLabels: Record<string, string> = {};
        if (canDrift && ship.hex) {
          const rem = shipDriftStepRemaining(ship, shipStep, turnNumber);
          const radius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
          shipDriftHexes(ship.hex, ship.facing, rem)
            .filter(h => isHexOnGrid(h, radius))
            .forEach((h, i) => {
              const k = `${h.q},${h.r}`;
              driftFills[k] = OVERLAY.moveLight;
              driftLabels[k] = String(Math.max(0, rem - (i + 1)));
            });
        }
        setOverlayMap(driftFills);
        setOverlayLabels(driftLabels);
        return;
      }
      if (ship?.hex && ship.snapshot?.stats) {
        const stats = effectiveShipStats(ship, units) ?? ship.snapshot.stats;
        const speedSpent = ship.speedSpent ?? 0;
        const startSurface = structureSurfaceAt(ship.hex!, structures ?? {}, structureTemplates);
        const startGrounded = shipIsGrounded(ship.elevation, startSurface);
        const pools = shipAtmospherePools(ship, stats);
        const legalPool = shipMode === 'wildspace'
          ? shipStepRemaining({ stepBudget: ship.stepBudget, step: shipStep, speedSpent }, shipStep)
          : Math.max(0, Math.floor(startGrounded ? pools.mpRemaining : pools.fpRemaining));
        const speedForMC = shipMode === 'wildspace'
          ? (displayedShipSpeed(ship, shipStep, turnNumber) ?? 0) + Math.trunc(ship.speedBonus ?? 0)
          : (stats.atmosphericSpeed ?? 5);
        const airTurnDistance = shipTurnDistance(stats, speedForMC, shipMode, ship.mcReduction ?? 0);
        const groundTurnDistance = startGrounded && pools.mcZero ? 0 : airTurnDistance;
        const shipElevation = Math.max(0, Math.round(ship.elevation ?? 0));
        const blocked = (q: number, r: number) => {
          const inst = structures?.[`${q},${r}`];
          if (!inst) return false;
          return structureSurfaceAt({ q, r }, structures ?? {}, structureTemplates) > shipElevation;
        };
        const occupied = shipOccupiedHexes(ship, shipRuntime, units, structures ?? {}, structureTemplates);
        const start = { hex: ship.hex, facing: ship.facing, turnsSinceFacing: ship.turnsSinceFacing };
        const opts = { occupied, blocked };
        let legal: Map<string, ShipReachEntry>;
        if (shipMode === 'wildspace') {
          legal = computeShipReachable(start, legalPool, airTurnDistance, opts);
        } else {
          legal = new Map();
          computeShipReachable(start, Math.floor(pools.mpRemaining), groundTurnDistance, opts).forEach((v, k) => legal.set(k, v));
          computeShipReachable(start, Math.floor(pools.fpRemaining), airTurnDistance, opts).forEach((v, k) => legal.set(k, v));
        }
        const shipFills: Record<string, string> = {};
        const shipLabels: Record<string, string> = {};
        if (shipMode === 'wildspace') {
          // Potential = this step's remainder + every later step in the turn.
          const future = (ship.stepBudget ?? [])
            .slice(shipStep)
            .reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
          const potentialPool = legalPool + future;
          if (potentialPool > legalPool) {
            const potential = computeShipReachable(start, potentialPool, airTurnDistance, opts);
            for (const [key, entry] of Array.from(potential.entries())) {
              if (entry.cost === 0 || legal.has(key)) continue;
              shipFills[key] = OVERLAY.moveHeavy;
              shipLabels[key] = `~${Math.max(0, potentialPool - entry.cost)}`;
            }
          }
        }
        for (const [key, entry] of Array.from(legal.entries())) {
          if (entry.cost === 0) continue;
          shipFills[key] = entry.endable ? OVERLAY.moveLight : OVERLAY.moveMedium;
          shipLabels[key] = shipMode === 'wildspace'
            ? String(Math.max(0, legalPool - entry.cost))
            : `${startGrounded ? '' : 'F'}${Math.max(0, Math.floor((startGrounded ? pools.mpRemaining : pools.fpRemaining) - entry.cost))}`;
        }
        // Structure/debris hazards for this ship (red over movement blue).
        for (const [key, inst] of Object.entries(structures ?? {})) {
          if (!isHexStructureKey(key)) continue;
          const t = structureTemplates[inst.templateId];
          if (!t) continue;
          const top = structureElevation(t, inst);
          if (top > shipElevation || (top === shipElevation && occupied.has(key))) {
            shipFills[key] = OVERLAY.structureHazard;
          }
        }
        for (const z of effectiveZones ?? []) {
          if (z.kind === 'cargo_debris') shipFills[`${z.q},${z.r}`] = OVERLAY.debrisHazard;
        }
        setOverlayMap(shipFills);
        setOverlayLabels(shipLabels);
        return;
      }
    }
    if (warMachineFireMode) {
      const unit = units.find(u => u.id === warMachineFireMode && !u.isDeleted);
      const weapon = unit ? warMachineWeapon(parseWeapons(unit.weaponString || '')) : null;
      const fills: Record<string, string> = {};
      if (unit && weapon) {
        const radius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
        const rangeBonus = rangeBonusAt(unit, groundZones);
        for (let q = -radius; q <= radius; q += 1) {
          for (let r = -radius; r <= radius; r += 1) {
            const hex = { q, r, s: -q - r };
            if (!isHexOnGrid(hex, radius)) continue;
            const dist = rangedEffectiveDistance(
              hexDistance(unit.hex, hex),
              unit.elevation ?? 0,
              structureSurfaceAt(hex, structures, structureTemplates),
            );
            if (dist > weapon.maxRange + rangeBonus || dist < (weapon.minRange ?? 0)) continue;
            if (!inFacingSector(unit.hex, unit.facing, hex)) continue;
            fills[`${q},${r}`] = OVERLAY.warMachineFire;
          }
        }
      }
      setOverlayMap(fills);
      setOverlayLabels({});
      return;
    }
    const { fills, labels, invalidTargetHex } = computeOverlayMap({ reactionMode, draggingUnitId, hoveredUnit, units, alliances, formationsMap, freeMove, backgroundConfig, rangeViolationHex, terrainCosts: zoneMpCosts, walls, structures, templates: structureTemplates, zones: effectiveZones, threatShips, shipObstacles, chargeFacing: chargeAimFacing, reactiveArchery: archerReactionEnabled, showAllMoveMp, movePreviewMode });
    if (retreatHoverHex) fills[retreatHoverHex] = OVERLAY.retreatHover;
    setOverlayMap(fills);
    setOverlayLabels(labels);
    setOverlayInvalidTargetHex(invalidTargetHex ?? null);
  }, [reactionMode, draggingUnitId, draggingShipId, shipRuntime, shipMode, shipStep, turnNumber, currentTurnAlliance, hoveredUnit, units, alliances, formationsMap, freeMove, backgroundConfig, rangeViolationHex, zoneMpCosts, walls, structures, structureTemplates, effectiveZones, threatShips, shipObstacles, warMachineFireMode, hoveredWallEdge, retreatHoverHex, chargeAimFacing, archerReactionEnabled, showAllMoveMp, movePreviewMode, shipFireMode, shipHoverWeapon, shipFiringArcs, effectiveIsGM]);

  // Center map on initial load
  useEffect(() => {
    if (isInitialLoad && !loading && canvasRef.current) {
      const timer = setTimeout(() => {
        centerMap();
        setIsInitialLoad(false);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isInitialLoad, loading, canvasRef, centerMap]);

  // Fetch what's undoable/redoable from the server (derived from the command
  // log alone - no client-side stack), and refresh it when the log changes.
  useEffect(() => {
    if (loading) return;
    refreshUndoState();
    const unsubscribe = subscribeToCommandLog();
    return unsubscribe;
  }, [loading, scenarioId, refreshUndoState, subscribeToCommandLog]);

  // ---- Drag from panel ----
  const handleUnitDragStart = useCallback((template: UnitTemplate) => {
    if (controlsLocked || (declarationPhase && !effectiveIsGM)) {
      if (dryDockSessionActive) addError('The table is paused while the dry dock is open.');
      return;
    }
    setDraggingTemplate(template);
    setIsDraggingFromPanel(true);
  }, [controlsLocked, declarationPhase, effectiveIsGM, dryDockSessionActive, addError]);

  const handleShipDragStart = useCallback((entry: ShipLibraryEntry) => {
    if (controlsLocked || (declarationPhase && !effectiveIsGM)) {
      if (dryDockSessionActive) addError('The table is paused while the dry dock is open.');
      return;
    }
    setDraggingCampaign(null);
    setDraggingShip(entry);
  }, [controlsLocked, declarationPhase, effectiveIsGM, dryDockSessionActive, addError]);

  const handleCampaignDragStart = useCallback((root: CampaignShip) => {
    if (controlsLocked || (declarationPhase && !effectiveIsGM)) {
      if (dryDockSessionActive) addError('The table is paused while the dry dock is open.');
      return;
    }
    setDraggingShip(null);
    setDraggingCampaign(root);
  }, [controlsLocked, declarationPhase, effectiveIsGM, dryDockSessionActive, addError]);

  useEffect(() => {
    const activeEntry = draggingShip;
    const campaignRoot = draggingCampaign;
    if (!activeEntry && !campaignRoot) return;
    const onMouseMove = (e: MouseEvent) => {
      if (canvasRef.current) {
        setGhostHex(getHexFromScreen(e.clientX, e.clientY));
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (window.getSelection) window.getSelection()?.removeAllRanges();
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const inCanvas =
          e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (inCanvas) {
          const hex = getHexFromScreen(e.clientX, e.clientY);
          if (hex) {
            if (campaignRoot) {
              setCampaignDrop({ root: campaignRoot, hex });
            } else if (activeEntry) {
              const displayName = activeEntry.template.name;
              if (ships.some(ship => ship.hex.q === hex.q && ship.hex.r === hex.r)) {
                addMessage(`Can't place ${displayName}: a ship is already on that hex`);
              } else if (!activeEntry.build || !activeEntry.stats) {
                addMessage(`Can't place ${displayName}: the ship build could not be resolved`);
              } else {
                const id = crypto.randomUUID();
                const runtimeManifest = activeEntry.template.manifest;
                const template = activeEntry.template;
                const build = {
                  ...activeEntry.build,
                  manifest: runtimeManifest,
                  performanceMass: Math.max(
                    1,
                    activeEntry.build.totalMass - computeCargoCapacity(activeEntry.build) + cargoManifestMass(runtimeManifest),
                  ),
                };
                const stats = computeShipBuild(build);
                void (async () => {
                  const { data: serialData } = await supabase.rpc('next_scenario_serial', { p_scenario_id: scenarioId });
                  // Atmosphere ships enter airborne; never start embedded in a
                  // structure, so use at least the structure top.
                  const shipElevation = shipMode === 'atmosphere'
                    ? Math.max(10, structureSurfaceAt(hex, structures, structureTemplates))
                    : 0;
                  const row = shipRowFromParts({
                    id,
                    scenarioId,
                    template,
                    build,
                    stats,
                    hex,
                    serialNumber: Number(serialData) || 0,
                    elevation: shipElevation,
                  });
                  await execute(
                    'PLACE',
                    [{
                      type: 'SHIP',
                      unitId: id,
                      description: `Placed ship "${displayName}"`,
                      changes: [{ field: 'row', from: null, to: row }],
                    }],
                    `Placed ship "${displayName}"`,
                  );
                })();
              }
            }
          }
        }
      }
      setDraggingShip(null);
      setDraggingCampaign(null);
      setGhostHex(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [draggingShip, draggingCampaign, ships, scenarioId, execute, addMessage, getHexFromScreen, shipMode, structures, structureTemplates]);

  /**
   * Place a campaign version on the map. `makeCampaign` adds a new campaign row
   * in the same command (a CAMPAIGN sub-step), so undo removes it again while it
   * is still an orphan.
   */
  const placeCampaignShip = useCallback(async (args: {
    root: CampaignShip;
    version: CampaignShip;
    hex: Hex;
    full: boolean;
    makeCampaign: boolean;
    name: string;
  }) => {
    const { root, version, hex, full, makeCampaign } = args;
    const entrySnapshot = version.snapshot;
    if (!entrySnapshot) { addError('This campaign version has no design snapshot.'); return; }
    if (ships.some(ship => ship.hex.q === hex.q && ship.hex.r === hex.r)) {
      addMessage(`Can't place ${campaignBaseName(version)}: a ship is already on that hex`);
      return;
    }
    if (makeCampaign && campaignSlotTaken(campaignStore.ships, version.id, scenarioId)) {
      addError('This scenario already has a campaign version of that ship; evolve it first.');
      return;
    }

    const runtimeManifest = normalizeCargoManifest(
      full || version.cargo.length === 0 ? entrySnapshot.template.manifest : version.cargo,
    );
    const template = { ...entrySnapshot.template, manifest: runtimeManifest };
    const build = {
      ...entrySnapshot.build,
      manifest: runtimeManifest,
      performanceMass: Math.max(
        1,
        entrySnapshot.build.totalMass - computeCargoCapacity(entrySnapshot.build) + cargoManifestMass(runtimeManifest),
      ),
    };
    const stats = computeShipBuild(build);
    const id = crypto.randomUUID();
    const { data: serialData } = await supabase.rpc('next_scenario_serial', { p_scenario_id: scenarioId });
    const serialNumber = Number(serialData) || 0;
    const shipElevation = shipMode === 'atmosphere'
      ? Math.max(10, structureSurfaceAt(hex, structures, structureTemplates))
      : 0;

    const shipHpMax = Math.max(1, full ? Math.round(stats.shipHp) : version.shipHpMax);
    const shipHp = full ? shipHpMax : Math.min(version.shipHp, shipHpMax);
    const minHpAttained = full ? shipHpMax : Math.min(version.minHpAttained, shipHp);

    let campaignId = version.id;
    let campaignCarrier = false;
    const subSteps: SubStep[] = [];
    let displayName = campaignBaseName(version);

    if (makeCampaign) {
      const numeral = campaignNextNumeral(version, campaignStore.ships);
      const baseName = (args.name.trim() || version.name);
      const newCampaignId = crypto.randomUUID();
      const scenarioLabel = scenarioName ?? '';
      const row = {
        id: newCampaignId,
        ownerId: currentUser?.id ?? null,
        parentId: version.id,
        name: baseName,
        numeral,
        scenarioId,
        scenarioLabel,
        templateId: template.id,
        serialNumber,
        shipHp,
        shipHpMax,
        minHpAttained,
        damage: full ? {} : version.damage,
        crewState: full ? {} : version.crewState,
        cargo: runtimeManifest,
        snapshot: { template, build, stats },
        occupiesSlot: true,
      };
      subSteps.push({
        type: 'CAMPAIGN',
        unitId: newCampaignId,
        description: `Campaign ship "${campaignDisplayName({ ...version, name: baseName, numeral })}"`,
        changes: [{ field: 'row', from: null, to: row }],
      });
      campaignId = newCampaignId;
      campaignCarrier = true;
      displayName = campaignBaseName({ name: baseName, numeral });
    }

    const row = shipRowFromParts({
      id,
      scenarioId,
      template,
      build,
      stats,
      hex,
      name: displayName,
      serialNumber,
      campaignId,
      campaignCarrier,
      shipHp,
      shipHpMax,
      minHpAttained,
      elevation: shipElevation,
      damage: full ? {} : version.damage,
      crewState: full ? {} : version.crewState,
    });
    subSteps.push({
      type: 'SHIP',
      unitId: id,
      description: `Placed ship "${displayName}"`,
      changes: [{ field: 'row', from: null, to: row }],
    });

    setCampaignDrop(null);
    await execute(
      'PLACE',
      subSteps,
      `Placed ship "${displayName}" (${campaignDisplayName(version)}, ${full ? 'Full' : 'Latest'})`,
    );
    await campaignStore.reload();
  }, [ships, scenarioId, shipMode, structures, structureTemplates, addMessage, addError, execute, campaignStore, currentUser, scenarioName]);

  useEffect(() => {
    if (!isDraggingFromPanel || !draggingTemplate) return;
    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      if (canvasRef.current) {
        const hex = getHexFromScreen(e.clientX, e.clientY);
        setGhostHex(hex);
      }
    };
    const onMouseUp = async (e: MouseEvent) => {
      if (window.getSelection) {
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
      }
      if (canvasRef.current && draggingTemplate) {
        const rect = canvasRef.current.getBoundingClientRect();
        const inCanvas =
          e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (inCanvas) {
          const hex = getHexFromScreen(e.clientX, e.clientY);
          if (hex) {
            const options = buildFreePlacementOptionsFor({
              hex,
              isHero: !!draggingTemplate.isHero,
              canFly: (draggingTemplate.flySpeed ?? 0) > 0,
              team: 'black',
              allowAnyUnit: true,
              mountId: draggingTemplate.mountId,
              mountName: draggingTemplate.mountName,
              sizeCategory: draggingTemplate.sizeCategory,
            });
            if (options.length === 0) {
              addMessage(`Can't place ${draggingTemplate.unitName}: no free level at that hex`);
            } else if (options.length === 1) {
              await placeUnitFromSelector(draggingTemplate, hex, options[0]);
            } else {
              openFreePlacement({
                title: `Place ${draggingTemplate.unitName}`,
                subtitle: `(${hex.q}, ${hex.r})`,
                options,
                onChoose: option => placeUnitFromSelector(draggingTemplate, hex, option),
              });
            }
          }
        }
      }
      setIsDraggingFromPanel(false);
      setDraggingTemplate(null);
      setGhostHex(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDraggingFromPanel, draggingTemplate, addMessage, getHexFromScreen, buildFreePlacementOptionsFor, placeUnitFromSelector, openFreePlacement]);

  // Screenshot is captured in goToLobby (button).
  // beforeunload is unreliable for async - not used.
  const goToLobby = async () => {
    if (isGM) {
      await captureAndUploadScreenshot();
      await fetchScenarios();
    }
    localStorage.removeItem('currentScenarioId');
    window.location.reload();
  };

  // Double-click a unit you can edit opens the floating editor.
  const handleDoubleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (controlsLocked || reactionMode || shipFireMode) return;
    // Shift + double-click (map-inspect mode) edits a placed structure instance:
    // the DM always; a player only for a door they control (unit on the door hex).
    // With no structure (or alongside one) it edits the hex's ground effects.
    if (e.shiftKey) {
      const hex = getHexFromScreen(e.clientX, e.clientY);
      if (hex) {
        // Prefer a nearby EDGE structure first (the SAME order as the tooltip), so the
        // wall wins inside the shared hit band; fall back to the clicked hex's structure.
        const edge = getWallEdgeAt(e.clientX, e.clientY);
        let key: string | null = edge && structures[edge.key] ? edge.key : null;
        if (!key) {
          const hexKey = `${hex.q},${hex.r}`;
          if (structures[hexKey]) key = hexKey;
        }
        if (key && structureTemplates[structures[key].templateId]) {
          if (isGM || canToggleStructureDoor(key, structures, structureTemplates, units, isGM, canControlUnit)) {
            setStructureEditKey(key);
            return;
          }
        }
        // No (editable) structure: edit the hex's ground effects instead.
        if (groundZones.some(z => z.q === hex.q && z.r === hex.r)) {
          setHexEffectsModal(hex);
          return;
        }
      }
    }
    const hex = getHexFromScreen(e.clientX, e.clientY);
    if (!hex) return;
    // Point-based hit test - the SAME resolver as hover (elevation/attachment
    // offset aware), so a double-click opens the unit under the cursor even when
    // its token is drawn off its logical hex centre.
    const unit = getUnitAtScreen(e.clientX, e.clientY);
    if (!unit) {
      const ship = getShipAtScreen(e.clientX, e.clientY);
      if (ship) {
        setSelectedShipId(ship.id);
        setShipWindowId(ship.id);
        return;
      }
      return;
    }
    if (unit.hidden && !effectiveIsGM) return;
    if (effectiveIsGM || canEditUnit(unit)) setEditUnit(unit);
  }, [controlsLocked, reactionMode, shipFireMode, getHexFromScreen, getUnitAtScreen, getShipAtScreen, getWallEdgeAt, effectiveIsGM, canEditUnit, structures, structureTemplates, units, isGM, canControlUnit, groundZones]);

  // Editor Save -> one chained command entry, one sub-step per changed field.
  const handleEditorSave = useCallback(async (changes: { field: string; from: any; to: any }[], description: string) => {
    if (!editUnit) return;
    const subSteps = changes.map(c => ({
      type: 'EDIT_UNIT' as const,
      description,
      unitId: editUnit.id,
      changes: [c],
    }));
    // Surface a failed write instead of silently leaving the editor thinking it saved.
    const row = await execute('EDIT_UNIT', subSteps, description, { chained: true });
    if (!row) {
      addError(`Unit edit failed - ${description}. Nothing was saved.`);
      return;
    }
  }, [editUnit, execute, addError]);

  // A kicked player is booted back to the Lobby.
  const kicked = participantsSync.kicked;
  useEffect(() => {
    if (!kicked) return;
    const t = setTimeout(() => { goToLobby(); }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kicked]);

  // ---- Role detection + DM heartbeat (reliable disconnect lock/recovery) ----
  useEffect(() => {
    let cancelled = false;
    const pollRef = { current: 0 as any };
    let beatTimer: any = null;

    const check = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const { data } = await supabase
        .from('scenario_heartbeat_tracker')
        .select('dm_heartbeat_at')
        .eq('scenario_id', scenarioId)
        .maybeSingle();
      if (cancelled) return;
      const beat = data?.dm_heartbeat_at ? new Date(data.dm_heartbeat_at).getTime() : null;
      // Tolerate one missed 5s beat; lock only after two consecutive misses
      // (12s = two intervals + delivery grace). No reconnect grace beyond that.
      const stale = beat !== null && Date.now() - beat > DM_HEARTBEAT_STALE_MS;
      setDmGone(stale);
    };

    getMyRole(scenarioId).then(role => {
      if (cancelled) return;
      const gm = role === 'GM';
      setIsGM(gm);

      // Reader (everyone, incl. the GM): poll dm_heartbeat_at and lock when the
      // beat is stale. A fresh beat automatically unlocks - players can sit in
      // the scenario and wait for the DM; no refresh needed. Null = no beat yet
      // (treat as online; the join gate already required the DM online).
      check();
      pollRef.current = setInterval(check, DM_HEARTBEAT_POLL_MS);

      // Writer (GM only, NOT gated by controlsLocked - otherwise a disconnected
      // GM could never recover): keep dm_heartbeat_at fresh while in the map.
      if (gm && !replayMode) {
        const beat = () => {
          supabase.rpc('heartbeat_dm', { p_scenario_id: scenarioId })
            .then(({ error }) => { if (error) console.error('[heartbeat_dm] Failed:', error.message); });
        };
        beat();
        beatTimer = setInterval(beat, DM_HEARTBEAT_INTERVAL_MS);
      }
    });

    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
      if (beatTimer) clearInterval(beatTimer);
    };
  }, [scenarioId, getMyRole, replayMode]);

  // ---- Load formations lookup (session-cached) ----
  useEffect(() => {
    let cancelled = false;
    getFormations().then(map => {
      if (!cancelled) setFormationsMap(map);
    });
    return () => { cancelled = true; };
  }, []);

  // ---- Load tunable settings into the module cache (combat reads these) ----
  useEffect(() => {
    loadSettings();
  }, []);

  // ---- Load map background config + painted overlays ----
  useEffect(() => {
    fetchScenarioMapData(scenarioId).then(loaded => applyLoadedMapData(loaded));
  }, [scenarioId, fetchScenarioMapData, applyLoadedMapData]);

  // ---- Load & track turn state ----
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('scenarios')
      .select('current_turn_alliance, turn_number, free_move, archer_reaction_enabled, mounted_charge_enabled, verbose_messages, fog_of_war, sight_radius, ai_assist_enabled, ai_assist_players, hero_morale_boost_enabled, zoc_pursuit_enabled, halloween_siege, ship_mode, ship_firing_arcs, ship_atmosphere_offset, ship_step, map_data_version')
      .eq('id', scenarioId)
      .single()
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const loadedTurn = data.turn_number || 0;
        setCurrentTurnAlliance(data.current_turn_alliance || null);
        setTurnNumber(loadedTurn);
        // Free move is a permanent default only in Turn 0 free play. A leftover ON
        // from a mid-game quick session resets OFF when the scenario is (re)opened
        // so it can't persist indefinitely; persisted so every client agrees (a
        // realtime full-row update would otherwise resurrect it).
        if (!replayMode && loadedTurn > 0 && (data.free_move ?? false)) {
          setFreeMove(false);
          void updateScenarioField(scenarioId, { free_move: false });
        } else {
          setFreeMove(data.free_move ?? false);
        }
        setArcherReactionEnabled(data.archer_reaction_enabled ?? false);
        setMountedChargeEnabled(data.mounted_charge_enabled ?? true);
        setVerboseMessages(data.verbose_messages ?? false);
        setFogOfWar(data.fog_of_war ?? false);
        setSightRadius(data.sight_radius ?? DEFAULT_SIGHT_RADIUS);
        setAiAssistEnabled(data.ai_assist_enabled ?? false);
        setAiAssistPlayers(data.ai_assist_players ?? false);
        setHeroMoraleBoostEnabled(data.hero_morale_boost_enabled ?? true);
        setZocPursuitEnabled(data.zoc_pursuit_enabled ?? true);
        setShipMode(data.ship_mode === 'wildspace' ? 'wildspace' : 'atmosphere');
        setShipFiringArcs(data.ship_firing_arcs ?? true);
        setShipAtmosphereOffset(data.ship_atmosphere_offset ?? true);
        setShipStep(data.ship_step == null ? 1 : Math.min(5, Math.max(0, Number(data.ship_step) || 0)));
        mapDataVersionRef.current = Number(data.map_data_version) || 0;
        setHalloweenSiege(parseHalloweenSiegeConfig(data.halloween_siege));
      });
    return () => { cancelled = true; };
  }, [scenarioId, replayMode, updateScenarioField]);

  useEffect(() => {
    const channel = supabase
      .channel(`scenario_turn:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scenarios', filter: `id=eq.${scenarioId}` },
        (payload: any) => {
          const row = payload.new as Record<string, any>;
          if (row.current_turn_alliance !== undefined) {
            setCurrentTurnAlliance(row.current_turn_alliance || null);
          }
          if (row.turn_number !== undefined) {
            setTurnNumber(row.turn_number || 0);
          }
          if (row.free_move !== undefined) {
            setFreeMove(row.free_move);
          }
          if (row.archer_reaction_enabled !== undefined) {
            setArcherReactionEnabled(row.archer_reaction_enabled);
          }
          if (row.mounted_charge_enabled !== undefined) {
            setMountedChargeEnabled(row.mounted_charge_enabled ?? true);
          }
          if (row.verbose_messages !== undefined) {
            setVerboseMessages(row.verbose_messages ?? false);
          }
          if (row.fog_of_war !== undefined) {
            setFogOfWar(row.fog_of_war ?? false);
          }
          if (row.sight_radius !== undefined) {
            setSightRadius(row.sight_radius ?? DEFAULT_SIGHT_RADIUS);
          }
          if (row.ai_assist_enabled !== undefined) {
            setAiAssistEnabled(!!row.ai_assist_enabled);
          }
          if (row.ai_assist_players !== undefined) {
            setAiAssistPlayers(!!row.ai_assist_players);
          }
          if (row.hero_morale_boost_enabled !== undefined) {
            setHeroMoraleBoostEnabled(row.hero_morale_boost_enabled ?? true);
          }
          if (row.zoc_pursuit_enabled !== undefined) {
            setZocPursuitEnabled(row.zoc_pursuit_enabled ?? true);
          }
          if (row.ship_mode !== undefined) {
            setShipMode(row.ship_mode === 'wildspace' ? 'wildspace' : 'atmosphere');
          }
          if (row.ship_firing_arcs !== undefined) {
            setShipFiringArcs(row.ship_firing_arcs ?? true);
          }
          if (row.ship_atmosphere_offset !== undefined) {
            setShipAtmosphereOffset(row.ship_atmosphere_offset ?? true);
          }
          if (row.ship_step !== undefined) {
            setShipStep(Math.min(5, Math.max(0, Number(row.ship_step) || 0)));
          }
          if (row.halloween_siege !== undefined) {
            setHalloweenSiege(parseHalloweenSiegeConfig(row.halloween_siege));
          }
          const version = Number(row.map_data_version);
          if (Number.isFinite(version) && version > mapDataVersionRef.current) {
            mapDataVersionRef.current = version;
            void fetchScenarioMapData(scenarioId).then(loaded => applyLoadedMapData(loaded));
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [scenarioId, fetchScenarioMapData, applyLoadedMapData]);

  // Turn/round boundary micro-sync. Realtime unit updates are lossy under the
  // burst an END_TURN produces (many field UPDATEs per unit), so a client can
  // miss a whole team's reset. Refetch ONLY the turn-resource columns for the
  // new active alliance - a few KB per turn, not a full units download.
  useEffect(() => {
    const key = `${currentTurnAlliance ?? 'free'}|${turnNumber}`;
    if (turnResourceKeyRef.current === key) return;
    const first = turnResourceKeyRef.current === null;
    turnResourceKeyRef.current = key;
    if (first) return; // the initial unit load already fetched the rows
    if (currentTurnAlliance === null) return; // free play has no turn reset
    const teams = Object.entries(alliances)
      .filter(([, group]) => group === currentTurnAlliance)
      .map(([team]) => team);
    void refreshTurnResources(teams);
  }, [currentTurnAlliance, turnNumber, alliances, refreshTurnResources]);

  // ---- Keyboard shortcuts ----
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (controlsLocked) return;
      if (declarationPhase && !effectiveIsGM && e.key !== 'Escape') return;
      // Esc ends the locked reaction mode (or closes the formation picker) - as
      // if nothing happened; the reaction marker stays. Also clears the token
      // selection.
      if (e.key === 'Escape') {
        setSelectedUnit(null);
        if (shipFireMode) {
          setShipFireMode(null);
          return;
        }
        if (zoneTemplate || structurePaletteId) {
          setZoneTemplate(null);
          setStructurePaletteId(null);
          return;
        }
        if (swoopActive) {
          void endSwoop();
          return;
        }
        if (reactionMode || reactionFormationPicker) {
          setReactionMode(null);
          setReactionFormationPicker(null);
          return;
        }
      }
      if (e.ctrlKey && e.key === 'z') {
        e.preventDefault();
        undo();
      } else if (e.ctrlKey && e.key === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') {
        // Rotate the selected token (left-click) - fall back to the right-clicked
        // context-menu unit for backward compatibility. Resolve to the live unit.
        const source = selectedUnit ?? contextMenuUnit;
        const live = source ? (units.find(u => u.id === source.id && !u.isDeleted) ?? source) : null;
        if (live && !live.isHero && !live.isCharging && canControlUnit(live)) {
          requestRotate(live, e.key.toLowerCase() === 'q' ? 'left' : 'right', 1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [controlsLocked, declarationPhase, effectiveIsGM, undo, redo, contextMenuUnit, selectedUnit, units, requestRotate, canControlUnit, reactionMode, reactionFormationPicker, zoneTemplate, structurePaletteId, shipFireMode, swoopActive, endSwoop]);

  // ---- WASD map panning (always active - not gated by controlsLocked) ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const step = getSetting('map_pan_step', 6);
      const k = e.key.toLowerCase();
      if (k === 'w') { e.preventDefault(); panBy(0, step); }
      else if (k === 'a') { e.preventDefault(); panBy(step, 0); }
      else if (k === 's') { e.preventDefault(); panBy(0, -step); }
      else if (k === 'd') { e.preventDefault(); panBy(-step, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panBy]);

  // Soft-enforcement prompts: fully-bound confirm handlers (clear state +
  // controlsLocked guard + act). The modals render from the pending states.
  const softActions = {
    confirmMove: () => { const pm = pendingMove!; setPendingMove(null); if (controlsLocked) return; if (pm.climb) { void handleClimbMove(pm.unit, pm.targetHex, pm.climb.originSurface, true); return; } const surface = structureSurfaceAt(pm.unit.hex, structures, structureTemplates); const targetSurface = structureSurfaceAt(pm.targetHex, structures, structureTemplates); const airborne = isAirborne(pm.unit.elevation, surface); const max = airborne ? (pm.unit.flySpeed ?? 0) : (pm.breakToFormation ? computeEffectiveMovement(pm.unit, getFormationMultiplier(formationsMap, pm.breakToFormation, 'movement_multiplier')) : unitMaxMP(pm.unit)); const descendElev = !airborne && targetSurface <= surface ? targetSurface : undefined; completeMove(pm.unit, pm.targetHex, pm.cost, true, max, pm.attachedHero, pm.attachedHero ? unitMaxMP(pm.attachedHero) : undefined, pm.breakToFormation, descendElev, surface); },
    confirmAttack: () => { const pa = pendingAttack!; setPendingAttack(null); if (controlsLocked) return; if (pa.bombard) { void handleAttackRequest(pa.attacker.id, pa.target.id, { forceAction: true }); return; } performAttack(pa.attacker, pa.target, true, { mainTarget: pa.mainTarget, damageDice: pa.damageDice }); },
    confirmAttackCap: async () => {
      const pa = pendingAttackCap!;
      setPendingAttackCap(null);
      if (controlsLocked) return;
      if (pa.bombard) { await handleAttackRequest(pa.attacker.id, pa.target.id, { forceAction: true }); return; }
      if (pa.isCharging) {
        const result = await performAttack(pa.attacker, pa.target, true, { isCharging: true, mainTarget: pa.mainTarget, damageDice: pa.damageDice });
        if (!result) return; // attack aborted (no weapon / AGR fail)
        await finishChargeAfterAttack(pa.attacker, pa.target, result);
      } else {
        await performAttack(pa.attacker, pa.target, true, { mainTarget: pa.mainTarget, damageDice: pa.damageDice });
      }
    },
    confirmHeroAttachConversion: async () => {
      const phc = pendingHeroAttachConversion!;
      setPendingHeroAttachConversion(null);
      if (controlsLocked) return;
      await attachHero(phc.hero, phc.target, phc.position, unitMaxMP(phc.hero), phc.cost);
      addMessage(`${phc.hero.unitName} attached to ${phc.target.unitName} (${phc.position})`);
    },
    confirmAttachOverBudget: async () => {
      const pa = pendingAttachOverBudget!;
      setPendingAttachOverBudget(null);
      if (controlsLocked) return;
      addError(`${pa.hero.unitName} attached over budget - could not afford the ${pa.cost} MP entry cost`);
      await attachHero(pa.hero, pa.target, pa.position, unitMaxMP(pa.hero), pa.cost);
    },
    confirmFormation: async () => {
      const pf = pendingFormation!;
      setPendingFormation(null);
      if (!controlsLocked) {
        addError(`${pf.unit.unitName} changed formation over budget - ${getFormationChangeMpCost(pf.mode === 'fly' ? flyMax(pf.unit) : unitMaxMP(pf.unit))} ${pf.mode === 'fly' ? 'FP' : 'MP'} needed, ${pf.unit.actionsAvailable} action(s) left`);
        await changeFormation(pf.unit, pf.formation, formationsMap, structureSurfaceAt(pf.unit.hex, structures, structureTemplates));
      }
    },
    confirmCast: () => { setPendingCastOverBudget(false); if (!controlsLocked) handleResolveCast(true); },
    confirmRotate: () => {
      const pr = pendingRotate!;
      setPendingRotate(null);
      if (controlsLocked) return;
      addError(pr.kind === 'actions'
        ? `${pr.unit.unitName} turned its war machine over budget - going negative on actions`
        : `${pr.unit.unitName} rotated with no ${pr.poolLabel}/actions left - going negative`);
      void rotateUnit(pr.unit, pr.direction, unitMaxMP(pr.unit), pr.steps, structureSurfaceAt(pr.unit.hex, structures, structureTemplates));
    },
    confirmChargeAttack: async () => {
      const pca = pendingChargeAttack!;
      setPendingChargeAttack(null);
      if (controlsLocked) return;
      await performAttack(pca.attacker, pca.target, false, { mainTarget: pca.mainTarget, damageDice: pca.damageDice });
      await performChargeEnd(pca.attacker, true);
    },
    confirmChargeThrough: async () => {
      const pct = pendingChargeThrough!;
      setPendingChargeThrough(null);
      if (controlsLocked) return;
      // The charge-over MOVE chains onto the CHARGE_END (which chains onto the
      // ATTACK), so undo reverts charge attack + overrun as one atomic action.
      await performChargeEnd(pct.attacker, true);
      await moveUnitRecorded(
        pct.attacker,
        pct.landHex,
        2,
        unitMaxMP(pct.attacker),
        pct.attachedHero,
        pct.attachedHero ? unitMaxMP(pct.attachedHero) : undefined,
        `${pct.attacker.unitName} charged over ${pct.target.unitName} and landed at (${pct.landHex.q}, ${pct.landHex.r})`,
        { chained: true },
      );
    },
    declineChargeThrough: async () => {
      const pct = pendingChargeThrough!;
      setPendingChargeThrough(null);
      if (!controlsLocked) await performChargeEnd(pct.attacker, true);
    },
    confirmWeaponSwitch: () => {
      if (controlsLocked) {
        cancelWeaponSwitch();
        return;
      }
      confirmWeaponSwitch();
    },
    confirmWallAttack: async () => {
      const p = pendingWallAttack!;
      setPendingWallAttack(null);
      if (controlsLocked) return;
      const unit = units.find(u => u.id === p.attacker.id) ?? p.attacker;
      if (p.ref) await performWallAttack(unit, p.ref, true);
      else if (p.hex) await performStructureAttack(unit, p.hex, true);
    },
  };
  const softCancels = {
    move: () => setPendingMove(null),
    attack: () => setPendingAttack(null),
    attackCap: () => setPendingAttackCap(null),
    heroAttachConversion: () => setPendingHeroAttachConversion(null),
    attachOverBudget: () => setPendingAttachOverBudget(null),
    formation: () => setPendingFormation(null),
    rotate: () => setPendingRotate(null),
    castOverBudget: () => setPendingCastOverBudget(false),
    chargeAttack: () => setPendingChargeAttack(null),
    weaponSwitch: () => cancelWeaponSwitch(),
    wallAttack: () => setPendingWallAttack(null),
  };

  const aiPanelNode =
    canUseAiAssist ? (
      <AiPanel
        scenarioId={scenarioId}
        units={units}
        alliances={alliances}
        formationsMap={formationsMap}
        aiTeams={aiTeams}
        onSetAiTeams={setAiTeams}
        aiExcluded={aiExcluded}
        onToggleAiExcluded={toggleAiExcluded}
        currentTurnAlliance={currentTurnAlliance}
        fogOfWarEnabled={fogOfWar}
        sightRadius={sightRadius}
        terrainCosts={zoneMpCosts}
        walls={walls}
        structures={structures}
        structureTemplates={structureTemplates}
        groundZones={effectiveZones}
        gridRadius={backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS}
        archerReactionEnabled={archerReactionEnabled}
        chargeEnabled={mountedChargeEnabled}
        unitMaxMP={unitMaxMP}
        performMove={(unit, targetHex, cost, overBudget, maxMP, elevation) => completeMove(unit, targetHex, cost, overBudget, maxMP, undefined, undefined, undefined, elevation)}
        performAttack={(attacker, target, overBudget, options) => performAttack(attacker, target, overBudget, options)}
        rotateUnit={(unit, dir, maxMP) => rotateUnit(unit, dir, maxMP)}
        changeFormation={(unit, formation, fm) => changeFormation(unit, formation, fm)}
        charge={(unit) => chargeWithPool(unit)}
        performChargeEnd={(unit, dropOrg) => performChargeEnd(unit, dropOrg)}
        performSwoopDrop={(attackerId, targetId) => performSwoopDrop(attackerId, targetId)}
        performClimbAttack={(attackerId, targetId) => performClimbAttack(attackerId, targetId)}
        handleClimbMove={(unit, targetHex, originSurface) => handleClimbMove(unit, targetHex, originSurface)}
        performClimbOver={(unitId, farHex, descent) => performClimbOver(unitId, farHex, descent)}
        performDescentDrop={(unit, targetHex, feet) => performDescentDrop(unit, targetHex, feet)}
        selectWeapon={(unit, index) => selectWeapon(unit, index)}
        undo={undo}
        onOverlayChange={setAiOverlay}
        onBusyChange={setAiBusy}
        addMessage={addMessage}
        addError={addError}
      />
    ) : null;

  if (loading) return <div className="w-full h-screen bg-[#0d0d1a] text-white flex items-center justify-center">Loading scenario...</div>;
  if (error) return <div className="w-full h-screen bg-[#0d0d1a] text-red-500 flex items-center justify-center">Error: {error}</div>;

  return (
    <div className="relative w-full h-screen bg-[#0d0d1a] overflow-hidden select-none">
      {/* Top Bar */}
      <TopBar
        roleLabel={headerRoleLabel}
        myTeam={myTeam}
        controlsLocked={controlsLocked || (declarationPhase && !effectiveIsGM)}
        undo={undo}
        canUndo={canUndo}
        redo={redo}
        canRedo={canRedo}
        peekUndoChainLength={peekUndoChainLength}
        displayTurnNumber={displayTurnNumber}
        shipMode={shipMode}
        shipStep={shipStep}
        isGM={isGM}
        gmAsPlayer={gmAsPlayer}
        onTogglePlayerMode={isGM ? togglePlayerMode : undefined}
        currentTurnAlliance={currentTurnAlliance}
        alliances={alliances}
        handleEndTurn={handleEndTurn}
        isEndingTurn={isEndingTurn}
        aiBusy={aiBusy}
        handleToggleFreeMove={handleToggleFreeMove}
        freeMove={freeMove}
        freeMoveRemaining={freeMoveRemaining}
        onOpenSettings={() => setShowScenarioSettings(true)}
        replayMode={replayMode}
        inReplay={inReplay}
        onEnterReplay={() => replay.setMode('replay')}
        onBackToPlay={() => replay.setMode('play')}
        goToLobby={goToLobby}
        showStats={(isGM && !inReplay && !replayMode) || inReplay || replayMode}
        onOpenStats={() => setShowStats(true)}
        onOpenDeclarations={openDeclarations}
        showDeclarations={declarationRows.length > 0}
        halloweenSiegeStatus={siegeStatus}
        canToggleNextWave={canToggleNextWave}
        nextWaveArmed={nextWaveArmed}
        onToggleNextWave={handleToggleNextSiegeWave}
        onHeightChange={setTopBarHeight}
      />

      {scenarioToast && (
        <Toast
          key={scenarioToast.id}
          message={scenarioToast.text}
          onClose={() => dismissToast(scenarioToast.id)}
        />
      )}

      {/* Floating Left Panel - hidden only in replay or when the DM is gone.
          A dry-dock pause keeps the panel (Messages/participants) usable. */}
      {!(inReplay || dmGone) && (
        <div
          className={`absolute z-10 ${panelSide === 'left' ? 'left-2' : 'right-2'}`}
          style={{ top: topBarHeight + 8 }}
        >
          <LeftPanel
            scenarioId={scenarioId}
            playerId={playerId}
            onUnitDragStart={handleUnitDragStart}
            onShipDragStart={handleShipDragStart}
            onCampaignDragStart={handleCampaignDragStart}
            canViewShipLibrary={access.canViewShipEditor}
            isGM={effectiveIsGM}
            alliances={alliances}
            onMoveTeam={handleMoveTeam}
            participants={participantsSync.participants}
            roomOpen={participantsSync.roomOpen}
            onSetRoomOpen={participantsSync.setRoomOpen}
            onSetParticipantTeam={participantsSync.setParticipantTeam}
            onSetParticipantRole={participantsSync.setParticipantRole}
            onKickParticipant={participantsSync.kickParticipant}
            backgroundConfig={backgroundConfig}
            onSaveBackground={handleSaveBackground}
            onPreviewMapConfig={handlePreviewMapConfig}
            currentMapId={mapId}
            onAssignMap={(entity) => void assignMap(entity)}
            onClearMap={() => void clearMap()}
            structureTemplates={structureTemplateLibrary}
            structurePaletteId={structurePaletteId}
            onSetStructurePaletteId={(id) => { setStructurePaletteId(id); }}
            structures={structures}
            selectedStructureKey={selectedStructureKey}
            onPatchStructure={(patch) => void patchScenarioStructure(patch)}
            onRemoveStructure={(key) => void clearStructureKey(key)}
          zoneTemplateId={zoneTemplate?.id ?? null}
          onSetZoneTemplateId={(id) => setZoneTemplate(id ? (templateById(id) ?? null) : null)}
          canUseEffects={effectiveIsGM || !!myTeam}
          side={panelSide}
            onToggleSide={togglePanelSide}
            aiPanelContent={aiPanelNode ?? undefined}
            verboseMessages={verboseMessages}
          />
        </div>
      )}

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className={`w-full h-full block ${shipFireMode || warMachineFireMode ? 'ship-target-cursor' : 'cursor-default'}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
      onContextMenu={handleRightClick}
      onDragOver={e => e.preventDefault()}
      onDrop={(e) => void handleEffectDrop(e)}
    />

      {/* In-map overlays/modals - dimmed to 0 while the rout card is up so the
          retreat hexes on the canvas stay visible (auto-restores when it clears). */}
      <div style={retreatPick ? { opacity: 0, pointerEvents: 'none' } : undefined}>
      {/* Attention pings (feature #4) */}
      <PingLayer pings={pings} zoom={zoom} offsetX={offsetX} offsetY={offsetY} hexSize={HEX_SIZE} />

      {/* Ghost previews */}
      {isDraggingFromPanel && ghostHex && (
        <DragGhost x={hexToPixel(ghostHex, HEX_SIZE).x} y={hexToPixel(ghostHex, HEX_SIZE).y} zoom={zoom} offsetX={offsetX} offsetY={offsetY} />
      )}
      {(draggingShip || draggingCampaign) && ghostHex && (() => {
        const entry = draggingShip;
        const previewSnapshot = draggingCampaign?.snapshot ?? null;
        const imageTemplate = entry?.template ?? previewSnapshot?.template ?? null;
        if (!imageTemplate) return null;
        return (
          <ShipDragGhost
            x={hexToPixel(ghostHex, HEX_SIZE).x}
            y={hexToPixel(ghostHex, HEX_SIZE).y}
            zoom={zoom}
            offsetX={offsetX}
            offsetY={offsetY}
            imageUrl={imageTemplate.imageUrl}
            keelLength={imageTemplate.keelLength}
            imageOffsetY={imageTemplate.imageOffsetY}
            name={draggingCampaign
              ? campaignBaseName(draggingCampaign)
              : imageTemplate.name}
          />
        );
      })()}
      {dragGhostPos && (
        <DragGhost x={dragGhostPos.x} y={dragGhostPos.y} zoom={zoom} offsetX={offsetX} offsetY={offsetY} />
      )}

      {/* Tooltip (hidden while dragging a unit - the drag overlay needs the
          hovered target, but the tooltip would block the drag). */}
      {hoveredUnit && tooltipPos && !draggingUnitId && (() => {
        const companion =
          displayUnits.find(u => u.attachedToUnitId === hoveredUnit.id && !u.isDeleted) ??
          (hoveredUnit.attachedToUnitId
            ? displayUnits.find(u => u.id === hoveredUnit.attachedToUnitId && !u.isDeleted)
            : undefined);
        return (
          <UnitTooltip
            unit={hoveredUnit}
            x={tooltipPos.x}
            y={tooltipPos.y}
            companion={companion}
            units={displayUnits}
            alliances={displayAlliances}
            formation={formationsMap[hoveredUnit.currentFormation] ?? null}
            companionFormation={companion ? (formationsMap[companion.currentFormation] ?? null) : undefined}
            zones={effectiveZones}
          />
        );
      })()}

      {/* Ship hover summary (hidden while the ship is being dragged). */}
      {hoveredShip && !draggingShipId && (() => {
        const live = shipRuntime.find(s => s.id === hoveredShip.shipId && !s.isDeleted);
        if (!live) return null;
        return (
          <ShipTooltip
            ship={live}
            stats={effectiveShipStats(live, units)}
            mode={shipMode}
            turnNumber={turnNumber}
            shipStep={shipStep}
            x={hoveredShip.x}
            y={hoveredShip.y}
            exposedHeroes={shipExposedDeckHeroes(live, units).map(hero => hero.unitName)}
          />
        );
      })()}

      {/* Hex/edge info tooltip (structures + effects). */}
      {infoHover && (
        <MapInfoTooltip
          kind={infoHover.kind}
          hex={infoHover.hex}
          edge={infoHover.edge}
          x={infoHover.x}
          y={infoHover.y}
          structures={structures}
          templates={structureTemplates}
          zones={groundZones}
          sideBySide={targetFilter === 'structure'}
        />
      )}

      {/* Context Menu */}
      {campaignDrop && (
        <CampaignDropModal
          root={campaignDrop.root}
          versions={campaignFamily(campaignDrop.root.id, campaignStore.ships)}
          slotTakenFor={versionId => campaignSlotTaken(campaignStore.ships, versionId, scenarioId)}
          onPlace={choice => {
            const version = campaignStore.ships.find(row => row.id === choice.versionId) ?? campaignDrop.root;
            void placeCampaignShip({
              root: campaignDrop.root,
              version,
              hex: campaignDrop.hex,
              full: choice.full,
              makeCampaign: choice.makeCampaign,
              name: choice.name,
            });
          }}
          onCancel={() => setCampaignDrop(null)}
        />
      )}
      {makeCampaignTarget && (
        <div
          className="fixed inset-0 z-[260] grid place-items-center bg-black/60 p-4"
          onMouseDown={() => setmakeCampaignTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl"
            onMouseDown={e => e.stopPropagation()}
          >
            <div className="mb-1 text-sm font-semibold text-amber-200">
              {makeCampaignTarget.campaignId ? 'Convert to Campaign Ship' : 'Make Campaign Ship'}
            </div>
            <p className="mb-2 text-[11px] text-gray-300">
              {makeCampaignTarget.campaignId
                ? 'This scenario copy becomes its own campaign version, parented to the version it copied. It can only be converted when this scenario has no other active version of that ship.'
                : 'The DM becomes the owner of this campaign ship. The name below is the family name; each refit adds a numbered version.'}
            </p>
            <label className="mb-2 block text-[11px] text-gray-400">
              Ship name
              <input
                type="text"
                value={makeCampaignName}
                onChange={e => setmakeCampaignName(e.target.value)}
                autoFocus
                className="mt-0.5 w-full rounded border border-gray-600 bg-gray-700 px-2 py-1 text-xs text-white"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setmakeCampaignTarget(null)}
                className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = makeCampaignTarget;
                  setmakeCampaignTarget(null);
                  void handleMakeCampaignShip(target.id, makeCampaignName);
                }}
                className="rounded border border-amber-600 px-2 py-1 text-xs text-amber-200 hover:bg-amber-700/30"
              >
                {makeCampaignTarget.campaignId ? 'Convert' : 'Make Campaign Ship'}
              </button>
            </div>
          </div>
        </div>
      )}
      {contextMenuShip && contextMenuPos && (
        <ShipContextMenu
          ship={contextMenuShip}
          x={contextMenuPos.x}
          y={contextMenuPos.y}
          canManage={effectiveIsGM}
          canRotate={!declarationPhase && !shipIsLocked(contextMenuShip, shipRuntime) && !shipIsDestroyed(contextMenuShip.snapshot, contextMenuShip.boxState, contextMenuShip.shipHp) && canControlShip(contextMenuShip, units, alliances, myTeam, effectiveIsGM, currentTurnAlliance)}
          onRotate={direction => void handleRotateShip(contextMenuShip.id, direction)}
          onToggleHide={() => void handleToggleShipHidden(contextMenuShip.id)}
          onDelete={() => void handleDeleteShip(contextMenuShip.id)}
          onMakeCampaignShip={effectiveIsGM && !(contextMenuShip.campaignId && contextMenuShip.campaignCarrier)
            ? () => {
              setmakeCampaignTarget(contextMenuShip);
              setmakeCampaignName(contextMenuShip.name);
            }
            : undefined}
          onDryDock={effectiveIsGM && contextMenuShip.campaignId && contextMenuShip.campaignCarrier
            ? () => void handleOpenDryDock(contextMenuShip.id)
            : undefined}
          onClose={() => { setContextMenuShip(null); setContextMenuPos(null); }}
        />
      )}
      {contextMenuUnit && contextMenuPos && (() => {
        const rallyCheck = canRally(contextMenuUnit, units, alliances, formationsMap);
        const attachedHero = contextMenuUnit.attachedToUnitId
          ? undefined
          : units.find(u => u.attachedToUnitId === contextMenuUnit.id && !u.isDeleted);
        const boardShip = contextMenuUnit.isHero && !contextMenuUnit.attachedToUnitId && !contextMenuUnit.attachedToShipId
          ? shipRuntime.find(s => !s.isDeleted && s.hex && isMeleeReachable(
            { hex: contextMenuUnit.hex, elevation: contextMenuUnit.elevation },
            { hex: s.hex, elevation: s.elevation },
            structures, structureTemplates,
          ))
          : undefined;
        return (
        <ContextMenu
          unit={contextMenuUnit}
          x={contextMenuPos.x}
          y={contextMenuPos.y}
          isGM={effectiveIsGM}
          selectedWeapon={contextMenuUnit.activeWeaponIndex ?? 0}
          formationsMap={formationsMap}
          attachedHero={attachedHero}
          hostUnit={contextMenuUnit.attachedToUnitId ? units.find(u => u.id === contextMenuUnit.attachedToUnitId) : undefined}
          onSwitchToHero={(hero) => { setContextMenuUnit(hero); setActiveHeroId(hero.id); }}
          onSwitchToUnit={(host) => { setContextMenuUnit(host); setActiveHeroId(null); }}
          onOtherAction={(hero) => handleOtherAction(hero)}
          onClose={() => { setContextMenuUnit(null); setContextMenuPos(null); }}
          onRotate={(dir) => requestRotate(contextMenuUnit, dir, 1)}
          onRotate180={() => requestRotate(contextMenuUnit, 'left', 3)}
          freeMove={freeMove}
          onChangeFormation={(formation) => handleChangeFormation(contextMenuUnit, formation)}
          onCharge={() => { void startChargeFromMenu(contextMenuUnit); }}
          chargeEnabled={mountedChargeEnabled}
          charging={!!contextMenuUnit.isCharging}
          onEndCharge={canControlUnit(contextMenuUnit) ? () => { void endCharge(contextMenuUnit); } : undefined}
          isAirborne={!contextMenuUnit.attachedToUnitId && isAirborne(contextMenuUnit.elevation, structureSurfaceAt(contextMenuUnit.hex, structures, structureTemplates))}
          onSwapHeroPosition={(hero) => handleSwapHeroPosition(hero)}
          onSelectWeapon={(idx) => { weaponSelectedTurnRef.current[contextMenuUnit.id] = turnNumber; selectWeapon(contextMenuUnit, idx); }}
          onAssignTeam={(team) => assignTeam(contextMenuUnit, team)}
          onAssignHeroTeam={attachedHero ? (team) => assignTeam(attachedHero, team) : undefined}
          onToggleHide={() => toggleHide(contextMenuUnit)}
          onSetRouting={() => setRouting(contextMenuUnit)}
          canRally={rallyCheck.ok}
          rallyReason={rallyCheck.reason}
          onRally={() => rallyUnit(contextMenuUnit)}
          climbDown={climbDownInfo(contextMenuUnit)}
          onClimbDown={() => {
            void handleClimbMove(contextMenuUnit, contextMenuUnit.hex, structureSurfaceAt(contextMenuUnit.hex, structures, structureTemplates));
          }}
          canDropToGround={!contextMenuUnit.attachedToUnitId && !canFly(contextMenuUnit) && (contextMenuUnit.elevation ?? 0) > structureSurfaceAt(contextMenuUnit.hex, structures, structureTemplates)}
          onDropToGround={async () => {
            const f = fallSteps(contextMenuUnit, 0);
            if (f.steps.length > 0) await execute('ELEVATE', f.steps, f.note || `${contextMenuUnit.unitName} drops to the ground`);
          }}
          canLowerToGround={effectiveIsGM && !contextMenuUnit.attachedToUnitId && !canFly(contextMenuUnit) && (contextMenuUnit.elevation ?? 0) > structureSurfaceAt(contextMenuUnit.hex, structures, structureTemplates)}
          onLowerToGround={effectiveIsGM ? async () => {
            const surface = structureSurfaceAt(contextMenuUnit.hex, structures, structureTemplates);
            if ((contextMenuUnit.elevation ?? 0) > surface) {
              await execute('ELEVATE', [{
                type: 'ELEVATE',
                description: `${contextMenuUnit.unitName} lowered to the ground`,
                unitId: contextMenuUnit.id,
                changes: [
                  { field: 'elevation', from: contextMenuUnit.elevation ?? 0, to: surface },
                  { field: 'climbTo', from: contextMenuUnit.climbTo ?? null, to: null },
                ],
              }], `${contextMenuUnit.unitName} lowered to the ground`);
            }
          } : undefined}
          onDeployWarMachine={() => { void handleDeployWarMachine(contextMenuUnit); }}
          warMachineInHostileZoc={unitInHostileZoc(contextMenuUnit, units, alliances, formationsMap, structures, structureTemplates)}
          boardShipName={boardShip ? shipDisplayName(boardShip) : undefined}
          onBoardShip={boardShip ? () => { void onBoardShip(contextMenuUnit, boardShip.hex!, 1, unitMaxMP(contextMenuUnit), freeMove); } : undefined}
          onDeleteUnit={async () => {
            const host = contextMenuUnit;
            const surface = structureSurfaceAt(host.hex, structures, structureTemplates);
            const lost = detachOnDeath(host, units, surface);
            const subSteps: SubStep[] = [
              {
                type: 'DELETE',
                description: `Removed ${host.unitName} from play`,
                unitId: host.id,
                changes: [{ field: 'isDeleted', from: false, to: true }],
              },
              ...lost.steps,
            ];
            await execute('DELETE', subSteps, lost.notes.length ? `Removed ${host.unitName} - ${lost.notes.join(' - ')}` : `Removed ${host.unitName}`);
          }}
          onAttachHero={(heroId, targetUnitId) => {
            const hero = units.find(u => u.id === heroId);
            const target = units.find(u => u.id === targetUnitId);
            if (hero && target) setAttachModal({ hero, target });
          }}
          units={units}
        />
        );
      })()}

      {/* Withdraw confirm: always warn the action cost before applying. */}
      {withdrawConfirm && (() => {
        const over = !freeMove && withdrawConfirm.unit.actionsAvailable < WITHDRAW_ACTION_COST;
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/50" onContextMenu={e => e.preventDefault()}>
            <div className="bg-gray-900 border border-gray-700 rounded-lg shadow-xl p-4 w-80 max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto text-white space-y-2">
              <p className={`text-sm font-semibold ${over ? 'text-red-300' : 'text-amber-300'}`}>Withdraw to ({withdrawConfirm.dest.q}, {withdrawConfirm.dest.r})</p>
              <p className="text-xs text-gray-300">
                {withdrawConfirm.unit.unitName} steps one hex straight back, keeping facing,{' '}
                {freeMove ? 'free (free-move).' : `costing ${WITHDRAW_ACTION_COST} actions.`}{' '}
                It never scatters and never provokes a pursue.
              </p>
              {over && (
                <p className="text-xs text-red-300">
                  Only {withdrawConfirm.unit.actionsAvailable} action(s) left - it will go {WITHDRAW_ACTION_COST - withdrawConfirm.unit.actionsAvailable} over budget.
                </p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => { const c = withdrawConfirm; setWithdrawConfirm(null); if (c) void performWithdraw(c.unit, c.dest, over); }}
                  className={`flex-1 px-3 py-1.5 rounded border text-sm ${over ? 'bg-red-900 border-red-600 hover:bg-red-800' : 'bg-amber-800 border-amber-600 hover:bg-amber-700'}`}
                >
                  Withdraw
                </button>
                <button onClick={() => setWithdrawConfirm(null)} className="flex-1 px-3 py-1.5 rounded bg-gray-800 border border-gray-600 hover:bg-gray-700 text-sm">Cancel</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / remove temporary effects (context menu -> Effects...) */}
      {effectMenuUnit && (() => {
        const liveUnit = units.find(u => u.id === effectMenuUnit.id) ?? effectMenuUnit;
        return (
          <AddEffectModal
            unit={liveUnit}
            teamOptions={teamOptions}
            canPlaceZone={effectiveIsGM}
            onApplyForm={handleApplyUnitForm}
            onRemove={handleRemoveUnitEffect}
            onPlaceZoneForm={handlePlaceZoneForm}
            onEditEffect={e => setEffectEdit({ target: 'unit', unit: liveUnit, key: e.key, form: formFromUnitEffect(e) })}
            zones={groundZones.filter(z => z.q === liveUnit.hex.q && z.r === liveUnit.hex.r)}
            onEditZone={z => setEffectEdit({ target: 'zone', key: z.key, form: formFromZone(z) })}
            onCloneZone={z => setCloneZone(z)}
            onDropZone={z => void dropZone(z.key)}
            onClose={() => setEffectMenuUnit(null)}
          />
        );
      })()}
      </div>

      {/* Routed retreat card - informational: the rout destination is chosen by
          the deterministic rout algorithm; the owner only confirms (and picks
          whether an attached hero rides along). Draggable. */}
      {retreatPick && (
        <WindowFrame
          title={`${retreatPick.unit.unitName} is routing`}
          headerExtra={<span className="text-[10px] text-gray-500">drag to move</span>}
          z={300}
          modal
          backdropClassName="bg-black/10"
          resizable={false}
          initialSize={{ w: 440, h: 320 }}
          bodyClassName="space-y-3 overflow-y-auto p-4"
        >
            {retreatPick.path.dest ? (
              <div className="space-y-1">
                <p className="text-sm text-yellow-200">
                  Routes to ({retreatPick.path.dest.q}, {retreatPick.path.dest.r}).
                </p>
                {retreatPick.path.through.length > 0 && (
                  <p className="text-xs text-gray-400">
                    Pushes through {retreatPick.path.through.length} friendly unit(s){retreatPick.path.scatters.length > 0 ? `, disrupting ${retreatPick.path.scatters.length} Open Order unit(s) to Scattered` : ''}.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-red-300">
                  {retreatPick.unit.unitName} has nowhere to retreat: {retreatPick.path.reason ?? 'no legal hex'}. It stands, routed.
                </p>
                <p className="text-sm text-yellow-200">
                  It cannot move - it will face a <b>FREE pursue attack</b> from the routing enemy (no MP/action; cannot be declined).
                </p>
              </div>
            )}

            {retreatPick.hero && retreatPick.path.dest && (
              <div className="rounded bg-gray-800 border border-gray-700 p-2 space-y-1.5">
                <p className="text-xs text-gray-300">
                  Attached hero: <span className="text-amber-300 font-semibold">{retreatPick.hero.unitName}</span>
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setRetreatHeroChoice('move')}
                    className={`flex-1 px-2 py-1.5 rounded text-xs ${retreatHeroChoice === 'move' ? 'bg-amber-700 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
                  >
                    Move together
                  </button>
                  <button
                    onClick={() => setRetreatHeroChoice('stay')}
                    className={`flex-1 px-2 py-1.5 rounded text-xs ${retreatHeroChoice === 'stay' ? 'bg-amber-700 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
                  >
                    Stay behind
                  </button>
                </div>
              </div>
            )}

            <p className="text-xs text-gray-400">
              {retreatPick.path.dest
                ? 'A hostile that can reach may pursue this rout automatically - you cannot decline the pursuit or its attack.'
                : 'It will be struck in place by any enemy that can reach it (a free melee attack you cannot decline).'}
            </p>

            <button
              onClick={() => void applyRoutedFlow(retreatPick.unit, retreatPick.path, retreatPick.attacker, retreatHeroChoice)}
              className="w-full bg-amber-700 hover:bg-amber-600 rounded px-3 py-1.5 text-sm"
            >
              {retreatPick.path.dest ? `Continue - rout to (${retreatPick.path.dest.q}, ${retreatPick.path.dest.r})` : 'Continue (stand - FREE pursue attack)'}
            </button>
        </WindowFrame>
      )}

      {/* Everything below is also dimmed during a rout (modals/menus). */}
      <div style={retreatPick ? { opacity: 0, pointerEvents: 'none' } : undefined}>
      {/* Replay overlay - distinct frame + playback controls */}
      {inReplay && (
        <ReplayOverlay
          step={replay.cursor}
          totalSteps={replay.steps.length}
          playing={replay.playing}
          speed={replay.speed}
          controllerName={replay.controllerId === playerId ? 'You' : replay.controllerId ? 'Another player' : null}
          turnOneIndex={replay.turnOneIndex}
          onSeek={replay.seek}
          onPlay={replay.play}
          onPause={replay.pause}
          onStepFwd={replay.stepFwd}
          onStepBack={replay.stepBack}
          onSpeedChange={replay.setSpeed}
        />
      )}

      {/* DM gone banner - controls disabled, map stays viewable. Shows for the GM
          too (a disconnected GM may not realize they dropped; the lock keeps them
          from mutating local state). Suppressed during replay: live controls are
          locked by replay mode anyway. */}
      {dmGone && !inReplay && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[200] px-4 py-1.5 bg-red-900/90 border border-red-500 rounded shadow-lg">
          <span className="text-red-200 font-semibold text-sm">
            {isGM ? 'Connection lost - reconnecting...' : 'GM is offline - controls disabled until they return'}
          </span>
        </div>
      )}

      {/* Soft-enforcement prompts (over-budget / cap / conversion confirms) */}
      <SoftEnforcementModals
        pending={{
          move: pendingMove,
          attack: pendingAttack,
          attackCap: pendingAttackCap,
          heroAttachConversion: pendingHeroAttachConversion,
          attachOverBudget: pendingAttachOverBudget,
          formation: pendingFormation,
          rotate: pendingRotate,
          castOverBudget: pendingCastOverBudget,
          chargeAttack: pendingChargeAttack,
          chargeThrough: pendingChargeThrough,
          weaponSwitch: pendingWeaponSwitch,
          wallAttack: pendingWallAttack,
        }}
        actions={softActions}
        cancels={softCancels}
        unitMaxMP={unitMaxMP}
      />

      {/* Swoop targeting toolbar: armed until a legal ground target is attacked
          or Esc / End swoop. Invalid drops report in Messages and keep it armed. */}
      {swoopActive && swoopUnit && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-3 rounded-xl border border-amber-700 bg-gray-900/95 px-4 py-2 shadow-2xl">
          <span className="text-amber-300 text-sm font-semibold">{swoopUnit.unitName} - swoop</span>
          <span className="hidden sm:inline text-[11px] text-gray-400">Drop onto an enemy land unit - Esc ends the swoop</span>
          <button
            className="bg-amber-600 hover:bg-amber-500 text-white px-3 py-1 rounded-lg text-xs font-semibold"
            onClick={() => { void endSwoop(); }}
          >
            End swoop
          </button>
        </div>
      )}

      {/* Reaction toolbar: shown while a reaction session is locked. A reaction
          may combine a full move and a formation change, in either order, then
          End (or Escape) closes it. A reaction shot closes it immediately. */}
      {reactionMode && !reactionFormationPicker && (() => {
        const mover = units.find(u => u.id === reactionMode.moverId);
        return (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-3 rounded-xl border border-amber-700 bg-gray-900/95 px-4 py-2 shadow-2xl">
            <span className="text-amber-300 text-sm font-semibold">{reactionMode.archer.unitName} - reaction</span>
            <span className="hidden sm:inline text-[11px] text-gray-400">Drag onto the unit that moved to shoot it - right-click to change formation</span>
            {mover && (
              <button
                className="bg-red-700 hover:bg-red-600 text-white px-3 py-1 rounded-lg text-xs font-semibold"
                onClick={() => requestReactionAttack(reactionMode.archer.id, reactionMode.moverId)}
              >
                Fire at {mover.unitName}
              </button>
            )}
            <button
              className="bg-amber-600 hover:bg-amber-500 text-white px-3 py-1 rounded-lg text-xs font-semibold"
              onClick={endReaction}
            >
              End reaction
            </button>
          </div>
        );
      })()}

      {/* Reaction: formation picker (reached by right-clicking the acting archer
          in locked reaction mode). Follows the same formation-change limits as
          the context menu: only formations in the unit's availability, at most
          one org level above the current one (waived under free move), and no
          Shield Wall with a two-handed weapon. Clicking a formation applies AND
          closes the modal. */}
      {reactionFormationPicker && (() => {
        const archer = reactionFormationPicker;
        const activeWeaponIsTwoHanded = parseWeapons(archer.weaponString || '')[archer.activeWeaponIndex ?? 0]?.isTwoHanded || false;
        const available = archer.formationAvailability && archer.formationAvailability.length > 0
          ? archer.formationAvailability
          : ['Open Order', 'Close Order', 'Phalanx', 'Shield Wall', 'Scattered'];
        const options = Object.values(formationsMap)
          .map(f => f.name)
          .filter(name => name !== 'Routed' && available.includes(name))
          .sort((a, b) => getOrganizationLevel(b) - getOrganizationLevel(a) || a.localeCompare(b))
          .map(name => ({
            name,
            disabled: !canAdoptFormation(archer.currentFormation, name, freeMove) || (name === 'Shield Wall' && (activeWeaponIsTwoHanded || !archer.isShielded)),
          }));
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
            <div className="bg-gray-900 border border-amber-700 rounded-xl shadow-2xl p-6 min-w-[min(260px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
              <p className="text-white text-sm mb-3 text-center font-semibold">Change formation - {archer.unitName}</p>
              <div className="flex flex-col gap-1.5">
                {options.map(({ name, disabled }) => (
                  <button
                    key={name}
                    disabled={disabled}
                    className={`px-3 py-1.5 rounded text-sm ${disabled ? 'bg-gray-800 text-gray-600 cursor-not-allowed' : 'bg-gray-800 hover:bg-gray-700 text-white'}`}
                    onClick={() => { performReactionFormation(archer, name); setReactionFormationPicker(null); }}
                  >
                    {name}
                  </button>
                ))}
                {options.length === 0 && (
                  <p className="text-[11px] text-gray-500 text-center">No formations available</p>
                )}
              </div>
              <button
                className="mt-3 w-full bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm"
                onClick={() => setReactionFormationPicker(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {/* Scenario Settings: player-local display (This device) + grouped GM toggles */}
      {showScenarioSettings && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(380px,calc(100vw-16px))] max-h-[85vh] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-4 text-center font-semibold">Scenario Settings</p>
            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mb-2 border-b-2 border-gray-600 pb-1">This device</div>
            <div className="pl-6">
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-3 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllMoveMp}
                onChange={(e) => setShowAllMoveMp(e.target.checked)}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Show MP on every move hex</span>
                <span className="block text-gray-400 text-[11px]">
                  Label every reachable preview hex with the MP you'd have left - including turn-required and
                  withdraw hexes. This device only.
                </span>
              </span>
            </label>
            <div className="mb-3">
              <span className="font-medium text-amber-300 text-sm">Move preview</span>
              <div className="flex flex-col gap-1 mt-1 text-sm text-gray-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="movePreviewMode" checked={movePreviewMode === 'one'} onChange={() => setMovePreviewMode('one')} className="h-3.5 w-3.5 accent-amber-400" />
                  <span>One action per drag <span className="text-gray-400 text-[11px]">(drag again for the next action)</span></span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="movePreviewMode" checked={movePreviewMode === 'all'} onChange={() => setMovePreviewMode('all')} className="h-3.5 w-3.5 accent-amber-400" />
                  <span>All actions per drag <span className="text-gray-400 text-[11px]">(bands dim as more actions are spent)</span></span>
                </label>
              </div>
            </div>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={shipLayoutRotates}
                onChange={(e) => setShipLayoutRotates(e.target.checked)}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Rotate ship layout with the ship</span>
                <span className="block text-gray-400 text-[11px]">
                  When on, the deck, cards and text turn with the ship's facing. When off, the layout always points up;
                  weapon firing-arc dials still follow the ship's facing. This device only.
                </span>
              </span>
            </label>
            </div>
            {effectiveIsGM && (<>
            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Combat &amp; reactions</div>
            <div className="pl-6">
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={archerReactionEnabled}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { archer_reaction_enabled: e.target.checked });
                  if (!e.target.checked) setReactionOffers(new Map());
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Reactive archery</span>
                <span className="block text-gray-400 text-[11px]">
                  When a unit ends a move within an eligible hostile archer's weapon range, that archer's owner may
                  shoot, move up to 50%, or change formation (once per turn each). While ON, entering a kill zone also
                  requires stopping next to it first.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mountedChargeEnabled}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { mounted_charge_enabled: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Charge and Swoop</span>
                <span className="block text-gray-400 text-[11px]">
                  When on, charge-capable units (and heroes) may use Charge! and airborne flyers may use Swoop!.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={zocPursuitEnabled}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { zoc_pursuit_enabled: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Zone-of-control pursuit</span>
                <span className="block text-gray-400 text-[11px]">
                  Leaving a hostile kill zone scatters a formed unit and provokes an aggression-gated pursue. OFF: no scatter, no pursue, no opportunity attack; entering a kill zone still spends MP.
                </span>
              </span>
            </label>
            </div>

            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Heroes</div>
            <div className="pl-6">
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={heroMoraleBoostEnabled}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { hero_morale_boost_enabled: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Hero morale and combat boost</span>
                <span className="block text-gray-400 text-[11px]">
                  Heroes grant Commanding Presence to allies within 7 hexes, upgraded to Heroic Inspiration after attacking, and add heroic attack capacity while leading or inspired.
                </span>
              </span>
            </label>
            </div>

            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Visibility</div>
            <div className="pl-6">
            <label className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer">
              <input
                type="checkbox"
                checked={fogOfWar}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { fog_of_war: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400"
              />
              <span className="font-medium text-amber-300">Fog of war</span>
            </label>
            <div className="pl-12 mt-1">
              <label className="flex items-center gap-2 text-gray-400 text-xs cursor-text">
                Sight radius
                <input
                  type="number"
                  min={1}
                  max={9}
                  value={sightRadius}
                  onChange={async (e) => {
                    const v = Math.max(1, Math.min(9, parseInt(e.target.value) || 2));
                    setSightRadius(v);
                    await updateScenarioField(scenarioId, { sight_radius: v });
                  }}
                  className="w-14 bg-gray-800 text-white text-xs rounded px-2 py-1 border border-gray-700"
                />
              </label>
              <p className="text-gray-500 text-[11px] mt-1">
                Each alliance sees only within sight of its own units; the DM sees through the darkened boundary.
                Sight radius is armed even while fog is off.
              </p>
            </div>
            </div>

            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Assist &amp; logs</div>
            <div className="pl-6">
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiAssistEnabled}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { ai_assist_enabled: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">AI assist</span>
                <span className="block text-gray-400 text-[11px]">
                  Shows the AI tab: hand teams to a plotted enemy AI (preview, then execute move by move). The GM stays in control of every action.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiAssistPlayers}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { ai_assist_players: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Allow players to use AI assist</span>
                <span className="block text-gray-400 text-[11px]">
                  Lets non-GM participants open the AI tab during their side's turn. The GM still owns these settings.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={verboseMessages}
                onChange={async (e) => {
                  await updateScenarioField(scenarioId, { verbose_messages: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Verbose messages</span>
                <span className="block text-gray-400 text-[11px]">
                  When on, messages print the full detail behind each result - dice rolls,
                  modifiers and target numbers - so outcomes can be verified.
                </span>
              </span>
            </label>
            </div>

            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Spelljammer</div>
            <div className="pl-6">
            <div className="mb-2">
              <span className="text-sm font-medium text-amber-300">Ship mode</span>
              <div className="flex flex-col gap-1 mt-1 text-sm text-gray-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="shipMode"
                    checked={shipMode === 'wildspace'}
                    onChange={async () => { setShipMode('wildspace'); await updateScenarioField(scenarioId, { ship_mode: 'wildspace' }); }}
                    className="h-3.5 w-3.5 accent-amber-400"
                  />
                  <span>Wildspace <span className="text-gray-400 text-[11px]">(speed declaration, 5 steps, no elevation)</span></span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="shipMode"
                    checked={shipMode === 'atmosphere'}
                    onChange={async () => { setShipMode('atmosphere'); await updateScenarioField(scenarioId, { ship_mode: 'atmosphere' }); }}
                    className="h-3.5 w-3.5 accent-amber-400"
                  />
                  <span>Atmosphere <span className="text-gray-400 text-[11px]">(atmospheric speed as flying points, normal turns)</span></span>
                </label>
              </div>
            </div>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={shipFiringArcs}
                onChange={async (e) => {
                  setShipFiringArcs(e.target.checked);
                  await updateScenarioField(scenarioId, { ship_firing_arcs: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Use firing arcs</span>
                <span className="block text-gray-400 text-[11px]">
                  When off, every ship weapon except the ram fires 360deg.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={shipAtmosphereOffset}
                onChange={async (e) => {
                  setShipAtmosphereOffset(e.target.checked);
                  await updateScenarioField(scenarioId, { ship_atmosphere_offset: e.target.checked });
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Show ship altitude offset in atmosphere</span>
                <span className="block text-gray-400 text-[11px]">
                  When on, airborne ships render with the flying-unit offset and a ground shadow. When off,
                  they sit centred on their hex (still drawn above ground units).
                </span>
              </span>
            </label>
            </div>

            <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider mt-5 mb-2 border-b-2 border-gray-600 pb-1">Minigames</div>
            <div className="pl-6">
            <label className="flex items-start gap-2 text-sm text-gray-200 mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={halloweenSiege?.enabled ?? false}
                onChange={async (e) => {
                  await handleToggleHalloweenSiege(e.target.checked);
                }}
                className="h-4 w-4 accent-amber-400 mt-0.5"
              />
              <span>
                <span className="font-medium text-amber-300">Halloween Siege</span>
                <span className="block text-gray-400 text-[11px]">
                  Wave-based monster assault: spawns weighted monster waves at the grid rim on Enemy turns. The DM starts each next wave from the top-bar banner.
                </span>
              </span>
            </label>
            <div className="flex items-center gap-2 mt-1">
              <button
                onClick={() => setShowHalloweenSiege(true)}
                className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-1 rounded text-xs"
              >
                Configure Halloween Siege...
              </button>
              <span className="text-[11px] text-gray-400">{siegeSettingsLabel}</span>
            </div>
            {halloweenSiege?.enabled && siegeEnemyTeams.length === 0 && (
              <p className="text-amber-300 text-[11px] mt-1">
                Assign at least one team to the Enemy alliance in Alliances - End Turn is blocked until then.
              </p>
            )}
            </div>
            </>)}
            <div className="flex justify-end">
              <button
                onClick={() => setShowScenarioSettings(false)}
                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-1.5 rounded text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showHalloweenSiege && (
        <HalloweenSiegeWindow
          config={halloweenSiege}
          currentTurnAlliance={currentTurnAlliance}
          turnNumber={turnNumber}
          enemyTeams={siegeEnemyTeams}
          onSave={handleSaveHalloweenSiege}
          onClose={() => setShowHalloweenSiege(false)}
        />
      )}

      {/* Attach Position Modal */}
      {attachModal && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(340px,calc(100vw-16px))] max-w-[92vw] max-h-[calc(100vh-16px)] overflow-y-auto">
            <p className="text-white text-sm mb-1 text-center">
              {attachModal.hero.unitName} {'->'} {attachModal.target.unitName}
            </p>
            <p className="text-gray-400 text-xs mb-4 text-center">Choose how the hero rides this unit.</p>
            <div className="flex flex-col gap-2">
              {attachModal.canCast && (
                <button
                  className="bg-purple-700 hover:bg-purple-600 text-white px-4 py-2 rounded-lg text-sm"
                  onClick={() => { handleAttackRequest(attachModal.hero.id, attachModal.target.id, { forceCast: true }); setAttachModal(null); }}
                >
                  Cast spell
                </button>
              )}
              {attachModal.target.isHero ? (
                <button
                  className="bg-amber-700 hover:bg-amber-600 text-white px-4 py-2 rounded-lg text-sm text-left"
                  onClick={() => { handleAttachHero(attachModal.hero.id, attachModal.target.id, 'rider'); setAttachModal(null); }}
                >
                  <span className="font-semibold">Ride (mount)</span>
                  <span className="block text-[11px] font-normal text-amber-100/80 leading-snug">
                    The hero mounts a larger hero. Incoming volleys are split between mount and rider by the attacker's chosen main target (70% / 30%).
                  </span>
                </button>
              ) : (
                <>
                  <button
                    className="bg-blue-700 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm text-left"
                    onClick={() => { handleAttachHero(attachModal.hero.id, attachModal.target.id, 'front'); setAttachModal(null); }}
                  >
                    <span className="font-semibold">Leader mode (Front)</span>
                    <span className="block text-[11px] font-normal text-blue-100/80 leading-snug">
                      <b>Can:</b> join every attack the host makes (its own weapon, one action) and steady the troops (host attacks ignore AGR). <b>Cannot:</b> avoid danger - it is in the open.
                    </span>
                  </button>
                  <button
                    className="bg-teal-700 hover:bg-teal-600 text-white px-4 py-2 rounded-lg text-sm text-left"
                    onClick={() => { handleAttachHero(attachModal.hero.id, attachModal.target.id, 'back'); setAttachModal(null); }}
                  >
                    <span className="font-semibold">Protected mode (rear)</span>
                    <span className="block text-[11px] font-normal text-teal-100/80 leading-snug">
                      <b>Can:</b> attack and reaction-fire into the host's rear cone. <b>Cannot:</b> join the host's attacks, threaten forward, or escape harm - frontal/flank melee misses it, but 10% of ranged fire and 30% of attacks into the rear still reach it.
                    </span>
                  </button>
                </>
              )}
              <button
                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm"
                onClick={() => setAttachModal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mount target modal - pick the main target of a mounted pair */}
      {pendingMountTarget && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(280px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-4 text-center">
              Attack {pendingMountTarget.target.unitName} (mounted pair)
            </p>
            <div className="flex flex-col gap-2">
              <button
                className="bg-red-700 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm"
                onClick={() => confirmMountTarget(true)}
              >
                Attack {pendingMountTarget.target.unitName} (mount)
              </button>
              <button
                className="bg-amber-700 hover:bg-amber-600 text-white px-4 py-2 rounded-lg text-sm"
                onClick={() => confirmMountTarget(false)}
              >
                Attack {pendingMountTarget.rider.unitName} (rider)
              </button>
              <button
                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm"
                onClick={cancelMountTarget}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ground attack picker - a hostile drop-attack where >1 weapon can reach (or
          the target carries a rider) offers the combined weapon + main-target choice
          before attacking. */}
      {pendingAttackChoice && (() => {
        const p = pendingAttackChoice;
        const weapons = parseWeapons(p.attacker.weaponString || '');
        const rangeBonus = rangeBonusAt(p.attacker, groundZones);
        const deckTarget = !!p.target.attachedToShipId;
        const deckRanged = (w: typeof weapons[number]) => isRangedCapableWeapon(w)
          || ((w.magicDimension ?? 0) > 0 && !w.warMachine);
        const showWeapons = weapons.filter(w =>
          (!deckTarget || deckRanged(w))
          && canWeaponAttack(w, p.attacker, p.target, rangeBonus, structures, structureTemplates)).length > 1;
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
            <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] space-y-4 max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
              <p className="text-white text-sm text-center">Attack {p.target.unitName}</p>
              {showWeapons && (
                <WeaponSelect
                  attacker={p.attacker}
                  target={p.target}
                  weapons={weapons}
                  value={p.weaponIndex}
                  rangeBonus={rangeBonus}
                  diceCount={p.damageDiceCount}
                  onDiceCountChange={n => setPendingAttackChoice({ ...p, damageDiceCount: n })}
                  onChange={i => setPendingAttackChoice({ ...p, weaponIndex: i, damageDiceCount: damageDiceCount(weapons[i]?.damageDice ?? '') })}
                  isUsable={w => !deckTarget || deckRanged(w)}
                />
              )}
              {p.rider && (
                <MountTargetChoice
                  target={p.target}
                  rider={p.rider}
                  value={p.mainTarget}
                  onChange={v => setPendingAttackChoice({ ...p, mainTarget: v })}
                />
              )}
              <div className="flex justify-end gap-2">
                <button className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm" onClick={cancelAttackChoice}>Cancel</button>
                <button className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white rounded-lg text-sm" onClick={confirmAttackChoice}>Attack</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reaction attack picker - a reaction drop/"Fire"? where >1 ranged weapon
          reaches the mover offers the weapon + upcast-damage choice. The target is
          always the mover; confirm fires the reaction. */}
      {pendingReactionChoice && (() => {
        const p = pendingReactionChoice;
        const weapons = parseWeapons(p.archer.weaponString || '');
        const rangeBonus = rangeBonusAt(p.archer, groundZones);
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
            <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] space-y-4 max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
              <p className="text-white text-sm text-center">Reaction shot at {p.mover.unitName}</p>
              <WeaponSelect
                attacker={p.archer}
                target={p.mover}
                weapons={weapons}
                value={p.weaponIndex}
                rangeBonus={rangeBonus}
                diceCount={p.damageDiceCount}
                onDiceCountChange={n => setPendingReactionChoice({ ...p, damageDiceCount: n })}
                onChange={i => setPendingReactionChoice({ ...p, weaponIndex: i, damageDiceCount: damageDiceCount(weapons[i]?.damageDice ?? '') })}
                isUsable={w => !p.archer.deployedWarMachine && !w.warMachine && canReactWithWeapon(p.archer, p.mover, w, rangeBonus, formationsMap[p.archer.currentFormation] ?? null)}
              />
              <div className="flex justify-end gap-2">
                <button className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm" onClick={cancelReactionChoice}>Cancel</button>
                <button className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white rounded-lg text-sm" onClick={confirmReactionChoice}>Fire</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Descent drop - a grounded unit stepping off an adjacent lower surface
          chooses Climb down (pay MP; hang midway if short) / Drop (fall damage) /
          Cancel. Mounted units cannot climb down. */}
      {pendingDescent && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(340px,calc(100vw-16px))] max-w-[90vw] max-h-[calc(100vh-16px)] overflow-y-auto">
            <p className="text-white text-sm mb-1 text-center font-semibold">Drop off the structure?</p>
            <p className="text-gray-400 text-xs mb-4 text-center">
              {pendingDescent.unit.unitName} is {pendingDescent.feet} ft up ({Math.floor(pendingDescent.feet / 10)}d6 fall).
              {!pendingDescent.canClimb
                ? ' Mounted - cannot climb down; drop to take the fall damage.'
                : pendingDescent.noDrop
                  ? ' Climb down (free move).'
                  : ` Climb down for ${Math.round(pendingDescent.feet / 10) * pendingDescent.perStep} MP (may hang midway), or drop and take the fall damage.`}
            </p>
            <div className="flex flex-col gap-2">
              {pendingDescent.canClimb && (
                <button className="px-4 py-2 bg-green-800 hover:bg-green-700 text-white rounded-lg text-sm" onClick={() => void confirmDescentClimb()}>
                  {pendingDescent.noDrop ? 'Climb down (free)' : `Climb down (${Math.round(pendingDescent.feet / 10) * pendingDescent.perStep} MP)`}
                </button>
              )}
              {!pendingDescent.noDrop && (
                <button className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white rounded-lg text-sm" onClick={() => void confirmDescentDrop()}>
                  Drop ({Math.floor(pendingDescent.feet / 10)}d6)
                </button>
              )}
              <button className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm" onClick={cancelDescent}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Structure action - a drop onto a wall/structure with more than one legal
          intent: Climb onto the top, or Pass through the (open) door at ground. */}
      {pendingStructureAction && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] max-w-[90vw] max-h-[calc(100vh-16px)] overflow-y-auto">
            <p className="text-white text-sm mb-1 text-center font-semibold">
              {pendingStructureAction.structureName ?? 'Structure'} - choose an action
            </p>
            <p className="text-gray-400 text-xs mb-4 text-center">
              {pendingStructureAction.unit.unitName} at ({pendingStructureAction.targetHex.q}, {pendingStructureAction.targetHex.r}).
            </p>
            <div className="flex flex-col gap-2">
              {pendingStructureAction.actions.includes('climb') && (
                pendingStructureAction.edge ? (
                  <>
                    <button className="px-4 py-2 bg-green-800 hover:bg-green-700 text-white rounded-lg text-sm" onClick={() => void confirmClimbOver('drop')}>
                      Climb over &amp; drop (fall damage)
                    </button>
                    <button className="px-4 py-2 bg-emerald-800 hover:bg-emerald-700 text-white rounded-lg text-sm" onClick={() => void confirmClimbOver('climb')}>
                      Climb over &amp; climb down
                    </button>
                  </>
                ) : (
                  <button className="px-4 py-2 bg-green-800 hover:bg-green-700 text-white rounded-lg text-sm" onClick={() => void confirmStructureAction('climb')}>
                    Climb onto the top
                  </button>
                )
              )}
              {pendingStructureAction.actions.includes('pass') && (
                <button className="px-4 py-2 bg-blue-800 hover:bg-blue-700 text-white rounded-lg text-sm" onClick={() => void confirmStructureAction('pass')}>
                  Pass through the door (ground)
                </button>
              )}
              <button className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm" onClick={() => setPendingStructureAction(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Climb-attack - a ground attacker vs a garrison on a higher structure top. */}
      {pendingClimbAttack && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] max-w-[90vw] max-h-[calc(100vh-16px)] overflow-y-auto">
            <p className="text-white text-sm mb-1 text-center font-semibold">Climb the wall to attack?</p>
            <p className="text-gray-400 text-xs mb-4 text-center">
              {pendingClimbAttack.garrison} holds the top. Scale the wall and melee, or attack from the ground.
            </p>
            <div className="flex flex-col gap-2">
              <button className="px-4 py-2 bg-green-800 hover:bg-green-700 text-white rounded-lg text-sm" onClick={() => { const p = pendingClimbAttack; setPendingClimbAttack(null); if (p) void performClimbAttack(p.attackerId, p.targetId); }}>
                Climb &amp; attack
              </button>
              <button className="px-4 py-2 bg-blue-800 hover:bg-blue-700 text-white rounded-lg text-sm" onClick={() => { const p = pendingClimbAttack; setPendingClimbAttack(null); if (p) void handleAttackRequest(p.attackerId, p.targetId); }}>
                Attack from the ground
              </button>
              <button className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm" onClick={() => setPendingClimbAttack(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {freePlacement && <FreePlacementModal request={freePlacement} />}
      {freePlacementAir && <FreePlacementAirModal request={freePlacementAir} />}

      {/* Flyer drop - a flyable unit chooses its destination elevation. On an
          occupied hex it also offers Swoop (swooping flyer) / Range attack. */}
      {pendingElevation && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-1 text-center">
              {pendingElevation.unit.unitName}{pendingElevation.occupant ? ` -> ${pendingElevation.occupant.unitName}` : ''} - elevation (ft)
            </p>
            {pendingElevation.occupant && (
              <p className="text-gray-400 text-xs mb-3 text-center">
                Hover above {pendingElevation.occupant.unitName}'s hex (min {pendingElevation.range.min} ft) or choose an action.
              </p>
            )}
            <input
              type="range"
              min={pendingElevation.range.min}
              max={pendingElevation.range.max}
              step={10}
              value={pendingElevation.range.defaultValue}
              onChange={e => setPendingElevation({ ...pendingElevation, range: { ...pendingElevation.range, defaultValue: Number(e.target.value) } })}
              className="w-full accent-amber-400"
            />
            <div className="flex justify-between text-[11px] text-gray-400 mt-1">
              <span>{pendingElevation.range.min} ft</span>
              <span className="text-yellow-300">{pendingElevation.range.defaultValue} ft</span>
              <span>{pendingElevation.range.max} ft</span>
            </div>
            {pendingElevation.canSwoop && (pendingElevation.unit.attacksUsed ?? 0) >= unitAttackCap() && (
              <p className="text-red-400 text-xs mt-2 text-center">
                Past the {unitAttackCap()}-attack cap ({pendingElevation.unit.attacksUsed}/{unitAttackCap()}).
              </p>
            )}
            <div className="flex flex-col gap-2 mt-4">
              <button
                className="bg-green-800 border-2 border-yellow-400 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700"
                onClick={() => confirmElevation(pendingElevation.range.defaultValue)}
              >
                Move
              </button>
              {pendingElevation.canSwoop && pendingElevation.occupant && (
                <button
                  className="bg-red-700 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm"
                  onClick={() => { const p = pendingElevation; setPendingElevation(null); if (!controlsLocked && p.occupant) void performSwoopDrop(p.unit.id, p.occupant.id); }}
                >
                  Swoop attack (move + free melee)
                </button>
              )}
              {pendingElevation.isHostile && pendingElevation.occupant && (() => {
                const p = pendingElevation;
                const occ = p.occupant!;
                const weapons = parseWeapons(p.unit.weaponString || '');
                const rangeBonus = rangeBonusAt(p.unit, groundZones);
                const rider = units.find(u => u.attachedToUnitId === occ.id && !u.isDeleted && u.attachedPosition === 'rider') ?? null;
                // Melee reach is same-elevation adjacency OR same-hex +/-10 ft; a
                // weapon that can't reach from the CURRENT hex greys the Attack button.
                const canReach = !!weapons[p.weaponIndex] && canWeaponAttack(weapons[p.weaponIndex], p.unit, occ, rangeBonus, structures, structureTemplates);
                return (
                  <>
                    <WeaponSelect
                      attacker={p.unit}
                      target={occ}
                      weapons={weapons}
                      value={p.weaponIndex}
                      rangeBonus={rangeBonus}
                      diceCount={p.damageDiceCount}
                      onDiceCountChange={n => setPendingElevation({ ...p, damageDiceCount: n })}
                      onChange={i => setPendingElevation({ ...p, weaponIndex: i, damageDiceCount: damageDiceCount(weapons[i]?.damageDice ?? '') })}
                    />
                    {rider && (
                      <MountTargetChoice
                        target={occ}
                        rider={rider}
                        value={p.mainTarget}
                        onChange={v => setPendingElevation({ ...p, mainTarget: v })}
                      />
                    )}
                    <button
                      disabled={!canReach}
                      title={canReach ? undefined : 'Weapon out of reach from this hex'}
                      className={`px-4 py-2 rounded-lg text-sm ${canReach ? 'bg-amber-700 hover:bg-amber-600 text-white' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
                      onClick={() => { if (!canReach) return; setPendingElevation(null); if (!controlsLocked) void handleAttackRequest(p.unit.id, occ.id, { weaponIndex: p.weaponIndex, ...(weapons[p.weaponIndex] ? { damageDice: withDamageDiceCount(weapons[p.weaponIndex].damageDice, p.damageDiceCount) } : {}), ...(rider ? { mainTarget: p.mainTarget } : {}) }); }}
                    >
                      Attack{weapons[p.weaponIndex] ? ` with ${weapons[p.weaponIndex].name}` : ''}
                    </button>
                  </>
                );
              })()}
              <button className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm" onClick={cancelElevation}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* End Step with unused helmless drift movement: DM forfeits or cancels. */}
      {pendingDriftForfeit && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(360px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-2 text-center">Unused helmless drift movement</p>
            <ul className="text-gray-300 text-xs mb-3 list-disc pl-5 space-y-0.5">
              {pendingDriftForfeit.blockers.map(b => <li key={b.id}>{b.label}</li>)}
            </ul>
            <p className="text-gray-400 text-xs mb-3 text-center">
              Forfeiting loses the remaining drift this step. You can also cancel and move them, hide them, or use Stop drift (speed 0).
            </p>
            <div className="flex justify-end gap-2">
              <button
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm"
                onClick={() => setPendingDriftForfeit(null)}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 bg-amber-700 hover:bg-amber-600 text-white rounded text-sm"
                onClick={() => {
                  setPendingDriftForfeit(null);
                  void performEndTurn({ forfeitDrift: true });
                }}
              >
                Forfeit drift and end step
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ship move - atmosphere altitude choice (free, 10 ft per hex moved). */}
      {pendingShipElevation && (() => {
        const p = pendingShipElevation;
        const ship = shipRuntime.find(s => s.id === p.shipId);
        if (!ship) return null;
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
            <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
              <p className="text-white text-sm mb-1 text-center">
                {ship.name} - altitude (ft) - {p.currentElevation} {'->'} {p.elevation}
              </p>
              <input
                type="range"
                min={p.min}
                max={p.max}
                step={10}
                value={p.elevation}
                onChange={e => setPendingShipElevation({ ...p, elevation: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
              <div className="flex justify-between text-[11px] text-gray-400 mt-1">
                <span>{p.min} ft</span>
                <span className="text-yellow-300">{p.elevation} ft</span>
                <span>{p.max} ft</span>
              </div>
              <div className="flex gap-2 mt-4">
                <button
                  className="flex-1 bg-green-800 border-2 border-yellow-400 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700"
                  onClick={() => {
                    setPendingShipElevation(null);
                    void handleShipMove(p.shipId, p.targetHex, p.elevation);
                  }}
                >
                  Move
                </button>
                <button
                  className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm"
                  onClick={() => setPendingShipElevation(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fall - a non-flying hero detaching from an airborne host drops } */}
      {pendingHeroFall && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(320px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-1 text-center">
              {pendingHeroFall.hero.unitName} can't fly - dismounting from {pendingHeroFall.elevation} ft.
            </p>
            <p className="text-gray-400 text-xs mb-3 text-center">
              Falls {Math.max(0, Math.floor(pendingHeroFall.elevation / 10))}d6 falling damage to the hex below.
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded" onClick={cancelHeroFall}>Cancel</button>
              <button className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white rounded" onClick={() => void confirmHeroFall()}>Fall</button>
            </div>
          </div>
        </div>
      )}

      {/* Leave hero behind - a non-flying attached hero too large to carry */}
      {pendingLeaveHero && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-6 min-w-[min(300px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-3 text-center">
              {pendingLeaveHero.hero.unitName} can't fly and is too large for {pendingLeaveHero.unit.unitName} to carry. Leave it behind?
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded" onClick={cancelLeaveHero}>Cancel</button>
              <button className="px-4 py-2 bg-amber-700 hover:bg-amber-600 text-white rounded" onClick={() => void confirmLeaveHero()}>Leave behind</button>
            </div>
          </div>
        </div>
      )}

      {/* DM -> player mode team picker (blocking until a team is chosen or cancelled) */}
      {showGmTeamPick && participantsSync.myParticipant && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/60">
          <div className="bg-gray-900 border border-amber-700 rounded-xl shadow-2xl p-6 min-w-[min(340px,calc(100vw-16px))] max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]">
            <p className="text-white text-sm mb-1 text-center font-semibold">Choose your team to play as a player</p>
            <p className="text-gray-400 text-xs mb-4 text-center">
              As a player you'll control the alliance your team belongs to (Super Player
              privileges). You can change team later from the Players tab in DM mode.
            </p>
            <div className="flex flex-wrap gap-2 justify-center mb-3">
              {(TEAMS as Team[]).map(team => (
                <TeamChip
                  key={team}
                  team={team}
                  selected={myTeam === team}
                  onClick={async (t) => {
                    const mp = participantsSync.myParticipant;
                    if (mp) await participantsSync.setParticipantTeam(mp.id, t);
                    setShowGmTeamPick(false);
                    setGmAsPlayer(true);
                  }}
                />
              ))}
            </div>
            <div className="text-[11px] text-gray-500 text-center mb-4">
              {TEAMS.map(team => `${team} -> ${allianceOf(team, alliances)}`).join(' - ')}
            </div>
            <div className="flex justify-center">
              <button
                onClick={() => setShowGmTeamPick(false)}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm"
              >
                Cancel - stay DM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Magic cast targeting window (realtime-synced) */}
      {magicCast.cast && (
        <MagicCastModal
          cast={magicCast.cast}
          playerId={playerId}
          isGM={effectiveIsGM}
          viewerTeam={myTeam}
          sizeCategories={sizeCategories}
          formationsMap={formationsMap}
          onCancel={magicCast.cancelCast}
          onPlaceMarker={magicCast.placeMarker}
          onClearMarkers={magicCast.clearMarkers}
          onSetDeckLayout={magicCast.setDeckLayout}
          onRotate={magicCast.rotateArea}
          onOverrideMarkerCount={magicCast.overrideMarkerCount}
          onSetSave={magicCast.setSave}
          onRequestResolve={requestResolveCast}
        />
      )}

      {/* Double-click unit editor */}
      {editUnit && (
        <UnitEditorModal
          unit={editUnit}
          formationsMap={formationsMap}
          units={units}
          alliances={alliances}
          onClose={() => setEditUnit(null)}
          onSave={handleEditorSave}
          onEditEffect={e => setEffectEdit({ target: 'unit', unit: editUnit, key: e.key, form: formFromUnitEffect(e) })}
          onRemoveEffect={key => void removeEffect(editUnit, key)}
        />
      )}

      {dryDockShip && dryDockCampaign && (
        <DryDockWindow
          ship={dryDockShip}
          campaign={dryDockCampaign}
          versions={campaignFamilyOf(dryDockCampaign, campaignStore.ships)}
          participants={participantsSync.participants.map(p => ({
            userId: p.userId,
            name: participantLabel(p.userId),
          }))}
          currentUserId={currentUser?.id ?? null}
          isGM={effectiveIsGM}
          onEndSession={() => void handleCloseDryDock(dryDockShip.id, dryDockCampaign.id)}
          initial={dryDockInitial}
          initialSize={dryDockInitialSize}
          onAcquire={async () => { await campaignStore.acquireEditor(dryDockCampaign.id); }}
          onHeartbeat={async () => { await campaignStore.heartbeatEditor(dryDockCampaign.id); }}
          onRequestEditor={() => campaignStore.requestEditor(dryDockCampaign.id)}
          onCancelRequest={() => campaignStore.cancelEditorRequest(dryDockCampaign.id)}
          onPassEditor={toUserId => campaignStore.passEditor(dryDockCampaign.id, toUserId)}
          onSaveDraft={template => campaignStore.saveDraft(dryDockCampaign.id, template)}
          onFetchDraft={() => campaignStore.fetchDraft(dryDockCampaign.id)}
          onClearDraft={() => campaignStore.clearDraft(dryDockCampaign.id)}
          onSave={async args => {
            const afterStats = args.snapshot.stats;
            const shipHpMax = Math.max(1, Math.round(afterStats.shipHp));
            const crewIds = shipCrewIds(args.snapshot.template);
            const stationCardKeys = new Set(
              shipStationCards(args.snapshot.build).map(card => card.key),
            );
            const crewState = pruneShipCrewState(dryDockShip.crewState, crewIds);
            const stations = pruneShipStations(dryDockShip.stations, crewIds, stationCardKeys);
            // The dock restores every destroyed box (billed at 500 gp each).
            const nextBoxState: Record<string, unknown> = {};
            // A plain Save keeps the family name; renaming is an explicit
            // manager/version action.
            const displayName = campaignBaseName(dryDockCampaign);
            const subSteps: SubStep[] = [{
              type: 'SHIP',
              unitId: dryDockShip.id,
              description: `${displayName} refitted in dry dock`,
              changes: [
                { field: 'name', from: dryDockShip.name, to: displayName },
                { field: 'snapshot', from: dryDockShip.snapshot, to: args.snapshot },
                { field: 'shipHpMax', from: dryDockShip.shipHpMax, to: shipHpMax },
                { field: 'shipHp', from: dryDockShip.shipHp, to: shipHpMax },
                { field: 'minHpAttained', from: dryDockShip.minHpAttained, to: shipHpMax },
                { field: 'boxState', from: dryDockShip.boxState ?? {}, to: nextBoxState },
                { field: 'crewState', from: dryDockShip.crewState ?? {}, to: crewState },
                { field: 'stations', from: dryDockShip.stations ?? {}, to: stations },
                { field: 'cardState', from: dryDockShip.cardState ?? {}, to: clearCardJams(dryDockShip.cardState) },
                { field: 'loadedCargo', from: dryDockShip.loadedCargo ?? 0, to: cargoManifestMass(args.cargo) },
                { field: 'imageUrl', from: dryDockShip.imageUrl, to: args.snapshot.template.imageUrl },
                { field: 'keelLength', from: dryDockShip.keelLength, to: args.snapshot.template.keelLength },
                { field: 'imageOffsetY', from: dryDockShip.imageOffsetY, to: args.snapshot.template.imageOffsetY },
              ],
            }];
            for (const hero of units.filter(unit => !unit.isDeleted && unit.attachedToShipId === dryDockShip.id)) {
              if (hero.shipStationKey && !stationCardKeys.has(hero.shipStationKey)) {
                subSteps.push({
                  type: 'EDIT_UNIT',
                  unitId: hero.id,
                  description: `${hero.unitName} left a removed station`,
                  changes: [{ field: 'shipStationKey', from: hero.shipStationKey, to: null }],
                });
              }
            }
            await execute('SHIP', subSteps, `${displayName} refitted in dry dock`);
            addMessage(`${displayName} saved in dry dock.`);
            return true;
          }}
          onSaveAsNewVersion={async args => {
            const afterStats = args.snapshot.stats;
            const shipHpMax = Math.max(1, Math.round(afterStats.shipHp));
            const crewIds = shipCrewIds(args.snapshot.template);
            const stationCardKeys = new Set(
              shipStationCards(args.snapshot.build).map(card => card.key),
            );
            const crewState = pruneShipCrewState(dryDockShip.crewState, crewIds);
            const stations = pruneShipStations(dryDockShip.stations, crewIds, stationCardKeys);
            // The dock restores every destroyed box (billed at 500 gp each).
            const nextBoxState: Record<string, unknown> = {};
            const created = await campaignStore.fork({
              shipId: dryDockShip.id,
              name: args.name,
              resetNumeral: args.resetNumeral,
              snapshot: args.snapshot,
              shipHp: shipHpMax,
              shipHpMax,
              minHpAttained: shipHpMax,
              boxState: nextBoxState,
              crewState,
              cargo: args.cargo,
            });
            if (!created) {
              addError(campaignStore.error || 'Could not create the new campaign version.');
              return false;
            }
            // Deck data that the fork does not carry.
            await supabase
              .from('ship_spelljammer')
              .update({
                stations,
                card_state: clearCardJams(dryDockShip.cardState),
                loaded_cargo: cargoManifestMass(args.cargo),
                image_url: args.snapshot.template.imageUrl,
                keel_length: args.snapshot.template.keelLength,
                image_offset_y: args.snapshot.template.imageOffsetY,
              })
              .eq('id', dryDockShip.id);
            const removedHeroSteps: SubStep[] = [];
            for (const hero of units.filter(unit => !unit.isDeleted && unit.attachedToShipId === dryDockShip.id)) {
              if (hero.shipStationKey && !stationCardKeys.has(hero.shipStationKey)) {
                removedHeroSteps.push({
                  type: 'EDIT_UNIT',
                  unitId: hero.id,
                  description: `${hero.unitName} left a removed station`,
                  changes: [{ field: 'shipStationKey', from: hero.shipStationKey, to: null }],
                });
              }
            }
            if (removedHeroSteps.length > 0) {
              await execute('EDIT_UNIT', removedHeroSteps, 'Stations cleared after refit');
            }
            await refreshShips();
            const numeral = args.resetNumeral
              ? 1
              : campaignNextNumeral(dryDockCampaign, campaignStore.ships);
            addMessage(`${campaignBaseName({ name: args.name, numeral })} is now the active campaign version.`);
            return true;
          }}
        />
      )}
      {pendingShipDrop && (() => {
        const pending = pendingShipDrop;
        const weapons = parseWeapons(pending.unit.weaponString || '');
        const chosen = weapons[pending.selectedWeaponIndex];
        const cls = chosen ? classifyUnitShipAttack(pending.unit, chosen) : null;
        const usable = new Set(pending.weaponIndices);
        const deckRanged = !!chosen && (isRangedCapableWeapon(chosen)
          || ((chosen.magicDimension ?? 0) > 0 && !chosen.warMachine));
        return (
          <div className="fixed inset-0 z-[270] grid place-items-center bg-black/60 p-4" onMouseDown={() => setPendingShipDrop(null)}>
            <div className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl" onMouseDown={e => e.stopPropagation()}>
              <div className="mb-1 text-sm font-semibold text-amber-200">
                {pending.unit.unitName} {'->'} {shipDisplayName(pending.ship)}
              </div>
              <p className="mb-2 text-[11px] text-gray-400">
                {pending.canBoard
                  ? 'Board the ship or choose a weapon and target.'
                  : 'Choose the weapon and target.'}
              </p>
              {cls === 'personal' && (
                <p className="mb-2 text-[11px] text-amber-300">
                  Personal weapons deal no ship damage unless the unit is Huge or larger.
                </p>
              )}
              {usable.size > 0 && (
                <div className="mb-2">
                  <WeaponSelect
                    attacker={pending.unit}
                    weapons={weapons}
                    value={pending.selectedWeaponIndex}
                    rangeBonus={0}
                    diceCount={pending.damageDiceCount}
                    onDiceCountChange={n => setPendingShipDrop(prev => prev ? { ...prev, damageDiceCount: n } : prev)}
                    onChange={index => setPendingShipDrop(prev => prev
                      ? {
                          ...prev,
                          selectedWeaponIndex: index,
                          damageDiceCount: damageDiceCount(weapons[index]?.damageDice ?? ''),
                        }
                      : prev)}
                    isUsable={(_weapon, index) => usable.has(index)}
                  />
                </div>
              )}
              {pending.exposedHeroes.length > 0 && (
                <div className="mb-3 rounded border border-sky-800/70 bg-sky-950/30 p-2">
                  <div className="mb-1 text-[11px] font-semibold text-sky-200">
                    Exposed deck heroes (ranged only, +2 deck cover)
                  </div>
                  {!deckRanged && (
                    <p className="mb-1 text-[11px] text-amber-300">
                      The selected weapon cannot attack a deck hero - choose a ranged or magic weapon.
                    </p>
                  )}
                  <div className="flex flex-col gap-1">
                    {pending.exposedHeroes.map(hero => (
                      <button
                        key={hero.id}
                        type="button"
                        disabled={!deckRanged}
                        onClick={() => handleDeckHeroAttack(hero.id)}
                        className="rounded border border-sky-700 px-2 py-1 text-left text-xs text-sky-100 hover:bg-sky-900/40 disabled:cursor-not-allowed disabled:border-gray-700 disabled:text-gray-500 disabled:hover:bg-transparent"
                      >
                        Attack {hero.unitName}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPendingShipDrop(null)} className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700">Cancel</button>
                {pending.canBoard && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingShipDrop(null);
                      void handleBoardHero(pending.unit, pending.ship.id, pending.cost, pending.maxMP, pending.isFree);
                    }}
                    className="rounded border border-sky-600 px-2 py-1 text-xs text-sky-200 hover:bg-sky-900/40"
                  >
                    Board
                  </button>
                )}
                {chosen && usable.has(pending.selectedWeaponIndex) && (
                  <button type="button" onClick={() => void resolvePendingShipAttack()} className="rounded border border-amber-600 px-2 py-1 text-xs text-amber-200 hover:bg-amber-700/30">Attack with {chosen.name}</button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {pendingShipWeaponDeck && (() => {
        const p = pendingShipWeaponDeck;
        const target = shipRuntime.find(s => !!s.hex && s.hex.q === p.targetHex.q && s.hex.r === p.targetHex.r && !s.isDeleted);
        return (
          <div className="fixed inset-0 z-[270] grid place-items-center bg-black/60 p-4" onMouseDown={() => setPendingShipWeaponDeck(null)}>
            <div className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl" onMouseDown={e => e.stopPropagation()}>
              <div className="mb-1 text-sm font-semibold text-amber-200">
                Fire at {target ? shipDisplayName(target) : 'target'} - choose target
              </div>
              <p className="mb-2 text-[11px] text-gray-400">
                Exposed deck heroes can be hit directly (war-machine AC, +2 deck cover). Grapple weapons cannot target people.
              </p>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPendingShipWeaponDeck(null);
                    void resolveShipShot(p.shipId, p.cardKey, p.targetHex, p.approvedNegative, p.payer, { kind: 'ship' });
                  }}
                  className="rounded border border-amber-700 px-2 py-1 text-left text-xs text-amber-100 hover:bg-amber-900/40"
                >
                  Attack ship
                </button>
                {p.exposedHeroes.map(hero => (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => {
                      setPendingShipWeaponDeck(null);
                      void resolveShipShot(p.shipId, p.cardKey, p.targetHex, p.approvedNegative, p.payer, { kind: 'hero', heroId: hero.id });
                    }}
                    className="rounded border border-sky-700 px-2 py-1 text-left text-xs text-sky-100 hover:bg-sky-900/40"
                  >
                    Attack {hero.unitName}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex justify-end">
                <button type="button" onClick={() => setPendingShipWeaponDeck(null)} className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700">Cancel</button>
              </div>
            </div>
          </div>
        );
      })()}

      {pendingShipObjectTarget && (() => {
        const p = pendingShipObjectTarget;
        return (
          <div className="fixed inset-0 z-[270] grid place-items-center bg-black/60 p-4" onMouseDown={() => setPendingShipObjectTarget(null)}>
            <div className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl" onMouseDown={e => e.stopPropagation()}>
              <div className="mb-1 text-sm font-semibold text-amber-200">
                Fire at floating object - choose target
              </div>
              <p className="mb-2 text-[11px] text-gray-400">
                Space objects use AC 15 / HP 10; area magic auto-hits.
              </p>
              <div className="flex flex-col gap-1">
                {p.hasShip && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingShipObjectTarget(null);
                      void resolveShipShot(p.shipId, p.cardKey, p.targetHex, p.approvedNegative, p.payer, { kind: 'ship' });
                    }}
                    className="rounded border border-amber-700 px-2 py-1 text-left text-xs text-amber-100 hover:bg-amber-900/40"
                  >
                    Attack ship in this hex
                  </button>
                )}
                {p.objects.map(object => (
                  <button
                    key={object.key}
                    type="button"
                    onClick={() => {
                      setPendingShipObjectTarget(null);
                      void resolveShipShot(p.shipId, p.cardKey, p.targetHex, p.approvedNegative, p.payer, { kind: 'ship' }, object.key);
                    }}
                    className={`rounded border px-2 py-1 text-left text-xs ${object.mine ? 'border-red-700 text-red-100 hover:bg-red-900/40' : 'border-amber-700 text-amber-100 hover:bg-amber-900/40'}`}
                  >
                    {object.mine ? 'Space mine' : 'Floating cargo'} - {object.hp ?? object.maxHp ?? 10}/{object.maxHp ?? 10} HP{object.mine && object.armed ? ' (armed)' : ''}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex justify-end">
                <button type="button" onClick={() => setPendingShipObjectTarget(null)} className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700">Cancel</button>
              </div>
            </div>
          </div>
        );
      })()}

      {shipWindow && (
        <ShipWindow
          ship={shipWindow}
          runtimeStats={effectiveShipStats(shipWindow, units)}
          manning={shipSailRudderManning(shipWindow, units)}
          readOnly={shipWindowReadOnly}
          shipMode={shipMode}
          shipStep={shipStep}
          turnNumber={turnNumber}
          grounded={shipMode === 'atmosphere' && shipIsGrounded(shipWindow.elevation, structureSurfaceAt(shipWindow.hex!, structures ?? {}, structureTemplates))}
          weaponActionsAllowed={shipWeaponActionsAllowed}
          shipLayoutRotates={shipLayoutRotates}
          onHoverWeaponCard={cardKey => setShipHoverWeapon(cardKey ? { shipId: shipWindow.id, cardKey } : null)}
          locked={shipWindowLocked}
          lockRows={shipWindowLockRows}
          canDisengage={shipWindowCanDisengage}
          disengageTitle={shipWindowDisengageTitle}
          onDisengage={() => void handleShipDisengage(shipWindow.id)}
          onReleaseLock={(partnerShipId, kind) => void handleReleaseLock(shipWindow.id, partnerShipId, kind)}
          canEditSpeed={shipCanEditSpeed}
          onOpenSpeedPanel={() => openSpeedPanel(shipWindow.id)}
          onClose={() => { setShipHoverWeapon(null); setShipWindowId(null); }}
          viewerTeam={myTeam}
          isGM={effectiveIsGM}
            boardedHeroes={units
            .filter(u => !u.isDeleted && u.attachedToShipId === shipWindow.id)
            .map(u => {
              const stationKey = u.shipStationKey ?? null;
              const pos = stationKey ? shipWindow.stations?.[stationKey]?.heroPositions?.[u.id] : undefined;
              return {
                id: u.id,
                name: u.unitName,
                shipStationKey: stationKey,
                team: u.team,
                unit: u,
                xPct: pos?.xPct,
                yPct: pos?.yPct,
              };
            })}
          onFireWeapon={(cardKey, payer, approvedNegative) => handleFireWeapon(shipWindow.id, cardKey, payer, approvedNegative)}
          onLoadWeapon={(cardKey, payer, approvedNegative) => void handlePayerLoad(shipWindow.id, cardKey, payer, approvedNegative)}
          canManageCrew={shipWindowCanManageCrew}
          canRedirectCrew={shipWindowCanRedirectCrew}
          canAwardCommandBonus={shipCanAwardCommandBonus}
          commandBonusValue={shipCommandBonusValue}
          onAwardCommandBonus={(cardKey, approvedNegative) => void handleAwardCommandBonus(shipWindow.id, cardKey, approvedNegative)}
          onSetCrewTeam={team => void handleSetCrewTeam(shipWindow.id, team)}
          teamAlliances={alliances}
          onMoveHeroToken={(heroId, toCardKey, xPct, yPct) => void handleMoveHeroToken(heroId, toCardKey, xPct, yPct)}
          onHeroDropToMap={(heroId, x, y) => handleHeroDropToMap(heroId, x, y)}
          onHeroContextMenu={effectiveIsGM
            ? (heroId, x, y) => setShipHeroTeamMenu({ heroId, x, y })
            : undefined}
          onSailSpeed={(cardKey, delta, approvedNegative) => void handleSailSpeed(shipWindow.id, cardKey, delta, approvedNegative)}
          onRudderTrim={(cardKey, approvedNegative) => void handleRudderTrim(shipWindow.id, cardKey, approvedNegative)}
          onSpelljam={(cardKey, extraHexes) => void handleSpelljam(shipWindow.id, cardKey, extraHexes)}
          onRepair={(cardKey, targetKey, approvedNegative) => void handleRepair(shipWindow.id, cardKey, targetKey, approvedNegative)}
          onStopDrift={(shipId) => void handleStopDrift(shipId)}
          onEditCard={(cardKey, edit) => void handleEditShipCard(shipWindow.id, cardKey, edit)}
          canEditRoster={effectiveIsGM}
          onAdjustCrew={args => void applyCrewAdjust(shipWindow.id, args)}
        onReviveCrew={(ids, hp) => void handleReviveCrew(shipWindow.id, ids, hp)}
        onDiscardCrew={ids => void handleDiscardCrew(shipWindow.id, ids)}
        onAutoAssignCrew={keys => void handleAutoAssignCrew(shipWindow.id, keys)}
        onClearCrew={() => void handleClearCrew(shipWindow.id)}
        onUpdateManifest={items => void handleUpdateManifest(shipWindow.id, items)}
        onJettisonCargo={index => void handleJettisonCargo(shipWindow.id, index)}
        onFillStation={cardKey => void handleFillStation(shipWindow.id, cardKey)}
        onEmptyStation={cardKey => void handleEmptyStation(shipWindow.id, cardKey)}
        revealAllCards={!!shipWindowAccess?.revealAllCards}
        visibleCardKeys={shipWindowAccess?.visibleCardKeys ?? []}
        manageableCardKeys={shipWindowAccess?.manageableCardKeys ?? []}
        />
      )}

      {shipHeroTeamMenu && (() => {
        const hero = units.find(u => u.id === shipHeroTeamMenu.heroId && !u.isDeleted);
        if (!hero) return null;
        return (
          <TeamContextMenu
            x={shipHeroTeamMenu.x}
            y={shipHeroTeamMenu.y}
            title={`Assign ${hero.unitName} team:`}
            onAssign={team => { void assignTeam(hero, team); }}
            onClose={() => setShipHeroTeamMenu(null)}
          />
        );
      })()}

      {speedPanelShip && (
        <SpeedDeclarationPanel
          ship={speedPanelShip}
          stats={effectiveShipStats(speedPanelShip, units)}
          spentThisTurn={speedPanelSpent}
          minDeclaredSpeed={speedPanelSpent}
          firstDeclaration={shipIsFirstDeclaration(speedPanelShip)}
          assignedThisRound={speedPanelShip.declaredRound === turnNumber}
          z={130}
          onClose={() => {
            // Closing without a choice declares the previous speed only when
            // this round has no declaration yet and a previous speed exists.
            // A first-ever declaration must be explicit.
            const first = shipIsFirstDeclaration(speedPanelShip);
            if (speedPanelShip.declaredRound !== turnNumber && !(declarationPhase && first)) {
              void handleDeclareShipSpeed(speedPanelShip.id, {
                declaredSpeed: speedPanelShip.lastSpeed ?? 5,
                accelDelta: 0,
                extraHexes: 0,
              });
            }
            closeSpeedPanel();
          }}
          onDeclare={args => {
            void handleDeclareShipSpeed(speedPanelShip.id, args).then(ok => {
              if (ok) closeSpeedPanel();
            });
          }}
        />
      )}

      {declarationOpen && declarationRows.length > 0 && (
        <ShipDeclarationWindow
          rows={declarationRows}
          turnNumber={turnNumber}
          isGM={effectiveIsGM}
          onOpenShip={openSpeedPanel}
          onClose={closeDeclarations}
        />
      )}

      {/* Effects drop: editable pre-apply form (single hex, no radius) */}
      {effectDrop && (
        <EffectFormModal
          title={effectDrop.unit
            ? `Apply "${effectDrop.form.name}" to ${effectDrop.unit.unitName}`
            : `Place "${effectDrop.form.name}" at (${effectDrop.hex.q}, ${effectDrop.hex.r})`}
          value={effectDrop.form}
          onChange={form => setEffectDrop({ ...effectDrop, form })}
          teamOptions={teamOptions}
          confirmLabel={effectDrop.unit ? 'Apply' : 'Place'}
          onConfirm={() => void confirmEffectDrop()}
          onCancel={() => setEffectDrop(null)}
        />
      )}

      {/* Placed-effect edit (ground zone or a unit's own effect) */}
      {effectEdit && (
        <EffectFormModal
          title={effectEdit.target === 'zone' ? 'Edit effect' : `Edit ${effectEdit.unit.unitName}'s effect`}
          value={effectEdit.form}
          onChange={form => setEffectEdit({ ...effectEdit, form })}
          teamOptions={teamOptions}
          allowMultipleModifiers={false}
          confirmLabel="Save"
          onConfirm={() => void confirmEffectEdit()}
          onCancel={() => setEffectEdit(null)}
        />
      )}

      {/* Clone armed: click a hex to place a copy */}
      {cloneZone && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[200] bg-amber-900/90 border border-amber-500 text-amber-100 text-xs px-3 py-1.5 rounded shadow-lg">
          Click a hex to clone <b>{cloneZone.name}</b> - Esc / right-click to cancel
        </div>
      )}

      {/* Entry-zone troop-count prompt */}
      {entryPrompt && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/50">
          <div className="bg-gray-900 border border-red-700 rounded-xl p-5 w-[380px] max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto">
            <p className="text-white font-semibold mb-1">
              {entryPrompt.actor.unitName} enters {entryPrompt.zone.name}
            </p>
            <p className="text-xs text-gray-400 mb-3">
              How many troops are caught? The ones behind stop at the boundary (0 = none).
              Each takes {entryPrompt.zone.dice ?? ''}{entryPrompt.zone.healing ? ' healing' : ' damage'} (capped at troop HP).
            </p>
            <input
              autoFocus
              type="number"
              min={0}
              max={entryPrompt.actor.currentTroopCount}
              value={entryCount}
              onChange={e => setEntryCount(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              onKeyDown={e => { if (e.key === 'Enter') resolveEntryPrompt(entryCount); }}
              className="w-24 bg-gray-800 text-white text-sm rounded px-2 py-1 border border-gray-700 mb-4"
            />
            <div className="flex justify-end gap-2">
              <button className="px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 text-white text-sm" onClick={() => resolveEntryPrompt(0)}>
                None
              </button>
              <button className="px-3 py-1.5 rounded bg-red-800 hover:bg-red-700 text-white text-sm" onClick={() => resolveEntryPrompt(entryCount)}>
                Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* "Effects at hex" menu: quick reorder + drop (stays open); full edit is Shift + double-click */}
      {zoneMenu && (() => {
        const zones = groundZones
          .filter(z => z.q === zoneMenu.hex.q && z.r === zoneMenu.hex.r)
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
        if (zones.length === 0) return null;
        const areaCaster = selectedUnit && canControlUnit(selectedUnit) ? selectedUnit : null;
        const areaWeapon = areaCaster
          ? parseWeapons(areaCaster.weaponString || '').find(w =>
            (w.magicDimension ?? 0) > 0 && !w.warMachine && !w.isHealing
            && hexDistance(areaCaster.hex, zoneMenu.hex) <= (w.maxRange ?? w.range ?? 1))
          : undefined;
        return (
          <>
            <div className="fixed inset-0 z-[240]" onMouseDown={() => setZoneMenu(null)} />
            <Floating
              x={zoneMenu.x}
              y={zoneMenu.y}
              offset={4}
              z={241}
              interactive
              className="bg-gray-900 border border-gray-700 rounded shadow-xl py-1 w-64 max-h-[calc(100vh-16px)] overflow-y-auto text-sm text-white"
            >
              <div className="px-3 py-1 text-[11px] text-gray-400 flex items-center justify-between">
                <span>Effects at ({zoneMenu.hex.q}, {zoneMenu.hex.r})</span>
              </div>
              {zones.map(z => (
                <div key={z.key} className="px-2 py-1 border-t border-gray-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: z.color }} />
                    <span className="flex-1 text-yellow-200">
                      {z.kind === 'cargo_debris'
                        ? (z.mine ? (z.armed ? 'Armed space mine' : 'Space mine') : 'Floating cargo')
                        : z.name}
                    </span>
                    {areaCaster && areaWeapon && z.kind === 'cargo_debris' && (z.hp ?? 10) > 0 && (
                      <button
                        className="px-1.5 py-0.5 text-[11px] rounded bg-sky-900/60 hover:bg-sky-800"
                        title={`${areaWeapon.name} auto-hits floating objects`}
                        onClick={() => {
                          setZoneMenu(null);
                          void handleAreaObjectAttack(areaCaster, z, areaWeapon);
                        }}
                      >
                        Cast
                      </button>
                    )}
                    {canManageZone(z) && (
                      <button
                        className="px-1.5 py-0.5 text-[11px] rounded bg-red-900/60 hover:bg-red-800"
                        onClick={() => void dropZone(z.key)}
                      >
                        Drop Effect
                      </button>
                    )}
                  </div>
                  <div className="pl-4 text-[10px] text-gray-400">
                    {z.kind === 'cargo_debris'
                      ? `${z.mine ? 'mine' : 'cargo'} - AC ${z.ac ?? 15}, ${z.hp ?? 10}/${z.maxHp ?? 10} HP${z.cargo?.length ? ` - ${z.salvageFraction === 1 ? '100%' : '50%'} of ${cargoDamageSummary(z.cargo)}` : ' - empty'}`
                      : `${z.dice ?? ''}${z.healing ? ' heal' : ''}`}
                  </div>
                </div>
              ))}
            </Floating>
          </>
        );
      })()}

      {/* Persistent hex-effects editor (Shift + double-click): Edit / Clone / Remove + Remove all */}
      {hexEffectsModal && (() => {
        const zones = groundZones
          .filter(z => z.q === hexEffectsModal.q && z.r === hexEffectsModal.r)
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
        if (zones.length === 0) return null;
        return (
          <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/50" onMouseDown={() => setHexEffectsModal(null)}>
            <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl p-5 w-[420px] text-white space-y-2 max-h-[calc(100vh-16px)] overflow-y-auto max-w-[calc(100vw-16px)]" onMouseDown={e => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <p className="font-semibold text-yellow-300">Effects at ({hexEffectsModal.q}, {hexEffectsModal.r})</p>
                <button className="text-gray-400 hover:text-white" onClick={() => setHexEffectsModal(null)}>X</button>
              </div>
              {zones.map(z => (
                <div key={z.key} className="flex items-center gap-2 bg-gray-800 rounded px-2 py-1.5">
                  <span className="inline-block w-3 h-3 rounded-full flex-none" style={{ background: z.color }} />
                  <span className="flex-1 min-w-0 truncate">{z.kind === 'cargo_debris' ? 'Floating cargo' : z.name}</span>
                  <span className="text-[11px] text-gray-400 flex-none">
                    {z.kind === 'cargo_debris'
                      ? (z.cargo?.length ? `50% of ${cargoDamageSummary(z.cargo)}` : 'empty')
                      : `${z.dice ?? ''}${z.healing ? ' heal' : ''}`}
                  </span>
                  <span className="flex items-center gap-1 flex-none">
                    {canManageZone(z) && (
                      z.kind === 'cargo_debris' ? (
                        <button className="px-1.5 py-0.5 text-[11px] rounded bg-red-900/60 hover:bg-red-800" onClick={() => void dropZone(z.key)}>Remove</button>
                      ) : (
                        <>
                          <button className="px-1.5 py-0.5 text-[11px] rounded bg-gray-700 hover:bg-gray-600" onClick={() => setEffectEdit({ target: 'zone', key: z.key, form: formFromZone(z) })}>Edit</button>
                          <button className="px-1.5 py-0.5 text-[11px] rounded bg-gray-700 hover:bg-gray-600" onClick={() => setCloneZone(z)}>Clone</button>
                          <button className="px-1.5 py-0.5 text-[11px] rounded bg-red-900/60 hover:bg-red-800" onClick={() => void dropZone(z.key)}>Remove</button>
                        </>
                      )
                    )}
                  </span>
                </div>
              ))}
              {effectiveIsGM && (
                <button
                  className="w-full px-3 py-1.5 rounded text-sm bg-red-900/70 hover:bg-red-800 text-red-200"
                  onClick={() => void dropAllZonesAt(hexEffectsModal)}
                >
                  Remove all effects on this hex
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Scenario Statistics (DM in live play; anyone in replay) */}
      {(showStats || sharedStats) && (
        <ScenarioStatsModal
          rows={statsRows ?? commandRows}
          units={units}
          ships={shipRuntime}
          alliances={alliances}
          stats={sharedStats ?? undefined}
          onClose={() => {
            setShowStats(false);
            clearSharedStats();
          }}
          onShare={stats => {
            shareStats(stats);
            setShowStats(false);
          }}
        />
      )}

      {/* Other Action over-budget confirm */}
      {otherActionHero && (
        <div className="absolute inset-0 z-[260] flex items-center justify-center bg-black/40" onMouseDown={() => setOtherActionHero(null)}>
          <div className="bg-gray-900 border border-amber-700 rounded-xl p-5 max-w-sm" onMouseDown={e => e.stopPropagation()}>
            <p className="text-white font-semibold mb-2">Other Action - no actions left</p>
            <p className="text-sm text-gray-300 mb-4">
              {otherActionHero.unitName} has no actions left. Spend the action anyway (goes over budget)?
            </p>
            <div className="flex justify-end gap-2">
              <button className="px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 text-white text-sm" onClick={() => setOtherActionHero(null)}>
                Cancel
              </button>
              <button className="px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-600 text-white text-sm" onClick={() => void confirmOtherAction()}>
                Spend anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kicked - boot to Lobby */}
      {kicked && (
        <div className="absolute inset-0 z-[400] flex flex-col items-center justify-center bg-black/80">
          <div className="text-white text-xl font-semibold mb-2">You were removed from this scenario</div>
          <div className="text-gray-400 text-sm mb-4">Returning to the Lobby...</div>
          <button
            onClick={goToLobby}
            className="px-4 py-2 rounded bg-gray-700 hover:bg-gray-600 text-white text-sm"
          >
            Back to Lobby
          </button>
        </div>
      )}

      {/* Debug Panel */}
      <div className="absolute bottom-4 right-4 bg-black/60 text-white px-4 py-2 rounded-lg text-sm font-mono space-y-1 pointer-events-none">
        <div>Hover: {hoveredHex ? `${hoveredHex.q}, ${hoveredHex.r}` : '-'}</div>
        <div>Selected: {selectedHex ? `${selectedHex.q}, ${selectedHex.r}` : '-'}</div>
        <div>Dragging: {draggingUnitId || (isDraggingFromPanel ? 'from panel' : '-')}</div>
        <div className="text-green-400 text-xs">Realtime active</div>
        <div className="text-gray-400 text-xs">Units: {units.length}</div>
        <div className="text-gray-500 text-xs">Scenario: {scenarioId.slice(0, 8)}...</div>
        {isGM && <div className="text-yellow-400 text-xs">{gmAsPlayer ? 'DM -> Player mode' : 'DM'}</div>}
      </div>

      {structureEditKey && structures[structureEditKey] && structureTemplates[structures[structureEditKey].templateId] && (() => {
        const editInst = structures[structureEditKey];
        const editHex = isHexStructureKey(structureEditKey)
          ? (() => { const [q, r] = structureEditKey.split(',').map(Number); return { q, r, s: -q - r } as Hex; })()
          : null;
        const editHasZones = !!editHex && groundZones.some(z => z.q === editHex.q && z.r === editHex.r);
        return (
          <StructureEditModal
            template={structureTemplates[editInst.templateId]}
            instance={editInst}
            restricted={!isGM}
            onSave={(patch) => void patchStructureAt(structureEditKey, patch)}
            onToggleDoor={(open) => void toggleStructureDoor(structureEditKey, open)}
            onRemove={isGM ? () => { void removeStructureCommand(structureEditKey); setStructureEditKey(null); } : undefined}
            onEditEffects={isGM && editHasZones && editHex ? () => { setHexEffectsModal(editHex); setStructureEditKey(null); } : undefined}
            onClose={() => setStructureEditKey(null)}
          />
        );
      })()}
      </div>
    </div>
  );
}
