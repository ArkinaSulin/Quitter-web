'use client';
// src/components/ScenarioMap/useCanvasDraw.ts
// Canvas rendering for the scenario map: live token drawing (customDraw, fed
// into useHexGrid) and the GM screenshot capture. Both are pure functions of
// the passed-in state - no handlers, no DB access.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { hexToPixel, unitMatchesFilter, type TargetFilter } from '@/hooks/useHexGrid';
import { Unit, Hex, AllianceGroup, Formation, SizeCategory, GroundEffect, ALLIANCE_COLORS } from '@/types/gameProtocol';
import { drawToken, loadImage, getLoadedImage, drawArcherReactionButton, drawTargetMarker, traceWingedSpindlePath, drawTeamShape, getTeamShapeAlpha } from '@/components/TokenRenderer/drawToken';
import { computeEffectiveMoraleModifier } from '@/packages/morale';
import { isDeadCorpse } from '@/packages/units';
import { computeEffectiveMovement, getFormationMultiplier } from '@/packages/units';
import { corpseDots, corpseDotShape, FallenMap } from '@/packages/battle';
import { TEAM_COLORS, TEAM_SHAPES, getDotColor, Team } from '@/packages/units';
import { parseWeapons, warMachineWeapon, weaponTypePrefix } from '@/packages/units';
import { DEFAULT_GRID_RADIUS, HEX_SIZE, TOKEN_HEIGHT, TOKEN_WIDTH, tokenDrawOrder, getAttachedHeroPos, elevationOffset, canFly, isAirborne, MapBackgroundConfig, PlacedShip, costShade, hexMpLabelAt, HEX_DIRS } from '@/packages/world';
import { shipImageHeightPx, shipImageOffsetPx } from '@/components/ShipRenderer/shipImageScale';
import { shipFacingRadians } from '@/packages/ships';
import { parseClimbTo, hexDirection, flyMax } from '@/packages/movement';
import { FOG_RGB } from '@/packages/world';
import { Walls, EdgeRef, wallHp, edgeRef } from '@/packages/movement';
import { MapStructures, isHexStructureKey, structureSurfaceAt, climbStepsFromFeet, structureElevation } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';
import { strokeFillText, fillHexPath, strokeHexPath, traceHexPath, MP_COST_GREY, edgeStructureVisuals, mapTextStyles, MONO, drawHexStructure, drawEffectMark, climbLabelText, drawClimbLabel, hexClimbLabels, CLIMB_LABEL_OFFSET } from '@/components/shared/mapFeatureDraw';
import { AiOverlayData } from './aiTypes';
import { OVERLAY } from './overlayColors';
import { screenshotWorldBounds } from './screenshotBounds';

/** Compact deployed war-machine card drawn inside a unit token. */
function drawDeployedWarMachineCard(
  ctx: CanvasRenderingContext2D,
  unit: Unit,
  x: number,
  y: number,
  width: number,
  height: number,
  zoom: number,
  allianceColor: string,
): void {
  const weapons = parseWeapons(unit.weaponString || '');
  // A deployed war machine always fires its war-machine weapon, never the
  // unit's selected sidearm.
  const weapon = warMachineWeapon(weapons) ?? weapons[0];
  const state = unit.warMachineState;
  const stepsUsed = Math.max(0, Math.min(5, Math.floor(state?.stepsUsed ?? 0)));
  const steps = 5 - stepsUsed;
  const reloadSteps = Math.max(0, Math.floor(weapon?.reloadSteps ?? 1));
  const reload = reloadSteps === 0 || state?.armed
    ? 'armed'
    : `${Math.max(0, Math.floor(state?.reloadProgress ?? 0))}/${reloadSteps}`;
  const facing = ((Math.floor(unit.facing) || 0) % 6) * Math.PI / 3;
  const team = unit.team || 'black';
  const teamColor = TEAM_COLORS[team as Team] || '#333333';
  const shape = TEAM_SHAPES[team as Team] || 'square';
  // Contrasting ink for text/shape on the team colour.
  const ink = getDotColor(team);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(facing);
  const w = width;
  const h = height;
  ctx.fillStyle = teamColor + 'BF';
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  // Alliance ring, same order as a normal unit token.
  ctx.strokeStyle = allianceColor;
  ctx.lineWidth = 4;
  ctx.stroke();
  // Team symbol watermark, counter-rotated so it stays upright with the card.
  const overlaySize = Math.min(w, h) * 0.7;
  ctx.save();
  ctx.rotate(-facing);
  drawTeamShape(
    ctx,
    -overlaySize * 0.3,
    -h / 6,
    overlaySize,
    shape,
    '#999999',
    getTeamShapeAlpha(team),
  );
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const font = Math.max(1, 9 * zoom);
  ctx.font = `bold ${font}px monospace`;
  ctx.fillText((weapon ? `${weaponTypePrefix(weapon)}${weapon.name}` : 'War machine').slice(0, 18), 0, -h * 0.3);
  ctx.fillStyle = ink;
  ctx.font = `${font}px monospace`;
  ctx.fillText(`reload ${reload}`, 0, -h * 0.08);
  ctx.fillText(`crew ${Math.max(0, unit.currentTroopCount)}`, 0, h * 0.08);
  ctx.fillText(`steps ${steps}/5`, 0, h * 0.24);
  // Fire button (bottom centre).
  ctx.fillStyle = steps > 0 ? 'rgba(120, 53, 15, 0.95)' : 'rgba(55, 65, 81, 0.9)';
  ctx.strokeStyle = steps > 0 ? '#fbbf24' : '#9ca3af';
  ctx.beginPath();
  ctx.rect(-w * 0.22, h * 0.34, w * 0.44, h * 0.16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff7ed';
  ctx.font = `bold ${Math.max(1, 8 * zoom)}px monospace`;
  ctx.fillText('Fire', 0, h * 0.42);
  ctx.restore();
}

interface CanvasDrawDeps {
  canvasRef: RefObject<HTMLCanvasElement>;
  units: Unit[];
  displayUnits: Unit[];
  displayAlliances: Record<string, AllianceGroup>;
  displayTurnNumber: number;
  isGM: boolean;
  fogReveal: Set<string> | null;
  fogDim: Map<string, number> | null;
  fogUnseenAlpha: number | null;
  formationsMap: Record<string, Formation>;
  sizeCategories: SizeCategory[];
  activeHeroId: string | null;
  reactionOffers: Map<string, string>;
  reactionMode: { archer: Unit; moverId: string } | null;
  bowBlinkOn: boolean;
  canReactToUnit: (unit: Unit) => boolean;
  alliances: Record<string, AllianceGroup>;
  backgroundConfig: MapBackgroundConfig | null;
  walls?: Walls;
  /** Placed structures + templates (hex structure rendering; battlement aura). */
  structures?: MapStructures;
  templates?: Record<string, StructureTemplate>;
  /** Scenario-placed ship images (map_data.ships). */
  ships?: PlacedShip[];
  /** Wall edge highlighted while dragging a unit over it (drag-to-attack). */
  hoveredWallEdge?: EdgeRef | null;
  /** Hex structure highlighted while Shift-dragging a unit over it (drag-to-attack). */
  hoveredStructureHex?: Hex | null;
  /** Active targeting filter (held Shift/1 -> structure, Space/2 -> ground, 3 -> air;
   *  first pressed wins). Hides the non-targetable unit tokens; air also cancels
   *  the aerial offset so those tokens draw at the hex centre. The dragged unit
   *  (`keepVisibleUnitIdRef`) always stays visible. `null` = normal. */
  targetFilter?: TargetFilter;
  /** Ref to the currently dragged unit id (kept visible in every mode). A ref,
   *  not a value, because `useCanvasDraw` is called before `useHexGrid` owns it. */
  keepVisibleUnitIdRef?: RefObject<string | null>;
  groundZones?: GroundEffect[];
  /** Effective zones (painted + hex-structure modifiers) for the MP-cost label. */
  mpZones?: GroundEffect[];
  scenarioId: string;
  updateScreenshot: (scenarioId: string, file: File) => Promise<void>;
  /** Per-hex fallen-troop piles (decorative corpses), from the log. */
  corpseCounts?: FallenMap;
  /** AI assist overlay (checkmarks + preview routes). Optional. */
  aiOverlay?: AiOverlayData | null;
  /** Unit currently hovered on the map - highlights its AI route. */
  aiHoveredUnitId?: string | null;
  /** Hovered hostile that is not attackable (draws a red X on the hex). */
  invalidTargetHex?: Hex | null;
  /** Leftover-MP text on the boundary of the drag preview (hex key -> number). */
  overlayLabels?: Record<string, string>;
}

/** Ship back readout: whole-turn remaining/speed, then hexes since facing. */
function drawShipBackReadout(
  ctx: CanvasRenderingContext2D,
  ship: PlacedShip,
  cx: number,
  cy: number,
  height: number,
  _offset: number,
): void {
  if (!ship.declarationStep && (ship.movementRemaining == null || ship.speedThisTurn == null)) return;
  const fontSize = Math.max(12, height * 0.11);
  const x = cx;
  const y = cy;
  const turns = Math.max(0, Math.floor(ship.turnsSinceFacing ?? 0));
  const canTurn = ship.turnDistance != null
    && (ship.turnDistance <= 0 || turns >= ship.turnDistance);
  const speedBonus = Math.trunc(ship.speedBonus ?? 0);
  const mcLabel = ship.turnDistance == null
    ? '-'
    : Number.isFinite(ship.turnDistance) ? String(Math.max(0, Math.floor(ship.turnDistance))) : '-';
  const lineGap = fontSize * 1.25;
  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, fontSize * 0.22);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  const line = (text: string, lineY: number, color: string) => {
    ctx.strokeText(text, x, lineY);
    ctx.fillStyle = color;
    ctx.fillText(text, x, lineY);
  };
  // Step 0 declaration hides both the unspent movement (which is built from the
  // secret new speed) and, when there is no previous speed, the denominator.
  const remainingLabel = ship.declarationStep || ship.movementRemaining == null
    ? '-'
    : String(Math.max(0, Math.floor(ship.movementRemaining)));
  const speedLabel = ship.speedThisTurn == null
    ? '-'
    : String(Math.max(0, Math.floor(ship.speedThisTurn)));
  line(
    `${remainingLabel}/${speedLabel}`,
    y - lineGap / 2,
    speedBonus !== 0 ? '#22c55e' : '#ffffff',
  );
  line(`${turns}/${mcLabel}`, y + lineGap / 2, canTurn ? '#22c55e' : '#ffffff');
  if (ship.locked) {
    // Gold anchor: locked by/with another ship.
    const ax = x - Math.max(18, fontSize * 1.7);
    const ay = y - lineGap * 0.6;
    const r = Math.max(4, fontSize * 0.35);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(1.5, fontSize * 0.16);
    ctx.beginPath();
    ctx.arc(ax, ay - r * 0.7, r * 0.45, 0, Math.PI * 2);
    ctx.moveTo(ax, ay - r * 0.25);
    ctx.lineTo(ax, ay + r * 1.1);
    ctx.moveTo(ax - r * 0.8, ay + r * 0.45);
    ctx.lineTo(ax + r * 0.8, ay + r * 0.45);
    ctx.moveTo(ax - r, ay + r);
    ctx.quadraticCurveTo(ax, ay + r * 1.8, ax + r, ay + r);
    ctx.stroke();
  }
  // Hull HP bar under the two readouts.
  if (ship.shipHp != null && ship.shipHpMax != null && ship.shipHpMax > 0) {
    const ratio = Math.max(0, Math.min(1, ship.shipHp / ship.shipHpMax));
    const barW = Math.max(28, fontSize * 4);
    const barH = Math.max(4, fontSize * 0.24);
    const bx = x - barW / 2;
    const by = y + lineGap * 0.95;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = ratio > 0.6 ? '#22c55e' : ratio > 0.3 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, barW * ratio, barH);
  }
  if ((ship.elevation ?? 0) > 0) {
    ctx.font = `500 ${Math.max(8, fontSize * 0.62)}px system-ui, sans-serif`;
    line(`${Math.round(ship.elevation!)} ft`, y - lineGap * 1.55, '#ffffff');
  }
  ctx.restore();
}

