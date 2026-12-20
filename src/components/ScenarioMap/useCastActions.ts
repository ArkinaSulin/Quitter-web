'use client';
// src/components/ScenarioMap/useCastActions.ts
// Area-spell resolution: the resolve request (with the over-budget soft gate)
// and the damage/heal application through the command engine, incl. the
// post-cast morale/rout check. Owns the pendingCastOverBudget state.
import { useCallback, useState } from 'react';
import { Unit, AllianceGroup, Formation } from '@/types/gameProtocol';
import { resolveSpellDamage } from '@/packages/combat';
import { saveRollFlags, effectSaveBonus } from '@/packages/effects';
import { computeEffectiveMoraleModifier, shouldRout } from '@/packages/morale';
import { allianceOf } from '@/packages/primitives';
import { SubStep, UnitChange } from '@/packages/infra';
import { formatSpellRollLine, formatWarMachineToHit } from '@/packages/units';
import { heroAuraBonus } from '@/packages/units';
import { useMagicCast } from '@/hooks/useMagicCast';
import type { MagicCastState } from '@/hooks/useMagicCast';
import { ExecuteFn, routeUnit } from './routeUnit';
import { resolveDeckHeroDamage, formatDeckMagicDetail } from './deckMagic';

interface CastActionsDeps {
  magicCast: ReturnType<typeof useMagicCast>;
  units: Unit[];
  alliances: Record<string, AllianceGroup>;
  formationsMap: Record<string, Formation>;
  isGM: boolean;
  playerId: string;
  execute: ExecuteFn;
  addError: (msg: string) => void;
  /** Ship area window resolution (implemented by ScenarioMap). */
  resolveShipAreaCast?: (cast: MagicCastState) => Promise<void> | void;
}

