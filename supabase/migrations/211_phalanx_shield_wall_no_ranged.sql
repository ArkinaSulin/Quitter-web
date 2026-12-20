-- 211: Phalanx and Shield Wall cannot use ranged weapons at all (not even
-- thrown daggers or javelins - no space to wield them). Their ranged target
-- arcs become empty; canRangedTarget/formationAllowsRangedWeapons also guard
-- this in code. Open Order / Close Order keep the front-only 120deg cone.

UPDATE unit_formations
SET ranged_target_arcs = '{}'
WHERE name IN ('Phalanx', 'Shield Wall');

SELECT '211 success' AS migration_status;
