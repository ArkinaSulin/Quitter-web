# QuiTTER Changelog

## Unified ranged distance, Phalanx/Shield Wall no-ranged rule, named roll-mode sources (2026-12-20)

**Files:** src/packages/combat/{lib/{verticalReach.ts,unitCombat.ts,meleeFallback.ts,archerReaction.ts},tests/{verticalReach.test.ts,archerReaction.test.ts,unitCombat.test.ts}}, src/packages/movement/{lib/formationRules.ts,tests/formationRules.test.ts}, src/packages/effects/lib/unitEffects.ts, src/packages/units/{lib/verboseMessages.ts,tests/verboseMessages.test.ts}, src/hooks/useMagicCast.ts, src/components/ScenarioMap/{ScenarioMap.tsx,ContextMenu.tsx,useCombatActions.ts,useReactionActions.ts,useOverlay.ts,useCastActions.ts}, supabase/migrations/211_phalanx_shield_wall_no_ranged.sql, docs/{dev/{00-universal-rules,02-schema-and-migrations,08-combat,changelog}.md,players/player-manual.md}

- **One vertical ranged-distance rule:** `rangedEffectiveDistance = max(1, horizontal + upHex - downHex)` where each 10 ft of elevation difference is 1 hex (up adds, down subtracts). Used for BOTH max reach and long-range band: shooting down can now extend maximum reach and remove disadvantage; shooting up can push a shot out of range or into disadvantage. Updated normal attacks, weapon reach checks, reactions, joined hero volley band, war-machine fire (target checks/overlay/range band), and magic ranged reach; range bonuses extend both `range` and `maxRange` for bows/thrown, magic and war machines. Reactions use effective distance against normal `range` only.
- **Phalanx and Shield Wall cannot use ranged weapons at all** (not even thrown daggers or javelins - no space to wield them). Added `formationAllowsRangedWeapons`, gated `canRangedTarget`, `canWeaponAttack`, attack flow, reactions, weapon menu, structure attacks and AI/pickers; migration 211 sets their `ranged_target_arcs = '{}'` (apply 211 in Supabase). Open Order / Close Order remain front-only 120deg cone; Scattered/Hero any arc; Routed none.
- **Named advantage/disadvantage sources:** `attackRollFlagSources` collects effect names; `combatRollMode` returns `advantageSources`/`disadvantageSources` and a `verboseTag` listing every source, including both sides of cancelled pairs (e.g. `[dis: long range + indirect shot]`, `[adv: High Ground | dis: Shaken + long range -> normal]`). Verbose attack, retaliation, hero-volley, reaction and war-machine bombardment lines carry the tag; barrier-face roll flags are named. Tests and docs updated.

## War machine unit lifecycle overhaul (2026-12-19)

**Files:** src/packages/units/{lib/{weaponParser.ts,unitShipAttack.ts},tests/{weaponParser.test.ts,unitShipAttack.test.ts}}, src/packages/morale/{lib/{unitMorale.ts,zocDisengage.ts},tests/zocDisengage.test.ts}, src/packages/combat/lib/archerReaction.ts, src/hooks/{useGameEngine.ts,useMagicCast.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ContextMenu.tsx,useCombatActions.ts,useReactionActions.ts,useMoveActions.ts,useOverlay.ts,useCastActions.ts,routeUnit.ts}, docs/{dev/{00-universal-rules,07-movement-economy,08-combat,changelog}.md,players/player-manual.md}

- **Deployed is a special Scattered state** (not a new formation row). Deploy costs 2 actions from any formation, is blocked in hostile ZoC, forces Scattered/org 0, and is documented as a readiness check (setup/pack-up takes days; the machine never moves).
- **Form split:** unit form cannot use war-machine weapons at all (drag/ship/structure/reaction/weapon picker gated by `canUnitUseWeapon`), uses normal movement/rotation (60deg 1 MP, 180deg allowed), and only gains Deploy. Deployed can only use its war-machine weapon through the token Fire button/5-step flow; normal drag attacks (all weapons), non-war-machine weapons, reactions (even with another ranged weapon), movement/charge/climb/withdraw and 60deg MP rotation are blocked; 60deg turn costs 2 actions; 180deg hidden; formation menu offers only Open Order/Scattered, and choosing either clears deployment with the existing formation-change cost.
- **Fire flow:** deployed Fire targets hostile units, ships, hex structures and destructible wall edges within the 60deg arc/range/minRange and spends only war-machine steps (no actions/attack-cap spend). Bombard, direct, ship and structure paths all use the 5-step state; hero joined-attack volley is disabled while deployed; hero aura bonus still applies. Removed the old hero "fire anyway" soft-confirm and old whole-turn 2-action war-machine gate.
- **ZoC:** `imposesKillZone` returns false for deployed war machines. A new automatic check (`deployedWarMachinesInHostileZoc`, including airborne vertical ZoC) scatters any deployed war machine in hostile ZoC for any reason, clears deployment, keeps load state, and logs one undoable command from the team owner/DM.
- **Rout:** `routeUnit` clears deployment and resets `warMachineState`/load steps to 0 for free before normal Routed/rout movement.
- Tests added for weapon gating, deploy blocker, turn cost, ship weapon indices and hostile-ZoC detection; docs updated with justification/example. No migration.

## Cancel charge/swoop refunds declaration when no movement (2026-12-19)

**Files:** src/packages/movement/{lib/moveCost.ts,tests/moveCost.test.ts}, src/hooks/useGameEngine.ts, src/components/ScenarioMap/useCombatActions.ts, docs/{dev/{00-universal-rules,08-combat,changelog}.md,players/player-manual.md}

- Declaring Charge! or Swoop! spends 1 action and adds the converted pool; cancelling before any charge movement (`chargeDistance === 0`) now refunds both. `performChargeEnd` with `dropOrg = false` restores 1 action and subtracts the converted pool (fly for an airborne swoop, move for a ground charge, hero at `maxMP/5`) via `chargeCancelRefund`; message reads `X cancelled its swoop/charge (action refunded)`. Same rule for units and heroes, charge and swoop.
- After moving (`chargeDistance > 0`), or on attack/AGR failure/charge-over/end-turn forfeit (`dropOrg = true` or engine forfeit), the action stays spent. Declaration and refund share `chargeDeclarationPool` so the amounts cannot drift. Tests and docs updated; no migration.

## Overlay preview boundary rims + stronger fills (2026-12-19)

**Files:** src/components/ScenarioMap/{overlayColors.ts,overlayColors.test.ts,useOverlay.ts,useOverlay.test.ts,ScenarioMap.tsx}, src/hooks/useHexGrid.ts, docs/dev/{07-movement-economy,19-ui-panels-and-floating,changelog}.md

- Every overlay fill now draws a boundary rim in `useHexGrid.ts`: a dark outer halo plus a bright inner stroke in the role's `OVERLAY_RIM` colour, along edges shared with a non-matching or empty neighbour. Higher-priority roles win shared edges (hazard/target > range/charge > movement). Extended weapon range (`rangeExtended`, `targetExtended`) uses a dashed rim; unknown fills fall back to white.
- Fill alphas raised modestly (range green 0.18 to 0.30, yellow 0.22 to 0.28, movement tiers and hazards slightly stronger) so movement and fire/range previews read on coloured maps.
- Inline overlay colours migrated into `OVERLAY` (`ownHex`, `freeMove`, `warMachineFire`, `retreatHover`); overlay tests now reference the theme constants and a new rim-theme test guards completeness. No migration.

## DM runtime card editor (right-click card) (2026-12-15)

**Files:** src/packages/ships/{lib/{shipCardEdit.ts,shipStats.ts,shipCombat.ts,shipStations.ts,cardSteps.ts},tests/shipCardEdit.test.ts,index.ts}, src/components/ScenarioMap/{ShipWindow.tsx,ShipCardEditModal.tsx,ScenarioMap.tsx}, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md

- DM can right-click any card (including weapons/0-crew cards) in the Ship Window and open **Edit card...**: edit this ship/card only (runtime `build.cardOverrides[cardKey]`), including name, boxes/tons, AC, DT, crew required, weapon damage/reload steps/current load progress/ranges/attacks/max targets/grapple/ram type/firing arcs, and box state (set destroyed count, Destroy card, Fix 1 box, Restore full card).
- DM box edits bypass repairing: clear `repairLockTurn`, no repairing lock; Restore full also clears jam. Save is one undoable/replayable `SHIP` command (`snapshot`, `boxState`, `cardState`, `reload`); non-DM menu unchanged. Tests added; no migration.

## Repair box restore via tonnage; repairing cards non-functional incl. Sail/Rudder/Bridge (2026-12-14)

**Files:** src/packages/ships/{lib/{shipRepair.ts,shipCombat.ts,shipAccess.ts,shipManning.ts,shipGround.ts},tests/{shipRepair.test.ts,shipCombat.test.ts}}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, docs/dev/{21,changelog}.md

- **Box restore:** new `restoreCardBox(boxState, cardKey, tons)` sets a fully destroyed card (0 intact boxes, even with over-stored destroyed counts) to 1 intact box; partial damage adds one box capped at tons. Repair lock is set only when a box was actually restored and the card has at least one intact box; failed checks leave it destroyed with no repairing state.
- **Repairing is not usable this turn:** repairing Helm/Bridge are ignored by ship-control/captain helpers; repairing Sail/Rudder count as 0 for `survivingSailRudder`/manning (a repaired 1.5t Rudder with 1 ton intact rounds up to 1 rudder next turn via ceil, 0 while repairing). Destroyed cards never show the repairing marker/Helm-under-repair note and their card functions read `Destroyed.`.
- Tests and docs updated; no migration.

## Spelljamming Helmsman action + cumulative Helm slots, Dodge removed, repairing marker fix (2026-12-14)

**Files:** src/packages/ships/{lib/{cardSteps.ts,shipCombat.ts},tests/cardSteps.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, src/components/ShipRenderer/{ShipComponentCard.tsx,ShipLayout.tsx}, docs/dev/{21,changelog}.md

- **Repairing marker fix:** repair-lock checks are unified on the active `cardState` lock (cleared at the turn boundary); locked-card lists and `Helm under repair` derive directly from cardState keys, and per-unit Helm/Bridge tonnage in `shipHitCards` uses the component's own mass. The `Repairing - usable next turn` card marker/tooltip and `Helm under repair` note now show for a repaired Helm.
- **Dodge button removed** from the Helm card (Dodge remains the automatic Helm check).
- **Spelljamming rule:** usable once per turn in both modes during the ship's own alliance step/turn (wildspace can alternatively use it in the step-0 declaration, which marks it used for that turn). Hero Helm costs 1 helmsman action + 1 Helm card step; NPC Helm requires a captain and costs 1 captain action + 1 Bridge card step + 1 Helm card step. Wildspace Helm use adjusts the current step budget like sail maxing. Dialog/tooltip/disabled titles updated with the rule and costs.
- **Cumulative Helm spell-slot counter:** `spellSlotsUsed` stored per Helm in `cardState`, preserved through all card-state updates, incremented on declaration (active Helm) and Helm casts; shown on the Helm card, tooltip, Ship Window, and dialog.
- Tests/changelog updated; no migration.

## Repairing cards: 5-step badge, non-functional repairing Helm, repairing marker (2026-12-14)

**Files:** src/packages/ships/{lib/{cardSteps.ts,shipAccess.ts},tests/{cardSteps.test.ts,shipAccess.test.ts}}, src/hooks/useGameEngine.ts, src/components/ScenarioMap/ShipWindow.tsx, src/components/ScenarioMap/ScenarioMap.tsx, src/components/ShipRenderer/{ShipComponentCard.tsx,ShipLayout.tsx}, docs/dev/{21,changelog}.md

- A repair-locked card's Ship Window badge reads **5/5** steps while repairing; all buttons stay disabled.
- A repairing Helm is treated as non-functional for ship control until next turn (`shipHasPilot`, `shipHelmOwner`, `shipHelmsmanHero`, viewer helm access); if no other Helm works the ship becomes helmless/drifts. Repair locks are cleared at the turn boundary (`clearRepairLocks`).
- Marker/tooltip/disabled titles say `Repairing - usable next turn`; repair message says `repairing - usable next turn`; Ship Window adds a `Helm under repair - usable next turn.` / cannot-be-steered note. Tests added; no migration.

## Helmless drift, repaired card re-destroyable, multi-line end-of-turn messages (2026-12-14)

**Files:** src/packages/ships/{lib/{shipDrift.ts,shipAutoLoad.ts},tests/shipDrift.test.ts,index.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,MessagesPanel.tsx}, src/hooks/useGameEngine.ts, docs/dev/{21,changelog}.md

- **Helmless drift (wildspace):** a helmless ship keeps its last facing/speed, cannot declare or turn, and is moved only by the DM along a straight line during its crew side's step using the last-speed 5-step split budget. Atmosphere helmless ships stop. Collisions: structure or speed-0/no-pilot ship uses a flat d20 DC 9 (9-20 = 60% collide, 1-8 miss and pass through); moving target ship uses its Helm dodge DC 15 (success = pass through, failure = no-Ram collision and stop); land units in a hex take collision damage and the drift continues. Unused drift blocks End Step with a DM forfeit confirm; hidden ships are skipped; Ship Window has a DM-only Stop drift (speed 0) button; helmless ships are excluded from speed declaration.
- **Repaired card:** documented/covered the rule that a repaired-from-destroyed card keeps its one restored box and remains a valid target, so it can be destroyed again while repair-locked.
- **End-of-turn message layout:** header, ship `auto-load:` heading, and indented auto-load event lines; `MessagesPanel` preserves indentation. Effect/damage lines are separate lines.
- Tests added for drift helpers. No migration.

## Ship repair targeting, repaired-card lockout, subtle destroyed X, end-of-step auto-load (2026-12-14)

**Files:** src/packages/ships/{lib/{cardSteps.ts,shipRuntime.ts,shipAutoLoad.ts},tests/{cardSteps.test.ts,shipRuntime.test.ts,shipAutoLoad.test.ts},index.ts}, src/components/ShipRenderer/{ShipComponentCard.tsx,ShipLayout.tsx}, src/components/ScenarioMap/{ShipWindow.tsx,ScenarioMap.tsx}, src/hooks/useGameEngine.ts, docs/dev/{21,changelog}.md

- **Destroyed-card X lines** now match the card border (1px `gray-600`; `slate-300` on reinforced cards) instead of the red 2.5px cross.
- **Repair HP only** on the Hull card works even while damaged components are highlighted: the Hull-card click passes the Hull key as an explicit HP-only choice instead of `null`, so the "Choose a damaged card..." prompt no longer appears.
- **Repaired-from-destroyed lockout:** a fully destroyed card restored by field repair is locked until the next turn, marked `Repaired - usable next turn` on the card, and its actions are hard-blocked (negative approval cannot bypass). Partial-damage repairs do not lock.
- **End-of-step/turn auto-load** for weapon cards whose side just ended: wildspace crew/DM weapons spend an unused card step for one reload step; a wildspace hero on the card auto-loads one step (1 action + card step) only when they spent zero actions that step; in atmosphere heroes spend all remaining actions and crew weapons all remaining card steps loading (full crew required, stopped when armed, skipped if destroyed/locked/ram). Runs inside `END_TURN` before the action cap/refresh; messages name the actor and resources, e.g. `Aria auto-loaded Ballista +2 (armed) - 2 actions`. Tests added; no migration.

## Ship-window visibility fixes + public destroyed-card marker (2026-12-14)
**Files:** src/packages/ships/{lib/shipAccess.ts,tests/shipAccess.test.ts}, src/components/ScenarioMap/ShipWindow.tsx, src/components/ShipRenderer/ShipLayout.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{21,changelog}.md

- **Hero visibility:** a player sees full detail (and full hero tooltips) on every
  card occupied by any of their heroes. `shipViewerAccess` now resolves a hero's
  card through the same fallback the Ship Window uses (station key, else Deck,
  else Cargo), so a hero with no station key no longer leaves their fallback card
  minimal and their own hero hidden. No special own-hero-on-hidden-card mode.
- **Public Deck heroes:** on a minimal Deck card every viewer now sees the Deck
  heroes as **icon + name only** (the token canvas without details; no tooltip,
  context menu, drag or card detail). Other minimal cards still show no hero
  tokens. A hero with no station key shown on the Deck counts as exposed for
  targeting/deck magic (`shipExposedDeckHeroes`).
- **Destroyed cards:** any card with 0 remaining boxes (Hull included) now draws
  a thin **X + dark tint** across the slot, visible to every viewer including the
  minimal name+boundary view and dry-dock previews (`damageBoxState` passed to
  `ShipLayout`). Destroyed cards no longer use the red crew-status tint, so
  "destroyed" is distinct from "functional card without/with partial crew (red)".
- Tests added for the Deck fallback visibility and null-station exposed hero. No
  migration.

## Deck area-magic verbose messages show dice and saves (2026-12-14)
**Files:** src/components/ScenarioMap/{deckMagic.ts,deckMagic.test.ts,useCastActions.ts,ScenarioMap.tsx}, docs/dev/{21,changelog}.md

- A deck area spell now records its **shared damage roll** (each marker's dice
  faces and base) and **each covered hero's save total -> damage** in verbose
  mode, e.g. `{16d10: 3,4,...} base 32 DC 15 -> Algleglex A 18->16, Flying fish
  B 9->32`. Plain messages are unchanged.
- `resolveDeckHeroDamage` returns the new `details` (per marker faces + saves)
  and `formatDeckMagicDetail` renders the verbose line; both the hero-cast deck
  path and the area ship-weapon-deck path use it. Multi-marker blasts are
  `;`-separated; no-save blasts print `Name damage`.
- Tests cover the recorded faces/saves and the saved/no-save formatting. No
  migration.

## Clearer occupied-hex message when a ship tries to ram an ally (2026-12-14)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md

- Dropping a ship onto a ship of the **same alliance** is refused (same-alliance
  ships are allies and cannot ram). The refusal now reads
  `That hex is occupied by a unit or ship of same alliance; you can pass through
  but not stop there.` instead of the generic occupied message, so the reason is
  obvious. The mechanic itself is unchanged. No migration.

## Crew moves are free on a card with a hero on it (2026-12-13)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md

- **Send Crew / Recall crew** (Fill/Empty station) is now **free** when a living
  hero is physically on the target card: no hero action and no Helm card step.
  This is the "local" case; the hero on the card is handling it directly.
- A helmsman working a **different card** is remote-controlling and still pays
  one action + one Helm card step, unchanged. Captain/DM free authority is
  unchanged.
- No rule change to the crew requirement itself and no migration.

## Hull and Cargo cards only flag partially manned stations (2026-12-13)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md

- Hull and Cargo are optional stations, so an **empty** station (no crew) and a
  **full** station now show the normal card status. A **partially crewed** Hull
  or Cargo card gets the red overlay instead; previously Cargo went red with no
  crew while Hull never flagged partial manning.
- Other card rules are unchanged (weapons red until fully crewed; sails/rudders
  red when unmanned, yellow when partial). No rule change and no migration.

## Jettison button moved onto the Cargo deck card (2026-12-13)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, src/components/ShipRenderer/{CargoManifest.tsx,CargoJettisonDialog.tsx}, docs/dev/{21,changelog}.md

- The **Jettison** button now sits among the Cargo card's deck functions instead
  of the cargo manifest header. It is enabled only when a jettison is currently
  legal, and its tooltip carries the blocking reason plus the Cargo crew count
  (`Cargo crew N/3`).
- The 1-ton picker moved into a small `CargoJettisonDialog`, opened from the
  Cargo card; the manifest block no longer has any jettison controls or the
  crew/jam status row (the jam still shows as the broken-gear icon on the card).
- No rule change and no migration.

## DM-exit screenshot fits all visible tokens, including ships (2026-12-13)
**Files:** src/components/ScenarioMap/{useCanvasDraw.ts,screenshotBounds.ts,screenshotBounds.test.ts}, docs/dev/{01,changelog}.md, AGENTS.md

- The screenshot fit bounds now use the new `screenshotBounds.ts` helper, which
  unions the **visible standalone unit tokens** (full token rectangles), visible
  **attached heroes** at their rendered host-relative positions, and visible
  **ships** as rotated image rectangles (keel height, image aspect, offset and
  readout margin). Previously only unit hex centres were used, so a spelljammer
  could sit outside the fitted screenshot.
- Deleted, boarded (`attachedToShipId`) and hidden tokens are excluded from the
  fit **and** from the screenshot, so the lobby image shows only visible content.
  The full grid is still the fallback when no visible token exists.
- The image preload now runs before the bounds calculation so ship aspect ratios
  are known. Live canvas rendering is unchanged.
- Tests: ship-only fit, unit + distant ship union, hidden/deleted/boarded
  exclusion, attached hero inclusion, padding and empty fallback. No migration.

## Cargo jettison, hidden cargo crew, space mines, shootable objects (2026-12-13)
**Files:** src/types/{ship.ts,gameProtocol.ts}, src/packages/ships/lib/{cargoManifest.ts,cargoDamage.ts,cardSteps.ts,shipCombat.ts}, src/packages/ships/tests/shipCombat.test.ts, src/components/ShipRenderer/{CargoManifest.tsx,ShipLayout.tsx,ShipComponentCard.tsx}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,MapInfoTooltip.tsx,useCanvasDraw.ts}, docs/dev/{21,changelog}.md, AGENTS.md

- Added the **Space mine** cargo category (1 mine = 1 ton) to the manifest picker
  and cargo formatting.
- Cargo now has **three hidden jettison-crew slots**, mirroring Hull: empty
  slots are invisible, assigned crew/heroes render, they do not count toward
  minimum crew, and Auto never fills them. Jettison requires **3 crew or 2 crew
  + a hero** on the Cargo card.
- Added the **Jettison** button and 1-ton picker. It spends one Cargo card step
  + one hero action + once per turn, using the normal payer home-card rule
  (Cargo hero = Cargo step; captain = Bridge + Cargo; helmsman = Helm + Cargo).
  No check.
- Jettisoned ordinary cargo merges into an intact floating-cargo object (100%
  salvage) with AC 15 / 10 HP. Jettisoned mines are separate objects, unarmed
  until the jettisoning ship leaves the hex. Destroyed-cargo mines are inert.
- Wildspace jettisons have a **10% jam** chance after ejecting. A broken-gear
  icon appears on the Cargo card; jettison is blocked. Component repair (DC 15,
  kit, once/turn) clears the jam as its repair box; dry dock clears jams free.
  Only jettison is blocked.
- Floating cargo/mines can be shot by **ship weapons** (AC 15 / 10 HP, no DT; a
  target picker when several share a hex). **Area magic auto-hits** directly and
  applies its damage. An armed mine destroyed by a shot detonates; an unarmed
  mine or ordinary cargo is destroyed harmlessly. Ordinary single-target hero/
  unit ranged attacks cannot target objects.
- Armed mines detonate when any ship enters/passes through their hex (no Helm
  dodge) or when destroyed: **16d10 to the ship in the hex only, DT-gated**, then
  removed. Cargo-hazard specs now support fixed dice (`dice: '16d10'`).
- No migration: `jammed`/`jettisonTurn` live in the existing `cardState` jsonb;
  object stats live in the existing `ground_effects` jsonb.

## Ram/collision rework: drop-only ram, DT gate, straight-line speed (2026-12-13)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, src/packages/ships/lib/shipCombat.ts, src/packages/ships/tests/shipCombat.test.ts, src/types/gameProtocol.ts, docs/dev/{21,changelog}.md, AGENTS.md

- **Ram is a ship drop.** The Ship Window Ram button/`shipRamMode` targeting
  flow is removed. Drag the attacking ship onto a hostile ship or a blocking
  structure in one of its two forward hexes. The attacker must have movement;
  the approach is spent. Cost: **1 helmsman action + Helm card step**, plus a
  **captain action + Bridge card step** when the helm is an NPC. **No Ram card
  step** is spent. Missing movement/action/step blocks with a clear message.
  The Ram weapon still supplies the ram type and damage cap.
- **Direction fixed.** Ram/push used `facingToward` (a facing index) as a
  `HEX_DIRS` direction index. It now uses `hexDirIndex(attacker, target)`, so
  `(-8,1)` ramming `(-9,2)` yields attacker `(-9,2)` and target `(-10,3)`.
  *Justification/example:* the old code stepped `(0,-1)` instead of `(-1,+1)`,
  shifting both ships the wrong way.
- **Damage thresholds everywhere.** Every ram and collision amount is DT-gated
  by the struck ship/structure (below DT = 0 damage and no destroyed box);
  units/heroes have no DT. Ram dice use the post-approach **straight-line
  distance since the last facing change**.
- **No-Ram collision.** A ship without a Ram weapon that drops on a hostile ship
  uses blunt-like geometry (attacker moves into the target's old hex, target
  pushed 2/3) and **both ships take half the roll**, DT-gated, with no lock.
  The same contest applies; a miss spends movement/action but deals no damage.
- **Structure ram.** No contest. With a Ram weapon the structure takes the full
  roll and the ship half; without one both take half. DT-gated. If the structure
  survives, the ship stops in the approach hex; if destroyed, the ship enters the
  structure hex. Structures never yield/push.
- **Collision dice/DT.** Pushed/shifted collisions now use
  `shipCollisionDamage` (half the ram dice count) instead of rolling full ram
  dice and halving. A rear push uses the pushed ship's straight-line distance
  since facing, not declared speed. Ships/structures gate by their DT;
  units/heroes take it in full.
- **Barrel collision.** Replaces `mass d speed` (80 t at speed 6 was `80d6`,
  about full HP) with the no-Ram collision roll (`shipCollisionDamage`) at the
  barrel hex using the ship's straight-line distance since facing. The ship's DT
  gates the damage; the barrel is destroyed after contact. Centralised as a
  cargo-hazard spec (`collision` now; a future space mine can use a `fixed`
  amount that bypasses DT).
- Tests: `shipCollisionDamage`/DT gate, cargo hazard spec. No migration.

## Unit-vs-ship verbose damage dice (2026-12-13)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Unit/hero weapon vs ship:** verbose mode now records each hit's damage dice
  faces (not only the plain "best N" / total). A hit below the damage threshold
  adds `7 damage {1d10: 7} deflected by damage threshold 15`; multi-attack
  weapons label each hit (`attack 2: ...`). This covers area-spell auto-hits
  (the old verbose output only said `(area spell auto-hit)`), single-target
  magic, War Machine and multi-attack weapons.
- **Ship weapon fire:** a **deflected** shot's verbose line now includes the
  damage faces (`shot 1: 7 damage {2d6: 3,4} deflected by damage threshold 15`)
  instead of only the total. Penetrating shots already listed the faces.
- Structure and wall attacks already showed their damage faces through
  `formatStructureAttackRolls`. Plain messages are unchanged. No rule change, no
  migration.

## Deck AoE window first draw, owner drag, portraits, overlap note (2026-12-13)
**Files:** src/components/ScenarioMap/{MagicCastModal.tsx,ScenarioMap.tsx,deckMagic.ts}, src/hooks/useMagicCast.ts, docs/dev/{08,21,changelog}.md, AGENTS.md

- **First draw fixed.** The magic window is rendered through `WindowFrame`, which
  returns `null` until its measured rect exists; the canvas therefore mounts on a
  later render while `MagicCastModal`'s draw effect had already run with a null
  ref. A stable callback ref plus a `canvasReady` flag now triggers the first draw
  when the canvas mounts. This fixes the deck window showing black until
  **Reset positions**, and the same latent bug in the single-target area window.
  No rule change.
- **Token-owner drag.** Before the first blast, the **Game Master may drag any
  deck marker**, and **each exposed hero's owning team may drag that hero's
  marker**. Positions stay synced through the magic-cast channel; **Reset
  positions** is Game Master only and positions lock after the first blast.
  *Justification:* when the DM plays as a side (`gmAsPlayer`) the old GM-only rule
  left the DM unable to arrange the line. *Example:* the blue player drags the
  blue deck hero's marker; the GM drags any marker; neither can move an
  opponent's marker.
- **Hero portraits.** Each compact deck marker now shows the hero's portrait
  (custom image, else race icon) inside the team ring with the team shape as a
  badge; the team shape remains the fallback when there is no image. Portrait
  URLs are added to the cast payload and preloaded with the shared image cache.
- **Overlap rule documented.** One marker is one attack/hit, so a target under
  two markers takes both (each marker's damage is added; deck heroes save against
  each marker's shared roll). Only multi-attack spells or war-machine
  bombardments can place multiple markers. The Magic Cast window now states
  "A target under two shapes is hit by both". *Example:* a `2x` area spell
  places two blasts; a unit or hero under both takes both rolls. No migration.

## Deck AoE window, single ship-deck picker, GM marker drag (2026-12-13)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useCombatActions.ts,useCastActions.ts,MagicCastModal.tsx,deckMagic.ts,deckMagic.test.ts}, src/hooks/useMagicCast.ts, docs/dev/{08,21,changelog}.md, AGENTS.md

- **One ship-deck window.** Dragging a hero or unit onto an enemy ship opens a
  single prompt with the weapon select, the upcast **Damage** field, and one
  target button per exposed deck hero plus **Attack ship**. The second weapon
  picker (`pendingAttackChoice`) is no longer opened for a deck target; clicking
  a hero resolves immediately with the chosen weapon and damage. The upcast
  applies to hero/unit casts at the ship hull and at deck heroes (ship-mounted
  weapons keep their authored damage). A single reaching spell weapon still opens
  the prompt so the upcast field is reachable; a mundane single-weapon shot fires
  directly. *Justification:* the old flow asked for the weapon twice and the
  second answer could differ from the first. *Example:* pick `(m) Burning hands`
  + `3d6`, then click `Attack Aria F` - that hero (and, for an area spell, every
  covered exposed hero) saves against `3d6`.
- **Caster AoE covers the whole deck.** A hero/unit damage area spell aimed at a
  deck target now opens the deck magic window with **every exposed deck hero**,
  not just the clicked hero. Each covered hero saves separately against the
  shared roll; the caster spends one action and each hero routs or is downed
  individually. *Example:* a 10-ft radius spell on a deck with four exposed
  heroes covers two; only those two save and take damage.
- **Compact line markers + Game Master drag.** The deck window draws each exposed
  hero as one compact team-coloured marker with its name below, in one stretched
  horizontal line (no per-hero token box) so all heroes fit on the one screen.
  The Game Master can drag the markers before the first blast; positions are
  broadcast through the magic-cast channel so the caster sees the same layout.
  **Reset positions** restores the automatic line; positions lock once the first
  blast marker is placed. *Justification:* four token boxes read as four separate
  screens, and the deck's physical spacing should decide who an area covers.
- Extracted the shared deck target/save/damage logic to
  `src/components/ScenarioMap/deckMagic.ts` (used by both ship weapons and caster
  spells) with unit tests for the shared roll, half-on-save, multi-marker
  accumulation and downed heroes. No migration.

## Deck heroes attack, exposed deck targets, deck magic window (2026-12-13)
**Files:** src/packages/ships/lib/shipAccess.ts, src/packages/combat/lib/{unitCombat,spellDamage}.ts, src/components/ScenarioMap/{ScenarioMap,useCombatActions,MagicCastModal}.tsx, src/components/ScenarioMap/routeUnit.ts, src/hooks/useMagicCast.ts, src/components/{ShipRenderer/ShipLayout,ScenarioMap/ShipWindow,ScenarioMap/ShipTooltip}.tsx, docs/dev/{08,21,changelog}.md, AGENTS.md

- A hero on a ship card attacks from the **ship's live hex/elevation** (the
  stored hero hex is stale). One hero action; no card step or reload. Dragging
  the hero token off the ship: enemy unit/hero -> ranged hero attack; enemy ship
  -> the hero's weapon vs the ship; **Shift + drop** -> wall/gate/tower attack;
  empty ground -> the existing disembark.
- Only living heroes on the **Deck card** are exposed. Station-card heroes stay
  concealed. A ship-target picker lists **Attack ship** plus one button per
  exposed deck hero whenever at least one is aboard. Grapple weapons never list
  heroes.
- Attacks against a deck hero are **ranged only**, get **+2 deck half cover**
  (max with other cover), and Hero formation gives no ranged retaliation. Ship
  weapons treat deck heroes as war-machine targets (unarmoured AC +2) and hit
  directly: no hull/components/crew and no DT. Downed deck heroes stay aboard.
- An area ship weapon aimed at a deck opens the magic window with **every
  exposed deck hero** in one horizontal line across the middle, in arrival
  order. Each covered hero makes its own save and takes the shared damage roll;
  no ship hull damage. Marks record covered hero ids for all clients.
- No migration.

## Ship ground shadow turns with facing (2026-12-13)
**Files:** src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{21,changelog}.md, AGENTS.md

- The atmosphere elevation-offset ship shadow is now drawn in the ship's rotated
  local frame at the ground hex: the ellipse is long along the keel and turns
  with facing (facing north = long north/south, short east/west). Previously it
  was a fixed east-west ellipse because it was drawn before the ship rotation
  and used the image width for both radii.
- The screenshot ship pass draws the same rotated shadow. No migration.

## DM-exit screenshot no longer double-draws tokens (2026-12-13)
**Files:** src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{01,changelog}.md, AGENTS.md

- The DM-exit screenshot now draws on a **dedicated offscreen canvas** instead
  of the live visible canvas. The old path awaited image loads on the live
  canvas; a live redraw during those awaits could repaint the current tokens at
  the map zoom, then the screenshot drew its fit-zoom tokens on top, producing
  two token layers at different scales.
- The live canvas is no longer resized or reset by the screenshot, so it keeps
  rendering normally. The fit-to-content framing is unchanged. No migration.

## Verbose ship fire: component roll and no-crew report (2026-12-13)
**Files:** src/packages/ships/lib/{shipCombat.ts,shipVerbose.ts}, src/packages/ships/tests/{shipCombat.test.ts,shipVerbose.test.ts}, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- Verbose ship fire now includes the **component selection roll** and the struck
  component’s total boxes: `component roll {1d<eligible boxes>: <roll>} ->
  <component> (<total boxes> boxes)`.
- The `max_targets` crew roll is no longer made when the struck component has no
  living crew; the verbose report says **no crew on target component** instead.
  When crew are present the `{1dN: roll} -> N crew hit` line is unchanged.
- Plain messages are unchanged. No migration.

## Ram consequences, pair locks, grapple weapons, new ram damage (2026-12-13)
**Files:** supabase/migrations/210_ship_locks.sql, src/packages/ships/lib/{shipRuntime.ts,shipLocks.ts,shipDamage.ts,shipCombat.ts,index.ts}, src/packages/ships/tests/{shipLocks.test.ts,shipDamage.test.ts,shipCombat.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,useCanvasDraw.ts}, src/packages/world/lib/placedShips.ts, src/types/ship.ts, src/components/ComponentEditor/ComponentFields.tsx, docs/dev/{02,16,21,changelog}.md, AGENTS.md

- **Ram damage rebalanced.** Piercing/Blunt now roll
  `min(floor(effectiveMass / 5), authored max dice) d
  (min(turnsSinceFacing x 2, authored max faces))`. The authored Damage field on
  a ram weapon is the cap (currently `16d10`). Target takes full, attacker half.
  *Example:* an 80-ton ship that travelled 5 hexes without turning rolls
  **16d10** (16 dice, 10 faces).
- **Piercing:** hit locks both ships (pair lock), both shift one hex in the
  attacker’s direction, and both have movement 0 for the ramming round. Gold
  anchor on both.
- **Blunt:** attacker movement 0 and moves one hex forward; the target is pushed
  2 hexes away (attacker lighter) or 3 (attacker equal/heavier). A front push
  reduces the target’s speed by the pushed distance, a rear push adds it
  (0–12, current round, step budgets rebuilt). No lock.
- **Collision:** a shifted/pushed ship stops at the first blocked hex; both it
  and the obstacle take collision damage at the shift/push speed (1 piercing,
  2/3 blunt; rear-pushed collisions use the pushed ship’s effective speed).
  Units/heroes/areas take it per troop; structures use their structure damage.
- **Miss:** no damage/push/speed loss; only the action, home-card step and Ram
  card step.
- **Pair locks.** `ship_spelljammer.locks` (migration 210) stores outgoing
  `{ targetShipId, kind: 'piercing' | 'grapple' }` edges; the target’s incoming
  locks are derived. A ship can have several. Locks persist until broken; a
  destroyed/deleted ship clears every lock involving it. A locked ship cannot
  move, turn or start a ram, but can be targeted by another ram and can still
  fire/load/repair.
- **Locked speed.** The ramming round sets the stopped ships’ movement to 0. In
  the next declaration they may declare a new speed; while locked they cannot
  move. In space each step’s allocation is lost as the step advances; in
  atmosphere the full pool is shown with no deduction and can be used as soon as
  the lock is broken. End of step 5 loses the leftover as normal.
- **Disengage.** The Helm card replaces Dodge with **Disengage**. A target or a
  piercing locker releasing its own lock spends 1 action + Helm card step (failed
  still spent), rolls `max(Wis, Int) + PB + CrewSkill` vs `8 + the highest helm
  check among all ships it is locked to`, and on success removes all incoming
  locks plus its own non-grapple outgoing locks (outgoing grapple locks are
  kept; other locks unaffected). A grappler can release its outgoing grapple
  free; the DM can remove any outgoing lock free.
- **Grapple weapon (not a Ram type).** The existing `grapple` flag on a normal
  ship weapon is active: Command/Helm load and fire only, no crew on the card,
  authored fixed damage (currently `4d10`) to the target only. On a ship hit that
  penetrates the target’s damage threshold, both ships lock (same locked-speed
  rules, anchors). The Ram type list stays None / Piercing / Blunt.
- **Ram cards no longer show Fire/Load/Command/Helm**; only the Ram action.
  Grapple weapon cards show Command/Helm Fire/Load only.
- **Messages** describe the ram contest, damage, self-damage, lock, shift/push,
  collisions, speed/pool changes, disengage rolls and releases; verbose adds the
  dice.
- **Apply 210 in Supabase.**

## Ram payer/home-card step, one ship action per hero per step, uncapped facing distance (2026-12-12)
**Files:** src/packages/ships/lib/{shipAccess.ts,shipMoveCost.ts}, src/packages/ships/tests/{shipAccess.test.ts,shipMoveCost.test.ts}, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Ram payer is helm-first.** New `shipRamPayer`: the living helm hero, else a
  living captain through a living NPC helm, else no hero payer (DM). A helmsman
  now pays the ram action instead of the captain when both are aboard.
- **Home-card step enforced for ram, sail maxing, rudder trim and hull repair.**
  The payer's home card (Helm for the helmsman, Bridge for the captain through an
  NPC helm) now spends its step in addition to the controlled card's step. A hero
  can therefore take at most one ship-card action per step. A captain who already
  spent the Bridge step on a command bonus can no longer also ram that step; the
  Ram button disables with the reason. Negative-action approval does not bypass
  the home step. Fire/load/command-load already followed this rule.
- **The facing-distance counter is no longer capped at MC.** It tracks the true
  hexes since the last turn; MC only gates when a turn is legal. The token now
  reads `4/3`, `5/3`, etc. and the ram rolls d4/d5 instead of capping at d3.
- No migration.

## Speed declaration panel closes on success (2026-12-12)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- Clicking **Declare** in the speed panel now closes it once the command is
  accepted. Failed declarations (invalid speed, below minimum, permission) keep
  the panel open and show the error. The DM's declaration list stays open and
  updates. No migration.

## Speed declaration: no spell slots past the 0/12 clamp (2026-12-12)
**Files:** src/packages/ships/lib/shipMoveCost.ts, src/packages/ships/tests/shipMoveCost.test.ts, src/components/ScenarioMap/SpeedDeclarationPanel.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- Spell-bought hexes are capped to the **useful** range before pricing: negative
  hexes stop at the declared-speed floor of 0 and positive hexes at the 12 cap.
  The spell-slot count no longer keeps growing when the declared speed is already
  clamped (e.g. previous 5, no accel: the field stops at -5 and costs 5 x the
  mass factor, not 12). The panel field and the submitted `extraHexes` use the
  same useful value.

## Declaration step: hidden unspent movement + player declaration popup (2026-12-12)
**Files:** src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap,useCanvasDraw,ShipDeclarationWindow,TopBar}.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **The step-0 ship token no longer leaks the declared speed.** Its first
  readout is now `- / last round speed` (`-/-` when the ship has never declared)
  instead of `unspent/last speed`. `unspent` came from the step budget rebuilt
  from the secret new speed; it is hidden during the declaration step.
- **Players now get the declaration popup.** The declaration window auto-opens
  at step 0 for whichever viewer still has a missing declaration: the DM sees
  every eligible ship, a player sees only their own ships and their own declared
  values. The top-bar **Declarations** button is available to both and reopens
  the list. The manual Ship Window speed link remains.

## Wildspace declaration step, hero action caps, card-step loss, serial names (2026-12-12)
**Files:** supabase/migrations/209_ship_declaration_step.sql, src/packages/ships/lib/{shipDeclaration.ts,cardSteps.ts,shipRuntime.ts,shipAccess.ts}, src/packages/world/lib/turnState.ts, src/hooks/{useGameEngine.ts,useScenarios.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,SpeedDeclarationPanel.tsx,ShipDeclarationWindow.tsx,ShipTooltip.tsx,TopBar.tsx,shipLabels.ts}, docs/dev/{21,changelog}.md, docs/players/player-manual.md, AGENTS.md

- **Step 0/5 declaration phase (space only).** `ship_step` now allows 0
  (migration 209). A round runs Declaration 0 -> steps 1..5; free play enters 0
  and step 5 -> 0 opens the next round. `turn_number` increments at 5 -> 0; only
  the DM's **End Declaration** moves 0 -> 1 (no second increment). Step 0 is
  alliance-less and declaration-only: players may only declare; movement,
  attacks, card functions and crew changes are blocked; the DM may still add or
  delete units/ships. Temporary effects tick at 0 -> 1, not 5 -> 0.
- **Hidden, multi-ship declaration.** The DM gets a declaration window listing
  every ship (auto-opens at step 0 for hero-less ships; the top-bar
  **Declarations** button reopens it). Public surfaces show last round's speed
  (or "No previous speed") until 1/5. The DM sees a declared value only for
  hero-less ships or ships in the DM's own alliance; otherwise "Assigned
  (hidden)". The DM can set any ship from the Ship Window speed link (the panel
  starts from last speed, so it does not leak the hidden value). **End
  Declaration** refuses until every non-hidden/non-deleted/non-destroyed ship is
  assigned and names the missing ones. The broadcast message never carries the
  hidden speed.
- **First declaration.** A ship with `declared_round = 0` has no previous speed:
  any integer 0..12 is legal (no acceleration limit). Later rounds use
  `last ± free acceleration ± spell hexes`.
- **Hero actions (space only).** Ship-board heroes refresh to the full
  `hero_actions_per_turn` (5) once at their own step 1 and keep the remainder
  through steps 2..5. Off-ship heroes keep 1 action per step. At the end of each
  alliance step that alliance's heroes are capped at `5 - step` (unused lost;
  step 5 leaves 0). This is a 5-action round budget for ship heroes, paced by the
  cap.
- **Ship card steps are use-it-or-lose-it (space only).** At step N a card may
  have at most `5 - (N - 1)` steps left; no card actions at step 0. Atmosphere
  is unchanged (all five in the turn).
- **Ship names in the declaration UI.** The single panel now uses the
  serial-bearing display name (`Gunboat E`, shared `shipDisplayName` helper),
  not the bare type.
- **The old step-1 auto-popup is gone** (the DM declaration window replaces it);
  hero ships are declared manually by their players through the speed link.
- **Apply 209 in Supabase.**

## Ship weapon payer buttons + honest per-step card state (2026-12-12)
**Files:** src/types/gameProtocol.ts, src/hooks/useMagicCast.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **One button per payer.** A weapon card exposes `Load`/`Fire` (heroes on the
  card), `Command Load`/`Command Fire` (captain on the Bridge, with the Cha DC 15
  waive), `Helm Load`/`Helm Fire` (helmsman, plain action + Helm step, no check),
  and a DM-only `Load`/`Fire` at the weapon step when no living hero is anywhere
  aboard (crew stand in for the hero). Buttons no longer silently borrow another
  payer's action.
- **Precedence.** A same-team hero on the card disables Command/Helm. A
  different-team weapon hero and the ship side coexist. Captain and helmsman
  buttons are both shown (no priority), each disabled for a viewer who cannot
  spend that hero's action.
- **Card-step presentation.** The badge keeps showing the turn total (5); the
  per-ship-step limit is a separate gate. An unavailable card now says "This card
  already acted this ship step; it can act again next step (N left this turn)."
  instead of the false "No card step left this turn", and re-enables next step.
  `Captain Load` gates on the per-step ledger rather than the reload remainder.
- **Payer routing through resolution.** Fire/area-cast resolution carries the
  payer, so a `Command` shot spends the captain's action and the Bridge step, a
  `Helm` shot the helmsman's and the Helm step. Missing actions still support
  negative-action approval (logged). The old GM no-captain Captain Load
  crew-Captaincy Bridge check is superseded by the crew `Load`/`Fire`.
- No migration (engine/UI only).

## GM Captain Load Bridge step + wildspace grounding fix (2026-12-12)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **GM Captain Load** (no captain) now uses a functional Bridge card as the home
  step: the best crew Captaincy-Cha roll (`Cha + PB + CrewSkill − 5` vs DC 15)
  **waives the Bridge step on success and spends it on failure**; no Bridge card
  means no Bridge step. The load always succeeds and always spends the weapon
  card step. The message says whether the Bridge step was waived/spent.
- **Grounding is atmosphere-only**: in wildspace a ship is never "grounded" for
  sail/rudder rules, so **Speed +/-** and **Trim MC** stay available even though
  `elevation` stays 0 in space (the UI and both handlers had treated it as
  grounded).

## Lobby build badge (2026-12-12)
**Files:** next.config.mjs, next.config.ts, src/components/Lobby.tsx, docs/dev/{01,changelog}.md, AGENTS.md

- The lobby title banner shows `build <short SHA>` in its lower-left corner
  (click to reload, tooltip = full SHA and build time). The value is inlined by
  Next from `VERCEL_GIT_COMMIT_SHA`; locally it reads `build dev`. This makes it
  obvious whether the latest Vercel deployment is the one loaded.

## Captain per-step load order; auto-load removed (2026-12-11)
**Files:** src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/hooks/useGameEngine.ts, src/packages/ships/{lib/shipCombat.ts,tests/shipCombat.test.ts}, docs/dev/{21,outstanding,changelog}.md, AGENTS.md

- **Captain Load issues one reload step** (was a batch of up to 5):
  1 captain action + 1 Bridge step + 1 weapon card step. The Cha check
  (`Cha + PB − 5` vs DC 15) still restores the captain action **and** the Bridge
  step on success; on failure both are spent. A reload-1 ballista is one order by
  design; a mangonel takes three.
- **All automatic loading is removed**: no crew batch at the turn/step start, no
  `Auto` button, no captain batch. Loading now only happens through a hero on the
  card (`Load`, 1 action + 1 card step per step) or the captain's one-step order.
- **Best in ship skill** now lists two Captaincy rows: **Captaincy-Int (Bridge)**
  (Command bonus) and **Captaincy-Cha (Bridge)** (load-order check).
- No migration; the removed auto-load was client/engine only. `planShipWeaponAutoLoad`
  and its tests are deleted.

## Ship HP bar, ground/roof/air ship occupancy, hidden-token rules, ship sight (2026-12-11)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts}, src/packages/world/lib/{placedShips.ts,mapGeometry.ts}, src/packages/movement/lib/{flying.ts,mapStructures.ts}, docs/dev/{03,11,21,changelog}.md, AGENTS.md

- **Ship hull HP bar** under the two readouts on the ship token (green > 60%,
  amber 30-60%, red below), scaled with the token.
- **Ship occupancy now follows the unit ground/roof/air rule** instead of
  "any unit or ship blocks": a grounded/roofed ship is blocked only by tokens on
  that same surface; an airborne ship shares the single air slot. Boarded heroes
  no longer count (they were the invisible blocker).
- **Hidden tokens do not interact at all** (no occupancy, collision, threat or
  ship obstacles). Fogged tokens still occupy - fog masks sight, not presence.
- **Crewed ships reveal fog of war**: a living, non-hidden ship whose Helm has a
  pilot/crew is a sight source (operating alliance, base sight + best boarded
  hero darkvision). Hidden/destroyed/unpiloted ships reveal nothing.
- **Undo crash guard**: `structureSurfaceAt` accepts a null hex (returns 0) and
  the open Ship Window requires a hex, fixing the `null.q` TypeError seen while
  undoing a ship drop.
- No migration.

## Ship speed/MC readouts, spelljamming, clearer drops, hero-token layering (2026-12-11)
**Files:** supabase/migrations/208_ship_speed_bonus.sql, src/packages/ships/{lib/shipRuntime.ts,lib/shipGround.ts}, src/packages/world/lib/placedShips.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow,SpeedDeclarationPanel,useCanvasDraw}.tsx, src/components/ShipRenderer/ShipComponentCard.tsx, docs/dev/{02,21,changelog}.md, AGENTS.md

- **Sail maxing now really changes speed.** Success adds ±1 to a new turn-scoped
  `speedBonus` (the same pattern as `mcReduction`) and still shifts the current
  wildspace step budget. The Ship Window speed reads `base +1` in green; the
  atmospheric FP pool max grows; the MC band uses the effective speed. Cleared
  when the turn number advances.
- **Spelljamming button (atmosphere, once per turn).** The Helm card gains
  **Spelljamming** with a ± hex dialog and the live slot cost
  (`spellSlotCostForHexes`, the same formula as the declaration, now also shown
  in the declaration panel). It writes the same `speedBonus` channel and logs
  "spends N spell slots" - soft-tracked, no new resource field. Wildspace keeps
  the declaration path.
- **MC and token readout.** The Ship Window MC row shows the effective MC (after
  rudder trim) with a green `-N`; the ship token's second line is now
  `hexes travelled since facing / effective MC`, green when a turn is legal. The
  speed line turns green while a speed bonus is active.
- **Ship drop refusals name the reason** instead of the generic "not a legal
  destination": occupied (pass-through but no stop), blocking structure, or
  beyond the step/remaining movement.
- **Card action buttons stay above hero tokens** (`relative z-30` on the action
  rows), so a Large hero no longer covers them; no token-size change.
- **Apply 208 in Supabase.**

## Ship card actions without a hero, rule-based turn gate, per-side pool refill (2026-12-11)
**Files:** src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, src/hooks/useGameEngine.ts, docs/dev/{21,changelog}.md, AGENTS.md

- **DM operates any card without a hero.** The effective GM may fire, load,
  crew auto-load, max sails, trim the rudder, repair and ram with no hero on the
  card/captain/helmsman; no hero action is spent (there is none). Crew rules are
  unchanged (full crew to load, crew present, 3 on the Hull), skill checks use the
  best crew skill on the card, card steps/reload/repair kit still apply, command
  bonus stays captain-only and ram still needs a target.
- **Turn gate is rule-based for everyone.** The weapon/card action gate now
  follows the **ship's operating side** (helm hero, else same-alliance bridge
  hero, else crew team), never the viewer: the DM no longer auto-bypasses it, and
  `canControlShip` for the DM also requires the ship's alliance turn (free play
  exempt).
- **Pool refill bug fixed.** `mpSpent`/`fpSpent` used to clear at the round
  boundary (always the first alliance's turn), so a yellow-crewed ship refilled
  on the blue turn. They now clear when the **ship's own alliance turn begins**,
  the same mechanic as unit/hero pools; ownerless ships fall back to the round
  boundary.
- Only client logic changed; no migration. `bestShipActorBonus` already reads
  crew skill, so no skill-rule change.

## Ship Editor: readable number fields and wider weapon names (2026-12-11)
**Files:** app/globals.css, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{16,changelog}.md, AGENTS.md

- **Number-field rule:** `.ship-num-input` is **3rem** including the enlarged
  spinner and 1-2 digits; a documented `wide` variant (4.5rem) is used only for
  the two authored fields that can reach three digits (total mass, damage
  threshold). Composition Input cells cap at 3rem, and the dry dock uses the
  same builder.
- **Weapon rows:** the amount column is 3rem (right edge fixed, shrinks from the
  left so the freed width goes to the name), the cost slack shrank to 3.75rem,
  and arrows/remove tightened.

## Ship Editor: wider weapon names, no duplicate direction, no roster dots (2026-12-11)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/{16,changelog}.md, AGENTS.md

- The weapon child rows no longer repeat the deck **direction** computed from the
  layout. The layout already shows where each weapon sits, so the column was
  redundant; removing it lets the weapon-name select take the freed width. No
  stored data changes (`deckDirection` is still used by the runtime cards).
- The row of crew **circles** above the ship roster is gone; the roster table
  itself (with counts and Min/Full in the header) remains.

## Dry-dock editing requests, persistent draft, DM approval (2026-12-10)
**Files:** supabase/migrations/206_dry_dock_requests_draft.sql, src/components/ScenarioMap/{DryDockWindow.tsx,ScenarioMap.tsx,PlayerPanel.tsx}, src/components/ShipEditor/ShipEditor.tsx, src/hooks/{useCampaignShips.ts,useParticipantNames.ts,useReplay.ts}, src/packages/ships/{lib/campaignShips.ts,tests/campaignShips.test.ts}, src/packages/infra/{lib/replayState.ts,tests/replayState.test.ts,index.ts}, docs/dev/{02,03,12,21,changelog}.md, docs/players/campaign-ships.md, AGENTS.md

- **Editor requests instead of take-overs.** The participant buttons showed a
  sliced user id instead of a name; they now use the global display name (shared
  `useParticipantNames`, also used by the player roster). Only the lease holder
  edits. A player clicks their own name to **request** the editor; the editor gets
  a Pass / Not now prompt immediately, "Not now" leaves a raised hand, the
  requester can cancel, one request at a time. The DM takes the lease directly
  (clicking their own name force-takes and clears the request). The Force release
  button is gone; the lease and request clear when the dry dock ends.
- **Refits are autosaved drafts.** Edits (trailing 2 s, hard 4 s cap) go to an
  unpublished `ship_campaign_draft` table; `ship_campaign.draft_version` is the
  small Realtime signal, so the template never rides the published runtime row.
  The draft survives reloads, disconnects, hand-offs and closing the dry dock.
  Every open window gets a **live feed** by signal + pull: non-editors refetch the
  template when `draft_version` moves (coalesced 1 s, visible tabs only, applied in
  place through `ShipEditor.syncTemplate`). A boolean dirty flag was rejected: the
  version already is the dirty signal and pulls are the only transfer. Only the DM
  resolves the draft from the left panel: **Approve as new version** (default),
  **Approve over current** (confirm), **Deny** (takes the lease, discards). The
  footer Save controls are removed; approval always reads the server draft.
- **Migration 206** adds `edit_request_user_id`/`edit_request_at`/`draft_version`
  /`draft_updated_by`/`draft_updated_at` plus the `ship_campaign_draft` table and
  the request/cancel/pass/save-draft/clear-draft RPCs. `acquire` clears the
  request; `release` keeps the draft. **Apply 206 in Supabase.**
- **Replay persistence no longer surprises.** `useReplay` only auto-enters a
  persisted replay when `scenario_replay_state.updated_at` is fresh (2-hour TTL,
  `isReplayStateFresh`), so a row left by an earlier session no longer re-opens a
  scenario read-only. No clear-on-exit (a disconnect is not an exit).
- **Trusted-table principle documented** in `docs/dev/03`: most interaction rules
  are soft-gated by design; servers gate data integrity, not intent.

## Attached hero damage credited in Scenario Statistics (2026-12-09)
**Files:** src/packages/combat/{lib/damageStages.ts,tests/damageStages.test.ts,index.ts}, src/components/ScenarioMap/useCombatActions.ts, src/packages/battle/tests/battleStats.test.ts, docs/dev/{08,changelog}.md, AGENTS.md

- **Symptom:** a hero attached in front of a mounted unit joined its melee
  attack, but Scenario Statistics credited the host's row with the **combined**
  damage (the hero's row showed 0), and when an attacker hit an attached hero the
  attacker got **no** kill credit at all.
- **Cause:** the attack wrote one `DAMAGE` sub-step for the target unit with
  `killerUnitId` = the host, even though `firstStrikeDamage`/`retaliationDamage`
  already included the attached hero's share; and the sub-step for damage dealt
  to an attached hero had no `payload` at all.
- **Fix:** `combat/lib/damageStages.ts` (`stageDamage`) chains the host's and the
  hero's shares (`A->B`, `B->C`) with the same `ceil(HP / troopHp)` troop ladder,
  and `useCombatActions` writes one `DAMAGE` sub-step per killer on both strike
  directions (defender unit and attached hero, first strike and retaliation), each
  with its own `{ killerUnitId, victimLevel }`. Attached-hero damage now carries
  the attacker's payload. The staged final HP/troops are identical to the previous
  single hit; only attribution changed. A hero attacking on its own (rider) is
  untouched and was already correct.
- Tests: `stageDamage` cases (single/chained shares, boundary crossing, explicit
  start troops, clamping) and a `battleStats` case proving two chained sub-steps
  credit each killer its troops and HP.

## Client request-failure counter + replay creator fallback (2026-12-09)
**Files:** src/packages/infra/{lib/requestFailures.ts,lib/supabaseClient.ts,index.ts,tests/requestFailures.test.ts}, supabase/migrations/205_replay_state_creator_write.sql, docs/dev/{02,05,12,changelog}.md, AGENTS.md

- **Request-failure counter:** `installRequestFailureCounter` wraps
  `window.fetch` once before the Supabase client is created and counts every
  non-2xx response to the project origin, grouped by pathname. A throttled
  `console.warn` (once a minute) prints the session summary, and
  `window.__quitterRequests.summary()/reset()` expose it manually. It never
  throws and ignores 3xx/aborted requests. This makes the next "most requests
  failed" report measurable on the client instead of inferred from a dashboard.
- **Replay creator fallback (205):** `scenario_replay_state` SELECT/INSERT/UPDATE
  now also accept `scenarios.creator_id`, because the creator-as-GM participant
  insert is best-effort in `createScenario`. A creator without that row can still
  drive replay. **Apply 205 in Supabase.**

## Tighten `units` row access (2026-12-09)
**Files:** supabase/migrations/204_units_participant_rls.sql, docs/dev/{02,03,outstanding,changelog}.md, AGENTS.md

- `units` never had a migration-created table or policies: the four policies on
  the live project (`Public select/insert/update/delete`, `roles = {public}`,
  `using true`) were made by hand in the dashboard during the first prototype
  (July 2026, before migration 001). Any signed-in user could read, rewrite or
  delete units in any scenario.
- Migration 204 replaces them with participant-scoped rules:
  `units_select_participant` (any `scenario_participants` row for the scenario),
  `units_insert_gm` and `units_delete_gm` (`role = 'GM'`, the same predicate
  `execute_command` uses for `is_gm`). **No UPDATE policy** - the client has no
  direct unit update; every other write is a `SECURITY DEFINER` RPC. RLS is
  explicitly enabled. The comparisons cast to `::text` because
  `units.scenario_id` is text while `scenario_participants.scenario_id` is uuid
  (a plain `=` fails with `operator does not exist: uuid = text`).
- Removed from `docs/dev/outstanding.md`. **Apply 204 in Supabase.**

## Fix killed units "flashing back" on other clients (2026-12-09)
**Files:** src/packages/units/{lib/unitRefresh.ts,tests/unitRefresh.test.ts}, src/hooks/{useSupabaseSync.ts,useReplay.ts}, supabase/migrations/203_publish_scenario_team_alliance.sql, docs/dev/{02,05,12,changelog}.md, AGENTS.md

- **Symptom:** a destroyed unit vanished and reappeared alive on some players
  (others stayed correct), it kept a non-zero HP, and only a page reload matched
  the database. The actor's client usually looked right.
- **Cause:** the server writes one `UPDATE` per changed field, all stamped with
  the same `command_seq` and the same `now()`. A remote client applies the first
  realtime event of the command and drops the rest, so it can land on an
  intermediate row (the HP change is a later field). The post-command refetch
  that would have repaired it was discarded by the wall-clock revision guard
  (every event bumped it, including the dropped ones), and the delta catch-up
  could never recover it because it queried `updated_at >` the watermark while
  every row of the command shares that exact timestamp.
- **Fix:** `command_seq` is now the only merge authority.
  `mergeRefreshedUnits` accepts an **equal** stamp (the final row of a command
  the client already knows) and rejects only an older one; the revision counter
  is gone. `syncUnitDeltas` queries `updated_at >=` the watermark, so a row that
  sits exactly on it is re-read (idempotent by seq). The realtime handler no
  longer bumps anything for dropped events, and the per-event `console.log` of
  the full row is removed.
- **Replay 403s:** `scenario_replay_state` showed 768 `403`s in one 20-minute
  replay session (the live-log investigation that found this). `useReplay` now
  persists only from the client that is currently driving (local seek/play/
  pause/mode set `controllerId`) and stops after a `42501` permission denial
  instead of retrying on every cursor tick.
- **Migration 203:** re-publishes `scenario_team_alliance` to
  `supabase_realtime` (missing on the live project, so its subscription never
  fired and alliance changes waited for the 30 s poll). **Apply 203 in Supabase.**
- RLS `units` policies are still the permissive `Public *`/`true` set; tightening
  them is recorded as a follow-up, not changed here.

## Land war-machine crew targets + shape-aware magic crew rules (2026-12-07)
**Files:** src/packages/units/{lib/unitShipAttack.ts,lib/weaponParser.ts,tests/unitShipAttack.test.ts,tests/weaponParser.test.ts}, src/packages/infra/{lib/weaponMappers.ts,tests/weaponMappers.test.ts}, src/components/WeaponEditor/WeaponFields.tsx, src/components/ScenarioMap/ScenarioMap.tsx, src/components/ComponentEditor/ComponentEditor.tsx, supabase/migrations/201_land_warmachine_max_targets.sql, docs/dev/{02,08,14,16,21,changelog}.md, AGENTS.md

- **One war-machine crew rule for land and ship.** `max_targets` is now authored
  on the unit weapon too (`unit_weapons.max_targets`, optional in the 22nd
  `weapon_string` field) and is the only crew-target ceiling rolled `1..N` on a
  penetrating hit. Seeded by name: Ballista 1, Mangonel/Catapult 3, Trebuchet 5,
  other war machine 1 (ship rows the same; new ship weapons default 1). The Unit
  Weapon Editor shows the editable field only for War Machine class; the library
  mapper writes `NULL` for every other class.
- **Magic keeps a separate derived rule** so new spells need no authoring:
  line = 1; circle <= 5 ft / cube-cone <= 10 ft = 1; circle <= 10 ft /
  cube-cone <= 20 ft = 3; larger = 5. `unitAreaCrewTargets` now takes the shape.
  Huge+ units keep their fixed 1.
- Migration 201 also rewrites stored `units`/`unit_templates` weapon strings for
  war-machine entries; all other entries are untouched.

## Scenario setting: atmospheric ship altitude offset (2026-12-07)
**Files:** src/types/gameProtocol.ts, src/hooks/{useScenarios.ts,useHexGrid.ts}, src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts}, supabase/migrations/202_ship_atmosphere_offset.sql, docs/dev/{02,21,changelog}.md, AGENTS.md

- Adds a GM **Spelljammer** setting, **Show ship altitude offset in atmosphere**
  (`scenarios.ship_atmosphere_offset`, default true). When off, airborne
  atmosphere ships render centred on their hex with no flying offset or ground
  shadow, keep their above-ground draw order, and their whole-hex hit box stays
  at the centre. Wildspace is unaffected.

## Shared campaign dry dock on every player screen (2026-12-06)
**Files:** src/hooks/useCampaignShips.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md, docs/players/campaign-ships.md, AGENTS.md

- **Cause:** campaign rows were loaded only with `.eq('owner_id', currentUser.id)`.
  The DM's `dryDockOpen` ship flag reached every client, but non-owners had no
  `ship_campaign` row, so `dryDockCampaign` stayed null, the window did not
  render, and the table was locked with no dry dock visible.
- **Fix:** the active dry-dock campaign id is passed to `useCampaignShips` as a
  focus. Every client focus-loads that campaign row **and its owner family**
  regardless of ownership (RLS already allows authenticated SELECT), merges it
  into the returned ships, and subscribes to `ship_campaign_runtime` for the
  active row so the editor lease and saved snapshots stay live. The normal Ship
  Selector still uses the owner-scoped `mine` list.
- Players now see the shared window and can browse the family's versions
  read-only; only the owner/DM edits. No migration.

## Swoop carries its rider and ignores air route blockers (2026-12-03)
**Files:** src/packages/combat/{lib/swoop.ts,tests/swoop.test.ts}, src/components/ScenarioMap/useCombatActions.ts, docs/dev/{08-combat,changelog}.md, AGENTS.md

- **Attached heroes no longer block a swoop.** The old "flyer drops alone"
  guard made any rider turn the swoop into the generic outside-route refusal.
  The landing now also moves the attached hero (hex + elevation) and drains its
  fly pool passively like a normal fly move. The rider gets no extra attack.
- **Airborne swoops ignore route blockers.** Ground occupancy, walls, terrain
  and ZoC/threat hexes no longer stop the dive; other airborne units are ignored
  too. Only the front charge wedge, the fly pool and `charge_full_distance`
  constrain the landing.
- Tests cover an attached rider and an intervening airborne unit being accepted.

## Swoop target clicks resolve the swoop (2026-12-03)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md, AGENTS.md

- **Clicking a swoop target now works.** In swoop mode only the swooping flyer
  is grabbable, so a click on the target token is routed as a hex click;
  `onHexClick` ignored the clicked unit and passed `null` to `swoopDropVerdict`,
  producing the "must swoop onto an enemy land unit" refusal. It now uses the
  clicked unit, runs the same fog check, and resolves `performSwoopDrop`.
- **Dragging onto a target resolves directly too.** `onAttack` no longer falls
  through to the generic flyer Move/Swoop/Range modal once a swoop is already
  declared; it validates and performs the swoop. Empty/ally/airborne drops keep
  their existing refusal messages and leave the swoop armed.

## Ship command roles + hero-action/card-step economy (2026-12-03)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, src/packages/ships/{lib/shipStats.ts,tests/shipStats.test.ts}, docs/dev/{21-ship-runtime.md,changelog.md}, AGENTS.md

- **General rule documented and enforced:** a ship-card hero action spends 1
  hero action + 1 step on the hero's home card; an action that controls another
  card also spends that card's step(s). A home card with 0 steps hard-blocks the
  action (negative-action approval does not bypass the step). Movement and the
  Bridge crew redirect are free of actions/steps; movement still spends the
  ship's MP/FP/speed pool.
- **Captain:** auto-load is still 1 action + Bridge step + weapon step(s); when
  `Cha + PB - 5 > 0` an automatic DC 15 check waives the action and Bridge step
  (weapon steps always spent). Fire now spends 1 action + Bridge step + weapon
  step. Turning through an NPC helm now costs the captain's action + Bridge step
  + Helm step. Command bonus requires a **positive** `Int + PB - 5` and is hidden
  otherwise.
- **Helmsman:** fire spends 1 action + Helm step + weapon step (captain outranks
  when both are aboard); turning is 1 action + Helm step; **Send/Recall crew**
  costs 1 action + Helm step on any card, even with a captain present (the other
  crew-management controls keep the old no-captain rule). Auto-load is
  captain-only; the free NPC-crew batch remains when no captain/helmsman order is
  available. Movement is unchanged.
- **Hero on a weapon card:** manual load stays 1 action + 1 weapon step per step;
  fire stays 1 action + weapon step.
- **DM:** waives the hero requirement only; all card-state rules and normal card
  steps still apply.

## Content modals auto-fit their content height (2026-12-03)
**Files:** src/components/shared/{useClampedWindow.ts,WindowFrame.tsx,DraggablePanel.tsx}, src/components/ScenarioMap/MagicCastModal.tsx, docs/dev/{19-ui-panels-and-floating.md,changelog.md}, AGENTS.md

- **No more hidden OK/Cancel.** Resizable `WindowFrame` windows now measure their
  real content on first draw and set the height to fit (clamped to the viewport
  and the window's minimum), with the width unchanged. Content taller than the
  viewport still scrolls. A manual corner resize disables auto-fit from then on.
- `autoFitKey` re-runs the fit when later content appears (Magic Cast passes the
  `resolved` flag so the result block is included) unless the user already
  resized the window. `DraggablePanel` opts out (`autoFit={false}`) and keeps its
  own/persisted size.
- This fixes the Magic AoE window needing a scroll to reach OK/Cancel.

## Leading-hero ranged reach uses the vertical rule (2026-12-02)
**Files:** src/packages/combat/{lib/{verticalReach.ts,meleeFallback.ts},tests/verticalReach.test.ts,index.ts}, src/components/ScenarioMap/useCombatActions.ts, docs/dev/changelog.md

- **Fixed the pre-existing distance mismatch.** `performAttack`'s front-attached
  hero auto-join used plain horizontal `dist` for its active-weapon check and
  `weaponIndicesReaching`, while the attack-request gate used
  `dist + upHex`. A hero shooting at a target 10+ ft above could keep a weapon
  that cannot reach (or miss one that can). Both paths now use the same
  vertical-adjusted reach.
- **One formula.** New `rangedReachDistance(dist, fromElev, toElev)` /
  `rangedUpHex` in `combat/lib/verticalReach.ts`: each 10 ft climbed adds one
  hex; descending never extends. Used by `performAttack`,
  `handleAttackRequest` and `canWeaponAttack` (`meleeFallback.ts`), with unit
  tests. No behaviour change for level or downward shots.

## Unified floating windows: viewport clamping + standard resize handles (2026-12-02)
**Files:** src/components/shared/{windowGeometry.ts,windowGeometry.test.ts,useClampedWindow.ts,ResizeHandles.tsx,WindowFrame.tsx,ModalShell.tsx,DraggablePanel.tsx}, src/components/{WeaponEditorModal.tsx,ImagePickerModal.tsx}, src/components/ScenarioMap/{MagicCastModal.tsx,UnitEditorModal.tsx,HalloweenSiegeWindow.tsx,ScenarioStatsModal.tsx,AddEffectModal.tsx,EffectFormModal.tsx,ConfirmModal.tsx,CampaignDropModal.tsx,FreePlacementModal.tsx,FreePlacementAirModal.tsx,SpeedDeclarationPanel.tsx,ScenarioMap.tsx}, docs/dev/{19-ui-panels-and-floating.md,changelog.md}, AGENTS.md

- **One window engine.** `useClampedWindow` (with pure `windowGeometry.ts` and
  unit tests) owns drag, both-corner resize and measured viewport clamping, and
  re-clamps on browser resize. `WindowFrame` is the one body-portaled frame;
  `DraggablePanel` is now a thin non-modal wrapper over it.
- **Standard handles.** Every resizable window shows **both lower corners**
  (`ResizeHandles`): bottom-right keeps the top-left fixed, bottom-left keeps the
  top-right fixed. Speed declaration is now resizable too.
- **Previously unclamped windows fixed:** Magic Cast (both axes now resize; the
  canvas scales and the body scrolls), the routed-retreat card, and the
  "Effects at hex" menu (now a `Floating` popover). Unit Editor, Halloween Siege,
  Scenario Stats, Add/Edit Effect, Weapon Editor and Image Picker moved onto
  `WindowFrame`, so their fixed widths can no longer overflow a small window.
- **Prompt dialogs** (confirmations, free placement/altitude, campaign drop) use
  `ModalShell` + `ModalCard`: centered, capped to the viewport, scrollable, and
  deliberately non-resizable. Inline ScenarioMap prompt cards gained the same
  viewport width/height caps.
- Layer table updated: content modals 300, nested pickers 360, blockers 400.

## Unit multi-attacks vs ships, multi-blast area magic, verbose messages rename (2026-12-02)
**Files:** src/packages/units/{lib/{unitShipAttack.ts,verboseMessages.ts},tests/{unitShipAttack.test.ts,verboseMessages.test.ts},index.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,useCombatActions.ts,useReactionActions.ts,MagicCastModal.tsx,MessagesPanel.tsx,LeftPanel.tsx,routeUnit.ts}, src/hooks/{useMagicCast.ts,useGameEngine.ts}, src/contexts/MessageContext.tsx, src/packages/ships/lib/shipVerbose.ts, supabase/migrations/200_verbose_messages.sql, docs/dev/{01,02,06,08,09,10,13,21,changelog}.md, docs/players/player-manual.md, AGENTS.md

- **Unit weapons fire every authored attack at a ship.** `unitShipAttackCount(cls,
  numberOfAttacks)` returns `max(1, numberOfAttacks)` for every damaging class
  (Magic single/area, War Machine, Huge), so Eldritch Blast `4x` now rolls four
  independent d20 + damage attacks against AC/DT and sums the penetrating damage
  (HP only for magic). Each attack still hits components/crew per its class
  (area magic always destroys one box per blast). The plain message appends
  `(x/N attacks)` and a fully deflected volley reports the **best** damage.
- **Area spells place one blast per attack.** The magic window opens with
  `maxMarkers = max(1, numberOfAttacks)` for a caster's own cast and a reaction
  cast, so a `2x` spell allows two shapes and placing a third replaces the oldest
  (existing `appendReplacingOldest` FIFO). `useCastActions` already sums every
  marker's affected troops and damage, so each blast resolves independently into
  one applied blow. War-machine bombardments keep their hit-count markers; a
  ship firing an area weapon keeps its single marker per shot.
- **"Verbose combat" is now "Verbose messages".** Migration 200 renames
  `scenarios.verbose_combat` to `verbose_messages`; the UI checkbox, code
  identifiers (`verboseCombat` -> `verboseMessages`), and the helper module
  (`units/lib/verboseMessages.ts` + test) follow. The description now says it
  prints the full detail behind each result (dice, modifiers, target numbers),
  matching the setting's actual scope. Historical changelog entries keep their
  original wording.

## Unit weapon class prefixes (p)/(m)/(w) (2026-12-02)
**Files:** src/packages/units/{lib/{weaponParser.ts,unitShipAttack.ts},tests/weaponParser.test.ts}, src/components/{UnitEditor.tsx,WeaponEditorModal.tsx,WeaponEditor/{WeaponEditor.tsx,WeaponFields.tsx},ScenarioMap/{WeaponSelect.tsx,UnitTooltip.tsx,UnitTemplateTooltip.tsx,ContextMenu.tsx,ScenarioMap.tsx,useCanvasDraw.ts}}, docs/dev/{08-combat.md,changelog.md}, AGENTS.md

- **Unit weapon names now carry a runtime class tag** wherever they are shown on
  a unit/hero: `(p) ` Personal, `(m) ` Magic, `(w) ` War Machine. The prefix is
  computed on render by `weaponTypePrefix` / `unitWeaponType` and is never stored
  in `weapon.name` or `weaponString`.
- **Classification** uses the explicit `attackClass`, then legacy flags (war
  machine, `magicDimension > 0`, `isHealing`) and falls back to Personal.
  `classifyUnitShipAttack` and the Weapon Editor's class selector reuse the same
  helper, so a legacy area/healing weapon no longer displays as Personal and
  display, editing and ship damage agree. Unclassified single-target magic with
  no other marker still reads Personal (author the class to change it).
- **Surfaces:** Unit Editor and its scenario Unit Editor Modal weapon rows, the
  shared add/edit weapon library list and the Weapon Editor page list, the shared
  weapon picker (`WeaponSelect`, including the ship-attack picker), unit and
  template tooltips, the context-menu active/weapon list, and the deployed
  war-machine card on the map. `formatWeaponDisplay` prepends the tag and no
  longer appends `[WM]`; the ship-attack dialog drops its redundant class
  suffix because the tag already names it. Messages and cast text are unchanged.
- Ship weapons are always war machines and are deliberately untagged.

## Ship attack prompt names the weapon; reach = board; war-machine fire cursor (2026-12-02)
**Files:** src/packages/units/{lib/unitShipAttack.ts,tests/unitShipAttack.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,WeaponSelect.tsx,ContextMenu.tsx,useMoveActions.ts}, src/hooks/useHexGrid.ts, docs/dev/{08-combat.md,21-ship-runtime.md,changelog.md}

- **The unit-vs-ship prompt now names the weapon** and reuses the shared
  `WeaponSelect`. One ship-specific helper, `shipAttackWeaponIndices(unit,
  weapons, distance)`, wraps the existing `weaponIndicesReaching` (min/max range,
  healing excluded) with the distance clamped to at least 1, so a hero sharing
  the ship's hex counts the hull as adjacent. A deployed war machine offers only
  its War Machine weapon.
- **Auto-resolve when only one weapon reaches.** If exactly one eligible weapon
  remains the attack fires with no dialog; two or more open the picker (out-of-
  range weapons stay visible but disabled as `cannot reach`); zero posts an
  error. The picker defaults with `defaultAttackWeaponIndex` and never writes
  `activeWeaponIndex`. It shows the selected weapon's full text plus its class
  (`Personal`, `Magic`, `Magic (area)`, `War Machine`, `Huge`) and flags that a
  Personal weapon deals no ship damage below Huge.
- **"Can reach = can board."** Boarding now uses the universal
  `isMeleeReachable`: beside the ship at the same elevation (walls block), or the
  same hex within 10 ft above OR below (ships hover). This replaces the
  adjacency-only/same-elevation boarding rule and also drives ship engagement.
  A hero sharing the ship's hex boards by dragging its token onto the ship
  sprite (new `onBoardShipDrop` in `useHexGrid`) or via the context-menu **Board
  {ship}** entry, costing the normal 1 MP (a previous 0 MP call was corrected to
  match the documented move cost).
- **Weapon selection matrix.** Friendly hero in reach boards; friendly hero out
  of reach is told to close in. Hostile hero in reach gets **Board** plus the
  weapon picker. Hostile hero out of reach, and every non-hero, uses the
  auto-resolve/picker rules above.
- **War-machine Fire cursor.** Clicking a deployed war machine's Fire button now
  sets the existing amber `ship-target-cursor` while the fire mode is armed, like
  ship fire and ram.
- **Example.** A Siege Engineer carrying a Dagger and a Trebuchet: beside or
  directly under the Bee Hive J, every offensive weapon is offered (Dagger
  flagged no ship damage); 5 hexes away only the Trebuchet reaches, so the shot
  fires with no prompt.

## Captain auto-load cost and MC-0 free turning (2026-12-01)
**Files:** src/packages/ships/{lib/{shipCombat.ts,shipRuntime.ts},tests/{shipCombat,shipRuntime}.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, src/components/ShipRenderer/ShipComponentCard.tsx, src/hooks/useGameEngine.ts, supabase/migrations/199_ship_helm_turn_window.sql, docs/dev/{02-schema-and-migrations,21-ship-runtime,changelog}.md, AGENTS.md

- **Captain auto-load is now an action, not a free instant arm.** The captain no
  longer arms every weapon for 0 steps at turn start or from `Auto`. A captain
  order costs **1 captain action + 1 bridge card step**, and the weapon card
  spends `N = min(remaining reload steps, its remaining card steps)` card steps,
  advancing reload by N. It needs the weapon's full crew and works in atmosphere
  and wildspace. Missing action/step uses the existing negative-action soft
  block. This is the "big gun" lever: a 19-step bombard loads 5 per order (plus
  the normal free crew auto-load), not instantly.
- **Weapon buttons show both options.** `Load` is the hero's manual path (1 hero
  action + 1 weapon card step per step); `Auto` is the captain batch. With a
  same-team hero on the card the hero wins and `Auto` is disabled. With a
  different-team hero both are shown and each is disabled for a viewer who
  cannot spend its payer's action (a captain cannot spend a hero's action and
  vice versa; the DM can spend either).
- **MC 0 free-turn window.** At effective MC 0 (after rudder trim), the first
  60-degree turn still costs the normal active-pool point + helm card step + PC
  helmsman action; further 60-degree changes in the same window are free (no
  pool/step/action/distance gate). The window is tied to the ship's hex and the
  alliance turn, and in wildspace also to the ship step; it resets when the ship
  leaves the hex or the turn/step advances. NPC helm crews also benefit.
- **Migration 199** adds `ship_spelljammer.helm_turn_state` and extends
  `ship_field_to_column`. **Apply 199 in Supabase.**

## Repair rules, hull-wreck steps, cargo-drop elevation, dry-dock box/kit costs (2026-11-30)
**Files:** src/packages/ships/{lib/{shipRuntime.ts,shipRepair.ts,shipRefit.ts},tests/{shipDestroyed,shipRepair,shipRefit}.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,DryDockWindow.tsx,DryDockInvoice.tsx}, src/hooks/useGameEngine.ts, supabase/migrations/198_ship_repair_turns.sql, docs/{dev/{02-schema-and-migrations,16-ship-builder,21-ship-runtime,changelog}.md,players/campaign-ships.md}, AGENTS.md

- **Destroyed card steps are now two routes.** At **HP 0 with at least one Hull
  box**, only the Hull card keeps its 5 steps (it can still repair); every other
  card, **weapons included**, reads 0. With **0 Hull boxes**, every card reads 0,
  the Hull included, and only a dry dock can restore the ship. Weapons are not
  special: no hard block and no weapon-only rule - they are stopped by the same
  0-step rule as every other card. Justification: a wreck that can still fire
  contradicts "destroyed", while a hull wreck has no functional station at all.
  Example: HP 0/Hull 1 box -> Hull 5, weapon 0; Hull 0 boxes -> Hull 0, weapon 0.
- **Repair HP roll is 1d8.** The first **HP-healing** repair of the turn adds the
  repair skill (`1d8 + best Str`); every later repair that turn rolls `1d8`
  only. The 80% cap is unchanged, and the skill bonus is not consumed when HP is
  already at the cap. Messages state which roll applied.
- **One component repair per turn.** The DC 15 check is unchanged, but after one
  successful component box that turn no further component can be restored until
  the next turn. Failed checks still consume the kit and card step; the plain and
  verbose messages say "no further component repairs this turn" after a success.
- **Hull boxes are dry-dock only.** A field repair never restores a Hull box;
  clicking the Hull card means HP only. The Repair button is enabled only with a
  kit **and** (`HP < 80% max` or a damaged **non-Hull** card) **and** at least one
  Hull box. At/above the cap with damaged components it still spends a kit to
  attempt a component; with no components available it heals HP only.
- **Cargo barrels land correctly.** In atmosphere a destroyed Cargo box drops its
  barrels onto the **structure top** when the ship is over one, otherwise at
  ground level; in **space** the drop is always elevation 0, so no elevation mark
  is drawn. Previously barrels inherited the ship's altitude.
- **Dry dock restores all boxes at 500 gp each.** Save / Save as new version now
  clears `boxState`, reviving a hull wreck, and bills **500 gp per destroyed
  component box** (Hull included). **Restocked Ship repair kits cost 1,000 gp
  each**; all other cargo stays free (crew too). Example: a ship with 3 lost
  boxes and 2 kits added shows `3 x 500 = 1,500 gp` and `2 x 1,000 = 2,000 gp`.
- **Migration 198** adds `ship_spelljammer.repair_bonus_turn` /
  `component_repair_turn` and extends `ship_field_to_column`; both reset at
  END_TURN. **Apply 198 in Supabase.**

## Destroyed ships, hull/deck split, helm turn cost, F labels (2026-11-29)
**Files:** src/packages/ships/{lib/{shipStats.ts,shipRuntime.ts,shipAccess.ts,templateBuild.ts},tests/{shipStats,shipRuntime,templateBuild,shipAccess}.test.ts}, src/components/{ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,useOverlay.ts,useOverlay.test.ts,useCanvasDraw.ts},ShipRenderer/ShipLayout.tsx}, src/packages/world/lib/placedShips.ts, docs/dev/{07-movement-economy,16-ship-builder,19-ui-panels-and-floating,21-ship-runtime,changelog}.md, AGENTS.md

- **Destroyed ships**: destruction is **Hull alone** (all Hull boxes gone) or
  **HP 0**. A destroyed Deck alone never destroys. The token greys like a dead
  hero, players cannot drag/rotate/declare speed, and the **DM may drag** the
  wreck as a free reposition. No atmospheric fall or space drift is simulated
  (explicitly out of game scope). Operational again when **Hull boxes > 0 and
  HP > 0** (Deck optional; entry via Cargo).
- **Card steps**: every **non-weapon** card reads 0 steps while destroyed
  (Helm/Sail/Rudder/Bridge/generic components), making the ship immobile;
  **weapons and the Hull repair station keep their steps**. Weapons keep
  firing/loading; the Hull keeps its 3 crew slots and can be repaired even at 0
  hull boxes (3 crew + a repair kit + the Hull card step, restoring one hull box
  and HP) - the only legit restoration path. The stored ledger is untouched, so
  restoration returns the same steps.
- **Deck split**: a **one-point hull allocation goes to the Hull** (`hull 1 /
  deck 0`); no 0-box Deck card is created and entry uses **Cargo** (the backup).
  Justification: a one-point ship must be destroyable and the Hull is the
  structural spine. Example: allocation 1 -> Hull 1/no Deck; 3 -> 2/1.
- **Helm turning**: normal turns cost the existing active-pool point + MC gate,
  plus **1 helm card step** and **1 action from the helmsman if that helmsman is
  a PC hero**. Helm is now in the card-step ledger; `shipHelmOwner.cardKey`
  identifies the charged card.
- **F labels**: fly-pool numbers in movement previews carry an **F** prefix
  (`F3`, `2-F1`); ground is the default bare number, and wildspace/speed has no
  prefix. Ship atmosphere previews use `F` airborne and a bare number grounded.

## End charge/swoop survives a reload (2026-11-29)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,ContextMenu.tsx}, docs/dev/{08-combat,changelog}.md, AGENTS.md

- The context menu now shows **End swoop / End charge** whenever the unit is
  `isCharging` (a persisted field), not only while the local armed-swoop mode is
  active. A reload lost `swoopUnitId`, so the old item and toolbar disappeared and
  a charging flyer could only be freed from the DM editor.
- One `endCharge(unit)` helper clears the armed mode when it matches and calls
  `performChargeEnd(unit, false)` (no org drop, undoable). The toolbar/Esc use the
  same helper. Gated by `canControlUnit` (GM always).

## Auto-fill crewed optional components (2026-11-29)
**Files:** src/packages/ships/{lib/shipStations.ts,tests/shipStations.test.ts}, src/components/ScenarioMap/ShipWindow.tsx, docs/dev/{21-ship-runtime,changelog}.md, AGENTS.md

- `shipStationCards` now includes every **optional component card with a crew
  slot** (`optional:<id>` combined or `optional:<id>:N` per unit; `crewRequired`
  = ceil(crew) / ceil(crew x count)), so the Ship Window **Auto** fills it (e.g.
  the new **Scorpion Legs**) and the manual Fill/Empty station actions work.
- New station kind `component`: **no skill check** (crew only), so it takes any
  reserve crew after the check-based stations. The **Hull** stays explicitly
  excluded; zero-crew parts and Deck/Cargo are untouched.
- Fully destroyed optional cards keep the existing 0-crew behaviour.

## Morale roster fix + non-atomic swoop (2026-11-29)
**Files:** src/components/ScenarioMap/useCombatActions.ts, src/packages/morale/{index.ts,lib/moraleRoster.ts,tests/moraleRoster.test.ts}, docs/dev/{08-combat,09-morale-routing-pursuit,changelog}.md, AGENTS.md

- **Morale check uses the resolved combatants.** `withCombatantSnapshots` swaps
  the passed attacker/target into the morale roster by id, and the roster is read
  through a live ref. Atomic move+attacks (swoop, climb-and-attack, pursuit) now
  count the attacker's FINAL hex/elevation - a swooping flyer's same-hex kill-zone
  threat is no longer missed, which is what left units at -2 without routing.
- **Verbose combat** now prints the check-time defender/attacker morale (with
  `(routed)` when it broke), so it can be compared with the live tooltip.
- **Swoop is no longer one atomic command**: (1) landing (`MOVE` + `ELEVATE` +
  `CHARGE` tick) and (2) the free charge attack, as separate commands/undo steps.
  The attack ends the charge as before.
- Rule unchanged: **attack-only** - morale that falls to <=0 from a later threat
  move does not rout until the unit is attacked again. Documented in `09`.

## Stacking layers: ground / roof / air (2026-11-29)
**Files:** src/packages/{movement/lib/{flying.ts,passThrough.ts},world/lib/mapGeometry.ts,combat/lib/swoop.ts,ai/lib/board.ts}, src/packages/{world,movement,combat}/tests/*, src/components/ScenarioMap/{ScenarioMap.tsx,useOverlay.ts,useMoveActions.ts,AiPanel.tsx}, docs/dev/{07-movement-economy,08-combat,18-map-structures,changelog}.md, AGENTS.md

- Occupancy is now **one standing slot per walkable surface** (ground 0, each
  structure top) plus **one shared air slot**. `computeOccupiedHexes(...,
  surface)` counts units at that exact elevation; `airOccupiedHexes(...,
  surfaceOf)` counts only actually-airborne units, so a unit standing on a roof
  no longer blocks a flyer and a flyer no longer blocks the roof.
- A ground unit, a roof unit and a flyer can share a hex (walk under a door while
  the roof is held; hover above a roof). `elevationSliderRange` now takes the
  destination surface and hovers `surface + 10` above a roof occupant, so a
  flyer/swoop never lands at roof height.
- `loosePassThroughHexes` / `friendlyAirPassThroughHexes` take an optional
  `surfaceOf` and use the same layers; the AI board, drag overlay, move executor
  and ship disembark all use the air/standing helpers.
- **Swooping a roof occupant** now works: the dive lands 10 ft above it. Swoop
  refusal text now says "land unit" (ground or structure top).
- No migration, no new rows; tests: standing layers + shared air layer, roof hover
  minimum, roof swoop verdict.

## Swoop targeting mode (2026-11-29)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useOverlay.ts,useOverlay.test.ts,ContextMenu.tsx}, src/packages/combat/{lib/swoop.ts,tests/swoop.test.ts}, docs/dev/{08-combat,changelog}.md, AGENTS.md

- Declaring **Swoop!** now arms a persistent targeting mode: the swoop resolves
  only by dropping the flyer on a legal land target (ground or structure top).
  Empty-hex drops, ships, allies, airborne units and targets outside the charge
  route/full-charge distance all post a refusal in Messages and **keep the mode
  armed** - the player can keep trying.
- The swoop preview is the charge fan alone; the hovered target is no longer
  tinted green (or red). No adjacent/occupied area highlight.
- **Esc**, the new swoop toolbar **End swoop**, and the context-menu **End swoop**
  finish the charge via `performChargeEnd(unit, false)` (no org drop). Other units
  and ships are locked while armed.
- Shared `swoopDropVerdict` gives one refusal message to every UI path; Part A is
  deliberately ground-only (roof targets arrive with the stacking-layer update).

## Reliable unit reconciliation + ZoC zero label (2026-11-29)
**Files:** src/hooks/{useGameEngine.ts,useSupabaseSync.ts}, src/packages/units/lib/unitRefresh.ts, src/packages/units/tests/unitRefresh.test.ts, src/components/ScenarioMap/{ScenarioMap.tsx,useOverlay.ts,useOverlay.test.ts}, docs/dev/{05-realtime-concurrency,changelog}.md, AGENTS.md

- **Undo not reverting movement** (needed a reload / a second undo): substep
  hydration now reports an `incomplete` payload instead of silently using `[]`,
  and an undo/redo with missing payload (or no touched units) falls back to a
  **full unit resync**. A healthy undo/redo refetch is **forced** past the
  revision guard because the undo RPC result is the latest state.
- **Watermark delta catch-up** (`syncUnitDeltas`): fetches only rows with
  `updated_at` newer than the last seen stamp and merges them without regressing
  a newer optimistic `command_seq`. Runs after each command-log event (debounced
  400 ms), on focus/visibility, and every 15 s while visible - recovers any missed
  Realtime event without a reload.
- **ZoC labels read `0`**: a reachable hostile kill-zone hex shows `0` leftover
  movement, matching the rule that entering a ZoC ends the move and spends the
  remaining pool.

## Unified overlay colour theme + filled range previews (2026-11-29)
**Files:** src/components/ScenarioMap/{overlayColors.ts,useOverlay.ts,useOverlay.test.ts,ScenarioMap.tsx,useCanvasDraw.ts}, src/packages/movement/lib/moveCost.ts, docs/dev/{07-movement-economy,19-ui-panels-and-floating,changelog}.md, AGENTS.md

- **Theme:** red = hazard (ZoC, blocking structures/debris), green = good/optimal,
  yellow = beneficial but sub-optimal, blue = movement (light/medium/dark),
  transparent = invalid, grey = fog. All values live in `overlayColors.ts` and
  the legend is in `19-ui-panels-and-floating.md`.
- **Ranged preview** now fills the whole targetable area ship-style: green
  optimal band, yellow extended band, transparent out of arc/range. Hovered
  targets are green (optimal), yellow (extended), or red with a **red X** marker
  when invalid. Ship weapon preview uses the same green/yellow bands.
- **Movement** is painted in three blue tiers: light = current action/no turn;
  medium = needs a turn; darkest = heavy effort (second action, hero action, 180
  about-turn, withdraw, climb up/down). `MovePathEntry` gained `aboutTurn`.
- **Charge**: legal full-charge destinations light blue; speed-up-only positions
  yellow.
- **Structure hazards** are red only for the mover they block (ship/flyer above
  or occupied top; mounted when a climb is required); foot/heroes are unaffected.
  Cargo debris is red. A structure/edge under attack is a **green** valid target.
- **AI routes** keep cyan/yellow lines and gain a pennant at each stop (final
  stop larger).

## ZoC stop-before is independent of the archer setting (2026-11-29)
**Files:** src/components/ScenarioMap/{useOverlay.ts,useMoveActions.ts,useReactionActions.ts,AiPanel.tsx}, src/packages/ai/lib/board.ts, docs/dev/{06-turn-system,07-movement-economy,changelog}.md, AGENTS.md

- **Rule unified:** movement always uses `stopBeforeThreat`. A threat/ZoC hex is
  a destination only as the move's first step (from an adjacent hex); otherwise
  the move stops on the last non-threat hex and entry is a separate move. This
  applies whether Reactive archery is ON or OFF.
- The archer setting now only controls actual reaction shots, not pathing. The
  unreachable-threat message no longer depends on the setting.
- Wired in the drag preview, execution reach map, charge corridor, reaction
  reposition, AI assist step validation and AI maneuver maps.
- Tests: existing `stopBeforeThreat` coverage still applies.

## Walk paths no longer change elevation (2026-11-29)
**Files:** src/packages/{world/lib/mapGeometry.ts,world/tests/mapGeometry.test.ts,ai/lib/board.ts,morale/lib/routedRetreat.ts}, src/components/ScenarioMap/{useOverlay.ts,useMoveActions.ts,useReactionActions.ts,AiPanel.tsx}, docs/dev/{18-map-structures,changelog}.md, AGENTS.md

- **Bug:** a multi-hex drag could path from ground, up a 10-ft platform
  (`mp_climb_up`), and off the far side as a normal 1 MP step - no climb-down
  cost, no fall/damage, no climb action. Example: 6 MP budget walked through a
  platform to the hex beyond it.
- **Fix:** `makeBlockedEdge`/`makeChargeBlockedEdge` take the mover's `surface`.
  A step whose destination surface differs is blocked for that path:
  - ground movers use the door-aware `groundFloorAt` (open gate passes, closed
    gate/top blocks);
  - movers on a structure top use the top surface, so same-height roofs remain a
    normal 1 MP walk.
  Elevation changes remain discrete climb/descent/fall actions (adjacent prompts
  run before the reach check). Wired through manual preview/execution, routed
  retreat, AI ground maps, reaction moves and charge corridors.
- Tests: stepping from ground onto a 10-ft platform is blocked; same-height tops
  stay walkable; closed/open door cases unchanged.
- **Preview affordance:** the drag overlay adds adjacent height-change hexes as
  terminal climb/descent entries (costed from the climb rate and bounded by all
  remaining actions) without expanding from them. Adjacent climb/descent remains
  visible and droppable while paths still cannot continue past the transition.

## Exit structure placement when its tab closes (2026-11-29)
**Files:** src/components/ScenarioMap/StructurePaintPanel.tsx, docs/dev/changelog.md, AGENTS.md

- **Bug:** closing the Structure tab (or switching to another tab) left the
  structure brush armed in `ScenarioMap`, so the canvas kept intercepting
  right-clicks and the unit context menu could not open.
- **Fix:** the panel clears the palette on unmount via a ref-held setter. Closing
  or switching away from the tab now exits placement mode. This also covers the
  recurring variant of the same bug.

## Fix pathing through closed doors (all ground paths) (2026-11-29)
**Files:** src/packages/{movement/lib/mapStructures.ts,world/lib/mapGeometry.ts,morale/lib/routedRetreat.ts,morale/tests/routedRetreat.test.ts,ai/lib/board.ts,world/tests/mapGeometry.test.ts}, docs/dev/{17-enemy-ai,18-map-structures,changelog}.md, AGENTS.md

- **Rule clarified:** a closed door is **not a ground passage** - the structure
  must be climbed at its per-10-ft climb cost (up and down for a climb-over). An
  open/broken door passes at ground cost. The old "doors never gate" wording meant
  "a door is not an extra lock on the climb action", not "you can walk through".
- **Bug:** routed/manual/AI ground pathing walked through a closed gate and
  underpaid (the descent leg was never charged).
- **Fix:** `crossedClosedDoorBetween` (ground-level only) is enforced by
  `makeBlockedEdge` / `makeChargeBlockedEdge` and by routed/AI pathing. Closed
  doors are not walkable in preview or execution; open/broken doors and doorless
  stairs/ladders are unchanged; adjacent climb/descent actions remain available.
- Tests: closed/open hex and edge gates, top-surface movement unaffected.

## Fix "all actions" drag preview using an extra pool at 0 actions (2026-11-29)
**Files:** src/components/ScenarioMap/{useOverlay.ts,useOverlay.test.ts}, docs/dev/{07-movement-economy,changelog}.md, AGENTS.md

- **Bug:** the *All actions per drag* preview reused `computeMoveBudget`, which
  deliberately adds one full MP pool even at 0 actions (for the soft-confirm).
  A unit with leftover MP but no actions was highlighted as if it had a full
  extra move.
- **Fix:** the preview now uses a strict budget (leftover MP + remaining actions
  x maxMP, heroes `computeHeroMoveBudget`); the extra pool stays execution-only.
  The drop soft-confirm is unchanged.
- Regression test: 1 MP left + 0 actions highlights only the 1-MP reach.

## Climb down from a wall: context menu + drag to adjacent ground (2026-11-29)
**Files:** src/packages/movement/{index.ts,lib/climbDown.ts,tests/climbDown.test.ts}, src/components/ScenarioMap/{useMoveActions.ts,ContextMenu.tsx,ScenarioMap.tsx}, src/hooks/useHexGrid.ts, docs/dev/{18-map-structures,changelog}.md, AGENTS.md

- **Climbing units can now leave the wall deliberately.** New shared
  `climbDownQuote` prices the remaining 10-ft steps x the ascent per-step (the
  crossed edge overrides the hex, so a ladder stays 1 MP).
- Context menu **Climb down (N MP)** is offered for any climbing/hanging unit
  (`isClimbingUnit`, including elevation-above-surface without `climbTo`). It
  needs only one affordable 10-ft step; partial descents hang midway.
- Dragging a climbing unit onto an **adjacent empty lower hex** climbs it down
  onto that hex, spending as many whole steps as affordable; a partial descent
  hangs in the own hex and retargets `climbTo` to that hex so the next action
  finishes it. Same-hex drops stay inert; the climb target continues up (or
  finishes a retargeted descent); any other hex is still the horizontal error.
- Landing clears `climbTo`; archer reactions and the pursue gate run as with any
  completed descent.
- The in-place (context-menu) descent no longer requires `climbTo`: a hanging
  unit without the marker descends from its elevation instead of reporting
  "cannot climb there".
- `climbDownQuote` is unit-tested (ladder edge, explicit destination, hex
  fallback, already-down).

## Clear climb state when a unit lands (2026-11-29)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useMoveActions.ts}, docs/dev/{18-map-structures,changelog}.md, AGENTS.md

- **Bug:** a hanging unit lowered to the ground (or dropped onto a lower
  surface) kept `climbTo`, so `isClimbingUnit` still treated it as on the wall:
  it could only move toward the old climb target and every other hex was
  rejected as "cannot climb horizontally along the wall".
- **Fix:** `Lower to ground` and `performDescentDrop` now clear `climbTo` in the
  same command as the elevation change. Fall/rout and completed climbs already
  cleared it.
- Rule recorded in `18-map-structures.md`: any action that lands a clinging unit
  must clear `climbTo` with the elevation.

## Turn-boundary unit micro-sync (2026-11-29)
**Files:** src/hooks/useSupabaseSync.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/packages/units/{lib/unitRefresh.ts,tests/unitRefresh.test.ts}, docs/dev/{05-realtime-concurrency,changelog}.md, AGENTS.md

- **Bug:** a new round started with a whole team still at 0/2; leaving and
  re-entering the scenario showed the correct actions. The DB was right, so the
  client had missed the realtime unit reset and never reconciled.
- **Cause:** Realtime is lossy under an END_TURN burst. Migration 197 restored
  per-change `apply_substeps`, so one turn reset emits many UPDATE events per
  unit; a missed event is never replayed. Non-executing clients only update from
  those events.
- **Fix:** every `current_turn_alliance` / `turn_number` change triggers
  `refreshTurnResources(activeTeams)`, a narrow authoritative refetch of only the
  turn-resource columns for the new alliance. Roughly a few KB per turn instead of
  a full units download (egress-conscious). Realtime stays the fast path; the
  turn boundary is the guaranteed checkpoint.
- Justification: partial-DB races are impossible here - END_TURN is one
  transaction - so the missing piece was a client reconciliation point, not
  ordering.

## Fix ladder descent cost (2026-11-28)
**Files:** src/packages/{movement/lib/mapStructures.ts,ai/lib/planner.ts}, src/components/ScenarioMap/useMoveActions.ts, src/packages/{movement,ai}/tests/*, docs/dev/{18-map-structures,changelog}.md, AGENTS.md

- **Bug:** a unit with 1 action and 0 MP descending a ladder was offered
  "Climb down (1 MP)" and then warned "needs 4 MP (2 actions)". The prompt used
  the crossed ladder edge's 1 MP; `handleClimbMove`'s descent branch used the
  origin hex structure's 4 MP.
- **Fix:** new `crossedEdgeClimbPerStep10` in `movement/mapStructures` is the one
  direction-relative source for a closed edge's per-10-ft climb cost. The descent
  prompt, `handleClimbMove` (both directions), the climb-over descent and the AI
  planner's climb-over cost all use it. A crossed edge overrides the hex
  structure in both directions, exactly as `structureStepClimb` already did for
  rising steps.
- **AI assist:** climb-over plans now budget the ascending leg plus the
  far-side descent, each costed from the edge's own `_in`/`_out` rate. The
  executor already shares `handleClimbMove`/`performClimbOver`, so preview and
  execution agree.
- Justification: one helper replaces three copies of the edge calculation that
  had already diverged. Example in `18-map-structures.md`: a 4 MP/10 ft rampart
  with a 1 MP/10 ft ladder edge costs 1 MP to descend.

## Fix lost turn refresh race + End Turn guard (2026-11-28)
**Files:** src/hooks/{useSupabaseSync.ts,useGameEngine.ts}, src/packages/units/{index.ts,lib/unitRefresh.ts,tests/unitRefresh.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,TopBar.tsx}, docs/dev/{01-architecture,04-command-log-undo-redo,17-enemy-ai,changelog}.md, AGENTS.md

- **Bug:** ending a turn while the AI move assist was still executing could
  leave part of the active alliance at 0/2 actions; undo+redo fixed it. Each
  command ends with an authoritative `refreshUnitsByIds` SELECT. A slow SELECT
  from an earlier AI step could land after the `END_TURN` refetch and overwrite
  the refreshed units with its pre-turn snapshot (e.g. 20 actions applied, then
  an older batch response restores `actionsAvailable: 0` for the units it
  touched).
- **Fix:** `refreshUnitsByIds` now snapshots a per-unit local revision before the
  query and merges a fetched row only when that unit's revision is unchanged.
  Optimistic applies and realtime updates bump the revision, so an out-of-order
  response is ignored for units that changed in the meantime. Pure helper
  `mergeRefreshedUnits` (`units/lib/unitRefresh.ts`) with tests.
- **Guard:** End Turn is disabled and rejected while the AI move assist is
  running, paused, or still computing its preview
  (`Cannot end turn - finish or cancel the AI execute first.`).
- Justification: the refetch stays authoritative for settled units (including
  server-derived fields such as formation organisation level) but can no longer
  regress newer state. Blocking the overlap at the UI removes the common trigger
  without changing the turn rules.

## Corpse markers match live shapes and face randomly (2026-11-28)
**Files:** src/components/{ScenarioMap/useCanvasDraw.ts,TokenRenderer/drawToken.ts}, src/packages/{units/lib/tokenUtils.ts,battle/lib/corpseTracker.ts}, src/packages/{units,battle}/tests/*.test.ts, docs/dev/{15-token-rendering,changelog}.md

- Mounted corpse dots now use the live acute-triangle proportions; flyer corpse
  dots use the live winged-spindle proportions (no more horizontal stretch).
- Mounted and flyer corpses face a stable pseudo-random angle per dot
  (`corpseDotAngle`, keyed by hex + slot), so piles no longer look aligned.
- Flyers in Scattered formation keep the unit's facing: the per-dot rotation is
  deliberately skipped so their wings stay aligned with the unit (an attempted
  random-heading path was removed); ground mounted Scattered keeps its radial
  formation.
- Restores the random-facing look dead units had before corpse piles became
  separate scenery (`c2af28a`).

## ASCII icon placeholders replaced (2026-11-28)
**Files:** src/components/{Lobby.tsx,ScenarioMap/ReplayOverlay.tsx,ScenarioMap/WeaponSelect.tsx,ScenarioMap/DryDockWindow.tsx,ScenarioMap/UnitTemplateTooltip.tsx,ShipEditor/ShipEditor.tsx,TokenRenderer/drawToken.ts}, src/packages/{battle/lib/battleStats.ts,effects/lib/unitEffects.ts}, docs/dev/changelog.md

- Replaced every `?` / `??` left by the ASCII cleanup where an icon glyph used
  to be: replay prev/next and turn-1 markers, weapon-order and dice steppers,
  dry-dock version arrows, the lobby rename button, the hero marker, the stats
  text export, and the canvas unit-type icon fallback.
- Text-only glyphs (sum sign, delta, section sign) and mangled comments were
  normalized to words.

## Flying troops use a winged spindle (2026-11-28)
**Files:** src/components/{TokenRenderer/drawToken.ts,ScenarioMap/useCanvasDraw.ts}, src/packages/battle/{lib/corpseTracker.ts,tests/battleStats.test.ts}, docs/dev/{15-token-rendering,changelog}.md, AGENTS.md

- Replaced the star-shaped flying troop dot with a vertical spindle (pointed at
  both ends, widest in the middle) plus one swept feathered wing on each side;
  wings use the same colour as the spindle.
- Mounted troops keep their original acute triangle marker.
- The same shapes are used for living troops and corpse dots.
- Team-shape stars are unchanged; only the flyable troop marker changed.

## Global mojibake cleanup (2026-11-28)
**Files:** src/**/* and app/**/* (ASCII text), scripts/check-mojibake.mjs, package.json, docs/dev/changelog.md, AGENTS.md

- Repaired the repo-wide UTF-8/Windows-1252 mojibake and normalized all source
  and app text to ASCII.
- Replaced dashes, curly quotes, arrows, bullets, multiplication/degree symbols
  and ellipses with ASCII equivalents; restored corrupted icon glyphs to
  readable ASCII text.
- User-entered data is untouched; only source literals and comments changed.
- Added `npm run check:mojibake` (also part of `npm run check`) to fail when
  non-ASCII text returns to `src`/`app`.

## Fix: restore per-change apply_substeps (2026-11-28, migration 197)
**Files:** supabase/migrations/197_restore_perchange_apply.sql, docs/dev/{02,04,changelog}.md, AGENTS.md

- Migration 194's coalesced `apply_unit_steps` / `apply_ship_steps` did not
  update units (literal calls left `hex`, `team` and `command_seq` unchanged).
- Migration 197 drops the coalescing helpers and restores
  `apply_substeps_core_perchange` as `apply_substeps_core`, returning units and
  ships to the proven per-change path.
- All payload/realtime splits (192, 193, 195, 196) remain in place.
- **Apply 197 in Supabase.** Coalescing will be reimplemented separately with
  regression tests.

## Egress reduction Phase 2e: physical command payload split (2026-11-28, migration 196)
**Files:** src/hooks/{useCommandLogRows.ts,useReplay.ts,useGameEngine.ts}, src/components/ScenarioMap/ScenarioMap.tsx, supabase/migrations/196_command_substeps_split.sql, docs/dev/{02,04,05,changelog}.md, AGENTS.md

- **`scenario_command_log` is now the small published header.** `sub_steps`
  moved to `scenario_command_substeps` (`command_id`, `sub_steps`); the payload
  table is not published.
- `execute_command` writes the header + payload; undo/redo read the payload
  server-side. `useGameEngine` uses the local sub-steps after execute and
  hydrates undo/redo rows before applying them.
- Replay and statistics fetch headers + payloads explicitly through
  `fetchCommandRowsWithSubSteps`.
- Removed the temporary `scenario_command_notice` projection and its trigger;
  the header table is now published directly again.
- **Apply 196 in Supabase.**

## Egress reduction Phase 2b–2d (2026-11-28, migrations 193–195)
**Files:** src/hooks/{useShips.ts,useCampaignShips.ts,useCommandLogRows.ts,useGameEngine.ts}, src/components/{CampaignShipManager/CampaignShipManager.tsx,ScenarioMap/ScenarioMap.tsx}, src/packages/{infra/lib/commandLog.ts,battle/lib/corpseTracker.ts}, supabase/migrations/{193_ship_runtime_tables.sql,194_coalesce_entity_updates.sql,195_scenario_command_notice.sql}, docs/dev/{01,02,04,05,21,changelog}.md, AGENTS.md

- **Command-log payload leaves Realtime.** `scenario_command_log` stays the
  authoritative store (including `sub_steps` for undo/replay), but is no longer
  published. Realtime publishes `scenario_command_notice`: header fields plus a
  compact `fallen` death summary. Normal clients no longer receive per-command
  payloads; full command rows are fetched only for statistics/replay.
- **Compact corpse summary.** An `units` trigger appends one death group per
  troop loss to the command's `fallen`, so `buildFallen` uses the summary
  instead of folding the whole command log. Undo/redo remain correct because
  only live (`deleted_at IS NULL`) notices count.
- **Ship snapshots leave Realtime.** `ship_spelljammer_runtime` and
  `ship_campaign_runtime` publish only the small state (all columns except
  `snapshot`) and a `snapshot_version`; clients fetch a snapshot on first load
  or when the version changes. Base snapshot rows are no longer published.
- **Coalesced entity writes (194).** `apply_substeps_core` now splits
  non-entity branches (alliance/zone/wall/structure/scenario) from units and
  ships. All changes for one unit or one ship in a command collapse to one
  UPDATE, so Realtime emits one event per entity instead of one per field.
- **Apply 193, 194 and 195 in Supabase.** (The 195 notice was superseded by
  migration 196, which splits the payload physically and republishes the small
  command header.)

## Egress reduction Phase 2a: scenario map payload split (2026-11-28, migration 192)
**Files:** src/hooks/useScenarios.ts, src/components/ScenarioMap/ScenarioMap.tsx, supabase/migrations/192_scenario_runtime_map_data.sql, docs/dev/{01,02,05,13,changelog}.md, AGENTS.md

- **`scenarios.map_data` moved to `scenario_runtime_map_data`.** The new table
  holds the instance map blob and `version`; `scenarios` keeps only a small
  `map_data_version`. The map table is not Realtime-published.
- A trigger on `scenario_runtime_map_data` bumps `scenarios.map_data_version`
  (and `updated_at`) on every map write. Clients subscribed to `scenarios` fetch
  the map only when the version increases; turn, ship-step, room and settings
  updates no longer broadcast or fetch the full map JSON.
- `apply_substeps_core` writes `ZONE`/`WALL`/`STRUCTURE` changes to the new
  table. Undo/redo/replay continue to work; the trigger makes every map change
  visible through the small version row.
- `fetchScenarioMapData`/`updateScenarioMapData` now use the new table. A
  versioned fetch ignores a stale response so a slower initial load cannot
  overwrite a newer map.
- **Apply 192 in Supabase.**

## DM heartbeat tolerates one missed beat (2026-11-28)
**Files:** src/hooks/useScenarios.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{05,changelog}.md, AGENTS.md

- The DM heartbeat stale threshold moves from **7 s to 12 s** (two 5 s
  intervals plus a 2 s delivery grace). A single missed beat keeps the table
  online; only two consecutive missed beats set `dmGone` and lock controls.
- Example: beats at 00:00 and none at 00:05 stay online; if the 00:10 beat is
  also missing, the table locks on the next 2 s poll. A fresh beat unlocks
  immediately.

## Egress reduction: Phase 1 (2026-11-28, migration 191)
**Files:** src/hooks/{useScenarios.ts,useCommandLogRows.ts,useCampaignShips.ts,useShips.ts,useGameEngine.ts,useParticipants.ts,useTeamAlliances.ts}, src/components/ScenarioMap/ScenarioMap.tsx, src/types/gameProtocol.ts, supabase/migrations/191_scenario_heartbeat_tracker.sql, docs/dev/{01,02,05,README,changelog}.md, AGENTS.md

- **DM heartbeat moved out of `scenarios`.** `scenarios` is realtime-published,
  so the old 5-second `dm_heartbeat_at` write broadcast the entire scenario row
  (including `map_data`) to every client twice. It now lives in the tiny,
  polled `scenario_heartbeat_tracker` table. Example: a 4-hour session with five
  clients at ~50 KB of map data and 720 beats/hour was roughly 700 MB of
  heartbeat egress; the new payload is one timestamp per poll.
- **Lobby no longer downloads `map_data`.** The scenario list selects explicit
  list columns; map data is fetched only when a scenario opens.
- **Command log is merged from Realtime** instead of re-fetching the entire
  history on every INSERT/UPDATE. `useCommandLogRows` and `useGameEngine` now
  share one per-scenario command-log channel.
- **Campaign ships are owner-scoped** in both the query and the Realtime filter,
  and payloads are merged instead of reloading every version on every change.
- **Touched-ship refresh:** SHIP commands/undo/redo re-read only the ship ids in
  the command's sub-steps instead of all ships.
- **Hidden-tab polling paused;** participant/alliance polls moved to 30 s and
  the undo poll to 10 s while visible.
- **Apply 191 in Supabase.**

## Ship layout rotation setting + hover weapon preview (2026-11-27)
**Files:** src/components/{ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx},ShipRenderer/ShipLayout.tsx}, docs/dev/{21,changelog}.md, AGENTS.md

- Added a per-device **Rotate ship layout with the ship** setting (Scenario
  Settings → This device, `quitter.shipLayoutRotates`, default on). When on, the
  deck and all cards/labels/text rotate with the ship's facing; when off, the
  layout always points up. The firing-arc dial keeps its correct on-screen
  orientation in both modes.
- Hovering any weapon card in the Ship Window now previews its firing area on the
  scenario map (white normal, amber disadvantage), in both layout modes and
  whether or not it is the ship's turn. Active fire targeting still takes priority.
- No migration.

## Weapon Workshop reorganisation + ship weapon attacks/ram (2026-11-27, migration 190)
**Files:** src/components/{WeaponEditor/WeaponFields.tsx,ComponentEditor/{ComponentFields.tsx,ComponentEditor.tsx},ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx},ShipRenderer/ShipComponentCard.tsx}, src/packages/{units/{lib/{weaponParser.ts,unitShipAttack.ts},tests/{weaponParser.test.ts,unitShipAttack.test.ts}},infra/{lib/weaponMappers.ts,tests/weaponMappers.test.ts},ships/{lib/{shipMappers.ts,componentMappers.ts},tests/*}}, src/types/ship.ts, supabase/migrations/190_ship_weapon_attacks_grapple_ram.sql, docs/dev/{02,08,14,16,21,changelog}.md, AGENTS.md

- **Unit Weapon Workshop** reordered into Name/Attack class, Cost/Note, Attack,
  Range, **Special** and **AoE** sections. Reload steps show only for War
  Machine; Reach/Two-Handed only for Personal. **Max crew targets is derived**
  from AoE dimension: 0 ft = 0, up to 5 ft = 1, under 20 ft = 2, 20 ft or more =
  3. The applied 189 `unit_weapons.max_targets` field is dropped; runtime uses
  the same helper for unit war-machine and area-magic crew counts. Huge+ units
  keep their fixed one crew target.
- **Ship Weapon Workshop** reordered into Name/Weapon type/Ram type, Cost/Mass/
  Min Crew/Reload, # Attacks/Damage/Grapple, Range, AC/DT/Melee threat and AoE.
  Added **# Attacks** (`number_of_attacks`), an inactive **Grapple** flag, and a
  **Ram type** dropdown (`none` / `piercing` / `bludgeoning`). Ship weapons keep
  an authored **Max crew targets**, now defaulting to 0 with every existing row
  reset to 0; a 0 does no crew damage.
- **Ram moves from components to weapons.** `ship_components.is_ram` is dropped;
  ram-named ship weapons are backfilled, the weapon's ram type decides full
  damage/piercing, and its card exposes the Ram action.
- **Multiple ship shots:** `number_of_attacks` rolls that many independent
  attacks in one fire action; each penetrating shot rolls crew, component tons
  are summed per shot, and verbose output lists every shot. Command bonus applies
  to the first shot only.
- **Apply 190 in Supabase.** (189 remains applied; 190 drops its column.)

## War-machine wedge, card text scaling, captain free autoload (2026-11-27)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts}, src/hooks/useGameEngine.ts, src/packages/{primitives/lib/hexGeometry.ts,ships/lib/shipAccess.ts}, tests in primitives/ships, docs/dev/changelog.md, AGENTS.md

- **Deployed card text scales with the map.** The 7 px font floor is gone; text
  now uses `zoom` directly, so it shrinks/grows with the token.
- **War-machine 60° wedge now includes both adjacent front hexes.** New
  `inFacingSector(origin, facing, target, halfAngle=30)` uses an inclusive bearing
  test; the fire preview and both target checks use it instead of
  `facingToward` (whose rounding split the two boundary hexes across facings).
- **Captain bridge free autoload.** `shipCaptainBridgeAutoload` triggers with a
  captain on a functional bridge card holding at least 2 living crew (captain
  included). On the captain's turn, every weapon card loads straight to armed
  with no card steps, ignoring card heroes and weapon crew minimums. The Ship
  Window **Auto** button follows the same rule. No migration.

## Deployed cards mimic unit tokens + always use the war machine (2026-11-27)
**Files:** src/components/{ScenarioMap/useCanvasDraw.ts,ScenarioMap/ScenarioMap.tsx}, src/packages/units/lib/weaponParser.ts, docs/dev/changelog.md, AGENTS.md

- Deployed war-machine cards now mimic unit-token backgrounds: team colour fill
  (`BF`), team-colour stroke, **alliance-colour ring** (4 px, same order as
  `drawToken`), and the team symbol behind the text using the same offset/size
  alpha rules.
- A deployed unit now **always selects the war-machine weapon** (`attackClass =
  warmachine` / legacy flag) for its card, load/fire click, fire-mode range and
  60° wedge, and unit→ship attacks — the active sidearm no longer leaks in.
  `warMachineWeapon()` is exported from the units package.

## Deployed team styling + no reload for personal/magic weapons (2026-11-27, migration 188)
**Files:** src/components/{ScenarioMap/useCanvasDraw.ts,TokenRenderer/drawToken.ts,WeaponEditor/WeaponFields.tsx}, src/packages/{units/lib/weaponParser.ts,infra/lib/weaponMappers.ts}, supabase/migrations/188_unit_weapon_reload_personal_magic_zero.sql, docs/dev/changelog.md, AGENTS.md

- **Deployed war-machine cards use the team identity.** The card is filled with
  the team colour, bordered by it, and carries the team shape as an upright
  watermark behind the text (contrasting ink via `getDotColor`). The Fire button
  stays dark/amber for affordance. `drawTeamShape` is now exported for reuse.
- **Personal and magic unit weapons never load.** Their reload steps are forced
  to 0 in the parser and library mapper, the Weapon Editor hides the Reload field
  for non-war-machine classes and writes 0 when the class changes, and legacy
  strings default to 0. War machines keep their authored reload count (default 1).
  Migration **188** zeroes existing `unit_weapons` rows and sets the column
  default to 0. **Apply 188 in Supabase.**

## War Machine attack class, ship pool readout, station labels (2026-11-27, migration 187)
**Files:** src/components/{WeaponEditor/WeaponFields.tsx,ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}}, src/packages/{units/{lib/{weaponParser.ts,unitShipAttack.ts},tests/{weaponParser.test.ts,unitShipAttack.test.ts}},infra/{lib/weaponMappers.ts,tests/weaponMappers.test.ts}}, supabase/migrations/187_unit_weapon_attack_class_warmachine.sql, docs/dev/{changelog}.md, AGENTS.md

- **Attack class now owns the War Machine flag.** The separate Weapon Editor
  toggle is gone; options are **Personal / Magic / War Machine** and the stored
  value is `warmachine` (migration **187** renames `siege` and updates the check).
  Parser/mapper still accept the legacy `siege` value and the bare
  `war_machine` flag, normalizing both to `warmachine`. Selecting a class sets the
  internal `warMachine` flag automatically; **Dimension/shape are never changed
  automatically**.
- The selector carries a tooltip explaining the three classes, including that a
  War Machine is one crew-served engine the whole unit operates and follows the
  full ship-damage pipeline.
- **Ship token movement readout fixed.** Atmosphere reads
  `shipAtmospherePools` (`fpSpent`/`mpSpent`) instead of `speedSpent`, so it
  updates. It shows **FP** while airborne and switches to **MP** while grounded.
  The ship hover tooltip now reads the live runtime row instead of a stale
  snapshot.
- Ship card menu labels renamed: **Fill station → Send Crew**, **Empty station →
  Recall crew**.
- **Apply 187 in Supabase** (self-contained; safe after 186).

## Weapon library stores attack class + reload steps (2026-11-26, migration 186)
**Files:** supabase/migrations/186_unit_weapon_attack_class.sql, src/packages/infra/lib/weaponMappers.ts, src/packages/infra/tests/weaponMappers.test.ts, docs/dev/{outstanding,changelog}.md, AGENTS.md

- The Weapon Editor's **Attack class** selector always reverted to *Personal*
  because `unit_weapons` had no column and the row mapper neither read nor wrote
  it. Migration **186** adds `attack_class` (`personal|magic|siege`, nullable) and
  `reload_steps` (integer, default 1).
- `mapWeaponRow`/`mapWeaponToRow` now round-trip both fields.
- Added mapper coverage including the NULL case for a weapon that predates the
  column.
- **Apply 186 in Supabase** — until then saves that include the new columns fail.

## Deployed war machine compact token card (2026-11-26)
**Files:** src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{outstanding,changelog}.md, AGENTS.md

- Deployed war machines now draw as a compact **card inside the unit token**:
  weapon name, reload state, numeric crew count, `steps n/5`, and a Fire button.
- Clicking a deployed card loads it; once armed with steps left it enters a
  **60° fire mode** for ships or land units. The map highlights the legal 60°
  firing wedge within range; clicking a hostile target in that wedge resolves the
  attack and consumes the war-machine steps. The drawn Fire button has its own
  hitbox; clicking elsewhere selects the card.
- Unit weapons gained an authored **Reload steps** field (serialized, default 1
  when absent), shown on the deployed card.
- The card rotates with the unit in 60° steps, matching the deployed 60° arc.
- The Fire button is visual only in this pass; wiring it to target selection and
  the 5-step action resolver is the next step.
- No migration.

## Deployed war machine 5-step action model (2026-11-26)
**Files:** src/packages/units/lib/{warMachine.ts,weaponParser.ts}, src/packages/units/tests/warMachine.test.ts, src/packages/units/index.ts, src/types/gameProtocol.ts, src/hooks/{useGameEngine.ts,useSupabaseSync.ts}, supabase/migrations/185_unit_war_machine_state.sql, docs/dev/{02,outstanding,changelog}.md, AGENTS.md

- Added the deployed warmachine 5-step load/fire model: Fire loads what it can,
  fires when armed with a step left, then auto-loads leftovers; a load that uses
  all five steps cannot fire. Reload 0 is always armed and still spends one fire
  step.
- Persisted `units.war_machine_state` (turn/steps/reload/armed); moving clears
  deployment and marks the steps used, so no load/fire that turn.
- Migration 185 adds the column and field mapping.
- Token Fire button/card UI remains the next phase.

## Deployed warmachine state (2026-11-26)
**Files:** src/types/gameProtocol.ts, src/hooks/{useGameEngine.ts,useSupabaseSync.ts}, src/components/ScenarioMap/{ContextMenu.tsx,ScenarioMap.tsx}, src/packages/units/lib/weaponParser.ts, supabase/migrations/184_unit_deployed_war_machine.sql, docs/dev/{outstanding,changelog}.md, AGENTS.md

- Crew-served warmachine units gain a persistent **Deploy war machine** state:
  context item **Deploy war machine (2 actions)**, disabled once deployed or
  without 2 actions.
- Deployed units rotate for **2 actions per 60°** regardless of formation.
- Moving automatically packs up the machine, clears deployment and sets the unit
  to **Scattered**.
- Migration 184 adds `units.deployed_war_machine` and the field mapping.
- The 5-step load/fire card and token card UI remain the next phase.

## Unit→ship attack damage v2 (2026-11-26)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{outstanding,changelog}.md, AGENTS.md

- Unit→ship attacks now resolve each attack separately against ship AC then DT.
- Siege/Huge fire `numberOfAttacks` shots; each penetrating shot damages ship HP
  and destroys `/10` component tons, hits one living crew member, and applies
  Cargo-card cargo loss with floating barrels.
- AoE magic auto-hits, checks DT once, destroys component tons and hits 3/2/1
  crew by radius (>=20 ft / between / <=5 ft).
- Single-target magic remains ship HP only; personal remains zero damage with a
  message.
- Full siege crew/cargo pipeline and the deployed warmachine stay on the phased
  roadmap.

## Explicit unit weapon attack class (2026-11-26)
**Files:** src/packages/units/lib/{weaponParser.ts,unitShipAttack.ts}, src/packages/units/tests/{weaponParser,unitShipAttack}.test.ts, src/components/WeaponEditor/WeaponFields.tsx, docs/dev/{outstanding,changelog}.md, AGENTS.md

- Added an explicit **Attack class** field to unit weapons: Personal / Magic /
  Siege, serialized as a new CSV column.
- Old weapon strings without the column infer: war machine → Siege, area magic →
  Magic, otherwise Personal, so existing content keeps working.
- The ship classifier now reads the authored class; AoE magic still wins for any
  Magic weapon with a positive Magic Dimension.
- No migration (weapon strings are text).

## Unit→ship drops: classification + attack/board routing (2026-11-26)
**Files:** src/packages/units/lib/unitShipAttack.ts, src/packages/units/lib/weaponParser.ts, src/packages/units/index.ts, src/packages/units/tests/unitShipAttack.test.ts, src/components/ScenarioMap/{ScenarioMap.tsx,useMoveActions.ts}, docs/dev/{outstanding,changelog}.md, AGENTS.md

- Added the unit-attack-vs-ship classifier: **personal / single-target magic /
  AoE magic / siege / Huge+** (`sizeCategory >= 300`), plus a best-reaching-weapon
  helper.
- Dropping a unit on a ship no longer stacks:
  - a hero on a hostile ship gets **Board / Attack**;
  - a non-hero with a reaching weapon gets the attack prompt;
  - no reaching weapon/personal-only still consumes the attack action with a clear
    message;
  - ship→unit remains a move only.
- Provisional ship damage uses AC then DT; full magic/siege pipelines and the
  deployed warmachine remain in the phased roadmap
  (`docs/dev/outstanding.md`).
- No migration.

## Ship occupancy, elevated rendering, ship stats (2026-11-26)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useMoveActions.ts,useOverlay.ts,useReactionActions.ts,useCanvasDraw.ts,ScenarioStatsModal.tsx}, src/hooks/useHexGrid.ts, src/packages/world/lib/placedShips.ts, src/packages/battle/lib/battleStats.ts, docs/dev/{08,21,outstanding,changelog}.md, AGENTS.md

- Units, heroes and ships now share one occupancy rule: no stacking and no
  pass-through; landed/airborne bands separate; heroes board instead of
  occupying a ship hex. Non-hero units can no longer move onto a ship.
- Airborne atmosphere ships render with the flying-unit elevation offset and a
  ground shadow; hover hit-testing follows the drawn position. Wildspace stays
  centred.
- Scenario Statistics adds each ship as a one-troop, level-less row (`—` Lv),
  HP = ship HP, with ship-vs-ship/unit damage credited to the ship. Crew rows are
  deferred (documented).
- No migration.

## Remove unused ship catalog image URLs and notes (2026-11-25)
**Files:** src/types/ship.ts, src/packages/ships/lib/{componentMappers.ts,shipMappers.ts,shipRuntime.ts,shipStats.ts}, src/components/ComponentEditor/{ComponentEditor.tsx,ComponentFields.tsx}, src/components/ShipRenderer/ShipLayout.tsx, src/components/ShipEditor/ShipEditor.tsx, src/packages/ships/tests/{componentMappers,shipMappers,...}.test.ts, supabase/migrations/183_ship_catalog_drop_image_url.sql, docs/dev/{02,16,changelog}.md, AGENTS.md

- Removed the unused **Image URL** field and the free-form component
  **Effect / note** and weapon **Note** fields from catalog rows, types, mappers,
  the Component Workshop and the ship card/editor display. Ship images and
  built-in card notes (e.g. command bridge, structural) remain.
- Migration 183 drops `ship_components.image_url`/`effect` and
  `ship_weapons.image_url`/`special`.
- No other migration.

## Ship ground movement, MP/FP pools, terrain legs, claw threat (2026-11-25)
**Files:** src/types/ship.ts, src/packages/ships/lib/{shipGround.ts,shipRuntime.ts,componentMappers.ts,shipMappers.ts,shipCombat.ts}, src/packages/world/lib/mapGeometry.ts, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,ShipTooltip.tsx,useMoveActions.ts,useReactionActions.ts,useOverlay.ts}, src/components/ComponentEditor/{ComponentEditor.tsx,ComponentFields.tsx}, src/components/SettingsModal.tsx, supabase/migrations/182_ship_ground_pools_threat.sql, docs/dev/{02,16,21,changelog}.md, AGENTS.md

- All atmosphere ships now have **MP and FP**. MP is 0 without sails/legs; sails
  set MP = FP with normal MC; a **Terrain legs** component sets authored MP and
  **MC 0** while grounded (legs override sails). Both pools drain together at a
  configurable ratio (default 1:1, floor, integer display).
- **MP only for grounded start+end moves**; any takeoff/landing touch of the air
  uses FP. Grounded legs turn freely at 1 pool point per face; sails/rudder trim
  disabled on the ground. Structure hexes are enterable when ship elevation ≥ the
  structure top (pass-through, no stacking).
- **Melee claw threat**: ship weapons carry a `threat` rating (claws 10 each);
  only a grounded ship projects a one-hex ZoC. No ship base threat.
- Ship Window/tooltip show MP/FP. Migration **182** adds the component fields,
  weapon threat, runtime pool counters and field mapping.
- No other migration.

## Ship area weapons, ram damage, Damage-only weapons, atmosphere speed (2026-11-25)
**Files:** src/hooks/useMagicCast.ts, src/components/ScenarioMap/{ScenarioMap.tsx,useCastActions.ts,MagicCastModal.tsx}, src/packages/ships/lib/{shipDamage.ts,shipStats.ts,componentMappers.ts,shipMappers.ts}, src/types/ship.ts, src/components/ComponentEditor/{ComponentEditor.tsx,ComponentFields.tsx}, src/components/ShipEditor/ShipEditor.tsx, supabase/migrations/181_ship_weapon_drop_damage_formula.sql, docs/dev/{02,16,21,changelog}.md, AGENTS.md

- **Ship area weapons** (`magic_dimension > 0`) now open the shared, realtime
  magic window when they hit a **unit token**. The normal ship attack rolls first;
  on a hit the blast shape/rotation, affected troops and editable save stat/DC are
  placed, then per-troop saves resolve the weapon’s Damage. The shot spends the
  usual card step, hero actions and reload. Ship targets stay direct.
- **Ram damage** is now `floor(effectiveMass/10)d(traveled distance without
  turning)`, dice 1–16 and faces 1–12; target full / attacker half.
- **Weapon damage formula removed**: every non-ram ship weapon uses its authored
  **Damage**; migration 181 drops `ship_weapons.damage_formula`.
- **Atmospheric speed** defaults to acceleration. Ship Editor `0` means “use
  acceleration” and is persisted as the derived acceleration on save; an authored
  non-zero value is never re-checked.
- No other migration.

## Signed ship skill modifiers (2026-11-25)
**Files:** src/packages/ships/lib/shipStats.ts, src/packages/ships/tests/shipStats.test.ts, src/components/ShipRenderer/{ShipLayout,CrewRoster,CrewAdjustDialog}.tsx, src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, docs/dev/changelog.md, AGENTS.md

- Negative ship skill modifiers now render with one sign (`Captaincy -1`, not
  `Captaincy +-1`) in hero/crew hover, Crew Adjust, card hovers and the Best in
  ship skill board. Added the shared `signedBonus` helper; dodge and repair
  verbose bonuses use it too.
- No migration.

## Captaincy display, command-bonus action cost, space-only acceleration (2026-11-25)
**Files:** src/packages/ships/lib/shipStats.ts, src/packages/ships/tests/shipStats.test.ts, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,ShipTooltip.tsx}, src/components/ShipRenderer/{ShipLayout.tsx,CrewRoster.tsx,CrewAdjustDialog.tsx}, docs/dev/{21-ship-runtime,changelog}.md, AGENTS.md

- **Captaincy shows the real value**: `Int + PB − 5` on hero hover, crew hover
  (crew keep CrewSkill: `Int + PB + 2 − 5`), Crew Adjust, the Bridge card hover,
  the Best in ship skill row and the Bridge Command button. Added the shared
  `captaincyBonus` helper.
- **Command bonus also costs one captain action** in addition to the Bridge card
  step. With no action left, the award opens the shared negative-action approval
  dialog instead of silently failing.
- **Ship hover tooltip**: Acceleration now appears only in wildspace; atmosphere
  shows HP, MC and Atmosphere speed.
- No migration.

## Ship hover tooltip on the scenario map (2026-11-24)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/{ShipTooltip.tsx,ScenarioMap.tsx}, docs/dev/{21-ship-runtime,changelog}.md, AGENTS.md

- Hovering a ship image shows a compact tooltip: **ship name**, `HP current/max`,
  **effective acceleration**, **effective MC** (after rudder trim) and the mode’s
  speed — **Declared speed** in wildspace, **Atmosphere speed** in atmosphere.
- Uses the same rotated hull hit box as dragging/right-click; unit tokens win
  when they overlap. Hidden ships and fogged ships (for players) are skipped.
- No migration.

## Ship skill checks say what they do and use DC (2026-11-24)
**Files:** src/packages/ships/lib/shipVerbose.ts, src/packages/ships/tests/shipVerbose.test.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md, AGENTS.md

- Sail maxing, sail trimming, repair’s component check and the ram contest now
  name the action in the **plain message** (`Sail maxing +1 speed`, `Sail
  trimming`, `Repair — …`, `ram contest`), not just in verbose mode.
- Skill-check verbose detail uses **`vs DC`**, never `vs AC`. Added
  `formatShipCheckDetail`; attack rolls keep `formatShipAttackDetail` (`vs AC`).
- Sail and trim command/undo descriptions also name the action and result.
- No migration.

## Repair uses deck targeting instead of a picker (2026-11-24)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21-ship-runtime,changelog}.md, AGENTS.md

- The Hull **Repair** button now enters a deck targeting mode like the Bridge
  Command bonus: damaged cards get a highlighted **Repair** overlay (restore one
  ton), and the Hull card offers **Repair HP** only. Click Repair again to cancel.
- Negative-action approval still uses the shared confirmation dialog when the
  hull has no card steps left or a hull hero has no action.
- The old repair picker modal is removed. No migration.

## Scenario Statistics: HP columns + resizable window (2026-11-24)
**Files:** src/packages/battle/lib/battleStats.ts, src/packages/battle/tests/battleStats.test.ts, src/components/ScenarioMap/ScenarioStatsModal.tsx, src/components/ScenarioMap/TopBar.tsx, docs/dev/{08-combat,changelog}.md, docs/players/{player-manual.md,screenshots/README.md}, AGENTS.md

- Every Scenario Statistics group is now **Troop / Lv / HP**: Starting, Lost and
  Kills each show total unit HP alongside troops and levels, per unit and in the
  alliance rollups.
- `introHp` snapshots at the same moment as `introTroopCount` (end of the unit’s
  own alliance turn; fallback to PLACE HP, then max HP). `hpLost` is gross logged
  HP loss (healing never reduces it). `killHp` is HP damage credited through the
  existing killer payload, so HP-only chip damage counts without changing troops.
- `formatStatsText` (“Share to all players”) includes the HP values.
- The modal has a **bottom-right resize handle**, clamped to the viewport, with
  the table scrolling inside. It starts at 940×560 (or the viewport size).
- No migration.

## Spelljammer skills: Helmsman max(Wis, Int), Int captaincy, DC 20 trim (2026-11-24)
**Files:** src/packages/ships/lib/{shipStats,shipStations,cardSteps,shipRuntime}.ts, src/packages/ships/tests/{cardSteps,shipStats,shipStations}.test.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard,CrewRoster,CrewAdjustDialog}.tsx, src/hooks/useGameEngine.ts, docs/dev/{21-ship-runtime,outstanding}.md, AGENTS.md

- **Helmsman = higher of Wisdom or Intelligence.** Helm control, ramming, the
  floating-cargo barrel dodge, Auto/fill crew priority and the **Best in ship
  skill** Helmsmanship row now use `max(Wis, Int)`. Crew hover summaries show the
  same value. Repair, weaponry, sail maxing and sail trimming are unchanged.
- **Intelligence captaincy is implemented** as the Bridge **Command bonus**
  button. The captain (hero on a fully crewed functional Bridge) awards
  `Int + PB − 5` — possibly negative — to one card; click the button, then click
  the target card. The card shows a thick gold `+N`/`−N` badge at its middle top.
  One award costs one Bridge card step (5 per turn in atmosphere, one per ship
  step in wildspace). A card holds one pending bonus; it is consumed by that
  card's next d20 roll (weapon attack, sail max/trim, repair DC 15 component
  check, ram on the Ram card, barrel dodge on the Helm card) and expires at end
  of turn. Non-roll outputs are untouched.
  **Justification/example:** a captain with Int 14 and PB +2 awards `+1`; an Int
  8 captain awards `−1`, so the badge and roll can be a penalty.
- **Sail trimming DC corrected** from `26 − MC` to `20 − effective MC`, where
  effective MC includes any rudder trim already applied this turn.
- **Sail maxing / rudder trim are once per turn** in both modes (previously
  compared against the wildspace ship step). `mcReduction` now lasts until end of
  turn instead of resetting every step.
- Verbose reports keep showing the d20/4d8 faces and now include the applied
  command bonus on every affected check.
- **Charisma captaincy** (encourage crew auto-load up to Cha times per turn,
  likely with a check/limit) is documented as future work only.
- No migration.

## Station names in undo/redo messages (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md, AGENTS.md

- Hero station moves, Fill station and Empty station still post no live Messages
  entry, but their command/undo descriptions now name the station:
  `hero moved to Sail on Gunboat E`, `Gunboat E: filled Cargo`,
  `Gunboat E: emptied Helm`.
- Weapons include their deck region when the same weapon name appears more than
  once: `Ballista light (Port)`. If a region has several identical weapons, an
  ordinal is added: `Ballista light (Port 2)`.
- No migration.

## Silent free station actions (2026-11-24)
**Files:** src/hooks/useGameEngine.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md, AGENTS.md

- **Hero station moves, Fill station and Empty station are silent.** They are
  free bookkeeping actions with no useful table-facing content, so they no longer
  add a Messages entry. The command log still records them for undo/replay.
- `execute` gained an optional `silent` flag that suppresses only the chat
  message; server writes, realtime, and undo are unchanged.
- No migration.

## Scenario banner reserved for Halloween Siege (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{19,changelog}.md, AGENTS.md

- Removed the bottom banner/toast from sail maxing, rudder trim, repair, ram,
  manual weapon load and crew auto-load. Those actions now appear only in the
  Messages log; warnings such as “already succeeded” or “no card steps left” also
  use `addMessage`.
- Ram now posts a normal hit/miss message; its verbose roll details are unchanged.
- The scenario toast banner remains reserved for the **Halloween Siege wave
  completion** notice.
- No migration.

## Campaign ships scroll with the selector and show image/mass (2026-11-24)
**Files:** src/components/ScenarioMap/ShipSelector.tsx, docs/dev/changelog.md, AGENTS.md

- Campaign ships remain first in the Ship Selector but now live inside the same
  scroll container as the library ships, so they are no longer pinned while the
  list scrolls.
- Each campaign family card now uses the **latest version's ship image** and shows
  its **total mass**, matching the library ship cards, while keeping the campaign
  name, serial, version count and scenario label.
- No migration.

## Repair dice + DC 15 component check and ship-check verbose rolls (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Repair verbose dice.** The `4d8` HP roll now records its faces and repair
  bonus. Restoring a damaged component is a **DC 15 repair check** (`d20 + repair
  bonus`); failure still consumes the kit/card step but restores no ton. Verbose
  output shows both rolls, e.g.
  `Gun Boat E repaired +27 HP {4d8: 3,5,2,6} +8 and {D20+8 vs DC 15: 17} restored 1 ton of Mangonel (Catapult) (-1 repair kit)`.
- **Other ship checks show dice.** Sail maxing and rudder trim verbose lines now
  include the `D20` face/bonus/DC. Ram verbose includes the `D20` and the
  `mass d speed` damage faces. Floating-barrel dodge notes show the helm `D20`
  and collision damage faces.
- No migration.

## No-crew max-target roll + damaged cargo capacity display (2026-11-24)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,DryDockWindow.tsx}, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/CargoManifest.tsx, src/packages/ships/{lib/cargoDamage.ts,tests/cargoDamage.test.ts}, docs/dev/{21,changelog}.md, AGENTS.md

- **No crew → no max-target roll.** A penetrating ship hit only rolls
  `1..max_targets` when the struck card has living occupants; otherwise the
  verbose crew-target line is omitted entirely.
- **Effective cargo capacity display.** Cargo now shows
  `used / effective (design)t` when Cargo-card damage has reduced the hold, e.g.
  `3 / 9 (12)t`. Scenario Ship Window uses the live box state; dry dock uses the
  viewed version's damage; the library Ship Editor remains full capacity.
  Cargo simulation and performance-mass math still use the design capacity.
- **Cargo hit probability confirmed.** With 6 tons of food in a 12-ton hold the
  successive chances are 6/12, 5/11, 4/10 because boxes are sampled without
  replacement; an empty box consumes the hit (current behaviour retained).
- No migration.

## Reordered verbose ship-fire report (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/packages/ships/{lib/shipVerbose.ts,tests/shipVerbose.test.ts}, docs/dev/{21,changelog}.md, AGENTS.md

- Verbose ship-fire messages now read top-down: hit header, attack roll, damage
  roll, boxes destroyed, card destroyed, crew roll/hits/kills, then cargo.
- The crew line is `{1d3: 3} → 3 crew hit (names) 3 killed` instead of the old
  “crew targets … → hit” suffix. Component lines use “boxes destroyed;” and the
  card-destruction line uses “- crew and heroes removed;”.
- Plain messages are unchanged.
- No migration.

## Barrel contents in the right-click menu; no effect reordering (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{10,changelog}.md, AGENTS.md

- Right-clicking a floating-cargo hex now shows **Floating cargo** with
  `50% of [merged items]` instead of the stored “Floating cargo barrel” name.
  The per-hex Manage-all list uses the same label.
- Removed the **Manage all…** header button from the right-click Effects menu;
  the full per-hex list remains available with Shift + double-click.
- Removed the **Move up / Move down** effect-order buttons from the right-click
  Effects menu. Drawing order is automatic and players no longer need to manage
  it.
- No migration.

## Merged floating-cargo barrels with seeded cluster marker (2026-11-24)
**Files:** src/types/gameProtocol.ts, src/packages/ships/{lib/cargoDamage.ts,tests/cargoDamage.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts,MapInfoTooltip.tsx}, docs/dev/{21,changelog}.md, AGENTS.md

- **One logical debris barrel per hex.** Cargo boxes destroyed in the same hex now
  merge into one `cargo_debris` zone: same-name/same-category contents sum and
  `barrelCount` records how many original boxes were merged. Legacy multiple
  zones at one hex are coalesced when a new hit lands and when rendered.
- **Up to three barrel markers.** A merged count of 1/2/3+ draws one, two or three
  small barrels (3 as a triangle). Each barrel has a different rotation derived
  deterministically from the hex coordinate, so the same hex always looks the
  same. The old count badge is removed.
- **One collision per hex.** The merged barrel still triggers one Helm dodge;
  failure destroys it. Tooltips show `50% of [merged items]` without a barrel
  count.
- **Justification/example:** two ore boxes and one furniture box destroyed in the
  same hex become one barrel containing the summed ore and furniture; the marker
  shows three barrels in a seeded triangle. No migration.

## Shared unsaved-changes guard for every library editor (2026-11-24)
**Files:** src/hooks/useUnsavedChanges.ts, src/components/shared/UnsavedChangesModal.tsx, src/components/{ComponentEditor/ComponentEditor.tsx,StructureEditor/StructureEditor.tsx,EffectEditor/EffectEditor.tsx,WeaponEditor/WeaponEditor.tsx}, docs/dev/{19,changelog}.md, AGENTS.md

- **Weapon/Component Workshop is dirty-protected.** Switching tabs, selecting
  another component/weapon/armor, New/Clone, or Main Menu with unsaved edits now
  opens Save / Discard / Cancel. Save continues to the queued action only on
  success; the browser also warns on tab close/reload.
- **Unified across the remaining editors.** Structure Editor, Effect Editor and
  Weapon Editor now use the same shared `useUnsavedChanges` hook and
  `UnsavedChangesModal`. Ship Editor and Unit Editor keep their existing
  behaviour and dialog style.
- **Justification:** every saveable library editor should behave the same when
  leaving a draft; previously only Ship/Unit protected unsaved work, so a
  component or effect could be lost by clicking another row.
- No migration.

## 90° firing sectors + destroyed-card occupant cleanup (2026-11-24)
**Files:** src/packages/ships/{lib/shipCombat.ts,lib/shipStations.ts,tests/shipCombat.test.ts,tests/shipStations.test.ts}, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Four ~90° firing sectors.** `shipTargetArc` now resolves the target’s centre
  bearing around the ship and assigns bow (±45°), starboard (45°–135°), stern
  (135°–225°) or port (225°–315°), matching the dial. Hex boundaries are assigned
  by centre angle.
- **Destroyed cards clear occupants.** Weapon or ram damage that removes a card’s
  last box returns its NPC crew to reserve, clears hero station keys (heroes fall
  back to Deck/Cargo), clears positions, sets the card’s crew slots to 0, rejects
  Fill station and blocks hero movement onto it. Cleanup rides the same command,
  so undo restores occupants.
- **Justification/example:** a destroyed Bridge no longer acts as a captaincy
  station just because crew are still listed there; a destroyed Helm cannot be
  refilled and a hero cannot be dragged onto it. Firing arcs now match the
  four-quarter dial instead of 120°/120°/60°/60° hex-direction sectors.
- No migration.

## Larger ship-window hero tokens (2026-11-24)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- Ship-window hero tokens are now **20% larger** (`min(card width, card height)
  × 1.2`) so they read more clearly against the cards. The hitbox follows the
  larger token, and the 200%-zoom × DPR backing canvas keeps it crisp. No
  migration.

## Cargo barrels, crisp hero tokens, firing-area preview (2026-11-24)
**Files:** src/components/ScenarioMap/{useCanvasDraw.ts,MapInfoTooltip.tsx,ScenarioMap.tsx}, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Floating cargo is drawn as a barrel** (body, lid, hoops) instead of a crate;
  messages/tooltips say “barrel”. The `cargo_debris` data is unchanged.
- **Hero tokens are rendered at the maximum deck resolution.** Canvas backing
  size is `token size × 200% max deck zoom × devicePixelRatio`, so the token is
  crisp at max zoom; CSS scales it down as the deck zooms out. No size change.
- **Weapon free-fire preview.** While a weapon is selected, the map overlay
  highlights the legal firing area using current facing/arcs: white for normal,
  amber for the disadvantage band, and nothing below minimum range, outside the
  arc, or beyond maximum range.
- No migration.

## Destroyed Bridge/Helm access, non-shrinking deck, arc dial (2026-11-24)
**Files:** src/packages/ships/{lib/shipAccess.ts,tests/shipAccess.test.ts}, src/components/ShipRenderer/{ShipLayout.tsx,ShipComponentCard.tsx,WeaponArcIcon.tsx}, docs/dev/{21,changelog}.md, AGENTS.md

- **Destroyed Bridge/Helm lose their role powers.** `shipAccess` now considers only
  functional station cards: a destroyed Bridge cannot make a captain or grant
  reveal-all/manage-all, and a destroyed Helm cannot make a helmsman, reveal all
  cards, or act as the command fallback. A hero standing on the wreck sees only
  that card. Movement was already gated by the functional-helm checks.
- **Deck rotation no longer shrinks.** The runtime deck rotates in 60° steps
  around its centre with counter-rotated cards; the previous fit-down scale was
  removed so cards keep their normal size. The rotated footprint is viewed with
  pan/zoom.
- **Weapon firing-arc dial follows facing.** `WeaponArcDial` gains a `rotation`
  prop; `ShipLayout` passes `facingStep × 60`, so the sectors point the same way
  as the map ship while the card itself stays upright. The editor dial stays
  north-up.
- **Tests:** destroyed Bridge/Helm access and destroyed-Helm command fallback.
- No migration.

## Ship no-op moves, serial labels, facing-rotated deck (2026-11-24)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx}, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- **Same-hex drops are no-ops.** Dragging a ship back onto its current hex now
  returns immediately: no `SHIP` command, no “moved” message, no crate dodge.
- **Serial-bearing ship labels.** Every ship message in `ScenarioMap` now uses
  `name + alphaLabel(serialNumber)` — e.g. **Gunboat E** — matching the ship
  window title and unit/hero naming.
- **Deck follows facing.** The runtime ship window passes `ship.facing` to
  `ShipLayout`; the deck region arrangement rotates in 60° steps while each card
  and region label is counter-rotated to remain upright/axis-aligned. The Ship
  Editor/dry-dock schematic remains north-up. The rotated footprint is scaled to
  fit, with the existing pan/zoom for inspection.
- **Justification/example:** a south-facing Gunboat E previously showed a
  north-up Bow-at-top deck, which made the facing ambiguous. The deck now turns
  with the ship, but card text never rotates; dragging the same ship back onto
  its own hex no longer logs a false move.
- No migration.

## Stop panel lists scrolling the whole map (2026-11-24)
**Files:** src/components/ScenarioMap/{MessagesPanel.tsx,UndoDebugPanel.tsx,HalloweenSiegeWindow.tsx}, docs/dev/{19,changelog}.md, AGENTS.md

- Moving a hero between ship cards posts a routine message. `MessagesPanel` used
  `scrollIntoView`, which walks every scrollable ancestor and could scroll the
  document up by the top-bar height, making the banner disappear until an F11
  fullscreen toggle reset the viewport.
- `MessagesPanel` and `UndoDebugPanel` now scroll their own list containers with
  `el.scrollTo({ top: el.scrollHeight })`; they never touch the document.
- `HalloweenSiegeWindow` now scrolls its wave container to the selected wave
  within the list instead of `scrollIntoView`; the wave refs are wired up.
- Added the no-`scrollIntoView` rule to `docs/dev/19-ui-panels-and-floating.md`.
- No migration.

## Hero tooltip shows actions instead of raw stats (2026-11-24)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21,changelog}.md, AGENTS.md

- The ship-window hero token tooltip replaces the STR/DEX/CON/INT/WIS/CHA line
  with **Actions: unused/total** (red at 0), using the scenario's
  `hero_actions_per_turn` setting. The six skill bonuses remain underneath, so
  the tooltip is still useful when the token's action badge is hard to read.
- No migration.

## All-hero Best in ship skill + canonical skill order (2026-11-24)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, src/components/ShipRenderer/{ShipLayout.tsx,CrewRoster.tsx,CrewAdjustDialog.tsx}, docs/dev/{21,changelog}.md, AGENTS.md

- **Every living boarded hero counts.** Best in ship skill previously included
  only heroes in reserve/Deck/Cargo, so a hero's skill vanished as soon as they
  moved to a real station. It now uses every living boarded hero plus every living
  crew member.
- **Captaincy added to hover summaries.** Hero and NPC crew mouseovers and the
  Crew Adjust “Ship handling” block now show Captaincy (INT), which was already in
  Best in ship skill.
- **One canonical order everywhere.** Repair (STR), Weapon (DEX), Sail maxing
  (CON), Captaincy (INT), Sail trimming (INT), Helm (WIS). Best in ship skill is
  vertical in that order; the 2-column hover/dialog grids are ordered
  Repair/Captaincy, Weapon/Sail trimming, Sail maxing/Helm so left-column
  top-down then right-column top-down reads in the same sequence. Crew cost and
  Proficiency/CrewSkill moved to their own rows.
- No migration.

## Verbose ship-fire dice breakdown (2026-11-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/packages/ships/{lib/shipVerbose.ts,index.ts,tests/shipVerbose.test.ts}, docs/dev/{21,changelog}.md, AGENTS.md

- Ship weapon shots now always record a verbose message alongside the plain one.
  Verbose mode shows the `D20` attack roll (both faces and the chosen lower roll
  on disadvantage), the damage formula's individual faces and total, the
  `max_targets` roll with the capped crew count and affected names, plus
  component tons, cargo lost, and floating-crate count.
- The plain message is unchanged. Unit targets use the same attack/damage
  breakdown; `max_targets` remains ship-only.
- Uses `rollDamageDetailed` and the existing unit-verbose `{D20+6 vs AC 15: 17}` /
  `{2d10: 9,7,7}` house style.
- No migration.

## Ship weapon component/crew damage, cargo loss and floating crates (2026-11-24)
**Files:** src/types/{ship.ts,gameProtocol.ts}, src/packages/ships/{lib/shipCombat.ts,lib/shipMappers.ts,lib/componentMappers.ts,lib/shipCrewDamage.ts,lib/cargoDamage.ts,index.ts,tests/shipCombat.test.ts,tests/shipCrewDamage.test.ts,tests/cargoDamage.test.ts}, src/components/ComponentEditor/{ComponentEditor.tsx,ComponentFields.tsx}, src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts,MapInfoTooltip.tsx}, supabase/migrations/180_ship_weapon_max_targets.sql, docs/dev/{02,16,21,changelog}.md, AGENTS.md

- **Component tons:** a penetrating ship hit now destroys
  `floor(damage / 10)` tons on the struck card (15 → 1, 21 → 2, 49 → 4), capped
  at the card's remaining boxes. A deflected hit still does nothing.
- **Crew targets:** independent of component tons, roll `1..max_targets` and
  wound `min(roll, living occupants)` distinct crew/heroes on the struck card;
  each takes the full shot damage. NPC crew at 0 HP die and leave the station;
  heroes lose unit HP. Effective sails/rudders update automatically.
- **`max_targets`:** new `ship_weapons.max_targets` (NOT NULL, default 1, check
  `>= 1`), mapped through the Component Workshop. Migration 180 seeds Mangonel
  rows to 3; Ballista remains 1. **Apply 180 in Supabase.**
- **Cargo:** pack into `effectiveCapacity = max(0, capacity − destroyed Cargo
  boxes)`; full one-ton groups first (1 general ton, 10 repair kits, 200
  food/water days), leftovers last. Each cargo ton rolls one box from the
  shrinking pool; destroyed contents leave the manifest and are named in the hit
  message.
- **Floating crates:** every non-empty destroyed box leaves a `cargo_debris`
  ground zone at the hit hex. Hover shows `50% of [items]`; percentage rounding is
  deliberately undefined because category units vary. The DM can remove a crate
  from the hex-effects list; recovery is manual.
- **Crate collision:** entering a crate hex rolls Helm dodge
  `d20 + best helm Dex` vs DC 15; failure deals
  `current ship mass d current ship speed` and destroys every crate in that hex;
  the crate never stops the ship. One check per crate hex on the path.
- **Justification/example:** the example volley (10/15/21/49 vs DT 15) discards
  the 10, destroys 1 Bridge ton + wounds one crew for 15, destroys 2 Sail tons +
  can kill a crew (removing more sails from the effective count), and destroys 4
  Cargo tons while naming the lost cargo and leaving its 50% crates.
- No schema change for crates (jsonb); migration 180 only for `max_targets`.

## Cargo header fits the Ship Window; compact cargo rows (2026-11-23)
**Files:** src/components/ShipRenderer/{CargoManifest.tsx,CrewRoster.tsx}, docs/dev/{16,21,changelog}.md

- **Two-line cargo title.** The header now renders **Cargo** / **manifest** on two
  lines, with the capacity badge and Add cargo button vertically centred on the
  same row. In the Ship Window's fixed 210px left panel this stops the fraction
  and button from being squeezed.
- **Compact cargo rows.** The Category column is removed from the list; the
  category is still chosen in the Add/Edit dialog and appears in the name's hover
  title. **Qty** now shows only the number; its unit is in the dialog and the Qty
  hover title. The freed width goes to the name column.
- **Crew Level header.** The header and rows now share the same grid gap, and the
  **Level** label is nudged slightly left so it sits over the level values.
- No migration.

## Unified crew/cargo add buttons (2026-11-23)
**Files:** src/components/ShipRenderer/{CrewRoster.tsx,CargoManifest.tsx}, src/components/ShipEditor/ShipEditor.tsx, src/components/ScenarioMap/ShipWindow.tsx, docs/dev/{16,21,changelog}.md

- **One Add crew button.** The shared crew frame now puts **+ Add crew** on the
  top right in the same green/yellow style as the other add buttons, and the
  full-width add row is gone. The Ship Editor no longer renders its own duplicate
  button, so editor, dry dock, and Ship Window share one control. In a read-only
  preview the button is visible but disabled.
- **Auto/Clear moved to the footer.** The Ship Window's **Auto** and **Clear**
  buttons now sit in a footer row at the bottom of the reserve frame, freeing the
  header for Add crew. Dead-group Revive/Discard stay on their rows.
- **Cargo header.** The shared cargo frame now has **+ Add cargo** on the top
  right and places the **used / total capacity** fraction between the **Cargo
  manifest** title and the button. The full-width add row is removed. The
  over-capacity warning is inline in the load badge, so it cannot collide with
  the button. Read-only previews show the button disabled.
- **Justification:** the editor had two Add crew controls and the cargo frame had
  a row-level Add button, while the other create actions sit top right. One
  predictable header action per frame keeps the roster/cargo panels consistent
  across the editor, dry dock, and in-game window.
- No migration.

## Shared sail/rudder manning, damage-scaled hardware, effective speed (2026-11-23)
**Files:** src/packages/ships/{lib/shipStats.ts,lib/shipStations.ts,lib/shipCombat.ts,lib/shipManning.ts,index.ts,tests/shipStats.test.ts,tests/shipStations.test.ts,tests/shipCombat.test.ts,tests/shipManning.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,ShipWindow.tsx,SpeedDeclarationPanel.tsx}, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{16,21,changelog}.md, AGENTS.md

- **One shared sail/rudder crew pool.** Minimum crew is now one helm plus
  `max(1, ceil((sails + 2 × rudders) / 4))`: one crew mans 4 sails or 2 rudders,
  and spare capacity covers the other group. Two sails + one rudder need one
  crew, not two; the old per-card minimums are gone. `computeComponentCrew` and
  `computeFullCrew` use the same pool.
- **Card capacity uses ceiling.** `shipStationCards` and the Sail aggregate use
  `max(1, ceil(survivingSails / 4))` (was `floor`), so every surviving sail can be
  covered when enough crew are assigned. Rudder cards keep
  `max(1, ceil(survivingRudders / 2))`.
- **Auto assign follows split duty.** It fills the combined demand only, prefers
  a side with no crew (Sail first), then the Rudder, then either. Card slots stay
  the manual maximum, and the hero-vacancy pull remains exactly-one-slot.
- **Destroyed boxes shrink the hardware.** `survivingSailRudder` turns box
  damage into surviving counts: a Sail box is one sail; combined Rudder cards use
  `ceil(survivingTons / 1.5)` so a rudder is not destroyed until its full mass is
  gone. **Justification:** most things in D&D are not destroyed until HP 0, so
  10.5 t minus 1 t = 9.5/1.5 = 6.33 → **7** rudders, minus 2 t = 8.5/1.5 = 5.67
  → **6**; the requirement drops only at 7.5/1.5 = **5**. Sail/Rudder card crew
  slots shrink with those counts.
- **Effective stats drive movement.** New `shipManning.ts` derives
  `effectiveShipStats` (design snapshot plus current manning) and
  `effectiveSailRudderCounts`. Acceleration **and** MC are recalculated from the
  effective counts, and ScenarioMap (drag overlay, moves, turns, rudder checks,
  speed declaration) plus SpeedDeclarationPanel use them. The Ship Window shows
  an **Undermanned** note with effective/surviving sails and rudders.
- No migration.

## Station crew capacity and the exactly-one-vacancy pull rule (2026-11-22)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/packages/ships/{lib/shipStations.ts,tests/shipStations.test.ts}, docs/dev/{21,changelog}.md

- **Helm/Command bridge capacity now matches the card.** `shipCardHeroCapacity`
  multiplied the component crew by the ship-wide helm/bridge count, so a one-slot
  Helm card on a two-helm ship accepted two occupants. It now uses the card's own
  crew requirement, exactly like `shipStationCards` and the crew circles.
- **Auto-pull only for exactly one empty slot.** Moving a hero out of a card now
  pulls one reserve crew only when a living, unassigned crew member exists **and**
  the vacated card has exactly one empty slot (`needsStationReplacement`). Full
  cards and cards with two or more free slots never auto-pull.
- **Hero entry trims excess crew.** Moving a hero into a card removes as many
  crew as needed to fit (instead of at most one), and rejects the move when the
  hero cannot fit — repairing any station over-filled before this fix.
- **Justification:** the Helm showed one slot but the move code believed it had
  two, which produced the hero-plus-crew and two-crew states. Matching the card's
  visible capacity and gating the auto-pull on a single vacancy makes the roster
  behaviour predictable on every card type.
- **Example:** one-slot Helm → hero in: hero only; hero out: one crew; hero in:
  the crew is displaced. A three-slot weapon with one crew and one hero (one
  vacancy) pulls one replacement; with two vacancies it pulls none.
- No migration.

## Browse campaign versions in the dry dock (2026-11-22)
**Files:** src/components/ScenarioMap/DryDockWindow.tsx, src/components/ShipEditor/ShipEditor.tsx, src/packages/ships/{lib/campaignShips.ts,tests/campaignShips.test.ts}, docs/dev/{21,changelog}.md, docs/players/campaign-ships.md

- The dry-dock version navigator now **loads each version’s stored design into
  the middle and right panels**. The current version stays editable; any other
  version opens in **read-only preview** (save bar hidden, fields and pickers
  disabled) with the window subtitle naming the previewed version.
- The left panel in preview shows the version details and a **diff/cost against
  the previous version** (its `parent_id`): labour + equipment only, crew/cargo
  excluded, using the existing refit summary. The root shows “First version — no
  earlier version to compare.” Switch back to the current version with the same
  dropdown/arrows.
- Leaving a dirty current version asks **“Discard unsaved refit changes?”** before
  switching; after Save as new version the view jumps to the new current version.
- New pure helper `campaignPreviousVersion(version, rows)` (+tests).
- **Justification:** versions are only useful if you can inspect their design;
  previously the navigator changed labels while the builder always showed the
  current ship. Read-only preview avoids any risk of editing a frozen version.
- **Example:** select “Gun! II” → the builder shows its old loadout read-only and
  the left panel lists the changes and cost from “Gun!”; select “Gun!” (the root)
  → “First version — no earlier version to compare.”
- No migration.

## Toasts and top-bar-aware panel; DM auto-takes the dry-dock lease (2026-11-22)
**Files:** src/components/Toast.tsx, src/components/ScenarioMap/{TopBar.tsx,ScenarioMap.tsx}, src/components/Lobby.tsx, docs/dev/{19,21,changelog}.md

- The scenario toast moved from the top-centre to the **bottom-centre of the map**
  (above the reaction toolbar), so it no longer covers the top bar, and it now
  has a **×** close button. Toasts no longer auto-hide; they stay until dismissed
  or replaced. The Lobby toast follows the same rules.
- `TopBar` reports its rendered height through a `ResizeObserver`; the game left
  panel is positioned at `topBarHeight + 8` instead of a fixed `top-14`. When
  narrow screens wrap the bar buttons, the panel drops below the taller bar
  rather than being covered.
- The DM now **takes the dry-dock editor lease automatically** when the dock opens
  (or reloads) and the lease is free, so the builder starts editable. If another
  participant holds it, nothing changes.
- **Justification:** a toast should not mask persistent controls, fixed offsets
  break when the header wraps, and requiring the DM to click their own name for
  the obvious editor was pure friction.
- **Example:** narrow the window until the top bar wraps → the left panel moves
  down; open a dry dock → the DM is already the editor; a long sail summary stays
  until its × is clicked.
- No migration.

## Dry-dock success messages go to the Messages log (2026-11-22)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21,changelog}.md

- “Save refit”, “Save as new version” and “Make/Convert Campaign Ship” now post
  their success line to the **Messages** panel (`addMessage`) instead of a
  centered scenario toast.
- **Justification:** these are routine confirmations, and the centered toast
  covered the top banner bar. Toasts stay for exceptional/table-wide events such
  as the Halloween Siege completion.
- **Example:** after **Create version**, “GunGun is now the active campaign
  version.” appears in the Messages tab, and the top banner stays readable.
- No migration.

## Fix ambiguous numeral in fork_campaign_version (2026-11-22, migration 179)
**Files:** supabase/migrations/179_fork_numeral_ambiguity.sql, docs/dev/{02,changelog}.md

- “Save as new version” failed with `column reference "numeral" is ambiguous`.
  The PL/pgSQL variable `numeral` in `fork_campaign_version` had the same name as
  `ship_campaign.numeral`, so the recursive CTE that finds the family's highest
  numeral could not resolve the bare name.
- The variable is renamed to `new_numeral` and the CTE column to
  `family_numeral`; behaviour is unchanged (max family numeral + 1, or 1 when the
  version was renamed).
- **Justification:** PostgreSQL reports ambiguity whenever a column and a
  PL/pgSQL variable share a name in a query; renaming removes the trap permanently
  instead of relying on `#variable_conflict` inside one function.
- **Example:** “Gun!” → **Create version** now commits “Gun! II” instead of
  failing with the ambiguity error.
- **Apply migration 179 in Supabase.**

## Dry dock keeps the left panel; both bottom resize handles (2026-11-22)
**Files:** src/components/shared/DraggablePanel.tsx, src/components/ScenarioMap/{ScenarioMap.tsx,DryDockWindow.tsx}, docs/dev/{19,21,changelog}.md, docs/players/campaign-ships.md

- The game’s left panel (Map / Unit Selector / Messages / …) is no longer
  unmounted during a dry dock. It was hidden by `!controlsLocked`, and
  `controlsLocked` includes the dry-dock pause; the panel is now hidden only for
  replay / DM-gone. Messages, participants, teams and the room stay usable while
  the table is paused.
- **Token placement stays paused**: the Unit Selector, Ship Selector and campaign
  ship drags return early with “The table is paused while the dry dock is open.”
  Everything else in the panel remains usable.
- The dry dock’s default window position now respects the panel side: it opens to
  the right of a left-docked panel (or left of a right-docked one), sized to the
  remaining viewport. A saved size still wins and the window stays fully movable.
- `DraggablePanel` gained a **bottom-left resize handle** (right edge fixed) next
  to the existing bottom-right one, so both the dry dock and the ship window can
  be resized from either lower corner. Size persistence is shared.
- **Justification:** the dry dock pauses the table, not the conversation; the DM
  and players still need the Messages panel. Hiding the whole panel was a bug
  from reusing `controlsLocked` for both “locked” and “hidden”.
- **Example:** open the dry dock → the Messages tab remains visible beside the
  window; dragging a unit from the Unit Selector is refused with the pause notice.
- No migration.

## Dry dock is a window; no local hide state (2026-11-22)
**Files:** src/components/shared/DraggablePanel.tsx, src/components/ScenarioMap/{DryDockWindow.tsx,ScenarioMap.tsx}, src/components/ShipEditor/ShipEditor.tsx, src/components/ImagePickerModal.tsx, src/hooks/useCampaignShips.ts, docs/dev/{19,21,changelog}.md

- The dry dock is now a movable, resizable **window** (`DraggablePanel`, z 150)
  instead of a full-screen overlay. It has a title bar with **End dry dock** in
  the top-right, per-client size persistence (`quitter.dryDock.size`), and a
  viewport-clamped restore/resize so a big-monitor layout still fits a smaller
  screen.
- `DraggablePanel` gained `closeLabel`, `bodyClassName` and `initialSize`; its
  restored size is clamped on mount and re-clamped on window resize.
- **Removed the local hide/Reshare state.** The window is visible for the whole
  session; only the DM closes it. The footer **Cancel** and the title-bar close
  both end the shared session (players see “The DM ends the dry dock”). This
  fixes the broken state where Cancel hid the window but left the table locked
  with no dry-dock UI.
- `dry_dock_revision` is no longer bumped (column retained for compatibility).
- **“Save as new version” errors are shown in the prompt.** The fork RPC's
  message (slot taken, not the carrier, not the owner, missing migration) is
  displayed inline instead of only landing in the Messages log behind the window.
- Nested editor layers were raised to survive the windowed dock: the Ship
  Editor's card menu (250) and clone/delete/unsaved modals (260), and the shared
  image picker (300) now sit above the dry-dock window.
- **Justification:** a paused table must never be able to lose its only control
  surface. A per-client window also lets each player fit the editor to their own
  screen.
- **Example:** a player on a 1366×768 laptop can resize the dry dock to fit; the
  DM closes it with **End dry dock** and the table unlocks for everyone.
- No migration.

## Campaign version numbering is server-authoritative (2026-11-22, migration 178)
**Files:** supabase/migrations/178_campaign_numbering.sql, src/packages/ships/{lib/campaignShips.ts,tests/campaignShips.test.ts}, src/hooks/useCampaignShips.ts, src/components/ScenarioMap/{ScenarioMap.tsx,DryDockWindow.tsx}, src/components/CampaignShipManager/CampaignShipManager.tsx, docs/dev/{02,21,changelog}.md, docs/players/campaign-ships.md

- Fixed the bug where a second refit reused the previous numeral (“John Doe II”
  twice): the dry dock was handed the **current version** instead of the family,
  so the next-numeral calculation ran on an empty list. It now receives the whole
  family (`campaignFamilyOf`), and `campaignNextNumeral` seeds from the parent so
  a partial list can never go backwards.
- **The server assigns the numeral.** `fork_campaign_version` derives
  `max(family numeral) + 1` (or 1 when the version was renamed) and builds the
  display name itself (`roman_numeral`), so the client can no longer desync the
  name. The prompt’s number is only a preview.
- **Family labels are scenario-free**: the root’s base name is the family label
  (“John Doe”), while each version still appends its scenario (“John Doe II —
  test 100”) in lists.
- Added an owner-only **Renumber** repair in the Campaign Ship Manager that
  renumbers a family 1..N by creation order and refreshes carrier names; use it
  to clean up families created before this fix.
- **Justification:** names are display only, but a duplicate numeral made two
  different versions indistinguishable. Deriving the numeral from the family on
  the server removes the whole class of drift and makes the existing repair
  possible.
- **Example:** “John Doe” → refit → “John Doe II” → refit → “John Doe III”
  (previously both refits produced “John Doe II”).
- **Apply migration 178 in Supabase.**

## Structure instances keep their template (2026-11-22)
**Files:** src/types/structure.ts, src/packages/movement/lib/mapStructures.ts, src/packages/movement/tests/mapStructures.test.ts, src/components/MapEditor/MapEditor.tsx, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{18,changelog}.md

- Every placed structure now stores a full `template` snapshot in its instance.
  The Map Editor brush and the in-scenario Structure brush write it at placement;
  assigning a reusable map copies it into `scenarios.map_data.structures`.
- Runtime lookups build the template map with
  `structureTemplatesWithSnapshots(structures, library)`: placed snapshots
  override the shared library, so a map is self-contained. Editing or deleting a
  structure template can no longer change or break structures already placed on
  another DM's map.
- Instances placed before this change have no snapshot and keep falling back to
  the live library (legacy behaviour).
- **Justification:** creator-locked deletion (migration 177) stopped other DMs
  from deleting a template, but a creator could still delete their own template
  while another DM's scenario used it, leaving dangling `templateId`s. Structures
  are now snapshotted like ships and effects, so ownership and reference
  integrity are independent.
- **Example:** Ark places a gate on test 100 and deletes the gate template from
  the Structure Workshop. The gate on test 100 keeps its HP, AC, door and climb
  rules; a fresh map has no gate to place until a template is authored again.
- No migration (jsonb payload only).

## Creator-locked editor content (2026-11-22, migration 177)
**Files:** supabase/migrations/177_content_ownership.sql, src/packages/infra/{index.ts,lib/contentOwnership.ts,tests/contentOwnership.test.ts}, src/hooks/useContentOwnership.ts, src/components/shared/ContentOwnership.tsx, src/components/{UnitEditor.tsx,WeaponEditorModal.tsx,WeaponEditor/WeaponEditor.tsx,EffectEditor/EffectEditor.tsx,StructureEditor/StructureEditor.tsx,ShipEditor/ShipEditor.tsx,ComponentEditor/ComponentEditor.tsx,MapEditor/MapEditor.tsx,ScenarioMap/HalloweenSiegePresetBar.tsx}, src/packages/{infra/lib/templateMappers.ts,infra/lib/weaponMappers.ts,effects/lib/effectTemplates.ts,movement/lib/structureTemplates.ts,world/lib/{mapEntities,halloweenSiegePresets}.ts,ships/lib/{shipMappers,componentMappers,cargoManifest}.ts}, src/types/{gameProtocol,ship,structure}.ts, docs/dev/{02,16,22,README,changelog}.md

- Every authoring table now records `owner_id`: unit templates + races/mounts/
  weapons/armors/types, ship templates + component/weapon/armor/cargo catalogs,
  maps, effect templates, structure templates and siege presets.
- **Only the creator or an admin may update/delete** a row. Rows with
  `owner_id NULL` (legacy and seeded/system content) are **admin-only**. The rule
  is enforced by a row trigger, so the existing capability RLS policies are
  unchanged; inserts always take `auth.uid()` and ownership cannot transfer.
- **Scenario tokens are exempt**: owning a ship or unit does not restrict moving,
  damaging, boarding, refitting or deleting it on a map.
- Editor UI: every list has an owner filter defaulting to **All content** (so DMs
  can reuse existing work), owner chips on rows, a read-only notice with
  **Clone to edit** for other DMs' content, and an admin-only **Owner deleted**
  filter for orphaned content. The Unit Editor weapon picker shows owner chips
  too, and the Map Editor gained a **Clone** action so another DM's map can be
  copied into an owned one. Deleting a component/weapon that another DM's ship
  template uses is blocked with a “clone instead” message (admins may override).
- Normalised the unused `created_by` columns on `maps`,
  `map_effect_templates`, `map_structure_templates` and siege presets to
  `owner_id`.
- **Justification:** one DM could silently rewrite another DM's unit, weapon,
  ship or map. Creator locking keeps the library shared and readable while
  making authorship explicit; admins retain curation of legacy/seed rows.
- **Example:** Sam opens the Unit Editor (filter: All content), selects Ark's
  “Elf”, sees `Read-only — created by Ark`, clicks **Clone to edit**, and edits
  “Elf (River)”. Ark's row is untouched.
- **177 applied.**

## Campaign ships replace persistent player ships (2026-11-22, migration 176)
**Files:** supabase/migrations/176_campaign_ships.sql, src/packages/ships/{index.ts,lib/campaignShips.ts,lib/shipRuntime.ts,tests/campaignShips.test.ts}, src/hooks/useCampaignShips.ts, src/components/ScenarioMap/{ScenarioMap.tsx,ShipSelector.tsx,LeftPanel.tsx,ShipContextMenu.tsx,DryDockWindow.tsx,DryDockInvoice.tsx,CampaignDropModal.tsx}, src/components/ShipEditor/ShipEditor.tsx, src/components/CampaignShipManager/CampaignShipManager.tsx, app/campaign-ships/page.tsx, src/components/Lobby.tsx, src/packages/infra/lib/commandLog.ts, src/hooks/useGameEngine.ts, docs/dev/{02,16,21,changelog}.md, docs/players/campaign-ships.md

- **A `ship_campaign` row is a version.** `parent_id` links it to the version it
  was derived from; rows with no parent are the family roots and carry the family
  name. `name` (base), `numeral` (1 = no suffix), `scenario_id` and
  `scenario_label` are columns, so a rename never changes identity.
- **Scenario copies do not pollute the version list.** Only the instance flagged
  `ship_spelljammer.campaign_carrier` mirrors its runtime into the campaign row;
  every other placement is a `ship_spelljammer` copy. Plain template ships still
  place as before.
- **Deployment popup:** version + **Full** (100% hull and crew, boxes cleared,
  min HP reset) or **Latest** (mirrored damage) + “make this a new campaign ship”.
  Yes creates a child version inside the same placement command (`CAMPAIGN`
  sub-step) so undo deletes it while it is still an orphan; No creates only an
  instance. This replaces the old automatic per-map version rows.
- **Per-scenario slot:** a version may have one un-superseded child per scenario
  (`occupies_slot` + partial unique index). Evolving the existing version frees
  the slot, as in the Jenny A / Jenny B example. Deleting a frozen version
  splices its children into its parent and is refused on a collision; deleting a
  root promotes its oldest child.
- **Real-time mirror:** a database trigger copies HP, worst HP, box damage, crew
  state, cargo and the design snapshot from the carrier instance only. Undo and
  redo go through the same trigger, so the version never drifts.
- **Dry dock:** Save refit (in place), Save as new version (asks for the name,
  freezes the old row, sealed so it cannot be undone), Cancel. Total mass locked.
  Walking the version chain with a dropdown and ‹ › buttons. **Invoices are not
  stored**; the left panel is a live change summary with labour + equipment cost
  and excludes crew and cargo.
- **Ownership:** the declaring DM owns the family (`owner_id`); writes are
  owner-only, reads stay available so every player can see a shared dry dock.
  Non-owners do not see it in the selector.
- **Campaign Ship Manager** (`/campaign-ships`, DM lobby button): family rename,
  derived Active / Frozen / Orphaned status, and version deletion.
- **Migration:** drops `ship_player` and `ship_player_versions` (test data not
  migrated), adds `ship_campaign`, `ship_spelljammer.campaign_id` /
  `campaign_carrier`, the carrier/slot indexes and triggers, the scenario-label
  bake trigger, and the declare/convert/rename/fork/delete RPCs. `release_idle_player_ships`
  is removed with the deployment lease; the “ship stops being a player ship after
  reload” bug disappears with it.
- **Justification:** a deployment lease must never own ship identity. Versions are
  explicit user decisions (declaring, converting, or Save as new version), and a
  name is display only.
- **Example:** “Jenny - test 100” is copied twice into test 101; both are scenario
  copies. The DM converts Jenny A → version “Jenny - test 101”, refits it → “Jenny
  II - test 101” (Jenny A freezes and becomes deletable), which releases the
  per-scenario slot so Jenny B can convert too.
- **Apply migration 176 in Supabase.**

## Ship-window hero team menu + one UI stacking order (2026-11-21)
**Files:** src/components/ScenarioMap/{TeamContextMenu.tsx,ScenarioMap.tsx,ShipWindow.tsx,ContextMenu.tsx,ShipContextMenu.tsx,Floating.tsx,UnitTooltip.tsx,UnitTemplateTooltip.tsx,ShipTemplateTooltip.tsx,MapInfoTooltip.tsx,EffectsPanel.tsx,StructurePaintPanel.tsx,MessagesPanel.tsx,AddEffectModal.tsx,ConfirmModal.tsx,EffectFormModal.tsx,FreePlacementAirModal.tsx,FreePlacementModal.tsx,HalloweenSiegeWindow.tsx,MagicCastModal.tsx,ScenarioStatsModal.tsx,UnitEditorModal.tsx,DryDockWindow.tsx}, src/components/shared/StatValueHint.tsx, src/components/ShipRenderer/{CargoManifestDialog.tsx,CrewAdjustDialog.tsx,CrewRoster.tsx}, docs/dev/19-ui-panels-and-floating.md, docs/dev/changelog.md

- The boarded-hero right-click menu is now a normal context menu
  (`TeamContextMenu`) with the same surface/rows/shell as the scenario-map
  `ContextMenu`, including outside-`pointerdown` and Escape close. It stays
  team-only: it lists the five teams and assigns via the TEAM command.
- Fixed the stacking order around the non-modal ship window. `ShipWindow` is
  pinned at **z 100**; other `DraggablePanel`s keep **120**, so the speed
  declaration now opens above the ship window. `Floating`'s default is **200**
  (tooltips/popovers/banners), context menus are **250**, menu backdrops **240**,
  modal overlays **260**, and full-screen blockers (dry dock, kicked overlay)
  **400**. Previously context menus sat at 50 and modals at 50–80, i.e. all
  *behind* the ship window.
- Ship cargo/crew dialogs moved from 200 to 260 so they clear the ship window.
- **Justification:** a context menu that renders under the window it was opened
  from is unusable, and the DM team menu was previously a bespoke panel.
- **Example:** right-click a boarded hero → normal team menu above the ship
  window; open speed declaration with the ship window open → it draws on top.
- Documented the layer table in `docs/dev/19-ui-panels-and-floating.md`.
- No migration.

## Ship-window hero right-click opens the team menu (2026-11-21)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/changelog.md

- Boarded-hero tokens now **ignore non-primary pointer buttons** in `startDrag`
  (`event.button !== 0`). Previously a right-click called `preventDefault()` and
  started a drag, so the pointer-up moved the hero and the browser `contextmenu`
  event never reached the team menu.
- The context-menu handler is attached to both the hero wrapper and its pointer
  hitbox, so a right-click directly on the hitbox also opens the team menu and
  does not fall through to the card/slot menu.
- Left-click/touch/pen dragging is unchanged.
- **Justification:** the DM team menu is right-click-driven; a right-click that
  moved the hero was destructive and made the menu unreachable.
- **Example:** right-click a boarded hero token → the team list opens; the hero
  stays on its card.
- No migration.

## Atmosphere ship start + free-placement level chooser (2026-11-21)
**Files:** src/components/ScenarioMap/{ScenarioMap,useMoveActions,FreePlacementModal,FreePlacementAirModal}.tsx, src/hooks/{useSupabaseSync,useGameEngine}.ts, src/packages/ships/{lib/shipRuntime.ts,tests/shipRuntime.test.ts}, src/packages/movement/{index.ts,lib/freePlacement.ts,tests/freePlacement.test.ts,tests/mapStructures.test.ts}, docs/dev/{18-map-structures,21-ship-runtime,changelog}.md

- **Ships start airborne in atmosphere.** A ship dragged from the Ship Selector
  starts at `max(10, structure top)`; wildspace stays at 0. A ship dropped on a
  20-ft tower starts at 20 ft, not 10 ft and not 0 ft.
- **Free placement asks for the level when there is a real choice.** Unit
  Selector drops, Free Move and turn 0 open the `FreePlacementModal` when more
  than one valid home exists. With one valid home it places directly. Normal
  paid moves keep the existing Climb/Pass and boarding prompts.
- **Chooser options:** structure top; door level only for an **open/broken
  door**; ground; **Board {ship}** for a hero; **Attach/Ride** a friendly host
  unit; **Air altitude** for flyers. Occupied slots are omitted, so a roof and
  an inside slot can both be offered independently.
- **Heroes:** a new Unit Selector hero may board any ship or attach/ride any
  unit; the hero keeps its own team (no automatic host adoption). An existing
  free-move hero uses the current same-alliance attach rule. Free boarding skips
  adjacency and same-elevation checks; normal paid boarding keeps them. Dragging
  an already attached hero off keeps the existing detach behavior.
- **Attached-hero team control:** the DM can right-click a boarded hero token in
  the ship window to pick a team, or use the host unit's context menu for a
  unit-attached hero. Both use the same team list as a normal unit’s **Assign
  Team**.
- **Justification:** the previous “always default to the structure top” rule was
  fast but wrong when a dog-legged structure offered both a roof and a door, or
  when a hero could either board a ship or stand on the ground. Spelljammers
  also should not start embedded in terrain; atmosphere placement is now
  airborne.
- **Example:** drop a Shrike in atmosphere → 10 ft (30 ft on a 20-ft tower).
  Free-move a unit onto a 20-ft tower with an open door → the chooser offers
  **Structure top 20 ft** and **Door level 0 ft**. Free-move a hero onto a ship
  hex → **Board Shrike** or **Ground 0 ft**. Free-move a hero onto a friendly
  unit → **Attach** and, when size/mount rules allow, **Ride**.
- No migration.

## Atmosphere uses the one base MC in the move preview (2026-11-21)
**Files:** src/packages/ships/{lib/shipMoveCost.ts,tests/shipMoveCost.test.ts}, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Added `shipMC(stats, speed, mode)` and
  `shipTurnDistance(stats, speed, mode, mcReduction)` as the single gameplay MC
  source. **Atmosphere** uses `ceil(stats.mcRaw)` (one base MC, no speed band);
  **wildspace** keeps the three speed bands.
- Replaced every atmosphere MC consumer: drag preview, move gate, rotate gate,
  ship back-readout green threshold, ship-window MC row, and rudder-trim DC.
  Wildspace and the speed-declaration panel keep the banded values.
- **Justification:** atmosphere speed is fixed, so applying the wildspace band
  modifier made the preview require a different number of straight hexes than
  the one-MC rule. The move/rotate gates, ship-window MC and rudder DC shared
  the same banded value, so the display and movement could not expose the
  mismatch until compared with the base MC.
- **Example:** raw MC 2.4, atmosphere speed 9 → MC 3; turn after 3 straight hexes
  (2 with one rudder trim). Wildspace at declared 9 → MC 4; turn after 4 (3 with
  trim). The drag preview now allows the atmosphere turn and the ship-window MC
  row shows the same 3.
- No migration.

## Dry-dock refit invoicing + Min HP Attained (2026-11-21, migration 175)
**Files:** supabase/migrations/175_dry_dock_refit.sql, src/packages/ships/{lib/shipRefit.ts,lib/shipRepair.ts,lib/shipRuntime.ts,lib/playerShips.ts,lib/cargoManifest.ts,lib/shipMappers.ts,index.ts,tests/shipRefit.test.ts,tests/shipRepair.test.ts,tests/shipMappers.test.ts}, src/hooks/{usePlayerShips.ts,useShipTemplates.ts}, src/components/ShipEditor/ShipEditor.tsx, src/components/ScenarioMap/{DryDockWindow.tsx,DryDockInvoice.tsx,ScenarioMap.tsx,ShipSelector.tsx}, src/components/ComponentEditor/ComponentEditor.tsx, docs/dev/{02,16,21,changelog}.md

- **Dry dock is the Ship Editor in `dryDock` mode**, full screen and shared with
  every player. The table is paused while the session is open. The left column
  is the itemized invoice; total ship mass is locked and everything else is
  editable.
- **Designs live in the player-ship version history.** Save writes the design
  before and after plus the invoice; the shared `ship_templates` row is never
  rewritten. Redeploying a player ship now uses its latest version snapshot.
- **Min HP Attained** records the worst HP before a dock visit. Field repair
  kits patch that damage, so the dock bills patch removal separately from the
  real repair. A successful Save resets the value to the new maximum.
- **Invoice:** 100 gp/ton removal, 100 gp/ton addition, 50 gp/patched HP,
  100 gp/damaged HP, equipment at cost per ton (itemized), one week of an added
  crew member's weekly cost, and cargo at the new `ship_cargo` unit price. No
  refunds. All destroyed boxes clear when the repair line is non-zero.
- **Armor pricing:** `ship_armors.cost_per_ton` is authored in the Component
  Workshop's new **Armors** tab. Components/weapons derive cost per ton from
  their unit price and mass, so existing prices are unchanged.
- **Cargo price catalog:** new `ship_cargo` table (name, category, unit,
  unit mass, unit cost). It is populated later; missing lines are shown as
  unpriced at 0 gp.
- **Access:** authenticated players may read the armor/component/weapon/cargo
  catalogs so the dock works. Library templates and catalog writes keep their
  existing gates.
- **Sharing:** `dry_dock_revision` lets the DM **Reshare** a locally closed
  window. Players can Hide; the DM can End the session.
- **Justification:** a repair kit is an emergency patch, not replacement
  material. Billing only missing HP let patched damage hide until the next
  fight. The separate Min HP value makes the dock strip the patch and repair the
  real damage while keeping the invoice transparent.
- **Example:** remove 3 sails (3t) and install 2 rudders (3t) → 300 + 300 labour
  + 2,000 rudder = **2,600 gp**. Add a 1t/100 gp ballista inside spare capacity →
  100 labour + 100 equipment = **200 gp**.
- **Apply migration 175 in Supabase.**

## Rename player-ship tables to ship_* convention (2026-11-19, migration 174)
**Files:** supabase/migrations/174_ship_player_rename.sql, src/hooks/usePlayerShips.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{02,21,changelog}.md

- `player_ships` → **`ship_player`**
- `player_ship_versions` → **`ship_player_versions`**
- Indexes and RLS policies renamed; the editor/dry-dock/claim RPC bodies were
  recreated against the new names. RPC names and columns (`player_ship_id`) are
  unchanged, so client APIs keep working.
- **Justification:** subsystem-prefixed table naming (`ship_*`) matches the rest
  of the schema. The header + immutable-versions split is unchanged; no data was
  copied or merged.
- **Example:** a query/realtime subscription now targets `ship_player` /
  `ship_player_versions`; `ship_spelljammer.player_ship_id` follows the renamed
  table via its FK.
- **Apply migration 174 in Supabase.**

## Straight-line counter persists across turns (2026-11-19)
**Files:** src/hooks/useGameEngine.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md

- `turnsSinceFacing` no longer resets at End Step or End Turn. It is a pure
  “hexes since the last facing change” counter and persists across steps, rounds,
  speed re-declarations, and Free Move.
- A real rotation still resets it to 0. Rotation while Free Move/turn-0 is active
  changes only `facing` (no pool spend, no counter reset).
- **Justification:** End Turn is not a direction change; resetting there let a
  ship re-earn MC distance without flying straight.
- **Example:** a ship that has flown 5 straight hexes still shows `5` after End
  Step and End Turn; rotating once resets it to `0`.

## Ship Free Move keeps heading (2026-11-19)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Ship drags now honour the scenario **Free Move** toggle in both atmosphere and
  wildspace (previously only turn 0 used the free-placement branch).
- Free Move/turn-0 ship drops are pure repositioning: any on-grid hex, **no
  facing change**, no speed/step/FP spend, and no declaration or movement-state
  reset. The whole grid is highlighted while dragging.
- Atmosphere Free Move still opens the altitude slider (free, ±10 ft per hex of
  distance, clamped at 0 ft); wildspace keeps the current altitude.
- **Justification:** turn 0 changed the ship’s heading toward the drop hex, which
  was unintended; Free Move is a GM repositioning tool, not a turn.
- **Example:** drop a ship on the opposite side of the map during Free Move — it
  keeps its original heading instead of rotating toward the drop.

## Ship summary layout + atmosphere MC/speed (2026-11-19)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, docs/dev/{21-ship-runtime,changelog}.md

- The tactical summary is renamed **Ship summary** and ordered: AC/DT, HP, Mass,
  Current, Crew, Food & water, Min, Full, Acceleration, MC, Speed.
- **Atmosphere MC** is now a single fixed number: base MC at the fixed atmospheric
  speed. Wildspace keeps the three speed bands.
- **Speed** is exclusive to the mode: atmosphere shows atmospheric speed;
  wildspace shows declared speed (or “Not declared”). The separate “Atmo speed”
  row is removed so gameplay never shows both modes’ speeds.
- **Justification:** atmosphere speed is fixed, so a three-band MC list implied
  speed choices that do not exist there; showing both speed types caused confusion.
- **Example:** atmosphere: MC `2`, Speed `8`. Wildspace: MC `0-2: (2) / 3-7: (3) /
  8+: (4)`, Speed `10`.

## Whole-turn FP readout + atmosphere altitude (2026-11-19)
**Files:** src/packages/ships/{lib/shipMoveCost.ts,tests/shipMoveCost.test.ts}, src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap,useCanvasDraw,SpeedDeclarationPanel}.tsx/ts, docs/dev/{21-ship-runtime,changelog}.md

- The back readout is now **whole-turn remaining FP / speed this turn**:
  - wildspace: current-step remainder + later step budgets / declared speed;
  - atmosphere: remaining atmospheric FP / atmospheric speed.
  The second line remains straight-line hexes since the last facing change,
  green at effective MC.
- Speed re-declaration now uses `spent = declaredSpeed − whole-turn remaining`.
  The minimum is `spent` (>=). It preserves `speedSpent`, `turnsSinceFacing`, and
  completed step budgets; only current/later budgets are rebuilt to
  `newSpeed − spent`. Declaring below the minimum is rejected.
- Atmosphere ship moves now allow free altitude change up to **10 ft per hex
  moved** (climb or dive, no more unlimited drops). A drop opens the same kind of
  elevation slider used by flyers; the chosen altitude is stored on the ship and
  shown as a small `X ft` label above the back readout.
- **Justification:** the old readout showed only the current step, making the
  speed-change math look more complex than “declared − hexes left”; ships also
  had an unused elevation field and could not actually climb or dive.
- **Example:** declared 12, 11 hexes already moved, whole-turn remaining 1 →
  minimum re-declaration 11. Declaring 11 leaves zero movement for the round.
  An atmosphere ship moving 2 hexes may end 0–20 ft above or below its start
  altitude (clamped at 0 ft).

## Speed re-declaration preserves the straight-line count (2026-11-19)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Declaring or re-declaring speed no longer resets `turnsSinceFacing`. The
  step budget and `speedSpent` are rebuilt, but the hexes already travelled since
  the last facing change stay intact.
- **Justification:** changing a declaration is a correction to this round’s speed,
  not a facing change; resetting the MC counter let a ship re-earn turn distance
  without actually flying straight.
- **Example:** a ship has travelled 2 hexes straight since its last turn, then the
  DM corrects its declared speed. The stern readout still shows `2`, not `0`.

## Speed re-declare fix + stern movement readout (2026-11-19)
**Files:** src/components/ScenarioMap/{ScenarioMap,useCanvasDraw}.tsx/ts, src/hooks/useGameEngine.ts, src/packages/world/lib/placedShips.ts, docs/dev/{21-ship-runtime,changelog}.md

- Speed declarations no longer compound when the panel is re-opened and Declare is
  clicked again. `handleDeclareShipSpeed` writes only `declaredSpeed`; `lastSpeed`
  (the previous-round base) advances at the full round boundary from the outgoing
  declaration. Re-declare within a round uses the same base, so the speed cannot
  walk up to 12. Closing a re-opened panel after a declaration no longer
  re-declares/reverts it.
- Each ship now draws a large readout, upright and centered at the **center of its
  hex**:
  - `remaining movement / speed this turn`
    (wildspace: step remaining / declared; atmosphere: pool remaining / atmospheric speed)
  - `hexes travelled since the last facing change`, green once it reaches the
    effective MC (base MC − rudder trim).
  White text with a black outline; roughly double the old stern-label size and
  scaled with the ship image and zoom.
- **Justification:** repeated Declare used the just-updated speed as its own base,
  and the movement state was invisible on the map (players had to open the ship
  window to know remaining hexes or whether a turn was legal).
- **Example:** a speed-8 ship cannot be re-declared to 10, 12, 14 by clicking
  Declare repeatedly; the base stays 8 until the next round. Its hex shows
  `2/8` and a white `1`; after three straight hexes the second number shows a
  green `3` when effective MC is 3.

## Reopenable speed declaration + acceleration display (2026-11-19)
**Files:** src/components/ScenarioMap/{ScenarioMap,ShipWindow,ShipTemplateTooltip}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Speed declaration can now be reopened instead of being lost when the step-1 popup
  is closed or sent to the wrong player:
  - single-click a controllable ship that has not declared this round, or
  - click the **Speed** row in the ship window’s tactical summary (controller/DM,
    any step, including after a declaration).
  Reopening uses the normal panel and re-declaration rebuilds the step budget and
  resets spent movement/facing distance.
- The tactical Speed row now shows `Not declared` (instead of silently showing
  `lastSpeed`) and displays a declared speed of `0` correctly.
- Move/turn errors now name the ship: “Declare {ship name}’s speed before moving.”
- Tactical summary label **Acceleration** replaces “Accel”; gameplay displays use
  `floor(accel)`, matching the existing calculation (`declareSpeed` and the
  declaration panel already floor it). The Ship Editor keeps the decimal.
- **Justification:** closing/misdirecting the one-shot popup could leave a ship
  permanently unable to move for the round, and the summary showed a misleading
  speed when `0` was declared.
- **Example:** a speed declaration is dismissed by mistake at step 1; single-click
  the ship (or click its Speed row) to reopen the panel and declare. A speed-0
  declaration shows `0`, not the previous speed.

## Ram moves to its weapon card; stops the target (2026-11-19)
**Files:** src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Ram is now a card action on the **Ram component in its weapon slot**; the Helm
  card shows a disabled **Dodge** placeholder instead. Only the ship’s
  helmsman/controller (hero helm, or same-alliance captain/DM through an NPC
  helm) can order it. The button lights only when a helm/bridge hero has an
  action **and** a hostile ship is in a forward hex (range 1). A ram spends
  **1 hero action + 1 card step**, has **no reload** and **no once-per-turn
  limit**. The helm card’s Wis actor makes the contest.
- A hit now sets the target’s speed to **0 for the rest of the round**: wildspace
  zeroes remaining step budgets and declared/last speed; atmosphere spends the
  whole pool. Follow-up shifting still follows the ram type (piercing = both
  shift, bludgeoning = target only).
- **Justification:** ramming is a helm manoeuvre, not a weapon load/fire cycle;
  the old Helm button and once-per-turn cap made it inconsistent with the ram
  component and its weapon slot.
- **Example:** a ship with “Ram - Piercing” in a weapon slot clicks Ram there,
  selects a hostile forward target, spends a hero action + card step, and on a
  hit both ships shift one hex while the target cannot move again until next
  round. With no hostile ship ahead or no hero action left, the button is
  disabled and explains why.

## Ship deck card-step badges (2026-11-19)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Every runtime deck card **with a card function** now shows a single-digit,
  bottom-center badge with its **remaining card steps this turn** (0–5). The badge
  straddles the bottom border; `0` is red, otherwise neutral. Cards without an
  action (Deck/Cargo), the Helm card (Dodge placeholder spends no steps), empty
  slots, and hidden-detail cards omit it.
- Ship Editor/dry dock previews show no badge because they have no turn ledger.
- **Justification:** the 5-step card budget is otherwise invisible, so players
  had to open a card or attempt an action to learn whether it could still act.
- **Example:** an untouched helm card shows `5`; after Ram it shows `4`; once all
  five card functions are spent it shows a red `0`.

## Ship box/UI polish: hollow damage, double-click window, target cursor (2026-11-19)
**Files:** src/components/ShipRenderer/{ShipComponentCard,ShipLayout}.tsx, src/components/ScenarioMap/ScenarioMap.tsx, app/globals.css, docs/dev/{21-ship-runtime,changelog}.md

- Destroyed component boxes now render as **hollow red** outlines instead of
  filled dark red, so intact vs destroyed is legible without hiding the box.
- The ship window opens on **double-click**; a single click now only selects the
  ship (targeting clicks still fire/ram). Double-click is ignored while
  Fire/Ram targeting is active.
- **Ram enters target mode**: click a ship in the two forward hexes to resolve it.
  Escape or right-click cancels. Fire and Ram share the same **amber
  concentric-ring cursor** as the reaction-target marker (`#f59e0b`).
- **Justification:** Ram previously auto-picked the first forward ship, which is
  ambiguous when two ships are ahead; explicit targeting plus the cursor makes
  the selected target and mode obvious. Hollow boxes keep damage readable while
  preserving the card’s visual weight.
- **Example:** two ships sit in the forward arcs — click Ram, the cursor becomes
  the amber target rings, then click the intended ship. A later penetrating hit
  shows that component with one hollow red box and `7/8`.

## Destroyed ship component boxes now visible on cards (2026-11-19)
**Files:** src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Deck cards now render one box per ton with destroyed boxes in **dark red** and a
  `remaining/total` counter (also in the card tooltip). Previously every box
  stayed yellow, so a single penetrating hit on a multi-box component produced no
  visible change until the whole card turned red.
- **Justification:** gun damage is recorded per box in `boxState`; the deck is the
  only place a player sees which component lost structure, so the state must be
  legible per box, not only as a whole-card tint.
- **Example:** a ballista destroys one box on an 8-ton sail; the card now shows
  seven yellow boxes, one dark-red box, and `7/8`.

## Ship hits name the struck component + card AC/DT (2026-11-19)
**Files:** src/packages/ships/lib/shipCombat.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Ship weapon hits now name the struck card: `Shrike hit Turtle with Ballista
  light for 23 (Hull)`. A hit below the effective Damage Threshold reads
  `… for 5 (Hull) deflected, no damage` and changes **nothing** (previously ship
  HP was still subtracted below DT).
- The struck card is selected **before** the attack roll so its catalog AC/DT can
  apply: to-hit is vs `max(ship AC, card AC)` and penetration vs
  `max(ship DT, card DT)`. `ShipHitCard` now carries `ac`/`dt` from the component
  or weapon catalog.
- **Justification:** card AC/DT are the higher of the ship value and the catalog
  value. A component can be tougher than the hull — a **wooden ship with a
  metal-cased helm** should use the helm’s AC/DT when that card is struck — so
  the card must be picked even when the aggregate hit will be deflected.
- **Example:** a ballista hits a wooden ship’s metal-cased helm for 5. The helm is
  named, `max(ship DT, helm DT)` deflects the shot, and no HP or box is lost. A
  hit for 23 penetrates, names the helm, and destroys one helm box.

## Ship window MC format + firing arcs at range (2026-11-19)
**Files:** src/components/ScenarioMap/ShipWindow.tsx, src/packages/ships/{lib/shipCombat.ts,tests/shipCombat.test.ts}, docs/dev/{21-ship-runtime,changelog}.md

- Ship-window maneuver class (MC) now reads `0-2: (1) / 3-7: (2) / 8+: (3)`.
  The ceiling value is parenthesised, and the open-ended last band uses `8+`.
- `shipTargetArc` previously matched only the six **adjacent** hex deltas; any
  target two or more hexes away resolved to `null`, so every weapon reported
  “Target is outside this weapon’s firing arc.” It now resolves the full
  displacement to its nearest hex direction using exact integer cube-dot
  products, then applies the unchanged facing-sector map (bow/stern two
  directions each, port/starboard one each). Adjacent behaviour is identical.
- **Justification:** the four-arc rule is already “which side is the target on”;
  it must not depend on the target being adjacent. Integer cube math avoids the
  floating-point boundary flips that an angle-based helper produces at exact 60°
  steps.
- **Example:** a Turtle (size M) sitting in a Shrike (size L) ship’s starboard
  arc at range now resolves to `starboard`; the three starboard-arc weapons fire
  normally instead of all reporting outside-arc.

## Ship MC display + split ship/weapon control (2026-11-19)
**Files:** src/packages/ships/{lib/shipAccess.ts,lib/shipRuntime.ts,tests/shipAccess.test.ts}, src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow,ShipTemplateTooltip,useCanvasDraw}.tsx/ts, src/hooks/useGameEngine.ts, docs/dev/{21-ship-runtime,changelog}.md

- In-play MC display (ship window speed bands + ship tooltip raw MC) now shows
  the **integer ceiling**, matching the turn gate's `ceil(effectiveMC)`. The Ship
  Editor and dry dock keep the decimal so builders can tune the fraction.
- **Ship control and weapon control are separate.** The helmsman (hero, or NPC
  crew) owns and moves the hull; a captain may control only through a
  same-alliance NPC helmsman. Each weapon card is led by its highest-level hero,
  else its NPC crew (`shipCardLeaderTeam`).
- **Crew auto-load is per card** and clocked on the **card leader's alliance
  turn**, not the helmsman's. A hero on the card still suppresses auto-load
  because manual loading spends the hero's action. Previously the gate read the
  never-written `ship_spelljammer.team`, so no ship ever auto-loaded.
- **NPC crew default to `blue`** so every crewed card has a side. The ship window
  no longer offers a "no team" swatch.
- **Two-tone glow:** outer (larger) = helmsman alliance; inner (smaller) = crew
  alliance. Contrasting rings flag split control.
- **Manual Load/Fire** is gated to the acting hero/captain's alliance turn
  (DM/free-play bypass). **Firing hostility** follows the firing actor's side vs
  the target ship's helmsman alliance; the DM bypasses.
- **Justification:** weapons can load/fire whether or not the hull moves, and a
  foreign hero can order a card on their own turn. Tying reload to the card
  leader keeps the time economy with whoever spends the actions.
- **Example:** a friendly hero holds the helm of a ship whose original enemy crew
  still mans a weapon card. The hull moves on the friendly turn (outer friendly
  glow) while that card auto-loads on the enemy turn (inner enemy glow). A
  friendly-occupied card acts on the friendly turn and suppresses its auto-load.
  Previously every helm-owned ship shot was treated as allied (both `team` null
  → `friendly`) and blocked with "Cannot fire on an allied ship."

## Rotate ship image + hit box with facing (2026-11-16)
**Files:** src/packages/ships/{lib/shipMoveCost.ts,tests/shipMoveCost.test.ts}, src/packages/world/lib/placedShips.ts, src/hooks/useHexGrid.ts, src/components/ScenarioMap/{ScenarioMap,useCanvasDraw}.tsx/ts, docs/dev/{21-ship-runtime,changelog}.md

- Ship images now rotate with `facing` (0 = nose north; +1 = 60° clockwise) in
  both the live draw and screenshot paths.
- `imageOffsetY` is applied in ship-local space, so it rotates with the image.
- Ship click/drag hit-testing rotates the cursor into ship-local coordinates so
  the hit box follows the visible image.
- Added `shipFacingRadians` (0/1/3/6/-1 cases tested).

## Fix ship front movement + movement-left preview labels (2026-11-16)
**Files:** src/packages/ships/{lib/shipMoveCost.ts,tests/shipMoveCost.test.ts}, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{21-ship-runtime,changelog}.md

- `computeShipReachable` now uses the canonical `HEX_DIRS` order. The previous
  local neighbour array had indices 4/5 as south/south-west, so the ship
  movement preview and legal reach appeared behind the bow.
- Ship preview labels now show **movement left** (`pool − cost`), not movement
  spent. Potential-only hexes use `~movement-left`.
- Added a regression test that facing 0 reaches the two north neighbours and
  not the south ones.

## Player-ship claim confirmation + menu placement (2026-11-16, migration 173)
**Files:** supabase/migrations/173_player_ship_claim_name.sql, src/components/ScenarioMap/{ScenarioMap,ShipContextMenu}.tsx, docs/dev/{02,21,changelog}.md

- **Make Player Ship** and **Dry Dock** moved to the bottom of the ship context
  menu behind a separator.
- Claiming now requires confirmation and a ship-name input. The entered name is
  used for the persistent `player_ships` record, the v1 version and the current
  scenario instance.
- `convert_ship_to_player(p_ship_id, p_name)` accepts the name (fallback to the
  current ship name when blank). Everything else (v1 snapshot, serial, link,
  deployment) is unchanged.
- **Justification:** claiming is persistent and easy to trigger accidentally;
  confirmation plus a name makes the identity explicit.

## Claim an ordinary ship as a player ship (2026-11-16, migration 172)
**Files:** supabase/migrations/172_player_ship_claim.sql, src/components/ScenarioMap/{ScenarioMap,ShipContextMenu,ShipSelector,LeftPanel}.tsx, docs/dev/{02,21,changelog}.md

- The first persistent player ship now starts as an ordinary ship. The DM
  right-clicks a normal placed ship and chooses **Make Player Ship**.
  `convert_ship_to_player` snapshots the current runtime into `player_ships`,
  creates the initial **v1** version, links `ship_spelljammer.player_ship_id`,
  and allocates the shared serial when missing.
- Player ships are un-teamed like ordinary ships: anyone may board/pilot under
  the normal helm/captain rules; ownership is not a player-account lock.
- Removed the template-row **Player** creation shortcut, so the canonical path
  is ordinary ship → claim → dry dock/save.
- **Justification:** a player ship cannot exist before the game starts with an
  ordinary ship. Claiming is the bootstrap; versions are created at the claim
  point and on every dry-dock Save.
- Migration 172 adds the conversion RPC.

## Persistent player ships, versioned saves + dry dock (2026-11-16, migration 171)
**Files:** supabase/migrations/171_player_ships.sql, src/packages/ships/{lib/playerShips.ts,lib/shipRuntime.ts,index.ts}, src/hooks/{usePlayerShips.ts,useSupabaseSync.ts}, src/components/ScenarioMap/{ScenarioMap,ShipSelector,LeftPanel,ShipWindow,ShipContextMenu,DryDockWindow}.tsx, docs/dev/{02,21,changelog}.md

- Added persistent `player_ships` + immutable `player_ship_versions`; a player
  ship links to a normal ship template for its design and carries name, shared
  serial, HP, damage, crew HP/dead and cargo. Heroes are never stored.
- **Justification:** players keep using the same ship across scenarios; design
  changes belong in the Shipyard, while HP/damage/crew/cargo are runtime state.
  Versions are safety snapshots, created on every save.
- Player Ships appear in the Ship Selector; the DM can create one from a
  template and drag it onto the map. A linked scenario instance records
  `player_ship_id`; different player ships can deploy together, each once.
- **Dry Dock** opens from the ship right-click menu. It shows a shared window
  with one active editor lease (name buttons; 30 s heartbeat; DM force-release),
  blocks ship movement/turning, restores full HP on Save, shows 100 gp × missing
  HP repair cost (display only), updates the scenario ship and appends a new
  immutable version.
- Player ships release automatically when the scenario DM heartbeat is stale;
  release never syncs unsaved changes. Ships and versions remain visible.
- Unit placement now allocates from a shared scenario serial counter
  (`next_scenario_serial`); NPC ships allocate from the same counter. Player
  ships use their persistent serial.
- **Migration 171** adds the player-ship tables, serial columns, ship links,
  dry-dock flag and lease/release RPCs. Apply it in Supabase.

## Ship right-click menu, hide/delete/rotate + free weapon arcs (2026-11-16, migration 170)
**Files:** src/packages/ships/{lib/shipRuntime.ts,lib/weaponArcs.ts,tests/weaponArcs.test.ts}, src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap,ShipContextMenu,useCanvasDraw}.tsx/ts, src/components/ScenarioMap/useHexGrid.ts, src/hooks/useGameEngine.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/WeaponArcIcon.tsx, supabase/migrations/170_ship_hidden.sql, docs/dev/{02,16,21,changelog}.md

- Right-clicking a ship opens a context menu: **Rotate Left/Right** (60°, 1 MP,
  MC-gated; free in free play), **Hide/Unhide** (DM), and **Delete Ship** (DM).
- Hidden ships are invisible/non-interactive for players (no draw, click, drag,
  or ship window; an open window closes). The DM sees them at 0.3 alpha and can
  unhide/rotate/delete them. Heroes may stay aboard.
- Deleting is blocked while any hero is attached; the error names them. Ships
  are soft-deleted (`is_deleted`) through the command log, and undo/redo now
  re-reads ships after `SHIP` steps.
- Ship Editor firing arcs: the region still supplies defaults, but all sectors
  are freely toggleable; no protected arc.
- **Migration 170** adds `ship_spelljammer.hidden` and the `hidden` field mapping.
  Apply it in Supabase.

## Ship piloting, speed declaration, movement preview + End Step gate (2026-11-16)
**Files:** src/components/ScenarioMap/{ScenarioMap,SpeedDeclarationPanel}.tsx, src/packages/ships/{lib/shipMoveCost.ts,lib/shipAccess.ts,tests/shipMoveCost.test.ts,tests/shipAccess.test.ts}, src/hooks/useGameEngine.ts, docs/dev/{21-ship-runtime,changelog}.md

- Ship drag/movement is now restricted to the **control team** (Helm hero’s
  team, else the captain’s team when the helm crew is same-alliance) or the DM,
  only during that ship’s alliance turn. Free play keeps the same piloting rule
  but has no turn/movement limits.
- Wildspace speed declaration (step 1) is **mandatory before moving**. The panel
  previews base MC and rudder trim; spell-slot cost remains informational.
  Closing it keeps the previous speed and still counts as a declaration.
- Base MC uses the declared speed (even speed 0) and subtracts the rudder trim
  through `effectiveTurnDistance`. `turnsSinceFacing` resets at the start of a
  full turn, not each step.
- Movement preview: atmosphere shows the full remaining pool as legal; wildspace
  shows the current step as **legal** and the rest of the turn as **potential**
  (blue `~cost` hexes). Dropping on potential-only hexes is blocked with an error.
- **End Step gate:** in wildspace, a current-alliance ship that is piloted,
  non-destroyed, and has speed > 0 must declare and spend all current-step MP.
  No stranded exemption (ram/dodge are future resolutions).
- Example: a speed-8 ship at step 1 has 2 MP legal; steps 2–5 add a blue potential
  preview. Moving 3 hexes is rejected this step, even though the turn preview
  shows it reachable later.

## Terminology + universal card-step ledger (2026-11-16, migration 169)
**Files:** src/packages/ships/{lib/cardSteps.ts,lib/shipCombat.ts,lib/shipRuntime.ts,lib/shipAccess.ts,tests/cardSteps.test.ts,tests/shipCombat.test.ts,tests/shipAccess.test.ts,index.ts}, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/{ShipComponentCard,ShipLayout}.tsx, supabase/migrations/169_ship_card_state.sql, docs/dev/{README,02-schema-and-migrations,21-ship-runtime,changelog}.md, docs/players/player-manual.md

- Standardized the vocabulary: **turn** = full alliance cycle; **step** = 1/5
  turn in wildspace; **action** = a hero/unit resource; **card function** = a
  button operation on a ship card; **card step** = one of a card's 5 function
  uses per turn. Fill/Empty station is free.
- Added a universal `card_state` ledger (per card: turn, step, steps used). Every
  card function except Fill/Empty station spends a card step. Wildspace: at most
  one card step per global step; atmosphere: all five during the turn. Approved
  negative-action uses still perform the function but do not add a card step; the
  negative hero action is a separate `OTHER_ACTION` command.
- Weapon reload now stores only `progress`/`armed`; card steps are tracked in
  `card_state`. Auto-load and load/fire use the shared ledger.
- Renamed `weapon_state` → `card_state` (migration 169), keeping `weaponState` as
  a legacy command-log alias so historical undo/replay rows still apply.
- Code renames: `ShipCardAction` → `ShipCardFunction`, `cardActions` →
  `cardFunctions`, `actions` prop → `functions`, `ShipCardWeaponInfo.canAct/onAct`
  → `canUse/onUse`, `actionsUsed` → card-step state.
- Removed the obsolete **Fill Helm** button above the crew roster.
- **Justification/example:** the old “action” word covered hero resources, card
  buttons, and the 5-use budget. Example: a reload-1 ballista uses card steps:
  step 1 crew auto-load (1), step 2 hero fires (2), step 3 crew auto-load (3),
  step 4 hero fires (4), step 5 hero loads (5); next turn resets. If the card is
  already at 5/5, an approved negative action still fires but adds no card step.

## Weapon card auto-load / manual load / fire actions (2026-11-16)
**Files:** src/packages/ships/{lib/shipCombat.ts,lib/shipAccess.ts,lib/shipRuntime.ts,tests/shipCombat.test.ts}, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/ShipComponentCard.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Each weapon card now has **5 card actions per turn** (a turn = one full alliance
  cycle). Auto-load, manual load, and fire all spend one; firing also resets the
  reload to 0.
- **No hero on the card:** crew auto-load. Wildspace = 1 load per ship step;
  atmosphere = up to `min(5, reload_steps)` at the start of the ship's turn, and
  the weapon button triggers the batch again when unloaded.
- **Hero on the card:** auto-load is suppressed; the card button becomes Load
  while unloaded and Fire when armed. Loading needs full crew and spends 1 action
  from every hero on the card. Firing only needs the armed weapon + a firing hero
  (hero on the card, else captain/helmsman; DM always), and spends 1 action from
  every card hero or the commander. Zero-action payers prompt for approval.
- Fixed the old reload loop ignoring `heroIds` and counting dead crew.
- **Justification / example:** crew actions are not individually tracked, so a
  no-hero crew loads automatically; a hero on the card must consciously spend an
  action to work the weapon, replacing that step's auto-load. With a reload-1
  ballista: step 1 crew auto-load; step 2 hero arrives and fires; step 3 hero
  leaves, crew auto-load; step 4 hero returns and fires; step 5 hero stays and
  spends an action to load; next turn step 1 the hero fires again.
- No migration (`reload` jsonb is extended with optional `turn`/`actionsUsed`).

## Sail maxing / rudder trimming action cost (2026-11-16)
**Files:** src/packages/ships/{lib/shipAccess.ts,lib/shipMoveCost.ts,tests/shipAccess.test.ts,tests/shipMoveCost.test.ts}, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Sail maxing and sail trimming are now one-check actions with the same
  permission gate as hull repair. Each attempt costs **1 action from every
  living hero on the card**; with no hero on the card, the captain (or helmsman
  when no captain exists) pays. No payer ⇒ the attempt is blocked.
- **Justification:** every crew member in a card slot spends an action to do
  work even though only heroes have a tracked action pool; extra heroes acting as
  crew are the same. One click = one check = one action from each payer.
- Each action allows one try. The action is spent **regardless of the result**,
  and every attempt (success or failure) emits a logged command + message so
  players can see it committed and undo/replay works. A success locks that action
  (Speed +/− or Trim MC) for the rest of the turn; failed attempts can be retried
  with remaining actions (or with approved negative actions).
- Example: three heroes on the Sail card, all at 0 actions, attempt a check →
  the confirmation modal asks to go negative; approving deducts 1 from each and
  rolls once. One success per turn, so a successful Speed + disables both Speed
  buttons until the ship's next turn.
- Sail speed adjusts the current step budget by ±1 with a **soft lower clamp at
  0** and no upper clamp (a success may exceed 12; above 13 shows a warning).
  Rudder trim stores `mcReduction = 1` for the turn; movement/turning application
  is deferred to the movement pass.
- `END_TURN` already resets the trim and the success locks are step-compared, so
  both reopen on the ship's next turn. No migration.

## Hull repair station + hull-destruction rule (2026-11-16)
**Files:** src/packages/ships/{index.ts,lib/shipRuntime.ts,lib/shipRepair.ts,tests/shipRepair.test.ts}, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{21-ship-runtime,changelog}.md

- The Hull card is now a hard **3-slot repair station** on every ship: slots
  appear only while occupied, do not count toward min/full crew, and are never
  auto-filled. Heroes can be dropped on the card; reserve crew can be added via
  the card context menu by a hero-occupant, captain, helmsman (no captain), or DM.
- **Repair** is gated to a same-team player with a hero on the Hull card, the
  captain, a helmsman (when no captain exists), or the DM. It needs 3 living
  heroes/crew on the card + 1 Ship repair kit, heals `4d8 + best repair bonus`
  (cap 80%) **and** restores one ton of a chosen damaged card (reviving a
  destroyed card to 1 box). One kit covers both; inapplicable halves are ignored.
  The target chooser lists every damaged card (Hull included); any authorized
  viewer may pick, first click wins.
- Each hero on the Hull card spends **1 action** per repair; if no hero is on
  the card, the captain (or helmsman when no captain exists) pays the action. If
  a paying hero is at 0 actions the modal asks for approval and then allows the
  action to go negative. Crew never pay actions.
- **Hull binds the ship together:** when every hull box is destroyed the ship
  falls apart and its HP is forced to 0 regardless of remaining HP (applied on
  ram/weapon damage and on load). A destroyed hull has no repair station.
- `shipCardDestroyed` now reads card-keyed `boxState` (was stale group-keyed).
  No migration.

## Named multi-line cargo manifest (2026-11-14)
**Files:** src/packages/ships/lib/cargoManifest.ts, src/packages/ships/tests/cargoManifest.test.ts, src/components/ShipRenderer/{CargoManifest,CargoManifestDialog}.tsx, docs/dev/{16-ship-builder,21-ship-runtime,changelog}.md

- Every manifest line has its own editable **name** and **category**, so multiple
  lines can share a category (e.g. **Ore** and **Furniture** as two General cargo
  lines). Quantities still use the category unit (person-days/kits/tons).
- Empty lines/categories are not shown; **+ Add cargo** opens a
  category/name/quantity dialog. Rows are edited/removed individually.
- `normalizeCargoManifest` preserves separate named lines (no more merging fixed
  categories); legacy `{mass}` lines still convert to quantities.
- No migration: 168 already converts stored manifests and preserves names.

## Cargo manifest category units + repair-kit consumption (2026-11-14, migration 168)
**Files:** src/types/ship.ts, src/packages/ships/{lib/cargoManifest.ts,lib/shipRuntime.ts,lib/shipMappers.ts,tests/cargoManifest.test.ts}, src/components/ShipRenderer/{CargoManifest,CargoManifestDialog}.tsx, src/components/{ShipEditor/ShipEditor,ScenarioMap/ShipWindow,ScenarioMap/ScenarioMap}.tsx, supabase/migrations/168_cargo_manifest_units.sql, docs/dev/{02,16,21,changelog}

- Manifest lines are now `{ name, category, quantity }` with per-category units:
  **Food & water = person-days** at **200 person-days/ton**, **Ship repair kit =
  kits** (0.1 ton each), **Ammunition / General cargo / Mission cargo = tons**.
  Every line keeps its own name and category; multiple lines may share a
  category. Mass is derived from quantity (`food = quantity/200`, kits = `quantity×0.1`,
  tons = quantity).
- **Hull repair** now requires and consumes **1 Ship repair kit** (0.1 t) in the
  same `SHIP` command as the HP change; the manifest/performance/stats update.
- **Food & water has no daily tick** — it is reduced when a cargo hit destroys
  supplies (combat scope). The endurance readout is `floor(person-days / people)`.
- Migration 168 converts existing `{name,category,mass}` manifests on
  `ship_templates` and placed-ship snapshots to quantities (food ×200, kits ×10,
  others = mass); runtime normalization also self-heals old snapshots.
- Justification/example: 1 ton = 200 person-days (10 crew = 20 days); 10 repair
  kits = 1 ton; a 2-ton hold can hold 400 person-days or 20 kits.
- **Apply 168 in Supabase.**

## Remove crew quarters; Food & water endurance (2026-11-14, migration 167)
**Files:** src/types/ship.ts, src/packages/ships/{lib/shipStats.ts,lib/templateBuild.ts,lib/shipMappers.ts,lib/shipCombat.ts,lib/shipStations.ts,lib/cargoManifest.ts,tests/*}, src/components/{ShipEditor/ShipEditor,ShipRenderer/ShipLayout,ShipRenderer/CargoManifest,ScenarioMap/ShipWindow,ScenarioMap/ShipTemplateTooltip,ScenarioMap/ScenarioMap}.tsx, supabase/migrations/167_remove_crew_quarters.sql, docs/dev/{02,16,21,changelog}

- **Crew quarters removed**: no quarter tons, `crewCapacity`, crew-capacity
  warnings, quarters card, catalog row, mass group, box group, or Deck↔Quarters
  displacement. Freed tonnage automatically raises `cargoCapacity`
  (`cargoArea + remainingMass`).
- **Deck and Cargo are unlimited hero holders**; Deck is the primary/default
  gathering spot (Cargo is the fallback).
- **Food & water endurance:** 200 person-days per ton (1 ton = 5 crew × 40
  days). `Food & water: N days` replaces every crew-capacity readout (editor
  summary/roster header, ship window summary, template tooltip, manifest header).
  Editor counts the roster; the ship window counts living crew + living boarded
  heroes; the template tooltip uses full crew. Amber ≤7 days, red at 0.
- Consumption tracking stays elsewhere; a cargo hit destroying food supplies is a
  combat-time concern.
- Migration 167 seeds each template with `ceil(full crew / 10)` tons of Food &
  water (≈20 days at full crew), then drops `ship_templates.crew_quarters` and the
  built-in `Crew quarters` catalog row. Old placed snapshots keep the JSON field;
  the code ignores it.
- **Apply 166 + 167 in Supabase.**

## Cargo manifest (2026-11-14, migration 166)
**Files:** src/types/ship.ts, src/packages/ships/{index.ts,lib/shipStats.ts,lib/cargoManifest.ts,lib/templateBuild.ts,lib/shipMappers.ts,lib/shipRuntime.ts,tests/{cargoManifest,shipStats,shipMappers,templateBuild}.test.ts}, src/components/ShipRenderer/{CargoManifest,CargoManifestDialog}.tsx, src/components/{ShipEditor/ShipEditor,ScenarioMap/ShipWindow,ScenarioMap/ScenarioMap}.tsx, supabase/migrations/166_ship_manifest.sql, docs/dev/{02-schema-and-migrations,16-ship-builder,21-ship-runtime,changelog}.md

- Added a compact **Cargo manifest** under the crew reserve list in the Ship
  Editor and scenario ShipWindow. Lines are `{ name, category, mass }` (tons, one
  decimal); identical lines group into one row with a count, and add/edit uses a
  shared dialog (name, category, mass, quantity). No ownership/team, no Auto or
  Clear.
- Categories: **Ship repair kit**, **Ammunition**, **Food & water**, **Mission
  cargo**, **General cargo**.
- Capacity = `computeCargoCapacity(build) = max(cargoArea, floor(remainingMass +
  cargoArea))`. The manifest is the **real** cargo load and drives performance
  mass/Accel/MC (`buildShipFromTemplate` and runtime edits set
  `build.performanceMass`).
- Soft capacity gate: the cargo card turns yellow when exactly full and red when
  over, showing a large `total / capacity t` fraction (e.g. `5 / 2t`) plus a
  warning-triangle badge; saves are not blocked. Justification/example: a 2-ton
  hold deliberately loaded with 5 tons is a valid scenario state, so it is shown
  loudly rather than forbidden.
- Persistence: `ship_templates.manifest` jsonb (migration 166), frozen into a
  placed ship's snapshot. Runtime edits (DM/captain, or helmsman when no captain)
  rewrite the snapshot, `loadedCargo`, and derived stats via one `SHIP` command.
  The editor's cargo simulation slider stays preview-only.
- Helpers: `cargoManifestMass`, `groupCargoManifest`, `normalizeCargoManifest`,
  `roundCargoMass`, `computeCargoCapacity`, with tests.
- **Apply 166 in Supabase.**

## Ship station roles, per-card Fill/Empty, and card visibility (2026-11-14)
**Files:** src/packages/ships/{index.ts,lib/shipAccess.ts,tests/shipAccess.test.ts}, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, docs/dev/{21-ship-runtime,changelog}.md

- New `shipViewerAccess` (team-based hero ownership): **captain** = my hero on a
  full Bridge (every bridge card at `crew + heroes >= required`); **helmsman** =
  my hero on a Helm.
- **Card visibility:** DM, captain, and helmsman see every card in full. Any
  other stationed hero sees only their own card(s); other cards render **name +
  boundary only** (`ShipComponentCard.minimal`: no boxes/AC/DT/crew/weapons/
  actions/hero tokens/tooltip). No hero aboard = every card minimal.
- **Crew management roles:** DM and captain manage any card; a helmsman manages
  any card only while **no captain exists** (otherwise helm only); any other
  hero manages only their own card(s). This now gates Auto/Clear/Fill Helm/crew
  team as well.
- **Card context menu:** right-click a card with crew slots → **Fill station**
  (best reserve crew for the card's check stat, partial fill) and **Empty
  station** (crew return to reserve, heroes stay). Rendered through the shared
  `Floating` portal above the floating ship window; only opens on manageable
  cards. Optional component cards with crew slots are eligible.
- Best in ship skill stays visible to all.
- Justification: crew management should follow the characters actually manning
  the ship. Example: a weapon-station hero sees only the weapon card and can
  fill/empty it; a full-bridge captain sees and manages the whole deck; a
  helmsman sees all but is a management backup only when no captain is present.
- No migration (role checks are client-side, like the existing ship commands).

## Ship window text and labels (2026-11-14)
**Files:** src/components/ShipRenderer/CrewRoster.tsx, src/components/ScenarioMap/ShipWindow.tsx, docs/dev/{21-ship-runtime,changelog}.md

- Crew roster header **Roster → Crew reserve**; empty state **No living crew →
  No crew in reserve**.
- Best in ship skill labels: **Helmsmanship (Helm)**, **Captaincy (Bridge)**,
  **Sail Trimming (Rudder)**, **Sail maxing (Sail)**, **Weapon handling**,
  **Repair (Hull)**.
- Bridge card action button text **Bridge → Command bonus**.

## Crew count is unbounded (no 50 cap) (2026-11-14)
**Files:** src/components/{shared/RepeatStepper,ShipRenderer/CrewAdjustDialog,ShipEditor/ShipEditor,ScenarioMap/ScenarioMap}.tsx, docs/dev/{16-ship-builder,changelog}.md

- The Adjust Crew dialog no longer disables `+` at 50. `RepeatStepper` now takes
  an optional `max`; without one the `−`/`+` buttons clamp only to the minimum,
  and the range slider starts at 0–50 and **grows its right edge with the value**
  past 50.
- Removed the hard `Math.min(50, …)` clamps in both `applyCrewAdjust`
  implementations (Ship Editor and the scenario ship window soft-gate wrapper),
  and the Add Crew count input's `max` attribute. This applies to every crew
  increment path.
- No migration.

## Ship Selector loads template crew (2026-11-14)
**Files:** src/hooks/useShipTemplates.ts, docs/dev/{21-ship-runtime,changelog}.md

- **Bug:** crew added in the Ship Editor never appeared on ships placed from the
  scenario map; the roster was empty and weekly operation ignored crew cost.
- **Cause:** `fetchShipLibrary` (Ship Selector) queried `ship_templates`,
  components, and weapons but not `ship_crews`, so every library template had
  `crews: []`. Placement then froze that empty roster into the snapshot.
- **Fix:** the library now loads `ship_crews` and injects them into
  `mapShipTemplateRow`, mirroring the Ship Editor loader. New placements snapshot
  the template roster and list the crew as available in the ship window.
- Existing placed ships stay frozen by design (snapshot-at-placement); add crew
  in the ship window or delete/re-place to pick up template changes.
- No migration.

## New minimum/full crew formulas (2026-11-14)
**Files:** src/packages/ships/{lib/shipStats.ts,tests/shipStats.test.ts}, docs/dev/{16-ship-builder,changelog}.md

- **Minimum crew** = one helm + the sail and rudder slots:
  `helmCrew + max(1, floor(sails / 4)) + max(1, ceil(rudders / 2))`. Command
  bridge, optional components and weapon handling crew are excluded. Example:
  Star Moth drops from 16 (helm + bridge + sail + rudder) to 11 (bridge excluded).
- **Full crew** = `max(minCrew × 2, every crew slot on the ship)`, where every
  slot is all component crew (helm × count, bridge, sail, rudder, optional) plus
  weapon handling crew. Example: Shuttle min 3 with 3 slots → full 6; Star Moth
  min 11, 24 slots → full 24.
- Reference templates: Racer full 8, Shuttle full 6, Wasp full 10, Damselfly full
  10, Star Moth min 11 / full 24. No migration.

## Ship Editor summary row layout (2026-11-14)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/{16-ship-builder,changelog}.md

- Summary row 2 is now Cargo / Crew (min/full) / **Quarters capacity** / Ship
  cost (Quarters capacity inserted between crew and ship cost).
- Summary row 3 is now Atmospheric speed / Space Acceleration / Maneuver class
  (MC) / **Weekly operation** (moved from row 2, placed right of MC).
- All other summary cells are unchanged.

## Crew capacity is no longer a hard save restriction (2026-11-14)
**Files:** src/components/ShipEditor/ShipEditor.tsx, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{16-ship-builder,changelog}.md

- Removed the Ship Editor hard block that refused to save when the crew roster
  exceeded the `crew_quarters × 5` capacity. **Create/Save** is no longer
  disabled; an over-capacity roster shows an amber informational note
  (`allowed`) instead of a red error.
- Scenario ship window: adjusting a crew group so the resulting roster exceeds
  capacity now opens a **soft-gate confirmation** ("Adjust anyway") and proceeds
  if confirmed; the extra crew is kept beyond capacity.
- **Justification:** crew quarters model the comfortable complement, not a hard
  ceiling, and a DM may deliberately overload a ship for a scenario.
  **Example:** capacity 5 with 7 crew → the editor saves with an amber "exceeds
  capacity (allowed)" note; adjusting the roster to 7 in play asks "Adjust
  anyway?" first.
- No migration.

## Ship roster shows available crew + Body slot removal (2026-11-14)
**Files:** src/components/{ShipRenderer/CrewRoster,ShipRenderer/ShipLayout,ShipRenderer/ShipComponentCard,ShipEditor/ShipEditor,ScenarioMap/ShipWindow}.tsx, src/packages/ships/{lib/deckLayout.ts,tests/deckLayout.test.ts}, docs/dev/{16-ship-builder,21-ship-runtime,changelog}.md

- **Roster (Ship Editor + scenario ship window).** The roster now lists only
  crew **not assigned to a station**; assigned crew already appear on their
  station card, so repeating them hid the reserve pool. Example: 5 identical
  Crew, 2 on a weapon → roster shows `3 Crew`, the weapon card shows the 2.
  The editor has no station assignment, so all its crew remain listed.
- A narrow leading **count column** (2 digits) shows the available crew in each
  grouped line; the inline `xN` name suffix was removed.
- **Body deck slots (row-aware).** Body is now stored as an explicit array of
  rows (`ShipDeckLayout.body: ShipDeckSlot[][]`, 1–2 slots per row; legacy flat
  layouts convert on read via `normalizeDeckLayout`), so row boundaries survive a
  save/reload. Left-clicking an empty Body slot removes that exact slot
  (`removeEmptySlotAt`); **Remove slot** on an occupied slot still trims the
  bottom-most empty. Removing one slot from a 2-slot row leaves a centred
  1-slot row and later rows keep their shape; removing a lone row's slot deletes
  the row and shifts later rows up. Body can shrink to one slot, and Add slot
  fills a half-row before appending a new bottom row. **Fixes a bug** where the
  old flat-array splice pulled every later slot up one index, reflowing rows
  below the removed slot. No migration (jsonb shape, backward-compatible).
- No migration.

## DM unit/ship place + edit messages are DM-screen-only (2026-11-14)
**Files:** src/hooks/{useMessageSync,useGameEngine}.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{14-editors,21-ship-runtime,changelog}.md

- **Justification:** setting up a scenario (placing or editing units) is a
  DM-side operation; broadcasting each change as a room message leaked setup
  detail to players and added noise. A player editing their own unit is still a
  notable event and stays a **red** message to everyone (unchanged).
- `useGameEngine.execute` now routes the message: when `isGM` and the action is
  `EDIT_UNIT` or `PLACE`, the message is added locally only (`addLocalError` /
  `addLocalMessage`) instead of broadcast. An explicit `localOnly` option covers
  DM ship commands that are not `PLACE`.
- Heroes and war machines are ordinary `units` rows, so the `EDIT_UNIT` / `PLACE`
  rule covers them automatically. Ship placement already uses `PLACE`; the
  DM-only crew roster commands (roster adjusted / revive / discard) and turn-0
  ship placement pass `{ localOnly: true }` / `{ localOnly: isGM }`.
- Only the notification message changes — unit/ship state still syncs through
  realtime and the command log (undo/replay unaffected).
- `useMessageSync` now also returns the local-only `addLocalMessage` /
  `addLocalError` senders alongside the broadcast `addMessage` / `addError`.

## Fix stale ability/save field names in scenario unit editor/tooltip (2026-11-14)
**Files:** src/components/ScenarioMap/{UnitEditorModal,UnitTemplateTooltip}.tsx, docs/dev/changelog.md

- Migration 151 split `str…cha` into ability scores and `str_sav…cha_sav`
  saving-throw bonuses. The scenario `UnitEditorModal` still edited/rendered
  `str…cha` as saves, so ability edits looked like saves and real saves were
  never written. It now has separate **Ability scores** (`str…cha`) and
  **Saving throws** (`strSav…chaSav`) rows, and `handleSave` captures both.
- `UnitTemplateTooltip` now shows **Abilities** (`str…cha`, raw) and **Saves**
  (`strSav…chaSav`, signed) separately.
- No data backfill: pre-151 ability scores were never stored, so existing
  templates keep their save values and default abilities until re-entered.

## Ship roster grouping, tactical summary, auto-assign, tooltips (2026-11-14)
**Files:** src/components/ShipRenderer/{CrewRoster,ShipLayout}.tsx, src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, src/components/shared/{BoundedTooltip,DraggablePanel}.tsx, src/packages/ships/{index.ts,lib/shipStations.ts}, docs/dev/{changelog,21-ship-runtime,outstanding}.md

- Crew roster groups by name + level + stats + cost (HP ignored); unnamed/auto
  crew display as **Crew**; dead groups show a skull and revive/discard together.
  Roster columns are Name/Level/Status with no HP column.
- Tactical summary: Mass + indented Current (`performanceMass`), Crew line with
  indented Min/Full, and a new Best-in-ship-skill block (crew + Deck/Quarters
  heroes) between summary and roster.
- Auto/Clear: Auto arms eligible Helm/Bridge/Rudder/Sail/Weapon cards (skips
  full cards; check/`-` badges), then fills reserve crew only. Priority is Helm
  -> full Bridge -> Rudder -> Sail -> weapons; each weapon's first slot gets a
  best gunner first; left-side weapons first so port guns bear when the target is
  left and crew are short. Clear removes all generic crew; heroes stay.
- Bridge status moved onto the Bridge card as an action-style button that lights\n  at full bridge complement (no action yet); the ship-window footer bar is gone.
- Crew/hero/card tooltips bounded to the ship panel (flip left/above); card
  right-click no longer opens the browser menu.
- Deck zoom now uses CSS `zoom` on the natural-width layout (no spacer/transform),
  with explicit pixel card widths, non-shrinking regions and a stable scrollbar
  gutter. This removes the extremely wide Port card at zoom.
- Roster status column removed (tiny skull slot only); Name gets the freed width
  and Adjust is a narrow `+/-`. Crew tooltips use a fixed width so they no longer
  jitter. Clear removes every generic crew member from every station on the ship
  (heroes stay).
- Removed the ShipLayout "preview" that assigned roster crew to cards top-down;
  empty cards now show hollow slots until Auto assigns reserve crew.
- Undo/redo already covers auto/clear via the logged `SHIP` changes.

## Ship layout zoom/pan/ghost + crew roster UI (2026-11-09)
**Files:** src/components/ShipRenderer/{ShipLayout,CrewRoster,CrewAdjustDialog}.tsx, src/components/shared/RepeatStepper.tsx, src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{changelog,21-ship-runtime,outstanding}.md

- Ship-layout zoom is now a pure visual scale: a fixed-width deck inside a
  scaled spacer, so cards/text keep their proportions; the spacer makes
  Port/Starboard reachable at high zoom. Middle-mouse drag pans, wheel zoom
  anchors at the pointer.
- Hero drag ghost is portaled to `document.body`, so it follows the pointer
  correctly at any zoom; ghost/token sizes are scaled by the deck zoom.
- Added the shared `CrewRoster` + `CrewAdjustDialog` + `RepeatStepper` UI to the
  Ship Editor and scenario ship window: Name/Level/HP/Status roster columns,
  named/unnamed/dead rows, `+/−` adjust, always-present Add row, 1–50 slider with
  hold-repeat, derived ship-handling checks, revive (full/partial) and discard.
- Runtime roster edits are DM-only and instance-only; adding/removing updates
  the snapshot, crew state, station crew lists, and recomputes stats.
- Verification: full `npm run check` (build included); 1281 tests.

## Ship layout pan/zoom fixes (2026-11-09)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/changelog.md

- Ship-layout zoom now uses CSS `zoom` instead of `transform: scale()`, so the
  Port/Starboard regions remain reachable through the scrollable viewport.
- Middle-mouse drag pans the deck (same gesture as the scenario map); the wheel
  still zooms (0.6–1.6) without scrolling the page.
- Hero tokens measure the card at unzoomed size (`rect / deckZoom`) and scale the
  drag hitbox by the zoom, so hero/card proportions stay constant at every zoom.
- Verification: full `npm run check` (build included).

## No-box Hull exception (2026-11-09)
**Files:** src/packages/ships/lib/{templateBuild,deckLayout,shipRuntime}.ts, src/components/ShipRenderer/ShipLayout.tsx, src/packages/ships/tests/templateBuild.test.ts, docs/dev/{changelog,21-ship-runtime}.md

- Hull cards are now always present, even when the ship has 0 hull boxes. This
  is the exception to the “hide zero-mass/non-hittable cards” rule.
- Hull remains the repair station; Deck is never the repair station and stays
  reserved for hero personal weapons/spells.
- No-box Hull is not a damage target; a Hull with boxes that are all destroyed is
  still red/destroyed.
- Runtime snapshot normalization adds a missing Hull slot for legacy ships.
- Verification: `tsc --noEmit`; ships tests (101) pass.

## Spelljammer crew defaults, station actions, ram, deck zoom (2026-11-09, migration 165)
**Files:** supabase/migrations/165_crew_defaults_station_state.sql, src/packages/ships/lib/{shipStats,shipRuntime,shipMappers}.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, src/hooks/useGameEngine.ts, docs/dev/{changelog,21-ship-runtime,outstanding}.md

- Cleared `ship_crews` and set new default crew stats: Str 12, Dex 14, Con
  14, Int 10, Wis 12, Cha 8. New crew default name is “Crew Level N”. HP is
  still `3 + 7 × level`.
- Generic crew implicitly have the Spelljammer CrewSkill feat (+2); heroes do
  not. Added `crewCheckBonus`/`heroCheckBonus` helpers. Weapon attacks now add
  CrewSkill when the best attacker is generic crew.
- Added station state: `mc_reduction`, `sail_max_step`, `sail_trim_step`,
  `ram_used_turn`.
- Station footer actions:
  - Sail: Speed +/− (Con, DC speed+10), once per step; repeat success pops a
    no-effect toast.
  - Rudder: Trim MC (Int, DC 26−MC), once per step; temporary `mcReduction`.
  - Hull: Repair (`4d8 + Str + PB + CrewSkill`), cap 80% HP, no kit yet.
  - Helm: Ram (Wis contest vs defender Wis+PB+8), one per turn; damage
    `min(floor(currentMass/10),16)d(speed)` with ram=full target/half self and
    no ram=half both, per-card box damage, movement forfeited, shifts.
- Ship-layout wheel zoom (0.6–1.6) independent of scenario-map zoom.
- Verification: `tsc --noEmit`; 1280 tests.

## Fix: siege preset false stale-template warning (2026-11-12)
**Files:** src/components/ScenarioMap/{HalloweenSiegePresetBar,HalloweenSiegeWindow}.tsx, docs/dev/changelog.md

- Loading a saved Halloween Siege sequence while the unit-template list was still
  fetching could falsely warn that every monster template no longer existed. The
  stale-template scan is now skipped until `useUnitTemplates` has finished.
- Verification: `tsc --noEmit`; tests; build.

## Halloween Siege saved sequences (2026-11-12, migration 165)
**Files:** supabase/migrations/165_halloween_siege_presets.sql, src/packages/world/{index.ts,lib/halloweenSiege.ts,lib/halloweenSiegePresets.ts,tests/halloweenSiegePresets.test.ts}, src/components/ScenarioMap/{HalloweenSiegeWindow.tsx,HalloweenSiegePresetBar.tsx}, docs/dev/{02-schema-and-migrations,20-halloween-siege,changelog}.md, docs/players/player-manual.md

- Adds a global DM **saved-sequence library** for the Halloween Siege wave plan
  (`turnsPerWave` + `waves[]`). Runtime markers are never saved.
- `halloween_siege_presets` (migration 165): UUID id, unique name, description,
  plan columns, created/updated timestamps; RLS reuses `create_scenario`
  (admin + dm). Presets are shared across scenarios.
- The Siege window gains a **Saved sequence** bar: select + Load, name input +
  Save (upsert by name; overwrite confirm), Delete, refresh. Loading fills the
  draft and warns about template ids that no longer exist; **Save & arm** remains
  the only arming action.
- Shared plan helpers in `halloweenSiegePresets.ts`; config validation now reuses
  `parseSiegeWaves` / `isSiegePlanValid`.
- Verification: `tsc --noEmit`; tests.

## Fog of war: DM/replay veil alpha 0.8 -> 0.7 (2026-11-12)
**Files:** src/packages/world/lib/fogOfWar.ts, docs/dev/{changelog,11-fog-of-war}.md

- `FOG_UNSEEN_GM_ALPHA` lowered from `0.8` to `0.7`, so the DM/replay translucent
  peek is a bit clearer. Player unseen (`1.0`) and dim rings are unchanged.
- Docs corrected: veil RGB is now the neutral black `{0,0,0}` (the earlier warm
  `{30,16,4}` note was stale after the black-veil change).
- Verification: `npm run check` (tsc, 1271 tests, depcruise, build).

## Fog of war: black veil instead of warm brown (2026-11-12)
**Files:** src/packages/world/lib/fogOfWar.ts, docs/dev/changelog.md

- The fog veil base color changed from the warm brown `rgb(30,16,4)` to pure
  black, so players see solid black unseen hexes and a black dim-edge fade
  (previously brownish/reddish). The DM/replay 80% translucent peek also uses
  black. Alphas (`FOG_RING_ALPHAS`, unseen player/GM) are unchanged.
- Draw-time only: `useCanvasDraw` already reads `FOG_RGB`; no other code touched.
- Verification: `npm run check` (tsc, 1271 tests, depcruise, build).

## Fog of war: outside-grid area darkened (2026-11-12)
**Files:** src/components/shared/mapFeatureDraw.ts, src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{changelog,11-fog-of-war}.md, docs/players/player-manual.md

- In fog mode the entire area outside the playable grid disc is now veiled as
  unseen (opaque players / translucent DM-replay), out to the canvas edges.
  Previously only on-grid hexes were covered, leaving the surrounding
  background bright.
- Implementation is draw-time only: the fog pass fills the canvas rectangle and
  cuts out the on-grid hexes with an even-odd compound path, then keeps the
  existing per-hex reveal/dim logic. `computeFog` is unchanged.
- Added shared `traceHexPath` to `mapFeatureDraw`; `fillHexPath` /
  `strokeHexPath` now reuse it, and `useCanvasDraw` uses it for fog hexes.
- Verification: `tsc --noEmit`; tests.

## War-machine context-menu rotate label + no about-turn (2026-11-12)
**Files:** src/components/ScenarioMap/ContextMenu.tsx, docs/dev/changelog.md

- The context menu now shows **Rotate Left/Right (2 actions)** for a war
  machine in Open Order, matching the engine's per-60° action cost (via
  `warMachineTurnActionCost`); other formations/units keep `free` / `1 MP`.
- **Rotate 180°** is removed from the menu for war-machine units (the only
  about-turn entry point), so they can no longer about-turn.
- Verification: `tsc --noEmit`; tests.

## Spelljammer card UI: disembark drag, weapon Fire, occupant slots (2026-11-09)
**Files:** src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, docs/dev/{changelog,21-ship-runtime,outstanding}.md

- Dragging a hero token off the ship window onto an **adjacent map hex** now
  disembarks it (same elevation, on-grid, unoccupied, target-hex terrain MP).
- Weapon cards show `AC / DT / Dmg`, plus `load x/y` or `Armed` and a **Fire**
  button at the bottom. The separate ship-window Weapons list was removed.
- Cards show **actual occupants** in their crew slots (heroes first, then crew),
  solid circles with names; remaining slots stay hollow. Heroes are added to the
  top of the card’s crew list and push the last crew to reserve; moving a hero
  away auto-fills one reserve crew.
- **Fix:** helm/bridge card keys are per-unit (`component:<uuid>:0`), so the
  previous lookup (`component:<uuid>`) missed the helmsman. Added
  `findCardKeyForComponent` and used it for the helm label, owner/alliance glow,
  and pilot routing. The ship image glow now shows the helmsman’s alliance.
- **Glow:** two-pass brighter alliance silhouette glow on the ship image.
- **Helm ownership:** ownership/control scans **functional** helm cards in deck
  order (first with a hero, else first with crew team); a destroyed first helm
  automatically hands control to the next functional helm.
- **Ship-layout hero tokens** scale with `min(card width, card height)` (min card
  width stays 64px), so fat cards cannot make the token spill vertically. The
  draggable hitbox is 50% of the token; horizontal clamping uses the hitbox while
  vertical clamping uses the full token, so transparent edges may extrude
  sideways without crossing cards above/below. The scenario-map token is
  unchanged.
- Removed the “Heroes aboard” list from the ship window; heroes move between
  cards and disembark by dragging the token.
- Hero mount/ship transitions are adjacent-hex only: boarding now requires the
  hero to be beside the ship, and detaching from a unit requires an adjacent
  destination (same-hex detach still allowed). Attach and ship disembark already
  enforced adjacency.
- Ship Editor Add/Edit Crew modal widened from 420px to 630px so double-digit
  values fit the inputs.
- **Deck spacing:** 4px card gaps, 4px region gaps, 4px vertical region/card
  spacing; region `px-1` + outer `px-1` keep the 8px frame-to-region gap.
  Applies to both the ship window and Ship Editor.
- **Default Bow is now 3 slots**, matching Stern; legacy layouts reshape to 3.
- Verification: `tsc --noEmit`; 1271 tests.

## Spelljammer per-card boxes, efficiency colours, hero tokens (2026-11-09, migration 164)
**Files:** supabase/migrations/164_card_boxes.sql, src/packages/ships/lib/{shipCombat,shipRuntime}.ts, src/components/ShipRenderer/ShipLayout.tsx, src/components/ScenarioMap/{ShipWindow,ScenarioMap}.tsx, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- Damage boxes are now **per card key** (`boxState[cardKey]`); old aggregate
  group entries are reset by migration 164. Combat picks a hittable, non-zero
  card weighted by tons and increments that card.
- Card status tint: **red** when all boxes are destroyed or the card cannot
  operate (weapon crew short); **yellow** when crew is below the requirement for
  the *remaining* capacity; normal otherwise. Rudders use 1.5 t per unit and
  crew 1 per 2; sails 1 t and 1 per 4.
- Non-hittable/zero-mass cards are hidden in both the window and editor. Hull
  and Deck are hittable (migration 164).
- Bow/Stern sparse-card squashing fixed (`rowSize = 1` now uses 100% width).
  The deck now derives one `--card-w` from the widest active row (CSS container
  query, min 64px), so every weapon/component card is exactly the same width.
  Empty Bow/Stern/Port/Starboard regions reserve no space; the middle row uses
  4/3/2 columns depending on present regions and centers. Bow/Stern frames
  shrink to their card count in both runtime and Ship Editor (editor bow/stern
  use slot count; middle stays 4 columns).
- Ship window minimum width is 560px; hero tokens doubled to 64×48 CSS px
  (128×96 canvas).
- Hero tokens: fixed 32×24 canvases using the scenario-map `drawToken`
  renderer, percentages stored in `stations[cardKey].heroPositions`, pointer
  drag between cards with centre-clamping/centre-nudge and partial stacking.
  Hold Shift/1 to hide tokens and read the card.
- Verification: `tsc --noEmit`; 1270 tests; depcruise 0 errors. `next build`
  blocked by the `.next\trace` file lock.

## War-machine, flyer, stats-share, and toast fixes (2026-11-10, no migration)
**Files:** src/hooks/{useMagicCast,useSharedStats}.ts, src/components/{Toast.tsx,ScenarioMap/ScenarioStatsModal.tsx,ScenarioMap/ScenarioMap.tsx,ScenarioMap/MagicCastModal.tsx,ScenarioMap/SoftEnforcementModals.tsx,ScenarioMap/useCombatActions.ts,ScenarioMap/useReactionActions.ts,ScenarioMap/useMoveActions.ts,ScenarioMap/useOverlay.ts}, src/packages/{primitives/lib/boundedList.ts,primitives/index.ts,primitives/tests/boundedList.test.ts,movement/lib/flying.ts,movement/tests/flying.test.ts,units/lib/weaponParser.ts,units/tests/weaponParser.test.ts,ai/lib/board.ts}, docs/dev/changelog.md

- **War-machine markers are FIFO:** placing more blast markers than hits now
  replaces the OLDEST (first) marker; the placement preview stays visible at the
  cap. Shared `appendReplacingOldest` helper + test.
- **Share to all players opens the stats modal:** the DM broadcasts the computed
  `BattleStats` snapshot over a `stats:<scenario>` realtime channel; every player
  sees the same read-only table (hidden units included) instead of plain text.
- **Friendly flyers pass through each other:** airborne friendly units are added
  to the air-layer pass-through set for movement, overlay preview, and AI pathing,
  so they can be traversed (never stopped on) regardless of formation; hostile
  flyers still block.
- **War-machine turns:** in Open Order each 60° step costs **2 actions and no MP**
  (`warMachineTurnActionCost`), including about-turns (6 actions); no about-turn
  org penalty. A Scattered war machine cannot fire a ranged weapon (normal unit
  combat, reaction shots, and wall/structure shots); melee is unaffected.
- **Halloween toast persists:** `Toast` gained `persistent`; the scenario toast
  stays until the next toast replaces it instead of auto-dismissing after 6s.
- Verification: `tsc --noEmit`; 1270 tests; `depcruise` (0 errors, pre-existing
  circular warnings); production build (run against an alternate dist dir while
  the dev server held `.next`).

## Spelljammer Deck card, hull split, resizable window (2026-11-09, migration 163)
**Files:** supabase/migrations/163_deck_card.sql, src/packages/ships/lib/{shipStats,templateBuild,deckLayout,shipRuntime}.ts, src/components/ShipRenderer/ShipLayout.tsx, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/components/shared/DraggablePanel.tsx, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- **Deck is mandatory** on every ship: a hittable card carved out of the hull
  (`deck = max(1, round(hull × 0.2))`, `hull = allocated − deck`; the Hull card is
  omitted at 0). Deck is movable in the Ship Editor but non-removable.
- **Body default order** for new/purchased cards: helm, bridge, deck, crew
  quarters, hull, sail, rudder, cargo, optional components; manual Ship Editor
  placement is preserved.
- **Hero capacity = the card's crew requirement** (sail `max(1, floor(n/4))`,
  rudder `max(1, ceil(n/2))`); Deck and Crew Quarters are unlimited. Boarded
  heroes now default to the Deck; downed heroes are intended for Crew Quarters.
- **Deck destruction:** heroes on a destroyed Deck move to Crew Quarters (and
  vice versa) when the other card survives; no further effect.
- **Sail/rudder crew** now follows the 4-sail / 2-rudder rule and the min-crew
  total was updated.
- **Ship window** is resizable from its bottom-right, starts at **500×420**, and
  remembers its size in `localStorage`; the deck is fluid (percentage cards).
- **Layout spacing:** outer `px-1 py-1` + region `px-1 py-1` (8px total
  frame-to-region), 4px region/card gaps and card-row spacing, no max-width;
  card widths remain percentage-based.
- **Runtime deck filtering:** empty Bow/Stern/Port/Starboard regions are removed
  (Body always present); a Bow/Stern with 1–2 cards shrinks its region box to the
  same card width. Ship Editor keeps all regions.
- Legacy snapshots are normalised at load (Deck + hull split) and migration 163
  also rewrites template/snapshot JSON.
- Verification: `tsc --noEmit`; 1263 tests; full `npm run check` (build included).

## Fix: ship layout disappearing after updates (2026-11-09, migration 162)
**Files:** src/hooks/{useShips,useGameEngine}.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/components/ShipRenderer/ShipLayout.tsx, supabase/migrations/162_ship_realtime_identity.sql, docs/dev/{changelog,outstanding}.md

- Symptom: after a hero boarded (or any SHIP command), `ShipWindow` showed
  “Layout unavailable.” Root cause: `ship_spelljammer.snapshot` is a large
  TOASTed `jsonb`; Realtime UPDATE payloads can omit unchanged TOASTed columns,
  and `useShips` replaced the good local ship with `snapshot: null`.
- `useShips` now merges realtime UPDATE rows with the cached instance and keeps
  the existing snapshot when the payload omits it.
- `useGameEngine` gains `refreshShips`; every SHIP command re-reads the full rows
  over REST afterwards (same pattern as `refreshMapData`).
- Migration 162 sets `REPLICA IDENTITY FULL` on `ship_spelljammer`.
- `ShipLayout`: Port/Starboard are now 4px total from the outer boundary
  (2px outer + 2px inner padding, `max-w-[400px]`) with **card widths unchanged**;
  applies to both the runtime window and Ship Editor.
- Verification: `tsc --noEmit`; 1251 tests; depcruise 0 errors. `next build`
  blocked by a file lock on `.next/trace` from a running process.

## Spelljammer: structure-like boarding, crew team, alliance glow (2026-11-09, migration 161)
**Files:** supabase/migrations/161_crew_team.sql, src/packages/ships/lib/shipRuntime.ts, src/packages/world/lib/placedShips.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow,useCanvasDraw}.tsx, src/components/ScenarioMap/useMoveActions.ts, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- **Boarding is structure-like:** the alliance gate is removed. Any hero of any
  alliance can board any ship if the ship hex is in its normal reachable set
  (same terrain/threat/occupancy pipeline). Boarding spends the normal move cost
  (ship hex = 1 MP). No automatic removal.
- **Crew team:** `ship_spelljammer.crew_team`; the ship window crew roster has a
  team-colour picker (whole roster) and a **Fill Helm** action for the bridge
  hero/DM.
- **Owner/alliance is derived:** helm hero → helm crew team → none. The ship
  image gets a coloured glow tracing its silhouette in that alliance colour.
- **Speed declaration:** helm hero player → bridge hero player only when the helm
  is manned by the same alliance → DM. Crew management is available to the
  controller/bridge hero/DM; heroes can be assigned/removed by their owner.
- Multiple heroes are allowed on Crew Quarters (`heroIds`); other cards remain
  1 hero.
- Verification: `tsc --noEmit`; 1251 tests; full `npm run check`.

## Spelljammer combat wiring: reload + firing (2026-11-09)
**Files:** src/hooks/useGameEngine.ts, src/packages/ships/lib/shipCombat.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- Weapons now **load at the start of their alliance's step** when the card is
  fully crewed (PC + crew); `reload_steps = 4` arms on step 5. Armed weapons
  stay armed until fired (END_TURN `SHIP` sub-steps).
- Ship window lists each weapon with damage, load/armed state, crew count, and a
  **Fire** button. Boarded heroes default to the Crew Quarters card (chips shown
  on that card).
- Fire flow: pick a weapon → click a target ship/unit → range band + firing arc →
  best Deck(Dex)+prof attacker among the card's PC/crew → d20 vs target AC
  (disadvantage beyond normal range) → mass-scaled weapon damage. Ship hits
  reduce HP and, on `>= DT`, destroy one tonnage-weighted box group; unit hits
  use the normal DAMAGE sub-step. Firing empties the weapon.
- Verification: `tsc --noEmit`; ships tests (98) pass.

## Spelljammer boarding + combat core (2026-11-09, migration 160)
**Files:** supabase/migrations/160_unit_ship_boarding.sql, src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, src/packages/units/lib/unitInteractions.ts, src/packages/world/lib/mapGeometry.ts, src/components/ScenarioMap/{ScenarioMap,useCanvasDraw,ShipWindow}.tsx, src/packages/ships/lib/shipCombat.ts, src/packages/ships/tests/shipCombat.test.ts, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- Heroes can board a ship by dragging onto its image (same elevation, size ≤
  `hero_attach_max_size`, same alliance, 1 MP); the token is hidden
  (`units.attached_to_ship_id`). Boarded heroes default to the **Crew Quarters**
  card and render as chips on that card in the ship window.
- Ship window lists boarded heroes; assign them to a card (1 hero per card,
  unlimited on Crew Quarters) or disembark to an adjacent free hex.
- Speed declaration now routes to the Helm hero → Bridge hero → DM.
- Added `shipCombat.ts` pure core: range bands, bow/port/starboard/stern arcs,
  attack mode, mass-scaled ram/collision damage, tonnage-weighted component
  selection, reload progression, weapon AoE descriptor. 12 tests.
- Verification: `tsc --noEmit`; ships tests (98) pass.

## Spelljammer UX/plumbing pass (2026-11-09, migration 159)
**Files:** supabase/migrations/159_ship_realtime_defaults.sql, src/components/{shared/DraggablePanel,ScenarioMap/ShipWindow,ScenarioMap/SpeedDeclarationPanel,ShipRenderer/ShipLayout,ScenarioMap/TopBar,ScenarioMap/ScenarioMap}.tsx, src/hooks/useScenarios.ts, src/packages/ships/lib/shipRuntime.ts, docs/dev/{changelog,outstanding,21-ship-runtime}.md

- Published `ship_spelljammer` to Supabase Realtime, so a DM-placed ship
  appears live on other participants without a reload.
- New games default to **Atmosphere** mode (`ship_mode` column default changed);
  existing rows keep their mode.
- **Turn 0 has no steps**: the step chip/End Step appear only from Turn 1; ships
  use free placement (any on-grid hex, facing toward the drop) with no speed
  declaration.
- **Acceleration/declaration inputs** are signed integers (draft text + −/+
  buttons); free acceleration is `floor(derived accel)`; declared speed stays an
  integer. Fixed the spinner/negative-sign bug.
- New shared non-modal `DraggablePanel`; `ShipWindow` is now compact/floating
  (no backdrop) and hides vacant deck cards while keeping regional boxes.
- Speed declaration moved to a step-1 `SpeedDeclarationPanel`; priority is Helm
  hero → Bridge hero → DM (PC boarding lands in Phase 4). `declared_round`
  prevents repeat popups; undecided ships keep their last speed/facing.
- Removed the duplicate “Placed ship …” chat message (`execute` already posts it).
- Verification: `tsc --noEmit` clean.

## Fix: ship placement NOT NULL name (2026-11-08, migration 158)
**Files:** supabase/migrations/158_ship_place_insert_fix.sql, src/packages/ships/lib/shipRuntime.ts, docs/dev/changelog.md

- Placing a ship failed with `null value in column "name" of relation
  "ship_spelljammer"`: the `SHIP` row branch inserted only `(id, scenario_id)`
  before its update loop, but `name` is NOT NULL with no default (066).
- Migration 158 adds defensive defaults for `name`/`ship_hp`/`ship_hp_max` and
  recreates `apply_substeps` so the placement INSERT seeds those columns from
  the payload; the field loop then overwrites them with the snapshot values.
- Client fallback: `shipRowFromParts` now uses `template.name || 'Ship'`.
- Verification: `tsc --noEmit`; ships tests (86) pass.

## Spelljammer movement + ship window (2026-11-07)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/{ScenarioMap,ShipWindow}.tsx, src/packages/ships/lib/shipMoveCost.ts, docs/dev/{21-ship-runtime,outstanding,changelog}.md

- Ship images are now grabbable on the scenario map; dragging spends the current
  pool (wildspace step budget or atmospheric FP) and writes a `SHIP` MOVE
  command. The overlay paints reachable/occupied hexes with movement costs.
- Double-clicking a ship opens `ShipWindow`: tactical summary, read-only deck
  layout, roster (crew HP dots/station), crew-to-card assignment selects
  (Add/Return station), and the wildspace **speed declaration** form
  (acceleration ± derived cap, signed spell-bought hexes, slot cost, declared
  speed).
- Speed declaration and movement use the cumulative step split and MC facing
  gate; `End Step` resets each ship's per-step spend.
- Read-only window for other alliances.
- Verification: `tsc --noEmit`; 1251 tests pass.

## Spelljammer runtime foundation (2026-11-07, migrations 152–157)
**Files:** supabase/migrations/152–157*.sql, src/types/{ship,gameProtocol}.ts, src/packages/ships/lib/{shipRuntime,shipMoveCost,shipMappers,componentMappers}.ts, src/packages/ships/tests/{shipMoveCost,shipMappers,componentMappers,shipStats,templateBuild}.test.ts, src/packages/world/lib/turnState.ts (+ test), src/hooks/{useShips,useGameEngine,useScenarios}.ts, src/components/ScenarioMap/{ScenarioMap,TopBar}.tsx, src/components/{ComponentEditor,ShipEditor}/*, docs/dev/{21-ship-runtime,README,outstanding}.md

- Scenario mode (`ship_mode`: atmosphere/wildspace), firing-arc toggle, and a
  wildspace `ship_step` counter (migration 152).
- Ship weapons now use `reload_steps` (0 = every step; old `fire_cycle_step`
  backfilled as `max(0, old−1)`) plus spell-AoE fields (`magic_dimension`,
  `shape`, `saving_throw`, `save_dc`, `on_save_half_or_neg`) (153).
- `ship_components.is_ram` flags the existing ram rows; Hull is the 3-slot repair
  station (154).
- `ship_spelljammer` is the scenario instance: snapshot-at-placement + speed /
  facing / step / station / crew / reload state, RLS, and a new `SHIP` command
  sub-step so undo/replay/realtime ride the log (155–157).
- Placement now writes a `SHIP` row (legacy `map_data.ships` removed) and
  `useShips` keeps instances in sync with optimistic local apply.
- Wildspace rounds split into 5 alliance steps (`advanceShipStep`); heroes get 1
  action/step, units 1 action on any 2 steps. Top bar shows `Step N/5` and
  End Step.
- Pure speed declaration (`previousSpeed ± freeAccel ± spellHexes`, spell cost
  `|hexes| × max(1, round(mass/10))`), cumulative step split, MC facing gate, and
  ship reachability.
- Verification: `tsc --noEmit`; 1251 tests pass.
- Remaining runtime slices (window/stations, map drag/overlay, combat/ram,
  declaration modal) are listed in `outstanding.md` and `21-ship-runtime.md`.

## Ability scores split from saving throws (2026-11-07, migration 151)
**Files:** supabase/migrations/151_unit_stats_saves.sql, src/types/gameProtocol.ts, src/packages/infra/lib/templateMappers.ts, src/hooks/useSupabaseSync.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions}.ts, src/packages/effects/lib/unitEffects.ts, src/components/UnitEditor.tsx, tests touching `Unit`/`UnitTemplate` fixtures, docs/dev/changelog.md

- `unit_templates` / `units` previously stored `str..cha` as **saving-throw
  bonuses**. Migration 151 renames them to `str_sav..cha_sav` and adds real
  ability-score columns `str..cha` (default 10).
- Types now separate `AbilityScores` and `SavingThrows`; `Unit` and
  `UnitTemplate` extend both. Command-log mapping accepts both field families.
- Mappers/spawn copy both families; area-effect saving throws read the `*_sav`
  bonus; the Unit Editor shows **Ability scores** and **Saving throws (bonus)**
  as separate rows.
- Verification: `tsc --noEmit`; 1236 tests pass.

## Player manual full audit, Spelljammer deferred (2026-11-05)
**Files:** docs/players/player-manual.md, docs/players/screenshots/README.md, docs/dev/changelog.md

- Audited the player manual against current UI/code and corrected stale UI
  references: Lobby editor/library buttons and independent filters, side-panel
  tab order (Structure/Ship Selector/Effects), top bar (Stats, settings access,
  DM/player toggle), and screenshot manifest/README placeholders (S-29 →
  Structure tab; added S-34 Scenario Statistics).
- Updated rules text: Charge/Swoop action economy, wall/hex-structure to-hit +
  DT and simultaneous door/HP damage, door pass-through/control, tower range
  (ranged only), fog GM view (no reveal brush; sight stays armed), Effects tab
  access + data-driven modifier kinds, and Scenario Settings groups (This
  device, ZoC pursuit, hero boost, AI/logs, minigames, admin settings).
- The Ship Selector tab is listed as UI navigation only; all Spelljammer/ship
  builder rules remain deferred until that module is complete.
- Verification: stale-term grep, cross-check against UI/code thresholds,
  `git diff --check`.

## Scenario Ship Selector + placement (2026-11-02)
**Files:** src/packages/ships/lib/templateBuild.ts, src/packages/ships/index.ts, src/packages/ships/tests/templateBuild.test.ts, src/packages/world/lib/placedShips.ts, src/packages/world/index.ts, src/packages/world/tests/placedShips.test.ts, src/hooks/useShipTemplates.ts, src/components/ShipRenderer/shipImageScale.ts, src/components/ShipRenderer/ShipImagePreview.tsx, src/components/ScenarioMap/{ShipSelector,ShipTemplateTooltip,LeftPanel,ScenarioMap,useCanvasDraw}.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/16-ship-builder.md, docs/dev/changelog.md

- Added a GM-only **Ship Selector** left-panel tab between Unit Selector and
  Messages, with search, ship thumbnails, name/role/mass/cost, and a hover
  tooltip showing the ship configuration.
- Ship rows drag onto the map and persist as a `PlacedShip` list in
  `scenarios.map_data.ships`. Ships render beneath unit tokens using the shared
  Ship Editor image scale (50 ft per hex radius; keel length + vertical offset).
- Extracted `buildShipFromTemplate` into the ships package so the editor and
  selector share template → build/stats resolution.
- Scope: placement only (no move/remove/combat/ship engine yet).
- Verification: `tsc --noEmit`; ships + world tests (188); `next build`.

## Ship editor cleanup (2026-11-02)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/changelog.md

- Removed the unused `ReadBox` component and merged duplicate `@/packages/ships`
  imports.
- Extracted shared save/clone helpers: `fetchTemplateById`, `replaceChildRows`,
  `adoptTemplate`, `flashSuccess`, `withSyncedDeck`, `isNameTaken`, and
  `weaponPlacedMass`. Save, clone, and delete now share one persistence path.
- Extracted `groupCrew`/`crewStatLine` and drove the six crew stat inputs from
  one typed list. Optional-component lookups now use `componentById`.
- No behavior or rules changed. Verification: `tsc --noEmit`, 74 ship tests.

## Ship layout card track + configuration label (2026-11-02)
**Files:** src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, src/packages/ships/lib/deckLayout.ts, src/packages/ships/tests/deckLayout.test.ts, docs/dev/16-ship-builder.md, docs/dev/changelog.md, AGENTS.md

- Added a **Ship layout** label above the deck diagram and renamed the
  **Ship composition** table label to **Ship configuration**.
- Every component/weapon card now uses one shared width track: Bow/Stern rows use
  three centered columns, Body uses two, and Port/Starboard use one. Partial rows
  stay centered at the same card width, including the single top Bow card.
- Region borders are now inset rings (no width contribution), and horizontal
  region padding was removed so all regions resolve to the same card width.
- Stern's removable-slot minimum is now 1 (default deck remains Stern 3); the
  loader pads Stern to 1 instead of 3.
- Verification: `npx tsc --noEmit`, `npx vitest run src/packages/ships`.

## Centered body deck rows (2026-11-02)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, docs/dev/changelog.md

- Body deck slots now render in rows of two. When a slot removal leaves a single
  body card in the last row, it is centered at half width instead of sitting on
  the left.
- Verification: `npx tsc --noEmit`.

## Ship firing-arc compass (2026-11-02)
**Files:** src/components/ShipRenderer/{WeaponArcIcon,ShipComponentCard}.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/16-ship-builder.md, docs/dev/changelog.md

- Weapon cards show a small display-only firing-arc dial (top-right) marking the
  valid arcs.
- The weapon card context menu now has one circular four-sector compass (↑ Bow,
  ← Port, Starboard →, ↓ Stern). Clicking a sector toggles its arc on/off; a
  frame's protected default arc is locked. Active arcs are highlighted.
- Fixed the compass separator path drawing a zig-zag across the circle (black
  wedges over three sectors); each divider now starts at the centre.
- The card/slot context menu is scroll-capped at 80vh for short viewports.
- Verification: `npx tsc --noEmit`.

## Lobby header title + editor spacing (2026-11-02)
**Files:** src/components/Lobby.tsx, docs/dev/changelog.md

- Lobby header now shows the long form ("Welcome to Quick Terrestrial Tactical
  Encounter Rules and Quick Vehicle Encounter Rule") on a small, viewport-scaled
  first line, with **Quitter's Quiver** as the large real title on the second.
- Added an invisible separator between the Structure Workshop and Archfar's
  Shipyard buttons (transparent divider, rendered only when the Structure
  Workshop is visible).
- Verification: `tsc --noEmit`. `next build` did not finish (timed out; `.next`
  is likely locked by a running dev server).

## Ship roster groups unnamed crew (2026-11-02)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/changelog.md

- The Ship Editor roster now lists named crew as editable rows, then renders all
  unnamed crew as one read-only summary row (`Unnamed crew × N`) showing the
  shared stats and per-crew cost when identical, or a mixed-stats total.
- Verification: `tsc`, full vitest (1232), depcruise (pre-existing warnings).
  `next build` could not run (EPERM writing `.next/trace`, likely a running dev
  server).

## Weapon firing arcs + header messages (migration 150) (2026-10-31)
**Files:** supabase/migrations/150_ship_weapon_arcs.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers,weaponArcs}.ts, src/packages/ships/index.ts, src/packages/ships/tests/{weaponArcs,shipMappers}.test.ts, src/components/ShipRenderer/{ShipComponentCard,ShipLayout,WeaponArcIcon}.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Weapon cards now show a four-sector firing-arc dial. Non-Body frames protect
  their default arc; Body starts at 360° and any arc can be removed.
- Weapon card context menu adds/removes arcs with fan direction icons.
- Deck context menu now offers Add slot / Remove slot on the current frame;
  the old region-move list is removed.
- Errors, success, over-mass, low-crew, and over-capacity messages moved to a
  centered title-bar stack; derived warnings clear automatically.
- Migration 150 adds `ship_templates.weapon_arcs`.
- Verification: `tsc`, ship tests (74), full vitest, `next build`. **Built; not
  committed or pushed.**

## Ship deck remove-slot command (2026-10-31)
**Files:** src/packages/ships/lib/deckLayout.ts, src/packages/ships/tests/deckLayout.test.ts, src/components/ShipRenderer/ShipLayout.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/16-ship-builder.md, docs/dev/changelog.md, AGENTS.md

- Added **Remove slot** to the deck context menu below the region-move commands,
  separated by a divider. It removes the bottom-most empty slot in that region,
  respecting the one-row minimum: Bow 1 (center), Port 1, Starboard 1, Body 2,
  Stern 3. Occupied slots are never removed. Removed the per-region header
  remove button.
- Fixed the removed slot being re-added: version-2 layouts now pad only to the
  one-row minimum, not the default deck size.
- Bow/Stern rows of 2 or 1 cards are centered while keeping the same card width.
- Verification: `tsc`, ship tests (71), full vitest (1229), `next build`.
  **Built; not committed or pushed.**

## Ship deck reshaped: Bow reverse-T + compact body (2026-10-31)
**Files:** src/types/ship.ts, src/packages/ships/lib/deckLayout.ts, src/packages/ships/tests/{deckLayout,shipMappers}.test.ts, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/16-ship-builder.md, docs/dev/changelog.md, AGENTS.md

- Bow is now 4 slots in a reverse T (top center + 3 below); Stern is 3; Port
  and Starboard are 4; Body is 8 (2 columns × 4 rows).
- Legacy 6/5/10/5/6 layouts are reshaped on load; cards in removed slots are
  re-placed. Overflow still adds +1 Port, +2 Body, +1 Starboard.
- Verification: `tsc`, ship tests (68), full vitest (1226). **Built; not
  committed or pushed.**

## Mass-scaled ship weapon damage (migration 149) (2026-10-31)
**Files:** supabase/migrations/149_ship_weapon_damage_formula.sql, src/types/ship.ts, src/packages/ships/lib/{shipMappers,componentMappers,shipDamage}.ts, src/packages/ships/index.ts, src/packages/ships/tests/{shipMappers,componentMappers,shipDamage}.test.ts, src/components/ComponentEditor/{ComponentEditor,ComponentFields}.tsx, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Added optional `ship_weapons.damage_formula`. Supported syntax is
  `{mass/10}d10`, resolved against the carrying ship's total mass with the die
  count rounded up (75t → 8d10). The literal damage remains the fallback; a
  formula-only weapon may leave it blank.
- The Component Workshop exposes the formula and its example/help text. The Ship
  Editor weapon selector shows the resolved damage for the current ship.
- Migration 149 adds `damage_formula`.
- Verification: `tsc`, ship tests (67), full vitest (1225). **Not committed or
  pushed.**

## Ship image hex preview + finer map offsets (migration 148) (2026-10-31)
**Files:** supabase/migrations/148_ship_image_frame.sql, src/types/ship.ts, src/packages/ships/lib/shipMappers.ts, src/packages/ships/tests/shipMappers.test.ts, src/components/ShipRenderer/ShipImagePreview.tsx, src/components/ShipEditor/ShipEditor.tsx, src/components/MapEditor/MapEditor.tsx, docs/dev/{02,13,16,changelog}.md, AGENTS.md

- Ship image preview is now a dark 7-hex board (50 ft radius) with a fixed star
  field. The image keeps its natural aspect ratio, scales to the authored
  **Keel length (ft)** (default 100), and uses `image_offset_y` in feet
  (positive = up). Overhang is allowed.
- Migration 148 adds `ship_templates.keel_length` and `image_offset_y`.
- Map Editor offset sliders now step by 0.5% of the scaled image (was 1%) and
  gained −/+ nudge buttons for fine adjustment.
- Verification: `tsc`, ship tests (64), full vitest (1222), depcruise
  (pre-existing warnings), `next build`. **Build only; not committed or pushed.**

## Fix: ship card safety follows hittable (2026-10-31)
**Files:** src/components/ShipRenderer/ShipLayout.tsx, src/packages/ships/lib/shipStats.ts, src/packages/ships/tests/shipStats.test.ts, docs/dev/{16,changelog}.md

- Card mass boxes now derive safety from the catalog component's `hittable`
  flag. The Hull card no longer hardcodes `safe: true`, so a hittable Hull
  renders yellow and its box group reports `safe: false`.
- Armor remains safe.
- Verification: `tsc`, ship tests (64), full vitest (1222), `next build`.

## Manual ship weapon order + card layout polish (migration 147) (2026-10-31)
**Files:** supabase/migrations/147_ship_weapon_sort_order.sql, src/packages/ships/lib/{shipMappers,deckLayout}.ts, src/packages/ships/tests/{shipMappers,deckLayout}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/{ShipLayout,ShipComponentCard}.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Weapon selector options are alphabetical by name. The child rows are manually
  ordered with ▲/▼ arrows; `ship_template_weapons.sort_order` persists the order.
- Weapon direction labels use Bow / Body / Port / Starboard / Stern. Direction
  badges appear only on weapon cards, never on components.
- All deck cards share one width track: Bow/Stern use 3 centered card columns,
  the middle uses Port 1 / Body 2 / Starboard 1, so the hull narrows naturally.
- Verification: `tsc`, ship tests (63), full vitest (1221), depcruise
  (pre-existing warnings), `next build`. **Apply 146 + 147 in Supabase.**

## Per-unit ship cards + wider Body + no Ram (migration 146) (2026-10-31)
**Files:** supabase/migrations/146_ship_component_combine.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers,componentMappers,deckLayout}.ts, src/packages/ships/tests/{shipStats,shipMappers,componentMappers,deckLayout}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, src/components/ComponentEditor/{ComponentEditor,ComponentFields}.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Weapons always render one card per unit; Helm and Command bridge also render
  one card per unit. Other components use the new
  `ship_components.can_combine` flag (true = one aggregate card). The Component
  Workshop exposes the flag. Weapons do not use it.
- The weapon child list is sorted alphabetically by weapon name.
- The deck is now Bow 6 / Port 5 / Body 10 / Starboard 5 / Stern 6. Body is two
  columns of five; existing layouts pad Body to 10. A full middle row adds +1
  Port, +2 Body, +1 Starboard.
- Removed the Ram slot and every Ram restriction: all slots are generic, cards
  can be dragged/moved anywhere, and any weapon fits any slot.
- Verification: `tsc`, ship tests (63), full vitest (1221), depcruise
  (pre-existing warnings), `next build`. **Apply 146 in Supabase.**

## Ship summary rearranged + cargo simulation + weekly operation (2026-10-31)
**Files:** src/packages/ships/lib/shipStats.ts, src/packages/ships/tests/shipStats.test.ts, src/components/ShipEditor/ShipEditor.tsx, docs/dev/16-ship-builder.md, docs/dev/changelog.md, AGENTS.md

- Rebuilt the mid-panel summary as Ship Mass / Armor / HP / Damage threshold;
  Cargo / Crew min/full / Ship cost / Weekly operation; Atmospheric speed /
  Space Acceleration / Maneuver class. Removed the unlisted Used/Total,
  Remaining, and Weapon capacity summary cells.
- **Full crew** is now `max(minCrew × 2, minCrew + weaponCrew)`.
- **Weekly operation cost** = `round(0.4% × ship cost + Σ crew weekly cost)`;
  the formula panel shows it.
- Added a cargo-simulation slider (0 → max cargo, synced to the composition
  Cargo max). It defaults to the allocated cargo and only affects
  `performanceMass = totalMass − maxCargo + simulatedCargo`; cargo allocation,
  ship cost, and saved cargo are unchanged. Space Acceleration and MC use
  `performanceMass`.
- Cargo slider and performance-mass formulas are shown in the formula panel.
- Verification: `tsc`, ship tests (63), full vitest (1221), depcruise
  (pre-existing warnings), `next build`.

## Ship crew HP/weekly cost + responsive weapon rows + helm cost (migration 145) (2026-10-31)
**Files:** supabase/migrations/145_ship_crew_hp.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers}.ts, src/packages/ships/tests/shipStats.test.ts, src/components/ShipEditor/ShipEditor.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Crew rows now carry authored **HP** and required **weekly cost**. Defaults:
  HP `10 + 7 × (level − 1)`, weekly cost `level² × 2 + 2`, stats
  `12-14-14-10-14-10`. The Add/Edit modal exposes HP and weekly cost; defaults
  follow level until edited. Roster line shows
  `Name — Level N, HP N, S-D-C-I-W-C, N Gp`.
- Weapon child list is full-width and responsive: no table inset, `minmax(0,1fr)`
  select column, compact count/direction/cost/remove columns.
- Helm cost is now `max(0, helm − 1) × helm component cost`; the first helm is
  included in the hull price (row note updated).
- Verification: `tsc`, ship tests (61), full vitest (1219), depcruise
  (pre-existing warnings), `next build`. **Apply 144 + 145 in Supabase.**

## Ship master templates + derived crew/cost rules (migration 144) (2026-10-31)
**Files:** supabase/migrations/144_ship_template_master.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers}.ts, src/packages/ships/tests/{shipStats,shipMappers}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Replaced every old ship template with the **24-ship master list**; migration
  144 deletes old template/join/roster data and seeds structural values only.
  Weapon tonnage is the authored capacity; no component/weapon rows are seeded,
  so unallocated mass stays **Reserve**.
- Dropped derived `crew_count` and `passengers`. Crew count is the actual
  `ship_crews` roster length. The roster has no hard cap, but saving is blocked
  with a red error while it exceeds quarters capacity.
- Min crew now **excludes weapon handling crew** and Sail crew is 0. Helm crew
  is one per helm; rudder crew remains 0.5 and rounds up per group. **Full crew
  = min crew × 2** (double shift).
- Ship DT is the template minimum; card DT is
  `max(ship DT, component/weapon DT)`.
- Costs are per row and summed: hull = `totalMass × 1000gp`; each component row
  uses catalog cost × count; Weapon capacity uses capacity cost, and each weapon
  child row adds its own cost.
- Weapon child rows no longer repeat mass/crew (both are in the selector); they
  show direction and cost.
- Armor doc table now states **MassFactor (percent of ship total mass)** and
  keeps Ceramic/Stone ×2 HP. Verification: `tsc`, ships tests (58), full vitest
  (1216), depcruise (pre-existing warnings), `next build`. **Apply 144 in
  Supabase.**

## Region-container ship deck + stable weapon rows (migration 143) (2026-10-31)
**Files:** supabase/migrations/143_ship_deck_layout.sql, src/types/ship.ts, src/packages/ships/lib/{deckLayout,shipMappers,shipStats}.ts, src/packages/ships/index.ts, src/packages/ships/tests/{deckLayout,shipMappers,shipStats}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Replaced the fixed card grid with five region containers (Bow/Port/Body/
  Starboard/Stern). The deck starts 3×9 (Bow 6, middle 5 each, Stern 6). Drag a
  card onto an empty slot to move it or onto an occupied slot to swap. Right-click
  a slot/card to move the whole slot to another region. When every slot is full, a
  new middle row is added above Stern.
- The **Ram slot** is fixed at Bow row 1, middle column: `max_range = 1` weapons
  only, those weapons cannot leave it, its arc is Bow, and it cannot be moved.
- Weapon rows are one line in the child list (weapon, amount, derived direction,
  mass/crew, remove). Direction comes from the deck region; `mount_slot` is
  dropped. `ship_template_weapons.id` is now the stable row/card UUID.
- Migration 143 adds `ship_templates.deck_layout`, drops `card_placements`, adds
  the weapon-row UUID primary key, and drops `mount_slot`.
- Verification: `tsc`, ship package tests (57), full vitest (1215), depcruise
  (pre-existing warnings), and `next build`. **Apply 142 + 143 in Supabase.**

## Ship cards v2 + weapon child list (migration 142) (2026-10-27)
**Files:** supabase/migrations/142_ship_card_stats.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers,componentMappers}.ts, src/packages/ships/tests/*, src/components/ComponentEditor/*, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/{ShipComponentCard,ShipLayout}.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Added per-component/weapon **DT** (`ship_components.dt`, `ship_weapons.dt`,
  default 15); the workshop form shows AC / DT / Image URL together.
- Weapons now live in a **child list under Weapon capacity** in the middle
  table. Adding/increasing a weapon beyond capacity is blocked, and capacity
  cannot be lowered below placed weapon mass. The right-panel weapon list is
  removed.
- Every purchased component/weapon becomes a layout card automatically.
  `ship_templates.card_placements` stores future 0–26 deck cells.
- Armor and reinforcement no longer get cards. Reinforced cards are assigned via
  right-click and get a thick silvery border; reinforcement is a protection layer
  destroyed by the first hit. `ship_templates.reinforcements` stores card keys.
- Card layout: name → mass boxes → `AC / DT` → crew list → note. No images, no
  square aspect ratio; cards and rows stretch to the tallest card. Crew list is
  a non-functional roster preview in layout order.
- Component Workshop weapon form puts Damage + Fire Cycle on one row.
- Verification: `tsc`, full vitest suite (1211 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 142 in Supabase** (140/141 applied).

## Ship composition table fluid widths (2026-10-27)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/changelog.md

- Removed the composition table’s forced `min-w-[720px]`, `table-fixed`, and
  fixed `<colgroup>` widths; it now uses `w-full table-auto` and the scroll
  wrapper is gone.
- Numeric input wrappers and the armor select can shrink
  (`w-full max-w-16` / `max-w-20`), and optional-component name/effect cells
  wrap instead of truncating. No horizontal scrollbar at normal desktop widths.

## Ship catalog name normalization (migration 141) (2026-10-27)
**Files:** supabase/migrations/141_ship_catalog_name_titles.sql, src/packages/ships/lib/{shipStats,componentMappers}.ts, src/packages/ships/tests/{shipStats,componentMappers}.test.ts, src/components/{ComponentEditor,ShipEditor,ShipRenderer}/*, docs/dev/{02,16,changelog}.md, AGENTS.md

- Renamed every `ship_components.name` and `ship_weapons.name` to a display
  name: underscores → spaces, lower-case words, first letter capitalized
  (`command_bridge` → `Command bridge`, `ballista_light` → `Ballista light`).
  The migration aborts on normalized-name collisions; unique names stay.
- Updated `COMPONENT_NAMES` and built-in fallbacks to the new names so
  `componentByName` still finds hull/helm/bridge/sail/rudder/reinforcement/
  cargo/crew quarters/weapon capacity.
- Stopped slugifying catalog names on save; the workshop now preserves spaces
  and capitalization. Component/weapon pickers and cards display the stored
  names directly.
- Verification: `tsc`, full vitest suite (1211 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 141 in Supabase** (134/139 applied; 140
  may also be pending).

## Lobby: Ship Component Workshop naming + ship tools moved (2026-10-27)
**Files:** src/components/Lobby.tsx, src/components/ComponentEditor/ComponentEditor.tsx, app/component-editor/page.tsx, docs/dev/{16-ship-builder,README,changelog}.md

- Renamed **Component Workshop** → **Ship Component Workshop** in the Lobby,
  page heading, and docs; read-only button is **Ship Component Library**.
- Moved **Archfar's Shipyard** and **Ship Component Workshop** below
  **Structure Workshop** in the Lobby editor list.

## Lobby editor naming + Component Workshop order (2026-10-27)
**Files:** src/components/Lobby.tsx, src/components/EffectEditor/EffectEditor.tsx, src/components/WeaponEditor/WeaponEditor.tsx, src/components/StructureEditor/StructureEditor.tsx, src/components/MapEditor/MapEditor.tsx, src/components/ScenarioMap/AddEffectModal.tsx, docs/dev/changelog.md

- **Component Workshop** now appears directly under **Archfar's Shipyard** in the
  Lobby.
- Editor display names now use **Workshop**: Effect Workshop, Weapon Workshop,
  Structure Workshop (buttons and page headings; read-only buttons remain
  “Library”).
- Updated the related Map Editor/Add Effect help text.

## Component Workshop cascade delete + usage warning (migration 140) (2026-10-27)
**Files:** supabase/migrations/140_ship_component_cascade.sql, src/components/ComponentEditor/ComponentEditor.tsx, docs/dev/{02,16,changelog}.md, AGENTS.md

- Deleting an optional component/weapon that is selected on a ship template now
  cascades: the template selection is removed with the catalog row instead of
  failing on the FK.
- Migration 140 changes the `ship_template_components.component_id` and
  `ship_template_weapons.weapon_id` FKs to `ON DELETE CASCADE`.
- Added `ship_component_usage` / `ship_weapon_usage` RPCs (component-editor
  readable) so the workshop can show “Used by N ships” and the template names
  before deleting.
- Verification: `tsc`, full vitest suite, depcruise (pre-existing warnings), and
  `next build`. **Apply 140 in Supabase** (134–139 already applied per owner).

## Merge ship accessories into components (migration 139) (2026-10-27)
**Files:** supabase/migrations/139_ship_component_merge.sql, src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers,componentMappers}.ts, src/packages/ships/tests/*, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, src/components/ComponentEditor/*, docs/dev/{02,16,README,outstanding,changelog}.md, AGENTS.md

- Accessories were just optional components, so migration 139 adds
  `ship_components.built_in`, moves every `ship_accessories` row into
  `ship_components` with the same UUID, renames the join table to
  `ship_template_components` (`component_id`), and drops `ship_accessories`.
- Built-in components keep `built_in = true` and remain edit-only in the
  workshop; optional components are `built_in = false` and support
  New/Clone/Delete.
- Removed the Component Workshop **Accessories** tab; it is now
  Components / Weapons. The Ship Editor’s **+ Add component** lists optional
  components and stores selections in `ship_template_components`.
- Stats/layout use `optionalComponents`; fixed-component lookup prefers
  `built_in` rows. Access/RLS for the shared catalog is unchanged.
- Verification: `tsc`, full vitest suite (1212 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 135–139 in Supabase** (134 is applied).

## Component Workshop + ship catalog UUIDs (migrations 137–138) (2026-10-27)
**Files:** src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers,componentMappers}.ts, src/packages/ships/tests/{shipStats,shipMappers,componentMappers}.test.ts, src/components/ComponentEditor/*, app/component-editor/page.tsx, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/ShipLayout.tsx, src/components/Lobby.tsx, src/hooks/useProfile.ts, supabase/migrations/{137_ship_catalog_uuids,138_ship_component_workshop}.sql, docs/dev/{02,03,16,README,outstanding,changelog}.md, AGENTS.md

- **Ship catalogs now use UUID ids + unique `name`** (like `unit_*`):
  `ship_components`, `ship_weapons`, `ship_accessories`, `ship_armors`.
  Template/join FKs migrate to the UUIDs; `ship_templates` keeps its text id
  until the engine pass. Built-in components are looked up by name.
- **Component Workshop** (`/component-editor`) edits the three catalogs through
  one UI with **Components / Weapons / Accessories** filter tabs. Components
  are built-in edit-only rows; weapons and accessories support New/Clone/Delete.
  Access is admin/dm edit, everyone view (`component_editor` /
  `view_component_editor`), with shared catalog RLS for Shipyard + Workshop.
- **Schema changes:** `ship_components.effect`; `weapon_large` removed;
  `weapon_small` → `weapon_capacity` (linked to the Ship Editor’s Weapon
  capacity row as per-ton metadata). `ship_weapons` gains `mass` + `min_range`,
  renames `range_std` → `range`, `range_dis` → `max_range`,
  `fire_cycle_rd` → `fire_cycle_step`, and drops `mount`. `ship_accessories`
  keeps its existing fields (mounts only).
- **Weapon rules:** authored weapon `mass` controls tonnage (small/large mount
  rule removed); fire cycle is in steps (1 = every step, 2 = every other step);
  all weapons are hittable. The **Ram** weapon slot filters to
  `max_range = 1` weapons; generic slots accept any weapon.
- **Mass wording:** UI/docs/code now use **mass**; the unit remains **ton**.
- Verification: `tsc`, full vitest suite (1213 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 135–138 in Supabase** (134 is applied).

## Ship composition table column alignment (2026-10-27)
**Files:** src/components/ShipEditor/ShipEditor.tsx, docs/dev/{16-ship-builder,changelog}.md

- Split the composition table into aligned **Component / Input / Mass (t) /
  Crew req. / Notes / Cost** columns. All editable controls now live in the
  fixed-width Input column (quantity, weapon capacity, cargo, armor select,
  accessory stepper), so their alignment no longer depends on label width.
- Added the reserved **Cost** column: per-component cells show `—`; the Total
  row shows the aggregate build cost.
- Fixed table layout with a `<colgroup>` and `table-fixed` so the columns stay
  stable at different panel widths.
- Verification: `tsc`, full vitest suite, depcruise (pre-existing warnings),
  and `next build`.

## Ship Editor v2: composition table, slot layout, weapon capacity (migration 136) (2026-10-27)
**Files:** src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers}.ts, src/packages/ships/tests/{shipStats,shipMappers}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/{ShipComponentCard,ShipLayout}.tsx, supabase/migrations/136_ship_editor_v2.sql, docs/dev/{16-ship-builder,02-schema-and-migrations,README,outstanding,changelog}.md, AGENTS.md

- Rebuilt the editor around the 3-panel model: name/tonnage, authored
  atmospheric speed + damage threshold, summary, and a composition table
  (Hull read-only, Helm, Command bridge, Sail, Rudder, Weapon capacity, Armor,
  Reinforcement, Crew quarter, Cargo, accessory rows, Add component).
- Added the right-panel **ship image upload** using the shared
  `ImagePickerModal`, the public `ship_images` bucket and
  `ship_templates.image_url`.
- Replaced the old hit-grid/functional-area preview with a square
  **component-slot layout** (`ShipLayout`/`ShipComponentCard`): catalog image or
  placeholder, boxes = tons, AC, hollow crew circles, dashed empty slots.
  Weapons are placed in the layout/right-panel list; the roster now sits under
  the layout.
- **Weapon capacity** is authored tons, counts toward ship mass, and limits
  placed small (1t) / large (2t) weapons. The composition row shows
  `placed / capacity`; crew is blank there and comes from the chosen weapons.
- Catalog rows gained optional `image_url` + `ac`; armor uses its table AC and
  other components default to AC 10. Pressure-tested the five reference
  templates with the new capacity field.
- Sticky footer mirrors UnitEditor: Create/Save, Clone, Delete.
- Verification: `tsc`, full vitest suite (1205 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 135 + 136 in Supabase** (134 is applied).

## Ship template verification: quarters, tonnage rounding, MC clamp (migration 135) (2026-10-27)
**Files:** src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers}.ts, src/packages/ships/tests/{shipStats,shipMappers}.test.ts, src/components/ShipEditor/ShipEditor.tsx, supabase/migrations/135_ship_quarters_passengers.sql, docs/dev/{16-ship-builder,02-schema-and-migrations,README,outstanding,changelog}.md, AGENTS.md

- Verified the formulas against the five reference templates (Racer, Shuttle,
  Wasp, Damselfly, Star Moth) and locked them in `shipStats.test.ts`.
- **Crew quarters are now authored tons**, not auto `ceil(crew/5)`; capacity is
  `tons × 5` (Shuttle 4t→20, Star Moth 5t→25). Added `crew_quarters` and
  display-only `passengers` (default 0) to the template, mapper, editor, and
  migration 135.
- **Minimum crew now ceils each component group before summing**: Shuttle min 3,
  Damselfly min 13 (the old sum-then-ceil produced 2 and 12).
- **Tonnage now rounds each group to the nearest whole ton** before
  used/remaining/hit-box calculations (hull 2.8→3, rudder 4.5→5), so the
  template rows sum exactly (10/10, 20/20, 30/30, 60/60).
- **MC clamps at 0, not 1**: the Racer has base MC 0; effective bands are
  `0/0/1`. Ceramic/Stone still double HP on top of the base (Star Moth 220→440).
- Deleted the old v8.1 design files: `.scratch/shipyard-formula/` (data.mjs,
  FINDINGS.md, shipyard.csv, solve.mjs), `.scratch/ship-builder/spec.md`, and
  `.scratch/spelljammer-mod/spec.md`; cleaned forward-looking references.
- Verification: `tsc`, full vitest suite (1201 tests), depcruise (pre-existing
  warnings), and `next build`. **Apply 135 in Supabase** (134 is already applied).

## Spelljammer mass-first overhaul (migration 134) (2026-10-27)
**Files:** src/types/ship.ts, src/packages/ships/lib/{shipStats,shipMappers}.ts, src/packages/ships/tests/{shipStats,shipMappers}.test.ts, src/components/ShipEditor/ShipEditor.tsx, src/components/ShipRenderer/{ShipHitGrid,ShipPreview}.tsx, supabase/migrations/134_ship_mass_first.sql, docs/dev/{16-ship-builder,02-schema-and-migrations,README,outstanding,changelog}.md, AGENTS.md

- **Ship frames are gone.** The player designates a total mass; hull and armor
  are paid out of it, then the rest is furnished. New formulas:
  `hullMass = totalMass × (10% + totalMass/500)`,
  `armorMass = totalMass × armor.massPct`,
  `HP = (totalMass × 3 + 40) × armor.hpMult`,
  `accel = (sails + rudders) / totalMass × 15`, and
  `MC = x = rudders × 10 / totalMass; x < 1 → 1/x + 2, else 4 − x`, with
  effective MC `−1 / 0 / +1` at speeds `0–2 / 3–7 / 8–12`.
- **Armor** is now Wood 0% AC15 ×1 · Ceramic 5% AC13 ×2 · Plate 10% AC17 ×1 ·
  Metal 20% AC19 ×1 · Stone 30% AC17 ×2.
- **Components** follow the overhaul table (helm 1t/1, command bridge 3t/5,
  sail 1t/½, rudder 1.5t/½, reinforcement 1t, cargo 1t, crew quarters 1t/5);
  weapons are selected directly (large 2t, small 1t). Crew quarters auto-take
  `ceil(crew/5)` tons; minimum crew is derived from components + weapons +
  accessories.
- **Hit boxes remain 1 ton = 1 box but carry no HP**; each hit destroys one
  box. Hull + armor are safe. Reinforcement is modelled as +10 temp HP per unit;
  target assignment is deferred to a later editor pass.
- **ShipEditor** rebuilt around total mass + component counts (no frame picker,
  atmosphere speed, deck, mass cap, aux helm, weapon anchors, box pools, TE
  chart, officer actions). MC now shows the three speed bands. Cargo is limited
  by leftover mass.
- **Migration 134** drops `ship_frames`, reshapes `ship_armors`
  (`mass_pct`/`hp_mult`), reseeds `ship_components`, and adds
  `total_mass`/`helm`/`command_bridge`/`reinforcement` to `ship_templates`.
- Verification: `npx tsc --noEmit`, full vitest suite (1189 tests), depcruise
  (pre-existing warnings only), and `next build` all pass. **Apply 134 in
  Supabase.**

## Halloween Siege editor scroll + wave reordering (2026-10-26)
**Files:** src/components/ScenarioMap/HalloweenSiegeWindow.tsx, src/packages/world/lib/halloweenSiege.ts, src/packages/world/tests/halloweenSiege.test.ts, docs/dev/{20-halloween-siege,changelog}.md, docs/players/player-manual.md

- The wave list and monster picker now scroll independently in a bounded modal;
  the whole body no longer scrolls as one piece, so later waves stay drag/drop
  reachable while the picker remains visible.
- Moved **+ Add wave** below the last wave card (and below the empty-state
  placeholder when no waves exist); adding scrolls the new wave into view.
- Added **Up** / **Down** wave controls using `moveSiegeWave`; reordering keeps
  the wave payload, selection and start-turn alignment, with boundary moves
  disabled.
- Added pure wave-ordering tests and updated player/dev docs.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Documentation closeout: AI current scope + Halloween Siege (2026-10-26)
**Files:** AGENTS.md, docs/dev/{README,17-enemy-ai,20-halloween-siege,outstanding,changelog}.md, docs/players/player-manual.md

- Marked the Basic AI current scope complete and recorded the parked Gnoll AO
  approach oscillation as a known limitation.
- Documented whole-activation climb routes, session-only base/crossing locks,
  local-only preview markers (`T`/routes are not broadcast or persisted), rout
  ≤2 MP steps / one friendly / no AI drop, and the current follow-up list.
- Replaced the outdated player-manual AI section (Advanced AI/stance/role
  overlay removed) with the Basic AI workflow and local-overlay behavior.
- Added a player-facing Halloween Siege section; marked the minigame shipped for
  current scope and retained its non-atomic spawn limitation.
- Updated the docs index, outstanding backlog, AGENTS Work Summary/Pending, and
  chapter descriptions.
- Verification: documentation-only; no code or migration changes.

## Whole-turn climb routes + strict rout steps (2026-10-26)
**Files:** src/packages/ai/lib/{board,planner,types}.ts, src/packages/ai/tests/planner.test.ts, src/packages/movement/lib/{moveCost,mapStructures}.ts, src/packages/morale/lib/routedRetreat.ts, src/packages/morale/tests/routedRetreat.test.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{09-morale-routing-pursuit,17-enemy-ai,changelog}.md, docs/players/player-manual.md

- Climb objectives now execute the affordable **whole activation** along a
  locked route: multiple moves and/or move + climb, stopping only when blocked,
  hanging, or out of actions/MP.
- The session lock stores the chosen base or wall near/far crossing, not just
  the top; the route is reused until invalid, preventing base/crossing flip-flop.
  A completed wall crossing clears the crossing route so the next plot climbs
  from the far side instead of walking back.
- Rout retreats now require every entered hex/edge to cost **<= 2 MP** using the
  real movement cost. Stairs/ladders are allowed only while their actual cost is
  <= 2; wall climbs over 2 MP are invalid. At most one friendly push-through is
  allowed. AI routed units never voluntarily drop; manual drop prompts remain.
- `computeReachableMap` now treats `Infinity` step costs as impassable instead of
  clamping them to 1, so the rout max-step cap is enforceable.
- Added tests for whole-turn climb, max-step rout/terrain, stair vs wall, no AI
  drop, and the existing suite.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## AI wall lock persistence + redundant-wall pathing (2026-10-26)
**Files:** src/packages/ai/lib/{board,planner,types}.ts, src/components/ScenarioMap/AiPanel.tsx, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md

- AI ground pathfinding now bypasses the blocking component of an edge wall
  that shares a hex-structure edge. Structure complexes, hex hard blocks, edge
  hard blocks and mounted limits still apply; walk/climb costs and wall stats
  are unchanged.
- Vacant-top objectives are carried across plots for the session via
  `AiPlanContext.lockedObjectives` (AI panel state). A locked unit/top is
  reserved in takeover assignment instead of being re-scored to another top.
- A locked top with no current route is retained and the unit holds; it no
  longer deletes the lock and falls back to staging/pacing. The lock clears when
  the top is removed.
- Added regression tests for redundant-wall pathing and no-route lock hold.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## AI vacant-top wall crossing + edge-wall climb stats (2026-10-26)
**Files:** src/packages/movement/lib/mapStructures.ts, src/packages/movement/tests/mapStructures.test.ts, src/packages/ai/lib/{board,planner,types}.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/{AiPanel.tsx,aiTypes.ts,useCanvasDraw.ts}, docs/dev/{17-enemy-ai,18-map-structures,changelog}.md

- Added `structureClimbProfile`: the shared climb model used by movement and the
  AI. A closed edge wall on the climbed edge supplies height, per-10-ft up/down,
  outside direction and door state; otherwise the destination hex structure is
  used. Hanging climbs pay only the remaining steps at the wall rate.
- AI pathfinding ignores an edge wall that shares an edge with a hex structure
  (the structure tile owns that crossing) but still uses the wall's stats when
  climbing that edge.
- Structure-complex enclosure detection now treats hex structures as perimeter
  as well as edge walls, so mixed structure/wall compounds do not leak.
- Non-mounted melee units can lock a vacant structure top across a non-redundant
  wall: assign the top, cross first, keep the objective, then climb. Unreachable
  tops are excluded and the unit holds instead of pacing.
- AI overlay shows locked vacant tops with `T` and a dashed line to the unit.
- Added tests for wall-stat override, hanging remaining steps, directionality,
  mixed hex/wall enclosure, redundant-wall filtering, vacant-top assignment,
  wall crossing, and hold-instead-of-pacing.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## AI wall/top-base pacing fix (2026-10-26)
**Files:** src/packages/ai/lib/planner.ts, docs/dev/{17-enemy-ai,changelog}.md

- A unit already standing at a wall base now prefers the crossing on its current
  hex instead of scoring a different base slightly better and pacing back and
  forth. It also records the wall target when it starts a climb from the base.
- The same current-base preference now applies to structure-top access, so a
  melee unit at a tower base climbs instead of alternating between base hexes.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## AI units climb over edge walls; climb-over resume costs fixed (2026-10-26)
**Files:** src/packages/ai/lib/{types,board,planner}.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/{AiPanel,ScenarioMap}.tsx, src/components/ScenarioMap/useMoveActions.ts, docs/dev/{17-enemy-ai,18-map-structures,changelog}.md

- Basic AI ground melee units now detect a target made ground-unreachable by a
  closed edge-wall enclosure and deliberately **climb over**, never voluntarily
  drop. Open/broken gates and normal ground routes still win.
- Added `climbOver` to the AI step union, edge-wall/no-climb helpers, and a
  planner wall objective: move to the wall base, then climb next activation; a
  20-ft wall may hang and finish later. Mounted/charging units and hero hosts
  never climb; adjacent enemies across a wall do not suppress the objective.
- `performClimbOver` is exposed to the AI executor. Resuming a top-hanging
  climb now charges only the remaining up steps, and descent charges only the
  remaining drop (not the full wall again).
- Added edge-wall planner tests (climb, approach, affordability, mounted, hang,
  20-ft resume, open gate).
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Fall-damage messages report troops lost (2026-10-25)
**Files:** src/components/ScenarioMap/{useMoveActions.ts,routeUnit.ts,routeUnit.test.ts}, docs/dev/{13-map-entities-terrain,changelog}.md

- Fall-damage messages/descriptions now append the number of troops lost, e.g.
  `fell 20 ft — (2d6: 5,4) per troop × 65 = 585 HP (58 troops lost)`.
- Covers the climb-over drop, host-loss/rout falls (`fallSteps`), and airborne
  hero dismount falls.
- Added a deterministic `fallSteps` regression test for the troop-loss text.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Halloween Siege completion toast + premature-marker fix (2026-10-25)
**Files:** src/packages/world/lib/halloweenSiege.ts, src/packages/world/tests/halloweenSiege.test.ts, src/components/ScenarioMap/{ScenarioMap,HalloweenSiegeWindow}.tsx, src/hooks/useScenarioToast.ts, docs/dev/{20-halloween-siege,19-ui-panels-and-floating,changelog}.md

- A wave is now only considered complete on the break/complete Enemy turn, not
  on its last spawn turn. This fixes the race where the old effect stamped
  `announcedWave` before the final batch finished spawning, suppressing the real
  congratulations.
- Added `announcedWaveTurn`; a marker with no turn or a turn before the
  break/complete boundary is repaired by announcing once more and stamping the
  real Enemy turn.
- The congratulations is now a transient toast broadcast to every player
  (`useScenarioToast` + existing `Toast`), not a Messages-log entry.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Flying unit corpses render as stars (2026-10-25)
**Files:** src/packages/battle/lib/corpseTracker.ts, src/packages/battle/tests/battleStats.test.ts, src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{15-token-rendering,changelog}.md

- Fallen-troop groups now record `flyable` from the PLACE payload
  (`flySpeed > 0`), and the corpse-dot renderer draws a **star** for flyable
  units, a triangle for grounded mounted units, and a circle for foot.
- Flyable takes precedence over mounted, matching the live token's troop shapes
  (a flying mount's corpse is a star).
- Extracted the shared `traceStarPath` helper in `drawToken` so the token and
  corpse stars use the same geometry.
- Added tests for flyable corpse data and star/triangle/circle precedence.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Routed flyers flee with the fly pool (2026-10-25)
**Files:** src/packages/ai/lib/{planner,board}.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md

- `planRouted` now chooses `fly` for an airborne flyer (including flying mounts)
  and `ground` for grounded units/mounts, instead of always using ground
  maneuvers. Routed flyers flee at their current altitude.
- AI eligibility now counts leftover `flySpeedAvailable` as a move resource, so
  a routed flyer with fly points but no actions/ground MP is still controlled.
- Routed escape scores distance to the **nearest** non-routed hostile first, then
  total distance, and heavily penalizes ending on or crossing a hostile hex;
  overflight is a last resort.
- AI fly maneuvers/distance maps now ignore ground terrain costs and edge walls
  (matching manual flight); air occupancy and threat still apply.
- Added tests for 0-MP flyers, fly-vs-ground pools, flying mounts, ground mounts,
  fly-point eligibility, and fleeing over difficult terrain.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Fix hero/attached-hero movement with 0 MP but actions (2026-10-25)
**Files:** src/components/ScenarioMap/{useMoveActions.ts,useOverlay.ts,useOverlay.test.ts}, docs/dev/{07-movement-economy,changelog}.md, docs/players/player-manual.md

- The one-action drag reach for heroes now uses `computeHeroMovePool` instead
  of raw `floor(MP)`, so a hero (or an attached hero passenger) with 0 MP and
  remaining actions can convert actions to MP instead of being told the hex is
  "out of reach".
- The drag overlay and the executed move use the same pool. Action-funded hero
  hexes still label `{actions left}-{MP left}`; only materialized-MP hexes show a
  plain MP number.
- Regression tests cover a 0-MP hero, an attached hero passenger cap, no-action
  zero reach, and the action-funded label format.
- Verification: `npm run check` (tsc, tests, depcruise, build). No migration.

## Halloween Siege banner label swap (2026-10-25)
**Files:** src/components/ScenarioMap/TopBar.tsx, docs/dev/{20-halloween-siege,changelog}.md

- Break banner now reads `turn: break` while waiting; the armed state reads
  `turn: Will start`.

## Halloween Siege: DM-armed waves, completion message, right-aligned buttons (2026-10-25)
**Files:** src/packages/world/lib/halloweenSiege.ts, src/packages/world/tests/halloweenSiege.test.ts, src/components/ScenarioMap/{ScenarioMap,TopBar,HalloweenSiegeWindow}.tsx, docs/dev/{20-halloween-siege,README,changelog}.md

- Next waves no longer start automatically. After a wave, the top-bar banner is
  a DM-only toggle: `wave: N turn: Will start` (click to arm) / `wave: N turn:
  break` (click to cancel). The armed start is only committed on the next Enemy
  turn; once the wave starts it cannot be cancelled.
- Wave state now uses per-wave `waveStartTurns`, an armed `nextWaveStartTurn`,
  and an `announcedWave` dedupe marker. Legacy `nextSpawnAtTurn` configs parse
  into `waveStartTurns[0]`.
- At the start of the Enemy turn after a wave's spawn turns, if no living
  un-routed enemy remains, the GM broadcasts `Congratulations! You completed
  wave N.` once per wave.
- Moved **⚙ Settings** and **Replay scenario** from the left cluster to the
  right side of the top bar (with Back to Play / Stats / Exit to Lobby).
- Verification: `npm run check` (tsc, tests, depcruise, build). No SQL migration.

## Fearless-aware stat hints (2026-10-25)
**Files:** src/components/shared/StatValueHint.tsx, src/components/UnitEditor.tsx, src/components/ScenarioMap/UnitEditorModal.tsx, docs/players/player-manual.md, docs/dev/{14-editors,changelog}.md

- Fearless replaces the displayed Base morale with a highlighted `Fearless`
  (morale checks are bypassed).
- Aggressiveness is unchanged for normal fearless units (the AGR check still
  applies); heroes show `Fearless` for Aggressiveness because they skip AGR.
- The `x — Fearless` legend row appears for Morale always and for Aggressiveness
  only on heroes; it highlights only when the bypass applies.
- The in-scenario modal now makes Aggressiveness read-only for heroes and Base
  morale read-only while Fearless is enabled, matching the main editor.
- No migration. Verification: `npm run check` (tsc, tests, depcruise, build).

## Morale legend: Fearless row (2026-10-25)
**Files:** src/components/shared/StatValueHint.tsx, docs/players/player-manual.md, docs/dev/changelog.md

- The morale legend now lists `x — Fearless` under `10 — Fanatical` (bypasses
  morale checks). The player manual table matches.
- Verification: `npm run check` (tsc, 1157 tests, depcruise, build). No migration.

## Aggressiveness / morale value hints (2026-10-25)
**Files:** src/components/shared/StatValueHint.tsx, src/components/UnitEditor.tsx, src/components/ScenarioMap/UnitEditorModal.tsx, docs/players/player-manual.md, docs/dev/{14-editors,changelog}.md

- Both unit editors now show the current value descriptor for Aggressiveness
  and Base morale under the Morale & command row.
- Each stat has a `?` tooltip with the full 1–10 legend: Untrained / Peaceful,
  Undertrained / Timid, Aggressive / Ferocious, Seasoned / Relentless,
  Elite / Monstrous; Frightened, Scared, Confident, Resolute, Devoted,
  Fanatical.
- Tooltips use the shared `Floating` primitive, so they stay inside the viewport
  and are not clipped by the editor panels.
- Player manual now documents the same value bands.
- No migration. Verification: `npm run check` (tsc, tests, depcruise, build).


## Halloween Siege minigame (2026-10-25)
**Files:** supabase/migrations/133_halloween_siege.sql, src/packages/world/lib/halloweenSiege.ts, src/packages/world/tests/halloweenSiege.test.ts, src/packages/world/index.ts, src/hooks/useUnitTemplates.ts, src/hooks/useSupabaseSync.ts, src/components/ScenarioMap/{ScenarioMap,TopBar,HalloweenSiegeWindow,UnitSelector}.tsx, docs/dev/{20-halloween-siege,README,02-schema-and-migrations,changelog}.md

- DM-only **Scenario Settings → Minigames → Halloween Siege** config window:
  `turnsPerWave`, Add wave, per-wave monster count, editable percentages, and a
  drag/drop monster picker. A wave cannot be saved unless its percentages total
  exactly 100%.
- Weighted waves spawn on Enemy turns at the current grid rim, split round-robin
  across every team assigned to the **enemy** alliance. One **break turn**
  (no spawn) follows each wave; there is no trailing break after the last wave.
- New public top-bar badge: `wave: 2 turn: 1/3` during a wave and
  `wave: 2 turn: break` during a break (the upcoming wave is named). Visible to
  all players; hidden in free play and replay.
- End Turn is blocked with a DM error while the siege is active and no team is
  assigned to the Enemy alliance.
- Spawns use the normal client insert + one `PLACE` command per unit, so undo
  and replay continue to work. `scenarios.halloween_siege` stores the config and
  arming/marker data (migration 133; **apply in Supabase**).
- Shared `fetchUnitTemplates()` / `useUnitTemplates()`; the rapid multi-spawn
  serial counter in `useSupabaseSync` now increments synchronously so a wave gets
  unique A/B/C… names.
- Verification: `npm run check` passes (tsc, 1157 tests, depcruise, build).


## Advanced AI removed (2026-10-24)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/hooks/useScenarios.ts, src/types/gameProtocol.ts, src/packages/ai/lib/types.ts, docs/dev/{17-enemy-ai,outstanding,changelog}.md, AGENTS.md

- The Advanced AI project is cancelled. Removed its dead scenario state/type
  plumbing and the unused `advanced`/`stance` planner fields. The
  `ai_assist_advanced` DB column remains only for compatibility.
- Removed all associated roadmap/outstanding tasks and the Advanced section from
  the AI chapter.

## Off-grid tokens are out of play (option 2) (2026-10-24)
**Files:** src/packages/{world/lib/mapGeometry.ts,world/tests/mapGeometry.test.ts,movement/lib/withdraw.ts,movement/tests/withdraw.test.ts,morale/lib/routedRetreat.ts,morale/tests/routedRetreat.test.ts,ai/lib/planner.ts,ai/tests/planner.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,AiPanel.tsx,useOverlay.ts,useCombatActions.ts,useReactionActions.ts}, docs/dev/{07-movement-economy,17-enemy-ai,changelog}.md, AGENTS.md

- Added `isHexOnGrid` (axial `max(|q|,|r|,|s|) <= gridRadius`).
- Non-DM players cannot grab/control an off-grid token; DM/effective GM is
  exempt. A unit may still be moved **to** an off-grid hex.
- AI no longer controls off-grid units, but may plan a move that ends off-grid;
  the unit drops out of AI eligibility afterward.
- Off-grid tokens cannot be targeted or attack by anyone; manual and reaction
  attacks are blocked and the AI enemy pool excludes them.
- `withdrawDestinations` and `routRetreatPath` no longer clamp to the grid rim, so
  withdraw/rout may leave play. No action/MP zeroing; control is blocked instead.
- Verification: `npm run check` passes (tsc, 1146 tests, depcruise, build). No
  migration.

## AI flying: airborne priority + air-to-air attacks (2026-10-24)
**Files:** src/packages/ai/{lib/{marks,planner}.ts,tests/planner.test.ts}, docs/dev/{17-enemy-ai,changelog}.md, AGENTS.md

- Flying AI now prioritizes airborne hostiles. Marks prefer airborne targets
  when any exist, and the planner pursues them instead of falling through to a
  ground swoop.
- Air-to-air uses a ranged weapon when possible (fire if already in range,
  otherwise close to max range) and normal paid melee otherwise; there is no
  air charge/swoop by design. Melee approach moves end at the target elevation.
- If no air attack is reachable this activation, the flyer closes on the air
  target instead of switching to ground. Ground swoop behaviour is unchanged.
- Swoop remains a charge attack and deals doubled damage.
- Tests: air priority/mark, adjacent air melee, move+air melee, ranged air fire,
  and air pursuit without a ground swoop.
- Verification: `npm run check` passes (tsc, 1143 tests, depcruise, build). No
  migration.

## Charge AGR failure ends the charge and drops org (2026-10-24)
**Files:** src/components/ScenarioMap/{useCombatActions.ts,AiPanel.tsx}, docs/dev/{08-combat,changelog}.md

- A charge attack that fails its AGR check now finishes the charge immediately:
  clears `isCharging`, resets `chargeDistance`, and drops one organization level
  via `performChargeEnd(..., true)`.
- The AI executor skips its later `chargeEnd` step when the failed attack already
  ended the charge, avoiding a duplicate log.
- Verification: `npm run check` passes (tsc, 1139 tests, depcruise, build). No
  migration.

## Charge/swoop action conversion + free charge attack + routed message (2026-10-24)
**Files:** src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap.tsx,AiPanel.tsx,useCombatActions.ts}, src/packages/combat/lib/chargeStance.ts, src/packages/ai/{lib/planner.ts,tests/planner.test.ts}, docs/dev/{00-universal-rules,07-movement-economy,08-combat,17-enemy-ai,changelog}.md, AGENTS.md

- A charge/swoop declaration now always consumes **1 action and converts it into
  a full movement pool** (ground pool, or fly pool for a swoop) added to current
  MP. This bounds charges by the action count while the charge move spends the
  converted MP. The free attack needs no extra action.
- `ScenarioMap` passes the correct ground/fly pool and airborne state to the
  engine; the AI planner uses the same conversion in mounted `chargeDestination`
  / `applyCharge` and flying `trySwoop`.
- The AI executor no longer skips a charge attack when the move consumed the
  last action (`step.charge` is free).
- No-retaliation messages now prefer “target is routed” over the effective-rear
  “caught from behind” text.
- Verification: `npm run check` passes (tsc, 1139 tests, depcruise, build). No
  migration.

## AI mounted: charge-start points + multi-turn rear routes (2026-10-24)
**Files:** src/packages/ai/{lib/planner.ts,tests/planner.test.ts}, docs/dev/{17-enemy-ai,changelog}.md, AGENTS.md

- Removed the incorrect requirement that the **charge-start/staging hex** be in
  the target's rear arc. Only the **landing** must be rear-adjacent; the charge
  corridor may not turn during the move, but the unit may turn before declaring.
- Scanning is per activation across all rim targets. If no charge is legal now,
  the unit finds the **closest valid charge-start point** within `pool + 1`
  (path cost), routes toward it over multiple turns (never entering hostile ZoC),
  and ends facing the next charge lane.
- Fixes the "only I moves, everyone else holds" behaviour: a safe but unstaged
  unit now paths/circles; it holds only when already at a valid charge start.
- Added a source-side charge regression (start outside the target rear arc with
  a straight lane to a rear landing).
- Verification: `npm run check` passes (tsc, 1137 tests, depcruise, build). No
  migration.

## AI mounted: kill-zone safety radius + circling approach (2026-10-24)
**Files:** src/packages/ai/{lib/{board,planner}.ts,tests/planner.test.ts}, docs/dev/{17-enemy-ai,changelog}.md, AGENTS.md

- Staging safety is now a hard, per-hostile gate: **5 hexes** normally, relaxed
  to **3** when the hostile is inside any friendly unit's kill zone (ZoC). The
  charge target itself is excluded; its distance is governed by the staging ring.
- Added the missing **circling approach** phase: a mounted unit that is safe but
  not yet on a validated staging lane moves to a safe rear approach instead of
  holding. Hold only at an ideal staged/lane position. If no safe approach
  exists it picks the largest safety-margin hex.
- Added a shared `isInFriendlyKillZone` helper using the canonical
  `imposesKillZone` predicate.
- Tests: kill-zone relaxation, and a mounted unit inside a locked hostile's
  3-hex radius moves out instead of holding.
- Verification: `npm run check` passes (tsc, 1136 tests, depcruise, build). No
  migration.

## AI mounted: rim targets, radius-5+ staging, legal rear charges (2026-10-24)
**Files:** src/packages/ai/{lib/{board,marks,planner}.ts,tests/planner.test.ts}, docs/dev/{17-enemy-ai,changelog}.md, AGENTS.md

- Mounted charges now reject destinations where the target is not in the
  charger's **final front melee arc**; the previous planner could charge
  adjacent, fail `legalTargets`, and emit an orphan `chargeEnd`.
- Destinations are **rear-only**, at least `charge_full_distance` (2) hexes, and
  must be an outer-rim approach (empty, touching at most one other enemy).
- Mounted marks/targets are **outer-rim only**; interior targets are ignored.
- When no charge is available, the unit stages on the largest ring from which a
  full charge can land in one action (`pool + 1`), keeps >=5 from every hostile
  where possible, prefers tangent/outside paths, and appends end-of-move turns
  validated against the next activation's charge lane. If no staged lane is
  valid it takes the safest reachable hex; no normal melee fallback.
- Tests: blocked rear approaches do not charge; a staging move ends with a
  facing turn toward the next lane; existing charge tests still pass.
- Verification: `npm run check` passes (tsc, 1134 tests, depcruise, build). No
  migration.

## Charge/swoop: 1-action gate, later-action charges, 2-hex validation (2026-10-24)
**Files:** src/packages/combat/{lib/chargeStance.ts,tests/chargeStance.test.ts}, src/packages/ai/{lib/planner.ts,tests/planner.test.ts}, docs/dev/{00-universal-rules,07-movement-economy,08-combat,17-enemy-ai,changelog}.md, AGENTS.md

- `chargeStanceFor` now requires **at least 1 action** (not 2), so a charge/swoop
  may be declared on the first **or a later** action. The airborne
  `flySpeedAvailable > 2` gate is removed; the target-specific charge/swoop move
  already enforces the **2-hex full-charge distance** and affordability.
- **Mounted AI:** `planMounted` re-evaluates the gate after each facing-turn
  preview, computes the post-turn charge capacity, and only plans a turn-then-
  charge when it can pay for the move. It no longer plans an illegal charge that
  drives actions negative. After charging, remaining resources disengage/evade.
- **Flying AI:** one swoop per activation; tries grounded candidates, re-checks
  after facing turns, rejects over-budget plans, and simulates the actual
  `applyMoveCost` spend so the planned FP/actions match execution. A flyer with
  0 materialized FP can charge+swoop (the remaining action funds the fly pool).
- Tests: mounted turn+charge and unaffordable turn+charge; flying 0-FP swoop,
  turn+charge, unaffordable turn+swoop; charge stance 1-action cases.
- Verification: `npm run check` passes (tsc, 1132 tests, depcruise, build). No
  migration.

## AI: per-unit roster + stacked badge fix (2026-10-24)
**Files:** src/components/ScenarioMap/{AiPanel.tsx,ScenarioMap.tsx,useCanvasDraw.ts}, docs/dev/changelog.md

- AI checked/skipped badges now follow each token's **elevation/climb offset**
  and are **hidden when the active target filter hides the token** (air mode no
  longer shows the ground unit's badge at the shared hex centre).
- Added a per-unit **AI roster** in the panel (name, team, ground/air ft, hex)
  with independent checkboxes, so stacked ground/air units can be enabled or
  disabled separately. Canvas token clicks and roster rows share one
  `toggleAiExcluded(unitId)` callback.

## AI: vacant structure tops first; defender marks only after (2026-10-24)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Melee structure takeover now assigns units to **vacant top hexes first**
  (one unit per hex, quickest access). Those units get a climb objective and do
  not mark defenders.
- Defender marks are assigned only after all vacant tops are taken/unavailable;
  the normal dynamic defender cap then applies.
- If a vacant exit is occupied en route, the climber fights the occupant until
  it routs/defeats, then lands. A friendly occupant switches to the nearest free
  top.
- If no free top exists, defender-marked units climb-attack the defender on its
  own top.
- Verification: `npm run check` passes (tsc, 1129 tests, depcruise, build).

## AI: climbing requires a real action + MP budget (2026-10-24)
**Files:** src/packages/ai/lib/planner.ts, src/components/ScenarioMap/{AiPanel,useCombatActions}.tsx/.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Climb affordability now uses **strict move capacity** (MP + remaining actions ×
  pool, without the soft-enforcement spare pool) and requires at least one
  action. Units no longer climb with 0 actions or push actions to −1.
- The AI executor re-checks the live unit before `climb` and `climbAttack`, so
  stale plans are skipped with an “cannot afford the climb” message.
- Verification: `npm run check` passes (tsc, 1127 tests, depcruise, build).

## AI: no post-attack movement; hold adjacent unreachable enemies (2026-10-24)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- A melee unit that has attacked no longer repositions in the same activation.
  It may make a second attack with remaining actions, but it holds the hex it
  fought from (prevents e.g. a flanking unit attacking AGR-failing and then
  walking away).
- A unit adjacent to an enemy it cannot legally attack or climb holds and faces
  instead of moving away to a farther target.
- Verification: `npm run check` passes (tsc, 1126 tests, depcruise, build).

## AI: hard hanging lock + structure defenders hold the wall (2026-10-24)
**Files:** src/packages/ai/lib/{types,planner}.ts, src/components/ScenarioMap/{AiPanel,ScenarioMap,useMoveActions}.tsx/.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- A climbing/hanging unit is now under a **hard lock until it routs**: climb to
  the chosen top exit and land. Free top hex first; otherwise the weakest
  threat-rated obstacle at the exit. No other moves, formations, targets,
  escapes or attacks.
- Friendly-occupied exits switch to the nearest free top exit. Non-routed units
  cannot attack or retaliate until they reach the structure top.
- **Routed hanging units drop down** immediately (new `drop` executor step) and
  then flee; climb-down is the fallback when the landing hex is occupied.
- Units on a structure/wall top now **hold and fight**: shoot/attack from
  position, hold/face when no attack exists, and move only within the same
  structure. They never leave the wall or kite backward.
- Verification: `npm run check` passes (tsc, 1126 tests, depcruise, build).

## AI Preview: one-shot worker + planner optimization (2026-10-24)
**Files:** src/workers/{aiPlanner.worker.ts,aiPlanner.types.ts}, src/packages/infra/lib/settingsCache.ts, src/components/ScenarioMap/AiPanel.tsx, src/packages/ai/lib/{planner,board}.ts, src/packages/movement/lib/moveCost.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Preview now runs `planAiMoves` in a **one-shot Web Worker**, with the game-settings
  snapshot hydrated in the worker. The main thread stays responsive and no longer
  disconnects from Supabase while planning.
- The worker returns the **full plot** (no truncation). Preview shows “AI thinking”,
  can be cancelled, and the worker is terminated immediately on reset/unmount/new
  Preview. A 30s watchdog only reports a genuine hang.
- Planner optimizations (same rules): one maneuver list shared across engage /
  stage / progress; forward-only reachable maps after pre-rotation; cached
  structure complexes, top-access routes and base reverse maps; fewer per-unit
  plan iterations.
- Verification: `npm run check` passes (tsc, 1121 tests, depcruise, worker build).

## AI: melee climbs into free structure-top gaps (2026-10-24)
**Files:** src/packages/ai/lib/{types,planner}.ts, src/components/ScenarioMap/{AiPanel,ScenarioMap}.tsx, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Melee AI now treats an enemy on a structure top as a reachable target by
  finding **free top hexes** (gaps) in the target’s complex, moving to a base
  hex, climbing into the gap, then moving on top and attacking.
- Added the `climb` executor step (`handleClimbMove`) separate from
  `climbAttack`; free-gap climbs can span activations.
- Melee only: mounted never climbs; flying keeps its direct swoop/10-ft attack.
- If every top hex is occupied (no gap) and the target is interior, the unit
  stages at the base instead of making an illegal climb; perimeter targets keep
  `climbAttack`.
- Verification: `npm run check` passes (tsc, 1121 tests, depcruise, build).

## Movement: climbing is vertical-only (2026-10-24)
**Files:** src/packages/movement/lib/mapStructures.ts, src/packages/movement/tests/climbingUnit.test.ts, src/components/ScenarioMap/{useMoveActions,useOverlay,AiPanel}.tsx/.ts, src/packages/ai/lib/planner.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- A climbing/hanging unit (`climbTo`, or a non-flyer above its hex surface) may
  now only move up/down in place. Horizontal movement along a wall is invalid.
- Added shared `isClimbingUnit` / `isHorizontalClimbMove` guards used by manual
  movement, the drag overlay, `performMove`, the AI planner and the AI executor.
- Manual/drop message: “{unit} cannot climb horizontally along the wall — climb
  up or down first.”
- A unit standing on a finished structure top (`elevation === surface`) still
  moves normally along the top.
- Verification: `npm run check` passes (tsc, 1118 tests, depcruise, build).

## Basic AI: routed targets are fallback-only (2026-10-23)
**Files:** src/packages/ai/lib/{planner,marks,board}.ts, src/components/ScenarioMap/AiPanel.tsx, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- AI target selection now uses **non-routed enemies first**. Routed enemies are
  ignored for marks, approach, attacks, ranged shots, charges, swoops and escape
  while any valid non-routed enemy exists.
- Routed enemies become the active pool only when **every** remaining enemy is
  routed (finish-the-battle fallback).
- Target ordering is **closest, then lowest morale**, then id.
- Mid-execution: if a planned target routes, the executor selects the next legal
  non-routed target; if none is legal, the attack is skipped. Routed fallback
  applies only when no non-routed enemy exists.
- Verification: `npm run check` passes (tsc, 1114 tests, depcruise, build).

## Basic AI: adjacency wins, formation-up facing, climb commitment (2026-10-23)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- **Adjacency is all six hexes and facing-independent.** An adjacent enemy now
  overrides the locked/farther target: the unit turns to face it and attacks.
  This fixes D ignoring T in its flank and P shuffling around D’s rear.
- **Formation-up + leftover MP:** a not-fully-upgraded unit still upgrades first,
  then spends leftover MP turning to cover adjacent hostiles with its ZoC.
- **No action reservation:** a wall may consume both actions per 10 ft.
- **Climb commitment:** a unit with `climbTo` only climbs toward that target; the
  planner checks the real per-step cost, never plans move + climb in one
  activation, and does not descend/oscillate. 20-ft walls take two activations.
- Verification: `npm run check` passes (tsc, 1110 tests, depcruise, build).

## Basic AI: dynamic melee marks + path-distance target locking (2026-10-23)
**Files:** src/packages/ai/lib/{board,marks,planner}.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Melee mark cap is now **dynamic**: the number of free adjacent hexes around
  the target that some melee unit can reach (max 6). Up to six melee units can
  surround a battleline-end target; there is no overflow beyond the cap.
- Melee approach/stage/progress/escape are scored by **remaining path cost**
  (reverse Dijkstra from the target with the real movement rules), so units
  follow detours around a line instead of veering past the target.
- The melee target is **locked for the activation**; retargeting happens only
  when the locked target has no legal move. This removes mid-plan oscillation.
- The escape fallback is now target-directed; the generic open-space wander is
  gone (detours are allowed, hold only when no route exists).
- Verification: `npm run check` passes (tsc, 1106 tests, depcruise, build).

## Basic AI: fix blocked flank veto, full facing search, Scattered escape (2026-10-23)
**Files:** src/packages/ai/lib/{board,planner}.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- **Flank safety is adjacency-only.** `isFlankedAt` was treating every hostile on
  the map as a flank/rear threat, so the enemy line to the north vetoed all
  lateral moves toward the flank archers. Only an adjacent non-target hostile
  can now block a destination.
- **No artificial turn cap.** Formed units evaluate all six facings via the
  shortest rotation (≤3 steps); loose units move omnidirectionally with free
  turns.
- **Scattered escape fallback:** a fully upgraded unit with no useful action
  may drop to Scattered and loose-move toward a target (or the move that best
  opens space), so it no longer holds when a legal move exists. The normal
  upgrade rule re-forms it later.
- Not-fully-upgraded staging now also retargets across candidates.
- Verification: `npm run check` passes (tsc, 1103 tests, depcruise, build).

## Basic AI: engage ZoC, retarget blocked melee, pass-through stop-aware (2026-10-23)
**Files:** src/packages/ai/lib/{board,planner}.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md

- Fully upgraded melee may now step **into a hostile ZoC** to attack a formed
  line (the Shield Wall case). Not-fully-upgraded units still stage outside ZoC
  and upgrade first.
- Melee approach is now per-candidate: **engage (adjacent) → stage (2-3) →
  progress**, so a target blocked by friendlies retargets instead of holding.
  Same retargeting applies to mounted staging/charge candidates.
- Target path costs and candidate ordering now exclude **pass-through** hexes as
  stopping points; Open Order can still traverse Open Order friendlies, but a
  target whose only adjacent hexes are occupied by pass-through friendlies is
  correctly treated as not directly attackable.
- Verification: `npm run check` passes (tsc, 1100 tests, depcruise, build).

## Basic AI: structure-complex confinement + flying/mounted hardening (2026-10-23)
**Files:** src/packages/ai/lib/{board,planner,types}.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/{AiPanel,ScenarioMap}.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- **Structure-complex confinement (non-flyers):** melee/ranged/mounted units
  starting on a connected hex-structure footprint — or inside an area fully
  bounded by edge structures — may not cross the perimeter. Any edge structure
  is a boundary, including open/broken doors and gates. Flyers are exempt.
  Enforcement wraps the movement `blockedEdge` (reach maps, distance maps,
  charge corridors, maneuvers); confined melee/mounted units prefer targets
  inside/on the perimeter, while ranged may still shoot outside.
- **Flying hardening:** swoops now use the canonical `chargeStanceFor` gate
  (airborne, fly points > 2, 2+ actions, scenario **Charge and Swoop**), so a
  flyer without materialized FP flies instead of planning an illegal swoop.
  Charge attacks are simulated as free actions.
- **Mounted hardening:** charges use the same canonical gate (adds `canCharge`
  + charge-capable formation), keep the engaged/flank-rear/ZoC/corridor checks,
  and still `chargeEnd` + disengage + upgrade after the attack.
- `AiPlanContext` gained `chargeEnabled`, passed from the scenario setting.
- Verification: `npm run check` passes (tsc, 1096 tests, depcruise, build).

## Basic AI rewrite: simple archetype rules + independent marks (2026-10-23)
**Files:** src/packages/ai/{index.ts,lib/{types,board,marks,planner}.ts,tests/planner.test.ts}, src/packages/combat/{index.ts,lib/swoop.ts}, src/components/ScenarioMap/{AiPanel.tsx,aiTypes.ts,useCanvasDraw.ts,useCombatActions.ts,ScenarioMap.tsx}, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Replaced the battle-role/frontage/reserve planner with a small rule-based
  **Basic** brain. Deleted `battleLine.ts`, `reserve.ts` and `roleMarkers.ts`.
- **Independent target marks per archetype:** melee 2/target, ranged unlimited,
  flying 1, mounted 1 + a non-mounted friendly mark. Targets can carry marks
  from several archetypes at once; the preview draws per-type badges.
- **Melee** stages at 2–3 hexes and upgrades to max org before attacking, never
  advances into a flank/rear, and chooses facings by min flank/rear ZoC sources
  then max front sources. **Ranged** scatters inside 6 hexes, travels Open, and
  closes only to shoot (short bow at range 7 works in Close Order). **Flying**
  climbs by movement (10 ft/hex, descent free), swoops, then retreats to 20 ft
  and ≥2 hexes. **Mounted** stages on a 4-hex ring (2 in Close Order) and
  charges only on its first action into a flank/rear outside ZoC.
- Units use all actions/MP/FP: melee/ranged make two attacks when possible;
  mounted is the designed charge → free attack → disengage exception.
- Added executor steps `climbAttack`, `charge`, `swoop`, `chargeEnd`, `weapon`
  and a move `elevation`; extracted the pure swoop validation to
  `combat/lib/swoop.ts`.
- Hidden the paused Advanced AI / Stance UI; kept `ai_assist_advanced` for the
  future rebuild. No migration.
- Verification: `npm run check` passes (tsc, 1087 tests, depcruise, build).

## Center AI role letters on tokens (2026-10-21)
**Files:** src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{17-enemy-ai,changelog}.md, docs/players/player-manual.md, AGENTS.md, .scratch/ai-role-system/notes.md

- Moved the white AI role letter from the upper 2/3 of the token to the token center.
- Verification: `npm run check` passes (tsc, 1142 tests / 68 planner, depcruise,
  build).

## White AI role letters for contrast (2026-10-21)
**Files:** src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{17-enemy-ai,changelog}.md, docs/players/player-manual.md, AGENTS.md, .scratch/ai-role-system/notes.md

- Role overlay letters are now **white with a dark outline** at 0.6 opacity
  instead of per-role colours at 0.34. This reads across all six team colours (especially light/yellow and blue); the AI-panel legend
  keeps its role colours.
- Verification: `npm run check` passes (tsc, 1142 tests / 68 planner, depcruise,
  build).

## Per-player Advanced-AI role overlay (2026-10-21)
**Files:** src/components/ScenarioMap/{ScenarioMap,useCanvasDraw}.tsx/.ts, src/packages/ai/lib/roleMarkers.ts, src/packages/ai/tests/planner.test.ts, src/types/gameProtocol.ts, src/hooks/useScenarios.ts, supabase/migrations/132_drop_ai_role_markers.sql, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md, .scratch/ai-role-system/notes.md

- Replaced the scenario-level `ai_role_markers` GM flag with a **per-viewer,
  device-local** option: Scenario Settings -> This device -> **Show AI role
  overlay**. It is available only when **Advanced AI** is on and the viewer is
  the DM/effective GM or **Allow players to use AI assist** is on. Choice is
  stored per scenario/user and defaults off.
- Role markers are **Advanced AI only** and are now drawn as a **large faint
  role letter over the upper 2/3 of the token**, on top of the troop circles,
  with elevation-aware positioning. The AI checkmark/routes draw above them.
- Visibility is unchanged: DM/effective GM sees all; a player sees only their
  own team; DM in player mode is a player.
- Added `aiRoleOverlayAvailable` helper + tests for the Advanced/GM/allow-players
  gate.
- Migration 132 drops the now-unused `scenarios.ai_role_markers` column (safe
  whether or not 131 was applied).
- Verification: `npm run check` passes (tsc, 1142 tests / 68 planner, depcruise,
  build). **Apply migration 132 in Supabase.**

## Session wrap: AI role markers + next-session role design (2026-10-21)
**Files:** .scratch/ai-role-system/notes.md, docs/dev/{changelog,outstanding}.md, docs/dev/17-enemy-ai.md, AGENTS.md

- Recorded the current role taxonomy and fill-in forms in
  `.scratch/ai-role-system/notes.md`: M frontline anchor, A shock (behaviour
  deferred), C flanker, S skirmisher, R reserve, G garrison; hero no overlay,
  air deferred.
- Documented the overlay prerequisites/troubleshooting: migration 131 applied,
  AI assist enabled, at least one team in the AI control box, Turn 1+ active
  alliance, and DM/player visibility rules. AI team assignments are currently
  session-local, so the overlay disappears after reload even with the flag on.
- Next session: decide persistence for `ai_teams`/`ai_excluded`, add an
  empty-state hint, verify the marker overlay, then fill the role forms and
  implement Shock/A behaviour only after the design is settled.

## AI role-marker scenario flag (2026-10-21)
**Files:** supabase/migrations/131_ai_role_markers.sql, src/packages/ai/lib/roleMarkers.ts, src/packages/ai/index.ts, src/packages/ai/tests/planner.test.ts, src/packages/primitives/lib/damage.ts, src/types/gameProtocol.ts, src/hooks/useScenarios.ts, src/components/ScenarioMap/{ScenarioMap,AiPanel,aiTypes,useCanvasDraw}.tsx/.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- New scenario flag `ai_role_markers` overlays persistent role badges on
  AI-controlled tokens: **M** frontline melee, **A** high-damage
  frontline/shock (display-only), **C** flanker, **S** skirmisher/ranged,
  **R** reserve, **G** structure/garrison. Roles are recomputed from current
  positions and hostile numbers, independent of Preview/Execute.
- High damage is measured from the active melee weapon's average damage per
  attack action (`numberOfAttacks * (dice average + flat)`). Standard is
  `1d8+2` = 6.5; strictly above 6.5 is A. `A` replaces `M` only for frontage.
  `isTwoHanded` is intentionally not used.
- Visibility: DM/effective GM sees all roles; a player sees only roles for units
  in their own team; DM in player mode is treated as a player.
- Added `averageDamageDice` to the primitives damage parser and
  `buildAiRoleMarkers`/`visibleRoleMarkers`/`roleMarkerFor` helpers in the AI
  package. The AI stance is lifted to `ScenarioMap` so persistent roles use the
  selected Aggressive/Defensive posture.
- Verification: `npm run check` passes (tsc, 1141 tests / 67 planner, depcruise,
  build). **Apply migration 131 in Supabase.**

## AI aggressive flanker assignment, same-turn dash, role markers (2026-10-21)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/{AiPanel,aiTypes,useCanvasDraw}.ts(x), docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Aggressive stance now **forces the fastest surplus units into flank/rear
  roles** when removing them leaves a contiguous frontage line. In the playtest
  shape, wolf riders O/P flank while the slower G-L keep the front-to-front
  pairing. If a fast unit is interior, it is not pulled out if that would break
  contiguity; the scoring still strongly prefers fast end units as extras.
- Flankers stage at **>=3 hexes from every hostile and never closer than the
  friendly front line**; if they start ahead they move back. Once the frontage
  locks a target - including a lock created **during the same plan** - they dash
  to its flank/rear and may attack that turn. No front-arc attacks or front
  charges.
- Added **debug role badges** during AI Preview/Execute: `F` frontage, `K`
  flanker, `B` rear, `R` reserve, `A` ranged, `S` structure, with a legend in the
  AI panel. This makes future role-assignment playtests auditable at a glance.
- Added tests for forced fastest-end flankers, same-turn dash, and role markers.
- Verification: `npm run check` passes (tsc, 1137 tests / 63 planner, depcruise,
  build).

## AI pairs the whole line before committing reserves (2026-10-21)
**Files:** src/packages/ai/lib/{planner,reserve}.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Defensive frontage now **pairs every hostile forward-band unit first**: it uses
  the leading rank, promotes rear-rank melee units only when the leading rank is
  short, and shifts the frontage window laterally to the enemy front span. Only
  true surplus after full coverage becomes a reserve. This keeps F in the line
  and stops R taking a frontage slot while the line could simply shift left.
- Retired the equal-count unengaged-spare rotation and the `surplusDispatch`
  reserve pairing. Reserves no longer advance to pair normal front-line enemies;
  their mission is flank/rear threats and frontage holes. If the leading rank is
  short, reserves are promoted into the frontage directly.
- Roles are dynamic: a unit that is not paired and not engaged is a reserve; an
  engaged/melee-locked reserve is treated as front line until freed, then returns
  to reserve duty. No unit is permanently a reserve or permanently front line.
- Added tests for whole-line pairing with reserves held back, lateral line shift,
  and promotion of rear reserves only when the leading rank is short.
- Verification: `npm run check` passes (tsc, tests, depcruise, build).

## AI flanker main-body gate, reserve rotation, facing stability (2026-10-21)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Flankers no longer exploit a frontage lock created by the **same plan's**
  advance. They only retarget/close/attack when the target was locked by a
  frontage/structure unit at the **start** of the plan. Otherwise they remain on
  a **≥3-hex ring** and circle. This stops wolf riders getting ahead of the main
  body and being melee-locked before the frontage engages.
- Defensive reserve rotation: when the leading rank exactly matches the enemy
  front line **and the line is engaged**, every leading unit not in an enemy ZoC
  is kept back as a reserve. Frontage covers the enemy line from the left using
  the engaged count; the rightmost spare(s) become reserves and move to their
  central stations instead of waiting on the ends. With no engaged leading unit,
  the line advances normally and no rotation is applied.
- Defensive facing is now decided **once per activation**. This stops a unit
  oscillating right/left/right when two adjacent enemies threaten its flanks; it
  faces the most dangerous exposed side, then acts.
- Added tests for the end-unit reserve rotation, the main-body engagement gate,
  and non-oscillating facing.
- Verification: `npm run check` passes (tsc, 1136 tests / 62 planner, depcruise,
  build).

## AI anti-idle, flanker circling, defensive facing (2026-10-21)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Fixed the frontage/reserve **hold loophole**: the near-breakeven `-8` attack
  floor now applies whenever a frontage/structure/committed-reserve unit is
  adjacent, not only on its last action. If a melee unit's assigned lane is
  reached, blocked, or unreachable, the full-turn advance falls back to the
  nearest reachable enemy's lane instead of holding.
- Fixed the **flanker queue**: flankers retarget to the closest enemy engaged by
  another friendly (or the closest enemy when none is engaged), stage at least
  **three hexes** from every hostile, keep circling toward the flank/rear, and
  may attack any enemy from a flank/rear arc. A destination closer than 3 is
  only allowed when it enables a flank/rear attack, so a fast wolf rider cannot
  settle at 2 hexes and get engaged.
- Added **defensive attack-exposure facing**: a defensive melee unit turns to
  face the most dangerous adjacent flank/rear enemy before committing an attack
  that would expose it, even if that costs the attack.
- Refactored the repeated facing loops into one `turnTowardHex` helper.
- No role/reserve rule changes: no mandatory reserve, no pull-back for an
  engaged reserve, and the redo-message spam is out of scope.
- Verification: `npm run check` passes (tsc, 1133 tests / 59 planner, depcruise,
  build).

## AI reserve covers the whole battle line (2026-10-21)
**Files:** src/packages/ai/lib/{planner,battleLine,reserve}.ts, src/packages/ai/index.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Defensive frontage is now the **leading rank** (nearest to the hostile forward
  band, within one hex of the closest distance), so rear-rank units stay reserves
  even when the enemy front line is larger and a "supposed reserve" can no longer
  skip over into a frontage pairing.
- Defensive reserves hold a **central station ~2 hexes behind the line**,
  staggered for multiple reserves. A very long line splits into contiguous sector
  groups, one per reachable section. Advanced uncommitted reserves may wait in
  **Scattered** for free turns/loose reaction movement and upgrade only when they
  commit.
- Only the **hostile forward band** is considered. An unpaired front-line enemy
  pulls a reserve only when `enemyFront > ownFront + 1` (at least two surplus);
  exactly one unpaired enemy is ignored. Everything behind the hostile front line
  is ignored.
- **Flank/rear threats** are forward-band enemies behind the line's forward plane
  or outside its lateral span, detected within `max(3, line length)` of the line,
  not the reserve. A paired front-arc enemy already adjacent to the line is left
  to its frontage unit; an unpaired adjacent enemy still counts. Priority is rear
  > flank > surplus front > hole.
- With no threat the reserve patches interior gaps and routed/dead frontage slots,
  including an exposed end. A reserve moving to a threat/hole is exempt from the
  defensive slowest-member speed cap; an uncommitted reserve only returns to its
  station and never advances on the enemy line or attacks a front-arc enemy.
- New pure helpers: `src/packages/ai/lib/battleLine.ts` (line geometry, threat
  classification, gaps) and `src/packages/ai/lib/reserve.ts` (sector groups,
  stations, threat priority). The shared line geometry leaves room for a future
  flanker/charge helper.
- Added 7 planner tests (surplus dispatch, long-range flanker, routing hole,
  Scattered hold, sectors/station, threat/gap classification) and replaced the
  old 3-hex intercept test. Verification: `npm run check` passes (tsc, 1130
  tests / 56 planner, depcruise, build).

## Session backup: AI battle roles + playtest fixes (2026-10-19)
**Commits:** `34c96de`, `b831808`, `68e3a86`, `7a828b6`, `90fa3df`, `a6469cc`; this backup commit also includes the reserve-hold/last-action fix.
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/{ScenarioMap,AiPanel}.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- Shipped the AI battle-role system: front-line-only pairing, fast flank/rear
  surplus, ring-3 staging + enemy-line facing, structure hold, ranged
  stand-off/reaction lanes, defensive reserve hold/intercept, front/flank AGR
  valuation, and role-aware formation upgrades.
- Rout fixes: each pushed-through hop is re-evaluated; empty-before-pass priority
  is unchanged; routed movement maximises hostile-mass distance.
- Latest playtest fix: reserve holds second rank until an enemy flanker is within
  3 hexes, then intercepts from flank/rear; frontage/reserve on the last action
  takes a near-breakeven attack (`-8`) instead of idling.
- **Next session:** playtest latest AI roles/staging/reserve, then Round 2a
  archers + artillery, Round 3 mounted charges, Round 4 coordination, Round 5
  auto-turn. Separate known issue: turn counter appeared desynced/broken.
- Verification: `npm run check` passes (tsc, 1124 tests / 50 planner, depcruise,
  build).

## AI reserve holds longer and intercepts from the flank (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, docs/dev/{17-enemy-ai,changelog}.md, docs/players/player-manual.md, AGENTS.md

- Defensive reserve no longer commits on a 6-hex trigger. It keeps its
  second-rank position until an unengaged enemy flanker is within **3 hexes**,
  then faces it and intercepts from the enemy's flank/rear where possible
  (front only as a blocker). This avoids early frontage crowding and losing the
  reserve's initial counter-attack angle.
- On its **last action**, a frontage/reserve/structure unit takes a
  near-breakeven adjacent attack (Advanced score above `-8`) instead of idling;
  clearly losing trades are still refused.
- Docs updated; `npm run check` passes (1124 tests).

## AI front-line-only pairing (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md, AGENTS.md

- `assignBattleRoles` now filters pairing to the enemy **forward band**
  (`distance <= nearest + 1`). Second-rank reserves (e.g. Q/R behind A–F) do not
  consume frontage slots, so a real surplus (O/P wolf riders) is detected and
  assigned to flank/rear instead of being pulled into the frontage.
- Reserves remain visible/valid targets; only the pairing/surplus count changes.
- Regression: yellow A–F front + Q/R reserve vs red G–L + O/P; frontage is G–L,
  extras O/P, no frontage target on Q/R. 50 planner tests; full `npm run check`
  passes (1124 tests).

## AI flanker safety and reserve interception (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md, docs/players/player-manual.md, AGENTS.md

- Unlocked flankers now stage at **ring 3** (or behind the main body) rather than
  ring 2, so they are never closer to the enemy than the frontage until homing in.
  They still face the enemy line with spare MP and never enter early ZoC.
- Defensive reserve: if an unengaged enemy flanker comes within 6 hexes, the
  reserve faces it first, then commits to intercept toe-to-toe or to its
  flank/rear when reachable; it holds if that would open a frontage hole.
- Tests: 49 planner tests, including a reserve face-and-intercept case; full
  `npm run check` passes (1123 tests).

## AI rout re-evaluation and staged facing (2026-10-19)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md, docs/players/player-manual.md, AGENTS.md

- Rout execution now re-evaluates `routRetreatPath` after every pushed-through
  friendly and stops at the first empty safe hex, instead of executing a stale
  multi-hop tail. `routRetreatPath` priority order is unchanged
  (away → away flank → pass-through → hostile-side flank empty last).
- Routed AI movement now maximises distance from the hostile **mass** first;
  nearest-hostile distance is only a secondary tie-break.
- Unlocked flankers stage two rings outside the target, then use spare MP to
  face the enemy line so they are not caught side-on.
- Tests: staged riders end facing the nearest enemy; 48 planner tests; full
  `npm run check` passes (1122 tests).

## AI flanker staging outside enemy ZoC (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- Unlocked flank/rear units now use a **staging lane two rings outside** the
  final flank/rear arc instead of walking onto the target's adjacent hex.
- Adjacent enemy/ZoC destinations are discarded while the target is not
  melee-locked, so a flanker cannot be ZoC-locked before the frontage engages.
- Once the target is locked, the role switches to the final flank/rear lane and
  may attack. Spare MP swings wider around the end rather than drifting to the
  front.
- Regression: goblin frontage + wolf riders where the frontage is not yet locked;
  both riders stage at distance >1 from every enemy and no attack is planned.
- 48 planner tests; full `npm run check` passes (1122 tests).

## AI role speed preference: fast surplus flankers (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, AGENTS.md

- `assignBattleRoles` now weights surplus movement speed heavily (`effMax * 8`),
  so 4-MP wolf riders are reserved for flank/rear roles while 3-MP goblin
  warriors hold the frontage. The speed gap outweighs window-centre and random
  jitter.
- A surplus pair is kept on the same end when possible (+8), reducing isolation
  and letting the two flankers support each other.
- Regression: goblin 6 warriors (3 MP) + 2 wolf riders (4 MP) vs 6 enemies;
  frontage is the six warriors, extras are the two riders on the same end.
- 47 planner tests; full `npm run check` passes (1121 tests).

## AI battle roles: flanking, structure hold, ranged support (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- **Battle-role assignment**: candidate frontage windows can shift left/right;
  surplus units become flank/rear/reserve/structure/ranged roles. Fast units are
  preferred for flanking; near-equal plans use `Math.random` (consistency comes
  from the command log and undo/redo).
- **Aggressive**: rear first when reachable (no AGR, no retaliation, doubled
  rout threat), otherwise flank; no redundant front attack or front charge;
  flankers wait for a friendly melee lock.
- **Defensive**: surplus defaults to second rank/reserve, connected; connected
  flank only when safe.
- **Structure hold**: a unit on a standing hex structure or the inside hex of a
  standing edge structure never voluntarily leaves it in any stance; it can
  attack/rotate/change formation. Routed units flee; destroyed structures release
  the hold.
- **Ranged support**: ranged-only units are excluded from frontage/flank roles,
  keep stand-off, avoid contact, use both actions to shoot, and use Scattered as
  their escape/transit formation. Archer-reaction hold positions score clear
  LoS/range/arc lanes without reserving actions.
- **Formation**: Advanced frontage/reserve/structure upgrade to the highest
  available org level before contact even at the cost of an attack; flankers
  attack first, may chain two upgrades in one action, and use Scattered → Open →
  Close. Defensive prioritises formation over speed; Scattered turns are free and
  cost no attack surcharge.
- **Rear/AGR valuation**: active front/flank attacks are discounted by an
  approximate AGR pass chance; rear attacks are guaranteed and get a rout-threat
  bonus.
- **Tests**: 8-vs-6 aggressive flank/rear vs defensive reserve, structure hold,
  plus the existing 6-vs-6/strict-turn/defensive-line regressions. 46 planner
  tests; full `npm run check` passes (1120 tests).

## AI defensive advance completes in one plan (2026-10-19)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, AGENTS.md

- **Forced melee progress**: when scoring chooses a hold for a melee unit that
  still has actions/MP and is not at contact, the planner takes the best no-turn
  move closer to its assigned lane (or nearest enemy). This stops a Defensive
  line from spending one maneuver, emitting a hold, and requiring a second
  Preview/Execute for the same turn.
- **Post-move attack accounting**: `maneuverOptions` now applies
  `applyMoveCost` before checking `leadsToAttack`, so an MP-funded move that
  leaves one action can still attack. The old `actionsAvailable >= 2` gate was
  the main reason a unit with 1 action / 1 MP looked unable to act and held.
- **Stable defensive cluster cap**: `clusterSpeedCap` measures nearby members
  from the initial plan snapshot, not the mutating working state, so a fast unit
  (M) cannot escape the slowest-member cap and run ahead of the line.
- **Regression**: exact 6-vs-6 staggered board (K/M/I/H/J/L row −2; G/E/C/B/D/F
  row 3), Basic Aggressive and Defensive, asserts the full row-2 advance in one
  plan with no turns. 43 planner tests; full `npm run check` passes (1117 tests).

## AI strict no-turn policy (2026-10-18)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/AiPanel.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md

- **Strict turn rule**: `Maneuver` now records `leadsToAttack`; if any 0-turn
  option can attack/charge, all turned options are discarded. Otherwise only
  turns that immediately enable an attack/charge survive. Lane, cohesion and
  line-bearing scores only choose among no-turn options. After an attack, no
  further turn is planned for that unit (a failed AGR still spends the action).
- **Executor hardening**: an unaffordable turn now logs once and drops that
  unit's remaining steps instead of continuing a stale move/attack sequence.
- **Regressions**: the exact A–F/G–L board (Aggressive and Defensive), a
  mixed-facing board where a straight attack must beat the assigned diagonal
  lane, and a no-turn-after-attack case. 41 planner tests; full `npm run check`
  passes (1115 tests).

## Session wrap-up: AI assist Pass 1 + 2a + 2b (2026-10-18)
**Commits:** `009a6b1` (Pass 2a), `f4e3695` (Pass 2b); Pass 1 landed in earlier AI commits.
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/AiPanel.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md, supabase/migrations/130_ai_assist_flags.sql

- **State:** Pass 1 (multi-maneuver movement, safety/coherence), Pass 2a
  (line assignment, leftover MP, stance, cohesion), and Pass 2b
  (aggressive/defensive profiles) are shipped. Migration 130 is applied; no
  migration was added for 2a/2b. `npm run check` passes — tsc, **1111 tests**
  (37 planner), depcruise, production build.
- **Next session (in order):** playtest 2a/2b; **Round 2a archers + artillery**
  (LOS/indirect-shot polish, focus fire, war machines); **Round 3 mounted
  charges**; **Round 4 full coordination**; **Round 5 full auto-turn**. The AI
  still ignores ZoC scatter/pursue, flight, and some elevation nuances, and
  never controls heroes. See `docs/dev/outstanding.md` §AI assist and
  `docs/dev/17-enemy-ai.md`.
- **No data model change for stance:** Aggressive/Defensive is per-preview local
  state in the AI tab; the Basic/Advanced flags remain the scenario columns.

## AI pass 2b: aggressive/defensive profiles (2026-10-18, f4e3695)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md

- **Aggressive simple**: the line assignment + raw damage; equal-damage target
  choices break toward lower expected retaliation (self-protect tie-break).
- **Aggressive advance**: low-AC/isolated target priority and a non-lethal melee
  lock penalty (skip a melee the target is expected to survive and answer).
  Existing retaliation/overkill/formation evaluation retained.
- **Defensive simple**: exposure/line safety weighted 1.6×, stronger ZoC
  penalties for ranged; melee cohesion/line first, then damage.
- **Defensive advance ranged posture**: Close Order when far and not under fire
  (max attack capacity), Open/Scattered when taking ranged fire, Scattered when
  melee is imminent. Formation changes use the existing affordance/margin rules.
- **Defensive cluster movement**: the cluster is capped to its slowest member's
  effective speed; the slowest unit is planned first so faster units follow.
- Mounted charges remain Round 3; the multi-maneuver structure already permits
  the approach path. Tests: low-AC priority, defensive Close Order posture,
  cluster speed cap; full suite 1111.
## AI pass 2a: line assignment, leftover MP, stance toggle (2026-10-18, 009a6b1)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/AiPanel.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md

- **Leftover-MP fix**: units remain plottable with 0 actions but materialized MP;
  a final move can spend it. Attacks still require an action. Holding position
  is a scored option, so the AI no longer moves/turns just because MP remains.
- **Line-order target assignment**: visible enemies and units sort by q and pair
  left-to-right, with adjacent value swaps. Units plan in assigned-lane order;
  the destination score strongly prefers the assigned target's frontage lane
  (target q, front row). This fixes the all-right drift and the unengaged line
  ends (test-85 red line; yellow/black 6-vs-6 board).
- **Neutral tie-break**: score ties use a deterministic hex hash instead of BFS
  insertion order, removing the east/right bias.
- **Stance toggle**: AI tab Aggressive (default) / Defensive, per preview. A
  cohesion term (1–2-hex line proximity + 8-hex isolation) is loose in
  Aggressive and tighter in Defensive, scaled linearly by AGR.
- Tests: line assignment is order-independent; yellow G-L → A-F plan ends
  q1..6 at r0 (all 4 MP used); 0-action/2-MP unit moves; 34 planner tests,
  full suite 1108.
- Pass 2b followed in `f4e3695` (aggressive advanced targeting, defensive ranged
  formation posture, cluster speed cap); mounted charges remain Round 3.

## AI movement revision: multi-maneuver, no contact tax (2026-10-18)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/AiPanel.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md

- **Removed `NO_ATTACK_CONTACT_PENALTY`.** Melee contact is symmetric (attacker
  attacks, defender retaliates at the same magnitude); the Advanced
  retaliation/trade model handles the exchange. A charge-specific setup penalty
  can be added with charges in Round 3.
- **Restored multi-maneuver movement.** Each maneuver uses one action's pool;
  a unit may move/turn repeatedly across its actions (the mounted
  move-turn-move-turn-charge path is no longer artificially capped). Removed
  `movementCommitted` and the full-budget single-move path.
- **No-attack turn surcharge**: turns that do not set up an attack/charge pay
  `NO_ATTACK_TURN_COST` extra; attack/charge turns use the normal cost.
- **Per-unit step budget**: `max(5, ceil(computeMoveBudget(unit, effectiveMax)))`
  (6-MP mounted → 12; heavy infantry 2 MP → 4→5), replacing the flat 5.
- **Contact exposure strengthened** (melee exposure weight 3→5) so the test-85 M
  unit no longer ends beside F with F in its flank; safe front contact is still
  allowed and uses the movement.
- `AiPanel` is back to one-pool move validation.
- Tests: multiple-maneuver allowance, test-85 board with no flank/rear exposure
  and no contact tax; 32 planner tests, full suite 1106.

## AI pass 1: coherent whole-turn movement + line bearing (2026-10-18)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, src/components/ScenarioMap/AiPanel.tsx, docs/dev/{17-enemy-ai,changelog,outstanding}.md

- **One movement maneuver per unit turn**: if a one-pool move can still reach
  an attack, the AI moves and attacks; otherwise it spends the whole remaining
  action budget on one coherent advance (turn at the start, then one straight
  path). No more move → turn → move. `AiPanel` validates with the pooled budget /
  hop cap.
- **No contact without an attack**: a full-budget advance stops one hex short of
  an enemy rather than ending adjacent with no action left.
- **Conditional target exclusion**: the adjacent enemy is ignored for exposure
  only when the unit will actually have an action to attack after the move.
- **Line-bearing penalty**: the nearest non-target enemy is considered even
  beyond 2 hexes; turning the flank/rear toward the enemy line is penalized so
  units stop wrapping around the line while merely advancing.
- **Red-line regression**: the test 85 board (blue N(-3,-4)…O(4,-4) facing
  south vs red G(-5,2)…F(1,2) facing north) now has one move per unit, no
  post-move turns, and zero non-target flank/rear exposure.
- Stance/cohesion (aggressive/defensive, AGR) is the next layer; this pass is
  the safety/coherence fix. 31 planner tests, full suite 1105.

## AI safety: self-exposure, path bypass, formation-aware retaliation + Advanced formation changes (2026-10-18)
**Files:** src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog}.md

- **Self-preservation in both brains**: destination scoring now penalizes live
  enemies in the mover's rear (heaviest) / flank arcs (excluding the intended
  melee target), and penalizes a path that walks adjacent to a non-target enemy.
  Turns carry a real score cost, and a straight advance wins when it is close to
  the best turned option, so units stop turning/flanking needlessly and stop
  circling past the first rank.
- **Formation-aware retaliation**: `expectedRetaliation` now respects the
  defender's `retaliate_arcs` (`none` / `rows` / `full`), `retaliate_vs_ranged`,
  `noRetaliation`, and the attacker's `be_attacked_*` vulnerability. Flank
  retaliation uses the rows-based defensive count.
- **Melee fallback estimate**: at adjacency the AI estimates with a melee
  weapon/fists instead of the active ranged weapon's point-blank profile.
- **Advanced formation changes**: in/near a hostile ZoC, a melee unit compares
  its available formations by net damage (dealt − received) minus the
  formation-change cost; switches only on a margin, at most once per plot,
  keeping the attack action and the movement needed to close. Basic never
  changes formation except the existing ranged→Scattered stand-off.
- Tests cover own-exposure, path bypass, formation retaliation, the no-needless-
  turn case, the no-rear-exposure approach, and the Advanced formation trade-off
  (29 planner tests).

## Fix: AI tab visible to allowed players (2026-10-18)
**Files:** src/components/ScenarioMap/LeftPanel.tsx, docs/dev/changelog.md

- The AI panel was still marked `requiresGM: true`, and `LeftPanel` filters
  those tabs out for non-GMs — so players never saw the tab even when
  `ScenarioMap` passed the access-gated content. Set `requiresGM: false`; access
  remains solely `canUseAiAssist` (GM, or a team-assigned player whose alliance
  is the active turn). Spectators (no team) still get nothing.

## AI assist flags + real-map foundations + Advanced infantry brain (2026-10-18)
**Files:** supabase/migrations/130_ai_assist_flags.sql, src/types/gameProtocol.ts, src/hooks/useScenarios.ts, src/components/ScenarioMap/{ScenarioMap,AiPanel}.tsx, src/packages/ai/lib/planner.ts, src/packages/ai/tests/planner.test.ts, docs/dev/{17-enemy-ai,changelog,outstanding}.md, docs/players/player-manual.md

- **Per-scenario AI flags**: `ai_assist_advanced` (Basic/Advanced brain) and
  `ai_assist_players` (non-GM participants may use the AI tab). The tab gate is
  now `ai_assist_enabled && (effectiveIsGM || ai_assist_players) && !controlsLocked`;
  the GM still owns the settings.
- **Real-map foundations**: the planner now receives `structures`,
  `structureTemplates` and `groundZones`, builds per-unit cost/blocked-edge
  functions (walls, structures, mount, `ignore_climb`), uses per-surface
  occupancy (`unitStandingSurface`), structure-aware threat maps, door/loose
  pass-through and `enter_org_max` breaks. AI fog now uses
  `computeVisibleHexes` (darkvision-aware). The Execute driver validates moves
  with the same context.
- **Advanced infantry**: `expectedRetaliation` (defender melee weapon at
  adjacency / reaching ranged weapon), finishing bonus, per-plot target damage
  reservation (no overkill by a second unit), and kill-zone/crowding destination
  penalties. Basic keeps the shipped greedy expected-damage brain.
- **Heroes stay excluded** as AI drivers (hero token, attached hero, and the
  host carrying one); they remain valid targets unless back-attached/protected.
- Docs: `17` rewritten for v3 + the Round 2a artillery plan; player manual notes
  the Advanced flag and player access. No artillery code yet (2a).

## Pin the weapon-edit modal footer (2026-10-12)
**Files:** src/components/WeaponEditorModal.tsx, docs/dev/changelog.md

- The shared `WeaponEditorModal` (used by the Unit Editor and the on-map Unit
  Editor Modal) had its **Cancel / Update** buttons inside the weapon form's
  scroll area, so they sat at the bottom of a tall form. Moved them to a
  **full-width pinned footer** (`border-t`, below the scrolling body) like the other
  modals. Layout-only, no logic change.

## War-machine firing on all paths + hero guard; structure instance overrides; UI fixes (2026-10-12)
**Files:** src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap,UnitEditorModal,UnitTooltip}.tsx, src/components/StructureEditModal.tsx, src/types/structure.ts, src/packages/movement/lib/mapStructures.ts, src/packages/combat/lib/structureCombat.ts, docs/dev/{08-combat,14-editors,18-map-structures,changelog}.md

- **War-machine firing cost applies to ALL paths** (bombard AND the direct
  hero/lone-survivor attack): `performAttack`'s ATTACK step spends `isHero ? 5 : 2`
  actions and `+5` attacks when `weapon.warMachine`. A single **war-machine gate**
  now runs before the bombard/direct split (cap → actions, soft confirm); the normal
  1-action gate is skipped for war machines.
- **A hero cannot crew a war machine alone**: it always soft-confirms
  (`pendingAttack` `reason: 'hero-war-machine'`, **amber** when short on actions,
  else **red**) and a hero's firing is flagged **red** (illegal) if it proceeds.
- **Structure instance overrides**: a placed structure may now override **AC**,
  **Max HP** and the four **climb costs** (foot/mounted up/down) — `StructureInstance`
  fields wired through `structureClimbPerStep10` (reads `inst.mpX ?? template`),
  `structuresToWalls` (`ac`/`maxHp`) and `structureCombat` (`ac`/`maxHp`);
  `instanceDoorMax` makes a null template door default to the instance max HP. No DB
  migration (jsonb).
- **On-map `StructureEditModal`**: shows **AC**, editable **Max HP**, HP, Door HP,
  Elevation and the four climb inputs; **bug fixed** — the Door HP input's cap now
  binds to the **draft** HP, so raising HP raises the door cap live (was frozen at
  the modal-open HP until reopen).
- **On-map `UnitEditorModal`**: the Elevation field steps in **10 ft**.
- **`UnitTooltip` weapon line**: `Name [2H] (N attacks, +B, DICE, melee | range:{minRange}-{range}, max:{maxRange})`.
- `tsc` clean, tests pass, build clean.

## Climbing scatters a formed unit (2026-10-12)
**Files:** src/components/ScenarioMap/{climbScatter.ts,useMoveActions,useCombatActions}.ts, docs/dev/{07-movement-economy,changelog}.md, docs/players/player-manual.md

- A **formed** unit (`getOrganizationLevel(currentFormation) > 0`) that climbs breaks
  to **Scattered** the instant it climbs. New `climbScatterStep(unit)` returns a
  `FORMATION` sub-step (`currentFormation → Scattered`, `organizationLevel → 0`),
  **prepended to every climb command** so undo is atomic: `handleClimbMove` (up / down
  / hang, incl. in-place), `performClimbOver` (climb over a wall), and
  `performClimbAttack` (the climb-attack also resolves with the Scattered formation).
- Already-loose units (Scattered / Routed / Hero) are untouched, so climbing never
  un-routes a routed unit. The unit stays Scattered until reformed.
- No schema/command-log change (`currentFormation` / `organizationLevel` are already
  mapped). `tsc` clean, tests pass, build clean.

## War-machine firing: whole-turn cost, gate order, verbose miss (2026-10-12)
**Files:** src/components/ScenarioMap/{useCombatActions,useCastActions,ScenarioMap,SoftEnforcementModals}.tsx, docs/dev/{08-combat,changelog}.md

- **Order fix**: firing a war machine now gates **before** the to-hit roll /
  magic window — attack cap then actions, soft-confirm (a unit needs `> 1` action,
  a hero `> 4`), mirroring the normal attack path. A confirmed over-budget/over-cap
  firing resumes via `handleAttackRequest(..., { forceAction: true })` (new
  `forceAction` opt + a `bombard` flag on `pendingAttack`/`pendingAttackCap`), not
  `performAttack`.
- **Whole-turn firing cost** (hit or miss): a **unit** spends **2 actions** and a
  **hero spends 5**, and either way **all 5 attacks** (`attacksUsed += 5`, one
  firing per turn). Applied on a hit in the `CAST` step, or via a no-damage
  `ATTACK` step on a total miss (a miss is no longer free). `freeAction` waives it.
- **Verbose miss rolls**: a fully-missed bombardment's message now shows the d20
  faces + AC in verbose (`… all 3 shot(s) missed 3 attacks {D20+5 vs AC 15 (ignores
  armour & shield): 3,7,11} → 0 hit`) via `formatWarMachineToHit`; plain unchanged.
- `tsc` clean, tests pass, build clean.

## War-machine report + naming + Natural AC field (2026-10-12)
**Files:** src/packages/units/lib/{unitStats,verboseCombat}.ts (+ tests), src/packages/combat/lib/unitCombat.ts, src/packages/ai/lib/planner.ts, src/hooks/useMagicCast.ts, src/components/ScenarioMap/{useCombatActions,useCastActions,UnitEditorModal,UnitTooltip}.tsx, src/hooks/useSupabaseSync.ts, supabase/migrations/129_unit_field_base_ac.sql, docs/dev/{02,08,14,changelog}.md

- **Rename** `warMachineAc` → **`acVsWarMachine`** (it's the AC a war-machine
  attack *targets*, not the machine's AC) — pure rename.
- **Combat-style bombardment report**: the cast window now carries
  `{ toHit, attackBonus, ac }`; `formatWarMachineToHit` renders
  `4 attacks {D20+5 vs AC 15 (ignores armour & shield): 7,12,18,20} → 3 hit`, and
  the war-machine message is `… — <to-hit> · <M> blast markers, <T> troops caught,
  <D> damage (<K> troops)`. The `saved/failed` clause is suppressed when `No save`
  (per-weapon as before — no inherent no-save).
- **Tooltip**: `AC vs war machine: N. (ignores armour & shield)` on the unit tooltip.
- **On-map Unit Editor modal**: the mislabeled **"Base AC"** is now **"Baseline
  AC"** (`baselineAc`), and a new **"Natural AC"** field (`baseAc`, the unarmoured
  base) sits behind the **Shield** toggle. `baseAc → base_ac` added to
  `unit_field_to_column` (migration **129**).
- Formula unchanged: `acVsWarMachine = unit.baseAc + max(wallCover, coverAcBonus) +
  directAcBonus` (armour/shield/formation/aura ignored; cover/effects only when
  present). `tsc` clean, tests pass, build clean. **Apply migration 129.**

## War-machine to-hit AC: unarmoured base + cover (migration 128) (2026-10-12)
**Files:** src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, src/packages/units/lib/unitStats.ts, src/packages/combat/lib/unitCombat.ts, src/packages/ai/lib/planner.ts, src/components/ScenarioMap/useCombatActions.ts, supabase/migrations/128_unit_base_ac.sql, docs/dev/{02,08,changelog}.md

- A war machine (huge bolt/rock) ignores **armour, shield and the shield-wall
  formation**. New `unitStats.acVsWarMachine(unit, isRanged, wallCover)` = the
  **unarmoured** base AC (`unit.baseAc`) + `max(wallCover, coverAcBonus)` (edge-wall
  / hex-structure cover, never stacking) + `directAcBonus` (direct `ac` effects) —
  no shield penalty, no formation AC, no hero aura, no flat floor.
- `Unit.baseAc` is carried from the template at spawn (`units.base_ac`, migration
  **128**; backfilled from `unit_templates.base_ac`). `useSupabaseSync`
  read/write/spawn updated.
- Applied wherever a war machine rolls to-hit vs a **unit**: `resolveCombatSequence`
  (defender AC when `attackerWeapon.warMachine`, attacker AC on retaliation when
  `defenderWeapon.warMachine`), the bombardment hit-roll, the AI estimate and the
  verbose AC display. Structures keep their own `ac`.
- `tsc` clean, tests pass, build clean. **Apply migration 128.**

## Fix: war machine rolls per-unit attacks in resolveCombatSequence callers (2026-10-12)
**Files:** src/components/ScenarioMap/{useCombatActions,useReactionActions}.ts, src/packages/combat/tests/unitCombat.test.ts

- The weapon literals passed to `resolveCombatSequence` omitted the `warMachine`
  flag, so `computeAttackCount` read it as false and a war machine vs a hero rolled
  per-troop (e.g. 30 instead of 3). Thread `warMachine` through both callers; add a
  `resolveCombatSequence` test asserting the per-unit count.

## Structure AC + thinner line spell shape (2026-10-12)
**Files:** src/types/structure.ts, src/packages/movement/lib/{structureTemplates,walls,mapStructures}.ts, src/packages/combat/lib/{wallCombat,structureCombat}.ts, src/packages/units/lib/verboseCombat.ts, src/components/StructureEditor/StructureEditor.tsx, src/components/ScenarioMap/{ScenarioMap,MagicCastModal}.tsx, supabase/migrations/127_structure_ac.sql, docs/dev/{02,08,13,14,18,changelog}.md

- **Structures have an Armor Class** (`StructureTemplate.ac`, default 10;
  migration **127**). Every structure attack (edge wall / hex gate-tower, melee or
  ranged) now rolls a **to-hit per attack** — `d20 + attackBonus >= ac` (nat 1
  misses, nat 20 hits; `attackBonus` = weapon `attackBonus` + formation
  `attack_modifier`) — and a **miss deals nothing**; only hits roll damage into the
  existing DT/door/HP pools (`resolveWallAttack` / `resolveHexStructureAttack` now
  return `toHit[]`/`hits`). The runtime `Wall` carries `ac` (set in
  `structuresToWalls`). Verbose shows `formatStructureToHit` (`3 attacks (d20 +5 vs
  AC 12: 7,18,20 → 2 hit)`) before the damage clause.
- **Structure Editor Durability** area gains **AC** as the first field, before Max
  HP.
- **Line spell shape halved**: `MagicCastModal`'s line is now **2.5 ft** wide (was
  5 ft) — drawing and troop count both use the same constant.
- `tsc` clean, tests pass, build clean. **Apply migration 127.**

## War-machine bombardment + no-save area damage (L2) (2026-10-12)
**Files:** src/packages/combat/lib/{warMachine,spellDamage}.ts (+ tests), src/hooks/useMagicCast.ts, src/components/ScenarioMap/{MagicCastModal,useCastActions,useCombatActions,useReactionActions,ScenarioMap}.tsx, src/packages/{units/lib/weaponParser,infra/lib/weaponMappers}.ts, src/components/WeaponEditor/WeaponFields.tsx, docs/dev/{08,14,changelog}.md, docs/players/player-manual.md

- **Bombardment routing** (`useCombatActions.handleAttackRequest`): a war machine
  firing at a **troop unit (>1 troop)** in range now rolls its per-unit
  `numberOfAttacks` to-hit shots (`combat/warMachine.ts#rollWarMachineHits` — nat 1
  miss, nat 20 hit, else `d20 + attackBonus >= ranged AC`, honouring
  advantage/disadvantage/LoS/long-range) and opens the magic window with
  **`maxMarkers` = hits** (one AoE marker per hit). Against a **hero** or a
  **1-troop** unit it stays a normal single-target ranged attack (no window) —
  the war machine is no longer "always magic" (it melees like a bow, and the area
  branch excludes it).
- **Multi-marker magic window** (`useMagicCast` + `MagicCastModal`): the single
  `circle`/`affectedCount` became `markers: {circle, affectedCount}[]` + a
  `maxMarkers` cap; the caster places up to N markers (click adds, "Clear"
  removes), each live-counted. `handleResolveCast` resolves **every marker**
  (`resolveSpellDamage`) and sums the damage into one CAST command.
- **No-save area damage**: `resolveSpellDamage` gained a `noSave` input (every
  covered troop takes full capped damage, no roll). Authored as a new
  **`Saving throw = No save`** option (`savingThrow: 'none'`); the modal shows a
  "No save" button and hides the DC / Neg-half controls.
- Weapon Editor: the **War machine** toggle now defaults `magicDimension = 5` /
  `circle`. `tsc` clean, tests pass (1082), build clean. **Apply migration 126.**

## War-machine weapons: per-unit attacks, min range, min crew (L1) (2026-10-12)
**Files:** src/packages/units/lib/weaponParser.ts, src/packages/infra/lib/weaponMappers.ts, src/packages/combat/lib/{unitCombat,meleeFallback}.ts, src/packages/ai/lib/planner.ts, src/components/ScenarioMap/{useCombatActions,ScenarioMap}.tsx, src/components/WeaponEditor/WeaponFields.tsx, supabase/migrations/126_weapon_war_machine.sql, docs/dev/{02,08,14,changelog}.md

- **New weapon flag `warMachine`** (crew-served): the whole unit operates ONE
  machine, so `numberOfAttacks` attacks are made **per unit**, not per troop/row —
  `computeAttackCount(..., perUnit)` mirrors the hero branch. Passed at every
  combat call site (+ AI estimate). It is a ranged weapon, so it never melees: the
  crew falls back to a personal melee weapon / Fists (the existing bow behaviour —
  no new rule).
- **`minRange`** (hexes, default 0 = none): a target closer than this is out of
  range. Enforced in `canWeaponAttack` (UI picker, attack prompt, move-on-occupant)
  and `weaponIndicesReaching`; the attacker auto-draws a personal weapon when
  inside the floor (a war machine can't fire point-blank); the AI estimate and the
  weapon display honour the band.
- **`minCrew`** (default 0): crew needed to operate it — **stored/displayed only**,
  no rule consumes it yet (intended for the spelljammer layer).
- Weapon CSV grows to **19 fields** (17 `warMachine`, 18 `minRange`, 19 `minCrew`),
  backward compatible; `unit_weapons` gains `war_machine` / `min_range` /
  `min_crew` (migration 126). Editor: **War Machine** toggle + **Min range** +
  **Min crew** inputs.
- `tsc` clean, tests pass, build clean. **Apply migration 126.**

## Effect-modifier kinds: grouped, keyword-first dropdown + one label source (2026-10-12)
**Files:** src/packages/effects/lib/effectTemplates.ts, src/components/EffectEditor/EffectModifierFields.tsx, src/packages/effects/tests/effectTemplates.test.ts, docs/dev/{14-editors,changelog}.md

- The modifier kind `<select>` is now grouped into `<optgroup>`s — **Stats** ·
  **Damage & HP** · **Roll flags** · **Entry & gates** · **Traversal** — with the
  members indented, so the categories read at a glance. `terrain cost` now sits in
  **Traversal** (with `ignore climb` / `feather fall`); `block attacks` +
  `max org level` + `forced stop` form **Entry & gates**.
- `EFFECT_MODIFIER_LABELS` is rewritten **keyword-first** and is now the single
  source for both the dropdown and `modifierSummary` (so effect names in
  tooltips/logs match the picker). New `KIND_GROUPS` table holds the grouping/order.
  Summaries shift accordingly: `movement points +2` → `movement +2`,
  `max_org_level_allowed ≤1` → `max org level ≤1`,
  `block_attacks (ranged) /in` → `block attacks (ranged) /in` (range/ac/dot/terrain
  cost/save advantage/forced stop unchanged).
- Applies everywhere the shared row is used (Unit, Effect, Structure, drop +
  instance-edit modals). `tsc` clean, tests pass, build clean.

## Hero auras: flat attack / AC / damage / save from authored effect modifiers (2026-10-12)
**Files:** src/types/{effects,gameProtocol}.ts, src/packages/effects/lib/{effectTemplates,unitEffects}.ts, src/packages/units/lib/unitStats.ts, src/packages/combat/lib/unitCombat.ts, src/packages/primitives/lib/damage.ts, src/packages/ai/lib/planner.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions,useCastActions}.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/components/EffectEditor/EffectModifierFields.tsx, src/hooks/useSupabaseSync.ts, src/components/SettingsModal.tsx, supabase/migrations/125_drop_heroic_capacity_multiplier.sql, docs/dev/{02,08,09,10,14,17,changelog}.md, docs/players/player-manual.md

- **The hero aura no longer boosts attack CAPACITY.** The old
  `heroicCapacityBonus` (the `heroic_capacity_multiplier` setting added to the
  attack-capacity multiplier within 7 hexes) is gone; `computeAttackCount` now
  uses the formation's `attack_capacity_multiplier` alone.
- **A hero carries authored AURA effect modifiers.** Any `EffectModifier` gains
  `aura?: boolean` + `radius?: number`; three new kinds join the model —
  `attack` (to-hit), `damage` (flat per landed hit, **never doubled**), and
  `save_bonus` (all saving throws). Authored on `unit_templates.effects` (Unit
  editor → shared `EffectModifierFields`, which now shows an **aura** checkbox +
  **radius** box), expanded into permanent `UnitEffect`s at spawn.
- **`units/unitStats.heroAuraBonus(unit, units, alliances, isRanged)`** returns
  `{attack, ac, damage, save}`: for each same-alliance hero whose aura reaches the
  unit while it is **Leading (front-attached) or Inspired**, best value **per
  channel** (no stacking). Heroes are self-motivated and receive no aura; the
  toggle stays `hero_morale_boost_enabled`. Radius 0 = the hero's own hex, 1 =
  the 7 surrounding hexes (same elevation; own hex ±10 ft).
- **Consumers** — `resolveCombatSequence` takes per-side `attackerBonus` /
  `defenderBonus` (`{attack, damage, ac}`); the flat damage threads
  `executeAttacks` → `rollAppliedDamage(flatBonus)` so a crit never doubles it;
  `effectiveAc` gained an `auraAc` term; saves add the aura in `troopSaveTotal`
  (DoT/entry) and `useCastActions` (spells). Self (non-aura) `attack`/`damage`/
  `save_bonus` effects apply to the carrier via `effectAttackBonus` /
  `effectDamageBonus` / `effectSaveBonus`; `directAcBonus` now skips aura `ac`.
  The AI planner estimates the aura too.
- **Paladin perk**: a `save_bonus` aura is the "bonus to all saves" — same
  mechanism, no special code.
- **Removed** the `heroic_capacity_multiplier` admin setting; **apply migration
  125** to drop the row from Supabase. The morale Commanding-Presence /
  Heroic-Inspiration aura (`calcMoraleBoost`) is **unaffected**.
- `tsc` clean, 1072 tests pass, `lint:boundaries` 0 errors, `next build` clean.

## Group the Scenario & Admin settings; drop the dead undo setting (2026-10-11)
**Files:** src/components/SettingsModal.tsx, src/components/ScenarioMap/ScenarioMap.tsx, src/packages/infra/lib/settingsCache.ts, supabase/migrations/124_drop_undo_stack_size.sql, docs/dev/{02-schema-and-migrations,06-turn-system,changelog}.md

- **Scenario Settings modal** is now grouped: **This device** (client-only:
  Show MP on every move hex, Move preview) · **Combat & reactions** (Reactive
  archery, Charge and Swoop, Zone-of-control pursuit) · **Heroes** (renamed
  "Hero morale and combat boost") · **Visibility** (Fog of war with the **sight
  radius input moved next to the checkbox**) · **Assist & logs** (AI assist,
  Verbose combat). GM groups hidden for players.
- **Admin Game Settings modal** groups rows into **Turn start & actions**,
  **Combat**, **Movement & turning**, **Heroes**, **Threat & morale**,
  **Formations & size**, with an **Other** fallback for unknown keys. Each row
  shows a **friendly name** (+ raw key) and a **tooltip** with a description and
  example (e.g. `heroic_capacity_multiplier` is a flat **bonus** to the
  attack-capacity multiplier, not a multiplier); the **Turn start & actions**
  group lists all four turn-start values (unit 0 MP / 2 actions; hero full-MP /
  5 actions — the hero MP is the derived effective max).
- **Layout pass**: section headings are bolder (`text-xs font-semibold`); admin
  rows are one-liners (**label left, value box filling the right half**); the
  structured band settings (`threat_increment_*`, `row_capacity_by_size`) use an
  expandable **`▸ Edit JSON`** textarea that pretty-prints (2-space indent) for
  editing. Scenario rows are **indented** under their headings, and **Sight
  radius** sits in an indented sub-row **below Fog of war**.
- **Dropped the vestigial `undo_stack_size`** setting (and its
  `DEFAULT_UNDO_STACK_SIZE` code constant): undo/redo is server-side now, so it
  was dead and could never affect replay. **Apply migration 124.**
- `tsc` clean, tests pass, build clean.

## Move-preview mode: one action vs all actions, banded highlight (2026-10-11)
**Files:** src/components/ScenarioMap/{useOverlay.ts (+ test),useMoveActions.ts,ScenarioMap.tsx}, docs/dev/{07-movement-economy,changelog}.md, docs/players/player-manual.md

- **Consistent drag reach.** The preview previously pooled ALL actions' MP but
  capped distance at ONE pool, so hexes needing a 2nd action appeared while the
  2nd action's distance did not. New client setting **`movePreviewMode`**
  (Scenario Settings — *One action per drag* (default) / *All actions per drag*;
  per-browser `localStorage`) makes `budget = hopCap`:
  - **one**: units `computeMovePool`, heroes `computeHeroMovePool` (one move);
  - **all**: units `computeMoveBudget`, heroes `computeHeroMoveBudget`.
  `handleUnitMove` uses the same reach, so the drop matches the preview.
- **Highlight**: droppable (no-turn) hexes are white, turn-required hexes the
  grey hint (never droppable); BOTH **dim as more actions are spent** (brightness,
  colour-blind safe). **Over-budget hexes are not highlighted** (`allowBeyondBudget
  = false` on the preview), but the drop keeps `allowBeyondBudget = true`, so the
  soft over-budget confirm + red message still fire. Withdraw rear hexes are a
  **dimmer white** (the only 2-action action).
- `MoveActionsDeps.movePreviewMode` + `OverlayState.movePreviewMode`; `ScenarioMap`
  threads the client state. `tsc` clean, tests pass, build clean. No migration.
- **Label format**: hexes within the **one-action reach** print just the MP left;
  hexes beyond it print `{actions left}-{MP left}`; withdraw hexes print
  `{actions left}-{MP left}` too. The hero *one-action* reach is now
  **`floor(current MP)`** (no action conversion) — so a hero's action-funded hexes
  read `x-{MP}` (e.g. `4-0`), matching the label rule.

## Move-preview MP labels: client toggle, charge corridor, 0 on borders (2026-10-11)
**Files:** src/components/ScenarioMap/{useOverlay.ts (+ test),ScenarioMap.tsx,TopBar.tsx}, docs/dev/{07-movement-economy,changelog}.md, docs/players/player-manual.md

- **Client toggle** (*Show MP on every move hex*, in the Scenario Settings modal,
  per-browser `localStorage`): labels EVERY reachable preview hex with its leftover
  MP — white **and** grey (turn-required; the turn cost is in the entry cost) — plus
  the withdraw rear hexes (2 actions spent, MP kept). Off keeps the default
  border-only labels. The ⚙ Settings button is now available to players too, and the
  modal shows only player-modifiable rows to non-GMs.
- **`0` is now shown on movement-border hexes** (was filtered out), so a stop short
  of a wall / ZoC / occupied / elevation / edge reads as "not an empty pool".
- **Bug fix**: the **charge corridor** now emits the leftover-MP labels (border, or
  every hex with the toggle on); it previously showed none in the amber
  short-charge area. `computeOverlayMap` labels are now produced by one shared
  `labelsFor` helper (normal / charge / reaction branches).
- The toggle changes only *which* hexes are labelled, never the value (deterministic
  per unit → hex). No migration.

## Fix: ZoC "stop before" is gated by the Reactive archery setting (2026-10-11)
**Files:** src/packages/movement/lib/moveCost.ts (+ test), src/packages/ai/lib/planner.ts, src/components/ScenarioMap/{useOverlay.ts,useMoveActions.ts,useCombatActions.ts,useReactionActions.ts,AiPanel.tsx,ScenarioMap.tsx}, docs/dev/{07-movement-economy,changelog}.md, docs/players/player-manual.md

- c1eec31 scoped the "threat/ZoC hex is a destination only as the move's first
  step" rule to reaction mode. It now follows the scenario **Reactive archery**
  setting (`archer_reaction_enabled`): when ON, the rule applies to **every**
  movement destination — normal move + preview, charges (`computeChargeReachable`),
  the reaction reposition, and the **AI** planner. When OFF, nothing changes (a
  unit may stop on a threat hex from any distance).
- `useMoveActions` / `useCombatActions` gained `archerReactionEnabled`; `useOverlay`
  gained `reactiveArchery`; `AiPlanContext` gained `reactiveArchery`; `AiPanel`
  forwards the setting. A move rejected for a deep ZoC now reports "move adjacent
  to the kill zone first" instead of "out of reach".
- `tsc` clean, tests pass, build clean. No migration.

## Drop the obsolete ship seed (migration 067) (2026-10-11)
**Files:** supabase/migrations/067_ship_seed.sql (deleted), src/components/ShipEditor/ShipEditor.tsx, src/types/ship.ts, src/packages/ships/tests/shipStats.test.ts, AGENTS.md, docs/dev/{02-schema-and-migrations,16-ship-builder,outstanding,changelog}.md

- **Removed `067_ship_seed.sql`** (the v8.1 ship catalog seed). Ships are to be
  redesigned, so the seed data is obsolete; fresh DBs no longer seed the
  `ship_*` catalog. Already-migrated DBs keep the rows (no teardown migration —
  the redesign will replace them). Migration numbering keeps the 067 gap.
- Docs/comments updated: migration table (066 only, 067 marked removed),
  `16-ship-builder`, `outstanding` working-tree list, `AGENTS.md`; the
  `src/types/ship.ts` and `shipStats.test.ts` comments no longer cite 067
  (fixtures are inline — tests unchanged).
- `ShipEditor` empty-state no longer tells the user to apply the (now removed)
  seed.
- `tsc` clean, tests pass, build clean. No new migration.

## Reaction stop-before-ZoC, preview MP labels, action:MP badge, target rings (2026-10-11)
**Files:** src/packages/movement/lib/moveCost.ts (+ test), src/components/ScenarioMap/{useOverlay.ts (+ test),useReactionActions.ts,useCanvasDraw.ts,ScenarioMap.tsx}, src/components/TokenRenderer/drawToken.ts, docs/players/player-manual.md, docs/dev/{07-movement-economy,15-token-rendering,changelog}.md

- **Reaction reposition stops before a ZoC.** `computeReachableMap` gained
  `stopBeforeThreat`: when set, a threat hex is a destination only as the move's
  first step (the archer already adjacent) — otherwise it stops on the last
  non-threat hex and enters on a later move. Wired **only** while reaction mode is
  active (`getReactionReachable` + the overlay reaction branch, now passing the
  archer's real `computeThreatHexes`). Normal moves/charges unchanged.
- **Movement-preview leftover-MP labels.** `computeOverlayMap` now returns
  `{ fills, labels }`: every reachable, droppable hex on the boundary of the
  reachable region (a neighbour that is not reachable/origin/pass-through) prints
  the MP left after its entry cost. Shows where the move stops short *without*
  running out of MP (wall / ZoC / occupied / elevation change / map edge / an
  unaffordable next step). Drawn white with a dark outline next to the terrain
  MP-cost numbers.
- **Token badge is now `actions:MP`** (`drawActionMoveBadge`): action figure keeps
  white ≥2 / gold 1 / red 0; the movement figure is white ≥50% / gold <50% / red 0;
  the pool is ground MP, or **FP** while a flyer is airborne.
- **Reaction target marker is now concentric amber target rings** (was a bold X),
  which read as a target rather than "invalid".
- `tsc` clean, tests pass, build clean. No migration.

## Float guard exempts wall-gripping climbers (2026-10-11)
**Files:** src/packages/movement/{lib/mapStructures.ts,tests/mapStructures.test.ts}, docs/players/player-manual.md, docs/dev/{18-map-structures,changelog}.md

- The End-Turn **floating guard** no longer counts a **climbing** token. `floatingUnits`
  already skipped hung climbers (`climbTo`); it now also exempts an elevated unit braced
  against a structure at/above its height — an **adjacent hex structure** or an **edge
  structure on its own edge**. This fixes the "climb & attack" result (a unit left at the
  wall top in its own hex with `climbTo` cleared reading as floating and blocking End Turn),
  and any other wall-grip state.
- Still flags a unit whose support actually vanished (nothing at its height nearby). No
  migration. `tsc` clean, tests pass, build clean.

## Protected heroes fight into the host's rear cone + attach-modal overview (2026-10-11)
**Files:** src/packages/combat/lib/{protectedHero.ts,archerReaction.ts,index.ts}, src/packages/combat/tests/{protectedHero.test.ts,archerReaction.test.ts}, src/components/ScenarioMap/{useCombatActions.ts,useReactionActions.ts,ScenarioMap.tsx,useCanvasDraw.ts}, docs/players/player-manual.md, docs/dev/{08-combat,changelog}.md

- A **back-attached (Protected) hero can now attack** (and **archer-react**) at
  any target in its **host's rear cone**, instead of being fully blocked. New
  pure helper `combat/protectedHero` (`protectedHeroHost` + `inHostRearCone`:
  host's two rear-adjacent hexes in melee, 120° rear bearing sector at range).
- The active-attack gate (`useCombatActions.handleAttackRequest`) replaces the
  blanket "protected — no line of sight" block with a rear-cone allowance, using
  the **host's** origin/facing (not the hero's stale own facing). Heal/magic stay
  LoS-free; front-hero auto-join and threat are unchanged (a protected hero never
  joins, exerts no threat).
- Reactions: `findEligibleReactionArchers` no longer blanket-excludes protected
  heroes (rear-cone gated), `useReactionActions` prune + fire guards are
  rear-aware, and the bow marker now shows on a back hero's sub-token; clicking
  the host arms its reaction.
- **Attach modal** now spells out what each position can/cannot do (Leader,
  Protected, Ride).
- `tsc` clean, tests pass, build clean. No migration.

## Protected (back-attached) heroes take partial damage (2026-10-11)
**Files:** src/packages/combat/lib/unitCombat.ts, src/packages/combat/tests/unitCombat.test.ts, src/components/ScenarioMap/useCombatActions.ts, supabase/migrations/123_protected_hero_splits.sql, docs/players/player-manual.md, docs/dev/{08-combat,02-schema-and-migrations,changelog}.md

- A **back-attached (Protected) hero** is no longer 100% immune. New pure rule
  `combat/unitCombat.attachedDefenderHeroShare(position, isRanged, isRear)`:
  frontal/flank melee can't reach it (0), incoming **ranged** fire directs
  `protected_hero_range_split` (**0.1**) at it, and any strike (melee or ranged)
  from the host's **effective rear arc** uses the existing `hero_attack_split`
  (**0.3** — the same share a front/Leader hero takes; rear takes precedence over
  ranged). Front heroes unchanged (0.3 from any vector).
- `useCombatActions` builds the defender hero pool via the helper; `unitCombat`
  now also passes the computed `share` into the attacking front-hero's own volley
  split (previously always fell back to 0.3).
- Migration **123** seeds the new `protected_hero_range_split` setting. `tsc`
  clean, tests pass, build clean. **Apply 123 in Supabase.**

## Attack pickers default to the active weapon; stale free move resets on reopen (2026-10-11)
**Files:** src/packages/combat/{index.ts,lib/weaponChoice.ts,tests/weaponChoice.test.ts}, src/components/ScenarioMap/{useCombatActions.ts,useReactionActions.ts,useMoveActions.ts,ScenarioMap.tsx}, docs/players/player-manual.md, docs/dev/{06-turn-system,changelog}.md

- **Attack pickers now default to the active weapon.** New pure helper
  `combat/weaponChoice.defaultAttackWeaponIndex(activeIndex, usableIndices)` —
  the active weapon when it can reach the target, else the first reachable weapon.
  Wired into all three `WeaponSelect` modals: the combined weapon + mount/rider
  picker (`offerAttackChoice`), the archer-reaction picker (`pendingReactionChoice`),
  and the flyer-drop elevation modal (`beginFlyerDrop`). Previously the first two
  defaulted to the first *usable* weapon, ignoring the unit's selected weapon.
- **Free move no longer sticks across a reopen.** On scenario load (turn-state
  effect), a `free_move = true` left behind on a real turn (`turn_number > 0`) is
  reset OFF and **persisted** (`updateScenarioField`), so it can't linger and a
  later realtime full-row `scenarios` UPDATE can't resurrect it. Turn 0 keeps the
  stored value (permanent free-play default). Skipped in replay. `tsc` clean,
  tests pass, build clean. No migration.

## Free move waives the +1 formation org-level cap (2026-10-11)
**Files:** src/packages/movement/lib/{formationRules.ts,tests/formationRules.test.ts}, src/components/ScenarioMap/{ContextMenu.tsx,ScenarioMap.tsx,useReactionActions.ts}, docs/players/player-manual.md, docs/dev/{07-movement-economy,changelog}.md

- Under **free move** a unit may now adopt **any known formation** — the relative
  "rise at most **one** organization level per change" rule is waived (drops were
  always allowed). The absolute `max_org_level_allowed` hex/zone cap is **not**
  waived (still enforced by `standingMaxOrg` at change time).
- The rule now lives once in `movement/formationRules.canAdoptFormation(current,
  target, unrestricted)`, replacing three duplicated copies (context menu, the
  archer-reaction formation picker, and `useReactionActions.performReactionFormation`).
  `freeMove` is threaded into `useReactionActions` so reaction formation changes
  follow the same rule. `tsc` clean, tests pass. No migration.

## Air mode cancels a rider's offset; filter modifiers keep the tooltip (2026-10-11)
**Files:** src/components/ScenarioMap/{useCanvasDraw.ts,ScenarioMap.tsx}, docs/dev/{15-token-rendering,18-map-structures,19-ui-panels-and-floating,changelog}.md

- **Air mode (`3`) cancels the rider's offset too.** An attached hero / rider was
  drawn with its own `elevationOffset` (the host's NE offset) instead of the loop's
  air-cancelled `elev`, so the rider stayed offset while its host moved to the hex
  centre. It now reuses the host's (possibly cancelled) offset, matching the hit box.
- **The five filter modifiers no longer dismiss the tooltip.** The global `keydown`
  dismiss now skips Shift / Space / 1 / 2 / 3 (via the `filterKeyId` check), so a
  per-mode tooltip stays (and the digit-key auto-repeat no longer spams the clear).
  Every other key press and pointer-down still dismisses.
- Docs updated (`15`, `18`, `19`). No migration. `tsc` clean, tests pass, build clean.

## Modifier targeting filters: structure / ground / air (2026-10-11)
**Files:** src/hooks/{useHexGrid.ts,useHexGrid.test.ts}, src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts}, docs/players/player-manual.md, docs/dev/{15-token-rendering,changelog}.md

- The old Shift inspect-mode + Space air-only toggles are replaced by one
  **target filter** read live from the held modifiers (**first pressed wins**):
  **Shift / 1 → structure** (all unit/hero tokens hide; only walls/hex structures
  targetable), **Space / 2 → ground** (aerial tokens hide; only `elevation = 0`
  units), **3 → air** (ground tokens hide **and** the aerial offset is cancelled so
  those tokens draw at the hex centre; only `elevation > 0` units).
  `useHexGrid.unitMatchesFilter` is the shared pure predicate.
- Applies to **all** hit-testing (hover / select / right-click / double-click /
  drag); empty-hex moves still work; **Ctrl/⌘+click ping** and **WASD pan**
  unchanged; the digit keys are ignored while typing in an input. The **dragged
  unit stays visible** in every mode and **corpse piles are no longer hidden**.
- Structure attacks now gate on the **structure mode** rather than a live
  `e.shiftKey` read; ground/air split by **raw elevation** (a structure-top garrison
  / climber counts as air).
- Docs updated. No migration. `tsc` clean, tests pass, build clean.

## Drag ghost follows the mouse-over hitbox; unified drop indicator (2026-10-11)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts,useOverlay.ts}, docs/dev/{15-token-rendering,changelog}.md

- **DragGhost follows the hitbox.** The placed-unit dashed oval now sits on whatever
  the mouse-over hit-test resolves — the hovered hex, or an **elevated token's**
  drawn offset (a ground unit / structure / empty hex all resolve to the hex centre;
  `getUnitAtScreen` only returns an offset unit when the cursor is inside its offset
  token box) — instead of always the raw cursor hex. `DragGhost` takes a world
  position; `ScenarioMap.dragGhostPos` computes it.
- **One drop indicator.** For a **wall-edge** or **hex-structure** drop the ghost is
  suppressed and the existing highlight is the single indicator — the structure hex
  outline and the edge bright cap, both recoloured to the DragGhost yellow
  (`#facc15`). The two-hex `hoveredEdge` overlay tint is removed (the edge cap
  already marks the target), along with the now-unused `OverlayState.hoveredEdge`.
- **Reverts** the previous token-fill highlight (`e000a47`), which was not the
  intended target.
- Docs updated. No migration. `tsc` clean, tests pass, build clean.

## Rout from above: random fallback + recovered approach (2026-10-11)
**Files:** src/packages/morale/lib/routedRetreat.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{09-morale-routing-pursuit,changelog}.md

- **Stop the east default.** A unit routed by a flyer directly overhead still fled
  **east** every time: the away-axis chain fell to `massAwayDir`, whose
  summed-distance tie-break defaulted to dir 0 = east. Now (A) a same-hex cause
  attacker with no known incoming hex falls to a **random** direction (the chain no
  longer reaches the hostile-mass heuristic in that case), and (B) `massAwayDir`
  points away from the hostiles' **centroid** (no dir-0 default).
- **Recover the real approach.** `handleRoutRow` now also uses the attacker's **last
  MOVE origin** (tracked live from the command stream) as the incoming hex, so a
  hover/charge-move + attack flees the actual approach direction rather than random
  (the atomic swoop's launch hex already rode the ROUT payload's `causeFrom`).
- Docs + tests updated. No migration. `tsc` clean, tests pass, build clean.

## Rout retreat: away-side flanks, same-hex attacker, swoop launch hex (2026-10-11)
**Files:** src/packages/morale/{lib/routedRetreat.ts,tests/routedRetreat.test.ts}, src/components/ScenarioMap/{routeUnit.ts,useCombatActions.ts,ScenarioMap.tsx}, docs/dev/{09-morale-routing-pursuit,changelog}.md

- **Away-side flanks first.** `routRetreatPath` now orders the candidate hexes
  away(4) → **away-side** flanks (3/5 = away±1) → push-through → **attacker-side**
  flanks (2/6 = away±2). It previously used away±2 for step 2, contradicting its own
  comment and `09`, so an "away blocked" rout sidestepped back toward the attacker.
- **Attacker directly above (same hex).** `awayDirFrom` now returns -1 for a
  same-hex threat (it was degenerating to dir 0 = **east**), `massAwayDir` returns
  -1 when every hostile shares the hex, and the away-axis chain falls through to a
  **random** direction when no bearing is discoverable — fixing a unit routed by a
  flyer above always fleeing east.
- **Swoop incoming direction.** The swoop's launch hex is threaded as `causeFrom`
  in the ROUT payload (`performSwoopDrop` → `performAttack` → `routeUnit` →
  `ScenarioMap.handleRoutRow` → `routRetreatPath({ attackerFrom })`), so a rout from
  above flees away from where the swoop started.
- Tests + docs updated. No migration. `tsc` clean, tests pass, build clean.

## Charge/Swoop entry spends an action; swoop needs >2 FP (2026-10-11)
**Files:** src/packages/combat/{lib/chargeStance.ts,tests/chargeStance.test.ts}, src/hooks/useGameEngine.ts, docs/dev/{00-universal-rules,07-movement-economy,08-combat,changelog}.md, docs/players/player-manual.md

- **Entering a charge spends 1 action** (`useGameEngine.charge`, shared by Charge!
  and Swoop!): the `CHARGE` sub-step already marked `isCharging`/`chargeDistance`
  and now also deducts one action. The following charge move still spends its pool
  as before, so a grounded unit charge totals two actions. Not waived by free-move
  (charging is a combat commitment).
- **Prerequisites** (`chargeStanceFor`): both Charge! and Swoop! now require
  `actionsAvailable > 1` (≥ 2); a **swoop** additionally requires
  `flySpeedAvailable > 2` (the fly pool must carry the full-charge move). A
  grounded Charge! is otherwise unchanged (`canCharge` + `canFormationCharge`; a
  hero needs `canCharge` only).
- Docs + tests updated. No migration. `tsc` clean, tests pass, build clean.

## Loose charge is a single fan aimed at the target (2026-10-11)
**Files:** src/packages/primitives/{lib/hexGeometry.ts,tests/hexGeometry.test.ts}, src/packages/movement/{lib/moveCost.ts,tests/moveCost.test.ts}, src/components/ScenarioMap/{useMoveActions.ts,useOverlay.ts,useCombatActions.ts,ScenarioMap.tsx}, docs/dev/{00-universal-rules,07-movement-economy,08-combat,changelog}.md, docs/players/player-manual.md

- A **loose** (facing-less) charger — hero / Scattered — now has a **single
  front-arc fan aimed at the target hex**, replacing the six-ray asterisk (and the
  earlier disk). New `primitives/hexGeometry.facingToward(origin, target)` returns
  the vertex facing whose 60° front sector contains the target; the corridor is
  then the existing front-wedge BFS for that facing. `computeChargeReachable`
  drops its `loose` flag — callers pass the facing. The drag overlay aims at the
  cursor hex (`ScenarioMap` `chargeAimFacing` → `OverlayState.chargeFacing`); the
  move validation and `buildSwoopDropPlan` aim at the dropped target. Formed
  chargers keep their own facing. Obstacle / ZoC / terrain rules unchanged (each
  step is strictly outward, so "no curving").
- Docs + tests updated. No migration. `tsc` clean, tests pass, build clean.

## Loose charge corridor is six straight rays, not a disk (2026-10-11)
**Files:** src/packages/movement/{lib/moveCost.ts,tests/moveCost.test.ts}, docs/dev/{00-universal-rules,07-movement-economy,08-combat,changelog}.md, docs/players/player-manual.md

- A **loose** (facing-less) charger — hero / Scattered — now charges along the
  union of the **six straight rays** from its origin instead of a hex **disk**:
  any of the six directions, but **no curving** (no mid-charge turn). The previous
  BFS fanned all six directions at every step, so it reached curve-requiring hexes
  (e.g. `(1,-2)`), making the drag preview much larger than a straight charge.
  Occupied / broken terrain / a threat hex stop the ray (a threat hex is
  enterable as the final step, never passed through). Formed chargers keep the
  documented front-arc wedge. This also straightens the hero **swoop** corridor
  (same `loose` flag / `buildSwoopDropPlan`).
- Docs updated (`00`, `07`, `08`, player manual). No migration. `tsc` clean, tests
  pass, build clean.

## Heroes may ground-charge; loose charge-over; "Charge and Swoop" label (2026-10-11)
**Files:** src/packages/combat/{lib/chargeStance.ts,lib/chargeOver.ts,tests/chargeStance.test.ts,tests/chargeOver.test.ts}, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{00-universal-rules,06-turn-system,07-movement-economy,08-combat,changelog}.md, docs/players/player-manual.md

- **Grounded heroes may Charge!** `chargeStanceFor` (`combat/chargeStance.ts`) no
  longer hard-excludes heroes: a grounded hero charges when its unit `canCharge`
  flag is set (no `canFormationCharge` — a hero has no formation arc). Its
  corridor is loose → **all-direction**, reusing the existing
  `computeChargeReachable` `loose` mode (move validation, overlay, swoop plan).
  A hero's charge end/forfeit drops no org level (`Hero` is org 0).
- **Loose charge-over.** `isChargeOverEligible` (`combat/chargeOver.ts`) skips the
  front-arc gate for a **loose** charger (hero/Scattered), so it may overrun from
  any direction — consistent with the loose all-around rule.
- **Setting label** "Mounted charge and airborne swoop" → **"Charge and Swoop"**
  (DB column `mounted_charge_enabled` unchanged).
- Tests + docs updated. No migration. `tsc` clean, tests pass, build clean.

## Combat message order + clearer attach/ride blocker (2026-10-11)
**Files:** src/components/ScenarioMap/useCombatActions.ts, docs/dev/{08-combat,changelog}.md

- **Retaliation message order.** `performAttack` now emits the retaliation block
  as `{retaliator} retaliates` → volley (retaliator's hero joiner, then host) →
  the receiving hero's `took …` line **last**, mirroring the first-strike block.
  Previously the hero "took" line was printed BEFORE the retaliator's own volley,
  so the block read `retaliates → took → volley`. String assembly only — no
  sub-step / command-log / undo / replay change. Documented in `08-combat.md`.
- **Clearer attach/ride blocker.** Dragging a same-team hero onto a same-team unit
  that cannot be attached/ridden now reports the real reason — mount state first
  (`"X is already mounted"`, `"Y is not large enough to ride"`, …) — instead of
  the misleading `"cannot attack … — same alliance"`. New `describeAttachBlocker`
  in `useCombatActions`; the `canAttach` gate, `handleAttachHero` and the context
  menu are unchanged, and healing a friendly is unaffected (verdict `'ok'`).
- No migration. `tsc` clean, tests pass, build clean.

## Charging token silhouettes — formed chevron / loose + hero triangle (2026-10-11)
**Files:** src/packages/units/{lib/tokenUtils.ts,tests/tokenUtils.test.ts}, src/components/TokenRenderer/drawToken.ts, docs/dev/{15-token-rendering,changelog}.md, docs/players/player-manual.md

- **Formed chargers get the chevron.** The `chargeStagger` layout in
  `generateDotPositions` (`units/tokenUtils.ts`) widened from mounted-only to
  every **formed** charger — mounted, formed foot, and formed **flying** flyers —
  reusing the existing forward-tip concave chevron.
- **Loose chargers get a triangle.** A charging **Scattered** unit lays its troops
  in a deterministic forward (apex-up) triangle (`generateTrianglePositions`)
  instead of the scatter blob; excess troops are hollow as usual.
- **Charging heroes read as a triangle.** `drawHeroSquareToken`
  (`TokenRenderer/drawToken.ts`) swaps the circular badge backing for a forward
  triangle when `unit.isCharging` (portrait / HP bar / name unchanged).
- Rule documented in `15-token-rendering.md`; no game-logic or package-boundary
  change. No migration. `tsc` clean, tests pass, build clean.

## Hero swoop cone, ZoC-stopped charges, preserved attack options (2026-10-11)
**Files:** src/packages/movement/{lib/moveCost.ts,tests/moveCost.test.ts}, src/components/ScenarioMap/{useMoveActions.ts,useOverlay.ts,useCombatActions.ts,ScenarioMap.tsx,SoftEnforcementModals.tsx}, docs/dev/{00-universal-rules,07-movement-economy,08-combat,13-map-entities-terrain,18-map-structures,changelog}.md, docs/players/player-manual.md

- **Loose chargers are all-direction.** `computeChargeReachable` gains a `loose`
  flag (the canonical `isLooseUnit` rule): a loose unit (hero / Scattered — no
  facing) charges in every direction instead of the fixed front wedge, so a hero on
  a flying mount no longer swoops only north. Threaded from `isLooseUnit` at all
  three call sites (move validation, drag overlay, `buildSwoopDropPlan`); a formed
  charger keeps its front wedge.
- **Charges are stopped by ZoC.** `computeChargeReachable` also takes
  `threatHexes`: a threat hex may be ENTERED (the charge ends there) but never
  passed through — a charge can no longer punch through an enemy kill zone. Wired
  at the same three call sites from `computeThreatHexes`.
- **Attack options survive the soft-enforcement prompts.** `PendingAttack`,
  `PendingAttackCap` and `PendingChargeAttack` now carry `mainTarget`/`damageDice`;
  the out-of-actions / attack-cap / charge-incomplete confirms replay them into
  `performAttack`, so an archer out of actions attacking a mounted pair keeps its
  chosen primary target (was silently defaulting to the mount).
- No migration. `tsc` clean, 1018 tests pass, build clean.

## Free-move hero pull-apart; unified death-detach; floating guard + Drop/Lower (2026-10-10)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useMoveActions.ts,ContextMenu.tsx,routeUnit.ts}, src/hooks/useGameEngine.ts, docs/players/player-manual.md, docs/dev/changelog.md

- **Free-move + DM drag-off detach** (`useMoveActions.handleUnitMove`): under Free Move
  the airborne-detach fall prompt / occupancy refusal is skipped, so the DM can drag an
  attached hero off its (flying) mount. On the drop target: **same-alliance** unit →
  **attach** to it (`rider` for a hero-mount candidate, else `back`); **hostile** unit →
  detach in place and leave the hero **floating** for the DM to resolve.
- **Unified death-detach** (`routeUnit.detachOnDeath`): one check for both ends of an
  attach link — the dying/removed unit leaves its mount, and its own riders leave it
  (falling per troop if airborne). Used by `routeUnit` (killed) and the GM `DELETE`.
- **Floating guard replaces the End-Turn auto-drop.** The end-of-turn float resolution
  (auto drop + fall) is removed; `performEndTurn` now **blocks End Turn** with an error
  naming any floating non-flyer until it is grounded.
- **Context menu "Drop to ground" (all players) / "Lower to ground" (DM only)** on a
  floating unit: Drop = per-troop fall (`fallSteps`); Lower = GM-only, no damage. Any
  other outcome is done in the unit-editing modal.
- No migration. `tsc` clean, 1016 tests pass, build clean.

## Structure-attack message: chronological + no raw damage; per-troop fall breakdown (2026-10-10)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,useMoveActions.ts,routeUnit.ts}, docs/dev/{13-map-entities-terrain,changelog}.md

- **Chronological structure/wall message.** Structure + wall attacks now print
  `[attacked → N past DT] · [outcome: destroyed | (HP left) | door] · [consequences]` —
  the fall notes move to the **end**, and the dice clause (`4 attacks {…}`) is
  **verbose-only**, right after the attack clause.
- **Raw (pre-DT) damage dropped.** The destroyed / "shrugged off" clauses no longer quote
  `result.damage` (the theoretical sum) — only the damage that passed the DT.
- **Per-troop fall breakdown.** `routeUnit.fallSteps` (collapse, rider auto-detach,
  end-turn falls) and `performClimbOver` now report
  `fell 10 ft — (1d6: 4) per troop × 20 = 80 HP` (one roll; dice faces + per-troop ×
  troops = unit HP). `feather_fall` → `(Feather Fall — no damage)`.
- Unit-vs-unit combat messages were already chronological (`attack → strikes → retaliation`,
  rout/pursue as follow-up messages) — unchanged.
- No migration. `tsc` clean, tests pass, build clean.

## Shift-drop targets the structure, not the unit on it (2026-10-10)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/{ScenarioMap.tsx,useCanvasDraw.ts}, docs/dev/changelog.md

- **Bug:** a **Shift-drag-drop** onto a hex that has both a structure and a hostile unit
  attacked the **unit** — the drop router checked `targetUnit` before the structure
  branches (and gated those on `!targetUnit`). Shift now **prioritises the structure**:
  edge wall first, then hex structure, then the unit. A plain (no-Shift) drop still
  attacks the unit; Shift on a unit with no structure under it falls through to the unit.
- **Overlay hint.** While **Shift**-dragging a unit, the hex structure under the pointer is
  highlighted (amber hex tint + outline) — `useHexGrid.onHoverStructureHex` →
  `ScenarioMap.hoveredStructureHex` → `useCanvasDraw`, mirroring the existing wall-edge
  drag cap.
- No migration. `tsc` clean, tests pass, build clean.

## Climb/drop branch fix; decorative structures survive edits; climb hang (2026-10-10)
**Files:** src/components/StructureEditModal.tsx, src/components/ScenarioMap/useMoveActions.ts, docs/dev/{18-map-structures,changelog}.md, docs/players/player-manual.md

- **Decorative structures no longer self-delete on edit.** `StructureEditModal` removed a
  structure whenever `hp <= 0`; a decorative structure (`max_hp = 0`, e.g. a ladder) has
  `hp = 0` by default, so merely changing its elevation deleted it ("Stairs/Ladder
  removed"). The remove branch now requires a **destructible** template (`max_hp > 0`).
- **Drag-drop branch by surface difference** (`useMoveActions.handleUnitMove`):
  - `dest > origin` → **ascent**: climb onto the destination, paying the per-10-ft cost per
    step (hang when short). No prompt.
  - `dest < origin` → **descent**: the Climb-down / Drop modal.
  - `dest == origin` **with an edge wall** → the **climb-over** prompt; otherwise a plain
    move. (Previously any taller edge structure raised the climb-over prompt, which
    offered a bogus "climb down" when landing on a structure top.)
- **`pass` needs a real door.** The prompt's "Pass through the door" option now requires
  `structureHasDoor` (an empty door pool, `door_hp = 0`, is not a door).
- **Edge overrides the hex for the CLIMB, not just the move cost.** The ascent (and the
  descent prompt) now takes the per-10-ft value from the **crossed edge structure** when
  one is present (mirrors `structureStepClimb`), so a ladder's cost (0, or later 1)
  applies instead of the destination hex structure's ("HAS NO MOVEMENT TO CLIMB").
- **`performClimbOver` hangs instead of force-dropping.** Choosing "climb over & climb
  down" when the descent is unaffordable now **holds at the wall top on the far hex**
  (`climbTo` set, no damage) instead of coercing to a fall. Its fall damage (drop only)
  is now **per troop** (`perTroopFallDamage`).
- No migration. `tsc` clean, tests pass, build clean.

## Destroyed hex structure ghost fix + clear-whole-asset (2026-10-10)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, src/hooks/useGameEngine.ts, src/packages/movement/lib/walls.ts (+ tests/walls.test.ts), supabase/migrations/122_strip_destroyed_structures.sql, docs/dev/{18-map-structures,changelog}.md, docs/players/player-manual.md

- **Ghost hex structure fixed.** The DB deleted the destroyed structure correctly, but the
  client's `structures` stayed stale (a reordered realtime `map_data` snapshot re-added it)
  — so the thick hex border + elevation badge + editor kept showing it while gameplay
  (which reads `hp`) treated it as gone. Structures now get an **authoritative refetch after
  any `STRUCTURE` command** (`refreshMapData`, mirroring `refreshUnitsByIds`), and the
  realtime `map_data` handler **ignores an older snapshot** (`scenario.updated_at` guard) so
  a deleted structure can't be re-added.
- **Clear the whole asset.** Destroying a **hex** structure by combat also erases every
  **edge structure on its 6 edges** (`edgeKeysAroundHex`) in the same `ATTACK` command
  (one undo). Edge-structure destruction does not cascade to neighbouring hexes.
- **Migration 122** strips DESTROYED placed structures (`hp <= 0`) from `scenarios.map_data.structures`
  and `maps.structures`, but only when the template is destructible (`max_hp > 0`) — decorative
  (`max_hp = 0`) structures survive. One-time legacy cleanup. **Apply 122 in Supabase.**
- `tsc` clean, tests pass, build clean.

## Destroyed structures removed; collapse falls; rider auto-detach (2026-10-10)
**Files:** src/components/ScenarioMap/{ScenarioMap.tsx,routeUnit.ts,useCombatActions.ts,useCastActions.ts,useReactionActions.ts,useMoveActions.ts}, src/hooks/useGameEngine.ts, src/packages/movement/lib/{flying,mapStructures}.ts (+ tests), src/components/StructureEditModal.tsx, src/components/shared/mapFeatureDraw.ts (+ test), docs/dev/{18-map-structures,changelog}.md, docs/players/player-manual.md

- **Destroyed = removed.** A hex structure at 0 HP now DELETES its instance (matching
  edge walls) instead of lingering with a grey `✕`; `performStructureAttack` writes
  `to: null`. The `✕` badge code (`structureBadges.destroyed` / `drawHexStructure`) is
  deleted. `StructureEditModal` routes `hp <= 0` → **Remove for every anchor** (was edge-only).
- **Collapse fall (immediate).** On combat destruction, units standing on the top
  (`0 < elevation <= structureElevation`) and their **attached riders** fall in the SAME
  `ATTACK` command: `ELEVATE → 0` + per-troop `DAMAGE` (`perTroopFallDamage` = one
  `floor(ft/10)`d6 roll × troop count; `feather_fall` negates). A host annihilated by the
  fall detaches its rider and routes; each step is written to the message panel.
- **End-turn float resolution.** A structure removed by the DM/editor leaves units
  floating (no immediate fall). At any alliance's End Turn, `floatingUnits`
  (non-flying, `elevation > structureSurfaceAt(hex)`, not climbing) + their riders drop
  and take the same per-troop fall damage, folded into the `END_TURN` command.
- **Rider auto-detach on host loss.** `routeUnit` (killed) and the GM `DELETE` command
  now call `hostLostHeroSteps`: a rider on a killed/removed host auto-detaches, then
  falls (per-troop) if airborne and unable to fly. `routeUnit` gained a `units` parameter
  (all callers updated). Rout (non-kill) keeps the existing Move-together/Stay-behind card.
- **Killed in the air.** A unit **killed while airborne** (hero and/or its mount) now
  detaches (if attached) and drops to **elevation 0 in its own hex**; corpses sort to the
  **very bottom** of the token draw order (`tokenDrawOrder`).
- `tsc` clean, tests pass, build clean. No migration.

## Placed-structure elevation now round-trips (2026-10-10)
**Files:** src/packages/movement/lib/mapStructures.ts (+ tests/mapStructures.test.ts), docs/dev/changelog.md

- **Bug:** editing a structure's **height (elevation)** looked like it saved (ScenarioMap
  said "Structure updated") but reverted on the next re-sync/reopen. Root cause:
  `parseStructures` rebuilt each `StructureInstance` field-by-field and **omitted
  `elevation`**, so every read dropped the override — the Map Editor load
  (`mapMapRow` → `parseStructures`) and the ScenarioMap re-sync
  (`setStructures(parseStructures(md.structures))`, initial fetch + realtime row).
  Writes were fine (the `STRUCTURE` substep stores the whole `to`; the editor autosaves
  the whole `structures` blob).
- **Fix:** `parseStructures` now parses the instance `elevation` (`intOr` → round, clamp ≥ 0),
  the only missing field. No migration (the value was already persisted).
- `tsc` clean, tests pass, build clean.

## Edge band → 0.3; double-click resolves the edge before the hex (2026-10-10)
**Files:** src/packages/movement/lib/walls.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/components/MapEditor/MapCanvas.tsx, docs/dev/{18-map-structures,changelog}.md

- **Tighter shared band.** `movement.EDGE_HIT_RATIO` `0.5 → 0.3` — the tooltip,
  drag-onto-edge attack and Shift + double-click edit (and its hover highlight) all
  now use `0.3 × hex size`.
- **Edge-first double-click.** The Shift + double-click edit in both canvases now
  resolves a nearby **edge** structure *before* the clicked hex's structure —
  mirroring the tooltip — so inside the band the wall opens instead of the adjacent
  hex structure. Falls back to the hex structure, then the legacy nearest-edge path.
- `tsc` clean, 1005 tests pass, build clean. No migration.

## Unified edge hitbox (0.5) + Shift-only wall hover highlight (2026-10-10)
**Files:** src/packages/movement/lib/walls.ts, src/hooks/useHexGrid.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/components/MapEditor/MapCanvas.tsx, docs/dev/{18-map-structures,changelog}.md

- **One edge threshold.** New `movement.EDGE_HIT_RATIO = 0.5` (fraction of the hex
  size) replaces the tooltip's `0.38`/`0.6`, the drag-attack's `0.38`, and the
  double-click edit — `getWallEdgeAt` defaults to it and the info-hover no longer
  branches on Shift. Tooltip, drag-onto-edge attack and the edit all share it.
- **Shift + double-click is now wall-aware.** Both the ScenarioMap
  (`handleDoubleClick`) and the Map Editor (`onDoubleClick`) resolve the nearest
  **existing** edge structure via `nearestWallEdge(..., EDGE_HIT_RATIO)` before the
  old `nearestEdge` fallback, so a click near a wall reliably targets it instead of a
  geometrically-nearer empty edge. No wall thickness/visual changes.
- **Shift-only hover highlight.** While Shift is held, the edge the double-click would
  edit is drawn with the orange cap: ScenarioMap feeds the info-hovered edge into the
  existing `hoveredWallEdge` highlight; the Map Editor tracks a `hoverEdgeRef`
  (memoized `structuresToWalls`) and strokes it. `getWallEdgeAt` is exposed from
  `useHexGrid` for reuse.
- `tsc` clean, 1005 tests pass, build clean. No migration.

## Climb labels show the total cost, hug the edge, and cover hex structures (2026-10-10)
**Files:** src/components/shared/mapFeatureDraw.ts (+ test), src/components/ScenarioMap/useCanvasDraw.ts, src/components/MapEditor/MapCanvas.tsx, docs/dev/{13-map-entities-terrain,18-map-structures,changelog}.md, docs/players/player-manual.md

- **Total, not per-10-ft.** Both canvases now print the **total** climb for a crossing
  (`10-ft steps × mp rate`), so a 20-ft wall reads `8` (was `4`). A free (`0/0`) climb
  draws nothing; a lone `0` still shows (`0/4`); a hard block is `-`.
- **Hug the edge + fade.** The label offset drops from 0.30 → **0.15** of the way from
  the edge midpoint to the hex centre, and draws at **40% alpha**.
- **Hex structures label all 6 edges.** New shared `mapFeatureDraw.hexClimbLabels` emits a
  label per edge whose neighbour top is LOWER (steps × the hex's up-rate); level edges
  (equal top) and edges owned by an **edge structure** are skipped. The higher structure
  owns a shared non-level edge. `climbLabelText` / `drawClimbLabel` / `CLIMB_LABEL_OFFSET`
  / `CLIMB_LABEL_ALPHA` are the single source both canvases use.
- `tsc` clean, 1005 tests pass, build clean. No migration.

## Edge climb labels use the HP font; "not allowed" shows `-` (2026-10-10)
**Files:** src/components/shared/mapFeatureDraw.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/components/MapEditor/MapCanvas.tsx, docs/dev/{13-map-entities-terrain,18-map-structures,changelog}.md

- **Climb labels reuse the HP style.** The dedicated `mapTextStyles.edge` entry is
  removed; both canvases (scenario `useCanvasDraw`, Map Editor `MapCanvas`) now draw the
  per-edge climb cost with `ts.hp`, so the labels share the structure HP badge's font size
  **and** zoom progression (they were previously larger and capped when zoomed out).
- **`-` instead of `✕`.** A negative `mp_climb_*` / `mp_mounted_*` (hard block / mounted
  not allowed) now renders `-`, so a 4 MP climb that mounted units cannot take reads
  `4/-` — less clutter than `4/✕`.
- `tsc` clean, tests pass, build clean. No migration.

## Structure climb columns renamed + climb replaces terrain; per-edge climb labels (2026-10-10)
**Files:** supabase/migrations/121_structure_climb_mp_rename.sql, src/types/structure.ts, src/packages/movement/lib/{structureTemplates,mapStructures}.ts (+ tests), src/packages/world/lib/mapGeometry.ts (+ tests), src/components/{StructureEditor/StructureEditor,shared/mapFeatureDraw,ScenarioMap/{useCanvasDraw,MapInfoTooltip,StructurePaintPanel},MapEditor/{MapEditor,MapCanvas}}.tsx, docs/dev/{18-map-structures,changelog}.md, docs/players/player-manual.md

- **Columns renamed** `mp_foot_in/out`, `mp_mounted_in/out` → **`mp_climb_up/down`,
  `mp_mounted_up/down`**, `NOT NULL DEFAULT 4` (migration **121**, backfills nulls).
  They are the MP **per 10 ft climb** (ascend/descend), never an entry cost. TS fields
  renamed too (`mpClimbUp/…`); editors relabel "Climb up / Climb down".
- **Climb replaces terrain.** A **rising** structure step (crossing a solid edge, or
  climbing onto a higher hex) costs `round(Δft/10) × mp_climb_*` and **replaces** the
  base; the **crossed edge overrides the hex**. A **structure top has no entry MP** —
  a same-elevation move uses `max(1, terrain, mp_cost effect)`. New
  `structureStepClimb` (returning `undefined` when it is not a climb) drives
  `makeCostOfHex`; the flat edge-face `moveCost` is gone and the negative-`mp_climb_*`
  hard block moved to `structureEdgeBlocked`. `structureHexEntryCost` removed.
- **Display:** the hex centre shows the terrain/effect cost only; each edge shows its
  **climb cost as a tiny per-edge label** (both canvases, font-capped when zoomed out —
  new `mapTextStyles.edge`).
- `tsc` clean, 997 tests pass, build clean. **Apply 121 in Supabase.**

## Uniform climb cost = x MP per 10 ft (as per DB); hex climb authorable; soft over-budget climb (2026-10-10)
**Files:** src/packages/movement/lib/mapStructures.ts (+ tests/structureElevation.test.ts), src/components/ScenarioMap/{useMoveActions,useCombatActions,ScenarioMap}.tsx, docs/dev/{18-map-structures,outstanding,changelog}.md, docs/players/player-manual.md

- **Retired `height / 2.5`.** `climbCostMp` is removed; a climb costs
  `round(height/10) × mp_*` — the structure's **MP per 10 ft from the DB**
  (`structureClimbPerStep10`: edge `_in`/`_out` by direction; hex `_in`; foot/mounted;
  `null` = default 4; **`0` = free**). Uniform for **hex and edge** alike. A hex's climb
  is now authorable (its `mp_foot_in`/`mp_mounted_in` is the per-10-ft cost) — the
  Structure Editor's hex MP block will label it "Climb MP per 10 ft".
- **`climbPlan` takes a `perStep`** (default `CLIMB_MP_PER_STEP = 4`); the climb action,
  the climb-attack and the climb-over all pass the structure's per-10-ft value.
- **Soft over-budget climb.** `handleClimbMove` now gates the climb through the shared
  over-budget confirm **even when the unit can't afford a single step** (it used to
  hard-refuse with "has no movement to climb"). So a 20-ft tower and a 10-ft tower behave
  the same — you get the "Climb over budget?" prompt. Confirm only for genuinely
  impossible climbs (`diff === 0`, at top, mounted). The descent modal shows `steps × perStep`.
- `tsc` clean, 998 tests pass, build clean. No migration.

## One renderer for board features (scenario map = map editor = preview) (2026-10-09)
**Files:** src/components/shared/mapFeatureDraw.ts (+ test), src/components/{ScenarioMap/useCanvasDraw,MapEditor/MapCanvas,StructureEditor/StructurePreview}.tsx, src/components/StructureEditor/StructureEditor.tsx, docs/dev/changelog.md

- **One shared text-style table.** `mapFeatureDraw.mapTextStyles(zoom)` is now the single
  source (screen px) for the HP / door / elevation / effect-elevation / MP label fonts and
  line widths. Both canvases read it — the scenario uses it directly, the Map Editor (which
  draws inside `ctx.scale(zoom)`) divides by `zoom` — so the **HP and elevation labels now
  scale together** in the Map Editor (previously HP was pinned ~10 px while elevation grew).
- **Shared feature drawing.** `drawHexStructure(...)` (outline / artwork / HP / door /
  optional elevation badge) and `drawEffectMark(...)` (tint + centre dot) live in
  `mapFeatureDraw` and are called by **both** canvases with a `unit` (screen px per caller
  unit: `1` screen, `zoom` world) — mirroring the already-shared `edgeStructureVisuals`, so
  the scenario map, the Map Editor and the Structure Editor preview can't drift.
- **Structure Editor preview** adopts the same style sizes and gains an **elevation badge**
  (new `elevation` prop). New `mapTextStyles` tests assert the HP/elevation 12× parity and
  the world/screen stability. `tsc` clean, 998 tests pass, build clean. No migration.

## Edge climb = per-10-ft mp_* (overrides hex); structure ignore_climb retired; editor tweaks (2026-10-09)
**Files:** src/packages/movement/lib/mapStructures.ts (+ tests/structureElevation.test.ts), src/components/ScenarioMap/useMoveActions.ts, src/packages/effects/lib/effectTemplates.ts (+ tests/effectTemplates.test.ts), src/components/EffectEditor/EffectModifierFields.tsx, src/components/StructureEditor/StructureEditor.tsx, src/types/structure.ts, src/components/shared/mapFeatureDraw.test.ts, supabase/migrations/120_structure_retire_ignore_climb.sql, docs/dev/{18-map-structures,changelog}.md, docs/players/player-manual.md

- **Edge climb overrides the hex climb.** `structureClimbCostBetween` now returns the
  edge structure's climb `round(height/10) × mp_*` (direction/locomotion; `null` =
  default 4, **`0` = free**) and **replaces** (no longer `max`es) the adjacent hex's
  surface-rise climb. No edge structure (or an open door) → the hex rise as before.
- **`ignore_climb` retired for STRUCTURES** (kept for units + zones). A free structure
  climb is now a **`mp_*` of 0**. Removed `structureWaivesClimb` and its edge usages
  (`structureClimbCostBetween`, `handleClimbMove`); `edgeShowsLadder` = the `ladder`
  flag only. The **Structure Editor hides `ignore_climb`** (new `excludeKinds` prop on
  `EffectModifierFields`). Migration **120** strips structure `ignore_climb` and sets
  `mp_* = 0` (behavior-preserving). **Apply 120 in Supabase.**
- **Ladder is pure visual** — a key note (in `mapStructures.ts` + `types/structure.ts`)
  records that a structure spans 0→X so a "10-ft ladder" is relative (0→10, 10→20, …);
  the door is the exception (always at elevation 0).
- **Structure Editor flags** relabelled: "Wall - show battlement (crenellation) on the
  outside face" / "Barricade - affect both in and out" / "Magical wave - affect both
  sides" / "Ladder - visual for ascend/ descend pathway". **Height inputs use step 10**
  (added `step` to the Structure Editor `NumInput`; others already did).
- **Save/DC shown only for `dot` / `entry` / `hp_borrow`** (new `modifierUsesSave` in
  `effectTemplates.ts`) — non-damage effect kinds hide the Save/DC fields everywhere the
  shared row is used. `tsc` clean, 996 tests pass, build clean.

## Turn-0 free-move shows the movement windows (2026-10-09)
**Files:** src/components/ScenarioMap/{useMoveActions,useCombatActions,ScenarioMap}.tsx, docs/dev/changelog.md

- Scenarios are created with `free_move: true` and turn-0 free-move is permanent, which
  made `handleUnitMove` take its free fast path and **skip the flyer elevation window and
  the climb-down window** (the free path returned before the elevation branch; the descent
  branch was gated `!freeMove`). Both are part of moving, so they now show during free-move:
  - the **elevation window** is raised (cost 0) for a flyer and confirmed via the existing
    `moveUnitFree` (no MP);
  - the **descent window** now appears under free-move too, offering **Climb down (free)**
    only — never Drop (movement is free);
  - the new **climb-over / climb-attack** actions waive their MP spend under free-move.
- Reuses only the existing modals/`freeMove`/`freeClimb`/`moveUnitFree` paths — no new
  modal, command type, or migration. The climb-onto/pass popup keeps its ambiguity gate.
  `tsc` clean, 994 tests pass, build clean.

## Two-floor doors + structure-action popup + atomic climb-attack (2026-10-09)
**Files:** src/packages/movement/lib/mapStructures.ts, src/components/ScenarioMap/{useMoveActions,useCombatActions,ScenarioMap}.tsx

- **Two-floor door model.** New `unitStandingSurface` (a mover at elevation 0 stands on the
  hex's ground floor 0; > 0 uses the structure surface) and `groundFloorAt` (0 for an
  open/broken-door structure, else the structure top). `handleUnitMove(unitId, hex,
  entry: 'ground' | 'climb')` no longer auto-climbs: the mover's origin uses its standing
  floor and a GROUND entry lands on the destination's ground floor, so a ground unit may
  **enter/stop/continue** through an open door at elevation 0 while the different-surface
  guard still rejects an elevated unit until it descends. Climb stays climb-only.
- **Structure-action popup.** A plain drop onto a hex structure with ≥2 legal actions
  (top taller than you **and** an open/broken door) raises a modal: **Climb onto** / **Pass
  through the door** / Cancel (`pendingStructureAction` + `confirmStructureAction`). Exactly
  one legal action auto-resolves (a higher top still auto-climbs).
- **Atomic climb-attack.** `performClimbAttack`: a ground unit adjacent to a higher
  structure-top garrison claws up and melees in ONE undoable command (swoop
  `prependSubSteps` pattern); MP-aware — too little MP climbs to the last 10-ft step and
  skips the attack. The attack router offers **Climb & attack / Attack from the ground**.
- **Climb OVER a freestanding edge wall.** Dropping a ground unit on the adjacent far
  hex of a wall taller than it opens a popup: **Climb over & drop** (fall damage,
  `feather_fall` waives) / **Climb over & climb down** (steps × 4 MP) / **Pass door** (when
  open). `performClimbOver` is ONE atomic command (climb up → cross the top → descend); too
  little MP to reach the top climbs partially and hangs on the near side.
  `tsc` clean, 994 tests pass. No migration.

## Walls block melee & ground ZoC; an open door is a plain passage (2026-10-09)
**Files:** src/packages/movement/lib/mapStructures.ts (+ tests/mapStructures.test.ts), src/packages/combat/lib/meleeFallback.ts (+ tests), src/packages/morale/lib/{unitMorale,zocDisengage}.ts, src/packages/world/lib/mapGeometry.ts, src/components/ScenarioMap/{useCombatActions,useOverlay,ScenarioMap}.tsx

- **Walls block ground melee & ZoC.** New `edgeStructureHeightBetween(from,to,structures,templates)`.
  `isMeleeReachable` now returns false across an edge whose authored wall height exceeds
  both units' elevation (so two ground units on opposite sides of a 10-ft wall can't
  melee each other; a low barricade doesn't block). `imposesKillZone` (and thus
  `imposesZocOn`/`computeThreatHexes`) drops the ground kill zone across such a wall.
  Threaded `structures`/`templates` through `canWeaponAttack` and the combat/overlay call
  sites. Over-wall is same-hex only (a climber hanging at the top strikes down ≤10 ft).
- **An open/broken door is a plain passage.** `structuresToWalls.faceFromTemplate` now
  returns an EMPTY face when the door is `openOrBroken` — no crossing MP, no cover AC, no
  attack-roll flags; `orgGatesForEntry` also skips the edge's `max_org_level_allowed` gate.
  (Ladder/`ignore_climb` still waives only the climb.) `tsc` clean, 994 tests pass. No migration.

## Occupancy slots (ground/air) + draw order + authored edge height / per-10-ft climb (2026-10-09)
**Files:** src/packages/world/lib/mapGeometry.ts (+ tests/mapGeometry.test.ts), src/packages/movement/lib/mapStructures.ts (+ tests/structureElevation.test.ts), src/packages/combat/lib/lineOfSight.ts, src/components/ScenarioMap/{useCombatActions,useMoveActions,useOverlay}.ts, src/components/StructureEditor/StructureEditor.tsx, src/components/StructureEditModal.tsx

- **One occupancy function.** `computeOccupiedHexes(units, excludeId, surface)` is now the
  sole eligibility check: a hex has a **ground** slot (`elevation === 0`) and an **air**
  slot (`elevation > 0`); a mover on the ground (`surface 0`) is blocked only by a ground
  occupant, a mover on/above a structure (`surface > 0`) by any elevated occupant. Attached
  heroes ride the host (`isUnitInteractable` excludes them), so a host + rider = one
  occupant. `airOccupiedHexes` is now internal to it; all component call sites use
  `computeOccupiedHexes(..., 1)` for the air slot.
- **Draw order.** `tokenDrawOrder`: elevation ascending; at equal elevation
  non-flying → flying → attached/riding hero last.
- **Authored edge height (auto-height reverted).** An edge structure's blocking/LoS height
  is its authored `elevation` again (default 10; **0 = low/decorative**, e.g. a barricade →
  no climb, no block). Removed `edgeStructureElevation`/`EDGE_STRUCTURE_MIN_ELEVATION`.
- **Per-10-ft climb cost.** Edge `mp_*` is repurposed as the **climb MP per 10 ft**,
  direction-relative (`_in` = outside→inside, `_out` = inside→outside, foot/mounted); a
  blank falls back to 4. Crossing an edge wall = `round(height/10) × mp_*`; a door or
  `ignore_climb` waives it; height < 10 ft needs no climb. Threaded `isMounted` through
  `structureClimbCostBetween`. Editors relabel `mp_*` "Climb MP per 10 ft" and restore the
  edge Height field. `tsc` clean, 992 tests pass. No migration.

## Stairs direction flip + shared edge rendering + derived wall height (2026-10-08)
**Files:** src/types/structure.ts, src/packages/movement/lib/{mapStructures,structureTemplates}.ts (+ tests/structureElevation.test.ts), src/packages/combat/lib/lineOfSight.ts, src/components/shared/mapFeatureDraw.ts (+ test), src/components/ScenarioMap/{useCanvasDraw,ScenarioMap,StructurePaintPanel}.tsx, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, src/components/StructureEditor/StructureEditor.tsx, src/components/StructureEditModal.tsx, docs/dev/{08-combat,18-map-structures,changelog}.md

- **Stairs flip.** A placed edge structure that is a **stairs** (ladder flag or an
  `ignore_climb` modifier) flips its **ladder direction** on re-click
  (`inst.ladderSide: 'a' | 'b'`, jsonb — no migration); any other edge still flips
  its wall face (`outside`). This is the two-step workflow: place the wall → flip
  its face outward → add the ladder → re-clicks flip the ladder.
- **Ladder lean** follows the higher adjacent hex surface, or the `ladderSide`
  override.
- **Derived edge height.** An edge wall's height is now fully derived =
  `max(10 ft, the two adjacent hex surfaces)` (`edgeStructureElevation`); the
  authored edge `elevation` is ignored. It feeds the wall's climb cost
  (`structureClimbCostBetween`) and LoS blocking top (`structuresBlockingLine`).
  Hex structures keep their authored elevation. Editors show edge elevation as
  **auto** (no field).
- **Shared rendering / parity.** `mapFeatureDraw.edgeStructureVisuals(...)` is the
  single geometry source for the base line + battlement/barricade/sine-wave/ladder,
  called by **both** `useCanvasDraw` (scenario) and `MapCanvas` (Map Editor), so the
  two cannot diverge; the Map Editor ladder now auto-orients by surface (was fixed
  side B) and the editor draws **hex**-structure elevation badges to match the
  scenario. **No** edge elevation badge. New tests in `mapFeatureDraw.test.ts` +
  `structureElevation.test.ts`. `tsc` clean, 986 tests pass, build clean. No migration.

## Rename flyer charge "Stoop" -> "Swoop" (2026-10-08)
**Files:** src/packages/combat/lib/{chargeStance,chargeOver}.ts (+ tests/chargeStance.test.ts), src/components/ScenarioMap/{ContextMenu,ScenarioMap,useCombatActions,useMoveActions,useOverlay,useOverlay.test}.ts(x), src/hooks/useHexGrid.ts, docs/dev/{00,06,08}, docs/players/player-manual.md, AGENTS.md

- Corrected the misspelling: the airborne flyer charge is **Swoop!** (was "Stoop").
  Renamed the identifier throughout — `ChargeStance` value `'stoop'` → `'swoop'`,
  `isStooping` → `isSwooping`, `StoopDropPlan`/`buildStoopDropPlan`/
  `planStoopDrop`/`performStoopDrop` → `SwoopDropPlan`/`buildSwoopDropPlan`/
  `planSwoopDrop`/`performSwoopDrop`, `canStoop` → `canSwoop` — plus every UI
  label ("Swoop attack", "Mounted charge and airborne swoop", scenario toggle)
  and doc. No behaviour change. `tsc` clean, 979 tests pass, build clean. No migration.

## Unit editor: respect a saved troop count (2026-10-08)
**Files:** src/components/UnitEditor.tsx, docs/dev/changelog.md

- Loading a saved template no longer overwrites its (possibly under-strength)
  `troopCount` with the size max. The two auto-max effects now check a
  `suppressAutoTroopRef` flag that the template-load effect sets while a saved
  template is displayed, so the saved value is preserved. **New** units and
  deliberate **size / race / mount** changes still auto-set `troopCount` to the
  new max (those handlers clear the flag). Hero/Gargantuan pin-to-1 + restore
  and the mounted Phalanx/Shield-Wall filtering are unchanged. `tsc` clean, 979
  tests pass, build clean. No migration.

## Image picker: delete an uploaded image from the library (2026-10-08)
**Files:** src/components/ImagePickerModal.tsx, supabase/migrations/119_unit_images_delete_policy.sql, docs/dev/changelog.md

- The shared `ImagePickerModal` (used by the Unit Editor, the scenario DM unit
  modal, and the Effect/Structure editors) gains a **Remove Image** button. It
  enters a delete mode ("click an uploaded image to remove"), highlights the
  uploaded tiles, and opens a **confirmation** overlay showing the chosen image.
  Confirming calls `storage.from(bucket).remove([name])`, then **reloads** the
  grid so the gone image disappears. Race icons are inert in delete mode; the
  old "Remove Custom" is relabelled **Clear Image** (it still just clears the
  selection). Migration **119** adds the missing authenticated **delete** policy
  on the `unit_images` bucket. `tsc` clean. **Apply 119 in Supabase.**

## Ranged LoS is structure-height aware (2026-10-07)
**Files:** src/packages/combat/lib/lineOfSight.ts (+ tests/lineOfSight.test.ts), src/components/ScenarioMap/{useCombatActions,useReactionActions}.tsx, src/packages/ai/lib/planner.ts, docs/dev/{08-combat,changelog}.md, docs/players/player-manual.md

- **Structure blocking now depends on height.** `structuresBlockingLine` takes
  `{ fromElevation, toElevation }`: for an intervening structure of top `H`, the
  shot's side-view line at the structure's position is `Ea + (Eb−Ea)·t`; it blocks
  only when that line is **below `H`** (equal to the top **clears**). Decorative
  (top ≤ 0) structures never block. `hasLineOfSight` forwards the elevations.
- **Endpoints excluded.** Only structures **strictly between** count — a **hex
  structure** on a strictly-between hex, or an **edge wall** on an edge **between
  two strictly-between hexes**. A structure on the shooter's/target's own hex, or
  on the edge immediately in front of either, never blocks LoS (those are cover).
  So a wall 10 ft tall blocks a 0-ft shot and a 10-ft shooter (line 5 < 10), but a
  **20-ft** shooter clears it (line 10 ≥ 10).
- **Flying is no special case** — `useCombatActions` no longer nulls structures
  for an airborne attacker; height decides for everyone. `useReactionActions` and
  the AI estimate pass elevations too. `tsc` clean, tests pass, build clean. No
  migration.

## Formation org level moves to the DB (loose + pass-through) (2026-10-07)
**Files:** supabase/migrations/{117_formation_organization_level,118_formation_org_level_rpc}.sql (new), src/types/gameProtocol.ts, src/packages/infra/lib/formationCache.ts, src/packages/movement/lib/{formationRules,passThrough,moveCost}.ts (+ tests), src/packages/ai/lib/planner.ts, src/components/ScenarioMap/{useMoveActions,useOverlay,useReactionActions}.tsx, docs/dev/{00-universal-rules,07-movement-economy,changelog}.md

- **`unit_formations.organization_level`** (migration 117; seeded 0/1/2/3) is now
  the single source of truth for a formation's org level. `Formation` carries it,
  `formationCache` maps it (name-map fallback), and the **command RPC**
  `apply_substeps` (migration 118) reads it instead of a hard-coded name CASE.
- **Movement rules read it**: `isLooseFormation` = level 0 (loose, no facing),
  `isPassThroughUnit` = level ≤ 1 (pass-through) — threaded into
  `computeReachableMap` (via an `orgLevels` map), `loosePassThroughHexes`, and the
  AI planner. No more hard-coded formation-name lists for these.
- **Melee arcs verified unchanged** (no code change): formed `melee_target_arcs =
  {front}`; `retaliate_arcs = {front:full, flank:rows, rear:none}` (formed flank
  retaliation already present at *rows*; **rear is the only no-retaliation arc**);
  same-hex ±10 ft resolves to arc `front` → front attack/retaliation counts. The
  universal melee REACH stays in code and consults these DB arcs.
- `tsc` clean, 976 tests, build clean. **Apply 117 + 118 in Supabase.**

## Loose pass-through + deterministic rout retreat (2026-10-07)
**Files:** src/packages/movement/lib/{formationRules,passThrough (new),moveCost}.ts (+ tests), src/packages/movement/index.ts, src/packages/morale/lib/routedRetreat.ts (+ tests), src/components/ScenarioMap/{useMoveActions,useOverlay,useReactionActions,ScenarioMap}.tsx, docs/dev/{07-movement-economy,09-morale-routing-pursuit,changelog}.md, docs/players/player-manual.md

- **Friendly pass-through.** A pass-eligible mover — **Open Order / Scattered /
  Routed**, or a **hero ≤ Large** (`isPassThroughUnit`) — may move **through**
  another pass-eligible friendly unit's hex (traversal only, never a destination
  → **no stacking**). Close Order / Phalanx / Shield Wall and bigger heroes block.
  New `loosePassThroughHexes` feeds the `passThrough` set of `computeReachableMap`
  in `handleUnitMove` (ground + fly), `useOverlay` (ground + fly) and
  `useReactionActions`. Charge (straight) and withdraw (1 hex) unchanged; ZoC still
  stops passage; reactions/pursuit still fire at the destination.
- **Deterministic rout retreat.** `routedRetreat` rewritten to `routRetreatPath`:
  the routed unit walks **away** from the attacker → else the nearest hostile →
  else the hostile mass, ordering each hop's neighbours **away (4) → rear flanks
  (3/5) → push through a friendly org ≤ 1 → hostile-side flanks (2/6)**, prefer
  not-hostile-adjacent (random tie) / fewest-hostiles-adjacent, and repeating
  through friendlies **unbounded** until an empty, non-kill-zone hex. Every Open
  Order unit pushed through is disrupted to **Scattered**. Routed friendlies
  **yield** now; blocked = hostile · enemy kill zone · friendly org ≥ 2. The
  retreat card is **informational** (no hex picker); the owner only picks whether
  an attached hero rides along. `ScenarioMap.applyRoutedFlow` executes the path
  (MOVE + chained FORMATION scatters). `tsc` clean, 975 tests, build clean. No
  migration.

## Fix: fractional hero MP write failed on an integer column (2026-10-07)
**Files:** supabase/migrations/116_ensure_mp_numeric.sql (new), docs/dev/{02-schema-and-migrations,changelog}.md

- **`invalid input syntax for type integer: "1.2"` on a MOVE.** A hero converts
  actions to MP at `maxMP/5` (e.g. `6/5 = 1.2`), so `movement_points_available`
  (migration 060) and `fly_speed_available` (migration 110) must be `NUMERIC`.
  If either migration was skipped or applied out of order the column stays
  `integer` and the fractional write fails. Migration **116** re-asserts BOTH
  columns as `NUMERIC` (idempotent — a no-op when already numeric). **Apply 116 in
  Supabase.** No code change.

## Universal 8-hex footprint for isolation / hero aura / capacity bonus (2026-10-07)
**Files:** src/packages/morale/lib/unitMorale.ts (+ tests/unitMorale.test.ts), src/packages/units/lib/unitStats.ts (+ tests/unitStats.test.ts), docs/dev/{09-morale-routing-pursuit,changelog}.md, docs/players/player-manual.md

- **Directionless adjacency = the 8 surrounding hexes** (6 adjacent at the SAME
  elevation + own hex ≤10 ft up/down). `looseThreatFootprint` renamed to the
  neutral **`withinAdjacencyFootprint`** and reused everywhere a morale concern
  is not directional.
- **Isolation** (`calcIsolation`) and the **hero aura / Heroic Inspiration**
  (`calcMoraleBoostInfo`) and the **heroic capacity bonus**
  (`heroicCapacityBonus`) now use it instead of elevation-agnostic 7-hex
  adjacency — so a friendly **10 ft higher in an adjacent hex** no longer relieves
  isolation or grants the aura/bonus, while a same-hex ≤10 ft friendly does.
  (Not the melee rule — that is front-only for formed units; isolation/aura are
  all-around.) `tsc` clean, tests pass, build clean. No migration.

## Fix: grounded flyable could stack with a ground unit (elevation 0) (2026-10-07)
**Files:** src/packages/movement/lib/flying.ts (+ tests/flying.test.ts), src/components/ScenarioMap/useMoveActions.ts, docs/dev/{07-movement-economy,changelog}.md

- **Elevation modal default wasn't clamped to its minimum.** Dropping a
  fly-capable unit on a ground-occupied hex opens the hover modal with `min: 10`,
  but `elevationSliderRange` returned `defaultValue: currentElevation` — so a
  **grounded** flyable (elevation 0) defaulted to 0. The range input displayed
  the thumb at 10 while the state stayed 0, and **Move** committed
  `confirmElevation(0)` → the flyer landed on the occupant's elevation (stack).
  Now `elevationSliderRange` clamps `defaultValue` into `[min, max]` (and keeps
  `max ≥ min`), and `confirmElevation` defensively clamps the committed value to
  the modal's range. `tsc` clean, tests pass, build clean. No migration.

## Universal melee reach (adjacent = same elevation) + Scattered threat (2026-10-07)
**Files:** src/packages/combat/lib/meleeFallback.ts (+ tests), src/packages/morale/lib/unitMorale.ts (+ tests), src/components/ScenarioMap/{ScenarioMap,useOverlay,UnitTooltip}.tsx, docs/dev/{00-universal-rules,08-combat,09-morale-routing-pursuit,changelog}.md, docs/players/player-manual.md

- **Melee reach is universal: same-hex ±10 ft OR adjacent at the SAME elevation.**
  `isMeleeReachable` no longer allows a ≤10 ft gap in an *adjacent* hex (a hero
  at 10 ft could melee a ground unit one hex away — bug). The target must be in
  the same hex within 10 ft (up/down), or an adjacent hex at the same elevation.
  With the formation arc gate this is: **formed = front-2 + own column ±10 ft**;
  **hero/Scattered = all-around (6 adjacent + own column ±10 ft = 8 hexes)**.
  `canWeaponAttack`/`attackKind` inherit it, so an out-of-reach melee weapon
  greys out; the drop-modal **Attack** button disables when the weapon can't
  reach from the current hex, and the drag overlay only paints the green
  melee-target marker when actually in reach (red = hostile but out of reach).
- **Scattered units now exert threat — at half rating.** New shared
  `looseThreatFootprint` (also used by `heroThreatAgainst`); `exertedThreatRating`
  halves Scattered units as well as ≤Large heroes; `calcEnemyThreats` adds a
  Scattered branch. Threat only — Scattered still imposes **no ZoC** (disengage
  unchanged). Tooltip shows `(halved)`.
- `tsc` clean, 965 tests, build clean. No migration.

## Fix: drag-target range rings; withdraw/rotate affordability (2026-10-07)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/{ScenarioMap,useOverlay,SoftEnforcementModals}.tsx (+ useOverlay.test.ts), src/packages/movement/lib/moveCost.ts (+ tests/moveCost.test.ts), docs/dev/{07-movement-economy,changelog}.md

- **Range rings / drag-target preview restored.** `0eae048` changed `useHexGrid`
  to suppress hover whenever `draggingUnitId` was set — which also killed the
  ONLY producer of `hoveredUnit`, so the whole drag-target overlay (ranged
  min/max rings, green melee target, swoop amber) never rendered while dragging
  **for any target** (not just heroes). Hover now fires during a drag again; the
  unit **tooltip** is hidden during a drag instead (gated on `draggingUnitId`).
- **Withdraw highlight reflects affordability.** `useOverlay` paints the white
  rear-hex withdraw destinations only when the unit can pay
  `WITHDRAW_ACTION_COST` (2 actions) or is under free-move. Dropping on a rear
  hex still opens the withdraw confirm (soft — actions may go negative).
- **Rotate / about-turn soft gate.** New `isRotationAffordable(pool, actions,
  cost, isFree)` (`movement`). The context-menu Rotate Left/Right/180° and the
  Q/E keyboard rotate now confirm first when the unit has no MP/FP and no
  convertible action; confirming applies it and lets MP/actions go negative.
  Free rotations never prompt. `tsc` clean, 963 tests, build clean. No migration.

## Deep-module restructure: src/lib → src/packages + enforced boundaries (2026-10-06)
**Files:** src/packages/** (new; all of src/lib moved), .dependency-cruiser.cjs (new), src/rules.test.ts (new), src/packages/README.md (new), package.json, docs/dev/{00-universal-rules,changelog}.md, AGENTS.md

- **Everything under `src/lib` moved into `src/packages/<domain>/`** as deep
  modules: entry point at the package root (`index.ts`), implementation in
  `lib/`, tests in `tests/`. 11 domains: `primitives, units, combat, movement,
  morale, effects, world, battle, ships, ai, infra`. `mapGeometry` and
  `tokenUtils` (pure helpers mis-filed under `components/`) moved into `world`
  and `units`. `src/lib` is gone; imports are now `@/packages/<domain>` (the
  `@/*` alias is unchanged). 116 files moved, ~400 import lines re-pointed.
- **Boundaries enforced** by dependency-cruiser (`npm run lint:boundaries`, part
  of the new `npm run check` = tsc + vitest + depcruise + build): app/UI may
  import a package's entry points only; packages reach other packages only via
  entry points; packages never import the UI layer; `src/types` is a leaf.
  `no-circular` is a **warning** (the game's rules are cross-cutting — a strictly
  acyclic package graph needs a future domain re-model). Proved the rule bites
  (deep import → error → revert).
- **One-rule-one-home guardrail** (`src/rules.test.ts`): asserts d20, the
  fly-pool composition (`isAirborne && canFly`), and the damage clamps each have
  a single implementation. Folded `rollD20` into `primitives/damage.ts`
  (re-exported by `unitCombat`); `unitEffects.saveRoll` now uses it.
- **Side-effect-free barrels**: `supabaseClient` (top-level `createClient`) got
  its own entry `@/packages/infra/supabase` and is excluded from `infra/index.ts`;
  `formationCache`/`structureTemplateCache` switched to lazy `import()`. `tsc`
  clean, 957 tests, build clean. No migration.

## Universal damage rule (≥1) + one damage parser; effect damage per troop (2026-10-06)
**Files:** src/lib/{damage.ts (new), damage.test.ts (new), unitCombat(+test), spellDamage(+test), wallCombat(+test), structureCombat, unitEffects(+test), effectTemplates(+test), enemyAI/planner}.ts, src/hooks/useSupabaseSync.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{08-combat,10-temporary-effects,changelog}.md, docs/players/player-manual.md

- **One damage parser.** New `src/lib/damage.ts` owns `rollDamageDetailed` /
  `rollDamage` (moved out of `unitCombat`, re-exported for compat) plus
  `MIN_DAMAGE`, `clampDamage(raw, cap?)` and `rollAppliedDamage(dice, {rng,
  multiplier, cap})`. Every damage path now clamps through it, so a **landed**
  amount is **never below 1** (and never above its cap): weapon attacks
  (`executeAttacks` — a `1d6-4` hit that rolls low still deals 1 instead of
  healing the target), area magic, edge walls, hex structures, temporary effects,
  entry traps and the AI estimate. `rollDamageDetailed` stays **raw**.
- **Saves.** A full saving-throw **negate** is the only 0; a successful
  **half-save still lands ≥1** (halves the RAW roll, then clamps). Healing
  amounts are floored at 1 too.
- **Effect damage is per troop.** `resolveEffectDamage` now applies **flat and
  dice** amounts identically: once **per affected troop**, capped at `troopHp`,
  floored at 1, honouring `affectedOverride` (entry traps) and per-troop saves.
  Removed the dead `dotDamageChanges` (no more whole-unit lump).
- **Regen = the `healing` flag.** A negative flat `dot` is normalized to
  `healing:true` + positive dice on read (`parseModifiers`, `parseEffects`); the
  in-code catalog `regen` carries `healing`. Also fixed `parseEffects`
  (`useSupabaseSync`) dropping `healing`/`savingThrow`/`saveDC`/`onSaveHalfOrNeg`
  on reload. `tsc` clean, 954 tests, build clean. No migration.

## Airborne formation changes use the fly pool; move cost labels (2026-10-05)
**Files:** src/components/ScenarioMap/{useMoveActions,SoftEnforcementModals,ScenarioMap,ContextMenu}.tsx, src/hooks/useGameEngine.ts, src/lib/{flying(+test),formationCost.test}.ts, docs/dev/{07-movement-economy,changelog}.md

- **Bug: airborne formation change wrongly demanded ground MP/actions.**
  `useMoveActions.handleChangeFormation` checked affordability against the ground
  pool only, so a flyer at 0 MP / 0 actions (Griffon, 5/8 FP) got the over-budget
  modal even though the engine's `changeFormation` already pays from the fly pool.
  The gate now mirrors the engine (`isAirborne` → `flyMax` + `moveBudgetUnit(unit,
  'fly')`). `PendingFormation` gained `mode: 'ground' | 'fly'`, and the modal +
  `confirmFormation` error show `FP`/the fly max when airborne.
- **Context-menu cost labels.** Rotate Left/Right now read `(1 MP)` (`(1 FP)`
  airborne; `(free)` for free-move/Scattered/Routed); Rotate 180° swaps `MP`→`FP`
  airborne; formation entries show `(50% Max MP)` / `(50% Max FP)` (`(free)` under
  free-move). Hero front/back swaps stay `(free)`.
- **Only actual flyers use the fly pool.** New `usesFlyPool(unit, surface)` = 
  `isAirborne && canFly`: an elevated NON-flyer (a unit climbing a wall — airborne
  by elevation but no `flySpeed`) keeps `MP`, in both the cost labels and the
  engine's `rotateUnit`/`changeFormation` pool selection. `tsc` clean, tests pass,
  build clean. No migration.

## Hero threat: same-elevation adjacency; rider+mount combined; tooltip note (2026-10-05)
**Files:** src/lib/unitMorale.ts (+ test), src/components/ScenarioMap/UnitTooltip.tsx, docs/dev/{08-combat,09-morale-routing-pursuit,changelog}.md, .scratch/hero-mount/spec.md

- **Hero adjacency is now same-elevation.** `heroThreatAgainst`'s lone-hero
  branch gates the six adjacent hexes on `(hero.elevation ?? 0) ===
  (victim.elevation ?? 0)` (the own-hex ±10 ft clause is unchanged). A dragon at
  10 ft no longer threatens an adjacent ground unit — matching the non-hero
  front-2 rule.
- **Rider uses its mount's footprint.** An attached hero on a **hero** host now
  tests the host's hero footprint (`heroThreatAgainst(host, …) > 0`) instead of
  the host's kill zone, so a **hero mount + rider count together** (each once) at
  360°. A front-attached hero on a normal unit still uses that host's kill zone.
- **Tooltip note.** The Threat row appends ` (halved; ≤ Large)` when the
  unit is a Large-or-smaller hero. `tsc` clean, tests pass, build clean. No
  migration.

## Reaction mover X marker; hover own-hex; halved non-flyer elevation offset (2026-10-05)
**Files:** src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/{useCanvasDraw,useOverlay}.tsx (+ test), src/lib/flying.ts (+ test), docs/dev/{15-token-rendering,changelog}.md

- **Reaction target marker.** The unit that moved (the reaction target) now gets a
  bold amber **X** (`drawTargetMarker`, `#f59e0b` — same as the reactor's halo)
  on its token, instead of only the faint hex tint.
- **Hover shows the unit's own hex.** `getOverlayForUnit` fills the hovered
  unit's own hex **cyan** (`rgba(120,200,255,0.4)`) in addition to its red ZoC
  front-2, so an offset/elevated token's home hex is obvious. (Set first, so a
  flyer's vertical-ZoC red still wins on its own hex.)
- **Halved non-flyer elevation offset.** `elevationOffset` now uses a **quarter**
  hex radius for a non-flyer (elevated ground unit / climber); flyers keep the
  full radius. Rendering + hit-testing stay in sync (one helper). `tsc` clean,
  934 tests, build clean. No migration.

## Reaction picker greys weapons outside reaction range (2026-10-05)
**Files:** src/lib/archerReaction.ts (+ test), src/components/ScenarioMap/{WeaponSelect,useReactionActions,ScenarioMap}.tsx, docs/dev/{08-combat,changelog}.md

- New `archerReaction.canReactWithWeapon(archer, mover, weapon, rangeBonus, form)`
  — ranged-capable AND within the weapon's **range** (not maxRange) AND in the
  ranged arc. `findEligibleReactionArchers` and `requestReactionAttack` now use
  it, and `WeaponSelect` gains an optional `isUsable` predicate so the reaction
  picker **greys out** any weapon beyond reaction range (the normal pickers keep
  `canWeaponAttack`/maxRange). `tsc` clean, 934 tests, build clean. No migration.

## Reaction magic: cast window mid-reaction (incl. healing) (2026-10-05)
**Files:** src/hooks/useMagicCast.ts, src/components/ScenarioMap/{useCastActions,useReactionActions,ScenarioMap}.tsx, docs/dev/{08-combat,changelog}.md

- The reaction attack picker can now cast: when the chosen reaction weapon is a
  **magic/area** weapon (`magicDimension > 0`), `useReactionActions` opens the
  full `magicCast` window seeded on the mover with a new `reaction: true` flag
  (the upcast damage die rides the weapon). Non-magic weapons fire the direct
  reaction shot as before.
- `useMagicCast` carries `reaction` on the open event/state.
  `useCastActions.handleResolveCast` folds `archerReactionUsed: true` and
  `attacksUsed + 1` into the caster's CAST sub-step (undoable); ScenarioMap ends
  the locked reaction session once the cast resolves.
- **Healing reactions are allowed** (same-alliance), via the same cast path.
- `tsc` clean, 931 tests, build clean. No migration.

## Reaction targets the mover; weapon/upcast picker; attached-hero bow + multi-segment dice (2026-10-05)
**Files:** src/lib/{unitCombat,weaponParser}(+ tests).ts, src/components/ScenarioMap/{WeaponSelect,useReactionActions,useMoveActions,useCombatActions,ScenarioMap,useOverlay,useCanvasDraw}.tsx, docs/dev/{08-combat,changelog}.md

- **A reaction only targets the unit that moved.** `reactionMode` now carries
  `moverId` (from `reactionOffers`, refreshed to the **latest** mover);
  `handleReactionAttack` refuses any other target; the overlay rings only the
  mover and persistently highlights it; the reaction toolbar gains a **Fire at
  `<mover>`** button. Previously any hostile in range could be shot.
- **Reaction attack picker.** On a reaction drop (or **Fire at …**), when >1
  ranged weapon reaches the mover, the shared `WeaponSelect` opens to choose the
  weapon + upcast the damage die; else it fires straight. (`handleReactionAttack`
  /`performReactionShot` take `{ weaponIndex, damageDice }`.)
- **Upcast damage field (all pickers).** `WeaponSelect` shows `[x]d[y]+[z]` with
  up/down arrows editing only the leading die count; `weaponParser.damageDiceCount`
  /`withDamageDiceCount` preserve trailing segments (+[z]); the ground/elevation
  pickers pass `damageDice` → `handleAttackRequest` → `performAttack` overrides
  the resolved weapon. **`rollDamageDetailed` now sums multi-segment dice**
  (`1d4+2d6+3`) instead of rolling 0.
- **Front-attached hero bow.** A front-attached hero's reaction bow is drawn on
  its host's token (offset to the hero) and starts the hero's reaction on click.
- Tests: weaponParser helpers, multi-segment roller. `tsc` clean, 931 tests, build
  clean. No migration.

## Fix: leave a ZoC you start in; hover vertical ZoC; unified tooltip dismissal (2026-10-05)
**Files:** src/lib/moveCost.ts (+test), src/components/ScenarioMap/{useOverlay.ts (+test),ScenarioMap.tsx}, src/hooks/useHexGrid.ts, docs/dev/{07-movement-economy,19-ui-panels-and-floating,changelog}.md

- **"Stop, not pass-through" honoured for the origin.** `computeReachableMap`
  applied its threat pass-through block to the mover's **own** hex too — only
  the vertical ZoC (a flyer directly overhead) can put the mover's own hex in the
  threat set, so a ground unit under a flyer couldn't move. Threat hexes stop
  **entry**, so the gate is now `hops > 0` (a hex actually entered); the origin
  and same-hex turns stay free, while threat hexes *ahead* still stop passage.
  Leaving then scatters/pursues as normal — this is the existing rule, not a new
  exception.
- **Hover ZoC tint includes the airborne vertical hex.** `getOverlayForUnit`
  used a front-2-only `determineCombatPosition`; it now calls the unified
  `imposesKillZone` (front-2 same-elevation **+** an airborne formed flyer's own
  hex ≤10 ft below), so hovering a flyer reddens the hex beneath it.
- **Tooltip dismissal unified (design rule).** `ScenarioMap.dismissTooltips()`
  is the one clear, called on mouse-leave, on any modal open, and from global
  `keydown`/`pointerdown` listeners; `useHexGrid` suppresses unit hover while
  dragging. A tooltip now shows only on idle hover and disappears the moment any
  key or mouse button is pressed. Documented in `docs/dev/19`.
- `tsc` clean, 927 tests pass, build clean. No migration.

## Consolidate remaining primitives: vertices/rotation, looseness, melee reach, airborne surfaces (2026-10-04)
**Files:** src/lib/{hexGeometry(+test),withdraw,heroLayout,moveCost,formationRules(+test),meleeFallback(+test),enemyAI/planner}.ts, src/components/ScenarioMap/{useOverlay,useMoveActions,useCombatActions,ScenarioMap,AlliancePanel,TopBar}.tsx, src/hooks/{useGameEngine,useTeamAlliances}.ts, src/components/{EffectEditor/EffectHexPreview,StructureEditor/StructurePreview}.tsx, docs/dev/{00-universal-rules,changelog}.md

- **Facing vertex / rotation** now live in `hexGeometry` (`frontVertex`,
  `rearVertex`, `rotateLeft`, `rotateRight`); `withdraw.rearHexes` uses
  `rearArcIndices` + `HEX_DIRS`; `heroLayout`, `moveCost` and `enemyAI/planner`
  use the helpers (no more inline `(facing+5)%6` arithmetic).
- **Looseness** (`isLooseFormation`/`isLooseUnit`) centralized in
  `formationRules`; `moveCost` and `planner` consume it.
- **Melee reach** (`meleeFallback.isMeleeReachable` = horizontal adjacency ∧
  ≤10 ft vertical) replaces the repeated `isAdjacentDistance && ≤10` inline
  checks; fixed the last `verticalFeet <= 10` miss in `useCombatActions`.
- **Airborne is surface-relative everywhere** it matters: `useOverlay`,
  `useMoveActions` (move + withdraw + flyer drop), `ScenarioMap` (withdraw
  guard), `useCombatActions` (flyer LoS, pursue skip, swoop target) all call
  `isAirborne(elevation, structureSurfaceAt(hex))`. `rotateUnit` /
  `changeFormation` gain an optional `surface` param so a garrison on a
  structure turns/reforms on the ground pool; `ScenarioMap` passes it.
- **Last alliance lookups** (`AlliancePanel`, `useTeamAlliances`, `useMoveActions`,
  `ScenarioMap`, `TopBar`) use `allianceOf`; the two editor previews import the
  canonical `HEX_DIRS`.
- Behavior preserved (except the intended airborne-surface fixes). `tsc` clean,
  923 tests pass, build clean. No migration.

## Fold ZoC/kill-zone + Charge/Swoop into single predicates (2026-10-04)
**Files:** src/lib/{unitMorale(+test),zocDisengage,chargeStance(+test),flying(+test)}.ts, src/components/ScenarioMap/{mapGeometry,threatHexes.test,useCombatActions,useOverlay}.ts(x), docs/dev/{00-universal-rules,changelog}.md

- **One kill-zone/ZoC predicate** — `unitMorale.imposesKillZone(unit, hex, {
  targetElevation, ownSurface?, exclude?, requireFormed? })` owns the shape
  (front-2 same-elevation + airborne-flyer same-column vertical) and the
  Scattered/Routed/hidden/dead exclusions. `isInKillZone` is a thin wrapper;
  `computeThreatHexes` and `imposesZocOn` call it (passing `exclude` for
  hero/attached and `requireFormed`/`canStopEnemyMovement` for movement ZoC), so
  the front-2/vertical/exclusion logic is no longer assembled in three places.
  `mapGeometry` drops its `determineCombatPosition`/`getOrganizationLevel`/
  `isUnitRouted` imports.
- **Charge/Swoop unified** — `isSwooping` moves into `chargeStance.ts` (beside
  `chargeStanceFor`) and builds on `flying.isAirborne`; `flying.ts` no longer
  exports it, and `useCombatActions`/`useOverlay` import it from `chargeStance`.
- Behavior-preserving. `docs/dev/00-universal-rules.md` status updated. `tsc`
  clean, 920 tests pass, build clean. No migration.

## Consolidate universal primitives: arcs, alliances, airborne (2026-10-04)
**Files:** src/lib/{hexGeometry(+test),alliances(+test),flying,unitCombat,unitMorale,moveCost,routedRetreat,archerReaction,fogOfWar,unitStats,rally,pursuit,scenarioPermissions,battleStats,meleeFallback}.ts (+ tests), src/lib/enemyAI/planner.ts, src/components/ScenarioMap/{mapGeometry,useOverlay,useMoveActions,useCombatActions,useCastActions,useReactionActions,ScenarioMap,useCanvasDraw}.tsx, docs/dev/{00-universal-rules,README,changelog}.md

- **One front-arc home** (`src/lib/hexGeometry.ts`): `HEX_DIRS`, `hexDirIndex`,
  `frontArcIndices`/`rearArcIndices`, `arcOf`. `unitCombat.isInFrontArc` /
  `determineCombatPosition` and the old `unitMorale.facingArc` are thin wrappers;
  `moveCost`, `mapGeometry` (re-exports `HEX_DIRS`), `routedRetreat` import it.
  Removed 3 duplicate `HEX_DIRS` arrays + `routedRetreat.DIRS`.
- **One alliance home** (`src/lib/alliances.ts`): `allianceOf` / `isHostile` /
  `sameAlliance`. Replaced the inline `(alliances[x] || 'friendly')` comparisons
  across morale, fog, archers, rally, pursuit, retreat, unitStats,
  battleStats, permissions and the combat/cast/reaction/move/overlay hooks.
  `enemyAI.planner.allianceOf` is now a unit-taking wrapper over it.
- **One elevation home** (`src/lib/flying.ts`): `isAirborne(elevation, surface)`,
  `withinVerticalGap`, `verticalGapDown`. Replaced the inlined
  `elevation > surface`, `Math.abs(..) <= 10` and `gap > 0 && gap <= 10` checks
  in kill zone, threat hexes, melee/point-blank, `isSwooping`, `canReachStructure`,
  the move confirm and the effect-elevation badge.
- Behavior-preserving. New docs chapter `00-universal-rules.md` (rule → home map)
  indexed from the README. `tsc` clean, 916 tests pass, build clean. No migration.

## Universal ZoC / kill-zone rule: same-elevation, airborne-flyer vertical, hero reach (2026-10-04)
**Files:** src/lib/{unitMorale,zocDisengage,routedRetreat}.ts (+ tests), src/components/ScenarioMap/{mapGeometry,useOverlay,useMoveActions,useCombatActions,ScenarioMap}.tsx, src/components/ScenarioMap/threatHexes.test.ts (new), docs/dev/{07-movement-economy,08-combat,09-morale-routing-pursuit,changelog}.md, docs/players/player-manual.md

- **ZoC and kill zone are one system for units** (`isInKillZone`): the two front
  hexes **at the same elevation**, plus — for an **actually-airborne, formed,
  non-hero flyer** — its **own hex 1–10 ft below** (facing-independent). This one
  predicate now drives movement ZoC, morale threat, the AGR penalty and the
  point-blank melee decision. Hero/Scattered/Routed/hidden/attached/dead and
  cross-elevation are always excluded.
- **Actually airborne, not just elevated.** The vertical clause requires
  `elevation > surfaceAt(hex)` (pass `ownSurface`), so a fly-capable garrison
  standing on a 10-ft structure no longer "dominates" the ground below. It also
  requires a formed unit (`getOrganizationLevel > 0`).
- **Destination-space threat** (`computeThreatHexes` now takes
  `structures`/`templates`): each candidate hex is evaluated at **that hex's
  surface** (a grounded mover stepping onto a structure is threatened by
  hostiles up there) or at the mover's **flight elevation** when airborne;
  occupied hexes are skipped at the destination surface. `useOverlay`,
  `useMoveActions`, `ScenarioMap` (withdraw) and `routedRetreat` thread
  structures/templates.
- **Bullet-3 highlight:** a flyer's hex is drawn as a threat hex only when a
  unit hostile to the flyer is actually 1–10 ft under it (`hostileUnder`).
- **Heroes (threat only, no ZoC):** `heroThreatAgainst` now also reaches the
  **same hex ±10 ft** (up or down), in addition to the 6 adjacent hexes.
- **Alliances:** every alliance is hostile to every other (friendly↔neutral,
  enemy↔neutral, enemy↔friendly); same-alliance (incl. neutral↔neutral) is not.
- Docs: new `07` "Zone of control (universal rule)"; `08`/`09` aligned; player
  manual wording. Tests: `unitMorale`, `zocDisengage`, new `threatHexes.test.ts`.
  `tsc` clean, 907 tests pass, build clean. No migration.

## Record `map_effect_templates.permanent` (migration 115) + docs 101–114 backfill (2026-10-04)
**Files:** supabase/migrations/115_map_effect_template_permanent.sql (new), docs/dev/{02-schema-and-migrations,changelog}.md

- `EffectTemplate.permanent` (`mapEffectRow`/`mapEffectToRow`) was introduced in code
  (commit `a3e9253`, alongside migration 103 which only added `unit_templates.effects`)
  **without a migration** for its column — writes included `permanent` but no migration
  defined it. New idempotent **migration 115** adds
  `map_effect_templates.permanent boolean NOT NULL DEFAULT false`
  (`ADD COLUMN IF NOT EXISTS`), matching the code's default-false semantics.
  Applied to the live DB. No `apply_substeps` allowlist change (template-library
  column, not a unit field).
- `docs/dev/02`: the migration inventory stopped at 100; backfilled **101–114**
  (all confirmed applied) plus **115**, and extended the "verify applied" SQL to
  check the Phase-2 aerial/effect columns. Schema/docs-only — no code change.

## Scenario Statistics laid out in three troop/lv groups (2026-10-04)
**Files:** src/lib/battleStats.ts (+ test), src/components/ScenarioMap/ScenarioStatsModal.tsx, docs/dev/{08-combat,changelog}.md

- The statistics columns are now grouped into **Starting**, **Lost**, and
  **Kills**, each a troop/lv pair. Per unit: `introTroops / introLevels`
  (new `introLevels = introTroops × Lv`), `troopLost / levelsLost`, `kills /
  killLevels`; the alliance summary uses the matching `Σ` totals. The standalone
  `Lv` column is gone (level-points are folded into each pair). Group header +
  column separators added; `formatStatsText` mirrors it. `tsc` clean, tests pass,
  build clean. No migration.

## Grouped Scenario Statistics (alliance/team breakdown) (2026-10-04)
**Files:** src/lib/battleStats.ts (+ test), src/components/ScenarioMap/ScenarioStatsModal.tsx, docs/dev/{08-combat,changelog}.md

- The Scenario Statistics modal now groups by **alliance** (Friendly → Enemy →
  Neutral) with a summary row — `deployed · survived`, `Σtroops`,
  `Σlevels = Σ(introTroops × Lv)`, `ΣtroopLost`, `ΣlevelsLost`, `Σkills`,
  `ΣkillLevels` — and, within each alliance, by **team** (color chip; empty teams
  and an empty Neutral alliance are hidden).
- Per-unit columns: name, status, **troops at introduction**, Lv, **troop lost**,
  **levels lost** (= `troopLost × Lv`), **kills**, **kill levels**. `survived`
  counts only **Effective** units; losses are **gross** (from the log, healing does
  not reduce them).
- **`introTroopCount`** now snapshots each unit at the **end of its own alliance
  turn** (a mid-game reinforcement snapshots on its alliance's next turn end;
  fallback to the PLACE count, then max) — replacing the global Turn-1-start
  snapshot.
- `formatStatsText` (Share) mirrors the grouped layout. `tsc` clean, tests pass,
  build clean. No migration.

## Unified Charge!/Swoop! context entry; airborne detection fixed (2026-10-04)
**Files:** src/lib/{chargeStance.ts (+ test),flying.ts (+ test)}, src/components/ScenarioMap/{ContextMenu,ScenarioMap,useCombatActions,useOverlay}.tsx, docs/dev/{06-turn-system,08-combat,changelog}.md, docs/players/player-manual.md

- **Swoop! is now offered to flying units AND heroes in the air.** The two
  duplicated Charge!/Swoop! context-menu blocks are replaced by one entry whose
  stance comes from the new pure `chargeStanceFor({ unit, airborne, form,
  chargeEnabled })`: airborne flyer → `Swoop!`, grounded charge-capable unit →
  `Charge!`, otherwise nothing. Both call the same `charge` handler (they only
  set `isCharging`), so charge and swoop genuinely share code. The entry is no
  longer inside the `!unit.isHero` group, so flying heroes qualify.
- **Airborne means `elevation > surfaceAt(hex)`, not `elevation > 0`.** `ContextMenu`
  takes a new `isAirborne` prop (computed in `ScenarioMap` via
  `structureSurfaceAt`), so a flyer **standing on a structure** no longer shows
  Swoop! (and now correctly shows Charge! instead — the inverse `<= 0` gate is
  fixed). The same fix lands in `isSwooping(unit, surface = 0)`, threaded through
  `buildSwoopDropPlan` and the drag overlay, so a grounded flyer on a wall can't
  be treated as swooping.
- **Scenario setting renamed** (UI only; column stays `mounted_charge_enabled`):
  **"Mounted charge and airborne swoop"** — "When on, charge-capable units may
  use Charge! and airborne flyers may use Swoop!."
- `tsc` clean, tests pass, build clean. No migration.

## Universal attack-arc rule; structure arc gating; vertical flyer ZoC; rear threat ×2 (2026-10-04)
**Files:** src/lib/{wallCombat,structureCombat}.ts (+ tests), src/components/ScenarioMap/{ScenarioMap,useCombatActions}.tsx, src/lib/{unitMorale,zocDisengage,meleeFallback}.ts (+ tests), src/components/ScenarioMap/{mapGeometry,UnitTooltip}.tsx, docs/dev/{08-combat,09-morale-routing-pursuit,07-movement-economy,13-map-entities-terrain,changelog}.md, docs/players/player-manual.md

- **Structure melee is now arc-gated (the reported bug).** `wallAttackKind` /
  `hexStructureAttackKind` take the attacker's `facing`/formation and apply the
  universal rule: a unit on either side of a wall must **face it** (toward the
  opposite hex); a hex structure must lie in the attacker's permitted arc. Normal
  formations reach the **front ZoC** only; **Scattered/Hero** reach all around;
  **Routed** cannot strike. Ranged structure attacks are gated by `canRangedTarget`
  (`arcOfTarget`). `ScenarioMap` passes `formationsMap[...]` at `performWallAttack`
  /`performStructureAttack`/`canAttackWallEdge` (drag hint). Out-of-arc Shift-drops
  still route (identity gates unchanged) and report "cannot reach or face".
- **Unit melee unified with the rule.** Removed the redundant hard `isInFrontArc`
  check in `useCombatActions` that wrongly blocked Scattered units from
  all-around melee — the formation `melee_target_arcs` matrix (`canMeleeTarget`)
  is now the single gate, matching the AI planner.
- **Vertical flyer kill zone.** `isInKillZone(unit, hex, targetElevation)` gains a
  same-column clause: a flying unit/hero dominates the hex **1–10 ft directly
  below** it, facing-independent. Same-hex ground units (gap 0) are not a ZoC.
  Threaded through `calcEnemyThreats`, `heroThreatAgainst`, `canWeaponAttack`,
  `isInAnyHostileKillZone`, `imposesZocOn` (bypasses the front gate) /
  `hostilesLeftZoc`, `computeThreatHexes` (mover-elevation aware), and the combat
  kill-zone checks.
- **Rear threat ×2 restored (data-driven).** `calcEnemyThreats(..., form)` now
  scales each contributing threat by the subject's arc of the hostile via
  `getThreatMode(form, arc)` — `double_threat_arcs` (the two rear hexes) ×2,
  `threat_arcs` ×1. Applies to hero threat too. `computeEffectiveMoraleModifier`
  threads the formation; `UnitTooltip` passes it. The dormant
  `threat_arcs`/`double_threat_arcs` columns are live again.
- Tests updated/added (arc gating, vertical ZoC, rear doubling); `tsc` clean, 886
  tests pass, build clean. No migration.

## Elevation badge moved into `drawToken`; ft suffixes + structure HP label (2026-10-03)
**Files:** src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/components/shared/mapFeatureDraw.ts (+ test), docs/dev/{15-token-rendering,changelog}.md

- The unit elevation badge is now drawn **inside `drawToken`** (`drawElevationBadge`),
  in the token's facing-rotation scope (hero + unit branches), instead of
  axis-aligned in `useCanvasDraw` — so it **rotates with the token** and renders
  consistently across the live canvas, the screenshot renderer (which previously
  omitted it) and the preview. Skipped for attached heroes.
- Badge box **40% narrower** (`0.4 → 0.24` of the token width) and the text now
  reads `${elevation} ft`.
- Structure + ground-effect elevation badges also append `" ft"`.
- `structureBadges.hpText` is `HP: <hp>` (Scenario canvas + Map Editor badge).
- `tsc` clean, 880 tests pass, build clean. No migration.

## Ladder (edge `ignore_climb`) drawn at 50% scale (2026-10-03)
**Files:** src/lib/structureDraw.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/components/MapEditor/MapCanvas.tsx, src/components/StructureEditor/StructurePreview.tsx, docs/dev/changelog.md

- The trapezoid ladder was too wide/tall: `ladderPaths` now halves the
  perpendicular spread (height), rung lengths (width), and rail extensions, and
  the three renderers (live canvas, Map Editor, Structure preview) halve their
  stroke widths to match. No migration; tests pass.

## Structure-attack verbose line shows the attack count (2026-10-03)
**Files:** src/lib/verboseCombat.ts (+ test), docs/dev/{13-map-entities-terrain,changelog}.md

- The verbose unit/hero-vs-structure line now leads with the number of attacks,
  mirroring the unit-vs-unit `N attacks {…}` shape:
  `… · 4 attacks {1d8 vs DT 5: 3,5,7,6 → 3 over DT, 12 damage}`.
  `formatStructureAttackRolls` derives the count from `rolls.length` (the same
  `structureAttackCount` value passed to the resolver), so both edge-wall and hex
  attacks get it. `tsc` clean, tests pass. No migration.

## Kill-zone attack type + unified flyer/ground attack picker; auto-dive removed (2026-10-03)
**Files:** src/lib/meleeFallback.ts (+ test), src/components/ScenarioMap/{useCombatActions,useMoveActions,ScenarioMap}.tsx, src/components/ScenarioMap/{WeaponSelect,MountTargetChoice}.tsx, docs/dev/{18-map-structures,changelog}.md

- **Attack type is kill-zone-aware** (`attackKind`, new pure helper): at adjacency a
  RANGED weapon is used at point-blank unless the attacker stands in the target's
  kill zone (`isInKillZone(target, attacker.hex)`), where it falls back to melee
  (melee weapon / Fists). Symmetric for the defender (in the attacker's kill zone).
  A melee weapon beyond adjacency cannot reach. `handleAttackRequest` uses `attackKind`
  (errors "get within 10 ft to melee"); `performAttack`'s melee fallback is gated on
  the kill zone. Point-blank ranged still doesn't provoke retaliation (the engine's
  single `isRanged`; accepted).
- **The flyer auto-dive/climb prompt is removed** entirely — positioning into melee
  range is the player's job.
- **Unified drop-attack choice** (shared `WeaponSelect` + `MountTargetChoice`):
  - the flyer's `pendingElevation` modal always shows a weapon dropdown (all weapons,
    unreachable ones disabled) plus a mount/rider chooser (default **rider**) when the
    occupant rides one;
  - a hostile GROUND/airborne drop opens a `pendingAttackChoice` picker when >1 weapon
    can reach **or** the target carries a rider — otherwise it attacks directly.
  - Attack → `handleAttackRequest(id, targetId, { weaponIndex, mainTarget })`, so the
    mount/rider choice is folded into the same modal (no second prompt).
  - `canWeaponAttack` (new) drives the disabled state; `attackKind` + the ranged reach
    rule.
- `tsc` clean, 880 tests pass, build clean. No migration.

## Climb now honours the action/MP soft gate (2026-10-03)
**Files:** src/components/ScenarioMap/{useMoveActions,ScenarioMap,SoftEnforcementModals}.tsx, docs/dev/{18-map-structures,changelog}.md

- The climb action (`handleClimbMove`, up and down) used `computeMoveBudget`'s
  phantom pool as spendable budget with **no affordability check** — so a unit with
  0 actions could climb and silently drive `actionsAvailable` negative. It now runs
  the **same over-budget soft gate as a move**: `isMoveAffordable` /
  `isHeroMoveAffordable`; when unaffordable it raises the shared confirm
  (`pendingMove.climb` → `handleClimbMove(..., overBudget = true)`) with the red
  warning on confirm (MP/actions may go negative), cancel does nothing. A **partly**
  affordable climb (≥1 step within MP + remaining actions) is not over budget — it
  climbs the affordable steps and **hangs**, no prompt. The climb never hard-blocks.
- `PendingMove` gained an optional `climb: { originSurface }` tag; the modal title
  reads "Climb over budget?"; `handleClimbMove` is exposed and `confirmMove` resumes
  it. Reused the existing soft-enforcement machinery (no new budget helper).
- `tsc` clean, build clean. No migration.

## Descent off a height: Climb down / Drop / Cancel (2026-10-03)
**Files:** src/lib/flying.ts (+ test), src/components/ScenarioMap/{useMoveActions,ScenarioMap}.tsx, docs/{dev/{18-map-structures,outstanding,changelog},players/player-manual}.md

- Dropping a grounded unit onto an **adjacent lower** surface now opens a
  **Climb down / Drop / Cancel** modal (`pendingDescent`):
  - **Climb down** — `handleClimbMove` gains a descend branch (4 MP/10 ft, anchored
    at the origin surface; **hangs midway** if MP runs short and continues next
    action; stairs/`ignore_climb` → free; **mounted barred**).
  - **Drop** — a fall: `rollFallDamage` (`floor(ft/10)`d6, new pure helper;
    `feather_fall` → 0), refused on an occupied hex.
  - Both **provoke archer reactions** on completion and run the pursue gate (a
    raised origin never provokes).
- **Elevation changes are edge-only**: a non-adjacent move whose destination
  surface differs from the origin is refused ("move onto/off the edge first"). The
  in-place climb branch (`handleClimbMove`) is now bidirectional, so an in-progress
  descent can be cancelled by climbing back up.
- `tsc` clean, 874 tests pass. No migration.

## Fix: stepping off a raised surface lowers the unit's elevation (2026-10-03)
**Files:** src/components/ScenarioMap/{useMoveActions,ScenarioMap}.tsx, src/hooks/useGameEngine.ts, docs/dev/changelog.md

- A grounded unit moving onto a same-or-lower surface kept its old `elevation`,
  so a unit stepping off a wall/tower stayed at the higher height — a non-flyer
  "floating" at 20 ft with no fly points (and the move was then misread as
  airborne). The ground move now carries the destination surface as the unit's
  new elevation (`descendElev` = destination surface when it is ≤ the origin
  surface; ascending moves still route through the climb action, a flyer keeps
  its chosen altitude). Applied to the normal move, charge, free move, and the
  over-budget confirm; the attached hero follows. Descending is a normal paid
  step (no fall). No migration.

## Fix: climb-onto-hex wrote a hex without `s` (hex_s NOT NULL violation) (2026-10-03)
**Files:** src/components/ScenarioMap/useMoveActions.ts, docs/dev/changelog.md

- Completing/continuing a climb wrote the unit's `hex` from `parseClimbTo`, which
  returns only `{q,r}` — so the server mapped a NULL `hex_s` and the command was
  rejected (`null value in column "hex_s" of relation "units"`). `handleClimbMove`
  now rebuilds the full hex (with `s`) before the write, and the attached-hero
  follow step uses the unit's exact destination hex. No migration.

## Fix: edge `ignore_climb` (stairs) waives the dedicated climb action (2026-10-03)
**Files:** src/components/ScenarioMap/useMoveActions.ts, docs/dev/{18-map-structures,changelog}.md

- A structure edge carrying an `ignore_climb` modifier (stairs/ramp) already
  waived the climb cost for a normal crossing (`makeCostOfHex` →
  `structureClimbCostBetween`), but the **dedicated climb action**
  (`handleClimbMove`, used when a unit climbs onto an adjacent higher-surface hex
  such as a tower) bypassed that check and only honoured the mover's own
  `ignore_climb` effect — so a hero (or unit) still paid MP to climb a
  stair-edged tower. `handleClimbMove` now also checks the crossed edge's
  modifier (`structureWaivesClimb`) and makes the climb free. Descending (on the
  unit's own hex) is unaffected.
- `tsc` clean, 873 tests pass, build clean. No migration.

## Edge `ladder` decoration restored (migration 114) (2026-10-03)
**Files:** supabase/migrations/114_structure_ladder.sql, src/types/structure.ts, src/lib/{structureDraw,structureTemplates,mapStructures}.ts (+ tests), src/components/ScenarioMap/{useCanvasDraw,StructurePaintPanel,MapInfoTooltip}.tsx, src/components/StructureEditor/{StructureEditor,StructurePreview}.tsx, src/components/StructureEditModal.tsx, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, docs/dev/{18-map-structures,changelog}.md

- The trapezoid-ladder graphic (formerly the `stairs` boolean, retired in 113)
  is back as a standalone **`ladder` edge decoration** (pure visual, like
  battlement/barricade/sin wave). Authored in the Structure Editor + placed
  instance modal; drawn on the live map, the Structure Editor preview and the Map
  Editor. The live draw stays auto-oriented toward the higher surface and still
  fires for a structure carrying the `ignore_climb` effect, so migrated stairs
  keep their graphic.
- Geometry is shared via new `structureDraw.ladderPaths(a, b, higher)` returning
  `{ rungs, rails }` (SVG/canvas path strings). **Migration 114** adds
  `map_structure_templates.ladder` (default false) and backfills `true` where the
  modifiers already carry `ignore_climb`. **Apply 114 in Supabase.**
- The Structure Editor save is resilient to a pre-114 database: if the write
  reports a missing `ladder` column it retries without it and shows "apply
  migration 114", instead of hard-failing. The update path now also surfaces
  errors (previously swallowed).
- `tsc` clean, 873 tests pass. No engine changes.

## Damage Threshold is `>=` (a hit AT the DT lands) (2026-10-03)
**Files:** src/lib/{walls,wallCombat,structureCombat,verboseCombat}.ts (+ tests), docs/dev/{18-map-structures,13-map-entities-terrain,changelog}.md, docs/players/player-manual.md

- The Damage Threshold rule was `>` (a hit strictly above DT dealt damage; a hit
  **at** the DT was shrugged). Corrected to **`>=`**: a hit **at or above** `dt`
  deals full damage; only a hit **below** `dt` is deflected. Updated
  `applyWallDamage` (`damage < dt` deflects), the per-hit gates in
  `resolveWallAttack` / `resolveHexStructureAttack` (`r >= dt`), and the verbose
  formatter's "over DT" count. Tests + docs updated.
- `tsc` clean, tests pass. No migration.

## Verbose structure-attack damage rolls (2026-10-03)
**Files:** src/lib/{structureCombat,wallCombat,verboseCombat}.ts (+ tests), src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{13-map-entities-terrain,changelog}.md

- Structure attacks (edge walls + hex gates/towers) previously passed the plain
  summary as the verbose text, so verbose combat showed no dice. The resolvers
  now return each attack's raw damage roll (`rolls: number[]`), and the two
  `perform*Attack` paths build a separate verbose line via
  `formatStructureAttackRolls` — e.g. `{1d8 vs DT 5: 3,5,7 → 2 over DT, 12
  damage}` (sorted rolls, count meeting the DT, surviving total). Roll detail
  shows only under verbose combat; normal mode is unchanged.
- `tsc` clean, 864 tests pass. No migration.

## Seven playtest bug fixes: fly spawn, fearless rout, hit-test/tooltip, structure attacks, hero attach (2026-10-03)
**Files:** src/hooks/{useSupabaseSync,useGameEngine,useHexGrid}.ts, src/components/ScenarioMap/{routeUnit,ScenarioMap,ContextMenu,UnitEditorModal,SoftEnforcementModals,useMoveActions}.tsx, src/lib/{wallCombat,structureCombat}.ts (+ tests), docs/dev/{07-movement-economy,09-morale-routing-pursuit,13-map-entities-terrain,changelog}.md

- **Hero fly pool full at spawn:** `addUnitFromTemplate` now seeds
  `flySpeedAvailable` to `flySpeed` for heroes (0 for units), mirroring
  `movementPointsAvailable`, so a flying hero has its full aerial pool at turn 0
  (END_TURN already refreshed it).
- **Fearless never enters `Routed`:** `routeUnit` omits the formation change for
  `ignoreMoraleChecks` units (a downed fearless hero keeps its own formation, 0 HP
  still renders it as down); the GM paths refuse it too (`setRouting`, the
  context-menu "Rout Unit", and the unit editor's formation picker filters
  `Routed` for fearless units).
- **Double-click hit-test matches hover:** `useHexGrid` exposes `getUnitAtScreen`
  and `ScenarioMap.handleDoubleClick` now uses it (elevation/attachment-offset
  aware) instead of the hex-based `getUnitAt`, so the token under the cursor opens.
- **Tooltips close under any modal:** `ScenarioMap` clears
  `hoveredUnit`/`tooltipPos`/`infoHover` whenever any modal/dialog is open
  (`anyModalOpen` effect), and the canvas gained `onMouseLeave` (wired to a new
  `useHexGrid.handleMouseLeave`) so leaving the canvas also clears hover.
- **Out-of-range Shift-drop on a structure now reports:** the drop router uses
  identity-only gates (`canAttemptWallEdge`/`canAttemptStructure`) so an
  out-of-range Shift-drop reaches the attack and emits `cannot reach that
  structure/barrier` (or "wrong elevation") instead of silently moving. The
  reach-gated predicate is kept for the drag-overlay hint.
- **Structure attacks mirror unit combat:** `resolveWallAttack` /
  `resolveHexStructureAttack` take an `attacks` count (eligible attackers × weapon
  `numberOfAttacks`, plus a front-attached hero volley); DT gates **each hit** and
  the surviving hits are summed once. Still 1 action / 1 `attacksUsed` per command.
- **Hero attach / detach / swap:** attach now pays the host hex's **entry cost**
  (`makeCostOfHex`, ground pool; shortfall converts actions, over-budget
  soft-confirms) instead of a flat 1 MP — fixing the "5 action for a 1 MP attach"
  bug caused by the airborne pool being chosen from `elevation > 0`. Detach via
  drag-away already pays the destination hex. **Swap** (front↔back on a host) is
  now **free** (within-hex reposition); its conversion/over-budget prompts removed.
- `tsc` clean, 862 tests pass, build clean. No migration.

## `ignore_climb` + `feather_fall` effects; `stairs` retired (migration 113) (2026-10-03)
**Files:** src/lib/{effectTemplates,unitEffects,mapStructures,structureTemplates}.ts (+ tests), src/types/{gameProtocol,structure}.ts, src/components/ScenarioMap/{mapGeometry,useMoveActions,useOverlay,useReactionActions,routeUnit,useCanvasDraw,MapInfoTooltip,StructurePaintPanel}.tsx, src/components/EffectEditor/EffectModifierFields.tsx, src/components/StructureEditor/StructureEditor.tsx, src/components/StructureEditModal.tsx, src/components/MapEditor/MapEditor.tsx, supabase/migrations/113_retire_stairs.sql, docs/dev/{changelog,outstanding,18-map-structures}.md

- **Two new amount-less effect kinds** (no migration, jsonb): **`ignore_climb`**
  (unit / edge structure / ground zone — waives elevation/climb cost) and
  **`feather_fall`** (unit — ignores falling damage). Authorable wherever the
  shared `EffectModifierFields` appears (Effect/Unit/Structure editors, drop and
  instance modals); helpers `hasEffectKind` / `unitIgnoresClimb` / `unitHasFeatherFall`.
- **Climb wiring:** `structureClimbCostBetween` gains a `waiveClimb` mover flag and
  returns 0 when the crossed edge carries an `ignore_climb` modifier
  (`structureWaivesClimb`). `makeCostOfHex`/`makeBlockedEdge` thread `waiveClimb`
  from every mover call site (move, charge, reactions, overlay); `handleClimbMove`
  makes an ignoring unit's climb free (elevation bookkeeping intact).
- **Fall damage:** `routeUnit` (rout off a wall) and `confirmHeroFall` skip the
  damage when the faller has `feather_fall` (still lands/detaches).
- **`stairs` retired:** removed `stairs` from `StructureTemplate`/`StructureInstance`,
  the Structure Editor / placed-instance UI, the label lists, and
  `structureIsStairs`; the **trapezoid-ladder graphic is now drawn for any edge
  structure carrying `ignore_climb`**. Migration 113 backfills `stairs = true` →
  `{"kind":"ignore_climb"}` (templates + placed instances) and drops the column.
  **Apply 113 in Supabase.**
- `tsc` clean; 856 tests pass.

## Structure elevation — Phase 2b slice 7c: climbing combat + rout (2026-10-02)
**Files:** src/components/ScenarioMap/{routeUnit,useCombatActions}.ts(x), docs/dev/changelog.md

- **A climbing unit cannot retaliate** (both hands on the ladder/rope): `performAttack` suppresses the defender's retaliation when `target.climbTo`.
- **Attacks gated to the wall top:** `handleAttackRequest` rejects a climbing attacker unless it has reached the wall-top elevation AND the target is its `climbTo` occupant (the only wall attack). ZoC already needed same elevation (2b-6).
- **Rout while climbing:** `routeUnit` free-falls first (d6 per 10 ft down to `climbFallTo`, clearing `climbTo` + `elevation`), then the standard Routed-retreat picker runs. Combat passes the origin surface; magic defaults to ground.
- **Phase 2b complete** (7a–7c). `tsc` clean; 851 tests pass; build clean. No migration.

## Structure elevation — Phase 2b slice 7b: climb/hang movement (2026-10-02)
**Files:** src/lib/mapStructures.ts (+ test), src/components/ScenarioMap/{useMoveActions,useOverlay,ScenarioMap,mapGeometry}.tsx, src/hooks/useHexGrid.ts, docs/dev/changelog.md

- **Climb movement:** a grounded non-mounted unit dropped on an **adjacent higher-surface** hex climbs — `CLIMB_MP_PER_STEP` (4 MP / 10 ft) from the full move budget. Reaching the top with the target **free** → move onto it (`elevation` = surface); otherwise **hang** in the origin hex at the height reached (`climbTo` = target). **Mounted units cannot climb** (blocked in `makeBlockedEdge` + the routing).
- **Descend:** drop on the bottom of the unit's own hex → climb down at the same cost (no damage); landing on the origin surface is blocked when it's occupied → **hover at +10 ft** (still climbing). Linear movement (only up toward `climbTo` or down).
- **Routing:** `handleUnitMove` intercepts climbs; the overlay paints the up/down options; `useHexGrid` allows the same-hex "descend" drop; the `onAttack` wrapper turns a climb-below-top drop on the target's occupant into a climb (at/above the top it's a normal attack).
- Pure `climbPlan()` helper + tests. **851 tests pass; `tsc` clean; build clean.** No migration.

## Structure elevation — Phase 2b slice 7a: climb/hang data + offsets (2026-10-02)
**Files:** supabase/migrations/112_unit_climb_to.sql, src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, src/lib/flying.ts (+ test), src/components/ScenarioMap/useCanvasDraw.ts, src/hooks/useHexGrid.ts, docs/dev/changelog.md

- **Migration 112** (data only): `units.climb_to` text (target hex `"q,r"` being climbed toward; NULL = not climbing) + `unit_field_to_column('climbTo' -> 'climb_to')`. Unit type + `useSupabaseSync` row↔unit mapping. **Apply 112 in Supabase.**
- **Offset amendment:** `elevationOffset(elevation, hexSize, flyer, dir?)` now uses **constant** levels — a **non-flyer** (elevated ground unit / climber) = stage 1 (half hex), a **flyer** = stage 2 (full); no height scaling. `dir` overrides the NE default; new `hexDirection()`/`parseClimbTo()` helpers.
- **Climb rendering + hit-test:** a unit with `climbTo` offsets **toward its target hex** at stage-1 magnitude (instead of NE), in both `useCanvasDraw` and `useHexGrid`. No movement rules yet (7b).
- `tsc` clean; 850 tests pass; build clean.

## Structure elevation — Phase 2b slice 6: ZoC/pursue elevation, offsets, effect elevation (2026-10-02)
**Files:** src/components/ScenarioMap/{mapGeometry,useCombatActions,useCanvasDraw}.tsx, src/lib/{flying,zocDisengage}.ts (+ tests), src/hooks/useHexGrid.ts, docs/dev/changelog.md

- **ZoC does not cross elevation:** `computeThreatHexes` and `hostilesLeftZoc` now require the hostile at the mover's exact elevation, so a garrison ignores the ground below and a flyer ignores ground ZoC.
- **Pursue suppressed off a raised surface:** `performPursuits` skips when the vacated hex's surface > 0 (a garrison on a wall/worktop), since its entry cost is > 1.
- **Offsets:** `elevationOffset(elevation, hexSize, flyer)` — a **non-flyer** elevated token always uses the **10-ft (half-hex)** offset; a **flyer** uses half at 10 ft and the full offset at 20 ft+. Rendering (`useCanvasDraw`) and hit-testing (`useHexGrid`) pass `canFly`.
- **Effect elevation rendering:** effect artwork offsets like a token — level 1 (half) when the effect sits at the structure top, level 2 (full) + a ground shadow when above (= structure's badge hidden; already handled). The structure/effect badge is unchanged.
- Tests: ZoC-elevation (+ offset). 850 tests pass; `tsc` clean; build clean.

## Structure elevation — Phase 2b slice 5: ranged vertical rule (2026-10-02)
**Files:** src/components/ScenarioMap/useCombatActions.ts, src/lib/unitCombat.ts (+ test), docs/dev/changelog.md

- **Ranged vertical rule** (distance-side, weapons with `maxRange > 1`): each **10 ft of climb = +1 hex** of effective range; **shooting down never extends the horizontal cap**. Reach cap = `dist + upHex > maxRange + rangeBonus`.
- **Long-range band** uses the vertical-adjusted distance `max(1, dist + upHex − downHex)` vs `weapon.range` (`resolveCombatSequence` gains `rangedEffectiveDist`), so climbing can push a shot into disadvantage and shooting down can remove it. Weapon `range`/`maxRange` stats are never modified.
- **Melee** unchanged: horizontal adjacency with a vertical gap ≤ 10 ft (same-hex included; stacking makes it moot).
- Tests: climb→disadvantage and downhill→normal (2). 849 tests pass; `tsc` clean; build clean.

## Structure elevation — Phase 2b slice 4: flight blocking + stair graphic (2026-10-02)
**Files:** src/lib/{mapStructures,structureElevation.test}.ts, src/components/ScenarioMap/{useMoveActions,useOverlay,useCanvasDraw}.tsx, src/components/StructureEditor/StructureEditor.tsx, docs/dev/changelog.md

- **Flight blocking:** a structure hex whose TOP is above a flyer's height blocks it. `flightBlockedHexes(structures, templates, elevation, excludeKey?)` is folded into the fly occupancy for `handleUnitMove`, the drag overlay, and `flyerOccupyReach`, so the preview omits those hexes and the flyer routes around (or raises elevation). The **drop destination is excluded** so the elevation modal can clear it; `confirmElevation` then errors **"structure blocked flight passage"** if the chosen end elevation is still below the structure top.
- **Stair graphic (variant C finalized):** the temporary A/B/C preview is removed; a `stairs` edge now draws the **trapezoid ladder** (3 rungs short→long toward the higher hex, rails leaning against the rung ends and extruded past them), auto-oriented from the two adjacent surfaces, in `useCanvasDraw`.
- Tests: `flightBlockedHexes` (+ excludeKey). 847 tests pass; `tsc` clean; build clean.

## Structure elevation — Phase 2b slice 3: climb cost + stairs (2026-10-02)
**Files:** src/lib/{mapStructures,structureElevation.test}.ts, src/components/ScenarioMap/mapGeometry.ts, src/components/StructureEditor/StructureEditor.tsx, docs/dev/changelog.md

- **Climb cost = `height / 2.5` MP** (10 ft = 4, 20 ft = 8). `structureClimbCostBetween(from, to)` adds it in `makeCostOfHex`: a rise in the hex surface (climbing onto a hex structure top) and/or a **solid (door-less) edge wall's height**. Same-surface movement is unchanged (flat step); a passable (open/broken) door waives the surface climb; **`stairs` on the shared edge waives the whole climb** (both sides).
- Tests: `structureElevation.test.ts` (6) — climb amount, surface lookup, same-surface, stairs waiver, solid-wall climb. 846 tests pass.
- Stair preview: **C** is now a trapezoid ladder with the rails **extruded past the outer rungs**. `tsc` clean; build clean.

## Structure elevation — Phase 2b slice 2: dynamic ground + per-surface occupancy (2026-10-02)
**Files:** src/lib/{mapStructures,flying}.ts, src/components/ScenarioMap/{mapGeometry,useMoveActions,useOverlay,ScenarioMap}.tsx, src/hooks/useGameEngine.ts, docs/dev/changelog.md

- **`structureSurfaceAt(hex, structures, templates)`**: the walkable top-surface elevation at a hex (0 = bare ground). A garrison whose `elevation` equals the surface is **landed** (dynamic ground).
- **`movePoolMode(unit, endElevation, surface)`**: a move is a FLY move only when the origin or end elevation exceeds the surface; otherwise ground. `moveUnitRecorded` gains an `options.surface`; `handleUnitMove`/`useOverlay`/`confirmMove` compute the origin/destination surface and pass it. `pendingElevation` records `originSurface`/`endSurface`.
- **Per-surface occupancy**: `computeOccupiedHexes(units, excludeId, surface = 0)` now blocks only units at exactly that surface, so a platform garrison no longer blocks the ground beneath and garrisons block each other on their own surface. Default 0 preserves the bare-ground behaviour.
- Stair preview: dropped variant A; **C is now a trapezoid ladder** (rails leaning against the 3 bar ends), still shown beside B for the pick. `tsc` clean; 840 tests pass; build clean.

## Structure + effect elevation — Phase 2b slice 1: data, editors, badges (2026-10-02)
**Files:** supabase/migrations/111_structure_effect_elevation.sql, src/types/{structure,gameProtocol}.ts, src/lib/{structureTemplates,effectTemplates}.ts, src/components/{StructureEditor/StructureEditor,StructureEditModal,EffectEditor/EffectEditor}.tsx, src/components/ScenarioMap/{EffectFormModal,AddEffectModal,ScenarioMap,useCanvasDraw}.tsx, docs/dev/changelog.md

- **Migration 111** (rules pending): `map_structure_templates.elevation` (default 10) + `stairs` (edge, default false); `map_effect_templates.elevation` (default 0). Instances override per-key in the existing jsonb. **Apply 111 in Supabase.**
- **Types/mappers:** `StructureTemplate`/`Instance` carry `elevation`/`stairs`; `EffectTemplate`/`GroundEffect` carry `elevation`; `structureElevation(template, instance)`/`structureIsStairs` helpers; row↔object mappers updated.
- **Editors:** Structure Editor gains a **Surface elevation** block (height + edge `stairs`, with a **temporary A/B/C stair graphic preview**), the in-scenario `StructureEditModal` gains instance elevation/stairs, and the Effect editors (`EffectEditor`, `EffectFormModal`, `AddEffectModal`) expose effect elevation.
- **Display:** `useCanvasDraw` draws the structure elevation badge just under the hex's north vertex (0 = none) and a slightly-lower effect badge, hidden when it equals the structure's. No rule changes yet.
- `tsc` clean; 840 tests pass; build clean.

## Ground units can enter a hex beneath a flyer (2026-10-02)
**Files:** src/components/ScenarioMap/mapGeometry.ts, docs/dev/changelog.md

- `computeOccupiedHexes` now counts only **ground** units (`elevation <= 0`); airborne units occupy the air layer (`airOccupiedHexes`) and no longer block a ground move. Fixes a ground unit being told a hex beneath a flying unit was "out of reach". `tsc` clean; 840 tests pass; build clean. No migration.

## Hero attach requires equal elevation (2026-10-02)
**Files:** src/components/ScenarioMap/{ContextMenu,useMoveActions,useCombatActions}.tsx, docs/dev/changelog.md

- A hero can no longer attach to a unit at a **different elevation**: the drag-attach modal (`canAttach`), the context-menu target list, and the authoritative `handleAttachHero` gate all require `hero.elevation === target.elevation` (adjacency alone is not enough once within the old 10 ft tolerance). `tsc` clean; 840 tests pass; build clean. No migration.

## Non-flying hero falls when dismounting an airborne host (2026-10-02)
**Files:** src/components/ScenarioMap/{useMoveActions,ScenarioMap}.tsx, docs/dev/changelog.md

- Detaching a **non-flying** hero from an **airborne** host now prompts a fall: `"<hero> can't fly — dismounting from N ft … N×d6?"` (**Fall**/**Cancel**). On confirm the hero drops on its own (host's) hex to elevation 0, detaches, and takes `floor(feet/10)`d6 falling damage; if the hex below is occupied by a ground unit the dismount is refused. A **flying** hero is exempt and keeps the normal elevation modal. `pendingHeroFall`/`confirmHeroFall`/`cancelHeroFall` in `useMoveActions`; modal in `ScenarioMap`.
- `tsc` clean; 840 tests pass; build clean. No migration.

## Flying/air bug fixes: hero hitbox, attach rules, turn message, air draw order (2026-10-02)
**Files:** src/lib/hexGeometry.ts, src/lib/heroLayout.ts (new), src/hooks/useHexGrid.ts, src/components/ScenarioMap/{mapGeometry,useCanvasDraw,useMoveActions,useCombatActions}.tsx, src/components/TokenRenderer/drawToken.ts, docs/dev/changelog.md

- **Shared geometry refactor:** extracted pure `src/lib/hexGeometry.ts` (`HEX_SIZE`/`hexToPixel`/`pixelToHex`) and `src/lib/heroLayout.ts` (`TOKEN_WIDTH/HEIGHT`, `getHeroSquareSize`, `getAttachedHeroPos`). `mapGeometry`/`drawToken`/`useHexGrid` now share one source (and `mapGeometry` no longer imports `useHexGrid`, removing the cycle); existing importers keep working via re-exports.
- **Attached/rider hero hitbox follows the drawn token** (bug 1): the "Switch to hero" branch of `useHexGrid.getUnitAtScreen` now hit-tests the hero's displayed square (`getAttachedHeroPos` + the host's elevation offset) and the host token box — so a rider/front/back hero of a flying host is grabbed where it's rendered, not at the hex.
- **Attach rules** (bug 2): hero→unit front/back attach no longer blocked by the target being mounted; only the hero-on-hero **Ride** position requires that neither mount nor rider is already mounted (`isMountTarget` + `handleAttachHero`).
- **Flyer dropped on a turn-required hex** (bug 3) now reports `"<unit> must turn first (1 MP) to move to (q, r)"` (a move intent) instead of the melee out-of-range message; `flyerOccupyReach` returns `ok | needsTurn | blocked`.
- **Air draw order** (bug 7): `tokenDrawOrder` sorts tokens corpses-first then by **elevation ascending**, so an airborne unit stacked on a ground unit paints above it (live + screenshot passes).
- `tsc` clean; 840 tests pass; build clean. No migration.

## Viewport-bound floating UI (portal `Floating`) + draggable-modal clamp (2026-10-02)
**Files:** src/components/ScenarioMap/{Floating.tsx,useTooltipClamp.ts,ContextMenu,MessagesPanel,EffectsPanel,StructurePaintPanel,UnitTemplateTooltip,MapInfoTooltip,UnitTooltip,UnitEditorModal}.tsx, src/hooks/useHexGrid.ts, docs/dev/19-ui-panels-and-floating.md, docs/dev/README.md

- **New `Floating` primitive** (portal to `document.body`, `position: fixed`, measured viewport clamp, z-index): the single way tooltips/menus are positioned. Fixes the left-panel tooltips being trapped by `PanelsContainer`'s `backdrop-blur` (a `backdrop-filter` creates a containing block for `fixed` descendants) and clipped by its `overflow-hidden`.
- **Migrated every floating tooltip/menu** to it: map `UnitTooltip`/`MapInfoTooltip`, Unit-Selector `UnitTemplateTooltip`, Structure + Effect tab tooltips, the unit `ContextMenu` (measured + scroll cap), and the Messages menu. Removed all hand-rolled `Math.min(x, innerWidth − …)` clamps and hard-coded size constants; hover handlers now pass viewport (client) coords.
- **One positioning rule** (context menus included): open at `anchor + offset`, then slide up/left **only enough** so the bottom/right edge stays inside the viewport. There is **no flip above the anchor** — a tall menu near the bottom bottom-aligns; it is never thrown to the top.
- **UnitEditorModal** stays draggable but is now clamped by its **measured** size on mount, on every drag move, and on resize (no more hard-coded 640px centering → no cropped bottom).
- **Docs:** new `docs/dev/19-ui-panels-and-floating.md` documents the tab registry standard + the "always render floating UI through `Floating`" rule for future tabs. `tsc` clean; 840 tests pass; build clean. No migration.

## Fly movement pool + unified flyer drop (2026-10-02)
**Files:** src/lib/flying.ts (+ test), src/hooks/useGameEngine.ts, src/components/ScenarioMap/{useMoveActions,useCombatActions,useOverlay,ScenarioMap,UnitTooltip}.tsx, docs/dev/changelog.md

- **A real Fly pool** (`flySpeed` / `flySpeedAvailable`) now drives aerial movement, mirroring the ground economy (**1 action = 1 full fly pool**; fly max is raw `flySpeed`). The pool is chosen by origin/end elevation (`movePoolMode`): an airborne start or end is a FLY move, else GROUND. End-turn refreshes flyable **heroes to full**, **units to 0**. New pure helpers `movePoolMode`/`flyMax`/`moveBudgetUnit`/`passengerDrain` (+ tests).
- **Engine spends switch pools**: `moveUnitRecorded` writes `flySpeedAvailable` for fly moves and applies a **passive passenger drain** (`frac = used/hostFlyMax`; attached/rider ground MP ↓ `frac×passengerGroundMax`, plus the passenger's own fly pool ↓ `frac×passengerFlyMax`; never limits). `rotateUnit`, `changeFormation`, `attachHero`, `swapHeroPosition` spend from the fly pool while airborne. `endTurn` resets `flySpeedAvailable`.
- **Tooltip**: flyable units show **"Ground Move"** + **"Fly Move: flySpeedAvailable/flySpeed"**; others keep the single **"Move"** row.
- **Unified flyer drop modal**: dropping a fly-capable unit on a ground-occupied hex offers **Move** (hover above it, min 10 ft; friendly = Move only) plus **Swoop attack** (a declared Swoop on an enemy, now fly-pool funded) and **Range attack** (hostile, from the current hex). Empty-hex drops keep Move + elevation. Preview/budget follows the **origin** pool (`useOverlay`).
- **Withdraw while airborne is disabled** (no overlay hexes; a would-be withdraw drop shows "Cannot withdraw during flight.").
- `tsc` clean; 840 tests pass; build clean. No migration (`flySpeedAvailable` already mapped in 108).

## Swoop drop attack + melee-only free charge (2026-10-02)
**Files:** src/lib/flying.ts (+ test), src/components/ScenarioMap/{useCombatActions,ScenarioMap,useOverlay}.tsx, docs/dev/changelog.md

- **Swoop drop**: dropping an already-declared **Swoop** (`isCharging && elevation > 0`, new `isSwooping`) onto an **enemy ground** unit now offers a prompt — **Attack** = one atomic `ATTACK` command carrying the charge `MOVE` (hex + MP/action spend) + `ELEVATE` (dive to melee 10 ft) + `CHARGE` distance tick + the **free melee charge attack** (so undo never sees a half-moved state); **Cancel** = the normal attack from the current hex. The prompt only appears when the target hex is a legal forward-charge destination (charge wedge, no other flyer), the target is a different alliance and visible, and the total charge distance reaches a full charge. Attached heroes are excluded (the flyer drops alone). Over-budget/cap are soft-gated.
- **Charge free attack is MELEE-only** (land + swoop): `handleAttackRequest` only takes the free charge branch when `!isRangedThisAttack`; a charging unit's ranged attack rides the normal paid path and the charge stays active.
- **Same-hex melee allowed**: the attacker front-arc gate is skipped at `dist === 0`, so a swooping flyer hovering its target can strike (position/arc already resolve to `front`).
- `performAttack` gained a `prependSubSteps` option; `planSwoopDrop`/`performSwoopDrop` exported. Overlay paints the swoop-drop target amber. `tsc` clean; 836 tests pass; build clean. No migration.

## Fix: rider no longer caps the mount's movement preview (2026-09-30)
**Files:** src/components/ScenarioMap/useOverlay.ts, docs/dev/changelog.md

- **The drag overlay now lets a rider "ride free"**, matching the executed move: `useOverlay` skips the attached-hero co-constraint when the hero is a `'rider'`, so a mount (e.g. dragon, 8 MP) previews its full 8-hex reach instead of being clamped to the rider's smaller pool.
- `tsc` clean; 835 tests pass; build clean. No migration.

## Flyable units render troops as stars (2026-09-30)
**Files:** src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/useCombatActions.ts, docs/dev/changelog.md

- **Flyable units (`flySpeed > 0`) now render their troops as 5-point stars** instead of circles/triangles, sized to the same height as mounted triangles (`dotRadius × triangleHeightMultiplier`). Applies to both the map token and the spell-cast targeting preview (`SpellCastTokenSnapshot.flySpeed`).
- `tsc` clean; 835 tests pass; build clean. No migration.

## Rider sits due north, size-relative offset (2026-09-30)
**Files:** src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/{mapGeometry,useCanvasDraw}.tsx, docs/dev/changelog.md

- **The rider now renders due north of its mount**, its center at **90% of the mount's circle radius** (slight overlap), scaling with the mount's `sizeCategory` instead of a fixed pixel offset. Exported `getHeroSquareSize`; also fixed the screenshot path to pass the hero's `attachedPosition`.
- `tsc` clean; 835 tests pass; build clean. No migration.

## Hero tokens render as circles (2026-09-30)
**Files:** src/components/TokenRenderer/drawToken.ts, docs/dev/changelog.md

- **Hero tokens are now circles** instead of rounded squares, at the same dimension (diameter = the old square side). No content moved — team shape, hero image, HP bar, action badge, routed flag and name keep their positions. Removed the now-unused `roundedSquarePath` helper.
- `tsc` clean; 835 tests pass; build clean. No migration.

## Structure reach + leave-hero-behind (Phase 2) (2026-09-30)
**Files:** src/lib/flying.ts (+ test), src/components/ScenarioMap/{ScenarioMap,useMoveActions}.tsx, docs/dev/changelog.md

- **Structures reachable within 10 ft**: `canAttackStructure` / `canAttackWallEdge` now require the attacker within 10 ft of the structure's 10 ft height (`canReachStructure`), so a high flyer can't strike a ground structure.
- **Leave-hero-behind prompt**: on take-off, a non-flying attached hero too large to carry (`carryRule === 'leave'`) prompts "Leave it behind?" — confirming detaches the hero at the origin and the host takes off alone.
- `tsc` clean; 835 tests pass; build clean. No migration.

## Swoop (flying charge) — first pass (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{ContextMenu,useMoveActions}.tsx, src/lib/chargeOver.ts, docs/dev/changelog.md

- **Swoop!** context entry (flyers at elevation > 0) reuses the charge machinery: the charge move uses the air layer (over terrain/walls, air-occupied only), and a swooping charger only overruns another airborne target (`isChargeOverEligible` requires both at elevation > 0). Org-drop and double damage reuse `isCharging`.
- Note: dive-during-swoop and the "horizontal + vertical (10 ft = 1 hex)" charge-distance accumulation are pending refinements.
- `tsc` clean; 834 tests pass; build clean. No migration.

## Dive/climb attack for flyers (Phase 2) (2026-09-30)
**Files:** src/lib/flying.ts (+ test), src/components/ScenarioMap/{useCombatActions,ScenarioMap}.tsx, docs/dev/changelog.md

- **A flyer too high/low to melee now dives/climbs into reach.** When a flyer with a melee weapon targets a unit with a >10 ft vertical gap, `handleAttackRequest` prompts a dive/climb modal (`meleeElevationFor` picks the minimal elevation change); confirming runs an `ELEVATE` command then resumes the attack.
- `tsc` clean; 834 tests pass; build clean. No migration.

## Elevation drop-modal (Phase 2) (2026-09-30)
**Files:** src/hooks/useGameEngine.ts, src/components/ScenarioMap/{useMoveActions,ScenarioMap}.tsx, docs/dev/changelog.md

- **A flyable unit dropped on an empty hex now picks its destination elevation** via a slider modal (min 0, or 10 ft over a ground-occupied hex; max `current + hexes×10`; default current). The elevation change rides the MOVE command as an `ELEVATE` sub-step (one undo entry), auto-capping a formed flyer to Open Order and following a rider.
- `tsc` clean; 833 tests pass; build clean. No migration.

## ELEVATE command + flying formation cap (Phase 2) (2026-09-30)
**Files:** src/lib/commandLog.ts, src/lib/flying.ts (+ test), src/hooks/useGameEngine.ts, docs/dev/changelog.md

- **New `ELEVATE` command** (`elevateUnit` in `useGameEngine`): changes a unit's `elevation` (and a rider's, following its mount), command-logged/undoable. Taking off auto-caps a formed flyer to `Open Order` (`flyingFormationCap`).
- `tsc` clean; 833 tests pass; build clean. No migration.

## Flying module: consolidated helpers (Phase 2) (2026-09-30)
**Files:** src/lib/flying.ts (+ test), src/components/ScenarioMap/mapGeometry.ts, docs/dev/changelog.md

- **New `src/lib/flying.ts`** centralises the pure flying logic: `canFly`, `elevationGapFeet/Hexes`, `elevationOffset`, `airOccupiedHexes`, `maxElevationAfter` (free climb, 10 ft/hex), `elevationSliderRange` (min 0, or 10 ft over a ground-occupied hex), `carryRule` (fly/carry/leave), and `FLYING_MAX_FORMATION`. `mapGeometry` re-exports the moved helpers so existing importers are unchanged.
- `tsc` clean; 832 tests pass; build clean. No migration.

## Template fly speed (Phase 2, migration 109) (2026-09-30)
**Files:** supabase/migrations/109_unit_template_fly_speed.sql, src/types/gameProtocol.ts, src/lib/templateMappers.ts, src/hooks/useSupabaseSync.ts, src/components/UnitEditor.tsx, docs/dev/changelog.md

- **`flySpeed` is now authored on the template** (`unit_templates.fly_speed`, migration **109**), copied to each spawned unit (`spawn` reads `template.flySpeed ?? 0`), and editable in the **Unit Editor** next to Movement. The scenario **Unit Editor Modal** already exposes Elevation + Fly speed per placed unit.
- `tsc` clean; 824 tests pass; build clean. **Apply 109 in Supabase.**

## Space = air-only view (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{useCanvasDraw,ScenarioMap}.tsx, docs/dev/changelog.md

- **Space hides ground units** (air-only view) for air-to-air targeting, alongside the existing Shift (inspect — hide all) filter. Holding Space sets `hideGroundUnits`, which `useCanvasDraw` honors by skipping elevation-0 tokens.
- `tsc` clean; 824 tests pass; build clean. No migration.

## Flyer line-of-sight over structures (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/useCombatActions.ts, docs/dev/changelog.md

- **A flyer ignores the shoot-over-structure disadvantage**: `performAttack` skips structure blocking in `hasLineOfSight` when the attacker is at elevation > 0 (units still block the horizontal line).
- `tsc` clean; build clean. No migration.

## Air-layer movement (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{mapGeometry,useMoveActions,useOverlay}.tsx, docs/dev/changelog.md

- **Flyers move on a single air layer.** A unit at `elevation > 0` moves at flat 1 MP/hex and ignores terrain cost, walls/structures, org gates and ground-unit occupancy; it only collides with other elevated units (`airOccupiedHexes`, one flyer per hex). Wired into both the executed move (`useMoveActions.handleUnitMove`) and the drag overlay (`useOverlay`).
- `tsc` clean; 824 tests pass; build clean. No migration.

## Elevation threat / ZoC / pursue gating (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{mapGeometry,useCombatActions}.tsx, docs/dev/changelog.md

- **Kill zones only reach 10 ft vertically**: `computeThreatHexes` now skips any unit whose elevation is more than 10 ft from the mover — so a flyer ignores ground ZoC, and a flyer higher than 10 ft above the mover exerts none.
- **Flyers are never pursued**: `performPursuits` returns early for a mover at elevation > 0.
- `tsc` clean; 824 tests pass; build clean. No migration.

## Vertical attack reach (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{mapGeometry,useCombatActions}.tsx, docs/dev/changelog.md

- **Elevation now gates attacks**: each 10 ft of elevation counts as 1 hex for range (`effDist = hexDistance + |Δelevation|/10`), and **melee requires a vertical gap ≤ 10 ft** (plus horizontal adjacency). A ground unit therefore cannot melee a unit 20 ft up, and ranged reach accounts for the vertical gap.
- Added `elevationGapFeet` / `elevationGapHexes` helpers in `mapGeometry`.
- `tsc` clean; 824 tests pass; build clean. No migration.

## Elevation rendering: offset token + shadow + badge (Phase 2) (2026-09-30)
**Files:** src/components/ScenarioMap/{mapGeometry,useCanvasDraw,UnitEditorModal}.tsx, docs/dev/changelog.md

- **Elevated tokens render offset NE 45°** by `elevationOffset` (half a hex radius at 10 ft, full radius at 20 ft+), with a **shadow ellipse** on the ground hex and an **elevation badge** (feet) in the token's top-left. A rider follows its mount's elevation offset.
- **Unit editor**: added **Elevation (ft)** and **Fly speed** fields (under the movement row) so a unit's aerial stats can be set in-scenario.
- `tsc` clean; 824 tests pass; build clean. No migration.

## Elevation + fly speed fields (Phase 2, migration 108) (2026-09-30)
**Files:** supabase/migrations/108_unit_elevation_fly.sql, src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, docs/dev/changelog.md

- **Aerial data model**: `units.elevation` (feet, 10-ft steps, 0 = ground), `units.fly_speed` (max aerial pool; `> 0` = can fly), `units.fly_speed_available` (current aerial pool). Wired through the `unit_field_to_column` command-log mapping (migration **108**), the Supabase row mappers, and spawn defaults.
- `tsc` clean; 824 tests pass; build clean. **Apply 108 in Supabase.**

## Hero mount: per-pair split + mount-target gating (migration 107) (2026-09-30)
**Files:** supabase/migrations/107_unit_mount_split.sql, src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, src/components/ScenarioMap/{useCombatActions,useMoveActions,ContextMenu,UnitEditorModal}.tsx, docs/dev/changelog.md

- **Per-pair mount split** (`units.mount_split`, nullable `real`; migration **107**): a rider's value overrides the global `mount_main_attack_split` for that pair. Editable on the scenario map via the unit editor — a **"Mount split (main target)" slider** (5% steps) shown **under Weapons, above Effects**, only when the unit is a rider. `attachedDefenderHero` reads `rider.mountSplit ?? getSetting('mount_main_attack_split', 0.7)`.
- **Mount-target gating**: a hero that already has a cavalry mount (`mountId`/`mountName`) or is itself attached (`attachedToUnitId`) can no longer be ridden. Added to `isMountTarget`, the ContextMenu attachable set, and `handleAttachHero`.
- **Unit editor layout**: Level / Size / Visual scale / Heroic Inspiration moved up under Name/Image (above the HP row).
- `tsc` clean; 824 tests pass; build clean. **Apply 107 in Supabase.**

## Hero mount (Phase 1, part 3): rider movement economy (2026-09-30)
**Files:** src/components/ScenarioMap/useMoveActions.ts, src/hooks/useGameEngine.ts, docs/dev/changelog.md

- **A rider rides free.** `handleUnitMove` no longer treats a `'rider'` as a co-constraint: the mount's MP is the sole movement budget (`hopCap`/`heroAffordable`/charge over-budget skip the rider's MP). The rider's MP still drains proportionally to the mount's move (tracked for dismount/mount-death) but is never a limiting factor.
- **No action conversion for the rider.** `moveUnitRecorded` drains a rider's MP by the move cost (clamped at 0) without spending any rider action; front/back attached heroes keep the existing shared-cost behavior.
- `tsc` clean; 824 tests pass; build clean. No migration.

## Hero mount (Phase 1, part 2): mounted-pair targeting + attack split (2026-09-30)
**Files:** src/lib/unitCombat.ts, src/components/ScenarioMap/{useCombatActions,ScenarioMap}.tsx, supabase/migrations/106_mount_main_attack_split.sql, docs/dev/changelog.md

- **Attacking a mounted pair now prompts for the main target.** `handleAttackRequest` detects a `'rider'` on the target and opens a modal (Attack mount / Attack rider); the chosen main target takes the larger share of the volley.
- **Attack count split generalized** (`executeSplitAttacks`): the attached-hero share is now a parameter (normal `Math.round`), defaulting to the existing 30% front-hero split. A rider passes `share = riderIsMain ? mount_main_attack_split : 1 − mount_main_attack_split` (default 0.7), so the main target gets 70% and the other 30%.
- **`mount_main_attack_split`** is a global setting (migration **106**), overridable later per pair.
- `tsc` clean; 824 tests pass; build clean. **Apply 106 in Supabase.**

## Hero mount (Phase 1, part 1): rider position + attach gates + rendering (2026-09-30)
**Files:** .scratch/hero-mount/spec.md (new), src/types/gameProtocol.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{useMoveActions,mapGeometry,SoftEnforcementModals,ContextMenu,useCombatActions,ScenarioMap}.tsx, docs/dev/changelog.md

- **`attachedPosition` widened to `'front' | 'back' | 'rider'`** — a hero can now RIDE a larger same-team hero (`sizeCategory` strictly greater, size-based; no `isMount` flag). `attachHero`/`handleAttachHero`/the soft-enforcement pending types accept `'rider'`.
- **Attach gates relaxed**: `useCombatActions.canAttach` and `ContextMenu`'s attachable set now allow hero-on-hero when the target is larger; the inline attach modal offers **"Ride (mount)"** when the target is a hero, else Leader/Protected as before.
- **Rendering**: `getAttachedHeroPos` returns the host hex CENTER for `'rider'` (mounted on top) instead of the front/back vertex offset.
- `tsc` clean; 824 tests pass; build clean. No migration (text column).

## New magic area shape: line (5 ft-wide, length = magicDimension) (2026-09-30)
**Files:** src/lib/weaponParser.ts (+ test), src/components/ScenarioMap/MagicCastModal.tsx, src/components/WeaponEditor/WeaponFields.tsx, docs/dev/changelog.md

- **Added a `line` area shape** alongside circle/cube/cone. A line is **5 ft wide** (fixed) and its length is the weapon's `magicDimension` (so a 50 ft line = `magicDimension: 50`). `pointInArea`/`drawAreaShape` in the magic targeting modal now render a rotatable rectangle (`|length| ≤ rPx/2`, `|width| ≤ 5 ft`); the title is shape-aware (`radius`/`side`/`cone`/`line`). Authored via the existing `AREA_SHAPES` dropdown + persisted in the `shape` text column (no migration).
- `tsc` clean; tests green; build clean. No migration.

## Hidden units are fully non-interacting (2026-09-30)
**Files:** src/lib/{unitMorale,archerReaction}.ts (+ tests), src/components/ScenarioMap/{mapGeometry,useCombatActions}.ts, src/lib/neutralAlliance.test.ts, docs/dev/changelog.md

- **Hidden units no longer exert passive presence.** Added `hidden` to the central kill-zone predicate `isInKillZone`, to `calcEnemyThreats` (hidden heroes included), and to `computeThreatHexes` — so a hidden unit imposes no zone-of-control, no morale threat, and no movement block (red overlay / stop-in-ZoC / rout-retreat).
- **Hidden movers no longer trigger reactions.** `performPursuits` returns early for a hidden mover (no scatter/pursue, incl. the cornered path), and `findEligibleReactionArchers` returns `[]` for a hidden mover (no archer reaction shots).
- **Hidden units cannot attack.** `handleAttackRequest` rejects a hidden attacker with "is hidden — cannot attack" (placed after the attach chooser so friendly attach is unaffected).
- `tsc` clean; 824 tests pass; build clean. No migration.

## Fix: no spurious weapon-switch prompt on same-alliance targets (2026-09-30)
**Files:** src/components/ScenarioMap/useCombatActions.ts, docs/dev/changelog.md

- **Dropping a hero with a ranged magic weapon on a same-alliance unit no longer prompts "switch weapon".** The range-switch candidates are now filtered by `validateTargetAlliance`, so an offensive spell is only offered against a hostile target; against a same-alliance target the alliance gate reports "cannot attack — same alliance" directly (confirm previously switched then silently did nothing).
- Genuine out-of-range (hostile, no reaching weapon) and the hostile auto-switch/prompt paths are unchanged.
- `tsc` clean; build clean. No migration.

## WASD pan step is a global setting (migration 105) (2026-09-30)
**Files:** supabase/migrations/105_map_pan_step.sql, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md

- **The WASD panning granularity is now a game-wide setting** `map_pan_step` (screen px per keypress, default 6), read via `getSetting` on each keypress so an admin edit applies immediately. Added to the `admin_game_settings` seed (migration **105**) and the generic Settings modal picks it up automatically.
- `tsc` clean; build clean. No test change. **Apply 105 in Supabase.**

## WASD map panning + Q/E token rotation (2026-09-30)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md

- **WASD pans the map.** `useHexGrid` exposes `panBy(dx, dy)` (offsets `offsetX/offsetY` in screen px); a new always-on `keydown` effect in `ScenarioMap` maps `w/a/s/d` to a 60px step (key-repeat gives continuous panning), skipping when focus is in an input/textarea/select or contentEditable. Panning is not gated by `controlsLocked`, so it works in replay.
- **Q/E rotates the selected token.** Added a persistent `selectedUnit` state: left-click selects a token (click an empty hex or press `Escape` deselects). `Q` = anticlockwise, `E` = clockwise, via the existing `rotateUnit` (`ROTATE` command, MP cost unchanged), falling back to the old right-click `contextMenuUnit` and resolving to the live unit by id. Heroes and charging units remain excluded.
- `tsc` clean; 820 tests pass; build clean. No migration.

## Fix: max-range field in the weapon editor clobbered multi-digit edits (2026-09-30)
**Files:** src/components/WeaponEditor/WeaponFields.tsx, src/lib/{weaponParser,weaponMappers,meleeFallback}.ts (+ tests), docs/dev/changelog.md

- **Max range now edits correctly.** The field's `onChange` clamped every keystroke to `range` (`Math.max(value.range, v || value.range)`), so on a weapon with `range > 1` typing a multi-digit max range was mangled (e.g. "12" with range 4 became "42") and the field appeared to reset. It now accepts `Math.max(0, v)` while typing; the `maxRange >= range` invariant is still enforced at save time by `WeaponEditorModal.normalize` and `mapWeaponToRow`.
- **`Weapon.saveDC` is now required** (was optional) — consistent with `maxRange`/`savingThrow`; `FISTS_WEAPON` and the weapon-string tests carry the explicit `10`.
- `tsc` clean; 820 tests pass; build clean. No migration.

## Per-weapon save DC (migration 104) (2026-09-29)
**Files:** src/lib/{weaponParser,weaponMappers}.ts (+ tests), src/components/WeaponEditor/WeaponFields.tsx, src/hooks/useMagicCast.ts, supabase/migrations/104_weapon_save_dc.sql, docs/dev/changelog.md

- **Weapons now carry a save DC** (`Weapon.saveDC`, default 10), authored alongside the existing `onSaveHalfOrNeg` (1/2 vs Negate) and `savingThrow`. Added to the shared `WeaponFields` form (so the Weapon Editor page, the Add-Weapon modal, and the in-scenario Weapon Editor modal all expose a **Save DC** input), to the `unit_weapons` library (`save_dc` column, migration **104**), and to the `weaponString` CSV as a 16th field (backward-compatible — older strings default to 10).
- **Magic targeting now initializes its Save DC from the weapon** (`useMagicCast` reads `weapon.saveDC ?? 10` instead of the hardcoded 10); the modal's DC stepper is retained and simply starts at the weapon's value.
- `tsc` clean; 820 tests pass; build clean. **Apply 104 in Supabase.**

## Edge-wall attack-roll flags + inside-only modifier orientation (2026-09-29)
**Files:** src/lib/{walls,mapStructures,unitCombat}.ts (+ tests), src/lib/{effectTemplates,unitEffects}.ts, docs/dev/{18-map-structures.md,changelog.md}

- **Edge structures now apply their `advantage`/`disadvantage`/`grant_advantage`/`grant_disadvantage` modifiers in combat.** `WallFace` gains `meleeRoll`/`rangedRoll` (`walls.ts`), populated by `faceFromTemplate` (`mapStructures.ts`) and merged into the attacker/defender roll flags in `resolveCombatSequence` via `wallRollFlags` (mirrors `wallCoverAgainst`: melee = shared edge, ranged = the shot's entering edge). No migration — the flags derive from the existing template `modifiers` at wall-build time.
- **Modifiers are now oriented on the INSIDE only** (matches hex towers/zones): `ac` **and** the four roll flags attach to the inside face, never the outside. This fixes the pre-existing two-sided wall cover — the outside attacker no longer gains cover AC when the inside defender retaliates, and the outside unit gains no wall advantage/disadvantage. `wallCoverAgainst` itself is unchanged; emptying the outside face does the work.
- **Crossing-scoped**: the flags fire only when a wall actually separates the two hexes, so an inside unit attacking a flanker on the same side gains nothing.
- **Labels**: `advantage`/`disadvantage`/`grant_advantage`/`grant_disadvantage` → `Gain Advantage` / `Suffer Disadvantage` / `Grant Advantage` / `Grant Disadvantage` (enum unchanged), with matching catalog descriptions.
- `tsc` clean; full test suite green; build clean. No migration.

## `max_org_level_allowed` breaks formation at the crossing point (2026-09-29)
**Files:** src/lib/moveCost.ts (+ test), src/components/ScenarioMap/{mapGeometry,useOverlay,useMoveActions}.tsx, src/hooks/useGameEngine.ts, src/components/ScenarioMap/SoftEnforcementModals.tsx, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md

- **`max_org_level_allowed` no longer BLOCKS entry — it breaks the incoming formation at the exact crossing point.** `computeReachableMap` now tracks the formation as BFS state and, when a gate (`breakOnEntry`) is exceeded, breaks to `formationAtOrBelow` and rescales the movement budget (MP + hex-step cap) by the new `movement_multiplier` (Shield Wall/Phalanx ×0.5 → Open/Close ×1 → Scattered/Routed ×1.5). The result carries `finalFormation`; the executed move folds a chained `FORMATION` sub-step into the same command (atomic undo), and affordability uses the broken formation's maxMP.
- **Standing cap**: `handleChangeFormation` blocks a formation change whose org level exceeds `standingMaxOrg` on the unit's hex (hex structure + zone; edge structures are a one-time crossing gate, not a standing cap).
- `makeBlockedEdge` no longer hard-blocks on the org gate. The drag overlay (`useOverlay`) shares the same `breakOnEntry`/multiplier context as execution.
- **Follow-ups completed**: the break now also applies on the **free-move** path (`moveUnitFree`) and the **archer-reaction reposition** (`performReactionMove`); a **charge** is blocked by a `max_org_level_allowed` gate (`makeChargeBlockedEdge` now checks edge/hex/zone org gates).
- `tsc` clean; 811 tests pass; build clean. No migration.
- Note: a `max_org_level_allowed` gate only enforces while standing on a hex structure/zone, and on crossing an edge — an over-cap unit placed directly still can't *increase* formation above the cap.

## Rename `enter_org_max` → `max_org_level_allowed` + break/standing helpers (2026-09-29)
**Files:** src/types/gameProtocol.ts, src/lib/{effectTemplates,mapEffects,unitEffects,mapStructures,formationCost}.ts (+ tests), src/components/{ScenarioMap/ScenarioMap,ScenarioMap/mapGeometry,ScenarioMap/useMoveActions,ScenarioMap/useReactionActions,EffectEditor/EffectModifierFields,StructureEditor/StructureEditor}.tsx, docs/dev/changelog.md

- **Renamed the effect/modifier kind `enter_org_max` → `max_org_level_allowed`** (label "Max org level allowed"). `parseModifiers` + `normalizeGroundEffectKinds` map legacy `"enter_org_max"` data to the new identifier on read, so existing structure templates, effect templates, and scenario ground-effect zones keep working with no migration. `normalizeModifierKind` is the single alias point.
- **New pure helpers for the upcoming break behavior** (not wired yet): `formationCost.formationAtOrBelow(current, maxOrg)` (walk down Phalanx/Shield Wall → Close Order → Open Order → Scattered to the highest formation ≤ cap), `mapStructures.entryBreakFormation(from, to, currentFormation, …)` (the formation to break to on entry across the strictest edge/hex/zone gate, or null), and `mapStructures.standingMaxOrg(hex, …)` (the persistent cap while standing — hex structure + zone, ignoring edge structures).
- `tsc` clean; 808 tests pass; build clean. No migration.

## Fix: routed-unit tokens flicker/rotate on hover (async draw made synchronous) (2026-09-29)
**Files:** src/components/TokenRenderer/drawToken.ts, src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/changelog.md

- **Routed units no longer flicker/rotate to the wrong facing when hovering a unit.** The canvas draw path was async-but-un-awaited (`customDraw` awaited `drawToken`, which `await loadImage`'d inside its `ctx.save()/rotate()/restore()` scope for the routed white flag and archer button). Overlapping redraws (e.g. hover → overlay → tooltip) interleaved at those awaits, so a `ctx.restore()` popped the wrong `save()` and leaked one unit's facing rotation onto the remaining routed tokens.
- **The whole map draw path is now synchronous**: `drawToken`, `drawRoutedFlag`, `drawArcherReactionButton`, and `customDraw` use `getLoadedImage` (+ existing fallback glyphs) instead of `await loadImage`, so every `save()/restore()` is atomic and can't interleave. Uncached images draw the fallback and appear on the next frame once decoded. This also removes the ~28 per-frame microtask yields.
- `tsc` clean; 802 tests pass; build clean. No migration.

## Map render perf: static-layer caching + morale/troop-layout caches (2026-09-29)
**Files:** src/hooks/useHexGrid.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/components/TokenRenderer/drawToken.ts, docs/dev/changelog.md

- **Static map layer is pre-rendered to an offscreen canvas** (background image + hex grid) and only re-drawn when geometry/background change (zoom/pan/resize/grid-radius/background). Hover/overlay/unit/realtime updates now just `drawImage` that layer and redraw the dynamic overlay fills + tokens — removing the ~gridRadius² hex redraw (≈900 at radius 17) from every state change.
- **Per-unit effective morale is memoized** (`useMemo` keyed on units/alliances/formations) and looked up in the token loop instead of recomputing `computeEffectiveMoraleModifier` (O(n²)) every frame.
- **Troop scatter layout is cached** in `drawToken` (bounded 512-entry map keyed on seed + formation + size + zoom), so the deterministic dot layout isn't recomputed every frame.
- `tsc` clean; 802 tests pass; build clean. No migration.

## Tooltip: pending-hex-effect note + full AGR/MOR labels (2026-09-28)
**Files:** src/lib/{unitEffects,unitStats}.ts (+ tests), src/components/ScenarioMap/{UnitTooltip,UnitTemplateTooltip}.tsx, docs/dev/changelog.md

- **Reverts the previous "show unmaterialized AC in the tooltip"** — that showed a cover number combat doesn't apply until the zone membership materializes (next move / END_TURN), i.e. false advertising. `effectiveAc` is materialized-only again.
- **Instead the tooltip shows a plain yellow note** — `Hex effect will apply at end of turn` — whenever a unit stands on a hex effect whose membership hasn't materialized yet (`unitEffects.hasPendingZoneEffect`, any effect kind, not just AC).
- **AGR / MOR spelled out**: `Aggressiveness:` and `Morale:` in both the map unit tooltip and the unit-library preview tooltip.
- `tsc` clean; tests pass; build clean. No migration.

## Tooltip shows unmaterialized structure/zone AC underfoot (2026-09-28)
**Files:** src/lib/{unitEffects,unitStats}.ts (+ tests), src/components/ScenarioMap/{UnitTooltip,ScenarioMap}.tsx, docs/dev/changelog.md

- **A unit standing on a hex structure's `ac` zone now shows that cover in the tooltip immediately** — before this, the AC only appeared once the membership materialized (on the unit's next move / END_TURN), so a freshly placed structure (or a unit placed on one) looked like it granted nothing. New `unitEffects.coverAcBonusAt(unit, zones, isRanged)` folds the highest un-materialized underfoot `ac` zone into the cover max (mirrors `rangeBonusAt`); `unitStats.effectiveAc` takes an optional `zones` param, and `UnitTooltip`/`ScenarioMap` pass `effectiveZones` in. No double-count (a zone already represented by a membership is skipped).
- `tsc` clean; 803 tests pass; build clean. No migration.

## Cover AC unifies (max, never stacks) + tooltip breakdown (2026-09-28)
**Files:** src/lib/{unitEffects,unitStats,unitCombat}.ts (+ tests), src/components/ScenarioMap/{useCombatActions,useReactionActions,UnitTooltip}.tsx, docs/dev/changelog.md

- **Cover AC now takes the HIGHEST instead of stacking.** A defender's AC is three layers: BASE (`baselineAc` shield, 360°, minus two-handed/routing drop) + COVER (the max of formation AC, zone/hex-structure AC, and edge-wall AC) + BUFF (direct unit `ac` effects like Haste, which still sum on top). A Shield Wall behind a tower behind a wall no longer produces +10 ranged — the best cover wins.
- **`effectAcBonus` split** into `coverAcBonus` (MAX of zone-sourced `ac`, i.e. `zoneHex` memberships — hex structures + painted ground zones) and `directAcBonus` (SUM of direct `ac` effects). `unitStats.effectiveAc` now takes an optional `wallCover` param and maxes cover; `resolveCombatSequence` passes `wallCoverAgainst` into it instead of adding after. Direction rules kept: formation cover is front/flank (rear = 0), zone cover is 360°, wall cover is directional (melee **and** ranged).
- **Tooltip AC line** now shows `melee+N: X, [Range+N: Y]. [rear+N: Z]` (the `+N` is cover+effect over the shield-adjusted base), collapsing to `AC: N` when melee/ranged/rear are equal. Wall cover is not in the tooltip (per-attack, directional) — it still appears in verbose combat/reaction messages.
- `tsc` clean; 798 tests pass; build clean. No migration.

## Pursuit AGR roll now logged (2026-09-28)
**Files:** src/lib/pursuit.ts (+ test), src/components/ScenarioMap/useCombatActions.ts, docs/dev/changelog.md

- **The pursuit aggression roll is now visible in the message log.** `selectPursuer` records each candidate's `d10` vs `aggressiveness` (`failedAgr` + `pursuerRoll`), and `performPursuits` prints a plain line per outcome: `X passes AGR (3 ≤ 6) and pursues Y` / `X AGR failed (7 > 6) — does not pursue`. The existing "held in line by … Commanding Presence" line is unchanged; the cornered (no-roll) path is unchanged.
- `tsc` clean; tests pass; build clean. No migration.

## Free Move auto-off countdown (2026-09-28)
**Files:** src/components/ScenarioMap/{ScenarioMap,TopBar}.tsx, docs/dev/changelog.md

- **Free Move now auto-disables 1 minute after the GM explicitly turns it ON** (`FREE_MOVE_AUTO_OFF_MS = 60_000`), fixing the recurring "forgot to turn it off" mid-session problem. Only an explicit GM toggle arms the timer — the Turn-0 `free_move: true` default stays permanent (no timer on scenario load / realtime sync). On expiry it flips `free_move` false via `updateScenarioField` and logs a message.
- **Countdown shown in the TopBar** button: `Free Move: ON (0:42)` counts down once armed; it clears on manual OFF, auto-off, End Turn, or unmount. Toggling OFF cancels the timer.
- `tsc` clean; 791 tests pass; build clean. No migration.

## Retaliation cap auto-suppresses instead of pausing (2026-09-28)
**Files:** src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap}.tsx, docs/dev/changelog.md

- **A retaliator at the 5-attack cap now simply forfeits its retaliation** — no `PendingRetaliationCap` pause/modal. When the retaliator's `attacksUsed >= unitAttackCap()`, `performAttack` directly calls `suppressRetaliation(..., atCap=true)` and continues (works symmetrically whether the retaliator is the defender or the attacker-as-retaliator, and in simultaneous-reach exchanges).
- **Removed the dead retaliation-cap machinery**: the `AttackStash`/`stashed` resume pattern, `PendingRetaliationCap` (interface + modal + `confirmRetaliationAllow`/`confirmRetaliationSuppress`), and the over-cap "retaliated past the cap" red message.
- Hero behavior unchanged (the defender's front hero never retaliates; the attacker's front hero still joins). The attacker's own `PendingAttackCap` ("attack past your cap?") prompt is kept.
- `tsc` clean; 791 tests pass; build clean. No migration.

## Hero threat: 360°, sized, attachment-aware (2026-09-28)
**Files:** src/lib/unitMorale.ts (+ test), src/components/ScenarioMap/UnitTooltip.tsx, docs/dev/09-morale-routing-pursuit.md, docs/players/player-manual.md, docs/dev/changelog.md

- **Heroes now exert threat (they previously pressed morale only from their front kill zone, and no ZoC).** A **lone** hero threatens every adjacent hex (**360°**) — a single token has no fixed facing. A **front-attached** hero threatens only through its host's kill zone; a **protected (back-attached)** hero (`isProtectedHero`) exerts nothing. A hero of **Large size or smaller** (`sizeCategory ≤ 200`) exerts **half** its threat rating (`exertedThreatRating` + `HERO_HALF_THREAT_MAX_SIZE`), bigger heroes exert full. `calcEnemyThreats` routes heroes through the new `heroThreatAgainst`.
- **The hero's own tooltip "Threat:" row** now shows the halved (exerted) rating via `exertedThreatRating`; the morale-factors threat formula label changed from "kill-zone" to "threat".
- Units are unchanged (front-arc kill zone, no rear ×2 — the old directional/rear-×2 model removed in `02bc7d9` stays removed); ZoC (`computeThreatHexes`/`imposesZocOn`) still excludes heroes; the AGR threat penalty still uses the target's kill zone.
- `tsc` clean; 784+ tests pass; build clean. No migration.

## Attached hero follows host on every hex move + rout stay/move prompt (2026-09-28)
**Files:** src/lib/heroAttachment.ts (+ test), src/components/ScenarioMap/{useMoveActions,useCombatActions,useReactionActions,ScenarioMap}.tsx, docs/dev/changelog.md

- **Fixed: attached hero could no longer detach by moving away after its host moved through a non-drag path.** The hero is drawn at the host's hex (`getAttachedHeroPos`) but grab/visibility/reachability all key off the hero's own `hex`, so any host hex change that didn't propagate left the hero un-grabbable at its rendered position. New `src/lib/heroAttachment.ts` (`findAttachedHero` / `heroRideMoveStep` / `heroDetachStep`) and the four stale paths — **withdraw**, **pursuer step**, **archer reaction move**, and the **routed retreat** — now carry the hero's hex along in the same command.
- **Rout with an attached hero now prompts the hero owner (DM as backup).** The rout retreat card gains an "Attached hero" section with **Move together** (default) / **Stay behind**: move rides the hero to the retreat hex; stay detaches it (`attachedToUnitId`/`attachedPosition` → null) so it holds at the vacated hex. Shown to whoever already orchestrates the rout (owner primary, DM only when no non-GM participant controls the team — attachment already enforces `hero.team === host.team`).
- `tsc` clean; 784 tests pass; build clean. No migration.

## "Forced stop" modifier + cleaner modifier labels (2026-09-27)
**Files:** src/lib/effectTemplates.ts (+ test), src/types/gameProtocol.ts, src/lib/unitEffects.ts, src/hooks/useGameEngine.ts, src/components/EffectEditor/EffectModifierFields.tsx, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/changelog.md

- **New `forced_stop` modifier** (flag, zone/structure only): a unit that ENTERS a hex carrying a `forced_stop` zone/structure has all remaining `actionsAvailable` and `movementPointsAvailable` consumed (`moveUnitRecorded` folds it into the MOVE sub-step; a message notes the halt). Selectable in the Effect and Structure editors; droppable as a zone effect.
- **Modifier labels**: dropped the `Zone:` / `Zone/structure:` prefixes for consistency (`Damage on entry`, `Max org level to enter`, `Weapon range +/-`); the `entry` KIND_OPTION now uses the shared label too.
- `tsc` clean; 780 tests pass; build clean. No migration.

## Unit-template inherited effects + permanent effect flag + save advantage/disadvantage (2026-09-27)
**Files:** src/types/gameProtocol.ts, src/lib/{effectTemplates,unitEffects,spellDamage,templateMappers}.ts (+ tests), src/components/{UnitEditor,EffectEditor/EffectEditor,EffectEditor/EffectModifierFields,ScenarioMap/ScenarioMap,ScenarioMap/EffectsPanel,ScenarioMap/EffectFormModal,ScenarioMap/useCastActions}.tsx, src/hooks/useSupabaseSync.ts, supabase/migrations/103_unit_template_effects.sql, docs/dev/changelog.md

- **Unit templates now carry `effects`** (migration 103 adds `unit_templates.effects`). The Unit Editor gains an "Inherited effects" modifier list (shared `EffectModifierFields`); at spawn `addUnitFromTemplate` expands each modifier into a **permanent** `UnitEffect` via `expandInheritedEffects`, materializing `movement`/`morale` stat deltas onto the spawned unit.
- **`permanent` is a first-class effect flag**: `UnitEffect.permanent` + `EffectTemplate.permanent` + a "Permanent — never ticks or expires" checkbox in the Effect Editor and the pre-apply form; `computeEndTurnEffects` skips permanent unit effects (like permanent zones). The flag round-trips through `units.effects` jsonb.
- **`save_advantage` / `save_disadvantage` modifiers** (flag kinds): `saveRollFlags(unit)` + advantage/disadvantage handling in `unitEffects.troopSaveTotal` (effect/zone saves) and `spellDamage.resolveSpellDamage` (area spells, via a new `saveMode` param fed from `useCastActions`); available in the Effect and Structure editors and droppable as unit/zone effects.
- `tsc` clean; 780 tests pass; build clean. **Apply 103 in Supabase.**

## Line-of-sight structures + barricade/sin-wave edge decorations (2026-09-27)
**Files:** src/lib/{lineOfSight,structureDraw,structureTemplates}.ts (+ tests), src/types/structure.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions,useCanvasDraw,MapInfoTooltip,StructurePaintPanel}.tsx, src/components/MapEditor/{MapCanvas,MapEditor}.tsx, src/components/StructureEditor/{StructureEditor,StructurePreview}.tsx, supabase/migrations/102_edge_decorations.sql, docs/dev/changelog.md

- **Structures now block ranged line of sight.** `lineOfSight.structuresBlockingLine` treats any non-decorative structure (`maxHp > 0`) on the shot line — an edge structure on a crossed edge, or a hex structure strictly between the endpoints — as an obstacle, turning the shot into an indirect shot (disadvantage). Decorative structures (`maxHp = 0`) are ignored. Wired into normal ranged attacks, archer reaction shots and `hasLineOfSight`.
- **Edge decorations reworked** (migration 102): the "archer's spikes" flag is renamed to **barricade** (a line of ✕ marks) and a new **sin wave** (magical) edge is added. Both are centred ON the edge (they affect both in and out) and draw no thick base segment — just the marks; the battlement keeps its outside-face crenellation and base line. New `structureDraw.crossMarksPath` / `sineWavePath`; rendering, the Structure Editor (checkboxes + preview) and all tooltip/label summaries updated. `tsc` clean; 774 tests pass; build clean. **Apply 102 in Supabase.**

## Fixes: MP marker cap (map editor), effect scope validation, tint strength, structure terrain-cost display (2026-09-27)
**Files:** src/lib/effectTemplates.ts (+ test), src/components/EffectEditor/EffectEditor.tsx, src/components/ScenarioMap/{useCanvasDraw,ScenarioMap}.tsx, src/components/MapEditor/MapCanvas.tsx, docs/dev/changelog.md

- **MP-cost marker cap now applies in the Map Editor** (was missing the `× zoom` term, so it stayed a constant 33 px).
- **Effect Editor blocks mixing unit-only and zone-only modifiers** (`movement`/`hp_borrow` + `entry`/`mp_cost`/`enter_org_max`) via `modifierScopeConflict`, so a template can't be authored that errors on every drop.
- **Ground-effect hex tint halved** (0.30 → 0.15) in both canvases so terrain stays visible underneath.
- **Structure "Terrain cost" modifiers now show**: `zoneMpCosts` and the on-board MP label use `effectiveZones` (painted zones + hex-structure-expanded zones), and the Map Editor adds `structureZones` into its MP label, so a structure's `mp_cost`/`mp_foot_in` both render the `foot/mounted` number.
- `tsc` clean; 768 tests pass; build clean. No migration.

## Effect scope enforcement, terrain-cost = replacement, MP-marker cap + unit effect list (2026-09-27)
**Files:** src/lib/{effectTemplates,mapGeometry}.ts (+ tests), src/components/ScenarioMap/{ScenarioMap,EffectFormModal,AddEffectModal,UnitEditorModal,useCanvasDraw}.tsx, src/components/EffectEditor/EffectModifierFields.tsx, src/components/MapEditor/MapCanvas.tsx, docs/dev/changelog.md

- **Effect scope is now enforced on drop/apply**: a template's `scope` (`unit`/`zone`/`both`) rides the drop form, and `applyUnitDrop` rejects `zone`-scoped effects while `applyZoneDrop` rejects `unit`-scoped ones. `handleEffectDrop` routes hex-only effects to a zone (rejecting on a unit **unless Shift is held**), and unit-only effects reject on an empty hex. `AddEffectModal` hides the irrelevant Apply/Place button by scope.
- **"Terrain cost" is a replacement, not an offset.** `mp_cost` ("Terrain cost (hex)") now sets a hex's MP directly (`mpCostOverrides`): `4` = 4 MP, highest wins across multiple zones, clamped 0..9, `1` = default (dropped). `zoneMpCosts` uses it and `hexMpLabelAt` takes the max of multiple terrain-cost zones — so movement and the on-board number finally agree.
- **Modifier labels disambiguated**: `movement` → "Movement points" (unit stat), `mp_cost` → "Terrain cost (hex)"; `modifierSummary` prints `movement points +N` / `terrain cost +N`.
- **`applyZoneDrop` no longer logs a false "Placed …"** when every modifier was skipped.
- **MP-cost marker capped** at 1/3 of the hex's rendered height (both canvases).
- **Edit-unit modal gained an Effects list** (own, non-zone effects) with Edit / Remove, wired to the shared `EffectFormModal` and `removeEffect` (command-logged/undoable).
- `tsc` clean; 766 tests pass; build clean. No migration.

## MP-cost label styling, destroyed-structure badges, and shared feature rendering (2026-09-27)
**Files:** src/components/shared/mapFeatureDraw.ts (+ test), src/components/ScenarioMap/{ScenarioMap,useCanvasDraw}.tsx, src/components/MapEditor/{MapCanvas,MapEditor}.tsx, src/components/StructureEditModal.tsx, src/lib/structureCombat.test.ts, docs/dev/changelog.md

- **MP-cost number is now prominent and grey**: the scenario map prints it at `39px` in grey (`#9ca3af`); the Map Editor gained the same `foot/mounted` label (authored `hexEffects` expanded via `expandHexEffects`), sized ~1/3 of a hex.
- **Destroyed semantics split by anchor**: an **edge** structure at `hp <= 0` is **removed** (combat already did; the edit modal now routes an edge save with HP ≤ 0 to Remove). A **hex** structure at `hp <= 0` **stays** and shows a grey `✕` badge (`performStructureAttack` no longer nulls the instance on destroy — it keeps `hp: 0`). Decorative structures (`maxHp = 0`) remain untargetable and badge-less.
- **Shared feature-render module** (`mapFeatureDraw.ts`): `structureBadges` (HP/door/destroyed decision), `strokeFillText`, and `fillHexPath` now back both `useCanvasDraw` and `MapCanvas`, so the badge + MP label logic is written once.
- **Edit modal always shows HP · Max HP · Door**: read-only Max HP plus an always-visible Door HP input (seeded from the effective door value); `gate open` stays door-gated.
- `tsc` clean; 761 tests pass; build clean. No migration.

## Structure/effect editing, batch removal + command-log structures; terrain costs folded into MP (2026-09-26)
**Files:** src/lib/{mapStructures,mapGeometry,mapEntities}.ts (+ tests), src/components/ScenarioMap/{ScenarioMap,useCanvasDraw,LeftPanel,StructurePaintPanel,EffectsPaintPanel}.tsx, src/components/{StructureEditModal,MapEditor/MapEditor,MapEditor/MapCanvas}.tsx, supabase/migrations/101_remove_terrain_costs.sql, docs/dev/{13,18,changelog}.md

- **Structures ride the command log.** Structure placement/removal/edit (GM brush + Shift + double-click instance editor) now go through `execute('STRUCTURE', …)` (`placeStructureCommand`/`editStructureCommand`/`removeStructureCommand`) instead of a direct `map_data` write, so they are undoable and appear in replay. The door toggle and combat damage already used `STRUCTURE`; `persistMapData` no longer writes `structures` for the brush path (it still snapshots them on map assign/clear).
- **Consistent edit gesture + easier removal.** `StructureEditModal` gains a **Remove** button and an **"Effects on this hex…"** link (DM). Editing a hex's ground effects is now **Shift + double-click** (matching structure edit; the unit editor stays double-click), opening a *persistent* per-hex list with Edit / Clone / Remove per zone plus **Remove all**, which stays open after each remove. The right-click "Effects at hex" menu keeps Move up/down + Drop Effect (no longer closes after a drop) and links into the full editor.
- **Terrain cost removed; MP cost is structure/effect.** The standalone painted MP-cost layer (`maps.terrain_costs` / `map_data.terrainCosts`, the Map Editor "Movement cost" tab and the scenario Movement brush) is deleted (migration 101 drops the column and strips the key). A hex's MP cost now comes only from a hex structure's entry MP (`mp_foot_in`/`mp_mounted_in`) or a `mp_cost` ground zone.
- **The rule (quoted):** *"Hex MP cost = the **higher** of every source that applies to that hex, computed **per locomotion**: a hex structure's entry MP (`mp_foot_in` / `mp_mounted_in`) and the summed `mp_cost` of any ground zones there. A **negative** value is a hard block — that locomotion may not cross (`X`). An open/broken door **waives** the structure's MP. Edge-structure faces are directional and apply per-edge (they replace the hex cost when crossed, they do not max with it). The map prints `foot/mounted` only when either differs from base (1): a number, `X` for blocked, `-` for no change."* `makeCostOfHex` implements the "higher of the two"; `mapGeometry.hexMpLabelAt` + `useCanvasDraw` render the `foot/mounted` badge.
- `tsc` clean; 756 tests pass; build clean. **Apply 101 in Supabase.**

## Fix: mode-scoped `ac` modifiers stack (melee + ranged) and keep their mode (2026-09-21)
**Files:** src/lib/unitEffects.ts (+ test), docs/dev/changelog.md

- A structure with two `ac` modifiers (`mode:'melee'` +2 and `mode:'ranged'` +5) applied only the first, and the melee `+2` leaked onto ranged AC. Two causes in the zone/effect engine:
  1. **Same-kind stacking** collapsed both `ac` entries into one membership. The stacking identity is now `kind` **AND** `mode` (`sameStackKey`), so `ac (melee)` and `ac (ranged)` coexist as separate memberships (`applyEffectChanges` + both `computeZoneReconcile`/`computeEndTurnEffects` membership paths).
  2. **Zone memberships dropped `mode`/`direction`.** The membership now carries them, so `effectAcBonus` scopes correctly (melee `+2` → melee only, ranged `+5` → ranged only).
- `tsc` clean; 743 tests pass; build clean. No migration.

## AC is a derived aura (melee / ranged / rear) (2026-09-21)
**Files:** src/lib/{unitEffects,unitStats}.ts (+ tests), src/components/ScenarioMap/{useCombatActions,useMoveActions}.tsx, src/hooks/useGameEngine.ts, docs/dev/changelog.md

- **`ac` effects are now DERIVED, not materialized into `currentAc`.** `currentAc` stays the shield-adjusted base (`baselineAc − shieldPenalty`); `unitEffects.isStatEffect('ac')` → false and `statFieldOf('ac')` → null, so an `ac` effect/ground-zone/structure modifier creates a membership but writes no stat field.
- **New `unitEffects.effectAcBonus(unit, isRanged)`** sums `ac` deltas from the unit's effects (incl. zone memberships): flat/no `mode` → both, `mode:'melee'` → melee only, `mode:'ranged'` → ranged only.
- **`unitStats.effectiveAc(unit, formation, direction, isRanged)`** adds that bonus on top of `baselineAc + formationAc − shieldPenalty`. This is the single AC source used by the unit tooltip (melee/ranged/rear), combat (`unitCombat`), verbose combat, the AI planner and reaction shots — so entering a structure (or Bless/zone `ac`) now correctly raises AC **and** affects the roll. Heroes' AC paths add `effectAcBonus` too.
- Removed the now-unneeded weapon-switch "rebase the ac effect" logic (also fixes a latent bug where a **zone** `ac` bonus was dropped from `currentAc` on weapon switch).
- Fix: entering a wooden gate tower (or any structure with an `ac` modifier) now updates the unit's AC in tooltip inspection and combat.
- `tsc` clean; 742 tests pass; build clean. No migration.

## Structure doors: instance-relative state, open/broken cost, control + pass-through (2026-09-21)
**Files:** src/lib/{mapStructures,moveCost}.ts (+ tests), src/components/{StructureEditModal,MapEditor/MapCanvas,ScenarioMap/MapInfoTooltip,ScenarioMap/useCanvasDraw,ScenarioMap/useMoveActions,ScenarioMap/useOverlay,ScenarioMap/useReactionActions,ScenarioMap/ScenarioMap}.ts(x), docs/dev/{18,changelog}.md

- **Instance-relative door state** (`mapStructures.structureDoorState`) fixes the damage loophole: damage drops `door_hp` AND `hp` together, so `noDoor = doorNow >= hpNow` (equality survives equal damage). `hasDoor`/`intact`/`openOrBroken` derive from the instance, not the template. Display badges/tooltips use it (`open` / `door N` / `broken`, no badge when `noDoor`).
- **Crossing cost**: open/broken door → **base** (hex entry = base hex MP; edge = destination/inside hex MP, i.e. the wall face cost is omitted). No door / intact door → **structure MP** (`mp_*`; `null` → base). Doors still never *block*.
- **Pass-through**: a hex structure with a door that is **open/broken** may be **traversed (not stopped on)** even when occupied, while `hpNow > 0` — `computeReachableMap` gained a `passThrough` set (`doorPassThroughHexes`), wired into `useMoveActions`/`useOverlay`/`useReactionActions`. No stacking otherwise. Edges unaffected.
- **Door control** (dynamic, own-turn, command-logged): the DM always; otherwise the owner of the unit on the **door hex** (hex = the structure hex; edge = the **inside** hex), gated by `canToggleStructureDoor` + `canControlUnit`, and only for an **intact** door. The toggle is a `STRUCTURE` command sub-step (undo/realtime). Non-GM Shift + double-click opens a **restricted modal** (door Open/Close only); DM keeps the full editor. Map Editor stays DM/authoring-only.
- `tsc` clean; 740 tests pass; build clean. No migration.

## Unified passage rule: doors never gate movement (hex or edge) (2026-09-21)
**Files:** src/lib/{walls,mapStructures}.ts (+ tests), src/components/ScenarioMap/mapGeometry.ts, docs/dev/{18,changelog}.md

- **Edges now mirror hex: a door never gates movement.** `walls.isBlockedEdge` dropped the `doorHp > 0 && !open` check; `mapGeometry.makeChargeBlockedEdge` dropped the door-standing check. The unified decision tree is **a negative `mp_*` (per locomotion) is the only movement gate** (hex: `structureHexBlocked`; edge: `isBlockedEdge`), plus a `block` face (magic walls) and occupancy. A wall is crossed by paying its face MP (replace); `door_hp` is only a damageable pool. *"If a unit can pay the structure's MP and the hex is not occupied, it may enter — a closed door (`0 < door_hp < max_hp`) is NOT a gate for hex structures; passage is governed by the structure MP, not the base hex MP. Nothing blocks an enemy from climbing on/in to an unguarded structure."*
- Fixes: a goblin in a hostile ZoC trying to cross a wall (face MP 4, `door_hp == max_hp`) was rejected as "out of reach" — the wall's standing door blocked the edge regardless of MP. It now crosses by paying 4 MP.
- `door_hp` remains a damageable pool for combat/badges (edge door-first resolution unchanged). `tsc` clean; 734 tests pass; build clean. No migration.

## Hex structures: doors never gate entry (2026-09-21)
**Files:** src/lib/mapStructures.ts (+ test), docs/dev/{18,changelog}.md

- A hex structure no longer blocks entry on a door. Rule: *"If a unit can pay the structure's MP and the hex is not occupied, it may enter — a closed door (`0 < door_hp < max_hp`) is NOT a gate for hex structures; passage is governed by the structure MP, not the base hex MP. Nothing blocks an enemy from climbing on/in to an unguarded structure."* `structureHexBlocked` now returns true **only** for a negative `mp_*_in` (hard block, e.g. the seeded mounted `-1`); occupancy still excludes the hex, and the entry cost is the structure's `mp_*_in` (replacing terrain; `NULL` falls back to base). Previously a blank/default door (`door_hp == max_hp`) blocked while showing no door badge — hence "can't enter an unguarded structure".
- **Edge** structures are unchanged: their door still gates **crossing** (`structuresToWalls` → `isBlockedEdge`); walls must be destroyed, distinct doors breached.
- `door_hp` remains a damageable pool for combat/badges. `tsc` clean; 734 tests pass; build clean. No migration.

## Range auras apply immediately + central modifier labels (2026-09-21)
**Files:** src/lib/{effectTemplates,unitEffects}.ts (+ tests), src/components/ScenarioMap/{useCombatActions,useReactionActions,useOverlay,MapInfoTooltip,StructurePaintPanel}.ts(x), src/components/{StructureEditor/StructureEditor,EffectEditor/EffectEditor,MapEditor/MapEditor}.tsx, docs/dev/changelog.md

- **Range auras apply before a move.** Structure `range` reaches combat via a zone membership, which is only materialized on move / END_TURN — so a unit standing on a watch tower (or a structure edited to add `range`) showed no bonus until it moved. New `unitEffects.rangeBonusAt(unit, zones)` = persisted `effectRangeBonus` **plus** any `range` zone underfoot not yet materialized (deduped by zone key, so no double-count). Used in `useCombatActions` (attacker/defender bonus + hard range cap, ranged-only), `useReactionActions` (eligibility/reach/gates), and — the visible bug — **`useOverlay`**: range rings, the hovered-target colour and the reaction-mode archer rings now include the bonus.
- **Central `modifierSummary`** (`effectTemplates.ts`): one label implementation for every list/tooltip/summary — `(mode)` only for mode-honouring kinds (so `range` never prints `(melee)`), `/in`·`/out` for `block_attacks`, signed flat amounts (`range +2`, `ac -1`), dice strings kept as-is (`dot 1d6`), `enter_org_max ≤1`, `heal` suffix. Replaced the ad-hoc formatters in `MapInfoTooltip` (modifier line + zone `EffectInfo`), `StructurePaintPanel` hover tooltip, `MapEditor` structure tooltip, and the Structure/Effect editor summaries.
- `tsc` clean; 734 tests pass; `next build` clean. No migration.

## Map Editor: panels fill to bottom, notes as hover tooltips, Shift+double-click structure edit (2026-09-21)
**Files:** src/components/StructureEditModal.tsx (moved), src/components/ScenarioMap/ScenarioMap.tsx, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, docs/dev/changelog.md

- **Moved** `StructureEditModal` from `ScenarioMap/` to the shared **`src/components/`** so the Scenario Map and Map Editor always use the same instance editor.
- **Map Editor panels fill to the bottom**: the tab body is now `flex-1 min-h-0 flex flex-col`; the Structures and Effects lists are `flex-1 min-h-0 overflow-y-auto` (dropped `max-h-56`/`max-h-72`); Image/Movement scroll normally. Top Maps list stays capped.
- **Notes → hover tooltips**: the static instruction/legend paragraphs are gone (movement legend, `Armed: …`, effect notes). Hovering a Structures/Effects row shows an info tooltip with the tab's **instruction note appended at the bottom**; hovering the Movement panel shows the note. Mirrors the scenario-map hover pattern.
- **Edit placed structures via Shift + double-click** (like the scenario map): the Structures tab's lower selected-instance editor is removed; `MapCanvas` gained an `onDoubleClick` that (with Shift) resolves the hex/edge structure and opens the shared `StructureEditModal` (keyed `patchStructureAt` → autosave). Painting is suppressed while Shift is held so the gesture is purely edit/inspect.
- `tsc` clean; 728 tests pass; `next build` clean. No migration.

## Fix: save reverted values in Effect Editor; shared refresh+reselect (2026-09-21)
**Files:** src/lib/librarySelection.ts (new) + test, src/components/EffectEditor/EffectEditor.tsx, src/components/StructureEditor/StructureEditor.tsx, src/components/WeaponEditor/WeaponEditor.tsx, docs/dev/changelog.md

- **Effect Editor save bug.** `save()` did `await load()` (which only `setList`), then `list.find(id)` — but `list` was the stale render-closure value, so `select(found)` re-selected the **pre-edit** row and reverted the draft (all fields: name/color/scope/layer/image/duration/modifiers). The DB write was correct; a second Save then persisted the reverted draft. Insert path was unaffected (id absent from the stale list → fetched fresh).
- **Shared helper** `refreshAndReselect(load, id, idOf)` (`src/lib/librarySelection.ts`): `load()` now returns the freshly mapped list (and still sets state) and the editor reselects by id from that fresh list — never from stale state. Applied to **EffectEditor, StructureEditor, WeaponEditor**. `UnitEditor`/`ShipEditor` already reselected from the save response (`mapTemplate(result[0])` / `mapShipTemplateRow(fresh)`) so they had no stale-list bug and were left unchanged.
- `tsc` clean; 728 tests pass; `next build` clean.

## Scenario "Map Feature" tab: no arm toggle, pan-safe, preview border (2026-09-21)
**Files:** src/components/ScenarioMap/{LeftPanel,StructurePaintPanel,ScenarioMap}.tsx, src/hooks/useHexGrid.ts, src/components/StructureEditor/{StructurePreview,StructureEditor}.tsx, docs/dev/changelog.md

- Renamed the tab **id + label to `map-feature` / "Map Feature"**.
- **Middle-mouse pan no longer drops a feature.** `useHexGrid.handleMouseDown` set `mouseDownTarget = 'hex'` for button 1, so the release fired `onHexClick` and painted the armed MP-cost pen / structure. Button 1 now sets `'none'`, plus a `panMovedRef` guard suppresses the click after a real pan.
- **Removed the "enable structure tools" arm.** Selecting a structure palette arms painting directly (like the terrain pen / effects); **terrain pen and structure palette are now mutually exclusive** (picking one clears the other).
- **Structure Editor preview honours `hexBorder`**: the centre hex's thick outline is skipped in `StructurePreview` when the template has it off.
- `tsc` clean; 725 tests pass; `next build` clean.

## Structure door-badge fix + hex-border toggle (migration 100) (2026-09-21)
**Files:** supabase/migrations/100_structure_hex_border.sql (new), src/types/structure.ts, src/lib/structureTemplates.ts (+ test), src/components/ScenarioMap/{useCanvasDraw,MapInfoTooltip,StructureEditModal}.ts(x), src/components/MapEditor/{MapCanvas,MapEditor}.tsx, src/components/StructureEditor/StructureEditor.tsx, docs/dev/{02,changelog}.md

- **No "door" badge when the door isn't a distinct pool.** `structureHasDoor(t)` is true only for `0 < door_hp < max_hp`; a door equal to `max_hp` (or null) means "no separate door", so the map badge, `MapInfoTooltip`, `StructureEditModal` door field/open toggle and the Map Editor structure panel all hide it. (A wall's `door_hp == max_hp` now reads as no door on the board.)
- **Per-template `hex_border` toggle** (migration **100**, default true): hex structures can skip the thick black hex outline for decorative hexes. Drawn in `useCanvasDraw` + `MapCanvas`, authored via a checkbox in the Structure Editor. **Apply 100 in Supabase.**
- `tsc` clean; 725 tests pass; `next build` clean.

## Scenario left panel: Features tab + hover tooltips (2026-09-21)
**Files:** src/components/ScenarioMap/{LeftPanel,StructurePaintPanel,EffectsPanel}.tsx, docs/dev/changelog.md

- Renamed the left-panel **"Movement" tab to "Features"** (terrain MP pen + structure brush).
- Removed the selected-structure editor from the lower half of that tab (the only split list+editor panel, unlike the other single-list tabs). Editing a placed structure stays on the canvas via **Shift + double-click** (`StructureEditModal`); right-click removes, clicking a placed edge flips its battlement.
- **Hover tooltips** in the Unit-Selector style now carry the info instead: structure templates show anchor, in/out foot+mounted MP (block), HP/DT/door, cover AC and other modifiers; effect cards show scope, duration and the full modifier list.
- `tsc` clean; 723 tests pass; `next build` clean.

## block_attacks + hex-structure→zone unification; ranged-only range; editor action bar (2026-09-21)
**Files:** src/lib/{effectTemplates,unitEffects,mapStructures,mapEffects,attackBlock(new)}.ts (+ tests), src/types/gameProtocol.ts, src/hooks/useSupabaseSync.ts, src/components/EffectEditor/{EffectEditor,EffectModifierFields}.tsx, src/components/{StructureEditor/StructureEditor,UnitEditor,ShipEditor/ShipEditor,WeaponEditor/WeaponEditor}.tsx, src/components/ScenarioMap/{ScenarioMap,useCombatActions,useReactionActions}.ts(x), docs/dev/changelog.md, AGENTS.md

- **New `block_attacks` modifier** (amount-less; two sub-states `mode: melee|ranged` and `direction: in|out|both`). A **hard** block: blocked attacks can't be selected and an attempt errors; the DM lifts it by removing the effect. Blocks attacks **into and/or out of** a unit, a hex (ground zone or hex structure), and, on an **edge wall/gate, attacks *through* the edge only** (destroyed structure → block gone). Healing exempt; AoE magic casts (`useCastActions`) are **not** blocked. Gate lives in `src/lib/attackBlock.ts` (`attacksBlocked`), wired into `useCombatActions.handleAttackRequest` and `useReactionActions.handleReactionAttack` (AI not wired — it lacks structures).
- **Hex structures now run through the one ground-effect engine**: `mapStructures.structureZones` expands every hex structure's `modifiers` into permanent `GroundEffect`s; ScenarioMap derives `effectiveZones = painted zones + structureZones` and feeds it to `syncZoneEffects`, the movement/combat/reaction hooks and the overlay. Edge structures stay on the edge path (their effects are per-crossing). The bespoke `structureRangeBonus` consumers were removed to avoid double-counting range (now via zone membership).
- **`range` modifier applies to RANGED weapons only** (`maxRange > 1`); a melee weapon gains no reach (`useCombatActions` attack + hard-cap + hero profile).
- **Library editors unified to Save / Clone / Delete** in a persistent bottom-of-middle action bar (`UnitEditor`, `ShipEditor`, `EffectEditor`, `StructureEditor`, `WeaponEditor`); left-panel **New** stays; `Save As`/`Cancel` removed. Map Editor out of scope.
- `tsc` clean; 723 tests pass; `next build` clean. No DB migration (all inside existing jsonb `modifiers`).

## Effects/modifiers: one canonical `dice` amount (delta removed) (2026-09-21)
**Files:** src/lib/{effectTemplates,unitEffects,mapStructures,mapEffects}.ts (+ tests), src/types/gameProtocol.ts, src/hooks/{useGameEngine,useSupabaseSync}.ts, src/components/ScenarioMap/{ScenarioMap,MapInfoTooltip,UnitTooltip,AddEffectModal,EffectFormModal,StructureEditModal,useMoveActions,useCombatActions}.tsx, src/components/EffectEditor/{EffectEditor,EffectModifierFields}.tsx, src/components/StructureEditor/StructureEditor.tsx, supabase/migrations/099_structure_template_rework.sql, docs/dev/changelog.md

- **`delta` is gone.** `EffectModifier`, `UnitEffect` and `GroundEffect` now carry the amount in a single string `dice` — a plain number (`"2"`, `"-1"`) for flat stat/aura amounts or dice (`"2d6+2"`) for rolled damage/heal. Absent for amount-less flag kinds. This removes the dual `dice`/`delta` representation that left the effect/structure editor amount box blank and that `useSupabaseSync.parseEffects` silently dropped on reload (dice lost → fell back to 0).
- **Helpers**: `modifierAmount(dice)` = the flat/signed value (stat + aura consumers), `isDiceAmount(dice)` = has ≥1 die (per-troop rolls vs a flat once), `effectAmount`/`rollDice` unchanged.
- **Backward compatible**: `parseModifiers` and `parseEffects` normalize a legacy numeric `delta` into `dice` on read, so existing `effect_templates` rows and `units.effects`/`ground_data` jsonb keep working with no data migration.
- **Editors**: `+ Add modifier` seeds `dice: "1"`; the shared `EffectModifierFields` amount box reads/writes `dice` (dice or a flat number). Summaries/tooltips read `dice`.
- Migration 099 presets now store `dice` (e.g. `{"kind":"ac","dice":"2","mode":"melee"}`). `tsc` clean; 708 tests pass; `next build` clean.

## Structure template rework + movement pooling (migration 099) (2026-09-21)
**Files:** supabase/migrations/099_structure_template_rework.sql (new), src/types/structure.ts, src/lib/{effectTemplates,structureTemplates,mapStructures,walls,wallCombat,structureCombat,moveCost}.ts (+ tests), src/components/ScenarioMap/{mapGeometry,useOverlay,useMoveActions,useReactionActions,ScenarioMap,StructurePaintPanel,StructureEditModal(new),MapInfoTooltip,LeftPanel,useCanvasDraw,useHexGrid}.ts(x), src/components/{MapEditor/MapEditor,MapEditor/MapCanvas,StructureEditor/StructureEditor,StructureEditor/StructurePreview,EffectEditor/EffectModifierFields}.tsx, docs/dev/{02,07,18,changelog}.md, AGENTS.md

- **Migration 099 reworks `map_structure_templates`**: the authored A/B faces and `hex_move_cost` are replaced by direction-relative, locomotion-aware `mp_foot_in/out` + `mp_mounted_in/out` (MP REPLACES terrain; `_in` = outside→inside, `_out` = inside→outside; hex uses `_in`; `NULL` = terrain; **negative = hard block**, bypassed by free move and the DM). Durability is **two pools damaged simultaneously**: `door_hp` gates passage (`0` = passable) and `max_hp` gates modifiers (`<= 0` = instance removed); `door_hp` defaults to `max_hp`, `0 <= door_hp <= max_hp`; `open` waives the door gate.
- **One modifier list** with an optional `mode: 'melee' | 'ranged'` (absent = both) on `ac` / `advantage` / `disadvantage` / `grant_advantage` / `grant_disadvantage` — cover AC is now `ac` modifiers. `range` and `enter_org_max` ignore `mode`. The shared `EffectModifierFields` row shows a compact `Both / Melee / Ranged` dropdown (Effect + Structure editors).
- **Charge rule**: *"any hex with MP cost 2+ will disable charge"* (`makeChargeBlockedEdge` — edges and hex entry).
- **In-scenario instance editor**: **Shift + double-click** a placed structure opens `StructureEditModal` (HP, door HP, gate open, outside side, and the instance's modifier override, seeded from the template).
- **Movement Option 2**: evaluation pools every remaining action as the MP budget while the hex-step cap stays at one pool (`computeReachableMap` gained a `hopCap` argument) — an expensive single step is selectable without extending normal one-move reach; the overlay/reaction/AI share the rule. Execution already pooled (`applyMoveCost`).
- **Data**: 099 wipes every placed instance (`maps.structures`, `scenarios.map_data.structures`) and reseeds the 9 presets in the new shape. `tsc --noEmit` clean; 707 tests pass; `next build` clean. **Apply 099 in Supabase.**

## Consistent table naming — subsystem prefixes (migration 098) (2026-09-21)
**Files:** supabase/migrations/098_table_renames.sql (new), src/lib/{templateMappers,templateMappers.test,settingsCache,formationCache,weaponMappers,unitStats,mapEffects,scenarioPermissions,turnState,commandLog}.ts, src/components/{UnitEditor,WeaponEditorModal,SettingsModal,Lobby,ImagePickerModal}.tsx, src/components/EffectEditor/EffectEditor.tsx, src/components/MapEditor/MapEditor.tsx, src/components/WeaponEditor/WeaponEditor.tsx, src/components/ScenarioMap/{ScenarioMap,UnitSelector,UnitEditorModal,AiPanel,UndoDebugPanel,PlayerPanel,AddEffectModal,EffectsPanel,routeUnit}.tsx, src/hooks/{useProfile,useScenarioCapabilities,useTeamAlliances,useReplay,useCommandLogRows,useGameEngine,useSupabaseSync}.ts, src/types/gameProtocol.ts, docs/dev/{README,01,02,03,04,05,06,08,10,11,12,13,14,16,17,outstanding,changelog}.md, AGENTS.md

- **Migration 098 renames tables onto a subsystem-prefixed scheme** (zero data/behaviour change): `user_*` identity, `admin_*` global access/audit/settings, `scenario_*` per-scenario runtime, `unit_*` land-unit system + lookups, `map_*` maps/effects, `ship_*` Spelljammer. The four formerly-confusing names become: `user_profile` (identity), `admin_role_access_rights` (global role→capability matrix), `admin_role_changes` (audit), `user_profile_last_change` (admin view). Full old→new mapping in `docs/dev/02`.
- **Rebinds**: PostgreSQL stores function bodies as text, so every function bound to a renamed table is recreated with new names (`handle_new_user`, `set_player_role`, `user_has_access`, `scenario_role_has_access`, `apply_substeps`, `execute_command`, `undo_commands`, `redo_commands`, `undo_state`, `live_top_chain`, `newest_deleted_batch`, `seed_friendly_team_alliances`, `request_scenario_deletion`, `clear_scenario_deletion_request`). Views bind by OID, so `profile_access` is merely `ALTER VIEW … RENAME`. Ends with `NOTIFY pgrst, 'reload schema'`.
- **Client sweep**: every `.from()`, realtime `table:` filter, embedded select key (`races`/`armors`/`mounts` → `unit_*`) and mapper row key updated. `templateMappers` reads `row.unit_races`/`row.unit_armors`/`row.unit_mounts`.
- **Ordering**: apply pending migrations **081, 093, 095 before 098**, since they name old tables (`weapons`, `access_roles`, `command_log`, `team_alliances`). Noted at the top of `098`.
- `tsc --noEmit` clean; 703 tests pass. **Apply 098 in Supabase after 081/093/095.**

## Shift inspect mode + Shift-drop structure attacks; free-move withdraw fix (2026-09-20)
**Files:** src/components/ScenarioMap/{ScenarioMap,MapInfoTooltip(new),useCanvasDraw}.tsx, src/hooks/useHexGrid.ts, docs/players/player-manual.md, docs/dev/changelog.md

- **Withdraw in free-move**: the withdraw interception in `onUnitMove` is now guarded by `!freeMove`, so a rear-hex drag under free-move is a plain free move (no confirm, no cost).
- **Shift = inspect map**: holding Shift hides all unit/hero tokens and corpse piles (`useCanvasDraw` `hideUnits`), keeping terrain/structures/effects visible; unit grab/hover is disabled while Shift is held. Pressing Shift mid-drag keeps working because the drop reads `event.shiftKey`.
- **Shift + drop = attack a structure** (edge walls/spikes and hex gates/towers): `useHexGrid.handleMouseUp` routes to the attack only when Shift is held; a plain drop moves. The old "attack vs move" target-picker modal is removed (reach gates `canAttackWallEdge`/`canAttackStructure` stay).
- **Hex/edge info tooltips** (new `MapInfoTooltip`): hovering a hex shows its effects and hex structure (priority effect → structure), each edge structure has its own tooltip, and the edge hit-box is enlarged while Shift is held. With Shift, the hex tooltip shows effect + structure side by side. A "Shift + drop a unit here to attack" hint is shown on structure tooltips.
- Docs: player manual (free-move withdraw; Shift inspect; Shift-drop attack). `tsc` clean; 703 tests pass; `next build` clean. No DB change.

## Fix: authored map effects didn't repaint until a structure changed (2026-09-20)
**Files:** src/components/MapEditor/MapCanvas.tsx, docs/dev/changelog.md

- **Bug**: `MapCanvas`'s redraw effect's dependency array omitted `hexEffects`/`effectTemplates`, so painting an authored map effect only became visible when an unrelated prop it *did* track (`structures`, `terrainCosts`, …) changed.
- **Fix**: added `hexEffects` and `effectTemplates` to the redraw deps.
- `tsc` clean; `next build` clean.

## Map Editor Effects tab + permanent authored effects (2026-09-20)
**Files:** src/lib/{mapEffects,mapEffects.test,mapEntities,unitEffects,unitEffects.test}.ts, src/types/gameProtocol.ts, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, src/components/ScenarioMap/ScenarioMap.tsx, docs/dev/{13-map-entities-terrain,changelog}.md

- **Map Editor "Effects" tab** (next to Structures): loads the zone-capable `effect_templates` as a palette, then click/drag hexes to paint a per-hex effect (one per hex) into `maps.hex_effects`; clicking a hex's own effect clears it, right-click clears. `MapCanvas` renders authored effects (tint + colour marker + artwork).
- **Authored board effects are permanent.** New `GroundEffect.permanent`; `unitEffects.computeEndTurnEffects` **skips tick/expiry** for permanent zones (stat membership reconcile still runs, so entering/leaving still applies buffs). Map-authored effects are always permanent.
- **Assign snapshot**: `ScenarioMap.assignMap` runs `mapEffects.expandHexEffects` (one zone per template modifier) into `scenarios.map_data.groundEffects` (and `clearMap` resets them), so the whole ground-effect runtime — memberships, `range`, `mp_cost`, `enter_org_max`, DoT/entry — works on authored boards.
- No DB migration (`maps.hex_effects` already existed). Tests: `mapEffects.test.ts` + a permanent-zone engine test. `tsc` clean; 703 tests pass; `next build` clean.

## Structure images bucket + gate-tower badge swap (migration 097) (2026-09-20)
**Files:** supabase/migrations/097_structure_images_bucket.sql (new), src/components/StructureEditor/StructureEditor.tsx, src/components/ScenarioMap/useCanvasDraw.ts, src/components/MapEditor/MapCanvas.tsx, docs/dev/02-schema-and-migrations.md

- **`structure_images` bucket** (migration **097**, public read + authenticated write, same pattern as `effect_images`). The Structure Editor's image picker now defaults to it (`bucket="structure_images"`).
- **Gate-tower badges swapped**: on a hex structure the tower **HP** badge now sits **above** the hex and the **door / open** badge **below** (was the other way around) in both the scenario canvas and the Map Editor canvas.
- `tsc` clean; 697 tests pass; `next build` clean. **Apply 097 in Supabase.**

## Structure battlements square + Archer's Stake spikes (migration 096) (2026-09-20)
**Files:** src/lib/{structureDraw,structureTemplates,structureCombat,mapStructures}.ts (+ tests), src/types/{structure,gameProtocol}.ts, src/components/StructureEditor/{StructureEditor,StructurePreview}.tsx, src/components/ScenarioMap/useCanvasDraw.ts, src/components/MapEditor/MapCanvas.tsx, supabase/migrations/096_structure_spikes.sql (new), supabase/migrations/093_map_structure_templates.sql, docs/dev/{02-schema-and-migrations,changelog}.md

- **Battlements now read as squares**: the crenellation amplitude is derived from the tooth width (`battlementDepth = edgeLen / (2·teeth − 1)`) instead of a fixed ratio, so teeth are as tall as they are wide at any zoom (new `battlementDepth` helper, used by both canvases + the editor preview).
- **Archer's Stake**: migration **096** adds a per-template `spikes` flag and renames the seeded "Archer Spikes" → **"Archer's Stake"** with `spikes = true`. Spike edges render a **triangle (sawtooth) wave** — minima on the hex edge, peaks pointing outward, using the same amplitude as the battlement so the two decorations read at the same size — in the scenario canvas, the Map Editor canvas and the Structure Editor preview. The Structure Editor gained a "Draw small stakes (triangles)…" checkbox for edge structures.
- `tsc` clean; 697 tests pass; `next build` clean. **Apply 096 in Supabase.**

## Map structures polish: battlement, black outline, wall-cover display (2026-09-20)
**Files:** src/lib/{unitCombat,structureDraw(new),mapStructures.test}.ts, src/components/ScenarioMap/{useCombatActions,useCanvasDraw,StructurePaintPanel}.tsx, src/components/MapEditor/{MapCanvas,MapEditor}.tsx, src/components/StructureEditor/{StructureEditor,StructurePreview}.tsx, docs/dev/changelog.md

- **Rename**: "Arm structure tool" → **"Enable structure tools"** (and the place/enable hints).
- **Battlement square-wave now draws on the scenario map too** (`useCanvasDraw` previously only drew plain segments). Shared `src/lib/structureDraw.ts` `battlementPath` used by `useCanvasDraw`, `MapCanvas` and `StructurePreview`; stroke matches the wall colour and is much **smaller** (depth `HEX_SIZE*0.12`, 8 teeth).
- **Structures render as a thick black outline on a transparent background**: the `colour` control is removed from the Structure Editor (and the list dots), and both canvases + the preview drop the colour tint / block-vs-cost styling in favour of a uniform thick black outline (hex = black hex outline, edge = black segment + black battlement). The `StructureTemplate.color` column is left in the DB, now unused (no migration).
- **Wood-wall cover now shows in the verbose combat message.** The roll always used the wall AC (`wallCoverAgainst`, exported from `unitCombat`), but the displayed AC was recomputed from `effectiveAc` only. The verbose roll detail now adds the per-direction cover (`targetAcCovered` / `attackerAcCovered`) so each strike line shows the exact AC used. Unit AC stats and the tooltip are deliberately unchanged — cover is a per-attack modifier, not a unit stat.
- Regression test: seeded wood-wall template → `structuresToWalls` → `meleeWallAc`/`rangedWallAc` = 2. `tsc` clean; 697 tests pass; `next build` clean. No DB change.

## Effect Editor: `range` + `enter_org_max` usable on units and zones (2026-09-20)
**Files:** src/lib/{unitEffects,unitEffects.test}.ts, src/components/ScenarioMap/{ScenarioMap,useCombatActions,useReactionActions}.tsx/.ts

- Both kinds were already selectable in the Effect Editor (and Structure Editor), but the apply-time allowlists skipped them. Added **`range`** to `UNIT_KINDS` and **`range` + `enter_org_max`** to `ZONE_KINDS` in `ScenarioMap`, so a template can now carry them.
- **`range` is consumed from units**: new `unitEffects.effectRangeBonus(unit)` sums `range` modifiers on the unit's effects (direct effects AND ground-zone memberships). Added to `structureRangeBonus` at every consumption point — the attack range gate, the combat weapon bands (also shifts the long-range disadvantage band), and reaction shots (`useCombatActions` / `useReactionActions` / `findEligibleReactionArchers`). It is added to **both** `range` and `maxRange`.
- `enter_org_max` on a dropped **zone** already blocks over-level entry (`zoneBlocksOrg`); it is now selectable from the Effect Editor's zone templates.
- Test: `effectRangeBonus` sums direct + zone-membership range modifiers. `tsc` clean; 696 tests pass; `next build` clean.

## Map structures: range bonuses + gate open/close (2026-09-20)
**Files:** src/lib/{effectTemplates,unitEffects,mapStructures,mapStructures.test,structureCombat,structureCombat.test,archerReaction}.ts, src/types/{gameProtocol,structure}.ts, src/components/EffectEditor/EffectModifierFields.tsx, src/components/ScenarioMap/{useCombatActions,useReactionActions,ScenarioMap,useCanvasDraw,StructurePaintPanel,LeftPanel}.tsx, src/components/MapEditor/MapCanvas.tsx, docs/dev/{18-map-structures,outstanding}.md, docs/players/player-manual.md

- **Structure range bonuses**: a new reusable **`range`** effect modifier kind (authorable on zones/structures). `mapStructures.structureRangeBonus(hex, …)` sums the occupant's `range` modifiers and is consumed in the attack range gate + the combat weapon bands (`useCombatActions`) and reaction shots (`useReactionActions` + `findEligibleReactionArchers`), so a watch tower can extend (or shrink) its occupant's reach and shift the long-range band.
- **Gate open/close**: hex structure instances gained `open`. An **open** gate costs no extra entry MP (`structureHexMoveCost` → skipped) and bypasses its door (attacks hit the structure HP directly, `resolveHexStructureAttack`); closed gates keep their cost + door-first pool. Toggled by the GM from the `StructurePaintPanel`; open gates render an `open` badge instead of `door N` in both canvases.
- Tests: `structureRangeBonus` / `structureHexMoveCost` / `structureIsOpen` / `structureAuraFlags`, and prompt door bypass when open. `tsc` clean; 695 tests pass; `next build` clean. **No DB change.**
- Remaining: AI still ignores structure auras/range/gates (v1).

## Map structures Slice 4: hex structures (2026-09-20)
**Files:** src/lib/{structureCombat,structureCombat.test,mapStructures}.ts, src/components/ScenarioMap/{useCombatActions,ScenarioMap,useCanvasDraw,SoftEnforcementModals}.tsx, src/hooks/useHexGrid.ts, docs/dev/{18-map-structures,outstanding}.md, docs/players/player-manual.md

- **Tower auras** (occupancy): a unit standing on a hex structure gains its effect flags — `advantage`/`disadvantage` on its own attacks, `grant_advantage`/`grant_disadvantage` against attackers. `useCombatActions.performAttack` merges `structureAuraFlags(hex, …)` into the combat copies (and the leading-hero profile) as synthetic effects, so the existing roll-mode reader applies them with no persistence.
- **Hex structures are now attackable** (`src/lib/structureCombat.ts`): a drop on a structure hex opens a **target-picker** ("Attack structure" / "Move here", `useHexGrid` → ScenarioMap `hexAction`). Reach is melee at adjacency, else ranged by `maxRange`. No to-hit roll; the **door resolves first** (`resolveHexStructureAttack`: door HP takes damage until destroyed, then the structure HP), gated by the template/instance DT. Costs 1 action + the attack cap (soft-confirmed), and writes a per-key `STRUCTURE` change.
- **Scenario rendering**: `useCanvasDraw` draws hex structures (colour tint + artwork + HP badge, plus a `door N` badge while the door stands); their images join the preload set.
- Tests: `structureCombat.test.ts` (reach, door-first, destruction, doorless). `tsc` clean; 690 tests pass; `next build` clean. **No DB change.**
- Still pending: structure **range bonuses**; AI ignores structure auras/gates for v1.

## Map structures Slice 3b: `enter_org_max` movement gate (2026-09-20)
**Files:** src/lib/mapStructures.ts (+ test), src/components/ScenarioMap/{mapGeometry,useMoveActions,useOverlay,useReactionActions,ScenarioMap}.ts, docs/dev/{18-map-structures,outstanding}.md, docs/players/player-manual.md

- **`enter_org_max` is now consumed by movement** (player paths). `mapStructures.structureBlocksOrg` / `zoneBlocksOrg` + `makeBlockedEdge(walls, { structures, templates, zones, orgLevel })`: a structure on the crossed edge or the destination hex, or a ground zone there, gates entry for movers above the allowed organization level. Wired through `useMoveActions` (drag move), `useOverlay` (drag overlay), and `useReactionActions` (reaction reposition); scatter/charge unchanged. So Archer Spikes now actually stop Close Order+ from entering while Open Order/Scattered/Hero pass.
- **AI assist still ignores the gate** (consistent with the documented v1 AI scope); the `enter_org_max` authoring was already available on zones and structures.
- Tests: `structureBlocksOrg` / `zoneBlocksOrg` cases. `tsc` clean; 682 tests pass; `next build` clean. No DB change (permission-neutral).

## Map structures Slice 3: scenario-native structures (migration 095) (2026-09-20)
**Files:** src/lib/commandLog.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,StructurePaintPanel}.tsx (one new, one deleted WallPaintPanel), src/components/ScenarioMap/LeftPanel.tsx, supabase/migrations/095_structure_command_log.sql (new), docs/dev/{18-map-structures,13-map-entities-terrain,02-schema-and-migrations,outstanding}.md

- **`scenarios.map_data.structures` is now the scenario's source of truth.** Edge structures are converted to the runtime `Walls` continuously (`structuresToWalls` in an effect), so movement/combat/render keep working; `map_data.walls` is no longer written (the legacy `WALL` command branch remains only for historical undo).
- **Per-key `STRUCTURE` command sub-steps** (migration **095**): each change is `{ field:'structures', key, from, to }` (null `to` deletes) merged by `apply_substeps`, so concurrent structure edits can't clobber. `UnitChange` gained an optional `key`; `useGameEngine.setStructureLocal` applies the optimistic result; `'STRUCTURE'` added to `ActionType`.
- **In-scenario structure brush** (`StructurePaintPanel`, LeftPanel Map tab) replaces the legacy `WallPaintPanel`: pick a template, click/drag to place edge or hex structures, click a placed edge again to flip its battlement, edit HP/DT/door, right-click removes — authoring writes straight to `map_data.structures`.
- **Edge-structure attacks** now emit the per-key `STRUCTURE` change (destroyed = delete key) instead of a whole-object `WALL` write.
- Still pending (Slice 3b/4): `enter_org_max` movement consumption; hex door/aura combat + drop target-picker. **Apply 095 in Supabase.** `tsc` clean; 680 tests pass; `next build` clean.

## Map structures Slice 2: library authoring (migration 094) (2026-09-20)
**Files:** src/lib/{mapStructures,mapStructures.test,mapEntities,mapEntities.test,structureTemplateCache}.ts, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, src/components/ScenarioMap/ScenarioMap.tsx, supabase/migrations/094_map_structures.sql (new), docs/dev/{18-map-structures,13-map-entities-terrain,02-schema-and-migrations,outstanding}.md

- **`maps.structures`** replaces `maps.walls` (migration **094**, `maps.walls` dropped — no backfill per the agreed wipe). Instances are keyed `"q,r,dir"` (edge) / `"q,r"` (hex) and hold `{ templateId, hp?, maxHp?, dt?, doorHp?, outside? }`.
- **Map Editor Structures tab** replaces the Walls tab: pick a template from the library palette, click/drag to place edge or hex structures; clicking a placed edge again flips its battlement (`outside`); the selected instance exposes Max HP / DT overrides, Door HP (hex doors), battlement Flip and Remove.
- **`MapCanvas`** renders edge structures (blocked/cost styling, battlement square-wave on the outside, per-face move-cost labels) and hex structures (colour tint + artwork + HP badge).
- **Assign derives the runtime**: `assignMap` snapshots `map_data.structures` and converts edge structures to the runtime `Walls` via `structuresToWalls`, so movement/combat/render are unchanged; `structures` is now a persisted map_data layer (`persistMapData` merge) and loaded/realtime-synced. New `mapStructures.ts` (+ tests) and `structureTemplateCache.ts`.
- **Slice 3/4 pending** (`18-map-structures.md`): scenario-native structures + `STRUCTURE` substeps + wall wipe, in-scenario painting, hex door/aura combat + drop target-picker. `tsc` clean; 680 tests pass. **Apply 094 in Supabase.**

## Map Structure Editor + template library (migration 093) — Slice 1 (2026-09-20)
**Files:** src/types/structure.ts (new), src/lib/{structureTemplates,structureTemplates.test,effectTemplates,unitEffects}.ts, src/types/gameProtocol.ts, src/components/StructureEditor/{StructureEditor,StructurePreview}.tsx (new), src/components/EffectEditor/EffectModifierFields.tsx, app/structure-editor/page.tsx (new), src/hooks/useProfile.ts, src/components/Lobby.tsx, supabase/migrations/093_map_structure_templates.sql (new), docs/dev/{README,14-editors,18-map-structures,outstanding}.md

- **Authored structure library** (`map_structure_templates`, migration **093**): name/description/anchor ('edge'|'hex')/colour/image, `battlement`, directional edge faces **Inside (A)** / **Outside (B)** (block / move cost / melee AC / ranged AC), hex move cost, optional **Door HP** (NULL = none), durability **Max HP 30 / DT 15**, and a standard `modifiers` jsonb. Caps `can_view_structure_editor` / `can_use_structure_editor` + RLS mirror the effect/weapon editors; 9 starter templates seeded (archer spikes, wood/stone wall, gates, gate towers, watch towers).
- **Structures are anchored, not multi-hex**: edge structures carry one directional face per side; hex structures carry an entry cost and an optional destructible door (door resolves door-first, then structure HP — combat lands in a later slice).
- **New reusable effect kind `enter_org_max`**: only formations with an org level ≤ the value may enter. Added to `EffectModifierKind`/`EffectKind`, the modifier-row UI and `statFieldOf`; usable on zones and structures (movement consumption is pending).
- **Map Structure Editor** (`/structure-editor`, arranged like the Effect Editor): 3 panels — searchable template list (New/Clone), the form, and a `StructurePreview` drawing the segment with its battlement square-wave + per-face cost/AC labels (or the hex with image/door badges). Lobby button + `useProfile` access caps.
- **Slices 2–4 pending** (see `docs/dev/18-map-structures.md`): Map Editor Structures tab + `maps.structures`, scenario unification (`map_data.structures`, per-key `STRUCTURE` substeps, wall wipe), hex door/aura combat + drop target-picker. `tsc` clean; 672 tests pass. **Apply 093 in Supabase.**

## Edge walls Phase 2: destructible segments (migration 092) (2026-09-20)
**Files:** src/lib/{walls,walls.test,wallCombat,wallCombat.test,commandLog}.ts, src/hooks/{useGameEngine,useHexGrid}.ts, src/components/ScenarioMap/{ScenarioMap,useOverlay,useCanvasDraw,WallPaintPanel,LeftPanel,SoftEnforcementModals}.tsx, src/components/MapEditor/MapEditor.tsx, supabase/migrations/092_wall_command_log.sql (new), docs/dev/13-map-entities-terrain.md, docs/players/player-manual.md

- **Walls can carry HP/DT** (`maxHp` / `hp` / `dt`, already reserved in `walls.ts`): a segment with no `maxHp` is indestructible scenery; an authored `maxHp` starts at full HP. Editable in both wall editors (Map Editor **Walls** tab + in-scenario `WallPaintPanel`).
- **Attacking a barrier = drag a unit onto the edge.** `useHexGrid` tracks the wall edge under the pointer (`nearestWallEdge`, 0.38·hexSize threshold) while dragging; `canAttackWallEdge` (unit reach + destructible wall) routes the drop to the attack, so a legal move hex still moves. `wallCombat.wallAttackKind`: **melee** if the attacker stands on either edge hex, else **ranged** if the weapon's max range covers the nearer hex.
- **No to-hit roll** — reaching the edge is the hit. `resolveWallAttack` rolls weapon damage; `applyWallDamage` compares it to `dt` (≤ DT = no effect, above = full damage off HP); `hp ≤ 0` removes the segment. Costs **1 action**, counts toward the **5-attack cap** (soft-confirmed when over via the new `PendingWallAttack` modal), no AGR/retaliation.
- **Persistence**: new `WALL` sub-step (migration **092** recreates `apply_substeps` with the branch) merges the walls object into `scenarios.map_data.walls`; `useGameEngine.setWallsLocal` applies it optimistically, so undo/redo/realtime/replay restore wall HP with the command.
- **Rendering**: damaged segments shift to a damage colour and show `hp/maxHp`; the edge under the pointer gets an orange cap while dragging; the two adjacent hexes are tinted (drag overlay).
- Tests: `wallCombat.test.ts` (reach classification, DT gate, destruction), `walls.test.ts` (HP/DT parse default, `applyWallDamage`, `nearestWallEdge`). `tsc` clean; 665 tests pass. **Apply 092 in Supabase.**
- **Phase 3 pending**: temporary (magic) walls with caster/duration (tick at END_TURN like zones) and generalized HP/DT for ground zones.

## Reaction move = full action; formation change merged with move (2026-09-19)
**Files:** src/lib/{archerReaction,archerReaction.test}.ts, src/components/ScenarioMap/{useReactionActions,useOverlay,ScenarioMap}.tsx, docs/dev/08-combat.md, docs/players/player-manual.md

- **Reaction reposition now uses one full action's movement** (was half): `reactionMovePool(unit, maxMP)` = `computeMovePool` for units / `computeHeroMovePool` for heroes (leftover MP, or a full pool when MP is 0). Replaces `getReactionMoveBudget`; used by `getReactionReachable` and the reaction branch of the drag overlay.
- **Reaction move + formation change merged into one session.** A reaction session may combine a full move and a formation change (right-click) in **either order**, each checking its own MP. `performReactionMove`/`performReactionFormation` no longer end the session or abort on `archerReactionUsed`; the flag is still set on the first sub-action so the bow can't be re-offered.
- **New End reaction toolbar** (`ScenarioMap`) while a reaction is locked; Escape closes it too. A **reaction shot is unchanged** and still closes the session immediately (a shot can't be combined with a move/formation).
- Tests: `reactionMovePool` cases (unit full pool / leftover / 0; hero proration). `tsc` clean; 652 tests pass.

## Archer rules: front-only ranged arc + indirect-shot LoS (migration 091) (2026-09-19)
**Files:** src/lib/{attackDirection,lineOfSight,lineOfSight.test,unitCombat,unitCombat.test,archerReaction,archerReaction.test,enemyAI/planner,attackDirection.test}.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions,useOverlay}.ts, supabase/migrations/091_archer_rules.sql (new), docs/dev/changelog.md

- **Front-only ranged arc for formed units.** Phalanx, Shield Wall, Close Order and Open Order may only ranged-attack into their **120° front cone** (mirroring the charge wedge); range/maxRange bands are unchanged. Loose formations (Scattered, Hero) keep all-round; Routed already cannot shoot. Migration **091** sets their `ranged_target_arcs = '{front}'`. **Apply 091 in Supabase.**
- **Root-cause fix**: the ranged-arc gate used `determineCombatPosition`, which only resolves the 6 *adjacent* hexes and returns `'front'` for any distance ≥ 2 — so the arc never restricted long shots ("range is a circle, not an arc"). Added a bearing-based `arcOfTarget(origin, facing, target)` (`attackDirection.ts`) and used it in the player attack path, the reaction-arc check, and the AI planner (its `arcBetween` had the same adjacency bug).
- **Indirect shot (blocked line of sight).** New `src/lib/lineOfSight.ts` traces the hex-centre line (`hexLine`); any other unit (friendly or hostile) strictly between shooter and target turns a ranged attack into an **indirect shot**, resolved at **disadvantage**. Hidden, deleted and dead units do not block (a concealed unit must not reveal itself). Threaded as `indirectShot` through `resolveCombatSequence` → new `RollModeInput.losDisadvantage` cause `'indirect shot'` (so any advantage cancels it, and it shows in the roll note). Applies to normal attacks, archer reaction shots, and the AI expected-damage model; healing/magic stay exempt.
- **Reaction shots** respect both rules: `findEligibleReactionArchers` takes the formations map and requires the mover be in the archer's front arc; blocked-line reactions roll at disadvantage.
- **UI**: drag range rings (and the reaction-mode ring) are clipped to the formation's allowed arcs, so painted range equals legal range.
- Tests: `lineOfSight.test.ts` (new), `arcOfTarget` cases, `combatRollMode`/`resolveCombatSequence` indirect-shot cases, `findEligibleReactionArchers` arc case. `tsc` clean; 651 tests pass.

## Fix: ZoC scatter/pursue fired on every move (2026-09-18)
**Files:** src/lib/zocDisengage.ts, src/lib/zocDisengage.test.ts, src/components/ScenarioMap/useCombatActions.ts

- **Bug**: `performPursuits` ran the "breaks formation to disengage — Scattered" sub-step for **every** move by a formed non-hero (including moving in open ground or *entering* a kill zone), because only the pursuit *candidates* were gated on leaving a ZoC, not the scatter.
- **Fix**: added `hostilesLeftZoc(...)` (the unfiltered "whose ZoC was left" set) and gated the whole reaction on it — if no hostile kill zone was actually left, `performPursuits` returns before the scatter. Entering a ZoC or moving in the open now does nothing; only disengaging scatters + pursues. `pursuitCandidates` now filters `hostilesLeftZoc` by melee/used.
- Tests: `hostilesLeftZoc` enter-vs-leave cases. `tsc` clean; 638 tests pass.

## AGR-failure message: breakdown is verbose-only (2026-09-18)
**Files:** src/components/ScenarioMap/useCombatActions.ts

- An AGR-failed attack now posts a plain line (`"<unit> AGR failed — no attack"`); the dice breakdown (`AGR N → need ≤M, rolled R`) moved to `verboseMessage`, so it only shows in verbose combat.

## Pursue: single AGR before the move (2026-09-18)
**Files:** src/lib/unitCombat.ts, src/lib/unitCombat.test.ts, docs/dev/{08-combat,09-morale-routing-pursuit}.md, docs/players/player-manual.md

- **Bug**: a pursue ran the selection AGR (plain) and then a **second** combat AGR (with a threat penalty) inside `resolveCombatSequence`. A pursuer could pass selection, **move** into the vacated hex, then fail the second roll and not attack — "moved but didn't attack".
- **Fix**: `resolveCombatSequence` now skips its AGR for reaction strikes (`opportunityAttack`, used by `performPursuits` and the cornered volley). The single plain `d10 ≤ AGR` at selection is the only check: a failed candidate **does not move** and the next candidate is tried; the one that passes **always attacks**.
- Test added (pursue strikes vs a high-threat target despite `aggressiveness: 1`). `tsc` clean; 636 tests pass.

## Withdraw by drag-to-rear + rout-modal visibility (2026-09-18)
**Files:** src/lib/{withdraw,withdraw.test}.ts, src/components/ScenarioMap/{useOverlay,useOverlay.test,ScenarioMap,ContextMenu}.tsx, docs/dev/07-movement-economy.md, docs/players/player-manual.md

- **Withdraw is now a drag, not a context-menu action.** The drag overlay paints a formed non-hero unit's two rear hexes **white/droppable** (no face change = no turn needed); dropping there opens an **always-on cost confirm** (2 actions, or free under `free_move`, with a red over-budget note) and applies `performWithdraw`. Removed the ContextMenu "Withdraw" item + the rear-hex picker.
- **Withdraw can't enter a kill zone.** `withdrawDestinations(unit, occupied, gridRadius, threatHexes)` now excludes enemy-ZoC hexes, so the overlay never offers a retreat into danger (and the red danger tint is untouched).
- **Rout modal visibility.** The retreat card's full-screen backdrop lightened (`bg-black/50` → `bg-black/10`), and every in-map overlay/modal (edit-unit modal, tooltips, context menu, effect/magic/settings/attach/stats modals, replay/DM bars, debug panel) is wrapped in a layer that goes `opacity-0 pointer-events-none` while `retreatPick` is active — auto-restoring when the rout resolves — so the highlighted retreat hexes stay visible.
- Tests: `withdraw` threat-exclusion case + a new `useOverlay.test.ts` (rear hexes white, occupied rear hex not white). `tsc` clean; 635 tests pass.

## Zone-of-control pursue + Withdraw (migration 090) (2026-09-18)
**Files:** src/lib/{pursuit,pursuit.test,withdraw,withdraw.test,zocDisengage,zocDisengage.test,routedRetreat,routedRetreat.test}.ts, src/components/ScenarioMap/{useCombatActions,useMoveActions,ScenarioMap,ContextMenu}.tsx, src/hooks/{useGameEngine,useSupabaseSync,useScenarios}.ts, src/components/{UnitEditor}.tsx, src/components/ScenarioMap/UnitEditorModal.tsx, src/lib/{templateMappers,unitMorale}.ts, src/types/gameProtocol.ts, test fixtures, supabase/migrations/090_zoc_pursuit.sql (new), docs/dev/{02,07,08,09}, docs/players/player-manual.md

- **Replaced the parting shot + speed-gated pursuit** with one rule: leaving a hostile kill zone **scatters** a formed non-hero mover and provokes **one** aggression-gated **pursue**. Candidates (`pursuitCandidates`) are melee-capable hostiles whose kill zone was left; ordered **attacker → most MaxMP → most avail MP → random**, each rolls **`d10 <= AGR`** until one passes. The pursuer takes a **free 1-hex step** into the contact hex and makes a **free melee attack at the contact hex** (no reaction, once/turn). Rout-through → attacks the friendly that let the pass; cornered fresh rout → every eligible ZoC unit strikes in place. `src/lib/pursuit.ts`.
- **Hero Commanding-Presence leash**: a candidate inside a hero's 7-hex aura only pursues if that hero's `command_pursuit_permit` is true (**default false = hold the line**). A suppressed chase is annotated in the log. Authorable on the unit template + editable on the placed unit (`UnitEditor`, `UnitEditorModal`), plus a **Command: allow pursue** toggle.
- **Withdraw** (context menu under Rotate 180°): a formed non-hero unit spends **2 actions** (free under free-move; soft over-budget confirm) to step **one hex into a rear-arc hex keeping facing** — **never scatters, never provokes**; archer reactions still fire. `src/lib/withdraw.ts`.
- **Scenario toggle** `zoc_pursuit_enabled` (default ON): OFF = no scatter/pursue/opportunity attack; entering still spends MP, leaving just costs movement. New **Zone-of-control pursuit** setting.
- **Rename** `units.opportunity_attack_used` → `units.pursuit_used` (+ allowlist). **Migration 090** adds the scenario column, the two unit/template columns, and the rename. **Apply 090 in Supabase.**
- **Bug fix**: attaching a hero under **free-move** no longer spends MP/an action (`handleAttachHero` + `useGameEngine.attachHero` now guard on `freeMove`, matching `swapHeroPosition`).
- Tests: `pursuit.test.ts`, `withdraw.test.ts`, reworked `zocDisengage.test.ts` (now `pursuitCandidates`), dropped the `routedRetreat` speed cases. `tsc` clean; 631 tests pass; `next build` clean.

## Edge walls / barriers on maps (migration 089) — Phase 1 (2026-09-18)
**Files:** src/lib/{walls,walls.test,hexLine,hexLine.test,moveCost,moveCost.test,unitCombat,unitCombat.test,mapEntities,mapEntities.test,enemyAI/planner}.ts, src/components/MapEditor/{MapEditor,MapCanvas}.tsx, src/components/ScenarioMap/{mapGeometry,useOverlay,useMoveActions,useReactionActions,useCombatActions,useCanvasDraw,ScenarioMap,LeftPanel,WallPaintPanel}.tsx/.ts, supabase/migrations/089_map_walls.sql (new), docs/dev/13-map-entities-terrain.md

- **A wall sits on a hex edge, with a face per side.** Each face can replace the destination hex's terrain MP cost when crossing in (`moveCost`), be impassable (`block`), and grant **melee AC / ranged AC** to the unit standing on that side. Edges are stored once, canonically, keyed `"q,r,dir"` (`src/lib/walls.ts`), so the two neighbours can't desync.
- **Movement**: `computeReachableMap`/`computeChargeReachable` now pass the *from*-hex to the cost callback (a wall face REPLACES terrain) and accept a `blockedEdge` predicate; charges cannot cross any wall edge. `mapGeometry.makeCostOfHex`/`makeBlockedEdge`/`makeChargeBlockedEdge` build these, wired through the overlay, move, reaction, AI and AI-panel paths.
- **Combat AC**: `resolveCombatSequence` takes an optional `walls`; the crossed face's melee/ranged AC is added to the defender. Adjacent edges exact; ranged uses the new cube-lerp `hexLine` to find the entering edge (`src/lib/hexLine.ts`).
- **Authoring**: Map Editor gains a **Walls** tab (arm the tool, click/drag near an edge to place, right-click removes, a per-side face editor). The in-scenario **Movement** tab gains `WallPaintPanel` for live placement. Walls render as thick edge segments (blocked = near-black, cost = tan, AC-only = steel) in both canvases.
- **Persistence**: migration **089** adds `maps.walls jsonb`; assigning a map snapshots `walls` into `scenarios.map_data.walls` (merged by `persistMapData` so no layer is dropped). **Apply 089 in Supabase.**
- `tsc` clean; 627 tests pass (`walls`/`hexLine` suites added; moveCost/unitCombat wall cases).

_Phase 2 (destructible segments: HP/DT + explicit targeting) and Phase 3 (magic-wall effects + effect HP) remain._

## Advantage/Disadvantage effects + always-recorded verbose messages (migration 088) (2026-09-17)
**Files:** src/types/gameProtocol.ts, src/lib/{unitEffects,unitEffects.test,effectTemplates,unitCombat,unitCombat.test,verboseCombat,verboseCombat.test,enemyAI/planner}.ts, src/contexts/MessageContext.tsx, src/hooks/{useGameEngine,useMessageSync}.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions,useCastActions,ScenarioMap,MessagesPanel,LeftPanel,AddEffectModal,UnitTooltip}.tsx, src/components/EffectEditor/EffectModifierFields.tsx, src/components/ScenarioMap/routeUnit.ts, supabase/migrations/088_advantage_effects.sql (new), docs/dev/{08-combat,10-temporary-effects}.md

- **Four new attack-roll effect kinds**: `advantage`/`disadvantage` (the carrier's own attack rolls) and `grant_advantage`/`grant_disadvantage` (anyone attacking the carrier). They are boolean markers (no amount/stat), materialize through the existing unit/ground-zone membership path, and are read by `attackRollFlags`. Seeded into the effect library as scope `both` by **migration 088** (**apply in Supabase**).
- **Unified roll mode** (`unitCombat.combatRollMode`): `executeAttacks`/`executeSplitAttacks` now take `normal` | `advantage` (two d20, take higher) | `disadvantage` (take lower). Sources = acting unit's own flags + target's `grant_*` + the long-range band. **Any advantage cancels any disadvantage (count irrelevant)** → normal, with a `note` explaining the cause. Recomputed per attacker (retaliation uses the retaliator's own flags; a front-attached hero uses its own, threaded via `AttackerHeroProfile.advantage/disadvantage`).
- **Messages state the cause** (`(advantage — target grants advantage)`, `(disadvantage — long range)`, `(... cancelled ... — normal roll)`); verbose prints the `[adv]`/`[dis]` two-die pair. AI `hitChance` applies the same mode.
- **Verbose messages are now ALWAYS recorded, only DISPLAYED when verbose is on**: `GameMessage` gains `verboseText`, broadcast by `useMessageSync`; `execute` takes a `verboseMessage`; every producer builds the verbose string unconditionally (no more `if (verboseCombat)` gating), and `MessagesPanel` picks the variant. Toggling verbose re-renders the full history with dice detail instead of only affecting future messages.
- UI: `KIND_OPTIONS` + `UNIT_KINDS`/`ZONE_KINDS` accept the four kinds; flag modifiers hide the amount/save controls; tooltip/placement rows show `attack roll`. Tests: `combatRollMode` cancellation matrix, advantage/disadvantage execution, grant effects, zone membership, verbose `[adv]`/`[dis]` tags. tsc clean; 608 tests pass.

## Rename `partingShotUsed` → `opportunityAttackUsed` (migration 087) (2026-09-13)
**Files:** supabase/migrations/087_opportunity_attack_rename.sql (new), src/types/gameProtocol.ts, src/hooks/{useSupabaseSync,useGameEngine}.ts, src/components/ScenarioMap/useCombatActions.ts, src/lib/{unitCombat,unitCombat.test,zocDisengage,zocDisengage.test}.ts, test fixtures, docs/dev/{02-schema-and-migrations,07-movement-economy,08-combat}.md

- Follow-up to the opportunity-attack rename: the **per-turn flag** is now consistent too — `units.parting_shot_used` → `units.opportunity_attack_used`, `Unit.partingShotUsed` → `Unit.opportunityAttackUsed`, and the internal `performAttack` / `resolveCombatSequence` option `partingShot` → `opportunityAttack`. The `unit_field_to_column` allowlist is rebuilt accordingly.
- **Migration 087** does a **guarded rename** (safe whether or not 084 was applied) and adds the column if missing. **Apply in Supabase.**
- tsc clean; 593 tests pass.

## Opportunity attacks: all attackers strike before any rout (+ rename) (2026-09-13)
**Files:** src/components/ScenarioMap/{useCombatActions,useMoveActions,ScenarioMap}.tsx, src/lib/{unitCombat,unitCombat.test,zocDisengage}.ts, docs/dev/{07-movement-economy,08-combat}.md, docs/players/player-manual.md

- **Renamed `performPartingShots` → `performOpportunityAttacks`** (D&D terminology; users are D&D players), and the late-bound ref `partingShotsRef` → `opportunityAttacksRef`. (The `partingShotUsed` flag / `parting_shot_used` column were renamed in the next entry, migration 087.)
- **Bug**: when a unit disengaged from the kill zone of **two** enemies, only the **first** one struck — whichever landed its attack first **routed** the mover and the loop stopped (`defenderRouted` break), skipping the rest. (Order-dependent: Z-then-AB vs AB-then-Z gave different survivors.)
- **Fix**: routing is now **deferred** to after the whole volley. `performAttack` gained a `deferRouting` option (skips its `routeUnit` calls); `performOpportunityAttacks` passes it, tracks the mover's HP between strikes, breaks only on a **killed** mover, and issues **one** ROUT afterwards. So every kill-zone enemy strikes once at the contact hex, then the mover breaks once.
- **Melee-only, clarified**: the strike resolves at the contact hex, so an active-ranged unit **auto-draws its melee weapon** (or Fists) for it — no ranged opportunity attacks. Documented in `08-combat.md` / `07-movement-economy.md` / player manual.
- Tests: comment/name updates only (selection filter unchanged). tsc clean; 593 tests pass.

## Combat messages print one clause per line (2026-09-13)
**Files:** src/components/ScenarioMap/{useCombatActions.ts,MessagesPanel.tsx}, docs/dev/changelog.md

- The ATTACK message (command-log description **and** chat/verbose text) now puts each clause on its own line: the attack header, `{striker} strikes first`, the hero's volley, the unit's volley, the defender-hero line, `{retaliator} retaliates`, the hero that TOOK the retaliation (moved ahead of the volley lines), then the retaliation hero/unit volleys. Verbose dice detail sits on its own clause line.
- `MessagesPanel` gained `whitespace-pre-wrap break-words` so the newlines render and long lines wrap. No test impact (message text only).

## Leading hero auto-joins every attack (replaces the participation prompt) (2026-09-13)
**Files:** src/lib/unitCombat.ts (+ test), src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap}.tsx, docs/dev/08-combat.md, docs/players/player-manual.md

- **Simpler rule — no prompt, no cross-client coordination:** a hero attached **in front** now AUTO-joins **every** attack its host makes (melee, ranged, charge, pursuit, parting) when it has an action and a weapon that reaches; a **back-attached (protected)** hero never joins. The attach position is the participation toggle.
- **Weapon auto-switch** mirrors the host: at melee range the hero draws its first melee weapon (or Fists); at range it uses its first weapon whose `maxRange` reaches (else it can't join). `AttackerHeroProfile` gained `range`/`maxRange` so the hero rolls at **its own** disadvantage, not the host's.
- **Out of actions → sits out** (no gate, no negative actions). Heroic Inspiration now triggers on any attack the leading hero joins (melee or ranged).
- **Removed** the `PendingHeroJoin` 3-option modal, the `heroJoin`/`heroOverBudget` options, and their threading through `PendingChargeAttack`/`PendingAttackCap` and the confirm handlers — a net simplification.
- Tests: `unitCombat` hero volley (auto profile) + charge doubling. tsc clean; 593 tests pass.

## Hero joins charge attacks; hero-volley rules documented (2026-09-13)
**Files:** src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap}.tsx, src/lib/unitCombat.test.ts, docs/dev/08-combat.md, docs/players/player-manual.md

- **A front-attached hero now joins the host's CHARGE attack too** (previously melee-standard only). The hero-join is resolved once at the drag entry (before the charge branch), so it applies to the full charge, the premature-charge confirm, and the at-cap confirm alike. The hero spends one of its own actions, adds its volley — **doubled while charging** — and triggers Heroic Inspiration. `PendingChargeAttack` / `PendingAttackCap` now carry `heroJoin`/`heroOverBudget` so every confirm path is consistent.
- **Exclusions made explicit (no accidental special cases):** ranged/magic volleys never include the hero, never spend its action, and never trigger Heroic Inspiration; likewise pursuit, parting shots, a defending front hero (stays a damage pool), and the AI. Documented in `08-combat.md` and the player manual, with a rationale comment at the ranged inspiration gate.
- Tests: joining hero volley doubles during a charge (1). tsc clean; 593 tests pass.

## Hero-volley log breakdown + retaliation-cap fix (2026-09-13)
**Files:** src/lib/unitCombat.ts (+ test), src/components/ScenarioMap/useCombatActions.ts, docs/dev/08-combat.md

- **Fix — a unit with a front-attached hero no longer has its defender volley over-capped.** The `unit_melee_hero_cap` ("only 30% can reach hero") was applied to the *whole* retaliation **and then** `executeSplitAttacks` sent 30% of that at the hero — double-reducing the host unit's share (~21% of its real attacks). The cap now applies **only to a lone hero attacker** (`attacker.isHero`); a unit+hero keeps its full volley (e.g. 20 → 6 hero / 14 unit). Both the defender-first strike and the retaliation paths are fixed.
- **Log breakdown — hero vs unit, in both the command-log description and verbose combat.** New `CombatOutcome` fields (`firstStrike`/`retaliation` `AttackerHeroAttacks` + `UnitDamage`/`HeroDamage`) separate the joining hero's own volley from the host's. The header reads `{Attacker} (+ {Hero}) attacks {Target} with {Weapon}`, and each blow lists `{Hero}: N attacks… ` and `{Unit}: N attacks…` separately; the incoming `{defender hero} took …` line is unchanged.
- Tests: full-retaliation-with-hero (no cap), lone-hero still capped, joiner fields. tsc clean; 592 tests pass.

## Hero joins the volley — Phase 2 (2026-09-13)
**Files:** src/lib/unitCombat.ts (+ test), src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap}.tsx, docs/dev/{08,09}, docs/players/player-manual.md

- A hero attached **in front** now fights **with** its host: `resolveCombatSequence` takes an `attackerHero` profile (`attackBonus`/`damageDice`/`numberOfAttacks`) and rolls the hero's own active-weapon volley, merging it into the attacker's blow — the first strike, or the attacker's retaliation when the defender holds Reach. The host's formation attack modifier applies; a defender front hero's damage split still applies. The hero **spends one of its own actions** (separate ATTACK sub-step).
- **3-option soft gate when the hero is out of actions**: *Attack with hero (over limit)* → proceed, hero goes negative + red message; *Unit only* → the host attacks alone (no hero blows, no Heroic Inspiration); *Cancel*. New `PendingHeroJoin` modal.
- Attacker-side only (a **defending** front hero stays a damage pool). Charge/pursuit/parting and AI paths don't join. Heroic Inspiration for a front-attached hero now requires it to actually join (`heroJoin`), so a unit-only attack doesn't inspire.
- Tests: `resolveCombatSequence` hero-volley (1). tsc clean; 590 tests pass.

## Hero morale boost: Commanding Presence / Heroic Inspiration + heroic capacity (2026-09-13)
**Files:** supabase/migrations/086_hero_morale_boost.sql (new), src/types/gameProtocol.ts, src/lib/{unitMorale,unitStats,unitCombat,enemyAI/planner,templateMappers}.ts (+ tests), src/hooks/{useSupabaseSync,useGameEngine}.ts, src/components/{UnitEditor.tsx,ScenarioMap/{ScenarioMap,UnitEditorModal,UnitTooltip,UnitTemplateTooltip,useCombatActions,useReactionActions}.tsx}, test fixtures, docs/dev/{02,08,09}, docs/players/player-manual.md

- **New unit attribute `morale_boost` (`n`)** on `unit_templates` + `units` (heroes seeded 1; the template editor auto-fills 1 when **Hero** is toggled). A HERO with `n` steadies every same-alliance unit in its hex + 6 neighbours (**7 hexes**): **Commanding Presence +n**. When the hero **lands a melee attack** (stand-alone, or leading a unit) the aura upgrades to **Heroic Inspiration +n+1** and persists until the start of the hero's next alliance turn (survives moving to the back). `n=0` gives nothing until inspired. Non-heroes are inert, heroes don't inspire themselves, and several heroes don't stack (max). `calcMoraleBoost` feeds `computeEffectiveMoraleModifier`, so combat routs, the tooltip, rally, and the canvas hearts all inherit it.
- **Scenario toggle `hero_morale_boost_enabled`** (default **true**) in Scenario Settings; mirrors into an ambient flag the pure morale lib reads. New `heroic_inspiration_active` unit flag (command-logged; reset at turn start beside `archerReactionUsed`/`partingShotUsed`).
- **Heroic capacity aura**: `heroicCapacityBonus` adds the global `heroic_capacity_multiplier` setting (decimal, seed 1) to a non-hero unit's **attack and retaliation** capacity when a same-alliance hero within 7 hexes is **leading (attached front) or inspired**. Applied in `performAttack`, `useReactionActions`, and the AI planner; `computeAttackCount` now rounds the troop cap so decimal settings are safe.
- **UI**: tooltip Morale-factors row labelled **Commanding Presence +n** / **Heroic Inspiration +n+1** plus an **Aura** line on the generating hero; template blueprint shows “Morale boost +n aura”. `UnitEditorModal` gained a `Morale boost` field and a `Heroic Inspiration` toggle, and the 6 save fields are now labelled **“Saving throws”**.
- Tests: `calcMoraleBoost` (5) + `heroicCapacityBonus` (5). tsc clean; 589 tests pass. **Migration 086 must be applied in Supabase.**
- **Phase 2 (deferred):** the front-attached hero's own attacks will join the host's volley (hero spends an action; 3-option soft gate when out of actions).

## Formation AC split by attack type (melee vs ranged) (2026-09-13)
**Files:** supabase/migrations/085_formation_range_ac.sql (new), src/types/gameProtocol.ts, src/lib/{unitStats,unitCombat,enemyAI/planner}.ts (+ unitStats test), src/components/ScenarioMap/{useCombatActions,useReactionActions,UnitTooltip,UnitEditorModal}.tsx, test fixtures, docs/dev/{02,08}, docs/players/player-manual.md

- **Formations now carry two AC modifiers**: `ac_modifier` was renamed → `melee_ac_modifier`, and a new `range_ac_modifier` covers ranged attacks. `unitStats.effectiveAc(unit, formation, direction, isRanged)` picks the term (front/flank only; still 0 from the rear). **Migration 085 must be applied in Supabase.**
- **Values are data-driven — never hard-coded.** The migration defaults every formation's `range_ac_modifier` to `0` and sets **Shield Wall to +5 ranged** (its melee term stays +3). Tune in test play via SQL (there is no formation editor yet). If the migration isn't applied, code falls back to `0` for ranged.
- **The per-unit shield is unchanged**: its +2 stays baked into `baselineAc` (360°, dropped −2 for two-handed/routing exactly as before). The formation term is *additional* to baseline.
- **`isRanged` is threaded everywhere AC is computed** — `resolveCombatSequence` (both sides), verbose combat, the "rear — no formation bonus" callout, archer reaction shots (already ranged), and the AI planner's expected-damage.
- **Tooltip AC is now annotated by type**: `AC melee: 19, [Range: 21]. [rear: 16]` (brackets appear only when a value differs from melee). The DM editor shows `melee / ranged` when they differ.
- **Note for future balance (magic):** single-target magic entered as a weapon (`magicDimension = 0`) rolls attack rows vs AC exactly like a bow, and has no magic flag to distinguish it — so `range_ac_modifier` currently applies to those hero-heavy attacks too. Area magic (`magicDimension > 0`) resolves by saving throws and is unaffected. Revisit if heroes over-benefit from the split.
- Tests: `effectiveAc` ranged case (1). tsc clean; 579 tests pass.

## Kill-zone stop + parting shot on disengagement (2026-09-13)
**Files:** supabase/migrations/084_parting_shot.sql (new), src/types/gameProtocol.ts, src/hooks/{useSupabaseSync,useGameEngine}.ts, src/lib/zocDisengage.ts (+ test, new), src/components/ScenarioMap/{useCombatActions,useMoveActions,ScenarioMap}.tsx, test fixtures, docs/dev/{02,07,08,09}, docs/players/player-manual.md

- **Entering a kill zone ends the move.** A MOVE whose destination is a hostile threat hex now zeroes the leftover `movementPointsAvailable` (the mover may still spend another action, but that pool is spent) — the "remaining movement reduce to zero" rule the ZoC always implied. Pass-through was already blocked; this closes the leftover pool.
- **Parting shot on disengagement.** Moving OUT of a hostile kill zone provokes **one free attack** from every formed hostile whose kill zone is being left (`zocDisengage.disengageAttackers` → `useCombatActions.performPartingShots`). Resolved through the normal melee tree at the **origin hex** (contact point): AGR applies, the mover's retaliation is suppressed, **free but +1 to the 5-attack cap**, **once per attacker per turn** (`units.parting_shot_used`, migration 084; reset at turn start like `archerReactionUsed`). Strikes resolve sequentially, tracking the mover's HP so a killed mover isn't struck again. **Scattered/Routed/Heroes never make one** (no kill zone), but **any mover can take one — including one that changed to Scattered** or a Hero, which is what closes the mounted hit-and-run (charge in → free double-damage strike → 2nd action scatter and flee). Charge-over overrun and free-move are exempt; routed retreats use the existing pursuit flow.
- **Reuses the existing tree:** `isInKillZone` + `canStopEnemyMovement` for eligibility, the `pursuit` free-attack path in `performAttack`, and `suppressRetaliation`'s deny path for the no-counter. Fixes an adjacent bug where **verbose combat dropped `chained`** on ATTACK.
- Wired through `completeMove` via a late-bound ref (hook-order cycle), so normal moves, charges, the over-budget confirm and **AI moves** all trigger it; the AI panel now drives `completeMove`.
- Tests: `zocDisengage` (9) + `resolveCombatSequence` parting-shot case (1). tsc clean; 578 tests pass. **Migration 084 must be applied in Supabase.**

## Cross-alliance actions hard-blocked + move/charge continuation fixes (2026-09-13)
**Files:** src/lib/weaponParser.ts (+ test), src/lib/chargeOver.ts (+ test), src/components/ScenarioMap/{useCombatActions,useCastActions,useMoveActions,useOverlay,SoftEnforcementModals,ScenarioMap}.tsx, docs/dev/08-combat.md, docs/players/player-manual.md

- **Friendly fire and heal-an-enemy are now hard-blocked** (`validateTargetAlliance`): offensive weapons may only target a **different** alliance; healing weapons only the **same** alliance. The `PendingCrossAlliance` soft confirm is removed (it arrived with the healing gate in `89b1fe9`, contradicting the original combat spec's "blocks friendly fire"). Rationale: cross-alliance attacks/heals are anti-intuitive and near-unused, and the DM/players have explicit tools for those edge cases. Area-cast resolution gains the same guard as defense in depth.
- **Soft over-budget move confirm now runs the full move** (`completeMove`): the confirm path called `performMove` alone, skipping two continuations — the chained `CHARGE` `chargeDistance` tick (so a charging unit that moved over budget never reached a full charge, and the **charge-over prompt never appeared**) and `DETACH_HERO` (so an attached hero moved but stayed attached — "can't detach"). Both paths now share `completeMove` (move → charge tick → drag-away detach). `isChargeOverEligible` also uses the hero proration rate for hero chargers.
- **Drag overlay matches the drop**: hovering any unit during a drag now paints it as a **target** (green hostile / red ally-invalid) and suppresses the movement-reachability paint, instead of showing a movement path that the drop would treat as an attack.
- Tests: `validateTargetAlliance` (1), hero charge-over affordability (1). tsc clean; 568 tests pass.

## Corpse scatter: linear outward density, centre reachable, 1.6× radius (2026-09-13)
**Files:** src/lib/corpseTracker.ts, src/lib/battleStats.test.ts, docs/dev/15-token-rendering.md

- Replaced the annulus `0.20 + √rand · 0.24` (a visible ring with an empty centre and a hard 0.44 cap) with a **continuous linear radial density**: random direction, candidate radius accepted with probability `r / R` (rejection sampling — no `sqrt`/square curve in the code). Density rises linearly from the centre to the edge, so the wider outer 60° sectors carry proportionally more dots and the middle stops over-clumping.
- **Radius doubled** to `R = 0.88 × HEX_SIZE` (old max `0.44`) and the `0.20` inner floor removed, so dots now fill the hex and the centre is reachable (sparse) again. Later trimmed to `R = 0.704` (80% length) — the first pass ran too far out.
- Still deterministic + prefix-stable (extra draws happen in index order), so the cache/undo/replay behaviour is unchanged. Test now asserts the `[0, 0.704]` bounds and the ~25%/75% inner/outer split. tsc clean.

## Directional formation AC: no bonus from the rear (2026-09-06)
**Files:** src/lib/attackDirection.ts (+ test, new), src/lib/unitStats.ts (+ test), src/lib/unitCombat.ts, src/lib/enemyAI/planner.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{useCombatActions,useReactionActions,ContextMenu,UnitTooltip,ScenarioMap}.tsx, src/components/TokenRenderer/drawToken.ts, docs/dev/08-combat.md, docs/players/player-manual.md

- **Formation AC is now actually applied in combat** (it was tooltip-only — combat rolled against raw `currentAc`, so the displayed formation bonus did nothing). New `unitStats.effectiveAc(unit, formation, direction) = baselineAc + (rear ? 0 : formation.ac_modifier) − shieldPenalty`, used by combat, tooltip, messages, and the AI.
- **Uniform rear rule**: a formation gives **no AC bonus from the rear** for any formation. Direction comes from the new bearing-based `attackDirection()` (works for melee and ranged; reproduces the adjacent front/flank/rear classification exactly).
- **Shields stay 360°** (in `baselineAc`); two-handed/routing drops unchanged. Heroes face all sides, so they never take the rear penalty.
- **Shield Wall now requires a shield** to form (engine + reaction formation + context menu; two-handed still blocks it).
- **Tooltip** shows `AC 21 (18 at rear)`; **verbose combat** rolls against the correct direction-aware AC and annotates `[rear — no formation bonus]`; reaction shots too. **Shield Wall tokens** now draw shield arcs on the flanks as well as the front row (the rear is left open).
- Tests: `attackDirection` (4) + `effectiveAc` (5). tsc clean; 566 tests pass. No migration (values read from existing `formations.ac_modifier`).

## Pursuit diagnostics: adjacent units only, verbose-gated (2026-09-06)
**Files:** src/lib/routedRetreat.ts, src/components/ScenarioMap/ScenarioMap.tsx

- `pursuitGateInfo` now lists only **adjacent** hostiles (matching `choosePursuer`'s hard `hexDistance === 1` gate) and drops the `not adjacent` note; non-adjacent enemies were pure noise.
- The per-unit gate list on a failed pursuit is shown only when **verbose combat** is on; otherwise the log says a short `No melee pursuer can strike {unit}.` (`verboseCombat` added to `applyRoutedFlow`'s deps). tsc clean; 557 tests pass.

## Rally: recover routed units via the context menu (2026-09-06)
**Files:** src/lib/rally.ts (+ test, new), src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ContextMenu,ScenarioMap}.tsx, docs/dev/09-morale-routing-pursuit.md

- New **Rally** context-menu item for any **non-fearless** unit/hero (visible but greyed with a reason until eligible), placed in the **formation group directly under Scattered** (heroes, who have no formation list, still get the row). Eligibility (`canRally`): currently Routed, alive, **positive effective morale**, and **no visible hostile adjacent** (hidden hostiles ignored; routed hostiles still count).
- On Rally, one undoable `FORMATION` command sets `currentFormation → Scattered` (heroes → `Hero`), `organizationLevel → 0`, and clears `actionsAvailable`/`movementPointsAvailable` (spends the rest of the turn).
- The normal formation picker is now **hidden while Routed**, so Rally is the only way out (the old `changeFormation` rally guard remains as a safety net for non-menu callers).
- Tests: `canRally` (8). tsc clean; 557 tests pass.

## Fix: Add/Edit Weapon form wiped fields on a library pick (2026-09-06)
**Files:** src/components/WeaponEditorModal.tsx, src/lib/weaponParser.ts, src/lib/weaponParser.test.ts, src/lib/weaponMappers.test.ts

- Root cause: the Add/Edit Weapon modal pre-maps the `weapons` library with `mapWeaponRow`, then called `mapWeaponRow(lib)` **again** on click. The mapper reads snake_case, so the second pass found `max_range`/`damage_dice`/`attack_bonus`/… undefined and reset them to defaults — a library pick silently lost its **maximum range** (plus dice/bonus/magic dimension/saves). Fix: `setWeapon({ ...lib })` (already a `Weapon`), with a comment; affects both the scenario DM editor and the unit editor (shared modal).
- `formatWeaponDisplay` (and `getWeaponDisplayText`) now show the disadvantage band as `range–maxRange`, e.g. `Long bow 1x +4 1d8 3–12hex`; melee/`maxRange === range` stay `Nhex`.
- Tests: regression guard documenting `mapWeaponRow`'s snake_case-only contract + updated display expectations. tsc clean; 549 tests pass.

## Range-attack weapon-switch prompt (2026-09-06)
**Files:** src/lib/weaponParser.ts (+ test), src/components/ScenarioMap/{useCombatActions,SoftEnforcementModals,ScenarioMap}.tsx, docs/dev/08-combat.md

- Attacking a target beyond the active weapon's `maxRange` no longer silently switches when several weapons could reach. New rule: **0 reachers** → red flash + "cannot reach"; **1** → silent auto-switch (unchanged); **2+** → a `PendingWeaponSwitch` confirm offering only the **first** reaching weapon (single green "Switch to X and attack" button + Cancel), so a caster with many spells isn't flooded with choices. Cancel lets the player pick manually and redo.
- Added `weaponIndicesReaching(weapons, activeIndex, dist)` (arsenal order, non-healing) + tests; `handleAttackRequest` gains a `weaponIndex` resume option (also avoids stale-`units` re-prompting).
- tsc clean; 547 tests pass.

## Effects: transparent background (2026-09-06)
**Files:** supabase/migrations/083_effect_transparent_background.sql (new), src/lib/effectTemplates.ts (+ test), src/types/gameProtocol.ts, src/components/EffectEditor/{EffectEditor,EffectHexPreview}.tsx, src/components/ScenarioMap/{ScenarioMap,EffectsPanel,EffectFormModal,AddEffectModal}.tsx, src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{02-schema-and-migrations,10-temporary-effects}.md

- New per-effect **Transparent background** toggle (template + per placed instance): the ground-zone hex tint is skipped so only the artwork (and the small marker dot / unit pip) show. The colour still drives the marker/pip/swatch. Migration **083** adds `effect_templates.transparent_background`; the flag rides the drag payload and every `UnitEffect`/`GroundEffect`; `EffectHexPreview` shows the bare hex.
- Tests: `effectTemplates` mappers (3). tsc clean; 544 tests pass. **Migration 083 must be applied in Supabase.**

## Effect Editor: image-size slider + 7-hex preview (2026-09-06)
**Files:** supabase/migrations/082_effect_image_scale.sql (new), src/lib/effectTemplates.ts, src/types/gameProtocol.ts, src/components/EffectEditor/{EffectEditor,EffectHexPreview}.tsx (hex preview new), src/components/ScenarioMap/{ScenarioMap,EffectsPanel,EffectFormModal,AddEffectModal}.tsx, src/components/ScenarioMap/useCanvasDraw.ts, docs/dev/{02-schema-and-migrations,10-temporary-effects}.md

- New per-template **image scale** (percent, default 100) with a slider in the Effect Editor under the image picker (and in the drop/edit form). Migration **082** adds `effect_templates.image_scale`; the scale rides the drag payload and every `UnitEffect`/`GroundEffect`, and `useCanvasDraw` multiplies the drawn artwork height (default = 1.2 hex-radii) by it.
- New **`EffectHexPreview`**: the right panel now previews the effect over a **7-hex grid** (centre + 6 neighbours) at the same relative size as the map, so you can size the image against real hexes.
- tsc clean; 541 tests pass. **Migration 082 must be applied in Supabase.**

## Unit Editor: contextual Create / Save / Cancel footer (2026-09-06)
**Files:** src/components/UnitEditor.tsx, docs/dev/changelog.md

- The sticky footer now matches the Weapon Editor's flow: a **new** unit (its id isn't in the loaded list) shows **Create** + **Cancel**; a **loaded** unit shows **Save** + **Save As** + **Cancel** + **Delete**. Cancel discards the draft and clears the selection (routed through the existing unsaved-changes prompt when dirty). tsc clean; 541 tests pass.

## Weapon Editor page + shared weapon form (2026-09-06)
**Files:** supabase/migrations/081_weapon_editor.sql (new), src/lib/{weaponParser,weaponMappers}.ts, src/components/WeaponEditor/{WeaponFields,WeaponEditor}.tsx (new), src/components/WeaponEditorModal.tsx, app/weapon-editor/page.tsx (new), src/hooks/useProfile.ts, src/components/Lobby.tsx, docs/dev/{01-architecture,02-schema-and-migrations}.md, README.md, src/lib/weaponMappers.test.ts (new)

- New **Weapon Editor** at `/weapon-editor` (Lobby button beside the other editors; admin/dm author, everyone views). Two panels — searchable list + form, **no preview** — with New / Clone / Save / Delete writing the `weapons` library directly instead of hand-editing the DB.
- **Shared form**: the weapon fields were extracted into `WeaponFields`, used by both the new page and the existing Add/Edit Weapon modal, so they always match. Validation + defaults live in `weaponParser` (`isValidDamageDice`/`blankWeapon`/`validateWeapon`); row<->object mapping in `weaponMappers`.
- Migration **081**: `can_view_weapon_editor`/`can_use_weapon_editor` access caps (view all, use admin/dm), `user_has_access` cases, defensive column adds, and RLS on `weapons` (select = view, insert/update/delete = use).
- Tests: `weaponMappers` (5). tsc clean; 541 tests pass. **Migration 081 must be applied in Supabase.**

## Cache the deterministic corpse layout (2026-09-06)
**Files:** src/lib/corpseTracker.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/lib/battleStats.test.ts

- `corpseScatterPositions` and the new `corpseDots(q, r, groups)` memoize their deterministic output (module `Map`, cleared past 5000 entries). `useCanvasDraw` now just looks up the per-hex dot list and draws — pan/zoom/hover/replay no longer regenerate positions or allocate spec arrays each frame. Drawing still scales with the total corpse count (unavoidable), but generation is one-time per hex+count.
- Behaviour identical; test asserts the cached list is reference-stable and matches the raw scatter. tsc clean; 536 tests pass.

## Corpse piles match the dead unit + spread from the centre (2026-09-06)
**Files:** src/lib/corpseTracker.ts, src/components/ScenarioMap/useCanvasDraw.ts, src/lib/battleStats.test.ts, docs/dev/15-token-rendering.md

- Fallen-troop dots now mirror the unit that died: **team colour**, **mounted = triangle / foot = circle**, radius scaled by `sizeCategory`×`visualScale` — all recovered from the `PLACE` sub-step payload in the command log (no migration, no new table; still derived, not stored).
- `FallenMap` is now `Record<string, FallenGroup[]>` (per team/mounted/size group), so a hex that saw a foot unit and a mounted one keeps both.
- Removed the 40-dot cap; scatter now uses an **annulus `0.20 + √rand · 0.24`** so piles no longer over-clump at the centre (overlap elsewhere is fine). Deterministic + prefix-stable (test updated).
- tsc clean; 535 tests pass.

## Effects: zones undoable, library context menu, stat zones on move (2026-09-06)
**Files:** supabase/migrations/080_zone_command_log.sql (new), src/lib/commandLog.ts, src/lib/unitEffects.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,AddEffectModal}.tsx, src/lib/unitEffects.test.ts, docs/dev/{02-schema-and-migrations,10-temporary-effects,outstanding}.md

- **Zone ops ride the command log** (migration 080): a new `ZONE` sub-step writes the whole `groundEffects` array into `scenarios.map_data` in the same transaction as the log row, so paint/drop/edit/clone/reorder/drop-effect **and the END_TURN tick/expiry** are undoable and appear in replay. The engine gains `applyZoneChange(prev, next, desc)` + `setZonesLocal`; ScenarioMap routes every zone mutation through it (no more direct `map_data` writes for zones). Migration 080 also makes `apply_substeps` array-aware for `text[]` columns (supersedes the hand-applied array fix).
- **Unit "Effects…" dialog now uses the effect library** (`effect_templates`) instead of the hardcoded in-code catalog — composites (Haunted), Sleep (`hp_borrow`, with a borrow-amount field), and zone templates apply from the context menu. It builds an `EffectFormValue` and reuses `applyUnitDrop`/`applyZoneDrop`.
- **Stat zones apply on move**: `computeZoneReconcile(unit, zones)` (extracted, tested) is used by a new move-time `EFFECT` sub-step, so entering/leaving a Bless/Bane/Slow hex applies/restores the stat immediately rather than waiting for the unit's next activation. END_TURN's sweep unchanged.
- Tests: `computeZoneReconcile` (4). tsc clean; 535 tests pass. **Migration 080 must be applied in Supabase.**

## Verbose rolls show save → damage per troop (2026-09-06)
**Files:** src/lib/unitEffects.ts, src/lib/verboseCombat.ts, src/components/ScenarioMap/useCastActions.ts, src/lib/unitEffects.test.ts, src/lib/verboseCombat.test.ts, docs/dev/10-temporary-effects.md

- Effects already rolled damage per troop; `EffectDamageDetail` now also carries `saveDC`, `saveRolls` (each troop's save total) and `applied` (post-save damage). `describeEffectDamage` (verbose) prints every roll paired: `1d2 per troop DC 16 → 2(18→1), 1(13→1), 2(3→2), 1(20→0) (Σ 6)` where each entry is `damageRoll(saveTotal→applied)`.
- Magic keeps its single shared damage roll; `verboseCombat.formatSaveRolls`/`formatSpellBaseFaces` are replaced by `formatSpellRollLine` → `21 (1,1,1,2,3,4,4,5) per troop DC 16 → 18→10, 13→21, 3→21, 20→10`. `useCastActions` appends this to the verbose cast/heal message. `spellDamage.ts` mechanics unchanged.
- Tests updated. tsc clean; 531 tests pass.

## Effect damage: roll dice per troop (2026-09-06)
**Files:** src/lib/unitEffects.ts, src/lib/unitEffects.test.ts, docs/dev/10-temporary-effects.md

- esolveEffectDamage now rolls the effect dice **once per affected troop** (each troop takes its own roll, save-adjusted, capped at its troop HP) instead of one roll spread across the unit. EffectDamageDetail gains olls (each troop's roll) alongside oll (the sum). Verbose messages list the per-troop rolls ("1d2 per troop → 2, 2, 1, 2, 1 (Σ 8)").
- Removed the now-unused savedTroopCount helper; saves roll per troop inline. Tests updated. tsc clean; 531 tests pass.


## Effect damage now reported in chat (2026-09-06)
**Files:** src/lib/unitEffects.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/ScenarioMap.tsx, src/lib/unitEffects.test.ts, docs/dev/10-temporary-effects.md

- DoT ticks (unit effects + ground zones) and zone **entry** damage previously only produced the command line (e.g. "End Turn — enemy turn begins"), so the damage was invisible. esolveEffectDamage now returns a structured EffectDamageDetail (roll, saves, troops before/after, HP before/after) alongside the changes, and computeEndTurnEffects emits damageEvents.
- describeEffectDamage formats one chat line per event: **who**, **how many troops affected**, **damage/heal taken**, and troops lost; **verbose combat** (erbose_combat) appends the die roll (2d6 = 7) and save count. END_TURN and MOVE now pass these as the message (entry-zone damage rides the move message).
- effectDamageChanges kept as a thin wrapper over esolveEffectDamage. New tests: detail/roll/affected, non-verbose vs verbose text, and a DoT tick event. tsc clean; 531 tests pass.


## Effect Editor: images/layers, editable drops, edit + clone (2026-09-06)
**Files:** supabase/migrations/078_effect_editor_layer.sql (new), supabase/migrations/079_effect_images_bucket.sql (new), src/lib/effectTemplates.ts, src/types/gameProtocol.ts, src/lib/unitEffects.ts, src/hooks/useGameEngine.ts, src/components/ColorField.tsx (new), src/components/EffectEditor/EffectModifierFields.tsx (new), src/components/ImagePickerModal.tsx, src/components/EffectEditor/EffectEditor.tsx, src/components/ScenarioMap/EffectFormModal.tsx (new), src/components/ScenarioMap/{ScenarioMap,EffectsPanel,AddEffectModal}.tsx, src/components/ScenarioMap/useCanvasDraw.ts, src/components/TokenRenderer/drawToken.ts, src/components/Lobby.tsx, docs/dev/{10-temporary-effects,02-schema-and-migrations,01-architecture}.md, README.md, src/lib/unitEffects.test.ts

- **Removed the obsolete magnitude mode**: deleted the editor select + magnitudeMode type/mapper plumbing; migration 078 drops effect_templates.magnitude_mode.
- **Effect images + layers**: migration 079 adds the effect_images bucket; migration 078 adds effect_templates.layer ('above'|'below'). Effect artwork now renders on the map on its hex — below unit in the ground-effects pass, above unit after the tokens (still under fog); an "above" image hides while the unit on its hex is hovered (getLoadedImage sync cache lookup + a preload tick in useCanvasDraw). UnitEffect/GroundEffect gained imageUrl/layer, threaded through drag payloads and all apply paths.
- **Effect Editor polish**: title "Effects Library" → "Effect Editor" (and the Lobby button); the image URL text box is now a picker/uploader from effect_images (generalized ImagePickerModal with bucket/title/showRaces); a **below/above unit** select sits beside it; the colour input is a swatch + hex box + preset palette (ColorField). Extracted the shared modifier row into EffectModifierFields.
- **Editable pre-apply drop form** (EffectFormModal): shows and lets you edit name/colour/image+layer, duration, tempo, and every modifier before applying; **removed the zone radius** (a zone drops on the single dropped hex) and there is no description field. (The old hp_borrow borrow-amount box is gone — the modifier's own amount field carries it.)
- **Placed-effect edit + clone**: the "Effects at hex" right-click menu gains **Edit** (reopens the shared form, persists to map_data.groundEffects) and **Clone** (one-shot — the next left-click places a copy; Esc / right-click cancels). The unit **Effects…** modal now lists the ground zones on the unit's hex with Edit/Clone/✕, and its unit effects gain **Edit**. Unit-effect edits go through the new editEffectChanges (remove + re-apply in one EFFECT command; stat snapshots rebase) exposed as editEffect in useGameEngine.
- Tests: editEffectChanges added (3). tsc clean; 528 tests pass.
- **Migrations 078 / 079 must be applied in Supabase.**


## Effect editor: one amount field + responsive mid panel (2026-09-06)
**Files:** src/components/EffectEditor/EffectEditor.tsx, src/lib/effectTemplates.ts, docs/dev/10-temporary-effects.md

- Removed the redundant numeric magnitude/delta input: each modifier now has a single **amount** field accepting a plain number (flat) or dice XdY±Z (X=0 = flat Z). The flat part is mirrored into delta so stat kinds and legacy consumers are unaffected; blank clears both. New modifiers and lankEffectTemplate seed dice: '1', and the preview summary shows the dice when present.
- Effect editor mid panel now shrinks to fit: dropped the fixed max-width, grids collapse (lg:grid-cols-2, sm:grid-cols-3), modifier rows wrap, and the side panels narrow (w-52/w-56, widening at lg).



## Log outstanding backlog for next session (2026-09-06)
**Files:** docs/dev/outstanding.md (new), docs/dev/README.md, docs/README.md, AGENTS.md

- Added a forward-looking roadmap: remaining effects work (images/layer bands, composite-instance decision), Full AI mode, the Spelljammer engine, blocked player-team/auth items, rules housekeeping, docs refresh + screenshot manifest, migration notes (068-077 applied; the apply_substeps array fix exists as SQL only - consider a 078 migration file), and the owner's uncommitted ship WIP.



## Entry-zone troop-count prompt + DoT tick help (2026-09-06)
**Files:** src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,EffectsPanel}.tsx, docs (changelog)

- Landing on an **entry** zone now prompts 'How many troops are caught?' (0 = none; default = all). Only that many troops roll saves / take the dice damage (per-troop cap). The engine awaits the prompt and folds the result into the same MOVE command (undo-safe); all/legacy = all troops if no callback.
- EffectsPanel notes DoT damage begins on the effect's next tick; use a zone entry effect for immediate damage.



## Effects: dice/heal/saves, zone menu (Move up/down, Drop Effect) (2026-09-06)
**Files:** src/types/gameProtocol.ts, src/lib/effectTemplates.ts, src/lib/unitEffects.ts + test, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ScenarioMap,EffectsPanel,useCanvasDraw}.tsx, src/components/EffectEditor/EffectEditor.tsx, docs (changelog)

- Effect modifiers now accept dice ('XdY+Z'; X=0 => flat Z) and a healing flag; plus savingThrow/saveDC/onSaveHalfOrNeg. DoT/entry dice roll each tick / on entry and are spread per affected troop, **capped at troop HP** (healing capped at troop HP too); per-troop saves: d20+bonus >= DC passes => half (or negate). Legacy numeric effects unchanged.
- Tempo anchor: zones/effects dropped with no caster now carry casterTeam = current turn alliance so they tick once per cycle on that alliance (free play anchors friendly).
- Right-click an empty hex with ground effects -> 'Effects at hex' menu: Move up/down (zIndex draw order) and **Drop Effect** (DM or the effect's creator). Effects Editor gained dice/heal/save/DC controls. 525 tests, tsc clean.
- Still pending: the entry 'How many troops are affected' prompt (currently all troops), and the DoT no-tick-on-drop text note.



## Pursuit is melee-only + adjacency-gated (2026-09-06)
**Files:** src/lib/routedRetreat.ts + tests, src/components/ScenarioMap/ScenarioMap.tsx, docs (changelog)

- Pursuit (and the no-retreat FREE pursue attack) is now **melee-only**: a pursuer must be ADJACENT to the vacated/standing hex (no 2-hex run-up / teleport) and its ACTIVE (primary) weapon must be melee — a ranged unit never pursues, even when it caused the rout.
- The no-retreat 'attacker always free-attacks' shortcut was removed: the free pursue attack now uses the same gate (attacker still preferred when eligible melee); if no adjacent melee pursuer exists there is simply no free attack (log explains why).
- Diagnostics report adjacency/melee/speed/reach/MP per candidate. 520 tests, tsc clean.



## Pursuit speed gate: equal effective speed now pursues (2026-09-06)
**Files:** src/lib/routedRetreat.ts + test, docs (dev/09 + changelog)

- choosePursuer no longer multiplies the routed unit's (already x1.5) effective rout speed by another 1.5. Gate 2 is now 'pursuer effective MaxMP >= routed effective routing MaxMP', so an equally-fast rider (4 vs 4) pursues. Diagnostics and tests updated.



## Pursuit: verbose gate diagnostics + free pursue attack (2026-09-06)
**Files:** src/lib/routedRetreat.ts, src/components/ScenarioMap/{ScenarioMap,useCombatActions}.tsx, docs (changelog)

- When no enemy pursues, a log line now reports each nearby hostile and exactly which pursuit gate fails: speed (effective vs routed effective x1.5), one-droppable-move reach into the vacated hex, and affordable MP (e.g. rider 4 < 6 -> no pursuit).
- **Pursuit attacks no longer cost an action** (they were spending 1 via the normal attack sub-step). They remain free like charge attacks, still +1 toward the attack cap; the follow move still pays 1 MP.



## Effect engine: zone mp_cost affects movement (2026-09-06)
**Files:** src/components/ScenarioMap/ScenarioMap.tsx, docs (changelog)

- Movement now uses a **merged cost map** = painted terrain + live zone 'mp_cost' deltas (clamped 0-9). Zone bog/slow hexes actually cost extra MP to enter, and zone 'free'/'cheaper' deltas reduce costs (floor 0). Reach overlay, drag moves, charges, pursuit, reactions and AI plotting all read the merged map; painting visuals still use the raw painted map.



## Effect engine: zone ENTRY damage (2026-09-06)
**Files:** src/types/gameProtocol.ts, src/lib/unitEffects.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/ScenarioMap.tsx, docs (changelog)

- New zone kind **entry**: landing on an 'entry' zone hex deals its damage immediately (in the same move command, so undo reverts the trap), to the mover and any attached hero. Works for drag moves, charges, pursuit and free-move landings (engine keeps a live zone list via syncZoneEffects). Zones can also carry 'mp_cost' (stored; movement effect still pending). Unit types extended with entry/mp_cost kinds.



## Glossary removed (keep tooltips); Sleep/hp_borrow engine (2026-09-06)
**Files:** src/components/{ScenarioMap/TopBar,ScenarioMap,UnitTooltip}.tsx (tooltip help kept), src/lib/{unitEffects.ts,unitEffects.test.ts}, src/types/gameProtocol.ts, ScenarioMap drop UI, removed GlossaryModal/terms, docs (changelog)

- Removed the TopBar '?' glossary (nobody reads a dictionary mid-game; tooltips remain), per request.
- **hp_borrow (Sleep) engine**: new effect kind. Applying deducts X HP immediately (NEVER below 1 HP — cannot kill, troops derive), ticks on the caster activation, and refunds X (capped, troop-corrected) when it expires/removed — but only if the unit is still alive. Unit drop UI prompts for the borrowed amount. +2 tests; 517 tests, tsc clean.



## Plain-language glossary + inline term help (2026-09-06)
**Files:** src/lib/terms.ts (new), src/components/GlossaryModal.tsx (new), src/components/ScenarioMap/{TopBar,ScenarioMap,UnitTooltip}.tsx, docs (changelog)

- New searchable **Plain-language glossary** (TopBar '?') explains every abbreviation and wargame term in one line each (AC, AGR, MOR, MP, DoT, ZoC, 2H, F, NR, Reach, Rout/Rally/Charge, Rear/Flank, saves/DC, ranges, formations, Hero/Unit, Attach, Effects/tempo, alliances, Free Move, Undo, Replay).
- Unit tooltip labels (HP/Move/Actions/Attacks/AC/AGR/MOR) gained hover tooltips with the same plain-language definitions so jargon is explained inline too.



## Fix: tempo-free effects tick once per turn cycle + context cleanup (2026-09-06)
**Files:** src/lib/unitEffects.ts + unitEffects.test.ts, src/components/ScenarioMap/ContextMenu.tsx, docs (changelog)

- **DoT multi-burn bug**: effects/zones with no caster team (GM/player tempo-free) ticked on EVERY alliance's End Turn, burning 2-3x per cycle. They now tick once per game turn on the FIRST active alliance's activation (friendly if none assigned); caster-tagged effects are unchanged. +1 regression test.
- Removed the separator between 'Attach to Unit...' and 'Other Action...'.
- Clarification: the 'effect engine stage' only refers to the NEW library kinds (Sleep/hp_borrow, zone entry, zone mp_cost, composite instances, image layers) - core ac/morale/movement/dot + zones were already implemented.



## Effects tab: drag-&-drop application (assigned players) (2026-09-06)
**Files:** src/components/ScenarioMap/{EffectsPanel.tsx (new),LeftPanel.tsx,ScenarioMap.tsx,ContextMenu.tsx}, docs (changelog)

- The Effects tab now lists the library as **draggable cards**. Drag onto an empty hex opens a **zone placement** prompt (duration + radius fill); drag onto a unit opens an **apply** prompt (duration). Zone placement expands ac/morale/dot modifiers across the radius and persists to map_data.groundEffects; unit apply uses the existing applyEffect path. hp_borrow/entry/mp_cost modifiers post a 'needs the engine stage' note for now.
- Context-menu 'Effects...' removed (replaced by the drag path; unit effects are now placed from the Effects tab). Zone painting terrain MP-cost remains GM-only.



## Context menu: Other Action under Attach to Unit (2026-09-06)
**Files:** src/components/ScenarioMap/ContextMenu.tsx, docs (changelog)

- 'Other Action' now sits directly under 'Attach to Unit...' for unattached heroes (and stays available next to front/back swap for attached heroes). The context-menu 'Effects...' entry is temporarily retained until the Effects-tab drag-and-drop apply engine (empty hex -> zone with prompts; unit -> apply prompt) replaces it.



## Effects tab for assigned players (Stage 2a) - 2026-09-06
**Files:** src/components/ScenarioMap/{LeftPanel,ScenarioMap}.tsx, docs (changelog)

- The left-panel **Effects** tab now appears for every participant with a team (any role); unassigned viewers still see nothing. Assigned players may arm an effect zone template and paint zones on the map at any time (no action/MP or turn limit); terrain (MP-cost) painting remains GM-only. Unit-target effect application stays available via each unit's context menu.
- (Still ahead: library drag-&amp;-drop + radius/unit-apply modals - the effect-template apply engine.)



## Hero 'Other Action' + Select wording + context clamp (Stage 1) - 2026-09-06
**Files:** src/lib/commandLog.ts, src/hooks/useGameEngine.ts, src/components/ScenarioMap/{ContextMenu,ScenarioMap}.tsx, docs (changelog)

- Heroes get an **Other Action** context entry: spends 1 action (soft-confirm at 0; free under Free Move) and logs a generic line - the table roleplays/resolves the deed by hand. OTHER_ACTION action type, undoable.
- Attached-hero wording renamed to **Select {name}** (hero/host), forward-compatible with multiple heroes per ship.
- Context menu position is clamped to the viewport (tooltip-style).



## Effects library — Stage 1: schema, access, editor (2026-09-06)
**Files:** supabase/migrations/077_effect_templates.sql (new), src/lib/effectTemplates.ts (new), src/hooks/useProfile.ts, src/components/{Lobby,EffectEditor/EffectEditor}.tsx, app/effect-editor/page.tsx (new), docs (changelog)

- Global **effect_templates** library (migration 077, apply to DB): DM/admin author; everyone may apply. Template = name/description/color/image_url/scope(unit|zone|both)/magnitude(fixed|caster_input)/default_duration + a modifiers array, so composites (Haunted = ac-2 + morale-1) and special kinds (hp_borrow Sleep, zone entry, zone mp_cost) are authored as data. Rows seeded from the in-code catalog plus Haunted/Sleep/Fire Field/Smoke/Bog examples. RLS + iew_effect_editor/effect_editor access caps and user_has_access cases added.
- Types + row mappers (src/lib/effectTemplates.ts).
- **Effects Library editor** at /effect-editor (3-panel like Unit Editor: left selector, middle authoring incl. a modifier composer, right preview summary). Lobby button in hazard style.
- Note: applying templates into scenarios (tick/refund, zones/radius, image layer bands, hover/hit-testing) is the next stage. 515 tests, tsc clean.



## Map editor: painting 0-MP free hexes works (2026-09-06)
**Files:** src/components/MapEditor/MapEditor.tsx, docs (changelog)

- Standalone Map Editor treated every paint value <= 1 as 'clear', so arming the pen at 0 (free entry) silently erased instead of marking the hex free. Painting now deletes only for cost 1 (the default) and stores 0 as a free-entry hex; the free tint + 0 label render on the canvas.



## Lobby: construction-hazard editor buttons (2026-09-06)
**Files:** `src/components/Lobby.tsx`, docs (changelog)

- The three editor/library buttons (Archfar's Shipyard, Unit Editor/Unit Library, Map Editor/Map Library) now use diagonal black + muted-yellow hazard stripes (`repeating-linear-gradient(45deg, …)`, thin `#8a7a12` border, near-white label) so they read as builders'-yard entries — distinct from the disabled Replay Scenario gray and the green action buttons.

## Lobby: mute editor/library buttons — 2026-09-06
**Files:** `src/components/Lobby.tsx`, docs (changelog)

- Archfar's Shipyard, Unit Editor/Unit Library and Map Editor/Map Library now use a muted slate style (`bg-gray-800/70`, thin `border-gray-600`, `text-gray-300`) so the bright green action buttons (New/Join/Delete Scenario) remain the visual focus.

## Lobby left panel button order + separators — 2026-09-06
**Files:** `src/components/Lobby.tsx`, docs (changelog)

- Lobby left panel reordered to: **Admin Panel · Settings** → separator → **New Scenario · Join Scenario · Replay Scenario** → separator → **Archfar's Shipyard · Unit Editor · Map Editor**, with **Delete Scenario pinned as the very last action** (contextual deletion banner / Request Deletion / Lock sit just above it). Lifecycle column merged into the single action list.

## Delete scenario requires typing the name — 2026-09-06
**Files:** `src/components/Lobby.tsx`, docs (changelog)

- Both scenario-delete flows (creator "Confirm Delete" of a flagged deletion request and "Delete Scenario") now open a modal that requires **typing the exact scenario name** before the Delete button enables (Enter works too; Cancel dismisses). Removes the plain `confirm()` guard.

## Corpses (fallen circles) + Scenario statistics — 2026-09-06
**Files:** `src/lib/{corpseTracker,battleStats}.ts` + tests (new), `src/hooks/useCommandLogRows.ts` (new), `src/components/ScenarioMap/{ScenarioStatsModal.tsx,TopBar.tsx,useCanvasDraw.ts,ScenarioMap.tsx}` (new/changed), `src/components/ScenarioMap/{useCombatActions,useCastActions,useReactionActions}.ts`, corpse-leak audit (`mapGeometry`,`unitMorale`,`fogOfWar`,`archerReaction`,`unitInteractions`), docs (changelog)

- **Corpses**: a dead non-hero is now pure scenery. Its hex is fully passable and it is excluded from every rule system (threat/ZoC, morale, fog reveal, reactions, hit-testing). A deterministic per-hex **fallen-troop pile** (derived from the command log; troop losses count on the hex the unit stood on; GM edits excluded; undo removes rows) is drawn as neutral scattered circles seeded by `q+r` (stable as the pile grows), under live tokens.
- **Scenario statistics** (derived from the log + live units, undo-safe): roster of placed units (excl. GM-deleted, incl. hidden), level, max troops, troops at start of Turn 1 (turn-1 wins, else max), current troops, **troop kills** and **hostile levels** (Σ victim level × troops killed), status Effective/Routed/Killed. Damage sub-steps now carry `payload { killerUnitId, victimLevel }` for attack/retaliation/charge/magic/reaction; DoT/GM award nothing. Sorted friendly → enemy → neutral, heroes first, then level high→low.
- **UI**: a 📊 **Stats** button in the TopBar — visible to the DM during live play and to anyone during replay. Opens a stats panel locally; **Share to all players** posts the summary to Messages (hidden units revealed fully).

## AI assist: heroes & hero-mounted units are player/DM-only — 2026-09-06
**Files:** `src/lib/enemyAI/planner.ts` + `planner.test.ts`, docs (`docs/dev/17-enemy-ai.md`, changelog)

- **Reverts** the previous "heroes ride with AI hosts" logic (combined moves are gone). Heroes are **never AI-controlled**, and neither is any unit with an attached hero — players and the DM play those;
the AI only plots ordinary units. `isAiControllable` now rejects `isHero`
units (lone or attached) and hero hosts. Planner tests updated. 511 tests,
`tsc --noEmit` clean.

## AI assist: smarter planner (v2) — turns, doctrines, target priority — 2026-09-06
**Files:** `src/lib/enemyAI/planner.ts` + `planner.test.ts`, `src/components/ScenarioMap/{AiPanel,ScenarioMap,aiTypes,useCanvasDraw}.tsx`, docs (`docs/dev/17-enemy-ai.md`, changelog, player-manual §12)

- Planner steps now include **turn (60°) and formation**. Formed units rotate to face objectives (1 MP/60° via real `applyMpSpend`, free for Hero/Scattered/Routed, never about-turn/org-drop); previews draw turn glyphs + a formation chip.
- **Doctrine auto by weapon**: ranged-only units stand off (Scattered near contact, keep a gap, no fist-fighting); melee/hybrid engage.
- **Ranged target priority = biggest threat first**: enemy within 2 hexes → Phalanx → Close Order → expected damage breaks ties. Melee prefers targets attacked from the enemy's **rear/flank** and tries cheap flanking approaches (≤ a few turns + a straight leg, real budget); otherwise closes frontally.
- Execution drives turn/formation through the real `rotateUnit`/`changeFormation` with just-in-time validation (affordability/availability). 4 new tests. 510 tests, `tsc --noEmit` clean.

## AI assist: routed flee stops at the map rim — 2026-09-06
**Files:** `src/lib/enemyAI/planner.ts` + `planner.test.ts`, `src/components/ScenarioMap/{AiPanel,ScenarioMap}.tsx`, docs (`docs/dev/17-enemy-ai.md`, changelog)

- Routed fleeing no longer runs off the board: `AiPlanContext.gridRadius` bounds `chooseFleeHex`, so the run stops on the **outer rim** of the grid and never moves beyond it. A unit already at/outside the rim (grid shrunk) stays put — the DM gets a chance to hide the broken unit. AiPanel passes the live map `gridRadius`. +2 tests. 506 tests, `tsc --noEmit` clean.

## AI assist: routed units flee as far as possible — 2026-09-06
**Files:** `src/lib/enemyAI/planner.ts` + `planner.test.ts`, `src/components/ScenarioMap/AiPanel.tsx`, docs (`docs/dev/17-enemy-ai.md`, changelog)

- Routed units on AI teams are now plotted: instead of being skipped they **run away** — each step lands on the reachable hex strictly farthest from the nearest hostile (enemy kill-zone landings penalized), spending all their actions; they never attack. `isAiControllable` no longer excludes Routed; execution guards skip a routed unit's attack step ("X is routing — it cannot attack"). +1 test. 504 tests, `tsc --noEmit` clean.

## AI assist: per-unit opt-out (click ✓ to exclude) — 2026-09-06
**Files:** `src/components/ScenarioMap/{ScenarioMap,AiPanel,aiTypes,useCanvasDraw}.tsx`, `src/lib/enemyAI/planner.ts` + `planner.test.ts`, docs (`docs/dev/17-enemy-ai.md`, changelog, player-manual §12)

- AI selection state lifted to ScenarioMap (`aiTeams`, `aiExcluded`, `aiBusy`); AiPanel is controlled. A **plain click on an AI-eligible token toggles its opt-out** (canvas `onUnitClick` — drags untouched; clicks ignored while Execute runs; reaction-arming takes precedence). Excluded-but-eligible units draw a **grey opt-out badge** in place of the ✓.
- Opt-outs clear at each End Turn (fresh selection per alliance activation); teams persist. Opt-out or team changes invalidate the current idle plot.
- Planner gains `excludeUnitIds` and skips excluded units (+ test). 503 tests, `tsc --noEmit` clean.

## AI assist (GM plotting tool) — 2026-09-06
**Files:** `supabase/migrations/076_ai_assist.sql` (new), `src/lib/enemyAI/{planner,index}.ts` + `planner.test.ts` (new), `src/components/ScenarioMap/{AiPanel.tsx, aiTypes.ts}` (new), `src/components/ScenarioMap/{LeftPanel,useCanvasDraw,ScenarioMap}.tsx`, `docs/dev/17-enemy-ai.md`, docs/changelog + player-manual (§12 + S-33)

- **AI assist** — a Scenario-Settings toggle (`ai_assist_enabled`, migration 076) reveals a GM-only **AI** left-panel tab. Teams dragged into an *AI control box*; eligible units (active-alliance teams only, never deleted/killed/hidden/attached/Routed) wear a fixed-size ✓.
- **Pure planner** (`src/lib/enemyAI/`): deterministic `planAiMoves` over board copies — best expected-damage legal attack (fog-aware, adversarial-alliance-only, under attack cap) else best scored reachable hex (threat/ZOC + terrain aware) using real MP accounting so the AI never plans a soft-enforcement action. 11 tests.
- **Preview** draws route polylines + crossed-swords on attack targets + a ghost at the end hex (dimmed unless hovered); Reset is free (nothing logged). **Execute** replays through the real `performMove`/`performAttack` path one command at a time with Pause / Step / Resume / Cancel remainder; steps are re-validated live and skipped with a message when invalid.
- **Undo**: unit-by-unit by default; an **Undo Execute** macro captures the top `command_log` id before the batch and loops server-validated `undo()` until back at baseline. No schema/RPC changes.
- Non-goals (future): whole-turn auto-director, auto-answered prompts, AI charges/magic/reactions/hero-attach, difficulty knobs, bot accounts. 502 tests, `tsc --noEmit` clean.

## Documentation reorganization — technical menu + player manual (2026-09-06)
**Files:** `docs/README.md` (new), `docs/dev/README.md` (new, technical menu), `docs/dev/01-architecture.md`…`docs/dev/16-ship-builder.md` (new), `docs/players/player-manual.md` (new, single book), `README.md`, `AGENTS.md`, `handover.md` (now a stub), moved: `handover.md` → `docs/dev/changelog.md`, `HANDBOOK.md` → `docs/dev/legacy/HANDBOOK.md`, `NOTEBOOK.md` → `docs/dev/legacy/NOTEBOOK.md`

- Reviewed the entire doc set. verdict: `handover.md` was great history but no reference; `HANDBOOK.md` mixed tech with superseded design prose (formation/AGR/threat/undo/Auth sections stale); `NOTEBOOK.md` examples predated the threat-ratio + formation-modifier changes.
- Reorganized into two menus: **technical** (dev chapters by subsystem, written from `src/lib`/`src/hooks`/migrations, with `file:line` citations) and **player** (a single book with instructions, worked examples, GM-flagged sections, and a 32-shot screenshot manifest with placeholders at `docs/players/screenshots/<id>.png`).
- Examples verified against the real libs via a throwaway vitest file (economy accounting, hero proration, formation-change cost, threat ratings/wounds, and a full 10-roll melee exchange) — corrected several hand-derived numbers (e.g. a 4-MP move from a fresh unit consumes both actions → MP 2/actions 0; melee retaliation count uses the full engaged front, not one row).
- Archive: `docs/dev/legacy/` holds HANDBOOK + NOTEBOOK for mining. Migration status table in `docs/dev/02` flags applied/awaiting/unverified. Spelljammer engine still pending; player manual excludes ship content (dev chapter 16 only). 491 tests, `tsc --noEmit` clean.

# Handover — 2026-08-03

## Unit 5-attack cap (soft) + hero 5-action prorated movement (2026-08-24)
**Files:** `supabase/migrations/060_attack_cap_hero_actions.sql` (new), `src/lib/{moveCost,unitCombat,attackCap}.ts` + tests, `src/types/gameProtocol.ts`, `src/hooks/{useGameEngine,useSupabaseSync}.ts`, `src/components/ScenarioMap/{ScenarioMap,UnitTooltip}.tsx`, `HANDBOOK.md` (§7.10/§4.9/§14), `.scratch/spelljammer-mod/spec.md`, `AGENTS.md`

- **Migration 060** — applied to the DB. `units.attacks_used INTEGER NOT NULL DEFAULT 0`; `units.movement_points_available` → **NUMERIC** (heroes carry 1-decimal fractions, units stay whole); settings seeds `unit_attack_cap = 5`, `hero_actions_per_turn = 5`; `unit_field_to_column` allowlist gains `attacksUsed → attacks_used` (sub-steps may write it).
- **Hero economy** (`moveCost.ts` hero variants): heroes start each turn at **FULL MP + 5 actions** (units start 0 MP / 2 actions); each converted action grants `maxMP/5` MP (`heroMovePerAction`, 1 decimal — maxMP 3 → 0.6; mounted 6 → 1.2). **Fraction carries** (0.6 → 1.2 → 1.8 …; display floors, storage keeps the decimal). `applyHeroMoveCost` spends materialized MP first then converts `ceil((cost − MP)/per)` actions (may go negative — soft); `applyHeroMpSpend` for attach/detach/swap; `computeHeroMoveBudget/Pool` = MP + actions×per; `isHeroMoveAffordable`. `useGameEngine` branches `moveUnitRecorded`/attach/detach/swap on `isHero`; `endTurn` resets heroes to **full effective MP + 5 actions**, units to 0 MP/2 actions + `attacks_used → 0`; spawn mirrors it (heroes spawn with full MP).
- **Attach/detach/swap**: −1 hero MP; when MP < 1 the UI asks **"convert [#] actions to 1 MP?"** (`pendingHeroAttachConversion`/`pendingHeroSwapConversion` modals, [#] = `ceil((1−MP)/per)`); over-budget fallback keeps the old confirm.
- **Unit attack cap** (`attackCap.ts`, soft): every `ATTACK` command counts +1 for non-hero attackers (free-action/charge/AGR-failed included); a defender's actual retaliation counts +1. **Attacker at cap → pause + modal ("attack past the 5-cap?")** → confirm executes + red message (6/5), cancel aborts. **Retaliator at cap → pause + modal** → allow records over-cap + red message; **decline suppresses the counter** (`suppressRetaliation(..., atCap=true)`, works even in simultaneous combat). Stashed-resume pattern: `performAttack` accepts `stashed` (same outcome, no re-roll) so the modal decision resumes without new dice; charging continuation (charge-over/charge-end) handled in both modal handlers.
- Tooltip: `Actions: n/5` heroes / `n/2` units; `Attacks: n/5` (red at cap); `Move` shows `(0.6 MP/action)` for heroes.
- 334 tests (moveCost hero suite + suppressRetaliation cap cases + attackCap); `tsc --noEmit` clean.

## Spelljammer module design docs + Archfar's Shipyard admin entry point (2026-08-24)
**Files:** `.scratch/spelljammer-mod/spec.md` (new), `HANDBOOK.md` (§17 + §14.2/§14.3), `supabase/migrations/059_ship_editor_access.sql` (new), `src/hooks/useProfile.ts`, `src/components/Lobby.tsx`, `AGENTS.md`

- **Spelljammer design closed - v8.1 FINAL; code is canonical** (`src/lib/shipStats.ts` implements it; docs + `.scratch/shipyard-formula/shipyard.csv` align): ships are hero-like (no retaliation/morale/rout, no 5-attack cap - rate of fire = weapons x Fire Cycle x crew). Scenario settings: **sub-turn toggle** (OFF = ground combatants; ON = 5 segments / 1 action per hero), **environment** (Space | Atmosphere; active cap = TopSpeed vs AtmosphereSpd), **firing arcs**. Movement on the fly: **speed per turn**, a Helm action moves `speed/5` hexes and adjusts speed by **Accel = 18 x sails/mass** toward the active cap (**Top Speed** 12/11/10/9, **Atmosphere Spd authored**, Overthrust +2 with skill check + subsystem-damage risk); **MC = hexes to travel per 60 deg turn** (integer, lower = better) with **TE = speed/MC** (1 decimal, higher = better) via the parabola (`u* = clamp(0.33+5.4*fill+0.2*(25/mass-0.5),0.33,0.6)`, `w = clamp(0.4+0.05*rudders,0.45,0.7)`, `TE_max = clamp(3*(25/mass)^0.7,0.8,3)`); differential caps = persistent `Vp - Vt` chase; **hit boxes** (1t = 1 box, only armor + hullR safe, BoxHP = ceil(5 x (1+armorFactor)), weapon anchors S=10/L=20 doubled when reinforced, per-instance pools, hullR 1t/1000gp = +25 Ship HP AND reinforces next-in-order, crew quarters = ceil(crew_count/5), Ship HP = frame base + hullR x 25, **DT flat 15**, repair kits); **crew** = `crew_count` complement (>= min crew) with a `ship_crews` roster; **officer actions** = no bridge `max(1, helmsman Int mod)` / bridge `max(4, 4 + captain Int mod)`; Jettison Heavy = cargo-ejector device (deploys 1-t space mines). Stations + crew reserve + **info war** (Tiny open, Small+ own station only, Command Bridge panel sees all, destroyed -> blackout); captain kit = panel + enable-only (redo / +1 result), no gambits. Heroes never auto-die -> D&D VTT handoff. Migrations 066 (schema) + 067 (seed) + 068 (RLS) + 069 (ship_crews) + 070 (extra_crew -> crew_count).
- **Migration 059 — applied to the DB.** `access_roles.can_view_ship_editor` + `can_use_ship_editor` (BOOLEAN default false), seeded **true only for admin**; `user_has_access` extended with `view_ship_editor` / `ship_editor` cases (mirrors 050).
- **`useProfile`**: `Access.canViewShipEditor` / `canUseShipEditor` added to the matrix (select/fallback/EMPTY_ACCESS).
- **`Lobby`**: admin-only **"Archfar's Shipyard"** button (left panel, `canViewShipEditor`) opens a placeholder "under construction" modal; `canUseShipEditor` will gate the future ship builder.
- Design-docs only + entry point: no ship entities/combat/sub-turn engine yet. 314 tests; `tsc --noEmit` clean.

## Move highlight reflects leftover MP: full pool only when MP is exhausted (2026-08-18)
**Files:** `src/lib/moveCost.ts` + test, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Bug**: `computeMovePool` returned a full MP pool whenever `actionsAvailable >= 1`, so the reachable highlight never shrank as MP was spent.
- **`computeMovePool`** now returns the full pool **only when `movementPointsAvailable <= 0`** (an action materializes a fresh pool); once MP is on hand it returns exactly the leftover MP (an action only refills a pool after the current MP is exhausted).
- **`handleUnitMove`** now builds the droppable reachable map from `computeMovePool` (was `computeMoveBudget` = leftover + all action pools), so the shown highlight and the accepted drop area stay in sync. `computeMoveBudget` import removed from ScenarioMap.
- 314 tests; `tsc --noEmit` clean.

## Movement cone wedge + about-turn settings + hero AGR/cap rules + DM rout (2026-08-18)
**Files:** `supabase/migrations/053_settings_about_turn_hero.sql` (new), `src/lib/moveCost.ts` + test, `src/lib/unitCombat.ts` + test, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/{ContextMenu,ScenarioMap,UnitTooltip}.tsx`

- **Migration 053 — apply to the DB.** Seeds: `about_turn_cost_foot` (1), `about_turn_cost_mounted` (2), `about_turn_org_penalty` (1), `hero_combat_capacity` (0.5 decimal). **Apply to the DB.**
- **Movement cone (item 1)**: white reachable set is now the **full front wedge** (BFS over the two front-arc dirs, keeping facing) — interior zig-zag hexes like `(1,-2)` are droppable, not just the two edge rays. Grey (turn-required) set = turn-cost Dijkstra minus white; never droppable.
- **About-turn (item 2)**: a 180° about-turn is a **single maneuver** charged from settings — foot 1 MP / mounted 2 MP — plus `about_turn_org_penalty` (1) org levels, free for Hero/Scattered/free-move. **Mounted units in Close Order cannot about-turn** (blocked in `rotateUnit` + the cone Dijkstra never faces them rearward, so rear hexes cost 3 MP via 60° turns instead of 2). ContextMenu Rotate 180° shows the dynamic cost/org and is disabled when blocked.
- **Front hero ignores AGR (item 3)**: `resolveCombatSequence` skips the AGR roll when the attacker has a **front-attached hero** (`attachedAttackerHero`). UnitTooltip shows "Front hero — host attacks ignore AGR".
- **Hero combat troop cap (item 4)**: `applyHeroCombatCap` multiplies a side's attack count by `unit_melee_hero_cap` (0.5 default, renamed from `hero_combat_capacity` in migration 058) when a unit strikes a **lone hero** or retaliates against a **hero attacker** (lone or front-attached) — **melee only** (ranged attacks against heroes are uncapped). Note: `only X% of troop can reach hero in melee`. Unit-vs-unit-with-front-hero is unchanged (`hero_attack_split` handles it).
- **DM Rout (item 6)**: GM-only **"Rout Unit"** context-menu action (`useGameEngine.setRouting`, no un-rout), routed through the command log so it's undoable.
- 313 tests; `tsc --noEmit` clean.

## Alliance-wide End Turn, replay co-watch + turn-1 marker, live command_log (2026-08-18)
**Files:** `supabase/migrations/052_alliance_end_turn_replay.sql` (new), `src/hooks/useReplay.ts`, `src/components/ScenarioMap/{ScenarioMap,ReplayOverlay}.tsx`

- **Migration 052 — apply to the DB.** (1) `command_log` published to `supabase_realtime` — the UndoDebugPanel and cross-client `refreshUndoState` update live (they subscribe to `postgres_changes`, which never fired before). (2) `execute_command` relaxed: a **non-GM player may run `END_TURN`'s `SCENARIO` step** while their own alliance holds the turn (free play / null turn stays GM-only; `ALLIANCE` steps stay GM-only). (3) new **`replay_state`** table `(scenario_id PK, mode, cursor, playing, updated_at)` with participant RLS + realtime publish. **Apply to the DB.**
- **Alliance-wide End Turn**: the End Turn button is enabled when `isGM || (currentTurnAlliance !== null && myAlliance === currentTurnAlliance)`; free play (null) is GM-only. The **free-move end-turn warning modal was removed** — ending the turn from free play just starts Turn 1 (free_move auto-off, turn-0-prep behavior from earlier work is unchanged).
- **Replay fixes (items 1–4 of the earlier batch)**:
  - The broadcast `mode:'replay'` handler now mirrors local `setMode` (reset cursor/playing + bump `reloadKey`) — fixing players landing on an empty **0/0** timeline when the DM enters replay.
  - Late joiners **auto-enter replay**: `useReplay` reads `replay_state` on mount (mode + cursor + playing) and applies the persisted cursor once the timeline loads; local mode/cursor/playing are **debounced-upserted** (skipped for broadcast-derived state to avoid echoing). The live realtime-subscribe on `replay_state` was dropped (self-echo would fight an actively-playing local clock — the broadcast channel handles live sync).
  - `turnOneIndex` exposed from `useReplay` (first step whose state has `turn_number >= 1`); `ReplayOverlay` draws a small amber **▲** under the slider at that position.
- **Ranged-drag rings (item 5B)**: while dragging, the movement highlight shows **only** (no unconditional range rings). Range rings + target tint appear **only when hovering a different-alliance valid target**, and the movement highlight is suppressed then.
- 305 tests; `tsc --noEmit` clean.

## Turn/rotate/threat/morale ruleset: free+180° rotates, own-turn gate, kill-zone threat, only-attacks-rout, distance-only moves (2026-08-18)
**Files:** `src/components/ScenarioMap/{ContextMenu,ScenarioMap,UnitTemplateTooltip,UnitTooltip}.tsx`, `src/hooks/useGameEngine.ts`, `src/lib/{moveCost,scenarioPermissions,unitMorale}.ts` + tests, `.scratch/command-log/spec.md`

- **Rotates**: free + 180° rotate options; own-turn gate (non-GM can only act during their alliance's turn — GM overrides via `permRef`/`canActOnUnit`).
- **Kill-zone threat**: threat rating only pressures an attacker standing in the target's front kill zone (front two hexes).
- **Only attacks rout**: movement alone never routs — only an attack (combat or spell) can break morale into a rout.
- **Distance-only moves**: movement costs distance only (turning is a separate paid ROTATE); threat hexes reachable but not passable.
- **Tooltip clamps** (`useTooltipClamp.ts` new): tooltip stays on-screen near the cursor.
- 309 tests; `tsc --noEmit` clean.

**Files:** `supabase/migrations/051_server_authoritative_commands.sql` (new), `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/lib/commandLog.ts` (new), `src/lib/commandHistory.ts` + test, `src/game/GameEngine.ts` + `GameEngine.test.ts` (deleted)

- **Migration 051 — apply to the DB.** `command_log.seq` BIGSERIAL (backfilled by `created_at, id`; unique + `(scenario_id, seq)` index). The live top chain is now totally ordered by `seq` — `(created_at, id)` could tie same-timestamp commands in arbitrary uuid order, which made undo reject valid targets and redo reorder chains.
- **`execute_command` / `undo_commands` / `redo_commands` / `undo_state` RPCs** (SECURITY DEFINER, `SET search_path = public`). All state mutations now flow through a shared **`apply_substeps`** that writes sub-step deltas to `units` / `team_alliances` / `scenarios` **in the same transaction as the log mutation** — the units table and the command log can no longer diverge. The old flow (client `updateUnit` write, then a separate `command_log` insert) was the root cause of undo reverting the wrong state and of un-undoable drift when one write failed.
- **`apply_substeps`** uses a camelCase→snake_case allowlist mirroring `updateUnit()` (unknown field → `RAISE`, never silently skipped), expands `hex` → `hex_q/r/s`, derives `organization_level` from `current_formation`, and applies `from`-deltas in reverse when undoing. Internal only — no client EXECUTE grant.
- **`execute_command`** requires the caller to be a **participant** (`scenario_participants`); **ALLIANCE/SCENARIO sub-steps are GM-only** (they write `team_alliances` / `scenarios`). Server-enforced, not just client-gated. `created_at` default + `updated_at = now()` on all target tables (keeps Lobby recency ordering).
- **`redo_commands`**: redo target = the newest `deleted_at` batch; owner-or-GM permission; **invalidated when any live command has `seq` above the batch's max** (a new action clears redo; LIFO-correct across undo-then-undo chains).
- **`undo_state`**: returns `{ undo: { ids, count, description, playerName, canUndo }, redo: {...} }` from the log alone — drives the Undo/Redo buttons with no client stack.
- **`useGameEngine`**: client-side `GameEngine` stack deleted. `execute`/`undo`/`redo` call the RPCs with optimistic local apply (realtime confirms). New `undoState` cache (from `undo_state`) feeds `canUndo`/`canRedo`/`peekUndoChainLength`, refreshed on mount, on every `command_log` realtime INSERT/UPDATE, and after each action. **A rejected undo no longer corrupts state** — it just shows "Cannot undo…" and refreshes (the old pre-pop + `hydrateFromLog` churn was the "undo does nothing" bug).
- **Cleanup**: types moved to `src/lib/commandLog.ts` (`ActionType/SubStep/UnitChange/CommandEntry/CommandLogRow/parseSubSteps/rowToEntry` + `UndoState`); `src/game/GameEngine.ts` + test deleted; `buildStackFromLog` removed from `commandHistory.ts` (replay + row helpers kept, re-exported so `useReplay`/`UndoDebugPanel` are untouched); `ScenarioMap.tsx` swaps `hydrateFromLog` for `refreshUndoState`.
- **Historical note**: `undo_stack_size` setting (047) is now unused (no client stack) — left in place, harmless. Old pre-051 rows keep their backfilled seqs at the bottom of the chain; they can't be reached by normal undo and are safe to keep or clear.
- 298 tests (GameEngine 7 + buildStackFromLog 4 removed); `tsc --noEmit` clean.

## Fix: joining an open room silently failed when the DM was online (2026-08-11)
**Files:** `src/hooks/useScenarios.ts`, `src/components/Lobby.tsx`

- **Root cause**: the lobby's Room Open badge subscribes a read-only presence channel `presence:${scenarioId}` per scenario. `checkDMOnline` (used by `joinScenario`) tried to open a **second** channel on the same topic; `RealtimeClient.channel()` reused the already-subscribed channel, and `RealtimeChannel.on('presence', …)` on a joined channel **throws** ("cannot add 'presence' callbacks … after 'subscribe()'"). The throw rejected the join even though the DM was online and the room was open.
- **`checkDMOnline`** now reuses the existing lobby presence channel (reads `presenceState()`, short 1.5s poll for the GM) instead of opening a new one; the old one-shot probe remains as a fallback for non-lobby contexts.
- **`Lobby.performJoin`** now toasts **every** join error (was: only messages containing "Game Master"); passwordless-room failures (DM offline, room closed, RLS) are now visible.
- 309 tests; `tsc --noEmit` clean.

## Turn 0 free play: free_move auto-ends at Turn 1 + alliance-gated movement (2026-08-11)
**Files:** `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Turn 0 = free play** (`current_turn_alliance` null, `free_move` ON by default). The End Turn button shows **"End Turn (Free Play)"** in gray instead of a misleading friendly-blue label.
- **`endTurn`**: `leavingFreePlay = currentAlliance === null` → first End Turn sets `turn_number + 1` (Turn 1 begins) AND pushes a `free_move → false` SCENARIO change (rides the command log, undo restores it). Returns `freeMoveEnded`. The DM can still re-enable free move manually later.
- **Movement gating** (`canControlUnit`): GM always overrides; otherwise role-scope gate first; then during free play / free move (`freeMove || turn === null`) role scope is the only gate; from **Turn 1 on**, only units whose alliance group equals `current_turn_alliance` may move/attack/rotate (drag, context menu, keyboard all flow through this). `permRef` now also carries `currentTurnAlliance`, `freeMove`, `isGM`.
- `performEndTurn` passes `freeMove`, applies `setTurnNumber` on `wrapped || freeMoveEnded`, and clears local free move when it ended. Free-move confirm modal copy updated.
- 309 tests; `tsc --noEmit` clean.

## Unit template tooltip in Unit Selector (2026-08-11)
**Files:** `src/components/ScenarioMap/UnitTemplateTooltip.tsx` (new), `src/components/ScenarioMap/UnitSelector.tsx`

- Hovering a template row in the left-panel **Unit Selector** shows a blueprint tooltip (`fixed`, follows cursor, `pointer-events-none` so drag-to-place is unaffected): name/race/⭐Hero header; grid of Level · Size · Movement · **AC (DB `baselineAc`, not recalculated)** · Troops · Troop HP · Max unit HP · AGR · MOR (Fearless in yellow) · Can Charge · Mount · Equip/Weekly gp; weapon list (name, `[2H]`, atk, dice, healing, attacks, magic dimension+shape); formations; and **all 6 save bonuses shown with signs (zeros/negatives included)**.
- 309 tests; `tsc --noEmit` clean.

## Scenario rename via card pencil icon (2026-08-11)
**Files:** `src/components/Lobby.tsx`

- Scenario cards owned by the current user show a **✏️ pencil** next to the name. Clicking opens a **Rename Scenario** modal (prefilled, Enter saves, Cancel/Save, inline error).
- `handleRename` reuses `updateScenarioField(scenarioId, { name })` (already live for GM free_move/room_open toggles — no RLS change) then `fetchScenarios()` so cards/search/aliases refresh.
- 309 tests; `tsc --noEmit` clean.

## Lobby: split DM tag / room badge + My Scenarios / Available filters (2026-08-11)
**Files:** `src/hooks/useScenarios.ts`, `src/components/Lobby.tsx`

- **Bug fixed**: the card's "Room Open/Closed" badge was driven by DM presence, conflating two states. Cards now show **two** tags: **DM Online/Offline** (live presence via `dmOnlineByScenario`) and **Room Open/Closed** (DB `room_open` — whether the DM closed the room to new players).
- **`useScenarios`**: new `myScenarioIds` (scenario IDs where the current user has a `scenario_participants` row, GM or player) — refetched when `currentUser`/`scenarios` change.
- **Lobby filters**: replaced the "Open rooms only" toggle with a segmented **My Scenarios / Available scenarios** control (default **My Scenarios**). My Scenarios keeps `myScenarioIds`; Available keeps `room_open = true` (DM presence not required — it's a find-a-room listing). A user with zero participation auto-falls back to the Available view so the lobby is never empty. Empty-state copy updates per view.
- 309 tests; `tsc --noEmit` clean.

## Lobby "Room Open" badge now tracks live DM presence (2026-08-11)
**Files:** `src/hooks/useScenarios.ts`, `src/components/Lobby.tsx`

- The scenario card's Room Open/Closed badge was driven by the DB `room_open` toggle. It now reflects **live presence**: the lobby subscribes a read-only presence channel per scenario (`subscribeToLobbyPresence`) and flips `dmOnlineByScenario[scenarioId]` when a GM enters/leaves. Badge shows **Room Open** while the DM is in the scenario, else Room Closed.
- Cleanup on scenario-list change/unmount via `unsubscribeFromLobbyPresence`. `joinScenario`'s DM-online gate (`checkDMOnline`) is unchanged.
- 309 tests; `tsc --noEmit` clean.

## Unit Library: read-only access for players via can_view_unit_editor (2026-08-11)
**Files:** `supabase/migrations/050_access_view_unit_editor.sql` (new), `src/hooks/useProfile.ts`, `app/unit-editor/page.tsx`, `src/components/UnitEditor.tsx`, `src/components/Lobby.tsx`

- **Migration 050**: `access_roles.can_view_unit_editor` BOOLEAN (default false), seeded **true for admin/dm/player, false for pending**; `user_has_access` gains the `view_unit_editor` case. **Server-side enforcement**: `unit_templates` RLS enabled — SELECT requires `view_unit_editor`, INSERT/UPDATE/DELETE require `unit_editor` (so players can't write via the API despite the read-only UI). **Apply to the DB.**
- **`useProfile`**: `Access.canViewUnitEditor` added to the matrix (select/fallback/EMPTY_ACCESS).
- **`app/unit-editor/page.tsx`**: entry allowed when `canViewUnitEditor || canUseUnitEditor`; passes `readOnly={!canUseUnitEditor}`.
- **`UnitEditor`**: new `readOnly` prop — editable form wrapped in `<fieldset disabled>`; New/Clone and the sticky Save/Save As/Delete bar hidden; Change Image hidden; all write handlers (`updateFormData`, weapon add/edit/remove, new/clone/save/saveAs/delete, image picker) early-return in readOnly; header shows a "Read-only view — editing requires a DM or admin" badge. Browsing/searching/selecting templates stays active; preview test controls stay live.
- **`Lobby`**: button now reads **"Unit Library"** and shows for `canViewUnitEditor || canUseUnitEditor` (was edit-only).
- 309 tests; `tsc --noEmit` clean.

## Formation change cost: flat % of effective movement, not MP per step (2026-08-10)
**Files:** `src/lib/formationCost.ts` + test, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `supabase/migrations/049_formation_cost_percent.sql` (new)

- **Old**: formation change cost `steps × 2` MP (`formation_change_cost_per_step = 2`). Fast units hopped formations cheaply in one turn; a Phalanx (effective max ~1–2) paid ~2 actions for a single change.
- **New**: a change costs a **flat fraction of the unit's current effective movement** (the full MP pool one action converts to): `getFormationChangeMpCost(oldMax) = Max(1, ceil(oldMax × getFormationChangeCost()))`. Default **50%**.
- **`formation_change_cost_per_step`** setting is now a fraction (0.5 = 50%); migration 049 updates it (key kept, semantic changed). **Apply to the DB.**
- Since the fraction ≤ 1, a change never costs more than one action and never less than 1 MP. Example (base move 3): Scattered eff 4 → Open = 2 MP; Open eff 3 → Close = 2 MP; Close eff 2 → Phalanx = 1 MP; Phalanx eff 1 → Scattered (any steps down) = 1 MP. Leftover rescales: `floor(leftover × newMax / oldMax)`.
- **`steps` parameter removed** from `applyFormationChange` / `isFormationChangeAffordable` and from `pendingFormation` state (cost no longer depends on org-level step count); `useGameEngine.changeFormation` and `ScenarioMap.handleChangeFormation` updated. Confirm modal + red notification now use `getFormationChangeMpCost(unitMaxMP(unit))` and read "1 action".
- 309 tests (formationCost rewritten for flat-% model + example-sequence cases); `tsc --noEmit` clean.

## Area-effect shapes (circle/cube/cone) + magicDimension rename + compact Add-Weapon modal (2026-08-10)
**Files:** `src/lib/weaponParser.ts` + test, `src/types/gameProtocol.ts`, `src/components/WeaponEditorModal.tsx`, `src/components/ScenarioMap/MagicCastModal.tsx`, `src/hooks/useMagicCast.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `supabase/migrations/048_weapon_shape.sql` (new)

- **Migration 048**: `weapons.magic_radius` → `magic_dimension` (idempotent DO block) + `shape TEXT NOT NULL DEFAULT 'circle'`. **Apply to the DB.**
- **Weapon string is now 15 fields**: `...,onSaveHalfOrNeg,savingThrow,shape` — `shape` appended at the **end** (no shift), missing → `'circle'`. `AreaShape = 'circle' | 'cube' | 'cone'`; `isAreaWeapon`/`formatWeaponDisplay`/`getWeaponDisplayText` use `magicDimension`.
- **Shape semantics**: `circle` = dimension is the **radius**; `cube` = **side length** (square centered on click); `cone` = **equilateral-triangle side length** — 60° sector drawn with apex at the **north** point of the triangle's centroid (click point), south edge replaced by an arc centered on the apex (opens south).
- **`magicRadius`/`magic_radius` → `magicDimension`/`magic_dimension`** renamed across: `weaponParser`, `gameProtocol`, `WeaponEditorModal` (compact left form: Name / Damage Dice+Healing / #Attacks·Atk·Range·MaxRange / **Shape·Magic Dimension (ft)·Half-Neg·Saving throw** / 4 toggles), `UnitEditor`, `MagicCastModal`, `ScenarioMap`, `useMagicCast` (open casts carry `rotation: 0`).
- **`MagicCastModal`**: draws the placed shape via `drawAreaShape` (canvas `translate`+`rotate`, then `arc`/`rect`/sector-arc), and `countCovered` uses `pointInArea` (rotates each dot into shape-local coords). **Mouse wheel rotates cube/cone** 15° per notch (`onWheel` → `rotateArea(rotation)`; circle ignored) with a "Mouse wheel rotates the cube · 270°" hint; `MagicCastState.rotation` + `rotate` event ride the same broadcast channel as placement so all clients see the same orientation.
- 304 tests (weaponParser 15-field shape round-trip + old-string default); `tsc --noEmit` clean.

## UnitEditor: unsaved-changes modal, full-width name/saves, formation order, weapon fonts (2026-08-10)
- **Unsaved-changes guard**: a dirty tracker (JSON snapshot vs `formData`) triggers a styled in-app modal (**Save / Don't Save / Cancel**) when you select a different template, click New/Clone, or Main Menu while edited-but-unsaved; a `beforeunload` guard covers tab close. `handleSave` now returns a boolean and marks the snapshot on success.
- **Layout**: Unit Name + Hero is now a **full-width row** above the 2-column grid; **Saving throws** is a full-width row below it. Grid rebalanced: LEFT = Race & Level, Token, Hit Points; RIGHT = Defense, Mount & Charge, Combat & Morale.
- **Formation availability** sorted `Hero, Scattered, Open Order, Close Order, Shield Wall, Phalanx` (Routed stays as the separate always-checked label; Hero is a normal checkbox).
- **Weapons group** fonts/padding shrunk to match the compact fields.
- `tsc --noEmit` clean, 303 tests pass.

## UnitEditor: compact 2-column layout + sticky Save bar (2026-08-10)
- **UnitEditor** mid panel re-laid out into a compact 2-column grid (same UnitTemplate fields): LEFT = Identity (Name/Hero), Race & Level, Token (Size 5-step equal-distance slider + Visual scale), Hit Points; RIGHT = Defense (Base AC/Movement/Armor/Shield), Mount & Charge, Combat & Morale (Aggressiveness/Base morale/Fearless), Saving throws (narrow boxes). Full-width below: Formation availability chips, Unit-Type icon grid (**6→7 cols**), Weapons, calculated summary (compact).
- **Behavior**: toggling **Hero** ON also checks **Fearless**; when **Fearless** is checked the **Base morale** input is disabled.
- **Sticky Save bar** (Save / Save As / Delete) pinned below the form — always visible without scrolling.
- Inline form primitives (`Cell`/`NumInput`/`ReadBox`/`Toggle`) added locally to UnitEditor (UnitEditorModal untouched).
- `tsc --noEmit` clean, 303 tests pass.

## DM editor: editable maxTroopCount + tightened layout (2026-08-09)
- **`maxTroopCount`** is now editable in the DM stat editor (R2 HP row: Current HP | Troop HP | **Max troops** | {Max HP} | {Troops}). `{Max HP}` and `{Troops}` recompute live from the draft; on save, changing `troopHp`/`maxTroopCount` pushes a new `maxUnitHp`, and if capacity shrank, `currentUnitHp` clamps to the new max and `currentTroopCount` clamps to the new max.
- **Layout**: window narrowed `540 → 460px`; number + derived cells use uniform `w-16` boxes (read-only values now styled like inputs via `ReadBox` so columns line up); saving-throw boxes narrowed to `w-10`; selects sized (Formation `w-32`, Mount `w-28`, Size `w-24`); rows left-aligned (removed `flex-1` spacers); toggles sit after fields.
- `tsc --noEmit` clean, 303 tests pass.

## Game-wide undo_stack_size setting + Lobby admin Settings editor (2026-08-09)
- **Bug**: undo only reached ~50 commands (session start) and redo never worked. Causes: (1) client stack `maxSize` was a hard-coded 50, evicting pre-session history in busy play; (2) `GameEngine.removeEntry` filtered the **redo stack**, so the undoer's own realtime UPDATE (from the `undo_commands` RPC soft-delete) wiped its just-created redo entry.
- **Migration 047**: seeds `undo_stack_size = 2000` into the game-wide `settings` table. **Apply to the DB.**
- **`GameEngine`**: `maxSize` is now a lazy getter reading `getSetting('undo_stack_size', DEFAULT_UNDO_STACK_SIZE)` (fallback 2000); `removeEntry(id)` removes from `stack` only (redo survives); `execute(...)` clears `redoStack` (a new action invalidates redo, matching `pushExternal`).
- **`commandHistory.buildStackFromLog`** slices to the setting (2000 default).
- **`SettingsModal.tsx`** (new): admin-only Lobby editor for game-wide settings — each row is key + description + a generic **JSON-text** value input; Save upserts then `invalidateSettingsCache()` + `loadSettings()` so running clients apply changes immediately.
- **`Lobby.tsx`**: separate **"Settings"** button beside "Admin Panel" (`role === 'admin'`).
- 303 tests (updated trim/removeEntry/cap tests + `execute`-clears-redo); `tsc --noEmit` clean.

## Compact DM stat editor + Undo debug panel refresh (2026-08-09)
- **`UnitEditorModal`** (scenario DM editor) regrouped into a one-screen grid: Identity (name + team chip + **Image**), HP (Current/Troop/{Max}/{Troops}), Armor ({Eff AC}/Base + Shield), Movement (MP left/Max MP/{Eff move}), Combat (Actions/Aggressiveness), Morale ({Current morale full-effective}/Base + Fearless), Formation + **Mount** + Can charge, Availability checkboxes, saving throws Str…Cha (labels above), Rank & Token (Level/Size/Visual scale), Weapons. **Save/Cancel pinned** in the footer (no scrolling to save); scroll area is `overflow-y-auto`. Derived `{...}` values recompute live from the draft.
- **Shared `ImagePickerModal`** extracted from UnitEditor (race icons + `unit_images` + upload + remove custom) — used by both editors.
- Modal gains `units` + `alliances` props (for full-effective morale); ScenarioMap passes them.
- **`useSupabaseSync.updateUnit`** now maps `mountId` → `mount_id` and `customImageUrl` → `custom_image_url` (were missing, same bug class as the Max-MP fix).
- **`UndoDebugPanel`**: now displayed oldest→newest (most recent **last**, inline with the message window), highlights the **last active (non-undone)** step, refreshes via realtime + a **5s interval + window focus**, and auto-scrolls to the bottom.
- `tsc --noEmit` clean, 302 tests pass.

## Unit edits broadcast a red message to everyone (2026-08-09)
- `useGameEngine.execute` now sends **EDIT_UNIT** descriptions via `addError` (red) instead of `addMessage` — so when anyone (incl. a player editing their own unit) edits a unit in the scenario DM editor, every client sees a red message. `tsc --noEmit` clean, 302 tests pass.

## Undo debug panel tab (2026-08-09)
- New left-panel tab **"Undo debug"** (curved-arrow-left icon, visible to everyone — `requiresGM: false`), via `src/components/ScenarioMap/UndoDebugPanel.tsx`.
- Lists the scenario's `command_log` (the undo queue), most recent first (limit 200): **Description | Actor (player_name) | Status (`---` / `undid` from `deleted_at`) | Chained (Y/N)**. Latest step highlighted amber.
- Live via realtime INSERT/UPDATE on `command_log` (scenario filter). `tsc --noEmit` clean, 302 tests pass.

## DM stat editor: missing updateUnit mappings (Max MP etc. never persisted) (2026-08-09)
- **Bug**: editing "Movement (max MP)" in the scenario DM editor did nothing — `useSupabaseSync.updateUnit` never mapped `movementPoints` → `movement_points`, so the DB kept the old max; the row's realtime UPDATE then reverted the local value. Moving with MP-left 6 vs stale max 5 made `applyMoveCost` turn the leftover into actions (0 MP / 3 actions).
- **Fix**: `updateUnit` now maps the 7 missing DM-editable fields: `movementPoints`, `troopHp`, `level`, `sizeCategory`, `visualScale`, `formationAvailability`, `isShielded` (all to their `mapUnitToRow` column names).
- `tsc --noEmit` clean, 302 tests pass.

## Movement now triggers routing (morale ≤ 0) + formation-aware morale (2026-08-09)
- **Bug**: a unit that moved into a position that dropped its morale to ≤ 0 did not rout — it only routed once combat happened (even with no casualties). Two causes:
  1. The **Free Move path** (`moveUnitFree`) never ran the post-move morale check — only `performMove` (normal/charge) did.
  2. The routing checks computed threat with the **default heuristic** (rear = ×2), while the **tooltip** used the formation's `threat_arcs`/`double_threat_arcs` — so the displayed morale could disagree with what the checks subtracted.
- **Fix**:
  - New pure `shouldRout(unit, units, alliances, formation)` in `unitMorale.ts` (morale ≤ 0, respects fearless/already-routing).
  - `computeEffectiveMoraleModifier(unit, units, alliances, formation)` now takes the **formation object** (was just a number) and uses its `morale_modifier` **and** threat arcs via `calcEnemyThreats` — matching the tooltip. All 10 combat/cast/cascade/customDraw callers updated to pass `formationsMap[X] ?? null`.
  - New `maybeRoutAfterMove(unit, targetHex)` in ScenarioMap runs the post-move check (moved unit + units adjacent to landing) and is now called from **both** `performMove` and the **Free Move** path, so movement always routs a broken unit.
- 302 tests (4 new: 3 `shouldRout` + formation-threat-arc consistency); `tsc --noEmit` clean.

## Team/Alliance self-heal refresh for players (2026-08-09)
- **Bug**: a player already on the map kept seeing all tokens as **blue/friendly** (alliance ring + assignment) until they quit and rejoined, even after the DM assigned them a team and set alliances. Team control worked; the alliance coloring/data didn't refresh live.
- Root cause path: `scenario_participants.team` and `team_alliances` load on mount + realtime `postgres_changes` (`event:'*'`), but events weren't reaching players' clients → stale "all friendly" until a fresh fetch (rejoin).
- **Fix**: `useParticipants` and `useTeamAlliances` now also **re-fetch every 10s and on window focus/visibilitychange** (`refreshRoster` / `refreshAlliances`), so DM team/role/alliance changes catch up within seconds regardless of realtime delivery. No code elsewhere needed — `myTeam`/`alliances` already drive control + rendering.
- Optional live-DB check if realtime still matters: `SELECT tablename FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public';` — ensure `scenario_participants` and `team_alliances` are published (migrations 029/031).
- `tsc --noEmit` clean, 298 tests pass.

## Server-Authoritative Undo (2026-08-09)
**Files:** `supabase/migrations/046_undo_rpc.sql` (new), `src/game/GameEngine.ts` + `GameEngine.test.ts` (new), `src/hooks/useGameEngine.ts`

- **Bug**: undo was client-side per-player; stacks only synced via command_log INSERTs, so remote undos (soft-deletes = UPDATEs) were invisible to other clients. A stale stack let a player undo their own move even after another player moved (out of order).
- **Migration 046**: `undo_commands(p_scenario_id, p_target_ids)` SECURITY DEFINER RPC — recomputes the **live top chain** from the log (walk back from last `deleted_at IS NULL` row through consecutive `chained`), rejects unless `p_target_ids` is exactly that chain, rejects unless caller is the scenario GM or owns the chain, then soft-deletes (idempotent, `deleted_at IS NULL` guard). **Apply to the DB.**
- **`useGameEngine.undo`**: pops locally, calls the RPC; on success applies the inverse (existing code). On rejection → `hydrateFromLog()` to reconcile + message "Cannot undo — another player has moved since…".
- **`subscribeToCommandLog`**: added an UPDATE listener — `deleted_at` set → `GameEngine.removeEntry(id)` (stack + redo); cleared → `undeleteEntry` (re-add, idempotent). Keeps all clients' stacks in sync with remote undo/redo.
- **`GameEngine`**: `peekTopChain()` (non-destructive), `removeEntry`, `undeleteEntry`; `pushExternal` now clears the local redo stack (a remote action invalidates redo).
- 298 tests (6 new GameEngine tests); `tsc --noEmit` clean.

## isHealing weapon flag + heal resolution + reusable weapon editor (2026-08-08)
**Files:** `supabase/migrations/045_weapon_is_healing.sql` (new), `src/lib/weaponParser.ts` + test, `src/lib/spellDamage.ts` + test, `src/lib/unitStats.test.ts`, `src/components/WeaponEditorModal.tsx` (new), `src/components/UnitEditor.tsx`, `src/components/ScenarioMap/{UnitEditorModal,ScenarioMap,ContextMenu,UnitTooltip,MagicCastModal}.tsx`

- **Migration 045**: `weapons.is_healing` (BOOLEAN default false) + **weapon-string shift** — `false` inserted right after the damage-dice field in every entry (units + unit_templates), idempotent. New 14-field format: `name,attackBonus,damageDice,isHealing,range,maxRange,magicRadius,reach,noRetaliation,freeAction,isTwoHanded,numberOfAttacks,onSaveHalfOrNeg,savingThrow`.
- **`weaponParser`**: `Weapon.isHealing` (index 3, missing → false); `formatWeaponDisplay` → `{name} {N}x +{B} {dice}(h) {range}hex {magicRadius}ft`. Applied in UnitEditor list, DM editor list, ContextMenu rows, UnitTooltip (`(h)` hint).
- **Reusable `WeaponEditorModal`** (extracted from UnitEditor's inline modal; self-fetches the `weapons` library; all fields incl. **isHealing checkbox next to Damage dice** + half/save + freeAction/noRetaliation). UnitEditor refactored onto it (dropped ~15 inline state vars). **UnitEditorModal (DM editor)** replaced the raw `weaponString` text field with a full weapon editor (list + add/edit/remove), saving a `weaponString` change through EDIT_UNIT.
- **Healing resolution** (same mechanic as damage, capped at maxUnitHp):
  - **Single-target** (`isHealing && magicRadius <= 0`): `performHeal` rolls the dice, heals the attacked unit (`min(maxUnitHp, current+heal)`, troops derived), `HEAL` substep, action cost unless `freeAction`, no AGR/retaliation/morale/arc/alliance checks.
  - **Area** (`magicRadius > 0`): flows through the magic cast window; `resolveSpellDamage` gained `isHealing` (each troop heals base capped at troopHp, **no save**); `handleResolveCast` applies heal up to maxUnitHp, no rout cascade; MagicCastModal hides the save stat/DC/half controls for healing ("Healing spell — restores HP…").
- 292 tests (weapon parser 14-field + heal mode in spellDamage); `tsc --noEmit` clean. **Apply migration 045 to the DB** (shifts all existing weapon strings).

## Spell Save Stats — weapons fields + unit 6 stat bonuses (2026-08-08)
**Files:** `supabase/migrations/044_spell_save_stats.sql` (new), `src/lib/weaponParser.ts` + test, `src/types/gameProtocol.ts`, `src/lib/templateMappers.ts`, `src/hooks/useSupabaseSync.ts`, `src/components/UnitEditor.tsx`, `src/components/ScenarioMap/UnitEditorModal.tsx`, `src/hooks/useMagicCast.ts`, `src/components/ScenarioMap/MagicCastModal.tsx`, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Migration 044**: `weapons` gains `on_save_half_or_neg` (BOOLEAN default true) + `saving_throw` (TEXT default 'Dex'); `unit_templates` and `units` each gain `str/dex/con/"int"/wis/cha` (INT default **0**). These columns store the **save bonus directly** (not scores) — default 0. **No weapon_string rewrite** (dev stage; existing content fixed manually — older 11-field strings parse with defaults `true`/`Dex`).
- **`weaponParser`**: `SaveStat` + `SAVE_STATS`; `Weapon` gains required `onSaveHalfOrNeg` + `savingThrow`; string format is now 13 fields (indices 11–12); missing → `true`/`Dex`.
- **Add Weapon modal** (UnitEditor): Half/Negate checkbox + Saving Throw select, pre-filled from the picked library row, saved into the weapon string. Template editor gains a 6-stat "save bonuses" row; DM stat editor (`UnitEditorModal`) gains the 6 stat fields.
- **Stats plumbing**: `UnitTemplate`/`Unit` types, `templateMappers`, `useSupabaseSync` (row↔unit, `updateUnit`, spawn copies template→unit) all carry the 6.
- **Magic cast**: `MagicCastState.saveBonus` → `saveStat: SaveStat` + `targetStats` (the target's 6 bonuses captured at `openCast`). Modal replaces the Save Bonus stepper with **6 stat buttons** (active highlighted, showing the target's bonus); Save DC stepper stays; Half/Negate checkbox stays (defaults from `weapon.onSaveHalfOrNeg`). `handleResolveCast` uses `targetStats[saveStat]` as the save bonus.
- 287 tests (weapon parser 13-field round-trip + old-string defaults); `tsc --noEmit` clean. **Apply migration 044 to the DB.**

## Storage listing — paginate past the 100-item page limit (2026-08-08)
- Supabase Storage `list()` returns at most **100 objects per request** by default. It is NOT a hard total cap — you loop `limit` + `offset` to get everything.
- **`UnitEditor.tsx` `loadUserImages`** (unit_images) used bare `.list()` → silently capped at 100. Now paginates (pageSize 100, `offset += data.length`, break on short page).
- **`MapEditorPanel.tsx` `loadImages`** (map_images) paginated with `pageSize 1000` and advanced `offset += pageSize` — brittle if the server clamps the limit (could break early or skip pages). Now uses `pageSize 100` and `offset += data.length` (robust regardless of server cap).
- `tsc --noEmit` clean, 286 tests pass.

## Weapons Library: free_action + no_retaliation (2026-08-08)
- **Migration 043**: `weapons` table gains `no_retaliation` / `free_action` (BOOLEAN, default false). Existing ranged rows backfilled `no_retaliation = true` (preserves the prior modal heuristic `range > 1`). Spells are weapons (`magicRadius > 0`) and need these flags.
- **UnitEditor** "Add Weapon" modal now pre-fills both toggles from the picked library row: `setWeaponNoRetaliation(weapon.no_retaliation ?? (nextRange > 1))` and `setWeaponFreeAction(weapon.free_action || false)` (`applyWeaponFromLibrary`; `weaponsLookup` type extended).
- `tsc --noEmit` clean, 286 tests pass. **Apply migration 043 to the DB.**
- Todo added (`.scratch/potential-improvements.md` → "Magic / Spells"): **effect list** (buffs/debuffs with durations) and **saving-throw list in unitTemplate**.

## Settings 2nd Pass — more constants moved to `settings` (2026-08-08)
**Files:** `supabase/migrations/042_settings_more.sql` (new), `src/lib/settingsCache.ts` (+`getBandSetting`), `src/lib/unitMorale.ts`, `src/lib/unitStats.ts`, `src/lib/unitCombat.ts`, `src/lib/formationCost.ts`, `src/hooks/useGameEngine.ts`, `src/hooks/useSupabaseSync.ts`, `src/components/ScenarioMap/{ScenarioMap,ContextMenu}.tsx`

- **Migration 042 seeds** (all `getSetting`/`getBandSetting` with matching code fallbacks): `actions_per_turn` (2), `turn_start_mp` (0), `formation_change_cost_per_step` (2 → `getFormationChangeCost()`), `charge_full_distance` (2), `hero_attach_max_size` (200), `wounds_morale_factor` (10), `isolation_penalty` (1), `charging_threat_multiplier` (2), `threat_increment_level` + `threat_increment_troop_count` (band JSONB), `row_capacity_by_size` (band JSONB).
- **Threat rating** now reads level + troop bands via the new `getBandSetting(key, fallbackBands, input)` helper; **size** component stays hard-coded `(sizeCategory/100)²` by design.
- **Row-capacity duplicate fixed**: `unitStats.getRowCapacityBase()` is the single base-by-size source (`row_capacity_by_size` setting); `getRowCapacity` (size_categories table, fallback → base) and `unitCombat.computeRowCapacity` (base × mult) both delegate to it. Removed the unused `computeRowCapacity` import from ScenarioMap.
- **Turn/spawn**: END_TURN resets to `turn_start_mp` / `actions_per_turn` (`useGameEngine`); unit spawn uses the same (`useSupabaseSync`).
- **Charge/attach**: `chargeDistance < charge_full_distance` (full-charge free attack + overlay) and `hero_attach_max_size` (attach eligibility) read settings.
- 286 tests (2 new settingsCache band tests); `tsc --noEmit` clean. **Apply migration 042 to the DB.**

## Settings Table + Hero Attack Split 30% (2026-08-08)
**Files:** `supabase/migrations/041_settings.sql` (new), `src/lib/settingsCache.ts` + `settingsCache.test.ts` (new), `src/lib/unitCombat.ts`, `src/lib/unitCombat.test.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Migration 041**: `settings(key TEXT PK, value JSONB, description, updated_at)`. RLS: SELECT for `authenticated`; INSERT/UPDATE/DELETE only for `profiles.role = 'admin'` (ready for a future admin Settings UI — no schema change needed). Seed: `hero_attack_split = 0.3`.
- **`settingsCache.ts`**: in-memory module cache mirroring `formationCache` — `loadSettings()` (fetch once), `getSetting<T>(key, fallback)` sync read, `invalidateSettingsCache()`. The supabase client is **dynamically imported** inside `loadSettings()` so lib files that only *read* settings stay importable in test envs (no Supabase env vars).
- **`unitCombat.ts:189`**: hero split now `Math.ceil(totalCount * getSetting('hero_attack_split', 0.3))` — **30%** (was hard-coded 25%). Code fallback matches the seed, so behavior is correct even before the cache populates.
- **Combat messages now report the split**: `CombatOutcome` gained `firstStrikeHeroAttacks` / `retaliationHeroAttacks` (the hero's own roll subset). The log line breaks the volley into the unit's share (`— X strikes first — N attacks, H hits, C critical, A damage (T troops)`) followed by the hero's own share (`. {Hero} took N attacks, H hits, C critical, A damage (T troops)`) — resolved against the hero's AC/troop HP, not a flat damage %.
- `ScenarioMap` mount calls `loadSettings()` (combat only runs there).
- 284 tests (3 new settingsCache tests mock the supabase client); `tsc --noEmit` clean. **Apply migration 041 to the DB.**
- Note: editing settings straight in the table is a stopgap — a **GM/admin Settings UI is a planned follow-up** (RLS + `invalidateSettingsCache()` already support it).

### Future: settings 2nd-pass candidates (still parked)
- **Combat/turn**: `agr_die_sides` (10, `unitCombat.ts:228`), `attack_die_sides` (20, `unitCombat.ts:93`), `crit_roll` (20) / `crit_multiplier` (2, `unitCombat.ts:161,167`), `morale_break_threshold` (<= 0).
- **Movement/charge**: `charge_over_cost` (2, charge-over modal).
- **Infra**: `undo_stack_size` (50, `GameEngine.ts:34`).
(Moved already: actions_per_turn, turn_start_mp, formation_change_cost_per_step, charge_full_distance, hero_attach_max_size, wounds_morale_factor, isolation_penalty, charging_threat_multiplier, threat_increment_level, threat_increment_troop_count, row_capacity_by_size.)

## Charge-Over (Overrun) After a Full Charge Attack (2026-08-08)
**Files:** `src/lib/chargeOver.ts` + `chargeOver.test.ts` (new), `src/lib/formationRules.ts` (used `canChargeThrough`), `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- After a **full charge attack** (`chargeDistance >= 2`), if all hold the attacker is prompted to ride over the target and land on its far side:
  1. attacker did not rout / was killed in that combat
  2. target is charge-through-able from the charger's approach arc (post-combat formation — **Routed** if the attack broke/killed it, else `charge_through_arcs` from migration 027; dense fronts only over-run-able from the flank)
  3. target is in the charger's front arc
  4. charger can afford **2 MP** (capacity incl. action pools) — this IS the cost of the 2-hex overrun, no extra charge
  5. the landing hex behind the target (cube `t*2 − c`) is empty
- **`chargeOver.ts`**: pure `computeChargeOverLandingHex` + `isChargeOverEligible` (8 tests). `performAttack` now returns `{ attackerRouted, attackerKilled, defenderRouted, defenderKilled }`.
- **Prompt** (`pendingChargeThrough` modal): Yes → `performChargeEnd(attacker, true)` **then** a standalone `MOVE` (2 MP via `applyMoveCost`) so the overrun is a **separate undo entry** (CHARGE_END stays chained to ATTACK). Attached hero mirrors the combined charge: −2 hero MP, hero hex follows. No → normal `performChargeEnd`.
- `moveUnitRecorded` gained an optional `description` override (charge-over logs "charged over X and landed at ...").
- 281 tests; `tsc --noEmit` clean.

## Replay for Pending Users — suppress "GM has left" banner (2026-08-08)
- Pending users (role NULL, `can_view_replay` per migration 025 access matrix) open replays via Lobby → `onReplayScenario` → `ScenarioMap replayMode`. Replay playback (`ReplayOverlay`, `useReplay`) was never gated by `dmGone`/`controlsLocked` — but the **"GM has left — controls disabled"** banner (`ScenarioMap.tsx`) showed for them because presence sees no GM, implying replay was locked.
- Fix: banner condition now also excludes `inReplay` (`dmGone && !isGM && !inReplay`). Live controls are locked by replay mode anyway; the overlay's play/seek/step controls are self-contained. Pending viewers already had command_log SELECT via migration 024, so the timeline loads.
- `tsc --noEmit` clean, 273 tests pass.

## Attached Hero: Front/Back Swap + Combined-Move MP Sharing (2026-08-08)
**Files:** `src/game/GameEngine.ts`, `src/lib/moveCost.ts` + `moveCost.test.ts`, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ContextMenu.tsx`, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Front/Back swap** (`SWAP_HERO_POSITION` action): a context-menu item flips an attached hero between front (Leader) and back (Protected), costing **1 hero MP** via `applyMpSpend` (refills from a hero action when MP is 0; free under Free Move). Shown on **both** menus: the host's menu (between Rotate Right and Charge → `Move Hero to {Front|Back}`) and the hero's own menu (after Switch to Unit → `Move to {Front|Back}`). Undoable + realtime via the command log. A back-attached hero is untouched by the host's damage sharing; front shares (existing `attachedPosition` semantics).
- **Combined move drains BOTH MPs**: dragging a host with an attached hero deducts the path cost from host *and* hero (`applyMoveCost` each), and the hero's hex follows the host. `moveUnitRecorded`/`moveUnitFree` take an optional `attachedHero` and emit a second MOVE sub-step (one command → one undo). Over-budget uses the existing **confirm modal** (soft enforcement) with combined names/actions shown; confirming moves anyway and can push either side negative (red notification). The hero being dragged away is still a detach + solo move.
- **Charge** with an attached hero also drains the hero's MP (affordability checked on both).
- **`computeMoveCapacity(unit, maxMP)`** added (true capacity = leftover MP + actions×pool, no `Math.max(1, actions)` fudge) — documents the "either side at 0 ⇒ no further move" rule; drag overlay caps the host's reach at `min(host pool, hero pool)`.
- 273 tests; `tsc --noEmit` clean.

## Formation Change 2 MP/Step + Current-Formation Marker (2026-08-07)
**Files:** `src/lib/formationCost.ts` + `formationCost.test.ts`, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ContextMenu.tsx`, `src/components/ScenarioMap/ScenarioMap.tsx`

- **Formation change now costs 2 MP per org-level step** (`FORMATION_CHANGE_COST = 2`). `applyFormationChange` now uses the "1 action = 1 full MP pool" refill accounting (same rule as `applyMpSpend`): materialized MP is spent first, then an action converts to a full pool and only the shortfall is deducted. Returns `{ movementPointsAvailable, actionsAvailable }`; the engine pushes the `actionsAvailable` change to the command log so undo restores it.
  - Accounting example: with 1 MP left + 1 action, a 2 MP change spends 1 from leftover + 1 from the freshly converted pool → 3 MP, 0 actions.
- **Soft enforcement**: an over-budget change opens a confirm modal (`pendingFormation` in ScenarioMap) + red error notification when forced — same pattern as moves/attacks. `isFormationChangeAffordable(unit, steps, oldMax)`.
- **Context menu**: current formation renders as `>Open Order<` in amber + semibold (`ContextMenu.tsx`).
- 15 tests; `tsc --noEmit` clean, full suite 270 passing.

## Org Levels — System Note
- `ORGANIZATION_LEVEL` in `src/types/gameProtocol.ts` is **hard-coded** (Routed 0, Scattered 0, **Hero 0**, Open Order 1, Close Order 2, Phalanx/Shield Wall 3). NOT a `formations` table column.
- The DB's `units.organization_level` column is **denormalized** and **recomputed client-side on load** via `getOrganizationLevel(row.current_formation)` (`useSupabaseSync.ts`), and written back on formation change. So editing the levels map needs **no migration** — existing units reflect new levels immediately. A renumbering experiment (Routed 0 / Scattered 1 / Open 2 / Close 3 / Phalanx+Shield Wall 4) was tried and reverted.

## Threat Formula in Tooltip + Map Image Upload
**Files:** `src/lib/unitMorale.ts`, `src/components/ScenarioMap/UnitTooltip.tsx`, `src/components/ScenarioMap/MapEditorPanel.tsx`, `app/api/map-images/route.ts`, `supabase/migrations/028_map_images_bucket.sql` (new)

- **Tooltip threat row** now shows the formula with raw sums: `-N = (f+fl <sum> + r <sum>) ÷ <myThreat>` — the rear sum already includes its ×2 doubling. `calcEnemyThreats` returns `frontSideSum`/`rearSum`/`myThreat` alongside the rounded values (unitMorale tests updated to `toMatchObject`).
- **Map tab upload** now uses **Supabase storage** (consistent with `unit_images`/`scenario_screenshots`), not the server filesystem:
  - Migration **028** creates the `map_images` bucket (public read, authenticated upload/update/delete).
  - `MapEditorPanel` Upload Image button uploads to `map_images` via `supabase.storage`, sets it as current, and refreshes the list.
  - The image list is read **directly from storage client-side** (paginated past storage's 100-item default) — same pattern as `unit_images`, so there's no Next.js route to cache. The `/api/map-images` route was removed.
- **Apply migration 028 to the DB** before the upload works.

## Synchronous Auth Hydration (fixes login flash + unit-editor redirect)
**Files:** `src/lib/supabaseClient.ts`, `src/hooks/useAuth.ts` (new), `src/hooks/useScenarios.ts`, `src/hooks/useProfile.ts`, `app/unit-editor/page.tsx`

Two symptoms shared one root cause: auth was hydrated via `supabase.auth.getUser()` — a **network round-trip**. During that gap `currentUser` was null (Lobby flashed the sign-in button) and `useProfile`'s `loading` lagged a render behind (the unit-editor guard redirected admins before their role resolved).

- **`useAuth`** (new): subscribes to `onAuthStateChange`, which in supabase-js v2 fires a **synchronous `INITIAL_SESSION`** event from the stored session (localStorage — effectively a cookie). `user`/`authLoading` settle on the first paint; `getSession()` fallback settles no-session users too.
- **`useScenarios`**: `currentUser` now comes from `useAuth` (no network `getCurrentUser()` effect).
- **`useProfile`**: `loading` is now **derived** from a `resolvedUserId` state (`loading = userId !== null && resolvedUserId !== userId`), so it's `true` on the exact render where `userId` appears — not one commit later via an effect. This was the stale-commit race that kicked admins out of the editor. Settles on error too (role stays null/pending, no infinite spinner).
- **`app/unit-editor/page.tsx`**: userId from `useAuth`; shows a Loading screen until `ready = !authLoading && !loading && !accessLoading && !!userId`, then renders the editor or redirects. No flash-redirect.
- Security: hydration only — DB RLS still validates the JWT on every query.

## Formation Combat-Rule Matrix (data-driven)
**Files:** `supabase/migrations/027_formation_combat_rules.sql` (new), `src/types/gameProtocol.ts`, `src/lib/formationCache.ts` (new), `src/lib/formationRules.ts` (new) + test, `src/lib/unitCombat.ts`, `src/lib/unitMorale.ts`, `src/lib/moveCost.ts` (unchanged logic), `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/ScenarioMap/ContextMenu.tsx`, `src/components/ScenarioMap/UnitTooltip.tsx`

Formation combat rules moved out of hard-coded branches into the `formations` table (11 new columns). Editing a row changes combat with no code change.

- **Migration 027**: `melee_target_arcs`, `ranged_target_arcs`, `threat_arcs`, `double_threat_arcs`, `retaliate_arcs` (jsonb front/flank/rear → full/rows/none), `retaliate_vs_ranged`, `can_charge`, `stop_enemy_movement_arcs`, `charge_through_arcs` (reserved), `be_attacked_melee_modifier`, `be_attacked_range_modifier`; `Routed.attack_capacity_multiplier` set to 0. Seeded per the rule matrix (Scattered melee all-arcs @ mult 1 + beAttackedMelee 1.5; Routed melee/ranged none + beAttackedMelee 2.0; ranged vs Open/Scattered/Routed = 0.5; Hero all-arcs front).
- **`formationRules.ts`**: pure helpers (`canMeleeTarget`, `canRangedTarget`, `getThreatMode`, `getRetaliationMode`, `canFormationCharge`, `canStopEnemyMovement`, `canChargeThrough`, `beAttackedModifier`, `getEffectivePosition`). `unitCombat.resolveCombatSequence` now takes optional `attackerForm`/`defenderForm`; applies `beAttackedModifier` to attack counts both directions (defender's modifier on attacker's count; attacker's on defender's retaliation), uses table-driven retaliation, and drops shield (−2 AC) on routed units.
- **`formationCache.ts`**: session-cached `getFormations()`; ScenarioMap loads through it.
- **`ScenarioMap.tsx`**: melee/ranged gates via `canMeleeTarget`/`canRangedTarget` (Scattered can now melee all directions; Routed cannot attack at all); `isRear` via `getEffectivePosition`; `computeThreatHexes` uses `canStopEnemyMovement` (Scattered/Routed no longer block movement); formations load via cache.
- **`unitMorale.ts`**: `calcEnemyThreats` takes the formation row and uses `threat_arcs`/`double_threat_arcs`.
- **`ContextMenu.tsx`**: Charge button uses `canFormationCharge` from the matrix (via `formationsMap` prop).
- **`UnitTooltip.tsx`**: passes formation to `calcEnemyThreats`.
- Tests: new `formationRules.test.ts` (9) + full suite 229 passing, tsc clean.

### Future passes (noted)
- **DM stat editor on ScenarioMap** — edit any unit stat, undoable (log only changed fields in the chain).
- **Map tab reads a map image** in the left panel.
- **Undo message** `(+2 more)` → `[n] items undid`.
- **Downed heroes interactable** (recovery mechanics).
- **Hero + host context menus side-by-side** when stacked.
- **`charge_through_arcs`** wiring (reserved; needs "target other side empty + 2 MP" check).

## Role → Capability Access Matrix
**Files:** `supabase/migrations/025_access_matrix.sql` (new), `src/hooks/useProfile.ts`, `src/components/Lobby.tsx`, `app/unit-editor/page.tsx`

Privileges are now **data, not code** — editing a row in the `access_roles` table changes what a role can do (server-side RLS **and** client button visibility) with no code change.

- **Migration 025**: `access_roles(role PK, can_use_unit_editor, can_create_scenario, can_join_game, can_view_replay)` seeded `admin`/`dm` = all true, `player` = join+replay, `pending` = replay only. RLS: read-open. `user_has_access(permission)` SECURITY DEFINER helper (NULL profile role → `'pending'`). The 016 RLS policies for `scenarios` INSERT (was `role IN ('admin','dm')`) and `scenario_participants` INSERT (was `role IS NOT NULL`) now call `user_has_access('create_scenario')` / `user_has_access('join_game')`.
- **`useProfile`**: loads the matrix once per session (module cache), exposes `access { canUseUnitEditor, canCreateScenario, canJoinGame, canViewReplay }` derived from the current role.
- **`Lobby.tsx`**: button flags (`canCreateScenario`, `canUseUnitEditor`, `canJoin`, `canReplay`) come from the matrix instead of hard-coded role checks.
- **`app/unit-editor/page.tsx`**: guard now checks `access.canUseUnitEditor`.
- Admin panel stays hard-coded to `role === 'admin'` (not a matrix capability); `set_player_role` RPC unchanged.

## Pending Users: Reliable Signup + Read-Only Lobby & Replay
**Files:** `supabase/migrations/023_profile_trigger.sql` (new), `supabase/migrations/024_replay_pending.sql` (new), `src/components/Lobby.tsx`, `app/unit-editor/page.tsx`

**Bug fixed — new signups never appeared as pending.** Profile rows were created lazily by the client (`useProfile` upsert on first load); if `getUser()` raced or the upsert failed, the user had NO profile row — they saw the awaiting-approval screen and could submit a request (an UPDATE matching 0 rows), but nothing persisted and the admin panel listed nothing. Live DB had only 2 profiles, both approved, 0 pending.

- **Migration 023**: `handle_new_user()` SECURITY DEFINER trigger on `auth.users` AFTER INSERT auto-creates the pending profile (`display_name` from `raw_user_meta_data.full_name → name → email`; `role` NULL = pending). Runs as owner → bypasses the client/RLS fragility. Client upsert stays as idempotent fallback.
- **Client profile creation no longer races (`useProfile.ts`)**: the old effect bailed early (`if (cancelled || !user) return`) when `supabase.auth.getUser()` returned null on first paint after an OAuth redirect — so an `auth.users` row existed but the `profiles` upsert never ran (and never retried, deps = `[userId]`). Now `getUser()` is best-effort only (name fallback); the profile is always upserted from `userId` alone. This is the real fix for "signup has no profile row" independent of migration 023.
- **Pending users now get a read-only lobby**: banner ("Your account is awaiting approval — you can browse scenarios and watch replays while your access is reviewed") + request-note form **and** the normal lobby (scenario cards + left panel). Replay button uses new `canReplay = !!currentUser` (was `canJoin`), so pending users can replay; Join stays `canJoin` (pending can't play). Create/UnitEditor/Admin still role-gated; Delete requires `isCreator`.
- **Migration 024**: `command_log` SELECT policy `select_log_pending` — any authenticated user with a `profiles` row (pending included) can read logs for replay (read-only).
- **Search bar** (all users): filters scenario cards by name **and** the creator's live `profiles.display_name` (fetched once per scenario list; falls back to `scenarios.creator_name`), so renames are honored.
- **Unit-editor auth guard**: `/unit-editor` now redirects to the Lobby unless the user's role is `admin`/`dm` (the URL was previously open to pending/players).

## Two-Handed Weapons & Shield Rules
**Files:** `src/lib/weaponParser.ts` (+tests), `src/lib/unitStats.ts` (+ `unitStats.test.ts` new), `src/types/gameProtocol.ts`, `src/game/GameEngine.ts`, `src/hooks/useGameEngine.ts`, `src/hooks/useSupabaseSync.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/ScenarioMap/ContextMenu.tsx`, `src/components/ScenarioMap/UnitTooltip.tsx`, `src/components/UnitEditor.tsx`, `supabase/migrations/022_is_two_handed.sql`, `.scratch/two-handed-weapons/spec.md`

- **`Weapon.isTwoHanded`** added to the CSV weapon string as field #11 (`...IgnoreAttackMultiplier,IsTwoHanded`); older strings default to `false`. `WeaponLookup.is_two_handed`, `Unit.activeWeaponIndex`.
- **Active weapon is now a broadcast unit field** (`units.active_weapon_index`), replacing the old session-local `selectedWeapons` state in `ScenarioMap.tsx`. Switching weapons is a logged `WEAPON_SELECT` command (free move — no MP/action), so undo/redo + realtime sync work; defender retaliation now uses the defender's active weapon (was always weapon[0]).
- **Rules** (reversible/effective — `isShielded` never mutated):
  - `getShieldPenalty(unit)`: 2 when shielded + active weapon two-handed, else 0. `selectWeapon` rewrites `currentAc = baselineAc - shieldPenalty`; tooltip shows `baseline − 2 (two-handed)` and Shielded reads `Yes (dropped — two-handed)`.
  - Selecting a 2H weapon while in Shield Wall is **blocked** (error message); `changeFormation` to Shield Wall is blocked when the active weapon is two-handed; ContextMenu disables the Shield Wall option.
  - Placement: a shielded unit spawned with a two-handed first weapon starts at `currentAc = baselineAc - 2`.
- **UI**: ContextMenu `2H` badge; UnitTooltip `[2H]` marker; UnitEditor Add/Edit Weapon modal Two-Handed checkbox (from `weaponsLookup.is_two_handed`).
- **Migration 022**: `weapons.is_two_handed`, `units.active_weapon_index`. **Apply to DB.** User will set `is_two_handed = true` on real weapon rows manually.
- Tests: weaponParser + new unitStats `getShieldPenalty` suite; 203 passing, tsc clean.

## Centaur Race Fields Not Loading (HD / speed / canCharge)
**Files:** `src/types/gameProtocol.ts`, `src/components/UnitEditor.tsx`

The `Race` type declared `baseSpeed`/`defaultTroopScale`, but the DB column is `base_speed` (and `defaultTroopScale` doesn't exist) — so race speed was never read. The race `<select>` handler also never applied HD, speed, or canCharge.

- `Race.baseSpeed` → `base_speed` (removed the nonexistent `defaultTroopScale`).
- Race dropdown `onChange` now sets `level = base_hd`, `movementPoints = base_speed`, `canCharge = can_charge`.
- `createBlankTemplate` seeds the same from the first race.
- Templates saved *before* this fix keep stale values — reopen + re-save to pick up corrected defaults.

## Combat Retaliation — Reach Simultaneous vs Ordered
**Files:** `src/lib/unitCombat.ts`, `src/lib/unitCombat.test.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `.scratch/combat-system/spec.md`

Reach now decides both strike order and retaliation suppression:
- `suppressDefenderRetaliation` replaced by **`suppressRetaliation(outcome, retaliatorKilled, retaliatorRouted, simultaneous)`**.
- **Equal reach = simultaneous**: both sides exchange regardless of killed/routed; morale evaluated after both strikes.
- **Mismatched reach = ordered**: the non-reach side is denied its counterattack if the first strike killed or routed it.
- `performAttack` derives the retaliator's killed/routed from first-strike damage only (no circularity — the retaliator never takes its own retaliation), then final HP/morale both ways. Denial message: `. X killed/routed by the first strike — no retaliation` for either side.
- Tests: 3 old swapped for 5 new. Combat spec marked `done`.

## Routing Units Exert No Threat + Tooltip Readout
**Files:** `src/lib/unitMorale.ts`, `src/lib/unitMorale.test.ts`, `src/components/ScenarioMap/UnitTooltip.tsx`

- `calcEnemyThreats` now skips `other.isRouting` — a routed enemy pressures no one's morale (matches `computeThreatHexes`). 2 tests added.
- Tooltip `Threat:` row reads `0 routed, was X.XX` for a routing unit.

## Map Editor Real-Time Preview + 10× Scale
**Files:** `src/components/ScenarioMap/MapEditorPanel.tsx`

- Image select, Offset X/Y, and Scale sliders now forward `onPreviewChange` immediately — the map reflects changes live; Save still persists to `map_data`.
- Scale range raised to `0.1–10` (was 0.1–3).

## Cross-Session Undo + Realtime Command Log Sync
**Files:** `src/lib/commandHistory.ts` (+ tests), `src/game/GameEngine.ts`, `src/hooks/useGameEngine.ts`, `src/hooks/useSupabaseSync.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `vitest.config.ts`

- **`commandHistory.ts`** (new, pure): `buildStackFromLog(rows)` rebuilds the undo stack from `command_log` (created_at order, `chained` preserved, 50-cap, JSON `sub_steps`); `buildReplayTimeline(rows)` builds a net timeline (skips soft-deleted/undone rows) with full `ReplayState` snapshots per command group; `replayStateToUnits(state)` renders a step's units.
- **`GameEngine`**: `SubStep.payload` (JSONB-safe snapshot, ignored by live apply, read by replay); `loadStack()` + `pushExternal()` (dedupe append, 50-cap).
- **`useGameEngine`**: `hydrateFromLog(scenarioId)` rebuilds the stack on mount; `subscribeToCommandLog(scenarioId)` appends remote inserts in real time (postgres_changes, deduped). Because the log is scenario-scoped, every client sees the **same global timeline**, enforcing the sequential-LIFO undo rule across clients.
- **`useSupabaseSync`**: `addUnitFromTemplate` returns the **full spawned `Unit`** (not just id); `placeUnit(unit)` records the complete unit snapshot as a PLACE payload — replay never depends on live templates or unit rows.
- **`vitest.config.ts`** (new): declares the `@` → `./src` alias. Previously unset; tests only passed because libs imported *types* from `@/types/gameProtocol` (esbuild-elided). `formationCost.ts` imports a *value* (`getOrganizationLevel`), forcing the fix.
- Migration 018 (`baseline_snapshot`) was **created then dropped** — replay starts from the log head; no baseline needed.

## Replay (Read-Only Playback)
**Files:** `src/hooks/useReplay.ts` (new), `src/components/ScenarioMap/ReplayOverlay.tsx` (new), `src/hooks/useHexGrid.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/Lobby.tsx`, `app/page.tsx`, `supabase/migrations/019_replay_watch.sql`

- **`useReplay`**: loads `command_log` → `buildReplayTimeline`; playback cursor/playing/speed (0.5/1/2/4), seek/play/pause/step; derives `replayUnits`/`replayAlliances`/`replayTurnNumber` at cursor (0 = empty world). Co-watch via shared-registry realtime broadcast channel `replay:${scenarioId}` — pass-the-clicker: anyone can grab control, viewers follow seeks but keep their own speed.
- **ReplayOverlay**: amber REPLAY frame + banner + playback bar (play/pause, scrubber, frame-step, speed). Distinct from live UI.
- **Mode 1** — Lobby "Replay Scenario" button → map opens with `replayMode` prop. **Mode 2** — GM-only "Replay scenario" toggle in the live top bar flips the whole session into replay; "Back to Play" returns.
- **`useHexGrid.readOnly`**: pan/zoom/hover preserved; unit drag-move, attack, context menu disabled (shared by replay and DM-gone lock).
- Migration 019: `select_log_any_approved` SELECT policy on `command_log` so any approved user can watch replays.

## Top Bar Restructure
**Files:** `src/components/ScenarioMap/ScenarioMap.tsx`

- Live play: `Scenario Map - [role] | Undo | Turn [n] | End Turn | Free Move | Replay scenario` + far right `Exit to Lobby`.
- In-session replay (GM): `... | Turn [n]` + far right `Back to Play`, `Exit to Lobby`. Standalone replay: `... | Turn [n]` + `Exit to Lobby`.
- **End Turn is GM-only** (disabled/greyed for players — fixes players incrementing the local counter without DM). **Free Move** is GM-only.

## New Scenario Starts With Free Move ON + End-Turn Reminder
**Files:** `src/hooks/useScenarios.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- `createScenario` inserts `free_move: true`.
- DM clicking End Turn while Free Move is ON gets a yellow soft-reminder modal ("End Turn anyway" / "Cancel") — no enforcement.

## Context Menu — Formation Ordering + Click-Outside
**Files:** `src/components/ScenarioMap/ContextMenu.tsx`

- Formations shown **by org level descending** (higher on top), "Line - " prefixes removed, options more than +1 org level above current are disabled (recomputed each render).
- Closes on **any click outside** via `pointerdown` capture (covers mouse/touch/pen before other handlers) + Escape.

## DM-Leave Disables All Player Controls
**Files:** `src/hooks/useScenarios.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- Every client now subscribes to presence (previously only the GM did); on DM-leave, non-GM clients set `dmGone` → `controlsLocked` (reuses the replay read-only path): no drag/attack/context menu, Undo/End Turn/Free Move hidden, LeftPanel hidden, keyboard gated, pending modals no-op. Red banner "GM has left — controls disabled". Pan/zoom/tooltip stay; `Exit to Lobby` remains.
- Note: presence `timeout` config is **not supported** client-side in `@supabase/realtime-js@2.109` (verified) — hard-disconnect detection is server-default (~20s); graceful exits are instant.

## Charge! Mechanic
**Files:** `src/lib/moveCost.ts` (+ tests), `src/lib/formationCost.ts` (+ tests), `src/lib/unitCombat.ts`, `src/lib/unitMorale.ts` (+ test), `src/types/gameProtocol.ts`, `src/hooks/useSupabaseSync.ts`, `src/game/GameEngine.ts`, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/ScenarioMap/ContextMenu.tsx`, `src/components/ScenarioMap/UnitTooltip.tsx`, `supabase/migrations/020_charge.sql`, `.scratch/charge-mechanic/spec.md`

- **`computeChargeReachable`**: front-arc BFS wedge (no turning) bounded by one action's MP pool — 1→2 hexes, 2→3, 3→4 fan; occupied blocks.
- **`nextLowerFormation`**: Phalanx/Shield Wall → Close Order → Open Order → Scattered (floor; never Routed).
- **`resolveCombatSequence(..., isCharging)`**: threads the existing `executeAttacks` double-damage flag (was always `false`).
- **Charge flow**: Charge! (prereq ≥1 action, not Scattered) locks Rotate + Formation and sets `isCharging`/`chargeDistance` — **no MP/action deducted at initiation** (consumed normally during the charge move). Overlay: cost-1 amber (premature), cost-2+ white. Full charge (≥2 hexes) → drag onto enemy = free double-damage attack, then drop 1 org level. Premature → confirm modal (attack normally, costs an action, still drops org). End turn forfeits unused free attacks (org drop).
- **Threat doubling**: `computeThreatRating` returns 2× while charging (tooltip `X.XX (2× charging)`; feeds enemy morale + AGR).
- **Free Move also makes rotate/formation free**: `useGameEngine` gained a `freeMove` prop; rotate/formation skip MP accounting when on.
- Migration 020: `units.is_charging`, `units.charge_distance`.

## Changes by File (this session)

| File | What |
|---|---|
| `src/lib/unitCombat.ts` | `suppressRetaliation` (replaces `suppressDefenderRetaliation`); `resolveCombatSequence` `isCharging` param → 6 call sites |
| `src/lib/unitCombat.test.ts` | 5 new suppression tests; `makeUnit` gains `isCharging`/`chargeDistance` |
| `src/lib/unitMorale.ts` | `calcEnemyThreats` skips `isRouting`; `computeThreatRating` doubles when `isCharging` |
| `src/lib/unitMorale.test.ts` | routing-threat + charging-threat tests; `makeUnit` gains new fields |
| `src/lib/moveCost.ts` | `computeChargeReachable` front-arc wedge |
| `src/lib/moveCost.test.ts` | charge wedge tests (fan-out, occupied blocking, cap) |
| `src/lib/formationCost.ts` | `nextLowerFormation` |
| `src/lib/formationCost.test.ts` | descent + floor tests |
| `src/lib/commandHistory.ts` | **new** — `buildStackFromLog`, `buildReplayTimeline`, `replayStateToUnits` |
| `src/lib/commandHistory.test.ts` | **new** — stack order/cap/chaining, net timeline, PLACE seeding |
| `src/game/GameEngine.ts` | `SubStep.payload`; `loadStack`/`pushExternal`; `ActionType` += `CHARGE`, `CHARGE_END` |
| `src/hooks/useGameEngine.ts` | `hydrateFromLog`, `subscribeToCommandLog`, `charge`, `performChargeEnd` forfeit in `endTurn`, `freeMove` prop |
| `src/hooks/useSupabaseSync.ts` | `addUnitFromTemplate` returns `Unit`; `isCharging`/`chargeDistance` mapping; `placeUnit(unit)` payload |
| `src/hooks/useReplay.ts` | **new** — timeline, playback, co-watch, mode |
| `src/hooks/useScenarios.ts` | `free_move: true` on create; presence subscribe shared |
| `src/hooks/useHexGrid.ts` | `readOnly` mode (replay + DM-gone) |
| `src/components/ScenarioMap/ScenarioMap.tsx` | displayUnits switch, replay mode, DM-gone lock, charge overlay/move/attack, top bar, GM-only End Turn, free-move reminder modal |
| `src/components/ScenarioMap/ReplayOverlay.tsx` | **new** — replay frame + playback bar |
| `src/components/ScenarioMap/ContextMenu.tsx` | org-level ordering, Charge!, rotate/formation lock, pointerdown/Escape close |
| `src/components/ScenarioMap/UnitTooltip.tsx` | `0 routed, was X` + `(2× charging)` |
| `src/components/ScenarioMap/MapEditorPanel.tsx` | real-time preview, scale max 10 |
| `src/components/Lobby.tsx` | "Replay Scenario" button |
| `app/page.tsx` | `{ scenarioId, replay }` session state |
| `vitest.config.ts` | **new** — `@` alias |
| `supabase/migrations/019_replay_watch.sql` | **new** — approved-user SELECT on `command_log` |
| `supabase/migrations/020_charge.sql` | **new** — `is_charging`, `charge_distance` |
| `src/lib/weaponParser.ts` | `Weapon.isTwoHanded` — CSV field #11 (parse/stringify, old strings → false) |
| `src/lib/unitStats.ts` | **new** `getShieldPenalty(unit)` (2 when shielded + active 2H weapon) + `unitStats.test.ts` |
| `src/game/GameEngine.ts` | `ActionType` += `WEAPON_SELECT` |
| `src/hooks/useGameEngine.ts` | `selectWeapon` (free-move, blocks 2H in Shield Wall, rewrites `currentAc`); `changeFormation` Shield Wall block |
| `src/hooks/useSupabaseSync.ts` | maps/persists `active_weapon_index`; spawn shield-drop at `baselineAc - 2` for shielded 2H first weapon |
| `src/components/ScenarioMap/ScenarioMap.tsx` | removed `selectedWeapons`; uses `unit.activeWeaponIndex`; defender retaliation uses active weapon |
| `src/components/ScenarioMap/ContextMenu.tsx` | `2H` badge; Shield Wall disabled for active 2H |
| `src/components/ScenarioMap/UnitTooltip.tsx` | `[2H]` marker; AC breakdown `baseline − 2 (two-handed)`; Shielded `Yes (dropped — two-handed)` |
| `src/components/UnitEditor.tsx` | Two-Handed checkbox in weapon modal; race dropdown applies HD/speed/canCharge; `createBlankTemplate` seeds race fields |
| `src/types/gameProtocol.ts` | `WeaponLookup.is_two_handed`; `Unit.activeWeaponIndex`; `Race.baseSpeed` → `base_speed` (removed `defaultTroopScale`) |
| `supabase/migrations/022_is_two_handed.sql` | **new** — `weapons.is_two_handed`, `units.active_weapon_index` |
| `supabase/migrations/023_profile_trigger.sql` | **new** — `handle_new_user` trigger auto-creates pending profile on auth.users INSERT |
| `supabase/migrations/024_replay_pending.sql` | **new** — `command_log` SELECT policy for pending users (read-only replay) |
| `supabase/migrations/025_access_matrix.sql` | **new** — `access_roles` matrix + `user_has_access`; 016 RLS policies rewritten to read the matrix |
| `src/components/Lobby.tsx` | pending banner + read-only lobby, `canReplay`, scenario search bar (name + live creator alias) |
| `src/hooks/useProfile.ts` | loads `access_roles` matrix; exposes `access { canUseUnitEditor, canCreateScenario, canJoinGame, canViewReplay }` |
| `app/unit-editor/page.tsx` | role guard — redirect to Lobby unless `access.canUseUnitEditor` |
| `src/lib/formationRules.ts` + test | **new** — data-driven combat-rule helpers (melee/ranged arcs, threat, retaliation, charge, stop-movement, beAttacked modifiers) |
| `src/lib/formationCache.ts` | **new** — session-cached `getFormations()` |
| `src/lib/unitCombat.ts` | `resolveCombatSequence` takes optional forms; beAttacked modifiers both directions; table retaliation; shield-drop on rout |
| `src/lib/unitMorale.ts` | `calcEnemyThreats` uses formation threat arcs |
| `src/components/ScenarioMap/ScenarioMap.tsx` | melee/ranged arc gates, `isRear` via matrix, threat-hex ZOC via matrix, formations via cache |
| `src/components/ScenarioMap/ContextMenu.tsx` | Charge button via `canFormationCharge` |
| `src/components/ScenarioMap/UnitTooltip.tsx` | passes formation to `calcEnemyThreats` |
| `src/types/gameProtocol.ts` | `Formation` + 11 rule fields |
| `supabase/migrations/027_formation_combat_rules.sql` | **new** — matrix columns + seed; Routed attack mult 0 |

## Migrations
- **019** (`replay_watch`), **020** (`charge`), **022** (`is_two_handed`), **023** (`profile_trigger`), **024** (`replay_pending`), **025** (`access_matrix`), **027** (`formation_combat_rules`), **028** (`map_images_bucket`) — **written, apply to DB**.
- 018 (`baseline_snapshot`) — **created then dropped** (replay starts from log head). If previously applied, run `ALTER TABLE scenarios DROP COLUMN IF EXISTS baseline_snapshot;`.

## Pending
- Migrations 019, 020, 022, 023, 024, 025, 027, and **028** (`map_images_bucket`) — apply to the DB.
- Set `weapons.is_two_handed = true` on real two-handed weapon rows in the DB (user-managed).
- Reopen + re-save templates created before the race-field fix so they pick up corrected HD/speed/canCharge defaults.
- `UnitEditor.tsx`: `isHero` toggle should force `'Hero'` formation / disable other formation checkboxes — **postponed** until the consolidated interface update.
- Replay animation smoothing (currently step-through states, no smooth movement).
- Replay co-watch "pings" (ephemeral control-click attention rings) — deferred.

---

# Handover — 2026-07-30

## Bug Fixes

### `ignoreMoraleChecks` flag replaces `isHero` routing special case
**Files:** `src/types/gameProtocol.ts`, `supabase/migrations/012_ignore_morale_checks.sql`, `src/hooks/useSupabaseSync.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/UnitEditor.tsx`, `src/lib/templateMappers.ts`, `src/lib/unitCombat.test.ts`

Added `ignoreMoraleChecks: boolean` to `Unit` and `UnitTemplate`. This replaces the `!unit.isHero` special-case routing guard:
- Routing checks now use `!unit.ignoreMoraleChecks` instead of `!unit.isHero`
- Heroes default to `ignoreMoraleChecks: true` when created via `addUnitFromTemplate`
- The UnitEditor has an editable "Ignore morale checks (fearless)" checkbox
- Existing heroes in the DB are set to `true` via the migration

### Bug: Routing units show front-arc threat hexes during drag

### Bug: `ignoreMoraleChecks` lost when unit created from template
**File:** `src/hooks/useSupabaseSync.ts`

`addUnitFromTemplate` set `ignoreMoraleChecks: template.isHero || false`, ignoring the template's own `ignoreMoraleChecks` value — so an undead or fearless-but-not-hero template never carried its flag to spawned units (you'd have to re-check the box on every battle-map unit).

**Fix (line 371):** `ignoreMoraleChecks: template.ignoreMoraleChecks || false`. The full pipeline already existed: `UnitTemplate.ignoreMoraleChecks` (`gameProtocol.ts:85`), `templateMappers.ts` (both directions), UnitEditor checkbox. This was the only missing link.

### Bug: Hero attach position teleport
**Files:** `src/hooks/useSupabaseSync.ts`

When attaching a hero in "Protected mode (rear)", the hero briefly appeared at the rear vertex then teleported to the front.

**Root cause:** The `attached_position` DB column doesn't exist (migration 010 pending). The realtime subscription returned the row without the column (null), overwriting the local `attachedPosition: 'back'`.

**Fixes:**
- Added `attachedPosition` → `attached_position` mapping in `updateUnit` `dbUpdates` (so it syncs once the column exists)
- Rollback path (line 439-449): preserves existing `attachedPosition` when DB row has null
- Realtime update handler (line 219-226): preserves existing `attachedPosition` when payload has null

### Bug: Routing units show front-arc threat hexes during drag
**File:** `src/components/ScenarioMap/ScenarioMap.tsx`

The drag-threat hex loop filtered `isDeleted`, `attachedToUnitId`, `isHero`, but not `isRouting`.

**Fix:** Added `unit.isRouting` to the skip condition at line 620.

### Bug: Hero damage not recorded in combat
**Files:** `src/lib/unitCombat.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/lib/unitCombat.test.ts`

When a hero was attached to the defender, `resolveCombatSequence` correctly split 25% of attacks to the hero and computed `firstStrikeHeroDamage`, but `ScenarioMap.tsx` never read it — hero HP/troops were never reduced and no hero damage appeared in messages.

**Fixes (`unitCombat.ts`):**
- Added `attachedAttackerHero` parameter to `resolveCombatSequence`
- Fixed line 241: `attackCapacityMultiplier` → `defenderAttackCapacityMultiplier` (defender uses its own multiplier when striking first)
- Defender-first-strike split: now uses `attachedAttackerHero` (was incorrectly using `attachedDefenderHero`)
- Defender retaliation: added hero split (25% to attacker's hero)
- Attacker retaliation: added hero split (25% to defender's hero)

**Fixes (`ScenarioMap.tsx`):**
- Computes `attachedAttackerHero` and passes it to `resolveCombatSequence`
- After first strike: if `firstStrikeHeroDamage > 0`, adds a `DAMAGE` subStep for the defender's attached hero (HP + troop count reduction), appends hero damage to the combat description
- After retaliation: if `retaliationHeroDamage > 0`, adds a `DAMAGE` subStep for the attacker's attached hero

### Bug: Damage applied to wrong unit when defender strikes first
**File:** `src/components/ScenarioMap/ScenarioMap.tsx`

When defender strikes first (e.g. Phalanx hits first due to reach), `firstStrikeDamage` is the defender's damage to the attacker, but the code unconditionally applied it to `target` (the defender). Same swap for retaliation.

**Fix:** Added `damageToDefender`/`damageToAttacker` variables that swap based on `outcome.strikerFirst`. All subSteps, hero lookups, and message text now use the correct unit. Message format changed to show who actually struck first.

## New Features

### Attach position modal
**File:** `src/components/ScenarioMap/ScenarioMap.tsx`

Replaced `confirm("Attach X to Y?")` with a 3-button modal:
- **Leader mode (Front)** — hero at front vertex, `attachedPosition: 'front'`
- **Protected mode (rear)** — hero at rear vertex, `attachedPosition: 'back'`
- **Cancel**

### Dynamic threat rating system
**Files:** `src/lib/unitMorale.ts`, `src/lib/unitCombat.ts`

Replaced the old `threatFromLevel` (fixed 1-5 by level only) with a data-driven threat rating and ratio-based morale/AGR interaction.

**`computeThreatRating(unit)`** (exported from `unitMorale.ts`) — additive sum, no floor/cap:
- Level component: 1→0, 2→1, 3-4→2, 5-7→3, 8-12→4, 13-18→5, 19-20→6
- Size component: `(sizeCategory / 100)²`
- Count component: 1-4→0, 5-9→1, 10-19→2, 20-49→3, 50+→4

Examples: Soldier (L3/100/80) = 7, goblin (L1/75/80) ≈ 4.6, dragon (L19/300/1) = 15. A lone hero has count component 0 — can't scare whole formations on its own. Tiny units naturally exert ~0 threat (fly ≈ nothing).

**Morale (`calcEnemyThreats`):** per adjacent enemy, `threat = round(theirThreat / myThreat)`; front/side add `threat`, rear adds `threat + 1` (rear bonus kept). Weak vs strong inverts correctly: goblin next to dragon feels `round(15/4.6)` = 3; dragon next to goblin feels `round(4.6/15)` = 0.

**AGR (`resolveCombatSequence`):** initiation penalty `max(0, round(defenderThreat / attackerThreat) - 1)` subtracted from `attacker.aggressiveness`. Equal or weaker targets: 0 penalty. 2x stronger: -1. goblin charging dragon: -2 (≈ never frontal-charges). Skips unchanged (hero/ranged/rear/routed). Retaliation stays automatic.

**Tests:** all `unitCombat.test.ts` units are L5/100/20 (threat 7 vs 7 → penalty 0), so the 55 tests pass unchanged. `tsc --noEmit` clean.

### Hero visual position
**File:** `src/components/ScenarioMap/ScenarioMap.tsx`

`getAttachedHeroPos` now takes `attachedPosition`. Back uses `(facing + 2) % 6` (rear vertex), front uses `(facing + 5) % 6` (front vertex).

### Hero overlay skip
**File:** `src/components/ScenarioMap/ScenarioMap.tsx`

- `getOverlayForUnit` returns empty for `isHero` (no front-arc red overlay)
- Drag threat hex loop skips `isHero` units

### UI: effective threat display + AGR penalty in message
**Files:** `src/components/ScenarioMap/UnitTooltip.tsx`, `src/lib/unitMorale.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

- Tooltip `Threat:` row now shows `computeThreatRating(unit)` (effective rating) instead of the old fixed `threatFromLevel(level)`
- Morale Factors section: the `enemies` row renamed to `threat`, still showing the MOR penalty breakdown `(front/side: X, rear: Y)`, now computed via the ratio-based `calcEnemyThreats`
- AGR failure message includes the threat penalty: `AGR 5 - 2 threat → need ≤3, rolled 6 — failed, no attack`
- `unitMorale.ts` now exports `calcWounds`, `calcIsolation`, `calcEnemyThreats`; the tooltip's duplicated copies of these + `threatFromLevel`/`HEX_DIRS` were removed

### Bug: fearless units show numeric MOR in tooltip
**File:** `src/components/ScenarioMap/UnitTooltip.tsx`

Units with `ignoreMoraleChecks` still displayed the numeric MOR formula and the full Morale Factors breakdown.

**Fix:** when `unit.ignoreMoraleChecks`, the MOR row shows `fearless` (yellow) instead of the formula, and the Morale Factors section is hidden entirely. The MOR row now renders for fearless units even when `showTroops` is false (heroes).

### Unconscious hero grayscale
**File:** `src/components/TokenRenderer/drawToken.ts`

**Fix:** in the hero branch, `ctx.filter = 'grayscale(100%)'` is set when `unit.currentUnitHp <= 0`, so a downed hero renders grayscale. The function's outer `ctx.save()`/`ctx.restore()` resets the filter. Hero HP is already clamped to ≥ 0 in both hero-damage subSteps (`ScenarioMap.tsx:486,518`). No separate "unconscious" state flag needed.

### Movement/actions spec — about-turn rule dropped
**File:** `.scratch/movement-actions-tracking/spec.md`

The about-turn (180° reversal = 1 MP + −1 organizational level) rule was removed per decision. Movement cost is now simply 1 MP/front-arc hex + 1 MP/60° turn (existing BFS rule). The proposed `units.organization_level_modifier` column and `effectiveOrganizationLevel` helper were dropped. Turn order is **alliance-group based** (friendly → enemy → neutral, skip empty boxes), not per-team.

### Alliance-based End Turn + persisted turn counter
**Files:** `supabase/migrations/013_turn_tracking.sql`, `src/lib/turnState.ts` (+ tests), `src/types/gameProtocol.ts`, `src/hooks/useScenarios.ts`, `src/game/GameEngine.ts`, `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`

Implemented the first slice of the turn system:

- **Cycle order:** friendly → enemy → neutral, skipping any group with no team assigned in `team_alliances` (teams default to `friendly`, so friendly is always active). A fresh scenario cycles friendly→friendly.
- **Button:** visible to **everyone** in the session (was GM-only). Label shows the active group: `End Turn (friendly)` blue (`#0072B2`), `End Turn (enemy)` red (`#D55E00`), `End Turn (neutral)` light gray (`#E0E0E0`, dark text). The old `Turn {n}` counter display is retained and now driven by the persisted `turn_number`.
- **Turn counter:** `scenarios.turn_number` increments **only** when a full cycle completes (advance returns to the first active group). Migration 013 adds `current_turn_alliance` (CHECK in the 3 groups) + `turn_number` default 0.
- **Reset:** on a group's turn, every non-deleted unit whose team is in that group resets `movementPointsAvailable = computeEffectiveMovement(unit, formation.movement_multiplier)` and `actionsAvailable = 2`.
- **Atomic + undoable:** `END_TURN` is one command; a new `SCENARIO` sub-step type applies scenario-row changes. Undo reverts `current_turn_alliance`/`turn_number` and restores each unit's previous MP/actions. `execute`/`undo`/`redo` in `useGameEngine.ts` gained the `SCENARIO` branch (wired to `updateScenarioField`).
- **Sync:** ScenarioMap fetches the scenario row on mount and subscribes to `postgres_changes` on `scenarios` (filter `id=eq`) so all clients track the active group + turn number. The scatter seed (`turnNumber` prop into `drawToken`) now uses the persisted turn number.
- **Helpers:** `src/lib/turnState.ts` — `ALLIANCE_ORDER`, `getActiveGroups(alliances)`, `advanceTurn(current, activeGroups) → { next, wrapped }` (pure, tested in `turnState.test.ts`: 11 cases).

### Movement & action tracking — full turn economy
**Files:** `src/lib/moveCost.ts` (+ test), `src/lib/formationCost.ts` (+ test), `src/hooks/useGameEngine.ts`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/ScenarioMap/UnitTooltip.tsx`, `src/components/ScenarioMap/MessagesPanel.tsx`, `src/contexts/MessageContext.tsx`, `src/hooks/useSupabaseSync.ts`, `.scratch/movement-actions-tracking/spec.md`

Implemented the MP/action spend so `movement_points_available` / `actions_available` are actually consumed and reset each turn:

- **Move cost** (`moveCost.ts`): pure `computeReachableMap(unit, maxMP, occupied, threatHexes) → Map<"q,r", { cost, path, finalFacing }>` over state space `(hex, facing)` — 1 MP per front-arc step, 1 MP per 60° turn. Threat hexes are reachable destinations but never passed through; occupied hexes excluded; Routed/Scattered/**Hero** move any direction at 1 MP/hex (heroes = loose like Scattered, matching their threat/flank treatment). Replaces the old `getReachableHexes` in `ScenarioMap.tsx` so the drag overlay and the executed move cost share one source. Executed-move reach = leftover MP + action pools; **overlay = `computeMovePool`** (a full pool when actions ≥ 1, else leftover MP).
- **Action-refill model** (`moveCost.ts`): **one action = one full MP pool.** Units start/reset at **2 actions / 0 MP** — MP is materialized when a move converts an action, and the cost is spent from **already-materialized MP first** (an action converts a fresh pool only when MP is exhausted, so leftover MP is never wasted). `computeMoveBudget` → `movementPointsAvailable + maxMP × max(1, actions)`; `applyMoveCost` → final MP = last pool's remainder (0 on exact pool), final actions = unconverted pools left; `applyMpSpend` → single-MP spends convert a remaining action into a full pool when MP is insufficient; `computeMovePool` → full pool when actions ≥ 1 (used for overlay + tooltip), else leftover MP; `isMoveAffordable` → true iff actions stay ≥ 0. Heroes **ignore** rotate/formation MP; attach/detach cost the **hero's** MP.
- **Formation rescale** (`formationCost.ts`): pure `applyFormationChange(currentMP, steps, oldMax, newMax)` — 1 MP per org-level step, then proportional rescale `× newMax/oldMax`, `floor`ed and clamped to `[0, newMax]`. Replaces the old `Math.round` proportional-only logic. MP stays **integer** (dry-run verdict: fractions don't matter).
- **Deltas** (undoable via existing field-replay): `MOVE` via `applyMoveCost` (path MP spent first, action converts a fresh pool only when MP exhausted); `ROTATE` −1 MP via `applyMpSpend` (non-hero only, action only on refill); `FORMATION` via `applyFormationChange` (hero skips MP); `ATTACH_HERO`/`DETACH_HERO` −1 hero MP via `applyMpSpend`; `ATTACK` adds an `ATTACK` sub-step deducting 1 action (spent even on AGR failure). `END_TURN` resets to **2 actions / 0 MP**.
- **Soft enforcement (never hard-blocks):** `handleUnitMove` rejects only hexes unreachable within leftover MP + action pools; a move that is **not affordable** (`isMoveAffordable` — cost exceeds leftover MP + action pools) shows a **confirm modal**, and confirming deducts fully (may go negative) and pushes a **red error notification**. Same confirm modal for an attack with 0 actions (covers haste double-attack, detach-reposition edge cases).
- **Message channel:** `MessageContext` messages are now `GameMessage { text, tone }` with a new `addError()`; `MessagesPanel` renders error-tone rows red.
- **Tooltip:** `Move: {floor(movementPointsAvailable)}/{max}` (actual materialized MP, drains 3→2→1→0 per pool) + `Actions: {n}/2` with a `(1 = full move)` hint (red when ≤ 0).
- **Spawn:** `addUnitFromTemplate` starts units at **2 actions / 0 MP** (`movementPointsAvailable: 0`).
- **Tests:** `moveCost.test.ts` (28) + `formationCost.test.ts` (6); full suite 145 passing; `tsc --noEmit` clean.

### Tabbed left panel + Map editor as a tab
**Files:** `src/components/ScenarioMap/LeftPanel.tsx`, `src/components/ScenarioMap/PanelsContainer.tsx`, `src/components/ScenarioMap/PanelSection.tsx`, `src/components/ScenarioMap/ScenarioMap.tsx`, `src/components/Lobby.tsx`, `src/components/MapEditorView.tsx` (deleted)

Redesigned the left panel from collapsible sections into a **tabbed panel**:

- **Tab bar** on top (always visible), fixed order: Map · Alliances · Unit Selector · Messages. Clicking a tab toggles that panel open/closed; multiple can be open at once and stack **vertically in fixed order**, sharing height equally.
- **Default state:** first *available* tab open, rest closed (GM → Map; Player → Messages). `userTouched` ref means the default only applies before the user interacts.
- `PanelsContainer` now takes a `tabs` prop and renders the tab bar + stacked open panels; auto-sizes and hides resize handles when all tabs are closed. `PanelSection` is now just a scrollable content region.
- **Icons:** Map (map glyph) · Alliances (handshake) · Unit Selector (crossed swords) · Messages (word bubble).
- **Bug fix:** `PanelsContainer` shell is `flex flex-col` with tab bar `flex-none` and body `flex-1 min-h-0` — the previous fixed height + `h-full` body + in-flow tab bar overflowed the container, clipping the bottommost panel (Messages) and causing the panel to jump when that tab was opened. Default width raised 320 → 400 so all four labeled tabs fit.
- **Dock toggle:** a large *hollow* triangle moves the panel between the top-left and top-right edges. When docked left it sits at the **right end** of the tab bar (pointing `>`); when docked right at the **left end** (pointing `<`) — it always hangs at the leading end, pointing toward the destination. State (`panelSide`) lives in ScenarioMap, in-memory. When docked right the width-resize handles mirror: right-edge → left-edge and bottom-right corner → bottom-left corner, with inverted drag math (`newWidth = startSize.width - dx`) and `nesw-resize` cursor, so the panel stays resizable off the screen edge; bottom handle unchanged.
- **Map editor moved in:** the previously-unused `MapEditorPanel.tsx` is wired into a GM-only **Map** tab (leftmost). ScenarioMap passes `backgroundConfig` + `onSaveBackground` (sets `backgroundConfig` live + persists via `updateScenarioMapData`), so alignment is WYSIWYG on the real map.
- **Lobby cleanup:** the Map Editor button, `mapEditorScenarioId` state, and the full-screen `MapEditorView.tsx` overlay were removed; the file was deleted.

## Changes by File

| File | What |
|---|---|
| `src/types/gameProtocol.ts` | Added `ignoreMoraleChecks` to `Unit` and `UnitTemplate` |
| `supabase/migrations/012_ignore_morale_checks.sql` | New migration: add column, set `true` for existing heroes |
| `src/hooks/useSupabaseSync.ts` | `ignoreMoraleChecks` in `mapRowToUnit`/`mapUnitToRow`/`updateUnit`/defaults; `addUnitFromTemplate` carries `template.ignoreMoraleChecks` (was `isHero`) |
| `src/components/ScenarioMap/ScenarioMap.tsx` | `ignoreMoraleChecks` routing guards; attach modal; `isRouting` threat skip; `attachedAttackerHero`; hero damage subSteps; hero overlay skip; `getAttachedHeroPos` position param; damage direction fix for defender-first-strike; AGR failure message shows threat penalty |
| `src/lib/unitCombat.ts` | `attachedAttackerHero` param; defender-first-strike fix; hero split in both retaliation paths; AGR penalty `max(0, round(defenderThreat/attackerThreat) - 1)` |
| `src/lib/unitMorale.ts` | Added & exported `computeThreatRating` (level + size² + count, additive); exported `calcWounds`/`calcIsolation`/`calcEnemyThreats`; `calcEnemyThreats` uses `round(theirThreat/myThreat)`; `threatFromLevel` deleted |
| `src/components/ScenarioMap/UnitTooltip.tsx` | Imports morale helpers from `unitMorale` (duplicates removed); Threat row shows `computeThreatRating`; Morale Factors `threat` row; fearless MOR display + hidden Morale Factors for `ignoreMoraleChecks` units |
| `src/components/TokenRenderer/drawToken.ts` | `ignoreMoraleChecks` param on `drawBottomInfo`; heart rendering skips immune units; unconscious hero grayscale at `currentUnitHp <= 0` |
| `src/lib/templateMappers.ts` | `ignoreMoraleChecks` in `mapTemplate`/`mapTemplateToRow` |
| `src/lib/unitCombat.test.ts` | Updated `makeUnit` and `callCombat` for new fields |
| `src/components/TokenRenderer/drawToken.ts` | Action badge: small square above the bottom info band (non-hero, right edge) / above the HP bar (hero, bottom-right) showing remaining `actionsAvailable` — white (≥2) / yellow (1) / red (0); `getActionColor` + `drawActionBadge` helpers; skips attached heroes and units without `actionsAvailable` |
| `src/components/TokenRenderer/TokenRenderer.tsx` | Preview fake unit gains `actionsAvailable: 2` so the badge shows in token previews |
| `src/components/UnitEditor.tsx` | "Ignore morale checks (fearless)" checkbox; `ignoreMoraleChecks` default in blank template |
| `supabase/migrations/013_turn_tracking.sql` | New migration: `scenarios.current_turn_alliance` (CHECK), `scenarios.turn_number` default 0 |
| `src/lib/turnState.ts` | New pure module: `ALLIANCE_ORDER`, `getActiveGroups`, `advanceTurn` |
| `src/lib/turnState.test.ts` | New tests for active-group derivation + advance/skip/wrap |
| `src/types/gameProtocol.ts` | `Scenario.currentTurnAlliance: AllianceGroup \| null`, `Scenario.turnNumber: number` |
| `src/hooks/useScenarios.ts` | `mapScenario` maps the two new fields; new `updateScenarioField(scenarioId, fields)` |
| `src/game/GameEngine.ts` | `ActionType` += `'END_TURN'`, `'SCENARIO'` |
| `src/hooks/useGameEngine.ts` | `updateScenarioField` prop; `SCENARIO` branch in execute/undo/redo; new `endTurn()` building the atomic command |
| `src/components/ScenarioMap/ScenarioMap.tsx` | Scenario turn fetch + realtime subscription; `currentTurnAlliance`/`turnNumber` state replace local `turn`; alliance-colored End Turn button visible to all; scatter seed uses persisted turn number; `handleSaveBackground` + `backgroundConfig`/`onSaveBackground` props to LeftPanel; `panelSide` state + wrapper `left-2`/`right-2` positioning for the dock toggle |
| `src/components/ScenarioMap/PanelsContainer.tsx` | Refactored to tabbed shell: `tabs` prop renders a tab bar above stacked open panels; `flex flex-col` layout (tab bar `flex-none`, body `flex-1 min-h-0`) fixes overflow that clipped the bottommost panel; auto-sizes + hides resize handles when all tabs closed; `side`/`onToggleSide` large hollow dock-toggle triangle at the leading end of the tab bar; width-handle + corner mirror when docked right |
| `src/components/ScenarioMap/PanelSection.tsx` | Simplified to a scrollable content region (`flex-1 min-h-0 overflow-y-auto`); collapsed-icon-button mode removed |
| `src/components/ScenarioMap/LeftPanel.tsx` | Rewritten around tabs (Map · Alliances · Unit Selector · Messages); GM-only Map tab (leftmost) hosts `MapEditorPanel`; handshake/crossed-swords icons; first-available-tab-open default (GM → Map); forwards `side`/`onToggleSide` to PanelsContainer |
| `src/components/Lobby.tsx` | Removed Map Editor button + `mapEditorScenarioId` state + `MapEditorView` overlay/import |
| `src/components/MapEditorView.tsx` | Deleted (full-screen overlay replaced by the Map tab editor) |

---

## Routed Retreat & Pursuit (ScenarioMap)

- `src/lib/routedRetreat.ts` � pure retreat/pursuit rules: legal adjacent retreat hexes (unoccupied, out of enemy ZOC), 2-hex rout-through only through friendly Open Order/Scattered, **routed units never yield** and ordered ranks block, Open-Order-through disrupts that friendly to Scattered, `retreatDiagnosis` reasons, `choosePursuer` (faster than Routed speed **and** able to pay; attacker ? fastest ? most MP ? random).
- `src/components/ScenarioMap/ScenarioMap.tsx` � `routFlowRef` orchestrator reacts to live ROUT rows: opens the retreat modal (always, even with zero options); option hover highlights the hex on the map; draggable card; chained MOVE/FORMATION/pursuit commands. Geometry is resolved at the pursuer's post-follow hex so melee never misfires as "long range".
- Pursuit is **mandatory and cannot be declined**: the pursuer attacks the **disrupted friendly** when the rout-through scattered one, the routed unit on a 1-hex rout, and **no attack** when the rout only passed through a Scattered friendly (occupied hex). No legal rout ? attacker makes a labeled **FREE pursue attack** (no speed/MP gate, org -1 still applies).
- `routeUnit.ts` carries the cause (`payload.cause`) so the attacker is preferred as pursuer.
- Docs: `.scratch/routed-retreat/spec.md`, HANDBOOK �7.5.