export function useCastActions(deps: CastActionsDeps) {
  const {
    magicCast,
    units,
    alliances,
    formationsMap,
    isGM,
    playerId,
    execute,
    addError,
    resolveShipAreaCast,
  } = deps;

  // Over-budget spell resolve (soft enforcement): caster has no actions left.
  const [pendingCastOverBudget, setPendingCastOverBudget] = useState(false);

  /** Resolve a caster's deck area window: every covered exposed deck hero makes
   *  its own save against the shared roll. The caster spends one action, then
   *  each damaged hero routs or goes down individually. */
  const resolveDeckCast = useCallback(async (cast: MagicCastState, caster: Unit) => {
    const noSave = cast.saveStat === 'none';
    const profiles = (cast.deckTargets ?? []).flatMap(entry => {
      const hero = units.find(u => u.id === entry.unitId && !u.isDeleted);
      if (!hero) return [];
      const flags = saveRollFlags(hero);
      const saveMode: 'advantage' | 'disadvantage' | 'normal' = flags.advantage && !flags.disadvantage
        ? 'advantage'
        : flags.disadvantage && !flags.advantage ? 'disadvantage' : 'normal';
      const saveBonus = (noSave ? 0 : (entry.stats[cast.saveStat.toLowerCase() as keyof typeof entry.stats] ?? 0))
        + effectSaveBonus(hero)
        + heroAuraBonus(hero, units, alliances).save;
      return [{
        unitId: hero.id,
        name: hero.unitName,
        saveBonus,
        saveMode,
        troopHp: hero.troopHp,
        currentUnitHp: hero.currentUnitHp,
        currentTroopCount: hero.currentTroopCount,
        level: hero.level,
      }];
    });
    const deckDamage = resolveDeckHeroDamage({
      markers: cast.markers,
      profiles,
      damageDice: cast.weapon.damageDice,
      saveDC: cast.saveDC,
      halfOnSave: cast.halfOnSave,
      noSave,
      killerUnitId: caster.id,
      label: cast.weapon.name,
      rng: Math.random,
    });
    if (deckDamage.lines.length === 0) {
      addError('Place the blast over at least one exposed deck hero.');
      return;
    }

    const subSteps: SubStep[] = [];
    const casterChanges: UnitChange[] = [];
    if (!cast.weapon.freeAction) {
      casterChanges.push({ field: 'actionsAvailable', from: caster.actionsAvailable, to: caster.actionsAvailable - 1 });
    }
    if (cast.reaction) {
      casterChanges.push({ field: 'archerReactionUsed', from: caster.archerReactionUsed ?? false, to: true });
      casterChanges.push({ field: 'attacksUsed', from: caster.attacksUsed ?? 0, to: (caster.attacksUsed ?? 0) + 1 });
    }
    if (casterChanges.length > 0) {
      subSteps.push({
        type: 'CAST',
        description: `${caster.unitName} ${cast.reaction ? 'reacted with' : 'spent an action casting'} ${cast.weapon.name}`,
        unitId: caster.id,
        changes: casterChanges,
      });
    }
    subSteps.push(...deckDamage.steps);
    const affectedHeroes = new Set(deckDamage.hits.map(hit => hit.unitId)).size;
    const heroWord = affectedHeroes === 1 ? 'hero' : 'heroes';
    const markerNote = cast.markers.length > 1 ? `${cast.markers.length} markers, ` : '';
    const saveNote = noSave ? ' (no save)' : `, ${deckDamage.saved.size} saved, ${deckDamage.failed.size} failed`;
    const desc = `${caster.unitName} casts ${cast.weapon.name} on ${cast.targetUnitName} - base ${deckDamage.totalBase}, ${markerNote}${affectedHeroes} ${heroWord} affected${saveNote} - ${deckDamage.totalDamage} total damage (${deckDamage.downed.size} downed)`;
    const verbose = `${desc} ${formatDeckMagicDetail(deckDamage.details, cast.weapon.damageDice, cast.saveDC, noSave)}`;
    await execute('CAST', subSteps, desc, { verboseMessage: verbose });

    // Morale: a surviving damaged hero may rout; a downed hero stays on deck.
    const lastHit = new Map<string, (typeof deckDamage.hits)[number]>();
    for (const hit of deckDamage.hits) lastHit.set(hit.unitId, hit);
    for (const hit of Array.from(lastHit.values())) {
      const hero = units.find(u => u.id === hit.unitId && !u.isDeleted);
      if (!hero) continue;
      const killed = hit.toHp <= 0;
      const modUnit = { ...hero, currentUnitHp: hit.toHp };
      const effMod = modUnit.currentMoraleModifier + computeEffectiveMoraleModifier(modUnit, units, alliances, formationsMap[hero.currentFormation] ?? null);
      const routed = !killed && shouldRout(modUnit, units, alliances, formationsMap[hero.currentFormation] ?? null);
      if (routed || killed) {
        await routeUnit(execute, hero, killed ? 'downed by magic' : `morale ${modUnit.baseMorale + effMod} after magic`, killed, caster.id, 0, units);
      }
    }

    magicCast.sendResolve({
      baseDamage: deckDamage.totalBase,
      totalDamage: deckDamage.totalDamage,
      troopsKilled: deckDamage.downed.size,
      newHp: 0,
      savedCount: deckDamage.saved.size,
      failedCount: deckDamage.failed.size,
      description: desc,
    });
  }, [units, alliances, formationsMap, execute, addError, magicCast]);

  // Resolve an area spell: roll weapon damage + per-troop saving throws, apply the
  // damage through the command engine (undoable), then run morale/rout like combat.
  const handleResolveCast = useCallback(async (overBudget: boolean) => {
    const cast = magicCast.cast;
    if (!cast || cast.resolved || cast.markers.length === 0) return;
    if (!isGM && playerId !== cast.casterId) return;
    if (cast.shipShot) {
      await resolveShipAreaCast?.(cast);
      return;
    }

    const totalAffected = cast.markers.reduce((a, m) => a + m.affectedCount, 0);
    if (totalAffected <= 0) return;

    const target = units.find(u => u.id === cast.targetUnitId);
    const caster = units.find(u => u.id === cast.casterUnitId);
    if (!target || !caster) {
      addError('Spell target or caster is no longer on the map - cast cancelled');
      magicCast.cancelCast();
      return;
    }

    if (overBudget) {
      addError(`${caster.unitName} cast with no actions left - over budget`);
    }

    // Hard alliance gate (defense in depth - handleAttackRequest gates cast-open):
    // healing may only affect the SAME alliance, damage only a DIFFERENT alliance.
    const casterGroup = allianceOf(caster.team, alliances);
    const targetGroup = allianceOf(target.team, alliances);
    if (cast.weapon.isHealing ? casterGroup !== targetGroup : casterGroup === targetGroup) {
      addError(`${caster.unitName} cannot ${cast.weapon.isHealing ? 'heal' : 'target'} ${target.unitName} - ${cast.weapon.isHealing ? 'different' : 'same'} alliance`);
      magicCast.cancelCast();
      return;
    }

    // Deck area cast: every covered exposed deck hero resolves separately.
    if (cast.deckTargets?.length) {
      await resolveDeckCast(cast, caster);
      return;
    }

    // Area healing: each affected troop recovers HP (capped at troopHp), applied
    // to the unit up to maxUnitHp. No save, no morale/rout cascade.
    if (cast.weapon.isHealing) {
      const healResult = resolveSpellDamage({
        damageDice: cast.weapon.damageDice,
        saveBonus: 0,
        saveDC: 0,
        halfOnSave: true,
        isHealing: true,
        affectedCount: totalAffected,
        troopHp: target.troopHp,
        rng: Math.random,
      });
      const newHp = Math.min(target.maxUnitHp, target.currentUnitHp + healResult.totalDamage);
      const newTroops = Math.min(target.maxTroopCount, Math.ceil(newHp / target.troopHp));
      const troopsRecovered = newTroops - target.currentTroopCount;

      const healSteps: SubStep[] = [];
      const healCasterChanges: UnitChange[] = [];
      if (!cast.weapon.freeAction) healCasterChanges.push({ field: 'actionsAvailable', from: caster.actionsAvailable, to: caster.actionsAvailable - 1 });
      if (cast.reaction) {
        healCasterChanges.push({ field: 'archerReactionUsed', from: caster.archerReactionUsed ?? false, to: true });
        healCasterChanges.push({ field: 'attacksUsed', from: caster.attacksUsed ?? 0, to: (caster.attacksUsed ?? 0) + 1 });
      }
      if (healCasterChanges.length > 0) {
        healSteps.push({
          type: 'CAST',
          description: `${caster.unitName} ${cast.reaction ? 'reacted with' : 'spent an action casting'} ${cast.weapon.name}`,
          unitId: caster.id,
          changes: healCasterChanges,
        });
      }
      if (healResult.totalDamage > 0) {
        healSteps.push({
          type: 'HEAL',
          description: `${target.unitName} healed ${healResult.totalDamage} HP by ${cast.weapon.name}`,
          unitId: target.id,
          changes: [
            { field: 'currentUnitHp', from: target.currentUnitHp, to: newHp },
            { field: 'currentTroopCount', from: target.currentTroopCount, to: newTroops },
          ],
        });
      }
      const healDesc = `${caster.unitName} casts ${cast.weapon.name} on ${target.unitName} - base ${healResult.baseDamage}, ${totalAffected} troop(s) affected - ${healResult.totalDamage} total healing${troopsRecovered > 0 ? ` (${troopsRecovered} troop(s) recovered)` : ''}`;
      const healMsg = `${healDesc} ${formatSpellRollLine(healResult, 0)}`;
      await execute('HEAL', healSteps, healDesc, { verboseMessage: healMsg });
      magicCast.sendResolve({ baseDamage: healResult.baseDamage, totalDamage: healResult.totalDamage, troopsKilled: 0, newHp, savedCount: 0, failedCount: 0, description: healDesc });
      return;
    }

    const noSave = cast.saveStat === 'none';
    const flags = saveRollFlags(target);
    const saveMode: 'advantage' | 'disadvantage' | 'normal' = flags.advantage && !flags.disadvantage ? 'advantage' : flags.disadvantage && !flags.advantage ? 'disadvantage' : 'normal';
    const saveBonus = (noSave ? 0 : (cast.targetStats[cast.saveStat.toLowerCase() as keyof typeof cast.targetStats] ?? 0))
      + effectSaveBonus(target)
      + heroAuraBonus(target, units, alliances).save;
    // One resolve per AoE marker (a war machine places one per hit); the damage
    // from every marker sums into a single applied blow.
    const results = cast.markers.map(mk => resolveSpellDamage({
      damageDice: cast.weapon.damageDice,
      saveBonus,
      saveDC: cast.saveDC,
      halfOnSave: cast.halfOnSave,
      noSave,
      affectedCount: mk.affectedCount,
      troopHp: target.troopHp,
      saveMode,
      rng: Math.random,
    }));
    const totalDamage = results.reduce((a, r) => a + r.totalDamage, 0);
    const baseDamage = results[0]?.baseDamage ?? 0;
    const savedCount = results.reduce((a, r) => a + r.perTroop.filter(t => t.success).length, 0);
    const failedCount = results.reduce((a, r) => a + r.perTroop.length, 0) - savedCount;

    const newHp = Math.max(0, target.currentUnitHp - totalDamage);
    const newTroops = Math.ceil(newHp / target.troopHp);
    const troopsKilled = target.currentTroopCount - newTroops;

    const subSteps: SubStep[] = [];
    const casterChanges: UnitChange[] = [];
    if (cast.weapon.warMachine && cast.warMachineState) {
      // Deployed war-machine fire: the 5-step load/fire state IS the cost
      // (no action or attack-cap spend).
      casterChanges.push({
        field: 'warMachineState',
        from: cast.warMachineState.from,
        to: cast.warMachineState.to,
      });
    } else if (cast.weapon.warMachine && !cast.weapon.freeAction) {
      // Firing a war machine is a whole-turn action: a unit spends 2 actions, a
      // hero 5, and it uses ALL 5 attacks (so one firing per turn).
      const actionCost = caster.isHero ? 5 : 2;
      casterChanges.push({ field: 'actionsAvailable', from: caster.actionsAvailable, to: caster.actionsAvailable - actionCost });
      casterChanges.push({ field: 'attacksUsed', from: caster.attacksUsed ?? 0, to: (caster.attacksUsed ?? 0) + 5 });
    } else if (!cast.weapon.freeAction) {
      casterChanges.push({ field: 'actionsAvailable', from: caster.actionsAvailable, to: caster.actionsAvailable - 1 });
    }
    if (cast.reaction) {
      casterChanges.push({ field: 'archerReactionUsed', from: caster.archerReactionUsed ?? false, to: true });
      casterChanges.push({ field: 'attacksUsed', from: caster.attacksUsed ?? 0, to: (caster.attacksUsed ?? 0) + 1 });
    }
    if (casterChanges.length > 0) {
      subSteps.push({
        type: 'CAST',
        description: `${caster.unitName} ${cast.reaction ? 'reacted with' : 'spent an action casting'} ${cast.weapon.name}`,
        unitId: caster.id,
        changes: casterChanges,
      });
    }
    if (totalDamage > 0) {
      subSteps.push({
        type: 'DAMAGE',
        description: `${target.unitName} took ${totalDamage} damage from ${cast.weapon.name}`,
        unitId: target.id,
        changes: [
          { field: 'currentUnitHp', from: target.currentUnitHp, to: newHp },
          { field: 'currentTroopCount', from: target.currentTroopCount, to: newTroops },
        ],
        payload: { killerUnitId: caster.id, victimLevel: target.level },
      });
    }

    const markers = cast.markers.length;
    const troopWord = `troop${totalAffected === 1 ? '' : 's'}`;
    const killedWord = `troop${troopsKilled === 1 ? '' : 's'}`;
    let desc: string;
    let msg: string;
    if (cast.weapon.warMachine) {
      // War-machine bombardment: combat-style report - to-hit clause (with the
      // ignore-armour-&-shield note) + blast markers + damage. No save clause.
      const head = `${caster.unitName} fires ${cast.weapon.name} at ${target.unitName}`;
      const blast = `${markers} blast marker${markers === 1 ? '' : 's'}, ${totalAffected} ${troopWord} caught, ${totalDamage} damage (${troopsKilled} ${killedWord})`;
      const toHitClause = cast.warMachine
        ? formatWarMachineToHit(cast.warMachine.toHit, cast.warMachine.attackBonus, cast.warMachine.ac, cast.warMachine.rollTag)
        : '';
      desc = `${head} - ${blast}`;
      msg = `${head} - ${toHitClause ? `${toHitClause} - ` : ''}${blast}`;
    } else {
      const markerNote = markers > 1 ? `${markers} markers, ` : '';
      const saveNote = noSave ? ' (no save)' : `, ${savedCount} saved, ${failedCount} failed`;
      desc = `${caster.unitName} casts ${cast.weapon.name} on ${target.unitName} - base ${baseDamage}, ${markerNote}${totalAffected} troop(s) affected${saveNote} - ${totalDamage} total damage (${troopsKilled} troop(s))`;
      msg = `${desc} ${results.map(r => formatSpellRollLine(r, cast.saveDC)).join(' - ')}`;
    }

    await execute('CAST', subSteps, desc, { verboseMessage: msg });

    // Morale check for the target - a spell that breaks morale routs (only an
    // attack can rout; no cascade to nearby units).
    const targetKilled = newHp <= 0;
    const modUnit = { ...target, currentUnitHp: newHp };
    const effMod = modUnit.currentMoraleModifier + computeEffectiveMoraleModifier(modUnit, units, alliances, formationsMap[target.currentFormation] ?? null);
    const targetRouted = !targetKilled && shouldRout(modUnit, units, alliances, formationsMap[target.currentFormation] ?? null);

    if (targetRouted || targetKilled) {
      await routeUnit(execute, target, targetKilled ? 'destroyed by magic' : `morale ${modUnit.baseMorale + effMod} after magic`, targetKilled, caster.id, 0, units);
    }

    magicCast.sendResolve({
      baseDamage,
      totalDamage,
      troopsKilled,
      newHp,
      savedCount,
      failedCount,
      description: desc,
    });
  }, [magicCast, units, alliances, formationsMap, isGM, playerId, execute, addError, resolveShipAreaCast, resolveDeckCast]);

  const requestResolveCast = useCallback(() => {
    const cast = magicCast.cast;
    if (!cast || cast.resolved || cast.markers.length === 0) return;
    if (!isGM && playerId !== cast.casterId) return;
    if (cast.shipShot) { handleResolveCast(false); return; }
    const caster = units.find(u => u.id === cast.casterUnitId);
    // A war machine is gated BEFORE its window opens (whole-turn firing), so it
    // never re-prompts here; only spells use the cast over-budget confirm.
    if (!cast.weapon.warMachine && caster && caster.actionsAvailable < 1 && !cast.weapon.freeAction) {
      setPendingCastOverBudget(true);
      return;
    }
    handleResolveCast(false);
  }, [magicCast, units, isGM, playerId, handleResolveCast]);

  return { pendingCastOverBudget, setPendingCastOverBudget, handleResolveCast, requestResolveCast };
}
