// src/packages/morale/lib/routedRetreat.ts
// Pure decision logic for routed-unit retreat. A routed unit retreats AWAY from
// the threat, pushing through friendly org <= 1 units (scattering Open Order ones)
// until it reaches an empty hex outside enemy kill zones. Pursuit is handled by
// `pursuit.ts` / `zocDisengage.ts`; this file owns the retreat geometry only;
// integration (chained ROUT/MOVE/FORMATION commands) lives in the map layer.

import { Unit, AllianceGroup, Formation, Hex, hexDistance, getOrganizationLevel } from '@/types/gameProtocol';
import { MapStructures, Walls, crossedClosedDoorBetween, structureSurfaceAt } from '@/packages/movement';
import { StructureTemplate } from '@/types/structure';
import { HEX_DIRS, hexDirIndex, sameAlliance, isHostile } from '@/packages/primitives';
import { TerrainCosts, computeThreatHexes, makeBlockedEdge, makeCostOfHex } from '@/packages/world';

const key = (q: number, r: number) => `${q},${r}`;

export interface RoutContext {
  routed: Unit;
  units: Unit[];
  alliances: Record<string, AllianceGroup>;
  formationsMap: Record<string, Formation>;
  structures?: MapStructures;
  templates?: Record<string, StructureTemplate>;
  terrainCosts?: TerrainCosts;
  walls?: Walls;
  /** At most one friendly push-through per rout event. Defaults true. */
  allowPassThrough?: boolean;
  /** The attacker that caused the rout - the primary "away from" axis. */
  attacker?: Unit | null;
  /** The attacker's hex BEFORE a swoop landed it on the victim (the incoming
   *  direction the swoop lost). Preferred over `attacker.hex` when present. */
  attackerFrom?: Hex | null;
  /** Board bound for the walk (default 12). */
  gridRadius?: number;
  /** Injectable RNG for the stated random tie-breaks (tests). */
  rnd?: () => number;
}

export function neighborsOf(hex: Hex): Hex[] {
  return HEX_DIRS.map(d => ({ q: hex.q + d.q, r: hex.r + d.r, s: -hex.q - hex.r - d.q - d.r }));
}

/** Enemy zone-of-control hexes for the routed unit. */
export function enemyKillZone(ctx: RoutContext): Set<string> {
  return computeThreatHexes(ctx.units, ctx.routed.id, ctx.alliances, ctx.formationsMap, ctx.structures, ctx.templates);
}

export interface RoutPath {
  /** The empty, non-kill-zone hex the unit ends on (null = nowhere to go). */
  dest: Hex | null;
  /** Friendly OPEN ORDER unit ids scattered by being pushed through (path order). */
  scatters: string[];
  /** Every friendly unit id pushed through (path order). */
  through: string[];
  /** Hexes pushed through (excludes `dest`). */
  path: Hex[];
  /** Why the rout failed (when `dest` is null). */
  reason?: string;
}

type NeighborKind = 'empty' | 'hostile' | 'blocked' | 'pass';

interface NeighborInfo {
  dir: number;
  hex: Hex;
  kind: NeighborKind;
  unit?: Unit;
}

const opposite = (dir: number) => (dir + 3) % 6;

/** The neighbour direction pointing most directly AWAY from `towardHex`, or -1
 *  when `towardHex` is the SAME hex (no horizontal bearing - e.g. a flyer directly
 *  above a swoop victim). */
function awayDirFrom(pos: Hex, towardHex: Hex): number {
  const adj = hexDirIndex(pos, towardHex);
  if (adj >= 0) return opposite(adj); // an adjacent threat: exactly opposite
  const tq = towardHex.q - pos.q;
  const tr = towardHex.r - pos.r;
  if (tq === 0 && tr === 0) return -1; // same hex: no bearing to flee along
  let bestDir = 0;
  let bestDot = Infinity;
  let bestCross = Infinity;
  for (let d = 0; d < 6; d++) {
    const dir = HEX_DIRS[d];
    const dot = dir.q * tq + dir.r * tr;
    const cross = Math.abs(dir.q * tr - dir.r * tq);
    if (dot < bestDot || (dot === bestDot && cross < bestCross)) { bestDot = dot; bestCross = cross; bestDir = d; }
  }
  return bestDir;
}

/** The neighbour direction pointing away from the hostile MASS (their centroid),
 *  or -1 when every hostile is on `pos` (degenerate - nothing to flee). Using the
 *  centroid (rather than a summed-distance argmax) avoids defaulting to dir 0/east
 *  on a tie. */
