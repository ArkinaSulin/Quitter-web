# 16 — Archfar's Shipyard (ship builder)

> **Status: builder module only.** The ship *stats engine*, the editor
> (`/ship-editor`), and the shared renderer exist and are tested. **No ship
> entities, ship movement/combat, or sub-turn engine is implemented yet.**
> The old v8.1 design files were deleted; the mass-first model below is canonical.

## Data model & migrations

`src/types/ship.ts` defines armors/components/weapons and the `ShipTemplate`
rows. Migration 066 (schema) creates the `ship_*` template tables; 068 (RLS:
read `view_ship_editor`, write `ship_editor`), 069 (`ship_crews` roster), 070
(`extra_crew` → `crew_count`), **134 (mass-first overhaul)**, **135 (authored
crew quarters)**, **136 (Ship Editor v2 fields + `ship_images`)**,
**137 (catalog UUID + name)**, **138 (Ship Component Workshop fields + access)**,
**139 (merge accessories into components)**, **140 (cascade deletes + usage
lookups)**, **141 (catalog name titles)**, **142 (card DT, placements,
reinforcements)**, **143 (region-container deck layout + stable weapon rows)**,
**144 (24-ship master template set + derived crew cleanup)**, **145 (crew HP +
authored weekly cost)**, **146 (component card-combine flag)**, **147
(persisted weapon row order)**, **148 (ship image frame)**, **149
(mass-scaled weapon damage)**, and **150 (weapon firing arcs)** reshape the
model.

- 134 drops `ship_frames`, reshapes `ship_armors`, reseeds `ship_components`,
  and adds `total_mass`/`helm`/`command_bridge`/`reinforcement`.
- 135 adds `crew_quarters` (tons).
- 136 adds `image_url`, `weapon_capacity`, `atmospheric_speed`, and
  `damage_threshold` to `ship_templates`; `image_url`/`ac` to the catalog
  tables; a `hull` component row; and the public `ship_images` bucket.
- 137 aligns the ship catalogs with `unit_*`: `ship_components`,
  `ship_weapons`, `ship_accessories`, and `ship_armors` get UUID `id` primary
  keys and unique `name` columns; template/join FKs migrate to the UUIDs.
  `ship_templates` keeps its text id until the engine pass.
- 139 merges accessories into components: adds `ship_components.built_in`,
  copies every `ship_accessories` row with its UUID, renames the join table to
  `ship_template_components` + `component_id`, and drops `ship_accessories`.
  Optional components are just `ship_components` rows with `built_in = false`.
- 138 adds `ship_components.effect`, removes `weapon_large`, renames
  `weapon_small` → `weapon_capacity`, and changes `ship_weapons`:
  `mass` + `min_range` add; `range_std` → `range`; `range_dis` → `max_range`;
  `fire_cycle_rd` → `fire_cycle_step`; `mount` drops. It also adds the
  component-editor access caps and catalog RLS.
- 140 makes catalog deletes cascade to template selections and adds the
  `ship_component_usage` / `ship_weapon_usage` RPCs.
- 141 normalizes `ship_components.name` and `ship_weapons.name`: underscores
  become spaces, words are lower-case, and only the first letter is capitalized
  (`command_bridge` → `Command bridge`). Unique names stay enforced.
- 142 adds per-component/weapon `dt` (default 15) and stores
  `ship_templates.reinforcements` (card keys carrying a reinforcement).
- 143 replaces fixed deck cells with `ship_templates.deck_layout` (region
  containers: Bow/Port/Body/Starboard/Stern), drops `card_placements`, gives
  every `ship_template_weapons` row a stable UUID, and drops `mount_slot`.
- 144 removes the old template data, drops the derived `crew_count` and
  `passengers` columns, sets Sail crew to 0, and seeds the 24-ship master list.
- 145 adds authored `ship_crews.hp`, makes weekly `cost` required, and updates
  the crew stat defaults to `12-14-14-10-14-10`.
- 146 adds `ship_components.can_combine` (default true; Helm and Command bridge
  false) for per-unit vs aggregate cards. Weapons always use per-unit cards.
- 147 adds `ship_template_weapons.sort_order` for the manually ordered weapon
  child list.
- 148 adds `ship_templates.keel_length` (default 100 ft) and `image_offset_y`
  (default 0 ft) for the 7-hex ship-image preview.
