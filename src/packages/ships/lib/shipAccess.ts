// src/packages/ships/lib/shipAccess.ts
// Station-role access for the scenario ship window. Units carry no per-player
// owner, so "my hero" is a hero with the same team as the viewer. The Bridge
// captain (a hero on a full bridge) sees and manages every card; a Helmsman (a
// hero on a Helm) always sees every card, and may manage every card only while
// no captain exists. Any other stationed hero sees/manages only their own card.

import type { Hex, Unit } from '@/types/gameProtocol';
import { ShipRuntime, findCardKeyForComponent, shipDeckCardKey } from './shipRuntime';
import { shipStationCards } from './shipStations';
import { shipHitCards } from './shipCombat';
import { cardRepairLockActive } from './cardSteps';

/**
 * The card a boarded hero renders on: their station card, else the Deck card,
 * else the Cargo card. Shared by the Ship Window and viewer access so a hero
 * with no station key still makes their fallback card visible to their player.
 */
export function shipHeroCardKey(
  ship: ShipRuntime,
  hero: Pick<Unit, 'shipStationKey'>,
): string | null {
  if (hero.shipStationKey) return hero.shipStationKey;
  const build = ship.snapshot?.build;
  if (!build) return null;
  return shipDeckCardKey(build) ?? findCardKeyForComponent(build, 'Cargo');
}

/** The minimum ship fields needed to resolve a boarded unit's combat position. */
export type ShipOriginSource = Pick<ShipRuntime, 'id' | 'hex' | 'elevation' | 'isDeleted'>;

/** Combat hex/elevation for a unit: the ship's hex when aboard, else its own. */
export function unitCombatPosition(
  unit: Pick<Unit, 'attachedToShipId' | 'hex' | 'elevation'>,
  ships: readonly ShipOriginSource[],
): { hex: Hex; elevation: number } {
  if (unit.attachedToShipId) {
    const ship = ships.find(s => s.id === unit.attachedToShipId && !s.isDeleted);
    if (ship?.hex) return { hex: ship.hex, elevation: ship.elevation ?? 0 };
  }
  return { hex: unit.hex, elevation: unit.elevation ?? 0 };
}

/**
 * Living heroes standing on the open Deck card - visible and targetable from
 * outside the ship. Station-card heroes (Helm/Bridge/weapon/sail/cargo) stay
 * concealed. Order follows the station's `heroIds` (arrival order), which the
 * deck magic window uses for placement.
 */
export function shipExposedDeckHeroes(ship: ShipRuntime, units: Unit[]): Unit[] {
  const build = ship.snapshot?.build;
  if (!build) return [];
  const deckKey = shipDeckCardKey(build);
  if (!deckKey) return [];
  const deckCard = shipHitCards(build).find(c => c.key === deckKey);
  if (deckCard && Number(ship.boxState?.[deckKey] ?? 0) >= deckCard.tons) return [];
  const livingAboard = (u: Unit) =>
    !u.isDeleted
    && !u.hidden
    && u.isHero
    && u.attachedToShipId === ship.id
    && (u.currentUnitHp ?? 1) > 0;
  const station = ship.stations?.[deckKey];
  const ids = [...(station?.heroIds ?? [])];
  if (station?.heroId && !ids.includes(station.heroId)) ids.push(station.heroId);
  const heroes: Unit[] = [];
  for (const id of ids) {
    const hero = units.find(u => u.id === id && livingAboard(u));
    if (hero) heroes.push(hero);
  }
  // Heroes with no station key render on the Deck card (same fallback as the
  // Ship Window), so they are exposed exactly like Deck-station heroes.
  for (const unit of units) {
    if (unit.shipStationKey) continue;
    if (heroes.some(h => h.id === unit.id)) continue;
    if (livingAboard(unit)) heroes.push(unit);
  }
  return heroes;
}

export interface ShipViewerAccess {
  /** DM, captain, or helmsman: every card shows full detail. */
  revealAllCards: boolean;
  /** DM or captain, or a helmsman when no captain exists: manage every card. */
  manageAllCards: boolean;
  /** Card keys the viewer's heroes occupy (used when not reveal-all). */
  visibleCardKeys: string[];
  /** Card keys the viewer may manage (used when not manage-all). */
  manageableCardKeys: string[];
  /** Every bridge card has crew + heroes >= its crew requirement. */
  bridgeFull: boolean;
  /** A hero (any team) sits on a Bridge while every bridge card is full. */
  captainExists: boolean;
}

