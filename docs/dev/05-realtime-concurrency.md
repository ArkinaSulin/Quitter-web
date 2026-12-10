# 05 — Realtime & Concurrency

Supabase Realtime is used three ways: **postgres_changes** (DB row events),
**broadcast channels** (ephemeral events like chat/log lines and replay
cursor), and **presence** (who's online). Plus deliberate polling fallbacks.

## Channel inventory

| Channel | Kind | Purpose | Subscribers |
|---|---|---|---|
| `presence:{scenarioId}` | presence | Lobby "DM Online/Offline" badge; join gate (`checkDMOnline`) | lobby + map clients |
| `realtime: postgres_changes` on `scenario_command_log` | postgres_changes | Every client sees executed/undone commands → reaction offers, undo-state refresh, debug panel | map clients |
| `realtime: postgres_changes` on `scenarios` | postgres_changes | Turn counter / current alliance / free_move / settings toggles | map clients |
| `realtime: postgres_changes` on `units` | postgres_changes | Direct unit row changes (GM stat edit etc.); command-driven writes arrive via the scenario_command_log path + refetch | map clients |
| `realtime: postgres_changes` on `scenario_team_alliance` / `scenario_participants` / `scenario_replay_state` | postgres_changes | Alliance/roster/replay-state changes. `scenario_team_alliance` membership was found missing on the live project and is re-added by migration 203 (until then, the 30 s poll is the only path) | map clients |
| `messages:{scenarioId}` | broadcast (`self:false`, event `game-message`) | Global game log lines (combat, rout, move, undo, errors) — see `useMessageSync` | map clients |
| `replay:{scenarioId}` | broadcast (event `mode`) | Replay co-watch: pass-the-clicker, follow seeks, "controller is driving" | map clients |
| Magic-cast channel | broadcast | Placed area shape + rotation synced while the caster aims | map clients |
| Ping/lock channel | broadcast | `usePing` ephemeral attention rings; unit drag soft-lock | map clients |

**Shared-registry pattern**: broadcast channels are registered once per
(scenario, topic) in a module-level registry and reused, so a subscriber
reconnect can't double-register and received broadcasts dispatch exactly once.
This is the pattern in `useMessageSync` (messages) and `useReplay`
(replay). Pre-subscribe messages buffer and flush on `SUBSCRIBED`.

## DM presence & the join gate

- The **lobby** polls `scenario_heartbeat_tracker` (a tiny per-scenario row)
  and flips `dmOnlineByScenario[id]` → "DM Online / Offline" badge. The badge
  also honours the separate DB `room_open` state.
- `joinScenario` calls `checkDMOnline(scenarioId)`, which reads that same tiny
  tracker row (missing beat = online, matching the in-scenario lock).
- **In a scenario**, every client polls the tracker every 2 s (visible tabs);
  one missed 5 s heartbeat is tolerated. Only after two consecutive misses
  (12 s since the last beat) do non-GM clients set `dmGone → controlsLocked`
  (read-only: no drag/attack/context, Undo/End Turn hidden, left panel hidden,
  modals no-op; pan/zoom/tooltip/Exit stay). A fresh beat unlocks instantly.
  Example: a beat at 00:00 followed by none at 00:05 stays online; if the 00:10
  beat is also missing, the table locks on the next poll.
- **DM heartbeat**: the GM writes `scenario_heartbeat_tracker.dm_heartbeat_at`
  every ~5s via an RPC (migration 191); clients poll that tiny table as a
  cross-check for the DM being alive (lobby badge + join-gate fallback). The
  heartbeat deliberately does **not** live on `scenarios`, because that table is
  realtime-published and every beat would broadcast the full scenario row. The
  map payload is also out of that row now (`scenario_runtime_map_data`); only a
  small `map_data_version` change triggers a map fetch.

## Scenario map data

`scenario_runtime_map_data` holds the instance map blob and is **not**
realtime-published. `scenarios.map_data_version` is the change signal:

- a write to the map table bumps the version (trigger),
- clients subscribed to `scenarios` see the small row update,
- the first client that sees a newer version fetches the map once,
- turn, ship-step, room and settings updates leave the version unchanged, so
  they never trigger a map fetch.

## Realtime payloads

Realtime publishes only small rows or compact notices:

- `scenario_command_log` (header, published): header + `fallen` summary.
- `scenario_command_substeps` (not published): full `sub_steps`; fetched for
  undo/replay/statistics.
- `scenario_runtime_map_data` is not published; `scenarios.map_data_version`
  is the fetch signal.
- `ship_spelljammer_runtime` / `ship_campaign_runtime` are published; the
  snapshot-bearing base rows are not. Fetch a snapshot when its version changes.
- `scenarios` remains published but is small (no map data, no heartbeat).

## Polling fallbacks

`postgres_changes` delivery has proven unreliable for some tables in this
stack, so the app does not trust it alone:
- `useTeamAlliances` / `useParticipants`: re-fetch every 30 s (visible tabs
  only) and on window focus/`visibilitychange` → team/alliance/role changes catch
  up even when realtime delivery is missed.
- `UndoDebugPanel`: realtime + 10 s interval + focus (visible tabs only).
- `useScenarios` DM-online poll: every 2 s while visible, reading the tiny
  `scenario_heartbeat_tracker` instead of the full `scenarios` row.
- **Turn-boundary micro-sync**: on every `current_turn_alliance` /
  `turn_number` change, `ScenarioMap` calls
  `useSupabaseSync.refreshTurnResources(activeTeams)`. It refetches only
  `id, command_seq, actions_available, movement_points_available,
  fly_speed_available, attacks_used, archer_reaction_used, pursuit_used,
  heroic_inspiration_active` for the new alliance's teams and merges them.
  Realtime unit events are lossy under an END_TURN burst (per-change writes emit
  many UPDATEs per unit), and there is no replay for a missed event. This is the
  guaranteed checkpoint at a few KB per turn, not a full units download.
  Example: a blue-alliance round opened with a whole black team at 0/2; leaving
  and re-entering showed 2/2 because the DB was right and the client had missed
  the realtime reset. Realtime is the fast path; the turn boundary is
  authoritative.
- If realtime stops firing for a table, check publication membership:
  ```sql
  SELECT tablename FROM pg_publication_tables
  WHERE pubname='supabase_realtime' AND schemaname='public';
  ```

## The unit drag soft-lock

When a client starts dragging a unit it broadcasts a lock (unit id + user).
Other clients disable their own drag on that unit until the lock releases (drop
or timeout). This prevents two people fighting over the same token. Note the
map is otherwise **not** turn-constrained for input capture — the *permission
gates* (`03`) decide whether an action is legal; a simultaneous conflicting
action is resolved by the server (last `seq` wins the authoritative write).

## Messages (game log) sync

`src/hooks/useMessageSync.ts`:
- Local producers call `MessageContext.addMessage/addError` (each carrying the
  plain `text` and — when available — the always-recorded `verboseText`).
- The hook mirrors every message (both variants) onto the
  `messages:{scenarioId}` broadcast channel (`self:false`) and forwards inbound
  messages into the same context.
- Because a shared registry holds one channel per scenario, a message produced
  on your own client broadcasts to others but is not re-added locally
  (self:false), and every client renders the same log.

## Unit reconciliation layers (why "reload fixes it")

Unit state is written by `execute_command` / `undo_commands` / `redo_commands`;
clients paint optimistically and Realtime is **lossy** (per-field writes, no
replay). Four layers keep clients converging:

1. **Execute refetch** - the acting client re-reads every touched unit after its
   command (`refreshUnitsByIds`).
2. **Other clients** - each `scenario_command_log` event triggers a refetch of the
   units named in that command's substeps.
3. **Undo/redo checkpoint** - the payload is hydrated from
   `scenario_command_substeps`. If hydration fails or a row is missing, or the
   payload names no units, the client falls back to a **full unit resync**
   (`refreshAllUnits`, exactly what a page reload does). A successful undo/redo
   refetch uses `force` to bypass the merge guard: the undo RPC result is the
   latest state and must win.
4. **Watermark delta catch-up** - `syncUnitDeltas` selects rows with
   `updated_at >=` the newest stamp already seen and merges them (never regressing
   a newer optimistic `command_seq`). It runs ~400 ms after any command-log event,
   on window focus / tab visibility, and every 15 s while visible. Empty when
   nothing was missed, so it is cheap. **Inclusive on purpose**: every field write
   of one command shares `now()`, so a missed row can sit exactly on the watermark.

**The merge authority is `command_seq`, not a wall-clock revision.** A fetched
row is accepted when its stamp is not older than the local one (`>=`). An older
stamp means the SELECT predates a command the client already has; an **equal**
stamp is the final row of a command the client already knows. Equal must win,
because the server writes one UPDATE per changed field, all with the same stamp:
the client applies the first realtime event and drops the rest, so it can hold an
intermediate row (the killed-unit "flash back": HP was updated by a later field
write, the client kept the pre-damage event, and the refetch used to be discarded
by a revision counter). `mergeRefreshedUnits` / `mergeUnitDeltas` in
`src/packages/units/lib/unitRefresh.ts`.

A turn-boundary micro-sync (`refreshTurnResources`) additionally refreshes only
the active alliance's turn-resource columns at a turn change.

Symptom this prevents: an undo consumes a step but the map does not move, then a
second undo appears to "work" and the reload shows the true state. That was a
failed/empty substep hydration silently yielding no deltas; it is now detected
and replaced by a full resync.

## Measuring request failures

`src/packages/infra/lib/requestFailures.ts` wraps `window.fetch` once (installed
by `supabaseClient` before the client is created) and counts every **non-2xx**
response to the Supabase origin, grouped by pathname. It exists because the app
never throws on a failed query - callers log and keep their last state - so a
broken table degrades play silently, and "the dashboard says most requests
failed" is otherwise a guess.

- A throttled `console.warn('[Requests] non-2xx responses this session:', ...)`
  fires at most once a minute while failures keep arriving.
- `window.__quitterRequests.summary()` returns the current list
  (`path`, `status`, `count`, `lastAt`), most frequent first;
  `window.__quitterRequests.reset()` clears it.
- 3xx and cancelled requests are not counted; a `499`/aborted request is not a
  failure. Compare with the Supabase Logs Explorer (`edge_logs`) when a count
  looks real.

## Concurrency invariants

- **Single writer for rules**: commands go through `execute_command`; the DB is
  authoritative and the returned rows drive every client's refetch.
- **Replay drives itself**: co-watch broadcasts the mode/cursor; the persisted
  `scenario_replay_state` row (debounced upsert, **driver only**) lets late joiners
  land in replay too.
- Avoid opening two Supabase channels with the same topic for different
  purposes — `channel()` reuses by topic and mixing `presence`/`broadcast`/
  `postgres_changes` bindings on one joined channel is the source of several
  past bugs.
