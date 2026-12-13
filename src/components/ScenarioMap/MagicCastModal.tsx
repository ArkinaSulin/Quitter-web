// src/components/ScenarioMap/MagicCastModal.tsx
'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SizeCategory, Formation } from '@/types/gameProtocol';
import { drawSpellCastToken, computeSpellCastLayout, drawTeamShape, loadImage, getLoadedImage } from '@/components/TokenRenderer/drawToken';
import { MagicCastState, MagicCircle, type DeckMarkerPosition, type MagicDeckTarget } from '@/hooks/useMagicCast';
import { SaveStat, SAVE_STATS, AreaShape, TEAM_COLORS, TEAM_SHAPES, Team } from '@/packages/units';
import { WindowFrame } from '@/components/shared/WindowFrame';
import { deckMarkerLayout, deckMarkerSize } from './deckMagic';

export const MAGIC_CANVAS_WIDTH = 400;
export const MAGIC_CANVAS_HEIGHT = 300;
/** Fraction of canvas width that equals one hex radius (tokenWidth/1.6). */
export const HEX_RADIUS_FRACTION = 1 / 1.6;
/**
 * Visual scale-down for the on-screen spell area. Troops inside a token are
 * packed tighter than a real 50ft frontage, so a full-radius circle over-covers.
 * 0.75 = draw (and count) at 75% of the nominal feet-based dimension.
 */
export const SPELL_RADIUS_SCALE = 0.70;

/** Half-width of a `line` shape (2.5 ft) in canvas pixels. */
const LINE_HALF_WIDTH_PX = (2.5 / 25) * HEX_RADIUS_FRACTION * SPELL_RADIUS_SCALE * MAGIC_CANVAS_WIDTH / 2;

/** Is a dot (px,py) inside the placed area centered at (cx,cy) with size rPx? */
function pointInArea(shape: AreaShape, rotationDeg: number, cx: number, cy: number, rPx: number, px: number, py: number): boolean {
  const rad = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  if (shape === 'circle') return rx * rx + ry * ry <= rPx * rPx;
  if (shape === 'cube') return Math.abs(rx) <= rPx / 2 && Math.abs(ry) <= rPx / 2;
  if (shape === 'line') return Math.abs(ry) <= rPx / 2 && Math.abs(rx) <= LINE_HALF_WIDTH_PX;
  // cone: 60deg wedge; apex at north of the triangle's centroid, radius = side.
  const apexY = -rPx / Math.sqrt(3);
  const ax = rx;
  const ay = ry - apexY;
  if (ax * ax + ay * ay > rPx * rPx) return false;
  const angle = Math.atan2(ay, ax);
  return angle >= Math.PI / 3 && angle <= (2 * Math.PI) / 3;
}

/** Draw the placed area (shape + rotation) centered at (px,py). */
function drawAreaShape(ctx: CanvasRenderingContext2D, shape: AreaShape, rotationDeg: number, px: number, py: number, rPx: number): void {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(0, 0, rPx, 0, 2 * Math.PI);
  } else if (shape === 'cube') {
    ctx.rect(-rPx / 2, -rPx / 2, rPx, rPx);
  } else if (shape === 'line') {
    ctx.rect(-LINE_HALF_WIDTH_PX, -rPx / 2, LINE_HALF_WIDTH_PX * 2, rPx);
  } else {
    const apexY = -rPx / Math.sqrt(3);
    ctx.moveTo(0, apexY);
    ctx.arc(0, apexY, rPx, Math.PI / 3, (2 * Math.PI) / 3);
    ctx.closePath();
  }
  ctx.fillStyle = 'rgba(255, 215, 0, 0.15)';
  ctx.fill();
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

