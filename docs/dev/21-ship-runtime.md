# 21 — Spelljammer runtime

The **builder** (Ship Editor, Component Workshop, deck layout) is documented in
`16-ship-builder.md`. This chapter covers the **scenario runtime**: how a placed
ship is stored, moves, declares speed, and how the command log carries its state.

> Status: schema, instance storage, placement, turn/step engine, and the pure
> movement/declaration math are implemented. The ship window, card functions,
> and combat wiring are the remaining runtime slices (see "Remaining work").

---

## 1. Instance model

One row of `ship_spelljammer` = one ship on the scenario map. The table is the
instance boundary (do not read live template values for a placed ship).

Key columns (migration 155):

| Group | Columns |
|---|---|
| Identity | `id`, `scenario_id`, `template_id`, `name`, `team` |
| Placement | `hex` (text `"q,r"`), `facing`, `image_url`, `keel_length`, `image_offset_y` |
| Frozen design | `snapshot jsonb` — `{ template, build, stats }` captured at placement |
| Combat | `ship_hp`, `ship_hp_max`, `box_state`, `loaded_cargo`, `crew_assigned` |
| Speed/movement | `speed_stat`, `last_speed`, `declared_speed`, `speed_spent`, `turns_since_facing`, `elevation`, `step_budget jsonb` (5 ints) |
| Stations/crew | `stations jsonb`, `crew_state jsonb` |
| Weapons | `reload jsonb`, `card_state jsonb` |
| Visibility | `hidden` (DM hide; players cannot see/interact) |
| Sync | `is_deleted`, `command_seq` |

The **snapshot** is why a later Ship Editor edit never changes a placed ship. A
campaign ship row (`ship_campaign`) is the long-lived version record;
`ship_spelljammer` stays the per-scenario battle instance and links to it through
`campaign_id`.

Placement snapshots the roster as it exists when the ship is dropped: the Ship
Selector's `fetchShipLibrary` joins `ship_crews` (components and weapons too), so
`snapshot.template.crews` / `snapshot.build.crews` include the template crew and
the ship window's roster lists them as available. A ship placed earlier keeps
its frozen snapshot; add crew through the ship window roster, or delete and
re-place the ship to pick up template changes.

Migration 156 enables RLS: scenario participants may read; only the scenario GM
may write directly. Runtime writes go through `execute_command`, which is
`SECURITY DEFINER` and bypasses RLS.

Legacy `scenarios.map_data.ships` is gone. Placement writes a `SHIP` command.
Placement messages and the DM-only crew roster commands (adjust/revive/discard)
stay on the DM's own screen (`execute(..., { localOnly: true })` or the `PLACE`
rule for `isGM`); other clients still receive the ship state through realtime.

**Station crew.** A card's occupant capacity is the crew requirement the card
actually shows (`shipStationCards`). Helm and Command bridge per-unit cards use
the component's own crew, never the ship-wide helm/bridge count. Generic optional
components with a crew slot (e.g. Scorpion Legs) are stations too: their deck card
(`optional:<id>` combined / `optional:<id>:N` per unit) gets a station card of kind
`component` with **no skill check** (they need bodies, not a stat); the Hull is
explicitly excluded (a repair station, not an operating station). When a hero
leaves a station by moving to another card, exactly one living, unassigned
reserve crew fills the vacancy **only when the vacated card has exactly one empty
slot** (`needsStationReplacement`); zero or two-plus empty slots never auto-pull.
Moving a hero into a card first removes enough crew to make room (never above the
card capacity) and rejects the move if the hero itself does not fit, which also
repairs stations over-filled by the old rule.

**Sail/rudder manning.** Sails and rudders share one crew pool: one crew mans
**4 sails or 2 rudders**. At runtime `shipManning.shipSailRudderManning` counts
living crew and heroes on the Sail/Rudder cards and allocates their capacity
(`effectiveSailRudderCounts`), with spare capacity covering the other group.
Auto assign fills the combined demand (`max(1, ceil((survivingSails + 2 ×
survivingRudders) / 4))`) and prefers an empty side first, then the rudder; card
slots remain the manual maximum. The effective counts feed **both acceleration
and MC** (`withEffectiveSailsRudders`), and the Ship Window shows an
**Undermanned** note when fewer units are manned than survive. The design
snapshot keeps the authored counts; only runtime performance changes.

**Damage and surviving sails/rudders.** A Sail box is one sail; a destroyed
Rudder card removes one rudder. For combined Rudder cards the effective count uses
the surviving tonnage rather than the box count, because a rudder is not
destroyed until its full mass is gone: `ceil(survivingRuddersTons / rudderMass)`.
Example: 7 rudders = 10.5 t; destroying 1 t gives 9.5 / 1.5 = 6.33 → **7**
rudders, 2 t gives 8.5 / 1.5 = 5.67 → **6**, and 3 t gives 7.5 / 1.5 = 5 →
**5**. The requirement only drops when a whole rudder's mass is gone. Sail and
Rudder card **crew slots shrink with the surviving counts**, so destroyed
hardware also lowers the crew needed.

---

## 2. Scenario mode

`scenarios.ship_mode` (DM-only, migration 152):

- **`wildspace`**: speed declaration, 5 steps per round, no elevation.
- **`atmosphere`**: atmospheric speed is a flying-point pool; its value defaults
  to the ship’s acceleration unless the DM authored an override in the Ship Editor
  (0 = use acceleration, written on save); normal turn order;
  elevation uses the flying-unit rules (climb and dive both cost 10 ft/hex).

`scenarios.ship_firing_arcs` (default on) toggles per-weapon arcs; off = every
weapon except the ram fires 360°. When on, a target at **any range** is resolved
to its centre bearing around the ship and then to one of four roughly 90° facing
sectors: bow (bearing within ±45° of facing), starboard (45°–135°), stern
(135°–225°) or port (225°–315°). Hex targets near a boundary are assigned by
centre angle, so the sectors stay close to a quarter circle each.

New games default to **atmosphere** (migration 159); existing rows keep their
mode. `scenarios.ship_step` (1..5) is the wildspace step counter. **Turn 0 is
free play:** no steps, no speed declaration; ships are placed freely (any
on-grid hex, facing toward the drop).

**Starting altitude.** A ship placed from the Ship Selector in atmosphere starts
at `max(10, structureSurfaceAt(hex))` - always airborne, and above a structure
top when the drop hex has one. In wildspace placement stays at `0`. This applies
to new placements, including redeployed campaign ships; already placed ships keep
their stored `elevation`.

**Free placement and ships.** The free-placement level chooser can offer
**Board {ship}** alongside the land/structure levels for a hero, including a new
Unit Selector hero. Free boarding skips the adjacency and same-elevation checks;
normal paid boarding keeps them. A hero dropped onto a friendly host unit can
also choose **Attach** or **Ride**. A new selector hero keeps its own team; the
DM can right-click the attached hero (host menu or a boarded hero token in the
ship window) to assign a team.

---

## 3. Wildspace round structure

A round has a common **step 0 declaration** followed by 5 alliance steps:

```
Declaration 0 -> friendly 1 -> enemy 1 -> friendly 2 -> enemy 2 -> ... -> step 5 -> next Declaration 0
```

`advanceShipStep(currentStep, allianceWrapped, leavingFreePlay)` in
`src/packages/world/lib/turnState.ts` is the canonical helper. Free play enters
step 0; a full alliance cycle advances steps 1..5; step 5 -> 0 increments
`turn_number` and opens the next round's declaration. Step 0 is alliance-less;
the DM's **End Declaration** moves 0 -> 1 without another turn-number change.

Per-step action economy (`useGameEngine.endTurn`):

- Heroes **on a ship**: full `hero_actions_per_turn` (5) once at their own
  **step 1**; no refresh at steps 2..5. A 5-action round budget.
- Heroes **not on a ship**: **1 action per step**.
- At the end of every alliance step, that alliance's heroes are **capped at
  `5 - step`** (unused actions are lost; step 5 leaves 0 for the new round).
- Non-hero units: **1 action per step on the first two steps**, any 2 steps,
  capped at 2 per round (unchanged).
- Ship card steps are use-it-or-lose-it: at step N a card may have at most
  `5 - (N - 1)` steps left, so an unused step is forfeited. Step 0 allows no
  card actions.
- The declaration phase is not an alliance activation: temporary effects tick
  when step 1 begins, not at 5 -> 0.
- Atmosphere keeps the existing per-turn refresh (heroes full MP + 5 actions,
  units 0 MP + 2 actions).

---

## 4. Movement pools

A ship may have three pools (`shipMoveCost.ts`, `shipGround.ts`):

- **Land MP** — ground movement. Ships with no sails/legs have **MP 0** and cannot
  move horizontally on the ground (they can still take off). Sails set
  **MP = FP** with normal MC. The **Terrain legs** component sets MP to its
  authored `ground_mp` and **MC 0** while grounded, overriding sails.
- **FP** — atmosphere airborne; fixed `atmosphericSpeed`. The pilot may spend
  none, part, or all of it during the turn (formed-unit style).
- **Speed** — wildspace; the declared speed split over the five steps.

