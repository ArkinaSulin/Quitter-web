# 08 — Combat Resolution

Combat is a pure computation in `src/packages/combat/lib/unitCombat.ts` + helpers
(`units/unitStats.ts`, `movement/formationRules.ts`, `combat/spellDamage.ts`, `combat/attackCap.ts`,
`combat/meleeFallback.ts`, `combat/archerReaction.ts`). The ScenarioMap orchestrates the
flow (`useCombatActions.ts` → `performAttack`) and turns outcomes into
command-log sub-steps.

## The combat gate (ScenarioMap `handleAttackRequest` → `performAttack`)

1. Attacker & target exist, both have HP > 0; `canControlUnit(attacker)`.
2. **Alliance gate (hard)** — `validateTargetAlliance`: offensive weapons may
   only target a **different** alliance; healing weapons only the **same**
   alliance. Friendly fire and heal-an-enemy are blocked (no soft confirm).
3. Weapon exists; out of `maxRange`:
   - **exactly one** weapon reaches → silent auto-switch (`WEAPON_SELECT`) to it;
   - **two or more** reach → `PendingWeaponSwitch` soft confirm offering only the
     **first** reaching weapon (a caster may hold many spells — a full picker
     would flood the screen); Cancel leaves the weapon and lets the player switch
     manually and redo;
   - **none** reach → hard block + red flash.
4. Magic (`magicDimension > 0`) → cast window (Routed can't cast). Healing
   (`isHealing`) → heal resolution (no combat).
5. Melee gates: the target must lie in an arc the attacker's formation may
   melee into (`canMeleeTarget`, formation `melee_target_arcs`) — front only for
   normal formations, all around for Scattered/Hero (see **Attack arcs** below);
   ranged gates `canRangedTarget`.
6. Charges, no-actions, at-cap → the soft-enforcement pause modals
   (`pendingChargeAttack`, `pendingAttack`, `pendingAttackCap`).
7. `performAttack(...)` → `resolveCombatSequence(...)` → apply deltas, morale
   checks, chained ROUT, messages.

`performAttack` auto-draws a melee weapon for adjacency (WEAPON_SELECT
sub-step) or falls back to **Fists** when the active weapon is ranged and no
melee weapon exists (`combat/meleeFallback.ts`). Switching to a two-handed weapon
drops the shield (−2 AC, recomputed).

## Attack arcs (universal rule)

The same arc rule governs **every** melee target — a unit, a unit on a
structure, an edge wall, or a hex gate/tower:

- **Normal formations** may melee only into their **front ZoC** (the two front
  hexes). The gate is `canMeleeTarget(form, arc)` where `arc` is the target's
  position relative to the attacker's facing (`determineCombatPosition`).
- **Scattered and Hero** reach **all around** (their `melee_target_arcs` are
  all three arcs). `Routed` has no melee arcs at all (and its own explicit
  no-attack gate).
- **Reach** (`isMeleeReachable`): the target must be in the **same hex within
  10 ft** (up OR down), or in an **adjacent hex at the SAME elevation**. A 10-ft
  vertical gap in an *adjacent* hex is **out of reach** — you must climb to the
  same elevation, or hover directly above/below (same hex). Net: formed units
  reach front-2 **+ own column ±10 ft**; Scattered/Hero reach all-around
  (6 adjacent same-elevation + own column ±10 ft).
- **Same hex ±≤10 ft vertical** (a swooping flyer hovering over its target) is
  attackable by **any** formation — the zero horizontal delta resolves to
  `front`. It *is* a kill zone/ZoC when the upper unit is an actually-airborne
  formed flyer (≤10 ft down); see `07` "Zone of control (universal rule)".
- Ranged attacks use the formation's `ranged_target_arcs` (`arcOfTarget`):
  **Open Order and Close Order** shoot only into their **120deg front cone**;
  **Phalanx and Shield Wall cannot use ranged weapons at all** - no space to
  wield them, not even thrown daggers or javelins (`formationAllowsRangedWeapons`;
  `ranged_target_arcs = '{}'`); **Scattered** and **Hero** shoot in any arc;
  **Routed** cannot shoot. A protected (back-attached) hero attacking or reacting
  on its own uses its host's rear cone.

The **kill zone** (used by morale threat, the AGR penalty and the adjacent
point-blank melee decision) is the *same* shape as the ZoC — front-2 at the
**same elevation**, plus the airborne-flyer vertical — **except loose units**:
**heroes and Scattered units** threaten all **6 adjacent hexes at the same
elevation + the same hex ±10 ft** (360°), at **half** their rating, and **threat
only** — neither imposes a ZoC. See `07` and `09`.

Structure attacks follow the rule too (`combat/wallCombat.wallAttackKind`,
`combat/structureCombat.hexStructureAttackKind`): a unit on either side of a wall must
face it (toward the opposite hex); a hex structure must lie in the attacker's
permitted arc. Ranged structure attacks are gated by `canRangedTarget`.

Unit melee previously added a redundant hard `isInFrontArc` check on top of the
formation matrix; that check wrongly blocked Scattered units from attacking
all-around and has been removed — the formation matrix is the single gate.

## AGR (will to attack)

- Roll d10; pass if `roll ≤ aggressiveness − threatPenalty`.
- **Threat penalty** (dynamic, not the old level-only table):
  `max(0, round(defenderThreat / attackerThreat) − 1)` using
  `computeThreatRating` on both (see `09`).
- AGR is **skipped** when the attacker is a hero, the attack is ranged, the
  defender is Routed, it's a **rear attack**, the weapon has
  `noRetaliation`/`freeAction`, or the attacker has a **front-attached hero**
  (the hero steadies the troops).
- AGR is also **skipped for a reaction strike** (`opportunityAttack`, used by the
  ZoC pursue and the cornered volley): those already passed their single plain
  `d10 ≤ AGR` at selection (see **Pursue** below), so they never re-roll here.
- Failure = the attack does not happen but the action is still spent (the
  ATTACK sub-step with −1 action is recorded regardless).

## Combat position & effective arcs

Raw position from attacker hex vs defender facing (`determineCombatPosition`):
front (kill zone) / flank / rear. That raw arc is then interpreted through the
**defender's formation** (`resolveRetaliationPosition`, using the data-driven
`retaliate_arcs` from `unit_formations`): front = 'full', flank = 'rows',
rear = 'none'. Special formation overrides in code: **Hero** → all sides
front; **Scattered** → all sides flank; **Routed** → all sides rear.

