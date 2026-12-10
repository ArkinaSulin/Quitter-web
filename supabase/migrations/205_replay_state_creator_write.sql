-- 205: Replay state - let the scenario creator write even without a participant row.
--
-- 052 scoped scenario_replay_state to scenario_participants. A creator is
-- normally inserted as a GM participant, but that insert is best-effort in
-- useScenarios.createScenario (it only logs partError), so a creator can lack the
-- row. The client now prevents follower writes and stops retrying after a 42501,
-- which turned that state into a single wasted 403 per session; this removes the
-- denial itself. The creator keeps the ability to drive replay on their own
-- scenario; nothing else changes.

DROP POLICY IF EXISTS replay_state_select ON public.scenario_replay_state;
CREATE POLICY replay_state_select ON public.scenario_replay_state
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = scenario_replay_state.scenario_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM scenarios s
      WHERE s.id = scenario_replay_state.scenario_id AND s.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS replay_state_insert ON public.scenario_replay_state;
CREATE POLICY replay_state_insert ON public.scenario_replay_state
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = scenario_replay_state.scenario_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM scenarios s
      WHERE s.id = scenario_replay_state.scenario_id AND s.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS replay_state_update ON public.scenario_replay_state;
CREATE POLICY replay_state_update ON public.scenario_replay_state
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = scenario_replay_state.scenario_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM scenarios s
      WHERE s.id = scenario_replay_state.scenario_id AND s.creator_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM scenario_participants p
      WHERE p.scenario_id = scenario_replay_state.scenario_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM scenarios s
      WHERE s.id = scenario_replay_state.scenario_id AND s.creator_id = auth.uid()
    )
  );

SELECT '205 success' AS migration_status;