- 149 adds `ship_weapons.damage_formula` for mass-scaled weapon damage.
- 150 adds `ship_templates.weapon_arcs` for per-card firing-arc overrides.
  **143–145 are applied; apply 146–150 in Supabase.**

Editor layout is 3 panels: template picker (left), summary + configuration table
(middle), and ship image + **Ship layout** card diagram + roster (right). The
sticky footer is Create/Save, Clone, Delete. The configuration table columns are
**Component / Input / Mass (ton) / Crew req. / Notes / Cost**; every row shows
its cost and the Total row sums them. All user-facing “tonnage” wording is
**mass**; the unit remains **ton**.

The summary frame is arranged in three rows: Ship Mass / Armor / HP / Damage
threshold; Cargo / Crew (min/full) / Food & water / Ship cost; Atmospheric
speed / Space Acceleration / Maneuver class / Weekly operation. **Food & water**
shows the endurance in days. A cargo simulation slider runs from
0 to max cargo and only changes the cargo load used for acceleration/MC; it never
changes cargo allocation, cost, or the saved cargo value. **Weekly operation
cost = round(0.4% × ship cost + roster weekly cost)**. The existing MC-by-speed
row and formula button stay at the bottom. Errors, success, over-mass, low-crew,
and over-capacity messages appear as a persistent centered stack in the title
bar; derived warnings disappear as soon as they no longer apply.

**Number-input width rule.** The standard number field is **3rem** (48 px),
which fits the 1.15rem native spinner plus 1-2 digits with the 0.25rem left
padding. Authored fields whose range reaches three digits (total mass, damage
threshold) use the `wide` variant (**4.5rem**) rather than a one-off width.
The rule lives on `.ship-num-input` / `.ship-num-input-wide` in
`app/globals.css`; wrappers cap at the same width (`max-w-12` for the standard
field). This covers the Ship Editor and the dry dock (same builder), so no
per-field width tweak is needed.

Weapons are edited in a child list under the **Weapon capacity** row. Each row
is one line: weapon select, amount, weapon cost, up/down arrows, remove. The
placement/direction is shown by the deck layout, so no direction column is
duplicated here, and the name select takes all the remaining width with the
numeric controls flush right (amount 3rem, cost 3.75rem). The amount keeps its
right edge fixed and shrinks from the left, so the freed width always goes to the
name select. The select options
are sorted alphabetically by weapon name; the rows themselves are manually
ordered with the arrows and persisted through `ship_template_weapons.sort_order`.
The list spans the configuration panel at full width and reflows with the
browser. Weapon mass is blocked from exceeding capacity, and capacity cannot be
lowered below the placed weapon mass. Every
purchased component/weapon automatically becomes a layout card; optional
components are not allocated separately. The right panel keeps the image, card
layout, and crew roster (no second weapon list).

The deck uses five **region containers**: Bow, Port, Body, Starboard, and Stern.
The initial deck is Bow 4 (reverse T: top center + 3 below), Port 4 (1 column),
Body 8 (four rows of 2), Starboard 4 (1 column), and Stern 3 (one row).
**Body is stored as an explicit array of rows** (`ShipDeckLayout.body:
ShipDeckSlot[][]`, 1–2 slots per row); the other regions stay flat and are
rendered in fixed-width rows. Addressable slot indices are row-major, so
drag/drop and the context menu keep one linear coordinate.
Slots are generic; drag a card onto an
empty slot to move it, or onto an occupied slot to swap. When every slot is full,
a new middle row is added above Stern: Port +1, Body +2 (preserving its two
columns), Starboard +1. Right-click a slot/card to open the deck context menu:
**Add slot** appends one empty slot to the bottom of the current region (a Body
half-row is filled back to two columns first); **Remove slot** deletes its
bottom-most empty slot down to the minimum: Bow 1 (center), Port 1, Starboard 1,
**Body 1 slot**, Stern 1. Occupied slots are never removed. In Body,
left-clicking an empty slot (or **Remove slot** on one) removes that exact slot;
right-clicking an occupied slot still trims the bottom-most empty. Row structure
is preserved: removing one slot from a 2-slot row leaves a centred 1-slot row
and later rows keep their shape; removing a lone row's slot deletes that row and
shifts later rows up. Justification: Body rows are two columns, so trimming the
slot under the cursor lets the DM shrink a specific row instead of always taking
the bottom one, and the stored row lengths keep a half-row from reflowing the
rows below it. Example: last Body row = two empty slots → remove the left (the
right centres) → remove the right (the row is gone, Body shrinks by one row).
Add slot always appends to the bottom. Default
placement puts weapons in Bow/Stern and other components in
Body/Port/Starboard. All regions share one card width track:
Port/Body/Starboard occupy 4 card columns in the middle, while Bow/Stern use 3
centered card columns, so the hull narrows naturally at the ends. Region borders
are inset rings (they do not reduce the card track), and when a Bow/Stern row
drops to 2 or 1 cards the row is centered and keeps the same card width. Legacy
6/5/10/5/6 layouts are reshaped on load; cards in removed slots are
re-placed.

