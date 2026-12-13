import { describe, expect, it } from 'vitest';
import type { Unit } from '@/types/gameProtocol';
import type { PlacedShip } from '@/packages/world';
import { HEX_SIZE } from '@/packages/world';
import { hexToPixel } from '@/hooks/useHexGrid';
import { screenshotWorldBounds } from './screenshotBounds';

function unit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit',
    unitName: 'Unit',
    hex: { q: 0, r: 0, s: 0 },
    facing: 0,
    isDeleted: false,
    hidden: false,
    attachedToUnitId: null,
    attachedToShipId: null,
    sizeCategory: 100,
    ...overrides,
  } as Unit;
}

function ship(overrides: Partial<PlacedShip> = {}): PlacedShip {
  return {
    id: 'ship',
    templateId: 'template',
    name: 'Ship',
    role: null,
    imageUrl: 'ship.png',
    keelLength: 100,
    imageOffsetY: 0,
    hex: { q: 0, r: 0, s: 0 },
    facing: 0,
    hidden: false,
    ...overrides,
  };
}

describe('screenshotWorldBounds', () => {
  it('includes a ship even when there are no units', () => {
    const bounds = screenshotWorldBounds({ units: [], ships: [ship()], shipAspect: () => 2 });
    expect(bounds).not.toBeNull();
    expect(bounds!.minX).toBeLessThan(0);
    expect(bounds!.maxX).toBeGreaterThan(0);
  });

  it('unions a unit and a distant ship', () => {
    const shipPos = hexToPixel({ q: 10, r: 0, s: -10 }, HEX_SIZE);
    const bounds = screenshotWorldBounds({
      units: [unit()],
      ships: [ship({ hex: { q: 10, r: 0, s: -10 } })],
      shipAspect: () => 2,
      padding: 0,
    });
    expect(bounds).not.toBeNull();
    expect(bounds!.maxX).toBeGreaterThanOrEqual(shipPos.x);
    expect(bounds!.minX).toBeLessThan(0);
  });

  it('ignores deleted, hidden and boarded units', () => {
    expect(screenshotWorldBounds({
      units: [
        unit({ id: 'deleted', isDeleted: true }),
        unit({ id: 'hidden', hidden: true }),
        unit({ id: 'boarded', attachedToShipId: 'ship' }),
      ],
      ships: [ship({ hidden: true })],
    })).toBeNull();
  });

  it('ignores hidden ships and ships without images', () => {
    expect(screenshotWorldBounds({ units: [], ships: [ship({ hidden: true })] })).toBeNull();
    expect(screenshotWorldBounds({ units: [], ships: [ship({ imageUrl: '' })] })).toBeNull();
  });

  it('includes an attached hero only when its host is visible', () => {
    const host = unit({ id: 'host' });
    const hero = unit({ id: 'hero', attachedToUnitId: 'host', attachedPosition: 'front' });
    const withHero = screenshotWorldBounds({ units: [host, hero], ships: [], padding: 0 });
    expect(withHero).not.toBeNull();

    const hiddenHost = unit({ id: 'host', hidden: true });
    const hiddenHostHero = unit({ id: 'hero', attachedToUnitId: 'host', attachedPosition: 'front' });
    expect(screenshotWorldBounds({ units: [hiddenHost, hiddenHostHero], ships: [] })).toBeNull();
  });

  it('returns null with no visible tokens', () => {
    expect(screenshotWorldBounds({ units: [], ships: [] })).toBeNull();
  });

  it('adds padding around the token union', () => {
    const noPad = screenshotWorldBounds({ units: [unit()], ships: [], padding: 0 });
    const padded = screenshotWorldBounds({ units: [unit()], ships: [], padding: 250 });
    expect(padded).not.toBeNull();
    expect(padded!.minX).toBeLessThan(noPad!.minX);
    expect(padded!.maxY).toBeGreaterThan(noPad!.maxY);
  });
});