## Who strikes first & simultaneity

- Attacker always first when: weapon `noRetaliation`, ranged attack, rear
  attack, or the defender is Routed.
- Otherwise compare **reach**: if exactly one side has a reach weapon, that
  side strikes first; equal reach → attacker first.
- **Equal reach = simultaneous**: both exchanges happen even if the first
  strike kills/routs the other side (morale after both). **Mismatched reach =
  ordered**: the non-reach side loses its counter if the first strike killed
  or routed it (`suppressRetaliation(outcome, killed, routed, simultaneous)`).

## Attack counts (how many die rolls)

- **Attacker (unit)**: `min(currentTroopCount, round(rowCapacity ×
  attack_capacity_multiplier)) × weapon.numberOfAttacks`. The multiplier is the
  formation's `attack_capacity_multiplier` alone (a hero aura no longer changes
  capacity — see the **hero aura** below). Rounded to a whole troop cap so
  decimal settings stay safe.
- **Retaliator (unit, defending)**: `rows × weapon.numberOfAttacks` where rows
  = `ceil(currentTroopCount / visualDotsPerRow)` — retaliation comes from the
  engaged front rows.
- Row capacity base by size (`row_capacity_by_size` band / `unit_size_categories`):
  Small/Medium 10, Large 5, Huge 2, Gargantuan 1. Tight formations multiply
  (visual `row_capacity_multiplier`, attack `attack_capacity_multiplier`:
  Phalanx ×3, Close Order/Shield Wall ×2 — verify live rows).
- **Heroes** attack directly: `weapon.numberOfAttacks` rolls (no row math).
- **War machines** (`weapon.warMachine`, crew-served): only a **deployed**
  war-machine unit can use them (see **War machine unit lifecycle** below). They
  fire like a hero — `weapon.numberOfAttacks` attacks per **unit**, no row/troop
  scaling (`computeAttackCount(..., perUnit)`; passed for both attacker and
  retaliator). A deployed war machine uses ONLY its war-machine weapon (never a
  sidearm or Fists) and fires only through its token Fire flow. `minRange`
  (hexes, default 0) is a hard floor: a target closer than it is out of reach
  (`canWeaponAttack` / `weaponIndicesReaching`), so a siege engine can't fire
  point-blank. A `minCrew` field is stored for later (ships); no rule consumes it
  yet.
- **`weaponIndicesReaching` is horizontal-only.** It checks `minRange`/`maxRange`
  at one hex distance and skips healing weapons; callers add a unit's climbed
  height to the distance before calling it. Unit-vs-ship eligibility
  (`shipAttackWeaponIndices`) reuses it with the distance clamped to at least 1,
  so a hero sharing the ship's hex treats the hull as adjacent (melee/personal
  weapons are offered) while `minRange` still excludes a siege engine firing
  point-blank. Vertical/wall-same-column reach lives in `isMeleeReachable`.
- **Unit weapon class tags `(p)/(m)/(w)`.** Every unit-facing display of an
  authored weapon name gets a runtime prefix: `(p) ` Personal, `(m) ` Magic,
  `(w) ` War Machine (`unitWeaponType` / `weaponTypePrefix`, prepended by
  `formatWeaponDisplay`). The prefix is display-only - it is derived on render
  and is never written into `weapon.name` or `weaponString`. Classification uses
  the explicit `attackClass` first, then legacy flags (war-machine flag, AoE
  dimension, healing) and falls back to Personal. `classifyUnitShipAttack` and
  the Weapon Editor's class selector share the same helper, so display, editing
  and ship damage agree. Ship weapons are always war machines and carry no tag.
  Surfaces: unit/weapon editors, the add-weapon library, weapon pickers, unit
  and template tooltips, the context menu, and the deployed war-machine card.
- **War-machine crew targets vs ships** (Weapon Editor **Max crew targets**,
  authored): a penetrating unit war-machine hit against a ship rolls `1..N`
  living occupants on the struck card, capped by the crew and heroes there; each
  takes the full shot damage. `N` is authored per engine (seeded Ballista 1,
  Mangonel/Catapult 3, Trebuchet 5, other war machine 1; free-form numeric
  afterwards) and is the **same field** as ship weapons
  (`unit_weapons.max_targets` / `ship_weapons.max_targets`), so land and ship
  engines follow one rule. Magic does **not** use this field: its crew ceiling is
  derived from shape + area (line always 1; circle <= 5 ft, cube/cone <= 10 ft = 1;
  circle <= 10 ft, cube/cone <= 20 ft = 3; larger = 5) so new spells work without
  authoring. Huge+ units keep their fixed one crew target. Example: a Mangonel
  rolls `1d3` and may wound 1-3 crew on the struck card; a 20 ft-radius Fireball
  derives 5.