Cards show name, mass boxes, `AC / DT`, and a crew list. The displayed AC and DT
are `max(ship value, component/weapon value)`; the ship AC is its armor AC and
the ship DT is the template's minimum. Armor and reinforcement do not get cards.
Cards grow to the tallest
card in the same row. Right-click a component/weapon card to assign/remove a
reinforcement (thick silvery border); the first hit destroys the reinforcement,
the next damages the component. The editor card crew list is a non-functional
preview using roster crew in layout order.

### Scenario Ship Selector

The ScenarioMap left panel has a GM-only **Ship Selector** tab between **Unit
Selector** and **Messages**. It lists every ship template (searchable by name or
role) with image, name, role, total mass, and build cost; hovering a row shows
the ship configuration (stats, armor, helm/bridge/sails/rudders/reinforcement,
weapons, optional components). The tab is visible to the GM even without shipyard
read access, in which case it shows the access message instead of the list.

Drag a ship row onto the map to place it. Placement is a presentation layer
stored in `scenarios.map_data.ships` (`PlacedShip`: template snapshot + hex), so
it persists and syncs through the existing `map_data` realtime path. Ship images
use the same scale as the Ship Editor preview: 50 ft per hex radius from
`keelLength`, with `imageOffsetY` moving the image up (positive) or down. Placed
ships draw beneath unit tokens and in screenshots. This pass is placement only:
moving/removing ships, selection, combat, and the ship engine are not included.

Weapon cards carry a small display-only firing-arc dial in the top-right: four
90° fan sectors, filled white for the arcs the weapon can target. The deck region
supplies the starting default (Bow→Bow, Port→Port, Starboard→Starboard,
Stern→Stern; Body starts at 360° with all four), but the maker has **total
freedom**: right-click a weapon card to open the large circular four-sector
compass (↑ Bow, ← Port, Starboard →, ↓ Stern) and toggle any sector on or off.
Defaults are not protected; any combination, including zero arcs, is allowed.

`ship_crews`: named/unnamed crew with level, authored HP, 6 stats, and required
weekly cost. New crew defaults are **HP = 10 + 7 × (level − 1)**, **weekly cost =
level² × 2 + 2**, and **Str-Dex-Con-Int-Wis-Cha = 12-14-14-10-14-10**. HP and cost
auto-follow their level defaults until the user edits them, then the authored
values are kept. Roster rows display a narrow leading **available-count**
column (2 digits) then `Name — Level N`. The count is the number of crew in that
grouped row (name + level + stats + cost); the editor has no station assignment,
so every editor crew is available. Hover shows HP, stats, and weekly cost.
The roster is the actual crew count;
it has no hard cap (the count and roster are unbounded — the Adjust Crew dialog's
slider grows past 50 and the `−`/`+` buttons never cap the high side). There is no
crew-capacity limit and no quarters capacity: crew sleep wherever there is space.
Food & water supply is the endurance limiter — see **Food & water** below. There is
no `crew_count` or `passengers` column: min/full crew are derived. Access caps (059):
`can_view_ship_editor` / `can_use_ship_editor` — both admin-only; Lobby's
Archfar's Shipyard button routes to `/ship-editor`.

