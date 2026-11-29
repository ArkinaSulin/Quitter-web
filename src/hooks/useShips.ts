'use client';

// Scenario ship instances (`ship_spelljammer`). Runtime state is mirrored in
// `ship_spelljammer_runtime` so Realtime never carries the large build snapshot.
// The full snapshot row is fetched on first load and whenever its version changes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { mapShipRuntimeRow, ShipRuntime } from '@/packages/ships';

export function useShips(scenarioId: string) {
  const [ships, setShips] = useState<ShipRuntime[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const snapshotVersions = useRef<Record<string, number>>({});

  const fetchSnapshot = useCallback(async (shipId: string, version: number) => {
    const { data } = await supabase
      .from('ship_spelljammer')
      .select('snapshot')
      .eq('id', shipId)
      .maybeSingle();
    if (!data) return;
    if ((snapshotVersions.current[shipId] ?? 0) !== version) return;
    setShips(prev => prev.map(ship => (
      ship.id === shipId ? { ...ship, snapshot: data.snapshot ?? ship.snapshot } : ship
    )));
  }, []);

  const refresh = useCallback(async () => {
    const [rowsRes, versionsRes] = await Promise.all([
      supabase
        .from('ship_spelljammer')
        .select('*')
        .eq('scenario_id', scenarioId)
        .eq('is_deleted', false)
        .order('created_at'),
      supabase
        .from('ship_spelljammer_runtime')
        .select('ship_id, snapshot_version')
        .eq('scenario_id', scenarioId),
    ]);
    if (rowsRes.error) {
      setError(rowsRes.error.message);
      setLoading(false);
      return;
    }
    const versions: Record<string, number> = {};
    for (const row of versionsRes.data ?? []) {
      versions[row.ship_id] = Number(row.snapshot_version) || 0;
    }
    snapshotVersions.current = versions;
    setShips((rowsRes.data || []).map(mapShipRuntimeRow));
    setError(null);
    setLoading(false);
  }, [scenarioId]);

  const refreshByIds = useCallback(async (ids: string[]) => {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0) return;
    const [rowsRes, versionsRes] = await Promise.all([
      supabase
        .from('ship_spelljammer')
        .select('*')
        .eq('scenario_id', scenarioId)
        .in('id', unique),
      supabase
        .from('ship_spelljammer_runtime')
        .select('ship_id, snapshot_version')
        .in('ship_id', unique),
    ]);
    if (rowsRes.error) {
      setError(rowsRes.error.message);
      return;
    }
    for (const row of versionsRes.data ?? []) {
      snapshotVersions.current[row.ship_id] = Number(row.snapshot_version) || 0;
    }
    const mapped = (rowsRes.data || []).map(mapShipRuntimeRow);
    const byId = new Map(mapped.map(ship => [ship.id, ship]));
    setShips(prev => {
      const next = prev
        .filter(ship => !unique.includes(ship.id) || (!ship.isDeleted && byId.has(ship.id)))
        .map(ship => {
          const incoming = byId.get(ship.id);
          if (!incoming) return ship;
          return { ...ship, ...incoming, snapshot: incoming.snapshot ?? ship.snapshot };
        });
      for (const ship of mapped) {
        if (!next.some(s => s.id === ship.id)) next.push(ship);
      }
      return next;
    });
    setError(null);
  }, [scenarioId]);

  useEffect(() => {
    setLoading(true);
    void refresh();

    const channel = supabase
      .channel(`ships:${scenarioId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ship_spelljammer_runtime', filter: `scenario_id=eq.${scenarioId}` },
        (payload: any) => {
          const runtime = payload.new as any;
          if (payload.eventType === 'DELETE') {
            const oldId = payload.old?.ship_id;
            if (oldId) setShips(prev => prev.filter(s => s.id !== oldId));
            return;
          }
          if (!runtime?.ship_id) return;
          if (runtime.state?.is_deleted) {
            setShips(prev => prev.filter(s => s.id !== runtime.ship_id));
            return;
          }
          const mapped = mapShipRuntimeRow({ ...(runtime.state ?? {}), id: runtime.ship_id });
          setShips(prev => {
            const idx = prev.findIndex(s => s.id === mapped.id);
            if (idx === -1) return [...prev, mapped];
            const next = [...prev];
            const existing = next[idx];
            next[idx] = { ...existing, ...mapped, snapshot: existing.snapshot };
            return next;
          });
          const version = Number(runtime.snapshot_version) || 0;
          if (version > (snapshotVersions.current[mapped.id] ?? 0)) {
            snapshotVersions.current[mapped.id] = version;
            void fetchSnapshot(mapped.id, version);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [scenarioId, refresh, fetchSnapshot]);

  /** Optimistic local apply for SHIP commands (camelCase patch). */
  const setShipLocal = useCallback((shipId: string, patch: Record<string, unknown>) => {
    setShips(prev => {
      if (patch.__delete) return prev.filter(s => s.id !== shipId);
      const idx = prev.findIndex(s => s.id === shipId);
      if (idx === -1) {
        const { __delete, ...rest } = patch as Record<string, unknown>;
        void __delete;
        return [...prev, { id: shipId, ...rest } as unknown as ShipRuntime];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch } as ShipRuntime;
      return next;
    });
  }, []);

  return { ships, loading, error, refresh, refreshByIds, setShipLocal };
}
