import { describe, expect, it } from 'vitest';
import {
  SHIP_DRIFT_COLLISION_DC,
  shipCanDrift,
  shipDriftHexes,
  shipDriftSpeed,
  shipDriftStepRemaining,
  type ShipRuntime,
} from '@/packages/ships';

function bareShip(overrides: Partial<ShipRuntime> = {}): ShipRuntime {
  return {
    id: 's1',
    name: 'Gunboat',
    hex: { q: 0, r: 0, s: 0 },
    facing: 0,
    shipHp: 100,
    snapshot: null,
    boxState: {},
    isDeleted: false,
    hidden: false,
    declaredRound: 1,
    declaredSpeed: 8,
    lastSpeed: 5,
    speedSpent: 0,
    crewTeam: 'blue',
    stations: {},
    crewState: {},
    ...overrides,
  } as ShipRuntime;
}

describe('helmless drift helpers', () => {
  it('uses the current-round declared speed, else last speed', () => {
    expect(shipDriftSpeed({ declaredRound: 2, declaredSpeed: 8, lastSpeed: 5 }, 1, 2)).toBe(8);
    expect(shipDriftSpeed({ declaredRound: 1, declaredSpeed: 8, lastSpeed: 5 }, 1, 2)).toBe(5);
  });

  it('splits last speed across the 5 wildspace steps and subtracts speedSpent', () => {
    const ship = bareShip({ declaredRound: 2, declaredSpeed: 8, lastSpeed: 8, speedSpent: 1 });
    // splitSpeedAcrossSteps(8) = [2,1,2,1,2]
    expect(shipDriftStepRemaining(ship, 1, 2)).toBe(1);
    expect(shipDriftStepRemaining(ship, 2, 2)).toBe(0);
    expect(shipDriftStepRemaining(ship, 3, 2)).toBe(1);
  });

  it('returns straight-line hexes along current facing only', () => {
    expect(shipDriftHexes({ q: 0, r: 0, s: 0 }, 0, 2).map(h => `${h.q},${h.r}`)).toEqual(['1,0', '2,0']);
    expect(shipDriftHexes({ q: 0, r: 0, s: 0 }, 6, 1).map(h => `${h.q},${h.r}`)).toEqual(['1,0']);
  });

  it('marks alive, visible, piloted-less ships as driftable', () => {
    expect(shipCanDrift(bareShip(), [])).toBe(true);
    expect(shipCanDrift(bareShip({ hidden: true }), [])).toBe(false);
    expect(shipCanDrift(bareShip({ isDeleted: true }), [])).toBe(false);
    expect(shipCanDrift(bareShip({ shipHp: 0 }), [])).toBe(false);
  });

  it('uses a flat DC 9 collision check (d20 9-20 = 60%)', () => {
    expect(SHIP_DRIFT_COLLISION_DC).toBe(9);
  });
});