**Food & water.** The Food & water quantity in the cargo manifest determines how
long the ship sustains its living crew: **200 person-days per ton** (1 ton = 5
crew × 40 days; dried food/water). The editor and ship window show
`Food & water: N days` in place of the old crew-capacity readout (amber at ≤7,
red at 0). The template tooltip uses the design full crew; the editor uses the
roster; the scenario uses living crew + boarded heroes. There is no daily
consumption tick: food/water is reduced when a cargo hit destroys supplies (combat
time). Migration 167 seeds `ceil(full crew / 10)` tons of Food & water per
template (≈20 days at full crew).

**Cargo manifest.** A compact frame below the crew reserve roster holds
`{ name, category, quantity }` lines. The header has **Cargo** / **manifest** on
two lines on the left, the **used / total capacity** fraction centred between the
title and the button, and **+ Add cargo** on the top right in the same style as
**+ Add crew** / **+ Add component** / **+ Add weapon**; in a read-only preview
the button stays visible but disabled. There is no separate full-width add row.
The list shows the **name only**; the category lives in the Add/Edit dialog and
the name's hover title, which keeps the fixed-width Ship Window readable. **Qty**
shows the number without its unit (the unit is in the dialog and the Qty hover
title). Quantities use the category unit:
**Food & water** = person-days, **Ship repair kit** = kits (0.1 ton each),
**Ammunition** / **General cargo** / **Mission cargo** = tons. Every line has its
own name and category, so multiple lines can share a category (e.g. **Ore** and
**Furniture** as two General cargo lines). Empty categories are absent; **+ Add
cargo** opens a category/name/quantity dialog. Goods have no owner/team. Total
cargo must stay within
`computeCargoCapacity(build) = max(cargoArea, floor(remainingMass + cargoArea))`;
the manifest is the **real** load used for performance mass/Accel/MC.
Over-capacity is a **soft** gate: the cargo card turns yellow at exactly full and
red above it, shows the fraction (e.g. `5 / 2t`) with a warning-triangle icon, but
saving is not blocked. Justification/example: a 2-ton hold carrying 5 tons is a
legitimate overloaded ship for a scenario, so the card screams red instead of
blocking the DM. The editor's cargo simulation slider remains a preview-only
what-if and no longer represents the saved cargo; placed ships use the manifest.
Hull repair requires and consumes **1 Ship repair kit**. Food & water mass feeds
the endurance readout (200 person-days/ton) and is displayed in the manifest
header and the summary. Access caps (059):
`can_view_ship_editor` / `can_use_ship_editor` — both admin-only; Lobby's
Archfar's Shipyard button routes to `/ship-editor`.

## The stats engine (`src/packages/ships/lib/shipStats.ts`)

Ships are **hero-like**: no retaliation/morale/rout, no ground 5-attack cap
(rate of fire = weapons × Fire Cycle × crew). Builder readouts come from pure
functions; `ships/shipStats.test.ts` pins the formulas and the five reference
templates (Racer, Shuttle, Wasp, Damselfly, Star Moth).

### Mass-first build

The player designates a **total ship mass**. Hull and armor are paid out of it:

- `hullMass = totalMass × (10% + totalMass / 500)`
- `armorMass = totalMass × armor.massPct`
- the rest is furnished with components, weapons and cargo.

**Tonnage is allocated in whole tons.** Every group rounds to the nearest ton
(`hull 2.8→3`, `rudder 4.5→5`, `hull 13.2→13`), which is what makes the
reference rows sum exactly to their total mass. The exact hull/armor formula
values are still shown in the editor's formula panel.

**Hull / Deck split.** The Deck is 20% of the hull allocation, minimum 1 box -
except a **one-point hull allocation, which goes to the Hull** (`hull 1 / deck 0`).
A one-point ship must be destroyable (the Hull is the structural spine), and a
ship with no Deck card is entered through **Cargo** (the backup entrance).
Examples: allocation 1 → Hull 1 / no Deck; 2 → 1/1; 3 → 2/1; 10 → 8/2.
The Deck card is created only when its mass is above 0; the Hull card is always
present, even at 0 boxes (the no-box Hull exception). It remains the field repair
station only while at least one Hull box survives; a hull wreck needs a dry dock.

### Armor

| Armor | MassFactor (percent of ship total mass) | AC | HP |
|---|---|---|---|
| Wood | 0% | 15 | |
| Ceramic | 5% | 13 | ×2 HP |
| Plate | 10% | 17 | |
| Metal | 20% | 19 | |
| Stone | 30% | 17 | ×2 HP |

