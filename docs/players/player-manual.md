# QuiTTER — Player Manual

**Quick Terrestrial Tactical Encounter Rules**
*A tactical mass-combat wargame for D&D 5e groups.*

This is the complete how-to-play + rules-reference manual. Everything a
player, super-player, or GM needs to run a QuiTTER battle is here, with worked
examples throughout. Rules that only the GM can use are marked
**GM only**. Where a rule is *soft* (the app asks instead of blocking), the
manual says so and tells you what confirming means.

> **About the numbers.** Rules were verified against the running game code.
> Where the game reads a value from a table the GM can edit (formations,
> scenario settings, admin settings), this manual gives the shipped default and
> points you to the on-screen tooltip — the tooltip is always live and final.
>
> **Last verified:** 2026-11-05. Spelljammer/ship-builder rules are intentionally
> omitted until that module is complete; the Ship Selector tab is listed as UI
> navigation only.

---

## Screenshot manifest

When this manual becomes the Word/PDF edition, the placeholders below are
replaced with real images. Drop files into `docs/players/screenshots/` and
paste the same filename where the placeholder sits. All shots: dark app theme,
a fixed, readable zoom; stage one concept per frame (GM sandbox map is fine).

| ID | Chapter | What the shot must show | Staging note |
|---|---|---|---|
| S-01 | 1 · Sign in | Signed-out Lobby header with the **Sign in with Google** button | empty scenario grid is fine |
| S-02 | 1 · Lobby | Signed-in Lobby, cards with **DM Online / Room Open / Password** badges, My Scenarios filter on | hover one card |
| S-03 | 1 · Create | **New Scenario** modal (name + optional password) | modal centered |
| S-04 | 1 · Join | Password-protected Join prompt | after clicking Join on a locked room |
| S-05 | 1 · Profile | Display-name chip + **Change Display Name** modal | header top-right |
| S-06 | 2 · Field | Player view: hex board, top bar (Turn · End Turn · Exit), panel docked on **Messages** | early battle |
| S-07 | 2 · GM panels | Panel docked showing the **Map** tab (map list + background controls) | GM session |
| S-08 | 2 · Tokens | Board with several tokens: different team colors/shapes, morale hearts, an action badge, a routed white-flag unit, one hero | sandbox scene |
| S-09 | 10 · Fog | Fog of war ON, player view: opaque veil + dim sight-edge rings around a unit | fog toggled in Settings |
| S-10 | 10 · Fog GM | The same frame from the **DM** view (translucent overlay) | same map, second session |
| S-11 | 3 · Tooltip | Hover tooltip over a troop unit: full stat card + morale factors section | unit mid-battle |
| S-12 | 3 · Hero | Hero token (portrait + HP bar) and the host+hero two-column tooltip | hero attached front |
| S-13 | 3 · Library | **Unit Library** (read-only browse) with a template highlighted | any template |
| S-14 | 5 · Move | Drag overlay on a unit: **white** reachable hexes, **grey** needs-a-turn, **red** threat hexes | drag held over board |
| S-15 | 5 · Charge | **Charge wedge** overlay (amber = short, white = full 2+ hex) | unit with Charge! active |
| S-16 | 5 · Rotate | Right-click context menu: Rotate 60/180°, formations (current marked), Charge!, weapons | on a Close Order unit |
| S-17 | 8 · Heroes | **Attach** modal: Leader mode (front) / Protected mode (rear) / Cast spell | hero next to a friendly unit |
| S-18 | 4 · Soft rules | A soft-enforcement confirm (e.g. "Move over budget?") **with** the red error line visible in Messages | confirm open |
| S-19 | 6 · Ranged | Ranged drag over an enemy: **range / max-range rings** + valid target tint | bow unit dragging |
| S-20 | 6 · Combat | Combat result in the message log (hits/damage/troops, verbose rolls if on) | one exchange just resolved |
| S-21 | 6 · Magic | **Magic cast** modal: placed circle shape, save stat + DC, "troops affected" | caster aiming |
| S-22 | 7 · Rout | **Retreat card** (informational: where the unit flees) | unit just routed |
| S-23 | 9 · Effects | **Effects…** modal with catalog + active-effect list; a token with effect pips | one unit blessed/burning |
| S-24 | 11 · Replay | In-session replay: amber REPLAY frame, timeline, ▲ Turn-1 marker, speed control | GM replay mode |
| S-25 | 12 · GM | **Alliances** tab: team pills in Friendly / Enemy / Neutral boxes | GM panel |
| S-26 | 12 · GM | **Players** tab: roster with role select + team chips | GM panel |
| S-27 | 12 · GM | **Scenario Settings** modal: This-device display + GM groups (reactions, ZoC, heroes, fog, AI, verbose, minigames) | modal open |
| S-28 | 12 · GM | Double-click **DM stat editor** with derived readouts and pinned Save footer | on a unit |
| S-29 | 12 · GM | **Structure** tab: structure palette + placed walls/gates/doors with HP readouts | GM panel |
| S-30 | 3 · Library | Unit Editor three panels + sticky Save bar (name, stats, weapons, token preview) | editing a template |
| S-31 | 3 · Library | **Weapon editor** modal (left form, right weapon-library search) | modal open |
| S-32 | 3 · Library | **Token Preview** test sliders: casualty %, morale modifier, formation radios | right panel |
| S-33 | 12 · AI assist | **AI tab**: teams in the AI control box, a ✓-checked unit, a plotted route + crossed swords | Scenario Settings → AI assist on |
| S-34 | 12 · GM | **Scenario Statistics**: alliance/team rows with starting/lost/killed troops, levels and HP | Stats open after some combat |

---

## Contents

