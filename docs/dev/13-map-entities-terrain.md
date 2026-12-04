# 13 — Maps, Terrain & `map_data`

## Two layers of "map"

1. **Map Library** (`maps` table, migration 074): reusable, *authored* boards.
   Each row: `name`, `description`, `image_url` (from the `map_images`
   storage bucket), `offset_x/y`, `scale`, `grid_radius`, `structures` jsonb
   (migration 094), and `hex_effects` jsonb — authored per-hex effects (one
   `map_effect_templates` ref per hex; see "Authored map effects"). The standalone
   `terrain_costs` layer was **removed** (migration 101).
2. **Scenario copy** (`scenario_runtime_map_data`): a live scenario's composite
   board. It holds several layers merged together and persisted as one blob:
   - `backgroundConfig` (image url + offset + scale + grid radius),
   - `groundEffects` (see `10`; includes the map's authored effects, permanent),
   - `structures` (see `18`),
   - `mapId` (provenance — which Map Library board it was snapshotted from).

   The table is **not** realtime-published. `scenarios.map_data_version` is the
   lightweight change signal: a write to this table bumps the version and every
   client fetches the payload once. This keeps turn/settings updates from
   broadcasting the full map JSON.

`persistMapData` always **merges all layers** so no writer drops another.

> **MP cost rule.** A hex's centre cost is the **base terrain** (`max(1, terrain,
> mp_cost effect)`); a hex structure has **no entry MP**. Structure cost is the
> **climb** — a rising step onto/over a structure costs
> `round(Δft/10) × mp_climb_up/down` (foot/mounted, `NOT NULL DEFAULT 4`) and
> **replaces** the base; the crossed **edge overrides the hex**; a negative is a hard
> block. An open/broken door waives the rise (base step). The board prints the hex
> centre as the terrain/effect cost and each edge's **total** climb (`steps × rate`)
> as a faint 40%-alpha per-edge label at the HP font size (hex structures label all
> 6 edges; level or free edges are hidden).

## Authored map effects

The Map Editor's **Effects** tab paints one `map_effect_templates` ref per hex into
`maps.hex_effects` (`MapHexEffect { q, r, effectId }`). On assign,
`effects/mapEffects.expandHexEffects` turns each ref into **permanent** ground zones (one
per template modifier) snapshotted into `scenarios.map_data.groundEffects`.
`GroundEffect.permanent` zones never tick or expire (`effects/unitEffects.computeEndTurnEffects`
skips them), so the whole ground-effect runtime — stat/flag memberships, `range`,
`mp_cost`, `enter_org_max`, DoT/entry — applies to authored board effects.

## Terrain costs & movement

`terrain_costs` map `"q,r" → 0..9` (sanitized by `parseTerrainCosts`):
- **0 = free** entry (1 hop, no MP),
- **1 = default/clear**,
- **2–9 = difficult** — each costs that much MP to enter.

`computeReachableMap` takes a `costOfHex` (`terrainCostOf` clamps to 0) and
caps reach by **MP and by hex-count hops** — a 0-cost chain can't roam
unbounded (`07`). Charges cannot enter/pass cost > 1 hexes (they stay flat), and
are stopped by enemy threat hexes — enterable as a final step, never passed
through (`07`).

## Edge walls & barriers

A wall sits on the shared **edge** between two hexes (`src/packages/movement/lib/walls.ts`). Each
edge has two **faces** — one belongs to each of the two hexes — and a face can:
- **replace** the destination hex's terrain MP cost when crossing INTO that side
  (`movement/moveCost`), or be **impassable** (`block`);
- grant **melee AC** / **ranged AC** to the unit standing on that side when
  attacked across the edge.

Stored once, canonically, under the endpoint hex with the smaller `(q, r)` tuple,
keyed `"q,r,dir"` (dir = `HEX_DIRS` index) so the two neighbours can't desync.
Rendering: with the pointy-top layout, edge `dir` is the segment between hex
corners `dir` and `dir+1`.

- **Movement**: `computeReachableMap` / `computeChargeReachable` pass the
  *from*-hex to `costOfHex` (a wall face replaces terrain) and take an optional
  `blockedEdge` predicate. `world/mapGeometry.makeCostOfHex` / `makeBlockedEdge` /
  `makeChargeBlockedEdge` build these from the scenario's terrain + walls.
  Charges cannot cross ANY wall edge.
- **AC**: `resolveCombatSequence` takes an optional `walls`; the crossed face's
  melee/ranged AC is added to the defender. Adjacent edges are exact; ranged uses
  `primitives/hexLine` (`src/packages/primitives/lib/hexLine.ts`) to find the edge the shot enters through.
- **A wall is alive between attacks that cross it** — it is not a LoS blocker (yet).

## Editors

- **Standalone Map Editor** (`/map-editor`, `MapEditor/`): header (New/Delete/
  Main Menu), left panel with a maps list, an **Image** tab (map_images
  upload/list, name, offsets at 0.5% slider steps plus ± nudge buttons, scale,
  grid radius, description), a
  **Movement cost** tab (0–9 pen + legend), a **Structures** tab (see `18`):
  pick a structure template from the library, then click/drag to place it on an
  edge or hex; click a placed edge again to flip its battlement; the selected
  instance exposes Max HP / DT / Door HP / battlement-side + Remove; and an
  **Effects** tab: pick a zone-capable effect template, then click/drag hexes to
  paint a permanent effect (one per hex; click its own hex clears it).
  Click/drag paints every crossed hex; **right-click clears** to 1 MP. Every edit
  **debounce-autosaves** to `maps`. Canvas paints terrain shading + authored
  effect tints/markers + structure segments (with battlements) + hex structures +
  edge move-cost labels + hover-coordinate chip.
- **In-scenario Movement tab** (`TerrainPaintPanel` + `StructurePaintPanel`): the
  same 0–9 pen paints on the scenario copy, and the structure brush places
  barriers/towers live (pick a template, click an edge or hex); the GM keeps
  adjusting the map live at the table.


## Assigning a map to a scenario

ScenarioMap's Map tab = **MapPickerList** (assign/clear) above the retained
placement panel (`MapEditorPanel`). Assigning **snapshots** the chosen board
into `scenarios.map_data` (background keys + `terrainCosts` + `structures` +
`groundEffects` + `mapId` provenance), so the battle is independent of later edits
to the library board. Authored `hex_effects` are expanded into permanent
`groundEffects`. Edge structures are converted to the runtime `walls` shape via
`structuresToWalls` on assign, so movement/combat keep working. Access caps
(migration 074):
`can_view_map_editor` / `can_use_map_editor` (admin + dm) with matching
`user_has_access` cases and RLS on `maps` (read = view, write = use).
Migration **089** added `maps.walls`; **094** replaces it with `maps.structures`.

## Destructible structures (Phase 2)

A structure instance may carry `maxHp` / `hp` / `dt` (damage threshold). Authored
in the Structure Editor as template defaults, overridable per placed instance
(Structures tab + `StructurePaintPanel`: **Max HP** / **DT**); an authored `maxHp` with
no `hp` starts at full health. A segment with no `maxHp` is indestructible scenery.

**Attacking a structure is Shift + drop** (a plain drop just moves). The gesture is
the same for **edge** (walls/spikes) and **hex** (gates/towers) structures:
`useHexGrid.handleMouseUp` routes to `onAttackWall` / `onAttackStructure` when
`event.shiftKey` **and a destructible structure EXISTS there** (`canAttemptWallEdge`
/ `canAttemptStructure` — identity only, no range gate). An out-of-range Shift-drop
therefore still routes to the attack, which reports `cannot reach that
structure/barrier` (rather than silently falling through to a move); the
reach-gated `canAttackWallEdge` is used only for the drag-overlay hint. Shift also
hides unit/corpse tokens ("inspect mode"). Reach (`combat/wallCombat.wallAttackKind`) is
**melee** when the attacker stands on either edge hex **and faces the wall** within
its formation's attack arcs (see `08-combat` "Attack arcs"; normal formations must
face the wall, Scattered/Hero strike any side), else **ranged** when its weapon's
`maxRange` covers the nearer edge hex (ranged arcs apply). Each attack now rolls a
**to-hit** first — `d20 + attackBonus >= structure AC` (nat 1 misses, nat 20 hits;
the defender's `ac`, default 10, is edited in the Structure Editor's Durability
area and carried on the runtime `Wall`/template) — and a **miss deals nothing**.
Each hit lands the unit-combat **attack count**
(eligible attackers = row capacity × capacity multiplier, capped by troops, ×
weapon `numberOfAttacks`, plus a front-attached hero's volley) — DT gates **each
hit** (a roll **below** DT is shrugged; **at or above** deals full), surviving hits
are summed, and `applyWallDamage` / `resolveHexStructureAttack`
apply the total to the HP (and door) pool(s). Attacking costs **1 action** and
counts toward the attack cap (soft-confirmed when over), with no AGR/retaliation.
Under **verbose messages** the message is **chronological**:
`[attacked → to-hit → damage past DT] · [outcome] · [consequences]` — the to-hit
clause (`formatStructureToHit`, e.g. `3 attacks (d20 +5 vs AC 12: 7,18,20 → 2 hit)`)
and the dice clause
(`formatStructureAttackRolls`, e.g. `2 attacks {1d8 vs DT 5: 5,7 → 2 over DT, 12 damage}`)
are verbose-only, and a destroyed structure's collapse-fall notes come last
(`fell 10 ft — (1d6: 4) per troop × 20 = 80 HP (N troops lost)`). `hp <= 0` removes the segment.

Persistence rides the command log: the command is `ATTACK` with a **`STRUCTURE`**
sub-step (`{ field: 'structures', key, from, to }`), applied by `apply_substeps`
(migration **095**) as a per-key merge into `scenarios.map_data.structures` —
undo/redo/realtime/replay restore wall HP with the rest of the command.
`useGameEngine.setStructureLocal` paints the optimistic result.

## Authored effects on boards

`hex_effects` (per-hex authored effects on library boards) is **implemented** —
the Map Editor's Effects tab paints refs, expanded into permanent ground zones on
assign (see "Authored map effects"). Ground *effects* painted live in a scenario
already work (see `10`), and structures (see `18`) cover the edge/hex pass:
door-first combat, tower auras, Shift-drop structure attacks and `enter_org_max`
movement consumption are all shipped. The **hex/edge info tooltip**
(`MapInfoTooltip`) and inspect mode are described in `18`.

