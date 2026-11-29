# QuiTTER — Technical Menu

How the system actually works. Each chapter below explains one subsystem: its
role, the mechanics (as implemented), the key files, the database/migrations
that back it, and the invariants/tests that keep it honest.

> **Canonical source:** the code. Every chapter was written against `src/packages`,
> `src/hooks`, `src/components`, and `supabase/migrations`. If prose here
> disagrees with code, the code wins — update this doc.
>
> **Numbers:** settings defaults quoted here match the code fallbacks AND the
> migration seeds (`supabase/migrations/041…060`). Formation-row numbers that
> live only in the live DB are flagged "verify against `unit_formations` table".

## Vocabulary (use these terms)

- **Turn** — one complete cycle of all alliances. Per-turn resources reset
  (`turn_number`).
- **Step** — wildspace only: 1/5 of a turn. Each alliance takes a step before the
  step advances. Heroes refresh **1 action per step**; a ship moves its step
  slice of the declared turn speed (`ship_step`).
- **Action** — a resource spent by a hero or unit. Use “action” only for this.
- **Card function** — an operation offered by a ship card (Fire, Load, Repair,
  Speed +/−, Trim MC, Ram). Pressing the button **uses a card function**.
- **Card step** — one of a card’s up to **5 function uses per turn**. Wildspace:
  at most one card step per global step. Atmosphere: all 5 are available during
  the turn. Fill/Empty station is free and does not spend a card step.
- **Alliance boundary** — the engine command `END_TURN`. The UI labels it **End
  Step** in wildspace and **End Turn** in atmosphere; it always advances the
  acting alliance.

---

## System map (start here)

```
                    ┌────────────────────────────────────────────────┐
   Browser          │ Next.js 14 app                                 │
 ┌──────────┐       │                                                │
 │ Lobby    │──────►│  /  (Scenario Map)                             │
 │ /unit-editor    │    useHexGrid  (canvas)                         │
 │ /map-editor      │    ScenarioMap  (orchestrator)                 │
 │ /ship-editor     │      ├─ useOverlay / useCanvasDraw (draw)      │
 └──────────┘       │      ├─ useGameEngine  (commands)              │
                    │      ├─ useSupabaseSync (units ↔ DB)           │
                    │      └─ useReplay (timeline)                   │
                    │                                                │
                    │  Pure rule libs: moveCost · unitCombat ·       │
                    │  unitMorale · formationRules · unitEffects ·   │
                    │  fogOfWar · routedRetreat · spellDamage · ...  │
                    └──────────────────┬─────────────────────────────┘
                                       │  REST + Realtime (ws)
                              ┌────────▼─────────┐
                              │  Supabase         │
                              │  Postgres + RLS   │
                              │  RPCs (SECURITY   │
                              │  DEFINER):        │
                              │  execute_command, │
                              │  undo/redo,       │
                              │  undo_state       │
                              └───────────────────┘
```

Two big ideas make the whole system coherent:

1. **One command = one `scenario_command_log` row** carrying sub-step field deltas.
   Every mutation (move, attack, formation, effect tick, end turn…) is a row;
   the server applies the deltas and the log update **in one transaction**
   (`execute_command`). Undo/redo soft-delete/restore rows. Replay is a pure
   function of the surviving rows. See `04-command-log-undo-redo.md`.
2. **Rules are data-driven + cached.** `unit_formations`, `admin_game_settings`
   (JSONB), `admin_role_access_rights`, `scenario_role_access_rights`,
   `unit_size_categories` are all
   lookup tables read through session caches; code fallbacks keep behavior
   correct before the first fetch. See `03-access-permissions.md`,
   `08-combat.md`, `14-editors.md`.

---

## Chapter index

