// src/components/TokenRenderer/tokenUtils.ts

import { Unit } from '@/types/gameProtocol';

// ---- Team definitions ----
export const TEAM_COLORS = {
  blue: '#0072B2',
  yellow: '#F0E442',
  violet: '#CC79A7',
  black: '#333333',
  orange: '#D55E00',
  green: '#009E73',
} as const;

export type Team = keyof typeof TEAM_COLORS;

export const TEAMS = Object.keys(TEAM_COLORS) as Team[];

export const TEAM_SHAPES: Record<Team, string> = {
  blue: 'circle',
  yellow: 'triangle',
  violet: 'star',
  black: 'square',
  orange: 'diamond',
  green: 'cross',
};

// ---- Formation configuration ----
export interface FormationConfig {
  dotsPerRow: number;
  rowSpacing: number;
  isMounted: boolean;
  triangleWidthMultiplier: number;
  triangleHeightMultiplier: number;
  scatteredLayout: 'random' | 'circle';
}

export function getFormationConfig(
  formation: string,
  isMounted: boolean,
  troopScale: number = 100,
  visualDotsPerRow?: number,
): FormationConfig {
  let baseRows = 10;

  if (troopScale >= 400) {
    baseRows = 1;
  } else if (troopScale >= 300) {
    baseRows = Math.floor(baseRows / 3);
  } else if (troopScale >= 200) {
    baseRows = Math.floor(baseRows / 2);
  }

  // Determine effective formation - mounted Phalanx/Shield Wall become Routed
  let effectiveFormation = formation;
  if (isMounted && (formation === 'Phalanx' || formation === 'Shield Wall')) {
    effectiveFormation = 'Routed';
  }

  // Scatter layout depends on formation, not on row capacity - preserve it even
  // when visualDotsPerRow comes from the DB (mounted Scattered = circle, else random).
  let scatteredLayout: 'random' | 'circle' = 'random';
  if (isMounted && effectiveFormation === 'Scattered') {
    scatteredLayout = 'circle';
  }

  // If visualDotsPerRow provided from DB, use it directly (skip hardcoded logic).
  // Formation-specific row spacing is still honored - Phalanx/Shield Wall pack
  // their ranks close together (nearly touching), everything else spreads 2.0.
  if (visualDotsPerRow !== undefined) {
    let rowSpacing = 2.0;
    if (effectiveFormation === 'Phalanx' || effectiveFormation === 'Shield Wall') {
      rowSpacing = 1.0;
    }
    return {
      dotsPerRow: Math.max(1, visualDotsPerRow),
      rowSpacing,
      isMounted,
      triangleWidthMultiplier: 1.3,
      triangleHeightMultiplier: (5 / 3) * 1.3,
      scatteredLayout,
    };
  }

  let dotsPerRow = baseRows;
  let rowSpacing = 2.0;
  let triangleWidthMultiplier = 1.3;
  let triangleHeightMultiplier = (5 / 3) * triangleWidthMultiplier;

  if (isMounted) {
    if (effectiveFormation === 'Scattered') {
      scatteredLayout = 'circle';
      dotsPerRow = Math.min(Math.floor(baseRows / 2), 10);
    } else if (effectiveFormation === 'Routed') {
      scatteredLayout = 'random';
      dotsPerRow = Math.floor(baseRows / 2);
    }
  }

  // Apply formation-specific dotsPerRow for both mounted and foot
  if (!isMounted || (effectiveFormation !== 'Scattered' && effectiveFormation !== 'Routed')) {
    switch (effectiveFormation) {
      case 'Open Order':
        dotsPerRow = baseRows;
        rowSpacing = 2.0;
        break;
      case 'Close Order':
        dotsPerRow = baseRows * 2;
        rowSpacing = 2.0;
        break;
      case 'Phalanx':
        dotsPerRow = baseRows * 2;
        rowSpacing = 1.0;
        break;
      case 'Shield Wall':
        dotsPerRow = baseRows * 2;
        rowSpacing = 1.0;
        break;
      case 'Scattered':
      case 'Routed':
        dotsPerRow = baseRows;
        rowSpacing = 2.0;
        break;
      default:
        dotsPerRow = baseRows;
        rowSpacing = 2.0;
    }
  }

  return {
    dotsPerRow: Math.max(1, dotsPerRow),
    rowSpacing,
    isMounted,
    triangleWidthMultiplier,
    triangleHeightMultiplier,
    scatteredLayout,
  };
}

