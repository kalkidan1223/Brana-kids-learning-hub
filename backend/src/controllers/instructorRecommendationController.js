const { query, pool } = require('../config/db');
const { getLessonAccess } = require('../utils/learningAccess');

async function assignedCourse(userId, courseId) {
  const result = await query(
    `SELECT c.id, c.grade_level_id, c.subject_id
     FROM instructors i JOIN courses c ON c.id = $2
     LEFT JOIN instructor_assignments ia
       ON ia.course_id = c.id AND ia.instructor_id = i.id AND ia.status = 'active'
     WHERE i.user_id = $1 AND c.status = 'published'
       AND (c.instructor_id = i.id OR ia.id IS NOT NULL)
     LIMIT 1`,
    [userId, courseId]
  );
  return result.rows[0] || null;
}

function sanitizeDraft(draft, existing = {}) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return existing;
  const textList = value => (Array.isArray(value) ? value : String(value || '').split(/\r?\n/))
    .map(item => String(item || '').trim().slice(0, 300)).filter(Boolean).slice(0, 8);
  return {
    ...existing,
    title: typeof draft.title === 'string' ? draft.title.trim().slice(0, 160) : existing.title,
    remedial_lesson_outline: draft.remedial_lesson_outline !== undefined
      ? textList(draft.remedial_lesson_outline) : (existing.remedial_lesson_outline || []),
    practice_activity_ideas: draft.practice_activity_ideas !== undefined
      ? textList(draft.practice_activity_ideas) : (existing.practice_activity_ideas || []),
  };
}

async function listReviewQueue(req, res, next) {
  try {
    const result = await query(
      `SELECT r.id, r.student_id, st.full_name AS student_name,
              r.recommendation_type, r.recommendation_basis, r.recommendation_scope,
              r.recommendation_source,
              r.cohort_key, r.reason, r.evidence, r.suggested_content,
              r.topic_id, co.title AS topic_name, r.lesson_id,
              COALESCE(l.title, r.suggested_content->>'title') AS lesson_title,
              COALESCE(l.course_id, r.course_id) AS course_id, c.title AS course_title,
              s.name AS subject_name, gl.name AS grade_level_name, r.generated_at,
              COALESCE(lesson_choices.options, '[]'::jsonb) AS lesson_options
       FROM ai_recommendations r
       JOIN students st ON st.id = r.student_id
       LEFT JOIN lessons l ON l.id = r.lesson_id
       JOIN courses c ON c.id = COALESCE(l.course_id, r.course_id)
       LEFT JOIN subjects s ON s.id = c.subject_id
       LEFT JOIN grade_levels gl ON gl.id = c.grade_level_id
       LEFT JOIN curriculum_objectives co ON co.id = r.topic_id
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object('id', option_lesson.id, 'title', option_lesson.title)
                          ORDER BY option_lesson.order_index, option_lesson.id) AS options
         FROM lessons option_lesson
         JOIN courses option_course ON option_course.id = option_lesson.course_id
         WHERE option_lesson.status = 'active' AND option_course.status = 'published'
           AND option_course.grade_level_id = st.grade_level_id
           AND option_course.subject_id = c.subject_id
           AND EXISTS (
             SELECT 1 FROM instructors choice_instructor
             LEFT JOIN instructor_assignments choice_assignment
               ON choice_assignment.course_id = option_course.id
              AND choice_assignment.instructor_id = choice_instructor.id
              AND choice_assignment.status = 'active'
             WHERE choice_instructor.user_id = $1
               AND (option_course.instructor_id = choice_instructor.id OR choice_assignment.id IS NOT NULL)
           )
           AND (r.topic_id IS NULL OR EXISTS (
             SELECT 1 FROM activities option_activity
             WHERE option_activity.lesson_id = option_lesson.id
               AND option_activity.status IN ('active', 'published')
               AND option_activity.curriculum_objective_id = r.topic_id
             UNION ALL
             SELECT 1 FROM quizzes option_quiz
             JOIN quiz_questions option_question ON option_question.quiz_id = option_quiz.id
             WHERE option_quiz.lesson_id = option_lesson.id
               AND option_quiz.status IN ('active', 'published')
               AND option_question.is_active = TRUE
               AND option_question.curriculum_objective_id = r.topic_id
           ))
       ) lesson_choices ON TRUE
       JOIN instructors i ON i.user_id = $1
       LEFT JOIN instructor_assignments ia
         ON ia.course_id = c.id AND ia.instructor_id = i.id AND ia.status = 'active'
       WHERE r.status = 'pending_review'
         AND (c.instructor_id = i.id OR ia.id IS NOT NULL)
       ORDER BY r.generated_at ASC LIMIT 200`,
      [req.user.id]
    );
    res.json({ recommendations: result.rows });
  } catch (error) { next(error); }
}

