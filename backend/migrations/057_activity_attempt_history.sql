-- Keep each child activity submission as an attempt instead of overwriting the
-- previous response. Historical rows stay intact; existing records become 1.
BEGIN;

ALTER TABLE activity_submissions
  ADD COLUMN IF NOT EXISTS attempt_number INT NOT NULL DEFAULT 1;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY activity_id, student_id ORDER BY submitted_at, id
  )::int AS attempt_number
  FROM activity_submissions
)
UPDATE activity_submissions sub
SET attempt_number = ranked.attempt_number
FROM ranked
WHERE ranked.id = sub.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_submission_attempt_number
  ON activity_submissions(activity_id, student_id, attempt_number);

CREATE INDEX IF NOT EXISTS idx_activity_submission_history
  ON activity_submissions(student_id, activity_id, submitted_at DESC, id DESC);

COMMIT;
