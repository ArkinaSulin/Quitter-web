'use client';

// Full-screen dry-dock refit. One participant holds the editor lease; everyone
// sees the window. The left column is the live refit cost summary, the middle and
// right columns are the normal Ship Editor builder with total mass locked.
//
// Three actions (rule 4):
//   Save refit          update the active campaign version in place
//   Save as new version commit a new version (asks for the name); sealed, so it
//                       cannot be undone
//   Cancel              close the window locally
//
// No invoice is stored: the cost is regenerated from the design difference.
// Crew and most cargo changes are shown but never charged; restocked Ship repair
// kits are the exception (1,000 gp each).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CargoManifestItem,
  ShipCargoItem,
  ShipTemplate,
} from '@/types/ship';
import type {
  CampaignShip,
  ShipRuntime,
  ShipSnapshot,
} from '@/packages/ships';
import {
  buildShipFromTemplate,
  campaignBaseName,
  campaignDisplayName,
  campaignPreviousVersion,
  computeShipBuild,
  computeShipRefitInvoice,
  destroyedBoxCount,
  isBillableRefitLine,
  mapShipCargoRow,
  normalizeCargoManifest,
} from '@/packages/ships';
import { alphaLabel } from '@/packages/units';
import { supabase } from '@/packages/infra/supabase';
import { fetchShipCatalogs, type ShipCatalogs } from '@/hooks/useShipTemplates';
import ShipEditor, { type ShipEditorPanelContext } from '@/components/ShipEditor/ShipEditor';
import { DraggablePanel } from '@/components/shared/DraggablePanel';
import { DryDockInvoice } from './DryDockInvoice';

export interface DryDockParticipant {
  userId: string;
  name: string;
}

export interface DryDockSaveArgs {
  name: string;
  template: ShipTemplate;
  snapshot: ShipSnapshot;
  cargo: CargoManifestItem[];
}

export interface DryDockForkArgs extends DryDockSaveArgs {
  /** True when the name changed: the server starts a fresh numeral at 1. */
  resetNumeral: boolean;
}

