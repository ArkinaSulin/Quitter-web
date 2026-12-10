// src/packages/combat/lib/damageStages.ts
// Turn one victim damage total into consecutive per-killer stages.
//
// The server writes one row UPDATE per changed field and the command log is the
// statistics source, so every combatant must get its own DAMAGE sub-step with
// its own { killerUnitId, victimLevel }. A front-attached hero adds its share to
// the host's strike; staging keeps the host's sub-step and the hero's sub-step
// numerically identical to one combined hit: the host runs A->B, the hero
// B->C, and the troop counts follow the same ceil(HP / troopHp) ladder that a
// single hit would use. Battle statistics then credits each killer exactly.
//
// `amounts` are applied in order. A zero/negative amount yields no stage.

export interface DamageStage {
  from: number;
  to: number;
  troopsFrom: number;
  troopsTo: number;
}

export function stageDamage(startHp: number, troopHp: number, amounts: number[], startTroops?: number): DamageStage[] {
  const perTroop = Math.max(1, troopHp);
  const stages: DamageStage[] = [];
  let hp = Math.max(0, startHp);
  // Trust the unit's own troop count for the first boundary (HP and troops can
  // be a hair out of sync after effects); later boundaries follow the ladder.
  let troops = startTroops ?? Math.ceil(hp / perTroop);
  for (const raw of amounts) {
    if (raw <= 0) continue;
    const to = Math.max(0, hp - raw);
    const troopsTo = Math.ceil(to / perTroop);
    stages.push({ from: hp, to, troopsFrom: troops, troopsTo });
    hp = to;
    troops = troopsTo;
  }
  return stages;
}
