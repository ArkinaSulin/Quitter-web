-- 204: Replace the dashboard-era open policies on `units`.
--
-- `units` (and its four `Public select/insert/update/delete` policies) predates
-- the migration system: the table is never created by a migration and those
-- policy names exist nowhere in the repo. They use `roles = {public}` plus
-- `using true`, so any signed-in user could read, rewrite or delete units in any
-- scenario.
--
-- The client writes units through three paths:
--   * SELECT  - initial load, per-command refetch, delta catch-up, turn resources;
--   * INSERT  - addUnitFromTemplate (GM placement and Halloween wave spawn);
--   * DELETE  - deleteUnit / clearUnits / deleteScenario (GM and the creator).
-- There is NO direct client UPDATE: every other unit write goes through the
-- SECURITY DEFINER `execute_command` family. The update policy is dropped.
--
-- `role = 'GM'` is the same rule `execute_command` uses for its `is_gm` flag
-- (051_server_authoritative_commands.sql), so no new capability model is added.
--
-- TYPE NOTE: `units.scenario_id` is text (the table predates `scenarios.id
-- uuid`; `mapUnitToRow` even defaults it to 'default_mvp'), while
-- `scenario_participants.scenario_id` is uuid. Compare through `::text` so the
-- policies do not raise `operator does not exist: uuid = text`.

ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public select" ON public.units;
DROP POLICY IF EXISTS "Public insert" ON public.units;
DROP POLICY IF EXISTS "Public update" ON public.units;
DROP POLICY IF EXISTS "Public delete" ON public.units;

DROP POLICY IF EXISTS units_select_participant ON public.units;
CREATE POLICY units_select_participant ON public.units
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id::text = units.scenario_id::text AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS units_insert_gm ON public.units;
CREATE POLICY units_insert_gm ON public.units
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id::text = units.scenario_id::text
        AND p.user_id = auth.uid()
        AND p.role = 'GM'
    )
  );

DROP POLICY IF EXISTS units_delete_gm ON public.units;
CREATE POLICY units_delete_gm ON public.units
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id::text = units.scenario_id::text
        AND p.user_id = auth.uid()
        AND p.role = 'GM'
    )
  );

SELECT '204 success' AS migration_status;
