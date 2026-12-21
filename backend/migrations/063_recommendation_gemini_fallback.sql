ALTER TABLE ai_recommendations
  ADD COLUMN IF NOT EXISTS course_id BIGINT REFERENCES courses(id) ON DELETE SET NULL;

-- Keep the lesson-backed uniqueness rule; some older non-lesson history can have multiple rows.
DROP INDEX IF EXISTS idx_ai_recommendations_one_open_lesson_per_student;
CREATE UNIQUE INDEX idx_ai_recommendations_one_open_lesson_per_student
  ON ai_recommendations(student_id)
  WHERE lesson_id IS NOT NULL AND status IN ('pending_review', 'approved', 'started');
