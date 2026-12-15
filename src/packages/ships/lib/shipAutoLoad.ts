// src/packages/ships/lib/shipAutoLoad.ts
// End-of-step / end-of-turn weapon auto-loading (docs/dev/21).
// A weapon card whose side just ended converts unused resources into loading
// steps: in wildspace one unused card step (DM/crew weapon) or one idle hero
// action + the card step (hero weapon); in atmosphere every remaining action
// and every remaining card step are spent loading before they are lost.

import { AllianceGroup, Unit } from '@/types/gameProtocol';
import { allianceOf } from '@/packages/primitives';
import { alphaLabel } from '@/packages/units';
import { manualShipWeaponLoad, shipWeaponCards, type ShipWeaponReloadState } from './shipCombat';
import {
  ShipRuntime,
  shipCanSpendCardStep,
  shipCardRepairLocked,
  shipCardStepsRemaining,
} from './shipRuntime';
import { ShipCardStepState, spendCardSteps } from './cardSteps';
import { shipCardCrewCount, shipCardLeaderTeam, shipHeroesOnCard } from './shipAccess';

export interface ShipAutoLoadOptions {
  ships: ShipRuntime[];
  units: Unit[];
  alliances: Record<string, AllianceGroup>;
  mode: 'atmosphere' | 'wildspace';
  /** Ending step: wildspace 1..5 (0 = declaration, skipped); atmosphere 1. */
  step: number;
  turn: number;
  /** Alliance whose step/turn is ending. Null (free play) = no auto-load. */
  endingAlliance: AllianceGroup | null;
  heroActionsPerTurn: number;
}

export interface ShipAutoLoadEvent {
  shipId: string;
  cardKey: string;
  weaponName: string;
  actorKind: 'hero' | 'crew';
  unitId?: string;
  actorName: string;
  loads: number;
  progress: number;
  reloadSteps: number;
  armed: boolean;
  actionsUsed: number;
  cardStepsUsed: number;
  message: string;
}

export interface ShipAutoLoadPlan {
  /** Ship id -> full replacement reload map (only ships with changes). */
  shipReload: Record<string, Record<string, ShipWeaponReloadState>>;
  /** Ship id -> full replacement card-step state (only ships with changes). */
  shipCardState: Record<string, ShipCardStepState>;
  /** Unit id -> hero actions spent auto-loading. */
  heroActionsSpent: Record<string, number>;
  events: ShipAutoLoadEvent[];
  messages: string[];
}

function shipLabel(ship: Pick<ShipRuntime, 'name' | 'serialNumber'>): string {
  return `${ship.name}${ship.serialNumber > 0 ? ` ${alphaLabel(ship.serialNumber)}` : ''}`;
}

function loadStateLabel(state: ShipWeaponReloadState, reloadSteps: number): string {
  return state.armed ? 'armed' : `${state.progress}/${reloadSteps}`;
}

function heroLoadMessage(
  heroName: string,
  weaponName: string,
  loads: number,
  state: ShipWeaponReloadState,
  reloadSteps: number,
): string {
  return `${heroName} auto-loaded ${weaponName} +${loads} (${loadStateLabel(state, reloadSteps)}) - ${loads} action${loads === 1 ? '' : 's'}`;
}

function crewLoadMessage(
  shipName: string,
  weaponName: string,
  loads: number,
  state: ShipWeaponReloadState,
  reloadSteps: number,
): string {
  return `${shipName} crew auto-loaded ${weaponName} +${loads} (${loadStateLabel(state, reloadSteps)}) - ${loads} card step${loads === 1 ? '' : 's'}`;
}

/** Wildspace start-of-step hero action allowance (mirrors the 5 - step cap). */
function wildspaceStepStartActions(heroActionsPerTurn: number, step: number): number {
  return Math.min(heroActionsPerTurn, Math.max(0, 5 - (step - 1)));
}

/**
 * Plan every end-of-step/turn auto-load for the alliance whose side is ending.
 * Pure: returns full replacement maps and messages; the engine wires them into
 * the END_TURN command.
 */