### Components (mass · crew)

| Component | Mass | Crew | Notes |
|---|---|---|---|
| Helm | 1t | 1 | each helm needs its own crew; first helm is included in hull price, extra helms use catalog cost |
| Command Bridge | 3t | 5 | +5 command per bridge |
| Sail | 1t | 0 | sails need no catalog handling crew; the operational requirement comes from the shared sail/rudder pool (1 crew per 4 sails) |
| Rudder vane | 1.5t | 0.5 | determines MC; one rudder uses 2 sail-units in the shared pool, so 1 crew mans 2 rudders |
| Weapon | authored | per weapon | each weapon uses its catalog mass; handling crew is **not** min crew |
| Reinforcement | 1t | 0 | protects one card; first hit destroys the reinforcement, next hit damages the component |
| Cargo | 1t | 0 | carries 1t cargo |
| Crew quarters | — | — | **removed in migration 167** — crew sleep in Deck/Cargo; Food & water limits endurance |

**Weapon capacity** is a separate authored mass budget on the template. It
counts toward ship mass even when fewer weapons are placed. Crafted weapon
`mass` controls placement (there is no small/large mount rule); the right-panel
layout can place weapons until the placed total reaches the capacity. The
composition row shows `placed / capacity`; crew stays blank there because it
comes from the chosen weapons. The built-in `weapon_capacity` component row
supplies the per-ton metadata (effect, cost, AC, image); its mass is 1 ton per
capacity ton, and the capacity value itself remains the mass budget.

**Weapon slots:** all deck slots are generic and accept any weapon; there is no
Ram restriction. The weapon child list uses deck terminology for direction:
Bow, Body, Port, Starboard, Stern; there is no `mount_slot` column. Direction
badges are shown only on weapon cards, never on component cards.

**Minimum crew = one helm + the shared sail/rudder pool.** Command bridge,
optional components and weapon handling crew are excluded (weapons are not
needed for spelljamming). One crew mans **4 sails or 2 rudders**, so sails and
rudders draw on the same pool instead of needing one crew per card:

```
sailRudderCrew = (sails + 2 × rudders) > 0
  ? max(1, ceil((sails + 2 × rudders) / 4))
  : 0
```

The helm slot is the helm's catalog crew. **Full crew = max(minCrew × 2, every
crew slot)** where every crew slot is all component crew (helm × count, bridge,
the shared sail/rudder pool, optional) plus weapon handling crew. Examples:
Shuttle min 2 (1 helm + ceil((1 + 2)/4)), all slots 2 → full 4; Wasp min 5, all
slots 7 → full 10; Damselfly min 5, all slots 11 → full 11; Star Moth min 11
(bridge excluded), all slots 24 → full 24.

**Why one pool (and not one crew per card):** a single crew can work the sails
and then the rudder, so charging separate minimums forced e.g. 2 sails (1 crew)
+ 1 rudder (1 crew) to need two crew even though one crew covers both. The same
crew's capacity is 4 sail-units; a rudder counts as 2 sail-units. The math
therefore charges one crew per **four units of work**, with each rudder worth
two sails. Rounding is **ceiling**, because a partially manned group still
needs a crew member at its station.

**Worked example:** 2 sails + 1 rudder = 2 + 2 = 4 work units → 1 crew.
6 sails + 5 rudders = 6 + 10 = 16 units → 4 crew.

### Performance

- `HP = (totalMass × 3 + 40) × armor.hpMult` — Ceramic/Stone ×2 on top. Star
  Moth is 220 base → **440**.
- `performanceMass = totalMass − maxCargo + simulatedCargo`; the cargo slider
  defaults to the allocated cargo and never changes cargo allocation.
- `Acceleration = (sails + rudders) / performanceMass × 15` (counts, not masses).
- `MC`: `x = rudders × 10 / performanceMass`; `x < 1 → 1/x + 2`, else `4 - x`.
  Raw MC is clamped at 0 (the Racer has MC 0).
- **effectiveMC** adds a speed band (speed 0–12), also clamped at 0:
  - speed 0–2: `MC − 1`
  - speed 3–7: `MC`
  - speed 8–12: `MC + 1`