function errorText(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

export function DryDockWindow({
  ship,
  campaign,
  versions,
  participants,
  currentUserId,
  isGM,
  onEndSession,
  initial,
  initialSize,
  onAcquire,
  onHeartbeat,
  onRequestEditor,
  onCancelRequest,
  onPassEditor,
  onSaveDraft,
  onFetchDraft,
  onClearDraft,
  onSave,
  onSaveAsNewVersion,
}: {
  ship: ShipRuntime;
  campaign: CampaignShip;
  versions: CampaignShip[];
  participants: DryDockParticipant[];
  currentUserId: string | null;
  isGM: boolean;
  /** DM-only: end the shared session for everyone (the window has no local hide). */
  onEndSession: () => void;
  /** Initial window position (defaults to a safe inset). */
  initial?: { x: number; y: number };
  /** Preferred initial window size when there is no stored one. */
  initialSize?: { w: number; h: number };
  onAcquire: () => Promise<void>;
  onHeartbeat: () => Promise<void>;
  onRequestEditor: () => Promise<boolean>;
  onCancelRequest: () => Promise<boolean>;
  onPassEditor: (toUserId: string) => Promise<boolean>;
  onSaveDraft: (template: ShipTemplate) => Promise<boolean>;
  onFetchDraft: () => Promise<ShipTemplate | null>;
  onClearDraft: () => Promise<boolean>;
  onSave: (args: DryDockSaveArgs) => Promise<boolean>;
  onSaveAsNewVersion: (args: DryDockForkArgs) => Promise<boolean>;
}) {
  const [catalogs, setCatalogs] = useState<ShipCatalogs | null>(null);
  const [cargoCatalog, setCargoCatalog] = useState<ShipCargoItem[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewVersionId, setViewVersionId] = useState<string>(campaign.id);
  const [draftTemplate, setDraftTemplate] = useState<ShipTemplate | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [editorLoadKey, setEditorLoadKey] = useState(0);
  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(null);
  const draftRequestRef = useRef(0);
  const savingRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveMaxRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<ShipTemplate | null>(null);

  const editorId = campaign.editorUserId;
  const isEditor = !!currentUserId && editorId === currentUserId;
  const requestId = campaign.editRequestUserId;
  const isRequester = !!currentUserId && requestId === currentUserId;
  const editorName = useMemo(
    () => participants.find(p => p.userId === editorId)?.name || (editorId ? 'Unknown player' : ''),
    [participants, editorId],
  );
  const requesterName = requestId
    ? (participants.find(p => p.userId === requestId)?.name || 'A player')
    : '';
  const draftByName = campaign.draftUpdatedBy
    ? (participants.find(p => p.userId === campaign.draftUpdatedBy)?.name || 'Unknown player')
    : '';

  const before = ship.snapshot;
  const beforeTemplate = before?.template ?? null;
  const beforeBuild = before?.build ?? null;
  const beforeStats = before?.stats ?? null;
  const minHpAttained = ship.minHpAttained ?? ship.shipHp;

  const orderedVersions = useMemo(() => {
    const list = [...versions];
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return list;
  }, [versions]);
  const viewIndex = Math.max(0, orderedVersions.findIndex(v => v.id === viewVersionId));
  const viewVersion = orderedVersions[viewIndex] ?? campaign;
  const previewMode = viewVersion.id !== campaign.id;
  const previousVersion = useMemo(
    () => campaignPreviousVersion(viewVersion, versions),
    [viewVersion, versions],
  );

  useEffect(() => {
    if (!orderedVersions.some(v => v.id === viewVersionId)) setViewVersionId(campaign.id);
  }, [orderedVersions, viewVersionId, campaign.id]);

  // A new current version (e.g. after a fork) becomes the viewed version.
  useEffect(() => {
    setViewVersionId(campaign.id);
  }, [campaign.id]);

  /** Switch the preview. The draft is server-side, so switching never loses work. */
  const selectVersion = (id: string) => {
    if (id === viewVersionId) return;
    setViewVersionId(id);
  };

  // Draft template + metadata. The template is NOT on the campaign row (it lives
  // in the unpublished ship_campaign_draft table); fetch it with the campaign
  // row as the signal.
  const fetchDraftRef = useRef(onFetchDraft);
  fetchDraftRef.current = onFetchDraft;
  const saveDraftRef = useRef(onSaveDraft);
  saveDraftRef.current = onSaveDraft;
  // The published runtime row carries only draft_version; observers pull the
  // unpublished template when it moves (coalesced, visible tabs only).
  const latestVersionRef = useRef(campaign.draftVersion);
  latestVersionRef.current = campaign.draftVersion;
  const appliedVersionRef = useRef(campaign.draftVersion);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isEditorRef = useRef(isEditor);
  isEditorRef.current = isEditor;
  const previewModeRef = useRef(previewMode);
  previewModeRef.current = previewMode;

  const reloadDraft = useCallback(async () => {
    const request = ++draftRequestRef.current;
    const versionAtRequest = latestVersionRef.current;
    const template = await fetchDraftRef.current();
    if (request !== draftRequestRef.current) return;
    setDraftTemplate(template);
    setHasDraft(!!template);
    setDraftLoaded(true);
    appliedVersionRef.current = versionAtRequest;
    setEditorLoadKey(k => k + 1);
  }, []);

  const scheduleDraftPull = useCallback(() => {
    if (pullTimerRef.current) return;
    pullTimerRef.current = setTimeout(() => {
      pullTimerRef.current = null;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isEditorRef.current || previewModeRef.current) return;
      void (async () => {
        const request = ++draftRequestRef.current;
        const versionAtRequest = latestVersionRef.current;
        const template = await fetchDraftRef.current();
        if (request !== draftRequestRef.current) return;
        if (!template) return;
        setDraftTemplate(template);
        setHasDraft(true);
        appliedVersionRef.current = versionAtRequest;
      })();
    }, 1000);
  }, []);

  useEffect(() => {
    setDraftLoaded(false);
    void reloadDraft();
  }, [campaign.id, viewVersion.id, reloadDraft]);

  // Taking the lease after someone else edited loads their autosaved draft.
  const wasEditorRef = useRef(isEditor);
  useEffect(() => {
    if (isEditor && !wasEditorRef.current) void reloadDraft();
    wasEditorRef.current = isEditor;
  }, [isEditor, reloadDraft]);

  // Another client's draft reaching us (draft_version rides the runtime mirror).
  useEffect(() => {
    if (campaign.draftVersion > 0) setHasDraft(true);
    if (campaign.draftVersion === appliedVersionRef.current) return;
    if (isEditor || previewMode) return;
    scheduleDraftPull();
  }, [campaign.draftVersion, isEditor, previewMode, scheduleDraftPull]);

  // Returning to the tab catches up on a version that moved while hidden.
  useEffect(() => {
    const onWake = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isEditorRef.current || previewModeRef.current) return;
      if (latestVersionRef.current === appliedVersionRef.current) return;
      scheduleDraftPull();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [scheduleDraftPull]);

  // A cleared request (cancelled or passed) re-arms the modal for next time.
  useEffect(() => {
    if (!requestId) setDismissedRequestId(null);
  }, [requestId]);

  /** Save whatever is pending now (trailing debounce or the hard 4 s cap). */
  const flushDraft = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (autosaveMaxRef.current) {
      clearTimeout(autosaveMaxRef.current);
      autosaveMaxRef.current = null;
    }
    const pending = pendingDraftRef.current;
    pendingDraftRef.current = null;
    if (!pending) return;
    void saveDraftRef.current(pending).then(ok => { if (ok) setHasDraft(true); });
  }, []);

  const handleTemplateChange = useCallback((template: ShipTemplate) => {
    if (!isEditor) return;
    pendingDraftRef.current = template;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(flushDraft, 2000);
    // Keep the live feed moving during continuous edits: save at least every 4 s.
    if (!autosaveMaxRef.current) autosaveMaxRef.current = setTimeout(flushDraft, 4000);
  }, [isEditor, flushDraft]);

  /** Flush the debounced draft, then hand the lease to the requester. */
  const passTo = async (toUserId: string) => {
    flushDraft();
    await onPassEditor(toUserId);
  };

  // Losing the lease cancels a pending autosave (the RPC would reject it).
  useEffect(() => {
    if (isEditor) return;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (autosaveMaxRef.current) {
      clearTimeout(autosaveMaxRef.current);
      autosaveMaxRef.current = null;
    }
    pendingDraftRef.current = null;
  }, [isEditor]);

  // Flush a pending autosave when the window closes or the lease changes away.
  useEffect(() => () => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    if (autosaveMaxRef.current) clearTimeout(autosaveMaxRef.current);
    const pending = pendingDraftRef.current;
    pendingDraftRef.current = null;
    if (pending) void saveDraftRef.current(pending);
  }, []);

  useEffect(() => {
    if (!isEditor) return;
    const timer = setInterval(() => { void onHeartbeat(); }, 5000);
    return () => clearInterval(timer);
  }, [isEditor, onHeartbeat]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchShipCatalogs();
        if (!cancelled) setCatalogs(next);
      } catch (err) {
        if (!cancelled) setCatalogError(errorText(err));
      }
      try {
        const { data, error } = await supabase.from('ship_cargo').select('*').order('name');
        if (error) throw error;
        if (!cancelled) setCargoCatalog((data || []).map(mapShipCargoRow));
      } catch (err) {
        console.warn('ship_cargo is unavailable:', errorText(err));
        if (!cancelled) setCargoCatalog([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /** Cost summary: billable labour, equipment, box repairs and kits only. */
  const summarize = (invoice: ReturnType<typeof computeShipRefitInvoice>) => {
    const lines = invoice.lines.filter(isBillableRefitLine);
    return {
      ...invoice,
      lines,
      total: Math.round(lines.reduce((sum, line) => sum + line.subtotal, 0)),
    };
  };

  const refitSummary = (template: ShipTemplate) => {
    if (!beforeTemplate || !catalogs) return null;
    const invoice = computeShipRefitInvoice({
      before: beforeTemplate,
      after: template,
      armors: catalogs.armors,
      components: catalogs.components,
      weapons: catalogs.weapons,
      cargoCatalog,
      repair: {
        currentHp: ship.shipHp,
        minHp: minHpAttained,
        maxHp: ship.shipHpMax,
        lostBoxes: destroyedBoxCount(ship.boxState),
      },
    });
    return summarize(invoice);
  };

  /** Cost/diff between a viewed version and the version it was derived from. */
  const versionDiff = (previous: CampaignShip | null) => {
    if (!previous?.snapshot || !viewVersion.snapshot || !catalogs) return null;
    const invoice = computeShipRefitInvoice({
      before: previous.snapshot.template,
      after: viewVersion.snapshot.template,
      armors: catalogs.armors,
      components: catalogs.components,
      weapons: catalogs.weapons,
      cargoCatalog,
      repair: {
        currentHp: previous.shipHp,
        minHp: previous.minHpAttained,
        maxHp: previous.shipHpMax,
        lostBoxes: destroyedBoxCount(previous.damage),
      },
    });
    return summarize(invoice);
  };

  const buildRefit = (template: ShipTemplate): DryDockSaveArgs => {
    if (!before || !beforeTemplate || !beforeBuild || !beforeStats || !catalogs) {
      throw new Error('The dry dock has not finished loading the ship catalogs.');
    }
    if (template.totalMass !== beforeTemplate.totalMass) {
      throw new Error('Total ship mass is fixed in dry dock.');
    }
    const cargo = normalizeCargoManifest(template.manifest);
    const templateWithCargo: ShipTemplate = { ...template, manifest: cargo };
    const build = buildShipFromTemplate(
      templateWithCargo,
      catalogs.armors,
      catalogs.components,
      catalogs.weapons,
    );
    if (!build) throw new Error('The refitted ship could not be built.');
    const stats = computeShipBuild(build);
    if (stats.overload) {
      throw new Error(`The refit exceeds the fixed ${template.totalMass}t mass by ${Math.abs(stats.remainingMass)}t.`);
    }
    if (stats.weaponPlacedTons > stats.weaponCapacity) {
      throw new Error('Placed weapons exceed the allocated weapon capacity.');
    }
    return {
      name: template.name.trim() || campaign.name,
      template: templateWithCargo,
      snapshot: { template: templateWithCargo, build, stats },
      cargo,
    };
  };

  const runSave = async (args: DryDockSaveArgs, save: (a: DryDockSaveArgs) => Promise<boolean>) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      return await save(args);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const [resolveError, setResolveError] = useState<string | null>(null);

  /** DM only: commit the latest draft as a new version (default) or over current. */
  const approveDraft = async (mode: 'new' | 'over') => {
    if (!isGM) return;
    setResolveError(null);
    try {
      // Always approve the server draft: the DM's local builder may be stale
      // while another player is the lease holder.
      const latest = (await fetchDraftRef.current())
        ?? draftTemplate
        ?? (viewVersion.snapshot?.template ?? null);
      if (!latest) {
        setResolveError('There is no refit draft to approve.');
        return;
      }
      const args = buildRefit(latest);
      const ok = mode === 'new'
        ? await runSave(args, a => onSaveAsNewVersion({ ...a, name: campaign.name, resetNumeral: false }))
        : await runSave(args, onSave);
      if (ok) {
        await onClearDraft();
        draftRequestRef.current += 1;
        setDraftTemplate(null);
        setHasDraft(false);
        setEditorLoadKey(k => k + 1);
      }
    } catch (err) {
      setResolveError(errorText(err));
    }
  };

  /** DM only: discard the draft, keeping the current version. */
  const denyDraft = async () => {
    if (!isGM) return;
    if (!window.confirm('Deny the refit draft? The current version stays unchanged.')) return;
    // Take the lease first so the current editor cannot recreate the draft while
    // it is being cleared (their save RPC is lease-gated server-side).
    await onAcquire();
    const ok = await onClearDraft();
    if (ok) {
      setResolveError(null);
      draftRequestRef.current += 1;
      setDraftTemplate(null);
      setHasDraft(false);
      setEditorLoadKey(k => k + 1);
    }
  };

  const clickParticipant = (participant: DryDockParticipant) => {
    const isMe = participant.userId === currentUserId;
    // Editor handing the lease to the pending requester.
    if (isEditor && requestId && participant.userId === requestId) {
      void passTo(requestId);
      return;
    }
    if (!isMe || isEditor) return;
    if (isRequester) { void onCancelRequest(); return; }
    if (requestId && !isGM) return; // someone else is requesting
    if (!editorId) { void onAcquire(); return; }
    if (isGM) { void onAcquire(); return; }
    void onRequestEditor();
  };

  const canClickParticipant = (participant: DryDockParticipant): boolean => {
    const isMe = participant.userId === currentUserId;
    if (isEditor && requestId && participant.userId === requestId) return true;
    if (!isMe || isEditor) return false;
    if (isRequester) return true;
    if (requestId) return isGM;
    return true;
  };

  const renderVersionNavigator = () => (
    <div className="shrink-0 rounded border border-gray-700 p-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wide text-gray-500">
          Versions{previewMode ? ' - preview' : ''}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={viewIndex <= 0}
            onClick={() => selectVersion(orderedVersions[viewIndex - 1].id)}
            className="rounded border border-gray-600 px-1.5 text-[10px] text-gray-300 disabled:text-gray-600"
          >
            &lt;
          </button>
          <span className="text-[10px] text-gray-500">
            {viewIndex + 1}/{orderedVersions.length || 1}
          </span>
          <button
            type="button"
            disabled={viewIndex >= orderedVersions.length - 1}
            onClick={() => selectVersion(orderedVersions[viewIndex + 1].id)}
            className="rounded border border-gray-600 px-1.5 text-[10px] text-gray-300 disabled:text-gray-600"
          >
            &gt;
          </button>
        </div>
      </div>
      <select
        value={viewVersion.id}
        onChange={e => selectVersion(e.target.value)}
        className="w-full rounded border border-gray-600 bg-gray-800 px-1.5 py-1 text-[10px] text-gray-200"
      >
        {orderedVersions.map(version => (
          <option key={version.id} value={version.id}>
            {campaignDisplayName(version)}
          </option>
        ))}
      </select>
      <div className="mt-1 grid grid-cols-2 gap-x-2 text-[10px] text-gray-400">
        <span>HP</span>
        <span className="text-right tabular-nums">{viewVersion.shipHp}/{viewVersion.shipHpMax}</span>
        <span>Scenario</span>
        <span className="truncate text-right">{viewVersion.scenarioLabel || '-'}</span>
        <span>Status</span>
        <span className="text-right">{previewMode ? 'read-only' : 'current'}</span>
      </div>
    </div>
  );

  /** Read-only preview of a historical version, with a diff from its parent. */
  const renderPreviewPanel = () => {
    const diff = versionDiff(previousVersion);
    const snapshot = viewVersion.snapshot;
    const used = snapshot?.stats?.usedMass ?? 0;
    const previousUsed = previousVersion?.snapshot?.stats?.usedMass ?? 0;
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="shrink-0 rounded border border-sky-700/60 bg-sky-950/20 p-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-sky-100">
                {campaignDisplayName(viewVersion)}
              </div>
              <div className="text-[10px] text-sky-200/80">
                Read-only preview - HP {viewVersion.shipHp}/{viewVersion.shipHpMax} - worst {viewVersion.minHpAttained}
              </div>
            </div>
            <span className="shrink-0 rounded border border-sky-600 px-1.5 py-0.5 text-[10px] text-sky-200">
              read-only
            </span>
          </div>
          <div className="mt-1 text-[10px] text-gray-500">
            {viewVersion.createdAt ? new Date(viewVersion.createdAt).toLocaleString() : ''}
            {viewVersion.scenarioLabel ? ` - ${viewVersion.scenarioLabel}` : ''}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!snapshot ? (
            <div className="rounded border border-gray-700 bg-gray-900/60 p-2 text-[11px] text-gray-400">
              This version has no saved design to preview.
            </div>
          ) : !previousVersion ? (
            <div className="rounded border border-gray-700 bg-gray-900/60 p-2 text-[11px] text-gray-400">
              First version - no earlier version to compare.
            </div>
          ) : !previousVersion.snapshot ? (
            <div className="rounded border border-gray-700 bg-gray-900/60 p-2 text-[11px] text-gray-400">
              The previous version has no saved design to compare.
            </div>
          ) : diff ? (
            <>
              <div className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">
                Changes from {campaignDisplayName(previousVersion)}
              </div>
              <DryDockInvoice
                invoice={diff}
                beforeUsedMass={previousUsed}
                afterUsedMass={used}
                totalMass={snapshot.template.totalMass}
                currentHp={previousVersion.shipHp}
                maxHp={previousVersion.shipHpMax}
                minHp={previousVersion.minHpAttained}
              />
              <div className="mt-2 rounded border border-gray-700 bg-gray-900/60 p-2 text-[10px] text-gray-400">
                Crew and cargo changes are not charged.
              </div>
            </>
          ) : (
            <div className="text-sm text-gray-500">Loading comparison...</div>
          )}
        </div>

        {renderVersionNavigator()}
        {catalogError && (
          <div className="rounded border border-red-700 bg-red-950/30 p-2 text-[10px] text-red-200">
            {catalogError}
          </div>
        )}
      </div>
    );
  };

  const renderLeftPanel = (context: ShipEditorPanelContext) => {
    if (previewMode) return renderPreviewPanel();
    const invoice = refitSummary(context.template);
    if (!invoice) return <div className="text-sm text-gray-500">Loading refit cost...</div>;
    const afterBuild = buildShipFromTemplate(
      context.template,
      catalogs?.armors ?? [],
      catalogs?.components ?? [],
      catalogs?.weapons ?? [],
    );
    const afterUsed = afterBuild ? computeShipBuild(afterBuild).usedMass : context.stats.usedMass;
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="shrink-0 rounded border border-amber-700/60 bg-amber-950/20 p-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-amber-100">
                {campaignBaseName(campaign)}
                {campaign.serialNumber > 0 ? ` ${alphaLabel(campaign.serialNumber)}` : ''}
              </div>
              <div className="text-[10px] text-amber-200/80">
                {campaignDisplayName(campaign)} - HP {ship.shipHp}/{ship.shipHpMax} - worst {minHpAttained}
              </div>
            </div>
            {!isGM && (
              <span className="shrink-0 rounded border border-gray-700 px-2 py-0.5 text-[10px] text-gray-400">
                The DM ends the dry dock
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {participants.map(participant => {
              const active = participant.userId === editorId;
              const requester = !!requestId && participant.userId === requestId;
              const clickable = canClickParticipant(participant);
              return (
                <button
                  key={participant.userId}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickParticipant(participant)}
                  title={
                    requester && isEditor
                      ? `Pass editing rights to ${participant.name}`
                      : requester
                        ? `${participant.name} requests editing rights`
                        : undefined
                  }
                  className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
                    active
                      ? 'border-amber-400 bg-amber-700/40 text-amber-100'
                      : requester
                        ? 'border-amber-500 text-amber-200'
                        : clickable
                          ? 'border-gray-600 text-gray-300 hover:bg-gray-700'
                          : 'border-gray-700 text-gray-600'
                  }`}
                >
                  {requester && <HandIcon />}
                  {participant.name}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-[10px] text-gray-500">
            {editorId ? `${editorName} is editing.` : 'Click your name to take the editor.'}
            {requestId && !isEditor && (
              isRequester ? ' Click your name again to cancel the request.' : ` ${requesterName} requests editing rights.`
            )}
          </div>
          {hasDraft && !isEditor && (
            <div className="mt-0.5 text-[10px] text-sky-300/80">
              Live draft{draftByName ? ` by ${draftByName}` : ''}
              {campaign.draftUpdatedAt ? ` - ${new Date(campaign.draftUpdatedAt).toLocaleTimeString()}` : ''}
            </div>
          )}
        </div>

        {isGM && (
          <div className="shrink-0 rounded border border-emerald-700/60 bg-emerald-950/20 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wide text-emerald-300">Refit draft</span>
              <span className="text-[10px] text-emerald-200/70">
                {hasDraft
                  ? `${draftByName || 'Draft'} - ${campaign.draftUpdatedAt ? new Date(campaign.draftUpdatedAt).toLocaleTimeString() : 'unsaved'}`
                  : 'none'}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                disabled={!hasDraft || saving}
                onClick={() => { void approveDraft('new'); }}
                className="rounded border border-emerald-500 bg-emerald-800/60 px-2 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-700/60 disabled:opacity-50"
              >
                Approve as new version
              </button>
              <button
                type="button"
                disabled={!hasDraft || saving}
                onClick={() => {
                  if (window.confirm('Overwrite the current version with this draft? Earlier versions are untouched.')) {
                    void approveDraft('over');
                  }
                }}
                className="rounded border border-amber-500 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-900/40 disabled:opacity-50"
              >
                Approve over current
              </button>
              <button
                type="button"
                disabled={!hasDraft || saving}
                onClick={() => { void denyDraft(); }}
                className="rounded border border-red-700 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40 disabled:opacity-50"
              >
                Deny
              </button>
            </div>
            {!isEditor && (
              <div className="mt-1 text-[10px] text-emerald-200/60">
                Approval uses the lease holder's latest autosaved draft.
              </div>
            )}
            {resolveError && (
              <div className="mt-1 rounded border border-red-700 bg-red-950/40 p-1 text-[10px] text-red-200">
                {resolveError}
              </div>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          <DryDockInvoice
            invoice={invoice}
            beforeUsedMass={beforeStats?.usedMass ?? 0}
            afterUsedMass={afterUsed}
            totalMass={context.template.totalMass}
            currentHp={ship.shipHp}
            maxHp={ship.shipHpMax}
            minHp={minHpAttained}
          />
          <div className="mt-2 rounded border border-gray-700 bg-gray-900/60 p-2 text-[10px] text-gray-400">
            Crew and cargo changes are not charged.
          </div>
        </div>

        {renderVersionNavigator()}
        {catalogError && (
          <div className="rounded border border-red-700 bg-red-950/30 p-2 text-[10px] text-red-200">
            {catalogError}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <DraggablePanel
        title={`Dry dock - ${campaignBaseName(campaign)}${campaign.serialNumber > 0 ? ` ${alphaLabel(campaign.serialNumber)}` : ''}`}
        subtitle={previewMode
          ? `Previewing ${campaignDisplayName(viewVersion)} - read-only - HP ${viewVersion.shipHp}/${viewVersion.shipHpMax}`
          : `${campaignDisplayName(campaign)} - ${editorId ? `${editorName} is editing` : 'no editor yet'} - HP ${ship.shipHp}/${ship.shipHpMax}`}
        onClose={isGM ? onEndSession : undefined}
        closeLabel="End dry dock"
        z={150}
        resizable
        persistKey="quitter.dryDock.size"
        initialSize={initialSize ?? { w: 1280, h: 820 }}
        initial={initial ?? { x: 32, y: 56 }}
        className="w-[1080px]"
        bodyClassName="overflow-hidden"
        minWidth={1080}
        minHeight={640}
      >
        <div className="flex h-full min-h-0 flex-col bg-[#0d0d1a]">
          {catalogs && draftLoaded && (previewMode
            ? (viewVersion.snapshot?.template ?? beforeTemplate)
            : (draftTemplate ?? viewVersion.snapshot?.template ?? beforeTemplate)) ? (
            <ShipEditor
              key={`${ship.id}:${viewVersion.id}:${editorLoadKey}`}
              mode="dryDock"
              previewMode={previewMode}
              readOnly={!isEditor || saving}
              onTemplateChange={handleTemplateChange}
              syncTemplate={!isEditor && !previewMode ? draftTemplate : null}
              initialTemplate={previewMode
                ? (viewVersion.snapshot?.template ?? beforeTemplate)
                : (draftTemplate ?? viewVersion.snapshot?.template ?? beforeTemplate)}
              damageBoxState={viewVersion.damage}
              lockedFields={['totalMass']}
              renderLeftPanel={renderLeftPanel}
            />
          ) : catalogError ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-red-300">
              Dry dock could not load the ship catalogs: {catalogError}
            </div>
          ) : !beforeTemplate ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-red-300">
              This ship has no design snapshot to refit.
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">
              Loading dry dock...
            </div>
          )}
        </div>
      </DraggablePanel>

      {isEditor && requestId && requestId !== currentUserId && dismissedRequestId !== requestId && (
        <div className="fixed inset-0 z-[420] grid place-items-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-lg border border-amber-600 bg-gray-900 p-4 text-sm text-white shadow-xl">
            <div className="mb-1 flex items-center gap-2 font-semibold text-amber-200">
              <HandIcon />
              Editing request
            </div>
            <p className="mb-3 text-[11px] text-gray-300">
              <span className="font-semibold text-white">{requesterName}</span> requests editing rights for this dry dock.
              Passing the editor makes your builder read-only.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDismissedRequestId(requestId)}
                className="rounded border border-gray-600 px-3 py-1 text-xs text-gray-300 hover:bg-gray-700"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={() => { void passTo(requestId); }}
                className="rounded border border-amber-500 bg-amber-800/60 px-3 py-1 text-xs text-amber-100 hover:bg-amber-700/60"
              >
                Pass editing right
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Raised hand shown on a pending editing request (inline SVG keeps source ASCII). */
function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden="true">
      <path d="M7 11.5V5a1 1 0 1 1 2 0v5h1V4a1 1 0 1 1 2 0v6h1V5a1 1 0 1 1 2 0v6h1V7a1 1 0 1 1 2 0v7a6 6 0 0 1-6 6h-1.2a5 5 0 0 1-4-2L4 14.3a1 1 0 0 1 1.6-1.2L7 14.6z" />
    </svg>
  );
}
