'use client';
// src/hooks/useCommandLogRows.ts
// Live list of the scenario's scenario_command_log rows (including undone rows,
// which the consumers skip by `deleted_at`). One shared Realtime channel per
// scenario; each payload is merged into the local list instead of re-fetching the
// whole command history.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { CommandLogRow } from '@/packages/infra';

type CommandLogListener = (payload: any) => void;

const channelMap = new Map<string, any>();
const listenerMap = new Map<string, Set<CommandLogListener>>();

function ensureChannel(scenarioId: string) {
  if (!channelMap.has(scenarioId)) {
    const channel = supabase
      .channel(`cmd-rows:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scenario_command_log', filter: `scenario_id=eq.${scenarioId}` },
        (payload: any) => {
          const listeners = listenerMap.get(scenarioId);
          if (!listeners) return;
          for (const listener of Array.from(listeners)) listener(payload);
        },
      )
      .subscribe();
    channelMap.set(scenarioId, channel);
  }
  return channelMap.get(scenarioId);
}

/** Shared command-log subscription used by useCommandLogRows + useGameEngine. */
export function subscribeCommandLog(scenarioId: string, listener: CommandLogListener): () => void {
  if (!listenerMap.has(scenarioId)) listenerMap.set(scenarioId, new Set());
  listenerMap.get(scenarioId)!.add(listener);
  ensureChannel(scenarioId);
  return () => {
    const listeners = listenerMap.get(scenarioId);
    if (!listeners) return;
    listeners.delete(listener);
    if (listeners.size === 0) {
      const channel = channelMap.get(scenarioId);
      if (channel) void supabase.removeChannel(channel);
      channelMap.delete(scenarioId);
      listenerMap.delete(scenarioId);
    }
  };
}

export async function fetchCommandRowsWithSubSteps(scenarioId: string): Promise<CommandLogRow[]> {
  const [headersRes, payloadRes] = await Promise.all([
    supabase
      .from('scenario_command_log')
      .select('*')
      .eq('scenario_id', scenarioId)
      .order('seq', { ascending: true }),
    supabase
      .from('scenario_command_substeps')
      .select('command_id, sub_steps')
      .eq('scenario_id', scenarioId),
  ]);
  const headers = headersRes.data;
  if (!headers || headers.length === 0) return [];
  const byId = new Map((payloadRes.data ?? []).map(row => [row.command_id, row.sub_steps]));
  return headers.map(row => ({
    ...row,
    sub_steps: byId.get(row.id) ?? [],
  })) as CommandLogRow[];
}

function mergeRow(rows: CommandLogRow[], incoming: CommandLogRow): CommandLogRow[] {
  const index = rows.findIndex(row => row.id === incoming.id);
  if (index === -1) return [...rows, { ...incoming, sub_steps: incoming.sub_steps ?? [] }].sort((a, b) => a.seq - b.seq);
  const next = [...rows];
  next[index] = {
    ...next[index],
    ...incoming,
    // Realtime notice rows do not carry the large sub_steps payload.
    sub_steps: incoming.sub_steps ?? next[index].sub_steps ?? [],
  };
  return next;
}

export function useCommandLogRows(scenarioId: string, enabled = true): CommandLogRow[] {
  const [rows, setRows] = useState<CommandLogRow[]>([]);

  const refresh = useCallback(async () => {
    setRows(await fetchCommandRowsWithSubSteps(scenarioId));
  }, [scenarioId]);

  useEffect(() => {
    if (!enabled || !scenarioId) return;
    void refresh();
    return subscribeCommandLog(scenarioId, (payload: any) => {
      if (payload.eventType === 'DELETE') {
        const id = payload.old?.id;
        if (id) setRows(prev => prev.filter(row => row.id !== id));
        return;
      }
      const incoming = payload.new as CommandLogRow | undefined;
      if (incoming?.id) setRows(prev => mergeRow(prev, incoming));
    });
  }, [scenarioId, enabled, refresh]);

  return rows;
}
