const { query } = require('../config/db');
const { getLessonAccess } = require('../utils/learningAccess');
const { suggestSupplementaryContent } = require('./geminiSupplementaryService');

const configuredStruggleThreshold = Number(process.env.ML_STRUGGLE_THRESHOLD || 0.60);
const WEAK_SCORE = Number.isFinite(configuredStruggleThreshold) && configuredStruggleThreshold > 0 && configuredStruggleThreshold < 1
  ? configuredStruggleThreshold
  : 0.60;
const CHALLENGE_SCORE = 0.85;
const MIN_SKILL_ATTEMPTS = 1;
const MIN_REPEATED_ATTEMPTS = 2;
let cachedModelStatus = null;
let modelStatusCheckedAt = 0;

async function availableModelVersion() {
  const baseUrl = process.env.ML_SERVICE_URL;
  const token = process.env.ML_SERVICE_TOKEN;
  if (!baseUrl || !token) return null;
  if (cachedModelStatus && Date.now() - modelStatusCheckedAt < 60_000) {
    return cachedModelStatus.model_available ? cachedModelStatus.model_version : null;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 700);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/internal/status`, {
      headers: { 'X-Internal-Token': token },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`ML service returned ${response.status}`);
    cachedModelStatus = await response.json();
    modelStatusCheckedAt = Date.now();
    return cachedModelStatus.model_available ? cachedModelStatus.model_version : null;
  } catch (error) {
    cachedModelStatus = { model_available: false, model_version: null };
    modelStatusCheckedAt = Date.now();
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function findPythonVideoCandidates(gradeCode, subjectName, topicName) {
  const baseUrl = process.env.ML_SERVICE_URL;
  const token = process.env.ML_SERVICE_TOKEN;
  if (!baseUrl || !token) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/v2/recommendations/youtube-candidates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': token },
      body: JSON.stringify({ grade_code: gradeCode, subject_name: subjectName, topic_name: topicName }),
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const result = await response.json();
    return (Array.isArray(result.candidates) ? result.candidates : []).filter(video =>
      video.verified_public === true && video.verified_embeddable === true &&
      /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/.test(video.url || '')
    ).slice(0, 3);
  } catch (error) {
    console.warn(`Python video recommendations unavailable: ${error.message}`);
    return [];
  } finally {
    clearTimeout(timeout);
  }

}

function isWeakTopicEvidence(attemptCount, averageScore) {
  const attempts = Number(attemptCount);
  const average = Number(averageScore);
  return Number.isFinite(attempts) && attempts >= MIN_SKILL_ATTEMPTS &&
    Number.isFinite(average) && average < WEAK_SCORE;
}

async function latestLearningAt(studentId) {
  const result = await query(
    `SELECT NULLIF(GREATEST(
       COALESCE((SELECT MAX(submitted_at) FROM quiz_results WHERE student_id = $1), '-infinity'::timestamptz),
       COALESCE((SELECT MAX(submitted_at) FROM activity_submissions WHERE student_id = $1 AND status = 'graded'), '-infinity'::timestamptz),
       COALESCE((SELECT MAX(updated_at) FROM progress WHERE student_id = $1), '-infinity'::timestamptz),
       COALESCE((SELECT MAX(updated_at) FROM student_lesson_progress WHERE student_id = $1), '-infinity'::timestamptz)
     ), '-infinity'::timestamptz) AS latest_at`,
    [studentId]
  );
  return result.rows[0]?.latest_at || null;
}

async function courseJourney(studentId, gradeLevelId) {
  const result = await query(
    `SELECT c.id AS course_id, c.title AS course_title, c.subject_id, c.created_at,
            COUNT(l.id)::int AS total_lessons,
            COUNT(l.id) FILTER (
              WHERE slp.status = 'completed' OR p.status::text = 'completed'
            )::int AS completed_lessons,
            COUNT(l.id) FILTER (
              WHERE slp.status = 'in_progress' OR p.status::text = 'in_progress'
            )::int AS in_progress_lessons,
            MAX(GREATEST(
              COALESCE(slp.last_accessed_at, '-infinity'::timestamptz),
              COALESCE(p.last_accessed_at, '-infinity'::timestamptz)
            )) AS last_activity_at
     FROM courses c
     JOIN lessons l ON l.course_id = c.id AND l.status = 'active'
     LEFT JOIN student_lesson_progress slp
       ON slp.student_id = $1 AND slp.lesson_id = l.id
     LEFT JOIN progress p
       ON p.student_id = $1 AND p.lesson_id = l.id
     WHERE c.grade_level_id = $2 AND c.status = 'published'
     GROUP BY c.id, c.title, c.subject_id, c.created_at
     HAVING COUNT(l.id) > 0
     ORDER BY c.created_at ASC, c.id ASC`,
    [studentId, gradeLevelId]
  );
  return result.rows;
}

async function subjectPerformance(studentId, gradeLevelId) {
  const result = await query(
    `WITH attempts AS (
       SELECT DISTINCT ON (e.assessment_type, e.source_record_id)
              e.*
       FROM student_assessment_events e
       WHERE e.student_id = $1 AND e.completion_status = 'graded'
         AND e.source_record_id IS NOT NULL
       ORDER BY e.assessment_type, e.source_record_id, e.captured_at DESC, e.id DESC
     )
     SELECT c.subject_id, s.name AS subject_name, s.code AS subject_code,
            gl.code AS grade_code,
            (SUM(e.score) / NULLIF(SUM(e.maximum_score), 0))::float AS average_score,
            COUNT(*)::int AS result_count,
            (ARRAY_AGG(e.score / NULLIF(e.maximum_score, 0) ORDER BY e.submitted_at ASC, e.id ASC))[1]::float AS first_score,
            (ARRAY_AGG(e.score / NULLIF(e.maximum_score, 0) ORDER BY e.submitted_at DESC, e.id DESC))[1]::float AS latest_score
     FROM attempts e
     JOIN courses c ON c.id = e.course_id
     JOIN subjects s ON s.id = c.subject_id
     JOIN grade_levels gl ON gl.id = c.grade_level_id
     WHERE e.student_id = $1 AND e.completion_status = 'graded'
       AND c.status = 'published' AND c.grade_level_id = $2
     GROUP BY c.subject_id, s.name, s.code, gl.code
     ORDER BY (SUM(e.score) / NULLIF(SUM(e.maximum_score), 0)) ASC, COUNT(*) DESC`,
    [studentId, gradeLevelId]
  );
  return result.rows;
}

async function topicPerformance(studentId, gradeLevelId) {
  const result = await query(
    `WITH evidence AS (
       SELECT r.student_id, r.topic_id, ('quiz:' || r.quiz_result_id::text) AS attempt_id,
              SUM(r.points_earned)::numeric AS earned,
              SUM(r.maximum_points)::numeric AS possible,
              MAX(r.submitted_at) AS submitted_at
       FROM student_assessment_responses r
       JOIN quiz_results qr ON qr.id = r.quiz_result_id
       JOIN quizzes q ON q.id = qr.quiz_id
       JOIN lessons l ON l.id = q.lesson_id
       JOIN courses c ON c.id = l.course_id
       WHERE r.student_id = $1 AND r.topic_id IS NOT NULL
         AND c.grade_level_id = $2 AND c.status = 'published'
       GROUP BY r.student_id, r.topic_id, r.quiz_result_id
       UNION ALL
       SELECT e.student_id, e.topic_id, ('quiz:' || e.source_record_id::text) AS attempt_id,
              e.score::numeric AS earned, e.maximum_score::numeric AS possible,
              e.submitted_at
       FROM (
         SELECT DISTINCT ON (assessment_type, source_record_id) *
         FROM student_assessment_events
         WHERE student_id = $1 AND assessment_type = 'quiz'
           AND completion_status = 'graded' AND topic_id IS NOT NULL
           AND source_record_id IS NOT NULL
         ORDER BY assessment_type, source_record_id, captured_at DESC, id DESC
       ) e
       JOIN courses c ON c.id = e.course_id
       WHERE c.grade_level_id = $2 AND c.status = 'published'
         AND e.maximum_score > 0
         AND NOT EXISTS (
           SELECT 1 FROM student_assessment_responses r
           WHERE r.quiz_result_id = e.source_record_id
         )
       UNION ALL
       SELECT e.student_id, COALESCE(e.topic_id, a.curriculum_objective_id) AS topic_id,
              ('activity:' || e.source_record_id::text) AS attempt_id,
              e.score::numeric AS earned, e.maximum_score::numeric AS possible,
              e.submitted_at
       FROM (
         SELECT DISTINCT ON (assessment_type, source_record_id) *
         FROM student_assessment_events
         WHERE student_id = $1 AND assessment_type = 'activity'
           AND completion_status = 'graded'
           AND source_record_id IS NOT NULL
         ORDER BY assessment_type, source_record_id, captured_at DESC, id DESC
       ) e
       JOIN activities a ON a.id = e.assessment_id
       JOIN courses c ON c.id = e.course_id
       WHERE c.grade_level_id = $2 AND c.status = 'published'
         AND e.maximum_score > 0 AND COALESCE(e.topic_id, a.curriculum_objective_id) IS NOT NULL
     )
     SELECT co.id AS topic_id, co.objective_code AS topic_code,
            co.title AS topic_name, co.subject_id,
            s.name AS subject_name, s.code AS subject_code,
            COUNT(DISTINCT evidence.attempt_id)::int AS attempt_count,
            (SUM(evidence.earned) / NULLIF(SUM(evidence.possible), 0))::float AS average_score,
            MAX(evidence.submitted_at) AS latest_at
     FROM evidence
     JOIN curriculum_objectives co ON co.id = evidence.topic_id
     LEFT JOIN subjects s ON s.id = co.subject_id
     GROUP BY co.id, co.objective_code, co.title, co.subject_id, s.name, s.code
     ORDER BY average_score ASC, attempt_count DESC`,
    [studentId, gradeLevelId]
  );
  return result.rows;
}

async function listLessonCandidates(studentId, gradeLevelId, subjectId = null, allowCompleted = false, courseId = null, topicId = null) {
  const result = await query(
    `SELECT l.id AS lesson_id, l.title, l.description, l.estimated_duration_minutes,
            l.order_index, l.learning_objectives,
            c.id AS course_id, c.title AS course_title,
            COALESCE(l.thumbnail_url, c.thumbnail_url) AS thumbnail_url,
            s.id AS subject_id, s.name AS subject_name,
            s.code AS subject_code, gl.name AS grade_level_name,
            gl.lesson_builder_type,
            COALESCE(slp.status, p.status::text, 'not_started') AS learning_status,
            COALESCE(slp.progress_percentage, p.completion_percentage, 0)::int AS progress_percentage
     FROM lessons l
     JOIN courses c ON c.id = l.course_id
     JOIN grade_levels gl ON gl.id = c.grade_level_id
     LEFT JOIN subjects s ON s.id = c.subject_id
     LEFT JOIN progress p ON p.student_id = $1 AND p.lesson_id = l.id
     LEFT JOIN student_lesson_progress slp ON slp.student_id = $1 AND slp.lesson_id = l.id
     WHERE c.grade_level_id = $2 AND c.status = 'published' AND l.status = 'active'
       AND ($3::bigint IS NULL OR c.subject_id = $3)
       AND ($5::bigint IS NULL OR c.id = $5)
       AND ($6::int IS NULL OR EXISTS (
         SELECT 1 FROM activities a
         WHERE a.lesson_id = l.id AND a.status IN ('active', 'published')
           AND a.curriculum_objective_id = $6
         UNION ALL
         SELECT 1 FROM quizzes q
         JOIN quiz_questions qq ON qq.quiz_id = q.id
         WHERE q.lesson_id = l.id AND q.status IN ('active', 'published')
           AND qq.is_active = TRUE AND qq.curriculum_objective_id = $6
       ))
       AND ($4::boolean OR COALESCE(slp.status, p.status::text, 'not_started') <> 'completed')
     ORDER BY CASE COALESCE(slp.status, p.status::text, 'not_started')
                WHEN 'in_progress' THEN 0 WHEN 'not_started' THEN 1 ELSE 2 END,
              c.created_at DESC, l.order_index ASC, l.created_at ASC`,
    [studentId, gradeLevelId, subjectId, allowCompleted, courseId, topicId]
  );

  const eligible = [];
  for (const lesson of result.rows) {
    const access = await getLessonAccess(studentId, lesson.lesson_id);
    if (access.exists && !access.isLocked) eligible.push(lesson);
  }
  return eligible;
}

async function rankWithMlService(student, performance, lessons) {
  if (!performance.length || !lessons.length) return { fallbackReason: 'insufficient_data' };
  const baseUrl = process.env.ML_SERVICE_URL;
  const token = process.env.ML_SERVICE_TOKEN;
  if (!baseUrl || !token) return { fallbackReason: 'rule_fallback' };

  let gradeCode;
  try {
    const gradeResult = await query('SELECT code FROM grade_levels WHERE id = $1', [student.grade_level_id]);
    gradeCode = gradeResult.rows[0]?.code;
  } catch (error) {
    console.warn(`Could not prepare ML features; using rule fallback: ${error.message}`);
    return { fallbackReason: 'rule_fallback' };
  }
  if (!gradeCode) return null;

  const payload = {
    performance_history: performance.map(subject => ({
      subject_code: subject.subject_code,
      subject_name: subject.subject_name,
      grade_code: subject.grade_code || gradeCode,
      prior_average_score: Number(subject.average_score),
      prior_latest_score: Number(subject.latest_score),
      prior_score_trend: Number(subject.latest_score) - Number(subject.first_score),
      prior_attempt_count: Number(subject.result_count),
    })),
    eligible_lessons: lessons.map(lesson => ({
      lesson_id: Number(lesson.lesson_id),
      course_id: Number(lesson.course_id),
      title: lesson.title,
      description: lesson.description || '',
      subject_code: lesson.subject_code || '',
      subject_name: lesson.subject_name || '',
      grade_code: gradeCode,
      objectives: lesson.learning_objectives ? [lesson.learning_objectives] : [],
    })),
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/predict-and-recommend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': token,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`ML service returned ${response.status}`);
      const result = await response.json();
      if (!result.model_available || !result.model_version || !Array.isArray(result.ranked_lessons)) {
        return { fallbackReason: 'insufficient_data' };
      }
      const candidateById = new Map(lessons.map(lesson => [String(lesson.lesson_id), lesson]));
      for (const ranked of result.ranked_lessons) {
        const lesson = candidateById.get(String(ranked.lesson_id));
        const score = Number(ranked.recommendation_score);
        if (!lesson || !Number.isFinite(score) || score < 0 || score > 1) continue;
        return {
          lesson,
          score,
          type: ranked.recommendation_type === 'revision' ? 'revision' : 'lesson',
          modelVersion: result.model_version,
        };
      }
      return { fallbackReason: 'insufficient_data' };
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    console.warn(`ML recommender unavailable; using rule fallback: ${error.message}`);
    return { fallbackReason: 'rule_fallback' };
  }
}

async function loadRecommendation(recommendationId) {
  const result = await query(
    `SELECT r.id, r.lesson_id, r.suggested_content, r.reason,
            COALESCE(l.title, r.suggested_content->>'title', 'Extra learning practice') AS title,
            l.description, l.estimated_duration_minutes,
            l.order_index, c.title AS course_title,
            COALESCE(l.thumbnail_url, c.thumbnail_url) AS thumbnail_url,
            s.name AS subject_name, s.code AS subject_code,
            gl.name AS grade_level_name, gl.lesson_builder_type,
            COALESCE(slp.progress_percentage, p.completion_percentage, 0)::int AS progress_percentage
     FROM ai_recommendations r
     LEFT JOIN lessons l ON l.id = r.lesson_id
     LEFT JOIN courses c ON c.id = COALESCE(l.course_id, r.course_id)
     JOIN grade_levels gl ON gl.id = c.grade_level_id
     LEFT JOIN subjects s ON s.id = c.subject_id
     LEFT JOIN progress p ON p.student_id = r.student_id AND p.lesson_id = l.id
     LEFT JOIN student_lesson_progress slp ON slp.student_id = r.student_id AND slp.lesson_id = l.id
     WHERE r.id = $1`,
    [recommendationId]
  );
  return result.rows[0] || null;
}

function recommendationReason(basis, subjectName, previousCourseTitle, topicName = null) {
  if (basis === 'next_course') {
    return previousCourseTitle
      ? `You finished ${previousCourseTitle}! Now let's explore this next course together.`
      : "You've finished a course! Here's your next learning adventure.";
  }
  if (basis === 'weak_area') return topicName
    ? `Let's practice ${topicName} in ${subjectName} again. This lesson will help you build confidence.`
    : `Let's keep building your ${subjectName} skills. This lesson gives you another chance to practice.`;
  if (basis === 'challenge') return topicName
    ? `You're doing well with ${topicName}. Try this next ${subjectName} lesson and see what you can learn!`
    : `You're doing well in ${subjectName}. Try this next lesson and see what you can learn!`;
  if (basis === 'progress') return "You're making progress. Continue with this lesson to keep moving forward.";
  return "Here's a good first step for your learning journey.";
}

