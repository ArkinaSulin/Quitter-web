# 18 — Map Structures

Authored map features — walls, archer spikes, gates, gate towers, watch towers —
split into a **template library** (authored once) and **placed instances** (on a
map), exactly like weapons/effects split authored vs placed.

> **Status.** Complete (migrations **093**–**095**): template library + editor,
> `enter_org_max` (authoring + movement gate), library and scenario authoring
> (`maps.structures` / `map_data.structures`, per-key `STRUCTURE` sub-steps),
> edge- and hex-structure attacks via **Shift + drop**, tower auras, scenario hex
> rendering, hex/edge **info tooltips**, structure **range bonuses**, and gate
> **open/close**. Only known gap: the AI planner ignores structure rules.

> **MP cost rule.** A hex structure has **no entry MP** — the move into its top uses
> the **base terrain** (`max(1, terrain, mp_cost effect)`). Structure cost is the
> **climb**: crossing a solid **edge** wall, or rising onto a higher **hex** structure,
> costs `round(Δft/10) × mp_climb_{up|down}` (per 10 ft, foot/mounted), which
> **replaces** the base. The crossed **edge overrides the hex**. A **negative**
> `mp_climb_*` is a hard block (shown as `-`). An open/broken door waives the rise
> (base step). The board prints the hex centre as the terrain/effect `foot/mounted`
> and each edge's **total** climb (`steps × rate`) as a faint (40% alpha) per-edge
> label at the HP font size: **edge** structures label both faces, **hex** structures
> label all 6 edges unless an edge structure overrides that edge; a level edge (equal
> top surface) and a free (`0/0`) climb draw no label.

## Template vs instance

| | Storage | Shape |
|---|---|---|
| **Template** | `map_structure_templates` table | `StructureTemplate` (`src/types/structure.ts`) |
| **Instance** | `maps.structures` jsonb (library); `scenarios.map_data.structures` snapshot | `{ templateId, template?, hp?, maxHp?, dt?, doorHp?, outside? }` |

**Every placed instance carries a `template` snapshot.** It is written at
placement time (Map Editor brush and the in-scenario Structure brush) and copied
into the scenario when a reusable map is assigned. The runtime template map is
built with `structureTemplatesWithSnapshots(structures, library)`, which overlays
those snapshots on the shared library, so a map keeps the rules a structure was
placed with even if the library template is later edited or deleted. Instances
placed before this change have no snapshot and fall back to the live library.
Re-place a structure (or use the instance editor for durability/AC/climb
overrides) when you want it to pick up new template rules.

Instances are keyed by anchor: `"q,r,dir"` for edges, `"q,r"` for hexes
(`src/packages/movement/lib/mapStructures.ts`). A placed instance may override the
template's durability and defence so the GM can drop a reinforced gate without
authoring a new template: **`maxHp`**, `hp`, `dt`, `doorHp`, **`ac`**, and the four
**climb costs** (`mpClimbUp/Down` + `mpMountedUp/Down`). Each template carries an
**AC** (default 10, migration **127**): an attacker must beat it
(`d20 + attackBonus >= ac`) with each attack to damage the structure (`13`). The
on-map `StructureEditModal` edits AC / Max HP / HP / Door HP / Elevation / the four
climb costs / modifiers; `instanceDoorMax` makes a null template door default to the
**instance's** max HP. On assign, edge structures are converted to the runtime
`Walls` shape via `structuresToWalls` (inside/outside mapped by `outside`, plus the
instance `ac`/`maxHp`) so the existing movement/combat/render model is untouched
until the scenario is migrated (Slice 3).

## Anchors