- No rudder → cannot turn (`∞`, shown as `—`).
- Command bonus = `command_bridge × 5`.
- **Atmospheric speed** defaults to the ship’s **acceleration** (floored). The
  Ship Editor field is an override: `0` means “use acceleration” and is written
  as the derived acceleration when the ship is saved; a non-zero authored value
  is never re-checked or overwritten.
- **Damage Threshold** is the ship minimum (default 15). A card displays
  `max(ship DT, component/weapon DT)`.

### Build cost

- **Hull:** `totalMass × 1000gp`; the first helm is included in this price.
- Every composition row shows its own cost; the Total row sums them.
- Components use their catalog cost × count; cargo uses cost × tons;
  optional components use cost × count; armor has no cost field.
- Helm cost is `max(0, helm − 1) × helm component cost` (extra/backup helms only).
- **Weapon capacity row:** capacity × the weapon-capacity component cost.
  Each weapon child row adds its own `weapon.cost × count`. The total includes
  both, without double-counting.
- **Weekly operation cost:** `round(0.4% × ship cost + Σ crew weekly cost)`.

### Reference templates (regression oracle)

> Crew quarters was removed in migration 167. The historical `Quarters`/`Capacity`
> columns below are retained only for the old regression oracle; current rules use
> Deck/Cargo sleeping and Food & water endurance.

| Ship | Mass | Accel | MC | HP | AC | Min crew | Full crew | Quarters | Capacity |
|---|---|---|---|---|---|---|---|---|---|
| Racer | 10 | 9 | 0 | 70 | 15 | 4 | 8 | 0t | 0 |
| Shuttle | 10 | 3 | 3 | 70 | 15 | 2 | 4 | 4t | 20 |
| Wasp | 20 | 5.3 | 1 | 100 | 15 | 5 | 10 | 2t | 10 |
| Damselfly | 30 | 5 | 3 | 130 | 19 | 5 | 11 | 2t | 10 |
| Star Moth | 60 | 5 | 1 | 440 | 13 | 11 | 24 | 5t | 25 |

The template tonnage rows are asserted in `shipStats.test.ts`; they are the
quickest way to catch rounding regressions.

### Master template list (migration 144)

> The `Quarters` column is historical; migration 167 removes crew quarters and
> seeds Food & water instead.

The 24 templates replace the old rows. They store structural values only; no
component/weapon rows are seeded. Weapon tonnage is the authored capacity. Any
mass not allocated by the listed counts remains **Reserve** for later weapons or
optional components.

| Ship | Mass | Helm | Bridge | Sail | Rudder | Weapon cap | Armor | Reinf. | Cargo | Quarters |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| Racer (Humming bird) | 10 | 1 | 0 | 2 | 4 | 0 | Wood | 0 | 0 | 0 |
| Shuttle liner (Bee) | 10 | 1 | 0 | 1 | 1 | 0 | Wood | 0 | 1 | 4 |
| Scout (Wasp) | 20 | 1 | 0 | 1 | 6 | 1 | Wood | 0 | 3 | 2 |
| Scout (Damselfly A) | 30 | 1 | 0 | 7 | 3 | 3 | Metal | 0 | 1 | 2 |
| Star Moth | 60 | 1 | 1 | 2 | 18 | 4 | Ceramic | 0 | 2 | 5 |
| Scout (Damselfly B) | 70 | 1 | 0 | 21 | 7 | 3 | Plate | 0 | 5 | 3 |
| Flying fish | 70 | 1 | 0 | 0 | 14 | 3 | Wood | 0 | 25 | 3 |
| Living ship | 70 | 1 | 1 | 12 | 7 | 1 | Wood | 0 | 13 | 2 |
| Lamprey | 70 | 2 | 1 | 3 | 14 | 4 | Wood | 0 | 12 | 6 |
| Scorpion ship | 70 | 1 | 0 | 7 | 7 | 3 | Metal | 0 | 10 | 3 |
| Shrike ship | 80 | 2 | 1 | 3 | 24 | 3 | Wood | 0 | 5 | 6 |
| Nightspider | 90 | 1 | 1 | 15 | 9 | 6 | Metal | 0 | 2 | 6 |
| Squid Ship | 90 | 1 | 1 | 9 | 9 | 4 | Wood | 0 | 27 | 5 |
| Space Galleon | 120 | 1 | 1 | 2 | 6 | 4 | Wood | 0 | 56 | 4 |
| Nautiloid | 120 | 2 | 1 | 20 | 12 | 6 | Wood | 0 | 21 | 7 |
| Hammerhead | 120 | 1 | 1 | 16 | 12 | 5 | Wood | 0 | 29 | 6 |
| Bombard | 120 | 2 | 1 | 12 | 12 | 10 | Wood | 1 | 20 | 5 |
| Turtle ship | 80 | 1 | 1 | 8 | 4 | 5 | Metal | 0 | 12 | 3 |
| Tyrant Ship | 90 | 3 | 0 | 0 | 0 | 3 | Stone | 0 | 20 | 2 |
| Warship - small | 60 | 2 | 1 | 0 | 12 | 8 | Plate | 0 | 3 | 6 |
| Warship - medium | 100 | 2 | 1 | 0 | 20 | 12 | Plate | 0 | 4 | 8 |
| Warship - large | 140 | 2 | 1 | 0 | 42 | 6 | Wood | 0 | 3 | 9 |
| Super cargo ship | 200 | 1 | 0 | 8 | 5 | 0 | Wood | 0 | 80 | 2 |
| Gun Boat | 100 | 2 | 1 | 10 | 10 | 18 | Plate | 0 | 2 | 10 |

