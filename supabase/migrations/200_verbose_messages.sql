-- 200: Rename the per-scenario roll-detail toggle. The setting now covers every
-- message (combat, morale, movement, effects), not just combat, so the column
-- matches its user-facing name "Verbose messages".
ALTER TABLE scenarios RENAME COLUMN verbose_combat TO verbose_messages;

SELECT '200 success' AS migration_status;