- **Edge** (`anchor='edge'`) — sits on the shared edge between two hexes.
  Directional, one face per side:
  - **Inside face (A)** / **Outside face (B)** — each has `block`,
    `meleeAc` / `rangedAc` (cover for the unit standing on that side). The crossing
    cost is the structure **climb** (`mp_climb_up/down` per 10 ft, below); faces no
    longer carry a flat `moveCost`.
  - `battlement` draws a crenellation (square wave) on the **outside** face; the
    amplitude is tied to the tooth width so the teeth read as squares.
  - `spikes` draws a triangle (sawtooth) wave — minima on the edge, peaks
    outward, at the battlement amplitude — e.g. **Archer's Stake**.
  - `barricade` (X marks), `sinWave` (magical wave) and **`ladder`** (a trapezoid
    ladder) are further edge decorations. `ladder` is **pure visual** — a pathway
    graphic with **no mechanic of its own**; the crossing cost is the edge's `mp_*`
    (see below). A ladder edge draws **only** the ladder (no base wall line).
  - **Ladder direction** leans toward the higher adjacent hex surface
    (`structureSurfaceAt`), or an instance's `ladderSide: 'a' | 'b'` override.
    Instance field is jsonb-only (no migration). The re-click flip (below) toggles
    `ladderSide`.
  - **Shared rendering**: `mapFeatureDraw.edgeStructureVisuals(...)` is the single
    source for the base line / battlement / barricade / sine-wave / ladder geometry,
    called by both `useCanvasDraw` (scenario) and `MapCanvas` (Map Editor) so the
    two canvases cannot diverge. **Both** draw hex-structure elevation badges at
    the hex's north vertex; **no** edge elevation badge.
  - A placement's `outside` flip maps the template's inside/outside onto the
    canonical `a`/`b` sides — one control that swaps the directional stats and
    moves the battlement. Re-clicking a placed edge flips **`outside`** normally,
    but a **ladder** edge flips **`ladderSide`** only — the two-step workflow: place
    the wall, flip its face outward, then add the ladder and flip it.
- **Hex** (`anchor='hex'`) — occupies a whole hex:
  - `hexMoveCost` = extra MP to enter (`NULL` = normal).
  - `doorHp` = optional destructible door (`NULL` = no door). The door uses the
    template `dt`; damage resolves **door-first**, then the structure HP.

## Durability

`maxHp` (default **30**) and `dt` (damage threshold, default **15**): a single
hit **below** `dt` does nothing; **at or above** `dt` it deals full damage. Wood
templates use `dt` 15, stone 20. Non-destructible scenery is expressed as
`maxHp 0` in a future pass (today the columns are non-negative with a 30 default).

## Effect modifiers

The template's `modifiers` list is a standard `EffectModifier[]`
(`effects/effectTemplates.ts`). Every modifier is **oriented on the carrier** — the
occupant of a hex structure, the zone's hex, or the **inside** face of a wall.
The four attack-roll flags map to the four directions, with the carrier always
"in":

- `advantage` (in→out) — the occupant's own attacks take the higher of 2d20.
- `disadvantage` (in→out) — the occupant's own attacks take the lower.
- `grant_advantage` (out→in) — attacks from outside gain advantage.
- `grant_disadvantage` (out→in) — attacks from outside suffer disadvantage.
- `entry` — one-time damage when a unit enters (archer spikes alternative).
- `max_org_level_allowed` — **reusable gate**: only formations whose organization
  level is `≤ value` may enter. The same kind can be put on a ground zone.
- `ignore_climb` — **UNIT effect / GROUND-ZONE effect only** (retired for
  structures, migration **120**). It waives the elevation cost for the
  carrier/mover (`unitIgnoresClimb`). On a **structure**, a free climb is instead
  expressed by a **`mp_climb_*` of 0** — the edge climb is `round(height/10) × mp_climb_*`,
  so a `0` costs nothing (see *Climb = x MP per 10 ft*).

## Climb = `x` MP per 10 ft (as per DB), uniform for hex + edge

