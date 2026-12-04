# 06 — Turn System

## Model

- One **scenario turn** is one full cycle of the active alliance groups.
- Cycle order: **friendly → enemy → neutral**, skipping any group that has no
  team assigned in `scenario_team_alliance` (`getActiveGroups`). Teams default to
  `friendly` (migration 054 seeds friendly rows), so friendly is always active
  and a fresh scenario cycles friendly → friendly.
- `scenarios.current_turn_alliance`: `null` = **free play** (turn 0), or one of
  the three groups. `scenarios.turn_number`: increments **only** when a full
  cycle wraps, or when leaving free play into Turn 1.
- Pure helpers: `src/packages/world/lib/turnState.ts` (`ALLIANCE_ORDER`, `getActiveGroups`,
  `advanceTurn` → `{ next, wrapped }`), 11 cases tested in `world/turnState.test.ts`.

## Free play (turn 0)

- New scenarios start with `free_move = true` and `current_turn_alliance =
  null`. Everything is set-up: role-scope gates only, moves cost no resources,
  formation changes/rotates free.
- GM End Turn while `free_move` on a null turn = **leaving free play**: sets
  `current_turn_alliance = friendly`, `turn_number = 1`, `free_move = false`
  (all in one `END_TURN` SCENARIO step so undo restores free play). If the DM
  re-enables free move manually later, ending from there behaves the same.
- **Free move never survives a reopen outside Turn 0.** On scenario load
  (`ScenarioMap` turn-state effect) a `free_move = true` left behind on a real
  turn (`turn_number > 0`) is reset OFF and **persisted** (`updateScenarioField`
  `{ free_move: false }`) so it can't linger indefinitely — and so a later
  realtime full-row `scenarios` UPDATE can't resurrect it. At Turn 0 the stored
  value is kept (the permanent free-play default).

## The End Turn button

- Enabled for the **GM always**; for players only when their alliance holds the
  turn: `isGM || (currentTurnAlliance !== null && myAlliance ===
  currentTurnAlliance)`. Free play (null) is GM-only. Server re-validates
  (SCENARIO steps are GM-only for non-holders; migration 052 relaxed END_TURN's
  SCENARIO step so a player on their own alliance can end it).
- Label colors by the active group (friendly blue / enemy red / neutral gray).
- In free play the label reads "End Turn (Free Play)".

## One `END_TURN` command does:

1. **SCENARIO sub-step** → `current_turn_alliance = next`, `turn_number` (on
   wrap/free-play exit), `free_move=false` on exit.
2. **Charge forfeit** → every unit in the *ending* group still `isCharging`
   clears its charge and drops one organization level (`CHARGE_END` steps).
3. **Reset the *next* group** (the one about to act) — per unit on a team of
   that group:

   | Type | turn start state |
   |---|---|
   | Hero | `movementPointsAvailable` = full effective max, `actionsAvailable` = 5 (`hero_actions_per_turn`), `attacksUsed` = 0 |
   | Unit | MP = `turn_start_mp` (0), actions = `actions_per_turn` (2), `attacksUsed` = 0 |
   | Both | `archerReactionUsed = false` (revives the reaction bow) |

4. **Effect sweep** (`computeEndTurnEffects`, see `10-temporary-effects.md`)
   → DoT damage/expiry for effects whose caster is in the incoming group,
   folded in as `EFFECT` sub-steps of the same command (undo restores them).
5. Scenario realtime broadcast → all clients see the new turn state.

`endTurn` returns the absolute `newTurnNumber`; `handleEndTurn` sets it
explicitly (idempotent — avoids double-increment races with the realtime
UPDATE).

## Scenario settings toggles (Scenario Settings modal)

The modal is grouped: a **This device** section (client-only prefs, shown to
everyone) then GM sections **Combat & reactions**, **Heroes**, **Visibility**,
**Assist & logs** (GM-only rows hidden for players). Client-only prefs:
`showAllMoveMp` + `movePreviewMode` (per-browser `localStorage`, see `07`).

`scenarios` columns toggled live (each an `updateScenarioField` + SCENARIO or
direct scenario update — see `useScenarios.updateScenarioField`):
- `archer_reaction_enabled` — opportunity fire on/off (see `08`). The ZoC
  "stop before entering" rule is now always on and no longer gated by this setting
  (`07`).
- `mounted_charge_enabled` — Charge!/Swoop! availability (shown as
  "Charge and Swoop"; see `08`).
- `hero_morale_boost_enabled` — Hero Commanding Presence / Inspiration (see `09`).
- `verbose_messages` — per-scenario full detail in messages (`units/verboseMessages.ts`).
  Renamed from `verbose_combat` by migration 200 because the setting now covers
  every message, not just combat.
- `ai_assist_enabled` — the AI tab (see `17`).
- `zoc_pursuit_enabled` — the ZoC danger layer (see `09`).
- `fog_of_war` + `sight_radius` — see `11-fog-of-war.md`.

## Permission gates recap (turn-aware)

`canActOnUnit` (scenarioPermissions) — free play/free-move: role scope only;
Turn 1+: player may only act on units of the current alliance during that
alliance's turn. GM bypasses. See `03`.
