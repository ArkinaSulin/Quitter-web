-- 189: Unit weapon maximum crew targets.
--
-- A penetrating unit war-machine hit uses the ship damage pipeline. Like a ship
-- weapon, it rolls 1..max_targets living occupants on the struck card. Huge+
-- units and area magic keep their own crew counts (1 and radius-based).
-- `max_targets = 0` (the default) means the hit damages only ship HP/components
-- and wounds no crew; authors set 1 or more to enable crew damage.

ALTER TABLE unit_weapons
  ADD COLUMN IF NOT EXISTS max_targets integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'unit_weapons_max_targets_check'
  ) THEN
    ALTER TABLE unit_weapons
      ADD CONSTRAINT unit_weapons_max_targets_check CHECK (max_targets >= 0);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
