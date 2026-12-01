-- Preserve server-timed reading activity per text section or PDF page.
-- A scroll event or client-supplied percentage alone cannot complete a material.
CREATE TABLE IF NOT EXISTS student_material_reading_segments (
  student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  material_id BIGINT NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
  segment_key VARCHAR(100) NOT NULL,
  active_seconds INT NOT NULL DEFAULT 0 CHECK (active_seconds BETWEEN 0 AND 3600),
  scroll_complete BOOLEAN NOT NULL DEFAULT FALSE,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, material_id, segment_key)
);

CREATE INDEX IF NOT EXISTS idx_material_reading_segments_material
  ON student_material_reading_segments(material_id, student_id);

-- Older readers could mark PDFs complete by clicking a button, so those
-- completions have no evidence of pages being read. Reset them for the new
-- page-by-page reader. Video completions are recomputed from unique watched
-- seconds, using full duration as the new completion rule.
UPDATE student_material_progress
SET pages_viewed = 0,
    view_percentage = 0,
    progress_percentage = 0,
    completed = FALSE,
    status = CASE WHEN started_at IS NULL THEN 'not_started' ELSE 'in_progress' END,
    completed_at = NULL,
    updated_at = now()
WHERE completed = TRUE OR status = 'completed';

UPDATE student_video_progress
SET completed = (duration_seconds > 0 AND watched_seconds >= duration_seconds),
    watch_percentage = CASE
      WHEN duration_seconds > 0 AND watched_seconds >= duration_seconds THEN 100
      WHEN duration_seconds > 0 THEN LEAST(99, FLOOR((watched_seconds::numeric / duration_seconds) * 100))
      ELSE 0
    END,
    progress_percentage = CASE
      WHEN duration_seconds > 0 AND watched_seconds >= GREATEST(1, duration_seconds - 1) THEN 100
      WHEN duration_seconds > 0 THEN LEAST(99, FLOOR((watched_seconds::numeric / duration_seconds) * 100))
      ELSE 0
    END,
    status = CASE
      WHEN duration_seconds > 0 AND watched_seconds >= duration_seconds THEN 'completed'
      WHEN watched_seconds > 0 THEN 'in_progress'
      ELSE 'not_started'
    END,
    completed_at = CASE
      WHEN duration_seconds > 0 AND watched_seconds >= duration_seconds THEN COALESCE(completed_at, now())
      ELSE NULL
    END,
    updated_at = now()
WHERE completed = TRUE OR status = 'completed' OR watch_percentage >= 90;

-- Reconcile lesson-resource state so stale completions cannot unlock the next
-- resource after deployment of the stricter tracking rules.
UPDATE student_resource_progress srp
SET status = CASE WHEN vp.completed THEN 'completed' WHEN vp.watched_seconds > 0 THEN 'in_progress' ELSE 'not_started' END,
    progress_percentage = CASE WHEN vp.completed THEN 100 ELSE LEAST(99, COALESCE(vp.watch_percentage, 0)) END,
    completed_at = CASE WHEN vp.completed THEN COALESCE(srp.completed_at, now()) ELSE NULL END,
    updated_at = now()
FROM lesson_resources lr
JOIN student_video_progress vp ON vp.video_id = lr.resource_id
WHERE srp.lesson_resource_id = lr.id
  AND lr.resource_type = 'video'
  AND srp.student_id = vp.student_id;

UPDATE student_resource_progress srp
SET status = CASE WHEN mp.completed THEN 'completed' WHEN mp.view_percentage > 0 THEN 'in_progress' ELSE 'not_started' END,
    progress_percentage = CASE WHEN mp.completed THEN 100 ELSE LEAST(99, COALESCE(mp.view_percentage, 0)) END,
    completed_at = CASE WHEN mp.completed THEN COALESCE(srp.completed_at, now()) ELSE NULL END,
    updated_at = now()
FROM lesson_resources lr
JOIN student_material_progress mp ON mp.material_id = lr.resource_id
WHERE srp.lesson_resource_id = lr.id
  AND lr.resource_type = 'material'
  AND srp.student_id = mp.student_id;

-- Recalculate lesson aggregates after the resource state has been corrected.
WITH totals AS (
  SELECT slp.student_id, slp.lesson_id,
         COUNT(lr.id)::int AS total_required,
         COUNT(lr.id) FILTER (WHERE srp.status = 'completed')::int AS completed_required
  FROM student_lesson_progress slp
  LEFT JOIN lesson_resources lr ON lr.lesson_id = slp.lesson_id AND lr.is_required = TRUE
  LEFT JOIN student_resource_progress srp ON srp.lesson_resource_id = lr.id AND srp.student_id = slp.student_id
  GROUP BY slp.student_id, slp.lesson_id
)
UPDATE student_lesson_progress slp
SET required_resources_completed = totals.completed_required,
    total_required_resources = totals.total_required,
    progress_percentage = CASE WHEN totals.total_required = 0 THEN 0
      ELSE LEAST(100, FLOOR((totals.completed_required::numeric / totals.total_required) * 100)) END,
    status = CASE WHEN totals.total_required > 0 AND totals.completed_required = totals.total_required THEN 'completed'
      WHEN totals.completed_required > 0 THEN 'in_progress' ELSE 'not_started' END,
    completed_at = CASE WHEN totals.total_required > 0 AND totals.completed_required = totals.total_required THEN COALESCE(slp.completed_at, now()) ELSE NULL END,
    updated_at = now()
FROM totals
WHERE slp.student_id = totals.student_id AND slp.lesson_id = totals.lesson_id;