## Hit boxes & durability (builder readouts)

- **1 ton = 1 box**, so the box count follows the rounded tonnage allocation.
- **Boxes carry no HP** — each hit destroys exactly one box.
- **Armor is safe** (never hit); **Hull safety follows `ship_components.hittable`**.
  Every other group is hittable. Card mass boxes use the same flag: grey = safe,
  yellow = hittable.
- Groups: Hull, Armor, Helm, Command bridge, Sails, Rudders, Weapons,
  Reinforcement, Specials, Cargo, Crew quarters, plus **Reserve** for
  unfurnished mass.
- **Reinforcement** protects one card. First hit destroys the reinforcement,
  then the next hit damages the protected component. Assign/remove it by
  right-clicking a component/weapon card; reinforced cards get a thick silvery
  border. The middle Reinforcement count is the number of available modules.
- The right-panel **card layout** (`ShipRenderer/ShipLayout.tsx` +
  `ShipComponentCard.tsx`) renders one growing card per card unit in region
  containers: name, one box per ton, `AC / DT`, and a crew list (assigned name /
  `Lv N crew`, or a hollow required circle). Weapons always get one card per
  unit; Helm and Command bridge get one card per unit; other components use
  `can_combine` (true = one aggregate card). Armor and reinforcement are not
  cards. Cards in the same row stretch to the tallest. Direction badges appear
  only on weapon cards.
- Slots are draggable (drop or swap) and right-clicking one offers a region move.
  A full deck grows a new middle row above Stern.
- Card AC/DT are the higher of the ship value (armor AC / template DT) and the
  catalog component/weapon value. Catalog `image_url` is retained but cards do
  not render images.
- The editor crew list is a non-functional preview: roster crew are distributed
  across cards in layout order, and remaining circles stay hollow.
- The ship image is uploaded to the public `ship_images` bucket and stored on
  `ship_templates.image_url`; `ImagePickerModal` handles upload/list/delete.
  The right-panel preview is a dark 7-hex board (50 ft hex radius) with stars.
  The image keeps its natural aspect ratio and is scaled by the authored
  **Keel length (ft)** (default 100); `image_offset_y` moves it in feet
  (positive = up, negative = down). Overhang beyond the 7 hexes is allowed.
  The editor has no per-component image upload yet.

## Ship Component Workshop (`/component-editor`)

One editor over the two ship catalogs, with two filter tabs at the top of the
left panel:

- **Components** → `ship_components`: built-in rows (`built_in = true`) are
  edit-only; optional components (`built_in = false`) support New/Clone/Delete.
- **Weapons** → `ship_weapons` (New/Clone/Delete).

Fields:
- Components: Name (read-only for built-ins), Mass, Crew, Hittable, Cost,
  AC, DT, **Can combine cards**, **Terrain legs** +
  **Ground MP** (legs grant MP and MC 0 while grounded).
