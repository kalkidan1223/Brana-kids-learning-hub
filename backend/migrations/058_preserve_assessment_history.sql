-- Preserve historical quiz question/attempt relationships and add the shared
-- objective link for activities. Existing rows remain unchanged.
BEGIN;

ALTER TABLE quiz_questions
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE quiz_questions
  ADD COLUMN IF NOT EXISTS curriculum_objective_id INT
    REFERENCES curriculum_objectives(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_quiz_questions_objective
  ON quiz_questions(curriculum_objective_id)
  WHERE curriculum_objective_id IS NOT NULL;

ALTER TABLE quiz_results
  ADD COLUMN IF NOT EXISTS attempt_id BIGINT
    REFERENCES student_quiz_attempts(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_results_attempt_id
  ON quiz_results(attempt_id)
  WHERE attempt_id IS NOT NULL;

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS curriculum_objective_id INT
    REFERENCES curriculum_objectives(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_activities_curriculum_objective
  ON activities(curriculum_objective_id)
  WHERE curriculum_objective_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quiz_questions_active
  ON quiz_questions(quiz_id, order_index, id)
  WHERE is_active = TRUE;

COMMIT;