async function getOrCreateRecommendation(student) {
  const latestAt = await latestLearningAt(student.id);
  const journey = await courseJourney(student.id, student.grade_level_id);
  const completedCourses = journey.filter(course => course.total_lessons > 0 && course.completed_lessons >= course.total_lessons);
  const inProgressCourses = journey
    .filter(course => course.completed_lessons < course.total_lessons &&
      (course.in_progress_lessons > 0 || course.completed_lessons > 0))
    .sort((a, b) => new Date(b.last_activity_at || 0) - new Date(a.last_activity_at || 0));
  const untouchedCourses = journey.filter(course =>
    course.completed_lessons === 0 && course.in_progress_lessons === 0
  );
  const primaryPathCourse = inProgressCourses[0] || untouchedCourses[0] || null;
  const currentResult = await query(
    `SELECT r.id, r.lesson_id, r.topic_id, r.recommendation_basis, r.generated_at, r.started_at, r.status, r.evidence,
            r.recommendation_source, r.model_version, COALESCE(l.course_id, r.course_id) AS course_id
     FROM ai_recommendations r
     LEFT JOIN lessons l ON l.id = r.lesson_id
     WHERE r.student_id = $1
       AND r.status IN ('pending_review', 'approved', 'started')
       AND (r.lesson_id IS NOT NULL OR r.course_id IS NOT NULL)
     ORDER BY r.generated_at DESC LIMIT 1`,
    [student.id]
  );

  if (currentResult.rows.length) {
    const current = currentResult.rows[0];
    const completed = current.lesson_id ? await query(
      `SELECT EXISTS (
         SELECT 1 FROM progress WHERE student_id = $1 AND lesson_id = $2 AND status = 'completed'
         UNION ALL
         SELECT 1 FROM student_lesson_progress WHERE student_id = $1 AND lesson_id = $2 AND status = 'completed'
       ) AS completed`,
      [student.id, current.lesson_id]
    ) : { rows: [{ completed: false }] };
    const hasNewLearning = latestAt && new Date(latestAt) > new Date(current.generated_at);
    const externalHasNewLearning = latestAt && new Date(latestAt) > new Date(current.started_at || current.generated_at);
    const access = current.lesson_id ? await getLessonAccess(student.id, current.lesson_id)
      : { exists: true, isLocked: false };
    const stillOnCoursePath = !primaryPathCourse || String(current.course_id) === String(primaryPathCourse.course_id);
    let externalUpdatedSkill = null;
    if (current.status === 'started' && !current.lesson_id && externalHasNewLearning && current.topic_id) {
      const updatedSkills = await topicPerformance(student.id, student.grade_level_id);
      externalUpdatedSkill = updatedSkills.find(skill => String(skill.topic_id) === String(current.topic_id) &&
        new Date(skill.latest_at) > new Date(current.started_at || current.generated_at));
    }
    if (current.status === 'started' && !completed.rows[0]?.completed && stillOnCoursePath && access.exists && !access.isLocked &&
        (current.lesson_id || !externalUpdatedSkill)) {
      return loadRecommendation(current.id);
    }
    if (!completed.rows[0]?.completed && !hasNewLearning && stillOnCoursePath && access.exists && !access.isLocked) {
      if (current.status === 'pending_review') return null;
      if (current.status === 'approved' || current.status === 'started') return loadRecommendation(current.id);
      const modelVersion = await availableModelVersion();
      const modelNeedsRefresh = modelVersion && modelVersion !== current.model_version;
      if (!modelNeedsRefresh) return null;
    }
    const nextStatus = completed.rows[0]?.completed || externalUpdatedSkill
      ? 'completed' : access.exists ? 'replaced' : 'unavailable';
    await query(`UPDATE ai_recommendations SET status = $1 WHERE id = $2`, [nextStatus, current.id]);
    if (nextStatus === 'completed') {
      let outcome = { outcome: 'completed_without_new_scored_evidence' };
      if (current.topic_id) {
        const updatedSkill = externalUpdatedSkill || (await topicPerformance(student.id, student.grade_level_id))
          .find(skill => String(skill.topic_id) === String(current.topic_id));
        const previousScore = Number(current.evidence?.weighted_average ?? current.evidence?.student_weighted_average);
        const updatedScore = Number(updatedSkill?.average_score);
        if (updatedSkill && Number.isFinite(updatedScore) && Number.isFinite(previousScore)) {
          outcome = {
            outcome: updatedScore > previousScore ? 'improved'
              : updatedScore < previousScore ? 'declined' : 'unchanged',
            topic_id: Number(current.topic_id), previous_weighted_score: previousScore,
            updated_weighted_score: updatedScore, attempts_after: Number(updatedSkill.attempt_count),
          };
        }
      }
      await query(
        `INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
         VALUES ($1, 'completed', $2::jsonb)`,
        [current.id, JSON.stringify(outcome)]
      );
    }
  }

  let candidateLessons = [];
  let basis = 'starter';
  let type = 'lesson';
  let recommendationSource = 'rule_fallback';
  let modelVersion = null;
  let recommendationScore = null;
  let previousCourseTitle = null;
  let targetTopicName = null;

  // Continue a course the student has already started. Once it is complete,
  // move to the earliest available course the student has not started yet.
  const activeCourse = inProgressCourses[0];
  if (activeCourse) {
    candidateLessons = await listLessonCandidates(student.id, student.grade_level_id, null, false, activeCourse.course_id);
    if (candidateLessons.length) basis = 'progress';
  }

  if (!candidateLessons.length && untouchedCourses.length) {
    const nextCourse = untouchedCourses[0];
    candidateLessons = await listLessonCandidates(student.id, student.grade_level_id, null, false, nextCourse.course_id);
    if (candidateLessons.length) {
      basis = completedCourses.length ? 'next_course' : 'starter';
      previousCourseTitle = [...completedCourses]
        .sort((a, b) => new Date(b.last_activity_at || 0) - new Date(a.last_activity_at || 0))[0]?.course_title || null;
    }
  }

  // If a course has no accessible lesson, skip it and find the next accessible
  // course in curriculum order. This still respects grade access and locks.
  if (!candidateLessons.length) {
    for (const course of [...inProgressCourses, ...untouchedCourses.slice(1)]) {
      candidateLessons = await listLessonCandidates(student.id, student.grade_level_id, null, false, course.course_id);
      if (candidateLessons.length) {
        basis = completedCourses.length ? 'next_course' : latestAt ? 'progress' : 'starter';
        previousCourseTitle = [...completedCourses]
          .sort((a, b) => new Date(b.last_activity_at || 0) - new Date(a.last_activity_at || 0))[0]?.course_title || null;
        break;
      }
    }
  }

  const [performance, skills] = await Promise.all([
    subjectPerformance(student.id, student.grade_level_id),
    topicPerformance(student.id, student.grade_level_id),
  ]);
  const weakestSkill = skills.find(skill =>
    isWeakTopicEvidence(skill.attempt_count, skill.average_score)
  );
  const challengeSkill = skills.find(skill =>
    skill.attempt_count >= MIN_REPEATED_ATTEMPTS && skill.average_score >= CHALLENGE_SCORE
  );
  const weakest = performance.find(subject =>
    subject.result_count >= MIN_REPEATED_ATTEMPTS && subject.average_score < WEAK_SCORE
  );

  // Keep the course path as the eligibility rule, while allowing existing
  // assessment history to prioritize practice within that eligible path.
  let supplementaryContent = null;
  if (weakestSkill) {
    const topicLessons = await listLessonCandidates(
      student.id, student.grade_level_id, weakestSkill.subject_id, true, null, weakestSkill.topic_id
    );
    const skillLesson = topicLessons.find(lesson =>
      String(lesson.subject_id) === String(weakestSkill.subject_id)
    );
    if (skillLesson) {
      candidateLessons = [skillLesson];
      basis = 'weak_area';
      type = 'revision';
      targetTopicName = weakestSkill.topic_name;
    } else {
      candidateLessons = [];
      const grade = await query('SELECT name, code FROM grade_levels WHERE id = $1', [student.grade_level_id]);
      const videos = await findPythonVideoCandidates(
        grade.rows[0]?.code || 'assigned grade',
        weakestSkill.subject_name || 'the assigned subject',
        weakestSkill.topic_name
      );
      supplementaryContent = await suggestSupplementaryContent({
        grade: grade.rows[0]?.name || grade.rows[0]?.code || 'the assigned grade',
        subject: weakestSkill.subject_name || 'the assigned subject',
        topic: weakestSkill.topic_name,
      });
      if (videos.length) supplementaryContent = { ...(supplementaryContent || {}), verified_videos: videos };
      basis = 'weak_area';
      type = 'revision';
      targetTopicName = weakestSkill.topic_name;
    }
  }

  if (!weakestSkill && candidateLessons.length && weakest) {
    const weakPathLesson = candidateLessons.find(lesson =>
      String(lesson.subject_id) === String(weakest.subject_id)
    );
    if (weakPathLesson) {
      candidateLessons = [weakPathLesson, ...candidateLessons.filter(lesson => lesson !== weakPathLesson)];
      basis = 'weak_area';
      type = 'revision';
    }
  }

  // If no next lesson is currently available, prior results can still point
  // to a real revision lesson from an accessible course.
  if (!candidateLessons.length) {
    if (!weakestSkill && weakest) {
      candidateLessons = await listLessonCandidates(student.id, student.grade_level_id, weakest.subject_id, true);
      if (candidateLessons.length) {
        basis = 'weak_area';
        type = 'revision';
      }
    }
  }

  const recommendationCourse = candidateLessons[0]
    || journey.find(course => String(course.subject_id) === String(weakestSkill?.subject_id));
  if (!candidateLessons.length && !weakestSkill) return null;

  // High, repeated skill scores can surface the next accessible lesson as a challenge.
  if (challengeSkill && ['progress', 'starter', 'next_course'].includes(basis)) {
    const challengeCourseId = activeCourse?.course_id || candidateLessons[0]?.course_id;
    const challengeLessons = await listLessonCandidates(
      student.id, student.grade_level_id, challengeSkill.subject_id, false, challengeCourseId
    );
    if (challengeLessons.length) {
      candidateLessons = challengeLessons;
      basis = 'challenge';
      targetTopicName = challengeSkill.topic_name;
    }
  }

  // Keep the evidence-derived eligible lesson set (including a tagged weak
  // topic) and let Python rank those candidates whenever its model is online.
  // The rule result remains the fallback if Python is unavailable.
  const mlRecommendation = candidateLessons.length
    ? await rankWithMlService(student, performance, candidateLessons)
    : null;
  const lesson = mlRecommendation?.lesson || candidateLessons[0] || null;
  if (mlRecommendation?.lesson) {
    recommendationSource = 'sklearn_model';
    modelVersion = mlRecommendation.modelVersion;
    recommendationScore = mlRecommendation.score;
    if (mlRecommendation.type === 'revision') {
      basis = 'weak_area';
      type = 'revision';
    }
  } else if (mlRecommendation?.fallbackReason === 'insufficient_data') {
    recommendationSource = 'insufficient_data';
  }

  const reason = recommendationSource === 'sklearn_model'
    ? (type === 'revision'
      ? `Your learning results suggest more practice with ${lesson.subject_name || 'this subject'} could help.`
      : recommendationReason(basis, lesson.subject_name || 'your', previousCourseTitle, targetTopicName))
    : recommendationReason(basis, lesson?.subject_name || weakestSkill?.subject_name || 'your', previousCourseTitle, targetTopicName);
  const saved = await query(
    `INSERT INTO ai_recommendations
       (student_id, recommendation_type, recommended_item_id, lesson_id, reason,
        confidence_score, recommendation_basis, recommendation_source,
        model_version, recommendation_score, status, is_viewed, generated_at,
        topic_id, evidence, suggested_content, course_id)
     VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9, 'pending_review', FALSE, now(), $10, $11::jsonb, $12::jsonb, $13)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [
      student.id, type, lesson?.lesson_id || null, reason,
      recommendationSource === 'sklearn_model' ? recommendationScore : basis === 'starter' ? 0.5 : 0.75,
      basis, recommendationSource, modelVersion, recommendationScore,
      basis === 'weak_area' ? (weakestSkill?.topic_id || null)
        : basis === 'challenge' ? (challengeSkill?.topic_id || null) : null,
      JSON.stringify(basis === 'weak_area' && weakestSkill ? {
        evidence_type: 'graded_assessment_attempts', topic_id: Number(weakestSkill.topic_id),
        topic: weakestSkill.topic_name, attempts: Number(weakestSkill.attempt_count),
        weighted_average: Number(weakestSkill.average_score), threshold: WEAK_SCORE,
      } : basis === 'challenge' && challengeSkill ? {
        evidence_type: 'graded_assessment_attempts', topic_id: Number(challengeSkill.topic_id),
        topic: challengeSkill.topic_name, attempts: Number(challengeSkill.attempt_count),
        weighted_average: Number(challengeSkill.average_score), threshold: CHALLENGE_SCORE,
      } : { evidence_type: 'course_progress', latest_learning_at: latestAt }),
      JSON.stringify(supplementaryContent || {}),
      lesson?.course_id || recommendationCourse?.course_id || null,
    ]
  );
  if (!saved.rows[0]?.id) return null;
  await query(
    `INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
     VALUES ($1, 'generated', $2::jsonb)`,
    [saved.rows[0].id, JSON.stringify({ scope: 'individual', basis, source: recommendationSource })]
  );
  return null;
}

async function startRecommendation(student, recommendationId) {
  const result = await query(
    `SELECT id, lesson_id, suggested_content FROM ai_recommendations
     WHERE id = $1 AND student_id = $2 AND status IN ('approved', 'started')`,
    [recommendationId, student.id]
  );
  if (!result.rows.length) return { unavailable: true };

  const recommendation = result.rows[0];
  if (!recommendation.lesson_id) {
    const video = recommendation.suggested_content?.verified_videos?.find(item =>
      item.verified_public === true && item.verified_embeddable === true &&
      /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/.test(item.url || '')
    );
    if (!video) return { unavailable: true };
    await query(`UPDATE ai_recommendations SET status = 'started', is_viewed = TRUE, started_at = COALESCE(started_at, now()) WHERE id = $1`, [recommendation.id]);
    await query(
      `INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
       VALUES ($1, 'assigned', '{"delivery":"verified_youtube"}'::jsonb)`,
      [recommendation.id]
    );
    return { external_url: video.url };
  }
  const access = await getLessonAccess(student.id, recommendation.lesson_id);
  if (!access.exists || access.isLocked) {
    await query(`UPDATE ai_recommendations SET status = 'unavailable' WHERE id = $1`, [recommendation.id]);
    return { unavailable: true, locked: access.exists && access.isLocked };
  }

  await query(
    `UPDATE ai_recommendations SET status = 'started', is_viewed = TRUE, started_at = COALESCE(started_at, now()) WHERE id = $1 AND student_id = $2`,
    [recommendation.id, student.id]
  );
  await query(
    `INSERT INTO ai_recommendation_audit (recommendation_id, action, details)
     VALUES ($1, 'assigned', '{}'::jsonb)`,
    [recommendation.id]
  );
  return { lesson_id: recommendation.lesson_id };
}

module.exports = {
  getOrCreateRecommendation,
  startRecommendation,
  findPythonVideoCandidates,
  isWeakTopicEvidence,
  listLessonCandidates,
  topicPerformance,
};
