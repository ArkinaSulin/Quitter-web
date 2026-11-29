# 15 — Token Rendering

Canvas rendering shared between the Scenario Map and editor previews.
Core: `src/components/TokenRenderer/drawToken.ts` (pure draw function),
`units/tokenUtils.ts` (layout math + colors), `TokenRenderer.tsx`/`TokenPreview.tsx`
(editor wrappers). The map draws tokens through `useCanvasDraw.customDraw`.

> **Board features (structures / effects) are shared too.** `src/components/shared/mapFeatureDraw.ts`
> is the single renderer for edge-structure geometry (`edgeStructureVisuals`), hex structures
> (`drawHexStructure`), effect marks (`drawEffectMark`) and every label style
> (`mapTextStyles`). Called by the scenario map, the Map Editor and the Structure Editor
> preview with a `unit` = screen-px-per-caller-unit (`1` screen, `zoom` world) so the HP /
> door / elevation labels scale identically everywhere.

## Geometry & palette

- Map tokens: `width = hexWidth × 1.6` (≈160), `height = width × 0.75`
  (4:3). Editor previews use independent w/h (also 4:3).
- **Team colors** (colorblind-safe): Blue `#0072B2`, Yellow `#F0E442`, Violet
  `#CC79A7`, Black `#333333`, Orange `#D55E00`, Green `#009E73`. Background =
  team color at 75% alpha (`…BF`); border full opacity.
- **Team shapes** overlay (grey `#999`, alpha per team): circle/triangle/star/
  square/diamond/cross. Heroes shift the shape left 30% so it peeks behind the
  portrait.
- **Alliance ring**: 4px stroke around the token in the alliance color
  (friendly blue / enemy orange / neutral grey).

## The three token types

1. **Army unit (foot)**: upper ⅔ shows troop **dots** (hollow = dead) laid out
   by formation (Open Order rows; Close/Phalanx/Shield Wall packed rows with
   pikes/shields drawn behind the front rank; Scattered random; Routed random
   + a **white flag**). Dot size scales with `sizeCategory × visualScale`.
2. **Mounted unit**: dots become **triangles** (3:5), mount must be ≥1 size
   larger than the rider; tight/loose layouts + Scattered circles.
   A **flying** unit (`flySpeed > 0`) draws each dot as a pointed spindle with a
   feathered wing on each side; in Scattered formation the dots keep the unit's
   facing (no per-dot heading) so the wings stay aligned with the unit.
3. **Hero**: portrait (custom → race icon), HP bar (`currentUnitHp/max` on the
   left 75%) + HP numbers, name at the bottom. No dots/hearts/formation.

## Charging silhouette

A charging token (`unit.isCharging`) changes shape to read the charge — the
rendering mirrors the game's loose/formed split (`00`, `07`):

- **Formed** units (mounted, foot, flying) — the troop layout shifts into a
  **forward-tip concave chevron** (`units/tokenUtils.generateDotPositions`
  `chargeStagger`: the center column rides up toward the forward edge, outer
  columns drop lower).
- **Loose** units (Scattered) — the troops form a **forward triangle** instead of
  their scatter blob (`generateTrianglePositions`: apex up, one wider per row).
- **Heroes** — the badge backing swaps its circle for a **forward triangle**
  (`drawToken.drawHeroSquareToken`); portrait / HP / name are unchanged.

Loose units (heroes, Scattered) have no facing, so the charge shape points
token-forward (north); the formed chevron likewise rides toward the token's
forward edge and rotates with `facing`.

## Lower third (units)

Left 25% race/portrait icon · right 25% unit-type/weapon icon · middle 50% =
up to **10 morale hearts** in 2 rows of 5: filled red up to `baseMorale`,
filled **gold** for boosted morale above base, hollow (dashed `[1,1]`) for
remaining capacity. `totalHearts = min(10, max(baseMorale, effectiveMorale))`.
Name runs flush along the bottom in white with a dark shadow.

## Battlefield state markers

- **Action + movement badge** (`drawActionMoveBadge`): a small box (unit:
  top-right above the info band; hero: above the HP bar, bottom-right) showing
  `"{actions}:{mp}"` (e.g. `2:4`). The action figure is white ≥2 / gold 1 / red 0;
  the movement figure is white ≥50% of the pool / gold <50% / red 0. The pool is
  ground MP, or the fly pool (FP) while a flyer is airborne (dynamic ground).
  Skips attached heroes and units without the field.
