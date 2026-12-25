const { query, pool } = require('../config/db');
const { resolveStudentId, getLessonAccess, getResourceAccess, ensureLessonResources } = require('../utils/learningAccess');
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const { MATERIAL_DIR } = require('../middleware/upload');

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the student_id for the authenticated user
 * Handles both direct student login and parent accessing child's learning
 */
// Delegates to the shared access helper so every controller resolves the
// active child (student self, or a parent's selected child) identically.
async function getStudentId(req) {
  return resolveStudentId(req);
}

function isLearningCardMaterial(value, title = '') {
  let metadata = value;
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      metadata = null;
    }
  }
  return Boolean(metadata && typeof metadata === 'object' &&
    (metadata.type === 'learning_card' || Boolean(metadata.card_type) || Array.isArray(metadata.cards))) ||
    /^introduction\s+card(?:\b|$)/i.test(String(title).trim());
}

/**
 * Calculate lesson progress based on completed required resources
 */
function calculateLessonProgress(completedRequired, totalRequired) {
  if (totalRequired === 0) return 100;
  return Math.min(100, Math.max(0, Math.round((completedRequired / totalRequired) * 100)));
}

function requiredTextReadingSeconds(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(300, Math.max(10, Math.ceil(words / 2)));
}

function requiredPdfPageSeconds(wordCount) {
  const words = Math.max(0, Math.min(5000, Number(wordCount) || 0));
  if (words === 0) return 15;
  if (words <= 30) return 5;
  if (words <= 100) return 10;
  return 15;
}

function isPublicIp(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const octets = address.split('.').map(Number);
    const [a, b] = octets;
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && octets[2] === 0) || (b === 0 && octets[2] === 2))) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0 && octets[2] === 113));
  }
  if (version === 6) return /^[23]/i.test(address) && !address.toLowerCase().startsWith('::ffff:');
  return false;
}

async function fetchPublicPdf(urlString) {
  let currentUrl = new URL(urlString);
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    if (currentUrl.protocol !== 'https:' || currentUrl.username || currentUrl.password ||
        currentUrl.hostname === 'localhost' || currentUrl.hostname.endsWith('.localhost') ||
        currentUrl.hostname.endsWith('.local') || net.isIP(currentUrl.hostname)) {
      throw new Error('PDF URL is not an allowed public HTTPS address.');
    }
    const addresses = await dns.lookup(currentUrl.hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) {
      throw new Error('PDF host resolves to a restricted network address.');
    }
    const response = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(45000),
      headers: { Accept: 'application/pdf, application/octet-stream;q=0.9' },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirectCount === 3) throw new Error('PDF server redirected too many times.');
      await response.body?.cancel();
      currentUrl = new URL(location, currentUrl);
      continue;
    }
    if (!response.ok) throw new Error(`PDF server responded with ${response.status}.`);
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > 40 * 1024 * 1024) throw new Error('PDF exceeds the 40 MB preview limit.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 40 * 1024 * 1024) throw new Error('PDF exceeds the 40 MB preview limit.');
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('The linked file is not a readable PDF.');
    return bytes;
  }
  throw new Error('Unable to load PDF.');
}

/**
 * Update lesson progress aggregate
 */
async function updateLessonProgress(client, studentId, lessonId) {
  // Get all required resources for this lesson
  const resourcesResult = await client.query(
    `SELECT lr.id,
            CASE WHEN srp.status = 'completed'
              OR (lr.resource_type = 'material' AND EXISTS (
                SELECT 1 FROM student_material_progress mp
                WHERE mp.student_id = $1 AND mp.material_id = lr.resource_id AND mp.completed = TRUE
              ))
              OR (lr.resource_type = 'video' AND EXISTS (
                SELECT 1 FROM student_video_progress vp
                WHERE vp.student_id = $1 AND vp.video_id = lr.resource_id AND vp.completed = TRUE
              ))
              OR (lr.resource_type = 'activity' AND (
                EXISTS (SELECT 1 FROM student_activity_progress ap
                        WHERE ap.student_id = $1 AND ap.activity_id = lr.resource_id AND ap.status = 'completed')
                OR EXISTS (SELECT 1 FROM activity_submissions ass
                           JOIN activities submitted_activity ON submitted_activity.id = ass.activity_id
                           WHERE ass.student_id = $1 AND ass.activity_id = lr.resource_id
                             AND (
                               ass.status IN ('graded', 'reviewed')
                               OR (ass.status = 'pending' AND submitted_activity.activity_type IN ('letter_tracing', 'number_tracing'))
                             ))
                OR EXISTS (
                  SELECT 1 FROM activities required_tracing
                  WHERE required_tracing.id = lr.resource_id
                    AND required_tracing.activity_type IN ('letter_tracing', 'number_tracing')
                    AND EXISTS (
                      SELECT 1 FROM activity_submissions trace_submission
                      JOIN activities submitted_tracing ON submitted_tracing.id = trace_submission.activity_id
                      WHERE trace_submission.student_id = $1
                        AND submitted_tracing.lesson_id = lr.lesson_id
                        AND submitted_tracing.activity_type IN ('letter_tracing', 'number_tracing')
                    )
                )
              ))
              THEN 'completed' ELSE srp.status END AS status
     FROM lesson_resources lr
     LEFT JOIN student_resource_progress srp ON srp.lesson_resource_id = lr.id AND srp.student_id = $1
     WHERE lr.lesson_id = $2 AND lr.is_required = TRUE
       AND (
         (lr.resource_type = 'material' AND EXISTS (SELECT 1 FROM learning_materials x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
         (lr.resource_type = 'video' AND EXISTS (SELECT 1 FROM videos x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
         (lr.resource_type = 'activity' AND EXISTS (SELECT 1 FROM activities x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
         (lr.resource_type = 'quiz' AND EXISTS (SELECT 1 FROM quizzes x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
         lr.resource_type NOT IN ('material', 'video', 'activity', 'quiz')
       )
     ORDER BY lr.display_order`,
    [studentId, lessonId]
  );
  
  const totalRequired = resourcesResult.rows.length;
  const completedRequired = resourcesResult.rows.filter(r => r.status === 'completed').length;
  const progressPercentage = calculateLessonProgress(completedRequired, totalRequired);
  const isCompleted = completedRequired === totalRequired && totalRequired > 0;
  
  // Update or insert lesson progress
  const lessonStatus = isCompleted ? 'completed' : 
                       completedRequired > 0 ? 'in_progress' : 'not_started';
  
  await client.query(
    `INSERT INTO student_lesson_progress (
      student_id, lesson_id, status, progress_percentage, 
      required_resources_completed, total_required_resources, 
      started_at, completed_at, last_accessed_at, updated_at
    ) VALUES ($1, $2, $3::text, $4, $5, $6, 
      CASE WHEN $3::text != 'not_started' THEN COALESCE((SELECT started_at FROM student_lesson_progress WHERE student_id = $1 AND lesson_id = $2), now()) ELSE NULL END,
      CASE WHEN $3::text = 'completed' THEN now() ELSE NULL END,
      now(), now()
    )
    ON CONFLICT (student_id, lesson_id) 
    DO UPDATE SET
      status = $3::text,
      progress_percentage = $4,
      required_resources_completed = $5,
      total_required_resources = $6,
      started_at = COALESCE(student_lesson_progress.started_at, CASE WHEN $3::text != 'not_started' THEN now() ELSE NULL END),
      completed_at = CASE WHEN $3::text = 'completed' THEN COALESCE(student_lesson_progress.completed_at, now()) ELSE NULL END,
      last_accessed_at = now(),
      updated_at = now()`,
    [studentId, lessonId, lessonStatus, progressPercentage, completedRequired, totalRequired]
  );

  const lessonResult = await client.query(
    'SELECT course_id FROM lessons WHERE id = $1',
    [lessonId]
  );
  const courseId = lessonResult.rows[0]?.course_id;
  if (!courseId) throw new Error(`Cannot update progress for missing lesson ${lessonId}`);

  await client.query(
    `INSERT INTO progress (
       student_id, course_id, lesson_id, status, completion_percentage, last_accessed_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, now(), now())
     ON CONFLICT (student_id, course_id, lesson_id)
     DO UPDATE SET
       status = $4,
       completion_percentage = $5,
       last_accessed_at = now(),
       updated_at = now()`,
    [studentId, courseId, lessonId, lessonStatus, progressPercentage]
  );

  const courseProgressResult = await client.query(
    `SELECT COUNT(DISTINCT l.id)::int AS total,
            COUNT(DISTINCT l.id) FILTER (WHERE slp.status = 'completed')::int AS completed
     FROM lessons l
     LEFT JOIN student_lesson_progress slp
       ON slp.lesson_id = l.id AND slp.student_id = $1
     WHERE l.course_id = $2`,
    [studentId, courseId]
  );
  const totalLessons = courseProgressResult.rows[0]?.total || 0;
  if (totalLessons > 0) {
    const completedLessons = courseProgressResult.rows[0]?.completed || 0;
    const coursePercentage = Math.min(100, Math.round((completedLessons / totalLessons) * 100));
    const courseStatus = coursePercentage >= 100
      ? 'completed'
      : coursePercentage > 0 ? 'in_progress' : 'not_started';

    await client.query(
      `INSERT INTO progress (
         student_id, course_id, lesson_id, status, completion_percentage, last_accessed_at, updated_at
       ) VALUES ($1, $2, NULL, $3, $4, now(), now())
       ON CONFLICT (student_id, course_id) WHERE lesson_id IS NULL
       DO UPDATE SET
         status = $3,
         completion_percentage = $4,
         last_accessed_at = now(),
         updated_at = now()`,
      [studentId, courseId, courseStatus, coursePercentage]
    );
  }
  
  // If lesson just completed, check for achievements
  if (isCompleted) {
    await checkLessonAchievements(client, studentId, lessonId);
  }
  
  return { isCompleted, progressPercentage, completedRequired, totalRequired };
}