A structure's height is its **authored** `elevation` (default 10 ft; `0` =
low/decorative). **Climbing costs `round(height/10) × mp_climb_*`** — the template's
**MP per 10 ft**: an **edge** picks `_up`/`_down` by direction (`mp_climb_up` =
outside→inside, `mp_climb_down` = inside→outside), a **hex** picks ascend
(`mp_climb_up`) / descend (`mp_climb_down`); foot/mounted as authored. Columns are
**`NOT NULL DEFAULT 4`**; **`0` = free**; a negative = hard block. This is the
uniform rule for **hex and edge alike** (the old `height / 2.5` formula is retired).
A structure's **top has no entry MP** — the move onto it uses base terrain
(`max(1, terrain, mp_cost effect)`); a **rising** step instead costs the climb, which
**replaces** the base, and the crossed **edge overrides the hex**. Open/broken door
waives the rise. The value feeds the movement cost (`structureStepClimb` /
`makeCostOfHex`) and the climb action (`handleClimbMove`); an unaffordable climb
soft-confirms like a move. The wall's authored **height** also drives its
**line-of-sight blocking top** (`combat/lineOfSight.structuresBlockingLine`).

`structureClimbProfile` is the shared shape behind `structureStepClimb` and the
AI climb planner. It applies the same precedence: a closed edge wall on the
crossed edge supplies the height, per-10-ft up/down cost and outside direction;
otherwise the destination hex structure's rise is used. `currentElevation` lets a
hanging unit pay only the remaining steps at the wall's per-step rate. The AI
ignores an edge wall that shares an edge with a hex structure for **pathfinding**
(the structure owns the crossing), but the profile still uses that wall's stats
when the climb actually crosses the edge. The AI **climb-over** plan budgets the
ascending leg plus the far-side descent, each costed direction-relative via
`crossedEdgeClimbPerStep10` (so a ladder's descent is never charged the rampart's
rate).

> **Key note.** A structure spans elevation **0 (base) → X (top)**, so a "10-ft
> ladder" is **relative** — its 10-ft segments are 0→10, 10→20, … and the height
> decides how many there are. The **door is the exception**: it is always at
> elevation 0, so there is no segment ambiguity for it. An edge never contributes a
> walkable hex surface (`structureSurfaceAt` reads hex structures only).

## Elevation changes are edge-only

A grounded unit's elevation changes **only across an adjacent edge**. The drag-drop
branches on the **surface difference** (`handleUnitMove`):

> **Free-placement exception.** Unit Selector drops, Free Move and turn 0 open
> the **level chooser** when a hex has more than one valid home: structure top,
> door level (only an open/broken door), ground, a ship deck, or a friendly host
> unit (attach/ride). With one valid level it places directly. The chooser skips
> the Climb/Pass prompt and clears the level’s occupancy check; normal paid moves
> keep the edge-only rules below (including the door choice and climb cost).
> Flyers also get an **Air altitude** option. An occupied top does not block the
> inside/door slot, and vice versa.

> **Three occupancy layers.** A hex has a **standing slot per surface** (ground 0,
> structure top X) plus **one shared air slot**. `computeOccupiedHexes(...,
> surface)` counts only units at that exact elevation; `airOccupiedHexes(...,
> surfaceOf)` counts only actually-airborne units (`elevation > surfaceAt(hex)`),
> so a unit standing on a structure top no longer blocks a flyer, and a flyer no
> longer blocks the roof. A ground unit, a roof unit and a flyer can share a hex
> (the roof token is offset, the flyer is raised). This is what permits walking
> under a door while the roof is held, and **swooping a roof occupant** (the dive
> lands 10 ft above it, not at roof height).

- **`dest > origin`** → the climb action (`handleClimbMove`, `steps × mp_*` MP, may hang
  midway). The per-10-ft value comes from the **crossed edge structure** when one is on
  the edge (overrides the destination hex — mirrors `structureStepClimb`), else the
  destination hex structure.
- **`dest < origin`** → the **descent modal** (`pendingDescent`: Climb down / Drop /
  Cancel), its per-step likewise edge-overridden. Climb down costs `steps × mp_*` and may
  hang midway; Drop is a fall (`perTroopFallDamage`, `feather_fall` negates, refused on
  an occupied hex).

