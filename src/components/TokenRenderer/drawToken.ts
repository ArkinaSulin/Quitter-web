// src/components/TokenRenderer/drawToken.ts
import { Unit, Formation, SizeCategory } from '@/types/gameProtocol';
import { Team, TEAM_COLORS, TEAM_SHAPES, getDotColor, generateDotPositions, getFormationConfig, FormationConfig } from '@/packages/units';
import { ALLIANCE_COLORS, AllianceGroup } from '@/types/gameProtocol';
import { isUnitRouted } from '@/packages/morale';
import { getHeroSquareSize } from '@/packages/units';
import { computeEffectiveMovement, getFormationMultiplier } from '@/packages/units';

const imageCache = new Map<string, HTMLImageElement>();

// Troop scatter layout is deterministic per (seed, formation, size, zoom) - cache
// it so the draw loop doesn't recompute the same scatter every frame. Bounded.
const dotPositionsCache = new Map<string, Array<{ x: number; y: number; isDead: boolean; direction?: number }>>();
const DOT_POSITIONS_CACHE_MAX = 512;

/** Trace a vertical spindle (pointed at both ends) with a swept wing on each side. */
export function traceWingedSpindlePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  baseWidth: number,
  triHeight: number,
): void {
  const halfW = baseWidth / 2;
  const halfH = triHeight / 2;
  const belly = halfW * 0.80;

  ctx.beginPath();

  // Central spindle: a smooth lens with a point at the top and bottom. Traced
  // opposite to the intuitive direction so every subpath winds the same way as
  // the wings; with the default non-zero fill rule, mixed winding would punch a
  // transparent hole where a wing overlaps the spindle.
  ctx.moveTo(cx, cy - halfH);
  ctx.bezierCurveTo(cx - belly, cy - halfH * 0.55, cx - belly, cy + halfH * 0.55, cx, cy + halfH);
  ctx.bezierCurveTo(cx + belly, cy + halfH * 0.55, cx + belly, cy - halfH * 0.55, cx, cy - halfH);
  ctx.closePath();

  // Right wing: a broad, mostly flat top edge with three shallow feather
  // scallops along the lower half. The outer half sweeps outward and down.
  ctx.moveTo(cx + halfW * 0.25, cy + halfH * 0.18);
  ctx.lineTo(cx + halfW * 0.62, cy + halfH * 0.36);
  ctx.lineTo(cx + halfW * 0.95, cy + halfH * 0.18);
  ctx.lineTo(cx + halfW * 1.15, cy + halfH * 0.34);
  ctx.lineTo(cx + halfW * 1.45, cy + halfH * 0.12);
  ctx.lineTo(cx + halfW * 1.65, cy + halfH * 0.20);
  ctx.lineTo(cx + halfW * 2.15, cy - halfH * 0.02);
  ctx.lineTo(cx + halfW * 1.35, cy - halfH * 0.24);
  ctx.lineTo(cx + halfW * 0.55, cy - halfH * 0.38);
  ctx.lineTo(cx + halfW * 0.18, cy - halfH * 0.32);
  ctx.closePath();

  // Left wing (mirrored, same winding as the rod/right wing).
  ctx.moveTo(cx - halfW * 0.18, cy - halfH * 0.32);
  ctx.lineTo(cx - halfW * 0.55, cy - halfH * 0.38);
  ctx.lineTo(cx - halfW * 1.35, cy - halfH * 0.24);
  ctx.lineTo(cx - halfW * 2.15, cy - halfH * 0.02);
  ctx.lineTo(cx - halfW * 1.65, cy + halfH * 0.20);
  ctx.lineTo(cx - halfW * 1.45, cy + halfH * 0.12);
  ctx.lineTo(cx - halfW * 1.15, cy + halfH * 0.34);
  ctx.lineTo(cx - halfW * 0.95, cy + halfH * 0.18);
  ctx.lineTo(cx - halfW * 0.62, cy + halfH * 0.36);
  ctx.lineTo(cx - halfW * 0.25, cy + halfH * 0.18);
  ctx.closePath();
}

/** Trace a 10-vertex (5-point) star centred at (cx, cy). */
export function traceStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR = outerR * 0.5,
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (imageCache.has(url)) {
      const cached = imageCache.get(url);
      if (cached?.complete) {
        resolve(cached);
        return;
      }
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

/**
 * Synchronous cache lookup for the draw loop: returns the image when it is
 * already decoded, otherwise kicks off a load and returns null (draw again on
 * the next frame). Keeps customDraw free of await.
 */
export function getLoadedImage(url: string): HTMLImageElement | null {
  const cached = imageCache.get(url);
  if (cached?.complete && cached.naturalWidth > 0) return cached;
  if (!cached) void loadImage(url).catch(() => {});
  return null;
}

function computeScatterSeed(unit: Unit, turnNumber: number): number {
  const str = `${turnNumber}|${unit.hex.q},${unit.hex.r}|${unit.currentTroopCount}`;
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
  }
  return hash >>> 0;
}

