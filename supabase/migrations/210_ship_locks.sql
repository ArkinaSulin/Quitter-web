-- 210: pair locks for ram/grapple.
--
-- A lock is an outgoing edge on the locker's ship:
--   locks = [{ "targetShipId": "<uuid>", "kind": "piercing" | "grapple" }]
-- The target's incoming lock is derived by scanning the other ships. A ship may
-- have several outgoing and incoming locks. The SHIP command carries the array
-- so undo/replay/realtime keep both sides in sync.
ALTER TABLE ship_spelljammer
  ADD COLUMN IF NOT EXISTS locks jsonb NOT NULL DEFAULT '[]';

CREATE OR REPLACE FUNCTION ship_field_to_column(fld text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE fld
    WHEN 'templateId' THEN 'template_id'
    WHEN 'name' THEN 'name'
    WHEN 'team' THEN 'team'
    WHEN 'hex' THEN 'hex'
    WHEN 'facing' THEN 'facing'
    WHEN 'speedStat' THEN 'speed_stat'
    WHEN 'shipHp' THEN 'ship_hp'
    WHEN 'shipHpMax' THEN 'ship_hp_max'
    WHEN 'minHpAttained' THEN 'min_hp_attained'
    WHEN 'loadedCargo' THEN 'loaded_cargo'
    WHEN 'crewAssigned' THEN 'crew_assigned'
    WHEN 'boxState' THEN 'box_state'
    WHEN 'attachedToShip' THEN 'attached_to_ship'
    WHEN 'snapshot' THEN 'snapshot'
    WHEN 'elevation' THEN 'elevation'
    WHEN 'lastSpeed' THEN 'last_speed'
    WHEN 'declaredSpeed' THEN 'declared_speed'
    WHEN 'declaredRound' THEN 'declared_round'
    WHEN 'speedSpent' THEN 'speed_spent'
    WHEN 'mpSpent' THEN 'mp_spent'
    WHEN 'fpSpent' THEN 'fp_spent'
    WHEN 'turnsSinceFacing' THEN 'turns_since_facing'
    WHEN 'stepBudget' THEN 'step_budget'
    WHEN 'stations' THEN 'stations'
    WHEN 'crewState' THEN 'crew_state'
    WHEN 'crewTeam' THEN 'crew_team'
    WHEN 'reload' THEN 'reload'
    WHEN 'cardState' THEN 'card_state'
    WHEN 'weaponState' THEN 'card_state'
    WHEN 'imageUrl' THEN 'image_url'
    WHEN 'keelLength' THEN 'keel_length'
    WHEN 'imageOffsetY' THEN 'image_offset_y'
    WHEN 'hidden' THEN 'hidden'
    WHEN 'serialNumber' THEN 'serial_number'
    WHEN 'campaignId' THEN 'campaign_id'
    WHEN 'campaignCarrier' THEN 'campaign_carrier'
    WHEN 'dryDockOpen' THEN 'dry_dock_open'
    WHEN 'dryDockRevision' THEN 'dry_dock_revision'
    WHEN 'isDeleted' THEN 'is_deleted'
    WHEN 'mcReduction' THEN 'mc_reduction'
    WHEN 'helmTurnState' THEN 'helm_turn_state'
    WHEN 'sailMaxStep' THEN 'sail_max_step'
    WHEN 'sailTrimStep' THEN 'sail_trim_step'
    WHEN 'repairBonusTurn' THEN 'repair_bonus_turn'
    WHEN 'componentRepairTurn' THEN 'component_repair_turn'
    WHEN 'ramUsedTurn' THEN 'ram_used_turn'
    WHEN 'speedBonus' THEN 'speed_bonus'
    WHEN 'spelljamTurn' THEN 'spelljam_turn'
    WHEN 'locks' THEN 'locks'
  END;
$$;

SELECT '210 success' AS migration_status;
