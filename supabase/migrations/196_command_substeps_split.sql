-- 196: Physical command payload split.
--
-- `scenario_command_log` becomes the small Realtime-published header.
-- `scenario_command_substeps` holds the large `sub_steps` payload and is not
-- published. The temporary `scenario_command_notice` projection is removed.
--
-- execute_command writes the header + payload and applies; undo/redo read the
-- payload server-side. Clients fetch payloads only for replay/statistics and
-- use the local subSteps for their own optimistic apply.

CREATE TABLE IF NOT EXISTS scenario_command_substeps (
  command_id uuid PRIMARY KEY REFERENCES scenario_command_log(id) ON DELETE CASCADE,
  scenario_id uuid NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  sub_steps jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_scenario_command_substeps_scenario
  ON scenario_command_substeps(scenario_id);

ALTER TABLE scenario_command_substeps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scenario_command_substeps_select ON scenario_command_substeps;
CREATE POLICY scenario_command_substeps_select ON scenario_command_substeps
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON scenario_command_substeps TO authenticated;

INSERT INTO scenario_command_substeps (command_id, scenario_id, sub_steps)
SELECT id, scenario_id, COALESCE(sub_steps, '[]'::jsonb)
FROM scenario_command_log
ON CONFLICT (command_id) DO UPDATE
  SET scenario_id = EXCLUDED.scenario_id,
      sub_steps = EXCLUDED.sub_steps;

ALTER TABLE scenario_command_log DROP COLUMN IF EXISTS sub_steps;

-- Remove the temporary notice projection.
DROP TRIGGER IF EXISTS trg_scenario_command_notice ON scenario_command_log;
DROP FUNCTION IF EXISTS sync_scenario_command_notice();
DROP TABLE IF EXISTS scenario_command_notice;

CREATE OR REPLACE FUNCTION execute_command(
  p_scenario_id uuid,
  p_player_id uuid,
  p_player_name text,
  p_action_type text,
  p_description text,
  p_sub_steps jsonb,
  p_chained boolean DEFAULT false
)
RETURNS SETOF scenario_command_log
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid := gen_random_uuid();
  cmd_seq bigint;
  step_rec record;
  step_type text;
  is_gm boolean;
  payload jsonb := COALESCE(p_sub_steps, '[]'::jsonb);
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_player_id THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM scenario_participants
    WHERE scenario_id = p_scenario_id AND user_id = auth.uid() AND role = 'GM'
  ) INTO is_gm;

  IF NOT is_gm AND NOT EXISTS (
    SELECT 1 FROM scenario_participants
    WHERE scenario_id = p_scenario_id AND user_id = auth.uid()
  ) THEN
    RETURN;
  END IF;

  IF NOT is_gm THEN
    FOR step_rec IN SELECT value FROM jsonb_array_elements(payload)
    LOOP
      step_type := step_rec.value->>'type';
      IF step_type = 'ALLIANCE' THEN
        RETURN;
      END IF;
      IF step_type = 'SCENARIO' THEN
        IF p_action_type <> 'END_TURN' THEN
          RETURN;
        END IF;
        IF NOT EXISTS (
          SELECT 1
          FROM scenario_participants sp
          JOIN scenario_team_alliance ta
            ON ta.scenario_id = sp.scenario_id AND ta.team = sp.team
          WHERE sp.scenario_id = p_scenario_id
            AND sp.user_id = auth.uid()
            AND sp.team IS NOT NULL
            AND ta.alliance_group = (
              SELECT current_turn_alliance FROM scenarios WHERE id = p_scenario_id
            )
        ) THEN
          RETURN;
        END IF;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO scenario_command_log (id, scenario_id, player_id, player_name, action_type, description, chained)
  VALUES (new_id, p_scenario_id, p_player_id, p_player_name, p_action_type, p_description, COALESCE(p_chained, false))
  RETURNING seq INTO cmd_seq;

  INSERT INTO scenario_command_substeps (command_id, scenario_id, sub_steps)
  VALUES (new_id, p_scenario_id, payload);

  PERFORM apply_substeps(p_scenario_id, payload, true, cmd_seq);

  RETURN QUERY SELECT * FROM scenario_command_log WHERE id = new_id;
END;
$$;