/** Phalanx pikes and Shield Wall shields, drawn behind the troop dots. */
function drawFormationExtras(
  ctx: CanvasRenderingContext2D,
  opts: {
    formation: string;
    isRouted: boolean;
    isMounted: boolean;
    positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }>;
    dotsPerRow: number;
    dotRadius: number;
    dotColor: string;
    x: number;
    y: number;
    width: number;
    height: number;
  },
): void {
  const { formation, isRouted, isMounted, positions, dotsPerRow, dotRadius, dotColor, x, y, width, height } = opts;

  // ---- Phalanx pikes (only if not mounted and formation is actually Phalanx) ----
  if (formation === 'Phalanx' && !isRouted && !isMounted) {
    const rows = Math.ceil(positions.length / dotsPerRow);
    const pikeRows = Math.min(3, rows);
    for (let row = 0; row < pikeRows; row++) {
      const startIdx = row * dotsPerRow;
      const endIdx = Math.min((row + 1) * dotsPerRow, positions.length);
      for (let i = startIdx; i < endIdx; i++) {
        const pos = positions[i];
        if (!pos.isDead) {
          const px = x - width / 2 + pos.x;
          const py = y - height / 2 + pos.y;
          ctx.beginPath();
          ctx.moveTo(px + dotRadius * 0.5, py + dotRadius);
          ctx.lineTo(px + dotRadius * 0.5, py + dotRadius - dotRadius * 8);
          ctx.strokeStyle = dotColor;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }
  }

  // ---- Shield Wall shields (only if not mounted and formation is actually Shield Wall) ----
  if (formation === 'Shield Wall' && !isRouted && !isMounted) {
    const shieldRadius = dotRadius * 1.3;
    const shieldOffsetY = dotRadius * 0.5;
    const FRONT_TILT = -Math.PI / 18;
    // Flank shields face OUTWARD (convex away from the dots) with the same slight
    // tilt as the front row: left = -90deg + tilt, right = +90deg - tilt.
    const SIDE_ROT = Math.PI / 2;
    // Shields sit 1.5-dotRadius from the dot centre (matching the front row's gap).
    const SHIELD_GAP = dotRadius * 1.5;
    const drawShield = (px: number, py: number, rot: number) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, shieldRadius, shieldOffsetY, 0, Math.PI, 0, false);
      ctx.strokeStyle = dotColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    };
    // Front row shields.
    for (const pos of positions.slice(0, dotsPerRow)) {
      if (pos.isDead) continue;
      drawShield(x - width / 2 + pos.x, y - height / 2 + pos.y - SHIELD_GAP, FRONT_TILT);
    }
    // Flank shields - the left and right edges of every row (the rear is open),
    // tilted like the front row and kept at the same distance from the dots.
    const rows = Math.ceil(positions.length / dotsPerRow);
    for (let row = 0; row < rows; row++) {
      const start = row * dotsPerRow;
      const end = Math.min(start + dotsPerRow, positions.length);
      const rowDots = positions.slice(start, end);
      const left = rowDots[0];
      const right = rowDots[rowDots.length - 1];
      if (left && !left.isDead) {
        drawShield(x - width / 2 + left.x - SHIELD_GAP, y - height / 2 + left.y, -SIDE_ROT - FRONT_TILT);
      }
      if (right && rowDots.length > 1 && !right.isDead) {
        drawShield(x - width / 2 + right.x + SHIELD_GAP, y - height / 2 + right.y, SIDE_ROT + FRONT_TILT);
      }
    }
  }
}

export interface DrawTokenOptions {
  unit: Unit;
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  width: number;
  height: number;
  zoom?: number;
  showDetails?: boolean;
  preloadedImages?: Map<string, HTMLImageElement>;
  turnNumber?: number;
  teamAlliances?: Record<string, AllianceGroup>;
  isAttached?: boolean;
  formationsMap?: Record<string, Formation>;
  sizeCategories?: SizeCategory[];
  /** Active movement pool for the `actions:MP` badge: ground MP normally, or the
   *  fly pool (FP) while airborne. Defaults to ground MP when omitted. */
  movePool?: { value: number; max: number };
}

