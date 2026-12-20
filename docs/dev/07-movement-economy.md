# 07 — Movement Economy

Two coordinated systems: **what a unit can reach** (geometry, terrain) and
**what a move costs** (MP/actions). Both live in pure libs and are shared by
the drag overlay, the executed move, tooltips, and tests.

## Resource model — units

- Units start each turn at **0 MP / 2 actions** (`turn_start_mp` /
  `actions_per_turn`).
- **1 action = 1 full MP pool** (`maxMP` = effective movement). MP is
  *materialized* when a move converts an action; a move's cost is spent from
  already-materialized MP first, and an action converts to a fresh full pool
  only when MP is exhausted (so leftover MP is never wasted).
- Functions in `src/packages/movement/lib/moveCost.ts` (all take `{movementPointsAvailable,
  actionsAvailable}` + `maxMP`):

  | Function | Meaning |
  |---|---|
  | `computeMoveBudget` | Total affordable MP = `floor(MP) + maxMP × max(1, actions)` (the extra pool at 0 actions lets an over-budget attempt trigger the confirm). |
  | `computeMovePool` | The **current move's** reach = a full pool when `MP ≤ 0 && actions ≥ 1`; else `min(pool, floor(MP))`. Drives the drag highlight — it shrinks as MP drains. |
  | `computeMoveCapacity` | True remaining = `floor(MP) + max(0, actions) × pool` (no fudge). Used to cap a host+hero combined move. |
  | `applyMoveCost(cost)` | Executed accounting: spend MP then convert whole pools; final MP = last pool's remainder; may go **negative** (soft enforcement). |
  | `applyMpSpend(spend)` | Single-MP spends (rotate/attach): when MP insufficient and an action remains, the action refills a full pool first. |
  | `isMoveAffordable` | `applyMoveCost(...).actionsAvailable ≥ 0`. |

**Worked example (unit, maxMP 3, 2 actions / 0 MP):**
`computeMoveBudget` = 0 + 3×2 = **6** MP of reach. Drag overlay (`computeMovePool`)
= one full pool = **3**. Move a path costing **4**: convert the first pool
(action 1) and 1 MP opens the second pool (action 2) → **MP 2, actions 0**.
Move costing **6**: exact → MP 0, actions 0. Move costing **7**: soft-over-budget
→ the confirm modal; on confirm `applyMoveCost` → MP = 2 (pool − remainder),
actions = −1, red message. End Turn resets.

## Resource model — heroes

- Heroes start each turn at **FULL effective MP + 5 actions**
  (`hero_actions_per_turn`). Their MP is *fractional* (`movement_points_available`
  NUMERIC since migration 060).
- Each converted action grants **`maxMP/5` MP**, rounded to 1 decimal
  (`heroMovePerAction`): maxMP 3 → 0.6/action; mounted 6 → 1.2. Fractions
  **carry** (0.6 → 1.2 → 1.8 …); display floors, storage keeps the decimal.
- `computeHeroMoveBudget` = `MP + max(0, actions) × per`.
  `applyHeroMoveCost(cost)`: spend materialized MP first, then convert
  `ceil(shortfall/per)` actions. `applyHeroMpSpend` = the same for single-MP
  spends. `computeHeroMovePool` drives the overlay (floors to payable whole
  hexes, capped at one full move; a <1 MP fraction with no actions pays nothing).
- **Hero attach** moves the hero into the host's hex, so it pays that hex's
  **entry cost** (`makeCostOfHex`: terrain/structure + climb — same as a move),
  always from the hero's **ground** pool (a same-level step, never flight). A
  shortfall converts actions at the ground rate; over-budget soft-confirms.
  **Detach** via drag-away is a normal move paying the destination hex (the
  leave-behind/fall paths enter no hex and stay free). **Swap** (front↔back on
  the host) is a reposition *within the same hex* — **free**, ground or air.

**Worked example (hero, maxMP 3, turn start = 3 MP + 5 actions):**
full 3-MP move → MP 0, actions 5. A further 1-MP step converts
`ceil(1/0.6) = 2` actions → MP = round(0 + 2×0.6 − 1) = **0.2**, actions 3.
That 0.2 MP carries (display 0). Over-budget attempts go through the same
soft confirm.

