import { describe, expect, it } from 'vitest';
import {
  displayedShipSpeed,
  missingDeclarationShips,
  shipEligibleForDeclaration,
  shipIsFirstDeclaration,
  shipNeedsDeclaration,
} from '@/packages/ships';

function ship(overrides: Record<string, unknown> = {}) {
  return {
    isDeleted: false,
    hidden: false,
    hex: { q: 0, r: 0, s: 0 },
    snapshot: { stats: { hp: 10 } },
    boxState: {},
    shipHp: 10,
    declaredRound: 0,
    declaredSpeed: 0,
    lastSpeed: 5,
    ...overrides,
  } as any;
}

describe('ship declaration helpers', () => {
  it('excludes deleted, hidden, off-grid and destroyed ships', () => {
    expect(shipEligibleForDeclaration(ship())).toBe(true);
    expect(shipEligibleForDeclaration(ship({ isDeleted: true }))).toBe(false);
    expect(shipEligibleForDeclaration(ship({ hidden: true }))).toBe(false);
    expect(shipEligibleForDeclaration(ship({ hex: null }))).toBe(false);
    expect(shipEligibleForDeclaration(ship({ shipHp: 0 }))).toBe(false);
  });

  it('treats speed 0 as a valid assignment', () => {
    expect(shipNeedsDeclaration(ship({ declaredRound: 3, declaredSpeed: 0 }), 3)).toBe(false);
    expect(shipNeedsDeclaration(ship({ declaredRound: 2 }), 3)).toBe(true);
  });

  it('lists missing ships for the End Declaration message', () => {
    const ships = [ship({ id: 'a', declaredRound: 3 }), ship({ id: 'b' })];
    expect(missingDeclarationShips(ships, 3).map(s => s.id)).toEqual(['b']);
  });

  it('flags the first-ever declaration', () => {
    expect(shipIsFirstDeclaration(ship())).toBe(true);
    expect(shipIsFirstDeclaration(ship({ declaredRound: 1, lastSpeed: 7 }))).toBe(false);
    // A first declaration stores -1 until the next round boundary so a
    // re-declaration in the same round still allows any 0-12.
    expect(shipIsFirstDeclaration(ship({ declaredRound: 1, lastSpeed: -1 }))).toBe(true);
  });

  it('shows last speed during the declaration step and the new speed at step 1', () => {
    const declared = ship({ declaredRound: 4, declaredSpeed: 9, lastSpeed: 5 });
    expect(displayedShipSpeed(declared, 0, 4)).toBe(5);
    expect(displayedShipSpeed(declared, 1, 4)).toBe(9);
    expect(displayedShipSpeed(ship(), 0, 4)).toBeNull();
  });
});