- **War-machine AC (vs units)**: a siege bolt/rock ignores armour, shield and the
  shield-wall formation, so a war machine rolls to-hit against `acVsWarMachine` =
  `unit.baseAc` (the **unarmoured** base AC, carried from the template — migration
  **128**) `+ max(wallCover, coverAcBonus)` (edge-wall / hex-structure cover, never
  stacking) `+ directAcBonus` (direct `ac` effects). No shield penalty, no
  formation AC, no hero aura, no flat floor (natural armour can exceed 10). Applied
  in `resolveCombatSequence` (defender AC when `attackerWeapon.warMachine`; attacker
  AC when `defenderWeapon.warMachine`), the bombardment hit-roll, the AI estimate and
  the verbose display. Structures keep their own `ac` (a war machine must beat it).
  The verbose **bombardment report is combat-style** —
  `4 attacks {D20+5 vs AC 15 (ignores armour & shield): 7,12,18,20} → 3 hit · M blast
  markers, T troops caught, D damage` (`formatWarMachineToHit`) — and the shell
  damage uses the weapon's own save unless it is authored **`No save`** (then the
  save clause is omitted). The on-map Unit Editor modal exposes the unarmoured base
  as **Natural AC** (`baseAc`, "AC vs war machine") beside **Baseline AC**
  (`baselineAc`); `baseAc → base_ac` is a command-log field (migration **129**).
- **War-machine firing cost (deployed Fire flow)**: firing spends only the
  deployed 5-step load/fire state (`planWarMachineFire`: load if needed, 1 step
  to fire, auto-load leftovers) — no action spend and no 5-attack cap spend.
  Unit-form war-machine weapons cannot fire at all. **A hero cannot deploy or
  fire a war machine.** A deployed war machine may target hostile units (bombard
  a troop unit / direct attack vs a hero or lone survivor), ships, and structures
  within its 60deg fire arc/range/minRange; the shot spends the state on hit or
  miss. Invalid clicks/Esc spend nothing beyond a load already performed by the
  Fire button. The old whole-turn 2-action/5-attack firing cost and the
  "hero cannot crew alone, fire anyway" soft-confirm are gone.
### War machine unit lifecycle (deployed state)

A war-machine unit starts in **unit form** (undeployed). **Deployment is a
readiness check, not setting up the machine**: the war machine itself never moves
and setting up / packing up a war machine takes days, not a 30-second turn. The
2-action **Deploy war machine** command only checks the crew/machine is ready to
operate. Deployed is a special **Scattered** state layered on the unit
(`deployedWarMachine` boolean, forced formation `Scattered`, organization level
0) - **not** a `unit_formations` row, to avoid migration and formation-matrix
exceptions.

- **Unit form (undeployed):**
  - May use any **non-war-machine** weapon normally (drag attack, ship, structure,
    archery reaction); the war-machine weapon is blocked everywhere (attack,
    ship, structure, reaction).
  - Normal movement/formation/rotation rules apply: 60deg turn costs 1 MP; 180deg
    about-turn is allowed with the normal about-turn cost and organization
    penalty.
  - The only special rules in unit form are: **cannot fire the war-machine
    weapon** and **can deploy**.
- **Deploy:**
  - Costs 2 actions, from any formation; blocked while deployed, with fewer than
    2 actions, for heroes, or while currently inside a hostile ZoC (including an
    airborne flyer's vertical ZoC).
  - Sets `deployedWarMachine = true` and forces formation `Scattered`
    (organization level 0). Example: an Open Order ballista crew deploys for 2
    actions and is now Scattered/deployed.
- **Deployed form:**
  - **Cannot move, charge, climb, or withdraw**; the drag move preview is empty
    and the token cannot be dragged. **No 60deg MP rotation**: a 60deg turn costs
    **2 actions**; 180deg is disallowed/hidden.
  - **Formation menu offers only Open Order and Scattered.** Choosing either ends
    deployment (clears `deployedWarMachine`) and uses the existing
    formation-change cost; all other formations are hidden/disabled. Load state
    is preserved.
  - **Exerts no ZoC/kill zone** (`imposesKillZone` returns false); since it is
    Scattered it keeps normal Scattered defensive modifiers and the half-strength
    loose threat contribution for morale.
  - **Only weapon: the war-machine weapon**, and only through the token **Fire**
    button / 5-step fire mode. Normal drag attacks with any weapon are blocked.
    Fire targets hostile units, ships, and structures (hex structures and
    destructible wall edges) inside the 60deg arc/range/minRange; firing spends
    only war-machine steps (`planWarMachineFire`), never actions.
  - **No archery reactions at all**, even if the unit also carries another
    ranged weapon.
- **Forced loss of deployment:**
  - **Hostile ZoC for any reason** (horizontal ZoC or an airborne flyer's
    vertical ZoC): the unit automatically scatters - `deployedWarMachine` is
    cleared and formation stays `Scattered`, while the load state
    (`warMachineState`) is **kept**. The unit's team owner (or the DM when no
    player owns that team) issues one undoable command after any state change
    that puts a deployed war machine in hostile ZoC.
  - **Rout** (`routeUnit`): clears `deployedWarMachine`, resets
    `warMachineState`/load steps to 0 for free, enters `Routed`, then routs away
    as usual.
- **Heroes:** a hero can attach to a war-machine unit in any formation / deployed
  or undeployed state and act independently. A leading or inspired hero's aura
  bonus still applies to the war machine in both forms. In deployed mode the
  hero cannot join the war-machine attack (no auto-join volley) and cannot
  influence operation beyond its aura. Heroes cannot deploy or fire war machines.

- **beAttacked modifiers** (formation of the *target* side) multiply the
  attacker's count: melee vs Scattered x1.5, Routed x2.0; ranged vs Open
  Order/Scattered/Routed x0.5. Notes are attached for the message.
- **Melee-vs-hero cap**: only `unit_melee_hero_cap` (0.5) of a unit's troops
  can reach a lone (or front-attached) hero in melee — ranged is uncapped.

## Ranged line of sight (structure height)