/**
 * Check and award lesson completion achievements
 */
async function checkLessonAchievements(client, studentId, lessonId) {
  // Get course info
  const courseResult = await client.query(
    'SELECT course_id FROM lessons WHERE id = $1',
    [lessonId]
  );
  const courseId = courseResult.rows[0]?.course_id;
  
  // Check if this is the first lesson completed
  const firstLessonResult = await client.query(
    'SELECT COUNT(*) as count FROM student_lesson_progress WHERE student_id = $1 AND status = $2',
    [studentId, 'completed']
  );
  
  if (firstLessonResult.rows[0].count === 1) {
    await client.query(
      `INSERT INTO student_achievements (student_id, achievement_type, title, description, icon, course_id, lesson_id)
       VALUES ($1, 'first_lesson', 'First Lesson Complete!', 'You completed your very first lesson!', '🌟', $2, $3)
       ON CONFLICT (student_id, achievement_type, course_id, lesson_id) DO NOTHING`,
      [studentId, courseId, lessonId]
    );
  }
  
  // Check if all lessons in course are completed
  const courseLessonsResult = await client.query(
    `SELECT COUNT(*) as total,
            COUNT(CASE WHEN slp.status = 'completed' THEN 1 END) as completed
     FROM lessons l
     LEFT JOIN student_lesson_progress slp ON slp.lesson_id = l.id AND slp.student_id = $1
     WHERE l.course_id = $2`,
    [studentId, courseId]
  );
  
  const { total, completed } = courseLessonsResult.rows[0];
  if (parseInt(total) === parseInt(completed) && parseInt(total) > 0) {
    await client.query(
      `INSERT INTO student_achievements (student_id, achievement_type, title, description, icon, course_id)
       VALUES ($1, 'course_complete', 'Course Master!', 'You completed the entire course!', '🏆', $2)
       ON CONFLICT (student_id, achievement_type, course_id, lesson_id) DO NOTHING`,
      [studentId, courseId]
    );
  }
}

/**
 * Update learning streak
 */
async function updateLearningStreak(client, studentId) {
  const today = new Date().toISOString().split('T')[0];
  
  const streakResult = await client.query(
    'SELECT * FROM learning_streaks WHERE student_id = $1',
    [studentId]
  );
  
  if (streakResult.rows.length === 0) {
    // Create new streak
    await client.query(
      'INSERT INTO learning_streaks (student_id, current_streak, longest_streak, last_activity_date) VALUES ($1, 1, 1, $2)',
      [studentId, today]
    );
  } else {
    const streak = streakResult.rows[0];
    const lastDate = streak.last_activity_date;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    
    let newStreak = streak.current_streak;
    
    if (lastDate === today) {
      // Already counted today
      return;
    } else if (lastDate === yesterdayStr) {
      // Consecutive day
      newStreak += 1;
    } else {
      // Streak broken
      newStreak = 1;
    }
    
    const longestStreak = Math.max(newStreak, streak.longest_streak);
    
    await client.query(
      'UPDATE learning_streaks SET current_streak = $1, longest_streak = $2, last_activity_date = $3, updated_at = now() WHERE student_id = $4',
      [newStreak, longestStreak, today, studentId]
    );
    
    // Award streak achievements
    if (newStreak === 5) {
      await client.query(
        `INSERT INTO student_achievements (student_id, achievement_type, title, description, icon)
         VALUES ($1, 'streak_5', '5-Day Streak!', 'You learned for 5 days in a row!', '🔥')
         ON CONFLICT DO NOTHING`,
        [studentId]
      );
    }
  }
}