> **The crossed edge overrides in BOTH directions** (`crossedEdgeClimbPerStep10`).
> A ladder edge is costed from its own direction-relative `mp_*`, not from either
> hex structure. Example: a rampart authored at 4 MP / 10 ft with a 1 MP / 10 ft
> ladder edge - climbing down that 10-ft edge costs **1 MP**, not 4. The prompt,
> `handleClimbMove`, the climb-over descent and the AI planner all use this one
> helper; before it existed the prompt said 1 MP while the executor charged the
> rampart's 4 MP.
- **`dest == origin` + a freestanding edge wall** → the **climb-over** prompt (Climb over
  & climb down / Climb over & drop); crossing at `origin + edgeHeight`, fall distance
  `origin + edgeHeight − dest`. An unaffordable climb-down **holds at the top on the far
  hex** (`climbTo` set) rather than force-dropping. Resuming from that hold charges only
  the **remaining** up steps, and the descent charges only `newElevation − destSurface`
  (never the full wall twice).
- **`dest == origin`, no wall** → a plain move.

> **Landing clears the climb state.** Any action that lands a hanging/climbing
> unit - the GM **Lower to ground**, a **Drop**, a completed descent, a rout fall
> - must set `climbTo: null` together with the new elevation. `isClimbingUnit`
> reads `climbTo`, so a grounded unit that keeps it is still treated as on the
> wall and can only move to its old climb target. Example: Gnoll S was lowered
> to elevation 0 but stayed wall-bound because `climbTo` was not cleared.

**Walk paths never change elevation.** `makeBlockedEdge` takes the mover's
`surface`: a step whose destination surface (door-aware ground floor at ground, or
the structure top for a mover already on top) differs is **blocked** for that
path. Elevation changes are only the discrete climb/descent/fall actions. Two
same-height structure tops still form a normal 1 MP walk; a taller platform or a
drop to the ground is not a path step. This closes the "climb up a platform and
walk off the far side for 1 MP" exploit - the far ground hex is simply not
reachable through the platform. The drag preview still **highlights the adjacent
height-change hexes** as terminal steps (climb-up / climb-down cost, bounded by
all remaining actions), so the climb/descent affordance remains visible; those
terminal entries are never expanded, so nothing beyond the transition becomes
reachable.

**Leaving a wall (climb down).** While `climbTo` is set, the legal interactions
are:

- drop on the recorded climb target -> continue climbing up;
- the context menu **Climb down (N MP)** -> descend on its own hex (hovers one
  step short when the base is occupied by a friendly);
- drop on an **adjacent, empty hex whose surface is lower** -> climb down onto
  that hex, so a climber can get past a friendly standing directly under it;
- any other hex -> rejected as a horizontal wall move.

Both climb-down paths are priced from the same `climbDownQuote`: remaining
10-ft steps x the **ascent's** per-step rate (the crossed edge overrides the hex,
so a ladder stays 1 MP). A descent is **partial-allowed**: spend as many whole
steps as MP + convertible actions can buy, hang at the height reached, and set
`climbTo` to the destination so the next action finishes the descent. Only when
not even one 10-ft step is affordable is the action refused (menu disabled /
message with required vs available). No negative resources.

The climb-down action is offered for any **climbing/hanging** unit
(`isClimbingUnit`: `climbTo` set OR elevation above the hex surface), because a
unit can be elevated without a mid-climb marker - e.g. Air free placement, or a
structure destroyed under it. `climbTo` means "mid-climb", not "elevated".

