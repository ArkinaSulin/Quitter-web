import { describe, expect, it } from 'vitest';
import {
  DECK_MARKER_MARGIN,
  deckMagicTarget,
  deckMarkerLayout,
  deckMarkerSize,
  formatDeckMagicDetail,
  resolveDeckHeroDamage,
  type DeckHeroSaveProfile,
} from './deckMagic';
import type { Unit } from '@/types/gameProtocol';

function hero(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'hero-1',
    unitName: 'Aria',
    team: 'blue',
    currentFormation: 'Line',
    currentTroopCount: 1,
    maxTroopCount: 1,
    sizeCategory: 100,
    visualScale: 100,
    currentUnitHp: 20,
    troopHp: 10,
    level: 3,
    strSav: 1,
    dexSav: 2,
    conSav: 3,
    intSav: 4,
    wisSav: 5,
    chaSav: 6,
    ...overrides,
  } as Unit;
}

function profile(overrides: Partial<DeckHeroSaveProfile> = {}): DeckHeroSaveProfile {
  return {
    unitId: 'hero-1',
    name: 'Aria',
    saveBonus: 0,
    saveMode: 'normal',
    troopHp: 10,
    currentUnitHp: 20,
    currentTroopCount: 1,
    level: 3,
    ...overrides,
  };
}

describe('deckMarkerLayout', () => {
  it('places every hero in one horizontal line inside the margins', () => {
    const layout = deckMarkerLayout(['a', 'b', 'c', 'd']);
    expect(layout.map(p => p.unitId)).toEqual(['a', 'b', 'c', 'd']);
    expect(layout.every(p => p.y === 0.5)).toBe(true);
    expect(layout[0].x).toBeGreaterThan(DECK_MARKER_MARGIN);
    expect(layout[3].x).toBeLessThan(1 - DECK_MARKER_MARGIN);
    expect(layout[0].x).toBeLessThan(layout[1].x);
    expect(layout[1].x).toBeLessThan(layout[2].x);
    expect(layout[2].x).toBeLessThan(layout[3].x);
  });

  it('centres a single hero and returns nothing for none', () => {
    expect(deckMarkerLayout(['solo'])).toEqual([{ unitId: 'solo', x: 0.5, y: 0.5 }]);
    expect(deckMarkerLayout([])).toEqual([]);
  });
});

describe('deckMarkerSize', () => {
  it('caps the marker size and shrinks as the line fills', () => {
    const one = deckMarkerSize(1, 400);
    const eight = deckMarkerSize(8, 400);
    expect(one).toBeLessThanOrEqual(40);
    expect(eight).toBeLessThan(one);
    expect(eight).toBeGreaterThanOrEqual(12);
  });
});

describe('deckMagicTarget', () => {
  it('captures the hero save stats and snapshot', () => {
    const target = deckMagicTarget(hero());
    expect(target.unitId).toBe('hero-1');
    expect(target.name).toBe('Aria');
    expect(target.stats).toMatchObject({ str: 1, dex: 2, con: 3, int: 4, wis: 5, cha: 6 });
    expect(target.snapshot.team).toBe('blue');
  });
});

describe('resolveDeckHeroDamage', () => {
  it('applies the same rolled base to every hero covered by one marker', () => {
    const result = resolveDeckHeroDamage({
      markers: [{ affectedIds: ['hero-1', 'hero-2'] }],
      profiles: [
        profile({ unitId: 'hero-1', name: 'Aria' }),
        profile({ unitId: 'hero-2', name: 'Borin' }),
      ],
      damageDice: '1d6',
      saveDC: 20,
      halfOnSave: true,
      noSave: true,
      killerUnitId: 'caster',
      rng: () => 0,
    });
    expect(result.hits.map(h => h.damage)).toEqual([1, 1]);
    expect(result.totalBase).toBe(1);
    expect(result.totalDamage).toBe(2);
    expect(result.lines).toEqual(['Aria 1', 'Borin 1']);
    expect(result.details).toHaveLength(1);
    expect(result.details[0].faces).toEqual([1]);
    expect(result.details[0].saves.map(s => [s.name, s.damage])).toEqual([['Aria', 1], ['Borin', 1]]);
    expect(formatDeckMagicDetail(result.details, '1d6', 20, true))
      .toBe('{1d6: 1} base 1 -> Aria 1, Borin 1');
  });

  it('halves on a successful save', () => {
    const result = resolveDeckHeroDamage({
      markers: [{ affectedIds: ['hero-1'] }],
      profiles: [profile({ saveBonus: 50 })],
      damageDice: '1d6',
      saveDC: 10,
      halfOnSave: true,
      noSave: false,
      killerUnitId: 'caster',
      rng: () => 0,
    });
    expect(result.hits[0].saved).toBe(true);
    // base 1 -> half floors to 0, but a landed hit is clamped to at least 1.
    expect(result.hits[0].damage).toBe(1);
    expect(result.saved.has('hero-1')).toBe(true);
    expect(result.details[0].saves[0]).toMatchObject({ saveResult: 51, success: true, damage: 1 });
    expect(formatDeckMagicDetail(result.details, '1d6', 10, false))
      .toBe('{1d6: 1} base 1 DC 10 -> Aria 51->1');
  });

  it('accumulates damage when one hero is covered by several markers', () => {
    const result = resolveDeckHeroDamage({
      markers: [
        { affectedIds: ['hero-1'] },
        { affectedIds: ['hero-1'] },
      ],
      profiles: [profile({ currentUnitHp: 20, troopHp: 5, currentTroopCount: 4 })],
      damageDice: '1d6',
      saveDC: 20,
      halfOnSave: true,
      noSave: true,
      killerUnitId: 'caster',
      rng: () => 0,
    });
    expect(result.hits).toHaveLength(2);
    expect(result.hits[1].fromHp).toBe(19);
    expect(result.hits[1].toHp).toBe(18);
    expect(result.totalDamage).toBe(2);
  });

  it('does not damage an already-downed hero again', () => {
    const result = resolveDeckHeroDamage({
      markers: [
        { affectedIds: ['hero-1'] },
        { affectedIds: ['hero-1'] },
      ],
      profiles: [profile({ currentUnitHp: 1, troopHp: 1 })],
      damageDice: '1d6',
      saveDC: 20,
      halfOnSave: true,
      noSave: true,
      killerUnitId: 'caster',
      rng: () => 0,
    });
    expect(result.hits).toHaveLength(1);
    expect(result.downed.has('hero-1')).toBe(true);
  });
});
