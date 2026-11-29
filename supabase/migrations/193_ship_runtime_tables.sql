-- 193: Ship runtime tables — keep large snapshots out of Realtime.
--
-- `ship_spelljammer` and `ship_campaign` keep their snapshot columns as the
-- authoritative payload, but are no longer published to Realtime. Small mirror
-- rows publish only the runtime state and a snapshot version. Clients fetch a
-- snapshot when the version changes (or on first load) instead of receiving the
-- whole build on every move/reload/campaign mirror update.

CREATE TABLE IF NOT EXISTS ship_spelljammer_runtime (
  ship_id text PRIMARY KEY REFERENCES ship_spelljammer(id) ON DELETE CASCADE,
  scenario_id uuid NOT NULL,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot_version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ship_spelljammer_runtime_scenario
  ON ship_spelljammer_runtime(scenario_id);

ALTER TABLE ship_spelljammer_runtime ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ship_spelljammer_runtime_select ON ship_spelljammer_runtime;
CREATE POLICY ship_spelljammer_runtime_select ON ship_spelljammer_runtime
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON ship_spelljammer_runtime TO authenticated;

CREATE TABLE IF NOT EXISTS ship_campaign_runtime (
  campaign_id uuid PRIMARY KEY REFERENCES ship_campaign(id) ON DELETE CASCADE,
  owner_id uuid,
  scenario_id uuid,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot_version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ship_campaign_runtime_owner
  ON ship_campaign_runtime(owner_id);

ALTER TABLE ship_campaign_runtime ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ship_campaign_runtime_select ON ship_campaign_runtime;
CREATE POLICY ship_campaign_runtime_select ON ship_campaign_runtime
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON ship_campaign_runtime TO authenticated;

-- Backfill mirrors from the current base rows.
INSERT INTO ship_spelljammer_runtime (ship_id, scenario_id, state, snapshot_version, updated_at)
SELECT id, scenario_id, to_jsonb(s) - 'snapshot', 1, now()
FROM ship_spelljammer s
ON CONFLICT (ship_id) DO UPDATE
  SET scenario_id = EXCLUDED.scenario_id,
      state = EXCLUDED.state,
      updated_at = EXCLUDED.updated_at;

INSERT INTO ship_campaign_runtime (campaign_id, owner_id, scenario_id, state, snapshot_version, updated_at)
SELECT id, owner_id, scenario_id, to_jsonb(c) - 'snapshot', 1, now()
FROM ship_campaign c
ON CONFLICT (campaign_id) DO UPDATE
  SET owner_id = EXCLUDED.owner_id,
      scenario_id = EXCLUDED.scenario_id,
      state = EXCLUDED.state,
      updated_at = EXCLUDED.updated_at;

CREATE OR REPLACE FUNCTION mirror_ship_spelljammer_runtime()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO ship_spelljammer_runtime (ship_id, scenario_id, state, snapshot_version, updated_at)
  VALUES (NEW.id, NEW.scenario_id, to_jsonb(NEW) - 'snapshot', 1, now())
  ON CONFLICT (ship_id) DO UPDATE
    SET scenario_id = EXCLUDED.scenario_id,
        state = EXCLUDED.state,
        snapshot_version = CASE
          WHEN (to_jsonb(NEW)->'snapshot') IS DISTINCT FROM (to_jsonb(OLD)->'snapshot')
            THEN ship_spelljammer_runtime.snapshot_version + 1
          ELSE ship_spelljammer_runtime.snapshot_version
        END,
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ship_spelljammer_runtime ON ship_spelljammer;
CREATE TRIGGER trg_ship_spelljammer_runtime
AFTER INSERT OR UPDATE ON ship_spelljammer
FOR EACH ROW EXECUTE FUNCTION mirror_ship_spelljammer_runtime();

CREATE OR REPLACE FUNCTION mirror_ship_campaign_runtime()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO ship_campaign_runtime (campaign_id, owner_id, scenario_id, state, snapshot_version, updated_at)
  VALUES (NEW.id, NEW.owner_id, NEW.scenario_id, to_jsonb(NEW) - 'snapshot', 1, now())
  ON CONFLICT (campaign_id) DO UPDATE
    SET owner_id = EXCLUDED.owner_id,
        scenario_id = EXCLUDED.scenario_id,
        state = EXCLUDED.state,
        snapshot_version = CASE
          WHEN (to_jsonb(NEW)->'snapshot') IS DISTINCT FROM (to_jsonb(OLD)->'snapshot')
            THEN ship_campaign_runtime.snapshot_version + 1
          ELSE ship_campaign_runtime.snapshot_version
        END,
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ship_campaign_runtime ON ship_campaign;
CREATE TRIGGER trg_ship_campaign_runtime
AFTER INSERT OR UPDATE ON ship_campaign
FOR EACH ROW EXECUTE FUNCTION mirror_ship_campaign_runtime();

-- Realtime: publish the small mirrors, not the snapshot-bearing base rows.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ship_spelljammer'
    ) THEN
      ALTER PUBLICATION supabase_realtime DROP TABLE public.ship_spelljammer;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ship_campaign'
    ) THEN
      ALTER PUBLICATION supabase_realtime DROP TABLE public.ship_campaign;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ship_spelljammer_runtime'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ship_spelljammer_runtime;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ship_campaign_runtime'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ship_campaign_runtime;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