## Rotation

- Units: 60° turn costs **1 MP** (`applyMpSpend`); **free** for Scattered /
  Routed / free-move. Heroes never pay to rotate.
- A **180° about-turn** is one maneuver charged from settings: foot **1** MP,
  mounted **2** MP (`about_turn_cost_foot/mounted`), plus an organization-level
  drop of **1** (`about_turn_org_penalty`); free for Hero/Scattered/free-move.
  Mounted units in **Close Order cannot about-turn** at all.
- Rotation is its own `ROTATE` command; movement cost is distance-only.
- **Affordability (soft).** `isRotationAffordable(pool, actions, cost, isFree)`
  — a rotate is affordable when the active pool covers the cost **or** a
  convertible action remains (free rotations always). The context menu (and the
  Q/E keyboard rotate) **confirm first** when it isn't; confirming applies it and
  lets MP/actions go negative (never a hard block).

## Formation changes

`src/packages/movement/lib/formationCost.ts`: a change costs a **flat fraction of the unit's
current effective movement pool** — `max(1, ceil(oldMax × 0.5))` (setting
`formation_change_cost_per_step`, default 0.5). Because the fraction ≤ 1 it
never costs more than one action and never less than 1 MP. The leftover MP then
**rescales proportionally** to the new max: `floor(leftover × newMax/oldMax)`,
clamped `[0, newMax]`.

Worked example (base move 3): Scattered (eff 4) → Open Order costs
`ceil(4×0.5)=2` MP; Open (eff 3) → Close = 2; Close (eff 2) → Phalanx = 1;
Phalanx (eff 1) → Scattered (any steps down) = 1. Free for heroes and under
free move; a Shield-Wall change is blocked while wielding a two-handed weapon.

**The +1 org-level cap** (a unit may rise at most **one** organization level per
change) lives in `movement/formationRules.canAdoptFormation(current, target,
unrestricted)` — the single source of truth shared by the context menu and the
archer-reaction formation picker/action. **Free move passes `unrestricted = true`
and waives the cap**, so any known formation may be adopted (drops were always
allowed). Absolute hex/zone `max_org_level_allowed` caps are enforced separately
(`standingMaxOrg`) and are **not** waived by free move.

An **airborne flyer** pays the change from its **fly pool** (`flyMax` = raw
`flySpeed`, and the pool is `flySpeedAvailable`) instead of ground MP — e.g. a
flyer at 5/8 FP with 0 ground MP can still change formation for 4 FP. An elevated
**non-flyer** (a unit climbing a wall) is airborne by elevation but still spends
**ground MP** (`usesFlyPool` = `isAirborne && canFly`). The context-menu cost
labels follow suit (`50% Max FP` / `1 FP` only for actual flyers).

### Deployed war machine exceptions