const EMPTY_ACCESS: ShipViewerAccess = {
  revealAllCards: false,
  manageAllCards: false,
  visibleCardKeys: [],
  manageableCardKeys: [],
  bridgeFull: false,
  captainExists: false,
};

/** Present occupants (crew + heroes) per station card key. */
export function shipPresentByCard(ship: ShipRuntime): Record<string, number> {
  const present: Record<string, number> = {};
  for (const [key, entry] of Object.entries(ship.stations ?? {})) {
    const heroes = new Set([...(entry.heroIds ?? []), ...(entry.heroId ? [entry.heroId] : [])]);
    present[key] = (entry.crewIds?.length ?? 0) + heroes.size;
  }
  return present;
}

export interface ShipHelmOwner {
  hero: Unit | null;
  crewCount: number;
  team: string | null;
  /** The functional helm card providing control (null = no helm). The helm
   *  card step is charged here on a turn. */
  cardKey: string | null;
}

/** True when the card still has at least one box; missing hit-card data is functional. */
function functionalStationCards(
  ship: ShipRuntime,
  cards: ReturnType<typeof shipStationCards>,
): ReturnType<typeof shipStationCards> {
  const build = ship.snapshot?.build;
  if (!build) return cards;
  const hits = new Map(shipHitCards(build).map(card => [card.key, card.tons]));
  return cards.filter(card => {
    if (cardRepairLockActive(ship.cardState, card.key)) return false;
    const tons = hits.get(card.key) ?? 0;
    if (tons <= 0) return true;
    return Number(ship.boxState?.[card.key] ?? 0) < tons;
  });
}

/**
 * Canonical helm ownership (docs/dev/21 section 7): the first functional helm card with
 * a hero wins; otherwise the first functional helm card with crew uses the ship's
 * crew team; otherwise the ship has no owner. Functional = at least one box left.
 */
export function shipHelmOwner(ship: ShipRuntime, units: Unit[]): ShipHelmOwner {
  const build = ship.snapshot?.build;
  if (!build) return { hero: null, crewCount: 0, team: null, cardKey: null };
  const helmCards = functionalStationCards(
    ship,
    shipStationCards(build, { boxState: ship.boxState }).filter(card => card.kind === 'helm'),
  ).filter(card => !cardRepairLockActive(ship.cardState, card.key));
  const read = (key: string) => {
    const station = ship.stations?.[key];
    const heroId = station?.heroIds?.[0] ?? station?.heroId;
    const hero = heroId ? units.find(u => u.id === heroId && !u.isDeleted) ?? null : null;
    return { hero, crewCount: station?.crewIds?.length ?? 0 };
  };
  const crewed = helmCards.map(card => ({ key: card.key, ...read(card.key) }));
  const chosen = crewed.find(c => !!c.hero) ?? crewed.find(c => c.crewCount > 0) ?? null;
  if (!chosen) return { hero: null, crewCount: 0, team: null, cardKey: null };
  return {
    hero: chosen.hero,
    crewCount: chosen.crewCount,
    team: chosen.hero?.team ?? (chosen.crewCount > 0 ? ship.crewTeam : null),
    cardKey: chosen.key,
  };
}

/**
 * The hero who pays for a ram: the living helm hero, else a living captain
 * controlling through a living NPC helm, else none (the DM orders it without a
 * hero action). Ram is a helm/controller action, not a captain-first order.
 */
export function shipRamPayer(ship: ShipRuntime, units: Unit[]): Unit | null {
  const helm = shipHelmOwner(ship, units);
  if (helm.hero && (helm.hero.currentUnitHp ?? 1) > 0) return helm.hero;
  if (helm.cardKey && shipCardLivingCrew(ship, helm.cardKey) > 0) {
    const captain = shipCaptainHero(ship, units);
    return captain && (captain.currentUnitHp ?? 1) > 0 ? captain : null;
  }
  return null;
}