export function drawToken(options: DrawTokenOptions): void {
  const {
    unit,
    ctx,
    x, y,
    width,
    height,
    zoom = 1,
    showDetails = true,
    preloadedImages,
    turnNumber = 0,
    formationsMap,
    sizeCategories,
  } = options;

  // Active movement pool for the `actions:MP` badge: the caller (useCanvasDraw)
  // passes ground MP or the fly pool (FP) while airborne; otherwise default to
  // ground MP computed from the formation multiplier.
  const movePool = options.movePool ?? {
    value: unit.movementPointsAvailable ?? 0,
    max: computeEffectiveMovement(unit, getFormationMultiplier(formationsMap ?? {}, unit.currentFormation, 'movement_multiplier')),
  };

  const team = unit.team || 'black';
  const teamColor = TEAM_COLORS[team as Team] || '#333333';
  const shape = TEAM_SHAPES[team as Team] || 'square';

  const halfW = width / 2;
  const halfH = height / 2;
  const radius = 4;

  const raceIconUrl = unit.raceIconUrl || '';
  const unitTypeIconUrl = unit.unitTypeIconUrl || '';
  const customImageUrl = unit.customImageUrl || '';

  // ---- Preload hero image before rotation scope ----
  let heroImage: HTMLImageElement | undefined;
  if (unit.isHero) {
    const imageUrl = customImageUrl || raceIconUrl;
    if (imageUrl) {
      if (preloadedImages?.has(imageUrl)) {
        heroImage = preloadedImages.get(imageUrl);
      } else if (imageCache.has(imageUrl)) {
        heroImage = imageCache.get(imageUrl);
      } else {
        heroImage = getLoadedImage(imageUrl) ?? undefined;
      }
    }
  }

  ctx.save();

  // ---- Facing rotation ----
  if (unit.facing) {
    const facingAngle = (unit.facing * Math.PI) / 3;
    ctx.translate(x, y);
    ctx.rotate(facingAngle);
    ctx.translate(-x, -y);
  }

  try {

  const alliance = (options.teamAlliances && options.teamAlliances[team]) || 'friendly';
  const allianceColor = ALLIANCE_COLORS[alliance];

  // ---- Hero square token ----
  if (unit.isHero) {
    if (unit.currentUnitHp <= 0) ctx.filter = 'grayscale(100%)';
    drawHeroSquareToken(ctx, x, y, width, height, unit, heroImage, team, shape, allianceColor, options.isAttached || false, movePool);
    // Routed heroes carry the same white flag as units - the hero square itself
    // never changes, so the flag is the only "this unit actually routed" marker.
    if (isUnitRouted(unit) && unit.currentUnitHp > 0) {
      const heroSize = getHeroSquareSize(height, unit.sizeCategory || 100);
      const displaySize = options.isAttached ? heroSize / 2 : heroSize;
      const flagSize = displaySize * 0.5;
      drawRoutedFlag(ctx, x - flagSize / 2, y - displaySize / 2 - flagSize * 0.25, flagSize);
    }
    if ((unit.elevation ?? 0) > 0 && !options.isAttached) {
      drawElevationBadge(ctx, unit.elevation ?? 0, x, y, width, height, zoom);
    }
    return;
  }

  // ---- Background rectangle ----
  ctx.beginPath();
  ctx.moveTo(x - halfW + radius, y - halfH);
  ctx.lineTo(x + halfW - radius, y - halfH);
  ctx.quadraticCurveTo(x + halfW, y - halfH, x + halfW, y - halfH + radius);
  ctx.lineTo(x + halfW, y + halfH - radius);
  ctx.quadraticCurveTo(x + halfW, y + halfH, x + halfW - radius, y + halfH);
  ctx.lineTo(x - halfW + radius, y + halfH);
  ctx.quadraticCurveTo(x - halfW, y + halfH, x - halfW, y + halfH - radius);
  ctx.lineTo(x - halfW, y - halfH + radius);
  ctx.quadraticCurveTo(x - halfW, y - halfH, x - halfW + radius, y - halfH);
  ctx.closePath();
  ctx.fillStyle = teamColor + 'BF';
  ctx.fill();
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // ---- Alliance ring ----
  ctx.strokeStyle = allianceColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  // ---- Team shape overlay ----
  const overlaySize = Math.min(width, height) * 0.7;
  const teamShapeOffsetX = overlaySize * 0.3;
  drawTeamShape(ctx, x - teamShapeOffsetX, y - height / 6, overlaySize, shape, '#999999', getTeamShapeAlpha(team));

  // ---- Normal unit ----
  const troopCount = Math.min(unit.currentTroopCount ?? 10, 200);
  const maxTroopCount = Math.min(unit.maxTroopCount || 10, 200);
  const visualScale = unit.visualScale || 100;
  const sizeCategory = unit.sizeCategory || 100;
  const formation = unit.currentFormation || 'Close Order';
  const isRouted = isUnitRouted(unit);
  const isCorpse = (unit.currentUnitHp ?? 0) <= 0;
  const isMounted = !!unit.mountId;
  const isFlyable = (unit.flySpeed ?? 0) > 0;

  // Determine effective formation for rendering decisions
  let effectiveFormation = formation;
  if (isMounted && (formation === 'Phalanx' || formation === 'Shield Wall')) {
    effectiveFormation = 'Routed';
  }

  const sizeCat = sizeCategories?.find(s => s.size_category === (unit.sizeCategory || 100));
  const formationEntry = formationsMap?.[unit.currentFormation || 'Close Order'];
  const rowCap = sizeCat?.row_capacity ?? 10;
  const rowCapMult = formationEntry?.row_capacity_multiplier ?? 2;
  const visualDotsPerRow = rowCap * rowCapMult;

  const config = getFormationConfig(effectiveFormation, isMounted, sizeCategory, visualDotsPerRow);
  const dotRadius = Math.min(width, height) * 0.025 * (visualScale / 100) * (sizeCategory / 100);
  const dotsPerRow = config.dotsPerRow;
  const dotColor = getDotColor(team);

  const seed = computeScatterSeed(unit, turnNumber);
  const posKey = `${seed}|${troopCount}|${maxTroopCount}|${effectiveFormation}|${isMounted}|${sizeCategory}|${visualDotsPerRow}|${!!unit.isCharging}|${width.toFixed(1)}|${height.toFixed(1)}|${dotRadius.toFixed(1)}`;
  let positions = dotPositionsCache.get(posKey);
  if (!positions) {
    positions = generateDotPositions(
      troopCount,
      maxTroopCount,
      effectiveFormation,
      isMounted,
      width,
      height,
      dotRadius,
      sizeCategory,
      seed,
      visualDotsPerRow,
      !!unit.isCharging,
    );
    if (dotPositionsCache.size >= DOT_POSITIONS_CACHE_MAX) {
      const first = dotPositionsCache.keys().next().value;
      if (first !== undefined) dotPositionsCache.delete(first);
    }
    dotPositionsCache.set(posKey, positions);
  }

  // ---- Phalanx pikes / Shield Wall shields (drawn behind the troops) ----
  drawFormationExtras(ctx, {
    formation,
    isRouted,
    isMounted,
    positions,
    dotsPerRow,
    dotRadius,
    dotColor,
    x,
    y,
    width,
    height,
  });

  // ---- Troops ----
  // Scattered flyers keep the unit's facing: rotating the winged marker per dot
  // made the wings point in every direction, so it is deliberately skipped.
  const alignFlyerFacing = isFlyable && effectiveFormation === 'Scattered';
  for (const pos of positions) {
    const { x: dx, y: dy, isDead, direction } = pos;
    const px = x - width/2 + dx;
    const py = y - height/2 + dy;

    if (isFlyable) {
      // Flyable troops use a vertical spindle with a wing on each side.
      const baseWidth = dotRadius * config.triangleWidthMultiplier;
      const triHeight = dotRadius * config.triangleHeightMultiplier;
      ctx.save();
      ctx.translate(px, py);
      if (direction !== undefined && !alignFlyerFacing) ctx.rotate(direction);
      traceWingedSpindlePath(ctx, 0, 0, baseWidth, triHeight);
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
      ctx.restore();
    } else if (isMounted) {
      const baseWidth = dotRadius * config.triangleWidthMultiplier;
      const triHeight = dotRadius * config.triangleHeightMultiplier;
      ctx.save();
      ctx.translate(px, py);
      if (direction !== undefined) ctx.rotate(direction);
      ctx.beginPath();
      ctx.moveTo(0, -triHeight / 2);
      ctx.lineTo(-baseWidth / 2, triHeight / 2);
      ctx.lineTo(baseWidth / 2, triHeight / 2);
      ctx.closePath();
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, dotRadius, 0, 2 * Math.PI);
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 1]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
    }
  }

  // ---- Routed flag (hidden on corpses - hollow dots only) ----
  if (isRouted && !isCorpse) {
    const flagSize = Math.min(width, height) * 0.35;
    const flagX = x - flagSize / 2;
    const flagY = y - height * 0.667 / 2 + (height * 0.667 - flagSize) / 2;
    drawRoutedFlag(ctx, flagX, flagY, flagSize);
  }

  // ---- Bottom info (hidden on corpses) ----
  if (showDetails && !isCorpse) {
    drawBottomInfo(
      ctx,
      x, y, width, height,
      teamColor,
      dotColor,
      raceIconUrl,
      unitTypeIconUrl,
      customImageUrl,
      unit.baseMorale || 10,
      unit.currentMoraleModifier || 0,
      unit.isHero || false,
      unit.ignoreMoraleChecks || false,
      team,
      preloadedImages
    );

    if (typeof unit.actionsAvailable === 'number') {
      const infoY = y + height / 6;
      const badgeH = height * 0.16;
      const badgeW = badgeH;
      drawActionMoveBadge(
        ctx,
        { left: x + width / 2 - 2 - badgeW, top: infoY - 2 - badgeH, width: badgeW, height: badgeH },
        unit.actionsAvailable,
        movePool.value,
        movePool.max,
      );
    }
  }

  // ---- Name (hidden on corpses) ----
  if (!isCorpse) {
    drawName(ctx, unit.unitName, x, y, width, height, team, false);
  }

  // ---- Elevation badge (top-left, rotates with the token) ----
  if ((unit.elevation ?? 0) > 0 && !options.isAttached) {
    drawElevationBadge(ctx, unit.elevation ?? 0, x, y, width, height, zoom);
  }

  } finally {
    ctx.restore();
  }
}

