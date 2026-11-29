-- 195: Keep the command log payload out of Realtime; publish a small notice row.
--
-- `scenario_command_log` remains the authoritative store (including sub_steps
-- for undo/replay), but it is no longer published. Realtime publishes
-- `scenario_command_notice`, which contains only the small header + compact
-- corpse summary. Clients fetch full command rows only when they need payloads
-- (statistics/replay).
--
-- `fallen` is a compact per-command corpse delta: one entry per death group
-- (hex, count, team, flyable, mounted, sizeCategory, visualScale). It is filled
-- by an AFTER UPDATE trigger on `units` from the command's troop-count deltas.

ALTER TABLE scenario_command_log
  ADD COLUMN IF NOT EXISTS fallen jsonb;

CREATE TABLE IF NOT EXISTS scenario_command_notice (
  id uuid PRIMARY KEY REFERENCES scenario_command_log(id) ON DELETE CASCADE,
  scenario_id uuid NOT NULL,
  seq bigint NOT NULL,
  player_id uuid,
  player_name text,
  action_type text,
  description text,
  chained boolean NOT NULL DEFAULT false,
  created_at timestamptz,
  deleted_at timestamptz,
  fallen jsonb
);

CREATE INDEX IF NOT EXISTS idx_scenario_command_notice_scenario
  ON scenario_command_notice(scenario_id, seq);

ALTER TABLE scenario_command_notice ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scenario_command_notice_select ON scenario_command_notice;
CREATE POLICY scenario_command_notice_select ON scenario_command_notice
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON scenario_command_notice TO authenticated;

INSERT INTO scenario_command_notice (
  id, scenario_id, seq, player_id, player_name, action_type, description,
  chained, created_at, deleted_at, fallen
)
SELECT id, scenario_id, seq, player_id, player_name, action_type, description,
       chained, created_at, deleted_at, fallen
FROM scenario_command_log
ON CONFLICT (id) DO UPDATE
  SET scenario_id = EXCLUDED.scenario_id,
      seq = EXCLUDED.seq,
      player_id = EXCLUDED.player_id,
      player_name = EXCLUDED.player_name,
      action_type = EXCLUDED.action_type,
      description = EXCLUDED.description,
      chained = EXCLUDED.chained,
      created_at = EXCLUDED.created_at,
      deleted_at = EXCLUDED.deleted_at,
      fallen = EXCLUDED.fallen;

CREATE OR REPLACE FUNCTION sync_scenario_command_notice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO scenario_command_notice (
    id, scenario_id, seq, player_id, player_name, action_type, description,
    chained, created_at, deleted_at, fallen
  )
  VALUES (
    NEW.id, NEW.scenario_id, NEW.seq, NEW.player_id, NEW.player_name,
    NEW.action_type, NEW.description, NEW.chained, NEW.created_at,
    NEW.deleted_at, NEW.fallen
  )
  ON CONFLICT (id) DO UPDATE
    SET scenario_id = EXCLUDED.scenario_id,
        seq = EXCLUDED.seq,
        player_id = EXCLUDED.player_id,
        player_name = EXCLUDED.player_name,
        action_type = EXCLUDED.action_type,
        description = EXCLUDED.description,
        chained = EXCLUDED.chained,
        created_at = EXCLUDED.created_at,
        deleted_at = EXCLUDED.deleted_at,
        fallen = EXCLUDED.fallen;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_scenario_command_notice ON scenario_command_log;
CREATE TRIGGER trg_scenario_command_notice
AFTER INSERT OR UPDATE ON scenario_command_log
FOR EACH ROW EXECUTE FUNCTION sync_scenario_command_notice();

CREATE OR REPLACE FUNCTION record_scenario_fallen()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cmd_type text;
BEGIN
  IF NEW.command_seq IS NULL OR NEW.command_seq IS NOT DISTINCT FROM OLD.command_seq THEN
    RETURN NEW;
  END IF;
  IF NEW.current_troop_count IS NULL OR OLD.current_troop_count IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.current_troop_count >= OLD.current_troop_count THEN
    RETURN NEW;
  END IF;

  SELECT action_type INTO cmd_type
  FROM scenario_command_log
  WHERE scenario_id = NEW.scenario_id AND seq = NEW.command_seq
  LIMIT 1;

  IF cmd_type IS NULL OR cmd_type IN ('EDIT_UNIT', 'DELETE', 'PLACE', 'TEAM', 'ALLIANCE', 'SCENARIO') THEN
    RETURN NEW;
  END IF;

  UPDATE scenario_command_log
  SET fallen = COALESCE(fallen, '[]'::jsonb) || jsonb_build_array(
    jsonb_build_object(
      'q', COALESCE(OLD.hex_q, 0),
      'r', COALESCE(OLD.hex_r, 0),
      'count', OLD.current_troop_count - NEW.current_troop_count,
      'team', COALESCE(OLD.team, ''),
      'flyable', COALESCE(OLD.fly_speed, 0) > 0,
      'mounted', OLD.mount_id IS NOT NULL,
      'sizeCategory', COALESCE(OLD.size_category, 100),
      'visualScale', COALESCE(OLD.visual_scale, 100)
    )
  )
  WHERE scenario_id = NEW.scenario_id AND seq = NEW.command_seq;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_record_scenario_fallen ON units;
CREATE TRIGGER trg_record_scenario_fallen
AFTER UPDATE OF current_troop_count ON units
FOR EACH ROW EXECUTE FUNCTION record_scenario_fallen();

-- Realtime: stop publishing the payload-bearing command log; publish the notice.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scenario_command_log'
    ) THEN
      ALTER PUBLICATION supabase_realtime DROP TABLE public.scenario_command_log;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scenario_command_notice'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.scenario_command_notice;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