MP and FP **drain together**: spending one also drains the other by
`floor(spent × ratio)`, default ratio 1 (`ship_atmosphere_pool_ratio`). Both
refill when the **ship's own alliance turn begins**, the same mechanic as unit
and hero pools — not at the round boundary (which is always the first
alliance's turn). A ship with no operating side falls back to the round
boundary. Display floors fractions to integers. A turn speed bonus
(`speedBonus`: sail maxing / spelljamming) raises the atmosphere pool max and
the displayed speed until the turn number advances.

Movement uses **MP only when it starts and ends grounded** (on the hex surface,
including structure tops). Any takeoff/landing move that touches the air uses
**FP**. Grounded terrain legs ignore the MC gate (effective MC 0); the first 60°
turn still costs 1 from the active pool, then further 60° turns in the same
window are free (see **Turning / MC**). Sails/rudder trim are disabled while
grounded.

Atmosphere moves may also change altitude: each hex moved allows up to **10 ft of
free climb or dive** (never more than the path length in hexes), chosen with the
same altitude slider used by flyers on drop. A ship may enter a structure hex
when its elevation is **at or above the structure top**; it may pass through but
not stack on an occupied elevated space. Wildspace remains 2D.

**Occupancy.** Units and ships share one occupancy rule: same-surface units and
landed ships block each other, airborne units/ships block at their height band,
and a landed ship and an airborne ship may share a column. Neither can pass
through the other. Heroes board a ship instead of occupying its hex; non-hero
units cannot enter a ship hex. Airborne ships render with the flying-unit
elevation offset and a ground shadow (atmosphere only; wildspace is centred).
The oval shadow stays on the ground hex, turns with the ship facing, and is long
along the keel (facing north = long north/south, short east/west).
The GM can turn this off with the scenario **Spelljammer** setting **Show ship
altitude offset in atmosphere** (`scenarios.ship_atmosphere_offset`): airborne
ships then render centred on their hex (still drawn above ground units) and their
whole-hex hit box stays at the centre.

**Melee threat.** A ship weapon marked with `threat` (claws use 10 each) projects
a one-hex melee ZoC only while the ship is **grounded**; catapults and sails add
none. Ships themselves carry no base threat — they are floating castles, not
morale auras.

### Ship control

A ship is controlled by its **control team**: the Helm hero’s team; otherwise the
captain’s team when the helm crew belongs to the same alliance. That player (or
the DM) may drag/move the ship during the ship’s alliance turn. The turn gate is
**rule-based for everyone**: the ship acts on its own alliance’s turn, and the
DM does not bypass it (free play exempt). A single click selects a
ship; **double-click opens the ship window** (a unit token on the hex wins the
double-click). While Fire or Ram targeting is active, double-click is ignored so
it cannot open the window mid-shot. **Hovering a ship image** shows a compact
tooltip: name, `HP current/max`, effective acceleration (wildspace only — it has
no meaning in atmosphere), effective MC (after rudder trim) and **Declared
speed** in wildspace or **Atmosphere speed** in atmosphere. Units win the hover
when they overlap the ship; hidden ships (and fogged ships for players) show no
tooltip.

**Card actions without a hero (DM).** The effective GM may order any ship card
action - fire, load, sail max, rudder trim, repair, ram - with
**no hero** on the card, captain or helmsman. No hero action is spent (there is
none); when heroes are present the normal payer logic still applies. **Crew rules
are unchanged**: full crew to load, crew present to fire/sail/trim, three crew on
the Hull to repair; skill checks use the **best crew skill on the card**; card
steps, reload cycles and the repair kit still apply; the ship’s own alliance must
hold the turn. Command bonus stays captain-only and ram still needs a valid
target.

**Free Move / turn 0.** When the scenario Free Move toggle is on (or turn 0 free
play), a controlled ship may be picked up and dropped on any on-grid hex. This is
pure repositioning: **no facing change**, no speed/step-budget/FP spend, and no
declaration or movement-state reset. Dropping a ship back on its **current hex** is
a no-op: no command and no message. Rotation in Free Move changes only `facing`
— it spends nothing and does **not** reset the facing-distance counter. Atmosphere
still asks for the drop altitude (free, ±10 ft per hex of distance, clamped at
0 ft); wildspace keeps the current altitude. The whole grid is highlighted while
dragging.

**Ship labels in messages.** Every runtime message that names a ship uses the
serial-bearing display name `name + alphaLabel(serialNumber)` — e.g. **Gunboat E**
— matching the ship window title and unit/hero naming. A base name alone is not
enough to identify two ships of the same class.

### Right-click ship menu

Right-clicking a ship (with no unit under the cursor) opens the ship context menu:

- **Rotate Left/Right** - 60° for 1 point from the active movement pool
  (`M` when grounded in atmosphere, `F` flying point when airborne, a speed point
  in wildspace), obeying the MC gate (`turnsSinceFacing`). It also spends **1 helm
  card step** and, when the helmsman is a PC hero, **1 helmsman action**. At
  effective MC 0 the first rotation pays that cost and later rotations in the
  same hex/turn (and wildspace step) are free. Free play rotates freely (no
  cost). Rotation can spend remaining step MP.
- **Hide/Unhide** (DM only) — toggles `hidden`. Players cannot see, click, drag,
  or open a hidden ship’s window; an already-open window closes. Hidden ships are
  dim (0.3 alpha) for the DM. Heroes may remain aboard.
- **Delete Ship** (DM only) — blocked while any non-deleted hero is attached;
  the error names the hero(es). Otherwise sets `is_deleted`.

Undo/redo re-reads ships after any `SHIP` sub-step so a deleted ship is fully
restored (not just a partial local row).

### Campaign ships

A campaign ship is a persistent family of ship versions. The row in
`ship_campaign` **is a version**: it carries the design snapshot plus the
runtime state last recorded for it (HP, worst HP, box damage, crew HP/dead,
cargo, serial). Heroes are never part of the campaign ship record.

**Egress note:** `ship_campaign.snapshot` is the large payload and is **not**
Realtime-published. `ship_campaign_runtime` publishes only `state` (all columns
except the snapshot) plus `snapshot_version`; clients fetch the snapshot when the
version changes. The same pattern applies to `ship_spelljammer` /
`ship_spelljammer_runtime`.

- A row with `parent_id IS NULL` is the **family root**; its base name is the
  **family label** and never includes a scenario — a family spans scenarios.
  Every other row is a version derived from the row in `parent_id`.
- `name` is the base name without the numeral. `numeral` is a separate integer
  (1 = no suffix, 2 = II, …), so renaming never breaks identification. The map
  and the version list show `name + roman numeral`; the campaign list additionally
  appends the scenario label to each **version**.
- **The server assigns the numeral** when a version is forked
  (`fork_campaign_version`): next = highest numeral in the family + 1. A renamed
  version resets to numeral 1. The dry-dock prompt only previews the number; the
  stored numeral is authoritative. The owner can run **Renumber** in the Campaign
  Ship Manager to repair a family: versions are renumbered 1..N by creation order
  and the map names are refreshed (branches are linearised by design).
- Only the scenario instance flagged `ship_spelljammer.campaign_carrier` mirrors
  its runtime into its campaign row. Every other instance is a **scenario copy**
  whose state lives entirely in `ship_spelljammer`.

**Declaring.** The first campaign ship starts as an ordinary placed ship. The DM
right-clicks it and chooses **Make Campaign Ship**, confirms the name, and
`declare_campaign_ship` creates the family root, links the instance as its
carrier, and allocates the shared A,B…ZZ serial when missing. The DM becomes the
owner; other DMs cannot see, edit, or delete it.

**Deploying.** The DM drags a campaign family from the Ship Selector. The drop
popup asks for the **version** and the **state**:

| State | Content |
|---|---|
| Full | the version's stored snapshot, 100% hull, no box damage, every crew member alive at full crew HP, `min_hp_attained` reset to max, latest cargo |
| Latest | the version's mirrored runtime (possibly damaged ship and crew) |

The popup also asks **Make this a new campaign ship in this scenario?**
- **Yes** creates a child row in `ship_campaign`, parented to the chosen version,
  and that instance becomes its carrier (`CAMPAIGN` sub-step in the same
  placement command, so undo removes the version while it is still an orphan).
- **No** creates only a `ship_spelljammer` instance.

**Version tree and the per-scenario slot.** The tree may branch, but a version
can have at most one **un-superseded** child per scenario. `occupies_slot`
becomes `false` when the row gains a child, and a partial unique index on
`(parent_id, scenario_id)` enforces it. A scenario copy cannot be converted while
that slot is taken; evolving the existing version first releases it. Deleting a
version leaf always succeeds; deleting a frozen version splices its children into
its parent and is refused when that would collide with another leaf in the same
scenario. Deleting a root promotes its oldest child and re-parents the rest.

**Converting.** A scenario copy can later be converted with **Make Campaign
Ship**; `convert_instance_to_campaign` parents the new row to the version it
copied, and the slot rules apply.

**Dry dock.** The DM opens **Dry Dock** on a carrier instance. This sets
`ship_spelljammer.dry_dock_open`, then shows the dry-dock window to every player.
The session pauses the table: map actions, End Turn and hotkeys are locked until
the DM ends it.

Every client **focus-loads the active campaign family by campaign id** for the
open session, independently of the normal owner-scoped selector query. Campaign
rows are readable by every authenticated player (see the access rule below), so a
non-owner sees the same window. Editing is lease-based: the lease holder (the DM
by default, a player after a pass) edits, and the DM commits the draft. A
`ship_campaign_runtime` subscription for the active row keeps the lease, the
pending request and the draft signal current on every screen.

The dry dock is the **same Ship Editor builder** in `dryDock` mode, presented as a
movable, resizable window (`DraggablePanel`, z 150) rather than a full-screen
overlay. Each client keeps its own window size (`quitter.dryDock.size`,
viewport-clamped) and can drag it; both lower corners resize (bottom-right grows
right, bottom-left keeps the right edge fixed). Its default position sits beside
the game left panel (right of a left-docked panel, left of a right-docked one) so
Messages stays visible. The library list is replaced by a live refit summary.
**Total ship mass is locked**; every other field (armor, fittings, weapons, crew,
cargo, image, name) is editable. The window has one editor lease on the campaign
row (`editor_user_id` + `editor_heartbeat_at`, 30 s stale) and one pending
request slot (`edit_request_user_id`). The DM takes the lease immediately when
the dock opens (and by clicking their own name at any time — a force take that
clears the request). Players never take a live lease directly: clicking their
own name sends a **request**, the editor sees a modal (**Pass editing right** /
**Not now**) immediately, "Not now" keeps a raised hand on the requester, and the
editor can pass later by clicking that button. A requester cancels by clicking
their own name again; only one request exists at a time. The lease and request
clear when the dry dock ends. There is no manual release and no force-release
button.

**Refits are drafts, not direct saves.** The lease holder's edits autosave
(trailing 2 s, hard cap 4 s while continuously editing) into
`ship_campaign_draft` (template jsonb, not published to Realtime). The draft
survives reloads, disconnects, hand-offs and closing the dry dock (the dry-dock
open flag is a persisted scenario command). Only the DM resolves it from the left
panel:

| Action | Result |
|---|---|
| **Approve as new version** (default) | commits a new version from the latest draft; the old row freezes and the instance switches to it; draft cleared |
| **Approve over current** (confirm) | updates the active version in place (design + runtime), command-logged; draft cleared |
| **Deny** (confirm) | takes the lease, discards the draft, keeps the current version |

The footer Save controls are gone; approval always reads the **server draft**
(never the DM's possibly stale builder). `ship_campaign.draft_version` is the
small fetch signal on the published runtime row; the template itself is fetched
from the unpublished table (same pattern as `scenario_runtime_map_data`).

**Live feed to every open window.** Observers (the DM and other players) see the
lease holder's edits without reopening the dock. The rule is **signal + pull, not
push**: `draft_version` is the dirty signal (a few hundred bytes on the published
runtime row), and a client that is not the editor refetches the template when it
moves, **coalesced to one request per second**, only while the dry dock tab is
visible and not in a version preview. On tab focus/visibility it catches up once
if the version changed while hidden. The refreshed template is applied to the
read-only builder in place (`ShipEditor.syncTemplate`; no remount, scroll and open
sections survive). The editor never receives `syncTemplate`, so their local form
is never clobbered.

*Justification (egress):* the draft template is never broadcast. Example: five
people watch a continuously-edited refit for 10 minutes. With a 4 s autosave cap
that is at most one ~2-10 KB pull per observer every 4 s (a handful of MB total),
versus publishing the whole template to Realtime on every change. A boolean dirty
flag would not help - `draft_version` already is that flag, and observers still
need the content.

The game left panel stays mounted during the session (it is hidden only for
replay / DM-gone); Messages, participants, teams and the room remain usable.
Token placement is paused: unit, ship and campaign-ship drags from the panel are
refused with “The table is paused while the dry dock is open.” Approval and
fork success lines are posted to the **Messages** panel, not as centered toasts.

There is **no local hide state**: the window is visible for the whole session and
only the DM can close it. The title-bar **End dry dock** ends the session and
releases the lease (the draft stays until resolved); players see “The DM ends the
dry dock” instead of a close button. This removes the old local-dismiss/Reshare
mechanism (the `dry_dock_revision` column stays unused for compatibility).

**Browsing versions.** The left panel's ‹ ›/dropdown selects any family version.
The current version keeps the live, editable builder and the live refit summary.
Any other version loads its stored `snapshot` into the middle/right builder in
**read-only preview** (save bar hidden; fields and pickers disabled); the left
panel shows the version details plus a **diff/cost against the previous version**
(its `parent_id`) — labour and equipment only, crew/cargo excluded, and “First
version — no earlier version to compare.” for the root. Switch back to the
current version with the same dropdown/arrows. Switching never loses work: the
draft is server-side. After an approval the view jumps to the new current
version.

There is **no stored invoice**. The left panel is a live summary of the design
difference plus the calculated cost: removal and addition labour, repair and
patch labour, destroyed-box restoration, and equipment cost per ton. Crew and
most cargo changes are listed but never charged; restocked **repair kits** are
the exception at 1,000 gp each. The cost is regenerated from the difference
whenever the middle or right panel changes.

A campaign ship starts at `min_hp_attained = ship_hp_max`. Every damage sub-step
lowers it (`min(previous, newHp)`); field repair kits raise current HP but never
this value. Full deployment resets it; a dry-dock Save restores every destroyed
component box and resets HP to the new max.

#### Refit cost rules

The cost summary is produced by `src/packages/ships/lib/shipRefit.ts`:

| Line | Rule |
|---|---|
| Labour — removal | 100 gp × tons removed |
| Labour — addition | 100 gp × tons added |
| Labour — remove patch | 50 gp × patched HP |
| Repair | 100 gp × damaged HP |
| Box repair | 500 gp × destroyed component box (Hull included); every box is restored |
| Equipment | cost per ton × tons added, itemized by component/weapon/armor |
| Crew | displayed, never charged |
| Cargo — Ship repair kit | 1,000 gp × kits added |
| Cargo — everything else | displayed, never charged |

Removed parts are never refunded but still pay removal labour. Editing an
existing crew member's name/stats/level is free; crew and non-kit cargo are never
part of the price. A dry-dock visit restores **all** destroyed boxes (including
Hull boxes) at 500 gp each, so a hull wreck can be rebuilt; the `boxState` map is
cleared on Save / Save as new version.

**One equipment rule:** every part is priced per ton. Components and weapons
derive `costPerTon = unitCost / unitMass`; armor authors `ship_armors.cost_per_ton`
in the Component Workshop's **Armors** tab. A wood armor at 0% mass therefore has
no equipment line.

**Example:** a version that removes 3 sails (3 tons) and installs 2 rudders
(2 × 1.5 = 3 tons) shows 300 gp removal labour + 300 gp addition labour + 2,000 gp
rudders = **2,600 gp**. Adding a 1 ton / 100 gp ballista into spare weapon
capacity adds 100 gp labour + 100 gp equipment. A ship that lost 4 component
boxes and restocks 1 repair kit shows **2,000 gp** box restoration (4 × 500) plus
**1,000 gp** for the kit; other cargo in the same manifest costs nothing.

**Scenario deletion.** `ship_campaign` rows survive. The scenario name is baked
into `scenario_label`, `scenario_id` is cleared, and the scenario slot is
released, so historical versions stay readable forever.

**Campaign Ship Manager.** `/campaign-ships` lists every version owned by the
signed-in DM with a derived status:

| Status | Meaning |
|---|---|
| Active | a live scenario instance references it |
| Frozen | not on a map, but it has a child |
| Orphaned | not on a map and has no child |

The owner can rename a family root, delete leaves, and splice-delete frozen rows.

**Access rule:** campaign rows are readable by authenticated players (the dry
dock is shared), but only the owner can write or delete them. The dry dock is a
player-facing editor, so every authenticated player may **read** the
armor/component/weapon/cargo catalogs; catalog writes stay gated. The shared
session focus-loads the active family for every participant; the normal Ship
Selector remains owner-scoped (`mine`), so a player does not see other DMs'
campaign lists.

### Speed declaration (step 0/5)

Wildspace opens every round with a common, **alliance-less step 0 Declaration**
(migration 209 allows `ship_step = 0`). Free play enters 0 first; step 5 -> 0
also opens it. Only the DM can click **End Declaration** (0 -> 1); the round
number was already advanced at 5 -> 0, so the declaration tags the new round.

- **Step 0 is declaration-only.** Players may only declare speeds. Movement,
  attacks, card functions and crew changes are disabled; the DM may still add or
  delete units/ships. Temporary effects do not tick until step 1 begins.
- **Public speed is hidden.** During step 0 the token, tooltip and Ship Window
  show the **previous round's speed** (or “No previous speed” on the first ever
  declaration). The token's first readout is `- / last speed` (or `-/-` with no
  previous speed): the unspent movement is derived from the secret new speed, so
  it must not be shown. The new speed is revealed at step 1. UI-level secrecy:
  the value still lives on the shared ship row.