REVOKE ALL ON FUNCTION execute_command(uuid, uuid, text, text, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION execute_command(uuid, uuid, text, text, text, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION undo_commands(p_scenario_id uuid, p_target_ids uuid[])
RETURNS SETOF scenario_command_log
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  top_ids uuid[];
  is_gm boolean;
  c record;
  stamp bigint;
BEGIN
  top_ids := live_top_chain(p_scenario_id);
  IF top_ids IS NULL THEN
    RETURN;
  END IF;

  IF array_length(top_ids, 1) IS DISTINCT FROM array_length(p_target_ids, 1) THEN
    RETURN;
  END IF;
  IF NOT (top_ids @> p_target_ids AND p_target_ids @> top_ids) THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM scenario_participants
    WHERE scenario_id = p_scenario_id AND user_id = auth.uid() AND role = 'GM'
  ) INTO is_gm;

  IF NOT is_gm AND EXISTS (
    SELECT 1 FROM scenario_command_log WHERE id = ANY(top_ids) AND player_id <> auth.uid()
  ) THEN
    RETURN;
  END IF;

  FOR c IN
    SELECT l.id, l.seq, COALESCE(s.sub_steps, '[]'::jsonb) AS payload
    FROM scenario_command_log l
    LEFT JOIN scenario_command_substeps s ON s.command_id = l.id
    WHERE l.id = ANY(top_ids)
    ORDER BY l.seq DESC
  LOOP
    SELECT nextval(pg_get_serial_sequence('scenario_command_log', 'seq')) INTO stamp;
    PERFORM apply_substeps(p_scenario_id, c.payload, false, stamp);
  END LOOP;

  UPDATE scenario_command_log SET deleted_at = now()
  WHERE id = ANY(top_ids) AND deleted_at IS NULL;

  RETURN QUERY SELECT * FROM scenario_command_log WHERE id = ANY(top_ids) ORDER BY seq;
END;
$$;

REVOKE ALL ON FUNCTION undo_commands(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION undo_commands(uuid, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION redo_commands(p_scenario_id uuid, p_target_ids uuid[])
RETURNS SETOF scenario_command_log
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  batch_ids uuid[];
  is_gm boolean;
  top_seq bigint;
  c record;
  stamp bigint;
BEGIN
  batch_ids := newest_deleted_batch(p_scenario_id);
  IF batch_ids IS NULL THEN
    RETURN;
  END IF;

  IF array_length(batch_ids, 1) IS DISTINCT FROM array_length(p_target_ids, 1) THEN
    RETURN;
  END IF;
  IF NOT (batch_ids @> p_target_ids AND p_target_ids @> batch_ids) THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM scenario_participants
    WHERE scenario_id = p_scenario_id AND user_id = auth.uid() AND role = 'GM'
  ) INTO is_gm;

  IF NOT is_gm AND EXISTS (
    SELECT 1 FROM scenario_command_log WHERE id = ANY(batch_ids) AND player_id <> auth.uid()
  ) THEN
    RETURN;
  END IF;

  SELECT MAX(seq) INTO top_seq FROM scenario_command_log WHERE id = ANY(batch_ids);
  IF EXISTS (
    SELECT 1 FROM scenario_command_log
    WHERE scenario_id = p_scenario_id AND deleted_at IS NULL AND seq > top_seq
  ) THEN
    RETURN;
  END IF;

  FOR c IN
    SELECT l.id, l.seq, COALESCE(s.sub_steps, '[]'::jsonb) AS payload
    FROM scenario_command_log l
    LEFT JOIN scenario_command_substeps s ON s.command_id = l.id
    WHERE l.id = ANY(batch_ids)
    ORDER BY l.seq
  LOOP
    SELECT nextval(pg_get_serial_sequence('scenario_command_log', 'seq')) INTO stamp;
    PERFORM apply_substeps(p_scenario_id, c.payload, true, stamp);
  END LOOP;

  UPDATE scenario_command_log SET deleted_at = NULL
  WHERE id = ANY(batch_ids) AND deleted_at IS NOT NULL;

  RETURN QUERY SELECT * FROM scenario_command_log WHERE id = ANY(batch_ids) ORDER BY seq;
END;
$$;

REVOKE ALL ON FUNCTION redo_commands(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION redo_commands(uuid, uuid[]) TO authenticated;

-- Realtime: publish the small command header, not the payload table.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scenario_command_notice'
    ) THEN
      ALTER PUBLICATION supabase_realtime DROP TABLE public.scenario_command_notice;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scenario_command_log'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.scenario_command_log;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SELECT '196 success' AS migration_status;
