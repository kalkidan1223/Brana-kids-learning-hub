-- Store question-level quiz evidence and tag future graded practice evidence
-- with the instructor-assigned curriculum skill. Do not invent historical
-- question correctness; responses begin recording on new quiz attempts.
CREATE TABLE IF NOT EXISTS student_assessment_responses (
  id BIGSERIAL PRIMARY KEY,
  quiz_result_id BIGINT NOT NULL REFERENCES quiz_results(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  quiz_id BIGINT REFERENCES quizzes(id) ON DELETE SET NULL,
  question_id BIGINT REFERENCES quiz_questions(id) ON DELETE SET NULL,
  topic_id INT REFERENCES curriculum_objectives(id) ON DELETE SET NULL,
  topic_code_snapshot VARCHAR(50),
  question_text_snapshot TEXT NOT NULL,
  response JSONB,
  points_earned NUMERIC(8,2) NOT NULL CHECK (points_earned >= 0),
  maximum_points NUMERIC(8,2) NOT NULL CHECK (maximum_points > 0),
  is_correct BOOLEAN NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL,
  UNIQUE (quiz_result_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_assessment_responses_student_topic_time
  ON student_assessment_responses(student_id, topic_id, submitted_at)
  WHERE topic_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assessment_responses_quiz_result
  ON student_assessment_responses(quiz_result_id);

CREATE OR REPLACE FUNCTION capture_quiz_assessment_event()
RETURNS TRIGGER AS $$
DECLARE
  lesson_record RECORD;
  objective_id INT;
  objective_code VARCHAR(50);
  attempt_no INT;
BEGIN
  IF NEW.total_points IS NULL OR NEW.total_points <= 0 OR NEW.submitted_at IS NULL THEN
    RETURN NEW;
  END IF;

  -- A result row is one attempt. Ignore later updates to that same row so
  -- reporting cannot count a submission update as another attempt.
  IF EXISTS (
    SELECT 1 FROM student_assessment_events
    WHERE assessment_type = 'quiz' AND source_record_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT l.id AS lesson_id, c.id AS course_id, q.id AS quiz_id, q.max_score,
         s.code AS subject_code, gl.code AS grade_code
    INTO lesson_record
  FROM quizzes q
  JOIN lessons l ON l.id = q.lesson_id
  JOIN courses c ON c.id = l.course_id
  LEFT JOIN subjects s ON s.id = c.subject_id
  LEFT JOIN grade_levels gl ON gl.id = c.grade_level_id
  WHERE q.id = NEW.quiz_id;
  IF NOT FOUND OR lesson_record.max_score IS NULL OR lesson_record.max_score <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT CASE WHEN COUNT(DISTINCT qq.curriculum_objective_id) = 1
              THEN MIN(qq.curriculum_objective_id) END::int
    INTO objective_id
  FROM quiz_questions qq
  WHERE qq.quiz_id = NEW.quiz_id AND qq.curriculum_objective_id IS NOT NULL;
  SELECT co.objective_code INTO objective_code
  FROM curriculum_objectives co WHERE co.id = objective_id;

  SELECT COUNT(DISTINCT source_record_id)::int + 1 INTO attempt_no
  FROM student_assessment_events
  WHERE student_id = NEW.student_id AND assessment_type = 'quiz'
    AND assessment_id = NEW.quiz_id;

  INSERT INTO student_assessment_events (
    student_id, course_id, lesson_id, topic_id, assessment_type, assessment_id,
    source_record_id, score, maximum_score, percentage_score, attempt_number,
    completion_status, submitted_at, subject_code_snapshot, grade_code_snapshot,
    topic_code_snapshot
  ) VALUES (
    NEW.student_id, lesson_record.course_id, lesson_record.lesson_id, objective_id,
    'quiz', NEW.quiz_id, NEW.id, GREATEST(0, NEW.score), lesson_record.max_score,
    LEAST(100, GREATEST(0, NEW.score::numeric / NULLIF(NEW.total_points, 0) * 100)),
    attempt_no, 'graded', NEW.submitted_at, lesson_record.subject_code,
    lesson_record.grade_code, objective_code
  ) ON CONFLICT (assessment_type, source_record_id, submitted_at) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION capture_activity_assessment_event()
RETURNS TRIGGER AS $$
DECLARE
  lesson_record RECORD;
  attempt_no INT;
BEGIN
  IF NEW.status <> 'graded' OR NEW.score IS NULL OR NEW.submitted_at IS NULL THEN
    RETURN NEW;
  END IF;

  -- A submission row represents one attempt even if a teacher later updates
  -- feedback or score. Keep one analytics event for that attempt.
  IF EXISTS (
    SELECT 1 FROM student_assessment_events
    WHERE assessment_type = 'activity' AND source_record_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT l.id AS lesson_id, c.id AS course_id, a.id AS activity_id, a.max_score,
         a.curriculum_objective_id AS objective_id, co.objective_code AS objective_code,
         s.code AS subject_code, gl.code AS grade_code
    INTO lesson_record
  FROM activities a
  JOIN lessons l ON l.id = a.lesson_id
  JOIN courses c ON c.id = l.course_id
  LEFT JOIN curriculum_objectives co ON co.id = a.curriculum_objective_id
  LEFT JOIN subjects s ON s.id = c.subject_id
  LEFT JOIN grade_levels gl ON gl.id = c.grade_level_id
  WHERE a.id = NEW.activity_id;
  IF NOT FOUND OR lesson_record.max_score IS NULL OR lesson_record.max_score <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(DISTINCT source_record_id)::int + 1 INTO attempt_no
  FROM student_assessment_events
  WHERE student_id = NEW.student_id AND assessment_type = 'activity'
    AND assessment_id = NEW.activity_id;

  INSERT INTO student_assessment_events (
    student_id, course_id, lesson_id, topic_id, assessment_type, assessment_id,
    source_record_id, score, maximum_score, percentage_score, attempt_number,
    completion_status, submitted_at, subject_code_snapshot, grade_code_snapshot,
    topic_code_snapshot
  ) VALUES (
    NEW.student_id, lesson_record.course_id, lesson_record.lesson_id, lesson_record.objective_id,
    'activity', NEW.activity_id, NEW.id, GREATEST(0, NEW.score), lesson_record.max_score,
    LEAST(100, GREATEST(0, NEW.score::numeric / NULLIF(lesson_record.max_score, 0) * 100)),
    attempt_no, 'graded', NEW.submitted_at, lesson_record.subject_code,
    lesson_record.grade_code, lesson_record.objective_code
  ) ON CONFLICT (assessment_type, source_record_id, submitted_at) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