- **Declaration window (DM and players).** It auto-opens at step 0 for any viewer
  who still has a missing declaration; the top-bar **Declarations** button
  reopens it. The DM sees every eligible ship; a player sees only their own ships
  (helm/control team or a living hero of their team aboard) and their own declared
  values. Each row opens the single speed panel. The manual **Speed** link in the
  Ship Window still works, and the DM may open any ship's link to set one for a
  player (it starts from last speed, so the hidden value is not disclosed).
- **DM visibility.** A declared value is visible to the DM only when the ship is
  **hero-less** or belongs to the **DM's own alliance**; otherwise the row shows
  “Assigned (hidden)”.
- **End Declaration** validates every non-hidden, non-deleted, non-destroyed
  ship; if any lacks a declaration it names them (`Gunboat E, Shrike C`) and
  stays at step 0.

Declaration math:

```
declared = previousSpeed ± freeAccel ± spellHexes      (later rounds)
declared = any integer 0..12                           (first ever declaration)
```

- `freeAccel` is capped by the **effective** acceleration
  `((effectiveSails + effectiveRudders) / mass) × 15`; `effectiveShipStats`
  recomputes it from current manning, and the design snapshot keeps the authored
  value. Gameplay displays and rules use `floor(acceleration)` (the Ship Editor
  keeps the decimal reference).
- Re-declaring preserves `speed_spent`, `turns_since_facing`, and the completed
  step budgets; only the current and later step budgets are rebuilt so the new
  whole-turn remaining equals `newSpeed − alreadySpent`.
- A re-declaration may not go below movement already spent this round:
  `spent = declaredSpeed − wholeTurnRemaining`. The minimum is `spent` (>=, so a
  ship that moved 11 may declare 11, which leaves zero movement). Declaring
  below the minimum is rejected and the old declaration stays. Step 0 has no
  movement, so its minimum is 0.
- `lastSpeed` is the **previous round’s final declared speed** and is not changed
  by a normal declaration. It advances at 5 -> 0 from the outgoing
  `declaredSpeed` (never from a ship that has not declared yet). Re-declaring in
  the same round therefore always uses the same base and cannot compound toward
  12. A **first** declaration stores the internal sentinel `lastSpeed = -1` until
  the next round boundary, so a same-round re-declaration still counts as first
  and may pick any 0-12.
- `spellHexes` is signed; cost = `|useful hexes| × max(1, round(mass/10))` spell
  slots. Only hexes that actually change the declared speed count: negative
  hexes stop at the 0 floor and positive hexes at the 12 cap, so extra
  spell-bought hexes beyond the clamp do not cost slots. The cost is
  informational for now (helmsman slot tracking is a future task).
- Speed is an integer in `0..12`; a ship that has never declared may pick any
  legal speed, ignoring acceleration.
- **Declaration is mandatory before moving.** Every eligible wildspace ship must
  declare each round; `0` is valid. For ships with a previous speed, closing the
  panel without a choice accepts the previous speed; a first-ever declaration
  must be explicit. The move/turn error names the ship: “Declare {ship name}’s
  speed before moving.”
- Declaration rights: at step 0, the ship's control team (or the DM); outside
  step 0, the Helm hero → captain with same-alliance helm crew → DM, plus the DM
  for any hero-less ship. `declared_round` records the assignment; `0` is a valid
  speed, so assignment is tested by `declared_round`, not by a nonzero value.
- The panel previews the resulting **base MC** and applies any rudder trim.

### Step budget / atmosphere

Wildspace uses cumulative rounding (`splitSpeedAcrossSteps`):

```
step_i = round(total × i / 5) − round(total × (i−1) / 5)
8  -> [2,1,2,1,2]
11 -> [2,2,3,2,2]
```

Atmosphere uses the fixed `atmosphericSpeed` pool and reset-per-turn `speedSpent`;
leftover atmosphere MP is allowed.

### Turning / MC

- A facing change costs **1 point from the active movement pool** - `M` (MP) when
  grounded in atmosphere, `F` (the **flying point**, FP) when airborne, or one
  wildspace speed point. The preview labels use the same prefix: `F` for flying
  points, bare numbers for the ground default (space has no prefix).
- The turn also spends **1 helm card step**, and **1 action from the payer**: the
  PC helmsman when the Helm has a hero, otherwise the captain (Bridge step +
  Helm step + captain action) when a captain controls through an NPC helm. An
  NPC-crewed helm with no captain pays no action. 0 actions or 0 required steps
  blocks the turn. The helm card step is charged to the controlling helm card
  (`shipHelmOwner.cardKey`); a destroyed ship's helm has 0 steps, so it cannot
  turn. Free play/turn 0 is free.
- It is legal only after the ship has travelled `ceil(effectiveMC)` hexes since
  the previous facing change. The counter resets **only on a real facing change**
  (normal rotation); it persists across End Step/End Turn, speed re-declarations,
  and Free Move. The counter is **not capped at MC**: values beyond MC are valid
  and drive the ram damage die (the token reads `4/3`, `5/3`, etc.).
- **MC 0 free-turn window:** the first 60° turn in a window still costs 1
  active-pool point + 1 helm card step + 1 PC helmsman action. After that, any
  number of further 60° changes in the same window are free (no pool, step,
  action, or distance gate). The window is tied to the ship's hex and the
  alliance turn; wildspace also ties it to the ship step. It ends when the ship
  leaves the hex, and at the start of the next alliance turn (or alliance step
  in wildspace), whichever comes first. Effective MC (after rudder trim) 0
  triggers it; NPC helm crews use it too.
- **Wildspace** MC comes from the speed band (`mcBands` in `ShipDerivedStats`).
  **Atmosphere** uses the single **base MC** (`ceil(stats.mcRaw)`) with no speed
  band. `shipMC(stats, speed, mode)` is the single source; `shipTurnDistance`
  applies the rudder trim (`mcReduction`) after the mode MC.
- **Display:** the in-play ship window and ship tooltip show MC as an **integer
  ceiling** (`ceil` of the band/raw value), matching the turn gate. The Ship
  Editor and dry dock keep the decimal, because builders use the fraction when
  tuning rudders (`shipStats` keeps `round1`).
- Movement is forward into the front two arcs (formed-unit style).

`computeShipReachable(start, pool, turnDistance, opts)` returns reachable hexes
with cost, path, final facing, and an `endable` flag. Occupied hexes can be
passed through but not ended on; structures/obstacles can block entry.

### Movement preview

- **Atmosphere:** show the full remaining pool as legal (white fill + movement-left labels).
  Turns use the single base MC (`shipTurnDistance(..., 'atmosphere', ...)`).
- **Wildspace:** show the current step’s remaining budget as **legal** (white),
  and the rest of the turn’s step budgets as **potential** (blue, `~movement-left` labels).
  Turns use the speed-band MC (`shipTurnDistance(..., 'wildspace', ...)`).
- Front movement uses canonical `HEX_DIRS` (facing 0 = north-west/north-east).
  Occupancy uses the same ground/roof/air stacking rule as units: a grounded or
  roofed ship is blocked only by tokens standing on that same surface; an
  airborne ship shares the single air slot with every airborne unit/ship. Hidden
  tokens never block; fogged tokens still occupy (fog masks sight, not presence).
  Dropping on a potential-only hex is rejected; potential is for planning only.
  The refusal names the reason: occupied (pass-through but no stop), a blocking
  structure, or beyond this step / remaining movement.
- **Free play:** whole-grid placement preview.

### Back readout

Each ship draws two large, upright, centered numbers at the **center of its hex**:

- **Line 1** - `whole-turn remaining FP / speed this turn`:
  - wildspace: current-step remainder + later step budgets / declared speed;
  - atmosphere: remaining atmospheric FP / atmospheric speed.
  When a turn speed bonus is active (`speedBonus`, sail maxing or spelljamming)
  the line turns **green** and the speed reads the effective value (base + bonus).
- **Line 2** - `hexes travelled since the last facing change / effective MC`
  (`turnsSinceFacing / effectiveTurnDistance`, where effective MC includes the
  rudder trim). The line turns **green** when the counter reaches the effective
  MC, i.e. when a turn is legal.
- **Hull HP bar** - a thin bar under the two lines: dark track, fill = current /
  max hull HP, green above 60%, amber 30-60%, red below 30%.

An atmosphere ship with altitude also shows a small `X ft` altitude label above
the two numbers. White text with a black outline; size scales with the ship
image/zoom (roughly double the old stern-label size), so it stays proportional to
the grid. Hidden ships dim with the image for the DM.

### Deck heroes and exposed deck targets

A boarded hero attacks from the **ship's live hex/elevation**, never its stale
stored `hex` (boarding and ship movement do not rewrite it). One attack costs
one hero action; it is not a ship-card action, so it spends no reload or card
step. In wildspace the existing on-ship hero step gate still applies.

Dragging a hero token from a ship card onto the map:

- enemy unit/hero -> its normal attack pipeline, forced to **ranged only** if the
  target is on a deck;
- enemy ship -> the hero's own weapon vs the ship (existing unit->ship rules;
  Personal-class weapons deal no hull damage);
- **Shift + drop** on a wall/gate/tower -> the normal structure attack rules;
- empty ground -> the existing disembark.

Only living heroes on the **Deck card** are exposed. A hero with no station key
that falls back onto the Deck card counts as a Deck hero too. Helm, Bridge,
weapon, sail and cargo heroes stay concealed and are only hit by the existing
ship crew-damage roll. Exposed deck heroes are visible to every outside observer
and can be targeted by land units, other ships and other deck heroes.

- Any attack against a deck hero is **ranged only** (no melee, even at
  adjacency). The ship deck gives **half cover, +2 AC**, maxed with other cover
  (never stacking).
- Ship weapons treat a deck hero as a war-machine target: **unarmoured base AC**
  (no armour, shield, formation or aura) **+2 deck cover**. The shot hits the
  hero directly - no hull/component/crew/cargo damage and no AC-to-DT gate - and
  all its attacks go at that hero. It still spends reload, card step and payer
  action. A grapple weapon cannot target people.
- A hero's deck target cannot retaliate against the ranged attack (Hero
  formation has no ranged retaliation).
- A ship-target picker lists **Attack ship** plus one **Attack <hero>** per
  exposed deck hero whenever at least one is aboard.
- The ship-target picker is the only weapon prompt: it shows the weapon select
  **and an upcast Damage field** (leading die count), then the target buttons
  resolve with that weapon and damage. Clicking a deck hero no longer opens a
  second weapon picker; "Attack ship" uses the same upcast dice. Upcasting is for
  **hero/unit casts aimed at a ship or deck**, not for ship-mounted weapon cards.
  A single reaching spell weapon still opens the picker so its upcast field is
  reachable; a mundane single-weapon shot fires directly.
  *Justification:* the old flow asked the same question twice (weapon in the
  target picker, then weapon again in the attack picker) and the second answer
  could disagree with the first. One window keeps the chosen weapon and the
  target together, and lets a caster upcast at the ship the same way as at a
  unit. *Example:* a deck caster picks `(m) Burning hands` and raises Damage to
  `3d6`; clicking `Attack Shrike J` fires that spell at the hull, and clicking
  `Attack Aria F` fires it at that deck hero.
- An **area/magic ship weapon** aimed at a deck rolls its to-hit against the
  chosen primary hero (war-machine AC +2). On a hit the magic window places
  **every exposed deck hero** in one horizontally stretched line across the
  middle, in arrival order (`stations[Deck].heroIds`). Each covered hero makes
  its own save and takes the rolled damage; hull/component/crew damage is not
  applied. The blast marker records the covered hero ids so every client
  resolves the same targets.
- A **hero-cast damage area spell** aimed at a deck hero uses the same deck
  window and covers **every exposed deck hero**, not just the clicked hero. Each
  covered hero saves separately against the shared roll; the caster spends one
  action and each damaged hero routs or is downed individually. *Justification:*
  an area effect physically covers the deck, so it must not magically stop at
  one hero. *Example:* a 10-ft radius spell dropped on a deck with four exposed
  heroes covers two of them; only those two save and take damage.
- **Verbose messages** for a deck blast add the shared damage dice faces and each
  covered hero's save total -> damage, e.g.
  `{16d10: 3,4,...} base 32 DC 15 -> Algleglex A 18->16, Flying fish B 9->32`
  (markers are `;`-separated; a no-save blast prints `Name damage` instead). Both
  the hero-cast path and the area ship-weapon-deck path use
  `formatDeckMagicDetail` (`deckMagic.ts`).
- The deck window draws each exposed hero as one **compact team-coloured marker**
  with its **hero portrait** (custom image, else race icon; the team shape is the
  small badge and the no-image fallback) and the name below, in a single
  stretched line (no per-hero token box), so all heroes stay on the one screen.
  The canvas is drawn as soon as the window mounts (it no longer waits for a
  hover or a Reset click). *Justification:* portraits make a deck full of heroes
  readable at a glance, and the old blank first frame looked like a broken
  window.
- Before the first blast, the **Game Master may drag any marker**, and **each
  exposed hero's owning team may drag that hero's marker**. Positions are
  broadcast through the magic-cast channel so every client sees the same layout.
  **Reset positions** (Game Master only) restores the automatic line; positions
  lock once the first blast marker is placed. *Justification:* the GM may be
  playing as a side (`gmAsPlayer`) and the old GM-only rule then left nobody able
  to arrange the line; token ownership keeps each side in control of its own
  heroes without letting a player move an opponent's marker.
- A hero downed on deck stays aboard at 0 HP; it does not fall to the ground or
  flee the map.

### End Step gate (wildspace)

The step cannot pass while a non-destroyed, piloted ship of the current alliance
has speed > 0 and either:
- has not declared speed this turn (“declare speed”), or
- still has current-step MP left.

No-pilot, speed-0, destroyed, atmosphere, and free-play ships are exempt. There
is **no stranded exemption** — ram/dodge are the intended future escapes.