A **deployed** war-machine unit is a special Scattered state, not a normal mover:
it cannot move, charge, climb, or withdraw, shows no move preview and cannot be
dragged. A 60deg turn costs **2 actions** (no MP), and 180deg is disallowed. Its
formation menu offers only **Open Order** and **Scattered**; choosing either ends
deployment using the existing formation-change cost (50% of the effective max,
already-materialized MP first then actions). In **unit form** it keeps normal
movement/rotation rules (60deg 1 MP; 180deg allowed with normal about-turn
cost/org penalty) and may not use its war-machine weapon. A deployed war machine
exerts no ZoC; hostile ZoC (including an airborne flyer's vertical ZoC) clears
deployment and leaves it Scattered with its load state kept. See `08-combat.md`
"War machine unit lifecycle".

## Reachable map (what you may drop on)

`computeReachableMap(unit, maxMP, occupied, threatHexes, costOfHex?,
allowBeyondBudget?)` — min-cost Dijkstra over `(hex, facing)` state:

- **White** (droppable): the full **front wedge** reachable without turning
  (front-arc BFS keeping facing, interior zig-zag included). Cost = cheapest
  entry path.
- **Grey** (never droppable): hexes reachable only by turning — a hint the
  unit must `ROTATE` first. Cost includes turns at 1 MP/60°.
- **Loose** units (Routed, Scattered, Hero) move any direction at 1 MP/hex —
  always white, no facing.
- **Threat hexes** are reachable destinations but never passed through;
  **occupied** hexes are never reachable. **ZoC entry always stops before**:
  `stopBeforeThreat` is passed everywhere movement destinations are computed
  (normal move + preview, charges, the reaction reposition, and the AI),
  independent of the Reactive archery setting. A threat hex is a destination only
  as the move's **first step** (the mover already adjacent); otherwise the move
  **stops on the last non-threat hex** and entering is a separate move. The
  archer setting now only controls whether reaction shots are offered, not
  pathing. The same rule applies when the setting is OFF.
- **Terrain**: `costOfHex` (painted MP cost, `0..9`) sets entry cost per hex —
  **0 = free**, 1 = clear, 2+ = difficult. Reach is capped by BOTH MP and
  **hex hops ≤ maxMP** so a 0-cost chain can't roam unbounded.
- `allowBeyondBudget` keeps hexes whose *cost* exceeds `maxMP` (still bounded
  by hops) — the executed move accepts them so soft enforcement can confirm.

### Drag-preview mode (client)

A per-browser setting (`movePreviewMode`, Scenario Settings — *One action per
drag* / *All actions per drag*; default **'one'**) picks the drag **reach**, and
the executed move matches it (`budget = hopCap`, so distance ↔ MP are consistent):

- **one** — exactly ONE action's worth of reach: units `computeMovePool` (a full
  pool when MP is spent with an action left, else leftover MP), heroes
  `computeHeroMovePool` (materialized MP, or actions converted when MP < 1). A
  hero therefore reaches action-funded hexes in one drag; they still label as
  `{actions left}-{MP left}`. A unit's 2nd-action hex is not reachable in one
  drag — drag again.
- **all** — every remaining action: units `leftover MP + remaining actions x maxMP`
  (strict: **no pool at 0 actions**), heroes `computeHeroMoveBudget`
  (MP + actions × maxMP/5). `computeMoveBudget` is execution-only here: it
  deliberately counts one extra pool at 0 actions for the soft-confirm, so it
  must never drive the highlight.

Both use `allowBeyondBudget = false` for the **highlight**, so **over-budget hexes
are never highlighted**; the *drop* still keeps `allowBeyondBudget = true`, so
dropping on one opens the over-budget confirm + red message (the soft gate stays).
Movement uses three **blue** tiers (`overlayColors.ts`): light = current action,
no turn; medium = needs a turn first; darkest = heavy effort (2nd action, hero
action, 180 about-turn, withdraw, climb up/down). Withdraw rear hexes use the
darkest tier (the only 2-action action). Each tier also has a bright boundary
rim over a dark halo (see `docs/dev/19` section 4) so the preview remains legible
on coloured map art.

### Movement-preview leftover-MP labels