// ---- Color utilities ----
export function getDotColor(team: Team | string | undefined): string {
  if (!team || !TEAM_COLORS[team as Team]) {
    return '#000000';
  }
  if (team === 'violet' || team === 'orange') return '#000000';
  const bg = TEAM_COLORS[team as Team];
  const luminance = getLuminance(bg);
  return luminance > 0.6 ? '#000000' : '#FFFFFF';
}

function getLuminance(hex: string): number {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) {
    return 0.5;
  }
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// ---- Random helpers ----
export function seededRandom(seed: number): () => number {
  return function () {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
}

// ---- Dot position generation ----
export interface DotLayoutOverride {
  /** Keep default (uncompressed) row spacing even when the rows overflow the band. Default true. */
  fitVertical?: boolean;
  /** Override the top bound of the troop band (fraction of tokenHeight). */
  top?: number;
  /** Override the bottom bound of the troop band (fraction of tokenHeight). */
  bottom?: number;
}

export function generateDotPositions(
  troopCount: number,
  maxTroopCount: number,
  formation: string,
  isMounted: boolean,
  tokenWidth: number,
  tokenHeight: number,
  dotRadius: number,
  troopScale: number,
  seed: number = 42,
  visualDotsPerRow?: number,
  chargeStagger: boolean = false,
  layout?: DotLayoutOverride,
): Array<{ x: number; y: number; isDead: boolean; direction?: number }> {
  // Determine effective formation for layout
  let effectiveFormation = formation;
  if (isMounted && (formation === 'Phalanx' || formation === 'Shield Wall')) {
    effectiveFormation = 'Routed';
  }

  const config = getFormationConfig(effectiveFormation, isMounted, troopScale, visualDotsPerRow);
  const random = seededRandom(seed);

  const topStart = tokenHeight * (layout?.top ?? 0.08);
  const topEnd = tokenHeight * (layout?.bottom ?? 0.667);
  const availableHeight = topEnd - topStart;
  const padding = dotRadius * 0.5;

  // A charging LOOSE unit (Scattered/Routed) forms a forward triangle instead of
  // its scattered blob. (A charging FORMED unit uses the chevron below - loose
  // formations return here, so they never reach it.)
  if (chargeStagger && (effectiveFormation === 'Scattered' || effectiveFormation === 'Routed')) {
    return generateTrianglePositions(troopCount, maxTroopCount, tokenWidth, topStart, topEnd, dotRadius);
  }

  // Routed mounted: random layout
  if (effectiveFormation === 'Routed' && isMounted && config.scatteredLayout === 'random') {
    return generateRandomPositions(
      troopCount,
      maxTroopCount,
      tokenWidth,
      topStart,
      topEnd,
      dotRadius,
      padding,
      random,
      isMounted
    );
  }

  // Scattered mounted: circle layout
  if (effectiveFormation === 'Scattered' && isMounted && config.scatteredLayout === 'circle') {
    return generateCirclePositions(
      troopCount,
      maxTroopCount,
      tokenWidth,
      topStart,
      topEnd,
      dotRadius,
      padding,
      random,
      isMounted
    );
  }

  // Scattered/Routed for foot: random distribution
  if (effectiveFormation === 'Scattered' || effectiveFormation === 'Routed') {
    return generateScatteredPositions(
      troopCount,
      maxTroopCount,
      tokenWidth,
      topStart,
      topEnd,
      dotRadius,
      padding,
      random,
      isMounted
    );
  }

  // Regular formations
  const dotsPerRow = config.dotsPerRow;
  const rows = Math.ceil(maxTroopCount / dotsPerRow);
  let rowSpacing = dotRadius * 2 * config.rowSpacing;
  const totalHeight = rows * rowSpacing;
  if ((layout?.fitVertical ?? true) && totalHeight > availableHeight) {
    rowSpacing = availableHeight / rows;
    rowSpacing = Math.max(rowSpacing, dotRadius * 1.5);
  }

  const startY = topStart + dotRadius;
  const positions: Array<{ x: number; y: number; isDead: boolean }> = [];

  for (let row = 0; row < rows; row++) {
    const startIdx = row * dotsPerRow;
    const endIdx = Math.min(startIdx + dotsPerRow, maxTroopCount);
    const countInRow = endIdx - startIdx;
    const spacing = tokenWidth / (countInRow + 1);
    const y = startY + row * rowSpacing;

    let staggerOffset = 0;
    if (effectiveFormation === 'Phalanx' && !isMounted) {
      if (row === 0) staggerOffset = -dotRadius;
      else if (row === 1) staggerOffset = -dotRadius * 0.5;
      else if (row === 3) staggerOffset = dotRadius * 0.5;
    }

    for (let col = 0; col < countInRow; col++) {
      const i = startIdx + col;
      const isDead = i >= troopCount;
      const x = spacing + col * spacing + staggerOffset;
      positions.push({ x, y, isDead });
    }
  }

  // Charging FORMED units: shift the whole formation into a forward-tip chevron.
  // The center column rides up toward the token's forward (top) edge while columns
  // further outward drop progressively lower. Centered on the token's midline so
  // it works for odd and even column counts alike. (Loose Scattered/Routed units
  // already returned the forward triangle above.)
  if (chargeStagger) {
    const centerX = tokenWidth / 2;
    const halfSpan = tokenWidth / 2 - dotRadius;
    const amplitude = rowSpacing * 0.6;
    for (const pos of positions) {
      const frac = halfSpan > 0 ? Math.min(1, Math.abs(pos.x - centerX) / halfSpan) : 0;
      pos.y += -amplitude + amplitude * 2 * frac;
    }
  }

  return positions;
}

// ---- Internal helper functions ----
function generateRandomPositions(
  troopCount: number,
  maxTroopCount: number,
  tokenWidth: number,
  topStart: number,
  topEnd: number,
  dotRadius: number,
  padding: number,
  random: () => number,
  isMounted: boolean
): Array<{ x: number; y: number; isDead: boolean; direction?: number }> {
  const positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }> = [];
  const minDist = dotRadius * 2.5 + padding;

  const placeDot = (index: number, isDead: boolean) => {
    let attempts = 0;
    let placed = false;
    let x = padding + random() * (tokenWidth - 2 * padding);
    let y = topStart + padding + random() * (topEnd - topStart - 2 * padding);

    while (!placed && attempts < 200) {
      x = padding + random() * (tokenWidth - 2 * padding);
      y = topStart + padding + random() * (topEnd - topStart - 2 * padding);
      placed = true;
      for (const pos of positions) {
        const dx = pos.x - x;
        const dy = pos.y - y;
        if (dx * dx + dy * dy < minDist * minDist) {
          placed = false;
          break;
        }
      }
      attempts++;
    }

    if (!placed) {
      x = padding + random() * (tokenWidth - 2 * padding);
      y = topStart + padding + random() * (topEnd - topStart - 2 * padding);
    }

    const direction = random() * 2 * Math.PI;
    return { x, y, isDead, direction };
  };

  for (let i = troopCount; i < maxTroopCount; i++) {
    positions.push(placeDot(i, true));
  }
  for (let i = 0; i < troopCount; i++) {
    positions.push(placeDot(i, false));
  }

  return positions;
}