---

## 5. Command log

New `SHIP` sub-step (migration 157):

```ts
{ type: 'SHIP', unitId: shipId, description, changes: [
  { field: 'hex', from, to },
  { field: 'facing', from, to },
  { field: 'row', from: null, to: shipRow }, // placement / full snapshot
] }
```

- Field names are camelCase; `ship_field_to_column` maps them to snake_case.
- `row` upserts (or deletes when `to` is null) the whole instance.
- Undo/redo/replay ride the same deltas, exactly like `STRUCTURE`/`ZONE`.
- Client optimistic apply: `useGameEngine` accepts `setShipLocal(shipId, patch)`
  (wired to `useShips`).

---

## 6. Key files

| Concern | File |
|---|---|
| Instance types/mappers/speed split | `src/packages/ships/lib/shipRuntime.ts` |
| Speed declaration + reachability | `src/packages/ships/lib/shipMoveCost.ts` |
| Scenario ship hook (load/realtime/optimistic) | `src/hooks/useShips.ts` |
| Step helper | `src/packages/world/lib/turnState.ts` (`advanceShipStep`) |
| Turn refresh | `src/hooks/useGameEngine.ts` (`endTurn`) |
| Placement + mode settings | `src/components/ScenarioMap/ScenarioMap.tsx`, `TopBar.tsx` |
| Migrations | `151` (stats/saves), `152` (mode/step), `153` (reload + AoE), `154` (ram/hull crew), `155` (instance columns), `156` (RLS), `157` (`SHIP` log), `158` (place insert fix), `159` (realtime/default/declared round), `160` (boarding fields), `161` (crew team), `162` (replica identity), `163` (Deck + hull split), `169` (card_state / universal card-step ledger), `209` (step-0 declaration: `ship_step` 0..5), `210` (pair locks: `locks jsonb`) |

---

## 7. Rules locked for the remaining slices

**Ship control belongs to the helmsman (the spelljammer).** Ownership/control
scans functional helm cards in deck order: first functional helm with a hero,
else first functional helm with an NPC crew. A destroyed first helm hands
control to the next functional helm. NPC crew default to team `blue`, so a crewed
ship always has a crew side. The ship never moves without a helm occupant.

A **captain** (a hero on a full Command bridge) may control a ship through a
**same-alliance NPC helmsman**. The captain is not attuned to the helm and cannot
pilot alone; if an enemy hero takes the helm, ownership flips immediately and the
old captain loses control.

The ship image has **two silhouette glow passes**:

- **Outer (larger) glow** = the helmsman's alliance colour (`ship.alliance`).
- **Inner (smaller) glow** = the crew team's alliance colour
  (`allianceOf(ship.crewTeam, alliances)`).

When both sides match the two passes share a colour. Contrasting rings flag an
odd split, e.g. a friendly hero holding the helm while the original enemy crew
still mans the decks: the ship moves on the friendly helmsman's turn while the
enemy-crewed weapon cards act on the enemy turn.

**Helmless drift (wildspace).** A ship with no living hero/crew on a functional
Helm (`shipHasPilot` false), alive, on the map and not hidden is **helmless**.
It cannot declare a new speed, cannot turn, and players cannot move it. It keeps
its last facing and last declared speed. Only the **DM** can drift it, and only
during its **crew side's alliance step** (not step 0 declaration), by dragging
along a **straight line** ahead of its current facing up to the remaining drift
budget. The budget is the last speed split across the 5 steps with the normal
`splitSpeedAcrossSteps` split minus `speedSpent`; unused drift movement is lost
when the step advances. In atmosphere a helmless ship **stops** and neither
drifts nor moves.

Drift collisions resolve as follows (normal message states the DC/chance and
result; verbose shows the d20 face):

- **Structure or uncontrolled target ship** (speed 0 or no pilot): flat d20,
  no modifiers, **DC 9 (9-20 collides = 60%, 1-8 miss)**. On a miss the drift
  passes through the hex; on a hit use the existing no-Ram collision damage
  (half collision dice, DT-gated, no lock). A structure holds the ship before
  it unless destroyed (then the ship enters and stops). A ship collision stops
  the drift before the target hex.
- **Moving target ship** (speed > 0 with a pilot): the target makes its Helm
  dodge (d20 + best Helm Wis/Int + pending command bonus vs DC 15; a consumed
  command bonus is spent as usual). Success means no collision and the drift
  **continues past** the target; failure resolves no-Ram collision damage and
  stops the drift before the target.
- **Land units** in a passed hex: the drifting ship rolls collision damage and
  applies it to **every** non-attached unit in that hex, then **continues
  drifting**.

Unused drift movement blocks End Step while that crew side is ending: the DM
can drift it, explicitly **forfeit** the remaining drift, **hide** the ship
(the reminder skips hidden ships), or use the DM-only Ship Window **Stop drift
(speed 0)** button (writes last/declared speed 0 and clears the step budget).
Helmless ships are not listed in the speed declaration phase.
*Justification:* without a helm nobody can steer, so the ship can only continue
on its last heading and speed; the DM resolves the uncontrolled straight drift.
*Example:* an 8-speed helmless Gunboat at step 1 has 2 drift hexes; the DM drags
it 2 hexes straight ahead. If a structure is on the second hex, roll d20: 14 is
a collision (no-Ram structure damage, ship stops), 3 misses and the drift
passes through.

**Weapon control is separate from ship control.** Each card's leader is the
**highest-level living hero on that card**; otherwise its **NPC crew** lead it.
`shipAccess.shipCardLeaderTeam` returns that team (leader hero → `ship.crewTeam`).

- Weapon loading is manual during a step: a hero on the card can **Load** it,
  the captain can issue **Command Load**, or the helmsman **Helm Load** (one step
  each). At the **end of a step/turn** unused resources auto-load a weapon card
  whose side just ended (see "End-of-step auto-load" below). There is no
  start-of-step crew auto-load and no batch load.
- **Manual Load/Fire** may only be ordered on the **acting hero/captain's
  alliance turn**. Free play ignores the turn gate; the DM always bypasses it.
- **Firing hostility** follows the **firing actor's** alliance, while the target
  ship's side is its helmsman's. A DM or an ownerless target is not treated as
  allied.

`ship_spelljammer.team` is never written by the client and is not consulted for
any of these gates; helm ownership and card leadership are canonical.

**Hero transitions.** Attach, detach, embark, and disembark: boarding uses the
universal reach rule (beside at the same elevation, or sharing the ship's hex
within 10 ft above or below); detaching from a unit requires an adjacent
destination (same-hex detach is allowed).

**Hero tokens on the deck.** Token visual width = `min(card width, card height)
× 1.2` (min card width 64px); the drag hitbox is 50% of the token. Horizontal
clamping uses the hitbox (transparent edges can extrude sideways); vertical
clamping uses the full token (no spill onto cards above/below). The canvas is
rendered at 200% deck zoom × device pixel ratio so the enlarged token stays crisp
at maximum zoom and scales down with the deck.

**Card UI.** Weapon cards show AC/DT/Dmg plus `load x/y`/`Armed` and a Fire
button. Crew slots show actual occupants (heroes first, then crew), with hollow
slots for remaining crew requirement. The runtime deck follows the ship's
6-direction `facing` according to the per-device **Rotate ship layout with the
ship** setting (Scenario Settings → This device):

- **On (default):** the region layout rotates in 60° steps (Bow, Port, Body,
  Starboard, Stern) and every card, label, crew token and text block rotates with
  it. The weapon firing-arc dial is counter-adjusted so its sectors still point
  the same way as the map ship/Bow. This keeps the deck spatially aligned with the
  ship, at the cost of sideways text at some facings.
- **Off:** the layout always points up (Bow at the top) and cards stay upright.
  The firing-arc dial still rotates with `facing`, so the player can read where
  each weapon points on the map.

Example: a ship facing east turns the whole deck sideways when the setting is on;
when it is off, the deck stays bow-up and only the arc dials show the eastward
facing. This is a per-device preference because it is a readability choice, not a
table rule.

Rotation never shrinks the cards; the rotated deck may extend past the viewport
and is inspected with the existing pan/zoom. Hovering any weapon card previews
its firing area (white normal, amber disadvantage) on the scenario map in both
modes, so the player can confirm the ship's facing without opening fire
targeting. Hero-token canvases are rendered at 200% deck zoom × device pixel
ratio, so they stay crisp at the maximum zoom and simply scale down as the deck
zooms out. The Ship Editor/dry-dock schematic remains north-up (no runtime
facing). A boarded hero's hover tooltip replaces the raw STR/DEX/CON/INT/WIS/CHA
line with **Actions: unused/total** (red
at 0) and keeps the six skill bonuses. Dragging a hero token off the ship window
to an adjacent map hex disembarks it (same elevation, unoccupied, target-hex
terrain MP).

**Deck & hull.** Every ship has a mandatory hittable **Deck** card carved out of
the hull: `deck = max(1, round(hull x 0.2))`, `hull = allocated - deck` - with
one exception: a **one-point hull allocation goes to the Hull** (`hull 1 /
deck 0`) and the 0-box Deck card is **not created**. A one-point ship must be
destroyable, and the Deck is the open entry point; with no Deck card the ship is
entered via **Cargo** (the backup entrance). Deck is movable in the Ship Editor
but non-removable when it exists.

**Hull holds the ship together.** The Hull is the structural spine: when every
Hull box is destroyed the ship is **destroyed** and its HP is 0, regardless of
any HP left. A destroyed **Deck alone does not destroy** the ship.
**The Hull repair station survives 0 HP while at least one Hull box remains** -
it keeps its 3 slots and its card step, because repairing HP is the only field
way back. When the Hull itself has 0 boxes, the Hull card loses its step too and
only a **dry dock** can restore it. Deck and other cards can be at 0 boxes
without destroying the ship.

**Operational again.** A ship returns to service only when the **Hull has at
least one surviving box and HP > 0**. The Deck is not required for operation
(entrance via Cargo). Field repair restores HP (never a Hull box); the dry dock
restores every destroyed box, including Hull boxes. Fully destroyed cards stay
destroyed until the dry dock.

**Destroyed state.** A destroyed ship (Hull gone or HP 0):
- is greyed on the map like a dead hero; it does not fall in atmosphere and does
  not drift in space (both explicitly **out of game scope** - the token stays at
  its hex/elevation);
- is immobile: **players** cannot drag, rotate or declare speed. The **DM** may
  drag the wreck as a free reposition (no pool/HP/dodge). Other players can still
  click/double-click to inspect;
- at **0 HP with at least one Hull box**: every card except the **Hull** reads 0
  card steps (Helm/Sail/Rudder/Bridge/components **and weapons**), so the Hull
  repair station is the only thing that works;
- with **0 Hull boxes**: every card reads 0 steps, the Hull included. Only a dry
  dock can restore the ship;
- weapons are not special: they are blocked by 0 steps exactly like every other
  card (no hard block and no separate weapon rule);
- no longer projects a ship ZoC (but still occupies its hex);
- recovers its colour/movement/steps when it is operational again (the stored
  card ledger is untouched, so restoring HP/hull boxes restores the same steps).

The Hull card is a hard **3-slot repair station** on every ship. Its slots appear
only while occupied: a hero/crew dropped on the card shows the three circles, and
they disappear again when the card is empty. Those slots do **not** count toward
the ship's min/full crew and are **not** filled by Auto assign; they are filled by
hand (context menu **Fill station**, or dropping heroes). A card's hero capacity
still equals its crew requirement; **Deck and Cargo are unlimited** hero holders.
Boarded heroes default to the Deck (the primary gathering spot), then Cargo.
There is no crew-quarters displacement. Sail and rudder crew share one pool:
`max(1, ceil((sails + 2 × rudders) / 4))`.

**Crew checks.** Generic crew default to Str 12, Dex 14, Con 14, Int 10, Wis
12, Cha 8 and implicitly have CrewSkill (+2 on ship checks). Heroes use their
own stat + proficiency, never CrewSkill. Sail speed uses Con (DC current
speed+10), rudder MC uses Int (DC `20 − effective MC`), the **Helmsman** check
(control, ramming and dodging) uses the **higher of Wis or Int**, bridge uses Int
(and only functions at its full crew complement), and repair uses Str.
Grounding is an **atmosphere** concept: in wildspace the ship is never
“grounded” for sail/rudder rules, so Speed +/- and Trim MC stay available there
regardless of `elevation` (which stays 0 in space).

**Sail maxing and sail trimming** are one-check **card functions**. Each attempt
spends **1 card step** and **1 action from every living hero on the card** (NPC
crew conceptually spend an action but have no tracked pool); with no hero on the
card, the **captain** (or **helmsman** when no captain exists) pays instead. With
nobody to pay, the attempt is blocked. The check uses the best occupant's bonus
(crew or hero): Con vs `current speed + 10` for sail maxing, Int vs
`20 − effective MC` for sail trimming (effective MC includes any rudder trim
already applied this turn). A failed check still spends the action/card step and
is logged/messaged. **Each can succeed only once per turn** (both Speed +/− for
sail maxing, Trim MC for trimming); a success locks that card function until the
ship's next turn, and the effect lasts until end of turn — `mcReduction` and
`speedBonus` survive wildspace step changes and clear only when the turn number
advances.
The same permission gate as repair applies (a player with a hero on the card, the
captain, a helmsman when no captain exists, or the DM). A successful sail maxing
adds ±1 to the turn's **`speedBonus`** (the displayed/effective speed, the MC
band and, in atmosphere, the FP pool max) **and** shifts the current wildspace
step budget by the same amount (soft lower clamp at 0, no upper clamp; above 13
shows a warning). In atmosphere only the bonus applies (the pool grows); the
step budget is a wildspace concept. Rudder trim stores `mcReduction = 1` for the
turn and the Ship Window MC reads the effective value with a green `-1` marker.
In verbose mode both sail checks name the action (`Sail maxing +1 speed`,
`Sail trimming`) and show the `D20` face, bonus and **DC** (skill checks use a
Difficulty Class, never Armour Class).

