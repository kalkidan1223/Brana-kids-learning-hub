-- Keep score snapshots for a submission when its graded result changes.
-- Analytics queries deduplicate those snapshots by source submission ID.
CREATE OR REPLACE FUNCTION capture_activity_assessment_event()
RETURNS TRIGGER AS $$
DECLARE
  lesson_record RECORD;
  attempt_no INT;
BEGIN
  IF NEW.status <> 'graded' OR NEW.score IS NULL OR NEW.submitted_at IS NULL THEN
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
    AND assessment_id = NEW.activity_id AND source_record_id <> NEW.id;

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
