# 01 — Architecture & Data Flow

## App shell

A single-page feel with three authoring sub-pages. Routing is Next.js App
Router; there is **no multi-page game flow** — the Scenario Map is reached from
`/` once a `session` exists.

| Route | Page | Role | Access gate |
|---|---|---|---|
| `/` | `app/page.tsx` | `Home`: no session → `<Lobby>`; session `{scenarioId, replay}` → full-screen `<ScenarioMap>` | — |
| `/unit-editor` | `app/unit-editor/page.tsx` | Unit Editor / Unit Library | `canViewUnitEditor` view, `canUseUnitEditor` edit (`useProfile`) |
| `/map-editor` | `app/map-editor/page.tsx` | Map Library (reusable authored maps) | `canViewMapEditor` / `canUseMapEditor` |
| `/ship-editor` | `app/ship-editor/page.tsx` | Archfar's Shipyard (ship builder) | `canViewShipEditor` / `canUseShipEditor` |
| `/component-editor` | `app/component-editor/page.tsx` | Component Workshop (ship components/weapons/mounts) | `canViewComponentEditor` / `canUseComponentEditor` |
| `/effect-editor` | `app/effect-editor/page.tsx` | Effect Editor (reusable effect templates) | `canViewEffectEditor` / `canUseEffectEditor` |
| `/weapon-editor` | `app/weapon-editor/page.tsx` | Weapon Editor (reusable weapons library) | `canViewWeaponEditor` / `canUseWeaponEditor` |

`app/layout.tsx` wraps everything in `MessageProvider` (the game-log
context), so Messages state survives page switches.

## Lobby

`src/components/Lobby.tsx` — scenario CRUD, presence badges, role-based
buttons, admin panel, settings. Data flows through `src/hooks/useScenarios.ts`
(`fetchScenarios`, `createScenario`, `joinScenario`, presence subscriptions,
`updateScenarioField`, screenshot refresh). Auth state comes from
`useAuth` (synchronous `INITIAL_SESSION` hydration), user_profile/capabilities
from `useProfile`.

**Build identity.** The lobby header shows `build <short SHA>` in its lower-left
corner (click to reload). `next.config.{mjs,ts}` inject
`NEXT_PUBLIC_BUILD_ID` (first 7 chars of `VERCEL_GIT_COMMIT_SHA`),
`NEXT_PUBLIC_BUILD_SHA` (full) and `NEXT_PUBLIC_BUILD_TIME`; locally the badge
reads `build dev`. It identifies the bundle actually served, so it answers
"is the latest deployment live?" — compare it with the Vercel deployment
commit.

## Scenario Map (the big orchestrator)

`src/components/ScenarioMap/ScenarioMap.tsx` owns the live session:
- **State**: units (from `useSupabaseSync`), alliances (`useTeamAlliances`),
  participants/roles (`useParticipants`), scenario row (turn/free_move/room),
  pending-* confirm modals, reaction mode, replay.
- **Rendering**: `useHexGrid` canvas + `useCanvasDraw` (tokens, overlays, fog,
  ground shading) + `useOverlay` (reachable/charge/range overlays).
- **Actions**: pure libs are called from the click/drag handlers; results are
  applied by `useGameEngine.execute(...)`.

### The unit-state pipeline (every unit mutation)

```
UI handler ──► execute('ACTION', subSteps, description, {chained})
      │          │
      │          ├──► optimistic local apply of the sub-step deltas
      │          ├──► RPC execute_command(scenario_id, …)     (server)
      │          │       └─ apply_substeps writes units + log ATOMICALLY
      │          │          + realtime broadcast of the new scenario_command_log row
      │          ▼
      │     rows[0] (returned row incl. seq) ──► applyDeltas('to')
      │     refreshUnitsByIds(touched)   ← authoritative DB truth
      │     addMessage/addError; refreshUndoState
      ▼
   other clients: scenario_command_log INSERT realtime → re-derive + refetch
```

Undo/redo are the same shape via RPCs (`undo_commands`/`redo_commands`) and
`applyDeltas('from')`. **Detail:** `04-command-log-undo-redo.md`.

**Refetch ordering guard.** `refreshUnitsByIds` captures a per-unit local
revision before its SELECT and only merges a fetched row when that unit's
revision is unchanged. Optimistic applies and realtime UPDATEs bump the
revision. This keeps a slow refetch from an older command from overwriting a
newer command's state - e.g. the AI move assist executing one command at a time
while the player ends the turn; without the guard the AI's late refetch could
restore pre-turn `actionsAvailable` (0) over the turn refresh (2). A refetch is
authoritative only for units that did not change while it was in flight.

### Key hooks