export function planShipAutoLoad(options: ShipAutoLoadOptions): ShipAutoLoadPlan {
  const plan: ShipAutoLoadPlan = {
    shipReload: {},
    shipCardState: {},
    heroActionsSpent: {},
    events: [],
    messages: [],
  };
  const { ships, units, alliances, mode, step, turn, endingAlliance, heroActionsPerTurn } = options;
  if (!endingAlliance) return plan;
  if (mode === 'wildspace' && (step < 1 || step > 5)) return plan;
  const wildspaceStepStart = wildspaceStepStartActions(heroActionsPerTurn, step);

  for (const ship of ships) {
    if (ship.isDeleted) continue;
    const build = ship.snapshot?.build;
    if (!build) continue;

    let reloadMap = { ...(ship.reload ?? {}) };
    let cardState = ship.cardState ?? {};
    let reloadChanged = false;
    let cardStateChanged = false;

    for (const card of shipWeaponCards(build)) {
      // Ram weapons have no load action; zero-reload weapons are always armed.
      if (card.weapon.ramType !== 'none') continue;
      if (card.weapon.reloadSteps <= 0) continue;
      const destroyedBoxes = Math.max(0, Number(ship.boxState?.[card.key] ?? 0));
      if (card.tons > 0 && destroyedBoxes >= card.tons) continue;
      const currentReload: ShipWeaponReloadState = reloadMap[card.key] ?? { progress: 0, armed: false };
      if (currentReload.armed) continue;
      const leaderTeam = shipCardLeaderTeam(ship, units, card.key);
      if (!leaderTeam || allianceOf(leaderTeam, alliances) !== endingAlliance) continue;
      if (shipCardRepairLocked({ cardState }, card.key, turn)) continue;
      const fullCrew = shipCardCrewCount(ship, units, card.key) >= Math.ceil(card.weapon.crew);
      if (!fullCrew) continue;

      const cardHeroes = shipHeroesOnCard(ship, units, card.key);
      const endingHeroes = cardHeroes
        .filter(hero => allianceOf(hero.team, alliances) === endingAlliance)
        .sort((a, b) => (b.level ?? 0) - (a.level ?? 0));

      if (cardHeroes.length > 0) {
        if (endingHeroes.length === 0) continue;
        if (mode === 'wildspace') {
          if (wildspaceStepStart <= 0) continue;
          const actor = endingHeroes.find(hero =>
            (hero.actionsAvailable ?? 0) >= wildspaceStepStart
            && (hero.actionsAvailable ?? 0) >= 1);
          if (!actor) continue;
          if (!shipCanSpendCardStep({ ...ship, cardState }, card.key, turn, step, 'wildspace')) continue;
          const nextReload = manualShipWeaponLoad(currentReload, card.weapon.reloadSteps);
          reloadMap[card.key] = nextReload;
          reloadChanged = true;
          cardState = spendCardSteps(cardState, card.key, turn, step, 'wildspace', 1);
          cardStateChanged = true;
          plan.heroActionsSpent[actor.id] = (plan.heroActionsSpent[actor.id] ?? 0) + 1;
          const message = heroLoadMessage(actor.unitName, card.weapon.name, 1, nextReload, card.weapon.reloadSteps);
          plan.events.push({
            shipId: ship.id,
            cardKey: card.key,
            weaponName: card.weapon.name,
            actorKind: 'hero',
            unitId: actor.id,
            actorName: actor.unitName,
            loads: 1,
            progress: nextReload.progress,
            reloadSteps: card.weapon.reloadSteps,
            armed: nextReload.armed,
            actionsUsed: 1,
            cardStepsUsed: 1,
            message,
          });
          plan.messages.push(message);
        } else {
          if (shipCardStepsRemaining({ ...ship, cardState }, card.key, turn) <= 0) continue;
          let cardStepsLeft = shipCardStepsRemaining({ ...ship, cardState }, card.key, turn);
          let reload = currentReload;
          let totalCardSteps = 0;
          for (const hero of endingHeroes) {
            let remainingActions = Math.max(0, Math.floor(hero.actionsAvailable ?? 0));
            let loads = 0;
            while (remainingActions > 0 && cardStepsLeft > 0 && !reload.armed) {
              reload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
              remainingActions -= 1;
              cardStepsLeft -= 1;
              loads += 1;
            }
            if (loads <= 0) continue;
            totalCardSteps += loads;
            plan.heroActionsSpent[hero.id] = (plan.heroActionsSpent[hero.id] ?? 0) + loads;
            const message = heroLoadMessage(hero.unitName, card.weapon.name, loads, reload, card.weapon.reloadSteps);
            plan.events.push({
              shipId: ship.id,
              cardKey: card.key,
              weaponName: card.weapon.name,
              actorKind: 'hero',
              unitId: hero.id,
              actorName: hero.unitName,
              loads,
              progress: reload.progress,
              reloadSteps: card.weapon.reloadSteps,
              armed: reload.armed,
              actionsUsed: loads,
              cardStepsUsed: loads,
              message,
            });
            plan.messages.push(message);
          }
          if (totalCardSteps > 0) {
            reloadMap[card.key] = reload;
            reloadChanged = true;
            cardState = spendCardSteps(cardState, card.key, turn, step, 'atmosphere', totalCardSteps);
            cardStateChanged = true;
          }
        }
      } else {
        // No hero on the card: the NPC crew load using the card's own steps.
        if (mode === 'wildspace') {
          if (!shipCanSpendCardStep({ ...ship, cardState }, card.key, turn, step, 'wildspace')) continue;
          const nextReload = manualShipWeaponLoad(currentReload, card.weapon.reloadSteps);
          reloadMap[card.key] = nextReload;
          reloadChanged = true;
          cardState = spendCardSteps(cardState, card.key, turn, step, 'wildspace', 1);
          cardStateChanged = true;
          const message = crewLoadMessage(shipLabel(ship), card.weapon.name, 1, nextReload, card.weapon.reloadSteps);
          plan.events.push({
            shipId: ship.id,
            cardKey: card.key,
            weaponName: card.weapon.name,
            actorKind: 'crew',
            actorName: `${shipLabel(ship)} crew`,
            loads: 1,
            progress: nextReload.progress,
            reloadSteps: card.weapon.reloadSteps,
            armed: nextReload.armed,
            actionsUsed: 0,
            cardStepsUsed: 1,
            message,
          });
          plan.messages.push(message);
        } else {
          let cardStepsLeft = shipCardStepsRemaining({ ...ship, cardState }, card.key, turn);
          if (cardStepsLeft <= 0) continue;
          let reload = currentReload;
          let loads = 0;
          while (cardStepsLeft > 0 && !reload.armed) {
            reload = manualShipWeaponLoad(reload, card.weapon.reloadSteps);
            cardStepsLeft -= 1;
            loads += 1;
          }
          if (loads <= 0) continue;
          reloadMap[card.key] = reload;
          reloadChanged = true;
          cardState = spendCardSteps(cardState, card.key, turn, step, 'atmosphere', loads);
          cardStateChanged = true;
          const message = crewLoadMessage(shipLabel(ship), card.weapon.name, loads, reload, card.weapon.reloadSteps);
          plan.events.push({
            shipId: ship.id,
            cardKey: card.key,
            weaponName: card.weapon.name,
            actorKind: 'crew',
            actorName: `${shipLabel(ship)} crew`,
            loads,
            progress: reload.progress,
            reloadSteps: card.weapon.reloadSteps,
            armed: reload.armed,
            actionsUsed: 0,
            cardStepsUsed: loads,
            message,
          });
          plan.messages.push(message);
        }
      }
    }

    if (reloadChanged) plan.shipReload[ship.id] = reloadMap;
    if (cardStateChanged) plan.shipCardState[ship.id] = cardState;
  }

  return plan;
}
