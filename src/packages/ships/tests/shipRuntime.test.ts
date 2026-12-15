import { describe, expect, it } from 'vitest';
import { clearRepairLocks, createDefaultDeckLayout, shipCanSpendCardStep, setCardRepairLock, shipRowFromParts, helmTurnWindowActive, EMPTY_HELM_TURN_WINDOW } from '@/packages/ships';
import type { ShipTemplate } from '@/types/ship';

const template: ShipTemplate = {
  id: 't1',
  name: 'Test ship',
  role: null,
  armorId: 'wood',
  totalMass: 20,
  helm: 1,
  commandBridge: 0,
  sails: 1,
  rudders: 1,
  reinforcement: 0,
  weaponCapacity: 0,
  deckLayout: createDefaultDeckLayout(),
  reinforcements: [],
  weaponArcs: {},
  atmosphericSpeed: 6,
  damageThreshold: 15,
  imageUrl: '',
  keelLength: 100,
  imageOffsetY: 0,
  cargoArea: 0,
  optionalComponents: [],
  weapons: [],
  crews: [],
  manifest: [],
  createdAt: '',
  updatedAt: '',
};

const base = {
  id: 's1',
  scenarioId: 'sc1',
  template,
  build: {} as any,
  stats: { shipHp: 100 } as any,
  hex: { q: 0, r: 0, s: 0 },
};

describe('shipRowFromParts elevation', () => {
  it('keeps the legacy ground default', () => {
    expect(shipRowFromParts(base).elevation).toBe(0);
  });

  it('uses the atmosphere start altitude supplied by the placement path', () => {
    expect(shipRowFromParts({ ...base, elevation: 10 }).elevation).toBe(10);
  });

  it('clamps negative values and rounds', () => {
    expect(shipRowFromParts({ ...base, elevation: -10 }).elevation).toBe(0);
    expect(shipRowFromParts({ ...base, elevation: 20.6 }).elevation).toBe(21);
  });
});

describe('shipCanSpendCardStep repair lock', () => {
  it('blocks a card repaired from destroyed for the rest of the turn', () => {
    const ship = {
      snapshot: null,
      boxState: {},
      shipHp: 100,
      cardState: setCardRepairLock({}, 'weapon:row:0', 2),
    };
    expect(shipCanSpendCardStep(ship, 'weapon:row:0', 2, 1, 'wildspace')).toBe(false);
    expect(shipCanSpendCardStep(ship, 'weapon:row:0', 2, 1, 'atmosphere')).toBe(false);
    const cleared = { ...ship, cardState: clearRepairLocks(ship.cardState) };
    expect(shipCanSpendCardStep(cleared, 'weapon:row:0', 2, 1, 'wildspace')).toBe(true);
  });
});

describe('helmTurnWindowActive', () => {
  const window = { turn: 3, step: 2, hex: '1,-1' };

  it('needs the same hex and alliance turn', () => {
    expect(helmTurnWindowActive(window, 3, 2, '1,-1', 'atmosphere')).toBe(true);
    expect(helmTurnWindowActive(window, 4, 2, '1,-1', 'atmosphere')).toBe(false);
    expect(helmTurnWindowActive(window, 3, 2, '2,-1', 'atmosphere')).toBe(false);
    expect(helmTurnWindowActive(EMPTY_HELM_TURN_WINDOW, 3, 2, '', 'atmosphere')).toBe(false);
  });

  it('also needs the same ship step in wildspace', () => {
    expect(helmTurnWindowActive(window, 3, 2, '1,-1', 'wildspace')).toBe(true);
    expect(helmTurnWindowActive(window, 3, 3, '1,-1', 'wildspace')).toBe(false);
    // Atmosphere ignores the step.
    expect(helmTurnWindowActive(window, 3, 3, '1,-1', 'atmosphere')).toBe(true);
  });
});
