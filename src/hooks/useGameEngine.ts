'use client';

import { useRef, useCallback, useState, useEffect } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { Unit, Hex, AllianceGroup, Formation, getOrganizationLevel } from '@/types/gameProtocol';
import { computeEffectiveMovement, getFormationMultiplier, needsFullUnitResync } from '@/packages/units';
import { applyFormationChange } from '@/packages/movement';
import { nextLowerFormation } from '@/packages/movement';
import { flyingFormationCap, movePoolMode, flyMax, moveBudgetUnit, passengerDrain, usesFlyPool } from '@/packages/movement';
import { applyMoveCost, applyMpSpend, applyHeroMoveCost, chargeDeclarationPool } from '@/packages/movement';
import { getSetting } from '@/packages/infra';
import { allianceOf } from '@/packages/primitives';
import { alphaLabel, parseWeapons, warMachineTurnActionCost, canUnitUseWeapon } from '@/packages/units';
import { isUnitRouted } from '@/packages/morale';
import { useMessageSync } from '@/hooks/useMessageSync';
import { subscribeCommandLog } from '@/hooks/useCommandLogRows';
import { ActionType, SubStep, CommandLogRow, UndoState, parseSubSteps } from '@/packages/infra';
import { ALLIANCE_ORDER, getActiveGroups, advanceTurn, advanceShipStep } from '@/packages/world';
import {
  clearCommandBonuses,
  clearRepairLocks,
  planShipAutoLoad,
  shipHelmOwner,
  type ShipRuntime,
} from '@/packages/ships';
import { UnitEffect, GroundEffect } from '@/types/gameProtocol';
import { Walls } from '@/packages/movement';
import { applyEffectChanges, removeEffectChanges, editEffectChanges, computeEndTurnEffects, computeZoneReconcile, newEffectKey, EffectSpec, resolveEffectDamage, describeEffectDamage, EffectDamageEvent } from '@/packages/effects';
import { modifierAmount } from '@/packages/effects';
import { MapStructures } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';

/** The first `forced_stop` zone on a hex (halts a unit entering it). */
function forcedStopZone(hex: Hex, zones: GroundEffect[]): GroundEffect | undefined {
  return zones.find(z => z.kind === 'forced_stop' && z.q === hex.q && z.r === hex.r);
}

interface UseGameEngineProps {
  scenarioId: string;
  playerId: string;
  playerName: string;
  isGM: boolean;
  freeMove: boolean;
  applyLocalUnit: (unitId: string, updates: Partial<Unit>) => void;
  refreshUnitsByIds?: (ids: string[], opts?: { force?: boolean }) => Promise<void>;
  setAllianceLocal?: (team: string, group: AllianceGroup) => void;
  setScenarioLocal?: (fields: Record<string, any>) => void;
  /** Optimistic local apply for ZONE commands (ground effects array). */
  setZonesLocal?: (zones: GroundEffect[]) => void;
  /** Optimistic local apply for WALL commands (edge walls object). */
  setWallsLocal?: (walls: Walls) => void;
  /** Optimistic local apply for STRUCTURE commands (one keyed structure at a time;
   *  null deletes the key). */
  setStructureLocal?: (key: string, value: unknown | null) => void;
  /** Optimistic local apply for SHIP commands (ship runtime patch; `__delete`
   *  removes the row, a `row` change replaces the whole snapshot). */
  setShipLocal?: (shipId: string, patch: Record<string, unknown>) => void;
  /** Authoritative re-read of `map_data` (structures/zones) after a structure edit
   *  - mirrors `refreshUnitsByIds` so the client can't stay stale. */
  refreshMapData?: () => Promise<void>;
  /** Authoritative re-read of `ship_spelljammer` rows touched by a SHIP command
   *  (keeps the frozen snapshot intact when a realtime payload omits it). */
  refreshShipsByIds?: (ids: string[]) => Promise<void>;
  /** Full authoritative unit reload (the reload-equivalent fallback when an
   *  undo/redo payload cannot be hydrated). */
  refreshAllUnits?: () => Promise<void>;
  /** Ask the table how many troops are caught by an 'entry' zone (default: all). */
  requestEntryTroops?: (actor: Unit, zone: GroundEffect) => Promise<number>;
}