/** Stable 32-bit hash for a hex coordinate (barrel cluster seed). */
function hexSeed(q: number, r: number): number {
  let h = (Math.imul(q, 374761393) + Math.imul(r, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function seededBarrelAngle(seed: number, index: number): number {
  const value = Math.imul(seed ^ Math.imul(index + 1, 2654435761), 2246822519) >>> 0;
  return ((value % 360) * Math.PI) / 180;
}

/** Draw one small floating-cargo barrel. `scale` is the barrel's visual size. */
function drawCargoBarrel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  rotation: number,
): void {
  const bw = scale * 0.62;
  const bh = scale;
  const rim = bw * 0.22;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.fillStyle = '#7c2d12';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = Math.max(1, scale * 0.10);
  const x = -bw / 2;
  const top = -bh / 2;
  ctx.beginPath();
  ctx.moveTo(x, top + rim);
  ctx.quadraticCurveTo(x - bw * 0.12, 0, x, top + bh - rim);
  ctx.quadraticCurveTo(0, top + bh, x + bw, top + bh - rim);
  ctx.quadraticCurveTo(x + bw + bw * 0.12, 0, x + bw, top + rim);
  ctx.quadraticCurveTo(0, top, x, top + rim);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, top + rim, bw / 2, rim * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#92400e';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + bw * 0.02, top + bh * 0.34);
  ctx.quadraticCurveTo(0, top + bh * 0.40, x + bw * 0.98, top + bh * 0.34);
  ctx.moveTo(x + bw * 0.02, top + bh * 0.70);
  ctx.quadraticCurveTo(0, top + bh * 0.76, x + bw * 0.98, top + bh * 0.70);
  ctx.stroke();
  ctx.restore();
}

/** Draw one floating space mine. Armed mines get a red ring/bright core. */
function drawSpaceMine(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  armed: boolean,
): void {
  const r = scale * 0.55;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = armed ? '#fca5a5' : '#9ca3af';
  ctx.fillStyle = armed ? '#7f1d1d' : '#374151';
  ctx.lineWidth = Math.max(1, scale * 0.09);
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
    ctx.lineTo(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = armed ? '#fbbf24' : '#6b7280';
  ctx.fill();
  ctx.restore();
}

export function useCanvasDraw(deps: CanvasDrawDeps) {
  const {
    canvasRef,
    units,
    displayUnits,
    displayAlliances,
    displayTurnNumber,
    isGM,
    fogReveal,
    fogDim,
    fogUnseenAlpha,
    formationsMap,
    sizeCategories,
    activeHeroId,
    reactionOffers,
    reactionMode,
    bowBlinkOn,
    canReactToUnit,
    alliances,
    backgroundConfig,
    walls,
    structures,
    templates,
    ships,
    hoveredWallEdge,
    hoveredStructureHex,
    targetFilter = null,
    keepVisibleUnitIdRef,
    groundZones,
    mpZones,
    scenarioId,
    updateScreenshot,
    corpseCounts,
    aiOverlay,
    aiHoveredUnitId,
    invalidTargetHex,
    overlayLabels,
  } = deps;

  // Effect artwork is loaded asynchronously; bump a tick once the set decodes so
  // the canvas redraws (customDraw itself stays synchronous via getLoadedImage).
  const [imageTick, setImageTick] = useState(0);
  const effectImageUrls = useMemo(() => {
    const urls = new Set<string>();
    for (const z of groundZones ?? []) if (z.imageUrl) urls.add(z.imageUrl);
    for (const u of displayUnits) {
      if (u.isDeleted) continue;
      for (const e of u.effects ?? []) if (e.imageUrl && !e.zoneHex) urls.add(e.imageUrl);
    }
    for (const inst of Object.values(structures ?? {})) {
      const t = templates?.[inst.templateId];
      if (t?.imageUrl) urls.add(t.imageUrl);
    }
    for (const ship of ships ?? []) if (ship.imageUrl) urls.add(ship.imageUrl);
    return Array.from(urls).sort().join('|');
  }, [groundZones, displayUnits, structures, templates, ships]);

  useEffect(() => {
    const urls = effectImageUrls ? effectImageUrls.split('|') : [];
    if (urls.length === 0) return;
    let cancelled = false;
    Promise.all(urls.map(u => loadImage(u).catch(() => null))).then(() => {
      if (!cancelled) setImageTick(t => t + 1);
    });
    return () => { cancelled = true; };
  }, [effectImageUrls]);

  // Per-unit effective morale modifier (incl. formation + current modifier), computed
  // ONCE per units/alliances/formations change - not per redraw. The token loop
  // only looks it up, removing O(n2) rule math from the draw hot path.
  const moraleMods = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of displayUnits) {
      if (u.isDeleted) continue;
      const formation = formationsMap[u.currentFormation] ?? null;
      m.set(u.id, u.currentMoraleModifier + computeEffectiveMoraleModifier(u, displayUnits, displayAlliances, formation));
    }
    return m;
  }, [displayUnits, displayAlliances, formationsMap]);

  const customDraw = useCallback((ctx: CanvasRenderingContext2D, width: number, height: number, currentZoom: number, offsetX: number, offsetY: number) => {
    const tokenWidth = TOKEN_WIDTH * currentZoom;
    const tokenHeight = TOKEN_HEIGHT * currentZoom;
    // The dragged unit (kept visible in every target-filter mode) - read from the
    // ref so the hook order (useCanvasDraw before useHexGrid) doesn't matter.
    const keepVisibleUnitId = keepVisibleUnitIdRef?.current ?? null;
    // Shared board-label styles (screen px) - the single source also used by the
    // Map Editor + Structure Editor (see mapFeatureDraw.mapTextStyles).
    const ts = mapTextStyles(currentZoom);

    // One pass over the units: hostId -> attached hero (avoids a find per token).
    const attachedByHost = new Map<string, Unit>();
    for (const u of displayUnits) {
      if (u.attachedToUnitId && !u.isDeleted) attachedByHost.set(u.attachedToUnitId, u);
    }

    // Corpses (HP <= 0) draw first so live tokens stacked on their hex render on top.
    const drawOrder = [...displayUnits].sort(tokenDrawOrder);

    // Ground effects + painted terrain tints (drawn beneath tokens; fog drawn last
    // covers the unseen). Visible only where the viewer can see when fog is on.
    const hexCenter = (hex: Hex) => {
      const pos = hexToPixel(hex, HEX_SIZE);
      return { cx: pos.x * currentZoom + offsetX, cy: pos.y * currentZoom + offsetY };
    };
    const isFogHidden = (key: string) => !!fogReveal && !fogReveal.has(key);

    // Effect artwork on hexes. "below" draws under corpses/tokens (here);
    // "above" draws after the token loop. A hex whose unit is hovered skips its
    // "above" artwork so the token stays inspectable.
    const drawEffectImage = (hex: Hex, url: string, scale: number, elevation: number, structTop: number) => {
      const img = getLoadedImage(url);
      if (!img) return;
      const { cx, cy } = hexCenter(hex);
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const h = tokenHeight * ((scale || 100) / 100);
      const w = h * ratio;
      // Elevated effects offset like tokens: level 1 (half) when the effect sits at
      // the structure top, level 2 (full) + a ground shadow when above it.
      const level = elevation <= 0 ? 0 : (isAirborne(elevation, structTop) ? 2 : 1);
      const dist = HEX_SIZE * currentZoom * 0.5 * level * Math.SQRT1_2;
      const dx = dist, dy = -dist;
      if (level === 2) {
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(cx, cy, w * 0.32, w * 0.13, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.drawImage(img, cx - w / 2 + dx, cy - h / 2 + dy, w, h);
      ctx.restore();
    };
    const belowImages: { hex: Hex; url: string; z: number; scale: number; elevation: number; structTop: number }[] = [];
    const aboveImages: { hex: Hex; url: string; z: number; scale: number; elevation: number; structTop: number }[] = [];
    const pushEffectImage = (hex: Hex, url: string, layer: 'above' | 'below', z: number, scale: number, elevation = 0) => {
      if (!url || isFogHidden(`${hex.q},${hex.r}`)) return;
      const structTop = structureSurfaceAt(hex, structures, templates);
      (layer === 'above' ? aboveImages : belowImages).push({ hex, url, z, scale, elevation, structTop });
    };
    for (const z of groundZones ?? []) {
      if (z.imageUrl) pushEffectImage({ q: z.q, r: z.r, s: -z.q - z.r }, z.imageUrl, z.layer ?? 'below', z.zIndex ?? 0, z.imageScale ?? 100, z.elevation ?? 0);
    }
    for (const u of displayUnits) {
      if (u.isDeleted || u.attachedToUnitId || u.attachedToShipId) continue;
      for (const e of u.effects ?? []) {
        if (e.imageUrl && !e.zoneHex) pushEffectImage(u.hex, e.imageUrl, e.layer ?? 'below', 0, e.imageScale ?? 100);
      }
    }
    const drawShip = (ship: PlacedShip) => {
      if (!ship.imageUrl || isFogHidden(`${ship.hex.q},${ship.hex.r}`)) return;
      const img = getLoadedImage(ship.imageUrl);
      if (!img) return;
      const hidden = !!ship.hidden;
      if (hidden) {
        if (!isGM) return;
        ctx.save();
        ctx.globalAlpha = 0.3;
      }
      const { cx, cy } = hexCenter(ship.hex);
      const shipElevated = !!ship.airborne;
      const showOffset = shipElevated && ship.elevationOffset !== false;
      const shipOffset = showOffset
        ? elevationOffset(ship.elevation, HEX_SIZE, true)
        : { dx: 0, dy: 0 };
      const shipCx = cx + shipOffset.dx * currentZoom;
      const shipCy = cy + shipOffset.dy * currentZoom;
      const height = shipImageHeightPx(ship.keelLength, HEX_SIZE) * currentZoom;
      const width = height * (img.naturalWidth / Math.max(1, img.naturalHeight));
      const offset = shipImageOffsetPx(ship.imageOffsetY, HEX_SIZE) * currentZoom;
      const helmsmanColor = ship.alliance ? ALLIANCE_COLORS[ship.alliance] : null;
      const crewColor = ship.crewAlliance ? ALLIANCE_COLORS[ship.crewAlliance] : null;
      if (showOffset) {
        // Ground shadow at the hex centre, aligned with the ship's keel: the
        // ellipse turns with facing and is long along the ship length.
        ctx.save();
        ctx.globalAlpha = hidden ? 0.3 : 0.35;
        ctx.fillStyle = '#000';
        ctx.translate(cx, cy);
        ctx.rotate(shipFacingRadians(ship.facing));
        ctx.beginPath();
        ctx.ellipse(0, 0, width * 0.3, height * 0.3, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(shipCx, shipCy);
      ctx.rotate(shipFacingRadians(ship.facing));
      // A destroyed ship is greyed like a dead hero; its position/elevation stay put.
      if (ship.destroyed) ctx.filter = 'grayscale(100%)';
      // Two glow passes trace the image alpha silhouette: the outer (larger)
      // ring is the helmsman's alliance, the inner (smaller) ring the crew's.
      // Contrasting rings signal split control (foreign crew / hijacked helm).
      if (helmsmanColor) {
        ctx.shadowColor = helmsmanColor;
        ctx.shadowBlur = 30 * currentZoom;
        ctx.drawImage(img, -width / 2, -height / 2 - offset, width, height);
      }
      if (crewColor) {
        ctx.shadowColor = crewColor;
        ctx.shadowBlur = 18 * currentZoom;
        ctx.drawImage(img, -width / 2, -height / 2 - offset, width, height);
      }
      ctx.shadowBlur = 0;
      ctx.drawImage(img, -width / 2, -height / 2 - offset, width, height);
      ctx.restore();
      if (!ship.destroyed) drawShipBackReadout(ctx, ship, shipCx, shipCy, height, offset);
      if (hidden) ctx.restore();
        };
    for (const ship of ships ?? []) if (!ship.airborne) drawShip(ship);

    const hoveredHexKey = (() => {
      const hu = displayUnits.find(u => u.id === aiHoveredUnitId);
      return hu ? `${hu.hex.q},${hu.hex.r}` : null;
    })();
    if (groundZones && groundZones.length > 0) {
      for (const z of [...groundZones].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))) {
        if (z.kind === 'cargo_debris') continue;
        const key = `${z.q},${z.r}`;
        if (isFogHidden(key)) continue;
        const c = z.color || '#ff7043';
        const { cx, cy } = hexCenter({ q: z.q, r: z.r, s: -z.q - z.r });
        // Shared tint + centre-dot (also used by the Map Editor).
        drawEffectMark(ctx, { cx, cy, unit: 1, zoom: currentZoom, color: c, transparentBackground: z.transparentBackground });
      }
      // Floating cargo: up to three barrels in a deterministic hex-seeded cluster.
      const barrelHexes = new Map<string, { q: number; r: number; count: number }>();
      for (const z of groundZones) {
        if (z.kind !== 'cargo_debris' || z.mine) continue;
        const key = `${z.q},${z.r}`;
        if (isFogHidden(key)) continue;
        const current = barrelHexes.get(key);
        const added = Math.max(1, Number(z.barrelCount ?? 1));
        if (current) current.count += added;
        else barrelHexes.set(key, { q: z.q, r: z.r, count: added });
      }
      for (const barrel of Array.from(barrelHexes.values())) {
        const { cx, cy } = hexCenter({ q: barrel.q, r: barrel.r, s: -barrel.q - barrel.r });
        const count = Math.min(3, Math.max(1, barrel.count));
        const size = Math.max(6, 11 * currentZoom);
        const spread = size * 1.25;
        const positions: [number, number][] = count === 1
          ? [[0, 0]]
          : count === 2
            ? [[-spread * 0.5, 0], [spread * 0.5, 0]]
            : [[-spread * 0.55, spread * 0.35], [spread * 0.55, spread * 0.35], [0, -spread * 0.55]];
        const seed = hexSeed(barrel.q, barrel.r);
        const baseAngle = seededBarrelAngle(seed, 0);
        for (let i = 0; i < count; i += 1) {
          const [dx, dy] = positions[i];
          drawCargoBarrel(
            ctx,
            cx + dx,
            cy + dy,
            size,
            baseAngle + (i * Math.PI * 2) / 3,
          );
        }
      }
      // Separate space mines: one icon per mine object, spread around the hex.
      const mineZones = groundZones.filter(z => z.kind === 'cargo_debris' && z.mine && !isFogHidden(`${z.q},${z.r}`));
      mineZones.forEach((mine) => {
        const { cx, cy } = hexCenter({ q: mine.q, r: mine.r, s: -mine.q - mine.r });
        const sameHex = mineZones.filter(other => other.q === mine.q && other.r === mine.r);
        const slot = sameHex.findIndex(other => other.key === mine.key);
        const angle = (slot / Math.max(1, sameHex.length)) * Math.PI * 2;
        const offset = sameHex.length > 1 ? Math.max(5, 10 * currentZoom) : 0;
        drawSpaceMine(
          ctx,
          cx + Math.cos(angle) * offset,
          cy + Math.sin(angle) * offset,
          Math.max(6, 12 * currentZoom),
          !!mine.armed,
        );
      });
    }
    // MP-cost numbers (foot/mounted) from hex structures + mp_cost zones - the
    // "higher of the two" board label. Drawn beneath the hex structures and tokens.
    const mpHexKeys = new Set<string>();
    if (structures) for (const key of Object.keys(structures)) if (isHexStructureKey(key)) mpHexKeys.add(key);
    if (mpZones) for (const z of mpZones) if (z.kind === 'mp_cost') mpHexKeys.add(`${z.q},${z.r}`);
    if (mpHexKeys.size > 0) {
      ctx.save();
      // Capped at 1/3 of the hex's rendered height so the number never dwarfs a
      // zoomed-out hex (pointy-top height = 2 x circumradius).
      const mpFont = MONO(ts.mp.fontPx);
      for (const key of Array.from(mpHexKeys)) {
        if (isFogHidden(key)) continue;
        const [q, r] = key.split(',').map(Number);
        if (Number.isNaN(q) || Number.isNaN(r)) continue;
        const label = hexMpLabelAt({ q, r }, structures, templates, mpZones);
        if (!label) continue;
        const shade = label.blocked ? 'rgba(220, 38, 38, 0.4)' : costShade(label.cost);
        const { cx, cy } = hexCenter({ q, r, s: -q - r });
        if (shade) fillHexPath(ctx, cx, cy, HEX_SIZE * currentZoom, shade);
        strokeFillText(ctx, cx, cy, label.text, mpFont, ts.mp.linePx, MP_COST_GREY, 'rgba(0,0,0,0)');
      }
      ctx.restore();
    }

    // Leftover-MP numbers on the drag-preview boundary: how much MP the mover
    // still has where the preview stops short (a wall / ZoC / elevation / map edge
    // - or a next step it can't afford), not a running-out-of-MP stop. White with
    // a dark outline to distinguish it from the grey terrain-cost numbers above.
    if (overlayLabels && Object.keys(overlayLabels).length > 0) {
      ctx.save();
      const labelFont = MONO(ts.mp.fontPx);
      for (const [key, text] of Object.entries(overlayLabels)) {
        if (isFogHidden(key)) continue;
        const [q, r] = key.split(',').map(Number);
        if (Number.isNaN(q) || Number.isNaN(r)) continue;
        const { cx, cy } = hexCenter({ q, r, s: -q - r });
        strokeFillText(ctx, cx, cy, text, labelFont, ts.mp.linePx, '#ffffff', 'rgba(0,0,0,0.85)');
      }
      ctx.restore();
    }

    // Hex structures (gates/towers): tint + artwork + HP/door badge, drawn under
    // the edge walls and tokens. Delegated to the shared renderer used by the Map
    // Editor too (mapFeatureDraw.drawHexStructure), so the two never drift.
    if (structures && Object.keys(structures).length > 0) {
      ctx.save();
      for (const key of Object.keys(structures)) {
        if (!isHexStructureKey(key)) continue;
        const [q, r] = key.split(',').map(Number);
        if (!Number.isFinite(q) || !Number.isFinite(r)) continue;
        if (isFogHidden(`${q},${r}`)) continue;
        const inst = structures[key];
        const t = templates?.[inst.templateId];
        const { cx, cy } = hexCenter({ q, r, s: -q - r });
        drawHexStructure(ctx, { cx, cy, hexRadius: HEX_SIZE * currentZoom, unit: 1, zoom: currentZoom, template: t, instance: inst, getImage: getLoadedImage, drawElevation: false });
      }
      ctx.restore();
    }

    // Shift-dragging a unit over a hex structure: valid structure attack target.
    // Green = beneficial/valid target (theme).
    if (hoveredStructureHex) {
      const { cx, cy } = hexCenter({ q: hoveredStructureHex.q, r: hoveredStructureHex.r, s: -hoveredStructureHex.q - hoveredStructureHex.r });
      fillHexPath(ctx, cx, cy, HEX_SIZE * currentZoom, OVERLAY.rangeOptimal);
      strokeHexPath(ctx, cx, cy, HEX_SIZE * currentZoom, OVERLAY.targetOptimal, Math.max(2, 4 * currentZoom));
    }

    // Edge walls/barriers: a thick segment along the shared edge, styled by
    // property (blocked = near-black, moveCost = tan, AC-only = steel). Drawn
    // over the terrain shade, under tokens.
    if (walls && Object.keys(walls).length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      const cornerScreen = (q: number, r: number, i: number) => {
        const { cx, cy } = hexCenter({ q, r, s: -q - r });
        const angle = (Math.PI / 180) * (60 * ((i % 6 + 6) % 6) - 30);
        return { x: cx + HEX_SIZE * currentZoom * Math.cos(angle), y: cy + HEX_SIZE * currentZoom * Math.sin(angle) };
      };
      for (const key of Object.keys(walls)) {
        const [q, r, d] = key.split(',').map(Number);
        if (!Number.isFinite(q) || !Number.isFinite(r) || !Number.isFinite(d)) continue;
        if (isFogHidden(`${q},${r}`)) continue;
        const w = walls[key];
        const destructible = (w.maxHp ?? 0) > 0;
        const damaged = destructible && wallHp(w) < (w.maxHp ?? 0);
        const inst = structures?.[key];
        const t = inst ? templates?.[inst.templateId] : undefined;
        const a = cornerScreen(q, r, d);
        const b = cornerScreen(q, r, d + 1);
        if (inst && t) {
          const ref = edgeRef(q, r, d);
          const ca = hexCenter({ q: ref.aq, r: ref.ar, s: -ref.aq - ref.ar });
          const cb = hexCenter({ q: ref.bq, r: ref.br, s: -ref.bq - ref.br });
          // Shared with the Map Editor (mapFeatureDraw.edgeStructureVisuals) so the
          // two canvases render walls/stairs identically.
          const visuals = edgeStructureVisuals({
            a, b,
            hexA: { x: ca.cx, y: ca.cy },
            hexB: { x: cb.cx, y: cb.cy },
            surfaceA: structureSurfaceAt({ q: ref.aq, r: ref.ar }, structures, templates),
            surfaceB: structureSurfaceAt({ q: ref.bq, r: ref.br }, structures, templates),
            template: t,
            instance: inst,
          });
          if (visuals.ladder) {
            ctx.save();
            ctx.strokeStyle = '#c49a58';
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1, 1.5 * currentZoom);
            ctx.stroke(new Path2D(visuals.ladder.rungs));
            ctx.lineWidth = Math.max(0.75, 1 * currentZoom);
            ctx.stroke(new Path2D(visuals.ladder.rails));
            ctx.restore();
          }
          if (visuals.baseLine) {
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
            ctx.lineWidth = 6 * currentZoom;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
          if (visuals.decorationPath) {
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
            ctx.lineWidth = 2 * currentZoom;
            ctx.stroke(new Path2D(visuals.decorationPath));
          }
        } else {
          // Legacy authored wall with no structure instance: a plain thick segment.
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
          ctx.lineWidth = 6 * currentZoom;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        // Damaged barriers show their remaining HP at the segment midpoint.
        if (damaged) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const label = `${wallHp(w)}/${w.maxHp}`;
          ctx.font = MONO(ts.hp.fontPx);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = ts.hp.linePx;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.strokeText(label, mx, my);
          ctx.fillStyle = '#ffd9c9';
          ctx.fillText(label, mx, my);
        }
        // Climb-cost labels next to the edge (total MP to cross), one per face.
        if (inst && t) {
          const ref2 = edgeRef(q, r, d);
          const outside = (inst.outside ?? 'a') === 'a';
          const steps = climbStepsFromFeet(structureElevation(t, inst));
          for (const faceKey of ['a', 'b'] as const) {
            const isOutside = (faceKey === 'a') === outside;
            const foot = steps * (isOutside ? t.mpClimbUp : t.mpClimbDown);
            const mounted = steps * (isOutside ? t.mpMountedUp : t.mpMountedDown);
            const text = climbLabelText(foot, mounted);
            if (!text) continue;
            const hc = hexCenter({ q: faceKey === 'a' ? ref2.aq : ref2.bq, r: faceKey === 'a' ? ref2.ar : ref2.br, s: 0 });
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            const lx = mx + (hc.cx - mx) * CLIMB_LABEL_OFFSET;
            const ly = my + (hc.cy - my) * CLIMB_LABEL_OFFSET;
            drawClimbLabel(ctx, { text, x: lx, y: ly, unit: 1, zoom: currentZoom });
          }
        }
        // Drag-to-attack hint: valid edge-structure target (green = valid target).
        if (hoveredWallEdge && hoveredWallEdge.key === key) {
          ctx.strokeStyle = OVERLAY.targetOptimal;
          ctx.lineWidth = 11 * currentZoom;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    for (const im of belowImages) drawEffectImage(im.hex, im.url, im.scale, im.elevation, im.structTop);
    // Hex-structure climb labels: a per-edge total on each of the 6 edges whose
    // neighbour top is LOWER (an edge structure overrides its own edge).
    if (structures) {
      for (const key of Object.keys(structures)) {
        if (!isHexStructureKey(key) || isFogHidden(key)) continue;
        const [q, r] = key.split(',').map(Number);
        if (!Number.isFinite(q) || !Number.isFinite(r)) continue;
        const labels = hexClimbLabels({ q, r }, structures, templates);
        if (labels.length === 0) continue;
        const c = hexCenter({ q, r, s: -q - r });
        for (const lbl of labels) {
          const text = climbLabelText(lbl.foot, lbl.mounted);
          if (!text) continue;
          const d = HEX_DIRS[lbl.dir];
          const nc = hexCenter({ q: q + d.q, r: r + d.r, s: -(q + d.q) - (r + d.r) });
          const mx = (c.cx + nc.cx) / 2;
          const my = (c.cy + nc.cy) / 2;
          const x = mx + (c.cx - mx) * CLIMB_LABEL_OFFSET;
          const y = my + (c.cy - my) * CLIMB_LABEL_OFFSET;
          drawClimbLabel(ctx, { text, x, y, unit: 1, zoom: currentZoom });
        }
      }
    }

    // Structure + effect elevation badges (DISPLAY only): the feet value just
    // under the hex's north vertex. The effect badge sits slightly lower and is
    // hidden when its elevation equals the structure's. 0 = no height = no badge.
    {
      const structureTop = new Map<string, number>();
      if (structures) {
        for (const key of Object.keys(structures)) {
          if (!isHexStructureKey(key)) continue; // edge walls don't define a hex surface
          const [q, r] = key.split(',').map(Number);
          if (!Number.isFinite(q) || !Number.isFinite(r)) continue;
          const inst = structures[key];
          const t = templates?.[inst.templateId];
          const top = Math.max(0, Math.round(inst.elevation ?? t?.elevation ?? 0));
          if (top > 0) structureTop.set(`${q},${r}`, top);
        }
      }
      const effectTop = new Map<string, number>();
      for (const z of groundZones ?? []) {
        const e = Math.max(0, Math.round(z.elevation ?? 0));
        if (e <= 0) continue;
        const key = `${z.q},${z.r}`;
        const cur = effectTop.get(key);
        if (cur === undefined || e > cur) effectTop.set(key, e);
      }
      const badgeKeys = Array.from(structureTop.keys()).concat(Array.from(effectTop.keys()));
      if (badgeKeys.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const sFont = MONO(ts.elevation.fontPx);
        const eFont = MONO(ts.effectElev.fontPx);
        for (const key of badgeKeys) {
          if (isFogHidden(key)) continue;
          const [q, r] = key.split(',').map(Number);
          if (Number.isNaN(q) || Number.isNaN(r)) continue;
          const top = structureTop.get(key) ?? 0;
          const eff = effectTop.get(key) ?? 0;
          const { cx, cy } = hexCenter({ q, r, s: -q - r });
          const baseY = cy - HEX_SIZE * currentZoom * 0.72;
          if (top > 0) {
            ctx.font = sFont;
            ctx.lineWidth = ts.elevation.linePx;
            ctx.strokeStyle = 'rgba(0,0,0,0.85)';
            ctx.strokeText(`${top} ft`, cx, baseY);
            ctx.fillStyle = '#ffe0b2';
            ctx.fillText(`${top} ft`, cx, baseY);
          }
          if (eff > 0 && eff !== top) {
            const y = baseY + HEX_SIZE * currentZoom * 0.17;
            ctx.font = eFont;
            ctx.lineWidth = ts.effectElev.linePx;
            ctx.strokeStyle = 'rgba(0,0,0,0.85)';
            ctx.strokeText(`${eff} ft`, cx, y);
            ctx.fillStyle = '#b2e0ff';
            ctx.fillText(`${eff} ft`, cx, y);
          }
        }
        ctx.restore();
      }
    }

    // Decorative fallen-troop piles: dots per hex with deaths (positions seeded
    // by q+r so the scatter is stable as piles grow). Each dot mirrors its dead
    // unit: team colour, mounted = pointed rod vs foot = circle, radius from size.
    // Drawn UNDER live tokens; corpses never occupy hexes or interact with rules.
    if (corpseCounts) {
      ctx.save();
      for (const [key, groups] of Object.entries(corpseCounts)) {
        if (!groups || groups.length === 0) continue;
        if (isFogHidden(key)) continue; // corpses never reveal through fog
        const [q, r] = key.split(',').map(Number);
        if (Number.isNaN(q) || Number.isNaN(r)) continue;
        const dots = corpseDots(q, r, groups);
        if (dots.length === 0) continue;
        const c = hexCenter({ q, r, s: -q - r });
        for (const dot of dots) {
          const cr = Math.max(1.2, HEX_SIZE * currentZoom * 0.03 * (dot.visualScale / 100) * (dot.sizeCategory / 100));
          const x = c.cx + dot.dx * HEX_SIZE * currentZoom;
          const y = c.cy + dot.dy * HEX_SIZE * currentZoom;
          const color = TEAM_COLORS[dot.team as Team] || '#9e9e9e';
          const shape = corpseDotShape(dot);
          // Match the live marker proportions (acute triangle / winged spindle).
          const baseWidth = cr * 1.3;
          const triHeight = cr * ((5 / 3) * 1.3);
          ctx.save();
          ctx.translate(x, y);
          // Mounted and flying corpses keep the live shape but face a random,
          // stable direction (same idea as a routed unit's scattered dots).
          if (shape !== 'circle') ctx.rotate(dot.direction);
          if (shape === 'winged') {
            traceWingedSpindlePath(ctx, 0, 0, baseWidth, triHeight);
          } else if (shape === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(0, -triHeight / 2);
            ctx.lineTo(-baseWidth / 2, triHeight / 2);
            ctx.lineTo(baseWidth / 2, triHeight / 2);
            ctx.closePath();
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, cr, 0, 2 * Math.PI);
          }
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = color;
          ctx.fill();
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = 'rgba(0,0,0,0.5)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // The movement pool the `actions:MP` badge shows: ground MP normally, or the
    // fly pool (FP) while a flyer is airborne (dynamic ground = elevation > surface).
    const movePoolFor = (u: Unit): { value: number; max: number } => {
      const surface = structureSurfaceAt(u.hex, structures, templates);
      if (isAirborne(u.elevation, surface) && canFly(u)) {
        return { value: u.flySpeedAvailable ?? 0, max: flyMax(u) };
      }
      return {
        value: u.movementPointsAvailable ?? 0,
        max: computeEffectiveMovement(u, getFormationMultiplier(formationsMap, u.currentFormation, 'movement_multiplier')),
      };
    };

    for (const unit of drawOrder) {
      if (unit.isDeleted || unit.attachedToUnitId || unit.attachedToShipId || isDeadCorpse(unit)) continue;
      // Target-filter modes hide the non-targetable unit tokens; the dragged unit
      // (or the host whose attached hero is being dragged) always stays visible.
      const keepVisible = unit.id === keepVisibleUnitId || attachedByHost.get(unit.id)?.id === keepVisibleUnitId;
      if (!keepVisible && !unitMatchesFilter(unit, targetFilter)) continue;
      if (unit.hidden) {
        if (!isGM) continue;
        ctx.save();
        ctx.globalAlpha = 0.3;
      }
      const formationMoraleMod = formationsMap[unit.currentFormation] ?? null;
      const pos = hexToPixel(unit.hex, HEX_SIZE);
      const cx = pos.x * currentZoom + offsetX;
      const cy = pos.y * currentZoom + offsetY;
      // A climber offsets TOWARD its target hex (stage-1 magnitude); a normal
      // elevated unit uses the NE default (flyer = full, ground = half). In AIR
      // mode the aerial offset is cancelled so those tokens draw at the hex centre.
      const climbTarget = parseClimbTo(unit.climbTo);
      const elev = targetFilter === 'air'
        ? { dx: 0, dy: 0 }
        : elevationOffset(
            unit.elevation, HEX_SIZE,
            canFly(unit) && !climbTarget,
            climbTarget ? hexDirection(unit.hex, climbTarget, HEX_SIZE) : undefined,
          );
      const tokenCx = cx + elev.dx * currentZoom;
      const tokenCy = cy + elev.dy * currentZoom;
      const unitMoraleMod = moraleMods.get(unit.id) ?? (unit.currentMoraleModifier + computeEffectiveMoraleModifier(unit, displayUnits, displayAlliances, formationMoraleMod));
      // Shadow dot on the ground hex under an elevated token (skipped in air mode,
      // where the token sits at the hex centre).
      if ((unit.elevation ?? 0) > 0 && targetFilter !== 'air') {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(cx, cy, tokenWidth * 0.3, tokenHeight * 0.12, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
      }
      if (unit.deployedWarMachine) {
        drawDeployedWarMachineCard(
          ctx,
          unit,
          tokenCx,
          tokenCy,
          tokenWidth,
          tokenHeight,
          currentZoom,
          ALLIANCE_COLORS[displayAlliances[unit.team] ?? 'friendly'] ?? '#ffffff',
        );
        if (unit.hidden) ctx.restore();
        continue;
      }
      try {
        drawToken({
          unit: { ...unit, currentMoraleModifier: unitMoraleMod },
          ctx,
          x: tokenCx,
          y: tokenCy,
          width: tokenWidth,
          height: tokenHeight,
          zoom: currentZoom,
          showDetails: true,
          turnNumber: displayTurnNumber,
          teamAlliances: displayAlliances,
          formationsMap,
          sizeCategories,
          movePool: movePoolFor(unit),
        });
      } catch (err) {
        console.error('drawToken error:', err);
      }
      // The elevation badge is drawn inside `drawToken` (top-left, rotated with
      // the token) so every renderer - live canvas, screenshot, preview - agrees.
      if (unit.hidden) ctx.restore();

      // Reaction overlay: the acting archer gets a highlight ring; every unit with
      // an available reaction (owned by the viewer) shows the blinking bow button,
      // centered on the hex at ~50% hex size regardless of token size.
      if (reactionMode && unit.id === reactionMode.archer.id) {
        ctx.save();
        const ringR = Math.min(tokenWidth, tokenHeight) * 0.55;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = Math.max(2, 3 * currentZoom);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.globalAlpha = 0.22;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = ringR * 0.4;
        ctx.stroke();
        ctx.restore();
      } else if (!reactionMode && reactionOffers.has(unit.id) && !unit.archerReactionUsed && canReactToUnit(unit)) {
        drawArcherReactionButton(ctx, cx, cy, HEX_SIZE * currentZoom * 0.5, bowBlinkOn ? 0.4 : 1);
      }
      // The reaction TARGET (the unit that moved) gets a bold amber X on its token.
      if (reactionMode && unit.id === reactionMode.moverId) {
        drawTargetMarker(ctx, tokenCx, tokenCy, HEX_SIZE * currentZoom * 0.5);
      }

      const attachedHero = attachedByHost.get(unit.id);
      if (attachedHero) {
        const heroPos = getAttachedHeroPos(unit.hex, unit.facing, attachedHero.attachedPosition, unit.sizeCategory);
        // The rider rides the host - reuse the loop's (possibly air-cancelled)
        // offset so a rider's token stays with its host in AIR mode.
        const heroCx = heroPos.x * currentZoom + offsetX + elev.dx * currentZoom;
        const heroCy = heroPos.y * currentZoom + offsetY + elev.dy * currentZoom;
        const heroFormationMoraleMod = formationsMap[attachedHero.currentFormation] ?? null;
        const heroMoraleMod = moraleMods.get(attachedHero.id) ?? (attachedHero.currentMoraleModifier + computeEffectiveMoraleModifier(attachedHero, displayUnits, displayAlliances, heroFormationMoraleMod));
        try {
          drawToken({
            unit: { ...attachedHero, currentMoraleModifier: heroMoraleMod },
            ctx,
            x: heroCx,
            y: heroCy,
            width: tokenWidth,
            height: tokenHeight,
            zoom: currentZoom,
            showDetails: true,
            turnNumber: displayTurnNumber,
            teamAlliances: displayAlliances,
            isAttached: true,
            formationsMap,
            sizeCategories,
          });
        } catch (err) {
          console.error('drawToken error (attached hero):', err);
        }
        // Highlight the "active" hero (Switch to Hero) so it's clear it's the
        // grabbable entity - drag it away to separate, or drag onto a target to
        // attack with the hero.
        if (attachedHero.id === activeHeroId) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 210, 63, 0.95)';
          ctx.lineWidth = 3;
          ctx.strokeRect(heroCx - tokenWidth / 2 - 2, heroCy - tokenHeight / 2 - 2, tokenWidth + 4, tokenHeight + 4);
          ctx.restore();
        }
        // An attached hero with an available reaction shows its own bow on its
        // sub-token (attached heroes aren't in the draw order themselves). A back
        // (protected) hero only holds an offer when the mover is in the host's
        // rear cone, so the same marker applies.
        if (
          (attachedHero.attachedPosition === 'front' || attachedHero.attachedPosition === 'back') &&
          !reactionMode &&
          reactionOffers.has(attachedHero.id) &&
          !attachedHero.archerReactionUsed &&
          canReactToUnit(attachedHero)
        ) {
          drawArcherReactionButton(ctx, heroCx, heroCy, HEX_SIZE * currentZoom * 0.5, bowBlinkOn ? 0.4 : 1);
        }
      }
    }

    // "Above unit" effect artwork (hides while the unit on its hex is hovered).
    for (const ship of ships ?? []) if (ship.airborne) drawShip(ship);

    for (const im of aboveImages.sort((a, b) => a.z - b.z)) {
      if (hoveredHexKey && `${im.hex.q},${im.hex.r}` === hoveredHexKey) continue;
      drawEffectImage(im.hex, im.url, im.scale, im.elevation, im.structTop);
    }

    // Active-effect pips: one colored dot per effect under the token (small, cheap).
    // Hidden in STRUCTURE mode for a clean structure/effect read (as the old Shift
    // inspect did).
    if (!isGM && targetFilter !== 'structure') {
      ctx.save();
      for (const unit of displayUnits) {
        const effects = unit.effects ?? [];
        if (unit.isDeleted || unit.attachedToUnitId || unit.attachedToShipId || effects.length === 0) continue;
        const { cx, cy } = hexCenter(unit.hex);
        const baseY = cy + tokenHeight * 0.62;
        const visible = effects.slice(0, 5);
        for (let i = 0; i < visible.length; i++) {
          ctx.fillStyle = visible[i].color || '#cccccc';
          ctx.beginPath();
          ctx.arc(cx - (visible.length - 1) * 4 * currentZoom + i * 8 * currentZoom, baseY, Math.max(1.5, 3 * currentZoom), 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Fog of war: GRADED visibility (soft fog rings), not binary. Revealed hexes
    // that no unit can see stay under an opaque veil for players (hides enemies)
    // or a translucent one for the DM / replay (so they see through the boundary).
    // At the EDGE of a unit's sight the veil is dim instead: the outermost revealed
    // ring gets fogDim (0.6), the next ring in 0.3, and hexes closer than that are
    // crisp (no fill). Where units overlap, computeFog already kept the clearest.
    // Everything OUTSIDE the playable grid disc is always unseen: fill the canvas
    // and cut out the on-grid hexes with an even-odd path, then let the per-hex
    // loop below paint the grid interiors.
    if (fogReveal && fogDim && fogUnseenAlpha !== null) {
      const gridRadius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
      const fogRadius = HEX_SIZE * currentZoom;
      const fogUnseen = `rgba(${FOG_RGB.r},${FOG_RGB.g},${FOG_RGB.b},${fogUnseenAlpha})`;
      const fogHex = (hex: Hex) => {
        const pos = hexToPixel(hex, HEX_SIZE);
        return { cx: pos.x * currentZoom + offsetX, cy: pos.y * currentZoom + offsetY };
      };
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      for (let q = -gridRadius; q <= gridRadius; q++) {
        for (let r = -gridRadius; r <= gridRadius; r++) {
          const s = -q - r;
          if (Math.abs(s) > gridRadius) continue;
          const { cx, cy } = fogHex({ q, r, s });
          traceHexPath(ctx, cx, cy, fogRadius);
        }
      }
      ctx.fillStyle = fogUnseen;
      ctx.fill('evenodd');
      for (let q = -gridRadius; q <= gridRadius; q++) {
        for (let r = -gridRadius; r <= gridRadius; r++) {
          const s = -q - r;
          if (Math.abs(s) > gridRadius) continue;
          const key = `${q},${r}`;
          const alpha = fogReveal.has(key)
            ? (fogDim.get(key) ?? 0)
            : fogUnseenAlpha;
          if (alpha > 0) {
            const { cx, cy } = fogHex({ q, r, s });
            ctx.beginPath();
            traceHexPath(ctx, cx, cy, fogRadius);
            ctx.fillStyle = `rgba(${FOG_RGB.r},${FOG_RGB.g},${FOG_RGB.b},${alpha})`;
            ctx.fill();
          }
        }
      }
    }

    // Hovered hostile that cannot be attacked: a red X over the target hex.
    if (invalidTargetHex) {
      const c = hexCenter(invalidTargetHex);
      const s = Math.max(8, HEX_SIZE * currentZoom * 0.26);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = Math.max(4, 5 * currentZoom);
      ctx.beginPath();
      ctx.moveTo(c.cx - s, c.cy - s);
      ctx.lineTo(c.cx + s, c.cy + s);
      ctx.moveTo(c.cx + s, c.cy - s);
      ctx.lineTo(c.cx - s, c.cy + s);
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = Math.max(2, 2.5 * currentZoom);
      ctx.stroke();
      ctx.restore();
    }

    // AI assist overlay - drawn last so the DM always reads it. Checkmarks on
    // AI-selected units, grey opt-out badges on AI-excluded-but-eligible units,
    // and preview/execute routes (polyline + crossed swords for attacks + a
    // ghost at the final hex). Routes dim unless hovered.
    if (aiOverlay && (aiOverlay.checkedUnitIds.length > 0 || aiOverlay.excludedUnitIds.length > 0 || aiOverlay.routes.length > 0 || (aiOverlay.marks?.length ?? 0) > 0 || (aiOverlay.objectives?.length ?? 0) > 0)) {
      const byId = new Map(displayUnits.map(u => [u.id, u]));
      // Match the token's drawn position: elevation offset (NE) or a climber's
      // toward-target offset; air mode centres tokens.
      const overlayOffset = (u: Unit) => {
        const climbTarget = parseClimbTo(u.climbTo);
        return targetFilter === 'air'
          ? { dx: 0, dy: 0 }
          : elevationOffset(
              u.elevation, HEX_SIZE,
              canFly(u) && !climbTarget,
              climbTarget ? hexDirection(u.hex, climbTarget, HEX_SIZE) : undefined,
            );
      };
      // Checkmarks: fixed on-screen size (does not grow with zoom).
      const badgeR = 9;
      // Independent per-archetype target marks (melee / archer / flying / mounted).
      const markLetter: Record<string, string> = { melee: 'M', ranged: 'A', flying: 'F', mounted: 'C' };
      const byTarget = new Map<string, Record<string, number>>();
      for (const mark of aiOverlay.marks ?? []) {
        const counts = byTarget.get(mark.targetId) ?? {};
        counts[mark.kind] = (counts[mark.kind] ?? 0) + 1;
        byTarget.set(mark.targetId, counts);
      }
      byTarget.forEach((counts, id) => {
        const u = byId.get(id);
        if (!u || u.isDeleted || u.attachedToUnitId || u.attachedToShipId || u.hidden) return;
        const pos = hexToPixel(u.hex, HEX_SIZE);
        const elev = overlayOffset(u);
        const cx = pos.x * currentZoom + offsetX + elev.dx * currentZoom;
        const cy = pos.y * currentZoom + offsetY + elev.dy * currentZoom - tokenHeight * 0.5;
        const text = (['melee', 'ranged', 'flying', 'mounted'] as const)
          .filter(k => counts[k])
          .map(k => `${markLetter[k]}${counts[k]}`)
          .join(' ');
        if (!text) return;
        const fontSize = Math.max(9, Math.min(13, tokenWidth * 0.22));
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, fontSize * 0.18);
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.fillStyle = '#fde68a';
        ctx.strokeText(text, cx, cy);
        ctx.fillText(text, cx, cy);
        ctx.restore();
      });
      for (const obj of aiOverlay.objectives ?? []) {
        const u = byId.get(obj.unitId);
        if (!u || u.isDeleted || u.attachedToUnitId || u.attachedToShipId || u.hidden) continue;
        const pos = hexToPixel(obj.hex, HEX_SIZE);
        const uPos = hexToPixel(u.hex, HEX_SIZE);
        const elev = overlayOffset(u);
        const cx = pos.x * currentZoom + offsetX;
        const cy = pos.y * currentZoom + offsetY;
        const ux = uPos.x * currentZoom + offsetX + elev.dx * currentZoom;
        const uy = uPos.y * currentZoom + offsetY + elev.dy * currentZoom - tokenHeight * 0.5;
        const radius = Math.max(10, tokenWidth * 0.4);
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        if (u.hex.q !== obj.hex.q || u.hex.r !== obj.hex.r) {
          ctx.beginPath();
          ctx.moveTo(ux, uy);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `bold ${Math.max(9, Math.min(13, tokenWidth * 0.22))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.fillStyle = '#fde68a';
        ctx.strokeText('T', cx, cy);
        ctx.fillText('T', cx, cy);
        ctx.restore();
      }
      for (const id of aiOverlay.checkedUnitIds) {
        const u = byId.get(id);
        if (!u || u.isDeleted || u.attachedToUnitId || u.attachedToShipId || u.hidden) continue;
        // Do not paint a badge for a token the active filter hides.
        if (!unitMatchesFilter(u, targetFilter)) continue;
        const pos = hexToPixel(u.hex, HEX_SIZE);
        const elev = overlayOffset(u);
        const bx = pos.x * currentZoom + offsetX + elev.dx * currentZoom + tokenWidth * 0.46;
        const by = pos.y * currentZoom + offsetY + elev.dy * currentZoom - tokenHeight * 0.52;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(17,24,39,0.92)';
        ctx.fill();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.moveTo(bx - 4.5, by);
        ctx.lineTo(bx - 1.2, by + 3.6);
        ctx.lineTo(bx + 4.8, by - 3.4);
        ctx.stroke();
        ctx.restore();
      }

      // Opt-out badge (AI-eligible unit the DM excluded): grey circle + minus.
      for (const id of aiOverlay.excludedUnitIds ?? []) {
        const u = byId.get(id);
        if (!u || u.isDeleted || u.attachedToUnitId || u.attachedToShipId || u.hidden) continue;
        if (!unitMatchesFilter(u, targetFilter)) continue;
        const pos = hexToPixel(u.hex, HEX_SIZE);
        const elev = overlayOffset(u);
        const bx = pos.x * currentZoom + offsetX + elev.dx * currentZoom + tokenWidth * 0.46;
        const by = pos.y * currentZoom + offsetY + elev.dy * currentZoom - tokenHeight * 0.52;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(17,24,39,0.92)';
        ctx.fill();
        ctx.strokeStyle = '#9ca3af';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#9ca3af';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 4, by);
        ctx.lineTo(bx + 4, by);
        ctx.stroke();
        ctx.restore();
      }

      const hexP = (h: Hex) => {
        const c = hexCenter(h);
        return { x: c.cx, y: c.cy };
      };
      const line = (a: { x: number; y: number }, b: { x: number; y: number }, color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      };
      const arrowHead = (tip: { x: number; y: number }, from: { x: number; y: number }, color: string) => {
        const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
        const s = 7;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - s * Math.cos(ang - 0.42), tip.y - s * Math.sin(ang - 0.42));
        ctx.lineTo(tip.x - s * Math.cos(ang + 0.42), tip.y - s * Math.sin(ang + 0.42));
        ctx.closePath();
        ctx.fill();
      };

      for (const route of aiOverlay.routes) {
        const dimmed = aiHoveredUnitId != null && route.unitId !== aiHoveredUnitId;
        const color = aiHoveredUnitId === route.unitId ? '#fde047' : '#38bdf8';
        ctx.save();
        if (dimmed) ctx.globalAlpha = 0.25;
        const lineW = Math.max(2, 2.2 * currentZoom);
        const pts = route.waypoints.map(hexP);
        for (let i = 1; i < pts.length; i++) {
          if (pts[i - 1].x === pts[i].x && pts[i - 1].y === pts[i].y) continue;
          line(pts[i - 1], pts[i], color, lineW);
          arrowHead(pts[i], pts[i - 1], color);
        }
        // Turn glyphs: a curved arrow at the hex where the unit rotates.
        if (route.turns) {
          for (const t of route.turns) {
            const c = hexCenter(t.hex);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1.5, 1.5 * currentZoom);
            const r = Math.max(8, 10 * currentZoom);
            const startA = t.dir === 'left' ? Math.PI * 0.2 : Math.PI * 0.8;
            const sweep = t.dir === 'left' ? 1.5 : -1.5;
            ctx.beginPath();
            ctx.arc(c.cx, c.cy, r, startA, startA + sweep, sweep < 0);
            ctx.stroke();
            const endA = startA + sweep;
            const tip = { x: c.cx + r * Math.cos(endA), y: c.cy + r * Math.sin(endA) };
            const backA = endA + (sweep < 0 ? 1 : -1) * 0.4;
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.lineTo(c.cx + (r + 4 * currentZoom) * Math.cos(backA), c.cy + (r + 4 * currentZoom) * Math.sin(backA));
            ctx.stroke();
          }
        }
        // Pennant at each stop (waypoint); the final destination is larger.
        const drawPennant = (p: { x: number; y: number }, scale: number) => {
          const poleH = Math.max(10, 12 * currentZoom) * scale;
          const flagW = Math.max(7, 8 * currentZoom) * scale;
          const flagH = Math.max(5, 6 * currentZoom) * scale;
          const x = p.x + Math.max(5, 6 * currentZoom);
          const y = p.y - Math.max(4, 5 * currentZoom);
          ctx.save();
          ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.lineWidth = Math.max(1, 1.2 * currentZoom);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y - poleH);
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(x, y - poleH);
          ctx.lineTo(x + flagW, y - poleH + flagH * 0.4);
          ctx.lineTo(x, y - poleH + flagH);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        };
        for (let i = 1; i < pts.length; i++) {
          drawPennant(pts[i], i === pts.length - 1 ? 1.35 : 1);
        }
        // Formation chip drawn under the start hex when the unit will reform.
        if (route.formation && pts.length > 0) {
          const s = pts[0];
          const label = route.formation;
          ctx.font = `bold ${Math.max(9, 11 * currentZoom)}px ui-sans-serif, system-ui`;
          const tw = ctx.measureText(label).width + 8;
          ctx.fillStyle = 'rgba(17,24,39,0.9)';
          ctx.beginPath();
          ctx.roundRect(s.x - tw / 2, s.y + tokenHeight * 0.62, tw, Math.max(13, 15 * currentZoom), 4);
          ctx.fill();
          ctx.strokeStyle = '#a78bfa';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#e9d5ff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, s.x, s.y + tokenHeight * 0.62 + Math.max(13, 15 * currentZoom) / 2);
        }
        // Attack markers: hex-ring + crossed swords at each attacked target hex.
        for (const atk of route.attacks) {
          const t = hexP(atk.targetHex);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = Math.max(2, 2 * currentZoom);
          ctx.beginPath();
          ctx.arc(t.x, t.y, Math.max(10, HEX_SIZE * currentZoom * 0.42), 0, 2 * Math.PI);
          ctx.stroke();
          const s = Math.max(5, 7 * currentZoom);
          ctx.beginPath();
          ctx.moveTo(t.x - s, t.y - s);
          ctx.lineTo(t.x + s, t.y + s);
          ctx.moveTo(t.x + s, t.y - s);
          ctx.lineTo(t.x - s, t.y + s);
          ctx.moveTo(t.x, t.y - s * 1.4);
          ctx.lineTo(t.x, t.y + s * 1.4);
          ctx.stroke();
        }
        // Ghost at the final waypoint.
        if (pts.length > 0) {
          const g = pts[pts.length - 1];
          const w = Math.min(tokenWidth * 0.8, tokenWidth);
          const h = Math.min(tokenHeight * 0.8, tokenHeight);
          ctx.fillStyle = 'rgba(56,189,248,0.22)';
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1.5, 1.5 * currentZoom);
          ctx.setLineDash([4 * currentZoom, 3 * currentZoom]);
          ctx.beginPath();
          ctx.roundRect(g.x - w / 2, g.y - h / 2, w, h, 6);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }
  }, [displayUnits, displayTurnNumber, displayAlliances, isGM, fogReveal, fogDim, fogUnseenAlpha, formationsMap, sizeCategories, activeHeroId, reactionOffers, reactionMode, bowBlinkOn, canReactToUnit, walls, structures, templates, ships, hoveredWallEdge, hoveredStructureHex, targetFilter, keepVisibleUnitIdRef, groundZones, mpZones, corpseCounts, aiOverlay, aiHoveredUnitId, invalidTargetHex, overlayLabels, imageTick, moraleMods]);

  const captureAndUploadScreenshot = useCallback(async () => {
    const liveCanvas = canvasRef.current;
    if (!liveCanvas) {
      console.error('[Screenshot] Canvas not found');
      return;
    }

    // Draw on a dedicated offscreen canvas: the live canvas keeps rendering while
    // the screenshot awaits image loads, so sharing it produced a second token
    // layer at the live zoom underneath the fit-zoom screenshot tokens.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      console.error('[Screenshot] Context not found');
      return;
    }

    try {
      const dpr = window.devicePixelRatio || 1;
      const rect = liveCanvas.getBoundingClientRect();
      const displayWidth = rect.width;
      const displayHeight = rect.height;

      // Preload token/ship images before bounds so the ship image aspect is
      // known to the fit calculation.
      const imageUrls = new Set<string>();
      for (const unit of units) {
        if (unit.isDeleted) continue;
        if (unit.raceIconUrl) imageUrls.add(unit.raceIconUrl);
        if (unit.unitTypeIconUrl) imageUrls.add(unit.unitTypeIconUrl);
        if (unit.customImageUrl) imageUrls.add(unit.customImageUrl);
      }
      for (const ship of ships ?? []) if (ship.imageUrl) imageUrls.add(ship.imageUrl);
      await Promise.all(Array.from(imageUrls).map(url => loadImage(url).catch(() => {})));

      // Bounds include every visible token the screenshot draws: standalone
      // units, visible attached heroes, and visible ships. Deleted/boarded/
      // hidden tokens are excluded.
      const tokenBounds = screenshotWorldBounds({
        units,
        ships: ships ?? [],
        shipAspect: ship => {
          const img = getLoadedImage(ship.imageUrl);
          return img && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : null;
        },
      });
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      if (tokenBounds) {
        minX = tokenBounds.minX;
        minY = tokenBounds.minY;
        maxX = tokenBounds.maxX;
        maxY = tokenBounds.maxY;
      } else {
        const gridRadius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
        const hexes: Hex[] = [];
        for (let q = -gridRadius; q <= gridRadius; q++) {
          for (let r = -gridRadius; r <= gridRadius; r++) {
            const s = -q - r;
            if (Math.abs(s) <= gridRadius) hexes.push({ q, r, s });
          }
        }
        for (const hex of hexes) {
          const pos = hexToPixel(hex, HEX_SIZE);
          minX = Math.min(minX, pos.x);
          minY = Math.min(minY, pos.y);
          maxX = Math.max(maxX, pos.x);
          maxY = Math.max(maxY, pos.y);
        }
        const padding = 100;
        minX -= padding;
        minY -= padding;
        maxX += padding;
        maxY += padding;
      }

      const worldWidth = maxX - minX;
      const worldHeight = maxY - minY;
      const zoomX = displayWidth / worldWidth;
      const zoomY = displayHeight / worldHeight;
      const fitZoom = Math.min(zoomX, zoomY, 2);
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const fitOffsetX = displayWidth / 2 - centerX * fitZoom;
      const fitOffsetY = displayHeight / 2 - centerY * fitZoom;

      canvas.width = displayWidth * dpr;
      canvas.height = displayHeight * dpr;
      ctx.scale(dpr, dpr);

      ctx.clearRect(0, 0, displayWidth, displayHeight);
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(0, 0, displayWidth, displayHeight);

      // Draw background image in screenshot
      if (backgroundConfig) {
        try {
          const bgImg = await loadImage(backgroundConfig.imageUrl);
          const imgW = bgImg.naturalWidth * backgroundConfig.scale * fitZoom;
          const imgH = bgImg.naturalHeight * backgroundConfig.scale * fitZoom;
          const imgX = backgroundConfig.offsetX * fitZoom + fitOffsetX - imgW / 2;
          const imgY = backgroundConfig.offsetY * fitZoom + fitOffsetY - imgH / 2;
          ctx.drawImage(bgImg, imgX, imgY, imgW, imgH);
        } catch {
          // background image failed to load, skip
        }
      }

      // Draw hex grid
      const gridRadius = backgroundConfig?.gridRadius ?? DEFAULT_GRID_RADIUS;
      const hexes: Hex[] = [];
      for (let q = -gridRadius; q <= gridRadius; q++) {
        for (let r = -gridRadius; r <= gridRadius; r++) {
          const s = -q - r;
          if (Math.abs(s) <= gridRadius) hexes.push({ q, r, s });
        }
      }

      const drawHex = (hex: Hex) => {
        const pos = hexToPixel(hex, HEX_SIZE);
        const cx = pos.x * fitZoom + fitOffsetX;
        const cy = pos.y * fitZoom + fitOffsetY;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = Math.PI / 180 * (60 * i - 30);
          const px = cx + HEX_SIZE * fitZoom * Math.cos(angle);
          const py = cy + HEX_SIZE * fitZoom * Math.sin(angle);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.fill();
        ctx.strokeStyle = '#2a2a4a';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      };

      for (const hex of hexes) drawHex(hex);

      // Placed ship images sit beneath the unit tokens.
      for (const ship of ships ?? []) {
        if (!ship.imageUrl || ship.hidden) continue;
        const img = getLoadedImage(ship.imageUrl);
        if (!img) continue;
        const pos = hexToPixel(ship.hex, HEX_SIZE);
        const cx = pos.x * fitZoom + fitOffsetX;
        const cy = pos.y * fitZoom + fitOffsetY;
        const height = shipImageHeightPx(ship.keelLength, HEX_SIZE) * fitZoom;
        const width = height * (img.naturalWidth / Math.max(1, img.naturalHeight));
        const offset = shipImageOffsetPx(ship.imageOffsetY, HEX_SIZE) * fitZoom;
        if (ship.airborne && ship.elevationOffset !== false) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = '#000';
          ctx.translate(cx, cy);
          ctx.rotate(shipFacingRadians(ship.facing));
          ctx.beginPath();
          ctx.ellipse(0, 0, width * 0.3, height * 0.3, 0, 0, 2 * Math.PI);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(shipFacingRadians(ship.facing));
        ctx.drawImage(img, -width / 2, -height / 2 - offset, width, height);
        ctx.restore();
        drawShipBackReadout(ctx, ship, cx, cy, height, offset);
        ctx.restore();
      }

      // Draw units using drawToken
      const tokenWidth = TOKEN_WIDTH * fitZoom;
      const tokenHeight = TOKEN_HEIGHT * fitZoom;

      const screenshotDrawOrder = [...units].sort(tokenDrawOrder);

      for (const unit of screenshotDrawOrder) {
        if (unit.isDeleted || unit.hidden || unit.attachedToUnitId || unit.attachedToShipId) continue;
        const pos = hexToPixel(unit.hex, HEX_SIZE);
        const cx = pos.x * fitZoom + fitOffsetX;
        const cy = pos.y * fitZoom + fitOffsetY;

        try {
          drawToken({
            unit,
            ctx,
            x: cx,
            y: cy,
            width: tokenWidth,
            height: tokenHeight,
            zoom: fitZoom,
            showDetails: true,
            teamAlliances: alliances,
            formationsMap,
          });
        } catch (err) {
          console.error(`[Screenshot] Error drawing token ${unit.id}:`, err);
        }

        const attachedHero = units.find(u =>
          u.attachedToUnitId === unit.id && !u.isDeleted && !u.hidden);
        if (attachedHero) {
          const heroPos = getAttachedHeroPos(unit.hex, unit.facing, attachedHero.attachedPosition, unit.sizeCategory);
          const heroCx = heroPos.x * fitZoom + fitOffsetX;
          const heroCy = heroPos.y * fitZoom + fitOffsetY;
          try {
            drawToken({
              unit: attachedHero,
              ctx,
              x: heroCx,
              y: heroCy,
              width: tokenWidth,
              height: tokenHeight,
              zoom: fitZoom,
              showDetails: true,
              teamAlliances: alliances,
              isAttached: true,
            });
          } catch (err) {
            console.error(`[Screenshot] Error drawing attached hero ${attachedHero.id}:`, err);
          }
        }
      }

      const dataUrl = canvas.toDataURL('image/png');
      const response = await fetch(dataUrl);
      const blob = await response.blob();

      const fileName = `scenario_${scenarioId}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      await updateScreenshot(scenarioId, file);
      console.log('[Screenshot] Uploaded successfully:', fileName);
    } catch (err) {
      console.error('[Screenshot] Error:', err);
    }
  }, [canvasRef, units, scenarioId, updateScreenshot, backgroundConfig, ships]);

  return { customDraw, captureAndUploadScreenshot };
}