| # | Chapter | What it explains | Key files (start here) |
|---|---|---|---|
| [00](00-universal-rules.md) | Universal rules & canonical homes | Where each cross-cutting rule/primitive lives (arcs, airborne, hostility, kill zone, charge); the anti-duplication map | `src/packages/primitives/lib/{hexGeometry,alliances}.ts`, `src/packages/movement/lib/{flying,formationRules}.ts`, `src/packages/morale/lib/unitMorale.ts`, `src/packages/combat/lib/chargeStance.ts` |
| [01](01-architecture.md) | Architecture & data flow | Routes, layout, the unit/command lifecycle, optimistic apply + realtime confirm, screenshot flow | `app/page.tsx`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/hooks/useSupabaseSync.ts` |
| [02](02-schema-and-migrations.md) | Schema & migrations | Every table + the 098 naming convention; migration 001→098 with **applied / awaiting-DB** status; RLS & RPC inventory | `supabase/migrations/*`, `src/types/gameProtocol.ts` |
| [03](03-access-permissions.md) | Access, roles & permissions | Global `user_profile`/`admin_role_access_rights`; per-scenario `scenario_role_access_rights` + `scenario_permissions.ts` gates | `src/packages/world/lib/scenarioPermissions.ts`, `src/hooks/useProfile.ts`, migrations 016/025/030/050/059/074 |
| [04](04-command-log-undo-redo.md) | Command log, undo/redo | Sub-steps, `apply_substeps`, chains, `seq`, undo/redo RPCs, soft delete, redo invalidation | `src/packages/infra/lib/commandLog.ts`, `src/packages/infra/lib/commandHistory.ts`, migration 051 |
| [05](05-realtime-concurrency.md) | Realtime & concurrency | Presence (lobby DM badge, `scenario_heartbeat_tracker`), broadcast channels, postgres_changes, polling fallbacks, shared registries, egress rules | `src/hooks/useScenarios.ts`, `useCommandLogRows.ts`, `useMessageSync.ts`, `useReplay.ts`, migrations 052/057/191 |
| [06](06-turn-system.md) | Turn system | Alliance cycle friendly→enemy→neutral, free play (turn 0), END_TURN resets, turn counter | `src/packages/world/lib/turnState.ts`, `src/hooks/useGameEngine.ts` |
| [07](07-movement-economy.md) | Movement economy | Reachable map (wedge/grey), 1-action = 1 pool, hero proration, terrain MP, formation multipliers, charge corridor | `src/packages/movement/lib/moveCost.ts`, `src/packages/movement/lib/formationCost.ts` |
| [08](08-combat.md) | Combat resolution | AGR, reach & simultaneity, arcs matrix, row/attack capacity, damage, hero split/caps, magic/heal, reactions | `src/packages/combat/lib/unitCombat.ts`, `units/unitStats.ts`, `movement/formationRules.ts`, `combat/spellDamage.ts`, `combat/archerReaction.ts` |
| [09](09-morale-routing-pursuit.md) | Morale, routing & pursuit | Threat rating & ratios, effective morale, rout trigger, retreat/rout-through, mandatory pursuit, rally | `src/packages/morale/lib/unitMorale.ts`, `morale/routedRetreat.ts`, `movement/formationCost.ts` |
| [10](10-temporary-effects.md) | Temporary effects | Buff/debuff/DoT semantics, ground zones, caster-activation clock, END_TURN fold-in | `src/packages/effects/lib/unitEffects.ts`, `src/packages/infra/lib/commandLog.ts`, migration 073 |
| [11](11-fog-of-war.md) | Fog of war & visibility | Graded reveal, darkvision, per-alliance view, attack gate, replay follow | `src/packages/world/lib/fogOfWar.ts`, `src/hooks/useCanvasDraw.ts`, migrations 071/072 |
| [12](12-replay.md) | Replay | Timeline from command log, co-watch, persisted cursor, replay overlay | `src/packages/infra/lib/commandHistory.ts`, `src/hooks/useReplay.ts`, `ReplayOverlay.tsx`, migrations 019/024/052 |
| [13](13-map-entities-terrain.md) | Maps, terrain & map_data | Reusable `maps`, terrain entry costs (0 MP free), snapshot into scenario, layered persistence | `src/packages/world/lib/mapEntities.ts`, `src/components/MapEditor/*`, migration 074 |
| [14](14-editors.md) | Editors & data mappers | Unit Editor, weapon CSV string, template/unit mappers, size/visual rules | `src/packages/infra/lib/templateMappers.ts`, `units/weaponParser.ts`, `src/components/UnitEditor.tsx` |
| [15](15-token-rendering.md) | Token rendering | Token anatomy, team shapes, dots/hearts/action badge, formation layouts, hero tokens, effect pips | `src/components/TokenRenderer/drawToken.ts`, `units/tokenUtils.ts` |
| [16](16-ship-builder.md) | Ship builder (Shipyard) + Ship Component Workshop | Mass-first stats, Ship Editor v2, UUID/name catalogs, optional components, weapon child list, card DT/crew/reinforcement, Ram slot filter, component editor | `src/packages/ships/lib/*`, `src/components/{ShipEditor,ShipRenderer,ComponentEditor}/*`, migrations 059/066–070/134–142 |
| [17](17-enemy-ai.md) | AI assist (enemy AI) | GM plotting tool: Basic planner, whole-activation routes, vacant-top locks, wall/rout rules, local-only preview overlay, execute-through-action-path, undo macro | `src/packages/ai/*`, `src/components/ScenarioMap/{AiPanel,aiTypes,useCanvasDraw}.ts(x)`, migration 076 |
| [18](18-map-structures.md) | Map structures | Structure templates (walls/spikes/gates/towers) + instances, door-first combat, tower auras, `range`/`enter_org_max`, gates, Shift-drop attacks + inspect tooltips | `src/types/structure.ts`, `src/packages/movement/lib/{structureTemplates,mapStructures}.ts`, `src/packages/combat/lib/structureCombat.ts`, `src/components/StructureEditor/*`, migrations 093–095 |
| [19](19-ui-panels-and-floating.md) | Left-panel tabs & floating UI | Tab registry standard; the portal-based `Floating` primitive every tooltip/menu must use (viewport-bound, measured, flip); draggable-modal clamping | `src/components/ScenarioMap/{LeftPanel,PanelsContainer,PanelSection,Floating,useTooltipClamp,UnitEditorModal}.tsx` |
| [20](20-halloween-siege.md) | Halloween Siege minigame | Shipped current scope: DM-authored weighted waves, Enemy-turn rim spawns, break/arm/cancel, public badge, completion toast, command-log PLACE spawns | `src/packages/world/lib/halloweenSiege.ts`, `src/components/ScenarioMap/HalloweenSiegeWindow.tsx`, `ScenarioMap.tsx`, migration 133 |
| [21](21-ship-runtime.md) | Spelljammer runtime | Scenario ship instances (`ship_spelljammer`), template snapshots, wildspace 5-step round + speed declaration, FP/MP/speed pools, MC facing gate, per-step action economy, SHIP command log | `src/packages/ships/lib/{shipRuntime,shipMoveCost}.ts`, `src/hooks/{useShips,useGameEngine}.ts`, migrations 151–157 |
| [22](22-content-ownership.md) | Content ownership | Creator-locked authoring content: `owner_id`, admin-only legacy/system rows, per-editor owner filter + read-only + Clone to edit | `src/packages/infra/lib/contentOwnership.ts`, `src/hooks/useContentOwnership.ts`, `src/components/shared/ContentOwnership.tsx`, migration 177 |
| — | [changelog](changelog.md) | Session history (newest first) | append-only |
| — | [outstanding](outstanding.md) | Forward-looking backlog / roadmap for next sessions | statuses: next / later / blocked |
| — | [legacy/HANDBOOK.md](legacy/HANDBOOK.md) | Archived pre-reorg technical doc | read for history only |

## Cross-cutting quick references

- **Weapon CSV string** (single source of truth for weapons on units): see
  `14-editors.md` → "weapon string format". `src/packages/units/lib/weaponParser.ts`.
- **Action types** (the command vocabulary): `ActionType` in
  `src/packages/infra/lib/commandLog.ts`.
- **Settings keys** (JSONB, editable by an admin in the Lobby → Settings):
  `infra/settingsCache.ts` fallbacks + migrations 041/042/047/049/053/060. The menu
  chapter for each rule cites the exact key.
- **Migration status** (which are applied vs awaiting the DB): `02` chapter
  table.
- **Permission matrix**: `docs/players/player-manual.md` §12 and
  `03-access-permissions.md`.

## How to add a feature (suggested order)

1. Read the affected rule chapter(s) and the newest changelog entries.
2. Change the pure lib + its test first (`src/packages/example/lib/x.ts` + `x.test.ts`).
3. Wire through `useGameEngine`/`useSupabaseSync` + the ScenarioMap action flow.
4. If a new field or table is needed, write a migration (see `02` for the
   pattern + the `unit_field_to_column` allowlist in `apply_substeps`).
5. Prepend a changelog entry describing the change with a Files line.
