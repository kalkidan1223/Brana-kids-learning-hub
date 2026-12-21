BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS idx_progress_course_level_unique
    ON progress(student_id, course_id)
    WHERE lesson_id IS NULL;

COMMIT;
