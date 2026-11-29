import { describe, it, expect } from 'vitest';
import { hexStructureAttackKind, resolveHexStructureAttack, isAttackableHexStructure } from '@/packages/combat/lib/structureCombat';
import { StructureTemplate, StructureInstance } from '@/types/structure';
import { Hex, Unit, Formation } from '@/types/gameProtocol';

const h = (q: number, r: number): Hex => ({ q, r, s: -q - r });

const at = (hex: Hex, over: Partial<Pick<Unit, 'facing' | 'currentFormation' | 'isHero'>> = {}) =>
  ({ hex, facing: 0, currentFormation: 'Open Order', isHero: false, ...over });

const form = (meleeArcs: string[]): Formation =>
  ({ melee_target_arcs: meleeArcs, ranged_target_arcs: ['front', 'flank', 'rear'] } as unknown as Formation);

const template = (over: Partial<StructureTemplate> = {}): StructureTemplate => ({
  id: 't', name: 'Gate Tower', description: '', anchor: 'hex', color: '#fff', imageUrl: '',
  battlement: false,
  barricade: false,
  sinWave: false,
  ladder: false,
  hexBorder: true,
  mpClimbUp: 2, mpClimbDown: 4, mpMountedUp: -1, mpMountedDown: 4,
  doorHp: 30, ac: 10, maxHp: 100, dt: 15, modifiers: [], createdAt: '', updatedAt: '',
  ...over,
});

const bow = { damageDice: '1d6', range: 4, maxRange: 8 };
const sword = { damageDice: '1d8', range: 1, maxRange: 1 };
const fixed = (v: number) => () => Math.min(0.999, (v - 1) / 6); // 1d6 -> v (for v=1..6)

describe('hexStructureAttackKind', () => {
  it('melee at adjacency, ranged within weapon band, null otherwise', () => {
    const t = h(3, 0);
    expect(hexStructureAttackKind(at(h(2, 0)), t, sword)).toBe('melee');
    expect(hexStructureAttackKind(at(h(1, 0)), t, bow)).toBe('ranged'); // dist 2
    expect(hexStructureAttackKind(at(h(1, 0)), t, sword)).toBeNull(); // melee weapon out of reach
    expect(hexStructureAttackKind(at(h(-6, 0)), t, bow)).toBeNull(); // dist 9 > maxRange 8
  });

  it('melee is gated by the universal attack arc (normal = front only)', () => {
    const t = h(3, 0);
    // From (2,0) the structure lies toward (3,0) (direction index 0); front at facing 2.
    expect(hexStructureAttackKind(at(h(2, 0), { facing: 2 }), t, sword, form(['front']))).toBe('melee');
    expect(hexStructureAttackKind(at(h(2, 0), { facing: 5 }), t, sword, form(['front']))).toBeNull(); // back to it
    // Scattered reaches all around; Routed cannot strike.
    expect(hexStructureAttackKind(at(h(2, 0), { facing: 5, currentFormation: 'Scattered' }), t, sword, form(['front', 'flank', 'rear']))).toBe('melee');
    expect(hexStructureAttackKind(at(h(2, 0), { facing: 2, currentFormation: 'Routed' }), t, sword, form(['front', 'flank', 'rear']))).toBeNull();
  });
});

describe('isAttackableHexStructure', () => {
  it('true with a standing door or destructible HP', () => {
    expect(isAttackableHexStructure(template(), { templateId: 't' })).toBe(true); // door 30
    expect(isAttackableHexStructure(template({ doorHp: 0, maxHp: 50 }), { templateId: 't' })).toBe(true);
    expect(isAttackableHexStructure(template({ doorHp: 0, maxHp: 0 }), { templateId: 't' })).toBe(false);
  });

  it('decorative (maxHp 0) structures are never attackable', () => {
    const deco = template({ doorHp: null, maxHp: 0 });
    expect(isAttackableHexStructure(deco, { templateId: 't' })).toBe(false);
    expect(isAttackableHexStructure(deco, { templateId: 't', open: true })).toBe(false);
    expect(isAttackableHexStructure(deco, { templateId: 't', hp: 0 })).toBe(false);
  });
});

