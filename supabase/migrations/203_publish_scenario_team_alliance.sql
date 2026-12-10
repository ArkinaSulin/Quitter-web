-- 203: Re-publish scenario_team_alliance to Realtime.
--
-- 031 published team_alliances and 098 renamed it to scenario_team_alliance.
-- Publication membership is by table OID, so the rename should have carried it,
-- but the table is absent from supabase_realtime on the live project: the
-- useTeamAlliances postgres_changes subscription never fires and alliance /
-- roster changes only arrive on the 30 s poll. Re-add it, guarded like 031/193.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scenario_team_alliance'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.scenario_team_alliance;
    END IF;
  END IF;
END $$;

SELECT '203 success' AS migration_status;