A ranged shot's line is the straight hex-centre line. **Any other unit** on it
(friendly or hostile, not hidden/dead) turns the shot into an **indirect shot**
resolved at **disadvantage**. Intervening **structures** block by **height**: take
the side-view line from the shooter's elevation to the target's elevation; a
structure blocks when that line is **below its top** at the structure's position
(equal to the top **clears**). Only structures **strictly between** the shooter
and target count — a structure on either unit's own hex, or on an edge immediately
in front of either, is handled by cover and never blocks LoS. A **hex** structure's
top is its authored `elevation`; an **edge** wall's top is **derived**
(`max(10 ft, the two adjacent hex surfaces)` — see `18`). A **flying** attacker
is no special case: it clears low structures by elevation and is blocked by taller
ones. `src/packages/combat/lib/lineOfSight.ts` (`hasLineOfSight` /
`structuresBlockingLine`); read by the attack, the archer reaction and the AI.

## To-hit, damage, crits

Per attack: roll D20. Hit when `roll + attackBonus + formation.attack_modifier
≥ effective AC` (natural 1 auto-miss, natural 20 auto-hit **crit**). On a
hit, roll the damage dice; damage per hit is capped at `troopHp` (one troop).
**Crit doubles the dice only (never the flat bonus)**; a charging attack also
doubles dice (both = ×4). Damage pools into the unit HP; troop count =
`ceil(hp / troopHp)`.

**Universal damage rule (`src/packages/primitives/lib/damage.ts`).** Every damage path — weapon
attacks, area magic, edge walls, hex structures, temporary effects, entry traps,
fall damage — routes through one parser (`rollDamageDetailed` + `clampDamage` /
`rollAppliedDamage`): a **landed** amount is **never below 1** and never above its
cap (one troop's HP for melee/ranged/effects; the wall/structure DT is separate).
A full saving-throw **negate** is the only 0 — a successful **half-save still lands
at least 1**. The clamp is applied where damage is *dealt*, so `rollDamageDetailed`
stays raw (a no-die string rolls 0).

**Effective AC** (`units/unitStats.effectiveAc`) = `baselineAc + formation AC term
− shieldPenalty`, but the **formation term applies front/flank only — a
formation gives no AC from the REAR** (uniform for every formation; direction via
`primitives/attackDirection` — bearing-based so it works for melee and ranged). The formation
term is **split by attack type**: `melee_ac_modifier` (melee) vs
`range_ac_modifier` (ranged — bows/thrown and **single-target magic weapons**,
which roll attack rows like any weapon). Shield Wall is 3/5; every other
formation defaults ranged to 0 until tuned (values live in the `unit_formations` table,
migration 085). Shields are **360°** (baked into `baselineAc`) and are NOT dropped
from the rear. Heroes face all sides, so a hero never takes the rear penalty.
`getShieldPenalty` drops the shield (−2) for a two-handed active weapon or while
routing.

**Edge walls** add a separate AC term: `resolveCombatSequence` takes an optional
`walls` set and adds the **crossed edge's face** AC (`meleeAc`/`rangedAc`, melee
vs ranged) to the defender — melee uses the shared edge, ranged uses the edge the
shot enters through (cube-lerp `primitives/hexLine`). See `13`.

**Shield Wall** additionally **requires a shield** to form (two-handed weapons
still block it). Its rear is where the wall is weakest — the formation AC goes to
0 there while the shield remains.

## Hero aura (flat attack / AC / damage / save)