interface MagicCastModalProps {
  cast: MagicCastState;
  playerId: string;
  isGM: boolean;
  /** The viewer's team (a hero's owner may drag its own deck marker). */
  viewerTeam: string | null;
  sizeCategories?: SizeCategory[];
  formationsMap?: Record<string, Formation>;
  onCancel: () => void;
  onPlaceMarker: (circle: MagicCircle, affectedCount: number, affectedIds?: string[]) => void;
  onClearMarkers: () => void;
  /** Game Master drag: broadcast the deck hero marker positions. */
  onSetDeckLayout: (layout: DeckMarkerPosition[]) => void;
  onRotate: (rotation: number) => void;
  onOverrideMarkerCount: (index: number, n: number) => void;
  onSetSave: (patch: { saveStat?: SaveStat | 'none'; saveDC?: number; halfOnSave?: boolean }) => void;
  onRequestResolve: () => void;
}

/**
 * Deck magic window: each exposed hero is one compact team-coloured marker in a
 * single horizontal line (a stretched line formation). The marker size is fitted
 * to the count so every hero stays on the one canvas.
 */
function drawDeckHeroMarker(
  ctx: CanvasRenderingContext2D,
  target: MagicDeckTarget,
  cx: number,
  cy: number,
  size: number,
): void {
  const team = (target.snapshot.team || 'black') as Team;
  const color = TEAM_COLORS[team] || '#333333';
  const radius = size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 2, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  ctx.restore();
  const portrait = target.imageUrl ? getLoadedImage(target.imageUrl) : null;
  if (portrait) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, 0, 2 * Math.PI);
    ctx.clip();
    ctx.drawImage(portrait, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, 0, 2 * Math.PI);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.stroke();
    ctx.restore();
    drawTeamShape(ctx, cx - radius * 0.55, cy + radius * 0.55, size * 0.34, TEAM_SHAPES[team] || 'square', '#ffffff', 0.9);
  } else {
    drawTeamShape(ctx, cx, cy, size * 0.62, TEAM_SHAPES[team] || 'square', '#ffffff', 0.9);
  }
  ctx.save();
  ctx.font = '11px ui-sans-serif, system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#e5e7eb';
  ctx.fillText(target.name, cx, cy + radius + 4);
  ctx.restore();
}

function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
  }
  return hash >>> 0;
}

function Stepper({ value, onChange, disabled, min = 0, max = 999 }: {
  value: number;
  onChange: (v: number) => void;
  disabled: boolean;
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const repeatRef = useRef<{ delay: ReturnType<typeof setTimeout> | null; interval: ReturnType<typeof setInterval> | null }>({ delay: null, interval: null });

  const stopRepeat = useCallback(() => {
    if (repeatRef.current.delay !== null) { clearTimeout(repeatRef.current.delay); repeatRef.current.delay = null; }
    if (repeatRef.current.interval !== null) { clearInterval(repeatRef.current.interval); repeatRef.current.interval = null; }
  }, []);

  useEffect(() => () => stopRepeat(), [stopRepeat]);

  // Keep the draft in sync with the external (synced) value while not editing.
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const step = useCallback((delta: number) => {
    const current = valueRef.current;
    const next = Math.min(max, Math.max(min, current + delta));
    if (next !== current) onChange(next);
  }, [min, max, onChange]);

  const startRepeat = useCallback((e: React.PointerEvent, delta: number) => {
    if (disabled) return;
    e.preventDefault();
    stopRepeat();
    step(delta);
    repeatRef.current.delay = setTimeout(() => {
      repeatRef.current.interval = setInterval(() => step(delta), 90);
    }, 250);
  }, [disabled, stopRepeat, step]);

  const commitDraft = useCallback(() => {
    const parsed = parseInt(draft, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(valueRef.current));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== valueRef.current) onChange(clamped);
  }, [draft, min, max, onChange]);

  return (
    <span className={`inline-flex items-center gap-1 ${disabled ? 'opacity-50' : ''}`}>
      <button
        type="button"
        disabled={disabled}
        onPointerDown={(e) => startRepeat(e, -1)}
        onPointerUp={stopRepeat}
        onPointerLeave={stopRepeat}
        onPointerCancel={stopRepeat}
        className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-sm leading-none disabled:cursor-not-allowed select-none"
      >
        -
      </button>
      <input
        type="number"
        inputMode="numeric"
        value={draft}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); commitDraft(); }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            if (e.key === 'Escape') setDraft(String(valueRef.current));
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-12 text-center text-white font-mono text-sm bg-gray-700 rounded py-1 px-1 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-yellow-400"
      />
      <button
        type="button"
        disabled={disabled}
        onPointerDown={(e) => startRepeat(e, 1)}
        onPointerUp={stopRepeat}
        onPointerLeave={stopRepeat}
        onPointerCancel={stopRepeat}
        className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-sm leading-none disabled:cursor-not-allowed select-none"
      >
        +
      </button>
    </span>
  );
}