| Hook | Job |
|---|---|
| `src/hooks/useGameEngine.ts` | Command entry point. `execute`, `undo`, `redo`, `endTurn`, all the typed actions (`moveUnitRecorded`, `performAttack` helpers, `rotateUnit`, `changeFormation`, `attachHero`…). Reads `undo_state` for the Undo/Redo buttons. |
| `src/hooks/useSupabaseSync.ts` | Units ↔ DB. Row↔`Unit` mapping (`mapRowToUnit`/`mapUnitToRow`), `updateUnit`, `placeUnit`, spawn from template, realtime `postgres_changes` handler, `commandSeq` ordering. |
| `src/hooks/useScenarios.ts` | Scenario CRUD, presence (DM online via `scenario_heartbeat_tracker`), join gate (`checkDMOnline`), screenshot upload trigger. |
| `src/hooks/useReplay.ts` | Replay timeline + co-watch (see `12-replay.md`). |
| `src/hooks/useTeamAlliances.ts` | `scenario_team_alliance` (team → friendly/enemy/neutral) with periodic refresh. |
| `src/hooks/useParticipants.ts` | `scenario_participants` roster (roles, teams) with periodic refresh. |
| `src/hooks/useProfile.ts` | Global `user_profile` row + the `admin_role_access_rights` capability matrix (module-cached). |
| `src/hooks/useMessageSync.ts` | Bridges local `MessageContext` to the shared `messages:{scenarioId}` broadcast channel. |
| `src/hooks/useMagicCast.ts`, `useCastActions.ts`, `useCombatActions.ts`, `useMoveActions.ts`, `useReactionActions.ts` | Split the click/drag flows into testable action hooks (cast window, attack requests, move handling, archer reaction). |

### Draw pipeline

`useHexGrid` renders hexes + captures mouse input; the actual token painting is
a `customDraw` callback (from `useCanvasDraw`) that `await`s each
`drawToken()` sequentially — one unit's `ctx.save()/rotate/restore` scope
completes before the next, so transforms never leak. The screenshot path
preloads every unique image URL into the module image cache before the loop so
the first capture is complete. See `15-token-rendering.md`.

## The left panel (tabbed, dockable)

`src/components/ScenarioMap/LeftPanel.tsx` declares tabs declaratively:
Map (GM) · Movement (GM) · Effects (GM) · Players (GM) · Alliances (GM) ·
Unit Selector (GM) · Messages (all) · Undo debug (all).
`PanelsContainer.tsx` renders the tab bar + stacked panels, resize handles and
the dock toggle (left/right edge). A new tab = one entry in the `panels` array.
`ScenarioMap` passes GM-ness via `requiresGM`.

## Message bus

`src/contexts/MessageContext.tsx`: `messages: GameMessage[]` where
`GameMessage = { text, verboseText?, tone: 'default'|'error' }`. `addMessage`
(normal) and `addError` (rendered red — every soft-enforcement over-budget
notification) both take an optional `verboseText`. Producers **always** record
the verbose variant (dice/roll detail) regardless of the scenario setting; the
setting only decides what `MessagesPanel` **displays** (`verboseMessages ?
verboseText ?? text : text`), so toggling verbose re-renders the whole history.
The command-log description (log/replay text) stays the plain `text`. Messages
panel auto-scrolls; rows can be copied (copies the displayed variant).

## Concurrency model (short form)

- **Command log is the timeline.** Units are a projection of `scenario_command_log`
  plus live placements. Realtime publishes `scenario_command_log`, `scenarios`,
  `units`?, `scenario_team_alliance`, `scenario_participants`, and a set of broadcast
  channels (`messages:`, `replay:`, magic-cast placement, ping). Egress rule:
  keep large JSON (`scenario_runtime_map_data.map_data`, ship snapshots,
  command `sub_steps`) out of the published-row hot path; publish a small
  id/version instead and fetch on demand. Command-log rows are merged from
  Realtime payloads, not refetched.
- **Soft locks:** dragging locks the unit so other clients don't fight the
  drag; DM presence (`scenario_heartbeat_tracker.dm_heartbeat_at`, RPC every
  ~5s) drives the "GM has left" control lock. The heartbeat is a tiny polled
  table, never a write to the realtime-published `scenarios` row. Polling
  fallbacks (30s + window focus) refresh participants/alliances; hidden tabs
  pause their polls.
- See `05-realtime-concurrency.md` for the full channel inventory.

## Screenshot flow

On GM exit (`ScenarioMap.tsx`), the map is zoomed to content and drawn to a
**dedicated offscreen canvas** (never the live visible canvas, which keeps
rendering during the async image loads), then uploaded to the
`scenario_screenshots` bucket under `scenario_{id}.png` (upsert). Lobby cards
show the latest thumbnail.

The fit bounds come from `screenshotBounds.ts`: **visible standalone unit
tokens** (full token rectangle), **visible attached heroes** at their rendered
position, and **visible ships** as rotated image rectangles (keel height, image
aspect, offset and readout margin). Deleted, boarded and hidden tokens are
excluded from both the fit and the screenshot; ships without an image are
excluded too. If no visible token exists, the whole grid is fitted. The live
canvas rendering is unchanged.

## Invariants worth knowing

- A unit is never hard-deleted; delete writes `isDeleted` (undo restores).
- Units store denormalized display names/urls (race/armor/mount copied from the
  template) so replay and spawning never need a live join.
- All rule numbers come from pure libs — never re-derive them in components.