function generateCirclePositions(
  troopCount: number,
  maxTroopCount: number,
  tokenWidth: number,
  topStart: number,
  topEnd: number,
  dotRadius: number,
  padding: number,
  random: () => number,
  isMounted: boolean,
): Array<{ x: number; y: number; isDead: boolean; direction?: number }> {
  const positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }> = [];
  const count = Math.min(maxTroopCount, 40);
  const centerX = tokenWidth / 2;
  const centerY = (topStart + topEnd) / 2;
  const outerRadius = Math.min(tokenWidth, topEnd - topStart) * 0.50;

  // <= 20: 2 rings (outer 12, inner 8). > 20: 3 rings (outer 21, mid 13, inner 6).
  // Proportional radii = equal arc distance on every ring.
  const rings = count <= 20
    ? [
        { limit: 12, radius: outerRadius },
        { limit: 8, radius: outerRadius * 8 / 12 },
      ]
    : [
        { limit: 21, radius: outerRadius },
        { limit: 13, radius: outerRadius * 13 / 21 },
        { limit: 6, radius: outerRadius * 6 / 21 },
      ];

  let globalIdx = 0;
  for (const ring of rings) {
    const ringCount = Math.min(ring.limit, count - globalIdx);
    if (ringCount <= 0) break;

    const angleOffset = random() * 2 * Math.PI;

    for (let i = 0; i < ringCount; i++) {
      const isDead = globalIdx >= troopCount;
      const angle = angleOffset + (i / ringCount) * 2 * Math.PI;
      const x = centerX + ring.radius * Math.cos(angle);
      const y = centerY + ring.radius * Math.sin(angle);
      const direction = Math.atan2(y - centerY, x - centerX) + Math.PI;
      positions.push({ x, y, isDead, direction });
      globalIdx++;
    }
  }

  return positions;
}