export interface SpellCastTokenSnapshot {
  team: string;
  currentFormation: string;
  currentTroopCount: number;
  maxTroopCount: number;
  sizeCategory: number;
  visualScale: number;
  mountId: string | null;
  flySpeed: number;
}

export interface DrawSpellCastTokenOptions {
  snapshot: SpellCastTokenSnapshot;
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Deterministic scatter seed so every client draws the same layout. */
  seed: number;
  sizeCategories?: SizeCategory[];
  formationsMap?: Record<string, Formation>;
}

export interface SpellCastLayout {
  positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }>;
  dotRadius: number;
  isMounted: boolean;
  isFlyable: boolean;
  config: FormationConfig;
  dotColor: string;
}

/**
 * Computes the troop layout for a unit in the area-magic targeting window:
 * full token height (no bottom 1/3 info bar), default (uncompressed) row spacing.
 * Exported so the targeting UI can draw the token and count covered troops from
 * the same positions.
 */
export function computeSpellCastLayout(
  snapshot: SpellCastTokenSnapshot,
  width: number,
  height: number,
  seed: number,
  sizeCategories?: SizeCategory[],
  formationsMap?: Record<string, Formation>,
): SpellCastLayout {
  const team = snapshot.team || 'black';
  const troopCount = Math.min(snapshot.currentTroopCount ?? 10, 200);
  const maxTroopCount = Math.min(snapshot.maxTroopCount || 10, 200);
  const visualScale = snapshot.visualScale || 100;
  const sizeCategory = snapshot.sizeCategory || 100;
  const formation = snapshot.currentFormation || 'Close Order';
  const isMounted = !!snapshot.mountId;
  const isFlyable = (snapshot.flySpeed ?? 0) > 0;

  let effectiveFormation = formation;
  if (isMounted && (formation === 'Phalanx' || formation === 'Shield Wall')) {
    effectiveFormation = 'Routed';
  }

  const sizeCat = sizeCategories?.find(s => s.size_category === sizeCategory);
  const formationEntry = formationsMap?.[formation];
  const rowCap = sizeCat?.row_capacity ?? 10;
  const rowCapMult = formationEntry?.row_capacity_multiplier ?? 2;
  const visualDotsPerRow = rowCap * rowCapMult;

  const config = getFormationConfig(effectiveFormation, isMounted, sizeCategory, visualDotsPerRow);
  const dotRadius = Math.min(width, height) * 0.025 * (visualScale / 100) * (sizeCategory / 100);
  const dotColor = getDotColor(team);

  const positions = generateDotPositions(
    troopCount,
    maxTroopCount,
    effectiveFormation,
    isMounted,
    width,
    height,
    dotRadius,
    sizeCategory,
    seed,
    visualDotsPerRow,
    false,
    { fitVertical: false, top: 0.05, bottom: 0.95 },
  );

  return { positions, dotRadius, isMounted, isFlyable, config, dotColor };
}

