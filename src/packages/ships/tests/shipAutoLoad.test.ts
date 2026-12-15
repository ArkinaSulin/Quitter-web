import { describe, expect, it } from 'vitest';
import type { Unit } from '@/types/gameProtocol';
import {
  planShipAutoLoad,
  setCardRepairLock,
  type ShipBuild,
  type ShipRuntime,
  type ShipWeaponReloadState,
} from '@/packages/ships';

const COMPONENTS = [
  { id: 'deck', name: 'Deck', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
] as ShipBuild['components'];

function weapon(id: string, reloadSteps: number, crew: number, name = 'Ballista') {
  return {
    id,
    name,
    mass: 1,
    damage: '2d10',
    minRange: 0,
    range: 3,
    maxRange: 10,
    reloadSteps,
    maxTargets: 1,
    numberOfAttacks: 1,
    grapple: false,
    ramType: 'none' as const,
    magicDimension: 0,
    shape: 'circle',
    savingThrow: 'Dex',
    saveDC: 10,
    onSaveHalfOrNeg: true,
    dt: 15,
    crew,
    cost: 500,
    ammoCost: 1,
  } as any;
}

const WEAPON_CARD = 'weapon:row:0';

function build(reloadSteps = 2, crew = 2, name = 'Ballista'): ShipBuild {
  return {
    components: COMPONENTS,
    weaponsCatalog: [weapon('w1', reloadSteps, crew, name)],
    armor: { id: 'wood', name: 'wood', massPct: 0, ac: 15, hpMult: 1 },
    totalMass: 20,
    helm: 1,
    commandBridge: 0,
    sails: 1,
    rudders: 1,
    reinforcement: 0,
    cargoArea: 0,
    templateComponents: [],
    templateWeapons: [{ id: 'row', weaponId: 'w1', count: 1 }],
    deckLayout: {
      version: 2,
      bow: [{ cardKey: WEAPON_CARD }],
      stern: [],
      port: [],
      body: [[{ cardKey: 'component:helm' }, { cardKey: 'component:deck' }]],
      starboard: [],
    },
  } as unknown as ShipBuild;
}

function makeShip(overrides: Partial<ShipRuntime> = {}, reloadSteps = 2, crew = 2, name = 'Ballista'): ShipRuntime {
  return {
    id: 's1',
    name: 'Gunboat',
    serialNumber: 1,
    crewTeam: 'blue',
    shipHp: 100,
    isDeleted: false,
    snapshot: { build: build(reloadSteps, crew, name) } as ShipRuntime['snapshot'],
    boxState: {},
    stations: {
      [WEAPON_CARD]: { crewIds: ['c1', 'c2'], heroId: undefined, heroIds: [] },
    } as ShipRuntime['stations'],
    crewState: { c1: { dead: false }, c2: { dead: false } } as unknown as ShipRuntime['crewState'],
    reload: {},
    cardState: {},
    ...overrides,
  } as ShipRuntime;
}

function hero(id: string, actionsAvailable: number, team = 'red', cardKey = WEAPON_CARD): Unit {
  return {
    id,
    unitName: id === 'h1' ? 'Aria' : id,
    isHero: true,
    isDeleted: false,
    attachedToShipId: 's1',
    shipStationKey: cardKey,
    team,
    level: 3,
    actionsAvailable,
    currentUnitHp: 10,
  } as Unit;
}

const ALLIANCES = { blue: 'enemy', red: 'friendly' } as const;
const RED = 'friendly' as const;
const BLUE = 'enemy' as const;

describe('planShipAutoLoad - wildspace', () => {
  it('crew weapon spends its unused card step to load one step', () => {
    const ship = makeShip();
    const plan = planShipAutoLoad({
      ships: [ship],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(plan.shipCardState.s1[WEAPON_CARD].stepsUsed).toBe(1);
    expect(plan.shipReload.s1[WEAPON_CARD]).toEqual({ progress: 1, armed: false });
    expect(plan.heroActionsSpent).toEqual({});
    expect(plan.messages).toEqual(['Gunboat A crew auto-loaded Ballista +1 (1/2) - 1 card step']);
  });

  it('does not load twice in one step but loads again next step', () => {
    const ship = makeShip();
    const first = planShipAutoLoad({
      ships: [ship],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    const usedShip = makeShip({
      cardState: first.shipCardState.s1,
      reload: first.shipReload.s1,
    });
    const sameStep = planShipAutoLoad({
      ships: [usedShip],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(sameStep.events).toEqual([]);
    const nextStep = planShipAutoLoad({
      ships: [usedShip],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 2,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(nextStep.shipReload.s1[WEAPON_CARD]).toEqual({ progress: 2, armed: true });
    expect(nextStep.messages).toEqual(['Gunboat A crew auto-loaded Ballista +1 (armed) - 1 card step']);
  });

  it('hero weapon loads only when the hero spent zero actions this step', () => {
    // Step 1: an idle hero starts with 5 actions and pays 1 action + 1 card step.
    const idleShip = makeShip();
    const idle = planShipAutoLoad({
      ships: [idleShip],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(idle.heroActionsSpent).toEqual({ h1: 1 });
    expect(idle.shipCardState.s1[WEAPON_CARD].stepsUsed).toBe(1);
    expect(idle.shipReload.s1[WEAPON_CARD]).toEqual({ progress: 1, armed: false });
    expect(idle.messages).toEqual(['Aria auto-loaded Ballista +1 (1/2) - 1 action']);

    // Same step start (5) with one action spent -> no auto-load.
    const busy = planShipAutoLoad({
      ships: [makeShip()],
      units: [hero('h1', 4)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(busy.events).toEqual([]);

    // Step 2 starts with 4 actions; 4 means idle, 3 means one was spent.
    const step2 = planShipAutoLoad({
      ships: [makeShip()],
      units: [hero('h1', 4)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 2,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(step2.heroActionsSpent).toEqual({ h1: 1 });
  });

  it('requires full crew, an unused step, and an unlocked card', () => {
    // Hero alone on a crew-2 weapon: no full crew.
    const shortCrewShip = makeShip({
      stations: { [WEAPON_CARD]: { crewIds: [], heroIds: [], heroId: undefined } } as any,
    });
    const shortCrew = planShipAutoLoad({
      ships: [shortCrewShip],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(shortCrew.events).toEqual([]);

    // Card already acted this ship step.
    const usedStep = planShipAutoLoad({
      ships: [makeShip({
        cardState: { [WEAPON_CARD]: { turn: 1, step: 1, stepsUsed: 1 } },
      })],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(usedStep.events).toEqual([]);

    // Repaired from destroyed this turn -> locked until next turn.
    const lockedState = setCardRepairLock({}, WEAPON_CARD, 1);
    const locked = planShipAutoLoad({
      ships: [makeShip({ cardState: lockedState })],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(locked.events).toEqual([]);
  });

  it('skips armed, destroyed, and other-side cards and the declaration step', () => {
    const armed = planShipAutoLoad({
      ships: [makeShip({ reload: { [WEAPON_CARD]: { progress: 2, armed: true } } })],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(armed.events).toEqual([]);

    const destroyed = planShipAutoLoad({
      ships: [makeShip({ boxState: { [WEAPON_CARD]: 1 } })],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(destroyed.events).toEqual([]);

    const otherSide = planShipAutoLoad({
      ships: [makeShip()],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(otherSide.events).toEqual([]);

    const declaration = planShipAutoLoad({
      ships: [makeShip()],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'wildspace',
      step: 0,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(declaration.events).toEqual([]);
  });
});

describe('planShipAutoLoad - atmosphere', () => {
  it('a hero spends all remaining actions loading, capped by card steps and reload', () => {
    const full = planShipAutoLoad({
      ships: [makeShip({}, 3, 2)],
      units: [hero('h1', 4)],
      alliances: ALLIANCES as any,
      mode: 'atmosphere',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(full.heroActionsSpent).toEqual({ h1: 3 });
    expect(full.shipCardState.s1[WEAPON_CARD].stepsUsed).toBe(3);
    expect(full.shipReload.s1[WEAPON_CARD]).toEqual({ progress: 3, armed: true });
    expect(full.messages).toEqual(['Aria auto-loaded Ballista +3 (armed) - 3 actions']);

    const partial = planShipAutoLoad({
      ships: [makeShip({}, 2, 2)],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'atmosphere',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(partial.heroActionsSpent).toEqual({ h1: 2 });
    expect(partial.messages).toEqual(['Aria auto-loaded Ballista +2 (armed) - 2 actions']);

    const cardCapped = planShipAutoLoad({
      ships: [makeShip({ cardState: { [WEAPON_CARD]: { turn: 1, step: 1, stepsUsed: 4 } } })],
      units: [hero('h1', 5)],
      alliances: ALLIANCES as any,
      mode: 'atmosphere',
      step: 1,
      turn: 1,
      endingAlliance: RED,
      heroActionsPerTurn: 5,
    });
    expect(cardCapped.heroActionsSpent).toEqual({ h1: 1 });
    expect(cardCapped.messages).toEqual(['Aria auto-loaded Ballista +1 (1/2) - 1 action']);
  });

  it('crew weapons spend all unused card steps loading', () => {
    const plan = planShipAutoLoad({
      ships: [makeShip({
        cardState: { [WEAPON_CARD]: { turn: 1, step: 1, stepsUsed: 1 } },
        reload: { [WEAPON_CARD]: { progress: 0, armed: false } as ShipWeaponReloadState },
      }, 3, 2)],
      units: [],
      alliances: ALLIANCES as any,
      mode: 'atmosphere',
      step: 1,
      turn: 1,
      endingAlliance: BLUE,
      heroActionsPerTurn: 5,
    });
    expect(plan.shipCardState.s1[WEAPON_CARD].stepsUsed).toBe(4);
    expect(plan.shipReload.s1[WEAPON_CARD]).toEqual({ progress: 3, armed: true });
    expect(plan.messages).toEqual(['Gunboat A crew auto-loaded Ballista +3 (armed) - 3 card steps']);
  });
});
