-- 202: Scenario-wide toggle for the atmospheric ship altitude offset.
--
-- Airborne atmosphere ships normally render with the flying-unit NE elevation
-- offset and a ground shadow. When this is off every client draws them centred on
-- their hex (still above ground units) and hit-tests at the hex centre.
ALTER TABLE scenarios
  ADD COLUMN IF NOT EXISTS ship_atmosphere_offset boolean NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';

SELECT '202 success' AS migration_status;
