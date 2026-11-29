-- 197: Restore the proven per-change apply path.
--
-- Migration 194's coalesced apply_unit_steps/apply_ship_steps did not update
-- units (literal calls left hex/team/command_seq unchanged). Restore the
-- previously working per-change function while keeping all payload/realtime
-- splits from 192, 193, 195 and 196.
--
-- Coalescing will be reimplemented separately with regression tests.

DROP FUNCTION IF EXISTS apply_unit_steps(uuid, jsonb, boolean, bigint);
DROP FUNCTION IF EXISTS apply_ship_steps(uuid, jsonb, boolean, bigint);
DROP FUNCTION IF EXISTS apply_substeps_core(uuid, jsonb, boolean, bigint);

DO $$
BEGIN
  IF to_regprocedure('public.apply_substeps_core_perchange(uuid,jsonb,boolean,bigint)') IS NOT NULL THEN
    ALTER FUNCTION apply_substeps_core_perchange(uuid, jsonb, boolean, bigint)
      RENAME TO apply_substeps_core;
  END IF;
END $$;

REVOKE ALL ON FUNCTION apply_substeps_core(uuid, jsonb, boolean, bigint) FROM PUBLIC;

NOTIFY pgrst, 'reload schema';

SELECT '197 success' AS migration_status;