// ============================================================================
// GET /api/child/courses/:courseId
// Get course overview with progress and continue learning info
// ============================================================================
async function getCourseOverview(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { courseId } = req.params;
    
    // Get course info
    const courseResult = await query(
      `SELECT c.*, i.user_id as instructor_user_id, u.full_name as instructor_name,
              gl.name as grade_level_name, gl.code as grade_level_code, gl.lesson_builder_type
       FROM courses c
       LEFT JOIN instructors i ON c.instructor_id = i.id
       LEFT JOIN users u ON i.user_id = u.id
       LEFT JOIN grade_levels gl ON c.grade_level_id = gl.id
       WHERE c.id = $1 AND c.status = 'published'
         AND c.grade_level_id = (SELECT grade_level_id FROM students WHERE id = $2)`,
      [courseId, studentId]
    );
    
    if (courseResult.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }
    
    const course = courseResult.rows[0];
    
    // Get all lessons with progress
    const lessonsResult = await query(
      `SELECT l.*, 
              slp.status as progress_status,
              slp.progress_percentage,
              slp.completed_at,
              slp.required_resources_completed,
              slp.total_required_resources
       FROM lessons l
       LEFT JOIN student_lesson_progress slp ON slp.lesson_id = l.id AND slp.student_id = $1
       WHERE l.course_id = $2 AND l.status = 'active'
       ORDER BY l.order_index`,
      [studentId, courseId]
    );
    
    const lessons = lessonsResult.rows.map(({ teacher_notes, ...lesson }) => ({
      ...lesson,
      status: lesson.progress_status || 'not_started',
      progress_percentage: lesson.progress_percentage || 0,
      is_locked: determineIfLessonIsLocked(lesson, lessonsResult.rows, course.sequential_learning)
    }));
    
    // Calculate overall course progress
    const totalLessons = lessons.length;
    const completedLessons = lessons.filter(l => l.status === 'completed').length;
    const courseProgress = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
    
    // Get learning streak
    const streakResult = await query(
      'SELECT current_streak FROM learning_streaks WHERE student_id = $1',
      [studentId]
    );
    const currentStreak = streakResult.rows[0]?.current_streak || 0;
    
    // Find the next lesson to continue
    const nextLesson = findNextLesson(lessons);
    
    res.json({
      course: {
        id: course.id,
        title: course.title,
        description: course.description,
        thumbnail_url: course.thumbnail_url,
        instructor_name: course.instructor_name,
        grade_level_name: course.grade_level_name,
        grade_level_code: course.grade_level_code,
        lesson_builder_type: course.lesson_builder_type || (course.grade_level_id <= 4 ? 'visual' : 'structured'),
        sequential_learning: course.sequential_learning,
        certificate_enabled: course.certificate_enabled
      },
      progress: {
        percentage: courseProgress,
        completed_lessons: completedLessons,
        total_lessons: totalLessons,
        current_streak: currentStreak
      },
      lessons,
      next_lesson: nextLesson
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Determine if a lesson should be locked based on sequential learning
 */
function determineIfLessonIsLocked(lesson, allLessons, sequentialLearning) {
  if (!sequentialLearning) return false;

  // Rank lessons by their real order, then lock a lesson unless the one right
  // before it has been completed. This is the ONLY lock applied in the course.
  const sorted = [...allLessons].sort(
    (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || a.id - b.id
  );
  const position = sorted.findIndex((l) => l.id === lesson.id);
  if (position <= 0) return false; // first lesson (or unknown) stays open

  return sorted[position - 1].progress_status !== 'completed';
}

/**
 * Find the next lesson the student should work on
 */
function findNextLesson(lessons) {
  // Find first incomplete lesson
  const inProgress = lessons.find(l => l.status === 'in_progress' && !l.is_locked);
  if (inProgress) return inProgress;
  
  const notStarted = lessons.find(l => l.status === 'not_started' && !l.is_locked);
  if (notStarted) return notStarted;
  
  return null; // All lessons completed
}

// ============================================================================
// GET /api/child/lessons/:lessonId
// Get lesson learning journey with all resources in order
// ============================================================================
async function getLessonJourney(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { lessonId } = req.params;

    // Get lesson info with grade metadata and lesson_builder_type
    const lessonResult = await query(
      `SELECT l.*, c.title as course_title, c.id as course_id, c.sequential_learning,
              c.grade_level_id, gl.name as grade_level_name, gl.code as grade_level_code,
              gl.lesson_builder_type
       FROM lessons l
       JOIN courses c ON l.course_id = c.id
       LEFT JOIN grade_levels gl ON gl.id = c.grade_level_id
       WHERE l.id = $1`,
      [lessonId]
    );
    
    if (lessonResult.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }
    
    const lesson = lessonResult.rows[0];

    // Sequential learning: block a lesson until the previous one is completed,
    // even if the child reaches it directly by URL or API call.
    const lessonAccess = await getLessonAccess(studentId, lessonId);
    if (lessonAccess.isLocked) {
      return res.status(403).json({
        error: 'This lesson is locked. Finish the previous lesson first.',
        code: 'LESSON_LOCKED',
      });
    }

    // Only create missing journey rows after confirming this child may open it.
    await ensureLessonResources(lessonId);
    // Refresh the aggregate from the active journey items before returning it.
    await updateLessonProgress(pool, studentId, lessonId);
    
    // Get lesson progress
    const progressResult = await query(
      'SELECT * FROM student_lesson_progress WHERE student_id = $1 AND lesson_id = $2',
      [studentId, lessonId]
    );
    const lessonProgress = progressResult.rows[0] || {
      status: 'not_started',
      progress_percentage: 0,
      required_resources_completed: 0,
      total_required_resources: 0
    };
    
    // Get all resources for this lesson with full joined concrete content
    const resourcesResult = await query(
      `SELECT lr.*,
              CASE WHEN srp.status = 'completed'
                OR (lr.resource_type = 'material' AND EXISTS (
                  SELECT 1 FROM student_material_progress mp
                  WHERE mp.student_id = $1 AND mp.material_id = lr.resource_id AND mp.completed = TRUE
                ))
                OR (lr.resource_type = 'video' AND EXISTS (
                  SELECT 1 FROM student_video_progress vp
                  WHERE vp.student_id = $1 AND vp.video_id = lr.resource_id AND vp.completed = TRUE
                ))
                OR (lr.resource_type = 'activity' AND (
                  EXISTS (SELECT 1 FROM student_activity_progress ap
                          WHERE ap.student_id = $1 AND ap.activity_id = lr.resource_id AND ap.status = 'completed')
                  OR EXISTS (SELECT 1 FROM activity_submissions ass
                             WHERE ass.student_id = $1 AND ass.activity_id = lr.resource_id
                               AND ass.status IN ('graded', 'reviewed'))
                ))
                THEN 'completed' ELSE srp.status END as progress_status,
              srp.progress_percentage,
              srp.completed_at,
              srp.time_spent_seconds,
              -- Material fields
              lm.type as material_type,
              lm.file_url as material_file_url,
              lm.thumbnail_url as material_thumbnail_url,
              lm.content as material_text_content,
              lm.metadata as material_metadata,
              -- Video fields
              v.video_url,
              v.source_type as video_source_type,
              v.duration_seconds as video_duration_seconds,
              -- Activity fields
              a.activity_type,
              a.instructions as activity_instructions,
              a.activity_config,
              a.resource_url as activity_resource_url,
              a.max_score as activity_max_score,
              a.auto_gradable as activity_auto_gradable,
              asub.id as submission_id,
              asub.status as submission_status,
              asub.score as submission_score,
              asub.submission_text,
              asub.submission_url,
              -- Quiz fields
              q.passing_score as quiz_passing_score,
              q.max_score as quiz_max_score,
              q.time_limit_seconds as quiz_time_limit_seconds,
              q.attempt_limit as quiz_attempt_limit,
              q.show_result_immediately as quiz_show_result_immediately,
              qa.score as quiz_score,
              qa.percentage as quiz_percentage,
              qa.is_passed as quiz_is_passed
       FROM lesson_resources lr
       LEFT JOIN student_resource_progress srp ON srp.lesson_resource_id = lr.id AND srp.student_id = $1
       LEFT JOIN learning_materials lm ON lr.resource_type = 'material' AND lm.id = lr.resource_id
       LEFT JOIN videos v ON lr.resource_type = 'video' AND v.id = lr.resource_id
       LEFT JOIN activities a ON lr.resource_type = 'activity' AND a.id = lr.resource_id
       LEFT JOIN LATERAL (
         SELECT * FROM activity_submissions
         WHERE activity_id = a.id AND student_id = $1
         ORDER BY attempt_number DESC, submitted_at DESC, id DESC LIMIT 1
       ) asub ON lr.resource_type = 'activity'
       LEFT JOIN quizzes q ON lr.resource_type = 'quiz' AND q.id = lr.resource_id
       LEFT JOIN LATERAL (
         SELECT qa_inner.score, qa_inner.percentage, qa_inner.passed as is_passed
         FROM quiz_attempts qa_inner
         WHERE qa_inner.quiz_id = q.id AND qa_inner.student_id = $1
         ORDER BY qa_inner.created_at DESC
         LIMIT 1
       ) qa ON lr.resource_type = 'quiz'
       WHERE lr.lesson_id = $2
         AND (
           (lr.resource_type = 'material' AND EXISTS (SELECT 1 FROM learning_materials x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
           (lr.resource_type = 'video' AND EXISTS (SELECT 1 FROM videos x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
           (lr.resource_type = 'activity' AND EXISTS (SELECT 1 FROM activities x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
           (lr.resource_type = 'quiz' AND EXISTS (SELECT 1 FROM quizzes x WHERE x.id = lr.resource_id AND x.status = 'active')) OR
           lr.resource_type NOT IN ('material', 'video', 'activity', 'quiz')
         )
       ORDER BY
         CASE
           WHEN lr.resource_type = 'video' THEN 10
           WHEN lr.resource_type = 'material' AND LOWER(COALESCE(lm.type::text, '')) = 'audio' THEN 20
           WHEN lr.resource_type = 'material' AND (LOWER(COALESCE(lm.type::text, '')) = 'pdf' OR lm.file_url ILIKE '%.pdf%') THEN 30
           WHEN lr.resource_type = 'activity' AND LOWER(COALESCE(a.activity_type::text, '')) = 'practice' THEN 40
           WHEN lr.resource_type = 'activity' THEN 50
           WHEN lr.resource_type = 'quiz' THEN 60
           WHEN lr.resource_type = 'material' THEN 35
           ELSE 70
         END,
         lr.display_order, lr.id`,
      [studentId, lessonId]
    );

    // Fetch questions for any quizzes in this lesson
    const quizIds = resourcesResult.rows
      .filter(r => r.resource_type === 'quiz')
      .map(r => r.resource_id);

    const questionsByQuiz = new Map();
    if (quizIds.length > 0) {
      const qRes = await query(
        `SELECT qq.id, qq.quiz_id, qq.question_text, qq.question_type, qq.options,
                qq.points, qq.order_index, qq.explanation, qq.question_config,
                qq.instruction_text, qq.image_url, qq.audio_url, qq.hint
         FROM quiz_questions qq
         WHERE qq.quiz_id = ANY($1::bigint[]) AND qq.is_active = TRUE
         ORDER BY qq.order_index ASC, qq.id ASC`,
        [quizIds]
      );
      for (const row of qRes.rows) {
        const list = questionsByQuiz.get(String(row.quiz_id)) || [];
        list.push(row);
        questionsByQuiz.set(String(row.quiz_id), list);
      }
    }
    
    const lessonHasTracingSubmission = resourcesResult.rows.some((resource) =>
      resource.resource_type === 'activity' &&
      ['letter_tracing', 'number_tracing'].includes(resource.activity_type) &&
      ['pending', 'reviewed', 'graded'].includes(resource.submission_status)
    );

    const hasIncompleteRequiredLessonWork = resourcesResult.rows.some((resource) =>
      resource.is_required &&
      resource.resource_type !== 'quiz' &&
      resource.progress_status !== 'completed' &&
      resource.submission_status !== 'graded' &&
      !(resource.resource_type === 'activity' &&
        ['letter_tracing', 'number_tracing'].includes(resource.activity_type) &&
        lessonHasTracingSubmission)
    );

    const resources = resourcesResult.rows.map((resource) => {
      const tracingSubmitted = resource.resource_type === 'activity' &&
        ['letter_tracing', 'number_tracing'].includes(resource.activity_type) &&
        lessonHasTracingSubmission;
      const status = tracingSubmitted
        ? 'completed'
        : resource.progress_status || (resource.submission_status === 'graded' ? 'completed' : 'not_started');
      const isLocked = resource.resource_type === 'quiz' && hasIncompleteRequiredLessonWork;
      
      return {
        id: resource.id,
        resource_type: resource.resource_type,
        resource_id: resource.resource_id,
        title: resource.title,
        description: resource.description,
        display_order: resource.display_order,
        is_required: resource.is_required,
        status,
        progress_percentage: resource.progress_percentage || (status === 'completed' ? 100 : 0),
        completed_at: resource.completed_at,
        time_spent_seconds: resource.time_spent_seconds || 0,
        is_locked: isLocked,
        material_type: resource.material_type,
        file_url: resource.material_file_url,
        thumbnail_url: resource.material_thumbnail_url,
        text_content: resource.material_text_content,
        metadata: resource.material_metadata,
        video_url: resource.video_url,
        source_type: resource.video_source_type,
        duration_seconds: resource.video_duration_seconds,
        activity_type: resource.activity_type,
        instructions: resource.activity_instructions,
        activity_config: resource.activity_config,
        resource_url: resource.activity_resource_url,
        max_score: resource.activity_max_score,
        auto_gradable: resource.activity_auto_gradable,
        submission: resource.submission_id ? {
          id: resource.submission_id,
          status: resource.submission_status,
          score: resource.submission_score,
          submission_text: resource.submission_text,
          submission_url: resource.submission_url,
        } : null,
        content: {
          material_type: resource.material_type,
          file_url: resource.material_file_url,
          thumbnail_url: resource.material_thumbnail_url,
          text_content: resource.material_text_content,
          metadata: resource.material_metadata,
          video_url: resource.video_url,
          source_type: resource.video_source_type,
          duration_seconds: resource.video_duration_seconds,
          activity_type: resource.activity_type,
          instructions: resource.activity_instructions,
          activity_config: resource.activity_config,
          resource_url: resource.activity_resource_url,
          max_score: resource.activity_max_score,
          auto_gradable: resource.activity_auto_gradable,
          submission: resource.submission_id ? {
            id: resource.submission_id,
            status: resource.submission_status,
            score: resource.submission_score,
            submission_text: resource.submission_text,
            submission_url: resource.submission_url
          } : null,
          quiz: resource.resource_type === 'quiz' ? {
            passing_score: resource.quiz_passing_score,
            max_score: resource.quiz_max_score,
            time_limit_seconds: resource.quiz_time_limit_seconds,
            attempt_limit: resource.quiz_attempt_limit,
            show_result_immediately: resource.quiz_show_result_immediately,
            last_attempt: resource.quiz_score !== null ? {
              score: resource.quiz_score,
              percentage: resource.quiz_percentage,
              is_passed: resource.quiz_is_passed
            } : null,
            questions: questionsByQuiz.get(String(resource.resource_id)) || []
          } : null
        }
      };
    });
    
    // Find current step
    const currentStep = findCurrentStep(resources);
    
    res.json({
      lesson: {
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        learning_objectives: lesson.learning_objectives,
        prerequisites: lesson.prerequisites,
        teacher_notes: lesson.teacher_notes,
        instructions: lesson.instructions,
        estimated_duration_minutes: lesson.estimated_duration_minutes,
        course_id: lesson.course_id,
        course_title: lesson.course_title,
        order_index: lesson.order_index,
        grade_level_id: lesson.grade_level_id,
        grade_level_name: lesson.grade_level_name,
        grade_level_code: lesson.grade_level_code,
        lesson_builder_type: lesson.lesson_builder_type || (lesson.grade_level_id <= 4 ? 'visual' : 'structured')
      },
      progress: lessonProgress,
      resources,
      current_step: currentStep
    });
  } catch (err) {
    next(err);
  }
}


/**
 * Find the current step (next incomplete required resource)
 */
function findCurrentStep(resources) {
  const inProgress = resources.find(r => r.status === 'in_progress' && !r.is_locked && r.is_required);
  if (inProgress) return inProgress;
  
  const notStarted = resources.find(r => r.status === 'not_started' && !r.is_locked && r.is_required);
  if (notStarted) return notStarted;
  
  // All required steps complete, return first optional or null
  const optionalNotStarted = resources.find(r => r.status === 'not_started' && !r.is_locked && !r.is_required);
  return optionalNotStarted || null;
}

// ============================================================================
// GET /api/child/resources/:resourceType/:resourceId
// Get specific resource details with progress
// ============================================================================
async function getResourceDetail(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { resourceType, resourceId } = req.params;

    // Never hand a child a locked resource, even via a direct API call.
    const resourceAccess = await getResourceAccess(studentId, resourceType, resourceId);
    if (!resourceAccess.exists) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    if (resourceAccess.isLocked) {
      return res.status(403).json({
        error: resourceType === 'quiz'
          ? 'Complete all required lesson steps before taking this quiz.'
          : 'This step is locked. Complete the previous required step first.',
        code: 'RESOURCE_LOCKED',
      });
    }
    
    let resource = null;
    let progress = null;
    
    if (resourceType === 'video') {
      const videoResult = await query('SELECT * FROM videos WHERE id = $1', [resourceId]);
      resource = videoResult.rows[0];
      
      const progressResult = await query(
        'SELECT * FROM student_video_progress WHERE student_id = $1 AND video_id = $2',
        [studentId, resourceId]
      );
      progress = progressResult.rows[0] || {
        watch_percentage: 0,
        current_position_seconds: 0,
        completed: false,
        required_percentage: 100
       };
      const intervalsResult = await query(
        `SELECT start_seconds, end_seconds FROM student_video_watch_intervals
         WHERE student_id = $1 AND video_id = $2`,
        [studentId, resourceId]
      );
      // Once playback has reported its real duration, keep using it on reload.
      // Instructor-entered duration can differ from the provider's media length.
      const duration = Math.max(1, Number(progress.duration_seconds) || Number(resource?.duration_seconds) || 1);
      const requiredThreshold = Math.min(100, Math.max(50, Number(resource?.completion_threshold) || 90));
      const watchedSeconds = mergeWatchIntervals(intervalsResult.rows);
      const completed = watchedSeconds >= Math.max(1, duration * requiredThreshold / 100);
      progress = {
        ...progress,
        duration_seconds: duration,
        watched_seconds: watchedSeconds,
        watch_percentage: Math.min(100, Math.floor((watchedSeconds / duration) * 100)),
        progress_percentage: Math.min(100, Math.floor((watchedSeconds / duration) * 100)),
        completed,
        required_percentage: requiredThreshold,
        status: completed ? 'completed' : watchedSeconds > 0 ? 'in_progress' : 'not_started',
      };
    } else if (resourceType === 'material') {
      const materialResult = await query(
        `SELECT lm.*,
                (SELECT lr.title
                 FROM lesson_resources lr
                 WHERE lr.resource_type = 'material' AND lr.resource_id = lm.id
                 ORDER BY lr.id DESC
                 LIMIT 1) AS lesson_resource_title,
                EXISTS (
                  SELECT 1 FROM lesson_resources lr
                  WHERE lr.resource_type = 'material' AND lr.resource_id = lm.id
                    AND lr.title ILIKE 'Introduction Card%'
                ) AS is_lesson_card
         FROM learning_materials lm
         WHERE lm.id = $1`,
        [resourceId]
      );
      resource = materialResult.rows[0];
      
      const progressResult = await query(
        'SELECT * FROM student_material_progress WHERE student_id = $1 AND material_id = $2',
        [studentId, resourceId]
      );
      progress = progressResult.rows[0] || {
        view_percentage: 0,
        pages_viewed: 0,
        total_pages: 1,
        total_reading_seconds: 0,
        completed: false,
        required_percentage: 100
      };
      const readingResult = await query(
        `SELECT segment_key, active_seconds, scroll_complete, required_seconds
         FROM student_material_reading_segments
         WHERE student_id = $1 AND material_id = $2`,
        [studentId, resourceId]
      );
      progress.reading_segments = readingResult.rows;
      const cardSegment = readingResult.rows.find(row => row.segment_key === 'card');
      const pdfSegments = readingResult.rows.filter(row => row.segment_key.startsWith('pdf:'));
      progress.read_pages = pdfSegments
        .filter(row => Number.isInteger(Number(row.segment_key.slice(4))) && Number(row.active_seconds) >= Number(row.required_seconds || 10))
        .map(row => Number(row.segment_key.slice(4)));
      progress.read_seconds = pdfSegments.reduce((sum, row) => sum + Math.min(Number(row.active_seconds || 0), Number(row.required_seconds || 10)), 0);
      progress.required_read_seconds = requiredTextReadingSeconds(resource.content);
      const materialType = String(resource.type || '').toLowerCase();
      const isLearningCard = resource.is_lesson_card || isLearningCardMaterial(
        resource.metadata,
        resource.lesson_resource_title || resource.title
      );
      const isPdf = materialType === 'pdf' || /\.pdf(?:$|\?)/i.test(resource.file_url || '');
      const hasText = !isPdf && String(resource.content || '').trim().length > 0;
      const textSegment = readingResult.rows.find(row => row.segment_key === 'text');
      const imageSegment = readingResult.rows.find(row => row.segment_key === 'image');
      const audioSegment = readingResult.rows.find(row => row.segment_key === 'audio');
      const documentSegment = readingResult.rows.find(row => row.segment_key === 'document');
      const textComplete = !hasText || !!(textSegment && Number(textSegment.active_seconds) >= progress.required_read_seconds && textSegment.scroll_complete);
      if (isLearningCard) {
        progress.completed = Boolean(cardSegment);
        progress.view_percentage = progress.completed ? 100 : 0;
      } else if (isPdf) {
        const pageCount = Math.max(0, Number(progress.total_pages) || 0);
        const pages = new Set(progress.read_pages.filter(page => page <= pageCount));
        const requiredTotalSeconds = Math.max(pageCount * 5, Number(progress.total_reading_seconds) || (pageCount * 10));
        progress.total_reading_seconds = requiredTotalSeconds;
        progress.completed = pageCount > 0 && pages.size >= pageCount;
        progress.read_pages = [...pages];
        progress.view_percentage = progress.completed ? 100 : pageCount && progress.read_seconds > 0
          ? Math.max(1, Math.min(99, Math.round((progress.read_seconds / requiredTotalSeconds) * 100)))
          : 0;
      } else if (hasText) {
        progress.completed = textComplete;
        progress.view_percentage = textComplete ? 100 : Math.min(99, Math.floor((progress.read_seconds / progress.required_read_seconds) * 100));
      } else if (materialType === 'image') {
        progress.completed = Number(imageSegment?.active_seconds || 0) >= 10;
        progress.view_percentage = progress.completed ? 100 : Math.min(99, Number(imageSegment?.active_seconds || 0) * 10);
      } else if (materialType === 'audio') {
        progress.completed = Number(audioSegment?.active_seconds || 0) >= 10;
        progress.view_percentage = progress.completed ? 100 : Math.min(99, Number(audioSegment?.active_seconds || 0) * 10);
      } else {
        progress.completed = Number(documentSegment?.active_seconds || 0) >= 30;
        progress.view_percentage = progress.completed ? 100 : Math.min(99, Math.floor((Number(documentSegment?.active_seconds || 0) / 30) * 100));
      }
      progress.required_page_seconds = 10;
      progress.required_percentage = 100;
      progress.status = progress.completed ? 'completed' : (progress.view_percentage > 0 ? 'in_progress' : 'not_started');
    } else if (resourceType === 'activity') {
      const activityResult = await query('SELECT * FROM activities WHERE id = $1', [resourceId]);
      resource = activityResult.rows[0];
      
      const submissionResult = await query(
        'SELECT * FROM activity_submissions WHERE student_id = $1 AND activity_id = $2 ORDER BY attempt_number DESC, submitted_at DESC, id DESC LIMIT 1',
        [studentId, resourceId]
      );
      progress = submissionResult.rows[0] || { status: 'not_started' };
    } else if (resourceType === 'quiz') {
      const quizResult = await query('SELECT * FROM quizzes WHERE id = $1', [resourceId]);
      resource = quizResult.rows[0];
      
      const attemptResult = await query(
        'SELECT * FROM quiz_results WHERE student_id = $1 AND quiz_id = $2 ORDER BY submitted_at DESC LIMIT 1',
        [studentId, resourceId]
      );
      progress = attemptResult.rows[0] || { status: 'not_started' };
    }
    
    if (!resource) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    
    res.json({ resource, progress });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Merge overlapping/consecutive watched intervals into true unique watched seconds.
function mergeWatchIntervals(intervals) {
  if (!intervals || intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => Number(a.start_seconds) - Number(b.start_seconds));
  const merged = [];
  let current = { start: Number(sorted[0].start_seconds), end: Number(sorted[0].end_seconds) };
  for (let i = 1; i < sorted.length; i++) {
    const nextStart = Number(sorted[i].start_seconds);
    const nextEnd = Number(sorted[i].end_seconds);
    if (nextStart <= current.end) {
      current.end = Math.max(current.end, nextEnd);
    } else {
      merged.push(current);
      current = { start: nextStart, end: nextEnd };
    }
  }
  merged.push(current);
  const totalSeconds = merged.reduce((acc, intv) => acc + Math.max(0, intv.end - intv.start), 0);
  return Math.round(totalSeconds);
}

// GET /api/child/learning/resources/material/:materialId/pdf
// Proxy public HTTPS PDFs to avoid third-party CORS failures in PDF.js.
async function getMaterialPdf(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) return res.status(403).json({ error: 'Student access required' });
    const { materialId } = req.params;
    const access = await getResourceAccess(studentId, 'material', materialId);
    if (!access.exists) return res.status(404).json({ error: 'Material not found' });
    if (access.isLocked) return res.status(403).json({ error: 'This lesson is locked.', code: 'RESOURCE_LOCKED' });

    const result = await query('SELECT type, file_url FROM learning_materials WHERE id = $1', [materialId]);
    const material = result.rows[0];
    if (!material || (String(material.type).toLowerCase() !== 'pdf' && !/\.pdf(?:$|\?)/i.test(material.file_url || ''))) {
      return res.status(404).json({ error: 'PDF document not found' });
    }

    let bytes;
    const uploadMatch = String(material.file_url || '').match(/^\/uploads\/materials\/([^/]+)$/);
    if (uploadMatch) {
      const fileName = path.basename(decodeURIComponent(uploadMatch[1]));
      const root = path.resolve(MATERIAL_DIR);
      const filePath = path.resolve(root, fileName);
      if (!filePath.startsWith(`${root}${path.sep}`) || !fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'The uploaded PDF file is unavailable.' });
      }
      bytes = await fs.promises.readFile(filePath);
    } else {
      bytes = await fetchPublicPdf(material.file_url);
    }
    if (bytes.length > 40 * 1024 * 1024 || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return res.status(415).json({ error: 'This file cannot be previewed as a PDF.' });
    }
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(bytes);
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return res.status(504).json({ error: 'The PDF took too long to load. Please try again.' });
    }
    if (/not an allowed|restricted network|redirected too many|not a readable PDF|preview limit|responded with/.test(err.message)) {
      return res.status(502).json({ error: 'The linked PDF could not be safely loaded. Ask your teacher to upload the PDF directly.' });
    }
    return next(err);
  }
}