export function useGameEngine({
  scenarioId,
  playerId,
  playerName,
  isGM,
  freeMove,
  applyLocalUnit,
  refreshUnitsByIds,
  setAllianceLocal,
  setScenarioLocal,
  setZonesLocal,
  setWallsLocal,
  setStructureLocal,
  setShipLocal,
  refreshMapData,
  refreshShipsByIds,
  refreshAllUnits,
  requestEntryTroops,
}: UseGameEngineProps) {
  const { addMessage, addError, addLocalMessage, addLocalError } = useMessageSync(scenarioId);

  // Server-derived undo/redo state (what the RPCs consider undoable right now).
  // Rebuilt on mount, on every scenario_command_log change, and after each action.
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const undoStateRef = useRef<UndoState | null>(null);
  undoStateRef.current = undoState;

  const refreshUndoState = useCallback(async (): Promise<UndoState | null> => {
    const { data, error } = await supabase.rpc('undo_state', { p_scenario_id: scenarioId });
    if (error) {
      console.error('[UndoState] Refresh failed:', error);
      return null;
    }
    const state = (data as unknown) as UndoState;
    setUndoState(state);
    return state;
  }, [scenarioId]);

  // Realtime scenario_command_log events can be missed, so also re-fetch the undo cache
  // on an interval and on window focus (same belt-and-braces as UndoDebugPanel /
  // useTeamAlliances). Keeps the Undo/Redo buttons from going stale mid-session.
  useEffect(() => {
    refreshUndoState();
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') refreshUndoState();
    }, 10000);
    const onFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') refreshUndoState();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshUndoState]);

  /**
   * Apply sub-step deltas to local state (optimistic UI; realtime confirms the
   * server's authoritative apply). `field` picks `from` (undo) or `to`
   * (execute/redo); `reverse` replays newest-first like the server's undo.
   */
  const applyDeltas = useCallback(
    async (steps: SubStep[], field: 'from' | 'to', reverse: boolean, commandSeq?: number): Promise<void> => {
      // Optimistic LOCAL apply only - the server RPCs (execute_command /
      // undo_commands / redo_commands) are the ONLY writers to the DB. Painting
      // local state here keeps the UI snappy; realtime confirms the authoritative
      // apply. (Writing directly to the DB from the client raced realtime and
      // broke undo - each command was written twice with conflicting command_seq.)
      //
      // `commandSeq` is the executing/undone command's authoritative stamp. We set
      // it on the local unit so the realtime handler's stale-event guard can drop
      // any PRE-command realtime event that lands late (the undo "snaps back" bug).
      const list = reverse ? [...steps].reverse() : steps;
      for (const step of list) {
        if (step.type === 'ALLIANCE' && setAllianceLocal) {
          for (const change of step.changes) {
            setAllianceLocal(step.unitId, change[field] as AllianceGroup);
          }
        } else if (step.type === 'ZONE' && setZonesLocal) {
          for (const change of step.changes) {
            if (change.field === 'ground_effects') setZonesLocal(change[field] as GroundEffect[]);
          }
        } else if (step.type === 'WALL' && setWallsLocal) {
          for (const change of step.changes) {
            if (change.field === 'walls') setWallsLocal(change[field] as Walls);
          }
        } else if (step.type === 'STRUCTURE' && setStructureLocal) {
          for (const change of step.changes) {
            if (change.field === 'structures' && change.key) {
              setStructureLocal(change.key, change[field] ?? null);
            }
          }
        } else if (step.type === 'SHIP' && setShipLocal) {
          const patch: Record<string, unknown> = {};
          for (const change of step.changes) {
            if (change.field === 'row') {
              const v = change[field];
              if (v == null) patch.__delete = true;
              else Object.assign(patch, v as Record<string, unknown>);
            } else {
              patch[change.field] = change[field];
            }
          }
          if (Object.keys(patch).length > 0) setShipLocal(step.unitId, patch);
        } else if (step.type === 'CAMPAIGN') {
          // Campaign rows refresh through their own realtime channel; nothing to
          // apply optimistically here.
          continue;
        } else if (step.type === 'SCENARIO' && setScenarioLocal) {
          const update: any = {};
          for (const change of step.changes) {
            update[change.field] = change[field];
          }
          if (Object.keys(update).length > 0) {
            setScenarioLocal(update);
          }
        } else {
          const update: any = {};
          for (const change of step.changes) {
            update[change.field] = change[field];
          }
          if (commandSeq !== undefined) update.commandSeq = commandSeq;
          if (Object.keys(update).length > 0) {
            applyLocalUnit(step.unitId, update);
          }
        }
      }
    },
    [applyLocalUnit, setAllianceLocal, setScenarioLocal, setZonesLocal, setWallsLocal, setStructureLocal, setShipLocal],
  );

  // All unit ids touched by a batch of sub-steps (units written by the command).
  const touchedUnitIds = useCallback(
    (rows: CommandLogRow[]): string[] => {
      const ids: string[] = [];
      for (const row of rows) {
        for (const step of parseSubSteps(row.sub_steps)) {
          if (step.unitId && step.type !== 'ALLIANCE' && step.type !== 'SCENARIO' && step.type !== 'ZONE' && step.type !== 'WALL' && step.type !== 'STRUCTURE' && step.type !== 'SHIP') {
            ids.push(step.unitId);
          }
        }
      }
      return ids;
    },
    [],
  );

  // All shot/ship ids touched by a batch of sub-steps.
  const touchedShipIds = useCallback(
    (rows: CommandLogRow[]): string[] => {
      const ids = new Set<string>();
      for (const row of rows) {
        for (const step of parseSubSteps(row.sub_steps)) {
          if (step.type === 'SHIP' && step.unitId) ids.add(step.unitId);
        }
      }
      return Array.from(ids);
    },
    [],
  );

  // Command headers no longer carry sub_steps; hydrate undo/redo rows before
  // applying their deltas locally. A failed/missing hydration is reported as
  // `incomplete` instead of silently substituting []: that empty payload is what
  // made an undo consume a step while painting nothing (needing a 2nd undo).
  const hydrateCommandRows = useCallback(async (rows: CommandLogRow[]): Promise<{ rows: CommandLogRow[]; incomplete: boolean }> => {
    if (rows.length === 0) return { rows, incomplete: false };
    const ids = rows.map(row => row.id);
    const { data, error } = await supabase
      .from('scenario_command_substeps')
      .select('command_id, sub_steps')
      .in('command_id', ids);
    if (error) {
      console.error('[Undo/Redo] Substep hydration failed:', error);
      return { rows, incomplete: true };
    }
    const byId = new Map((data ?? []).map(row => [row.command_id, row.sub_steps]));
    let incomplete = false;
    const hydrated = rows.map(row => {
      const steps = byId.get(row.id);
      if (steps == null) incomplete = true;
      return { ...row, sub_steps: (steps ?? []) as SubStep[] };
    });
    if (incomplete) console.warn('[Undo/Redo] Some command payloads were missing; forcing a full unit resync.');
    return { rows: hydrated, incomplete };
  }, []);

  const execute = useCallback(
    async (
      actionType: ActionType,
      subSteps: SubStep[],
      description: string,
      options?: { chained?: boolean; message?: string; verboseMessage?: string; localOnly?: boolean; silent?: boolean },
    ): Promise<CommandLogRow | null> => {
      const isChained = options?.chained ?? false;

      // Server-authoritative: apply the deltas and insert the log row in ONE
      // transaction, so the units table and the command log can never diverge.
      const { data, error } = await supabase.rpc('execute_command', {
        p_scenario_id: scenarioId,
        p_player_id: playerId,
        p_player_name: playerName,
        p_action_type: actionType,
        p_description: description,
        p_sub_steps: subSteps,
        p_chained: isChained,
      });
      if (error || !data || (data as any[]).length === 0) {
        const errMsg = error?.message || 'blocked by the server (no permission)';
        const errDetails = error?.details || error?.hint || '';
        const errCode = error?.code || '';
        // Serialize the full error so the DB reason is readable in the console.
        console.error('[CommandLog] Execute failed:', JSON.stringify({
          message: errMsg, code: errCode, details: errDetails, hint: error?.hint,
          actionType, description,
        }, null, 2));
        if (error) {
          addError(`Action failed - ${description}: ${errMsg}${errDetails ? ` (${errDetails})` : ''}`);
        } else {
          // The RPC returned an EMPTY set with no error: a SECURITY DEFINER gate
          // rejected the command (e.g. END_TURN outside the current alliance in a
          // non-GM role). Surface that it was blocked, not silently swallowed.
          addError(`Action blocked by the server (insufficient permissions) - ${description}`);
        }
        return null;
      }

      const row = (data as any[])[0] as CommandLogRow;
      const localRow = { ...row, sub_steps: subSteps } as CommandLogRow;

      // Optimistic local apply for snappiness; realtime confirms.
      // Stamp the local unit with this command's authoritative seq so a late
      // pre-command realtime event can't regress the optimistic paint.
      await applyDeltas(subSteps, 'to', false, row?.seq);

      // Authoritative convergence: refetch the touched units from the DB. The
      // per-change server writes emit multiple realtime events per unit with the
      // SAME command_seq, and the stale-guard applies the first and drops the
      // rest - leaving non-optimistic clients (e.g. the DM) on an intermediate
      // state. Refetching the DB's final row makes every client match the truth,
      // immune to event ordering (same pattern undo/redo already use).
      if (refreshUnitsByIds) {
        const touched = touchedUnitIds([localRow]);
        if (touched.length > 0) await refreshUnitsByIds(touched);
      }

      // Structure edits change `map_data.structures`; re-read it authoritatively so
      // the client can't be left stale by a reordered realtime snapshot (mirrors the
      // units refetch above). The optimistic apply already painted the change.
      if (refreshMapData && subSteps.some(s => s.type === 'STRUCTURE')) {
        await refreshMapData();
      }

      // Ship rows: re-read only the ships touched by this command so the frozen
      // snapshot is authoritative without reloading every ship.
      const shipIds = touchedShipIds([localRow]);
      if (refreshShipsByIds && shipIds.length > 0) {
        await refreshShipsByIds(shipIds);
      }

      // Unit edits (incl. by players editing their own unit) are flagged to everyone.
      // DM-owned unit placement/editing stays on the DM's own screen (isGM); an
      // explicit `localOnly` covers DM ship placement/roster commands.
      // The verbose variant is always recorded alongside the plain text; the
      // "verbose messages" setting only decides which one is DISPLAYED.
      const unitChange = actionType === 'EDIT_UNIT' || actionType === 'PLACE';
      const local = options?.localOnly || (unitChange && isGM);
      const msg = options?.message ?? description;
      const verbose = options?.verboseMessage ?? options?.message;
      if (!options?.silent) {
        if (actionType === 'EDIT_UNIT') {
          if (local) addLocalError(description);
          else addError(description);
        } else if (local) {
          addLocalMessage(msg, verbose);
        } else {
          addMessage(msg, verbose);
        }
      }
      refreshUndoState();
      return row;
    },
    [scenarioId, playerId, playerName, isGM, applyDeltas, refreshUnitsByIds, refreshMapData, refreshShipsByIds, touchedUnitIds, touchedShipIds, addMessage, addError, addLocalMessage, addLocalError, refreshUndoState],
  );

  const subscribeToCommandLog = useCallback((): (() => void) => {
    return subscribeCommandLog(scenarioId, () => { void refreshUndoState(); });
  }, [scenarioId, refreshUndoState]);

  const undo = useCallback(async (): Promise<CommandLogRow[] | null> => {
    // Always fetch a fresh undo_state first - the cached state can lag realtime
    // events, and a stale/null cache is what made undo/redo intermittently do
    // nothing. The RPC still re-validates, so this stays race-safe.
    const fresh = await refreshUndoState();
    const ids = fresh?.undo?.ids;
    if (!ids || ids.length === 0) {
      addMessage('Nothing to undo right now');
      return null;
    }

    const { data, error } = await supabase.rpc('undo_commands', {
      p_scenario_id: scenarioId,
      p_target_ids: ids,
    });
    if (error || !data || (data as any[]).length === 0) {
      addMessage('Cannot undo - another player has moved since, or the action was already undone');
      await refreshUndoState();
      return null;
    }
    const hydrated = await hydrateCommandRows(data as CommandLogRow[]);
    const rows = hydrated.rows;

    // Optimistic revert (newest-first, mirroring the server); realtime confirms.
    // Stamp each reverted unit with its command's authoritative seq so the realtime
    // handler drops the stale pre-undo events (the undo "snaps back" bug).
    for (const entry of [...rows].reverse()) {
      await applyDeltas(parseSubSteps(entry.sub_steps), 'from', true, entry.seq);
    }

    // Authoritative: refetch every touched unit from the DB. Realtime can miss or
    // reorder events, leaving local state divergent (e.g. a hero still marked
    // attached after an undo) - and the NEXT command computed from that stale
    // local state would corrupt the DB. The DB is the only truth after an undo.
    // `force` bypasses the revision guard: the undo RPC is the latest state, so
    // this refetch must win even if a realtime event bumped the revision.
    const touched = touchedUnitIds(rows);
    if (needsFullUnitResync(hydrated.incomplete, touched)) {
      if (refreshAllUnits) await refreshAllUnits();
    } else if (refreshUnitsByIds) {
      await refreshUnitsByIds(touched, { force: true });
    }
    if (refreshShipsByIds) {
      const ids = touchedShipIds(rows);
      if (ids.length > 0) await refreshShipsByIds(ids);
    }

    addMessage(rows.length > 1 ? `Undid: ${rows[0].description} - ${rows.length} items` : `Undid: ${rows[0].description}`);
    refreshUndoState();
    return rows;
  }, [scenarioId, addMessage, refreshUndoState, applyDeltas, touchedUnitIds, refreshUnitsByIds, refreshAllUnits, refreshShipsByIds, touchedShipIds, hydrateCommandRows]);

  const redo = useCallback(async (): Promise<CommandLogRow[] | null> => {
    const fresh = await refreshUndoState();
    const ids = fresh?.redo?.ids;
    if (!ids || ids.length === 0) {
      addMessage('Nothing to redo right now');
      return null;
    }

    const { data, error } = await supabase.rpc('redo_commands', {
      p_scenario_id: scenarioId,
      p_target_ids: ids,
    });
    if (error || !data || (data as any[]).length === 0) {
      addMessage('Cannot redo - a new action has been made since, or the redo target is gone');
      await refreshUndoState();
      return null;
    }
    const hydrated = await hydrateCommandRows(data as CommandLogRow[]);
    const rows = hydrated.rows;

    // Optimistic re-apply (chronological); realtime confirms.
    for (const entry of rows) {
      await applyDeltas(parseSubSteps(entry.sub_steps), 'to', false, entry.seq);
    }

    // Authoritative refetch - same rationale as undo (local/DB divergence would
    // corrupt the next command computed from stale local state).
    const touched = touchedUnitIds(rows);
    if (needsFullUnitResync(hydrated.incomplete, touched)) {
      if (refreshAllUnits) await refreshAllUnits();
    } else if (refreshUnitsByIds) {
      await refreshUnitsByIds(touched, { force: true });
    }
    if (refreshShipsByIds) {
      const ids = touchedShipIds(rows);
      if (ids.length > 0) await refreshShipsByIds(ids);
    }

    addMessage(rows.length > 1 ? `Redid: ${rows[0].description} - ${rows.length} items` : `Redid: ${rows[0].description}`);
    refreshUndoState();
    return rows;
  }, [scenarioId, addMessage, refreshUndoState, applyDeltas, touchedUnitIds, refreshUnitsByIds, refreshAllUnits, refreshShipsByIds, touchedShipIds, hydrateCommandRows]);

  const canUndo = useCallback((): boolean => {
    return !!undoStateRef.current?.undo?.canUndo;
  }, []);

  const canRedo = useCallback((): boolean => {
    return !!undoStateRef.current?.redo?.canRedo;
  }, []);

  const peekUndoChainLength = useCallback((): number => {
    return undoStateRef.current?.undo?.count ?? 0;
  }, []);

  // Zone-entry damage: ground zones currently on the board (registered by the
  // map). A zone with kind 'entry' damages any unit that lands on its hex.
  const groundZonesRef = useRef<GroundEffect[]>([]);
  const syncZoneEffects = useCallback((zones: GroundEffect[]) => {
    groundZonesRef.current = zones;
  }, []);

  const entryDamageSteps = async (actor: Unit, hex: Hex, zones: GroundEffect[]): Promise<{ steps: SubStep[]; messages: string[]; verboseMessages: string[] }> => {
    const steps: SubStep[] = [];
    const messages: string[] = [];
    const verboseMessages: string[] = [];
    for (const z of zones.filter(z => z.kind === 'entry' && modifierAmount(z.dice) !== 0 && z.q === hex.q && z.r === hex.r)) {
      // Ask how many troops are caught (troops behind may stop at the boundary).
      let affected = Math.max(0, actor.currentTroopCount ?? 0);
      if (requestEntryTroops) {
        try {
          affected = await requestEntryTroops(actor, z);
        } catch {
          affected = Math.max(0, actor.currentTroopCount ?? 0);
        }
      }
      if (affected <= 0) continue;
      const { changes, detail } = resolveEffectDamage(actor, {
        dice: z.dice,
        healing: z.healing,
        savingThrow: z.savingThrow,
        saveDC: z.saveDC,
        onSaveHalfOrNeg: z.onSaveHalfOrNeg,
      }, Math.random, affected);
      steps.push({
        type: 'DAMAGE',
        description: `${actor.unitName} entered ${z.name} (${affected} troop${affected === 1 ? '' : 's'}, ${z.dice ?? ''}${z.healing ? ' healing' : ' damage'})`,
        unitId: actor.id,
        changes,
      });
      messages.push(describeEffectDamage(actor.unitName, z.name, detail, false));
      verboseMessages.push(describeEffectDamage(actor.unitName, z.name, detail, true));
    }
    return { steps, messages, verboseMessages };
  };

  // Stat zones (ac/morale/movement) materialize as zone-membership effects.
  // Reconcile them as part of a move so entering/leaving a zone applies/restores
  // immediately instead of waiting for the unit's next activation.
  const zoneMembershipSteps = (unit: Unit, hex: Hex, zones: GroundEffect[]): SubStep[] => {
    const moved: Unit = { ...unit, hex: { q: hex.q, r: hex.r, s: -hex.q - hex.r } };
    const { changes } = computeZoneReconcile(moved, zones);
    if (changes.length === 0) return [];
    return [{
      type: 'EFFECT',
      description: `${unit.unitName} - ground effect membership updated`,
      unitId: unit.id,
      changes,
    }];
  };

  const moveUnitRecorded = useCallback(
    async (unit: Unit, targetHex: Hex, cost: number, maxMP: number, attachedHero?: Unit | null, heroMaxMP?: number, description?: string, options?: { chained?: boolean; message?: string; verboseMessage?: string; stopInZoc?: boolean; breakToFormation?: string; elevation?: number; surface?: number }): Promise<void> => {
      // A deployed war machine cannot move (only a DM free-move reposition may).
      if (unit.deployedWarMachine && !freeMove) {
        addError(`${unit.unitName} is a deployed war machine and cannot move - change formation to Open Order or Scattered first.`);
        return;
      }
      // The pool is chosen by origin/end elevation RELATIVE TO THE SURFACE (dynamic
      // ground): an airborne start or end is a FLY move; otherwise ground. Heroes
      // convert actions at the prorated rate (5 actions = 1 full move); units keep
      // the "1 action = 1 full MP pool" economy - both per pool.
      const mode = movePoolMode(unit, options?.elevation, options?.surface ?? 0);
      const poolMax = mode === 'fly' ? flyMax(unit) : maxMP;
      const budget = moveBudgetUnit(unit, mode);
      const { movementPointsAvailable, actionsAvailable } = unit.isHero
        ? applyHeroMoveCost(budget, cost, poolMax)
        : applyMoveCost(budget, cost, poolMax);
      const mpField = mode === 'fly' ? 'flySpeedAvailable' : 'movementPointsAvailable';
      const mpFrom = mode === 'fly' ? (unit.flySpeedAvailable ?? 0) : unit.movementPointsAvailable;
      const zones = groundZonesRef.current;
      const stop = forcedStopZone(targetHex, zones);
      // Entering a hostile kill zone ends the move: any leftover MP is spent
      // (the unit may still act/move with another action, but not this pool).
      // A forced-stop zone additionally consumes every remaining action.
      const mpTo = stop ? 0 : (options?.stopInZoc ? 0 : movementPointsAvailable);
      const actionsTo = stop ? 0 : actionsAvailable;
      const subSteps: SubStep[] = [
        {
          type: 'MOVE',
          description: description ?? `${unit.unitName} moved to (${targetHex.q}, ${targetHex.r})`,
          unitId: unit.id,
          changes: [
            { field: 'hex', from: { ...unit.hex }, to: { ...targetHex } },
            { field: mpField, from: mpFrom, to: mpTo },
            { field: 'actionsAvailable', from: unit.actionsAvailable, to: actionsTo },
          ],
        },
      ];

      // A host with an attached hero moves the combined unit. GROUND moves share
      // the cost (the hero's own MP/actions); a RIDER rides free (MP drains
      // proportionally, never converts an action). FLY moves drain the passenger
      // PASSIVELY (proportional to the host's spent fly pool) and never limit it.
      if (attachedHero && heroMaxMP) {
        const heroChanges: { field: string; from: any; to: any }[] = [
          { field: 'hex', from: { ...attachedHero.hex }, to: { ...targetHex } },
        ];
        if (mode === 'fly') {
          const drain = passengerDrain(cost, flyMax(unit), attachedHero, heroMaxMP);
          heroChanges.push({ field: 'movementPointsAvailable', from: attachedHero.movementPointsAvailable, to: drain.movementPointsAvailable });
          if ((attachedHero.flySpeed ?? 0) > 0 || (attachedHero.flySpeedAvailable ?? 0) !== drain.flySpeedAvailable) {
            heroChanges.push({ field: 'flySpeedAvailable', from: attachedHero.flySpeedAvailable ?? 0, to: drain.flySpeedAvailable });
          }
        } else {
          let heroMp: number;
          let heroActions: number;
          if (attachedHero.attachedPosition === 'rider') {
            heroMp = Math.max(0, attachedHero.movementPointsAvailable - cost);
            heroActions = attachedHero.actionsAvailable;
          } else {
            const heroCost = attachedHero.isHero
              ? applyHeroMoveCost(attachedHero, cost, heroMaxMP)
              : applyMoveCost(attachedHero, cost, heroMaxMP);
            heroMp = heroCost.movementPointsAvailable;
            heroActions = heroCost.actionsAvailable;
          }
          heroChanges.push({ field: 'movementPointsAvailable', from: attachedHero.movementPointsAvailable, to: stop ? 0 : (options?.stopInZoc ? 0 : heroMp) });
          heroChanges.push({ field: 'actionsAvailable', from: attachedHero.actionsAvailable, to: stop ? 0 : heroActions });
        }
        subSteps.push({
          type: 'MOVE',
          description: `${attachedHero.unitName} moved with ${unit.unitName}`,
          unitId: attachedHero.id,
          changes: heroChanges,
        });
      }

      // A `max_org_level_allowed` gate broke the formation mid-move - fold the
      // break into this command so undo reverts move + break atomically.
      if (options?.breakToFormation && options.breakToFormation !== unit.currentFormation) {
        subSteps.push({
          type: 'FORMATION',
          description: `${unit.unitName} breaks formation to ${options.breakToFormation}`,
          unitId: unit.id,
          changes: [
            { field: 'currentFormation', from: unit.currentFormation, to: options.breakToFormation },
          ],
        });
      }


      // Elevation change rides the MOVE command (one undo entry): taking off
      // auto-caps a formed flyer to Open Order, and a rider follows its mount.
      if (options?.elevation != null && options.elevation !== (unit.elevation ?? 0)) {
        const elevChanges: { field: string; from: any; to: any }[] = [
          { field: 'elevation', from: unit.elevation ?? 0, to: options.elevation },
        ];
        if (options.elevation > 0) {
          const capped = flyingFormationCap(unit.currentFormation);
          if (capped !== unit.currentFormation) {
            elevChanges.push({ field: 'currentFormation', from: unit.currentFormation, to: capped });
            elevChanges.push({ field: 'organizationLevel', from: unit.organizationLevel, to: getOrganizationLevel(capped) });
          }
        }
        subSteps.push({
          type: 'ELEVATE',
          description: `${unit.unitName} ${options.elevation > (unit.elevation ?? 0) ? 'climbs to' : 'descends to'} ${options.elevation} ft`,
          unitId: unit.id,
          changes: elevChanges,
        });
        if (attachedHero) {
          subSteps.push({
            type: 'ELEVATE',
            description: `${attachedHero.unitName} follows to ${options.elevation} ft`,
            unitId: attachedHero.id,
            changes: [{ field: 'elevation', from: attachedHero.elevation ?? 0, to: options.elevation }],
          });
        }
      }

      // Zone traps: landing on an 'entry' zone deals its damage this same command.
      const unitEntry = await entryDamageSteps(unit, targetHex, zones);
      subSteps.push(...unitEntry.steps);
      const entryMessages = [...unitEntry.messages];
      const entryVerbose = [...unitEntry.verboseMessages];
      if (stop) {
        entryMessages.push(`${unit.unitName} is halted by ${stop.name} - all actions & MP spent`);
        entryVerbose.push(`${unit.unitName} is halted by ${stop.name} - all actions & MP spent`);
      }
      if (attachedHero) {
        const heroEntry = await entryDamageSteps(attachedHero, targetHex, zones);
        subSteps.push(...heroEntry.steps);
        entryMessages.push(...heroEntry.messages);
        entryVerbose.push(...heroEntry.verboseMessages);
      }
      // Enter/leave stat zones immediately (zone-membership reconcile).
      subSteps.push(...zoneMembershipSteps(unit, targetHex, zones));
      if (attachedHero) subSteps.push(...zoneMembershipSteps(attachedHero, targetHex, zones));
      const message = [options?.message, ...entryMessages].filter(Boolean).join('  -  ');
      const verboseMessage = [options?.verboseMessage, options?.message, ...entryVerbose].filter(Boolean).join('  -  ');
      await execute('MOVE', subSteps, subSteps[0].description, { ...options, message: message || undefined, verboseMessage: verboseMessage || undefined });
    },
    [execute, entryDamageSteps, requestEntryTroops, addError, freeMove],
  );

  const moveUnitFree = useCallback(
    async (unit: Unit, targetHex: Hex, attachedHero?: Unit | null, breakToFormation?: string, elevation?: number): Promise<void> => {
      const unitChanges: { field: string; from: any; to: any }[] = [
        { field: 'hex', from: { ...unit.hex }, to: { ...targetHex } },
      ];
      // A grounded free move steps the unit down to the destination surface.
      if (elevation != null && elevation !== (unit.elevation ?? 0)) {
        unitChanges.push({ field: 'elevation', from: unit.elevation ?? 0, to: elevation });
      }
      const subSteps: SubStep[] = [
        {
          type: 'MOVE',
          description: `${unit.unitName} moved freely to (${targetHex.q}, ${targetHex.r})`,
          unitId: unit.id,
          changes: unitChanges,
        },
      ];
      if (attachedHero) {
        const heroChanges: { field: string; from: any; to: any }[] = [
          { field: 'hex', from: { ...attachedHero.hex }, to: { ...targetHex } },
        ];
        if (elevation != null && elevation !== (attachedHero.elevation ?? 0)) {
          heroChanges.push({ field: 'elevation', from: attachedHero.elevation ?? 0, to: elevation });
        }
        subSteps.push({
          type: 'MOVE',
          description: `${attachedHero.unitName} moved with ${unit.unitName}`,
          unitId: attachedHero.id,
          changes: heroChanges,
        });
      }
      if (breakToFormation && breakToFormation !== unit.currentFormation) {
        subSteps.push({
          type: 'FORMATION',
          description: `${unit.unitName} breaks formation to ${breakToFormation}`,
          unitId: unit.id,
          changes: [
            { field: 'currentFormation', from: unit.currentFormation, to: breakToFormation },
          ],
        });
      }
      // Zone traps apply on free-move landings too.
      const zones = groundZonesRef.current;
      const unitEntry = await entryDamageSteps(unit, targetHex, zones);
      subSteps.push(...unitEntry.steps);
      const entryMessages = [...unitEntry.messages];
      const entryVerbose = [...unitEntry.verboseMessages];
      if (attachedHero) {
        const heroEntry = await entryDamageSteps(attachedHero, targetHex, zones);
        subSteps.push(...heroEntry.steps);
        entryMessages.push(...heroEntry.messages);
        entryVerbose.push(...heroEntry.verboseMessages);
      }
      // Enter/leave stat zones immediately (zone-membership reconcile).
      subSteps.push(...zoneMembershipSteps(unit, targetHex, zones));
      if (attachedHero) subSteps.push(...zoneMembershipSteps(attachedHero, targetHex, zones));
      const text = [subSteps[0].description, ...entryMessages].join('  -  ');
      const verboseText = [subSteps[0].description, ...entryVerbose].join('  -  ');
      await execute('MOVE', subSteps, subSteps[0].description, { message: text, verboseMessage: verboseText });
    },
    [execute, entryDamageSteps, requestEntryTroops],
  );

  const rotateUnit = useCallback(
    async (unit: Unit, direction: 'left' | 'right', maxMP: number, steps = 1, surface = 0): Promise<void> => {
      const delta = direction === 'left' ? -steps : steps;
      const newFacing = ((unit.facing + delta) % 6 + 6) % 6;
      const changes: { field: string; from: any; to: any }[] = [
        { field: 'facing', from: unit.facing, to: newFacing },
      ];
      // Movement only pays distance; turning pays its own directional cost -
      // 1 MP per 60deg rotate, free for Heroes, Scattered, Routed, and free-move.
      const freeRotate = unit.isHero || freeMove || unit.currentFormation === 'Scattered' || isUnitRouted(unit);
      const isAboutTurn = steps === 3;
      // A DEPLOYED war machine turns the MACHINE itself: 2 actions per 60deg
      // step, no MP, and never a 180deg about-turn. Unit form uses normal rules.
      if (unit.deployedWarMachine && isAboutTurn) {
        addMessage(`${unit.unitName} (deployed war machine) cannot about-turn - only a 60deg turn is allowed`);
        return;
      }
      const wmActionCost = warMachineTurnActionCost(unit, steps);

      // Mounted units in Close Order are unable to turn around (180deg about-turn).
      if (isAboutTurn && (unit.mountId || unit.mountName) && unit.currentFormation === 'Close Order') {
        addMessage(`${unit.unitName} (mounted, Close Order) cannot about-turn - unable to turn around in close formation`);
        return;
      }

      if (wmActionCost != null) {
        changes.push({
          field: 'actionsAvailable',
          from: unit.actionsAvailable,
          to: unit.actionsAvailable - wmActionCost,
        });
      } else if (!freeRotate) {
        // A 180deg about-turn is a single maneuver with its own setting cost
        // (mounted units pay more); ordinary rotations cost 1 MP per 60deg.
        const cost = isAboutTurn
          ? (unit.mountId || unit.mountName
              ? getSetting('about_turn_cost_mounted', 2)
              : getSetting('about_turn_cost_foot', 1))
          : 1;
        // Airborne FLYERS turn on the fly pool; grounded units (and elevated
        // non-flyers, e.g. a climber) on ground MP.
        const fly = usesFlyPool(unit, surface);
        const poolMax = fly ? flyMax(unit) : maxMP;
        const budget = moveBudgetUnit(unit, fly ? 'fly' : 'ground');
        const { movementPointsAvailable, actionsAvailable } = applyMpSpend(budget, cost, poolMax);
        changes.push({
          field: fly ? 'flySpeedAvailable' : 'movementPointsAvailable',
          from: fly ? (unit.flySpeedAvailable ?? 0) : unit.movementPointsAvailable,
          to: movementPointsAvailable,
        });
        if (actionsAvailable !== unit.actionsAvailable) {
          changes.push({ field: 'actionsAvailable', from: unit.actionsAvailable, to: actionsAvailable });
        }
      }
      let desc = `${unit.unitName} rotated ${direction}${steps > 1 ? ` ${steps * 60}deg` : ''}`;
      // A 180deg about-face also costs organization levels (special maneuver).
      if (wmActionCost != null) {
        desc = `${unit.unitName} turned its war machine ${direction}${steps > 1 ? ` ${steps * 60} deg` : ''} (${wmActionCost} actions)`;
      }
      if (isAboutTurn && !freeRotate && wmActionCost == null) {
        const penalty = Math.max(0, getSetting('about_turn_org_penalty', 1));
        let current = unit.currentFormation;
        for (let i = 0; i < penalty; i++) {
          const lower = nextLowerFormation(current);
          if (!lower) break;
          current = lower;
        }
        if (current !== unit.currentFormation) {
          changes.push({ field: 'currentFormation', from: unit.currentFormation, to: current });
          desc = `${unit.unitName} about-faced (${unit.mountId || unit.mountName ? getSetting('about_turn_cost_mounted', 2) : getSetting('about_turn_cost_foot', 1)} MP, -${penalty} org)`;
        } else {
          desc = `${unit.unitName} about-faced`;
        }
      }
      const subSteps: SubStep[] = [
        {
          type: 'ROTATE',
          description: desc,
          unitId: unit.id,
          changes,
        },
      ];
      await execute('ROTATE', subSteps, desc);
    },
    [execute, freeMove, addMessage],
  );

  const changeFormation = useCallback(
    async (unit: Unit, formation: string, formationsMap: Record<string, Formation>, surface = 0): Promise<void> => {
      // A deployed war machine may only change to Open Order or Scattered; either
      // choice ends deployment (existing formation-change cost applies).
      if (unit.deployedWarMachine && formation !== 'Open Order' && formation !== 'Scattered') {
        addMessage(`${unit.unitName} (deployed war machine) can only change to Open Order or Scattered`);
        return;
      }
      // Shield Wall requires a shield in hand - a two-handed weapon blocks it too.
      if (formation === 'Shield Wall') {
        if (!unit.isShielded) {
          addMessage(`${unit.unitName} cannot form Shield Wall without a shield`);
          return;
        }
        const activeWeapon = parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0];
        if (activeWeapon?.isTwoHanded) {
          addMessage(`${unit.unitName} cannot form Shield Wall while wielding ${activeWeapon.name} (two-handed)`);
          return;
        }
      }
      const oldForm = formationsMap[unit.currentFormation];
      const newForm = formationsMap[formation];
      const oldMult = oldForm?.movement_multiplier ?? 1;
      const newMult = newForm?.movement_multiplier ?? 1;
      // Airborne FLYERS pay formation changes from the fly pool (raw flySpeed);
      // grounded units - and elevated non-flyers (a climber) - from ground MP.
      const fly = usesFlyPool(unit, surface);
      const oldEffectiveMax = fly ? flyMax(unit) : computeEffectiveMovement(unit, oldMult);
      const newEffectiveMax = fly ? flyMax(unit) : computeEffectiveMovement(unit, newMult);
      const budget = moveBudgetUnit(unit, fly ? 'fly' : 'ground');
      const { movementPointsAvailable: newAvailable, actionsAvailable: newActions } = applyFormationChange(
        budget,
        oldEffectiveMax,
        newEffectiveMax,
      );

      const changes: { field: string; from: any; to: any }[] = [
        { field: 'currentFormation', from: unit.currentFormation, to: formation },
      ];
      if (unit.deployedWarMachine) {
        // Changing formation out of deployed is the only way back to unit form.
        changes.push({ field: 'deployedWarMachine', from: true, to: false });
        changes.push({ field: 'organizationLevel', from: unit.organizationLevel, to: getOrganizationLevel(formation) });
      }

      if (!unit.isHero && !freeMove) {
        changes.push({
          field: fly ? 'flySpeedAvailable' : 'movementPointsAvailable',
          from: fly ? (unit.flySpeedAvailable ?? 0) : unit.movementPointsAvailable,
          to: newAvailable,
        });
        if (newActions !== unit.actionsAvailable) {
          changes.push({ field: 'actionsAvailable', from: unit.actionsAvailable, to: newActions });
        }
      }

      if (isUnitRouted(unit) && formation !== 'Routed') {
        const effectiveMorale = unit.baseMorale + unit.currentMoraleModifier + (newForm?.morale_modifier ?? 0);
        if (effectiveMorale <= 0) {
          addMessage(`${unit.unitName} cannot rally - effective morale ${effectiveMorale}`);
          return;
        }
        changes.push({ field: 'isRouting', from: true, to: false });
      }

      const subSteps: SubStep[] = [
        {
          type: 'FORMATION',
          description: `${unit.unitName} changed formation to ${formation}`,
          unitId: unit.id,
          changes,
        },
      ];
      await execute('FORMATION', subSteps, subSteps[0].description);
    },
    [execute, addMessage, freeMove],
  );

  // Rally (context menu): a routed unit recovers to Scattered (heroes to Hero)
  // and spends the rest of its turn - all actions and MP cleared. One command, so
  // it undoes as a single step.
  const rallyUnit = useCallback(
    async (unit: Unit): Promise<void> => {
      const target = unit.isHero ? 'Hero' : 'Scattered';
      const changes = [
        { field: 'currentFormation', from: unit.currentFormation, to: target },
        { field: 'organizationLevel', from: unit.organizationLevel, to: 0 },
        { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: 0 },
        { field: 'actionsAvailable', from: unit.actionsAvailable, to: 0 },
      ];
      await execute('FORMATION', [{
        type: 'FORMATION',
        description: `${unit.unitName} rallies to ${target}`,
        unitId: unit.id,
        changes,
      }], `${unit.unitName} rallies to ${target} - no actions left`);
    },
    [execute],
  );

  const assignTeam = useCallback(
    async (unit: Unit, team: string): Promise<void> => {
      const subSteps: SubStep[] = [
        {
          type: 'TEAM',
          description: `${unit.unitName} assigned to ${team}`,
          unitId: unit.id,
          changes: [{ field: 'team', from: unit.team, to: team }],
        },
      ];
      await execute('TEAM', subSteps, subSteps[0].description);
    },
    [execute],
  );

  const selectWeapon = useCallback(
    async (unit: Unit, weaponIndex: number): Promise<void> => {
      const weapons = parseWeapons(unit.weaponString || '');
      const nextWeapon = weapons[weaponIndex];
      if (!nextWeapon) return;
      if (!canUnitUseWeapon(unit, nextWeapon)) {
        addMessage(unit.deployedWarMachine
          ? `${unit.unitName} is a deployed war machine and can only use its war-machine weapon`
          : `${unit.unitName} cannot use ${nextWeapon.name} in unit form`);
        return;
      }

      // A two-handed weapon cannot be used while in Shield Wall.
      if (nextWeapon.isTwoHanded && unit.currentFormation === 'Shield Wall') {
        addMessage(`${unit.unitName} cannot wield ${nextWeapon.name} in Shield Wall - drop the formation first`);
        return;
      }

      // Shield is unusable while a two-handed weapon is active: currentAc (the
      // shield-adjusted base) drops by 2. `ac` effects are derived auras, so no
      // effect rebase is needed here.
      const shieldPenalty = unit.isShielded && nextWeapon.isTwoHanded ? 2 : 0;
      const nextAc = (unit.baselineAc || 10) - shieldPenalty;
      const fromAc = unit.currentAc;
      const acChanges = nextAc !== fromAc
        ? [{ field: 'currentAc', from: fromAc, to: nextAc }]
        : [];

      const subSteps: SubStep[] = [
        {
          type: 'WEAPON_SELECT',
          description: `${unit.unitName} switches to ${nextWeapon.name}${shieldPenalty > 0 ? ' (drops shield, -2 AC)' : ''}`,
          unitId: unit.id,
          changes: [
            { field: 'activeWeaponIndex', from: unit.activeWeaponIndex ?? 0, to: weaponIndex },
            ...acChanges,
          ],
        },
      ];
      await execute('WEAPON_SELECT', subSteps, subSteps[0].description);
    },
    [execute, addMessage],
  );

  const toggleHide = useCallback(
    async (unit: Unit): Promise<void> => {
      const newHidden = !unit.hidden;
      const subSteps: SubStep[] = [
        {
          type: 'HIDE',
          description: `${unit.unitName} ${newHidden ? 'hidden' : 'unhidden'}`,
          unitId: unit.id,
          changes: [{ field: 'hidden', from: unit.hidden, to: newHidden }],
        },
      ];
      await execute('TOGGLE_HIDE', subSteps, subSteps[0].description);
    },
    [execute],
  );

  /** GM-only: manually set a unit to rout (no un-rout). Undoable via the log. */
  const setRouting = useCallback(
    async (unit: Unit): Promise<void> => {
      if (isUnitRouted(unit) || unit.ignoreMoraleChecks) return;
      const subSteps: SubStep[] = [
        {
          type: 'ROUT',
          description: `${unit.unitName} routed (GM)`,
          unitId: unit.id,
          changes: [
            { field: 'currentFormation', from: unit.currentFormation, to: 'Routed' },
          ],
        },
      ];
      await execute('ROUT', subSteps, `${unit.unitName} routed!`);
    },
    [execute],
  );

  const placeUnit = useCallback(
    async (unit: Unit): Promise<void> => {
      const subSteps: SubStep[] = [
        {
          type: 'PLACE',
          description: `Placed ${unit.unitName} at (${unit.hex.q}, ${unit.hex.r})`,
          unitId: unit.id,
          changes: [
            { field: 'isDeleted', from: true, to: false },
          ],
          payload: unit,
        },
      ];
      await execute('PLACE', subSteps, subSteps[0].description);
    },
    [execute],
  );

  const attachHero = useCallback(
    async (
      hero: Unit,
      targetUnit: Unit,
      position: 'front' | 'back' | 'rider',
      heroMaxMP: number,
      cost = 1,
      isFree = freeMove,
    ): Promise<void> => {
      const changes: { field: string; from: any; to: any }[] = [
        { field: 'attachedToUnitId', from: null, to: targetUnit.id },
        { field: 'attachedPosition', from: null, to: position },
        { field: 'hex', from: { ...hero.hex }, to: { ...targetUnit.hex } },
      ];
      // Attached heroes share the host's level (structure top / air host).
      if ((hero.elevation ?? 0) !== (targetUnit.elevation ?? 0)) {
        changes.push({ field: 'elevation', from: hero.elevation ?? 0, to: targetUnit.elevation ?? 0 });
      }
      // Attaching pays the host hex's ENTRY cost from the hero's GROUND pool
      // (a same-level step, never flight); actions convert at the prorated rate.
      if (!isFree) {
        const budget = moveBudgetUnit(hero, 'ground');
        const { movementPointsAvailable, actionsAvailable } = applyHeroMoveCost(budget, cost, heroMaxMP);
        changes.push({
          field: 'movementPointsAvailable',
          from: hero.movementPointsAvailable,
          to: movementPointsAvailable,
        });
        if (actionsAvailable !== hero.actionsAvailable) {
          changes.push({ field: 'actionsAvailable', from: hero.actionsAvailable, to: actionsAvailable });
        }
      }
      const subSteps: SubStep[] = [
        {
          type: 'ATTACH_HERO',
          description: `${hero.unitName} attached to ${targetUnit.unitName} (${position})`,
          unitId: hero.id,
          changes,
        },
      ];
      await execute('ATTACH_HERO', subSteps, subSteps[0].description);
    },
    [execute, freeMove],
  );

  const swapHeroPosition = useCallback(
    async (hero: Unit): Promise<void> => {
      if (!hero.attachedToUnitId) return;
      const newPosition = hero.attachedPosition === 'back' ? 'front' : 'back';
      // A front/back swap is a reposition WITHIN the same hex - free.
      const changes: { field: string; from: any; to: any }[] = [
        { field: 'attachedPosition', from: hero.attachedPosition, to: newPosition },
      ];
      const subSteps: SubStep[] = [
        {
          type: 'SWAP_HERO_POSITION',
          description: `${hero.unitName} moved to ${newPosition}`,
          unitId: hero.id,
          changes,
        },
      ];
      await execute('SWAP_HERO_POSITION', subSteps, subSteps[0].description);
    },
    [execute],
  );

  const elevateUnit = useCallback(
    async (unit: Unit, newElevation: number, opts?: { chained?: boolean; attachedHero?: Unit | null }): Promise<void> => {
      const from = unit.elevation ?? 0;
      const changes: { field: string; from: any; to: any }[] = [
        { field: 'elevation', from, to: newElevation },
      ];
      // Auto-cap a formed flyer to Open Order (or lower) when it goes airborne.
      if (newElevation > 0) {
        const capped = flyingFormationCap(unit.currentFormation);
        if (capped !== unit.currentFormation) {
          changes.push({ field: 'currentFormation', from: unit.currentFormation, to: capped });
          changes.push({ field: 'organizationLevel', from: unit.organizationLevel, to: getOrganizationLevel(capped) });
        }
      }
      const subSteps: SubStep[] = [
        {
          type: 'ELEVATE',
          description: `${unit.unitName} ${newElevation > from ? 'climbs to' : newElevation < from ? 'descends to' : 'holds at'} ${newElevation} ft`,
          unitId: unit.id,
          changes,
        },
      ];
      // A rider follows its mount's elevation.
      if (opts?.attachedHero) {
        subSteps.push({
          type: 'ELEVATE',
          description: `${opts.attachedHero.unitName} follows to ${newElevation} ft`,
          unitId: opts.attachedHero.id,
          changes: [{ field: 'elevation', from: opts.attachedHero.elevation ?? 0, to: newElevation }],
        });
      }
      await execute('ELEVATE', subSteps, subSteps[0].description, { ...(opts?.chained ? { chained: true } : {}) });
    },
    [execute],
  );

  const charge = useCallback(
    async (
      unit: Unit,
      opts?: { maxMP?: number; flyMax?: number; airborne?: boolean },
    ): Promise<void> => {
      // A charge always consumes one action, converted into a full movement pool
      // added to the current pool. This bounds charges by the action count while
      // the charge move itself spends the converted MP; the free attack is free.
      const airborne = !!opts?.airborne;
      const rawPool = airborne ? (opts?.flyMax ?? flyMax(unit)) : (opts?.maxMP ?? unit.movementPoints);
      // Units convert one action into a full pool; heroes use their normal
      // prorated action conversion so a hero charge cannot grant a full extra move.
      const pool = chargeDeclarationPool(unit.isHero, rawPool);
      const field = airborne ? 'flySpeedAvailable' : 'movementPointsAvailable';
      const from = airborne ? (unit.flySpeedAvailable ?? 0) : unit.movementPointsAvailable;
      const subSteps: SubStep[] = [
        {
          type: 'CHARGE',
          description: `${unit.unitName} started a charge (1 action -> ${pool} ${airborne ? 'fly' : 'move'} MP)`,
          unitId: unit.id,
          changes: [
            { field: 'isCharging', from: false, to: true },
            { field: 'chargeDistance', from: 0, to: 0 },
            { field: 'actionsAvailable', from: unit.actionsAvailable, to: unit.actionsAvailable - 1 },
            { field, from, to: from + pool },
          ],
        },
      ];
      await execute('CHARGE', subSteps, subSteps[0].description);
    },
    [execute],
  );

  const endTurn = useCallback(
    async (args: {
      currentAlliance: AllianceGroup | null;
      alliances: Record<string, AllianceGroup>;
      units: Unit[];
      formationsMap: Record<string, Formation>;
      turnNumber: number;
      freeMove: boolean;
      /** Spelljammer mode: wildspace splits a round into 5 steps. */
      shipMode?: 'atmosphere' | 'wildspace';
      /** Current wildspace step (1..5). */
      shipStep?: number;
      /** Ship instances to reset/advance for the new step/turn. */
      ships?: ShipRuntime[];
      zones?: GroundEffect[];
      /** Placed structures + templates - to resolve units left floating by removal. */
      structures?: MapStructures;
      structureTemplates?: Record<string, StructureTemplate>;
    }): Promise<{ next: AllianceGroup; wrapped: boolean; turnNumber: number; shipStep: number; freeMoveEnded: boolean; ok: boolean; zonesAfter: GroundEffect[] }> => {
      const activeGroups = getActiveGroups(args.alliances);
      const turnRes = advanceTurn(args.currentAlliance, activeGroups);
      const leavingFreePlay = args.currentAlliance === null;
      const wildspace = args.shipMode === 'wildspace';
      const currentStep = wildspace ? Math.min(5, Math.max(0, args.shipStep ?? 1)) : 1;
      let next = turnRes.next;
      let wrapped = turnRes.wrapped;
      let newTurnNumber: number;
      let newStep = currentStep;
      if (wildspace) {
        if (currentStep === 0) {
          // End Declaration: the DM starts the first alliance's step 1. The
          // round number was already advanced when step 5 -> 0.
          newStep = 1;
          wrapped = false;
          newTurnNumber = args.turnNumber;
          next = (activeGroups.length > 0 ? activeGroups : ALLIANCE_ORDER)[0] ?? 'friendly';
        } else {
          // Each alliance takes one step; a full alliance cycle advances the step,
          // and wrapping step 5 -> 0 opens the next round's declaration phase.
          const stepRes = advanceShipStep(currentStep, turnRes.wrapped, leavingFreePlay);
          newStep = stepRes.step;
          wrapped = stepRes.wrapped;
          newTurnNumber = (leavingFreePlay || wrapped) ? args.turnNumber + 1 : args.turnNumber;
          // Step 0 is alliance-less; keep a stable group for clients that still
          // read current_turn_alliance during the phase.
          if (newStep === 0) next = (activeGroups.length > 0 ? activeGroups : ALLIANCE_ORDER)[0] ?? 'friendly';
        }
      } else {
        // Turn 0 = free play (null alliance). The first End Turn leaves free play and
        // begins Turn 1, which also counts as a turn boundary (turn_number + 1).
        newTurnNumber = (leavingFreePlay || wrapped) ? args.turnNumber + 1 : args.turnNumber;
      }

      // Step 0 is the common declaration phase: no alliance turn refresh.
      const declarationPhase = wildspace && newStep === 0;
      const changes: { field: string; from: any; to: any }[] = [
        { field: 'current_turn_alliance', from: args.currentAlliance ?? null, to: next },
        { field: 'turn_number', from: args.turnNumber, to: newTurnNumber },
      ];
      if (wildspace && newStep !== currentStep) {
        changes.push({ field: 'ship_step', from: currentStep, to: newStep });
      }
      // Free move is a turn-0 convenience: it ends automatically once the first
      // real turn begins. The DM can still toggle it back on manually.
      if (leavingFreePlay) {
        changes.push({ field: 'free_move', from: args.freeMove, to: false });
      }

      const subSteps: SubStep[] = [
        {
          type: 'SCENARIO',
          description: currentStep === 0
            ? `Declaration ends - ${next} step 1 begins`
            : newStep === 0
              ? 'Declaration phase begins'
              : `Turn advances - ${next} turn begins`,
          unitId: scenarioId,
          changes,
        },
      ];

      // Temporary effects: fold the start-of-{next}-turn expiry / DoT ticks / zone
      // membership reconcile into the SAME END_TURN command (undo/redo/realtime all
      // ride it). Zones after expiry return for the caller to persist to map_data.
      // The declaration phase is not an alliance activation: effects tick when
      // the first alliance begins step 1, not when step 5 -> 0 opens declarations.
      const effectsRes = declarationPhase
        ? { subSteps: [], zonesAfter: args.zones ?? [], damageEvents: [] }
        : computeEndTurnEffects({
          units: args.units,
          zones: args.zones ?? [],
          nextGroup: next,
          alliances: args.alliances,
        });
      for (const s of effectsRes.subSteps) subSteps.push(s);
      let zonesAfter = effectsRes.zonesAfter;

      // Persist any zone tick/expiry through the SAME command so undo restores it.
      if (JSON.stringify(zonesAfter) !== JSON.stringify(args.zones ?? [])) {
        subSteps.push({
          type: 'ZONE',
          description: 'Ground effects ticked',
          unitId: scenarioId,
          changes: [{ field: 'ground_effects', from: args.zones ?? [], to: zonesAfter }],
        });
      }

      // Effect damage/heal this tick is surfaced in the chat (previously only the
      // command description showed, so DoT/zone damage was invisible).
      const effectMessages = effectsRes.damageEvents.map((ev: EffectDamageEvent) =>
        describeEffectDamage(ev.unitName, ev.source, ev.detail, false),
      );
      const effectVerbose = effectsRes.damageEvents.map((ev: EffectDamageEvent) =>
        describeEffectDamage(ev.unitName, ev.source, ev.detail, true),
      );

      // End-of-step / end-of-turn weapon auto-load for cards whose side just
      // ended. Runs before the wildspace action cap and turn refresh.
      const autoLoadPlan = planShipAutoLoad({
        ships: args.ships ?? [],
        units: args.units,
        alliances: args.alliances,
        mode: wildspace ? 'wildspace' : 'atmosphere',
        step: currentStep,
        turn: args.turnNumber,
        endingAlliance: args.currentAlliance,
        heroActionsPerTurn: getSetting('hero_actions_per_turn', 5),
      });
      const actionsAfterAuto = (unit: Unit) =>
        (unit.actionsAvailable ?? 0) - (autoLoadPlan.heroActionsSpent[unit.id] ?? 0);

      // Ships reset their per-step movement spend on every step boundary. The
      // movement pools follow the SAME mechanic as units and heroes: they refill
      // when the ship's own alliance turn begins, not at the round boundary
      // (which is always the first alliance's turn). Rudder trim and the sail
      // check locks last until the END of the turn, so they clear only when the
      // turn number actually advances.
      const turnAdvanced = newTurnNumber !== args.turnNumber;
      for (const ship of args.ships ?? []) {
        if (ship.isDeleted) continue;
        const changes: { field: string; from: unknown; to: unknown }[] = [];
        const shipForTeam = turnAdvanced ? { ...ship, cardState: clearRepairLocks(ship.cardState) } : ship;
        const shipTeam = shipHelmOwner(shipForTeam, args.units).team ?? ship.crewTeam ?? ship.team ?? null;
        const shipAlliance = shipTeam ? allianceOf(shipTeam, args.alliances) : null;
        const shipSideActive = !!shipAlliance && activeGroups.includes(shipAlliance);
        const shipTurnBegins = shipSideActive ? shipAlliance === next : turnAdvanced;
        if (ship.speedSpent) changes.push({ field: 'speedSpent', from: ship.speedSpent, to: 0 });
        if (!declarationPhase && shipTurnBegins && ship.mpSpent) changes.push({ field: 'mpSpent', from: ship.mpSpent, to: 0 });
        if (!declarationPhase && shipTurnBegins && ship.fpSpent) changes.push({ field: 'fpSpent', from: ship.fpSpent, to: 0 });
        if (turnAdvanced && ship.mcReduction) changes.push({ field: 'mcReduction', from: ship.mcReduction, to: 0 });
        if (turnAdvanced && ship.speedBonus) changes.push({ field: 'speedBonus', from: ship.speedBonus, to: 0 });
        if (turnAdvanced && ship.spelljamTurn) changes.push({ field: 'spelljamTurn', from: ship.spelljamTurn, to: 0 });
        // turnsSinceFacing is a pure "hexes since the last facing change"
        // counter. It persists across steps/turns; only a real turn resets it.
        // Advance the previous-round speed only at the round boundary. Within a
        // round, repeated declarations keep using the same base (no compounding).
        if (
          newTurnNumber !== args.turnNumber
          && ship.declaredRound > 0
          && ship.declaredRound === args.turnNumber
          && ship.declaredSpeed !== ship.lastSpeed
        ) {
          changes.push({ field: 'lastSpeed', from: ship.lastSpeed, to: ship.declaredSpeed });
        }
        // Sail maxing / trimming are one success per turn; END_TURN reopens them
        // in every mode (atmosphere keeps ship_step at 1, so step comparison
        // alone would leave them locked forever).
        if (turnAdvanced && ship.sailMaxStep) changes.push({ field: 'sailMaxStep', from: ship.sailMaxStep, to: 0 });
        if (turnAdvanced && ship.sailTrimStep) changes.push({ field: 'sailTrimStep', from: ship.sailTrimStep, to: 0 });
        // The MC-0 free-turn window is per alliance turn (wildspace also checks
        // the ship step in the runtime helper).
        if (turnAdvanced && ship.helmTurnState?.hex) {
          changes.push({ field: 'helmTurnState', from: ship.helmTurnState, to: { turn: 0, step: 0, hex: '' } });
        }
        // The repair skill bonus and the one-component-per-turn limit reopen
        // when the turn number advances.
        if (turnAdvanced && ship.repairBonusTurn) changes.push({ field: 'repairBonusTurn', from: ship.repairBonusTurn, to: 0 });
        if (turnAdvanced && ship.componentRepairTurn) changes.push({ field: 'componentRepairTurn', from: ship.componentRepairTurn, to: 0 });
        const autoReload = autoLoadPlan.shipReload[ship.id];
        const autoCardState = autoLoadPlan.shipCardState[ship.id];
        const autoShipMessages = autoLoadPlan.events
          .filter(ev => ev.shipId === ship.id)
          .map(ev => ev.message);
        if (autoReload) {
          changes.push({ field: 'reload', from: ship.reload ?? {}, to: autoReload });
        }
        // An unspent captaincy bonus expires at end of turn (clear it on the
        // auto-load result so both changes ride the same cardState replacement).
        if (autoCardState) {
          const nextCardState = turnAdvanced
            ? clearRepairLocks(clearCommandBonuses(autoCardState))
            : autoCardState;
          changes.push({ field: 'cardState', from: ship.cardState ?? {}, to: nextCardState });
        } else if (turnAdvanced) {
          const clearedBonuses = clearRepairLocks(clearCommandBonuses(ship.cardState));
          if (clearedBonuses !== ship.cardState) {
            changes.push({ field: 'cardState', from: ship.cardState ?? {}, to: clearedBonuses });
          }
        }
        if (changes.length > 0) {
          subSteps.push({
            type: 'SHIP',
            description: `${ship.name} movement resets${autoShipMessages.length > 0 ? ` - ${autoShipMessages.join('; ')}` : ''}`,
            unitId: ship.id,
            changes,
          });
        }
      }

      // Charge forfeit: units in the ending group that charged but never used their
      // free attack drop one organization level and clear their charge state.
      const endingTeams = new Set<string>();
      for (const [team, group] of Object.entries(args.alliances)) {
        if (group === args.currentAlliance) endingTeams.add(team);
      }

      // Hero actions spent auto-loading are recorded before the end-of-step cap
      // and any turn refresh so the action ledger never writes the same field twice.
      for (const [unitId, spent] of Object.entries(autoLoadPlan.heroActionsSpent)) {
        if (spent <= 0) continue;
        const unit = args.units.find(u => u.id === unitId);
        if (!unit || unit.isDeleted) continue;
        const heroMessage = autoLoadPlan.events
          .filter(ev => ev.unitId === unitId)
          .map(ev => ev.message)
          .join('; ');
        subSteps.push({
          type: 'OTHER_ACTION',
          description: heroMessage,
          unitId,
          changes: [{ field: 'actionsAvailable', from: unit.actionsAvailable, to: actionsAfterAuto(unit) }],
        });
      }

      // Space use-it-or-lose-it: at the end of an alliance step, cap that
      // alliance's heroes at 5 - step (so step 5 leaves 0 for the new round).
      // Step 0 is the declaration phase and has no alliance to cap.
      if (wildspace && currentStep >= 1 && currentStep <= 5) {
        const actionCap = Math.max(0, 5 - currentStep);
        for (const unit of args.units) {
          if (unit.isDeleted || !unit.isHero || !endingTeams.has(unit.team)) continue;
          const actions = actionsAfterAuto(unit);
          if (actions <= actionCap) continue;
          subSteps.push({
            type: 'END_TURN',
            description: `${unit.unitName} actions capped at ${actionCap} (end of step ${currentStep})`,
            unitId: unit.id,
            changes: [{ field: 'actionsAvailable', from: actions, to: actionCap }],
          });
        }
      }

      for (const unit of args.units) {
        if (unit.isDeleted || !unit.isCharging || !endingTeams.has(unit.team)) continue;
        const lower = nextLowerFormation(unit.currentFormation);
        const changes: { field: string; from: any; to: any }[] = [
          { field: 'isCharging', from: true, to: false },
          { field: 'chargeDistance', from: unit.chargeDistance, to: 0 },
        ];
        if (lower) {
          changes.push({ field: 'currentFormation', from: unit.currentFormation, to: lower });
        }
        subSteps.push({
          type: 'CHARGE_END',
          description: `${unit.unitName} forfeited its charge - ${lower ? `dropped to ${lower}` : 'charge ended'}`,
          unitId: unit.id,
          changes,
        });
      }

      const activeTeams = new Set<string>();
      for (const [team, group] of Object.entries(args.alliances)) {
        if (group === next) activeTeams.add(team);
      }

      const turnStartMp = getSetting('turn_start_mp', 0);
      const actionsPerTurn = getSetting('actions_per_turn', 2);
      const heroActionsPerTurn = getSetting('hero_actions_per_turn', 5);
      // Wildspace: each alliance gets one step per round. Units may act in any 2
      // steps (1 action per step). Off-ship heroes get 1 action per own step;
      // on-ship heroes get their full pool once at their own step 1 and then the
      // end-of-step cap (above) bleeds it down across steps 2-5.
      const roundStart = !wildspace || newStep === 1;
      const secondStep = wildspace && newStep === 2;
      if (!declarationPhase) for (const unit of args.units) {
        if (unit.isDeleted || !activeTeams.has(unit.team)) continue;
        const hero = unit.isHero;
        if (wildspace) {
          const onShip = hero && !!unit.attachedToShipId;
          // On-ship heroes are only refreshed at their own step 1; later steps
          // keep the (capped) remainder.
          if (onShip && !roundStart) continue;
          const mpTo = 0;
          const flyTo = 0;
          let actionsTo: number;
          if (hero) actionsTo = onShip ? heroActionsPerTurn : 1;
          else if (roundStart) actionsTo = 1;
          else if (secondStep) actionsTo = Math.min(actionsPerTurn, actionsAfterAuto(unit) + 1);
          else actionsTo = actionsAfterAuto(unit);
          const changes: { field: string; from: any; to: any }[] = [
            { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: mpTo },
            { field: 'flySpeedAvailable', from: unit.flySpeedAvailable ?? 0, to: flyTo },
            { field: 'actionsAvailable', from: actionsAfterAuto(unit), to: actionsTo },
          ];
          if (roundStart) {
            changes.push({ field: 'attacksUsed', from: unit.attacksUsed ?? 0, to: 0 });
            changes.push({ field: 'archerReactionUsed', from: unit.archerReactionUsed ?? false, to: false });
            changes.push({ field: 'pursuitUsed', from: unit.pursuitUsed ?? false, to: false });
            changes.push({ field: 'heroicInspirationActive', from: unit.heroicInspirationActive ?? false, to: false });
          }
          subSteps.push({
            type: 'END_TURN',
            description: `${unit.unitName} step ${newStep} refresh (${actionsTo} action${actionsTo === 1 ? '' : 's'})`,
            unitId: unit.id,
            changes,
          });
          continue;
        }
        // Heroes refresh to FULL MP + 5 actions; units refresh to 0 MP + 2 actions
        // (units materialize MP from actions when they move).
        const mpTo = hero
          ? computeEffectiveMovement(unit, getFormationMultiplier(args.formationsMap, unit.currentFormation, 'movement_multiplier'))
          : turnStartMp;
        const actionsTo = hero ? heroActionsPerTurn : actionsPerTurn;
        // The fly pool mirrors ground: heroes refresh to full flySpeed, units to 0.
        const flyTo = hero ? (unit.flySpeed ?? 0) : 0;
        const changes: { field: string; from: any; to: any }[] = [
          { field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: mpTo },
          { field: 'flySpeedAvailable', from: unit.flySpeedAvailable ?? 0, to: flyTo },
          { field: 'actionsAvailable', from: actionsAfterAuto(unit), to: actionsTo },
          { field: 'attacksUsed', from: unit.attacksUsed ?? 0, to: 0 },
        ];
        changes.push({ field: 'archerReactionUsed', from: unit.archerReactionUsed ?? false, to: false });
        changes.push({ field: 'pursuitUsed', from: unit.pursuitUsed ?? false, to: false });
        changes.push({ field: 'heroicInspirationActive', from: unit.heroicInspirationActive ?? false, to: false });
        subSteps.push({
          type: 'END_TURN',
          description: `${unit.unitName} refreshed (${mpTo} MP, ${actionsTo} actions)`,
          unitId: unit.id,
          changes,
        });
      }

      const turnLine = currentStep === 0
        ? 'Declaration ends - step 1 begins'
        : newStep === 0
          ? 'Declaration phase begins'
          : `End of turn - ${next} turn begins`;
      const autoLines: string[] = [];
      const autoByShip = new Map<string, string[]>();
      for (const ev of autoLoadPlan.events) {
        const list = autoByShip.get(ev.shipId) ?? [];
        list.push(ev.message);
        autoByShip.set(ev.shipId, list);
      }
      for (const [shipId, messages] of Array.from(autoByShip.entries())) {
        const ship = (args.ships ?? []).find(s => s.id === shipId);
        const label = ship
          ? `${ship.name}${ship.serialNumber > 0 ? ` ${alphaLabel(ship.serialNumber)}` : ''}`
          : shipId;
        autoLines.push(`${label} auto-load:`);
        for (const message of messages) autoLines.push(`  ${message}`);
      }
      const endMessage = [turnLine, ...autoLines, ...effectMessages].join('\n');
      const endVerbose = [turnLine, ...autoLines, ...effectVerbose].join('\n');
      const row = await execute('END_TURN', subSteps, turnLine, { message: endMessage, verboseMessage: endVerbose });
      return { next, wrapped, turnNumber: newTurnNumber, shipStep: newStep, freeMoveEnded: leavingFreePlay, ok: !!row, zonesAfter };
    },
    [execute, scenarioId],
  );

  // Apply / remove a temporary effect as a command (undoable, broadcast). Returns
  // { ok:false, reason } when the carrier already holds a same-kind effect.
  const applyEffect = useCallback(async (unit: Unit, spec: EffectSpec, duration: number, casterPlayerId?: string) => {
    const full: Omit<UnitEffect, 'key' | 'base'> = { ...spec, duration: Math.max(1, duration), turnsLeft: Math.max(1, duration), casterPlayerId };
    const { changes } = applyEffectChanges(unit, full, newEffectKey());
    if (changes.length === 0) {
      addError(`${unit.unitName} already has a ${spec.name} effect active`);
      return { ok: false as const, reason: 'stack' };
    }
    // Applying an effect/modifier spends the unit's whole remaining turn (free
    // during free-move, like every other action).
    if (!freeMove) {
      changes.push({ field: 'actionsAvailable', from: unit.actionsAvailable, to: 0 });
      changes.push({ field: 'movementPointsAvailable', from: unit.movementPointsAvailable, to: 0 });
    }
    await execute('EFFECT', [{
      type: 'EFFECT',
      description: `${spec.name} applied to ${unit.unitName}`,
      unitId: unit.id,
      changes,
    }], `${unit.unitName} gains ${spec.name}${spec.kind === 'dot' ? ` (${spec.dice ?? ''}/tick, ${duration} turns)` : ` ${spec.dice ?? ''}, ${duration} turns`}${freeMove ? '' : ' - all actions & MP spent'}`);
    return { ok: true as const };
  }, [execute, addError, freeMove]);

  const removeEffect = useCallback(async (unit: Unit, key: string, reason = '') => {
    const changes = removeEffectChanges(unit, key);
    if (changes.length === 0) return { ok: false as const };
    await execute('EFFECT', [{
      type: 'EFFECT',
      description: `Effect removed from ${unit.unitName}`,
      unitId: unit.id,
      changes,
    }], `${unit.unitName}'s effect ended${reason ? ` (${reason})` : ''}`);
    return { ok: true as const };
  }, [execute]);

  // Replace one effect in place (remove + re-apply) as a single EFFECT command so
  // stat snapshots rebase correctly and undo restores the previous effect.
  const editEffect = useCallback(async (unit: Unit, key: string, spec: EffectSpec, duration: number) => {
    const changes = editEffectChanges(unit, key, spec, duration);
    if (changes.length === 0) {
      addError(`Could not edit the effect on ${unit.unitName}`);
      return { ok: false as const };
    }
    await execute('EFFECT', [{
      type: 'EFFECT',
      description: `Effect edited on ${unit.unitName}`,
      unitId: unit.id,
      changes,
    }], `${unit.unitName}'s ${spec.name} updated`);
    return { ok: true as const };
  }, [execute, addError]);

  /**
   * Persist a ground-effects array change through the command log so it is
   * undoable and appears in replay. `prev` is the current array, `next` the
   * desired one; the server merges `next` into scenario_runtime_map_data.groundEffects.
   */
  const applyZoneChange = useCallback(async (
    prev: GroundEffect[],
    next: GroundEffect[],
    description: string,
    message?: string,
  ): Promise<CommandLogRow | null> => {
    return execute('ZONE', [{
      type: 'ZONE',
      description,
      unitId: scenarioId,
      changes: [{ field: 'ground_effects', from: prev, to: next }],
    }], description, message ? { message } : undefined);
  }, [execute, scenarioId]);

  /**
   * "Other Action..." (hero roleplay): spend 1 action on a described non-standard
   * deed. The table resolves the fiction by hand. Free move costs nothing.
   */
  const otherAction = useCallback(async (unit: Unit) => {
    const desc = `${unit.unitName} used an Other Action`;
    const changes: { field: string; from: any; to: any }[] = [];
    if (!freeMove) {
      changes.push({ field: 'actionsAvailable', from: unit.actionsAvailable, to: unit.actionsAvailable - 1 });
    }
    const subSteps: SubStep[] = [
      { type: 'OTHER_ACTION', description: desc, unitId: unit.id, changes },
    ];
    await execute('OTHER_ACTION', subSteps, desc);
  }, [execute, freeMove]);

  return {
    execute,
    syncZoneEffects,
    undo,
    redo,
    canUndo,
    canRedo,
    moveUnitRecorded,
    moveUnitFree,
    peekUndoChainLength,
    rotateUnit,
    changeFormation,
    rallyUnit,
    selectWeapon,
    assignTeam,
    toggleHide,
    setRouting,
    placeUnit,
    attachHero,
    swapHeroPosition,
    elevateUnit,
    otherAction,
    endTurn,
    applyEffect,
    removeEffect,
    editEffect,
    applyZoneChange,
    charge,
    refreshUndoState,
    subscribeToCommandLog,
  };
}