async function reviewRecommendation(req, res, next) {
  const recommendationId = Number(req.params.recommendationId);
  const action = req.body?.action;
  if (!Number.isSafeInteger(recommendationId) || recommendationId < 1 || !['approve', 'reject', 'edit'].includes(action)) {
    return res.status(400).json({ error: 'Choose edit, approve, or reject for a valid recommendation.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query(
      `SELECT r.*, COALESCE(l.course_id, r.course_id) AS course_id, c.grade_level_id, c.subject_id
       FROM ai_recommendations r
       LEFT JOIN lessons l ON l.id = r.lesson_id
       JOIN courses c ON c.id = COALESCE(l.course_id, r.course_id)
       WHERE r.id = $1 AND r.status = 'pending_review' FOR UPDATE OF r`,
      [recommendationId]
    );
    if (!locked.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'This recommendation is no longer awaiting review.' });
    }
    const rec = locked.rows[0];
    const assigned = await client.query(
      `SELECT 1 FROM instructors i JOIN courses c ON c.id = $2
       LEFT JOIN instructor_assignments ia ON ia.course_id = c.id
         AND ia.instructor_id = i.id AND ia.status = 'active'
       WHERE i.user_id = $1 AND c.status = 'published'
         AND (c.instructor_id = i.id OR ia.id IS NOT NULL) LIMIT 1`,
      [req.user.id, rec.course_id]
    );
    if (!assigned.rows.length) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You are not assigned to this course.' });
    }

    if (action === 'edit') {
      const updatedContent = sanitizeDraft(req.body.suggested_content, rec.suggested_content || {});
      const targetIds = rec.recommendation_scope === 'class_wide' && rec.cohort_key
        ? (await client.query(`SELECT id FROM ai_recommendations WHERE cohort_key = $1 AND status = 'pending_review'`, [rec.cohort_key])).rows.map(row => row.id)
        : [rec.id];
      for (const id of targetIds) {
        await client.query(`UPDATE ai_recommendations SET suggested_content = $1::jsonb WHERE id = $2 AND status = 'pending_review'`, [JSON.stringify(updatedContent), id]);
        await client.query(
          `INSERT INTO ai_recommendation_audit (recommendation_id, actor_user_id, action, details)
           VALUES ($1, $2, 'edited', $3::jsonb)`,
          [id, req.user.id, JSON.stringify({ title: updatedContent.title || null })]
        );
      }
      await client.query('COMMIT');
      return res.json({ status: 'pending_review', reviewed_count: targetIds.length });
    }

    let lessonId = rec.lesson_id;
    let approveExternal = false;
    if (action === 'approve') {
      approveExternal = req.body.approve_external === true &&
        Array.isArray(rec.suggested_content?.verified_videos) && rec.suggested_content.verified_videos.some(video =>
          video.verified_public === true && video.verified_embeddable === true &&
          /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/.test(video.url || '')
        );
      if (req.body.lesson_id !== undefined && req.body.lesson_id !== null && req.body.lesson_id !== '') {
        lessonId = Number(req.body.lesson_id);
      }
      if (!approveExternal && (!Number.isSafeInteger(Number(lessonId)) || Number(lessonId) < 1)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Select a matching published lesson or approve a verified video resource.' });
      }
      const candidate = approveExternal ? { rows: [{ id: true }] } : await client.query(
        `SELECT l.id FROM lessons l JOIN courses c ON c.id = l.course_id
         JOIN students st ON st.id = $2
         WHERE l.id = $1 AND l.status = 'active' AND c.status = 'published'
           AND c.grade_level_id = st.grade_level_id
           AND ($3::bigint IS NULL OR c.subject_id = $3)
           AND EXISTS (
             SELECT 1 FROM instructors assigned_instructor
             LEFT JOIN instructor_assignments assigned_course
               ON assigned_course.course_id = c.id
              AND assigned_course.instructor_id = assigned_instructor.id
              AND assigned_course.status = 'active'
             WHERE assigned_instructor.user_id = $5
               AND (c.instructor_id = assigned_instructor.id OR assigned_course.id IS NOT NULL)
           )
           AND ($4::int IS NULL OR EXISTS (
             SELECT 1 FROM activities a WHERE a.lesson_id = l.id
               AND a.status IN ('active', 'published') AND a.curriculum_objective_id = $4
             UNION ALL
             SELECT 1 FROM quizzes q JOIN quiz_questions qq ON qq.quiz_id = q.id
               WHERE q.lesson_id = l.id AND q.status IN ('active', 'published')
                 AND qq.is_active = TRUE AND qq.curriculum_objective_id = $4
           ))`,
        [lessonId, rec.student_id, rec.subject_id, rec.topic_id, req.user.id]
      );
      if (!candidate.rows.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'That lesson does not match the student’s grade, subject, or skill.' });
      }
      if (!approveExternal) {
        const recipientRows = rec.recommendation_scope === 'class_wide' && rec.cohort_key
          ? await client.query(`SELECT student_id FROM ai_recommendations WHERE cohort_key = $1 AND status = 'pending_review'`, [rec.cohort_key])
          : { rows: [{ student_id: rec.student_id }] };
        for (const recipient of recipientRows.rows) {
          const access = await getLessonAccess(recipient.student_id, lessonId);
          if (!access.exists || access.isLocked) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'The suggested lesson is not currently unlocked for every student who would receive it.' });
          }
        }
      }
    }

    const status = action === 'approve' ? 'approved' : 'rejected';
    const note = typeof req.body.note === 'string' ? req.body.note.slice(0, 1000) : null;
    const targetIds = rec.recommendation_scope === 'class_wide' && rec.cohort_key
      ? (await client.query(
          `SELECT id FROM ai_recommendations WHERE cohort_key = $1 AND status = 'pending_review'`,
          [rec.cohort_key]
        )).rows.map(row => row.id)
      : [rec.id];
    for (const id of targetIds) {
      await client.query(
        `UPDATE ai_recommendations SET status = $1, lesson_id = $2,
           recommended_item_id = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4
         WHERE id = $5 AND status = 'pending_review'`,
        [status, lessonId, req.user.id, note, id]
      );
      await client.query(
        `INSERT INTO ai_recommendation_audit (recommendation_id, actor_user_id, action, details)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [id, req.user.id, status, JSON.stringify({ lesson_id: lessonId, note })]
      );
    }
    await client.query('COMMIT');
    res.json({ status, reviewed_count: targetIds.length });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally { client.release(); }
}

async function analyzeClass(req, res, next) {
  try {
    const courseId = Number(req.params.courseId);
    if (!Number.isSafeInteger(courseId) || courseId < 1) return res.status(400).json({ error: 'Choose a valid course.' });
    const course = await assignedCourse(req.user.id, courseId);
    if (!course) return res.status(403).json({ error: 'You are not assigned to this course.' });
    const result = await query(
      `WITH event_attempts AS (
         SELECT DISTINCT ON (e.student_id, COALESCE(e.topic_id, a.curriculum_objective_id),
                             e.assessment_type, e.source_record_id)
                e.student_id, COALESCE(e.topic_id, a.curriculum_objective_id) AS topic_id,
                e.assessment_type, e.source_record_id, e.percentage_score::numeric AS score,
                e.maximum_score::numeric AS possible
         FROM student_assessment_events e
         LEFT JOIN activities a ON e.assessment_type = 'activity' AND a.id = e.assessment_id
         WHERE e.course_id = $1 AND e.completion_status = 'graded'
           AND e.source_record_id IS NOT NULL AND COALESCE(e.topic_id, a.curriculum_objective_id) IS NOT NULL
           AND (e.assessment_type <> 'quiz' OR NOT EXISTS (
             SELECT 1 FROM student_assessment_responses response
             WHERE response.quiz_result_id = e.source_record_id
           ))
         ORDER BY e.student_id, COALESCE(e.topic_id, a.curriculum_objective_id),
                  e.assessment_type, e.source_record_id, e.captured_at DESC, e.id DESC
       ), response_attempts AS (
         SELECT response.student_id, response.topic_id, 'quiz'::text AS assessment_type,
                response.quiz_result_id AS source_record_id,
                (SUM(response.points_earned) / NULLIF(SUM(response.maximum_points), 0) * 100)::numeric AS score,
                SUM(response.maximum_points)::numeric AS possible
         FROM student_assessment_responses response
         JOIN quiz_results qr ON qr.id = response.quiz_result_id
         JOIN quizzes q ON q.id = qr.quiz_id
         JOIN lessons quiz_lesson ON quiz_lesson.id = q.lesson_id
         WHERE quiz_lesson.course_id = $1 AND response.topic_id IS NOT NULL
         GROUP BY response.student_id, response.topic_id, response.quiz_result_id
       ), attempts AS (
         SELECT * FROM event_attempts
         UNION ALL SELECT * FROM response_attempts
       ), learner_topic AS (
         SELECT a.student_id, a.topic_id, COALESCE(st.section, '') AS section,
                COUNT(*)::int AS attempts,
                (SUM(a.score * a.possible) / NULLIF(SUM(a.possible), 0) / 100)::float AS average_score
         FROM attempts a JOIN students st ON st.id = a.student_id
         GROUP BY a.student_id, a.topic_id, COALESCE(st.section, '')
       ), summary AS (
         SELECT topic_id, section, COUNT(*) FILTER (WHERE attempts >= 2)::int AS assessed_count,
                COUNT(*) FILTER (WHERE attempts >= 2 AND average_score < 0.60)::int AS struggling_count
         FROM learner_topic GROUP BY topic_id, section
         HAVING COUNT(*) FILTER (WHERE attempts >= 2) >= 5
            AND COUNT(*) FILTER (WHERE attempts >= 2 AND average_score < 0.60)::numeric /
                NULLIF(COUNT(*) FILTER (WHERE attempts >= 2), 0) >= 0.40
       ), selected AS (
         SELECT lt.*, sm.assessed_count, sm.struggling_count
         FROM learner_topic lt JOIN summary sm USING (topic_id, section)
         JOIN students st ON st.id = lt.student_id AND st.is_active = TRUE
         WHERE lt.attempts >= 2 AND lt.average_score < 0.60
       ), accessible AS (
         SELECT DISTINCT ON (sel.student_id, sel.topic_id) sel.*,
                co.title AS topic_name, co.subject_id, l.id AS lesson_id
         FROM selected sel JOIN students st ON st.id = sel.student_id
         JOIN curriculum_objectives co ON co.id = sel.topic_id
         JOIN lessons l ON l.course_id = $1 AND l.status = 'active'
         WHERE EXISTS (
           SELECT 1 FROM activities a WHERE a.lesson_id = l.id
             AND a.status IN ('active', 'published') AND a.curriculum_objective_id = sel.topic_id
           UNION ALL
           SELECT 1 FROM quizzes q JOIN quiz_questions qq ON qq.quiz_id = q.id
             WHERE q.lesson_id = l.id AND q.status IN ('active', 'published')
               AND qq.is_active = TRUE AND qq.curriculum_objective_id = sel.topic_id
         )
         ORDER BY sel.student_id, sel.topic_id, l.order_index, l.id
       ), missing_content AS (
         SELECT DISTINCT sel.student_id, sel.topic_id, sel.attempts, sel.average_score,
                sel.assessed_count, sel.struggling_count, st.section,
                st.grade_level_id, co.title AS topic_name
         FROM selected sel JOIN students st ON st.id = sel.student_id
         JOIN curriculum_objectives co ON co.id = sel.topic_id
         WHERE NOT EXISTS (
           SELECT 1 FROM lessons candidate_lesson
           WHERE candidate_lesson.course_id = $1 AND candidate_lesson.status = 'active'
             AND EXISTS (
               SELECT 1 FROM activities a WHERE a.lesson_id = candidate_lesson.id
                 AND a.status IN ('active', 'published') AND a.curriculum_objective_id = sel.topic_id
               UNION ALL
               SELECT 1 FROM quizzes q JOIN quiz_questions qq ON qq.quiz_id = q.id
                 WHERE q.lesson_id = candidate_lesson.id AND q.status IN ('active', 'published')
                   AND qq.is_active = TRUE AND qq.curriculum_objective_id = sel.topic_id
             )
         )
       ), inserted AS (
         INSERT INTO ai_recommendations
           (student_id, recommendation_type, recommended_item_id, lesson_id, reason,
            confidence_score, recommendation_basis, recommendation_source, status,
            recommendation_scope, cohort_key, topic_id, evidence)
         SELECT ac.student_id, 'revision', ac.lesson_id,
                ac.lesson_id, 'Class results show that this skill needs more practice.',
                0.75, 'weak_area', 'rule_fallback', 'pending_review', 'class_wide',
                $1::text || ':' || ac.section || ':' || ac.topic_id::text,
                ac.topic_id,
                jsonb_build_object('evidence_type', 'class_topic_aggregate', 'topic', ac.topic_name,
                  'attempts', ac.attempts, 'student_weighted_average', ac.average_score,
                  'assessed_students', ac.assessed_count, 'students_below_threshold', ac.struggling_count,
                  'score_threshold', 0.60, 'class_threshold', 0.40)
         FROM accessible ac
         ON CONFLICT (student_id) WHERE lesson_id IS NOT NULL
           AND status IN ('pending_review', 'approved', 'started') DO NOTHING
         RETURNING id
       ), audit AS (
         INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
         SELECT id, 'generated', jsonb_build_object('scope', 'class_wide', 'course_id', $1)
         FROM inserted RETURNING id
       ) SELECT COUNT(*)::int AS created_recommendations,
                COALESCE((SELECT jsonb_agg(to_jsonb(missing_content)) FROM missing_content), '[]'::jsonb) AS missing_content_students
         FROM inserted`,
      [courseId]
    );
    const noContentRows = result.rows[0]?.missing_content_students || [];
    const noContentGroups = new Map();
    for (const row of noContentRows) {
      const key = `${row.topic_id}:${row.section || ''}`;
      if (!noContentGroups.has(key)) noContentGroups.set(key, []);
      noContentGroups.get(key).push(row);
    }
    let noContentCreated = 0;
    const gradeInfo = await query('SELECT name FROM grade_levels WHERE id = $1', [course.grade_level_id]);
    const subjectInfo = await query('SELECT name FROM subjects WHERE id = $1', [course.subject_id]);
    for (const [groupKey, students] of noContentGroups) {
      const example = students[0];
      const suggestions = await require('../services/geminiSupplementaryService').suggestSupplementaryContent({
        grade: gradeInfo.rows[0]?.name || 'the assigned grade',
        subject: subjectInfo.rows[0]?.name || 'the assigned subject',
        topic: example.topic_name,
      });
      const cohortKey = `${courseId}:${example.section || ''}:${example.topic_id}`;
      for (const student of students) {
        const evidence = {
          evidence_type: 'class_topic_aggregate', topic_id: Number(student.topic_id),
          topic: student.topic_name, attempts: Number(student.attempts),
          student_weighted_average: Number(student.average_score),
          assessed_students: Number(student.assessed_count),
          students_below_threshold: Number(student.struggling_count),
          score_threshold: 0.60, class_threshold: 0.40,
        };
        const saved = await query(
          `INSERT INTO ai_recommendations
            (student_id, recommendation_type, reason, confidence_score, recommendation_basis,
             recommendation_source, status, recommendation_scope, cohort_key, topic_id,
             evidence, suggested_content, course_id)
           SELECT $1, 'revision', 'Class results show that this skill needs more practice.',
                  0.75, 'weak_area', 'rule_fallback', 'pending_review', 'class_wide',
                  $2, $3, $4::jsonb, $5::jsonb, $6
           WHERE NOT EXISTS (
             SELECT 1 FROM ai_recommendations open_rec
             WHERE open_rec.student_id = $1 AND open_rec.status IN ('pending_review', 'approved', 'started')
           )
           ON CONFLICT DO NOTHING RETURNING id`,
          [student.student_id, cohortKey, student.topic_id, JSON.stringify(evidence), JSON.stringify(suggestions), courseId]
        );
        if (saved.rows[0]) {
          await query(
            `INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
             VALUES ($1, 'generated', $2::jsonb)`,
            [saved.rows[0].id, JSON.stringify({ scope: 'class_wide', cohort_key: cohortKey, generated_by: 'rule_fallback' })]
          );
          noContentCreated += 1;
        }
      }
    }
    res.json({ created_recommendations: (result.rows[0]?.created_recommendations || 0) + noContentCreated,
      criteria: { minimum_assessed_students: 5, minimum_attempts_per_student: 2,
        individual_score_below: 0.6, minimum_class_share_below_threshold: 0.4 } });
  } catch (error) { next(error); }
}

module.exports = { listReviewQueue, reviewRecommendation, analyzeClass };
