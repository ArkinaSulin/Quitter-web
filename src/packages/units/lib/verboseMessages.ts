// src/packages/units/lib/verboseMessages.ts
// Pure formatting helpers for the per-scenario "verbose messages" setting. When
// enabled, attack/spell descriptions print every dice roll (sorted ascending)
// so players can verify the engine's formulas from the raw faces.
import type { SingleAttackResult } from '@/packages/combat';
import type { SpellDamageResult } from '@/packages/combat';

function sorted(nums: number[]): number[] {
  return [...nums].sort((a, b) => a - b);
}

/**
 * `[adv] {D20+{bonus} vs {AC}: {sorted rolls}}` - when every attack rolled a
 * two-die pair (advantage/disadvantage), the pair is shown as `(taken,discarded)`
 * (no spaces) and the roll is tagged `[adv]`/`[dis]`, sorted ascending by the
 * taken roll; ties keep engine order.
 */
export function formatAttackRolls(attacks: SingleAttackResult[], attackBonus: number, targetAc: number, rollTag?: string): string {
  const mode = attacks.find(a => a.rollMode)?.rollMode;
  const tag = rollTag
    ? `${rollTag} `
    : mode === 'advantage' ? '[adv] ' : mode === 'disadvantage' ? '[dis] ' : '';
  const hasPairs = attacks.length > 0 && attacks.every(a => !!a.dicePair);
  if (hasPairs) {
    const pairs = [...attacks].map(a => a.dicePair!).sort((a, b) => a[0] - b[0]);
    return `${tag}{D20+${attackBonus} vs ${targetAc}: ${pairs.map(p => `(${p[0]},${p[1]})`).join(',')}}`;
  }
  const rolls = sorted(attacks.map(a => a.roll));
  return `${tag}{D20+${attackBonus} vs ${targetAc}: ${rolls.join(',')}}`;
}

/**
 * `{N} hits {hitRolls}, {M} critical {critRolls}` - rolls split the same way the
 * summary does. The empty half is omitted (no "0 hits {}" noise).
 */
export function formatHitCritRolls(attacks: SingleAttackResult[]): string {
  const hits = sorted(attacks.filter(a => a.isHit && !a.isCrit).map(a => a.roll));
  const crits = sorted(attacks.filter(a => a.isCrit).map(a => a.roll));
  const parts: string[] = [];
  if (hits.length > 0) parts.push(`${hits.length} hits {${hits.join(',')}}`);
  if (crits.length > 0) parts.push(`${crits.length} critical {${crits.join(',')}}`);
  return parts.join(', ');
}

/**
 * Damage dice segment. Hit faces are shown as-is; crit faces are shown ONCE with
 * the applied multiplier label (x2 per crit/charge) - the message's damage total
 * lets the reader verify `facesSum x multiplier + bonus`.
 * e.g. `{1d8+2: 3,5; (1d8+2)x4: 4}`
 */
export function formatDamageFaces(
  attacks: SingleAttackResult[],
  damageDice: string,
  isCharging: boolean,
): string {
  const hits = attacks.filter(a => a.isHit && !a.isCrit);
  const crits = attacks.filter(a => a.isCrit);
  const parts: string[] = [];
  if (hits.length > 0) {
    const faces = sorted(hits.flatMap(a => a.damageFaces ?? []));
    parts.push(`${damageDice}: ${faces.join(',')}`);
  }
  if (crits.length > 0) {
    const multiplier = (isCharging ? 2 : 1) * 2;
    const faces = sorted(crits.flatMap(a => a.damageFaces ?? []));
    parts.push(`(${damageDice})x${multiplier}: ${faces.join(',')}`);
  }
  return parts.length > 0 ? `{${parts.join('; ')}}` : '';
}

/**
 * Verbose roll line for an area spell: the single shared damage roll and its
 * faces, then each troop's save total -> damage applied (only for troops that
 * rolled a save). e.g. `21 (1,1,1,2,3,4,4,5) per troop DC 16 -> 18->10, 13->21`.
 */
