-- Recommendations stay in instructor review until an assigned instructor approves them.
ALTER TABLE ai_recommendations
  ADD COLUMN IF NOT EXISTS topic_id INT REFERENCES curriculum_objectives(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recommendation_scope VARCHAR(20) NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS cohort_key VARCHAR(180),
  ADD COLUMN IF NOT EXISTS evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS suggested_content JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE ai_recommendations DROP CONSTRAINT IF EXISTS ai_recommendations_status_check;
UPDATE ai_recommendations SET status = 'pending_review' WHERE status = 'pending';
ALTER TABLE ai_recommendations
  ADD CONSTRAINT ai_recommendations_status_check
  CHECK (status IN ('pending_review', 'approved', 'rejected', 'started', 'completed', 'replaced', 'unavailable'));

ALTER TABLE ai_recommendations DROP CONSTRAINT IF EXISTS ai_recommendations_scope_check;
ALTER TABLE ai_recommendations ADD CONSTRAINT ai_recommendations_scope_check
  CHECK (recommendation_scope IN ('individual', 'class_wide'));

DROP INDEX IF EXISTS idx_ai_recommendations_one_open_lesson_per_student;
CREATE UNIQUE INDEX idx_ai_recommendations_one_open_lesson_per_student
  ON ai_recommendations(student_id)
  WHERE lesson_id IS NOT NULL AND status IN ('pending_review', 'approved', 'started');

CREATE INDEX IF NOT EXISTS idx_ai_recommendations_review_queue
  ON ai_recommendations(status, generated_at DESC) WHERE status = 'pending_review';
CREATE INDEX IF NOT EXISTS idx_ai_recommendations_cohort
  ON ai_recommendations(cohort_key) WHERE cohort_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS ai_recommendation_audit (
  id BIGSERIAL PRIMARY KEY,
  recommendation_id BIGINT NOT NULL REFERENCES ai_recommendations(id) ON DELETE CASCADE,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(30) NOT NULL CHECK (action IN ('generated', 'approved', 'rejected', 'edited', 'assigned', 'completed')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_recommendation_audit_recommendation
  ON ai_recommendation_audit(recommendation_id, created_at DESC);