**Spelljamming.** Spelljamming is a **Helmsman-only action**, usable **once per
turn** (`spelljamTurn`) in both modes:

- **Wildspace:** during the ship's **own alliance step** (step 1-5), or during the
  step-0 speed declaration (buying speed hexes as part of that declaration). If
  the declaration uses spelljamming (`extraHexes != 0`), `spelljamTurn` is marked
  used and the Helm Spelljamming button is unavailable for the rest of that turn.
- **Atmosphere:** during the ship's **own turn**.

**Payer cost.** A hero on the Helm pays **1 action + 1 Helm card step**. An
**NPC-crewed Helm** needs a living **captain on the Bridge**; the captain pays
**1 action + 1 Bridge card step**, and the Helm card pays **1 Helm card step**.
With no hero on the Helm and no captain, Spelljamming is unavailable. The
step-0 declaration spelljamming is part of the declaration (no extra action or
card step; card actions are forbidden in step 0). The dialog takes any +/-
speed hexes and shows the live slot cost, `|hexes| x max(1, round(totalMass/10))`
(`spellSlotCostForHexes`, the same formula the declaration uses). A Helm action
adds `speedBonus` and, in wildspace, shifts the current step budget by the same
amount (`adjustStepBudget`, like sail maxing); in atmosphere `speedBonus` changes
the pool as before.

**Cumulative Helm spell slots.** Every Helm card records a cumulative
`spellSlotsUsed` counter in its `cardState` entry (never reset by turns; preserved
through locks, command bonuses and auto-load). Declaration spelljamming adds its
slot cost to the **active Helm** (`shipHelmOwner` card key); Helm Spelljamming
adds to the clicked Helm card. The counter is shown as `Spell slots used: N` on
the Helm card and tooltip, in the Ship Window note, and in the Spelljamming
dialog; the command message also names the slots spent. Slots are still
soft-tracked on hero sheets (no hero spell-slot counter).
*Justification:* an NPC helm crew still needs the captain's order (extra Bridge
action/step), while a hero helmsman acts directly; a cumulative per-Helm counter
records table spell-slot usage without tracking every hero sheet. *Example:* a
hero on the Helm casts Spelljamming +2 on their own wildspace step: 1 Helm action
+ 1 Helm card step, speed +2 for the turn (current step budget +2), and the
Helm's total rises by `2 x slot cost`. With an NPC Helm, the captain spends 1
action + 1 Bridge step and the Helm spends 1 Helm step.

**DM runtime card editor.** The DM can right-click any card (component, Hull/
Deck/Cargo/optional, or weapon) in the Ship Window and choose **Edit card...**
(non-DM right-click behavior is unchanged). The modal edits this placed ship's
clicked card only via `build.cardOverrides[cardKey]` (no template/library or
other-card changes): name, boxes/tons, AC, DT, crew required; for weapons also
damage, reload steps, current load progress, range/min/max, attacks, max crew
targets, grapple, ram type and firing arcs (stored in `build.weaponArcs`).
Overrides are merged by the card-spec readers (`shipWeaponCards`,
`shipHitCards`, `shipStationCards`, `ShipLayout`); ship-wide derived totals remain
the original snapshot totals. Box state is edited separately: Destroy card
(`destroyed = tons`), Fix 1 box, Restore full card (clears repair lock and jam),
or a direct destroyed-box value. DM edits bypass repairing/kit/check/cost: box
edits clear `repairLockTurn` and never create a repairing lock, and the card is
immediately in the state set. Save writes one undoable/replayable `SHIP` command
(`snapshot`, `boxState`, `cardState`, `reload`); no migration.

Repair is the Hull card's card function. It needs **3 heroes/crew on the Hull
card** and **one Ship repair kit**. The first **HP-healing** repair of the turn
rolls `1d8 + best repair bonus` (Str + proficiency, +2 for NPC crew); every later
repair that turn rolls only `1d8`. HP is capped at **80% of max**. If HP is
already at the cap no HP is healed and the skill bonus is not consumed. The same
action also attempts **one ton** of a damaged non-Hull card with a **DC 15
repair check** (`d20 + repair bonus`, plus any pending Bridge command bonus).
Only **one component repair can succeed per turn**; failed attempts still consume
the kit and card step, and after a success no further component can be restored
until the next turn. Hull boxes are **dry-dock only** - a field repair never
restores a Hull box; clicking the Hull card always means HP only. Clicking the
Hull card is an explicit HP-only choice even when damaged components are also
highlighted (it never shows the "choose a damaged card" prompt). There is no
"nothing to repair" abort for a component attempt: a failed check still spends
the kit and step. In verbose mode the repair message shows the `1d8` face, the
repair bonus when it applied, and the component `D20` vs DC 15 roll.

**Repaired from destroyed lockout.** A successful field repair restores one
intact box relative to the card's tonnage: a **fully destroyed** card (0 intact
boxes, even if its stored destroyed count exceeded its tons) becomes **1 intact
box** (`restoreCardBox`); a partially damaged card gains one intact box up to
its full tonnage. A card restored from fully destroyed is **repairing** until
the **next turn** (in wildspace the rest of this round's steps; in atmosphere
the rest of the turn): it has its box/tonnage and shows `Repairing - usable next
turn`, its step badge reads **5/5**, but it is **not usable/functioning** this
turn. All card functions, weapons and passive hardware effects are disabled
while repairing: a repairing Helm provides no ownership/pilot/helmsman, a
repairing Bridge provides no captain, and a repairing Sail/Rudder counts as 0
functional hardware (so a repaired 1.5-ton Rudder with 1 ton intact provides
**1 rudder next turn** via `ceil(survivingTons / 1.5)`, but 0 while repairing).
A fully destroyed card never shows the repairing marker or `Helm under repair`
(only the destroyed X/`0/n`); the Ship Window shows `Helm under repair - usable
next turn.` only while the Helm has an intact box and a repair lock. Repairing a
damaged-but-not-destroyed card does not lock it. Negative-action approval cannot
bypass the lock.
*Justification:* a wrecked component that was rebuilt in the field needs the
crew's attention for the rest of the turn, and it prevents a destroy-repair-fire
loop in the same step. *Example:* a Ballista with both boxes destroyed is
restored by a Hull repair during wildspace step 1; it is marked `Repairing -
usable next turn` and cannot Load or Fire in steps 1-5, becoming usable on the
next round's turn. The card marker tells players why the buttons are disabled.
If a Helm card is restored the same way, the ship is treated as helmless for the
rest of the turn; the repair lock is cleared at the next turn boundary.
The repair lock only blocks the card's **actions**: the restored box is a normal
target and can be destroyed again while the card waits for next turn (the
destroyed X returns when its last box is gone).

A repair spends **1 card step** and **1 action from every hero on the Hull card**
(crew cost nothing); when no hero is on the card, the **captain** (or the
**helmsman** when no captain exists) pays the action instead. Trigger it as a
same-team player with a hero on the card, the captain, a helmsman when no captain
exists, or the DM. **Click Repair, then click a card on the deck**: every damaged
non-Hull card is highlighted for restoring one ton, and clicking the Hull card
repairs HP only. Click Repair again to cancel. When the repair must go negative
(no card steps or a hull hero has no action), clicking the target opens the same
approval dialog used by the other card actions.

**Repair button gate.** The button is enabled only when a **Ship repair kit** is
in cargo **and** (`HP < 80% max` **or** a damaged non-Hull card exists) **and**
the Hull still has at least one box. A hull wreck shows "only a dry dock can
restore it" and cannot be field-repaired. Below the cap with no damaged
components, Repair heals HP directly; at/above the cap with damaged components,
the same button spends a kit to attempt a component box (HP gain 0). When no
component is repairable that turn, the button falls back to HP only.

**Card steps.** Every card function except Fill/Empty station spends one of the
card's **5 card steps per turn** (the Helm too - turning spends one). Wildspace:
at step N a card may have at most `5 - (N - 1)` steps left (use it or lose it -
an unused step is forfeited), and no card action is allowed during the step-0
declaration. Atmosphere: all five are available during the turn. The
bottom-center badge shows that capped remaining; a card that already acted this
ship step is additionally gated and its buttons read `This card already acted
this ship step; it can act again next step (N left this turn).`, re-enabling next
step. Once a card is at 5/5, an approved **negative action** may still use
it: the function happens, but no card step is spent and the hero action is logged
as a separate `OTHER_ACTION` command. Fill/Empty station is free for the captain,
the DM, and a hero on their own card; a helmsman working a different card pays 1
action + 1 Helm step per send/recall, but a card with a living hero on it is
"local" and free (the helmsman is remote-controlling). A **destroyed
ship at 0 HP with at least one Hull box has 0 steps on every card except the
Hull**; a **hull wreck (0 Hull boxes) has 0 steps on every card, the Hull
included**. Weapons follow the same rule as every other card. The stored ledger
is untouched, so restoring the ship restores the same steps.

**End-of-step / end-of-turn auto-load.** When an alliance's step (wildspace) or
turn (atmosphere) ends, weapon cards whose side just ended (`shipCardLeaderTeam`
- the highest-level living hero on the card, else the NPC crew team) convert
unused resources into loading. Requires full weapon crew, an unarmed weapon with
`reloadSteps > 0`, a non-ram weapon, an intact card (not destroyed, not
repair-locked), and the card's side being the one that just ended. The
declaration step 0 never auto-loads, and free play has no ending side.

- **Wildspace, DM/crew weapon (no hero on the card):** if the card did not spend
  its step this ship step, spend that one unused card step to advance reload by
  1 (one load per weapon card per step).
- **Wildspace, hero weapon:** only when a living hero on the card spent **zero
  actions this step** (actions still equal the step's start allowance
  `5 - (step - 1)`, clamped to `hero_actions_per_turn`). One such hero pays **1
  action + the card's unused step** and advances reload by 1. A hero who already
  acted this step does not auto-load.
- **Atmosphere, hero weapon:** each living hero on the card converts **all
  remaining actions** into loads at end of turn: 1 hero action + 1 card step per
  load, stopping when the hero has no actions, the card has no remaining steps
  this turn, or the weapon becomes armed. Multiple heroes on the card continue in
  order (highest level first) under the same card-step limit.
- **Atmosphere, DM/crew weapon:** spend **all unused card steps** this turn
  loading, stopping when armed.

Auto-load spends the real resources in the same `END_TURN` command (undoable and
replayable) before the wildspace action cap and turn refresh. The end-of-turn
message is multi-line: header `End of turn - <next alliance> turn begins`, then
one `<Ship name> auto-load:` line per ship, then each auto-load event indented
two spaces on its own line; effect/damage lines are separate lines too. Messages
name the actor and the resources used. *Justification:* unused steps and actions are lost
at the end of the step/turn (use-it-or-lose-it), so an idle crew/hero would
otherwise leave a weapon unloaded for no benefit; converting the lost resource
into loading keeps the action economy intact, and limiting the hero to an idle
wildspace step prevents auto-load from stealing a step the hero could have used
for something else. *Examples:* wildspace crew weapon shows `Gunboat A crew
auto-loaded Ballista +1 (1/2) - 1 card step`; an idle wildspace hero shows `Aria
auto-loaded Ballista +1 (1/2) - 1 action`; an atmosphere hero with 2 leftover
actions and a reload-2 weapon shows `Aria auto-loaded Ballista +2 (armed) - 2
actions`. **Repair lock** takes precedence: a card repaired from destroyed this
turn never auto-loads.

**Hero action = home-card step.** A ship-card hero action always spends one step
on the card the hero occupies. If the action controls another card, that card
also spends its step(s). So a captain on the Bridge firing a weapon spends a
Bridge step **and** a weapon step; a helmsman on the Helm does the same with a
Helm step. With 0 steps on the home card the action is hard-blocked (negative
action approval does not bypass a missing card step). This applies to **ram,
sail maxing, rudder trim and hull repair** as well as fire/load: the payer's home
card step is consumed before the controlled card step, so one hero can take at
most one ship-card action per step. Moving the ship and a Bridge crew redirect
are free of actions/steps; movement still spends the ship's MP/FP/speed pool.

**Ram.** A ship weapon whose **Ram type** is *Piercing* or *Blunt* supplies the
ram type and damage cap, but there is **no Ram card button**. A ram is a **ship
drop** onto a hostile ship or a blocking structure in one of the two forward
hexes; see **Ram / collision** below for the full rule. Ram cards therefore have
no Fire, Load, Command Fire, Helm Fire, crew or Ram buttons. Only the ship’s
**helmsman/controller** may order it (hero helm, or a same-alliance captain/DM
through an NPC helm); weapon card heroes and crew do not authorize it. The drop
requires an available helm/bridge action and the Helm card step; a captain
through an NPC helm also spends the Bridge step. No Ram card step is spent.
A missing movement, action or step blocks with a message.

Damage: `min(floor(effectiveMass / 5), authored max dice) d
(min(straightLineDistance x 2, authored max faces))`. The straight-line distance
includes the drop’s approach step. The authored **Damage** field on a ram weapon
is the cap (currently `16d10`). Every ram/collision amount is **DT-gated** by the
struck ship/structure: below DT = 0 damage and no destroyed box. *Example:* an
80-ton ship that has travelled 5 hexes without turning and drops one hex rolls
`16d10` (80 / 5 = 16 dice, 5 x 2 = 10 faces); against a ship with DT 15, a roll
of 12 is deflected.

