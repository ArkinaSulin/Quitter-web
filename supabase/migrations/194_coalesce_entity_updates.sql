-- 194: Coalesce entity writes to one UPDATE per unit/ship per command.
--
-- The previous `apply_substeps_core` wrote one UPDATE per field change, so a
-- multi-change command emitted many Realtime row events. This migration keeps
-- the proven per-change function for the non-entity branches (alliance, zone,
-- wall, structure, scenario) and adds coalescing helpers for units and ships:
-- all changes for one entity in a command collapse to one UPDATE.
--
-- Ships and units are split into their own helpers so the large legacy function
-- remains untouched for the other branches.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'apply_substeps_core')
     AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'apply_substeps_core_perchange') THEN
    ALTER FUNCTION apply_substeps_core(uuid, jsonb, boolean, bigint)
      RENAME TO apply_substeps_core_perchange;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION apply_unit_steps(
  p_scenario_id uuid,
  p_steps jsonb,
  p_use_to boolean,
  p_command_seq bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  step_rec record;
  chg_rec record;
  fld text;
  val jsonb;
  col text;
  org_level text;
  unit_id text;
  unit_fields jsonb;
  field_rec record;
  set_parts text[];
  unit_changes jsonb := '{}'::jsonb;
BEGIN
  FOR step_rec IN
    SELECT value, ord
    FROM jsonb_array_elements(COALESCE(p_steps, '[]'::jsonb)) WITH ORDINALITY AS t(value, ord)
    ORDER BY CASE WHEN p_use_to THEN ord ELSE -ord END
  LOOP
    unit_id := step_rec.value->>'unitId';
    IF unit_id IS NULL OR unit_id = '' THEN CONTINUE; END IF;

    FOR chg_rec IN
      SELECT value, ord
      FROM jsonb_array_elements(COALESCE(step_rec.value->'changes', '[]'::jsonb)) WITH ORDINALITY AS u(value, ord)
      ORDER BY CASE WHEN p_use_to THEN ord ELSE -ord END
    LOOP
      fld := chg_rec.value->>'field';
      val := chg_rec.value -> (CASE WHEN p_use_to THEN 'to' ELSE 'from' END);
      IF val IS NULL THEN CONTINUE; END IF;
      IF fld = 'isRouting' THEN CONTINUE; END IF;

      unit_changes := jsonb_set(unit_changes, ARRAY[unit_id, fld], val, true);
    END LOOP;
  END LOOP;

  FOR unit_id, unit_fields IN SELECT key, value FROM jsonb_each(unit_changes)
  LOOP
    set_parts := ARRAY[
      'command_seq = ' || quote_literal(p_command_seq),
      'updated_at = now()'
    ];

    FOR field_rec IN SELECT key, value FROM jsonb_each(unit_fields)
    LOOP
      fld := field_rec.key;
      val := field_rec.value;

      IF fld = 'hex' THEN
        set_parts := set_parts || format(
          'hex_q = %L, hex_r = %L, hex_s = %L',
          val->>'q', val->>'r', val->>'s'
        );
      ELSIF fld = 'effects' THEN
        set_parts := set_parts || format('effects = %L::jsonb', val #>> '{}');
      ELSE
        col := unit_field_to_column(fld);
        IF col IS NULL THEN
          RAISE EXCEPTION 'Unknown unit field in command: %', fld;
        END IF;

        IF fld = 'currentFormation' THEN
          SELECT organization_level::text INTO org_level
          FROM unit_formations WHERE name = val #>> '{}';
          IF org_level IS NULL THEN
            org_level := CASE val #>> '{}'
              WHEN 'Routed' THEN '0' WHEN 'Scattered' THEN '0' WHEN 'Hero' THEN '0'
              WHEN 'Open Order' THEN '1' WHEN 'Close Order' THEN '2'
              WHEN 'Phalanx' THEN '3' WHEN 'Shield Wall' THEN '3' ELSE '0'
            END;
          END IF;
          set_parts := set_parts || format('%I = %L', col, val #>> '{}');
          set_parts := set_parts || format('organization_level = %L', org_level);
        ELSIF jsonb_typeof(val) = 'array' THEN
          set_parts := set_parts || format(
            '%I = ARRAY(SELECT jsonb_array_elements_text(%L::jsonb))',
            col, val #>> '{}'
          );
        ELSE
          set_parts := set_parts || format('%I = %L', col, val #>> '{}');
        END IF;
      END IF;
    END LOOP;

    EXECUTE format(
      'UPDATE units SET %s WHERE id = %L AND scenario_id = %L',
      array_to_string(set_parts, ', '), unit_id, p_scenario_id
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION apply_ship_steps(
  p_scenario_id uuid,
  p_steps jsonb,
  p_use_to boolean,
  p_command_seq bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  step_rec record;
  chg_rec record;
  fld text;
  val jsonb;
  col text;
  ship_id text;
  ship_fields jsonb;
  field_rec record;
  set_parts text[];
  ship_changes jsonb := '{}'::jsonb;
BEGIN
  FOR step_rec IN
    SELECT value, ord
    FROM jsonb_array_elements(COALESCE(p_steps, '[]'::jsonb)) WITH ORDINALITY AS t(value, ord)
    ORDER BY CASE WHEN p_use_to THEN ord ELSE -ord END
  LOOP
    ship_id := step_rec.value->>'unitId';
    IF ship_id IS NULL OR ship_id = '' THEN CONTINUE; END IF;

    FOR chg_rec IN
      SELECT value, ord
      FROM jsonb_array_elements(COALESCE(step_rec.value->'changes', '[]'::jsonb)) WITH ORDINALITY AS u(value, ord)
      ORDER BY CASE WHEN p_use_to THEN ord ELSE -ord END
    LOOP
      fld := chg_rec.value->>'field';
      val := chg_rec.value -> (CASE WHEN p_use_to THEN 'to' ELSE 'from' END);

      IF fld = 'row' THEN
        IF val IS NULL OR val = 'null'::jsonb THEN
          DELETE FROM ship_spelljammer
          WHERE id = ship_id AND scenario_id = p_scenario_id;
          ship_changes := ship_changes - ship_id;
        ELSE
          INSERT INTO ship_spelljammer (id, scenario_id, name, ship_hp, ship_hp_max)
          VALUES (
            ship_id,
            p_scenario_id,
            COALESCE(NULLIF(val->>'name', ''), 'Ship'),
            COALESCE(NULLIF(val->>'shipHp', '')::int, 1),
            COALESCE(NULLIF(val->>'shipHpMax', '')::int, 1)
          )
          ON CONFLICT (id) DO NOTHING;
          ship_changes := jsonb_set(
            ship_changes,
            ARRAY[ship_id],
            COALESCE(ship_changes->ship_id, '{}'::jsonb) || val,
            true
          );
        END IF;
        CONTINUE;
      END IF;

      IF val IS NULL THEN CONTINUE; END IF;
      ship_changes := jsonb_set(ship_changes, ARRAY[ship_id, fld], val, true);
    END LOOP;
  END LOOP;

  FOR ship_id, ship_fields IN SELECT key, value FROM jsonb_each(ship_changes)
  LOOP
    set_parts := ARRAY[
      'command_seq = ' || quote_literal(p_command_seq),
      'updated_at = now()'
    ];

    FOR field_rec IN SELECT key, value FROM jsonb_each(ship_fields)
    LOOP
      fld := field_rec.key;
      val := field_rec.value;
      IF fld IN ('id', 'scenario_id') THEN CONTINUE; END IF;

      IF fld = 'hex' AND val IS NOT NULL THEN
        set_parts := set_parts || format(
          'hex = %L',
          COALESCE(val->>'q', '0') || ',' || COALESCE(val->>'r', '0')
        );
      ELSE
        col := ship_field_to_column(fld);
        IF col IS NULL THEN
          RAISE EXCEPTION 'Unknown SHIP field in command: %', fld;
        END IF;

        IF val IS NULL OR val = 'null'::jsonb THEN
          set_parts := set_parts || format('%I = NULL', col);
        ELSIF jsonb_typeof(val) IN ('object', 'array') THEN
          set_parts := set_parts || format('%I = %L::jsonb', col, val #>> '{}');
        ELSE
          set_parts := set_parts || format('%I = %L', col, val #>> '{}');
        END IF;
      END IF;
    END LOOP;

    EXECUTE format(
      'UPDATE ship_spelljammer SET %s WHERE id = %L AND scenario_id = %L',
      array_to_string(set_parts, ', '), ship_id, p_scenario_id
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION apply_substeps_core(
  p_scenario_id uuid,
  p_steps jsonb,
  p_use_to boolean,
  p_command_seq bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  other_steps jsonb;
  unit_steps jsonb;
  ship_steps jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(value ORDER BY ord), '[]'::jsonb) INTO other_steps
  FROM jsonb_array_elements(COALESCE(p_steps, '[]'::jsonb)) WITH ORDINALITY AS t(value, ord)
  WHERE value->>'type' IN ('ALLIANCE', 'ZONE', 'WALL', 'STRUCTURE', 'SCENARIO');

  SELECT COALESCE(jsonb_agg(value ORDER BY ord), '[]'::jsonb) INTO unit_steps
  FROM jsonb_array_elements(COALESCE(p_steps, '[]'::jsonb)) WITH ORDINALITY AS t(value, ord)
  WHERE value->>'type' NOT IN ('ALLIANCE', 'ZONE', 'WALL', 'STRUCTURE', 'SCENARIO', 'SHIP');

  SELECT COALESCE(jsonb_agg(value ORDER BY ord), '[]'::jsonb) INTO ship_steps
  FROM jsonb_array_elements(COALESCE(p_steps, '[]'::jsonb)) WITH ORDINALITY AS t(value, ord)
  WHERE value->>'type' = 'SHIP';

  PERFORM apply_substeps_core_perchange(p_scenario_id, other_steps, p_use_to, p_command_seq);
  PERFORM apply_unit_steps(p_scenario_id, unit_steps, p_use_to, p_command_seq);
  PERFORM apply_ship_steps(p_scenario_id, ship_steps, p_use_to, p_command_seq);
END $$;

REVOKE ALL ON FUNCTION apply_substeps_core_perchange(uuid, jsonb, boolean, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_unit_steps(uuid, jsonb, boolean, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_ship_steps(uuid, jsonb, boolean, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_substeps_core(uuid, jsonb, boolean, bigint) FROM PUBLIC;

NOTIFY pgrst, 'reload schema';
