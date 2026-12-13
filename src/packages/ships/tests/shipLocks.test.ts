import { describe, expect, it } from 'vitest';
import {
  addShipLock,
  parseShipLocks,
  shipIncomingLocks,
  shipIsLocked,
  shipLockPartners,
  withoutLocksTargeting,
  withoutPiercingLocks,
} from '@/packages/ships';

function ship(id: string, locks: { targetShipId: string; kind: 'piercing' | 'grapple' }[] = []) {
  return { id, locks, isDeleted: false } as any;
}

describe('ship pair locks', () => {
  it('derives incoming locks from the locker outgoing edges', () => {
    const a = ship('a', [{ targetShipId: 'b', kind: 'piercing' }]);
    const b = ship('b');
    expect(shipIncomingLocks(b, [a, b])).toEqual([{ ship: a, kind: 'piercing' }]);
    expect(shipIsLocked(b, [a, b])).toBe(true);
  });

  it('lets a ship have several outgoing and incoming locks', () => {
    const a = ship('a');
    const b = ship('b', [{ targetShipId: 'a', kind: 'grapple' }]);
    const c = ship('c', [{ targetShipId: 'a', kind: 'piercing' }]);
    const partners = shipLockPartners(a, [a, b, c]);
    expect(partners.map(p => `${p.ship.id}:${p.direction}`).sort()).toEqual([
      'b:incoming',
      'c:incoming',
    ]);
  });

  it('adds idempotent pair edges and filters by kind/target', () => {
    const a = ship('a');
    const one = addShipLock(a, 'b', 'piercing');
    const two = addShipLock({ ...a, locks: one }, 'b', 'piercing');
    expect(two).toHaveLength(1);
    expect(withoutPiercingLocks({ ...a, locks: two })).toEqual([]);
    const mixed = [
      { targetShipId: 'b', kind: 'piercing' as const },
      { targetShipId: 'c', kind: 'grapple' as const },
    ];
    expect(withoutLocksTargeting({ ...a, locks: mixed }, 'b')).toEqual([
      { targetShipId: 'c', kind: 'grapple' },
    ]);
  });

  it('sanitizes stored lock edges', () => {
    expect(parseShipLocks([
      { targetShipId: 'b', kind: 'piercing' },
      { targetShipId: 'b', kind: 'piercing' },
      { targetShipId: '', kind: 'grapple' },
      { targetShipId: 'c', kind: 'nope' },
    ])).toEqual([{ targetShipId: 'b', kind: 'piercing' }]);
  });
});