export function MagicCastModal({
  cast,
  playerId,
  isGM,
  viewerTeam,
  sizeCategories,
  formationsMap,
  onCancel,
  onPlaceMarker,
  onClearMarkers,
  onSetDeckLayout,
  onRotate,
  onOverrideMarkerCount,
  onSetSave,
  onRequestResolve,
}: MagicCastModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const canvasCallbackRef = useCallback((el: HTMLCanvasElement | null) => {
    canvasRef.current = el;
    setCanvasReady(!!el);
  }, []);
  const [hover, setHover] = useState<MagicCircle | null>(null);

  const isCaster = playerId === cast.casterId;
  const canEdit = isCaster || isGM;
  const canPlace = isCaster && !cast.resolved;
  const areaShape: AreaShape = cast.weapon.shape ?? 'circle';
  const dimensionFraction = (cast.weapon.magicDimension || 0) / 25 * HEX_RADIUS_FRACTION * SPELL_RADIUS_SCALE;

  const seed = hashString(cast.id);
  const isDeckWindow = !!cast.deckTargets?.length;
  const autoLayout = useMemo(
    () => deckMarkerLayout((cast.deckTargets ?? []).map(t => t.unitId)),
    [cast.deckTargets],
  );
  const [dragLayout, setDragLayout] = useState<DeckMarkerPosition[] | null>(null);
  const layout = dragLayout ?? (cast.deckLayout?.length ? cast.deckLayout : autoLayout);
  const layoutById = useMemo(() => new Map(layout.map(p => [p.unitId, p])), [layout]);
  const markerSize = deckMarkerSize(layout.length, MAGIC_CANVAS_WIDTH);
  const markerRadius = markerSize / 2;
  const canDrag = isDeckWindow && !cast.resolved && cast.markers.length === 0;
  const canDragAny = canDrag && (isGM || (cast.deckTargets ?? []).some(t => !!viewerTeam && t.snapshot.team === viewerTeam));
  const canDragTarget = useCallback((target: MagicDeckTarget) => (
    isGM || (!!viewerTeam && target.snapshot.team === viewerTeam)
  ), [isGM, viewerTeam]);
  const dragRef = useRef<{ unitId: string; layout: DeckMarkerPosition[]; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  // Preload hero portraits so the marker draw can use them once decoded.
  const [imagesVersion, setImagesVersion] = useState(0);
  useEffect(() => {
    const urls = Array.from(new Set(
      (cast.deckTargets ?? [])
        .map(target => target.imageUrl)
        .filter((url): url is string => !!url),
    ));
    if (urls.length === 0) return;
    let cancelled = false;
    void Promise.all(urls.map(url => loadImage(url).catch(() => null))).then(() => {
      if (!cancelled) setImagesVersion(version => version + 1);
    });
    return () => { cancelled = true; };
  }, [cast.deckTargets]);

  // Re-draw the token + circle whenever relevant state changes.
  useEffect(() => {
    if (!canvasReady) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, MAGIC_CANVAS_WIDTH, MAGIC_CANVAS_HEIGHT);
    if (cast.deckTargets?.length) {
      cast.deckTargets.forEach((target, index) => {
        const pos = layoutById.get(target.unitId) ?? autoLayout[index] ?? { unitId: target.unitId, x: 0.5, y: 0.5 };
        drawDeckHeroMarker(ctx, target, pos.x * MAGIC_CANVAS_WIDTH, pos.y * MAGIC_CANVAS_HEIGHT, markerSize);
      });
    } else {
      drawSpellCastToken({
        snapshot: cast.snapshot,
        ctx,
        x: MAGIC_CANVAS_WIDTH / 2,
        y: MAGIC_CANVAS_HEIGHT / 2,
        width: MAGIC_CANVAS_WIDTH,
        height: MAGIC_CANVAS_HEIGHT,
        seed,
        sizeCategories,
        formationsMap,
      });
    }

    // Placed markers + the caster's live cursor preview (only while under max).
    for (const mk of cast.markers) {
      drawAreaShape(ctx, areaShape, cast.rotation, mk.circle.cx * MAGIC_CANVAS_WIDTH, mk.circle.cy * MAGIC_CANVAS_HEIGHT, mk.circle.r * MAGIC_CANVAS_WIDTH);
    }
    const preview = canPlace ? hover : null;
    if (preview) {
      drawAreaShape(ctx, areaShape, cast.rotation, preview.cx * MAGIC_CANVAS_WIDTH, preview.cy * MAGIC_CANVAS_HEIGHT, preview.r * MAGIC_CANVAS_WIDTH);
    }
  }, [cast.markers, cast.maxMarkers, cast.rotation, hover, canPlace, seed, sizeCategories, formationsMap, areaShape, cast.deckTargets, layoutById, autoLayout, markerSize, canvasReady, imagesVersion]);

  const countCovered = useCallback((cxPx: number, cyPx: number): { count: number; ids?: string[] } => {
    const rPx = dimensionFraction * MAGIC_CANVAS_WIDTH;
    if (cast.deckTargets?.length) {
      const ids: string[] = [];
      cast.deckTargets.forEach((target, index) => {
        const pos = layoutById.get(target.unitId) ?? autoLayout[index] ?? { unitId: target.unitId, x: 0.5, y: 0.5 };
        const tx = pos.x * MAGIC_CANVAS_WIDTH;
        const ty = pos.y * MAGIC_CANVAS_HEIGHT;
        // Treat the compact marker as a small disc so a blast grazing its edge
        // still covers the hero.
        const samples: [number, number][] = [
          [tx, ty],
          [tx - markerRadius * 0.7, ty],
          [tx + markerRadius * 0.7, ty],
          [tx, ty - markerRadius * 0.7],
          [tx, ty + markerRadius * 0.7],
        ];
        if (samples.some(([px, py]) => pointInArea(areaShape, cast.rotation, cxPx, cyPx, rPx, px, py))) {
          ids.push(target.unitId);
        }
      });
      return { count: ids.length, ids };
    }
    const { positions } = computeSpellCastLayout(cast.snapshot, MAGIC_CANVAS_WIDTH, MAGIC_CANVAS_HEIGHT, seed, sizeCategories, formationsMap);
    let count = 0;
    for (const p of positions) {
      if (p.isDead) continue;
      if (pointInArea(areaShape, cast.rotation, cxPx, cyPx, rPx, p.x, p.y)) count += 1;
    }
    return { count };
  }, [cast.snapshot, cast.deckTargets, seed, dimensionFraction, sizeCategories, formationsMap, areaShape, cast.rotation, layoutById, autoLayout, markerRadius]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canPlace || cast.resolved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cxPx = (e.clientX - rect.left) * (MAGIC_CANVAS_WIDTH / rect.width);
    const cyPx = (e.clientY - rect.top) * (MAGIC_CANVAS_HEIGHT / rect.height);
    setHover({
      cx: cxPx / MAGIC_CANVAS_WIDTH,
      cy: cyPx / MAGIC_CANVAS_HEIGHT,
      r: dimensionFraction,
    });
  }, [canPlace, cast.resolved, dimensionFraction]);

  const handleCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDrag) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (MAGIC_CANVAS_WIDTH / rect.width);
    const py = (e.clientY - rect.top) * (MAGIC_CANVAS_HEIGHT / rect.height);
    const hit = cast.deckTargets?.find((target, index) => {
      if (!canDragTarget(target)) return false;
      const pos = layoutById.get(target.unitId) ?? autoLayout[index];
      if (!pos) return false;
      return Math.hypot(px - pos.x * MAGIC_CANVAS_WIDTH, py - pos.y * MAGIC_CANVAS_HEIGHT) <= markerRadius + 6;
    });
    if (!hit) {
      suppressClickRef.current = false;
      return;
    }
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const base = layout.map(p => ({ ...p }));
    dragRef.current = { unitId: hit.unitId, layout: base, moved: false };
    setDragLayout(base);
  }, [canDrag, cast.deckTargets, layoutById, autoLayout, markerRadius, layout, canDragTarget]);

  const handleCanvasPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (MAGIC_CANVAS_WIDTH / rect.width);
    const py = (e.clientY - rect.top) * (MAGIC_CANVAS_HEIGHT / rect.height);
    const x = Math.min(0.97, Math.max(0.03, px / MAGIC_CANVAS_WIDTH));
    const y = Math.min(0.86, Math.max(0.14, py / MAGIC_CANVAS_HEIGHT));
    const next = drag.layout.map(p => (p.unitId === drag.unitId ? { ...p, x, y } : p));
    drag.layout = next;
    drag.moved = true;
    setDragLayout(next);
  }, []);

  const handleCanvasPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.moved) {
      suppressClickRef.current = true;
      onSetDeckLayout(drag.layout);
    }
    setDragLayout(null);
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }, [onSetDeckLayout]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!canPlace || cast.resolved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cxPx = (e.clientX - rect.left) * (MAGIC_CANVAS_WIDTH / rect.width);
    const cyPx = (e.clientY - rect.top) * (MAGIC_CANVAS_HEIGHT / rect.height);
    const circle: MagicCircle = {
      cx: cxPx / MAGIC_CANVAS_WIDTH,
      cy: cyPx / MAGIC_CANVAS_HEIGHT,
      r: dimensionFraction,
    };
    const covered = countCovered(cxPx, cyPx);
    onPlaceMarker(circle, covered.count, covered.ids);
  }, [canPlace, cast.resolved, dimensionFraction, countCovered, onPlaceMarker]);

  const handleCanvasWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    if (areaShape === 'circle') return;
    const next = cast.rotation + (e.deltaY < 0 ? 15 : -15);
    onRotate(next);
  }, [areaShape, cast.rotation, onRotate]);

  const handleCanvasLeave = useCallback(() => {
    setHover(null);
  }, []);

  const totalAffected = cast.markers.reduce((a, m) => a + m.affectedCount, 0);
  const okDisabled = !canEdit || cast.resolved || cast.markers.length === 0 || totalAffected <= 0;
  const savedCount = cast.result?.savedCount ?? 0;
  const failedCount = cast.result?.failedCount ?? 0;
  const saveStatKey = cast.saveStat === 'none' ? null : cast.saveStat.toLowerCase() as keyof typeof cast.targetStats;
  const deckSaveList = isDeckWindow && saveStatKey
    ? (cast.deckTargets ?? []).map(t => `${t.name} ${t.stats[saveStatKey] >= 0 ? '+' : ''}${t.stats[saveStatKey]}`).join(', ')
    : '';

  return (
    <WindowFrame
      title={(
        <>
          {cast.weapon.name} on {cast.targetUnitName || 'target'}
          {cast.shipShot ? <span className="text-gray-400 font-normal"> - {cast.casterName}</span> : null}
        </>
      )}
      headerExtra={(
        <span className="whitespace-nowrap text-xs text-yellow-400">
          {areaShape === 'circle' ? 'radius' : areaShape === 'cube' ? 'side' : areaShape === 'line' ? 'line' : 'cone'} {cast.weapon.magicDimension}ft
        </span>
      )}
      z={300}
      resizable
      autoFitKey={cast.resolved}
      initialSize={{ w: 500, h: 600 }}
      minSize={{ w: 360, h: 320 }}
      className="border-yellow-600/60 select-none"
    >
      {/* Token + area canvas */}
      <div className="p-4">
          <canvas
            ref={canvasCallbackRef}
            width={MAGIC_CANVAS_WIDTH}
            height={MAGIC_CANVAS_HEIGHT}
            className="w-full h-auto rounded bg-black/40 cursor-crosshair"
            onMouseMove={handleCanvasMouseMove}
            onClick={handleCanvasClick}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onWheel={handleCanvasWheel}
            onMouseLeave={handleCanvasLeave}
          />
          {areaShape !== 'circle' && (
            <div className="text-[11px] text-gray-400 mt-1 text-center">
              Mouse wheel rotates the {areaShape} - {cast.rotation}deg
            </div>
          )}
        </div>

        {/* Markers (one per attack/hit; a single area for a one-attack spell) */}
        <div className="px-4 pb-3 flex flex-col items-center gap-1">
          <div className="text-xs text-gray-400">
            {isDeckWindow
              ? <>Heroes affected {cast.markers[0]?.affectedCount ?? 0}</>
              : cast.maxMarkers > 1
                ? <>Markers {cast.markers.length}/{cast.maxMarkers} - troops affected {totalAffected}</>
                : <>Troops affected {cast.markers[0]?.affectedCount ?? 0}</>}
          </div>
          <div className="flex items-center gap-2">
            {!isDeckWindow && (
              <Stepper
                value={cast.markers.length > 0 ? cast.markers[cast.markers.length - 1].affectedCount : 0}
                onChange={(n) => onOverrideMarkerCount(cast.markers.length - 1, n)}
                disabled={!canEdit || cast.resolved || cast.markers.length === 0}
                min={0}
                max={cast.snapshot.maxTroopCount}
              />
            )}
            {canEdit && !cast.resolved && cast.markers.length > 0 && (
              <button onClick={onClearMarkers} className="px-2 py-1 rounded text-xs bg-gray-700 hover:bg-gray-600 text-white">
                Clear
              </button>
            )}
            {canDrag && isGM && (
              <button
                onClick={() => { setDragLayout(null); onSetDeckLayout(autoLayout); }}
                className="px-2 py-1 rounded text-xs bg-gray-700 hover:bg-gray-600 text-white"
              >
                Reset positions
              </button>
            )}
          </div>
          {canDragAny && (
            <div className="text-[11px] text-gray-500">
              {isGM
                ? 'Game Master: drag any hero marker to reposition it before placing the blast.'
                : 'Drag your own hero marker to reposition it before the blast.'}
            </div>
          )}
          {cast.maxMarkers > 1 && !cast.resolved && (
            <div className="text-[11px] text-gray-500">
              Click the map to place up to {cast.maxMarkers} markers (one per attack or hit); placing more replaces the oldest. A target under two shapes is hit by both.
            </div>
          )}
        </div>

        {/* Save inputs (hidden for healing - healing isn't resisted) */}
        {cast.weapon.isHealing ? (
          <div className="px-4 pb-4 border-t border-gray-700 pt-3">
            <div className="text-xs text-emerald-300">Healing spell - restores HP to each affected troop, no save.</div>
          </div>
        ) : (
        <div className="px-4 pb-4 space-y-2 border-t border-gray-700 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">Saving throw</span>
            <div className="flex gap-1">
              {SAVE_STATS.map(stat => {
                const active = cast.saveStat === stat;
                return (
                  <button
                    key={stat}
                    disabled={!canEdit || cast.resolved}
                    onClick={() => onSetSave({ saveStat: stat })}
                    title={isDeckWindow
                      ? (cast.deckTargets ?? []).map(t => `${t.name} ${t.stats[stat.toLowerCase() as keyof typeof t.stats] >= 0 ? '+' : ''}${t.stats[stat.toLowerCase() as keyof typeof t.stats]}`).join(', ')
                      : `${stat} +${cast.targetStats[stat.toLowerCase() as keyof typeof cast.targetStats]}`}
                    className={`px-2 py-1 rounded text-xs font-semibold transition disabled:opacity-60 disabled:cursor-not-allowed ${
                      active ? 'bg-yellow-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {stat}
                    {!isDeckWindow && (
                      <span className="ml-1 text-[10px] font-normal opacity-80">
                        {cast.targetStats[stat.toLowerCase() as keyof typeof cast.targetStats] >= 0 ? '+' : ''}
                        {cast.targetStats[stat.toLowerCase() as keyof typeof cast.targetStats]}
                      </span>
                    )}
                  </button>
                );
              })}
              <button
                disabled={!canEdit || cast.resolved}
                onClick={() => onSetSave({ saveStat: 'none' })}
                title="No saving throw - every covered troop takes full damage."
                className={`px-2 py-1 rounded text-xs font-semibold transition disabled:opacity-60 disabled:cursor-not-allowed ${
                  cast.saveStat === 'none' ? 'bg-yellow-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                No save
              </button>
            </div>
          </div>
          {deckSaveList && (
            <div className="text-[11px] text-gray-500">Hero saves: {deckSaveList}</div>
          )}
          {cast.saveStat === 'none' ? (
            <div className="text-xs text-amber-300">{isDeckWindow ? 'No save - every covered hero takes full damage.' : 'No save - every covered troop takes full damage.'}</div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-400">Save DC</span>
                <Stepper
                  value={cast.saveDC}
                  onChange={(v) => onSetSave({ saveDC: v })}
                  disabled={!canEdit || cast.resolved}
                  min={0}
                  max={50}
                />
              </div>
              <label className={`flex items-center gap-2 text-xs ${canEdit && !cast.resolved ? 'cursor-pointer' : 'opacity-70'}`}>
                <input
                  type="checkbox"
                  checked={cast.halfOnSave}
                  disabled={!canEdit || cast.resolved}
                  onChange={(e) => onSetSave({ halfOnSave: e.target.checked })}
                  className="accent-yellow-400"
                />
                <span className="text-gray-300">
                  {cast.halfOnSave ? '1/2 damage' : 'Negate'} on successful save
                </span>
              </label>
            </>
          )}
        </div>
        )}

        {/* Resolve result */}
        {cast.resolved && cast.result && (
          <div className="px-4 pb-3 border-t border-gray-700 pt-3">
            <div className="text-xs text-gray-400 space-y-0.5">
              <div>Base damage: <span className="text-white font-mono">{cast.result.baseDamage}</span></div>
              <div>Saved / failed: <span className="text-white font-mono">{savedCount} / {failedCount}</span></div>
              <div>Total damage: <span className="text-red-400 font-semibold">{cast.result.totalDamage}</span></div>
              <div>{isDeckWindow ? 'Heroes downed' : 'Troops killed'}: <span className="text-white font-mono">{cast.result.troopsKilled}</span></div>
              <div className="text-gray-500">{cast.result.description}</div>
            </div>
          </div>
        )}

        {/* Buttons */}
        <div className="px-4 pb-4 flex items-center justify-between gap-2 border-t border-gray-700 pt-3">
          <button
            onClick={onRequestResolve}
            disabled={okDisabled}
            className="px-4 py-2 bg-yellow-600 hover:bg-yellow-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded text-sm"
          >
            {cast.resolved ? 'Resolved' : 'OK'}
          </button>
          {!cast.resolved && canEdit && (
            <button
              onClick={onCancel}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
            >
              Cancel
            </button>
          )}
          {cast.resolved && (
            <button
              onClick={onCancel}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
            >
              Close
            </button>
          )}
        </div>
    </WindowFrame>
  );
}
