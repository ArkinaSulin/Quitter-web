import { describe, expect, it } from 'vitest';
import {
  formatAttackRolls,
  formatHitCritRolls,
  formatDamageFaces,
  formatSpellRollLine,
  formatStrikeDetail,
  formatStructureAttackRolls,
  formatStructureToHit,
  formatWarMachineToHit,
} from '@/packages/units/lib/verboseMessages';
import type { SingleAttackResult } from '@/packages/combat';
import type { SpellDamageResult } from '@/packages/combat';

function atk(partial: Partial<SingleAttackResult>): SingleAttackResult {
  return {
    roll: 10,
    isCrit: false,
    attackValue: 10,
    isHit: false,
    rawDamage: 0,
    actualDamage: 0,
    damageFaces: [],
    ...partial,
  };
}
describe('verboseMessages', () => {
  describe('formatAttackRolls', () => {
    it('prints bonus, AC and sorted rolls', () => {
      const attacks = [atk({ roll: 15 }), atk({ roll: 3 }), atk({ roll: 11 }), atk({ roll: 20 })];
      expect(formatAttackRolls(attacks, 3, 12)).toBe('{D20+3 vs 12: 3,11,15,20}');
    });

    it('prints disadvantage pairs (taken,discarded) sorted by taken, no spaces', () => {
      const attacks = [
        atk({ roll: 4, dicePair: [4, 7] }),
        atk({ roll: 4, dicePair: [4, 20] }),
      ];
      expect(formatAttackRolls(attacks, 3, 12)).toBe('{D20+3 vs 12: (4,7),(4,20)}');
    });

    it('prints advantage-style pairs taken-first, sorted by taken', () => {
      const attacks = [
        atk({ roll: 7, dicePair: [7, 4] }),
        atk({ roll: 20, dicePair: [20, 4] }),
      ];
      expect(formatAttackRolls(attacks, 3, 12)).toBe('{D20+3 vs 12: (7,4),(20,4)}');
    });

    it('falls back to single rolls when only some attacks have pairs', () => {
      const attacks = [atk({ roll: 4, dicePair: [4, 7] }), atk({ roll: 15 })];
      expect(formatAttackRolls(attacks, 3, 12)).toBe('{D20+3 vs 12: 4,15}');
    });

    it('tags the roll mode when present', () => {
      const adv = [atk({ roll: 20, dicePair: [20, 4], rollMode: 'advantage' })];
      expect(formatAttackRolls(adv, 3, 12)).toBe('[adv] {D20+3 vs 12: (20,4)}');
      const dis = [atk({ roll: 4, dicePair: [4, 20], rollMode: 'disadvantage' })];
      expect(formatAttackRolls(dis, 3, 12)).toBe('[dis] {D20+3 vs 12: (4,20)}');
    });

    it('uses a named verbose roll tag listing every source', () => {
      const dis = [atk({ roll: 4, dicePair: [4, 20], rollMode: 'disadvantage' })];
      expect(formatAttackRolls(dis, 3, 12, '[dis: long range + indirect shot]'))
        .toBe('[dis: long range + indirect shot] {D20+3 vs 12: (4,20)}');
      const cancelled = [atk({ roll: 12 })];
      expect(formatAttackRolls(cancelled, 3, 12, '[adv: High Ground | dis: long range -> normal]'))
        .toBe('[adv: High Ground | dis: long range -> normal] {D20+3 vs 12: 12}');
    });
  });

  describe('formatHitCritRolls', () => {
    it('splits hit and crit rolls, sorted, omitting empty halves', () => {
      const attacks = [
        atk({ roll: 11, isHit: true }),
        atk({ roll: 13, isHit: true }),
        atk({ roll: 20, isHit: true, isCrit: true }),
        atk({ roll: 9 }),
      ];
      expect(formatHitCritRolls(attacks)).toBe('2 hits {11,13}, 1 critical {20}');
    });

    it('omits hits segment when no hits', () => {
      const attacks = [atk({ roll: 20, isHit: true, isCrit: true })];
      expect(formatHitCritRolls(attacks)).toBe('1 critical {20}');
    });
  });

  describe('formatDamageFaces', () => {
    it('shows hit faces as-is and crit faces once with the multiplier label', () => {
      const attacks = [
        atk({ isHit: true, damageFaces: [3] }),
        atk({ isHit: true, damageFaces: [5] }),
        atk({ isHit: true, isCrit: true, damageFaces: [4] }),
      ];
      expect(formatDamageFaces(attacks, '1d8+2', false)).toBe('{1d8+2: 3,5; (1d8+2)x2: 4}');
    });

    it('applies x4 when crit and charging', () => {
      const attacks = [atk({ isHit: true, isCrit: true, damageFaces: [2] })];
      expect(formatDamageFaces(attacks, '1d6+1', true)).toBe('{(1d6+1)x4: 2}');
    });

    it('sorts faces across attacks', () => {
      const attacks = [
        atk({ isHit: true, damageFaces: [6] }),
        atk({ isHit: true, damageFaces: [1] }),
      ];
      expect(formatDamageFaces(attacks, '1d6', false)).toBe('{1d6: 1,6}');
    });

    it('returns empty for an all-miss volley', () => {
      expect(formatDamageFaces([atk({})], '1d6', false)).toBe('');
    });
  });

  describe('formatSpellRollLine', () => {
    it('prints the shared damage roll + faces, then each troop save total -> damage', () => {
      const result: SpellDamageResult = {
        baseDamage: 21,
        baseFaces: [1, 1, 1, 2, 3, 4, 4, 5],
        perTroop: [
          { roll: 14, saveResult: 18, success: true, damage: 10 },
          { roll: 8, saveResult: 13, success: false, damage: 21 },
          { roll: 1, saveResult: 3, success: false, damage: 21 },
          { roll: 16, saveResult: 20, success: true, damage: 10 },
        ],
        totalDamage: 62,
      };
      expect(formatSpellRollLine(result, 16)).toBe('21 (1,1,1,2,3,4,4,5) per troop DC 16 -> 18->10, 13->21, 3->21, 20->10');
    });

    it('prints only the damage roll when no troop rolled a save (healing)', () => {
      const result: SpellDamageResult = {
        baseDamage: 12,
        baseFaces: [8, 4],
        perTroop: [
          { roll: 0, saveResult: 0, success: true, damage: 12 },
          { roll: 0, saveResult: 0, success: true, damage: 12 },
        ],
        totalDamage: 24,
      };
      expect(formatSpellRollLine(result, 0)).toBe('12 (4,8) per troop');
    });
  });

  describe('formatStrikeDetail', () => {
    it('composes the full verbose strike clause', () => {
      const attacks = [
        atk({ roll: 11, isHit: true, damageFaces: [3] }),
        atk({ roll: 13, isHit: true, damageFaces: [5] }),
        atk({ roll: 20, isHit: true, isCrit: true, damageFaces: [4] }),
        atk({ roll: 9 }),
      ];
      expect(formatStrikeDetail(attacks, 3, 12, '1d8+2', false, 19))
        .toBe(', {D20+3 vs 12: 9,11,13,20}. 2 hits {11,13}, 1 critical {20}, 19 damage {1d8+2: 3,5; (1d8+2)x2: 4}');
    });

    it('handles an all-miss volley without a double comma', () => {
      const attacks = [atk({ roll: 7 }), atk({ roll: 9 })];
      expect(formatStrikeDetail(attacks, 2, 15, '1d6', false, 0))
        .toBe(', {D20+2 vs 15: 7,9}. 0 damage');
    });
  });

  describe('formatStructureAttackRolls', () => {
    it('leads with the attack count, then sorted rolls / count over DT / surviving total', () => {
      expect(formatStructureAttackRolls([7, 3, 5], 4, '1d8'))
        .toBe('3 attacks {1d8 vs DT 4: 3,5,7 -> 2 over DT, 12 damage}');
    });

    it('all deflected reads as 0 over DT', () => {
      expect(formatStructureAttackRolls([3, 4], 5, '1d6'))
        .toBe('2 attacks {1d6 vs DT 5: 3,4 -> 0 over DT, 0 damage}');
    });

    it('counts a roll equal to the DT as landing (>= DT)', () => {
      expect(formatStructureAttackRolls([5], 5, '1d8'))
        .toBe('1 attack {1d8 vs DT 5: 5 -> 1 over DT, 5 damage}');
    });
  });

  describe('formatStructureToHit', () => {
    it('shows the d20 faces, the bonus, the AC and how many hit', () => {
      // 18 hit, 7 miss (7+2<12), 20 nat-20 hit
      expect(formatStructureToHit([18, 7, 20], 2, 12))
        .toBe('3 attacks (d20 +2 vs AC 12: 7,18,20 -> 2 hit)');
    });

    it('a natural 1 always misses', () => {
      expect(formatStructureToHit([1], 50, 10)).toBe('1 attack (d20 +50 vs AC 10: 1 -> 0 hit)');
    });
  });

  describe('formatWarMachineToHit', () => {
    it('shows the d20 faces, the war-machine AC (ignore note) and the hit count', () => {
      expect(formatWarMachineToHit([7, 12, 18, 20], 5, 15))
        .toBe('4 attacks {D20+5 vs AC 15 (ignores armour & shield): 7,12,18,20} -> 3 hit');
    });

    it('a natural 1 misses and a natural 20 hits', () => {
      expect(formatWarMachineToHit([1, 20], 0, 99))
        .toBe('2 attacks {D20+0 vs AC 99 (ignores armour & shield): 1,20} -> 1 hit');
    });

    it('prefixes the named roll-mode tag when supplied', () => {
      expect(formatWarMachineToHit([7, 12], 5, 15, '[dis: long range]'))
        .toBe('[dis: long range] 2 attacks {D20+5 vs AC 15 (ignores armour & shield): 7,12} -> 1 hit');
    });
  });
});