- Weapons: Name, read-only Weapon type, **Ram type** (No ram / Ram - Piercing /
  Ram - Bludgeoning), Mass, Min Crew, Cost, Damage, **# Attacks**, **Grapple**
  (normal weapon: Helm/Bridge load and fire, no crew, fixed damage, locks a ship
  on a damage-threshold-penetrating hit), **Max crew targets**, **Melee threat**
  (claws use 10 each; only grounded ships project it), Min Range / Range / Max
  Range, AC, DT, area dimension/shape/save.
  Weapons are always hittable. Every ship weapon uses its authored **Damage**
  string; the old mass-scaled formula field was removed (migration 181).
  **# Attacks** (`ship_weapons.number_of_attacks`, default 1) rolls and resolves
  that many independent shots in one fire action. **Max crew targets**
  (`ship_weapons.max_targets`, default 1, minimum 0) is the ceiling for the
  crew-wound roll on a penetrating ship hit: it is rolled `1..N` and is separate
  from component tons. The same authored field is used by **land** war machines
  (`unit_weapons.max_targets`), so both use one rule; values are seeded Ballista
  1, Mangonel/Catapult 3, Trebuchet 5, other war machine 1. Magic does not use
  this field (its crew ceiling is derived from shape + area; see `08`), and a
  value never targets multiple ships. Ram type replaces the old ram component
  flag; a ram-flagged weapon card exposes the Ram action.

Crew requirements may be fractional (Rudder 0.5); every actual crew count is
rounded up per component group. Sail crew is 0.

Catalog names are stored as display names (`Command bridge`, `Ballista light`),
not slugified identifiers; the workshop preserves spaces/capitalization on save.

Fire cycle is in steps: **1 = every step (1/5 round)**, **2 = every other step**.
The Ship Editor’s Weapon capacity selector is alphabetical, while the child rows
are manually ordered with ▲/▼ and show the fire-cycle step. Placement (and thus
direction) is read from the deck layout cards, not duplicated in the row.
Formula weapons display their resolved damage in the selector using the current
ship total mass; literal damage remains the fallback.

Access: `component_editor` / `view_component_editor` (admin/dm edit, everyone
view). The catalog RLS helpers allow either the Ship Component Workshop or the
Shipyard capability, so the Ship Editor keeps reading the same catalogs.

**Delete:** the workshop checks usage first (`ship_component_usage` /
`ship_weapon_usage`), lists the affected template names, and confirms. Catalog
deletes cascade to `ship_template_components` / `ship_template_weapons`, so a
deleted component/weapon is removed from those ships rather than blocked by an
FK error.

## Dry-dock mode (migration 176)

`ShipEditor` has two modes. `library` is Archfar's Shipyard (template list,
New/Clone/Delete). `dryDock` edits one campaign ship version inside the scenario:

- the caller supplies `initialTemplate` (the frozen instance snapshot),
  `lockedFields` (the dry dock locks `totalMass`), `renderLeftPanel` (the live
  refit summary), `onSaveOverride` (Save refit in place), and
  `onSaveAsNewVersionOverride` (commit a new campaign version);
- the template list, New/Clone/Delete and Main Menu are hidden;
- the builder is the same component, so deck/roster/cargo/weapon rules cannot
  drift between the Shipyard and the dock.

The dock's summary is player-facing and prices one rule for every part: **cost
per ton × tons added**. Components/weapons derive it from their unit price and
mass; armor authors `ship_armors.cost_per_ton`. It also charges **500 gp for each
destroyed component box** (Hull included, all restored) and **1,000 gp per
restocked Ship repair kit**. Other crew and cargo changes are listed but never
charged, and no invoice is stored. The Component Workshop has an
**Armors** tab for name, mass %, AC, HP multiplier and cost per ton. Armor rows
are edit-only.

A dry-dock Save keeps the current campaign version. **Save as new version**
freezes the current row, creates a child version (asked-for base name, next
numeral), and repoints the map instance; it is a committed transaction outside
the undo log, so a refit cannot be undone.

Catalog reads are open to authenticated players (the dock needs them); library
templates and catalog writes keep their existing gates.

## Engine hand-off (pending work)

`src/packages/ships/lib/shipMoveCost.ts`, `shipCombat.ts`, `useShipEngine.ts`,
`ScenarioMap/ShipPanel.tsx`, `ship_spelljammer` instances, sub-turn toggle,
firing arcs, boarding rules. The engine spec will be written when that work
starts; the mass-first stats module and editor are ready to consume.