/** The captain: a hero on a Bridge while every functional bridge card is fully crewed. */
export function shipCaptainHero(ship: ShipRuntime, units: Unit[]): Unit | null {
  const build = ship.snapshot?.build;
  if (!build) return null;
  const bridgeCards = functionalStationCards(
    ship,
    shipStationCards(build, { boxState: ship.boxState }).filter(card => card.kind === 'bridge'),
  );
  if (bridgeCards.length === 0) return null;
  const present = shipPresentByCard(ship);
  const bridgeFull = bridgeCards.every(card => (present[card.key] ?? 0) >= card.crewRequired);
  if (!bridgeFull) return null;
  const bridgeKeys = new Set(bridgeCards.map(card => card.key));
  return units.find(u =>
    !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
    && !!u.shipStationKey && bridgeKeys.has(u.shipStationKey),
  ) ?? null;
}

/**
 * Captain bridge autoload: a captain on a functional bridge card with at least
 * two living crew (captain included) may have every weapon loaded for free at
 * the start of the captain's turn, regardless of card heroes or weapon crew.
 */
export function shipCaptainBridgeAutoload(ship: ShipRuntime, units: Unit[]): boolean {
  const captain = shipCaptainHero(ship, units);
  if (!captain?.shipStationKey) return false;
  const build = ship.snapshot?.build;
  if (!build) return false;
  const card = shipStationCards(build, { boxState: ship.boxState })
    .find(c => c.key === captain.shipStationKey && c.kind === 'bridge');
  if (!card) return false;
  return shipCardCrewCount(ship, units, card.key) >= 2;
}

/** The helmsman: a hero on a Helm card. */
export function shipHelmsmanHero(ship: ShipRuntime, units: Unit[]): Unit | null {  const build = ship.snapshot?.build;
  if (!build) return null;
  const helmKeys = new Set(
    functionalStationCards(
      ship,
      shipStationCards(build, { boxState: ship.boxState }).filter(card => card.kind === 'helm'),
    ).filter(card => !cardRepairLockActive(ship.cardState, card.key)).map(card => card.key),
  );
  if (helmKeys.size === 0) return null;
  return units.find(u =>
    !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
    && !!u.shipStationKey && helmKeys.has(u.shipStationKey),
  ) ?? null;
}

/** Captain, else helmsman (the "helmsman as captain backup" rule). */
export function shipCommandHero(ship: ShipRuntime, units: Unit[]): Unit | null {
  return shipCaptainHero(ship, units) ?? shipHelmsmanHero(ship, units);
}

/** Any living hero aboard the ship (any card). Hero-less ships are DM/NPC ships. */
export function shipHasLivingHero(ship: ShipRuntime, units: Unit[]): boolean {
  return units.some(u =>
    !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
    && (u.currentUnitHp ?? 1) > 0,
  );
}

/** A living hero of this team is anywhere aboard. */
export function shipHasLivingHeroOfTeam(ship: ShipRuntime, units: Unit[], team: string): boolean {
  return units.some(u =>
    !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
    && u.team === team && (u.currentUnitHp ?? 1) > 0,
  );
}

/** Living heroes stationed on a card (no captain/helmsman fallback). */
export function shipHeroesOnCard(ship: ShipRuntime, units: Unit[], cardKey: string): Unit[] {
  return units.filter(u =>
    !u.isDeleted && u.isHero && u.attachedToShipId === ship.id
    && u.shipStationKey === cardKey
    && (u.currentUnitHp ?? 1) > 0,
  );
}

/** Living NPC crew assigned to a card (dead crew do not operate it). */
export function shipCardLivingCrew(ship: ShipRuntime, cardKey: string): number {
  const station = ship.stations?.[cardKey];
  return (station?.crewIds ?? []).filter(id => !ship.crewState?.[id]?.dead).length;
}

/** Operating crew on a card: living NPC crew + living heroes. */
export function shipCardCrewCount(ship: ShipRuntime, units: Unit[], cardKey: string): number {
  return shipCardLivingCrew(ship, cardKey) + shipHeroesOnCard(ship, units, cardKey).length;
}