/**
 * Draws a unit's troop layout inside a token frame for the area-magic targeting
 * window: no bottom 1/3 info bar, default (uncompressed) row spacing spanning the
 * full token height, and troops facing north (upward), consistent with the map token.
 * regardless of the unit's actual map facing.
 */
export function drawSpellCastToken(options: DrawSpellCastTokenOptions): void {
  const { snapshot, ctx, x, y, width, height, seed, sizeCategories, formationsMap } = options;

  const team = snapshot.team || 'black';
  const teamColor = TEAM_COLORS[team as Team] || '#333333';
  const halfW = width / 2;
  const halfH = height / 2;
  const corner = 4;

  // ---- Background (rounded rectangle, matching the map token) ----
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - halfW + corner, y - halfH);
  ctx.lineTo(x + halfW - corner, y - halfH);
  ctx.quadraticCurveTo(x + halfW, y - halfH, x + halfW, y - halfH + corner);
  ctx.lineTo(x + halfW, y + halfH - corner);
  ctx.quadraticCurveTo(x + halfW, y + halfH, x + halfW - corner, y + halfH);
  ctx.lineTo(x - halfW + corner, y + halfH);
  ctx.quadraticCurveTo(x - halfW, y + halfH, x - halfW, y + halfH - corner);
  ctx.lineTo(x - halfW, y - halfH + corner);
  ctx.quadraticCurveTo(x - halfW, y - halfH, x - halfW + corner, y - halfH);
  ctx.closePath();
  ctx.fillStyle = teamColor + 'BF';
  ctx.fill();
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const { positions, dotRadius, isMounted, isFlyable, config, dotColor } = computeSpellCastLayout(snapshot, width, height, seed, sizeCategories, formationsMap);
  const isRouted = snapshot.currentFormation === 'Routed';

  // ---- Phalanx pikes / Shield Wall shields (drawn behind the troops) ----
  drawFormationExtras(ctx, {
    formation: snapshot.currentFormation,
    isRouted,
    isMounted,
    positions,
    dotsPerRow: config.dotsPerRow,
    dotRadius,
    dotColor,
    x,
    y,
    width,
    height,
  });

  // ---- Troops (facing north, consistent with the map token) ----
  const alignFlyerFacing = isFlyable && snapshot.currentFormation === 'Scattered';
  for (const pos of positions) {
    const { x: dx, y: dy, isDead, direction } = pos;
    const px = x - width / 2 + dx;
    const py = y - height / 2 + dy;

    if (isFlyable) {
      const baseWidth = dotRadius * config.triangleWidthMultiplier;
      const triHeight = dotRadius * config.triangleHeightMultiplier;
      ctx.save();
      ctx.translate(px, py);
      if (direction !== undefined && !alignFlyerFacing) ctx.rotate(direction);
      traceWingedSpindlePath(ctx, 0, 0, baseWidth, triHeight);
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
      ctx.restore();
    } else if (isMounted) {
      const baseWidth = dotRadius * config.triangleWidthMultiplier;
      const triHeight = dotRadius * config.triangleHeightMultiplier;
      ctx.save();
      ctx.translate(px, py);
      if (direction !== undefined) ctx.rotate(direction);
      ctx.beginPath();
      ctx.moveTo(0, -triHeight / 2);
      ctx.lineTo(-baseWidth / 2, triHeight / 2);
      ctx.lineTo(baseWidth / 2, triHeight / 2);
      ctx.closePath();
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, dotRadius, 0, 2 * Math.PI);
      if (isDead) {
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 1]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = dotColor;
        ctx.fill();
      }
    }
  }
}

// ---- Hero square helpers ----
function drawHeroSquareHpBar(ctx: CanvasRenderingContext2D, cx: number, cy: number, squareSize: number, hp: number, maxHp: number) {
  const hpAreaTop = cy - squareSize / 2 + squareSize * 0.75;
  const hpAreaHeight = squareSize * 0.25;
  const barWidth = squareSize * 0.9;
  const barHeight = Math.max(3, hpAreaHeight * 0.45);
  const barX = cx - barWidth / 2;
  const barY = hpAreaTop + (hpAreaHeight - barHeight) / 2;
  const hpPercent = Math.max(0, Math.min(1, hp / maxHp));

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(barX, barY, barWidth, barHeight);
  ctx.fillStyle = '#FF4444';
  ctx.fillRect(barX, barY, barWidth * hpPercent, barHeight);
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, barY, barWidth, barHeight);
}

