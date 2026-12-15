'use client';

// Tactical ship window (double-click a ship image). Non-modal floating panel:
// summary + compact deck + roster. Speed declaration lives in its own step-1
// panel (`SpeedDeclarationPanel`).

import { useEffect, useRef, useState } from 'react';
import { AllianceGroup, ShipActionPayer, Unit } from '@/types/gameProtocol';
import type { CargoManifestItem } from '@/types/ship';
import {
  ShipRuntime,
  ShipBuild,
  componentById,
  deckOrderedCardKeys,
  ensureDeckSlot,
  findCardKeyForComponent,
  findCardKeysForComponent,
  resolveShipWeaponDamage,
  SHIP_HULL_REPAIR_CAPACITY,
  shipCardFunctionHeroes,
  shipHeroesOnCard,
  shipCardCrewCount,
  shipCaptainHero,
  shipHelmsmanHero,
  shipHasPilot,
  shipCanSpendCardStep,
  shipCardRepairLocked,
  shipCardIsDestroyed,
  shipCardStepsRemaining,
  SHIP_CARD_STEPS_PER_TURN,
  helmSpellSlotsUsed,
  cardCommandBonus,
  shipTurnDistance,
  spellSlotCostForHexes,
  shipHullCardKey,
  shipIsDestroyed,
  shipHullDestroyed,
  shipDeckCardKey,
  shipHeroCardKey,
  shipRepairableComponentCards,
  shipHitCards,
  repairHpCap,
  shipStationCards,
  type ShipHitCard,
  shipStationStats,
  bestCheckBonus,
  signedBonus,
  shipStationCheckLabel,
  cargoCapacityAfterDamage,
  cargoQuantity,
  supplyDays,
  type CheckStat,
  shipWeaponCards,
  type ShipDerivedStats,
  type ShipSailRudderManning,
  shipAtmospherePools,
  displayedShipSpeed,
  shipIsFirstDeclaration,
} from '@/packages/ships';
import type { ShipCardFunction, ShipCardWeaponInfo } from '@/components/ShipRenderer/ShipComponentCard';
import { ShipLayout } from '@/components/ShipRenderer/ShipLayout';
import { CrewRoster } from '@/components/ShipRenderer/CrewRoster';
import { CargoManifest } from '@/components/ShipRenderer/CargoManifest';
import { CargoJettisonDialog } from '@/components/ShipRenderer/CargoJettisonDialog';
import type { CrewDraft } from '@/components/ShipRenderer/CrewAdjustDialog';
import { DraggablePanel } from '@/components/shared/DraggablePanel';
import { Floating } from './Floating';
import { TEAMS, TEAM_COLORS, type Team } from '@/packages/units';
import { shipDisplayName } from './shipLabels';
import { ShipCardEditModal } from './ShipCardEditModal';
import type { ShipCardEdit } from '@/packages/ships';

export interface BoardedHero {
  id: string;
  name: string;
  shipStationKey: string | null;
  team: string | null;
  unit: Unit;
  xPct?: number;
  yPct?: number;
}

export interface ShipWindowProps {
  ship: ShipRuntime;
  /** Runtime stats with effective sail/rudder manning; defaults to the snapshot. */
  runtimeStats?: ShipDerivedStats | null;
  /** Surviving/effective counts for the undermanned note. */
  manning?: ShipSailRudderManning | null;
  readOnly: boolean;
  shipMode: 'atmosphere' | 'wildspace';
  shipStep: number;
  turnNumber: number;
  /** Atmospheric ship sitting on the surface (sails/rudder disabled). */
  grounded?: boolean;
  /** False when the viewer's alliance does not hold the current turn. */
  weaponActionsAllowed: boolean;
  /** Rotate the deck/cards with ship facing; false = always north-up. */
  shipLayoutRotates?: boolean;
  /** Hover a weapon card to preview its firing area on the scenario map. */
  onHoverWeaponCard?: (cardKey: string | null) => void;
  /** True when the ship currently has an incoming or outgoing lock. */
  locked?: boolean;
  /** Lock summary rows (outgoing and incoming). */
  lockRows?: {
    partnerShipId: string;
    partnerName: string;
    kind: 'piercing' | 'grapple';
    direction: 'outgoing' | 'incoming';
    canRelease: boolean;
  }[];
  /** Helm-card Disengage / Break lock action. */
  onDisengage?: () => void;
  canDisengage?: boolean;
  disengageTitle?: string;
  /** Free release of one outgoing grapple lock (grappler/DM). */
  onReleaseLock?: (partnerShipId: string, kind: 'piercing' | 'grapple') => void;
  /** DM/controller may open the speed declaration panel from the summary. */
  canEditSpeed: boolean;
  onOpenSpeedPanel: () => void;
  onClose: () => void;
  /** Viewer's alliance team (null = spectator). */
  viewerTeam: string | null;
  /** Viewer is the DM (can spend any hero's action). */
  isGM: boolean;
  boardedHeroes: BoardedHero[];
  onFireWeapon: (cardKey: string, payer: ShipActionPayer, approvedNegative?: boolean) => void;
  onLoadWeapon: (cardKey: string, payer: ShipActionPayer, approvedNegative?: boolean) => void;
  canManageCrew: boolean;
  /** Viewer may open Send/Empty on any card (captain, helmsman or DM). */
  canRedirectCrew?: boolean;
  /** Viewer may use the Bridge Command bonus control (captain or DM). */
  canAwardCommandBonus?: boolean;
  /** Int + PB - 5 for the current captain (may be negative). */
  commandBonusValue?: number;
  onAwardCommandBonus?: (cardKey: string, approvedNegative?: boolean) => void;
  onSetCrewTeam: (team: string | null) => void;
  teamAlliances: Record<string, AllianceGroup>;
  onMoveHeroToken: (heroId: string, toCardKey: string, xPct: number, yPct: number) => void;
  onHeroDropToMap: (heroId: string, clientX: number, clientY: number, shiftKey: boolean) => void;
  /** DM: right-click a boarded hero token to assign its team. */
  onHeroContextMenu?: (heroId: string, clientX: number, clientY: number) => void;
  onSailSpeed: (cardKey: string, delta: 1 | -1, approvedNegative?: boolean) => void;
  onRudderTrim: (cardKey: string, approvedNegative?: boolean) => void;
  /** Helmsman spelljamming: spend spell slots for +/- speed (atmosphere, once per turn). */
  onSpelljam: (cardKey: string, extraHexes: number) => void;
  onRepair: (cardKey: string, targetCardKey?: string | null, approvedNegative?: boolean) => void;
  /** DM: stop a helmless ship's drift by setting speed 0. */
  onStopDrift?: (shipId: string) => void;
  /** DM runtime card editor. */
  onEditCard?: (cardKey: string, edit: ShipCardEdit) => void;
  canEditRoster: boolean;
  onAdjustCrew: (args: { ids: string[]; draft: CrewDraft; count: number }) => void;
  onReviveCrew: (ids: string[], hp: number) => void;
  onDiscardCrew: (ids: string[]) => void;
  onAutoAssignCrew: (enabledKeys: string[]) => void;
  onClearCrew: () => void;
  onUpdateManifest: (items: CargoManifestItem[]) => void;
  onJettisonCargo: (index: number) => void;
  onFillStation: (cardKey: string) => void;
  onEmptyStation: (cardKey: string) => void;
  revealAllCards: boolean;
  visibleCardKeys: string[];
  manageableCardKeys: string[];
}

function crewDisplayName(crew: { name?: string | null } | undefined): string {
  const name = crew?.name?.trim();
  if (!name || /^crew level \d+$/i.test(name)) return 'Crew';
  return name;
}