While dragging, `computeOverlayMap` also returns a `labels` map (drawn like the
terrain MP-cost numbers, in white) via the shared `labelsFor` helper. **Default:**
each reachable **movement-border** hex (a neighbour that is neither reachable, the
origin, nor a pass-through) prints the **MP the mover would have left** after
paying that hex's entry cost (floored; `applyMoveCost`/`applyHeroMoveCost`, matching
the tooltip) — **`0` is shown on a border**, so a stop short of a wall / ZoC /
occupied hex / elevation change / map edge (or a next step it can't afford) is
visibly *not* an empty pool. **Charge corridor** hexes label the same way (left =
pool − step count). **Client toggle** (*Show MP on every move hex*, Scenario
Settings, per-browser `localStorage`): label **every** reachable hex — white **and**
grey (turn-required; the turn cost is in `entry.cost`) — plus the **withdraw** rear
hexes (2 actions spent, MP untouched → the value is the unit's remaining MP). The
toggle changes only *which* hexes show a number, never the value. The reach the
labels follow is the **drag-preview mode** above (one action / all actions).
**Format:** hexes that fall within the **one-action reach** print just the pool
left; hexes beyond it print `{actions left}-{pool left}` (the actions remaining
after the
move); **withdraw** hexes print `{actions left}-{MP left}` too (2 actions spent,
MP untouched).

**Fly-pool prefix.** A **flying-point** number carries an `F` prefix (`F3`,
`2-F1`) so it cannot be mistaken for ground MP. The ground pool is the default
and stays a bare number; wildspace speed (spelljammer/space monsters) has no
prefix. Ship atmosphere previews follow the same rule (`F` airborne, bare number
grounded; wildspace bare).

### Zone of control (universal rule)

**ZoC and kill zone are the same thing.** Enemy **threat hexes** come from
`computeThreatHexes` (mapGeometry). For a **unit** the zone is:

- the **two front hexes** of its facing (matrix `stop_enemy_movement_arcs`),
  **same elevation only**; **and**
- for an **actually-airborne, formed, non-hero flyer**, its **own hex 1–10 ft
  below** (facing-independent) — but only while a hostile is *actually under it*
  (the overlay draws no empty flyer hex).

So the full exclusion set: **Hero, Scattered and Routed** never impose a ZoC
(nor does a hidden/attached/dead unit). Cross-elevation never applies —
`elevation === targetElevation` for the front-2. A fly-capable unit **standing
on a structure** (`elevation === surfaceAt(hex)`) is **grounded**, not airborne,
so it imposes no vertical ZoC. An **airborne flyer also projects the front-2 on
its own elevation** (air layer vs other flyers) in addition to the hex below.
Climbers/hangers (elevation > 0 but not flying) impose no vertical ZoC and their
front-2 only at their exact elevation (the wall top).

Threat is evaluated **per destination**: `computeThreatHexes` computes each
candidate hex at that hex's surface (a grounded mover stepping onto a 10-ft
structure is threatened by hostiles up there), or at the mover's flight
elevation when airborne. Occupied hexes are skipped at the destination surface.

**Occupancy layers (ground / roof / air).** Occupancy is a **standing slot per
walkable surface** plus **one shared air slot**:
- `computeOccupiedHexes(units, excludeId, surface)` returns units whose
  `elevation === surface` — surface 0 (ground) and each structure top (10/20 ft)
  are separate layers. A ground unit and a roof unit on the same hex do not block
  each other (a doorway can be walked under while the roof is held).
- `airOccupiedHexes(units, excludeId, surfaceOf)` returns only **actually
  airborne** units (`elevation > surfaceAt(hex)`). Every flyer (unit, hero, ship)
  shares that one air slot at any altitude. A unit **standing** on a structure top
  is NOT airborne, so it no longer occupies/block the air slot.
- `elevationSliderRange(current, hexes, occupant, surface)` puts the hover minimum
  one 10-ft step above the **destination surface** (`surface + 10`), so a swoop or
  hover onto a roof occupant lands clear of it instead of at roof height.
- `loosePassThroughHexes(..., layer, surface, surfaceOf)` and
  `friendlyAirPassThroughHexes(..., surfaceOf)` match the same layers.

**Flyer landing / hover.** Dropping a fly-capable unit on a hex occupied by a
**standing** unit (ground OR a structure top) opens the elevation modal with the
minimum **10 ft above that surface** — the flyer **hovers above** the occupant and
can never land at the occupant's elevation (`elevationSliderRange` clamps the
default into `[min, max]`, and `confirmElevation` clamps the committed value, so
even a grounded flyable can't stack at 0).

**Movement rule — stop, not pass-through.** A threat hex is a destination a
unit may *stop* on but never move *through*; entering one ends the move. The
hex a unit is already on is not an entry, so a unit that begins inside a ZoC
(e.g. standing under a flyer) may **always leave** it — leaving scatters/pursues
as normal. (`computeReachableMap` gates the pass-through on `hops > 0`, i.e. a
move that has stepped onto a threat hex — the origin, and same-hex turns, stay
free.)

**Friendly pass-through.** A pass-eligible mover — a formation at **org level
≤ 1** (`unit_formations.organization_level`: Open Order / Scattered / Routed), or
a **hero of Large size or smaller** (`isPassThroughUnit`) — may move **THROUGH**
another pass-eligible friendly unit's hex (traversal only, never a destination, so
**no stacking**). Close Order / Phalanx / Shield Wall and bigger heroes block.
`loosePassThroughHexes(units, mover, formationsMap, alliances, layer, surface)`
feeds the move reachability, the drag overlay and the reaction reposition (the
`passThrough` set of `computeReachableMap`); enemy units and non-eligible
friendlies still stop the move. **Loose** (no facing, org level 0) is likewise
read from the same column.

