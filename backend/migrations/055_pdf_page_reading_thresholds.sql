-- Track per-page reading thresholds and total estimated PDF reading time.
ALTER TABLE student_material_reading_segments
  ADD COLUMN IF NOT EXISTS required_seconds INT NOT NULL DEFAULT 10
  CHECK (required_seconds BETWEEN 5 AND 15);

ALTER TABLE student_material_progress
  ADD COLUMN IF NOT EXISTS total_reading_seconds INT NOT NULL DEFAULT 0;

-- Existing recorded PDF sessions used a fixed 10-second threshold. Keep their
-- completed pages intact and seed a matching denominator for progress display.
UPDATE student_material_progress mp
SET total_reading_seconds = GREATEST(50, COALESCE(mp.total_pages, 0) * 10)
FROM learning_materials lm
WHERE mp.material_id = lm.id
  AND (lm.type = 'pdf' OR lm.file_url ILIKE '%.pdf%')
  AND mp.total_reading_seconds = 0;
