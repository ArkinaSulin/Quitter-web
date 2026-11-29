-- 191: Move the DM heartbeat out of the realtime-published scenarios row.
--
-- `scenarios` is in `supabase_realtime`. Writing `dm_heartbeat_at` every 5 s
-- therefore broadcast the entire scenario row (including `map_data`) to every
-- client twice (the scenario-settings and room-open channels). The heartbeat now
-- lives in a tiny table that is only polled, so liveness costs a few bytes
-- instead of the full scenario payload.

CREATE TABLE IF NOT EXISTS scenario_heartbeat_tracker (
  scenario_id      uuid PRIMARY KEY REFERENCES scenarios(id) ON DELETE CASCADE,
  dm_heartbeat_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE scenario_heartbeat_tracker ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scenario_heartbeat_tracker_select ON scenario_heartbeat_tracker;
CREATE POLICY scenario_heartbeat_tracker_select ON scenario_heartbeat_tracker
  FOR SELECT TO authenticated USING (true);

GRANT SELECT ON scenario_heartbeat_tracker TO authenticated;

INSERT INTO scenario_heartbeat_tracker (scenario_id, dm_heartbeat_at)
SELECT id, dm_heartbeat_at
FROM scenarios
WHERE dm_heartbeat_at IS NOT NULL
ON CONFLICT (scenario_id) DO UPDATE
  SET dm_heartbeat_at = EXCLUDED.dm_heartbeat_at;

CREATE OR REPLACE FUNCTION heartbeat_dm(p_scenario_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM scenario_participants
    WHERE scenario_id = p_scenario_id AND user_id = auth.uid() AND role = 'GM'
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO scenario_heartbeat_tracker (scenario_id, dm_heartbeat_at)
  VALUES (p_scenario_id, now())
  ON CONFLICT (scenario_id) DO UPDATE
    SET dm_heartbeat_at = EXCLUDED.dm_heartbeat_at;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION heartbeat_dm(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION heartbeat_dm(uuid) TO authenticated;

ALTER TABLE scenarios DROP COLUMN IF EXISTS dm_heartbeat_at;

NOTIFY pgrst, 'reload schema';