- **Elevation badge** (`drawElevationBadge`): a small box in the token's
  top-left showing `${elevation} ft` for an elevated unit. Drawn **inside the
  facing rotation** (so it turns with the token) and in `drawToken` itself, so
  the live canvas, the screenshot renderer, and the preview all agree. Skipped
  for attached heroes (`isAttached`).
- **Facing rotation**: the whole token rotates `facing × π/3` about its
  center. The rotation scope is `ctx.save()` → translate/rotate → draw →
  `restore()`, guaranteed synchronous: every `await`/image load happens before
  `save()`, and drawing uses sync cache lookups with fallback rects (no
  `.then()` inside the scope). `customDraw` awaits each `drawToken()` before
  the next unit so scopes never leak.
- **Attached heroes** draw half-size at the host's front/back hex vertex
  (`world/mapGeometry.getAttachedHeroPos`), with a highlight box on the currently
  active hero.
- **Elevated token offset** (`movement/flying.elevationOffset`, also used by hit-testing):
  NE 45°, constant by height — a **flyer** = a full hex radius; a **non-flyer**
  (an elevated ground unit or a climber) = a **quarter** hex radius. A climber
  points the offset toward its target hex.
- **Targeting filters** (`ScenarioMap.targetFilter`, held Shift/1 → `structure`,
  Space/2 → `ground`, 3 → `air`; first pressed wins, read live): the non-targetable
  unit tokens **hide** (`useCanvasDraw`, generalising the old Shift/Space hide) and
  the **dragged unit always stays visible**. In **air** mode the aerial offset is
  **cancelled** — elevated tokens draw at the hex centre, and an **attached hero /
  rider rides its host** at the same (cancelled) offset (matching `useHexGrid`'s hit
  box); **structure** mode skips every unit in `getUnitAtScreen`.
  Ground/air split by **raw elevation**. Corpse piles stay visible.
- **Reaction markers**: the acting archer gets an amber halo (`#f59e0b`); the
  mover it reacts to (the reaction **target**) gets concentric amber **target
  rings** (`drawTargetMarker`) on its token; hovering a unit tints its **own hex cyan**
  in addition to its red ZoC front-2.
- **Drag drop-target indicator** (one per drop, all in the DragGhost yellow
  `#facc15`): the **`DragGhost`** dashed oval follows the **mouse-over hitbox** —
  the hovered hex, or an **elevated token's** drawn offset (a ground unit, a
  structure, or an empty hex all resolve to the hex centre; `getUnitAtScreen` only
  returns an offset unit when the cursor is inside its offset token box). A
  **hex-structure** drop instead shows a yellow hex outline (`useCanvasDraw`) and a
  **wall-edge** drop a yellow edge cap, with the ghost suppressed — so the ghost and
  the structure/edge highlight never overlap. (`ScenarioMap.dragGhostPos`.)
- **Effect pips** render under tokens (buffs/debuffs present, `10`); corpse
  (HP ≤ 0, non-hero) = grayscaled; downed **hero** (HP ≤ 0) grayscales but
  stays interactable.
- **Fallen piles** (decorative, drawn under tokens): per-hex dots derived from
  the command log (`battle/corpseTracker.buildFallen`). Each dot matches the dead
  unit - team colour, **flyable = winged spindle**, mounted = acute triangle /
  foot = circle (flyable wins for flying mounts), radius from
  `sizeCategory`x`visualScale` and the live marker proportions. Mounted/flyer
  markers face a stable pseudo-random angle (`corpseDotAngle`, keyed by hex +
  slot) so piles do not look aligned. Scatter is deterministic and stable as the
  pile grows (radial density linear in distance out to `0.704` of `HEX_SIZE`, no
  cap).
- Routed is drawn from `currentFormation === 'Routed'` (white flag).

## Async image handling

`loadImage` (module-level cache) is exported for screenshot preloading;
`ScenarioMap` preloads every unique URL before the capture draw loop so the
first screenshot is complete. Bottom-info icons fall back to rectangles while
warming the cache.