export function ShipWindow({
  ship,
  runtimeStats,
  manning,
  readOnly,
  shipMode,
  shipStep,
  turnNumber,
  grounded = false,
  weaponActionsAllowed,
  shipLayoutRotates = true,
  onHoverWeaponCard,
  locked = false,
  lockRows = [],
  onDisengage,
  canDisengage = false,
  disengageTitle,
  onReleaseLock,
  canEditSpeed,
  onOpenSpeedPanel,
  onClose,
  viewerTeam,
  isGM,
  boardedHeroes,
  onFireWeapon,
  onLoadWeapon,
  canManageCrew,
  canRedirectCrew = false,
  canAwardCommandBonus,
  commandBonusValue = 0,
  onAwardCommandBonus,
  onSetCrewTeam,
  teamAlliances,
  onMoveHeroToken,
  onHeroDropToMap,
  onHeroContextMenu,
  onSailSpeed,
  onRudderTrim,
  onSpelljam,
  onRepair,
  onStopDrift,
  onEditCard,
  canEditRoster,
  onAdjustCrew,
  onReviveCrew,
  onDiscardCrew,
  onAutoAssignCrew,
  onClearCrew,
  onUpdateManifest,
  onJettisonCargo,
  onFillStation,
  onEmptyStation,
  revealAllCards,
  visibleCardKeys,
  manageableCardKeys,
}: ShipWindowProps) {
  const stats = runtimeStats ?? ship.snapshot?.stats;
  const template = ship.snapshot?.template;
  const build = ship.snapshot?.build;
  const boardedUnits = boardedHeroes.map(h => h.unit);

  const crewRows = template?.crews ?? [];
  const manifest = template?.manifest ?? [];
  const cargoCapacityInfo = build
    ? cargoCapacityAfterDamage(build, ship.boxState)
    : { designCapacity: 0, effectiveCapacity: 0, destroyedCargoBoxes: 0 };
  const cargoCapacity = cargoCapacityInfo.effectiveCapacity;
  const hasRepairKit = cargoQuantity(manifest, 'ship_repair_kit') >= 1;
  const crewState = ship.crewState ?? {};
  // Roster shows only reserve crew: anyone on a station is already drawn on its card.
  const assignedCrewIds = new Set<string>();
  for (const entry of Object.values(ship.stations ?? {})) {
    for (const id of entry.crewIds ?? []) assignedCrewIds.add(id);
  }
  for (const [id, state] of Object.entries(crewState)) {
    if (state.station) assignedCrewIds.add(id);
  }
  const availableCrew = crewRows.filter(c => !assignedCrewIds.has(c.id));
  const livingCrew = crewRows.filter(c => !crewState[c.id]?.dead).length;
  const livingHeroes = boardedHeroes.filter(h => (h.unit.currentUnitHp ?? 1) > 0).length;
  const foodWaterDays = supplyDays(manifest, livingCrew + livingHeroes);
  const stationCards = build ? shipStationCards(build, { boxState: ship.boxState }) : [];
  const stations = stationCards.map(card => ({ key: card.key, name: card.name, crew: card.crewRequired }));
  // Runtime-only card-step ledger: one digit per deck card (0..5 left this turn).
  // Helm card steps are tracked now (turning, disengage and Spelljamming).
  const cardStepsByCard: Record<string, number> = {};
  if (build?.deckLayout) {
    // Every card that can spend a step (Helm included now that turning costs one).
    for (const key of deckOrderedCardKeys(build.deckLayout)) {
      const repairingCard = shipCardRepairLocked(ship, key, turnNumber)
        && !shipCardIsDestroyed(build, ship.boxState, key);
      cardStepsByCard[key] = repairingCard
        ? SHIP_CARD_STEPS_PER_TURN
        : shipCardStepsRemaining(ship, key, turnNumber, shipStep, shipMode);
    }
  }
  const [autoArmed, setAutoArmed] = useState(false);
  const [autoEnabled, setAutoEnabled] = useState<Record<string, boolean>>({});
  /** Cargo jettison picker (opened from the Cargo deck card). */
  const [jettisonOpen, setJettisonOpen] = useState(false);
  /** Bridge Command bonus: true while the viewer is choosing a target card. */
  const [commandTargetMode, setCommandTargetMode] = useState(false);
  const [cardMenu, setCardMenu] = useState<{
    x: number;
    y: number;
    cardKey: string;
    capacity: number;
  } | null>(null);
  const cardMenuRef = useRef<HTMLDivElement | null>(null);
  const [editingCardKey, setEditingCardKey] = useState<string | null>(null);
  const [repairTargetMode, setRepairTargetMode] = useState<{
    cardKey: string;
    damaged: ShipHitCard[];
    needsActionApproval: boolean;
    noCardSteps: boolean;
  } | null>(null);
  const [cardActionConfirm, setCardActionConfirm] = useState<{
    kind: 'sail' | 'rudder' | 'weapon-load' | 'weapon-fire' | 'repair' | 'command-bonus';
    cardKey: string;
    payer?: ShipActionPayer;
    delta?: 1 | -1;
    /** Repair only: damaged card to restore, or the Hull card key for hull HP only. */
    repairTarget?: string | null;
    names: string[];
    noCardSteps?: boolean;
  } | null>(null);
  /** Helm spelljamming: pick +/- hexes; the slot cost follows the mass. */
  const [spelljamMode, setSpelljamMode] = useState<{ cardKey: string; amount: number } | null>(null);

  useEffect(() => {
    if (!cardMenu) return;
    const close = (event: MouseEvent) => {
      if (cardMenuRef.current?.contains(event.target as Node)) return;
      setCardMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCardMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [cardMenu]);

  const canManageCard = (cardKey: string) =>
    canManageCrew || canRedirectCrew || manageableCardKeys.includes(cardKey);
  const presentCrewByCard: Record<string, number> = {};
  for (const [key, entry] of Object.entries(ship.stations ?? {})) {
    const heroIds = new Set([...(entry.heroIds ?? []), ...(entry.heroId ? [entry.heroId] : [])]);
    presentCrewByCard[key] = (entry.crewIds?.length ?? 0) + heroIds.size;
  }
  const eligibleCards = stationCards.filter(
    card => card.crewRequired > (presentCrewByCard[card.key] ?? 0),
  );
  const eligibleKeys = eligibleCards.map(card => card.key);

  const bridgeCards = stationCards.filter(card => card.kind === 'bridge');
  const bridgeCapacity = bridgeCards.reduce((sum, card) => sum + card.crewRequired, 0);
  const bridgePresent = bridgeCards.reduce((sum, card) => sum + (presentCrewByCard[card.key] ?? 0), 0);
  const bridgeFull = bridgeCapacity > 0 && bridgePresent >= bridgeCapacity;

  const weaponCards = build ? shipWeaponCards(build) : [];
  const helmCardKey = build ? findCardKeyForComponent(build, 'Helm') : null;
  const helmStation = helmCardKey ? ship.stations?.[helmCardKey] : undefined;
  const helmHero = helmStation?.heroId ? boardedHeroes.find(h => h.id === helmStation.heroId) : undefined;
  const helmCrewCount = helmStation?.crewIds?.length ?? 0;
  const helmLabel = helmHero
    ? helmHero.name
    : helmCrewCount > 0
      ? `${helmCrewCount} crew${ship.crewTeam ? ` (${ship.crewTeam})` : ''}`
      : 'unmanned';
  const cargoCardKey = build ? findCardKeyForComponent(build, 'Cargo') : null;
  const deckCardKey = build ? shipDeckCardKey(build) : null;
  const hullCardKey = build ? shipHullCardKey(build) : null;
  const jammedCards = Object.entries(ship.cardState ?? {})
    .filter(([, entry]) => !!entry.jammed)
    .map(([key]) => key);
  const repairLockedCards = Object.keys(ship.cardState ?? {})
    .filter(key => shipCardRepairLocked(ship, key, turnNumber)
      && !(build && shipCardIsDestroyed(build, ship.boxState, key)));
  const repairLockTitle = 'Repairing - usable next turn.';
  const helmCardKeySet = new Set(
    build ? shipHitCards(build).filter(card => card.name === 'Helm').map(card => card.key) : [],
  );
  const repairingHelmCards = repairLockedCards.filter(key => helmCardKeySet.has(key));
  const helmUnderRepair = repairingHelmCards.length > 0;
  const helmCardKeysForSlots = build ? findCardKeysForComponent(build, 'Helm') : [];
  const soleHelmKey = helmCardKeysForSlots.length === 1 ? helmCardKeysForSlots[0] : null;
  const helmSpellSlotsByCard: Record<string, number> = {};
  for (const key of helmCardKeysForSlots) {
    helmSpellSlotsByCard[key] = helmSpellSlotsUsed(ship.cardState, key);
  }
  const cargoCard = cargoCardKey && build
    ? shipHitCards(build).find(card => card.key === cargoCardKey)
    : undefined;
  const cargoDestroyed = !!cargoCard && Number(ship.boxState?.[cargoCardKey!] ?? 0) >= cargoCard.tons;
  const canRepairHull = !!hullCardKey
    && (canManageCrew || manageableCardKeys.includes(hullCardKey));
  // A hull with 0 boxes is a dry-dock job: field repair is disabled while the
  // Hull is gone. Otherwise repair is offered below the 80% HP cap or while a
  // non-Hull card has a destroyed box.
  const hullWreck = shipHullDestroyed(ship.snapshot, ship.boxState);
  const componentRepairAvailable = !(turnNumber > 0 && ship.componentRepairTurn === turnNumber);
  const hpBelowCap = ship.shipHp < repairHpCap(ship.shipHpMax);
  const jammedRepairCards = build
    ? jammedCards
      .map(key => shipHitCards(build).find(card => card.key === key))
      .filter((card): card is NonNullable<typeof card> => !!card)
    : [];
  const repairableComponentCards = build
    ? [
        ...shipRepairableComponentCards(build, ship.boxState),
        ...jammedRepairCards.filter(card => !shipRepairableComponentCards(build, ship.boxState).some(d => d.key === card.key)),
      ]
    : [];
  const hasComponentDamage = repairableComponentCards.length > 0;
  const repairableHull = !hullWreck && (hpBelowCap || (componentRepairAvailable && hasComponentDamage));
  const hullStation = hullCardKey ? ship.stations?.[hullCardKey] : undefined;
  const hullLivingCrew = (hullStation?.crewIds ?? []).filter(id => !crewState[id]?.dead).length;
  const hullLivingHeroes = boardedHeroes.filter(
    h => h.shipStationKey === hullCardKey && (h.unit.currentUnitHp ?? 1) > 0,
  ).length;
  const hullPresent = hullLivingCrew + hullLivingHeroes;
  // Repair costs one action from every hull hero; with no hull hero the captain
  // (or helmsman when no captain exists) pays instead.
  const hullActionHeroes = (hullCardKey ? shipCardFunctionHeroes(ship, boardedUnits, hullCardKey) : [])
    .map(unit => ({ name: unit.unitName, unit }));
  const needsRepairActionApproval = hullActionHeroes.some(h => (h.unit.actionsAvailable ?? 0) < 1);
  const heroesByCard: Record<string, BoardedHero[]> = {};
  for (const h of boardedHeroes) {
    const key = shipHeroCardKey(ship, h.unit);
    if (!key) continue;
    (heroesByCard[key] ??= []).push(h);
  }

  const occupantsByCard: Record<string, { id: string; name: string; isHero: boolean }[]> = {};
  for (const h of boardedHeroes) {
    const key = shipHeroCardKey(ship, h.unit);
    if (!key) continue;
    (occupantsByCard[key] ??= []).push({ id: h.id, name: h.name, isHero: true });
  }
  for (const [key, entry] of Object.entries(ship.stations ?? {})) {
    for (const crewId of entry.crewIds ?? []) {
      const crew = template?.crews?.find(c => c.id === crewId);
      (occupantsByCard[key] ??= []).push({
        id: crewId,
        name: crewDisplayName(crew),
        isHero: false,
      });
    }
  }

  const heroIdsOnCard = (key: string): string[] => {
    const station = ship.stations?.[key];
    return [...(station?.heroIds ?? []), ...(station?.heroId ? [station.heroId] : [])];
  };
  const bestOnCard = (key: string, stats: CheckStat[]): { label: string; bonus: number; name: string } | null => {
    const station = ship.stations?.[key];
    if (!station) return null;
    let best: { bonus: number; name: string } | null = null;
    for (const crewId of station.crewIds ?? []) {
      if (crewState[crewId]?.dead) continue;
      const crew = crewRows.find(c => c.id === crewId);
      if (!crew) continue;
      const bonus = bestCheckBonus(crew, stats, true);
      if (!best || bonus > best.bonus) best = { bonus, name: crewDisplayName(crew) };
    }
    for (const heroId of heroIdsOnCard(key)) {
      const hero = boardedHeroes.find(h => h.id === heroId);
      if (!hero) continue;
      const bonus = bestCheckBonus(hero.unit, stats);
      if (!best || bonus > best.bonus) best = { bonus, name: hero.name };
    }
    return best ? { ...best, label: shipStationCheckLabel('weapon') } : null;
  };

  const cardChecks: Record<string, { label: string; bonus: number; name: string }> = {};
  for (const card of stationCards) {
    // Generic crewed components have no skill check - just bodies.
    const stats = shipStationStats(card.kind);
    if (stats.length === 0) continue;
    const best = bestOnCard(card.key, stats);
    if (best) {
      cardChecks[card.key] = {
        ...best,
        // Bridge Captaincy is Int + PB - 5; Cha drives the load-order check.
        bonus: card.kind === 'bridge' ? best.bonus - 5 : best.bonus,
        label: shipStationCheckLabel(card.kind),
      };
    }
  }
  if (build) {
    const hullKey = findCardKeyForComponent(build, 'Hull');
    const best = hullKey ? bestOnCard(hullKey, ['str']) : null;
    if (hullKey && best) cardChecks[hullKey] = { ...best, label: 'Repair' };
  }

  const livingBoardedHeroes = boardedHeroes.filter(h => (h.unit.currentUnitHp ?? 1) > 0);
  const leaderFor = (stats: CheckStat[], adjust = 0): { name: string; bonus: number } | null => {
    let best: { name: string; bonus: number } | null = null;
    for (const crew of crewRows) {
      if (crewState[crew.id]?.dead) continue;
      const bonus = bestCheckBonus(crew, stats, true);
      if (!best || bonus > best.bonus) best = { name: crewDisplayName(crew), bonus };
    }
    for (const hero of livingBoardedHeroes) {
      const bonus = bestCheckBonus(hero.unit, stats);
      if (!best || bonus > best.bonus) best = { name: hero.name, bonus };
    }
    return best ? { name: best.name, bonus: best.bonus + adjust } : null;
  };
  const skillRows: { label: string; stats: CheckStat[]; adjust?: number }[] = [
    { label: 'Repair (Hull)', stats: ['str'] },
    { label: 'Weapon handling', stats: ['dex'] },
    { label: 'Sail maxing (Sail)', stats: ['con'] },
    { label: 'Captaincy-Int (Bridge)', stats: ['int'], adjust: -5 },
    { label: 'Captaincy-Cha (Bridge)', stats: ['cha'], adjust: -5 },
    { label: 'Sail trimming (Rudder)', stats: ['int'] },
    { label: 'Helmsmanship (Helm)', stats: ['wis', 'int'] },
  ];

  const toggleCard = (key: string) => {
    setAutoEnabled(enabled => ({ ...enabled, [key]: enabled[key] === false }));
  };
  const onAutoClick = () => {
    if (!autoArmed) {
      const next: Record<string, boolean> = {};
      for (const key of eligibleKeys) next[key] = true;
      setAutoEnabled(next);
      setAutoArmed(true);
      return;
    }
    onAutoAssignCrew(Object.keys(autoEnabled).filter(key => autoEnabled[key]));
    setAutoArmed(false);
    setAutoEnabled({});
  };
  const onClearClick = () => {
    onClearCrew();
    setAutoArmed(false);
    setAutoEnabled({});
  };

  const weaponInfoByCard: Record<string, ShipCardWeaponInfo> = {};
  const bridgeCaptain = build ? shipCaptainHero(ship, boardedUnits) : null;
  const commandCaptain = build ? shipCaptainHero(ship, boardedUnits) : null;
  const commandCaptainHasAction = (commandCaptain?.actionsAvailable ?? 0) >= 1;
  const helmsman = build ? shipHelmsmanHero(ship, boardedUnits) : null;
  // Cargo jettison crew: three hidden slots mirroring Hull. Not added to the
  // station list (so no Auto/min-crew), but Fill/Empty on the card and heroes
  // placed there are counted.
  const cargoStation = cargoCardKey ? ship.stations?.[cargoCardKey] : undefined;
  const cargoCrewIds = (cargoStation?.crewIds ?? []).filter(id => !crewState[id]?.dead);
  const cargoHeroIds = Array.from(new Set([
    ...(cargoStation?.heroIds ?? []),
    ...(cargoStation?.heroId ? [cargoStation.heroId] : []),
  ])).filter(id => {
    const hero = boardedHeroes.find(h => h.id === id);
    return !!hero && (hero.unit.currentUnitHp ?? 1) > 0;
  });
  const cargoCrewCount = cargoCrewIds.length;
  const cargoHeroCount = cargoHeroIds.length;
  const cargoReady = cargoCrewCount >= 3 || (cargoCrewCount >= 2 && cargoHeroCount >= 1);
  const cargoJammed = !!cargoCardKey && !!ship.cardState?.[cargoCardKey]?.jammed;
  const cargoRepairLocked = !!cargoCardKey && shipCardRepairLocked(ship, cargoCardKey, turnNumber);
  const cargoJettisonUsed = !!cargoCardKey
    && ship.cardState?.[cargoCardKey]?.jettisonTurn === turnNumber;
  const cargoStepsAvailable = !!cargoCardKey
    && shipCanSpendCardStep(ship, cargoCardKey, turnNumber, shipStep, shipMode);
  const cargoLocalHero = cargoHeroIds
    .map(id => boardedHeroes.find(h => h.id === id)?.unit)
    .find(unit => !!unit && (unit.actionsAvailable ?? 0) >= 1 && (isGM || unit.team === viewerTeam)) ?? null;
  const cargoPayer = cargoLocalHero
    ?? ((bridgeCaptain?.actionsAvailable ?? 0) >= 1 && (isGM || bridgeCaptain?.team === viewerTeam) ? bridgeCaptain : null)
    ?? ((helmsman?.actionsAvailable ?? 0) >= 1 && (isGM || helmsman?.team === viewerTeam) ? helmsman : null);
  const cargoJettisonReason = readOnly
    ? 'Read only'
    : !cargoCardKey
      ? 'This ship has no Cargo card'
      : !canManageCrew && !manageableCardKeys.includes(cargoCardKey)
        ? 'Only a hero on the Cargo card, the captain, a helmsman, or the DM can jettison'
        : cargoDestroyed
          ? 'The Cargo card is destroyed'
          : cargoRepairLocked
            ? repairLockTitle
            : cargoJammed
              ? 'The cargo mechanism is jammed; repair it first'
              : cargoJettisonUsed
                ? 'Already jettisoned this turn'
                : !cargoReady
                  ? 'Needs 3 crew or 2 crew + a hero on the Cargo card'
                  : !cargoStepsAvailable
                    ? 'No Cargo card step left this turn'
                    : !cargoPayer
                      ? 'No Cargo/captain/helm hero has an action'
                      : manifest.length === 0
                        ? 'No cargo to jettison'
                        : undefined;
  const cargoCanJettison = !cargoJettisonReason;
  const anyBoardedHero = livingBoardedHeroes.length > 0;
  const helmlessDrift = isGM && shipMode === 'wildspace' && !readOnly
    && !shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp)
    && !shipHasPilot(ship, boardedUnits);
  const driftSpeed = Math.max(0, Math.floor(displayedShipSpeed(ship, shipStep, turnNumber) ?? ship.lastSpeed ?? 0));
  for (const card of weaponCards) {
    const reload = ship.reload?.[card.key] ?? { progress: 0, armed: false };
    const armed = !!reload.armed || card.weapon.reloadSteps === 0;
    const destroyed = Number((ship.boxState as Record<string, number> | undefined)?.[card.key] ?? 0);
    const remainingTons = Math.max(0, card.tons - destroyed);
    const grappleWeapon = !!card.weapon.grapple;
    const isRamWeapon = card.weapon.ramType !== 'none';
    const heroes = shipHeroesOnCard(ship, boardedUnits, card.key);
    const crewCount = shipCardCrewCount(ship, boardedUnits, card.key);
    const fullCrew = crewCount >= Math.ceil(card.weapon.crew);
    const repairLocked = shipCardRepairLocked(ship, card.key, turnNumber)
      && !(build && shipCardIsDestroyed(build, ship.boxState, card.key));
    const stepsAvailable = shipCanSpendCardStep(ship, card.key, turnNumber, shipStep, shipMode);
    const weaponSteps = shipCardStepsRemaining(ship, card.key, turnNumber, shipStep, shipMode);
    const authorized = canManageCrew || manageableCardKeys.includes(card.key);
    const sameTeamCardHeroForCommand = !!bridgeCaptain
      && heroes.some(hero => hero.team === bridgeCaptain.team);
    const sameTeamCardHeroForHelm = !!helmsman
      && heroes.some(hero => hero.team === helmsman.team);
    const viewerCanSpendHero = isGM || (heroes.length > 0 && heroes.every(hero => hero.team === viewerTeam));
    const viewerCanSpendCaptain = isGM || (!!bridgeCaptain && bridgeCaptain.team === viewerTeam);
    const viewerCanSpendHelm = isGM || (!!helmsman && helmsman.team === viewerTeam);
    const captainCardKey = bridgeCaptain?.shipStationKey ?? null;
    const bridgeSteps = captainCardKey
      ? shipCanSpendCardStep(ship, captainCardKey, turnNumber, shipStep, shipMode)
      : false;
    const captainActionReady = (bridgeCaptain?.actionsAvailable ?? 0) >= 1;
    const helmCardKey = helmsman?.shipStationKey ?? null;
    const helmSteps = helmCardKey
      ? shipCanSpendCardStep(ship, helmCardKey, turnNumber, shipStep, shipMode)
      : false;
    const helmActionReady = (helmsman?.actionsAvailable ?? 0) >= 1;
    const crewPayer = isGM && !anyBoardedHero;
    const remainingReload = Math.max(
      0,
      card.weapon.reloadSteps - Math.max(0, Math.floor(reload.progress ?? 0)),
    );
    const zeroActionNames = (list: { unitName: string; actionsAvailable: number }[]) =>
      list.filter(hero => (hero.actionsAvailable ?? 0) < 1).map(hero => hero.unitName);
    const heroZeroActions = zeroActionNames(heroes);
    const baseTitle = readOnly
      ? 'Read only.'
      : !weaponActionsAllowed
        ? 'Not your alliance\'s turn.'
        : !authorized
          ? 'Only a hero on the card, the captain, a helmsman (when no captain exists), or the DM can operate this weapon.'
          : remainingTons <= 0
            ? 'This weapon is destroyed.'
            : undefined;
    // Wildspace allows one card step per ship step; the turn ledger can hold more.
    const stepTitle = repairLocked
      ? repairLockTitle
      : stepsAvailable && weaponSteps > 0
        ? undefined
        : weaponSteps > 0
          ? `This card already acted this ship step; it can act again next step (${weaponSteps} left this turn).`
          : 'No card steps left on this card this turn.';
    const stepGate = !repairLocked && stepsAvailable && weaponSteps > 0;

    const actions: ShipCardWeaponInfo['actions'] = [];

    if (armed) {
      const pushFire = (
        label: string,
        payer: ShipActionPayer,
        canUse: boolean,
        title: string | undefined,
        names: string[],
        ready: boolean,
      ) => {
        actions.push({
          label,
          canUse,
          title,
          onUse: () => {
            if (!ready || names.length > 0) {
              setCardActionConfirm({ kind: 'weapon-fire', cardKey: card.key, payer, names, noCardSteps: false });
              return;
            }
            onFireWeapon(card.key, payer);
          },
        });
      };

      if (heroes.length > 0) {
        pushFire(
          'Fire',
          'local',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && crewCount > 0 && viewerCanSpendHero && stepGate,
          baseTitle
            ?? (crewCount <= 0
              ? 'No crew is manning that weapon.'
              : !viewerCanSpendHero
                ? 'Only the firing hero\'s player or the DM can spend that hero\'s action.'
                : stepTitle),
          heroZeroActions,
          true,
        );
      }
      if (bridgeCaptain && captainCardKey) {
        pushFire(
          'Command Fire',
          'command',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && (grappleWeapon || crewCount > 0) && viewerCanSpendCaptain
            && (grappleWeapon || !sameTeamCardHeroForCommand)
            && bridgeSteps && stepGate,
          baseTitle
            ?? (sameTeamCardHeroForCommand && !grappleWeapon
              ? 'A same-team hero on the card controls this weapon; use Fire.'
              : !viewerCanSpendCaptain
                ? 'Only the captain\'s player or the DM can spend the captain\'s action.'
                : !grappleWeapon && crewCount <= 0
                  ? 'No crew is manning that weapon.'
                  : !bridgeSteps
                    ? 'No Bridge card step left to order this shot.'
                    : stepTitle),
          captainActionReady ? [] : [bridgeCaptain.unitName],
          captainActionReady,
        );
      }
      if (helmsman && helmCardKey) {
        pushFire(
          'Helm Fire',
          'helm',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && (grappleWeapon || crewCount > 0) && viewerCanSpendHelm
            && (grappleWeapon || !sameTeamCardHeroForHelm)
            && helmSteps && stepGate,
          baseTitle
            ?? (sameTeamCardHeroForHelm && !grappleWeapon
              ? 'A same-team hero on the card controls this weapon; use Fire.'
              : !viewerCanSpendHelm
                ? 'Only the helmsman\'s player or the DM can spend the helmsman\'s action.'
                : !grappleWeapon && crewCount <= 0
                  ? 'No crew is manning that weapon.'
                  : !helmSteps
                    ? 'No Helm card step left to order this shot.'
                    : stepTitle),
          helmActionReady ? [] : [helmsman.unitName],
          helmActionReady,
        );
      }
      if (crewPayer) {
        actions.push({
          label: 'Fire',
          canUse: !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && crewCount > 0 && stepGate,
          title: baseTitle
            ?? (crewCount <= 0 ? 'No crew is manning that weapon.' : stepTitle),
          onUse: () => onFireWeapon(card.key, 'crew'),
        });
      }
    } else {
      const pushLoad = (
        label: string,
        payer: ShipActionPayer,
        canUse: boolean,
        title: string | undefined,
        names: string[],
      ) => {
        actions.push({
          label,
          canUse,
          title,
          onUse: () => {
            if (names.length > 0) {
              setCardActionConfirm({ kind: 'weapon-load', cardKey: card.key, payer, names, noCardSteps: false });
              return;
            }
            onLoadWeapon(card.key, payer);
          },
        });
      };

      if (heroes.length > 0) {
        pushLoad(
          'Load',
          'local',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && fullCrew && viewerCanSpendHero && stepGate,
          baseTitle
            ?? (!fullCrew
              ? 'The weapon needs its full crew to load.'
              : !viewerCanSpendHero
                ? 'Only the hero\'s player or the DM can spend that hero\'s action.'
                : stepTitle),
          heroZeroActions,
        );
      }
      if (bridgeCaptain && captainCardKey) {
        pushLoad(
          'Command Load',
          'command',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && (grappleWeapon || fullCrew) && viewerCanSpendCaptain
            && (grappleWeapon || !sameTeamCardHeroForCommand)
            && remainingReload > 0 && stepGate,
          baseTitle
            ?? (sameTeamCardHeroForCommand && !grappleWeapon
              ? 'A same-team hero on the card controls this weapon; use Load.'
              : !grappleWeapon && !fullCrew
                ? 'The weapon needs its full crew to load.'
                : !viewerCanSpendCaptain
                  ? 'Only the captain\'s player or the DM can spend the captain\'s action.'
                  : remainingReload <= 0
                    ? 'That weapon is already loaded.'
                    : stepTitle),
          captainActionReady ? [] : [bridgeCaptain.unitName],
        );
      }
      if (helmsman && helmCardKey) {
        pushLoad(
          'Helm Load',
          'helm',
          !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && (grappleWeapon || fullCrew) && viewerCanSpendHelm
            && (grappleWeapon || !sameTeamCardHeroForHelm)
            && remainingReload > 0 && helmSteps && stepGate,
          baseTitle
            ?? (sameTeamCardHeroForHelm && !grappleWeapon
              ? 'A same-team hero on the card controls this weapon; use Load.'
              : !grappleWeapon && !fullCrew
                ? 'The weapon needs its full crew to load.'
                : !viewerCanSpendHelm
                  ? 'Only the helmsman\'s player or the DM can spend the helmsman\'s action.'
                  : remainingReload <= 0
                    ? 'That weapon is already loaded.'
                    : !helmSteps
                      ? 'No Helm card step left to order the load.'
                      : stepTitle),
          helmActionReady ? [] : [helmsman.unitName],
        );
      }
      if (crewPayer) {
        actions.push({
          label: 'Load',
          canUse: !readOnly && authorized && weaponActionsAllowed && remainingTons > 0
            && fullCrew && remainingReload > 0 && stepGate,
          title: baseTitle
            ?? (!fullCrew
              ? 'The weapon needs its full crew to load.'
              : remainingReload <= 0
                ? 'That weapon is already loaded.'
                : stepTitle),
          onUse: () => onLoadWeapon(card.key, 'crew'),
        });
      }
    }
    // Ram weapons only expose the Ram card action; a grapple weapon is a normal
    // weapon operated from the Helm or Bridge (no local/crew buttons).
    if (isRamWeapon) actions.length = 0;
    else if (grappleWeapon) {
      for (let i = actions.length - 1; i >= 0; i -= 1) {
        const label = actions[i].label;
        if (!label.startsWith('Command') && !label.startsWith('Helm')) actions.splice(i, 1);
      }
    }
    weaponInfoByCard[card.key] = {
      damage: resolveShipWeaponDamage(card.weapon),
      reloadLabel: armed ? 'Armed' : `load ${reload.progress ?? 0}/${card.weapon.reloadSteps}`,
      armed,
      actions,
    };
  }

  const commandBonusByCard: Record<string, number> = {};
  for (const key of Object.keys(ship.cardState ?? {})) {
    const pending = cardCommandBonus(ship.cardState, key, turnNumber);
    if (pending !== undefined) commandBonusByCard[key] = pending;
  }
  const hullKeyForCommands = build ? findCardKeyForComponent(build, 'Hull') : null;
  const ramCardKeys = weaponCards
    .filter(c => c.weapon.ramType !== 'none')
    .map(c => c.key);
  const commandTargetKeys = Array.from(new Set([
    ...stationCards.filter(card => card.kind !== 'bridge').map(card => card.key),
    ...(hullKeyForCommands ? [hullKeyForCommands] : []),
    ...ramCardKeys,
  ])).filter(key => commandBonusByCard[key] === undefined);
  const commandBonusLabel = `${commandBonusValue > 0 ? '+' : ''}${commandBonusValue}`;
  const repairTargetKeys = repairTargetMode
    ? Array.from(new Set([
        ...repairTargetMode.damaged.map(card => card.key),
        ...(repairTargetMode.cardKey ? [repairTargetMode.cardKey] : []),
      ]))
    : [];
  const targetOverlay = repairTargetMode
    ? {
        keys: repairTargetKeys,
        label: (key: string) => key === repairTargetMode.cardKey ? 'Repair HP' : 'Repair',
        title: (card: { cardKey?: string; name: string }) => (
          card.cardKey === repairTargetMode.cardKey
            ? 'Repair hull HP only'
            : `Restore 1 ton of ${card.name}`
        ),
        onTarget: (key: string) => {
          const mode = repairTargetMode;
          setRepairTargetMode(null);
          // Clicking the Hull card is an explicit HP-only choice; pass its key
          // (not null) so the handler can tell it from "no target chosen".
          const target = key;
          const needsApproval = mode.needsActionApproval || mode.noCardSteps;
          if (needsApproval) {
            setCardActionConfirm({
              kind: 'repair',
              cardKey: mode.cardKey,
              repairTarget: target,
              names: hullActionHeroes
                .filter(h => (h.unit.actionsAvailable ?? 0) < 1)
                .map(h => h.name),
              noCardSteps: mode.noCardSteps,
            });
            return;
          }
          onRepair(mode.cardKey, target);
        },
      }
    : commandTargetMode
      ? {
          keys: commandTargetKeys,
          label: () => `Award ${commandBonusLabel}`,
          title: (card: { name: string }) => `Award command bonus to ${card.name} (1 Bridge card step + 1 captain action)`,
          onTarget: (key: string) => {
            setCommandTargetMode(false);
            if (commandCaptainHasAction) {
              onAwardCommandBonus?.(key);
              return;
            }
            setCardActionConfirm({
              kind: 'command-bonus',
              cardKey: key,
              names: [commandCaptain?.unitName ?? 'The captain'],
              noCardSteps: false,
            });
          },
        }
      : null;

  const cardFunctions: Record<string, ShipCardFunction[]> = {};
  if (build?.deckLayout) {
    const deckKeyForLayout = shipDeckCardKey(build);
    const layout = deckKeyForLayout ? ensureDeckSlot(build.deckLayout, deckKeyForLayout) : build.deckLayout;
    for (const key of deckOrderedCardKeys(layout)) {
      if (!key.startsWith('component:')) continue;
      const id = key.slice('component:'.length).replace(/:\d+$/, '');
      const component = componentById(build.components, id);
      const present = presentCrewByCard[key] ?? 0;
      const canUse = !readOnly && present > 0;
      const authorized = canManageCrew || manageableCardKeys.includes(key);
      const cardDestroyed = !!build && shipCardIsDestroyed(build, ship.boxState, key);
      const repairLocked = shipCardRepairLocked(ship, key, turnNumber) && !cardDestroyed;
      const stepsAvailable = shipCanSpendCardStep(ship, key, turnNumber, shipStep, shipMode);
      const payers = shipCardFunctionHeroes(ship, boardedUnits, key);
      const zeroActionNames = payers
        .filter(hero => (hero.actionsAvailable ?? 0) < 1)
        .map(hero => hero.unitName);
      const needsApproval = payers.length > 0 && (!stepsAvailable || zeroActionNames.length > 0);
      const shipActionNeedsCardStepTitle = !readOnly && authorized && present > 0
        && payers.length === 0 && !stepsAvailable
        ? 'No card steps left on that card this turn.'
        : undefined;
      const requestSail = (delta: 1 | -1) => {
        if (needsApproval) {
          setCardActionConfirm({
            kind: 'sail',
            cardKey: key,
            delta,
            names: zeroActionNames,
            noCardSteps: !stepsAvailable,
          });
          return;
        }
        onSailSpeed(key, delta);
      };
      const requestRudder = () => {
        if (needsApproval) {
          setCardActionConfirm({
            kind: 'rudder',
            cardKey: key,
            names: zeroActionNames,
            noCardSteps: !stepsAvailable,
          });
          return;
        }
        onRudderTrim(key);
      };
      const shipActionTitle = (locked: boolean, lockLabel: string): string | undefined => {
        if (readOnly) return undefined;
        if (!authorized) return 'Only a hero on the card, the captain, a helmsman (when no captain exists), or the DM can work this card.';
        if (present <= 0) return 'No crew on this card.';
        if (repairLocked) return repairLockTitle;
        if (locked) return lockLabel;
        if (payers.length === 0 && !isGM) return 'No hero on the card, captain, or helmsman to spend an action.';
        return shipActionNeedsCardStepTitle;
      };
      if (component.name === 'Sail') {
        const title = grounded
          ? 'Sails cannot be used while the ship is on the ground.'
          : shipActionTitle(turnNumber > 0 && ship.sailMaxStep === turnNumber, 'Sail maxing already succeeded this turn.');
        cardFunctions[key] = [
          { label: 'Speed +', enabled: canUse && !title, title, onClick: () => requestSail(1) },
          { label: 'Speed -', enabled: canUse && !title, title, onClick: () => requestSail(-1) },
        ];
      } else if (component.name === 'Rudder') {
        const title = grounded
          ? 'Rudder trim cannot be used while the ship is on the ground.'
          : shipActionTitle(turnNumber > 0 && ship.sailTrimStep === turnNumber, 'Sail trimming already succeeded this turn.');
        cardFunctions[key] = [
          {
            label: 'Trim MC',
            enabled: canUse && !title,
            title,
            onClick: requestRudder,
          },
        ];
      } else if (component.name === 'Hull') {
        const repairTitle = !hasRepairKit
          ? 'No Ship repair kit in cargo'
          : hullWreck
            ? 'The hull is destroyed; only a dry dock can restore it.'
            : hullPresent < SHIP_HULL_REPAIR_CAPACITY
              ? `Needs ${SHIP_HULL_REPAIR_CAPACITY} heroes or crew on the hull card`
              : !canRepairHull
                ? 'Only a hero on the hull card, the captain, a helmsman (when no captain exists), or the DM can repair.'
                : !repairableHull
                  ? componentRepairAvailable
                    ? 'Nothing to repair (HP at the 80% cap and no damaged equipment).'
                    : 'Nothing to repair (HP at the 80% cap; a component was already repaired this turn).'
                  : shipActionNeedsCardStepTitle;
        cardFunctions[key] = [
          {
            label: repairTargetMode ? 'Cancel repair' : 'Repair',
            enabled: (!readOnly && !repairTitle) || !!repairTargetMode,
            title: repairTargetMode
              ? 'Click a highlighted card to restore one ton, or the Hull card for hull HP only (click Repair again to cancel).'
              : repairTitle,
            onClick: () => {
              if (!build) return;
              if (repairTargetMode) { setRepairTargetMode(null); return; }
              const damaged = componentRepairAvailable
                ? repairableComponentCards
                : [];
              const needsActionApproval = needsRepairActionApproval;
              if (damaged.length === 0 && !needsActionApproval && stepsAvailable) {
                onRepair(key, key);
                return;
              }
              setRepairTargetMode({
                cardKey: key,
                damaged,
                needsActionApproval,
                noCardSteps: !stepsAvailable,
              });
            },
          },
        ];
      } else if (component.name === 'Cargo' && key === cargoCardKey) {
        cardFunctions[key] = [
          {
            label: 'Jettison',
            enabled: !readOnly && cargoCanJettison,
            title: cargoJettisonReason
              ?? `Jettison 1 ton of cargo. Cargo crew ${cargoCrewCount + cargoHeroCount}/3.`,
            onClick: () => setJettisonOpen(true),
          },
        ];
      } else if (component.name === 'Helm') {
        const spelljamUsed = turnNumber > 0 && ship.spelljamTurn === turnNumber;
        const declarationNow = shipMode === 'wildspace' && shipStep === 0;
        const helmHeroOnCard = shipHeroesOnCard(ship, boardedUnits, key)[0] ?? null;
        const npcHelmCrew = !helmHeroOnCard && shipCardCrewCount(ship, boardedUnits, key) > 0;
        const spelljamCaptain = npcHelmCrew ? bridgeCaptain : null;
        const spelljamCaptainKey = spelljamCaptain?.shipStationKey ?? null;
        const spelljamPayer = helmHeroOnCard ?? spelljamCaptain;
        const payerActionOk = !!spelljamPayer && (spelljamPayer.actionsAvailable ?? 0) >= 1;
        const payerSideOk = !!spelljamPayer && (isGM || spelljamPayer.team === viewerTeam);
        const bridgeStepOk = !npcHelmCrew
          || (!!spelljamCaptainKey && shipCanSpendCardStep(ship, spelljamCaptainKey, turnNumber, shipStep, shipMode));
        const spelljamReason = readOnly
          ? 'Read only.'
          : declarationNow
            ? 'SPELLJAM_DECLARATION'
            : !weaponActionsAllowed
              ? 'Spelljamming can only be used during this ship\'s own alliance step/turn.'
              : spelljamUsed
                ? 'Spelljamming was already used this turn (declaration or Helm).'
                : !helmHeroOnCard && !npcHelmCrew
                  ? 'No helmsman on this Helm.'
                  : npcHelmCrew && !spelljamCaptain
                    ? 'NPC Helm crew need a captain on the Bridge to order Spelljamming.'
                    : !payerSideOk
                      ? `Only ${spelljamPayer?.unitName ?? 'the helmsman'}'s player or the DM can use Spelljamming.`
                      : !payerActionOk
                        ? `${spelljamPayer?.unitName ?? 'The helmsman'} has no actions left.`
                        : !stepsAvailable
                          ? (repairLocked ? repairLockTitle : 'No Helm card step left.')
                          : !bridgeStepOk
                            ? 'No Bridge card step left for the captain to order Spelljamming.'
                            : undefined;
        const spelljamTitle = spelljamReason === 'SPELLJAM_DECLARATION'
          ? 'Step 0 declaration: buy spelljamming speed in the speed declaration (or use the Helm Spelljamming button on this ship\'s own alliance step after step 0).'
          : spelljamReason ?? (npcHelmCrew
            ? 'Spelljamming (once per turn): NPC Helm crew cast it; costs 1 captain action + 1 Bridge card step + 1 Helm card step. In wildspace speed can also be bought in the step 0 declaration.'
            : 'Spelljamming (once per turn): costs 1 helmsman action + 1 Helm card step. In wildspace speed can also be bought in the step 0 speed declaration.');
        const spelljamEnabled = !readOnly && weaponActionsAllowed && !declarationNow && !spelljamUsed
          && !!spelljamPayer && payerSideOk && payerActionOk && stepsAvailable && bridgeStepOk;
        cardFunctions[key] = [
          ...(locked
            ? [{
                label: 'Disengage',
                enabled: !readOnly && canDisengage,
                title: disengageTitle,
                onClick: () => onDisengage?.(),
              }]
            : []),
          {
            label: 'Spelljamming',
            enabled: spelljamEnabled,
            title: spelljamTitle,
            onClick: () => setSpelljamMode({ cardKey: key, amount: 1 }),
          },
        ];
      } else if (component.name === 'Command bridge' || component.name === 'Bridge') {
        const canStart = !!canAwardCommandBonus && bridgeFull && !readOnly && stepsAvailable
          && commandTargetKeys.length > 0;
        const title = !canAwardCommandBonus
          ? 'Only the captain\'s player or the DM can award a command bonus.'
          : !bridgeFull
            ? 'Bridge needs its full crew complement'
            : readOnly
              ? 'Read only.'
              : !stepsAvailable
                ? 'No Bridge card steps left this turn.'
                : commandTargetKeys.length === 0
                  ? 'Every eligible card already has a pending command bonus.'
                  : commandTargetMode
                    ? 'Click a card to award the command bonus (click the button again to cancel).'
                    : `Award ${commandBonusLabel} to one card's next d20 card roll (costs one Bridge card step + ${commandCaptainHasAction ? 'one captain action' : 'a negative captain action (approval required)'}).`;
        cardFunctions[key] = [
          {
            label: commandTargetMode ? 'Cancel bonus' : 'Command bonus',
            enabled: canStart || commandTargetMode,
            title,
            onClick: () => setCommandTargetMode(mode => !mode),
          },
        ];
      }
      if (repairLocked && cardFunctions[key]) {
        cardFunctions[key] = cardFunctions[key].map(fn => ({
          ...fn,
          enabled: false,
          title: repairLockTitle,
        }));
      }
      if (cardDestroyed && cardFunctions[key]) {
        cardFunctions[key] = cardFunctions[key].map(fn => ({
          ...fn,
          enabled: false,
          title: 'Destroyed.',
        }));
      }
    }
  }

  const [hideHeroTokens, setHideHeroTokens] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.key === '1') setHideHeroTokens(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.key === '1') setHideHeroTokens(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  return (
    <>
    <DraggablePanel
      title={shipDisplayName(ship)}
      subtitle={`${template?.role || 'No role'}${readOnly ? ' - read only' : ''} - Helm: ${helmLabel}`}
      onClose={onClose}
      z={100}
      className="max-w-[96vw]"
      resizable
      persistKey="quitter.shipWindow.size"
      minWidth={560}
      minHeight={420}
    >
      <div className="grid h-full min-h-0 gap-3 p-3 lg:grid-cols-[210px_1fr]">
        <div className="min-h-0 space-y-3 overflow-y-auto pr-1">
          <div className="rounded-lg border border-gray-700 p-2">
            <div className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">Ship summary</div>
            {shipIsDestroyed(ship.snapshot, ship.boxState, ship.shipHp) && (
              <div className="mb-1 rounded border border-red-700/60 bg-red-950/30 px-1.5 py-1 text-[10px] text-red-200">
                Destroyed - immobile. Restore a hull box and HP to return to service.
              </div>
            )}
            {helmUnderRepair && (
              <div className="mb-1 rounded border border-amber-700/60 bg-amber-950/30 px-1.5 py-1 text-[10px] text-amber-200">
                Helm under repair - usable next turn.
                {helmlessDrift ? ' No functional Helm: the ship cannot be steered until next turn.' : ''}
              </div>
            )}
            {soleHelmKey && (
              <div className="mb-1 flex justify-between text-[10px]">
                <span className="text-gray-400">Spell slots used (Helm)</span>
                <span className="text-amber-200">{helmSpellSlotsByCard[soleHelmKey] ?? 0}</span>
              </div>
            )}
            {helmlessDrift && (
              <div className="mb-1 rounded border border-amber-700/60 bg-amber-950/30 px-1.5 py-1 text-[10px] text-amber-200">
                <div>Helmless - drifts straight ahead at speed {driftSpeed}; no turning.</div>
                {onStopDrift && (
                  <button
                    type="button"
                    onClick={() => onStopDrift(ship.id)}
                    title="Set this helmless ship's speed to 0 so it stops drifting"
                    className="mt-1 w-full rounded border border-amber-600 px-1 py-0.5 text-[10px] text-amber-100 hover:bg-amber-700/30"
                  >
                    Stop drift (speed 0)
                  </button>
                )}
              </div>
            )}
            {stats ? (
              <div className="space-y-0.5 text-[11px]">
                <div className="flex justify-between"><span className="text-gray-400">AC / DT</span><span>{stats.ac} / {stats.damageThreshold}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">HP</span><span>{ship.shipHp}/{ship.shipHpMax}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Mass</span><span>{stats.totalMass}t</span></div>
                <div className="flex justify-between pl-3 text-[10px]"><span className="text-gray-500">Current</span><span className="text-gray-300">{stats.performanceMass}t</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Crew</span><span>{livingCrew}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Food &amp; water</span><span className={foodWaterDays === 0 ? 'text-red-300' : foodWaterDays != null && foodWaterDays <= 7 ? 'text-amber-300' : 'text-gray-200'}>{foodWaterDays == null ? '-' : `${foodWaterDays} days`}</span></div>
                <div className="flex justify-between pl-3 text-[10px]"><span className="text-gray-500">Min</span><span className="text-gray-300">{stats.minCrew}</span></div>
                <div className="flex justify-between pl-3 text-[10px]"><span className="text-gray-500">Full</span><span className="text-gray-300">{stats.fullCrew}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Acceleration</span><span>{Math.max(0, Math.floor(stats.accel))}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">MC</span><span title={shipMode === 'wildspace' ? stats.mcBands.map(b => `${b.speedMin}-${b.speedMax}: ${Number.isFinite(b.mc) ? Math.ceil(b.mc) : '-'}`).join(' / ') : 'Base MC'}>
                  {(() => {
                    const speedBonus = Math.trunc(ship.speedBonus ?? 0);
                    const baseSpeed = shipMode === 'atmosphere'
                      ? stats.atmosphericSpeed
                      : (displayedShipSpeed(ship, shipStep, turnNumber) ?? 0);
                    const effectiveSpeed = Math.max(0, baseSpeed + speedBonus);
                    const mc = shipTurnDistance(stats, effectiveSpeed, shipMode, ship.mcReduction ?? 0);
                    const trim = Math.max(0, Math.floor(ship.mcReduction ?? 0));
                    return (
                      <>
                        <span className={trim > 0 ? 'text-emerald-300' : undefined}>
                          {Number.isFinite(mc) ? mc : '-'}
                        </span>
                        {trim > 0 && <span className="ml-1 text-emerald-300">-{trim}</span>}
                      </>
                    );
                  })()}
                </span></div>
                {manning?.undermanned && (
                  <div className="rounded border border-amber-700/60 bg-amber-950/30 px-1.5 py-1 text-[10px] text-amber-200">
                    Undermanned - sails {manning.effectiveSails}/{manning.survivingSails}, rudders {manning.effectiveRudders}/{manning.survivingRudders}
                  </div>
                )}
                {shipMode === 'atmosphere' ? (() => {
                  const pools = shipAtmospherePools(ship, stats);
                  return (
                    <>
                      <div className="flex justify-between"><span className="text-gray-400">Speed</span><span>
                        {stats.atmosphericSpeed}
                        {Math.trunc(ship.speedBonus ?? 0) !== 0 && (
                          <span className="ml-1 text-emerald-300">{signedBonus(Math.trunc(ship.speedBonus ?? 0))}</span>
                        )}
                      </span></div>
                      <div className="flex justify-between"><span className="text-gray-400">MP</span><span>{Math.floor(pools.mpRemaining)}/{Math.floor(pools.mpMax)}</span></div>
                      <div className="flex justify-between"><span className="text-gray-400">FP</span><span>{Math.floor(pools.fpRemaining)}/{Math.floor(pools.fpMax)}</span></div>
                    </>
                  );
                })() : (() => {
                  const declarationStep = shipStep === 0;
                  const declared = !declarationStep && ship.declaredRound === turnNumber;
                  const first = shipIsFirstDeclaration(ship);
                  const label = declarationStep
                    ? (first ? 'No previous speed' : `Last speed ${ship.lastSpeed}`)
                    : declared ? ship.declaredSpeed : 'Not declared';
                  const speedBonus = Math.trunc(ship.speedBonus ?? 0);
                  const title = declarationStep
                    ? 'Declaration phase - click to declare this round\'s speed (hidden until the DM ends the declaration).'
                    : declared
                      ? (first
                        ? `Declared speed ${ship.declaredSpeed} (first declaration)`
                        : `Declared speed ${ship.declaredSpeed} (previous ${ship.lastSpeed})`)
                      : `Not declared this round (previous ${first ? 'none' : ship.lastSpeed}). Click to declare.`;
                  const showBonus = declarationStep ? false : declared && speedBonus !== 0;
                  return (
                    <div className="flex justify-between">
                      <span className="text-gray-400">Speed ({declarationStep ? 'declaration' : `step ${shipStep}`})</span>
                      {canEditSpeed ? (
                        <button
                          type="button"
                          onClick={onOpenSpeedPanel}
                          title={title}
                          className="underline decoration-dotted underline-offset-2 text-amber-300 hover:text-amber-200"
                        >
                          {label}
                          {showBonus && (
                            <span className="ml-1 text-emerald-300">{signedBonus(speedBonus)}</span>
                          )}
                        </button>
                      ) : (
                        <span title={title}>{label}{showBonus && (
                          <span className="ml-1 text-emerald-300">{signedBonus(speedBonus)}</span>
                        )}</span>
                      )}
                    </div>
                  );
                })()}
                {lockRows.length > 0 && (
                  <div className="mt-1 rounded border border-amber-700/60 bg-amber-950/20 px-1.5 py-1 text-[10px] text-amber-200">
                    <div className="mb-0.5 font-semibold">Locks</div>
                    {lockRows.map(row => (
                      <div key={`${row.partnerShipId}-${row.kind}-${row.direction}`} className="flex items-center justify-between gap-1">
                        <span className="truncate">
                          {row.direction === 'outgoing' ? 'Locking' : 'Locked by'} {row.partnerName} ({row.kind === 'grapple' ? 'grapple' : 'piercing'})
                        </span>
                        {row.canRelease && onReleaseLock && (
                          <button
                            type="button"
                            onClick={() => onReleaseLock(row.partnerShipId, row.kind)}
                            className="shrink-0 text-emerald-300 hover:text-emerald-200"
                          >
                            Release
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="mt-0.5 text-gray-400">Use Disengage on the Helm card to break a lock.</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-gray-500">No frozen snapshot on this ship.</div>
            )}
          </div>

          <div className="rounded-lg border border-gray-700 p-2">
            <div className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">Best in ship skill</div>
            <div className="space-y-0.5 text-[11px]">
              {skillRows.map(row => {
                const best = leaderFor(row.stats, row.adjust ?? 0);
                return (
                  <div key={row.label} className="flex min-w-0 justify-between gap-2">
                    <span className="shrink-0 text-gray-400">{row.label}</span>
                    <span className="flex min-w-0 items-baseline justify-end gap-1 text-right text-gray-200">
                      {best ? (
                        <>
                          <span className="min-w-0 truncate" title={best.name}>{best.name}</span>
                          <span className="shrink-0 text-gray-500">{signedBonus(best.bonus)}</span>
                        </>
                      ) : <span className="text-gray-500">-</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-gray-700 p-1">
            {canManageCrew && (
              <div className="mb-1 flex items-center justify-end gap-1">
                {TEAMS.map(team => (
                  <button
                    key={team}
                    title={team}
                    onClick={() => onSetCrewTeam(team)}
                    className={`h-3.5 w-3.5 rounded-full border ${ship.crewTeam === team ? 'border-white' : 'border-gray-600'}`}
                    style={{ backgroundColor: TEAM_COLORS[team as Team] }}
                  />
                ))}
              </div>
            )}
            <CrewRoster
              crews={availableCrew}
              crewState={crewState as any}
              stations={stations}
              canEdit={canEditRoster}
              readOnly={readOnly}
              autoArmed={autoArmed}
              canAuto={canManageCrew && !readOnly}
              onAuto={onAutoClick}
              onClear={onClearClick}
              onAdjust={onAdjustCrew}
              onRevive={onReviveCrew}
              onDiscard={onDiscardCrew}
            />
          </div>

          <CargoManifest
            items={manifest}
            capacity={cargoCapacity}
            designCapacity={cargoCapacityInfo.designCapacity}
            canEdit={canManageCrew && !readOnly}
            readOnly={readOnly}
            foodWaterDays={foodWaterDays}
            people={livingCrew + livingHeroes}
            onChange={onUpdateManifest}
          />

          {jettisonOpen && (
            <CargoJettisonDialog
              items={manifest}
              onCancel={() => setJettisonOpen(false)}
              onConfirm={index => {
                setJettisonOpen(false);
                onJettisonCargo(index);
              }}
            />
          )}

        </div>

        <div className="flex min-h-0 flex-col">
          <div className="shrink-0 text-[10px] uppercase tracking-wide text-gray-500">Ship layout</div>
          {build && stats ? (
            <div className="min-h-0 flex-1">
            <ShipLayout
              build={build}
              stats={stats}
              facing={ship.facing}
              rotateWithShip={shipLayoutRotates}
              onHoverWeaponCard={onHoverWeaponCard}
              readOnly
              hideEmpty
              heroesByCard={heroesByCard}
              boxState={ship.boxState as Record<string, number>}
              cardStepsByCard={cardStepsByCard}
              presentCrewByCard={presentCrewByCard}
              occupantsByCard={occupantsByCard}
              weaponInfoByCard={weaponInfoByCard}
              cardFunctions={cardFunctions}
              teamAlliances={teamAlliances}
              hideHeroTokens={hideHeroTokens}
              onHeroContextMenu={(event, hero) => {
                event.preventDefault();
                onHeroContextMenu?.(hero.id, event.clientX, event.clientY);
              }}
              cardToggles={autoArmed ? autoEnabled : undefined}
              onToggleCard={autoArmed ? toggleCard : undefined}
              cardChecks={cardChecks}
              commandBonusByCard={commandBonusByCard}
              targetOverlay={targetOverlay}
              jammedCards={jammedCards}
              repairLockedCards={repairLockedCards}
              helmSpellSlotsByCard={helmSpellSlotsByCard}
              revealAllCards={revealAllCards}
              visibleCardKeys={visibleCardKeys}
              onSlotContextMenu={(event, _region, _index, card) => {
                event.preventDefault();
                if (!card?.cardKey) return;
                const crewCap = card.crewRequired ?? 0;
                if (!isGM) {
                  if (crewCap <= 0) return;
                  if (!canManageCard(card.cardKey)) return;
                }
                setCardMenu({
                  x: event.clientX,
                  y: event.clientY,
                  cardKey: card.cardKey,
                  capacity: crewCap,
                });
              }}
              onHeroDrop={(heroId, _from, toCardKey, xPct, yPct) => onMoveHeroToken(heroId, toCardKey, xPct, yPct)}
              onHeroDropToMap={onHeroDropToMap}
            />
            </div>
          ) : (
            <div className="rounded-lg border border-gray-700 p-3 text-[11px] text-gray-500">Layout unavailable.</div>
          )}

        </div>
      </div>
    </DraggablePanel>
    {cardMenu && (() => {
      const key = cardMenu.cardKey;
      const crewHere = ship.stations?.[key]?.crewIds?.length ?? 0;
      const present = presentCrewByCard[key] ?? 0;
      const canFill = present < cardMenu.capacity && availableCrew.length > 0;
      const canEmpty = crewHere > 0;
      return (
        <Floating
          ref={cardMenuRef}
          x={cardMenu.x}
          y={cardMenu.y}
          interactive
          z={250}
          className="w-44 rounded border border-gray-600 bg-gray-800 p-1 shadow-xl"
        >
          <button
            type="button"
            disabled={!canFill}
            onClick={() => { setCardMenu(null); onFillStation(key); }}
            className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Send Crew
          </button>
          <button
            type="button"
            disabled={!canEmpty}
            onClick={() => { setCardMenu(null); onEmptyStation(key); }}
            className="w-full text-left px-2 py-1.5 text-xs rounded text-red-300 hover:bg-red-900/40 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Recall crew
          </button>
          {isGM && onEditCard && (
            <>
              <div className="my-1 border-t border-gray-600" />
              <button
                type="button"
                onClick={() => { setCardMenu(null); setEditingCardKey(key); }}
                className="w-full text-left px-2 py-1.5 text-xs rounded text-amber-200 hover:bg-gray-700"
              >
                Edit card...
              </button>
            </>
          )}
        </Floating>
      );
    })()}
    {editingCardKey && onEditCard && (
      <ShipCardEditModal
        ship={ship}
        cardKey={editingCardKey}
        onClose={() => setEditingCardKey(null)}
        onSave={(edit) => {
          const key = editingCardKey;
          setEditingCardKey(null);
          onEditCard(key, edit);
        }}
      />
    )}
    {cardActionConfirm && (
      <div
        className="fixed inset-0 z-[260] grid place-items-center bg-black/60 p-4"
        onMouseDown={() => setCardActionConfirm(null)}
      >
        <div
          className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl"
          onMouseDown={e => e.stopPropagation()}
        >
          <div className="mb-1 text-sm font-semibold text-amber-200">
            {cardActionConfirm.kind === 'sail'
              ? 'Trim the sails'
              : cardActionConfirm.kind === 'rudder'
                ? 'Trim the rudder'
                : cardActionConfirm.kind === 'repair'
                  ? 'Repair the ship'
                  : cardActionConfirm.kind === 'command-bonus'
                    ? 'Grant command bonus'
                    : cardActionConfirm.kind === 'weapon-fire'
                      ? 'Fire the weapon'
                      : 'Load the weapon'}
          </div>
          <p className="mb-2 rounded border border-amber-600/60 bg-amber-900/30 px-2 py-1 text-[11px] text-amber-200">
            {cardActionConfirm.noCardSteps
              ? 'No card steps left on that card this turn. Approve to spend a negative hero action and use the card function anyway.'
              : `${cardActionConfirm.names.join(', ')} ${cardActionConfirm.names.length === 1 ? 'has' : 'have'} no actions left. Approve to spend an action and go negative.`}
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCardActionConfirm(null)}
              className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const confirm = cardActionConfirm;
                setCardActionConfirm(null);
                if (confirm.kind === 'sail') onSailSpeed(confirm.cardKey, confirm.delta ?? 1, true);
                else if (confirm.kind === 'rudder') onRudderTrim(confirm.cardKey, true);
                else if (confirm.kind === 'repair') onRepair(confirm.cardKey, confirm.repairTarget ?? null, true);
                else if (confirm.kind === 'command-bonus') onAwardCommandBonus?.(confirm.cardKey, true);
                else if (confirm.kind === 'weapon-fire') onFireWeapon(confirm.cardKey, confirm.payer ?? 'local', true);
                else onLoadWeapon(confirm.cardKey, confirm.payer ?? 'local', true);
              }}
              className="rounded border border-amber-600 px-2 py-1 text-xs text-amber-200 hover:bg-amber-700/30"
            >
              Approve
            </button>
          </div>
        </div>
      </div>
    )}
    {spelljamMode && (() => {
      const amount = spelljamMode.amount;
      const slots = spellSlotCostForHexes(amount, stats?.totalMass ?? 0);
      return (
        <div
          className="fixed inset-0 z-[260] grid place-items-center bg-black/60 p-4"
          onMouseDown={() => setSpelljamMode(null)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-800 p-3 shadow-xl"
            onMouseDown={e => e.stopPropagation()}
          >
            <div className="mb-1 text-sm font-semibold text-amber-200">Spelljamming</div>
            <p className="mb-2 text-[11px] text-gray-300">
              The helmsman channels spell slots into the helm. Each hex costs
              <span className="text-amber-200"> max(1, round(mass/10)) </span> slots and the ship's speed changes for this turn.
              Costs 1 helmsman action + 1 Helm card step (NPC Helm crew: also 1 captain action + 1 Bridge card step).
              In wildspace speed can also be bought in the step 0 speed declaration (then this Helm action is unavailable until next turn).
            </p>
            <p className="mb-2 text-[10px] text-gray-400">
              Spell slots used on this Helm so far: {helmSpellSlotsByCard[spelljamMode.cardKey] ?? 0}
            </p>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-gray-400">Speed change</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSpelljamMode(mode => mode ? { ...mode, amount: Math.max(-12, mode.amount - 1) } : mode)}
                  className="h-6 w-6 rounded border border-gray-600 bg-gray-700 text-sm text-gray-200"
                >-</button>
                <span className="w-8 text-center text-sm font-bold text-amber-200">{amount > 0 ? `+${amount}` : amount}</span>
                <button
                  type="button"
                  onClick={() => setSpelljamMode(mode => mode ? { ...mode, amount: Math.min(12, mode.amount + 1) } : mode)}
                  className="h-6 w-6 rounded border border-gray-600 bg-gray-700 text-sm text-gray-200"
                >+</button>
              </div>
            </div>
            <div className="mb-2 flex justify-between text-[11px]">
              <span className="text-gray-400">Spell slots</span>
              <span className="text-amber-200">{slots}</span>
            </div>
            <p className="mb-2 text-[10px] text-gray-500">Soft-tracked: the command message logs the slots spent.</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSpelljamMode(null)}
                className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={amount === 0}
                onClick={() => {
                  const mode = spelljamMode;
                  setSpelljamMode(null);
                  onSpelljam(mode.cardKey, mode.amount);
                }}
                className="rounded border border-amber-600 px-2 py-1 text-xs text-amber-200 hover:bg-amber-700/30 disabled:opacity-40"
              >
                Cast
              </button>
            </div>
          </div>
        </div>
      );
    })()}
    </>
  );
}