/**
 * Archer-reaction overlay button: the bow-and-arrow PNG centered on a hex.
 * Drawn by the map (customDraw) as a map overlay - not part of the token art -
 * so it scales with the hex, not the token. `alpha` carries the blink phase.
 */
export function drawArcherReactionButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const img = getLoadedImage('/images/bow_n_arrow.png');
  if (img) {
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const w = size;
    const h = size / ratio;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  } else {
    // Fallback glyph if the image hasn't loaded yet (or can't load).
    const r = size * 0.45;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, -Math.PI / 2, Math.PI / 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy + r * 0.55);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.4, cy);
    ctx.moveTo(cx + r * 0.4, cy);
    ctx.lineTo(cx + r * 0.55, cy - r * 0.18);
    ctx.moveTo(cx + r * 0.4, cy);
    ctx.lineTo(cx + r * 0.55, cy + r * 0.18);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Concentric amber target rings centered at (cx,cy) - the reaction TARGET
 * indicator (drawn on the unit that moved, in the same `#f59e0b` as the reactor's
 * halo). Same map-overlay family as `drawArcherReactionButton` (scales with the
 * hex).
 */
export function drawTargetMarker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color = '#f59e0b',
): void {
  ctx.save();
  const r = size * 0.5;
  const ring = (radius: number, lineWidth: number, stroke: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };
  const outline = Math.max(2, size * 0.06);
  // Dark outline under the amber rings for contrast on busy tokens.
  ring(r, Math.max(4, size * 0.24), 'rgba(0, 0, 0, 0.55)');
  ring(r * 0.62, outline + Math.max(2, size * 0.06), 'rgba(0, 0, 0, 0.55)');
  ring(r, Math.max(2, size * 0.16) - outline, color);
  ring(r * 0.62, outline, color);
  // Centre dot.
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1.5, size * 0.1), 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * Routed white flag drawn at the given rect. Shared by unit tokens and the hero
 * square path (which previously never rendered a rout indicator).
 */