Every **alliance is hostile to every other** (friendly↔enemy, friendly↔neutral,
enemy↔neutral); same-alliance pairs (including neutral↔neutral) are not.

To disengage past a flyer overhead, `imposesZocOn` enforces the same vertical ZoC
(a formed, actually-airborne flyer only). **Movement never routs.**

**Threat hexes stop *entry*, not occupancy** (`07` rule): entering a hostile
threat hex ends the move — a unit may stop on one but never pass through it.
The unit's **own starting hex is not an entry**, so a unit that begins inside a
ZoC (e.g. standing under a flyer) can always move and turn out of it; leaving
scatters/pursues as normal. When a drop's destination is a threat hex, the MOVE
zeroes any leftover `movementPointsAvailable` (the mover may still act with
another action, but this pool is spent).

## Disengaging — scatter + pursue

The whole ZoC-danger layer is gated by `scenarios.zoc_pursuit_enabled` (default
ON). With it ON, leaving a hostile kill zone (`src/packages/morale/lib/zocDisengage.ts` →
`pursuitCandidates`; resolved by `performPursuits` in `useCombatActions`):

- The mover **drops to Scattered** if it is a formed, non-hero unit
  (`pursuitScatters`); heroes/loose are untouched, Routed stays Routed.
- **ONE pursuer** chases. Candidates are the melee-capable hostiles whose kill
  zone covered the origin but not the destination; they are ordered **attacker →
  most MaxMP → most available MP → random** and each rolls **`d10 <= AGR`** in
  turn; the first pass pursues. A candidate inside a hero's Commanding Presence
  is HELD unless that hero's `command_pursuit_permit` is true; a suppressed
  pursuit is announced in the log.
- The pursuer takes a **free 1-hex step** into the contact (vacated) hex and
  makes a **free melee attack resolved AT the contact hex** — regardless of how
  far the leaver fled. No retaliation; **once per unit per turn** (`pursuitUsed`,
  migrations 084/087/090), counted +1 toward the 5-attack cap. A rout-through
  makes the pursuer attack the friendly that let the pass (now Scattered). A
  pursuit's own move never provokes.
- Triggered from `completeMove` (normal move and the over-budget confirm);
  **charge-over overrun and free-move are exempt**; a routed retreat runs the
  same path (the router is already Routed → no scatter), and a router with **no
  legal retreat** is CORNERED — every eligible ZoC unit strikes it in place.
- **Setting OFF**: no scatter, no pursue, no opportunity attack; entering still
  spends MP, leaving just costs movement.

## Withdraw (ordered disengagement)