- **Piercing hit:** both ships **lock** (pair lock), both **shift 1 hex in the
  approach direction** (`hexDirIndex(attacker, target)`), and both have
  **movement set to 0 for the ramming round**. Gold anchor on both. The pair lock
  persists until disengaged.
- **Blunt / no-ram hit:** the attacker stops for the round and moves into the
  target’s old hex when the target moves. The target is pushed **2 hexes** if the
  attacker’s effective mass is lower, **3 hexes** if equal or higher. A front push
  reduces its declared speed by the pushed distance; a rear push adds it. A ship
  **without a Ram weapon** uses this geometry and both ships take **half the
  roll** (DT-gated), with no lock.
- **Collision:** if a shifted/pushed ship reaches another ship, structure, unit,
  hero or area effect, it stops at the last free hex and both the moving ship and
  the obstacle take collision damage. The collision speed is the shift/push
  distance (1 piercing, 2 or 3 blunt); a rear push uses the pushed ship’s
  straight-line distance since its last facing change. Collision damage is
  `shipCollisionDamage` (half the ram dice count) and is DT-gated per ship or
  structure; units/heroes have no DT and take it in full.
- **Structure ram:** no contest. With a Ram weapon the structure takes the full
  roll and the ship half; without one both take half. If the structure survives,
  the ship stops in the approach hex; if destroyed, it enters the structure hex.
  No lock, no push.
- **Miss:** no damage, no lock, no push; the movement point and the helm/bridge
  action and step are spent.

**Locked ships.** A lock stores an outgoing pair edge on the locker’s ship
(`locks: [{ targetShipId, kind: "piercing" | "grapple" }]`); the target’s
incoming lock is derived by scanning the other ships. A ship can have several
outgoing and incoming locks. The ShipWindow summary lists every lock (other ship
and type). A locked ship cannot move, turn or start a ram, but can still be
targeted by another ram and can still fire/load/repair. If a locked ship is
destroyed or deleted, every lock involving it is cleared.

- **Ramming round:** the ships stopped by the ram have their movement set to 0
  (wildspace step budgets zeroed; atmosphere pools spent). Their declared speed
  is kept for the next round.
- **Following rounds:** at the next step-0 declaration a locked ship can declare
  a new speed. While locked it cannot move; in space the step’s speed allocation
  is lost each step (the speed left shrinks as the step advances), and at the end
  of step 5 the leftover is lost as normal. In atmosphere the full atmospheric
  speed/pool is shown and not deducted while locked; as soon as the lock is
  broken the ship can use the full pool that turn.
- **Disengage:** the Helm card shows **Disengage** while locked (the Dodge button
  is removed; Dodge is the automatic Helm check described below). A target (or a piercing lock creator releasing its own
  lock) makes one pilot check: **1 action + Helm card step** (a failed attempt is
  still spent), `max(Wis, Int) + PB + CrewSkill` vs `8 + the highest helm check
  among every ship it is locked to (incoming and outgoing)`. Success removes all
  **incoming** locks plus the ship’s own **outgoing non-grapple** locks; outgoing
  **grapple** locks are kept. Other locks are unaffected. A **grapple** lock
  creator may release its outgoing grapple for free at any time (the summary
  Release button or Disengage). The DM may remove any outgoing lock for free.
  The lock summary is read-only for the target.
- All ram, push, collision, lock, disengage and release events are described in
  messages; verbose messages add the dice and check details.

**Grapple weapon (not a Ram type).** The `grapple` flag on a **normal ship
weapon** makes it a grapple weapon. It keeps normal range/arcs and reload steps,
but only **Command Load/Fire** and **Helm Load/Fire** are shown; there are no
Local or Crew buttons and no crew is required on its card. It deals its authored
**fixed damage** (currently `4d10`) to the target only (no self-damage). On a
**ship** hit that **penetrates the target’s damage threshold**, both ships lock
(both movement set to 0 for the ramming round, anchors) and follow the same lock
and locked-speed rules. The Ram type list stays **None / Piercing / Blunt**.

**Weapon/Ram targeting cursor.** While a ship weapon or ram is waiting for a
target, the map cursor is the same amber concentric-ring marker used for the
reaction target (`#f59e0b`). This makes the target-select mode unmistakable.

**Deck pan/zoom.** The deck viewport is a fixed box (fills the ship-window
border / the Ship Editor right column), with no horizontal or vertical
scrollbars. The deck is drawn with `translate(offsetX, offsetY) scale(zoom)`:
- Minimum zoom is the fit scale (`min(viewportW/contentW, viewportH/contentH, 1)`),
  so all cards can always be brought on screen; maximum zoom is 2x.
- Wheel zoom anchors at the mouse: `world = (mouse - offset) / zoom`, then
  `offset = mouse - world * newZoom`. The point under the cursor stays put.
- Middle-mouse drag moves the deck like the scenario map (window-level drag, no
  scrollbars); vertical and horizontal panning both work.
- Hero tokens are measured unzoomed and scale once; the drag ghost is portaled
  to `document.body` so it follows the pointer. Card right-click is always
  consumed (the editor opens its card menu; the runtime suppresses the browser
  menu).