1. [Getting Started](#1-getting-started)
2. [The Battlefield](#2-the-battlefield)
3. [Units, Stats and the Unit Library](#3-units-stats-and-the-unit-library)
4. [Turns and Actions](#4-turns-and-actions)
5. [Movement and Position](#5-movement-and-position)
6. [Combat](#6-combat)
7. [Morale, Routing and Pursuit](#7-morale-routing-and-pursuit)
8. [Heroes](#8-heroes)
9. [Effects (Buffs, Debuffs, Ground Zones)](#9-effects-buffs-debuffs-ground-zones)
10. [Visibility and Fog of War](#10-visibility-and-fog-of-war)
11. [Undo, Redo and Replay](#11-undo-redo-and-replay)
12. [Running the Game (GM)](#12-running-the-game-gm)
- [Appendix A. Glossary](#appendix-a-glossary)
- [Appendix B. Combat and Economy Reference](#appendix-b-combat-and-economy-reference)
- [Appendix C. Formation Reference](#appendix-c-formation-reference)
- [Appendix D. Token Legend and Controls](#appendix-d-token-legend-and-controls)

---

## 1. Getting Started

### What is QuiTTER?

QuiTTER plays out the *mass battles* that sit between D&D 5e adventures. Each
player commands **units** — blocks of soldiers, monsters, cavalry — on a hex
map. Heroes fight alongside the ranks. Battles are won by breaking the
enemy's **will** (routing them) at least as much as by killing them, so
positioning, formation, morale, and momentum matter as much as raw damage.

One person is the **Game Master (GM)** — usually the person who created the
scenario. Everyone else joins it. GMs and players use the same map; the GM has
extra tools to run the game.

### Signing in

![S-01 Signed-out Lobby](screenshots/s-01-sign-in.png)

Open the site; the Lobby header shows **Quitter's Quiver** (with the long-form
QuiTTER welcome line above it) and **Sign in with Google**. After you sign in you
see your name chip (top-right). Click the chip to change your **display name** —
that name is shown to everyone as your player label.

![S-05 display-name chip](screenshots/s-05-display-name.png)

New accounts start **pending approval** until an admin approves them (Player,
DM, or Admin). Pending users can browse scenarios and watch replays but cannot
join or create yet — the Lobby banner explains how to send an access request.

### The Lobby

![S-02 Lobby with filters](screenshots/s-02-lobby.png)

- **Scenario cards** show a thumbnail, name, creator, and badges:
  **DM Online / Offline** (live presence), **Room Open / Closed** (whether the
  GM still accepts joins), and **Password** (locked room).
- **My Scenarios** (rooms you participate in) and **Available scenarios** (open
  rooms you may join) are independent toggles; both off shows every scenario.
  Use the search box to filter by scenario name or creator.
- Left column buttons: **Unit Editor / Library**, **Map Editor / Library**,
  **Effect Workshop / Library**, **Weapon Workshop / Library**, and
  **Structure Workshop / Library** (writers see the editor/workshop name;
  read-only access shows the library), **Archfar's Shipyard** (ship builder —
  admin only), **New Scenario**, **Join Scenario**, and **Replay Scenario**.
  Admins also see **Admin Panel** and **Settings**.

![S-03 Create Scenario modal](screenshots/s-03-create-scenario.png)

> **GM only — Creating a room:** click **New Scenario**, give it a name, and
> optionally set a password. You become the GM of that room. Creating needs a
> DM or admin account.

![S-04 Join password](screenshots/s-04-join-password.png)

**Joining:** click a card to select it, then **Join Scenario**. If the room is
password-protected you are prompted. The GM must be online for you to join an
open room. Once you're in, the map opens automatically. **Replay Scenario**
opens the battle in read-only playback instead (see §11).

### Roles on a scenario

Inside a scenario each participant has a role the GM assigns:

| Role | What you can do |
|---|---|
| **Player** | Command your own team's units during your alliance's turn. |
| **Super Player** | Player, plus edit your own team's unit stats. |
| **Assist GM** | Move/attack/edit any unit; full battlefield access. |
| **GM** | Everything above plus placing units, maps, structures, effects, teams, roles, fog, routs, and settings. |

The top bar shows `Scenario Map - Role · Team`. Unassigned players watch
(read-only) until the GM assigns a team. The GM can click that title to toggle
between **DM mode** and playing as a player (the editorial GM buttons hide while
playing as a player).

### Quick start

1. The GM creates a room and (optionally) assigns a Map Library board (or aligns
   a background in the scenario), places **structures** and **ground effects**
   where needed, assigns teams to **alliances** (§12), and drags units from the
   **Unit Selector** onto the board during **free play**.
2. Everyone joins. In free play, placement and repositioning cost nothing —
   the GM presses **End Turn** when the board is set: Turn 1 begins.
3. Play proceeds **friendly → enemy → neutral**. When it is your alliance's
   turn, the **End Turn (…)** button becomes enabled for your side. Move and
   attack your units, then the alliance ends the turn.

---

## 2. The Battlefield

### The board

The map is a hex grid. Each **hex** is a position one unit may occupy.
The hex grid is **axial** — coordinates read like `(q, r)` and appear in the
bottom-right HUD when you hover.

### Camera & mouse

| Input | Action |
|---|---|
| **Left-click** | Select / interact with a hex |
| **Left-click + drag** a unit | Move it (empty hex) or attack (enemy hex) |
| **Shift + drop** | Attack an edge wall or hex structure (§6) |
| **Middle-click + drag** / **WASD** | Pan (WASD step is configurable in Game Settings) |
| **Scroll wheel** | Zoom, centered on the cursor |
| **Right-click** a unit | Context menu (rotate, formation, charge, weapons…) |
| **Q / E** | Rotate the selected unit left / right |
| **Double-click** a unit | Open the stat editor (GM / Super Player per role) |
| **Shift** / **1** | Structure targeting/inspect mode |
| **Space** / **2** | Ground targeting mode |
| **3** | Air targeting mode |
| **Esc** | Clear selection / end reaction mode / close a picker |
| **Ctrl+Z / Ctrl+Y** | Undo / Redo |

![S-06 Player view](screenshots/s-06-player-view.png)

### The top bar

`Scenario Map - role · team` | **Undo (N)** / **Redo** | **Turn {n}** |
**End Turn (group)** | **Free Move** *(GM; auto-off countdown)* |
**Stats** *(GM in play; anyone in replay)* | **⚙ Settings** *(GM or assigned
player)* | **Replay scenario** *(GM)* | **Exit to Lobby**.

The **End Turn** button is colored by the active group (blue = friendly,
red = enemy, grey = neutral). It is enabled for the GM always and for a player
when their own alliance holds the turn. **Free Move** starts a 60-second
countdown when switched on mid-session and turns itself off when it expires.
**Stats** opens the Scenario Statistics window (starting/lost/killed troops,
levels and HP per team); its **Share** button posts the summary to Messages.
Resize the window from its bottom-right corner. Click the
title text to toggle DM/player mode (GM only).

### The side panel

The panel is **tabbed and dockable**. GM tabs: **Map · Structure · Players ·
Alliances · Unit Selector · Ship Selector · Messages · Effects · Undo debug**
(plus **AI** when AI assist is enabled). Non-GM players see **Messages** and
**Undo debug**, plus **Effects** when they are assigned to a team. Click a tab to
open/close that panel; open several to stack them. Drag the panel edges to
resize; click the **hollow triangle** in the tab bar to dock the panel to the
other screen edge.

![S-07 GM Map tab](screenshots/s-07-map-tab.png)

### Reading a unit token

![S-08 Token legend scene](screenshots/s-08-tokens.png)

Every token (see Appendix D for the full legend) shows:
- the unit's **team color + shape** (circle/triangle/star/square/diamond/
  cross) as its background;
- an **alliance ring** around the border (blue = friendly, orange = enemy,
  grey = neutral);
- the **troops** as dots (hollow = dead); cavalry units show triangles;
- **morale hearts** in the lower band — red hearts filled to your base morale,
  gold hearts above it, hollow hearts for what's missing;
- an **action badge** (small box reading **actions:MP**, e.g. `2:4`: white ≥2
  actions / gold 1 / red 0, then the movement pool — white ≥half, gold under
  half, red empty; **FP** while a flyer is airborne);
- the **unit name** along the bottom;
- a **white flag** = the unit is **Routed** (broken, fleeing — §7);
- a **hero** token instead shows a portrait + HP bar, no dots/hearts.

**Hover any unit** for its full stat card (see §3 for what each number means).

### The Messages log

Every rule event (moves, combat, routs, undos, over-budget warnings) appears
in **Messages**. Normal rows are white; **red rows are warnings** — usually
you did something *soft-forbidden* (see §4) and the game let you anyway.
Right-click a row to copy it.

---

## 3. Units, Stats and the Unit Library

Units on the map are **instances** created from **templates** in the Unit
Library. The GM builds templates once; players read the resulting tokens.

### The Unit Editor / Unit Library (GM authoring)

> **GM only (players browse read-only, shown as Unit Library).** Open the
> **Unit Editor**. Create, clone, or edit templates; the panel is: left =
> template list, center = the form, right = a live token preview with test
> sliders (casualties, morale, formation, charge) so you can see exactly how the
> token will read.

![S-30 Unit Editor](screenshots/s-30-unit-editor.png)

A template defines the stats below; when you **Save** you store a blueprint,
and every unit you later drop from the **Unit Selector** is a copy of it.

### Stat glossary

| Stat | What it means | Example / note |
|---|---|---|
| **Race / Level** | What the unit is and its HD/level. | Level drives threat (§7). |
| **Troops / Troop HP / Unit HP** | Number of soldiers, HP each, and total (`troops × troop HP`). | Damage kills troops one at a time (§6). |
| **Base AC** | Armor class before formation. | See the tooltip for the full breakdown. |
| **Movement (MP)** | Max movement points (hexes) per full move pool. | Formations change the *effective* max (§5). |
| **Darkvision** | How far the unit can see in fog, in hexes. | §10. |
| **Weapons** | One or more; the **active** weapon (✓) is used. | See weapon string below. |
| **AGR (Aggressiveness)** | 1–10. Roll d10 ≤ AGR to launch a melee attack. | Threat can penalize it (§6). |
| **Base Morale** | Morale capacity. When effective morale ≤ 0 you **rout**. | §7. |
| **Fearless** | Never routs (undead, elites, heroes). | Shown as `fearless` in the tooltip. |
| **Saves (Str/Dex/Con/Int/Wis/Cha)** | Ability save bonuses for area spells. | §6 · Magic. |
| **Size** | Small/Medium/Large/Huge/Gargantuan; sets row capacity + max troops. | Gargantuan forces Hero. |
| **Mount** | Cavalry mount (must be ≥1 size larger than the rider). | Adds a charge ability + changes MP. |
| **Can Charge** | Whether the unit may use Charge! (§6). | From race/mount, or manual override. |
| **Formation availability** | Which formations it may adopt in play. | Appendix C. |
| **Hero** | A named character token, not a block of troops. | §8. |
| **Equip / Weekly cost** | Gold for the template (campaign bookkeeping). | Not used in battle. |

**Aggressiveness / morale value bands**

| Value | Aggressiveness | Morale |
|---|---|---|
| 1 | Untrained / Peaceful | Frightened |
| 2 | Untrained / Peaceful | Frightened |
| 3 | Undertrained / Timid | Scared |
| 4 | Undertrained / Timid | Confident |
| 5 | Aggressive / Ferocious | Resolute |
| 6 | Aggressive / Ferocious | Resolute |
| 7 | Seasoned / Relentless | Devoted |
| 8 | Seasoned / Relentless | Devoted |
| 9 | Elite / Monstrous | Fanatical |
| 10 | Elite / Monstrous | Fanatical |
| x | Fearless (heroes bypass the AGR check) | Fearless (bypasses morale checks) |

> Fearless does **not** bypass the AGR check for normal units — their
> Aggressiveness still applies. Heroes skip the AGR check entirely.
> The Fearless morale entry applies whenever the Fearless flag is enabled.

### Weapons

A unit lists its weapons (the **active** one is used in combat and shown with
a checkmark). The display reads like
`Longsword 1x +5 1d8 1hex` = 1 attack/round, +5 to hit, 1d8 damage,
adjacent only. Extra tags: `2H` = two-handed (drops your shield while active,
no Shield Wall), `F` = free action, `NR` = no retaliation, `(h)` = heals
instead of hurting. Weapons with a **range** > 1 can shoot (§6).

A **war machine** (`[WM]`) is a crew-served ranged weapon: the whole unit operates
one machine, so it makes its attacks **per unit** — not per troop — no matter how
many soldiers remain. A war machine may also have a **minimum range** (shown as
`2–8hex`): a target closer than that is out of reach. `[crew N]` lists the crew it
needs (informational for now).

**Unit form vs deployed form.** A war machine unit starts in **unit form**. In
unit form it **cannot fire the war-machine weapon** (it may use any other weapon
normally), uses normal movement and rotation rules (60deg turn 1 MP; 180deg
allowed with normal about-turn rules), and may **Deploy war machine (2 actions)**
from any formation. Deploying is a readiness check, not setting up the machine
(the machine never moves; setup/pack-up takes days, not a turn). It is blocked
while inside a hostile zone of control. Deploying forces the unit to **Scattered**
and puts it in **deployed form**:

- It **cannot move, charge, climb, or withdraw** (no move preview). Its formation
  menu offers only **Open Order** and **Scattered**; choosing either leaves
  deployed form using the normal formation-change cost. 60deg turn costs **2
  actions**; 180deg is not allowed.
- It **exerts no zone of control**.
- It can only use its war-machine weapon, and only through the token's **Fire**
  button / 5-step load/fire flow: firing spends only war-machine steps, never
  actions; it can target hostile units, ships, and structures in its 60deg fire
  arc. Normal drag attacks and other weapons are blocked. It cannot make archery
  reactions at all.
- **Hostile zone of control:** if a deployed war machine is ever inside a hostile
  zone of control (including an airborne flyer directly above it), it
  immediately **scatters** and leaves deployed form; its load state is kept.
- **Routed:** clears deployed form, resets its load steps to 0 for free, becomes
  Routed, and routs away as usual.

**Heroes:** a hero may attach to a war-machine unit in any formation / deployed
or undeployed state and act independently. A leading or inspired hero's aura
bonus still applies to the war machine in both forms; in deployed form the hero
cannot join the war-machine attack and does not otherwise influence operation.
Heroes cannot deploy or fire a war machine.

Firing at an enemy **unit** is a **bombardment**: each shot rolls to hit, and
**every hit becomes one blast marker** you place over the target's troops in the
targeting window (so landing 3 hits lets you drop 3 blasts). A blast with **No
save** gives the covered troops no saving throw — they take full damage. Against a
**hero** or a lone surviving troop, the same shot is a single direct hit instead.

The Lobby's **Weapon Workshop / Weapon Library** authors the reusable weapon
list. **Add / Edit Weapon** in a unit opens the same form with the weapon-library
search beside it.

![S-31 Weapon editor](screenshots/s-31-weapon-editor.png)

### The on-map tooltip

Hover any token for the live stat card:
- **Race/Level**, weapons with attack breakdown, **Attacks/rnd**;
- **AGR**, **MOR** = `base + modifiers`, with a **morale factors** breakdown
  (wounds / isolation / threats / formation) when you hover a troop unit;
- **Threat**: the unit's threat rating and the formula behind it (§7);
- **Move**: `available / effective max` (and the formation multiplier if ≠ 1);
- **Actions** `n/2` (units) or `n/5` (heroes) — red at 0;
- **Attacks** `n/5` (units) — the per-turn attack budget;
- **AC** with the formation term and any shield/2H penalty;
- **Active effects** as colored chips with turns remaining (§9);
- Shielded, Formation, Can Charge; save bonuses; hero status.

![S-11 Unit tooltip](screenshots/s-11-tooltip.png)

> **Live numbers win.** The tooltip is computed from the current battle state —
> if this manual and a tooltip disagree, the tooltip is right.

---

## 4. Turns and Actions

### Turn order

Each **game turn** is one pass through the active alliances in order:
**friendly → enemy → neutral**. Alliances with no team assigned are skipped.
A new scenario starts in **free play** (Turn 0): nobody has "a turn" yet —
the GM is setting up. The first **End Turn** starts **Turn 1**.

During your alliance's turn, every unit on your alliance's teams may act. The
**Turn {n}** counter in the top bar shows the global count; it increases once
per full cycle.

### Actions & movement points

Each unit has two pools that together pay for everything:

- **Actions** — the currency of *significant* deeds (attacking, and for units,
  "buying" a move pool).
- **Movement points (MP)** — the currency of movement, in hexes.

| | Unit (troop block) | Hero |
|---|---|---|
| **At your turn start** | **0 MP / 2 actions** | **Full MP / 5 actions** |
| A move "buys" | 1 action = **1 full MP pool** (maxMP hexes) | each action = **maxMP ÷ 5 MP** (fraction carries) |
| One full move | up to `effective max MP` hexes | up to full MP hexes (≈ your max MP + extras) |
| Per-turn attack budget | **5** attacks + retaliations (soft) | bounded by 5 actions |

> **Units, the key rule:** units start a turn with **no MP in hand** — MP is
> materialized when you move: one action converts to one **full MP pool** of
> `effective max` hexes. Leftover MP is kept and spent first; a second action
> only converts a new pool after the current MP is exhausted. So a unit with 2
> actions and max 3 can cover up to **6 MP of movement** across multiple
> drags, but only *sees* one pool's worth (3) as its current drag highlight.

**Example — unit economy (max MP 3, 2 actions, 0 MP):**

```
You start a move. Overlay shows one full pool = 3 hexes.

1st move of 4 MP  → action 1 converts a 3-MP pool; the extra 1 MP opens a
                    2nd pool (action 2) → MP 2 left, actions 0 left
2nd move of 2 MP  → spends the leftover MP  → MP 0, actions 0
                     (your whole 6-MP budget is spent; End Turn resets)
```

**Example — hero economy (max MP 3, 5 actions):**

```
A hero starts with 3 MP AND 5 actions. Each extra action = 0.6 MP (3 ÷ 5),
and fractions carry: converting one action gives 0.6 MP (shows 0), a second
gives 1.2 (shows 1)… so the hero can keep moving well past its first 3 MP.
```

### What costs what

| Action | Action cost | MP cost |
|---|---|---|
| Move (drag) | units: 1 per pool converted · heroes: as above | path cost in MP |
| Attack | **−1** (even if the AGR roll fails) | 0 |
| Free-action weapon (e.g. a quick spell/missile with `F`) | 0 | 0 |
| Reaction shot (§6) | −1 | 0 |
| Attack a structure (Shift + drop, §6) | **−1** | 0 |
| Rotate 60° | 0 | **−1** MP (units only; heroes & loose free) |
| About-turn 180° | 0 | 1 MP foot / 2 MP mounted + **drop 1 org level** |
| Change formation | 0 | **half your current pool**, rescaled (§5) |
| Attach hero | converts as needed | **host hex entry cost** from hero ground MP (§8) |
| Detach hero (drag away) | converts as needed | **destination hex entry cost** (§8) |
| Swap front/back | 0 | **free** (§8) |
| Cast a spell | −1 (unless `F`) | 0 |
| Place / team / hide (GM) | 0 | 0 |

**The 5-attack budget (units):** every attack, charge attack, free attack,
reaction shot, and retaliation counts toward **5 per turn** (`Attacks: n/5` in
the tooltip, red at the cap). It refreshes at your turn start.

### Soft rules — the game asks, it doesn't block

QuiTTER never hard-stops you; it **asks first**. Typical prompts:

- "This move is over budget — do it anyway?" (drags past your MP/actions)
- "No actions left — attack anyway?"
- "Attack past the 5-cap?"
- "Let the retaliator exceed its cap?"

If you **confirm**, the game executes at the true cost (points can go
**negative**), records it, and posts a **red message** in the log — your
alliance will notice. If you cancel, nothing happens. Undo (Ctrl+Z) always
unwinds your last action even if it went negative — End Turn resets everyone.

![S-18 Soft-enforcement confirm](screenshots/s-18-soft-confirm.png)

**Hard rules (no confirm):** attacks can't target your **own alliance**
(friendly fire is not allowed), and **healing** can't target a different
alliance (you can't heal an enemy). These aren't soft — the action is refused
outright. A scenario that needs them can model it with the DM's tools.

### Ending your alliance's turn

When your side has done all it wants, press **End Turn (your alliance)**. The
turn passes to the next active alliance; its units reset (heroes: full MP +
5 actions; units: 0 MP + 2 actions + fresh 5-attack budget), and any charges
still running on the *ending* side are forfeited (the charger drops one
formation level).

A turn **cannot end** while any unit/hero is left **floating** (a non-flyer above
the ground it should stand on — e.g. a hero pulled off a flying mount, or a unit
orphaned by a removed structure). Resolve it via its context menu: **Drop to
ground (fall)** — anyone; or **Lower to ground (no damage)** — the DM. A unit
still **holding a wall it climbed** is not floating (it is braced against the
structure), so it never blocks the turn.

---

## 5. Movement and Position

### Facing

Units face a **vertex** (corner), not a flat side. Their arcs:

```
         /\
        /  \        front (Kill Zone): the 2 hexes before the facing vertex
       /    \
      [      ]      flanks: the 2 side hexes
      [      ]
       \    /       rear: the 2 hexes behind the opposite vertex
        \  /
```

- **Front (kill zone)**: the two hexes touching the faced vertex.
- **Rear**: the two hexes at the opposite vertex.
- **Flanks**: the two in between.

**Melee reach.** A target is reachable only in the **same hex within 10 ft**
(up or down), or in an **adjacent hex at the SAME elevation** — a 10-ft vertical
gap in an adjacent hex is **out of reach** (climb to the same level, or hover
directly above). A normal formation may then melee only into its **front** two
hexes; **Scattered** and **Heroes** strike in **any** adjacent arc (6 adjacent
hexes + own column ±10 ft = 8 hexes).

**Zone of control (kill zone — the same thing).** A **formed** unit (not
Hero / Scattered / Routed) controls its **two front hexes at the same
elevation**; an **airborne flyer** additionally controls the single hex
**directly beneath it** (≤10 ft down, same column) regardless of facing, but
only while a hostile is actually under it. Cross-elevation never applies.
Heroes exert **no ZoC** (they only threaten morale — see below).

**Heroes, Scattered, and Routed units have no facing** — they can move in any
direction, and attacks against them are treated as front/side/rear per their
formation (Appendix C).

### What a drag means

Drag a unit with the mouse. The game shades where it can move:

- **White hexes** are reachable **right now** without turning — drop there.
  They dim as more actions are spent (a local **Settings → "Move preview"**
  choice: **One action per drag** (default) or **All actions per drag** — this
  device only). In *One action* mode a unit hex needing a 2nd action isn't shown;
  drag again for it. Heroes can convert actions to MP within the drag reach, and
  those action-funded hexes are labelled `actions left-MP left`.
- **Grey hexes** need a turn first: the hint says "rotate, then move." (Never
  droppable — only no-turn hexes are.)
- **Red hexes** are enemy **threat hexes** (kill-zone / zone-of-control):
  reachable as a *destination*, never through. **Dropping into one ends your
  move** — any MP left in that pool is spent (you may still use another action).
  **With Reactive archery ON** you can't reach a red hex at all unless you start
  right beside it — you stop on the hex before it and enter on a *later* move
  (so no MP is wasted; it's just split across two moves).
- **A number on the edge of the highlighted area** shows how much **MP you'd
  have left** if you stopped there (`0` included). If the preview stops short of
  an enemy threat hex, a wall, an occupied hex, or a climb, the number tells you
  it's that obstacle stopping you, not an empty move pool. The charge corridor
  shows the same numbers. Hexes within reach of your **current action** show just
  the MP number; hexes that need further actions read `{actions left}-{MP left}`;
  **withdraw** hexes read `{actions left}-{MP left}` too. A local **Settings → "Show MP on every move hex"**
  toggle (this device only) labels *every* reachable hex — including grey
  (turn-required) hexes and the withdraw hexes — instead of just the edge.
  **Withdraw** rear hexes are drawn dimmer (they cost 2 actions).
- Occupied hexes can't be entered. Dropping on a hex you can't afford still asks
  to confirm (over-budget) — it just isn't highlighted.

![S-14 Drag overlay](screenshots/s-14-drag-overlay.png)

> **Disengaging (zone of control).** Moving *out* of an enemy kill zone (setting
> ON) drops you to **Scattered** and provokes a **pursue**: one enemy that had you
> in its kill zone steps into the hex you left and strikes you there, once per
> turn. Scattered, Routed and Heroes impose no kill zone but can still be pursued.
> To leave cleanly, **Withdraw** (below). Charge-overs ride through without
> provoking.

Movement costs **1 MP per hex entered** from your front arc (more for
difficult terrain — below). Turning is paid separately: 60° = 1 MP (units),
about-turn = 1 MP foot / 2 MP mounted **and** −1 organization level. **Loose
units** (Routed, Scattered, Heroes) ignore facing entirely: 1 MP/hex in any
direction, always droppable. Rotating/charging a hero is free.

**Pass through friends.** A unit in **Open Order, Scattered or Routed** (or a
**hero of Large size or smaller**) may move **through** another such friendly
unit — you can traverse its hex but never stop on it (no stacking). Close Order /
Phalanx / Shield Wall and bigger heroes block.

![S-16 Context menu rotate](screenshots/s-16-context-menu.png)

> Right-click a unit for **Rotate Left/Right**, **Rotate 180°**, formations,
> Charge!, and weapon select. Heroes hide rotate/formation (they have neither).

### Formation movement multipliers

Your effective move pool is `movement × formation multiplier`:

| Formation | Movement | Row capacity |
|---|---|---|
| Shield Wall / Phalanx | ×0.5 | ×2 |
| Close Order / Open Order | ×1.0 | ×1 |
| Scattered / Routed | ×1.5 | ×1 |

So a unit with **MP 4 in Phalanx** has an effective pool of **2**; in
**Scattered** it's **6**.

### Terrain (hex MP cost)

The MP cost to enter a hex comes from **structures** and **ground effects**, not
a painted number:

> *The MP cost to enter a hex is the **higher** of every source that applies,
> computed **per locomotion**: the hex structure's entry MP (foot or mounted)
> and the summed MP cost of any ground zones there. A **negative** value is a
> hard block — that locomotion may not cross (`X`). An open or broken door
> **waives** the structure's MP and lets units pass through. Edge-structure faces
> are directional and apply per-edge (they replace the hex cost when crossed,
> they do not max with it). The board prints `foot/mounted` when either differs
> from base (1): a number, `X` for blocked, `-` for no change.*

- **1** = clear (default)
- **2+** = difficult: entering costs that many MP

A 0-cost chain can't roam forever — each hex still costs one *step* and your
pool caps both total MP and total hexes.

### Walls (edges)

A **wall** sits on the border between two hexes and has a face on each side.
Crossing **into** a walled side **replaces** that hex's entry cost with the
wall's MP (or is impossible if the wall blocks there), and the wall can grant
**melee / ranged AC** to whoever stands on that side — so a wall protects the
defender behind it and is cheaper or dearer to climb from either direction.
Charges cannot cross any wall. The GM places walls via the Map Editor's
**Structures** tab (or the scenario's **Structure** tab); they show as thick
edge segments. Each edge prints its **total** climb MP (foot/mounted) as a faint
label; edges between equal-height structures and free climbs show nothing.

### Changing formation

Right-click → pick a formation you know. A change costs **half of your current
effective pool** (rounded up, minimum 1 MP), then your leftover MP is rescaled
to the new formation's max. It never costs more than one action.

**Example (unit, MP 4 base, Scattered → Open Order):**

```
Scattered effective max = 6  →  change costs ceil(6 × 0.5) = 3 MP
Open Order effective max = 4  →  leftover MP is rescaled (floor, ×4/6)
```

**Formation change rules:** you can drop any amount, rise at most **one
organization level per change** (org levels in Appendix C; **free move waives
this cap** so any known formation may be adopted), Phalanx and Shield Wall
can't charge, Shield Wall is unavailable while you wield a two-handed weapon,
and a Routed unit may **rally** by changing to a formed formation when its
morale is above 0 (its Routed state clears).

### Charge!

Cavalry (or any unit that **Can Charge**) can **Charge!** from the context
menu. It locks rotation and formation and shows a **front wedge**: amber hexes
= short charge, white = a full charge (2+ hexes — but the wedge fans to your
whole pool). An **airborne flyer** swoops instead of charging, and because a
**hero** (like any loose unit) has no facing, its charge — a ground Charge! (if
it **Can Charge**) or an airborne swoop — is a fan that **points where you aim**
(the direction you drag onto the target), so a hero can charge or swoop any enemy
within range. Declaring a charge spends **one action**, converted into a full
movement pool (ground MP, or the fly pool for a swoop) added to your current
pool; the free attack costs no extra action. It may be your first or a later
action as long as at least **one action** remains — there is no fly-point
threshold for a swoop.

![S-15 Charge wedge](screenshots/s-15-charge-wedge.png)

- While charging, the token changes shape: a **formed** unit's troops form a
  forward chevron, and a **loose** unit or **hero** becomes a triangle.
- Move only within the wedge (a loose hero's swoop: any direction); each step
  adds to your charge distance.
- An enemy **kill zone stops the charge**: you may end your charge on a
  threat hex, but never charge through one.
- **Charge a full distance** (≥2 hexes) onto an enemy → a **free, double-damage
  attack** — then your formation drops **one organization level** (momentum
  spent).
- Charge **less than 2 hexes** → you're prompted (you attack normally but
  still lose the bonus and drop the level).
- After a full charge that plows through the target, you may be offered
  **charge-over**: ride over them and land on the far side (costs 2 MP) if the
  hex behind is empty.
- **Cancelling before you move** (Esc, **End swoop**, or **End swoop / End
  charge** in the context menu while you have not moved yet) refunds the
  declared action and the movement pool it granted. Once you have moved during
  the charge or swoop, cancelling keeps the action spent.
- If your turn ends while still charging, the charge is forfeited and you
  still drop one level.

> The GM can turn Charge! for mounted units on/off in Scenario Settings.

---

## 6. Combat

### The attack

To attack an enemy, **drag your unit onto it** (a ranged unit can also click
over an enemy to see its range rings). The game shows range before you commit:

- **Ranged distance** is `max(1, horizontal distance + upHex − downHex)`: each
  **10 ft of elevation difference counts as 1 hex**. A target **higher** than
  you adds +1 effective hex per 10 ft; a target **lower** subtracts 1 per 10 ft
  (minimum 1). **Shooting down can therefore extend maximum reach as well as
  remove disadvantage; shooting up can push a shot out of range.**
- within **range**: full effect;
- between **range** and **max range**: you attack at **disadvantage**
  (roll two D20, take the lower);
- beyond **max range**: blocked;
- **range bonuses** from effects / tower or zone auras add to both your weapon's
  `range` and `max range` (including magic and war machines);
- **Ranged arcs:** formed **Open Order** and **Close Order** shoot only into
  their **120° front cone**. **Phalanx and Shield Wall cannot use ranged weapons
  at all** — not even a thrown dagger or javelin; there is no space to wield
  them. **Scattered** and **Hero** shoot in any arc; **Routed** cannot shoot.
- **line of sight**: any other unit on the shot line, or an intervening structure
  the shot's height line cannot clear (it passes **below the structure's top**),
  turns it into an **indirect shot** — also **disadvantage**. Only structures
  *between* you and the target count (one on your own hex, or an edge right in
  front of you, is cover, not LoS). Shooting **over** a low wall from higher
  ground clears it; a taller structure still blocks.

When the drop gives you a real choice the game opens an **Attack** picker first:
a **flying** unit dropping on a ground enemy always shows its elevation slider and
a **weapon** menu (unreachable weapons are greyed out) plus, if the target carries
a rider, a **mount / rider** choice; a **ground** unit shows the weapon menu only
when more than one of its weapons can reach (or the target carries a rider).
You can pick the weapon and confirm without cancelling out to switch.

**Shooting at point-blank:** adjacent to an enemy you are normally forced to melee
with a melee weapon. But if you are **outside that enemy's kill zone** (its two
front hexes) you may fire a **ranged** weapon even at adjacency; if you stand in
its kill zone the ranged weapon is disabled and you fall back to melee. A melee
weapon can never reach beyond adjacency — close the distance yourself (there is no
auto-dive).

![S-19 Range rings](screenshots/s-19-ranged-drag.png)

Attacking costs **1 action** — and it is spent even if your AGR roll fails.
Charging onto an enemy with a full charge is a *free* attack. Weapons marked
`F` (free action) don't cost an action at all.

### Step 1 — Will to attack (AGR)

Roll **d10**. You attack if `roll ≤ AGR`. A unit facing a scarier enemy takes
a **threat penalty** equal to `round(their threat ÷ your threat) − 1`
(minimum 0) — see §7 for threat. No AGR roll is needed for: heroes, ranged
attacks, **rear attacks**, Routed targets, attacks that can't be retaliated
against, or attacks led by a front-attached hero.

If AGR fails, the unit **hesitates** — no attacks, no damage, and the action
is spent.

### Step 2 — Who strikes first (reach & position)

Compare weapons for **reach** (pike, lance…). Equal reach (or neither) = the
attacker first; one-sided reach = the reach side first. **Equal reach means
simultaneous** — both sides trade blows even if one is killed/routed by the
first strike. One-sided reach is **ordered**: if the first strike kills or
routs the non-reach side, it never gets to counter. Rear attacks and ranged
attacks always let the attacker strike with no counter.

### Step 3 — Attacks, hits, damage

Each attack: roll **D20** vs the target's AC:

```
hit  = roll + weapon attack bonus + formation attack bonus ≥ target AC
natural 1  = automatic miss
natural 20 = automatic hit + CRITICAL (damage dice doubled)
```

The number of attacks a unit makes comes from its engaged ranks:
`troops engaged × weapon attacks/round`, roughly `min(troops, rows × capacity
multiplier)`. Heroes always make their weapon's attacks directly. A defender
that survives retaliates with its engaged **front rows** (Appendix B).

Damage per hit is capped at one troop's HP (a single swing kills at most one
soldier) and is **never below 1** — a landed blow always chips at least 1, even a
negative-bonus weapon like `1d6-4`. Damage pools into the unit; troop count drops
as `HP ÷ troop HP`.

**Example — a full melee exchange (attacker has reach, 10 troops, spear +3
1d8; defender 10 troops, shortsword +2 1d6, AC 13; both base morale 6):**

```
1. AGR: d10 = 4 ≤ 7 ✓
2. First strike: attacker (reach) → 10 attacks, +3 vs AC 13 (need roll ≥ 10)
   rolls   → 11  5 18  1 16 20  9 14  7 12
   hits    → 11, 18, 16, 14, 12, and 20 = CRITICAL (dice doubled)
   damage  → 3 + 5 + 2 + 4 + 1 = 15 from hits, plus crit d8 = 4 ×2 = 8
             total 23 → defender 100 HP → 77 → 8 troops (2 lost)
3. Defender morale (see §7): 6 − 2 (wounds) − 1 (isolated) − 1 (enemy in
   its kill zone) = 2 → holds.
4. Retaliation (ordered — the defender survived): 10 attacks, +2 vs AC 14
   (need roll ≥ 12):  13  6 19  2 11 15  3  8 17 10
   hits → 13, 19, 15, 17 → 5 + 3 + 4 + 2 = 14
   attacker 100 HP → 86 → 9 troops left
```

Every roll lands in the **message log**; if the GM enables **verbose messages**
in Settings, the log also prints every d20 and damage face so you can verify
the math.

![S-20 Combat log](screenshots/s-20-combat-log.png)

### Step 4 — Retaliation

A defender who survives and isn't in the attacker's safe arc **strikes back**
automatically — no AGR roll (it's reflexive). How much:
- from the defender's **front**: full engaged rows;
- from the **flank**: its engaged rows (half-ish);
- from the **rear**: none (that's the point of rear attacks);
- ranged attacks provoke retaliation only for formations that can shoot back
  (most can't — their `NR` bows don't either); Routed units never retaliate.

### Formation effects in combat

The defender's formation changes how it can be attacked (Appendix C lists
arcs):
- **Routed** takes **2× melee attacks** and **0.5× ranged** (it's a rout!);
- **Scattered** takes **1.5× melee**, **0.5× ranged**;
- **Open Order** takes **0.5× ranged**;
- attacking a **Scattered** defender always counts as a flank, a **Routed**
  one as rear, and a **Hero** has no rear at all.

**Heroes under attack:** only **50%** of a unit's troops can reach a lone (or
front-attached) hero in melee — heroes aren't surrounded by 80 swords. Ranged
fire at heroes is uncapped.

### Barriers (destructible walls)

The GM can give a wall segment **Max HP**, **AC**, and a **Damage Threshold
(DT)** in the Structure Workshop / placed-structure editor. Structures are
neutral scenery — to attack one, hold **Shift** and **drop** your unit on it
(a plain drop just moves onto the hex).

- You can reach it if you stand on one of the two hexes sharing the edge and
  face the wall inside your formation's **melee arc**, or if your ranged weapon
  (using the **effective distance** rule and range bonuses above) covers the
  nearer of those two hexes inside its permitted **ranged arc** (**ranged**).
  Phalanx and Shield Wall cannot use ranged weapons here either.
- Each attack rolls to hit against the wall's **AC** (default 10; natural 1
  misses, natural 20 hits). A hit then rolls weapon damage: below the DT it is
  shrugged off; **at or above the DT it deals its full damage** to the wall.
- Costs **1 action**, counts toward your **5-attack limit**; no AGR, no
  retaliation. At **0 HP** the segment is destroyed and the way opens.
- Walls without HP are scenery and cannot be attacked.
- Some structures **gate entry** (e.g. **Archer's Stake**): a formation above the
  allowed organization level cannot move across that edge or into that hex.
  Loose troops — Open Order, Scattered, Hero — pass; Close Order and heavier
  cannot. (Charges are stopped by any edge structure.)
- **Watch towers** (hex) grant their occupant cover: the unit standing there
  attacks with **advantage** and attackers against it suffer **disadvantage**.
  A tower can also carry a **range** modifier, extending (or shrinking) the
  occupant's **ranged weapon** range while they stand there.
- **Gates / gate towers** (hex) have a **door**: **Shift-drop** a unit on the hex
  (facing it inside your attack arc) to attack it. Hex structures also roll to
  hit against their **AC** (default 10), then DT gates the damage. The **door and structure HP are damaged
  simultaneously**: the door gates passage, while the structure's HP gates its
  modifiers and destruction. Costs 1 action and counts toward the attack limit.
  An **open** gate costs no extra movement, bypasses the door, and lets units
  pass through. A door can be opened/closed by the GM, or by the owner of a unit
  standing on the door hex while the door is intact.
- A structure at **0 HP is destroyed and removed from the map**. Destroying a **hex**
  structure (gate/tower) also clears the **edge structures on its 6 edges**. If it
  collapses under troops, every unit (and rider) on top **falls**: each takes
  `floor(ft/10)`d6 per troop (`Feather Fall` negates). A structure the GM removes
  leaves units floating until the **next End Turn**, when they drop and take the same
  damage.
- If the unit a **hero is riding/attached to is killed or removed**, the hero
  **auto-detaches** — then falls if it is in the air and cannot fly (each step is
  logged in the message panel).
- Editing a **decorative** structure (one with no HP, e.g. a ladder) never removes it —
  only a **destructible** structure at 0 HP is destroyed.

### Climbing down & dropping

Heights change only across an **adjacent edge** — you can't end a multi-hex move
on a different surface; move onto/off the edge first, then spend the rest of your
movement.

To get **up** onto a higher adjacent hex, drop your unit on it — it climbs, paying the
per-10-ft cost for each step (if a **ladder/wall crosses the edge**, its cost applies
instead of the tower's). If you run out of MP the unit **hangs** partway and continues
next action.

**Climbing scatters a formed unit.** The instant a **formed** unit (Open Order or
tighter) starts any climb — up, down, over a wall, or a climb-attack — it breaks to
**Scattered** (both hands on the ladder, no shield wall) and stays that way until you
reform it. Units that are already loose (Scattered, Routed, or a Hero) are unchanged
(so climbing never un-routs a routed unit).

To get **down** off an adjacent lower hex, drop your unit on the hex below and
choose:

- **Climb down** — pay the structure's **MP per 10 ft** (`x` MP, as authored; a
  crossed edge's cost overrides). If you can't afford the whole descent the unit
  **hangs** partway and finishes next action, or you can confirm **over budget**
  (MP/actions may go negative). A **ladder/stairs edge with a climb cost of 0 MP**
  makes the descent free. **Mounted** units cannot climb down.
- **Drop** — fall instead: take **1d6 per 10 ft per troop** (a `Feather Fall` effect
  negates it) and land on the hex below. No MP. You can't drop onto a hex that is
  already occupied.
- **Cancel** — stay put.

A **freestanding wall** between two **level** hexes (neither side higher) instead asks
**Climb over & climb down** / **Climb over & drop** — the unit crosses at the wall top
(`height` ft); dropping takes `1d6 per 10 ft per troop`. If you choose climb-down but
can't afford it, the unit **holds on the far wall top** and finishes next action (it
never force-drops).

A completed climb-down or drop is a move: enemy archers may react to it, and it
provokes a pursue only if you vacate a normal (non-raised) kill zone — stepping
off a raised structure never provokes one.

**Targeting filters:** hold a modifier to restrict what you can target — the
non-targetable tokens hide while it's held. If you hold several, the **first
pressed wins**; the keys do nothing while you're typing in a text box.

- **Shift** (or **`1`**) — **structure mode**: every unit/hero token hides (the
  one you're dragging stays visible) and you can only target **structures**:
  Shift-drop a unit onto a wall/hex structure to attack it. Hovering a **hex**
  shows its effects and hex structure (side by side) and hovering near an **edge**
  shows that barrier's tooltip (edge wall/spike); the pointer's edge hit-box is
  enlarged.
- **Space** (or **`2`**) — **ground mode**: aerial tokens (`elevation > 0`) hide;
  only ground units (`elevation = 0`) can be targeted.
- **`3`** — **air mode**: ground tokens (`elevation = 0`) hide and elevated tokens
  draw at their hex centre (the aerial offset is cancelled); only `elevation > 0`
  units can be targeted.

Dropping on an **empty hex** still moves the dragged unit in any mode (the filter
only removes the *attack* target; an occupied hex still blocks). **Ctrl/⌘ + click**
pings the map (an indicator, never a drag).

### Magic & area spells

Spells are weapons with a **magic dimension** (feet) and a **shape**
(circle = radius, cube = side, cone = a 60° wedge). Drag the spell onto the
board: you get a **cast window** showing the area, its rotation (mouse wheel
for cube/cone), and a live **troops affected** count.

![S-21 Magic cast](screenshots/s-21-magic-cast.png)

Resolution:
1. Roll the spell's damage dice **once** (base damage).
2. Every affected troop rolls **D20 + its save bonus** vs the spell's
   **Save DC** (the caster sets the DC and which of the six saves resists).
3. On a successful save the troop takes **half** (floored) or **nothing** —
   the weapon decides "half or negate".
4. Damage per troop is capped at its HP and **never below 1** (a half-save still
   lands 1); casualties and morale are applied.

**Healing** (`(h)` weapons) recovers HP instead: single target heals up to max
unit HP; an area heal restores each affected troop up to its HP — no save.
Magic costs an action unless marked free. A Routed unit cannot cast.

### Reactions (opportunity fire)

With the GM's **Reactive archery** setting on, when an enemy **moves** within
an eligible archer's range, that archer's owner sees a blinking **bow** marker.
Reaction range uses the same **effective distance** rule (each 10 ft of
elevation difference = 1 hex; shooting down can bring a mover into range,
shooting up can push it out), but only the weapon's normal **range** (no max-range
band). Phalanx and Shield Wall cannot reaction-fire; formed Open Order / Close
Order archers can only react into their 120° front cone, Scattered/Hero any arc,
and a protected hero only into its host's rear cone.
Click it to enter reaction mode (you control only that archer):

- fire a **reaction shot** at the mover (costs 1 action, counts to the attack
  cap, can rout) — this ends the reaction at once, or
- **reposition** the archer up to a **full move** (one action's movement), and/or
  **change formation** (right-click the archer). You can do both, in either
  order, as long as each has MP available.

The reaction stays open until you press **End reaction** (or Escape); a reaction
shot closes it immediately. An archer reacts **once per turn**; the reaction
refreshes when its own turn begins. Your reaction is not limited to your own
alliance's turn — that's the point of opportunity fire.

---

## 7. Morale, Routing and Pursuit

> **The heart of QuiTTER:** a unit doesn't need to be killed to be beaten.
> Drive its **effective morale** to 0 and it **routs** — then the routing and
> pursuit rules take over.

### Threat rating

Every unit projects **threat** — a measure of how scary it is:

```
threat = level component + size component + troop component
  level  band  19+ → 6, 13+ → 5, 8+ → 4, 5+ → 3, 3+ → 2, 2+ → 1, 1 → 0
  size   (size ÷ 100)²            (Medium = 1, Large = 4, Huge = 9 …)
  troops 50+ → 4, 20+ → 3, 10+ → 2, 5+ → 1, fewer → 0
```

**Examples:** L3 Medium soldiers at 20 troops → 2 + 1 + 3 = **6**. L5
Medium at 50 → 3 + 1 + 4 = **8**. A lone L10 hero → 4 + 1 + 0 = **5**
(but see below — a hero of Large size or smaller *exerts* half).

### What pressures your morale

Only enemies whose **kill zone** contains you pressure you — the two front
hexes at the **same elevation**, plus an actually-airborne flyer's own hex
≤10 ft below. Adjacency alone is nothing; Routed enemies, hidden units
and routing units exert none. **Loose units** are the exception: a lone **hero**
(or a **Scattered** unit) threatens **every adjacent hex at the same elevation
(360°) plus its own hex up to 10 ft above or below** — threat only (loose units
impose no ZoC) — and both are **halved**. A hero attached **in front** of a unit
threatens only through that unit's kill zone, and a hero protected **behind** a
unit (back) threatens nothing. A hero of **larger than Large size** ignores the
halving and exerts its full rating. Your
morale penalty is `their summed threat ÷ your own threat` (rounded).

**Rear threat ×2.** Threat that comes from one of **your two rear hexes**
counts **double** (normal formations; Scattered/Hero units don't double, a
Routed unit doubles from every side). An **airborne flyer** hovering
**directly above** you (≤10 ft, same hex) also pressures you regardless of its
facing; a hero in your hex pressures you within 10 ft (up or down).

**Effective morale** on a given moment:

```
effective = base morale + current modifier
          − wounds − isolation − kill-zone threats + formation bonus + hero aura
  wounds:    −floor((1 − HP/max) × 10)          (factor 10)
  isolation: −1 when no friendly is inside your 8-hex footprint
  threats:   normalized kill-zone threat sum (above)
  formation: from your formation (data-driven)
  hero aura: +N from a nearby allied hero (see below)
```

**Hero aura (Commanding Presence / Heroic Inspiration).** A hero with a
**morale boost** value `N` steadies every allied unit in its **8-hex footprint**
(the 6 hexes around it **at its elevation** plus its own hex up to 10 ft above or
below). This is **Commanding Presence +N**. When the hero lands a
**melee attack**, the aura upgrades to **Heroic Inspiration +N+1** and stays
that way until the start of the hero's next turn (even if the hero then moves to
the back of its unit). A hero with `N = 0` gives nothing until it attacks (then
+1). The hero doesn't inspire itself, non-heroes never grant it, and several
heroes don't stack (strongest only).

**Hero combat aura (attack / AC / damage / saves).** A hero may also radiate a
**flat combat aura** — authored per hero as `+1 attack`, `+1 AC`, `+1 damage`,
and/or `+1 to all saving throws`, each with a radius. While the hero is
**leading (front-attached) or inspired**, every allied **unit** (not heroes —
they are already self-motivated) within that radius gains the bonus; the strongest
single hero wins per bonus, and several auras never stack. A **Paladin's** "bonus
to all saves" is just this aura on the `saving throws` channel. The aura is
**not** an attack-count bonus — formation capacity alone sets how many die rolls a
unit makes.

**Example — the "shaky" unit:**

```
Base morale 6. HP 77/100 (wounds −2). Not isolated. One enemy (threat 6)
is in its own kill zone; your threat is 6 → −1. Open Order (+0).
  effective = 6 + 0 − 2 − 0 − 1 + 0 = 3 → holds.
Had the same unit been at HP 60 (wounds −4) with 2 enemies facing it:
  effective = 6 − 4 − 2 − 0 = 0 → ROUT.
```

The tooltip shows the whole breakdown (and the formula behind the Threat row),
so you can always see *why* a unit is about to break.

### Routing

A unit routs when its effective morale hits **0 or less** — and **only after
an attack** (a spell or a blade). Just standing in scary positions never routs
you by itself; it primes you to break when the next blow lands. Fearless units
never rout.

When a unit routs: it flips to **Routed** (white flag), and units **adjacent**
to it check morale too — a break can **cascade** through a line.

**A Routed unit:** moves any direction (loose), **cannot attack or cast**,
can't hold a formation, is easier to hit (drops its shield) and much easier to
overrun (2× melee attacks against it). It can **rally** by adopting a formed
formation when its morale recovers above 0.

### Retreat (automatic rout path)

When your unit routs, its **retreat card** appears (informational — the path is
chosen for you) and it flees **directly away from the threat**: away from the
attacker, else the nearest enemy, else the enemy mass. It prefers the hex
**directly opposite** the attacker, then the two rear flanks, then it **pushes
through** friendly ranks (org 0–1) — disrupting every **Open Order** unit it runs
through to **Scattered** — until it reaches an **empty hex outside enemy kill
zones**. Ordered ranks (**Close Order+**) and enemies block it; a unit with
nowhere to go **stands** (still Routed — and the attacker gets a free
"as-if-pursued" attack at it).

A rout moves to **one destination**, and every hex it enters must cost **2 MP or
less** using the normal movement cost (terrain, zones, structures, walls,
stairs/ladders). Anything over 2 MP is not a legal rout step. It may push through
at most **one** Open Order/Scattered friendly on the way; it cannot chain through
several. Walls that cost more than 2 MP block the rout; stairs/ladders work while
their actual step cost is <= 2 MP.

![S-22 Retreat card](screenshots/s-22-rout-modal.png)

> **Routed friendlies yield** (they are org 0), so a rout may push through other
> Routed units and through Scattered/Open Order ranks; only Close Order / Phalanx
> / Shield Wall stop it.

### Zone of control: disengaging, pursuit, and Withdraw

**Entering** an enemy's kill zone ends your move (leftover MP is lost). When a
scenario's **Zone-of-control pursuit** setting is ON, **leaving** a hostile kill
zone (by move *or* rout) is dangerous:

- you **drop to Scattered** (a formed unit can only disengage by breaking order);
- **one** hostile that can fight melee and had the hex in its kill zone
  **pursues**: it is chosen **attacker who caused the rout → most Max MP → most
  available MP → random**, and each candidate rolls `d10 ≤ Aggressiveness` in
  turn until one passes. A unit standing in a **hero's Commanding Presence** is
  held in line unless that hero's owner has ticked **Command: allow pursue**;
- a candidate that **fails** its roll doesn't move — the next in order gets the
  chance; the one that **passes** always carries out the chase;
- the pursuer steps one hex into the vacated hex and strikes you **at the point
  you left** (no reaction), once per turn.

A routed unit with **no legal retreat** is cornered: every enemy that can reach
it strikes it in place. With the setting **OFF**, none of this happens —
entering a kill zone still costs the move, but leaving is just a move.

**Withdraw (2 actions):** for a formed unit, the two hexes directly behind it are
shown **white** in the drag overlay. Dropping there is a **Withdraw** — a confirm
states the cost (2 actions; **free in free-move**, where it is just a normal move
with no prompt) before it applies. You step
straight back **keeping your facing**, and it **never scatters and never
provokes** — the ordered way out. You can't withdraw into an enemy kill zone, and
archer reaction fire still applies. (Loose units — Heroes, Scattered, Routed —
already move any direction and have no Withdraw.)

Routs, retreats, disruptions, pursuit moves and pursuit attacks all land as
**one undoable group** — Ctrl+Z unwinds the entire bloody episode.

---

## 8. Heroes

A **hero** is a named character (portrait token + HP bar, no troop dots). They
fight as part of the army but with special rules.

### Hero economy

- A hero starts its turn at **full MP + 5 actions**, and every extra action
  converts to **maxMP ÷ 5 MP** (fractions carry). Effectively heroes move more,
  act more, and never pay to rotate or change formation.
- Heroes make their weapon's attacks directly (no row math), don't roll AGR
  (they're individuals, they commit), and are **Fearless** (never rout).
- When a hero is reduced to 0 HP it **goes down** (grayscale) rather than
  dying — it can be recovered. If your D&D party's hero is aboard a ship or
  engaged in personal combat, the table transitions to your VTT.

### Attaching a hero to a unit

Drag a hero onto an adjacent friendly unit (or use the context menu → Attach)
and choose:

- **Leader mode (front)** — the hero stands at the unit's front vertex. A
  front hero:
  - **shares damage**: 30% of every incoming volley is directed at the hero;
  - **steadies the troops**: the host's attacks **ignore AGR**;
  - **fights in the volley**: a leading hero **automatically joins every attack**
    the host makes — melee, ranged, charge, pursuit, opportunity attack — as long as it has
    an action and a weapon that reaches. It adds its own weapon attacks to the
    same attack and **spends one of its own actions** (drawn melee at contact,
    its best reaching weapon at range). If it's out of actions it simply sits
    that attack out — no prompt. A **protected (rear)** hero never joins;
  - still makes the host's charge/retaliation share, etc.
- **Protected mode (rear)** — the hero hides behind the ranks and is out of
  reach of frontal/flank melee. It can still be caught: **ranged fire** directs
  **10%** of an incoming volley at it, and any attack (melee or ranged) that
  comes in from the host's **rear arc** directs **30%** at it (the same share a
  front hero takes). A protected hero does **not** join the host's attacks and
  exerts no threat, but it **can still fight** — it may attack (and
  reaction-fire) at any target in the **host's rear cone** (the two hexes
  behind the host in melee, the rear 120° sector at range).

![S-17 Attach modal](screenshots/s-17-attach-hero.png)

**Attaching** moves the hero into the host's hex, so it costs that hex's
**entry cost** (terrain/structure, exactly like a normal step) from the hero's
**ground** MP — a same-level move, not flight. When MP is short the game asks to
convert hero actions to cover it (ground rate), and over-budget attaches still
confirm. **Detaching** by dragging the hero away is a normal move that pays the
destination hex. **Swapping** front/back is a reposition within the same hex and
is **free** (ground or air).

A non-flying hero pulled off an **airborne** host normally falls (or is refused
if the ground below is occupied). The **DM** can instead drag it off freely
(**Free Move**): dropped on a **same-alliance** unit the hero **attaches** to it
(back, or rider on a hero-mount); on a **hostile** unit it detaches and stays
**floating** for the DM to resolve.

If either end of a link **dies** (the hero, its mount, or the host), the link
breaks automatically — the hero detaches and, if airborne, falls.

### Hero + host movement

Dragging a host with an attached hero moves both — the hero **drains its own
MP** for the same path, and its reach is capped by whichever pool is smaller.
The hero token rides the host's front/back vertex. You can drag the hero away
from the host to detach it, or use the context menu (on either token) to move
the hero to the front/back.

### Heroes in melee

Only **half** of an enemy unit's troops can reach a hero in melee (ranged fire
is uncapped). A hero's all-sides-are-front means enemies gain no rear-attack
bonus against it, but it also means a hero charging in is always "in front."
---

## 9. Effects (Buffs, Debuffs, Ground Zones)

Right-click a unit → **Effects…** to open the effect modal. Effects are
temporary, undoable, and synced to everyone.

### The catalog

| Effect | Kind | Default | What it does |
|---|---|---|---|
| **Bless** | AC | +2 · 3 | +2 AC |
| **Bane** | AC | −2 · 3 | −2 AC |
| **Haste** | Movement | +2 · 3 | +2 to your movement (hexes) |
| **Slow** | Movement | −2 · 3 | −2 movement |
| **Rally** | Morale | +3 · 3 | +3 morale |
| **Fear** | Morale | −3 · 3 | −3 morale |
| **Burning** | Damage | 4 · 3 | 4 damage **per troop** every tick |
| **Regen** | Heal | 4 · 3 | heal 4 **per troop** every tick |
| **Advantage** | Attack roll | · 3 | advantage on that unit's own attacks |
| **Disadvantage** | Attack roll | · 3 | disadvantage on that unit's own attacks |
| **Grant Advantage** | Attack roll | · 3 | anyone **attacking** the carrier gains advantage |
| **Grant Disadvantage** | Attack roll | · 3 | anyone **attacking** the carrier suffers disadvantage |

The Lobby's **Effect Workshop / Effect Library** authors effect templates (name,
scope, default duration, and one or more modifiers); the in-game **Effects**
modal applies them.

You pick the magnitude and duration. The GM (or any player assigned to a team)
can also use the **Effects** tab to paint a **ground zone** (an effect tied to a
hex) instead of a unit; the Map Editor's **Effects** tab authors permanent
hex effects for reusable maps.

The table above is the common preset list; the Effect Library is data-driven.
Other shipped modifier kinds include **attack / damage / save bonuses**,
**save advantage/disadvantage**, **block attacks** (melee/ranged, in/out/both —
a hard block with healing exempt), **ignore climb**, **feather fall**,
**HP borrow**, **range**, **max org level allowed**, and zone **entry** damage
or **MP cost**. The Effect Editor's labelled summary is the live reference.

> **Advantage / Disadvantage (attack rolls).** Advantage rolls 2 D20 and keeps the
> higher; disadvantage keeps the lower. **Any advantage cancels any
> disadvantage** — including the long-range band and indirect shots — back to a
> normal roll, no matter how many of each are in play. Sources are named (effect
> names, target grants, barrier face, long range, indirect shot). With **verbose
> messages** on, the dice line lists every source, including both sides of a
> cancelled pair: e.g. `[dis: long range + indirect shot]` or
> `[adv: High Ground | dis: Shaken + long range -> normal]`.

### How durations work (read this twice)

Effect duration counts **activations of the caster**, not the victim. An
effect ticks when play moves into the **caster's alliance's** turn — so
"3 turns" means "3 of the caster's own turns," which may span several enemy
turns. Damage-over-time lands at the start of the caster's activation; when the
countdown hits 0 the effect ends and stat effects **restore** their snapshot.
If the caster is destroyed, the effect ends immediately.

> **Ground zone tip:** stand in a Burning zone and you take the tick damage;
> stat zones (Bless/Bane/etc. painted on a hex) apply only while you stand
> there — you "pick up" the effect when your own activation starts inside it.

### Reading effects on the battlefield

- Active effects show as **colored chips** in the unit tooltip with turns
  remaining.
- Tokens get small **effect pips** under them.
- A unit can carry only **one effect per kind** — a second Bless won't stack.

![S-23 Effects modal](screenshots/s-23-effects.png)

Every apply/remove/expiry goes through the command log — Ctrl+Z undoes an
effect application.

---

## 10. Visibility and Fog of War

The GM can switch on **Fog of war** (Scenario Settings) plus a **sight
radius** (default 2 hexes). With fog on, each alliance sees only what its
units can see; the rest of the board is veiled.

![S-09 Fog player view](screenshots/s-09-fog-player.png)

### How sight works

- Every unit reveals hexes within `max(scenario sight, darkvision)` hexes —
  a unit with **darkvision 5** sees 5 hexes even in a sight-2 scenario.
- Sight is **shared across your alliance**: if any of your units can see a
  hex, your side sees it (each unit's own hex is always visible).
- **Hidden units reveal nothing** — a concealed ambusher doesn't light up your
  map even if it's technically on your team.
- The **edge of sight is soft**: the outermost ring is dimmed (60%), the next
  (40%), the next (20%) — a "torchlight" falloff, not a hard line. Where two
  of your units overlap sight, the clearest view wins.

### What fog changes

- You can **hover and target only what you can see**. Attacking into an
  unseen hex is blocked with an error (your own side can't shoot what it can't
  see — applies to the DM's units too).
- The area **outside the playable hex grid** is always veiled as unseen — unit
  sight never clears off-grid space.
- The GM sees the board **translucently** through the veil (they adjudicate,
  and the boundary follows the current/acting alliance). There is no separate
  fog-reveal brush.
- The configured **Sight radius** stays armed even while fog is off, so turning
  fog back on uses the saved value.

![S-10 Fog GM view](screenshots/s-10-fog-gm.png)

### Replays & fog

Replays show fog from the **acting alliance's** perspective at each step, so
you watch the battle the way each side saw it. Darkvision-based sight is
factored in throughout.

---

## 11. Undo, Redo and Replay

### Undo & Redo

- **Ctrl+Z** (or the **Undo** button) rewinds the last action — your own, or
  the GM's, or the most recent action by anyone on the shared timeline.
- **Ctrl+Y** (or **Redo**) replays it.
- The button shows a count when the undo covers a **chain** (e.g. a move that
  routed two units: one undo undoes the move *and* both routs).
- Undo is a **rewind to stored state** — it always restores MP/actions/HP to
  exactly what they were. Rules are enforced: you can only undo the most
  recent action, and a player can't undo through someone else's move (the GM
  can undo anything). If your undo is rejected ("another player has moved"),
  the log refreshes and shows you the new top.
- Undo works even for **soft-forbidden** actions that pushed points negative.

> Everyone on the map shares one command timeline. When the GM undoes a
> mistake, everyone sees it rewind. This is a *trust* feature — the **Undo
> debug** panel (bottom tab) lists every command with its actor and status so
> the table can audit.

### Replay

Anyone with the permission can **Replay Scenario** from the Lobby; the GM can
also flip the live session into replay mode mid-game ("Replay scenario" →
"Back to Play").

![S-24 Replay](screenshots/s-24-replay.png)

- The amber **REPLAY** frame + playback bar: play/pause, scrub the timeline,
  step one action at a time, and speed (0.5×–4×). A small amber **▲** marks
  where **Turn 1 begins**.
- Replay is read-only — controls are locked; pan/zoom/tooltips still work.
- **Co-watch**: everyone in the room can watch together; the "controller"
  drives and others follow (they keep their own speed). Late arrivals join
  the same place on the timeline.

---

## 12. Running the Game (GM)

Most of this chapter is **GM only** (or needs the appropriate role); where a
non-GM player can use a tool, the text says so. Players can skim it to know what
the GM can do.

### Before the battle

1. **Create the scenario** (see §1) and open it.
2. **Assign teams → alliances.** Open **Alliances** and drag each team pill
   into Friendly / Enemy / Neutral. Teams in the same box fight together;
   the turn order is friendly → enemy → neutral.

![S-25 Alliances tab](screenshots/s-25-alliances.png)

3. **Set up players.** In **Players**, keep the room open/closed, set each
   player's role (Player / Super Player / Assist GM) and team, or kick.
   A player with no team watches read-only.

![S-26 Players tab](screenshots/s-26-players.png)

4. **Choose the board.** Map tab: assign a reusable Map Library board or align
   a background image (offset/scale/grid radius) directly. Use the
   **Structure** tab to place walls, gates, towers, and other structures; use
   the **Effects** tab to paint ground-effect zones. Entry MP comes from those
   structures/effects, not a separate terrain pen. The Map Editor authors
   reusable maps through its **Image / Structures / Effects** tabs.

![S-07 Map tab](screenshots/s-07-map-tab.png)

5. **Drop units.** Open **Unit Selector**, hover for the blueprint, and drag
   templates onto the board. Dropped units default to the black team in Open
   Order (or Scattered). Right-click a token for GM actions: assign team,
   hide/unhide, **Rout Unit** (force a rout), delete.
6. During **free play** everyone arranges freely. When ready, press **End
   Turn (Free Play)** — Turn 1 begins and free movement turns off.

### Scenario Settings

![S-27 Scenario Settings](screenshots/s-27-settings.png)

The window is split into **This device** (opened by the GM or any assigned
player) and GM-only groups.

**This device (per browser):**
- **Show MP on every move hex** — label every reachable preview hex, not just
  the boundary.
- **Move preview** — **One action per drag** (default) or **All actions per
  drag**.

**Combat & reactions (GM):**
- **Reactive archery** — opportunity fire on/off.
- **Charge and Swoop** — Charge! for grounded charge-capable units (and heroes
  that Can Charge) and Swoop! for airborne flyers, on/off.
- **Zone-of-control pursuit** — leaving a hostile kill zone scatters/provokes a
  pursue; OFF disables scatter, pursue, and the opportunity attack while
  entering a kill zone still spends MP.

**Heroes (GM):**
- **Hero morale and combat boost** — Commanding Presence / Heroic Inspiration
  and the associated aura/attack capacity.

**Visibility (GM):**
- **Fog of war** + **Sight radius** (1–9). The sight radius stays armed even
  while fog is off.

**Assist & logs (GM):**
- **AI assist** — show the AI tab.
- **Allow players to use AI assist** — let an assigned player run it on their
  side's turn.
- **Verbose messages** — show the full detail behind every result in the log
  (dice rolls, modifiers, target numbers; great for teaching).
  Every message records its full detail regardless; this toggle only changes
  what is **displayed**, so turning it on mid-game reveals the rolls for the
  whole history.

**Minigames (GM):**
- Enable **Halloween Siege** and open its editor.

(Admin-only **Settings** in the Lobby edits game-wide values — balance knobs
such as the 5-attack cap, hero actions, and threat bands. Values are edited in
JSON format with labelled groups and hints; saving reloads the live cache.)

### AI assist (GM tool, optionally shared with players)

Enable **AI assist** in Scenario Settings to show the **AI** tab. **Allow players
to use AI assist** lets non-GM participants run it on their own side's turn; the
GM still owns the settings.

Drag teams into the **AI control box**. Eligible units get a checkmark; click a
checked token to exclude that unit (grey badge) and click again to include it.
Exclusions reset at each End Turn. The AI never controls heroes, attached
heroes, or the unit hosting an attached hero; those are played manually.

**Preview** runs the full plot off-thread and draws:
- blue unit routes and crossed swords on attack targets;
- per-type target marks: **M** melee, **A** archer/ranged, **F** flying and **C**
  mounted;
- a **T** marker and dashed line for a vacant structure top locked by a melee
  unit.

These overlays are **local to the client running the AI panel** - they are not
broadcast to other players and are not saved. **Reset** clears them; nothing
happens on the board until **Execute**.

**Execute** runs the plot through the real action path one command at a time
(retaliation, routs, reactions and prompts all apply). **Pause / Step / Resume /
Cancel remainder** are available; **Undo Execute** rewinds the last batch. Units
the AI cannot sensibly move keep their actions for you.

The Basic AI uses the same rules as manual play:
- distance/terrain/walls/structures are priced with the real movement rules;
- melee units form up, take vacant structure tops first where possible, and
  climb/cross using the structure/wall stats;
- a locked climb route spends the unit's whole activation where affordable;
- routed units flee with legal steps (each entered hex <= 2 MP; at most one
  friendly pass-through); AI routed units never voluntarily drop off a wall;
- ranged, flying and mounted units use their own approach/attack rules;
- hidden/dead/downed units and targets its side cannot see are ignored.

### Halloween Siege (GM minigame)

The **Halloween Siege** is an optional DM-authored wave mode. Open its window
from the GM tools, add waves, choose monster percentages (each wave must total
100%), set turns per wave, then **Save & arm**.

The wave list and the monster picker scroll independently, so a later wave can
be edited while the monster picker stays visible. **Add wave** is below the last
wave card. Each wave has **Up** / **Down** controls to reorder the spawn sequence
without deleting and re-adding it.

Use the **Saved sequence** bar to keep a named wave plan and reuse it later
(Load / Save / Delete). Saving a sequence does not arm the siege; loading fills
the editor, then **Save & arm** starts it.

- **Wave 1** starts on the next Enemy turn. During each of its turns, the wave
  spawns its configured monsters at the grid rim (inner rings if the rim is
  full), distributed across teams assigned to the Enemy alliance.
- After a wave, the siege pauses in **break**. The next wave does **not** start
  automatically: the DM arms it from the top-bar banner and may cancel before
  the next Enemy turn begins.
- The public top-bar badge shows the current wave and turn/break/start state.
- The final wave has no break; when its turns are spent the siege is complete.
- If no team is assigned to the Enemy alliance, End Turn is blocked until the
  DM assigns one.
- On the break/complete Enemy turn, if no living un-routed enemy remains, all
  players get a transient `Congratulations! You completed wave N.` toast.

Spawned monsters are normal units: run them with the AI assist or manually.
Waves are settings/spawns rather than one atomic command, so undo/replay of a
failed spawn may require re-arming; see the developer chapter for limitations.

### During play

- **Turn {n}** / **End Turn (group)** in the top bar; the GM can end any
  alliance's turn.
- **Free Move** toggle re-opens free placement any time; switching it on
  mid-session starts a 60-second countdown, then it turns off automatically. It
  also resets **off** when the scenario is reopened unless it is still Turn 0
  free play.
- **Stats** opens Scenario Statistics (GM in live play, anyone in replay):
  starting/lost/killed troops, levels and HP per team, grouped by alliance.
  Resize the window from its bottom-right corner.
  **Share** posts a plain-text summary to Messages (hidden units are revealed
  fully in that summary).
- Click the `Scenario Map - role · team` title to toggle **DM/player mode**
  (GM only); editorial GM buttons hide while playing as a player.
- **Double-click a unit** to edit its stats live (HP, morale, formation,
  weapons, image…). Edits are undoable commands and broadcast a **red**
  message to everyone.
- **Rout Unit** on the context menu force-routs a unit (undoable).
- **Replay scenario** flips the session into the replay timeline and back.
- When you exit, the map auto-screenshots to the scenario card.

### GM tools reference

| Tool | Where | Purpose |
|---|---|---|
| Background/map | Map tab | Assign reusable maps or align an image |
| Structures / doors | Structure tab | Place walls, gates, towers; edit HP/door/modifiers |
| Ground effects | Effects tab | Paint stat/DoT/block zones on hexes (GM or assigned player) |
| Effects… | unit context menu | Buff/debuff/DoT a unit or place a zone |
| Players | Players tab | Roles, teams, room open/close, kick |
| Alliances | Alliances tab | friendly/enemy/neutral assignment |
| Unit Selector | Unit Selector tab | Place units from templates |
| Scenario Stats | Stats in top bar | Starting/lost/killed troops + levels; share to Messages |
| DM stat editor | double-click a unit | Edit any unit stat (undoable) |
| Scenario Settings | ⚙ in top bar | This-device display, reactions, ZoC, heroes, fog, AI, verbose, minigames |
| Free Move / End Turn | top bar | Start Turn 1, reset the cycle, or 60s free placement |
| Replay | top bar / Lobby | Watch or co-watch the log |

---

## Appendix A. Glossary

| Term | Meaning |
|---|---|
| **AGR** | Aggressiveness, 1–10. Roll d10 ≤ AGR to commit a melee attack. |
| **AC** | Armor Class. D20 roll + bonuses must meet or beat it to hit. |
| **Action** | A unit's deed currency: 2 for units, 5 for heroes per turn (wildspace: 1 per step off-ship; a ship hero gets 5 at its own step 1 and loses one unused per step). |
| **Alliance** | Friendly / Enemy / Neutral; teams grouped into them; turn order. |
| **Alliance boundary** | The engine command `END_TURN`; the UI calls it End Step in wildspace and End Turn in atmosphere. |
| **Baseline/effective** | Base stat vs the live value after formation/effects. |
| **Card function** | An operation on a ship card (Fire, Load, Repair, Speed +/−, Trim MC, Ram). Fill/Empty crew is free. |
| **Card step** | One of a card's 5 function uses per turn. Wildspace: one per step and an unused step is lost (no card actions in the step-0 declaration). Atmosphere: all five in the turn. |
| **Charge** | A locked-straight run in your front wedge ending in a double-damage attack. |
| **Critical** | Natural 20: auto-hit, damage dice doubled. |
| **Darkvision** | Sight in hexes beyond the scenario radius (fog). |
| **Disadvantage** | Roll 2 D20, keep the lower (long-range fire). |
| **DoT** | Damage over time (Burning), dealt on the caster's activation. |
| **Facing** | The vertex a unit points at; defines front/flank/rear. |
| **Free play** | Turn 0: setup with no costs or turn gates. |
| **Hero** | A character token (portrait + HP). Full MP + 5 actions, fearless. |
| **Kill zone** | A unit's front two hexes — the only place it threatens. |
| **Loose** | No facing: Scattered, Routed, and heroes move any direction. |
| **MP** | Movement points (hexes). 1 MP per front-arc hex entered normally. |
| **Morale (MOR)** | Effective = base + modifiers; at ≤ 0 after an attack you rout. |
| **Org level** | 0 Routed/Scattered/Hero · 1 Open · 2 Close · 3 Phalanx/Shield Wall. |
| **Reach** | Weapon property; decides first-strike and retaliation order. |
| **Reaction** | Opportunity fire/reposition an archer takes when an enemy moves. |
| **Rout** | A broken unit (white flag): flees, can't fight, must retreat/rally. |
| **Step** | Wildspace only: 1/5 of a turn. Step 0 is the common speed-declaration phase (no movement/attacks); steps 1–5 are the alliance turns. Ships move 1/5 of turn speed. |
| **Threat** | A unit's scariness rating; presses enemy morale via kill zones. |
| **Turn** | One complete cycle of all alliances; per-turn resources reset. |
| **Unit** | A block of troops on the board (vs a Hero). |
| **Zone of control** | A formation's front hexes that block enemy passage. |

## Appendix B. Combat and Economy Reference

**To hit:** `D20 + attack bonus + formation bonus ≥ AC`; 1 = miss, 20 = crit.

**Attacks per volley (unit):** engaged troops, capped by
`row capacity × attack-capacity multiplier`, × weapon attacks.
Row capacity: Small/Medium **10**, Large **5**, Huge **2**, Gargantuan **1**.
Heroes: weapon attacks only.

**Damage:** dice + bonus; crit or charge doubles **dice only**; per-hit damage
capped at troop HP. HP ↓ by damage; troops = `ceil(HP ÷ troop HP)`.

**Retaliation:** engaged front rows of the surviving defender; flank = fewer,
rear = none; ranged provokes only when the formation shoots back.

**AGR check:** skip for heroes/ranged/rear/routed/no-retaliation/free-action/
front-hero-led attacks. Penalty = `max(0, round(their threat ÷ your threat) − 1)`.

**Economy:** units 0 MP / 2 actions per turn (1 action = 1 full pool).
Heroes: full MP / 5 actions (action = maxMP ÷ 5 MP). Attacks cap 5/turn (soft).
End Turn resets and clears charges.

**Soft prompts:** over-budget move/attack/formation, no-actions attack, 5-cap
attacks, at-cap retaliation, premature charge, charge-over. Confirm = execute
at true cost + red message.

## Appendix C. Formation Reference

Org levels: **0** Routed · Scattered · Hero — **1** Open Order — **2** Close
Order — **3** Phalanx · Shield Wall. Change cost = half your current pool
(min 1 MP), leftover rescaled; rise at most +1 level per change (**free move
waives the +1 cap — any known formation may be adopted**).

| Formation | Move | Row cap | Melee at | Ranged at | Charge | Blocks move | vs it: melee / ranged |
|---|---|---|---|---|---|---|---|
| **Scattered** | ×1.5 | ×1 | any arc | any arc | no | no | ×1.5 / ×0.5 |
| **Open Order** | ×1.0 | ×1 | front only | front 120° cone | yes | front | ×1 / ×0.5 |
| **Close Order** | ×1.0 | ×1 | front only | front 120° cone | yes | front | ×1 / ×1 |
| **Phalanx** | ×0.5 | ×2 | front only | none (no ranged weapons) | no | front | ×1 / ×1 |
| **Shield Wall** | ×0.5 | ×2 | front only | none (no ranged weapons) | no | front | ×1 / ×1 |
| **Routed** | ×1.5 | ×1 | — | none | no | no | ×2 / ×0.5 |
| **Hero** | ×1 | ×1 | any arc | any arc | no | no | ×1 / ×1 |

Position arcs (retaliation): a **front** attack = full engaged rows, **flank**
= fewer, **rear** = none — except Scattered (always flank) / Routed (always
rear) / Hero (always front). AC/attack/morale modifiers and exact row/attack
capacity multipliers are data-driven per formation — hover any unit in that
formation and read the tooltip for live numbers.

**AC and facing:** a **shield is 360°** — it protects every side (units turn to
face attackers). A **formation's AC bonus applies to the front and flanks only;
there is no formation AC from the rear** for any formation. So attacking a
ranked unit from behind is worth it even without flanking bonuses. A formation's
AC can also differ by **attack type** — e.g. **Shield Wall** is stronger against
**ranged** attacks than melee — and counts for bows, thrown weapons, and
single-target magic alike. **Shield Wall** also **requires a shield**, and its
rear is its weak point. The tooltip shows the split, e.g.
`AC melee: 19, [Range: 21]. [rear: 16]`.

## Appendix D. Token Legend and Controls

**Token anatomy** (unit): team-color background at 75% + team border · alliance
ring · grey team shape · troop dots (hollow = dead; triangles = mounted) ·
formation extras (pikes/shields/white Routed flag) · morale hearts (red =
base, gold = boosted, hollow = missing) · action badge `actions:MP` (white ≥2 /
gold 1 / red 0, then pool: white ≥half, gold under half, red empty) · race +
unit-type icons · name.
**Hero token:** portrait or custom image, HP bar + HP numbers, name; grayscale
when down; half-size when attached to a host.

**Team colors/shapes:** Blue circle · Yellow triangle · Violet star · Black
square · Orange diamond · Green cross.

**Controls:** left-drag move/attack · **Shift-drop** attack a structure ·
middle-drag or **WASD** pan · wheel zoom · right-click menu · **Q/E** rotate the
selected unit · double-click edit (per role) · **Shift/1** structure mode ·
**Space/2** ground mode · **3** air mode · **Esc** clear/end reaction ·
Ctrl+Z/Y undo/redo.

**Legend notes:** a red-ringed hex during a drag = enemy zone of control
(reachable, not passable); white = droppable now; grey = rotate first; amber
wedge = short charge; bow marker = reaction available.

![S-08 Token legend scene](screenshots/s-08-tokens.png)

*End of manual. Rulings not covered here fall to the GM — the code is the
final reference for edge cases (`docs/dev/`), and the tooltip is always live.*