describe('resolveHexStructureAttack (simultaneous door + HP)', () => {
  const inst = (over: Partial<StructureInstance> = {}): StructureInstance => ({ templateId: 't', ...over });

  it('deflects a hit below the DT', () => {
    const r = resolveHexStructureAttack(template({ dt: 7 }), inst(), bow, fixed(6)); // 6 damage < DT 7
    expect(r.deflected).toBe(true);
    expect(r.hitDoor).toBe(true);
    expect(r.doorHpAfter).toBe(30);
    expect(r.hpAfter).toBe(100);
  });

  it('lands a hit at exactly the DT', () => {
    const r = resolveHexStructureAttack(template({ dt: 6 }), inst(), bow, fixed(6)); // 6 damage == DT 6
    expect(r.deflected).toBe(false);
    expect(r.applied).toBe(6);
    expect(r.doorHpAfter).toBe(24);
    expect(r.hpAfter).toBe(94);
  });

  it('damages the door AND the structure HP at the same time', () => {
    const r = resolveHexStructureAttack(template({ dt: 0 }), inst(), bow, fixed(6));
    expect(r.hitDoor).toBe(true);
    expect(r.applied).toBe(6);
    expect(r.doorHpAfter).toBe(24);
    expect(r.hpAfter).toBe(94);
    expect(r.destroyed).toBe(false);
  });

  it('once the door is at 0 it no longer counts as hitting the door', () => {
    const doorGone = resolveHexStructureAttack(template({ dt: 0 }), inst({ doorHp: 5 }), bow, fixed(6));
    expect(doorGone.doorHpAfter).toBe(0);
    expect(doorGone.hpAfter).toBe(94);
    const onStructure = resolveHexStructureAttack(template({ dt: 0 }), inst({ doorHp: 0 }), bow, fixed(6));
    expect(onStructure.hitDoor).toBe(false);
    expect(onStructure.hpAfter).toBe(94);
    expect(onStructure.destroyed).toBe(false);
  });

  it('destroys the structure at 0 HP', () => {
    const r = resolveHexStructureAttack(template({ dt: 0, maxHp: 5 }), inst({ doorHp: 0, hp: 5 }), bow, fixed(6));
    expect(r.destroyed).toBe(true);
    expect(r.hpAfter).toBe(0);
  });

  it('a door specified as 0 is passable and takes damage on the structure directly', () => {
    const r = resolveHexStructureAttack(template({ doorHp: 0, dt: 0 }), inst(), bow, fixed(6));
    expect(r.hitDoor).toBe(false);
    expect(r.doorHpAfter).toBe(0);
    expect(r.hpAfter).toBe(94);
  });

  it('an OPEN gate bypasses the door and exposes the structure HP', () => {
    const r = resolveHexStructureAttack(template({ dt: 0 }), inst({ open: true }), bow, fixed(6));
    expect(r.hitDoor).toBe(false);
    expect(r.doorHpAfter).toBe(0);
    expect(r.hpAfter).toBe(94);
    expect(isAttackableHexStructure(template(), inst({ open: true }))).toBe(true);
  });

  it('a null door defaults to maxHp (no free passage)', () => {
    const r = resolveHexStructureAttack(template({ doorHp: null, dt: 0 }), inst(), bow, fixed(6));
    expect(r.hitDoor).toBe(true);
    expect(r.doorHpAfter).toBe(94); // doorMax 100 - 6
    expect(r.hpAfter).toBe(94);
  });

  it('multi-attack: sums the surviving hits of N attacks (DT per hit)', () => {
    const r = resolveHexStructureAttack(template({ dt: 0 }), inst(), bow, fixed(6), 3);
    expect(r.damage).toBe(18);
    expect(r.applied).toBe(18);
    expect(r.rolls).toEqual([6, 6, 6]);
    expect(r.doorHpAfter).toBe(12);
    expect(r.hpAfter).toBe(82);
  });

  it('multi-attack: each hit below DT is shrugged (all deflected)', () => {
    const r = resolveHexStructureAttack(template({ dt: 7 }), inst(), bow, fixed(6), 3);
    expect(r.damage).toBe(18);
    expect(r.applied).toBe(0);
    expect(r.deflected).toBe(true);
    expect(r.hpAfter).toBe(100);
  });

  it('multi-attack sums only the rolls that meet the DT', () => {
    // 3 attacks: each rolls to-hit (face 10 = hit vs AC 10) then a damage roll
    // (6, 6, 4 against DT 5) - the two 6s land, the 4 is shrugged.
    const face = (n: number) => (n - 1) / 6;   // 1d6 -> n
    const d20 = (n: number) => (n - 0.5) / 20; // d20 face n
    let i = 0; const seq = [d20(10), face(6), d20(10), face(6), d20(10), face(4)];
    const rng = () => seq[i++];
    const r = resolveHexStructureAttack(template({ dt: 5 }), inst(), bow, rng, 3);
    expect(r.damage).toBe(16);
    expect(r.applied).toBe(12);
    expect(r.rolls).toEqual([6, 6, 4]);
    expect(r.hpAfter).toBe(88);
  });

  it('requires a to-hit vs the AC (a miss deals nothing; nat 20 hits)', () => {
    // to-hit face 5 (+0 bonus) < AC 10 -> miss for both attacks.
    let i = 0; const seq = [(5 - 0.5) / 20, (5 - 0.5) / 20];
    const miss = resolveHexStructureAttack(template(), inst(), bow, () => seq[i++], 2);
    expect(miss.hits).toBe(0);
    expect(miss.toHit).toEqual([5, 5]);
    expect(miss.rolls).toEqual([]);
    expect(miss.applied).toBe(0);
    // AC 99 with a nat 20 -> hit.
    const nat20 = resolveHexStructureAttack(template({ ac: 99 }), inst(), bow, () => (20 - 0.5) / 20, 1);
    expect(nat20.hits).toBe(1);
  });
});