`pass` (through a door at ground) requires a **real** door (`structureHasDoor`). Both the
ascent and the descent provoke archer reactions on completion and run the pursue gate (a
raised origin never provokes). Mounted units can't climb (Drop/Cancel only). A multi-hex
move whose destination surface differs from the origin is **refused** ("move onto/off the
edge first"). `rollFallDamage` (`movement/flying.ts`) is the shared d6/10 ft formula;
`perTroopFallDamage` multiplies it by the troop count.

## Attack type is kill-zone-aware

At adjacency (`dist ≤ 1`, vertical gap ≤ 10 ft) the weapon used depends on the
attacker standing in the **target's kill zone** (`isInKillZone(target, attacker.hex)`,
the target's front two hexes — Scattered/Routed have none):

- a **melee** weapon is melee (always);
- a **ranged** weapon fires at **point-blank unless in the kill zone**, where the
  melee fallback (draw melee weapon / Fists) runs;
- a **melee** weapon beyond adjacency cannot reach (`none`).

Symmetric for the defender (in the attacker's kill zone). `attackKind(...)` +
`canWeaponAttack(...)` (`combat/meleeFallback.ts`) are the shared source; the flyer/ground
drop pickers use them to enable/disable weapons. There is **no auto-dive** — a
combatant must position into range itself. Point-blank ranged still doesn't provoke
retaliation (the engine resolves one `isRanged` per exchange).

**Both climbs are SOFT-gated**, exactly like a move: a climb that needs more
MP/actions than the unit has raises the shared over-budget confirm
(`pendingMove.climb` → `handleClimbMove(..., overBudget = true)`, red warning,
`isMoveAffordable`/`isHeroMoveAffordable`); confirming lets MP/actions go negative,
cancelling does nothing. A **partly** affordable climb (≥1 step within MP +
remaining actions) is NOT over budget — it just climbs the affordable steps and
**hangs** (no prompt). The climb never hard-blocks.

The same four flags (plus `ac`, `range`, `block_attacks`, etc.) are shared with
unit effects and zones; `mode: 'melee' | 'ranged'` scopes them to one attack
type (absent = both).

### Example — inside-only, crossing-scoped

A wall's `advantage` (melee) lives on its **inside** face and applies **only to
an attack that crosses the wall**. An inside unit attacking another unit *also on
the inside* — a flanker adjacent on the same side — gets no benefit, because no
wall separates the two hexes. Likewise the **outside** attacker gains no flags
from the wall's inside face; it only ever suffers the inside face's `grant_*`
flags when it attacks across.

## Key files

- `supabase/migrations/093_map_structure_templates.sql` — caps, RLS, table, seeds.
- `supabase/migrations/094_map_structures.sql` — `maps.structures` (drops `maps.walls`).
- `supabase/migrations/095_structure_command_log.sql` — `STRUCTURE` per-key substep.
- `src/types/structure.ts` — `StructureTemplate` / `StructureInstance`.
- `src/packages/movement/lib/structureTemplates.ts` (+ test) — row mappers, sanitizers, defaults.
- `src/packages/movement/lib/mapStructures.ts` (+ test) — parse placed instances, `structuresToWalls`, auras, org gates.
- `src/packages/combat/lib/structureCombat.ts` (+ test) — hex reach + door-first resolution.
- `src/packages/infra/lib/structureTemplateCache.ts` — session cache of the template library.
- `src/components/StructureEditor/StructureEditor.tsx` — the editor page body.
- `src/components/StructureEditor/StructurePreview.tsx` — edge/hex preview with
  the battlement square-wave and a preview flip.
- `src/components/MapEditor/{MapEditor,MapCanvas}.tsx` — the Structures tab + canvas.
- `src/components/ScenarioMap/StructurePaintPanel.tsx` — in-scenario GM structure brush.
- `app/structure-editor/page.tsx` — route gated on
  `can_view_structure_editor` / `can_use_structure_editor`.
- `src/packages/effects/lib/effectTemplates.ts`, `src/components/EffectEditor/EffectModifierFields.tsx`,
  `src/packages/effects/lib/unitEffects.ts` — the `enter_org_max` modifier kind.

## Slice 3 — scenario-native structures (shipped)

`scenarios.map_data.structures` is the scenario's source of truth (the legacy
`map_data.walls` is no longer written). Edge structures are still converted to the
runtime `Walls` (`structuresToWalls`) so movement/combat/render are unchanged.

- **Command log**: a `STRUCTURE` sub-step merges **one** structure per change
  (`{ field:'structures', key, from, to }`; a null `to` deletes the key) via
  `apply_substeps` (migration **095**), so two concurrent structure edits can't
  clobber each other. `useGameEngine.setStructureLocal` applies the optimistic
  result; the `WALL` branch is retained only for historical commands.
- **In-scenario painting**: `StructurePaintPanel` (LeftPanel Map tab) mirrors the
  Map Editor — pick a template, click/drag to place on an edge or hex, click a
  placed edge again to flip its battlement (or, for a ladder edge, the ladder
  direction), edit HP/DT/door, right-click removes.
  These authoring writes go straight to `map_data.structures` (like terrain/zones).
- **Edge-structure attacks**: the Phase 2 drag-onto-the-edge attack now reads the
  derived `walls` and writes a `STRUCTURE` change back (destroyed = delete key).

## Slice 3b — `enter_org_max` movement gate (shipped)

Movement now honours `enter_org_max`: `world/mapGeometry.makeBlockedEdge` takes
`{ structures, templates, zones, orgLevel }` and blocks a step when the crossed
edge / destination hex carries a structure (or a ground zone on the destination)
whose `enter_org_max` is below the mover's organization level. Wired through the
player move path, the drag overlay, and reaction repositioning. Charges are still
blocked by any edge structure. The AI planner ignores it for v1.

## Slice 4 — hex structures (shipped)

- **Tower auras** (occupancy, `movement/mapStructures.structureAuraFlags`): a unit on a
  hex structure gains `advantage`/`disadvantage` (its own attacks) and
  `grant_advantage`/`grant_disadvantage` (attackers against it). Merged into the
  combat copies in `useCombatActions` as synthetic effects so the roll-mode reader
  applies them (no persisted effect, no END_TURN bookkeeping). The AI ignores them.
- **Edge-wall flags** (`movement/walls.WallFace.meleeRoll/rangedRoll` + `combat/unitCombat.wallRollFlags`):
  an edge structure's four flag modifiers are carried on its **inside** face only
  (`structuresToWalls`) and merged into the combat roll flags for whichever unit
  holds that face — so the inside unit gains `advantage`/`disadvantage` on its own
  attacks across the wall and the outside attacker gains/suffers the face's
  `grant_*`. `ac` is likewise inside-only (the outside unit never gets wall cover).
- **Door-first combat** (`combat/structureCombat.ts`): **Shift + drop** a unit on a
  gate/tower hex to attack it (a plain drop moves). No to-hit roll;
  the DT gates the blow; a standing door absorbs damage until destroyed, then the
  structure HP is exposed; **0 HP removes the instance** (edge and hex alike). A
  destroyed **hex** structure also clears every **edge structure on its 6 edges**
  (`edgeKeysAroundHex`) in the same command. A
  destroyed structure **collapses**: any unit on its top (and riders) falls — per-troop
  `floor(ft/10)`d6 each (`feather_fall` negates). 1 action + attack cap.
- **Removal & floats**: a structure removed in the editor leaves units floating; at any
  End Turn, non-flying units above their hex surface (`floatingUnits`) drop and take the
  same fall damage. **Climbers are exempt** — a hung climber (`climbTo` set) or one braced
  against a structure at/above its height (an adjacent hex structure or an edge structure
  on its own edge), e.g. after a "climb & attack" that leaves it at the wall top. A
  **rider whose host is killed/removed auto-detaches** (then falls if airborne & non-flying)
  — `routeUnit`/`hostLostHeroSteps`.
- **Rendering**: `useCanvasDraw` draws hex structures (black hex outline + artwork
  + HP badge, and a `door N`/`open` badge; tower HP above, door below).
- **Targeting filters & tooltips**: hold a modifier to filter targets (first
  pressed wins, read live) — **Shift / 1** = structure (all unit tokens hide; only
  walls/hex structures targetable), **Space / 2** = ground, **3** = air. In
  **structure** mode, hovering a **hex** shows a `MapInfoTooltip` (effects and hex
  structure, priority effect → structure; side by side) and hovering near an
  **edge** shows that barrier's own tooltip, with an enlarged edge hit-box; unit
  interaction (hover/menu/drag) is filtered by the active mode (see `15`). The old
  "attack vs move" target-picker is gone.
- **Deferred**: none — structure **range bonuses** and gate open/close state are
  now implemented (see "Range & gates" below).

## Range bonuses & gate state (shipped)

- **`range`** is a reusable effect modifier kind (label "Zone/structure: weapon
  range +/-"). `structureRangeBonus(hex, structures, templates)` sums the
  occupant's `range` modifiers; consumed in the attack range gate and the combat
  weapon bands (`useCombatActions`) and in reaction shots
  (`useReactionActions` + `findEligibleReactionArchers`). A watch tower's `range`
  bonus extends (or a negative shrinks) the occupant's reach and shifts the
  long-range disadvantage band. Authorable on zones too (not yet consumed from
  zones — structures only).
- **Gate open/close**: instances carry `open`. An open gate adds no entry MP
  (`structureHexMoveCost` skips it) and **bypasses its door** — attacks hit the
  structure HP directly (`resolveHexStructureAttack` treats it as doorless).
  Closed gates keep their cost and door-first pool. Toggled by the GM in
  `StructurePaintPanel`; both canvases show an `open` badge instead of `door N`.
- **Still deferred**: AI ignores structure auras / range / gates (v1).

## Slice 2 — library authoring (shipped)

`maps.structures` (migration **094**; `maps.walls` dropped) with a **Structures**
tab in the Map Editor:

- Template palette (list from `map_structure_templates`); arm a template, then
  click/drag to place. Edge templates paint on the nearest edge; hex templates
  paint the hex.
- Clicking an already-placed edge structure selects it; clicking it **again**
  flips its battlement (`outside`) — or, for a **ladder** edge, flips only the
  ladder direction (`ladderSide`) instead.
- Selected-instance editor: Max HP / DT overrides (blank = template default),
  Door HP for hex structures with a door, the battlement-side Flip, and Remove.
- `MapCanvas` renders edge segments (styled by block/cost, with the battlement
  square-wave on the outside) and hex structures (colour tint + artwork + HP
  badge); move-cost numbers are drawn on the edge per face.
- `assignMap` snapshots structures into `map_data.structures`; the runtime derives
  `walls` continuously from structures (Slice 3).

## Slice 4 — direction/locomotion movement, two-pool durability (migration 099)

The template is now direction-relative and locomotion-aware; the authored A/B
faces and `hex_move_cost` are gone:

- **Movement (current)**: `mp_climb_up/down` + `mp_mounted_up/down` are the MP **per
  10 ft climb** (ascend/descend; `NOT NULL DEFAULT 4`, `0` = free, negative = hard
  block) — NOT an entry cost. See *Climb = x MP per 10 ft*. (Historic layout: these
  began as flat directional crossing costs `_in`/`_out`; migrations 120–121 retired the
  `ignore_climb` structure modifier and renamed the columns.) Inside/outside is chosen
  when the structure is placed (instance `outside`), not authored.
- **Durability is two pools damaged SIMULTANEOUSLY**: `max_hp` gates **modifiers**
  (`<= 0` = destroyed → the instance is removed) and `door_hp` is a second
  damageable pool. `0 <= door_hp <= max_hp`; `door_hp` defaults to `max_hp`. DT
  still gates each blow.
- **Passage - a closed door is not a ground passage.** An **open/broken** door
  (`open` or `door_hp <= 0`) lets a unit walk through at the destination's ground
  cost. A **closed** door (`0 < door_hp < max_hp`, `open=false`) does not: the
  only crossing is to **climb** the structure at its per-10-ft climb cost (up and
  down for a climb-over). A door is not an extra lock/HP gate on the climb: the
  structure can always be climbed at climb MP and destroyed normally. Ground
  pathfinding (manual drag preview/execution, AI, rout) must therefore not treat a
  closed door as a walkable step (`crossedClosedDoorBetween`); open/broken doors
  and doorless stairs/ladders remain passable. The unified decision tree = **a
  negative `mp_*` (per locomotion) is the only hard movement gate** (hex:
  `structureHexBlocked`; edge: `isBlockedEdge`), plus a `block` face for magic
  walls and occupancy; the `door_hp` pool determines whether the doorway is open.
  Charges are gated by a 2+ MP crossing, a closed door, and enemy threat hexes
  (`07`).

- **Door state is INSTANCE-relative** (`structureDoorState`): damage reduces BOTH
  `door_hp` and `hp` together, so `noDoor = doorNow >= hpNow` (equality survives
  equal damage — comparing to the *template* max would falsely create a door once a
  no-door structure is damaged); `hasDoor = doorNow < hpNow`; `intact = 0 < doorNow
  < hpNow`; `openOrBroken = open || doorNow <= 0`.
- **Crossing cost** (base when the door is open/broken, else the structure MP):
  | Surface | no door / intact | open or broken |
  |---|---|---|
  | Hex entry | structure MP (`mp_*_in`; `null` → base) | base hex MP |
  | Edge crossing | wall face MP (`mp_*`) | no wall cost → destination (inside) hex MP |
- **Pass-through (hex structures, doors only):** while `hpNow > 0`, a unit may
  **traverse** a hex-structure hex **even when occupied** by an enemy — without
  stopping — **only if the structure has a door and it is open/broken**
  (`hasDoor && openOrBroken`). Otherwise the normal occupancy rule holds (**no
  stacking**). `computeReachableMap` takes a `passThrough` set (`doorPassThroughHexes`)
  that may be walked but is never returned as a destination. Not applicable to edges.
- **Door control** (dynamic, own-turn): the DM always; otherwise the owner of the
  unit on the **door hex** (hex structure = its hex; edge = the **inside** hex,
  opposite `outside`), via `canControlUnit`. Only an **intact** door is toggleable;
  others are gated. The toggle rides the command log (a `STRUCTURE` sub-step), so it
  is undoable/broadcast. Non-GM sees a restricted modal (door Open/Close only).
- **Modifiers are one list** with an optional `mode: 'melee' | 'ranged'` (absent =
  both) on the attack-distance kinds (`ac`, `advantage`/`disadvantage`/`grant_*`).
  Cover AC is expressed as `ac` modifiers. `range` (occupant aura) and
  `enter_org_max` (pass-through gate) ignore `mode`. The shared
  `EffectModifierFields` row shows a compact `Both / Melee / Ranged` dropdown, in
  both the Effect Editor and the Structure Editor.
- **Charges** are disabled by any barrier crossing at 2+ MP: *"any hex with MP
  cost 2+ will disable charge"* (`makeChargeBlockedEdge`).
- **In-scenario editing**: **Shift + double-click** a placed structure opens
  `StructureEditModal` (HP, door HP, gate open, outside side, the instance's
  modifier override seeded from the template). Elevation (authored height, step
  10 ft) is editable for **edge** and **hex** structures alike (see *Edge climb*).
  The edge hit test is unified at `movement.EDGE_HIT_RATIO` (`0.3 × hex size`) —
  shared by the hover tooltip, the drag-onto-edge attack and this edit. The tooltip
  and the double-click resolve the **edge first** (falling back to the hex structure),
  so the Shift-held hover cap marks exactly the edge the double-click will select.
- **Color**: `color` is authored as a wood/stone tint (used for the palette swatch;
  full `source-atop` texture tinting is a follow-up).
- **Data**: migration 099 wipes every placed instance and reseeds the 9 presets in
  the new shape.