/** A ship is piloted when at least one functional helm card has a living occupant. */
export function shipHasPilot(ship: ShipRuntime, units: Unit[]): boolean {
  const build = ship.snapshot?.build;
  if (!build) return false;
  const hits = new Map(shipHitCards(build).map(card => [card.key, card.tons]));
  const helmCards = shipStationCards(build, { boxState: ship.boxState }).filter(card => card.kind === 'helm');
  return helmCards.some(card => {
    if (cardRepairLockActive(ship.cardState, card.key)) return false;
    const tons = hits.get(card.key) ?? 0;
    const destroyed = tons > 0 && Number(ship.boxState?.[card.key] ?? 0) >= tons;
    return !destroyed && shipCardCrewCount(ship, units, card.key) > 0;
  });
}

/**
 * Heroes who pay an action for a card action: every living hero on the card.
 * With no hero on the card, the captain (or helmsman when no captain exists)
 * pays instead. Empty = nobody can afford the action.
 */
export function shipCardFunctionHeroes(ship: ShipRuntime, units: Unit[], cardKey: string): Unit[] {
  const onCard = shipHeroesOnCard(ship, units, cardKey);
  if (onCard.length > 0) return onCard;
  const commandHero = shipCommandHero(ship, units);
  return commandHero ? [commandHero] : [];
}

/**
 * The card leader: the highest-level living hero on the card, else null (the
 * card's NPC crew lead it). Card leader is independent of ship control.
 */
export function shipCardLeaderHero(ship: ShipRuntime, units: Unit[], cardKey: string): Unit | null {
  const heroes = shipHeroesOnCard(ship, units, cardKey);
  if (heroes.length === 0) return null;
  return [...heroes].sort((a, b) => (b.level ?? 0) - (a.level ?? 0))[0] ?? null;
}

/**
 * The side that clocks a card's crew auto-load: the card leader's team, else
 * the NPC crew team. A hero on the card still suppresses auto-load; the team is
 * only the timing source.
 */
export function shipCardLeaderTeam(ship: ShipRuntime, units: Unit[], cardKey: string): string | null {
  const leader = shipCardLeaderHero(ship, units, cardKey);
  return leader?.team ?? ship.crewTeam ?? null;
}

export function shipViewerAccess(
  ship: ShipRuntime,
  units: Unit[],
  myTeam: string | null,
  isGM: boolean,
): ShipViewerAccess {
  const build = ship.snapshot?.build;
  if (!build) {
    return isGM ? { ...EMPTY_ACCESS, revealAllCards: true, manageAllCards: true } : EMPTY_ACCESS;
  }

  const stationCards = shipStationCards(build, { boxState: ship.boxState });
  const present = shipPresentByCard(ship);
  const bridgeCards = functionalStationCards(
    ship,
    stationCards.filter(card => card.kind === 'bridge'),
  );
  const bridgeFull = bridgeCards.length > 0
    && bridgeCards.every(card => (present[card.key] ?? 0) >= card.crewRequired);

  const heroes = units.filter(u => !u.isDeleted && u.isHero && u.attachedToShipId === ship.id);
  const myHeroes = myTeam ? heroes.filter(u => u.team === myTeam) : [];
  const myStationKeys = Array.from(new Set(
    myHeroes.map(u => shipHeroCardKey(ship, u)).filter((key): key is string => !!key),
  ));

  const bridgeKeys = new Set(bridgeCards.map(card => card.key));
  const helmKeys = new Set(
    functionalStationCards(
      ship,
      stationCards.filter(card => card.kind === 'helm'),
    ).filter(card => !cardRepairLockActive(ship.cardState, card.key)).map(card => card.key),
  );
  const myCaptain = bridgeFull && myHeroes.some(u => u.shipStationKey && bridgeKeys.has(u.shipStationKey));
  const myHelmsman = myHeroes.some(u => u.shipStationKey && helmKeys.has(u.shipStationKey));
  const captainExists = bridgeFull && heroes.some(u => u.shipStationKey && bridgeKeys.has(u.shipStationKey));

  const revealAllCards = isGM || myCaptain || myHelmsman;
  const manageAllCards = isGM || myCaptain || (!captainExists && myHelmsman);

  return {
    revealAllCards,
    manageAllCards,
    visibleCardKeys: revealAllCards ? [] : myStationKeys,
    manageableCardKeys: manageAllCards ? [] : myStationKeys,
    bridgeFull,
    captainExists,
  };
}
