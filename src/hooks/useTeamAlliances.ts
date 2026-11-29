'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { AllianceGroup } from '@/types/gameProtocol';
import { allianceOf } from '@/packages/primitives';
import { TEAMS } from '@/packages/units';

function buildMap(rows: { team: string; alliance_group: string }[]): Record<string, AllianceGroup> {
  const map: Record<string, AllianceGroup> = {};
  for (const t of TEAMS) map[t] = 'friendly';
  for (const row of rows) {
    if (row.team && row.alliance_group) map[row.team] = row.alliance_group as AllianceGroup;
  }
  return map;
}

export function useTeamAlliances(scenarioId: string, isGM: boolean) {
  const [alliances, setAlliances] = useState<Record<string, AllianceGroup>>(() => {
    const init: Record<string, AllianceGroup> = {};
    for (const t of TEAMS) init[t] = 'friendly';
    return init;
  });

  // Keep a copy of the latest rows so realtime INSERT/UPDATE/DELETE events can be
  // applied incrementally without refetching (the table is GM-written, so events
  // only arrive for the current scenario).
  const rowsRef = useRef<{ team: string; alliance_group: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('scenario_team_alliance')
      .select('team, alliance_group')
      .eq('scenario_id', scenarioId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.error('[TeamAlliances] Fetch error:', error); return; }
        rowsRef.current = data ?? [];
        setAlliances(buildMap(rowsRef.current));
      });

    // Live-sync alliance changes (GM drags a team between groups) to every client.
    const channel = supabase
      .channel(`team-alliances:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scenario_team_alliance', filter: `scenario_id=eq.${scenarioId}` },
        (payload: any) => {
          const rows = rowsRef.current;
          if (payload.eventType === 'DELETE') {
            rowsRef.current = rows.filter(r => r.team !== payload.old.team);
          } else if (payload.eventType === 'INSERT') {
            if (!rows.some(r => r.team === payload.new.team)) {
              rowsRef.current = [...rows, payload.new];
            }
          } else if (payload.eventType === 'UPDATE') {
            rowsRef.current = rows.map(r => (r.team === payload.new.team ? payload.new : r));
          }
          setAlliances(buildMap(rowsRef.current));
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [scenarioId]);

  // Re-fetch the alliance map periodically and on window focus, so GM alliance
  // changes reach this client even if a realtime event was missed - no need to
  // quit and rejoin the scenario.
  const refreshAlliances = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const { data, error } = await supabase
      .from('scenario_team_alliance')
      .select('team, alliance_group')
      .eq('scenario_id', scenarioId);
    if (error) return;
    rowsRef.current = data ?? [];
    setAlliances(buildMap(rowsRef.current));
  }, [scenarioId]);

  useEffect(() => {
    const t = setInterval(refreshAlliances, 30000);
    const onFocus = () => { refreshAlliances(); };
    const onVisibility = () => { if (document.visibilityState === 'visible') refreshAlliances(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshAlliances]);

  const setAlliance = useCallback(async (team: string, group: AllianceGroup) => {
    setAlliances(prev => ({ ...prev, [team]: group }));
    const { error } = await supabase
      .from('scenario_team_alliance')
      .upsert({
        scenario_id: scenarioId,
        team,
        alliance_group: group,
      }, { onConflict: 'scenario_id,team' });
    if (error) console.error('[TeamAlliances] Upsert error:', error);
  }, [scenarioId]);

  // Local-only alliance update - paints the optimistic result on screen without
  // writing. The command engine's ALLIANCE sub-steps write via the server RPC
  // (execute_command); realtime confirms.
  const setAllianceLocal = useCallback((team: string, group: AllianceGroup) => {
    setAlliances(prev => ({ ...prev, [team]: group }));
  }, []);

  const cycleAlliance = useCallback((team: string) => {
    const current = allianceOf(team, alliances);
    const next: Record<AllianceGroup, AllianceGroup> = {
      friendly: 'enemy',
      enemy: 'neutral',
      neutral: 'friendly',
    };
    setAlliance(team, next[current]);
  }, [alliances, setAlliance]);

  return { alliances, setAlliance, setAllianceLocal, cycleAlliance };
}