function massAwayDir(pos: Hex, hostiles: Unit[]): number {
  if (hostiles.every(h => h.hex.q === pos.q && h.hex.r === pos.r)) return -1;
  let cq = 0;
  let cr = 0;
  for (const h of hostiles) { cq += h.hex.q; cr += h.hex.r; }
  const n = hostiles.length;
  return awayDirFrom(pos, { q: cq / n, r: cr / n, s: -(cq + cr) / n });
}

const randomDir = (ctx: RoutContext): number => Math.floor((ctx.rnd ?? Math.random)() * 6) % 6;

/**
 * The rout's "away" axis at `pos`: away from the swoop's LAUNCH hex (a swoop lands
 * the attacker on the victim, losing its incoming direction) -> else away from the
 * ATTACKER -> else (the attacker sits on the victim's hex, direction unknown) a
 * RANDOM direction -> else away from the NEAREST hostile -> else away from the
 * hostile MASS -> else a RANDOM direction.
 */
function awayDirection(pos: Hex, ctx: RoutContext, hostiles: Unit[]): number {
  if (ctx.attackerFrom) {
    const d = awayDirFrom(pos, ctx.attackerFrom);
    if (d >= 0) return d;
  }
  if (ctx.attacker && !ctx.attacker.isDeleted && (ctx.attacker.currentUnitHp ?? 1) > 0) {
    const d = awayDirFrom(pos, ctx.attacker.hex);
    if (d >= 0) return d;
    // A flyer directly overhead (attacker on the victim's hex) - its incoming
    // direction is unknown, so pick a random direction rather than the hostile mass.
    return randomDir(ctx);
  }
  if (hostiles.length > 0) {
    let nearestDist = Infinity;
    let nearest: Unit[] = [];
    for (const h of hostiles) {
      const d = hexDistance(pos, h.hex);
      if (d < nearestDist) { nearestDist = d; nearest = [h]; }
      else if (d === nearestDist) nearest.push(h);
    }
    if (nearest.length === 1) {
      const d = awayDirFrom(pos, nearest[0].hex);
      if (d >= 0) return d;
    }
    const m = massAwayDir(pos, hostiles);
    if (m >= 0) return m;
  }
  return randomDir(ctx);
}

/** Count hostiles adjacent to a hex (used for the flank / front tie-breaks). */
function hostilesAdjacent(hex: Hex, hostiles: Unit[]): number {
  return hostiles.reduce((n, h) => n + (hexDistance(hex, h.hex) === 1 ? 1 : 0), 0);
}

function classify(
  from: Hex,
  hex: Hex,
  kill: Set<string>,
  occ: Map<string, Unit>,
  ctx: RoutContext,
  stepOk: (from: Hex, to: Hex) => boolean,
): NeighborInfo['kind'] {
  const k = key(hex.q, hex.r);
  if (kill.has(k)) return 'blocked'; // hostile ZoC - an impossible route
  if (!stepOk(from, hex)) return 'blocked'; // >2 MP or hard-blocked
  const u = occ.get(k);
  if (!u) return 'empty';
  if (isHostile(u.team, ctx.routed.team, ctx.alliances)) return 'hostile';
  // A friendly with org >= 2 (Close Order and up) blocks; org <= 1 yields.
  return getOrganizationLevel(u.currentFormation) >= 2 ? 'blocked' : 'pass';
}

/**
 * Compute the routed unit's retreat, walking away from the threat.
 *
 * Per hop (neighbours ordered relative to the "away" axis: away=4, flanks 3/5,
 * hostile-side 2/6):
 *  1. hex 4 if it is an empty safe hex;
 *  2. else hex 3 or 5 (prefer the one NOT adjacent to a hostile; random tie);
 *  3. else push THROUGH a friendly org <= 1 (scattering an Open Order one);
 *  4. else hex 2 or 6 (fewest hostiles adjacent).
 * Stepping through a friendly repeats from the new hex - UNBOUNDED - until an
 * empty safe hex is reached (it may leave the grid, losing control).
 */