**Dragging a formed, non-hero unit one hex into either rear-arc hex is the
Withdraw** (`src/packages/movement/lib/withdraw.ts`): it keeps its facing for **2 actions** — the
ordered alternative to a scattering rout. The overlay paints legal rear hexes
**white/droppable** (`useOverlay`; just like a normal move) since no face change
is needed — but **only when the unit can afford it** (2 actions, or free-move);
when it can't, no highlight is shown though a drop on a rear hex still opens the
confirm. on drop an **always-on confirm** states the cost before applying —
**skipped under `free_move`**, where a rear drag is just a free move (no prompt).
It
**never scatters and never provokes** a pursue; archer reactions still fire off
the MOVE. **Free under `free_move`**; short on actions it may go negative via
the same confirm (soft enforcement, shown red). The destination must be an empty
rear hex that is **NOT inside an enemy kill zone** (retreating into a threat
zone isn't a retreat). An off-grid rear hex is allowed; the unit then leaves
play and cannot be controlled by non-DM players. Heroes/Scattered/Routed are
loose - no withdraw (their rear hexes are ordinary move hexes). See `09`.

## Out of play (off-grid tokens)

A hex is playable when `max(|q|, |r|, |s|) <= gridRadius` (`isHexOnGrid`).
Normal moves, withdraws, routs, and AI plans may cross the rim. Once a token is
off-grid it is **out of play**:

- non-DM players cannot grab, select-action, attack, or move it;
- off-grid tokens cannot be targeted or attacked by anyone;
- the AI does not control off-grid tokens;
- the DM/effective GM is exempt and can recover it.

There is no separate action/MP zeroing: control is blocked instead. This keeps
undo/realtime recovery simple.

## Charge (movement-side)

Initiating a charge (`chargeStanceFor` → `useGameEngine.charge`) needs **at
least 1 action** and **consumes 1 action on entry, converting it into a full
movement pool added to the current MP** (the ground pool, or the fly pool for a
swoop; a hero converts at its normal per-action rate). It may therefore be the
first or a later action; a **swoop** has no
additional fly-point threshold (see `08`). `computeChargeReachable` — the
charge corridor, a **front-arc BFS wedge** (no turning), bounded by one action's
MP pool (`maxHexes`). A **formed** unit uses its
own **facing**; a **loose** unit (Hero / Scattered — no facing, per the loose rule
above) has no front, so its **single wedge is aimed at the target hex**
(`facingToward(origin, target)` gives the vertex facing whose front sector contains
the target). So a hero charges/swoops in a fan pointing where you aim — one fan per
charge (`chargeStanceFor` gates a hero on its `canCharge` flag alone). Occupied
hexes block the lane; a **threat hex is stopped at** — enterable as the final step
but never passed through, the same universal ZoC rule as a normal move
(`computeThreatHexes`); a painted cost > 1 hex cannot be entered or passed through
(charges stay flat). Charge full distance = `charge_full_distance` (2) hexes for
the free double-damage attack; distance < 2 → premature confirm. See `08-combat.md`.

## Who provides `maxMP`

Effective movement = `floor(movementPoints × formation.movement_multiplier)`
(`units/unitStats.computeEffectiveMovement`; Routed/Scattered ×1.5, Phalanx/Shield
Wall ×0.5, others ×1 — verify live `formations` rows). Effects (Haste/Slow)
adjust the `movementPoints` base (see `10`).

## Structural barriers (migrations 099 / 121)

A structure's `mp_climb_up/down` / `mp_mounted_up/down` are the MP **per 10 ft climb**
(ascend/descend), `NOT NULL DEFAULT 4`. A **rising** step onto/over a structure costs
`round(Δft/10) × mp_climb_*` and **replaces** the base terrain; the crossed **edge
overrides the hex**; the structure top itself has no entry MP (base terrain). A
negative value is a hard block for that locomotion, bypassed by free move and the DM.
**Rule of thumb: any hex with MP cost 2+ will disable charge**
(`makeChargeBlockedEdge`). Movement evaluation pools every remaining action as the MP
budget while the hex-step cap stays at one pool ("Option 2", the `hopCap` argument of
`computeReachableMap`) — an expensive single step is
selectable without extending normal one-move reach. See `18` for the barriers.

**Climbing scatters a formed unit.** Every climb command (climb up/down, hang,
climb-over-a-wall, and the climb-attack) prepends a `FORMATION` sub-step that
breaks a **formed** unit (`getOrganizationLevel(currentFormation) > 0`) to
`Scattered` (`climbScatterStep`, folded into the climb's `MOVE` command so undo is
atomic). Already-loose units — Scattered / Routed / Hero (org level 0) — are
unchanged, so a routed unit is never un-routed by climbing. The unit stays
Scattered until it reforms.