/** Live troops of a charging LOOSE unit: a forward (apex-up) triangle - one dot
 *  on the top row, growing one wider per row down to the base. Deterministic so
 *  the shape is stable across frames (no scatter seed needed). */
function generateTrianglePositions(
  troopCount: number,
  maxTroopCount: number,
  tokenWidth: number,
  topStart: number,
  topEnd: number,
  dotRadius: number,
): Array<{ x: number; y: number; isDead: boolean; direction?: number }> {
  const positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }> = [];
  const count = Math.min(maxTroopCount, 40);
  if (count <= 0) return positions;

  // Rows grow 1, 2, 3, ... so a triangular number covers `count`.
  const rows = Math.max(1, Math.round((Math.sqrt(8 * count + 1) - 1) / 2));
  const centerX = tokenWidth / 2;
  const maxRowWidth = Math.max(0, tokenWidth - dotRadius * 2);
  const step = rows > 1 ? maxRowWidth / rows : 0;
  const yTop = topStart + dotRadius;
  const yBottom = topEnd - dotRadius;
  const yStep = rows > 1 ? (yBottom - yTop) / (rows - 1) : 0;

  let idx = 0;
  for (let row = 0; row < rows && idx < count; row++) {
    const slots = row + 1;
    const countInRow = Math.min(slots, count - idx);
    const y = yTop + row * yStep;
    for (let col = 0; col < countInRow; col++) {
      const x = centerX + (col - (countInRow - 1) / 2) * step;
      positions.push({ x, y, isDead: idx >= troopCount });
      idx++;
    }
  }

  return positions;
}

function generateScatteredPositions(
  troopCount: number,
  maxTroopCount: number,
  tokenWidth: number,
  topStart: number,
  topEnd: number,
  dotRadius: number,
  padding: number,
  random: () => number,
  isMounted: boolean
): Array<{ x: number; y: number; isDead: boolean; direction?: number }> {
  const positions: Array<{ x: number; y: number; isDead: boolean; direction?: number }> = [];
  const minDist = dotRadius * 2 + padding;
  const maxAttempts = 200;

  const placeDot = (index: number, isDead: boolean) => {
    let attempts = 0;
    let placed = false;
    let x = padding + random() * (tokenWidth - 2 * padding);
    let y = topStart + padding + random() * (topEnd - topStart - 2 * padding);

    while (!placed && attempts < maxAttempts) {
      x = padding + random() * (tokenWidth - 2 * padding);
      y = topStart + padding + random() * (topEnd - topStart - 2 * padding);
      placed = true;
      for (const pos of positions) {
        const dx = pos.x - x;
        const dy = pos.y - y;
        if (dx * dx + dy * dy < minDist * minDist) {
          placed = false;
          break;
        }
      }
      attempts++;
    }

    if (!placed) {
      x = padding + random() * (tokenWidth - 2 * padding);
      y = topStart + padding + random() * (topEnd - topStart - 2 * padding);
    }

    return { x, y, isDead, direction: isMounted ? random() * 2 * Math.PI : undefined };
  };

  for (let i = troopCount; i < maxTroopCount; i++) {
    positions.push(placeDot(i, true));
  }
  for (let i = 0; i < troopCount; i++) {
    positions.push(placeDot(i, false));
  }

  return positions;
}