import { describe, expect, it } from 'vitest';
import {
  applyShipCardEdit,
  shipHitCards,
  shipStationCards,
  shipWeaponCards,
  type ShipBuild,
  type ShipRuntime,
} from '@/packages/ships';

const COMPONENTS = [
  { id: 'deck', name: 'Deck', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
  { id: 'hull', name: 'Hull', mass: 1, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
] as ShipBuild['components'];

const WEAPON = {
  id: 'w1', name: 'Ballista', mass: 1, damage: '2d10', minRange: 0, range: 3, maxRange: 10,
  reloadSteps: 2, numberOfAttacks: 1, grapple: false, ramType: 'none', dt: 15, crew: 2,
  cost: 500, ammoCost: 1, magicDimension: 0, shape: 'circle', savingThrow: 'Dex', saveDC: 10,
  onSaveHalfOrNeg: true, maxTargets: 1, ac: 10,
} as any;

const W0 = 'weapon:row:0';
const W1 = 'weapon:row:1';
const HELM = 'component:helm';

function build(): ShipBuild {
  return {
    components: COMPONENTS,
    weaponsCatalog: [WEAPON],
    armor: { id: 'wood', name: 'wood', massPct: 0, ac: 15, hpMult: 1 },
    totalMass: 20,
    helm: 1,
    commandBridge: 0,
    sails: 0,
    rudders: 0,
    reinforcement: 0,
    cargoArea: 0,
    templateComponents: [],
    templateWeapons: [{ id: 'row', weaponId: 'w1', count: 2 }],
    deckLayout: {
      version: 2,
      bow: [{ cardKey: W0 }, { cardKey: W1 }],
      stern: [],
      port: [],
      body: [[{ cardKey: HELM }, { cardKey: 'component:deck' }]],
      starboard: [],
    },
  } as unknown as ShipBuild;
}

function ship(): ShipRuntime {
  const b = build();
  return {
    id: 's1',
    name: 'Gunboat',
    serialNumber: 1,
    snapshot: { build: b, template: {}, stats: { totalMass: 20 } } as any,
    boxState: { [W0]: 1, [HELM]: 1 },
    cardState: {
      [W0]: { turn: 2, step: 0, stepsUsed: 0, repairLockTurn: 2 },
      [HELM]: { turn: 2, step: 1, stepsUsed: 1, jammed: true, spellSlotsUsed: 3 },
    },
    reload: { [W0]: { progress: 1, armed: false } },
  } as unknown as ShipRuntime;
}

describe('DM runtime card edit', () => {
  it('edits only the clicked weapon card and updates reload/arcs/box state', () => {
    const result = applyShipCardEdit(ship(), W0, {
      name: 'Heavy Ballista',
      tons: 2,
      ac: 12,
      dt: 18,
      crewRequired: 3,
      destroyed: 0,
      weapon: {
        damage: '4d10',
        reloadSteps: 3,
        reloadProgress: 2,
        minRange: 1,
        range: 5,
        maxRange: 12,
        numberOfAttacks: 2,
        maxTargets: 4,
        grapple: true,
        ramType: 'piercing',
        arcs: ['bow', 'stern'],
      },
    });
    expect(result).not.toBeNull();
    const cards = shipWeaponCards(result!.snapshot.build);
    const edited = cards.find(c => c.key === W0)!;
    const untouched = cards.find(c => c.key === W1)!;
    expect(edited.weapon.name).toBe('Heavy Ballista');
    expect(edited.weapon.damage).toBe('4d10');
    expect(edited.weapon.reloadSteps).toBe(3);
    expect(edited.weapon.numberOfAttacks).toBe(2);
    expect(edited.weapon.maxTargets).toBe(4);
    expect(edited.weapon.grapple).toBe(true);
    expect(edited.weapon.ramType).toBe('piercing');
    expect(edited.tons).toBe(2);
    expect(edited.arcs).toEqual(['bow', 'stern']);
    // The other card sharing the same weapon row keeps the original spec.
    expect(untouched.weapon.name).toBe('Ballista');
    expect(untouched.weapon.damage).toBe('2d10');
    expect(untouched.tons).toBe(1);
    expect(untouched.arcs).toEqual(['bow']);

    expect(result!.reload[W0]).toEqual({ progress: 2, armed: false });
    expect(result!.boxState[W0]).toBeUndefined();
    expect(result!.cardState[W0].repairLockTurn).toBeUndefined();

    const hit = shipHitCards(result!.snapshot.build).find(c => c.key === W0)!;
    expect(hit.name).toBe('Heavy Ballista');
    expect(hit.tons).toBe(2);
    expect(hit.ac).toBe(12);
    expect(hit.dt).toBe(18);
    const station = shipStationCards(result!.snapshot.build, { boxState: result!.boxState })
      .find(c => c.key === W0)!;
    expect(station.crewRequired).toBe(3);
  });

  it('edits a component card and can restore full (clears repair lock and jam)', () => {
    const input = ship();
    const result = applyShipCardEdit(input, HELM, {
      name: 'Great Helm',
      tons: 2,
      ac: 14,
      dt: 16,
      crewRequired: 2,
      destroyed: 0,
      clearJam: true,
    });
    expect(result).not.toBeNull();
    const hit = shipHitCards(result!.snapshot.build).find(c => c.key === HELM)!;
    expect(hit).toMatchObject({ name: 'Great Helm', tons: 2, ac: 14, dt: 16 });
    const station = shipStationCards(result!.snapshot.build, { boxState: result!.boxState })
      .find(c => c.key === HELM)!;
    expect(station.name).toBe('Great Helm');
    expect(station.crewRequired).toBe(2);
    expect(result!.boxState[HELM]).toBeUndefined();
    expect(result!.cardState[HELM].jammed).toBeUndefined();
    // Cumulative Helm spell-slot counter is preserved by the admin edit.
    expect(result!.cardState[HELM].spellSlotsUsed).toBe(3);
  });
});