A hero's **aura** is authored as `aura` effect modifiers on its unit template
(`unit_templates.effects`, expanded into permanent `UnitEffect`s at spawn — the
allies store nothing). Channels: `attack` (to-hit), `ac`, `damage` (flat per
landed hit, **never doubled**), and `save_bonus` (all saving throws). Each
modifier carries a `radius` in hexes (`0` = the hero's own hex, `1` = the 7
surrounding hexes; same elevation except the source's own hex ±10 ft) and an
optional melee/ranged `mode`.

`units/unitStats.heroAuraBonus(unit, units, alliances, isRanged)` returns
`{attack, ac, damage, save}`: for each same-alliance hero whose aura reaches the
unit while that hero is **Leading (front-attached) or Inspired**, take the best
value **per channel** (no cross-hero stacking). Heroes are self-motivated and
receive no aura. A non-hero unit's own non-aura `attack`/`damage`/`save_bonus`
effects sum on top (`effectAttackBonus`/`effectDamageBonus`/`effectSaveBonus`);
self `ac` effects stay in `effectiveAc` via `directAcBonus`, while the aura AC is
an extra `auraAc` term. Gated by the `hero_morale_boost_enabled` scenario toggle
(shared with the morale aura, `09`).

Consumers: `resolveCombatSequence` takes per-side `attackerBonus`/`defenderBonus`
(`{attack, damage, ac}`) so each side's aura lifts its own strikes and AC; the flat
damage flows `executeAttacks` → `rollAppliedDamage(flatBonus)`. Saves add the aura
in `troopSaveTotal` (effect DoT/entry) and `useCastActions` (spells).

**Ranged distance (one rule, vertical included)**: `effectiveDistance = max(1,
horizontalDistance + upHex − downHex)` where each 10 ft of elevation difference
counts as 1 hex (target higher adds +1 per 10 ft; target lower subtracts 1 per
10 ft; floor 1). The SAME value is used for the reach cap (`> maxRange` = out of
range) and the range bands: `effectiveDistance <= range` full effect;
`range < effectiveDistance <= maxRange` = **disadvantage** (roll two D20, take
the lower; a crit needs the taken roll to be 20). Shooting up can push a shot out
of reach or into disadvantage; shooting down can shorten the distance, remove
disadvantage, and extend maximum reach. **Range bonuses** from effects/tower/zone
auras apply to both `range` and `maxRange` for ranged weapons (`maxRange > 1`) -
this propagates to bows/thrown weapons, single-target and area magic, and war
machines. Reactions use `effectiveDistance` against the weapon's normal `range`
only (no maxRange/long-range band). A front-attached hero's own volley uses the
same `effectiveDistance` with its own weapon bands. The band is a disadvantage
source in the unified roll mode below.

**Roll mode** (`combatRollMode`): a d20 attack roll can be `normal`, `advantage`
(two D20, take the higher) or `disadvantage` (take the lower). Sources are the
acting unit's own `advantage`/`disadvantage` effects, the target's
`grant_advantage`/`grant_disadvantage` effects (see `10`), barrier/wall-face
roll flags, the long-range band and indirect shot. **Any advantage cancels any
disadvantage regardless of count** -> normal. The mode is recomputed per attacker
(retaliation uses the retaliator's own flags + the first striker's grants; a
front-attached hero's volley uses the hero's own flags). Every source is tracked
by **name** (`advantageSources`/`disadvantageSources`); messages state the cause,
and verbose attack lines print a named tag listing **all** sources - including
both sides of a cancelled pair - e.g.
`[dis: long range + indirect shot] {D20+5 vs 14: (18,7)}` or
`[adv: High Ground | dis: Shaken + long range -> normal] {D20+5 vs 14: 12}`.
War-machine bombardment verbose lines carry the same tag.

## Attached heroes take damage

When the defender has a **front-attached hero** (open position), the volley is
split: `round(total × hero_attack_split)` (0.3 = 30%) attacks resolve against
the hero's AC/troop HP, the rest against the unit (`executeSplitAttacks`). A
**back-attached (Protected)** hero is mostly shielded: the exposure is chosen by
`attachedDefenderHeroShare(position, isRanged, isRear)` — **frontal/flank melee
cannot reach it** (0), incoming **ranged** fire uses `protected_hero_range_split`
(0.1), and any strike (melee or ranged) from the host's **effective rear arc**
uses the same `hero_attack_split` as a front hero (rear takes precedence over
ranged). The same split applies to retaliation and to defender-first-strike
paths against an attached attacker hero, and to the attacking front-hero's own
volley. Outcomes expose `*HeroDamage` + `*HeroAttacks` for the messages.

Each side's message block reads **action → volley → the hero that took it**:
`{striker} strikes first`, then the hero joiner and host volleys, then the
receiving hero's `took …` line; the retaliation mirrors it (`{retaliator}
retaliates` → its hero joiner + host volleys → the hero that took the counter).

The `unit_melee_hero_cap` (0.3) troop cap — "only 30% of troops can reach a
hero" — applies **only to a LONE hero** (attacker or defender is the hero
itself). For a **unit with an attached hero**, the 30% split already routes a
share at the hero, so the unit's volley is **not** additionally capped (it keeps
its full count and splits ~30% → hero, ~70% → unit).

## Attached hero joins the attack (auto)

A hero attached **in front AUTO-joins every attack its host makes** — melee,
ranged, charge, pursuit and parting — when it has an action and a weapon that
reaches. It spends one of its **own** actions and rolls its own weapon volley
into the attacker's blow (the first strike, or the attacker's retaliation when
the defender holds Reach). At melee range it auto-draws its first melee weapon
(or Fists); at range it uses its first weapon whose `maxRange` reaches the
target (otherwise it can't join). The hero rolls at **its own** range bands
(its own disadvantage), and its volley is **doubled while charging**.

A **back-attached (protected)** hero never joins, but it **can attack on its
own** — and reaction-fire — into its host's **rear cone** (`protectedHero.inHostRearCone`:
the host's two rear-adjacent hexes in melee, its 120° rear bearing sector at
range). The active-attack gate uses the **host's** origin/facing for a protected
hero instead of the hero's stale own facing, so its fire is confined to that
cone. A front hero **with no action left sits out** (no prompt, no negative). A
**defending** hero stays a damage pool and a hero's volley never joins a
*reaction shot*. (A hero **can** itself be the reacting archer — lone, front- or
back-attached — see **Reactions** below.)

**Damage attribution.** The joining hero's share of the blow is written as its
own `DAMAGE` sub-step (`combat/lib/damageStages.ts` stages the host then the
hero), each with its own `{ killerUnitId, victimLevel }` payload. Scenario
Statistics therefore credits the **hero's row** with the troops/levels/HP it
killed and the host's row with the rest; the staged sub-steps chain
(`A->B`, `B->C`) and sum to exactly the same total and final troop count as one
combined hit. Damage dealt **to** an attached hero also carries the attacker's
killer payload (it used to carry none, so the attacker got no kill credit for
it). A hero attacking on its own (rider / back-attached) is a normal attacker
and was already credited correctly.

## Retaliation

After the first strike (unless ordered-suppressed): the defender retaliates if
its effective position ≥ rear and the weapon/formation rules allow
(`retaliate_vs_ranged` controls ranged; `noRetaliation` weapons and rear
attacks never provoke). No AGR roll for retaliation (reflexive). Count per the
retaliation table above. Message precedence: an already-routed target reports
**"routed - no retaliation"**; only a non-routed rear target reports
**"caught from behind - no retaliation"**.

## Deck targets (heroes aboard a ship)

Combat position comes from `unitCombatPosition(unit, ships)`: a unit with
`attachedToShipId` uses the ship's live hex/elevation, not its stale own `hex`.
An attack whose **target** is aboard a ship is an exposed deck target:

- **Ranged only**: a melee-only weapon is refused; the normal melee auto-draw is
  skipped (`performAttack` `forceRanged`).
- **Deck half cover**: +2 AC, maxed with wall cover and never stacked. Normal
  attacks use `effectiveAc`; war-machine attacks use `acVsWarMachine` (unarmoured
  base AC, no shield/formation/aura). `resolveCombatSequence` takes the extra
  `defenderCover` parameter.
- **No ranged retaliation**: the Hero formation's `retaliate_vs_ranged` is false.
- A downed deck hero stays aboard; `routeUnit` skips the ground fall and the rout
  retreat prompt for `attachedToShipId` units.

Ship weapons targeting a deck hero use the same war-machine AC +2 and apply
damage directly to the hero (no ship DT/components), handled by
`resolveShipShot` in `ScenarioMap`.

A hero's or unit's **damage area spell** aimed at a deck hero uses the same deck
window as an area ship weapon: every exposed deck hero is placed on the one
window line, each covered hero makes its own save against the shared roll, and
the caster spends one action. The caster's weapon and upcast Damage are chosen in
the single ship-deck target window; the old second weapon picker is gone.
*Example:* a 10-ft radius spell on a deck with four exposed heroes covers two;
only those two save and take damage. *Justification:* the area physically covers
the deck, so the effect must reach every hero it covers, and the chosen weapon
must be the one that resolves.

**Overlapping area shapes stack.** One placed marker is one attack or hit, so a
target covered by two markers of the same cast is hit by both: a troop unit takes
each marker's `resolveSpellDamage` result added into the applied damage, and a
deck hero saves against and takes each marker's shared roll in marker order.
Only a multi-attack spell (`numberOfAttacks > 1`) or a war-machine bombardment
can place more than one marker; a one-attack spell has a single shape and cannot
overlap itself. *Example:* a `2x` area spell places two blasts; a unit or deck
hero under both takes both rolls. *Justification:* each shape represents a
separate attack, so ignoring the second would silently reduce multi-attack spells;
the Magic Cast window states "A target under two shapes is hit by both".

## Attack cap (units AND heroes)

`units.attacks_used` counts every ATTACK command (+1 incl. free-action, charge,
AGR-failed and reaction shots) and each actual retaliation. Cap
`unit_attack_cap` = 5, **soft**: attacker at cap → pause + "attack past the
5-cap?" confirm; confirming records 6/5 + red message. Retaliator at cap →
pause; allowing records over cap, **declining suppresses the counter**
(`suppressRetaliation(..., atCap)`). The count resets on the unit's own turn
start. Heroes also respect the cap in practice via their 5-action budget.

## Charge! / Swoop! (one shared command)

The context menu offers a single charge entry, computed by `chargeStanceFor`
(`src/packages/combat/lib/chargeStance.ts`) from the unit's **actual** state (airborne =
`elevation > surfaceAt(hex)`, not merely `elevation > 0`):

- **Grounded**, charge-capable → **Charge!**: a **non-hero** needs `canCharge` +
  `canFormationCharge(form)`; a **hero** needs `canCharge` only (no formation arc —
  its single wedge is aimed at the target, below).
- **Airborne** fly-capable → **Swoop!** (offered to units *and* heroes) — no
  fly-point threshold; the following drop validates the full-charge distance and
  cost;
- a hanging climber is airborne but can't fly → nothing.

**Both** require **at least 1 action** and, on entry, **consume 1 action,
converting it into a full movement pool added to the current MP** (ground or fly
for a swoop; a hero converts at the normal hero per-action rate). A charge may
therefore be declared on the first or a later action;
the charge move then spends that pool normally, and the free attack needs no
extra action. The target-specific move/drop enforces the
`charge_full_distance` (2 hexes) and affordability. They mark `isCharging` +
`chargeDistance = 0` and lock rotate/formation; the following move/drop decides
ground-charge vs swoop, so they share the engine handler. The AI plots at most
one charge per activation; remaining actions/MP after the charge are used for
evasion.
The entry is gated by the scenario `mounted_charge_enabled` setting (shown as
**"Charge and Swoop"**).
- Moves only through the charge corridor (`07`): a formed unit's front wedge, or —
  for a **loose** (facing-less) unit — a **single front wedge aimed at the target
  hex** (`facingToward(origin, target)` gives the vertex facing whose front sector
  contains the target), so a hero charges/swoops in the direction you aim. A charge
  is stopped by enemy kill zones (may end in one, never pass through). Distance
  accumulates.
- Attack at distance ≥ `charge_full_distance` (2) → **free double-damage
  attack**, then drop one organization level (`CHARGE_END`). Attack < 2 →
  premature confirm (normal attack, still drops org).
- A charge attack that fails its AGR check still **ends the charge**: clear
  `isCharging`, reset `chargeDistance`, and drop one organization level.
- After a full-charge attack that didn't break/kill the charger, **charge-over**
  may be offered (`combat/chargeOver.ts`): target charge-through-able from the
  approach arc, in front arc (skipped for a **loose** charger — all-around),
  landing hex empty, 2 MP affordable → ride over and land behind (a chained MOVE).
- Still charging at your own End Turn → forfeit (clear charge + org drop).

### Swoop targeting mode (UI lock)

Declaring **Swoop!** arms a persistent targeting mode for that flyer
(`ScenarioMap.swoopUnitId`, derived `swoopActive` while the unit is airborne and
charging). It is the ONLY way to resolve a swoop - no free charge-corridor move
while a swoop is declared:

- The charge fan stays the only preview; the hovered target is never tinted.
- A drop on an empty hex, a ship, an ally, an airborne unit, or a target
  outside the charge route / short of `charge_full_distance` posts the shared
  refusal from `combat/swoop.swoopDropVerdict` (same wording in every path) in
  Messages and **does not end the mode**. The player can keep trying.
- A legal **land** target (hostile, visible, standing on the ground or a
  structure top, full-charge reach, affordable) opens the existing
  Attack/Swoop modal. The swoop then resolves as **two commands**, matching a
  ground charge: (1) the **landing** - `MOVE` + `ELEVATE` + `CHARGE` tick, then
  (2) the **free charge attack** from the landed position. Undo reverts the
  attack, then the landing. The attack ends the charge as usual.
- **Airborne swoops ignore route blockers.** Only the flyer's front charge
  wedge, its fly pool and `charge_full_distance` constrain the landing. Ground
  occupancy, edge walls, terrain and ZoC/threat hexes do not stop a swoop, and
  other airborne units are ignored too.
- **A rider/attached hero dives with the flyer.** The landing also moves the
  attached hero's hex/elevation and drains its fly pool passively, exactly like
  a normal fly move. The rider never limits the swoop and gets **no extra
  attack**; only the normal front-attached-hero volley rule can add an attack.
- Because the landing is committed first, the attack's morale check sees the
  flyer already above the target (the roster also substitutes the resolved
  combatants - see `09`).
- **Esc**, the swoop toolbar's **End swoop**, or the context menu's **End swoop**
  finish the charge via `performChargeEnd(unit, false)` (no org drop) and clear
  the mode. The context-menu **End swoop / End charge** item is gated on the
  **persisted** `isCharging` (not the local armed mode), so it is still available
  after a reload that loses `swoopUnitId` and the toolbar - this is the only way
  to abandon a declared charge/swoop without attacking. The mode also clears
  itself if the unit stops charging (undo, turn change).
- **Cancel refund (no movement only):** a voluntary cancel (`performChargeEnd`
  with `dropOrg = false`) while `chargeDistance === 0` refunds the declaration
  via `chargeCancelRefund` (`movement/lib/moveCost.ts`): restore 1 action and
  subtract the converted pool from the pool the declaration used - fly pool for
  an airborne swoop, move pool for a ground charge, hero at the normal
  `maxMP/5` rate. Applies equally to Charge! and Swoop! for units and heroes.
  Once any charge movement happened (`chargeDistance > 0`), or on an attack /
  AGR failure / charge-over / end-turn forfeit (`dropOrg = true` or the engine
  forfeit path), the action and pool stay spent. The cancel message reads
  `X cancelled its swoop/charge (action refunded)`.
- Other units and ships cannot be grabbed while armed.

## Pursue (disengaging a kill zone)

Gated by `scenarios.zoc_pursuit_enabled` (default ON). When a unit **leaves a
hostile kill zone** (`morale/zocDisengage.ts` → `pursuitCandidates`):

- the formed non-hero mover **drops to Scattered** (`pursuitScatters`);
- **one** melee-capable hostile whose kill zone was left **pursues**
  (`useCombatActions.performPursuits`): candidates ordered **attacker → most MaxMP
  → most available MP → random**, each rolling **`d10 <= AGR`** until one passes.
  A candidate inside a hero's Commanding Presence is HELD unless that hero's
  `command_pursuit_permit` is true (a suppressed chase is logged);
- the pursuer takes a **free 1-hex step** into the contact hex and makes a **free
  melee attack resolved at the contact hex** — regardless of the leaver's final
  distance, with the mover's **retaliation suppressed** (the event happened as it
  turned away). A ranged-active pursuer auto-draws melee.

**One AGR, checked before the move.** The `d10 <= AGR` roll at selection is the
**only** aggressiveness check: a candidate that fails it does **not move** and the
next candidate is tried; the one that passes **always** attacks. The reaction
strike itself re-rolls nothing (`resolveCombatSequence` skips its combat AGR for
`opportunityAttack`), so a pursuer can never move into the hex and then fail to
strike.

Each unit pursues **at most once per turn** (`pursuitUsed`), it is **free**, and
**counts +1 to the 5-attack cap**. A **rout-through** makes the pursuer strike
the friendly that let the pass (now Scattered) instead of the router. A router
with **no legal retreat** is CORNERED — every eligible ZoC unit strikes it in
place. A pursuit's own move never provokes. Setting OFF disables all of it.

## Reactions (opportunity fire, archery)

When any unit finishes a MOVE, eligible **archers of the opposing alliance**
with an unused reaction and a ranged weapon may fire:
`findEligibleReactionArchers` (archer reaction logic in `combat/archerReaction.ts`).
The archer must be able to use ranged weapons in its formation (Phalanx and
Shield Wall never can), and the mover's landing hex must be within the weapon's
normal `range` using the **effectiveDistance** rule above (each 10 ft of
elevation difference = 1 hex; reaction has no maxRange/long-range band), and in
the archer's ranged arc (formed Open Order / Close Order: front cone; Scattered /
Hero: any arc); mover hidden/deleted/routed excluded. **Lone and front-attached
heroes can** react (a front hero's bow is drawn on its host's token and clicked
there), and a **back-attached (protected)** hero may react **only into its host's
rear cone** (`protectedHero.inHostRearCone`; its bow likewise shows on its
sub-token). Owner of the archer clicks the blinking bow → reaction mode locks
the actor, which **persistently highlights the mover**.

A reaction **only ever targets the unit that moved** (`reactionMode.moverId`,
refreshed to the *latest* mover on each eligible move) — dragging onto any other
hostile is refused. A reaction is one of:

- **Reaction shot** — the mover (‑1 action, counts to the cap, can rout); closes
  the session immediately. Fired by dragging onto the mover or the toolbar
  **Fire at `<mover>`**. When **>1 ranged weapon can reach**, the shared
  `WeaponSelect` picker opens (choose the weapon + **upcast** the leading damage
  die) before it fires — the reaction picker greys any weapon outside reaction
  **range** (`canReactWithWeapon`), not just beyond `maxRange`. A **magic/area weapon** instead opens the full
  `magicCast` window mid-reaction (seeded on the mover, `reaction: true`): its
  resolve folds `archerReactionUsed` + `attacksUsed` into the CAST command. A
  reaction may also **heal** (same-alliance) with a healing weapon,
- **Reposition** — move up to **one full action's movement**
  (`reactionMovePool` = leftover MP, or a full pool when MP is 0; heroes use the
  prorated hero pool), and/or **change formation** (right-click). Move and
  formation may be combined **in either order** within the same session (each
  checks its own MP); a formation change no longer ends the reaction.

The session closes on **End reaction** (toolbar) or **Escape**; a shot closes it
at once. Any sub-action sets `archerReactionUsed` (true, cleared at the unit's
own turn start). Gated by `archer_reaction_enabled`. Reaction shots ride
`resolveCombatSequence` and the command log.

## Magic & area effects

`combat/spellDamage.ts`: area weapons (`magicDimension > 0`) with a **shape**
(`circle` = radius · `cube` = side · `cone` = 60° wedge · `line` = 2.5 ft wide,
length = `magicDimension`; all in feet). The cast window places/rotates the shape on the map; the caster picks
the number of affected troops and the save. Resolution rolls the damage dice
**once** (base), then per affected troop rolls `D20 + saveBonus` against the
Save DC (`str/dex/con/int/wis/cha`):
- success → **half damage (floored, min 1)** if `onSaveHalfOrNeg`, else **0**
- failure → full base damage
- per-troop damage capped at `troopHp` and floored at 1 (universal rule).

**Healing** (weapon `isHealing`): no save; each affected troop recovers the
base roll (capped at troopHp); single-target healing rolls and heals up to
`maxUnitHp` with no AGR/retaliation/morale/arc checks — but healing is
restricted to **same-alliance** targets (the hard alliance gate above).
Morale is checked on damaged targets after the damage lands (a spell can rout).
Magic costs an action unless `freeAction`.

**No save** (`savingThrow: 'none'`, also the `resolveSpellDamage({ noSave })`
input): the save stat/DC/Neg-half are all ignored and **every covered troop takes
full damage**. Set it in the weapon editor's *Saving throw* dropdown.

**War-machine bombardment.** A war machine (`weapon.warMachine`) routed against a
**troop unit (>1 troop)** in range rolls its `numberOfAttacks` to-hit shots
(`combat/warMachine.rollWarMachineHits` — nat 1 misses, nat 20 hits, else
`d20 + attackBonus >= ranged AC`, honouring advantage/disadvantage) and opens the
magic window with **`maxMarkers` = the hit count** (one AoE marker per hit). The
caster places up to that many markers over the target's troops; `handleResolveCast`
resolves **each marker** (`resolveSpellDamage`) and sums the damage into one CAST
command. Against a **hero** or a **1-troop** unit the same weapon resolves as a
normal single-target ranged attack (no window).

**Multi-attack area spells.** An area spell opens the same window with
**`maxMarkers` = `max(1, numberOfAttacks)`** (own cast and reaction cast), so a
`2x` spell can place two blast shapes; a further placement replaces the oldest
(`appendReplacingOldest`). Every marker is resolved independently and the summed
damage applies once. A ship firing an area weapon keeps one blast per shot, and a
unit casting area magic at a **ship** uses the ship attack path (one blast per
authored attack, each auto-hitting for at least one component box).

## Command shape

An ATTACK command usually carries: optional WEAPON_SELECT sub-steps (auto-draw
+ AC change), the ATTACK sub-step (−1 action, +1 attacksUsed), DAMAGE
sub-steps for both units + any hero damage, and chained ROUT entries for any
units that break (see `09`). Undo reverts the whole exchange. Verbose-combat
messages format the dice (see `units/verboseMessages.ts`).

## Upcast (damage-die count)

The ground-attack, elevation and reaction pickers (`WeaponSelect`) show the
selected weapon's damage `[x]d[y]+[z]` with up/down arrows that change **only
the leading die count `[x]`** (min 1, uncapped) — `withDamageDiceCount` preserves
every trailing segment incl. the flat `+[z]`. The chosen string rides
`handleAttackRequest → performAttack`, which overrides the resolved weapon's
`damageDice` (skipped if the engine auto-drew a different melee weapon). The
roller `rollDamageDetailed` sums every `NdM` segment and flat, so multi-segment
notation (`1d4+2d6+3`) works; a string with no die rolls 0.

## Scenario statistics

`src/packages/battle/lib/battleStats.ts` derives the Scenario Statistics modal
(`ScenarioStatsModal.tsx`) purely from the surviving command log + the live unit
list, so undo stays correct (no counters stored). Kill attribution comes from
the damage sub-steps' `{ killerUnitId, victimLevel }` payload: each dead troop is
1 kill plus `victimLevel` kill-levels to the killer (DoT ticks and GM edits award
nothing). A front-attached hero's share of its host's blow is its **own** damage
sub-step, so its row is credited separately; damage dealt to an attached hero
carries the attacker's payload as well (see "Attached hero joins the attack").

The modal groups by **alliance** (Friendly → Enemy → Neutral, Neutral hidden when
empty) then by **team** (color chip; teams with no units hidden). The numbers are
laid out in **three troop/lv/HP groups** — **Starting**, **Lost**, **Kills**:

- **Alliance summary** — `deployed · survived` (survived = status *Effective*
  only), then `Σ starting troops / Σ starting lv / Σ starting HP` (`Σ
  introTroops / Σ (introTroops × Lv) / Σ introHp`), `Σ lost troops / Σ lost lv /
  Σ lost HP`, `Σ kill troops / Σ kill lv / Σ kill HP`.
- **Per unit** — name, status, then the same three triples: **starting**
  (`introTroops` / `introLevels = introTroops × Lv` / `introHp`), **lost**
  (`troopLost` / `levelsLost = troopLost × Lv` / `hpLost`), **kills** (`kills` /
  `killLevels` / `killHp`).

`introTroopCount` (and `introHp`, the unit's total HP at that moment) is the
unit's value at the **end of its own alliance turn** (a mid-game reinforcement
snapshots on its alliance's next turn end; fallback to the value at PLACE, then
`maxTroopCount` / `maxUnitHp`) — not a global Turn-1 snapshot.
`troopLost` / `levelsLost` / `hpLost` are **gross** cumulative losses from the
log (healing never reduces them). `killHp` is HP damage attributed through the
same killer payload; attacks that only chip HP add lost/kill HP without changing
the troop columns. `formatStatsText` mirrors the grouped layout for the "Share to
all players" post. The modal has a bottom-right resize handle (clamped to the
viewport); the table scrolls inside it.

**Ships** join the roster as one-troop, level-less units (`—` in the Lv columns):
HP is the ship HP, all ship weapon damage/kills credit the ship row, and ship
`shipHp` changes feed lost/kill HP. Crew are not separate rows yet (future:
one row per distinct crew line, starting/lost only, kills `—`).
