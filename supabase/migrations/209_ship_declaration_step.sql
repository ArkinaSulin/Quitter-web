-- 209: wildspace step 0 is the common speed-declaration phase.
-- 0 = declaration; 1..5 = the five alliance steps.
ALTER TABLE scenarios DROP CONSTRAINT IF EXISTS scenarios_ship_step_check;
ALTER TABLE scenarios ADD CONSTRAINT scenarios_ship_step_check CHECK (ship_step BETWEEN 0 AND 5);

SELECT '209 success' AS migration_status;
