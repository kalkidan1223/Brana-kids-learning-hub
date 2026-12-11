-- The child home uses grade_level_id; this legacy column may already be gone.
BEGIN;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'home_pins'
      AND column_name = 'age_group_id'
  ) THEN
    ALTER TABLE home_pins ALTER COLUMN age_group_id DROP NOT NULL;
  END IF;
END $$;
COMMIT;