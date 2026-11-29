-- 190: Ship weapon attacks/grapple/ram, and derived unit crew targets.
--
-- Unit weapons no longer store max_targets: their crew-target ceiling is derived
-- from the AoE dimension at runtime and in the editor. Ship weapons keep an
-- authored max_targets, now defaulting to 0 (no crew damage until authored).
--
-- Ram moves from components to weapons: ram_type replaces
-- ship_components.is_ram so a ram weapon inherits the old piercing/bludgeoning
-- behaviour directly. Existing ram-named weapon rows are backfilled.

ALTER TABLE unit_weapons DROP CONSTRAINT IF EXISTS unit_weapons_max_targets_check;
ALTER TABLE unit_weapons DROP COLUMN IF EXISTS max_targets;

ALTER TABLE ship_weapons
  ADD COLUMN IF NOT EXISTS number_of_attacks integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS grapple boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ram_type text NOT NULL DEFAULT 'none';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ship_weapons_number_of_attacks_check'
  ) THEN
    ALTER TABLE ship_weapons
      ADD CONSTRAINT ship_weapons_number_of_attacks_check CHECK (number_of_attacks >= 1);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ship_weapons_ram_type_check'
  ) THEN
    ALTER TABLE ship_weapons
      ADD CONSTRAINT ship_weapons_ram_type_check
      CHECK (ram_type IN ('none', 'piercing', 'bludgeoning'));
  END IF;
END $$;

ALTER TABLE ship_weapons
  ADD COLUMN IF NOT EXISTS max_targets integer NOT NULL DEFAULT 0;
ALTER TABLE ship_weapons ALTER COLUMN max_targets SET DEFAULT 0;

ALTER TABLE ship_weapons DROP CONSTRAINT IF EXISTS ship_weapons_max_targets_check;
ALTER TABLE ship_weapons
  ADD CONSTRAINT ship_weapons_max_targets_check CHECK (max_targets >= 0);

-- Authored crew damage is opt-in: reset every existing ship weapon.
UPDATE ship_weapons SET max_targets = 0;

-- Ram rows move from components to weapons.
UPDATE ship_weapons
SET ram_type = CASE
  WHEN name ILIKE '%piercing%' THEN 'piercing'
  ELSE 'bludgeoning'
END
WHERE name ILIKE '%ram%';

ALTER TABLE ship_components DROP COLUMN IF EXISTS is_ram;

NOTIFY pgrst, 'reload schema';