export function routRetreatPath(ctx: RoutContext): RoutPath {
  const rnd = ctx.rnd ?? Math.random;
  const kill = enemyKillZone(ctx);
  const occ = new Map<string, Unit>();
  for (const u of ctx.units) {
    if (u.isDeleted || u.id === ctx.routed.id) continue;
    occ.set(key(u.hex.q, u.hex.r), u);
  }
  const hostiles = ctx.units.filter(u => !u.isDeleted && (u.currentUnitHp ?? 0) > 0 && isHostile(u.team, ctx.routed.team, ctx.alliances));

  const isMounted = !!(ctx.routed.mountId || ctx.routed.mountName);
  const blockedEdge = makeBlockedEdge(ctx.walls, {
    structures: ctx.structures, templates: ctx.templates, isMounted,
    surface: structureSurfaceAt(ctx.routed.hex, ctx.structures, ctx.templates),
  });
  const costOfHex = makeCostOfHex(ctx.terrainCosts, ctx.walls, {
    structures: ctx.structures, templates: ctx.templates, isMounted,
  });
  const stepOk = (from: Hex, to: Hex): boolean => {
    if (blockedEdge?.(from.q, from.r, to.q, to.r)) return false;
    // A routed ground unit does not open closed doors: a CLOSED door on the
    // crossed edge or the destination hex is not a walkable step (open/broken
    // doors pass; doorless stairs/ladders keep their climb cost).
    if (crossedClosedDoorBetween(from, to, ctx.structures, ctx.templates)) return false;
    const cost = costOfHex(to.q, to.r, from.q, from.r);
    return Number.isFinite(cost) && cost <= 2;
  };
  const allowPassThrough = ctx.allowPassThrough !== false;

  const scatters: string[] = [];
  const through: string[] = [];
  const path: Hex[] = [];
  const visited = new Set<string>([key(ctx.routed.hex.q, ctx.routed.hex.r)]);
  let pos: Hex = { ...ctx.routed.hex };
  let pushed = false;

  for (let step = 0; step < 512; step++) {
    const away = awayDirection(pos, ctx, hostiles);
    // Order: away (4) -> AWAY-side flanks (3/5 = away+/-1) -> push-through -> the
    // attacker-side flanks (2/6 = away+/-2).
    const dirs = [away, (away + 1) % 6, (away + 5) % 6, (away + 2) % 6, (away + 4) % 6];
    const neigh = neighborsOf(pos);
    const info: NeighborInfo[] = dirs.map(d => ({ dir: d, hex: neigh[d], kind: classify(pos, neigh[d], kill, occ, ctx, stepOk), unit: occ.get(key(neigh[d].q, neigh[d].r)) }));
    const ok = (n: NeighborInfo) => !visited.has(key(n.hex.q, n.hex.r));

    // 1) away (4) empty-safe.
    if (info[0].kind === 'empty' && ok(info[0])) return { dest: info[0].hex, scatters, through, path };

    // 2) flanks (3/5) empty-safe - prefer not-hostile-adjacent, random tie.
    const flanks = [info[1], info[2]].filter(n => n.kind === 'empty' && ok(n));
    if (flanks.length === 2) {
      const c0 = hostilesAdjacent(flanks[0].hex, hostiles);
      const c1 = hostilesAdjacent(flanks[1].hex, hostiles);
      const chosen = c0 !== c1 ? (c0 < c1 ? flanks[0] : flanks[1]) : (rnd() < 0.5 ? flanks[0] : flanks[1]);
      return { dest: chosen.hex, scatters, through, path };
    }
    if (flanks.length === 1) return { dest: flanks[0].hex, scatters, through, path };

    // 3) push through a friendly org <= 1 (in away-first order).
    const pass = allowPassThrough && !pushed ? info.find(n => n.kind === 'pass' && ok(n)) : undefined;
    if (pass && pass.unit) {
      if (pass.unit.currentFormation === 'Open Order') scatters.push(pass.unit.id);
      through.push(pass.unit.id);
      path.push(pass.hex);
      visited.add(key(pass.hex.q, pass.hex.r));
      pos = pass.hex;
      pushed = true;
      continue;
    }

    // 4) hostile-side flanks (2/6) empty-safe - fewest hostiles adjacent.
    const fronts = [info[3], info[4]].filter(n => n.kind === 'empty' && ok(n));
    if (fronts.length >= 1) {
      fronts.sort((a, b) => hostilesAdjacent(a.hex, hostiles) - hostilesAdjacent(b.hex, hostiles));
      if (fronts.length === 2 && hostilesAdjacent(fronts[0].hex, hostiles) === hostilesAdjacent(fronts[1].hex, hostiles) && rnd() < 0.5) {
        return { dest: fronts[1].hex, scatters, through, path };
      }
      return { dest: fronts[0].hex, scatters, through, path };
    }

    return { dest: null, scatters, through, path, reason: 'every route is blocked by a hostile, an enemy kill zone, or a friendly Close Order+ unit' };
  }
  return { dest: null, scatters, through, path, reason: 'no route found' };
}
