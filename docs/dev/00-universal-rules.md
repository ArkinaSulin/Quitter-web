# 00 — Universal rules & canonical homes

Every "universal" rule (one that governs combat, movement, morale and the UI
alike) should have **one** code location that everyone imports. This chapter is
the map from rule → canonical home, so a new feature changes a rule in place
instead of re-deriving it.

> If you find the same primitive implemented twice, prefer deleting the copy and
> importing the canonical one. The low-level primitives listed first are the
> building blocks for the higher-level rules.

## Low-level primitives (single source)

| Primitive | Home | Notes |
|---|---|---|
| Cube neighbour directions (`HEX_DIRS`) | `src/packages/primitives/lib/hexGeometry.ts` | The one array; `world/mapGeometry` re-exports it. |
| Direction index / front & rear hex-arc | `src/packages/primitives/lib/hexGeometry.ts` → `hexDirIndex`, `frontArcIndices`, `rearArcIndices` | `(facing+4)%6, (facing+5)%6` lives here only. |
| Facing vertex + rotation | `src/packages/primitives/lib/hexGeometry.ts` → `frontVertex`, `rearVertex`, `rotateLeft`, `rotateRight` | Hero layout, turn generation, AI. |
| Arc of a target (adjacency) `front/flank/rear` | `src/packages/primitives/lib/hexGeometry.ts` → `arcOf` | `combat/unitCombat.determineCombatPosition` and the old `morale/unitMorale.facingArc` are thin wrappers over it. |
| Arc of a target (bearing, any range) | `src/packages/primitives/lib/attackDirection.ts` → `arcOfTarget` | Ranged counterpart; equals `arcOf` for adjacency. |
| Team → alliance group | `src/packages/primitives/lib/alliances.ts` → `allianceOf(team, alliances)` | Defaults to `'friendly'`. |
| Hostility between two teams | `src/packages/primitives/lib/alliances.ts` → `isHostile` / `sameAlliance` | Every cross-group pair is hostile; same-group (incl. neutral↔neutral) is not. |
| Looseness | `src/packages/movement/lib/formationRules.ts` → `isLooseFormation`, `isLooseUnit` | Scattered/Routed/Hero — move any direction, no org (a loose unit's charge is likewise all-direction). |
| Actually airborne | `src/packages/movement/lib/flying.ts` → `isAirborne(elevation, surface)` | `elevation > surfaceAt(hex)` — a fly-capable garrison on a structure is grounded. Consumers pass `structureSurfaceAt(hex)` (move/rotate/formation pool, kill zone, overlay). |
| Vertical gap ≤ 10 ft | `src/packages/movement/lib/flying.ts` → `withinVerticalGap`, `verticalGapDown` | Melee reach / same-column domination. |
| Melee reach | `src/packages/combat/lib/meleeFallback.ts` → `isMeleeReachable` | **Same hex ≤10 ft (up/down), OR adjacent hex at the SAME elevation.** A vertical gap in an adjacent hex is out of reach. The formation arc gate narrows directions: formed = front-2 + own column ±10 ft; hero/Scattered = all-around (6 adjacent + own column ±10 ft = 8). |
| Organization level (loose + pass-through) | `src/packages/movement/lib/formationRules.ts` → `isLooseFormation`, `isPassThroughUnit` (reads `unit_formations.organization_level`, name-map fallback) | Level 0 = **loose** (no facing, omnidirectional); level ≤ 1 = **pass-through** eligible (Open Order / Scattered / Routed); heroes pass at ≤ Large. The command RPC reads the same column for `units.organization_level`. |
| **Damage / d20 / min-1** | `src/packages/primitives/lib/damage.ts` → `rollDamageDetailed`, `rollD20`, `clampDamage`, `rollAppliedDamage`, `MIN_DAMAGE` | **The one damage parser.** Every path (weapon, magic, walls, structures, effects, entry, fall) rolls and clamps here. A **landed** amount is never < 1 and never > cap; a save **negate** is the only 0, a half-save still lands ≥1. `combat/unitCombat` re-exports for compat. |
| **Fly pool vs ground MP** | `src/packages/movement/lib/flying.ts` → `usesFlyPool(unit, surface)` (`isAirborne && canFly`), `movePoolMode` | Rotate / formation / move pool selection (context menu labels too). An elevated **non-flyer** (climber) stays on ground MP. |

## Rules (canonical predicate + consumers)

| Rule | Canonical home | Consumers |
|---|---|---|
| Formation matrix (melee/ranged/threat/stop/retaliate/charge arcs, modifiers) | `src/packages/movement/lib/formationRules.ts` (backed by `unit_formations` rows) | combat, morale, movement, AI, editors. |
| Attack arcs (melee front-2 / all-around; ranged; structure) | `canMeleeTarget`/`canRangedTarget` (`movement/formationRules`) + `combat/unitCombat`/`combat/wallCombat`/`combat/structureCombat` | `useCombatActions`, overlay. Ranged arcs: Open Order / Close Order front 120deg cone only; **Phalanx / Shield Wall cannot use ranged weapons at all** (`formationAllowsRangedWeapons`, not even thrown daggers/javelins; migration 211 sets `ranged_target_arcs = '{}'`); Scattered/Hero any arc; Routed none. |
| Ranged distance & roll-mode sources | `combat/lib/verticalReach.ts` -> `rangedEffectiveDistance`; `combat/lib/unitCombat.ts` -> `combatRollMode`; `effects/lib/unitEffects.ts` -> `attackRollFlagSources` | All ranged paths. ONE effective distance `max(1, horizontal + upHex - downHex)` (each 10 ft elevation difference = 1 hex; up adds, down subtracts) used for both max reach and long-range band; shooting down extends reach and removes disadvantage; range bonuses apply to `range`/`maxRange` for bows/thrown, magic and war machines; reactions and hero volleys use the same effective distance (reactions only against normal `range`). `combatRollMode` tracks named `advantageSources`/`disadvantageSources`; verbose attack lines print a tag listing EVERY source including both sides of a cancelled pair (`[dis: long range + indirect shot]`, `[adv: High Ground \\| dis: Shaken + long range -> normal]`). |
| Kill zone / ZoC (unified) | `src/packages/morale/lib/unitMorale.ts` → `imposesKillZone` (the one predicate) | `isInKillZone` (morale/point-blank/AGR), `computeThreatHexes` (overlay), `imposesZocOn` (disengage), `combat/meleeFallback`, `useCombatActions`. |
| Threat reach (heroes) | `src/packages/morale/lib/unitMorale.ts` → `heroThreatAgainst` | `calcEnemyThreats`. |
| Rear-threat ×2 | `getThreatMode` (`movement/formationRules`) via `calcEnemyThreats` | tooltip, morale checks. |
| Charge / Swoop | `src/packages/combat/lib/chargeStance.ts` → `chargeStanceFor` (declare) + `isSwooping` (declared); corridor in `movement/moveCost.ts` → `computeChargeReachable` | `ContextMenu`, `useCombatActions`, `useOverlay`. Grounded Charge! needs `canCharge` (+ `canFormationCharge` for non-heroes); a **hero** needs `canCharge` only. Both need **at least 1 action** and **consume 1 on entry, converting it to a full movement pool added to current MP** (fly pool for Swoop!; `chargeDeclarationPool` in `movement/lib/moveCost.ts`); an airborne fly-capable unit gets Swoop! regardless of current fly points. A voluntary cancel before any charge movement (`chargeDistance === 0`) **refunds** the action and converted pool via `chargeCancelRefund` (same helper, same rule for Charge! and Swoop!, units and heroes); after moving, or on attack/forfeit, the action stays spent. The target-specific charge move enforces the **full-charge distance (2 hexes)** and affordability, and the free attack needs no extra action. A loose charger's single front wedge is aimed at the target (`facingToward`); a charge is stopped by threat hexes (`07`). |
| War machine unit (unit form / deployed) | `units/lib/weaponParser.ts` → `canUnitUseWeapon`, `warMachineTurnActionCost`, `warMachineDeployBlocker`; `units/lib/warMachine.ts` (5-step state); `morale/lib/zocDisengage.ts` → `unitInHostileZoc`, `deployedWarMachinesInHostileZoc` | `ContextMenu`, `ScenarioMap` Fire flow, `useCombatActions`, `useReactionActions`, `useMoveActions`, `useOverlay`, `routeUnit`, `useGameEngine`, `imposesKillZone`. **Unit form:** may use only non-war-machine weapons; normal movement/rotation (60deg 1 MP, 180deg allowed with normal rules); cannot fire the war-machine weapon; **Deploy (2 actions)** only. **Deployed:** special Scattered state (not a formation row), no ZoC, cannot move/charge/climb/withdraw (no move preview), 60deg turn 2 actions, no 180deg, formation menu only Open Order/Scattered (either exits deployment using the existing formation-change cost), only the war-machine weapon via the token Fire button/5-step flow (targets units, ships, structures), no reactions, no hero joined attack; a hostile ZoC (including airborne vertical) auto-scatters and clears deployment while keeping load state; rout clears deployment and resets load to 0. Heroes cannot deploy/fire; hero aura still applies. Deployment is a readiness check, not setting up the machine (setup/pack-up takes days, not a turn). |
| Vertical flyer dominance | `imposesKillZone` + `computeThreatHexes` (with `isAirborne`/`verticalGapDown`) | overlay, pursue, retreat, combat. |

## Consolidation status

The primitives and rules above are single-source. The previously duplicated
shapes have been folded in:

- **ZoC/kill zone** — `imposesKillZone` (`KillZoneQuery` with `ownSurface`,
  `exclude`, `requireFormed`) is the one predicate; `isInKillZone`,
  `computeThreatHexes` and `imposesZocOn` all call it (no more per-caller
  front-2/vertical/exclusion assembly).
- **Charge/Swoop** — both halves live in `combat/chargeStance.ts`;
  `isSwooping` builds on the shared `isAirborne`.
- **`ai/planner.allianceOf`** is a wrapper over `primitives/alliances.allianceOf`.

## Package boundaries (enforced)

Since the deep-module migration everything under `src/packages` lives in
`src/packages/<domain>/` (entry point `index.ts`, implementation `lib/`, tests
`tests/`). The boundary rules are **machine-checked** by dependency-cruiser
(`npm run lint:boundaries`, part of `npm run check`):

- app / `src/components` / `src/hooks` → a package **entry point** only.
- a package → its own `lib/` freely; **other** packages via their entry points.
- packages must never import the app/UI layer.
- `src/types` is a leaf. **Cycles are a warning** (the rules are cross-cutting).
- A second guardrail, `src/rules.test.ts`, asserts that a universal primitive has
  exactly one implementation (d20, the fly-pool composition, damage clamps).

See `src/packages/README.md` for the layout and how to add a package.

## Code vs data

A "rule" has one of two homes, by nature:

- **Code predicate** (pure, tested) — e.g. `imposesKillZone`, `arcOf`,
  `clampDamage`, `usesFlyPool`. Lives in a package `lib/` and is imported.
- **Data** — e.g. the `unit_formations` matrix, `infra/settingsCache` values
  (`formation_change_cost_per_step`, `about_turn_cost_*`). Lives in the DB / a
  settings table and is *read* by code; tune it there, not in a constant.

Prefer code for logic and data for tuning numbers; never duplicate a data-driven
rule into a second inline table.

## Adding a universal rule

1. Put the primitive/rule in its home module above (pure, tested).
2. Replace every inline re-derivation with an import.
3. Add a row to this table (and, if a hand-written primitive, a case to
   `src/rules.test.ts`).
4. Cite it from the relevant chapter (`07` movement, `08` combat, `09` morale)
   and the player manual.
5. Run `npm run check` (typecheck + tests + boundaries + build).
