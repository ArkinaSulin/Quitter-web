-- 201: Land war-machine max crew targets (shared with ship weapons).
--
-- War machines (land and ship) author ONE crew-target ceiling: a penetrating hit
-- on a ship card rolls 1..max_targets and wounds that many distinct occupants.
-- Seeded by name: ballista 1, mangonel/catapult 3, trebuchet 5, other war
-- machine 1. The value is free-form numeric thereafter.
--
-- Magic does NOT use this column: magic crew targets are derived from the spell's
-- shape + area dimension so new spells need no per-spell authoring (see
-- docs/dev/08-combat.md). Huge+ units keep their fixed one.
--
-- Both deployed units and templates store weapons in a CSV `weapon_string`; the
-- war-machine entries are rewritten to carry the new field (22nd column), while
-- every other entry is left byte-identical.

ALTER TABLE unit_weapons
  ADD COLUMN IF NOT EXISTS max_targets integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'unit_weapons_max_targets_check'
  ) THEN
    ALTER TABLE unit_weapons
      ADD CONSTRAINT unit_weapons_max_targets_check
      CHECK (max_targets IS NULL OR max_targets >= 0);
  END IF;
END $$;

-- Library rows: war machines get the named seed; everything else stays NULL.
UPDATE unit_weapons
SET max_targets = CASE
  WHEN COALESCE(attack_class = 'warmachine', false) OR COALESCE(war_machine, false) THEN
    CASE
      WHEN lower(name) LIKE '%trebuchet%' THEN 5
      WHEN lower(name) LIKE '%mangonel%' OR lower(name) LIKE '%catapult%' THEN 3
      ELSE 1
    END
  ELSE NULL
END;

-- Ship weapons are all war machines. Seed every row so a penetrating ship hit
-- always wounds at least one crew again. (Idempotent: migration 190 normally
-- adds the column; this keeps 201 self-contained.)
ALTER TABLE ship_weapons
  ADD COLUMN IF NOT EXISTS max_targets integer NOT NULL DEFAULT 0;

UPDATE ship_weapons
SET max_targets = CASE
  WHEN lower(name) LIKE '%trebuchet%' THEN 5
  WHEN lower(name) LIKE '%mangonel%' OR lower(name) LIKE '%catapult%' THEN 3
  ELSE 1
END;

-- New ship weapons default to one crew target (no war machine deals 0 unless
-- the author deliberately lowers it).
ALTER TABLE ship_weapons ALTER COLUMN max_targets SET DEFAULT 1;

-- Rewrite war-machine entries inside stored weapon strings.
CREATE OR REPLACE FUNCTION public._seed_weapon_string_max_targets(s text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  entries text[];
  out_entries text[] := '{}';
  entry text;
  parts text[];
  flag text;
  attack_cls text;
  wname text;
  reload text;
  crew_targets integer;
  rebuilt text;
BEGIN
  IF s IS NULL OR btrim(s) = '' THEN
    RETURN s;
  END IF;
  entries := string_to_array(s, ';');
  FOREACH entry IN ARRAY entries LOOP
    IF btrim(entry) = '' THEN
      out_entries := array_append(out_entries, entry);
      CONTINUE;
    END IF;
    parts := string_to_array(entry, ',');
    IF array_length(parts, 1) IS NULL OR array_length(parts, 1) < 19 THEN
      out_entries := array_append(out_entries, entry);
      CONTINUE;
    END IF;
    -- Field 17 = legacy war-machine flag; field 20 = authored attack class.
    -- An explicit personal/magic class wins over the legacy flag (same as the
    -- parser), so those entries are left alone.
    flag := lower(btrim(COALESCE(parts[17], '')));
    attack_cls := lower(btrim(COALESCE(parts[20], '')));
    IF attack_cls IN ('personal', 'magic')
       OR (flag <> 'true' AND attack_cls NOT IN ('warmachine', 'siege')) THEN
      out_entries := array_append(out_entries, entry);
      CONTINUE;
    END IF;
    wname := lower(btrim(COALESCE(parts[1], '')));
    crew_targets := CASE
      WHEN wname LIKE '%trebuchet%' THEN 5
      WHEN wname LIKE '%mangonel%' OR wname LIKE '%catapult%' THEN 3
      ELSE 1
    END;
    -- Preserve an authored reload step count (field 21); legacy entries default 1.
    reload := CASE
      WHEN array_length(parts, 1) >= 20 AND btrim(COALESCE(parts[21], '')) ~ '^[0-9]+$'
        THEN btrim(parts[21])
      ELSE '1'
    END;
    rebuilt := array_to_string(parts[1:19], ',')
      || ',warmachine,' || reload || ',' || crew_targets::text;
    out_entries := array_append(out_entries, rebuilt);
  END LOOP;
  RETURN array_to_string(out_entries, ';');
END;
$$;

UPDATE units
SET weapon_string = public._seed_weapon_string_max_targets(weapon_string)
WHERE btrim(COALESCE(weapon_string, '')) <> '';

UPDATE unit_templates
SET weapon_string = public._seed_weapon_string_max_targets(weapon_string)
WHERE btrim(COALESCE(weapon_string, '')) <> '';

DROP FUNCTION public._seed_weapon_string_max_targets(text);

NOTIFY pgrst, 'reload schema';

SELECT '201 success' AS migration_status;
