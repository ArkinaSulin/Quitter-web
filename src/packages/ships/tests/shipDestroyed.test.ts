import { describe, expect, it } from 'vitest';
import { ShipBuild } from '@/packages/ships/lib/shipStats';
import { ShipSnapshot, shipCardStepsRemaining, shipDeckCardKey, shipHullCardKey, shipIsDestroyed } from '@/packages/ships/lib/shipRuntime';
import { ShipComponent } from '@/types/ship';

const COMPONENTS: ShipComponent[] = [
  { id: 'hull', name: 'Hull', mass: 0, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'deck', name: 'Deck', mass: 0, crew: 0, cost: 0, hittable: true, builtIn: true, canCombine: true, dt: 15 },
  { id: 'helm', name: 'Helm', mass: 1, crew: 1, cost: 0, hittable: true, builtIn: true, canCombine: false, dt: 15 },
];

function build(totalMass: number): ShipBuild {
  return {
    armor: { id: 'wood', name: 'wood', massPct: 0, ac: 15, hpMult: 1 },
    components: COMPONENTS,
    weaponsCatalog: [],
    totalMass,
    helm: 1,
    commandBridge: 0,
    sails: 1,
    rudders: 1,
    reinforcement: 0,
    cargoArea: 1,
    templateComponents: [],
    templateWeapons: [],
    deckLayout: {
      version: 2,
      bow: [],
      stern: [],
      port: [],
      starboard: [],
      body: [[{ cardKey: 'component:hull' }], [{ cardKey: 'component:deck' }]],
    },
  };
}

function snapshot(b: ShipBuild): ShipSnapshot {
  return { template: {} as any, build: b, stats: {} as any };
}

describe('destroyed ship state', () => {
  it('is destroyed when every hull box is gone, but not when only the Deck is gone', () => {
    const s = snapshot(build(20));
    const hullKey = shipHullCardKey(build(20))!;
    expect(hullKey).toBe('component:hull');
    expect(shipIsDestroyed(s, { [hullKey]: 1 }, 50)).toBe(false);
    expect(shipIsDestroyed(s, { [hullKey]: 2 }, 50)).toBe(true); // totalMass 20 -> 2 hull boxes
    // Damage on the Deck alone never destroys.
    expect(shipIsDestroyed(s, { 'component:deck': 1 }, 50)).toBe(false);
  });

  it('is destroyed at 0 HP and returns when HP is restored', () => {
    const s = snapshot(build(20));
    expect(shipIsDestroyed(s, {}, 0)).toBe(true);
    expect(shipIsDestroyed(s, {}, 40)).toBe(false);
  });

  it('zeroes every card but the Hull at 0 HP, and zeroes the Hull too when the hull is gone', () => {
    const s = snapshot(build(20));
    // HP 0 with the Hull intact: only the Hull repair station keeps its steps.
    const adrift = { snapshot: s, boxState: {}, shipHp: 0, cardState: {} };
    expect(shipCardStepsRemaining(adrift, 'component:helm', 3)).toBe(0);
    expect(shipCardStepsRemaining(adrift, 'weapon:bow:0', 3)).toBe(0);
    expect(shipCardStepsRemaining(adrift, 'component:hull', 3)).toBe(5);
    // Hull 0 boxes: even the Hull loses its step; only a dry dock can restore it.
    const wreck = { snapshot: s, boxState: { 'component:hull': 2 }, shipHp: 0, cardState: {} };
    expect(shipCardStepsRemaining(wreck, 'component:hull', 3)).toBe(0);
    expect(shipCardStepsRemaining(wreck, 'weapon:bow:0', 3)).toBe(0);
    const restored = { snapshot: s, boxState: {}, shipHp: 40, cardState: {} };
    expect(shipCardStepsRemaining(restored, 'component:helm', 3)).toBe(5);
    expect(shipCardStepsRemaining(restored, 'weapon:bow:0', 3)).toBe(5);
  });

  it('has no Deck card when the hull allocation is only one point', () => {
    const small = build(9); // hull allocation rounds to 1 -> hull 1 / deck 0
    expect(shipDeckCardKey(small)).toBeNull();
    expect(shipHullCardKey(small)).toBe('component:hull');
  });
});