**Crew roster UI.** Shared `CrewRoster`/`CrewAdjustDialog`/`RepeatStepper` in the
Ship Editor and scenario ship window. Crew are grouped by **name + level + stats
+ cost, ignoring HP**; unnamed/auto-named crew display as **Crew**, and dead
groups show a skull. Rows have a narrow leading count column (2 digits) showing
how many crew are available in that line, then Name/Level plus a tiny skull slot
(the station/status column was removed); the inline `xN` suffix is gone. The
scenario roster lists **only unassigned/reserve crew** — anyone on a station
already appears on that station card, so repeating them hid the reserve pool.
Example: 5 identical Crew with 2 on a weapon card → the roster shows `3 Crew`
and the weapon card shows the 2. The Ship Editor has no station assignment, so
all its crew are available. The panel header reads **Crew reserve**, with
**+ Add crew** on the top right (visible but disabled in a read-only preview);
**Auto**/**Clear** sit in a footer row at the bottom of the frame. The empty state
reads **No crew in reserve**. The `+/-` Adjust dialog acts on the
whole group, and dead groups Revive (full/partial) or Discard together. Runtime
edits update the snapshot, crew state, station lists, and recompute stats;
adjusting an available group preserves assigned crew. Crew, hero and card hover
tooltips are bounded to their panel: below-right first, then left/above when
space is short.

**Ship summary.** The left panel order is AC/DT, HP, Mass, indented **Current**
(`performanceMass`), **Crew**, **Food & water** with indented **Min** and **Full**,
**Acceleration**, **MC**, then **Speed**. Only current values update live.
- **Acceleration** is `floor(stats.accel)` in gameplay.
- **Atmosphere MC** is the single base MC (`ceil(stats.mcRaw)`, no speed band);
  **wildspace MC** keeps the three speed bands. The drag preview, move/rotate
  gates, back readout and rudder-trim DC all use the same `shipMC` helper, so the
  displayed MC can never disagree with the turn gate.
- **Speed** is exclusive to the mode: atmosphere shows `atmosphericSpeed`;
  wildspace shows the declared speed (or “Not declared”, with the re-declare
  button). “Atmo speed” and a separate space row are not shown together.

A **Best in ship skill** block below the summary lists the best living crew plus
**every living boarded hero**, regardless of which station card the hero occupies,
for **Repair (Hull)**, **Weapon handling**, **Sail maxing (Sail)**,
**Captaincy-Int (Bridge)**, **Captaincy-Cha (Bridge)**, **Sail trimming
(Rudder)** and **Helmsmanship (Helm)**, in that order.
Helmsmanship uses the higher of Wisdom or Intelligence. Crew and hero hover
summaries use the same order in a two-column grid
(Repair / Captaincy-Int, Weapon / Sail trimming, Sail maxing / Captaincy-Cha,
Helm). It stays visible to every viewer.

**Bridge card status.** The Bridge card shows an action-style **Command bonus**
button in place of its note. It lights when the bridge has its full crew
complement (the bridge only functions fully crewed) and the viewer is the
captain's player or the DM.

**Intelligence captaincy (Command bonus).** The captain awards
`Int + proficiency − 5` to one card; the bonus must be **positive** (the control
is unavailable at 0 or lower). Click
**Command bonus**, then click a target card (weapons, Sail, Rudder, Hull, Helm or
Ram): the target shows a thick gold badge with `+N` at the middle top of the
card. Awarding costs **one Bridge card step and one captain action**; the card-step
ledger enforces the frequency limit (up to 5 per turn in atmosphere and at most
once per ship step in wildspace), and a captain with no actions left may still
award through the shared negative-action approval dialog. A card holds **at most
one pending bonus**; awarding again to the same card is refused. The pending
bonus is consumed by that card's next **d20 card roll** — weapon attack, sail
maxing, sail trimming, the repair DC 15 component check, a ram contest (awarded to
the Ram card) or a barrel dodge (awarded to the Helm card). Non-roll outputs
(repair HP, weapon damage, load progress) are not changed, and a function with no
d20 roll does not consume the bonus. An unspent bonus expires at end of turn.
Verbose reports show the applied command bonus next to the roll. **Captaincy is
displayed as `Int + PB − 5` everywhere** (crew hover keeps their CrewSkill +2:
`Int + PB + 2 − 5`; only heroes can actually captain); the Best in ship skill
Captaincy row and the Bridge card hover use the same values.

**Charisma captaincy.** Charisma is the reload-efficiency captaincy: the
captain's `Command Load` rolls `Cha + PB − 5` vs DC 15 and a success restores both
the captain action and the Bridge step (see **Weapon reload**). It exists only
for that order; Command bonus and the Best-in-ship Captaincy-Int row stay
Intelligence-based. The two Captaincy rows in Best in ship skill show the best
Int and Cha candidates separately.

**Station roles, card functions, and card visibility.** `shipViewerAccess`
(`packages/ships/lib/shipAccess.ts`) derives the viewer's role from the ship's
station cards and the heroes aboard. Units have no per-player owner, so "my
hero" means a hero whose `team` matches the viewer's team (same-team players
share the role).
- **Captain** = my hero is on a **functional** Bridge while every functional
  Bridge card is at full complement (crew + heroes ≥ required).
- **Helmsman** = my hero is on a **functional** Helm card.
- A **destroyed** Bridge/Helm card grants none of its role powers, exactly like an
  undermanned Bridge: a destroyed Bridge cannot make a captain (no reveal-all, no
  cross-card management), and a destroyed Helm cannot make a helmsman (no
  reveal-all/manage-all) or move the ship even with a hero standing on it.
- **Destroyed-card occupants.** When a card loses its last box (weapon or ram
  damage), its NPC crew return to reserve and its heroes stay aboard with
  `shipStationKey` cleared, so they fall back to Deck/Cargo. The destroyed card
  has 0 crew slots, **Fill station** is rejected, and heroes cannot be moved onto
  it. The cleanup rides the same command as the damage, so undo restores the
  occupants.
- **Visibility:** the DM, a captain, **or a helmsman** sees every card in full
  and every hero on every card. Any other player sees **full detail on every card
  one of their heroes occupies** (full hero tooltips there too); a hero with no
  station key falls back to Deck/Cargo, and that fallback card counts as theirs.
  Every other card renders **name + boundary only** (no boxes, AC/DT, crew,
  weapon info, card functions, status tint, hero tokens, or tooltip). One public
  exception: heroes on the **Deck card** are identifiable to every viewer even on
  a minimal Deck card, as **icon + name only** (no tooltip, context menu, drag,
  or card detail). A player with no hero aboard sees every card name+boundary
  only, plus those public Deck heroes.
- **Destroyed-card marker:** a card whose remaining tonnage is 0 (boxState >=
  tons; Hull included at 0 boxes) draws a thin **X across the card** matching the
  card border style (1px `gray-600`, or `slate-300` on reinforced cards) with a
  dark tint. It is public to every viewer, including the minimal name+boundary view
  and dry-dock previews (from the version's `damage`), and it **replaces** the red
  crew-status tint on that card so "destroyed" and "functional but uncrewed /
  partially crewed (red)" are visually distinct. Functional cards keep their red
  (uncrewed/under-crewed) and yellow (partial crew) tints for detail viewers.
- **Crew management (Fill/Empty, Auto, Clear, Fill Helm, crew team):** the DM
  and a captain manage every card freely. A helmsman may always **Send Crew /
  Recall crew** on any card (1 helmsman action + 1 Helm step per send/recall on a
  card with no hero on it; no destination-card step); a card with a living hero
  on it is **local** and free. The other crew-management controls remain
  available only while no captain exists. Any other stationed hero manages only
  their own card(s).

| Order | Command (Bridge captain) | Helm (helmsman) | Hero on the weapon card | Crew (DM, no hero aboard) |
|---|---|---|---|---|
| Load | - | - | 1 action from every hero on the card + 1 weapon step | - |
| Command Load | 1 action + Bridge step + 1 weapon step; Cha DC 15 waives both on success | - | - | - |
| Helm Load | - | 1 action + Helm step + 1 weapon step | - | - |
| Crew Load | - | - | - | 1 weapon step |
| Fire | - | - | 1 action from every hero on the card + 1 weapon step | - |
| Command Fire | 1 action + Bridge step + 1 weapon step | - | - | - |
| Helm Fire | - | 1 action + Helm step + 1 weapon step | - | - |
| Crew Fire | - | - | - | 1 weapon step |
| See all cards | free | free | own card only | - |
| Redirect crew | free | 1 action + Helm step (free on a card with a hero) | own card only (free) | free |
| Move ship | current helm-control rule; spends the pool, no action/step | free of action/step; spends the pool | - | - |
| Turn ship | captain action + Bridge step + Helm step (NPC helm) | 1 action + Helm step | - | - |
| Command bonus | 1 action + Bridge step; positive Int only | - | - | - |

Every button is its own payer: `Load`/`Fire` spends the card hero's action,
`Command Load`/`Command Fire` spends the captain, `Helm Load`/`Helm Fire` spends
the helmsman. A same-team hero on the weapon card outranks both orders, so
Command/Helm are disabled for that card (use `Load`/`Fire`). A different-team
weapon hero and the ship's captain/helmsman **coexist**: the hero's player sees
`Load`/`Fire` and the ship side sees `Command`/`Helm`. When both a captain and a
helmsman are aboard, **both** the Command and Helm buttons are shown, each
disabled for a viewer who cannot spend that hero's action (no priority). The
Helm order has **no check**: it always spends the helmsman action and Helm step
(only the captain's Command Load rolls to waive). A **DM hero-less ship** (no
living hero anywhere aboard) shows a single `Load`/`Fire` priced at the weapon
step only; the crew stand in for the missing hero. The buttons never borrow
another payer's action.
- **Card context menu:** right-click a card with crew slots to get **Fill
  station** and **Empty station**. Fill picks the best reserve crew for the
  card's check stat (partial fill when reserves are short); Empty returns the
  card's crew to reserve and leaves heroes in place. The menu uses the shared
  `Floating` portal (above the floating window) and only opens on cards the
  viewer may manage. Optional component cards with crew slots are eligible.
- All crew writes go through the `SHIP` command (undo/realtime), and handlers
  re-check the role server-client-side; the DB `execute_command` does not gate
  ship sub-steps.

**Auto-assign crew.** The roster has **Auto** and **Clear**.
- Auto arms on the first click: only eligible, not-yet-full Helm/Bridge/Rudder/
  Sail/Weapon cards **and crewed optional components** (e.g. Scorpion Legs) show a
  top-right check (`-` = skipped; click toggles). Deck, Hull and Cargo are never
  eligible. A second click fills only
  the enabled cards with **reserve crew only**; crew already on cards are never
  moved (Clear first for a fresh start). All eligible cards default enabled.
- Priority: Helm (best Wis) -> Bridge (best Int until full) -> Rudder (Int) ->
  Sail (Con) -> weapons -> remaining enabled cards (generic components take any
  reserve crew - no skill check). Weapons get their **first slot** filled first, so
  each manned weapon can use its best-crew check; then remaining weapon slots. Left
  side first: if the target is off the port side and crew are short, manning the
  port battery lets those guns bear while the starboard battery stays uncrewed.
- Clear removes every generic crew member from every station on the ship and returns them to reserve (heroes stay). Cards no longer preview-assign roster crew from the top down; hollow slots mean empty until Auto assigns reserve crew. Both auto and clear
  are logged as `SHIP` changes, so undo/redo already reverses them.

**Cargo manifest.** A compact frame under **Crew reserve** holds
`{ name, category, quantity }` lines. The header places **Cargo** / **manifest**
on two lines on the left, the **used / total capacity** fraction in the middle,
and **+ Add cargo** on the top right in the same style as the other add buttons
(visible but disabled in a read-only preview); there is no full-width add row.
When Cargo-card damage has reduced the hold, the fraction shows
`used / effective (design)t` — e.g. `3 / 9 (12)t`; the dry dock shows the same
for the viewed version's damage, while the library Ship Editor remains full at
`3 / 12t`.
The list shows the **name only**; the category is available in the Add/Edit
dialog and the name's hover title. **Qty** shows the number without its unit (the
unit is in the dialog and the Qty hover title). Quantities use the category unit:
**Food & water** = person-days, **Ship repair kit** = kits (0.1 ton each),
**Ammunition** / **General cargo** / **Mission cargo** = tons. Every line has its
own name and category, so multiple lines can share a category (e.g. **Ore** and
**Furniture** as two General cargo lines). Empty categories are absent; **+ Add
cargo** opens a category/name/quantity dialog. Goods have no owner/team, and the
list has no Auto/Clear/team controls. Capacity is
`computeCargoCapacity(build) = max(cargoArea, floor(remainingMass + cargoArea))`;
the manifest is the **real** cargo load and feeds performance mass/Accel/MC.
**Food & water** gives `Food & water: N days` at **200 person-days per ton**
(amber ≤7, red 0); there is no daily consumption tick — food/water is reduced when
a cargo hit destroys supplies (combat time). Hull repair requires and consumes
**1 Ship repair kit**. Over-capacity is a **soft** gate: the card turns yellow at
exactly full and red above it, with a large `total/capacity` fraction (e.g.
`5 / 2t`) and a warning-triangle badge; nothing is blocked. The manifest is frozen
into the placed ship's snapshot at placement; runtime edits use the same role gate
as crew management (DM/captain, or helmsman when no captain) and rewrite the
snapshot + `loadedCargo` + derived stats through a `SHIP` command. The Ship
Editor's cargo simulation slider is a preview-only what-if; the saved manifest is
what placed ships use.

**Deck sizing.** Default regions are Bow 3, Stern 3, Port/Starboard 4, Body 8.
A single explicit pixel card width (min 64px) is shared by every card; it is computed from the measured deck width, so zoom never reflows or stretches a column. Spacing is 4px between cards, between regions, and for vertical
region/card gaps; region `px-1` + outer `px-1` keep the 8px frame-to-region gap. Cards keep the Ship Editor grid: hidden cards/regions are invisible but their
slot space is still reserved, so remaining cards never stretch and never move
(for example, an empty Port column leaves a gap instead of widening Body or
shifting Starboard). Region boxes reshape visually but the underlying slots stay
put. All cards stay equal width.

**Per-card boxes & status.** `boxState` stores destroyed tons per **deck card
key**. Combat picks a hittable, non-zero card weighted by tons. Card tint:
red when all boxes are gone or the card cannot operate; yellow when crew is
below the requirement for the remaining capacity (rudder 1.5 t/unit + 1 crew per
2; sail 1 t/unit + 1 crew per 4); normal otherwise. Non-hittable/zero-mass cards
are hidden. Hero tokens use the scenario-map `drawToken` renderer (32×24), with
percentage positions in `stations[cardKey].heroPositions`; Shift/1 hides them.

**Area ship weapons.** A ship weapon with `magic_dimension > 0` uses the shared
magic window when it fires at a **unit token**. The normal ship attack is rolled
first; a miss resolves as usual, a hit opens the window (same realtime channel,
so every client sees it). Place one blast marker (circle/cube/cone/line from the
weapon), edit save stat/DC/half-on-save, then resolve: each covered troop rolls a
save and takes the weapon’s authored **Damage** (halved or negated per the save
rule). The shot spends the normal card step, hero actions and reload. Target
**ships** still take the direct single-target hit.

**Weapon reload.** Each weapon card has **5 card steps per turn** (a turn is one
full alliance cycle; wildspace breaks it into 5 steps). Manual load, the captain
order and fire all spend card steps. `ship_weapons.reload_steps`: `0` = always
armed, `4` = four load card functions to arm. Full crew = living NPC crew +
living heroes on the card. There is **no automatic loading**: no crew batch at
the turn/step start and no captain batch.

- **No hero on the card:** the weapon does not load by itself. It can be ordered
  by the captain (`Command Load`) or the helmsman (`Helm Load`); with no hero
  anywhere aboard, the DM gets a crew `Load` priced at the weapon step only.
- **Hero on the card:** the weapon button is **Load** while unloaded and **Fire**
  when armed. Load/Fire spends 1 card step and **1 action from every hero on the
  card**; loading still needs the full crew. Firing needs the armed weapon, a
  firing hero and living crew.
- **Command Load:** one order loads **exactly one reload step**.
  The order spends **1 captain action + 1 step on the captain's bridge card + 1
  weapon card step**. It works in atmosphere and wildspace, needs the weapon's
  full crew, and a missing captain action can still use negative-action approval;
  a missing Bridge step is a soft block (the Cha check can waive it).
  **Cha check:** when `Cha + PB - 5 > 0`, the captain rolls `d20 + bonus` vs
  **DC 15** as part of the order. Success waives the captain action **and** the
  Bridge step (the weapon card step is always spent); failure spends both
  normally. The check is automatic and exists only for this order (Command bonus
  stays Intelligence-based).
- **Helm Load:** one order loads one reload step for **1 helmsman action + 1 Helm
  step + 1 weapon card step** and needs the full crew. It has **no check** and no
  waive; the helmsman gets no staff help like the captain. It is available whether
  or not a captain exists (no priority between the two orders).
- **Crew Load/Fire (DM, hero-less ship):** when no living hero is anywhere aboard,
  the effective GM's `Load`/`Fire` stands in for the hero and spends only the
  **weapon card step** (no hero action, no Bridge/Helm step). If a hero boards, it
  reverts to the normal hero/captain/helmsman buttons.
- **Same-team hero on the weapon card outranks the orders** (use manual
  `Load`/`Fire`). When the weapon hero is on a **different team**, both options
  are shown: the hero's player can `Load`/`Fire` and the ship side can
  `Command`/`Helm`. Each button is disabled for a viewer who cannot spend its
  payer's action.
- **Split control example:** a friendly hero holds the helm of a ship whose
  original enemy crew still mans a weapon card. The hull moves on the friendly
  turn (outer friendly glow); that weapon card loads/fires on the enemy turn
  (inner enemy glow). A second, friendly-occupied weapon card acts on the
  friendly turn.
- Firing resets progress to 0 and spends 1 card step. A card that has spent all 5
  card steps can still be used with an approved negative hero action: the
  function happens, no card step is spent, and the negative action is logged as
  its own `OTHER_ACTION` command.
- Example (reload 3 mangonel, captain with Cha +2): each order loads one step;
  the Cha check at DC 15 (~40%) lets the captain chain some free orders, while
  every failure costs the action and Bridge step. A reload-1 ballista is one
  order by design.

**Volley.** Each fire action resolves `ship_weapons.number_of_attacks` shots
(default 1), each with its own attack roll and damage. Command bonus applies to
the first shot only. Crew rolls, component tons and cargo losses are resolved per
penetrating shot; verbose output lists every shot, including the damage dice
faces for a shot **deflected** by the damage threshold. Area ship weapons firing
at a unit still open one shared magic window and therefore resolve one blast, not
a volley.

**Damage.** The struck card is selected **before the attack roll** (tonnage
weighted; weapons are always hittable; armour is safe), because the card’s
catalog AC and DT apply: roll to hit vs `max(ship AC, card AC)` and penetrate
when damage ≥ `max(ship DT, card DT)`. This matters when a component is tougher
than the rest of the ship — for example a **wooden ship with a metal-cased helm**;
the helm can raise both the AC to beat and the DT to penetrate even though the
hull is soft.

On penetration: **component tons = floor(damage / 10)**, capped at the struck
card's remaining boxes (15 → 1, 21 → 2, 49 → 4); excess is lost. Subtract the
full damage from ship HP. When the struck card has living occupants, separately
roll **1..max_targets** and wound that many distinct occupants (capped by the
available crew and heroes); each affected occupant takes the **full shot damage**.
`max_targets` is authored on the weapon: ship and **land** war machines share the
same field (`ship_weapons.max_targets` / `unit_weapons.max_targets`), seeded by
name (Ballista 1, Mangonel/Catapult 3, Trebuchet 5, other war machine 1) and
free-form numeric afterwards. **Magic** does not use it: its crew ceiling is
derived from shape + area (line always 1; circle <= 5 ft, cube/cone <= 10 ft = 1;
circle <= 10 ft, cube/cone <= 20 ft = 3; larger = 5) so new spells work without
authoring. Huge+ units keep their fixed one crew target. A card with no living
occupants does not roll or report a crew-target line. The
two numbers are independent: a penetrating hit with 5 damage can still wound crew
even though it destroys no component ton. A hit **below the effective DT is deflected** and
changes nothing (no HP, no box, no crew). The hit message names the struck card
and its results, e.g. `Shrike hit Turtle with Ballista light for 23 (Sail) — 2
Sail boxes destroyed; 1 crew hit (Deckhand killed)`. Each card draws one box per
ton; destroyed boxes render as **hollow red** boxes and the card shows a
`remaining/total` counter, so a penetrating hit is visible on the struck card
even when the component still has boxes left. With **verbose messages** enabled, the
same message additionally records the component selection roll
(`{1d<eligible boxes>: <roll>} -> <component> (<total boxes> boxes)`), the `D20`
attack roll(s) (both dice for disadvantage), the damage faces and total, the
`max_targets` roll and affected crew names, plus component tons and cargo lost.
When the struck component has no living crew, no `max_targets` roll is made and
the report says **no crew on target component**. The verbose report is ordered:
hit header, component roll, attack roll, damage roll, boxes destroyed, card
destroyed, crew roll/hits/kills, cargo lost. While a weapon is selected for
firing, the map overlay previews the **free-fire area** using the ship's current
facing and effective arcs: normal range/arcs are white, the disadvantage band is
amber, and hexes below minimum range, outside the arc, or beyond maximum range are
not filled. Every runtime deck card **with a
card function** also shows a bottom-center badge with its **remaining card steps
this turn** (0-5; red at 0), straddling the bottom border. Cards with no action
(e.g. Deck/Cargo) omit the badge, as do the Ship Editor and the dry dock (no turn
ledger). Destroying every
hull box **sinks the ship**: HP becomes 0 and it falls apart (see the hull rule
above). At 0 HP with a Hull box left, every card except the Hull reads 0 steps
(weapons included); a hull wreck (0 Hull boxes) stops every card and only a dry
dock revives it. The wreck does not drift or fall.

**Cargo damage and floating barrels.** A Cargo-card hit uses the same component
tons. Pack the current manifest into `effectiveCapacity = max(0, cargoCapacity −
destroyed Cargo boxes)`: full one-ton groups first (1 general-cargo unit, 10
repair kits, 200 food/water person-days), leftovers last; boxes never exceed
capacity, though an overloaded hold may put more than one ton in a box. Each
cargo ton rolls one box from the remaining pool, so the die shrinks
`d[capacity]`, `d[capacity − 1]`, … Empty rolls destroy nothing but still remove
that box from the pool. Destroyed contents come off the manifest and are listed
in the message. All destroyed boxes from a hit **merge into one floating cargo
barrel per hex** (same-name/same-category contents sum). The marker draws one,
two or three barrels for a merged count of 1, 2 or 3+, arranged in a small
triangle; each barrel's rotation is deterministically seeded by the hex
coordinate. Barrels land on the **structure top** when the ship is over one in
atmosphere, otherwise at ground level; in **space** they always land at
elevation 0, so no elevation mark is drawn. Hovering shows `50% of [merged
items]` (the new rule deliberately leaves percentage rounding undefined, because
item units vary too widely). Barrels are permanent, display-only, and the DM can
remove one from the hex-effects list; players then add recovered cargo manually.

**Barrel collision.** A ship entering a hex containing a merged floating-cargo
barrel rolls the Helm dodge: d20 + the best helm occupant's Wis/Int check vs
**DC 15**. Success passes through and leaves the barrel. Failure deals the
**no-ram collision** damage: the half-ram `shipCollisionDamage` roll, using the
ship's **straight-line distance since the last facing change** at that barrel
hex (not its declared/atmospheric speed). The ship's own damage threshold gates
the hit (below DT = no damage); the merged barrel is destroyed after contact
either way. The barrel is too small to stop the ship. One check is made per
barrel hex on the movement path. The damage is centralised as a cargo-hazard
spec (`collision`, or a fixed dice hazard such as a space mine's `16d10`).

**Cargo jettison, cargo crew, and space mines.** The Cargo card has **three
hidden crew slots**, mirroring the Hull card: empty slots are invisible, assigned
crew/heroes render, the three slots do **not** count toward minimum crew, and
they are **not filled by Auto**. They are managed like any other station through
the card's Fill/Empty. Jettison needs **3 crew** or **2 crew + a hero** on the
Cargo card. *Justification:* jettison is a ship action, but the hold should not
inflate the ship's sailing crew or steal bodies during Auto.

A **Jettison** button on the Cargo deck card opens a 1-ton picker. It spends one
Cargo card step, one hero action and is limited to once per turn. Payer priority:
a hero on Cargo, else the captain, else the helmsman; the normal home-card rule
applies (Cargo hero = Cargo step only; captain = Bridge + Cargo; helmsman = Helm
+ Cargo). No check is rolled. *Example:* a Cargo hero plus two crew can jettison
one ton of ore while the captain is busy.

- Jettisoned ordinary cargo becomes an intact floating-cargo object in the
  ship's hex (100% salvage, merged with any existing non-mine cargo there) with
  **AC 15 / 10 HP** and the normal collision hazard. Destroyed cargo from a hit
  keeps its 50% salvage.
- A **space mine** is its own cargo category (1 mine = 1 ton). Jettisoning one
  creates a **separate** mine object (AC 15 / 10 HP) in the ship's hex. It starts
  **unarmed** and arms when the jettisoning ship leaves the hex. An unarmed mine
  is destroyed harmlessly when shot. A mine dropped as cargo debris from a ship
  hit is always unarmed and never arms.
- In **wildspace only**, each jettison has a **10%** chance to jam the cargo
  mechanism after the cargo ejects. The broken-gear icon appears on the Cargo
  card; jettison is blocked until a component repair. Manifest edits and
  loading/unloading still work. A component repair (DC 15, repair kit, once per
  turn) clears the jam as its one repair box; dry dock clears jams for free.
- An **armed mine** detonates when any ship enters or passes through its hex (no
  Helm dodge) or when the mine is destroyed by an attack. It deals **16d10** to
  the ship in that hex only, **DT-gated**, then is removed. It does not damage
  units, heroes, or structures.
- **Shooting objects:** ship weapons can target floating cargo/mines in a hex
  with no unit/ship (a picker when several share the hex); attack vs AC 15, no
  DT, 10 HP. Area magic auto-hits directly (no attack roll or window) and applies
  its damage to the object. An armed mine destroyed by a shot detonates; an
  unarmed mine or ordinary cargo is simply destroyed. Ordinary single-target
  hero/unit ranged attacks do not target floating objects.

**Hull and Cargo card status.** Both are optional stations, so an **empty**
station (no crew) and a **full** station are shown normally. Only a **partially
crewed** Hull (3 slots) or Cargo (3 slots) gets the red status overlay, so a
half-manned repair/jettison attempt is visible at a glance. Every other crewed
card keeps its own rule (weapons red until fully crewed, sails/rudders red when
unmanned and yellow when partially manned).

**Ram / collision.**

Ram is a **ship drop**, not a card button: drag the attacking ship onto a
hostile ship or a blocking structure in one of its two forward hexes. The ship
must have movement; it spends the approach and the normal helm action/step.
There is **no Ram card step** (the ram weapon still supplies the ram type and
damage cap). Cost: **1 helmsman action + Helm card step**; when the helm is an
NPC, also **1 captain action + Bridge card step**. A missing action/step blocks
with a message.

- Ram damage: `min(floor(effectiveMass / 5), authored max dice) d
  (min(straightLineDistance x 2, authored max faces))`; the straight-line
  distance includes the approach step. **Every ram/collision damage amount is
  DT-gated by the struck ship/structure**; below DT = 0 and no destroyed box.
- Contest vs a ship: helmsman `Wis/Int + PB` vs the defender helm `Wis/Int + PB
  + 8`. A miss spends the movement and action but deals no damage/push. A
  structure ram has **no contest** (always lands).
- **With a ram weapon vs ship:** target takes the full roll, attacker half.
  Piercing locks both, shifts both one hex **in the approach direction**, and
  stops both for the round; blunt pushes the target 2 hexes (attacker lighter)
  or 3 (equal/heavier), with front/rear speed adjustment, and stops the attacker.
  The attacker moves into the target's old hex when the target can move.
- **With no ram weapon vs ship:** both take **half the roll** (DT-gated), blunt
  geometry (target pushed 2/3, attacker moves into the target's old hex), no
  lock.
- **Structure:** the structure does not yield. With a ram weapon the structure
  takes the full roll and the ship half; without one both take half. If the
  structure survives, the ship stops in the approach hex; if destroyed, the ship
  enters the structure hex. No lock.
- A miss loses only the movement point and the helm/bridge action/step. The
  approach direction is `hexDirIndex(attacker, target)` (never the facing
  sector index); this fixes piercing/blunt shifts such as `(-8,1)` ramming
  `(-9,2)`: attacker `(-9,2)`, target `(-10,3)`.

**Collision (pushed/shifted ship).** If a shifted/pushed ship reaches another
ship, structure, unit, hero or area effect, it stops at the last free hex and
both the moving ship and the obstacle take collision damage.
`shipCollisionDamage` (half the ram dice count) is rolled once. Speed is the
shift/push distance (1 piercing, 2/3 blunt); a **rear push uses the pushed
ship's straight-line distance since its last facing change**, not its declared
speed. Each ship/structure target gates the damage by its own DT; units and
heroes have no DT, so they take it in full. A hull hit that is deflected still
stops/pushes the ships but deals no HP or box damage.

**Stations / crew.** Card crew capacity = catalog `crew`; the PC counts as crew
and bumps the last crew to reserve. Leader = PC else highest level. Intelligence
captaincy = `Int + PB − 5` (**positive only**) awarded from the Bridge Command
bonus button: one Bridge card step **and one captain action** per award, one
pending bonus per target card, consumed by that card's next d20 roll. Sail ±1 speed (DC `current speed + 10`,
Con) and rudder −1 MC (DC `20 − effective MC`, Int) each cost 1 action from every
hero on the card (captain/helmsman when no hero), one success per turn, failed
checks still spend the action; hull repair (`1d8`, plus the repair skill on the
first HP-healing repair of the turn, cap 80% max HP, 3 heroes/crew on the Hull
card, consumes 1 Ship repair kit and also attempts one non-Hull ton at DC 15 once
per turn; each hull hero spends 1 action, or the captain / helmsman when no hero
is on the card). Weapons use Dex; the Helmsman check
(control, ramming and barrel dodging) uses the higher of Wis or Int. Weapon
load/fire orders spend one of the card's 5 card steps per turn. `Load`/`Fire`
spends 1 action from every hero on the card; `Command` spends the captain, `Helm`
spends the helmsman (each also one Bridge/Helm step), and a DM hero-less ship's
`Load`/`Fire` spends the weapon step only.

**Boarding and ship attacks use one reach rule: "can reach = can board".**
Boards and attacks both test `isMeleeReachable(hero, ship, structures,
templates)` - the universal melee reach: an adjacent hex at the SAME elevation
(a wall between them blocks it), or the SAME hex within 10 ft above OR below
(ships hover, so a hero directly under or over the hull is as engaged as one
beside it). This replaces the former adjacency-only/same-elevation rule for
boarding. Justification: a hovering hull has no meaningful floor edge, and one
reach rule keeps boarding and weapon eligibility consistent. Example: a Siege
Engineer beside or directly under the Bee Hive J with a Dagger and a Trebuchet
is *engaged*, so every offensive weapon is offered (the Personal Dagger is
flagged "no ship damage"); 5 hexes away it is not engaged, only the Trebuchet
reaches, and the shot fires with no prompt.

**Unit attacks against a ship fire every authored attack.** `unitShipAttackCount`
returns the weapon's `numberOfAttacks` for every damaging class (single-target
magic, area magic, War Machine, Huge), so `Eldritch Blast 4x` rolls four
independent d20 + damage attacks and sums the penetrating damage. Each attack
resolves its own AC/DT check and class consequences (area magic always destroys
at least one box per blast; component tons, crew rolls and cargo are per
penetrating attack). The plain message appends `(x/N attacks)`; when every hit is
below DT it reports the best damage rolled. With **verbose messages** enabled,
every hit also lists its damage dice faces (`7 damage {1d10: 7}`) and, when the
hit is below the threshold, `deflected by damage threshold N`; a penetrating
volley adds the summed `total damage vs DT N`. Personal weapons resolve no
attack. *Example:* a Moonbeam area spell (auto-hit) rolling 7 against DT 15 keeps
the plain `best 7` line and adds `7 damage {1d10: 7} deflected by damage
threshold 15` in verbose.

Ships are structure-like: they have no intrinsic alliance, and any hero (any
alliance) may board any ship in reach within `hero_attach_max_size`. Boarding
spends the normal move cost (ship hex = 1 MP). A hero sharing the ship's hex is
boarded by dragging the token onto the ship sprite (or the context-menu **Board
{ship}** entry). A hostile hero in reach gets a Board/Attack choice; a hostile
hero out of reach attacks with the weapons that reach. A boarded hero leaves the
map (`units.attached_to_ship_id` + `ship_station_key`), shares card damage, and
sleeps in Deck/Cargo. The ship window lists boarded heroes; assign 1 hero per
normal card (Deck and Cargo allow multiple) or disembark to an adjacent free hex
manually.

The **helm occupant defines the ship’s owner/alliance**: helm hero → helm crew
team → none. The ship image rotates with `facing` (0 = nose north; +1 = 60°
clockwise) and carries the two-tone glow described in §7: outer = helmsman
alliance, inner = crew alliance. `imageOffsetY` is a local bow/stern offset and
rotates with the image; the click/drag hit box uses the same local rotation.
Crew share one team colour (picker in the roster; defaults to `blue`); the bridge
hero (or DM) can **Fill Helm**. Speed declaration opens at the common step 0
(alliance-less): a player declares for their own ships and the DM for hero-less
ships (and can set any ship). Outside step 0 the old Helm hero -> same-alliance
Bridge hero -> DM route still applies.

---

## 8. Remaining work

Shipped since the foundation: scenario-map ship drag + movement overlay, the
non-modal compact `ShipWindow`, step-0 speed declaration window, hero
boarding/station assignment (+ disembark), `End Step` per-step `speedSpent`
reset, and the `shipCombat.ts` pure core (range bands, arcs, ram/collision,
weighted component pick, reload, AoE descriptor) with tests.

Shipped: per-alliance-step reload at full crew, the ship window weapon list with
Fire, fire targeting (arcs/range, best Deck(Dex)+prof attacker, ship HP +
tonnage-weighted box groups, unit DAMAGE, firing empties the weapon), and
structure-like boarding + helm-derived owner/crew team/glow.

**Snapshot/realtime:** `ship_spelljammer.snapshot` is a large TOASTed jsonb.
Realtime UPDATE payloads can omit it, so `useShips` merges realtime rows with the
cached instance and `useGameEngine` re-reads ships over REST after every `SHIP`
command. Migration 162 sets `REPLICA IDENTITY FULL` defensively.

Still to build:

- Combat detail: occupant/crew damage, derelict state, ram/collision actions,
  AoE vs units via spell shape, reinforcement stripping, per-card hit selection
  (currently box groups).
- Station action menus (captain bonus, repair, sail/rudder, cargo) and the
  helm/weapon defaults; Fill-all and full-card colour/leader marking.
- Atmosphere ground-MP pool once ship land speed is authored (currently uses
  atmospheric FP for both).
- Persistent player-ship table (future).