function drawRoutedFlag(
  ctx: CanvasRenderingContext2D,
  flagX: number,
  flagY: number,
  flagSize: number,
): void {
  const img = getLoadedImage('/images/whiteflag.png');
  if (img) {
    ctx.drawImage(img, flagX, flagY, flagSize, flagSize);
    return;
  }
  ctx.save();
  ctx.fillStyle = '#888888';
  ctx.fillRect(flagX + flagSize * 0.1, flagY, 2, flagSize * 0.8);
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(flagX + flagSize * 0.15, flagY);
  ctx.lineTo(flagX + flagSize * 0.9, flagY + flagSize * 0.35);
  ctx.lineTo(flagX + flagSize * 0.15, flagY + flagSize * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#333333';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(flagX + flagSize * 0.15, flagY);
  ctx.lineTo(flagX + flagSize * 0.9, flagY + flagSize * 0.35);
  ctx.lineTo(flagX + flagSize * 0.15, flagY + flagSize * 0.7);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawHeroSquareToken(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  tokenWidth: number, tokenHeight: number,
  unit: Unit,
  heroImage: HTMLImageElement | undefined,
  team: string,
  shape: string,
  allianceColor: string,
  isAttached: boolean,
  movePool: { value: number; max: number },
) {
  const teamColor = TEAM_COLORS[team as Team] || '#333333';
  const heroSize = getHeroSquareSize(tokenHeight, unit.sizeCategory || 100);
  const displaySize = isAttached ? heroSize / 2 : heroSize;
  const halfSize = displaySize / 2;

  const backingR = halfSize * 1.1;
  ctx.beginPath();
  if (unit.isCharging) {
    // Charging hero: the badge backs onto a forward triangle (the loose charge
    // silhouette - a hero has no facing, so it points token-forward/north).
    ctx.moveTo(cx, cy - backingR);
    ctx.lineTo(cx - backingR * 0.9, cy + backingR * 0.7);
    ctx.lineTo(cx + backingR * 0.9, cy + backingR * 0.7);
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, backingR, 0, 2 * Math.PI);
  }
  ctx.fillStyle = teamColor + 'BF';
  ctx.fill();
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = allianceColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  const displayTop = cy - halfSize;
  const displayHeight = displaySize * 0.75;
  const displayCenterY = displayTop + displayHeight / 2;

  const teamShapeX = cx - halfSize + displaySize * 0.35;
  const teamShapeSize = displaySize * 0.8
  drawTeamShape(ctx, teamShapeX, displayCenterY, teamShapeSize, shape, '#999999', getTeamShapeAlpha(team));

  const iconX = cx + halfSize - displaySize * 0.35;
  const iconSize = displaySize * 0.7;
  if (heroImage) {
    ctx.save();
    ctx.drawImage(heroImage, iconX - iconSize / 2, displayCenterY - iconSize / 2, iconSize, iconSize);
    ctx.restore();
  } else {
    const x = iconX - iconSize / 2;
    const y = displayCenterY - iconSize / 2;
    ctx.fillStyle = '#666';
    ctx.fillRect(x, y, iconSize, iconSize);
    ctx.fillStyle = '#FFF';
    ctx.font = `${iconSize * 0.4}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', iconX, displayCenterY);
  }

  drawHeroSquareHpBar(ctx, cx, cy, displaySize, unit.currentUnitHp, unit.maxUnitHp);

  if (!isAttached && typeof unit.actionsAvailable === 'number') {
    const hpAreaTop = cy - displaySize / 2 + displaySize * 0.75;
    const badgeH = displaySize * 0.16;
    const badgeW = badgeH;
    drawActionMoveBadge(
      ctx,
      { left: cx + halfSize - 2 - badgeW, top: hpAreaTop - 2 - badgeH, width: badgeW, height: badgeH },
      unit.actionsAvailable,
      movePool.value,
      movePool.max,
    );
  }

  if (!isAttached) {
    drawName(ctx, unit.unitName, cx, cy, tokenWidth, tokenHeight, team, true);
  }
}

// ---- Helper functions ----
export function drawTeamShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, shape: string, color: string, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(cx, cy);
  const s = size / 2;
  ctx.scale(s / 24, s / 24);
  switch (shape) {
    case 'circle':
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, 2 * Math.PI);
      ctx.fill();
      break;
    case 'triangle':
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(-18, 14);
      ctx.lineTo(18, 14);
      ctx.closePath();
      ctx.fill();
      break;
    case 'star':
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? 20 : 9;
        const px = r * Math.cos(angle);
        const py = r * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case 'square':
      ctx.fillRect(-16, -16, 32, 32);
      break;
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(18, 0);
      ctx.lineTo(0, 22);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fill();
      break;
    case 'cross':
      ctx.fillRect(-5, -22, 10, 44);
      ctx.fillRect(-22, -5, 44, 10);
      break;
    default:
      break;
  }
  ctx.restore();
}

export function getTeamShapeAlpha(team: string): number {
  if (team === 'violet') return 1;
  if (team === 'yellow' || team === 'orange') return 0.7;
  return 0.35;
}

function drawRaceFallback(ctx: CanvasRenderingContext2D, cx: number, cy: number, width: number, topAreaHeight: number) {
  const iconSize = Math.min(width, topAreaHeight) * 0.3;
  const x = cx - iconSize / 2;
  const y = cy - topAreaHeight / 2 + (topAreaHeight - iconSize) / 2;
  ctx.fillStyle = '#666';
  ctx.fillRect(x, y, iconSize, iconSize);
  ctx.fillStyle = '#FFF';
  ctx.font = `${iconSize * 0.4}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', cx, y + iconSize / 2);
}

function drawName(ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, width: number, height: number, team: string | undefined, isHero: boolean) {
  const maxNameWidth = width * 0.9;
  let fontSize = Math.min(width, height) * 0.12;
  let testName = name;
  ctx.font = `bold ${fontSize}px sans-serif`;
  let nameWidth = ctx.measureText(testName).width;
  while (nameWidth > maxNameWidth && fontSize > 8) {
    fontSize *= 0.95;
    ctx.font = `bold ${fontSize}px sans-serif`;
    nameWidth = ctx.measureText(testName).width;
  }
  if (nameWidth > maxNameWidth) {
    let ellipsis = '...';
    while (testName.length > 1) {
      testName = testName.slice(0, -1);
      if (ctx.measureText(testName + ellipsis).width <= maxNameWidth) {
        testName += ellipsis;
        break;
      }
    }
    if (testName === '...') testName = '...';
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const nameY = cy + height/2 - 1;
  ctx.fillText(testName, cx, nameY);
  ctx.restore();
}

function getActionColor(actions: number): string {
  if (actions <= 0) return '#FF4444';
  if (actions === 1) return '#FFD700';
  return '#FFFFFF';
}

/** Leftover-MP colour: red at 0, gold under half the pool, else white. */
function getMoveColor(mp: number, max: number): string {
  if (mp <= 0) return '#FF4444';
  if (max > 0 && mp < 0.5 * max) return '#FFD700';
  return '#FFFFFF';
}

/**
 * The action + movement-pool badge: `"{actions}:{mp}"` (e.g. `2:4`). The action
 * figure keeps `getActionColor` (white >=2 / gold 1 / red 0); the movement figure
 * uses `getMoveColor` (white >=50% / gold <50% / red 0). The box widens to fit the
 * text while keeping its right edge anchored to `box.left + box.width`.
 */
function drawActionMoveBadge(
  ctx: CanvasRenderingContext2D,
  box: { left: number; top: number; width: number; height: number },
  actions: number,
  mp: number,
  mpMax: number,
) {
  const mpShown = Math.max(0, Math.floor(mp));
  const text = `${actions}:${mpShown}`;
  const actionColor = getActionColor(actions);
  const moveColor = getMoveColor(mp, mpMax);
  ctx.save();
  ctx.font = `bold ${box.height * 0.62}px sans-serif`;
  const padX = Math.max(2, box.height * 0.28);
  const w = Math.max(box.height, Math.ceil(ctx.measureText(text).width) + padX * 2);
  const left = box.left + box.width - w; // keep the right edge anchored
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(left, box.top, w, box.height);
  ctx.strokeStyle = actionColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(left, box.top, w, box.height);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const yMid = box.top + box.height / 2;
  let x = left + padX;
  const aStr = String(actions);
  ctx.fillStyle = actionColor;
  ctx.fillText(aStr, x, yMid);
  x += ctx.measureText(aStr).width;
  ctx.fillStyle = moveColor;
  ctx.fillText(':', x, yMid);
  x += ctx.measureText(':').width;
  ctx.fillText(String(mpShown), x, yMid);
  ctx.restore();
}

/**
 * Elevation badge in the token's top-left corner (drawn inside the token's
 * rotation, so it turns with the unit). `width`/`height` are the token box.
 */
function drawElevationBadge(
  ctx: CanvasRenderingContext2D,
  elevation: number,
  x: number, y: number,
  width: number, height: number,
  zoom: number,
) {
  const bw = width * 0.24; // 40% narrower than the old 0.4 box
  const bh = Math.max(12, height * 0.16);
  const bx = x - width / 2;
  const by = y - height / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = '#ffe08a';
  ctx.font = `bold ${Math.max(10, 11 * zoom)}px ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${elevation} ft`, bx + 4, by + 2);
  ctx.restore();
}

function drawBottomInfo(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  width: number, height: number,
  teamColor: string,
  dotColor: string,
  raceIconUrl?: string,
  unitTypeIconUrl?: string,
  customImageUrl?: string,
  baseMorale?: number,
  moraleModifier?: number,
  isHero?: boolean,
  ignoreMoraleChecks?: boolean,
  team?: string,
  preloadedImages?: Map<string, HTMLImageElement>
) {
  const infoY = cy + height / 6;
  const infoHeight = height / 3;

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(cx - width/2, infoY, width, infoHeight);

  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - width/2, infoY);
  ctx.lineTo(cx + width/2, infoY);
  ctx.stroke();

  const iconSize = Math.min(infoHeight * 0.7, width * 0.15);
  const iconY = infoY + (infoHeight - iconSize) / 2;

  const leftIcon = customImageUrl || raceIconUrl;
  if (leftIcon) {
    const img = preloadedImages?.get(leftIcon) || imageCache.get(leftIcon);
    if (img) {
      ctx.drawImage(img, cx - width/2 + 4, iconY, iconSize, iconSize);
    } else {
      loadImage(leftIcon).catch(() => {});
      ctx.fillStyle = '#888';
      ctx.fillRect(cx - width/2 + 4, iconY, iconSize, iconSize);
      ctx.fillStyle = '#FFF';
      ctx.font = `${iconSize * 0.5}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', cx - width/2 + 4 + iconSize/2, iconY + iconSize/2);
    }
  } else {
    ctx.fillStyle = '#888';
    ctx.fillRect(cx - width/2 + 4, iconY, iconSize, iconSize);
    ctx.fillStyle = '#FFF';
    ctx.font = `${iconSize * 0.5}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx - width/2 + 4 + iconSize/2, iconY + iconSize/2);
  }

  if (unitTypeIconUrl) {
    const img = preloadedImages?.get(unitTypeIconUrl) || imageCache.get(unitTypeIconUrl);
    if (img) {
      ctx.drawImage(img, cx + width/2 - iconSize - 4, iconY, iconSize, iconSize);
    } else {
      loadImage(unitTypeIconUrl).catch(() => {});
      ctx.fillStyle = '#888';
      ctx.fillRect(cx + width/2 - iconSize - 4, iconY, iconSize, iconSize);
      ctx.fillStyle = '#FFF';
      ctx.font = `${iconSize * 0.5}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', cx + width/2 - iconSize/2 - 4, iconY + iconSize/2);
    }
  } else {
    ctx.fillStyle = '#888';
    ctx.fillRect(cx + width/2 - iconSize - 4, iconY, iconSize, iconSize);
    ctx.fillStyle = '#FFF';
    ctx.font = `${iconSize * 0.5}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx + width/2 - iconSize/2 - 4, iconY + iconSize/2);
  }

  if (!isHero && !ignoreMoraleChecks && baseMorale !== undefined && moraleModifier !== undefined) {
    const effectiveMorale = baseMorale + moraleModifier;
    const totalHearts = Math.max(0, Math.min(10, Math.max(baseMorale, effectiveMorale)));
    const heartsFilled = Math.max(0, Math.min(effectiveMorale, totalHearts));
    const baseHeartCount = Math.min(baseMorale, heartsFilled);
    const heartAreaLeft = cx - width * 0.25;
    const heartAreaRight = cx + width * 0.25;
    const heartAreaWidth = heartAreaRight - heartAreaLeft;
    const heartsPerRow = 5;
    const numRows = 2;
    let heartSize = Math.max(4, Math.min(heartAreaWidth / heartsPerRow, (infoHeight * 0.8) / numRows));
    heartSize *= 1.2;
    const totalHeartHeight = numRows * heartSize * 0.9;
    const verticalPadding = Math.max(0, (infoHeight * 0.8 - totalHeartHeight) / 2);
    const startX = heartAreaLeft + (heartAreaWidth - (heartsPerRow - 1) * heartSize) / 2;
    const startY = infoY + (infoHeight - totalHeartHeight) / 2 + verticalPadding;

    for (let i = 0; i < totalHearts; i++) {
      const row = Math.floor(i / heartsPerRow);
      const col = i % heartsPerRow;
      const hx = startX + col * heartSize;
      const hy = startY + row * heartSize * 0.6;
      if (i < heartsFilled) {
        const color = i < baseHeartCount ? '#FF4444' : '#FFD700';
        drawHeart(ctx, hx, hy, heartSize, color);
      } else {
        drawHeart(ctx, hx, hy, heartSize);
      }
    }
  }
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, fillColor?: string) {
  const s = size / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 10, s / 10);
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.bezierCurveTo(-6, -3, -10, 3, 0, 10);
  ctx.bezierCurveTo(10, 3, 6, -3, 0, 3);
  ctx.closePath();
  if (fillColor) {
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = fillColor === '#FF4444' ? '#CC2222' : '#CCB000';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#FF4444';
    ctx.lineWidth = 1;
    ctx.setLineDash([1, 1]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}