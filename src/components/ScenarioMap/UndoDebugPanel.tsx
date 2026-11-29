// src/components/ScenarioMap/UndoDebugPanel.tsx
'use client';

// Debug view of the scenario's command log (the undo queue). Shows every command
// with its description, the actor (player_name), undo status (deleted_at) and
// chained flag, oldest first (most recent LAST - inline with the messages window).
// The most recent active (not-undone) step is highlighted. Visible to everyone.

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { CommandLogRow } from '@/packages/infra';

interface UndoDebugPanelProps {
  scenarioId: string;
}

/** Header-only row shape (the payload lives in scenario_command_substeps). */
type UndoDebugRow = Pick<
  CommandLogRow,
  'id' | 'scenario_id' | 'player_id' | 'player_name' | 'action_type' | 'description' | 'chained' | 'created_at' | 'deleted_at'
>;

export function UndoDebugPanel({ scenarioId }: UndoDebugPanelProps) {
  const [rows, setRows] = useState<UndoDebugRow[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from('scenario_command_log')
      .select('id, scenario_id, player_id, player_name, action_type, description, chained, created_at, deleted_at')
      .eq('scenario_id', scenarioId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      console.error('[UndoDebug] Load error:', error);
      return;
    }
    // Newest 200, displayed oldest -> newest (most recent last).
    setRows(((data ?? []) as UndoDebugRow[]).reverse());
  }, [scenarioId]);

  // Realtime (fast when it works) + interval + focus refresh (guaranteed).
  useEffect(() => {
    refresh();
    const channel = supabase
      .channel(`undo-debug:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scenario_command_log', filter: `scenario_id=eq.${scenarioId}` },
        refresh,
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'scenario_command_log', filter: `scenario_id=eq.${scenarioId}` },
        refresh,
      )
      .subscribe();

    const t = setInterval(refresh, 5000);
    const onFocus = () => { refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [scenarioId, refresh]);

  // Keep the most recent row visible by scrolling the list itself (never the
  // document / top bar).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [rows]);

  // Highlight index = the last active (non-deleted) command.
  let activeHighlight = -1;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!rows[i].deleted_at) {
      activeHighlight = i;
      break;
    }
  }

  return (
    <div className="space-y-2">
      <div className="text-[11px] text-gray-500">scenario_command_log - oldest first, highlighted = last active step</div>
      {rows.length === 0 ? (
        <div className="text-sm text-gray-500 text-center py-4">No commands yet.</div>
      ) : (
        <div className="text-[11px]">
          {/* Header */}
          <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 px-2 py-1 bg-gray-800/80 rounded-t text-gray-400 font-semibold">
            <span>Description</span>
            <span>Actor</span>
            <span>Status</span>
            <span>Chained</span>
          </div>
          <div ref={listRef} className="max-h-[50vh] overflow-y-auto overscroll-contain border border-gray-700 rounded-b bg-gray-900/40 divide-y divide-gray-800">
            {rows.map((r, i) => (
              <div
                key={r.id}
                className={`grid grid-cols-[1fr_auto_auto_auto] gap-2 px-2 py-1.5 items-baseline ${
                  i === activeHighlight ? 'bg-amber-900/40 text-amber-100 font-semibold' : 'text-gray-300'
                }`}
              >
                <span className="truncate" title={r.description}>{r.description || '-'}</span>
                <span className="text-gray-400 truncate max-w-[72px]" title={r.player_name}>{r.player_name || '-'}</span>
                <span className={r.deleted_at ? 'text-red-400' : 'text-gray-400'}>{r.deleted_at ? 'undid' : '---'}</span>
                <span className="text-gray-400">{r.chained ? 'Y' : 'N'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