// POST /api/child/progress/video/:videoId
// Update video watching progress
// ============================================================================
async function updateVideoProgress(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { videoId } = req.params;
    const { current_position_seconds, duration_seconds, interval, position, ended = false } = req.body;

    // The child must be allowed to reach this video at all.
    const access = await getResourceAccess(studentId, 'video', videoId);
    if (!access.exists) {
      return res.status(404).json({ error: 'Video not found' });
    }
    if (access.isLocked) {
      return res.status(403).json({ error: 'This step is locked.', code: 'RESOURCE_LOCKED' });
    }

    const videoRes = await query('SELECT duration_seconds, completion_threshold FROM videos WHERE id = $1', [videoId]);
    const clientDuration = Math.max(1, Number(duration_seconds) || 0);
    const storedDuration = Math.max(0, Number(videoRes.rows[0]?.duration_seconds) || 0);
    // The player API reports the actual media duration; stored metadata can be
    // rounded or stale, so use it only when the player has no duration yet.
    const effectiveDuration = Math.round(Math.max(1, clientDuration || storedDuration));
    const requiredThreshold = Math.min(100, Math.max(50, Number(videoRes.rows[0]?.completion_threshold) || 90));

    // Record only a GENUINE watched interval: the delta between consecutive
    // playback positions while the video was actually playing. Seeking forward
    // produces a delta larger than the threshold and is rejected, so skipped
    // content is never counted as watched (prompt section 10).
    const from = Number(position?.from ?? interval?.start);
    const to = Number(position?.to ?? interval?.end ?? current_position_seconds);
    if (Number.isFinite(from) && Number.isFinite(to)) {
      const startSec = Math.max(0, Math.min(from, to));
      const endSec = Math.min(effectiveDuration, Math.max(from, to));
      const delta = endSec - startSec;
      if (delta > 0 && delta <= 15) {
        await query(
          `INSERT INTO student_video_watch_intervals (student_id, video_id, start_seconds, end_seconds)
           VALUES ($1, $2, $3, $4)`,
          [studentId, videoId, startSec, endSec]
        );
      }
    }

    const intervalsRes = await query(
      `SELECT start_seconds, end_seconds FROM student_video_watch_intervals
       WHERE student_id = $1 AND video_id = $2`,
      [studentId, videoId]
    );
    const uniqueWatched = mergeWatchIntervals(intervalsRes.rows);
    const lastPosition = Math.round(Number(current_position_seconds ?? to) || 0);
    const trackedWatchPct = Math.min(100, Math.floor((uniqueWatched / effectiveDuration) * 100));
    // Player polling can miss a small amount at the start/end; only credit it
    // when playback ended naturally at the end and at least 98% was verified.
    const endedWithinTrackingTolerance = ended === true &&
      lastPosition >= effectiveDuration - 1 &&
      trackedWatchPct >= 98;
    const isCompleted = uniqueWatched >= Math.max(1, effectiveDuration * requiredThreshold / 100) ||
      endedWithinTrackingTolerance;
    const watchPct = endedWithinTrackingTolerance ? 100 : trackedWatchPct;
    const status = isCompleted ? 'completed' : uniqueWatched > 0 ? 'in_progress' : 'not_started';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO student_video_progress (
          student_id, video_id, duration_seconds, watched_seconds, last_position_seconds,
          progress_percentage, status, watch_percentage, current_position_seconds,
          completed, required_percentage, last_watched_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), now())
        ON CONFLICT (student_id, video_id)
        DO UPDATE SET
          duration_seconds = EXCLUDED.duration_seconds,
          watched_seconds = GREATEST(student_video_progress.watched_seconds, EXCLUDED.watched_seconds),
          last_position_seconds = EXCLUDED.last_position_seconds,
          progress_percentage = EXCLUDED.progress_percentage,
          watch_percentage = EXCLUDED.watch_percentage,
          current_position_seconds = EXCLUDED.current_position_seconds,
          status = EXCLUDED.status,
          completed = EXCLUDED.completed,
          required_percentage = EXCLUDED.required_percentage,
          last_watched_at = now(),
          updated_at = now()`,
        [studentId, videoId, effectiveDuration, uniqueWatched, lastPosition, watchPct, status, watchPct, lastPosition, isCompleted, requiredThreshold]
      );

      await updateResourceProgressFromVideo(client, studentId, videoId, isCompleted, watchPct);
      await updateLearningStreak(client, studentId);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({
      success: true,
      progress: {
        watched_seconds: uniqueWatched,
        duration_seconds: effectiveDuration,
        watch_percentage: watchPct,
        current_position_seconds: lastPosition,
        required_percentage: requiredThreshold,
        completed: isCompleted,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateResourceProgressFromVideo(client, studentId, videoId, completed, progressPercentage = completed ? 100 : 0) {
  // Find the lesson_resource entry for this video
  const resourceResult = await client.query(
    'SELECT id, lesson_id FROM lesson_resources WHERE resource_type = $1 AND resource_id = $2',
    ['video', videoId]
  );
  
  if (resourceResult.rows.length === 0) return;
  
  const lessonResource = resourceResult.rows[0];
  const status = completed ? 'completed' : 'in_progress';
  
  await client.query(
    `INSERT INTO student_resource_progress (
      student_id, lesson_resource_id, status, progress_percentage,
      started_at, completed_at, last_accessed_at, updated_at
    ) VALUES ($1, $2, $3::text, $4, now(), 
      CASE WHEN $3::text = 'completed' THEN now() ELSE NULL END, 
      now(), now())
    ON CONFLICT (student_id, lesson_resource_id)
    DO UPDATE SET
      status = $3::text,
      progress_percentage = $4,
      started_at = COALESCE(student_resource_progress.started_at, now()),
      completed_at = CASE WHEN $3::text = 'completed' THEN COALESCE(student_resource_progress.completed_at, now()) ELSE NULL END,
      last_accessed_at = now(),
      updated_at = now()`,
    [studentId, lessonResource.id, status, progressPercentage]
  );
  
  // Update lesson progress
  await updateLessonProgress(client, studentId, lessonResource.lesson_id);
}

// ============================================================================
// POST /api/child/progress/material/:materialId
// Update material viewing progress
// ============================================================================
async function updateMaterialProgress(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { materialId } = req.params;
    const {
      reading_key: readingKey,
      total_pages: suppliedTotalPages,
      total_reading_seconds: suppliedTotalReadingSeconds,
      page_word_count: suppliedPageWordCount,
      scroll_complete: scrollComplete,
    } = req.body;

    const access = await getResourceAccess(studentId, 'material', materialId);
    if (!access.exists) {
      return res.status(404).json({ error: 'Material not found' });
    }
    if (access.isLocked) {
      return res.status(403).json({ error: 'This step is locked.', code: 'RESOURCE_LOCKED' });
    }

    const materialResult = await query(
      `SELECT lm.id, lm.type, lm.title, lm.file_url, lm.content, lm.metadata,
              lr.title AS lesson_resource_title,
              EXISTS (
                SELECT 1 FROM lesson_resources card_lr
                WHERE card_lr.resource_type = 'material' AND card_lr.resource_id = lm.id
                  AND card_lr.title ILIKE 'Introduction Card%'
              ) AS is_lesson_card
       FROM learning_materials lm
       LEFT JOIN lesson_resources lr
         ON lr.resource_type = 'material' AND lr.resource_id = lm.id
       WHERE lm.id = $1
       ORDER BY lr.id DESC
       LIMIT 1`,
      [materialId]
    );
    const material = materialResult.rows[0];
    if (!material) return res.status(404).json({ error: 'Material not found' });

    const type = String(material.type || '').toLowerCase();
    const isLearningCard = material.is_lesson_card || isLearningCardMaterial(
      material.metadata,
      material.lesson_resource_title || material.title
    );
    const isPdf = type === 'pdf' || /\.pdf(?:$|\?)/i.test(material.file_url || '');
    const hasText = !isPdf && String(material.content || '').trim().length > 0;
    const totalPages = Number(suppliedTotalPages);
    const key = String(readingKey || '');
    let validKey = false;
    let pageRequiredSeconds = 10;
    let totalReadingSeconds = 0;
    if (isLearningCard) {
      validKey = key === 'card';
    } else if (isPdf) {
      const match = key.match(/^pdf:(\d+)$/);
      const pageWordCount = Number(suppliedPageWordCount);
      totalReadingSeconds = Number(suppliedTotalReadingSeconds);
      pageRequiredSeconds = requiredPdfPageSeconds(pageWordCount);
      validKey = Number.isInteger(totalPages) && totalPages > 0 && totalPages <= 1000 &&
        Number.isInteger(pageWordCount) && pageWordCount >= 0 && pageWordCount <= 5000 &&
        Number.isInteger(totalReadingSeconds) && totalReadingSeconds >= totalPages * 5 && totalReadingSeconds <= totalPages * 15 &&
        !!match && Number(match[1]) >= 1 && Number(match[1]) <= totalPages;
    } else if (hasText) {
      validKey = key === 'text';
    } else if (type === 'image') {
      validKey = key === 'image';
    } else if (type === 'audio') {
      validKey = key === 'audio';
    } else {
      validKey = key === 'document';
    }
    if (!validKey) {
      return res.status(400).json({
        error: 'This step could not be marked complete yet. Please try again.',
        code: 'READING_HEARTBEAT_REQUIRED',
      });
    }

    let materialProgress = null;
    let readSegments = [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO student_material_reading_segments (
           student_id, material_id, segment_key, active_seconds, scroll_complete, required_seconds,
           last_heartbeat_at, updated_at
         ) VALUES ($1, $2, $3, 0, $4, $5, now(), now())
         ON CONFLICT (student_id, material_id, segment_key)
         DO UPDATE SET
           active_seconds = LEAST(3600, student_material_reading_segments.active_seconds +
             LEAST(10, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - student_material_reading_segments.last_heartbeat_at)))::int))),
           scroll_complete = student_material_reading_segments.scroll_complete OR EXCLUDED.scroll_complete,
           required_seconds = EXCLUDED.required_seconds,
           last_heartbeat_at = now(),
           updated_at = now()`,
        // The database requires a 5–15 second threshold even for cards. A card
        // completes from its `card` segment immediately; this value is only
        // stored to satisfy the shared reading-segment schema constraint.
        [studentId, materialId, key, !!scrollComplete || isLearningCard, pageRequiredSeconds]
      );

      const segmentsResult = await client.query(
        `SELECT segment_key, active_seconds, scroll_complete, required_seconds
         FROM student_material_reading_segments
         WHERE student_id = $1 AND material_id = $2`,
        [studentId, materialId]
      );
      readSegments = segmentsResult.rows;
      const completedPages = new Set(readSegments
        .filter(segment => segment.segment_key.startsWith('pdf:') && Number(segment.active_seconds) >= Number(segment.required_seconds || 10))
        .map(segment => Number(segment.segment_key.slice(4)))
        .filter(page => Number.isInteger(page) && page > 0 && page <= totalPages));
      const textSegment = readSegments.find(segment => segment.segment_key === 'text');
      const imageSegment = readSegments.find(segment => segment.segment_key === 'image');
      const audioSegment = readSegments.find(segment => segment.segment_key === 'audio');
      const documentSegment = readSegments.find(segment => segment.segment_key === 'document');
      const requiredReadSeconds = requiredTextReadingSeconds(material.content);
      const textComplete = !hasText || !!(textSegment && Number(textSegment.active_seconds) >= requiredReadSeconds && textSegment.scroll_complete);
      let viewPct = 0;
      let pages = 0;
      let effectiveTotalPages = 1;
      let isCompleted = false;
      let requiredPct = 100;

      if (isLearningCard) {
        isCompleted = Boolean(readSegments.find(segment => segment.segment_key === 'card'));
        viewPct = isCompleted ? 100 : 0;
      } else if (isPdf) {
        pages = completedPages.size;
        effectiveTotalPages = totalPages;
        const requiredSeconds = Number(totalReadingSeconds);
        const trackedSeconds = readSegments
          .filter(segment => segment.segment_key.startsWith('pdf:'))
          .reduce((sum, segment) => sum + Math.min(Number(segment.active_seconds || 0), Number(segment.required_seconds || 10)), 0);
        const pdfComplete = pages >= effectiveTotalPages;
        viewPct = pdfComplete ? 100 : trackedSeconds > 0
          ? Math.max(1, Math.min(99, Math.round((trackedSeconds / requiredSeconds) * 100)))
          : 0;
        isCompleted = pdfComplete && textComplete;
      } else if (hasText) {
        const seconds = Number(textSegment?.active_seconds || 0);
        viewPct = textComplete ? 100 : Math.min(99, Math.floor((seconds / requiredReadSeconds) * 100));
        isCompleted = textComplete;
      } else if (type === 'image') {
        const seconds = Number(imageSegment?.active_seconds || 0);
        viewPct = Math.min(99, Math.floor((seconds / 10) * 100));
        isCompleted = seconds >= 10;
      } else if (type === 'audio') {
        const seconds = Number(audioSegment?.active_seconds || 0);
        viewPct = Math.min(99, Math.floor((seconds / 10) * 100));
        isCompleted = seconds >= 10;
      } else {
        const seconds = Number(documentSegment?.active_seconds || 0);
        viewPct = Math.min(99, Math.floor((seconds / 30) * 100));
        isCompleted = seconds >= 30;
      }
      const status = isCompleted ? 'completed' : viewPct > 0 ? 'in_progress' : 'not_started';
      const totalForStorage = isPdf ? effectiveTotalPages : 1;

      const result = await client.query(
        `INSERT INTO student_material_progress (
          student_id, material_id, pages_viewed, total_pages, view_percentage,
          progress_percentage, completed, status, total_reading_seconds, last_viewed_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
        ON CONFLICT (student_id, material_id)
        DO UPDATE SET
          pages_viewed = EXCLUDED.pages_viewed,
          total_pages = EXCLUDED.total_pages,
          view_percentage = EXCLUDED.view_percentage,
          progress_percentage = EXCLUDED.progress_percentage,
          completed = EXCLUDED.completed,
          status = EXCLUDED.status,
          total_reading_seconds = CASE WHEN EXCLUDED.total_reading_seconds > 0 THEN EXCLUDED.total_reading_seconds ELSE student_material_progress.total_reading_seconds END,
          last_viewed_at = now(),
          updated_at = now()
        RETURNING *`,
        [studentId, materialId, pages, totalForStorage, viewPct, viewPct, isCompleted, status, isPdf ? totalReadingSeconds : 0]
      );

      materialProgress = result.rows[0];

      await updateResourceProgressFromMaterial(client, studentId, materialId, isCompleted, viewPct);
      await updateLearningStreak(client, studentId);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({
      success: true,
      progress: {
        ...materialProgress,
        view_percentage: viewPct,
        completed: isCompleted,
        required_percentage: requiredPct,
        read_pages: readSegments
          .filter(segment => segment.segment_key.startsWith('pdf:') && Number(segment.active_seconds) >= Number(segment.required_seconds || 10))
          .map(segment => Number(segment.segment_key.slice(4))),
        read_seconds: isPdf
          ? readSegments.filter(segment => segment.segment_key.startsWith('pdf:')).reduce((sum, segment) => sum + Math.min(Number(segment.active_seconds || 0), Number(segment.required_seconds || 10)), 0)
          : Number(readSegments.find(segment => segment.segment_key === 'text')?.active_seconds || 0),
        required_read_seconds: requiredTextReadingSeconds(material.content),
        total_reading_seconds: isPdf ? totalReadingSeconds : 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

// A learning card is completed explicitly when the child taps its audio button.
// It is not a reading session, so it should not depend on a reader heartbeat or
// update unrelated reading-time/streak counters.
async function completeLearningCard(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) return res.status(403).json({ error: 'Student access required' });

    const { materialId } = req.params;
    const access = await getResourceAccess(studentId, 'material', materialId);
    if (!access.exists) return res.status(404).json({ error: 'Learning card not found' });
    if (access.isLocked) {
      return res.status(403).json({ error: 'This step is locked.', code: 'RESOURCE_LOCKED' });
    }

    const materialResult = await query(
      `SELECT lm.id, lm.title, lm.metadata, lr.title AS lesson_resource_title
       FROM learning_materials lm
       LEFT JOIN lesson_resources lr
         ON lr.resource_type = 'material' AND lr.resource_id = lm.id
       WHERE lm.id = $1
       ORDER BY lr.id DESC
       LIMIT 1`,
      [materialId]
    );
    const material = materialResult.rows[0];
    if (!material || !isLearningCardMaterial(material.metadata, material.lesson_resource_title || material.title)) {
      return res.status(400).json({ error: 'This learning card is not available to complete.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // The lesson reader derives card completion from this explicit segment.
      // Keep it in sync with the aggregate material/resource progress so the
      // card remains complete after a refresh and lesson verification agrees.
      await client.query(
        `INSERT INTO student_material_reading_segments (
           student_id, material_id, segment_key, active_seconds, scroll_complete,
           required_seconds, last_heartbeat_at, updated_at
         ) VALUES ($1, $2, 'card', 0, TRUE, 10, now(), now())
         ON CONFLICT (student_id, material_id, segment_key)
         DO UPDATE SET
           scroll_complete = TRUE,
           last_heartbeat_at = now(),
           updated_at = now()`,
        [studentId, materialId]
      );
      await client.query(
        `INSERT INTO student_material_progress (
           student_id, material_id, pages_viewed, total_pages, view_percentage,
           progress_percentage, completed, status, total_reading_seconds, last_viewed_at, updated_at
         ) VALUES ($1, $2, 0, 1, 100, 100, TRUE, 'completed', 0, now(), now())
         ON CONFLICT (student_id, material_id)
         DO UPDATE SET
           view_percentage = 100,
           progress_percentage = 100,
           completed = TRUE,
           status = 'completed',
           last_viewed_at = now(),
           updated_at = now()`,
        [studentId, materialId]
      );
      await updateResourceProgressFromMaterial(client, studentId, materialId, true, 100);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({ success: true, completed: true });
  } catch (err) {
    next(err);
  }
}

async function updateResourceProgressFromMaterial(client, studentId, materialId, completed, progressPercentage = completed ? 100 : 0) {
  const resourceResult = await client.query(
    'SELECT id, lesson_id FROM lesson_resources WHERE resource_type = $1 AND resource_id = $2',
    ['material', materialId]
  );
  
  if (resourceResult.rows.length === 0) return;
  
  const lessonResource = resourceResult.rows[0];
  const status = completed ? 'completed' : 'in_progress';
  
  await client.query(
    `INSERT INTO student_resource_progress (
      student_id, lesson_resource_id, status, progress_percentage,
      started_at, completed_at, last_accessed_at, updated_at
    ) VALUES ($1, $2, $3::text, $4, now(),
      CASE WHEN $3::text = 'completed' THEN now() ELSE NULL END,
      now(), now())
    ON CONFLICT (student_id, lesson_resource_id)
    DO UPDATE SET
      status = $3::text,
      progress_percentage = $4,
      started_at = COALESCE(student_resource_progress.started_at, now()),
      completed_at = CASE WHEN $3::text = 'completed' THEN COALESCE(student_resource_progress.completed_at, now()) ELSE NULL END,
      last_accessed_at = now(),
      updated_at = now()`,
    [studentId, lessonResource.id, status, progressPercentage]
  );
  
  await updateLessonProgress(client, studentId, lessonResource.lesson_id);
}

// ============================================================================
// POST /api/child/progress/activity/:activityId/complete
// Mark activity as completed (after submission)
// ============================================================================
async function completeActivity(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { activityId } = req.params;

    // The activity must be reachable, and the child must have actually
    // submitted it before we record completion. Opening it never counts
    // (prompt section 9 / 12).
    const access = await getResourceAccess(studentId, 'activity', activityId);
    if (!access.exists) {
      return res.status(404).json({ error: 'Activity not found' });
    }
    if (access.isLocked) {
      return res.status(403).json({ error: 'This step is locked.', code: 'RESOURCE_LOCKED' });
    }

    const submission = await query(
      `SELECT sub.id FROM activity_submissions sub
       JOIN activities a ON a.id = sub.activity_id
       WHERE sub.activity_id = $1 AND sub.student_id = $2
         AND (
           sub.status IN ('graded', 'reviewed')
           OR (a.activity_type IN ('letter_tracing', 'number_tracing') AND sub.status = 'pending')
         )
       ORDER BY sub.submitted_at DESC NULLS LAST LIMIT 1`,
      [activityId, studentId]
    );
    const progressRow = await query(
      'SELECT status FROM student_activity_progress WHERE activity_id = $1 AND student_id = $2',
      [activityId, studentId]
    );
    const verified = submission.rows.length > 0 || progressRow.rows[0]?.status === 'completed';
    if (!verified) {
      return res.status(400).json({
        error: 'Submit the activity before marking it complete.',
        code: 'ACTIVITY_NOT_SUBMITTED',
      });
    }

    const lessonResourceId = access.lessonResourceId;
    if (!lessonResourceId) {
      return res.status(404).json({ error: 'Activity is not part of a lesson journey' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO student_resource_progress (
          student_id, lesson_resource_id, status, progress_percentage,
          started_at, completed_at, last_accessed_at, updated_at
        ) VALUES ($1, $2, 'completed', 100, now(), now(), now(), now())
        ON CONFLICT (student_id, lesson_resource_id)
        DO UPDATE SET
          status = 'completed',
          progress_percentage = 100,
          started_at = COALESCE(student_resource_progress.started_at, now()),
          completed_at = COALESCE(student_resource_progress.completed_at, now()),
          last_accessed_at = now(),
          updated_at = now()`,
        [studentId, lessonResourceId]
      );

      await updateLessonProgress(client, studentId, access.lessonId);
      await updateLearningStreak(client, studentId);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// POST /api/child/progress/quiz/:quizId/complete
// Mark quiz as completed (after submission)
// ============================================================================
async function completeQuiz(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { quizId } = req.params;

    const access = await getResourceAccess(studentId, 'quiz', quizId);
    if (!access.exists) {
      return res.status(404).json({ error: 'Quiz not found' });
    }
    if (access.isLocked) {
      return res.status(403).json({ error: 'This step is locked.', code: 'RESOURCE_LOCKED' });
    }

    // Only a passing attempt recorded by the server-side grader unlocks this
    // step; a client cannot simply POST "completed" (prompt section 13 / 22).
    const attempt = await query(
      `SELECT passed FROM student_quiz_attempts
       WHERE quiz_id = $1 AND student_id = $2
       ORDER BY submitted_at DESC NULLS LAST LIMIT 1`,
      [quizId, studentId]
    );
    if (attempt.rows[0]?.passed !== true) {
      return res.status(400).json({
        error: 'Pass the quiz before marking it complete.',
        code: 'QUIZ_NOT_PASSED',
      });
    }

    const lessonResourceId = access.lessonResourceId;
    if (!lessonResourceId) {
      return res.status(404).json({ error: 'Quiz is not part of a lesson journey' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO student_resource_progress (
          student_id, lesson_resource_id, status, progress_percentage,
          started_at, completed_at, last_accessed_at, updated_at
        ) VALUES ($1, $2, 'completed', 100, now(), now(), now(), now())
        ON CONFLICT (student_id, lesson_resource_id)
        DO UPDATE SET
          status = 'completed',
          progress_percentage = 100,
          started_at = COALESCE(student_resource_progress.started_at, now()),
          completed_at = COALESCE(student_resource_progress.completed_at, now()),
          last_accessed_at = now(),
          updated_at = now()`,
        [studentId, lessonResourceId]
      );

      await updateLessonProgress(client, studentId, access.lessonId);
      await updateLearningStreak(client, studentId);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// GET /api/child/achievements
// Get student achievements
// ============================================================================
async function getAchievements(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const result = await query(
      'SELECT * FROM student_achievements WHERE student_id = $1 ORDER BY earned_at DESC',
      [studentId]
    );
    
    res.json({ achievements: result.rows });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// POST /api/child/sessions/start
// Start a learning session
// ============================================================================
async function startLearningSession(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const lessonId = Number(req.body?.lesson_id);
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      return res.status(400).json({ error: 'A valid lesson_id is required' });
    }

    const result = await query(
      `INSERT INTO learning_sessions (student_id, course_id, lesson_id)
       SELECT $1, l.course_id, l.id
       FROM lessons l
       WHERE l.id = $2
       RETURNING id`,
      [studentId, lessonId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    res.json({ session_id: result.rows[0].id });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// POST /api/child/sessions/:sessionId/end
// End a learning session
// ============================================================================
async function endLearningSession(req, res, next) {
  try {
    const studentId = await getStudentId(req);
    if (!studentId) {
      return res.status(403).json({ error: 'Student access required' });
    }
    
    const { sessionId } = req.params;
    const { activities_completed, resources_accessed } = req.body;
    
    await query(
      `UPDATE learning_sessions 
       SET session_end = now(), 
           duration_seconds = EXTRACT(EPOCH FROM (now() - session_start)),
           activities_completed = $1,
           resources_accessed = $2
       WHERE id = $3 AND student_id = $4`,
      [activities_completed || 0, resources_accessed || 0, sessionId, studentId]
    );
    
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCourseOverview,
  getLessonJourney,
  getResourceDetail,
  getMaterialPdf,
  updateVideoProgress,
  updateMaterialProgress,
  completeLearningCard,
  completeActivity,
  completeQuiz,
  getAchievements,
  startLearningSession,
  endLearningSession
};