export function formatSpellRollLine(result: SpellDamageResult, saveDC: number): string {
  const prefix = result.baseFaces.length > 0
    ? `${result.baseDamage} (${sorted(result.baseFaces).join(',')}) per troop`
    : `${result.baseDamage} per troop`;
  const hasSaves = result.perTroop.some(t => t.roll > 0);
  if (!hasSaves) return prefix;
  const pairs = result.perTroop.map(t => `${t.saveResult}->${t.damage}`).join(', ');
  return `${prefix} DC ${saveDC} -> ${pairs}`;
}

/**
 * Verbose roll line for a STRUCTURE attack (edge wall or hex gate/tower). There
 * is no to-hit roll - each attack is a damage roll, and the structure's Damage
 * Threshold gate is applied per hit (a roll BELOW DT is shrugged; at/above lands).
 * Leads with the attack count, mirroring the unit-vs-unit `N attacks {...}` shape.
 * e.g. `4 attacks {1d8 vs DT 5: 3,5,7,6 -> 3 over DT, 12 damage}`.
 */
export function formatStructureAttackRolls(rolls: number[], dt: number, damageDice: string): string {
  const sortedRolls = sorted(rolls);
  const over = rolls.filter(r => r >= dt);
  const total = over.reduce((a, b) => a + b, 0);
  const n = rolls.length;
  return `${n} attack${n === 1 ? '' : 's'} {${damageDice} vs DT ${dt}: ${sortedRolls.join(',')} -> ${over.length} over DT, ${total} damage}`;
}

/**
 * To-hit line for a structure attack (the new AC gate): the d20 faces, the
 * attacker's bonus and the structure AC, and how many beat it (nat 1 misses,
 * nat 20 hits). e.g. `3 attacks (d20 +5 vs AC 12: 18,7,20 -> 2 hit)`.
 */
export function formatStructureToHit(toHit: number[], attackBonus: number, ac: number): string {
  if (!toHit.length) return '0 attacks';
  const hits = toHit.filter(r => r === 20 || (r !== 1 && r + attackBonus >= ac)).length;
  return `${toHit.length} attack${toHit.length === 1 ? '' : 's'} (d20 ${attackBonus >= 0 ? '+' : ''}${attackBonus} vs AC ${ac}: ${sorted(toHit).join(',')} -> ${hits} hit)`;
}

/**
 * To-hit line for a war-machine bombardment (combat-style). The d20 faces, the
 * attacker's bonus and the war-machine AC - which ignores armour & shield - and
 * how many beat it (nat 1 misses, nat 20 hits).
 * e.g. `4 attacks {D20+5 vs AC 15 (ignores armour & shield): 7,12,18,20} -> 2 hit`.
 */
export function formatWarMachineToHit(toHit: number[], attackBonus: number, ac: number, rollTag?: string): string {
  if (!toHit.length) return '0 attacks';
  const hits = toHit.filter(r => r === 20 || (r !== 1 && r + attackBonus >= ac)).length;
  const prefix = rollTag ? `${rollTag} ` : '';
  return `${prefix}${toHit.length} attack${toHit.length === 1 ? '' : 's'} {D20+${attackBonus} vs AC ${ac} (ignores armour & shield): ${sorted(toHit).join(',')}} -> ${hits} hit`;
}

/**
 * Full verbose clause for one strike volley (first strike, retaliation, or a
 * reaction shot). Appended after the "N attacks" summary:
 * `, {D20+3 vs 12: 11,12,13,20}. 2 hits {12,13}, 1 critical {20}, 12 damage {1d8+2: 3,5}`
 * The damage total is kept from the caller; faces let the reader verify the
 * formula (including doubling, which applies to the dice only).
 */
export function formatStrikeDetail(
  attacks: SingleAttackResult[],
  attackBonus: number,
  targetAc: number,
  damageDice: string,
  isCharging: boolean,
  damageTotal: number,
  rollTag?: string,
): string {
  const rolls = formatAttackRolls(attacks, attackBonus, targetAc, rollTag);
  const hitCrits = formatHitCritRolls(attacks);
  const faces = formatDamageFaces(attacks, damageDice, isCharging);
  return `, ${rolls}${hitCrits ? `. ${hitCrits},` : '.'} ${damageTotal} damage${faces ? ` ${faces}` : ''}`;
}
