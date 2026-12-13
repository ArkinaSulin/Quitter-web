import { describe, expect, it } from 'vitest';
import {
  ramDamageDice,
  resolveShipWeaponDamage,
} from '@/packages/ships';

describe('ship weapon damage', () => {
  it('uses the authored Damage field', () => {
    expect(resolveShipWeaponDamage({ damage: '6d10' })).toBe('6d10');
    expect(resolveShipWeaponDamage({ damage: '' })).toBe('-');
  });
});

describe('ram damage dice', () => {
  it('rolls floor(effective mass / 10) dice with distance faces', () => {
    expect(ramDamageDice(40, 6)).toEqual({ count: 8, faces: 10, dice: '8d10' });
    expect(ramDamageDice(75, 3).dice).toBe('15d6');
  });

  it('clamps to the authored damage cap (default 16d10)', () => {
    expect(ramDamageDice(4, 0)).toEqual({ count: 1, faces: 1, dice: '1d1' });
    expect(ramDamageDice(500, 30)).toEqual({ count: 16, faces: 10, dice: '16d10' });
    expect(ramDamageDice(80, 5)).toEqual({ count: 16, faces: 10, dice: '16d10' });
    expect(ramDamageDice(100, 10, '8d8')).toEqual({ count: 8, faces: 8, dice: '8d8' });
  });
});
