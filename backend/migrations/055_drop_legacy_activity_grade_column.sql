-- Remove the legacy age-group column renamed during the grade migration.
-- Activities now inherit their grade from the owning course.
BEGIN;

ALTER TABLE activities DROP COLUMN IF EXISTS grade_level_id_old;

COMMIT;
