// Generate isolated synthetic train/test CSVs from real, published, server-gradeable activity definitions.
// This script reads PostgreSQL content only; it never creates or changes app accounts or database rows.
require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');
const { gradeActivity } = require('../src/utils/activityGrading');

const OUTPUT_DIR = path.join(__dirname, 'data');
const STUDENT_COUNT = positiveInteger(process.env.SYNTHETIC_STUDENTS, 500);
const ATTEMPTS_PER_STUDENT = positiveInteger(process.env.SYNTHETIC_ATTEMPTS_PER_STUDENT, 10);
const SEED = positiveInteger(process.env.SYNTHETIC_SEED, 20261212);
const TRAIN_FRACTION = Number(process.env.SYNTHETIC_TRAIN_FRACTION || 0.8);
const PATTERNS = ['steady_high', 'needs_practice', 'improving', 'inconsistent', 'repeated_errors'];
const RESPONSE_COLUMNS = [
  'data_source', 'synthetic_student_id', 'split', 'activity_id', 'attempt_number',
  'response_json', 'score', 'maximum_score', 'assessment_score', 'assessed_at',
];
const EVENT_COLUMNS = [
  'data_source', 'student_id', 'grade_code', 'subject_code', 'course_id', 'lesson_id',
  'topic_id', 'assessment_type', 'assessment_id', 'score', 'maximum_score',
  'percentage_score', 'assessment_score', 'attempt_number', 'completion_status',
  'assessed_at', 'time_spent_seconds',
];
const PROFILE_COLUMNS = [
  'data_source', 'synthetic_student_id', 'split', 'grade_code', 'subject_code', 'learning_pattern',
];
const PROGRESS_COLUMNS = [
  'data_source', 'synthetic_student_id', 'entity_type', 'course_id', 'lesson_id',
  'activity_id', 'status', 'completion_percentage', 'attempt_count', 'last_accessed_at',
];

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function csvCell(value) {
  if (value === null || value === undefined) return '""';
  const text = value instanceof Date ? value.toISOString() : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(columns, rows) {
  return [columns.join(','), ...rows.map(row => columns.map(column => csvCell(row[column])).join(','))].join('\n') + '\n';
}

function shuffle(values, random) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

function pairsFor(config) {
  if (Array.isArray(config.pairs) && config.pairs.length) return config.pairs;
  if (Array.isArray(config.items) && config.items.length) return config.items;
  return [];
}

function pairKey(pair, index) {
  return pair.target ?? pair.left ?? pair.question ?? index;
}

function pairAnswer(pair) {
  return pair.draggable ?? pair.right ?? pair.answer;
}

function makeCandidateResponses(activity, target, random) {
  const config = activity.activity_config || {};
  const type = String(activity.activity_type).toLowerCase();
  const candidates = [];

  if (type === 'matching' || ((type === 'drag_and_drop' || type === 'puzzle') && pairsFor(config).length)) {
    const pairs = pairsFor(config);
    const options = [...new Set(pairs.map(pairAnswer).filter(value => value !== undefined && value !== null))];
    if (!pairs.length || options.length < 2) return candidates;
    for (let trial = 0; trial < 36; trial += 1) {
      const answers = {};
      for (const [index, pair] of pairs.entries()) {
        const expected = pairAnswer(pair);
        const value = random() < target
          ? expected
          : options.filter(option => String(option) !== String(expected))[Math.floor(random() * (options.length - 1))];
        answers[pairKey(pair, index)] = value;
      }
      candidates.push(JSON.stringify(answers));
    }
  }

  if ((type === 'drag_and_drop' || type === 'puzzle') && Array.isArray(config.correct_order) && config.correct_order.length) {
    for (let trial = 0; trial < 48; trial += 1) {
      candidates.push(JSON.stringify({ order: shuffle(config.correct_order, random) }));
    }
  }

  if ((type === 'drag_and_drop' || type === 'puzzle') &&
      config.target_text && ['text_arranging', 'sentence_building'].includes(config.activity_mode)) {
    candidates.push(JSON.stringify({ answer: config.target_text }));
    const words = String(config.target_text).split(/\s+/).filter(Boolean);
    const wrong = words.length > 1 ? [...words].reverse().join(' ') : `${config.target_text}x`;
    candidates.push(JSON.stringify({ answer: wrong }));
  }

  return candidates;
}

function gradeableActivities(rows, random) {
  const eligible = [];
  const skipped = [];
  for (const activity of rows) {
    const candidates = makeCandidateResponses(activity, 1, random);
    const valid = candidates.some(response => {
      const result = gradeActivity(activity, response);
      return result && Number.isFinite(Number(result.score));
    });
    (valid ? eligible : skipped).push(activity);
  }
  return { eligible, skipped };
}

function patternFor(index) {
  return PATTERNS[index % PATTERNS.length];
}

function intendedAccuracy(pattern, attemptIndex, total, random) {
  const noise = (random() - 0.5) * 0.24;
  const progress = total <= 1 ? 1 : attemptIndex / (total - 1);
  let score;
  if (pattern === 'steady_high') score = 0.78 + random() * 0.22;
  else if (pattern === 'needs_practice') score = 0.18 + random() * 0.38;
  else if (pattern === 'improving') score = 0.18 + progress * 0.72 + noise;
  else if (pattern === 'inconsistent') score = random() < 0.5 ? 0.2 + random() * 0.35 : 0.65 + random() * 0.35;
  else score = attemptIndex % 3 === 1 ? 0.15 + random() * 0.3 : 0.58 + random() * 0.4;
  return Math.min(1, Math.max(0, score));
}

function chooseResponse(activity, target, random) {
  const candidates = makeCandidateResponses(activity, target, random);
  let best = null;
  for (const response of candidates) {
    const grade = gradeActivity(activity, response);
    if (!grade || !Number.isFinite(Number(grade.score))) continue;
    const score = Math.min(Number(activity.max_score), Math.max(0, Number(grade.score)));
    const distance = Math.abs(score / Number(activity.max_score) - target);
    if (!best || distance < best.distance) best = { response, score, distance };
  }
  return best;
}

function writeCsv(filename, columns, rows) {
  fs.writeFileSync(path.join(OUTPUT_DIR, filename), toCsv(columns, rows), 'utf8');
}

async function main() {
  if (ATTEMPTS_PER_STUDENT < 2) {
    throw new Error('SYNTHETIC_ATTEMPTS_PER_STUDENT must be at least 2 to build temporal examples.');
  }
  if (!(TRAIN_FRACTION > 0.5 && TRAIN_FRACTION < 1)) {
    throw new Error('SYNTHETIC_TRAIN_FRACTION must be greater than 0.5 and less than 1.');
  }

  const contentResult = await pool.query(
    `SELECT a.id AS activity_id, a.activity_type::text AS activity_type,
            a.max_score, a.activity_config, a.allow_resubmission, c.id AS course_id,
            l.id AS lesson_id, gl.code AS grade_code, s.code AS subject_code
     FROM activities a
     JOIN lessons l ON l.id = a.lesson_id AND l.status::text = 'active'
     JOIN courses c ON c.id = l.course_id AND c.status::text = 'published'
     JOIN grade_levels gl ON gl.id = c.grade_level_id
     JOIN subjects s ON s.id = c.subject_id
     WHERE a.status::text = 'active' AND a.auto_gradable = TRUE
     ORDER BY gl.code, s.code, c.id, l.id, a.display_order, a.id`
  );

  const random = createRandom(SEED);
  const { eligible, skipped } = gradeableActivities(contentResult.rows, random);
  const byCourseSubject = new Map();
  for (const activity of eligible) {
    const key = `${activity.grade_code}\t${activity.subject_code}\t${activity.course_id}`;
    if (!byCourseSubject.has(key)) byCourseSubject.set(key, []);
    byCourseSubject.get(key).push(activity);
  }
  const contentGroups = [...byCourseSubject.entries()];
  if (!contentGroups.length) {
    throw new Error('No active published activity can be scored by the existing server grader. No data was generated.');
  }
  const courseIds = [...new Set(eligible.map(activity => activity.course_id))];
  const lessonResult = await pool.query(
    `SELECT c.id AS course_id, l.id AS lesson_id,
            (SELECT COUNT(*)::int FROM videos v WHERE v.lesson_id = l.id) AS video_count,
            (SELECT COUNT(*)::int FROM learning_materials m WHERE m.lesson_id = l.id AND m.status::text = 'active') AS material_count,
            (SELECT COUNT(*)::int FROM activities a WHERE a.lesson_id = l.id AND a.status::text = 'active') AS activity_count,
            (SELECT COUNT(*)::int FROM quizzes q WHERE q.lesson_id = l.id) AS quiz_count
     FROM courses c
     JOIN lessons l ON l.course_id = c.id AND l.status::text = 'active'
     WHERE c.id = ANY($1::bigint[]) AND c.status::text = 'published'
     ORDER BY c.id, l.order_index, l.id`,
    [courseIds]
  );
  const lessonsByCourse = new Map();
  for (const lesson of lessonResult.rows) {
    if (!lessonsByCourse.has(lesson.course_id)) lessonsByCourse.set(lesson.course_id, []);
    lessonsByCourse.get(lesson.course_id).push({
      ...lesson,
      total_components: Number(lesson.video_count) + Number(lesson.material_count) +
        Number(lesson.activity_count) + Number(lesson.quiz_count),
    });
  }

  const students = Array.from({ length: STUDENT_COUNT }, (_, index) => {
    const [groupKey, activities] = contentGroups[index % contentGroups.length];
    const [grade_code, subject_code] = groupKey.split('\t');
    return {
      synthetic_student_id: `SYNTHETIC-${String(index + 1).padStart(4, '0')}`,
      grade_code,
      subject_code,
      learning_pattern: patternFor(index),
      activities,
    };
  });
  const profileOrder = shuffle(students, random);
  const trainCount = Math.floor(STUDENT_COUNT * TRAIN_FRACTION);
  const splitById = new Map(profileOrder.map((student, index) => [
    student.synthetic_student_id,
    index < trainCount ? 'train' : 'test',
  ]));
  const profileRows = students.map(student => ({
    data_source: 'synthetic',
    synthetic_student_id: student.synthetic_student_id,
    split: splitById.get(student.synthetic_student_id),
    grade_code: student.grade_code,
    subject_code: student.subject_code,
    learning_pattern: student.learning_pattern,
  }));

  const eventRows = { train: [], test: [] };
  const responseRows = [];
  const progressRows = [];
  const ungradeableAttemptCount = { train: 0, test: 0 };
  for (const [studentIndex, student] of students.entries()) {
    const split = splitById.get(student.synthetic_student_id);
    const attemptsByActivity = new Map();
    const activityProgress = new Map();
    const singleUseActivities = shuffle(student.activities.filter(activity => !activity.allow_resubmission), random);
    const repeatableActivities = shuffle(student.activities.filter(activity => activity.allow_resubmission), random);
    const activitySchedule = singleUseActivities.slice(0, ATTEMPTS_PER_STUDENT);
    while (activitySchedule.length < ATTEMPTS_PER_STUDENT) {
      if (!repeatableActivities.length) {
        throw new Error(
          `Only ${activitySchedule.length} valid attempts are possible for ${student.grade_code}/${student.subject_code}. ` +
          'Add more published gradeable activities or permit resubmission before requesting a larger dataset.'
        );
      }
      activitySchedule.push(repeatableActivities[(activitySchedule.length - singleUseActivities.length) % repeatableActivities.length]);
    }
    const baseTime = Date.UTC(2025, 0, 1) + studentIndex * 37 * 60 * 1000;
    let time = baseTime;
    for (let attemptIndex = 0; attemptIndex < ATTEMPTS_PER_STUDENT; attemptIndex += 1) {
      const activity = activitySchedule[attemptIndex];
      const target = intendedAccuracy(student.learning_pattern, attemptIndex, ATTEMPTS_PER_STUDENT, random);
      const graded = chooseResponse(activity, target, random);
      if (!graded) {
        ungradeableAttemptCount[split] += 1;
        continue;
      }
      const maximum = Number(activity.max_score);
      const assessmentScore = maximum > 0 ? graded.score / maximum : 0;
      const attemptNumber = (attemptsByActivity.get(activity.activity_id) || 0) + 1;
      if (!activity.allow_resubmission && attemptNumber > 1) {
        throw new Error(`Activity ${activity.activity_id} does not allow repeated attempts.`);
      }
      attemptsByActivity.set(activity.activity_id, attemptNumber);
      time += (1 + Math.floor(random() * 5)) * 24 * 60 * 60 * 1000;
      const assessedAt = new Date(time).toISOString();
      eventRows[split].push({
        data_source: 'synthetic',
        student_id: student.synthetic_student_id,
        grade_code: student.grade_code,
        subject_code: student.subject_code,
        course_id: activity.course_id,
        lesson_id: activity.lesson_id,
        topic_id: '',
        assessment_type: 'activity',
        assessment_id: activity.activity_id,
        score: graded.score,
        maximum_score: maximum,
        percentage_score: Math.round(assessmentScore * 10000) / 100,
        assessment_score: assessmentScore,
        attempt_number: attemptNumber,
        completion_status: 'graded',
        assessed_at: assessedAt,
        time_spent_seconds: 45 + Math.floor(random() * 496),
      });
      activityProgress.set(activity.activity_id, {
        course_id: activity.course_id,
        lesson_id: activity.lesson_id,
        activity_id: activity.activity_id,
        attempt_count: attemptNumber,
        last_accessed_at: assessedAt,
      });
      responseRows.push({
        data_source: 'synthetic',
        synthetic_student_id: student.synthetic_student_id,
        split,
        activity_id: activity.activity_id,
        attempt_number: attemptNumber,
        response_json: graded.response,
        score: graded.score,
        maximum_score: maximum,
        assessment_score: assessmentScore,
        assessed_at: assessedAt,
      });
    }

    for (const completedActivity of activityProgress.values()) {
      progressRows.push({
        data_source: 'synthetic',
        synthetic_student_id: student.synthetic_student_id,
        entity_type: 'activity',
        course_id: completedActivity.course_id,
        lesson_id: completedActivity.lesson_id,
        activity_id: completedActivity.activity_id,
        status: 'completed',
        completion_percentage: 100,
        attempt_count: completedActivity.attempt_count,
        last_accessed_at: completedActivity.last_accessed_at,
      });
    }

    const completedLessonIds = new Set();
    for (const lesson of lessonsByCourse.get(student.activities[0].course_id) || []) {
      if (lesson.total_components <= 0) continue;
      const completedActivities = [...activityProgress.values()].filter(
        activity => String(activity.lesson_id) === String(lesson.lesson_id)
      );
      const completedCount = completedActivities.length;
      const completionPercentage = Math.min(100, Math.round((completedCount / lesson.total_components) * 100));
      const status = completedCount >= lesson.total_components
        ? 'completed'
        : completedCount > 0 ? 'in_progress' : 'not_started';
      if (status === 'completed') completedLessonIds.add(lesson.lesson_id);
      progressRows.push({
        data_source: 'synthetic',
        synthetic_student_id: student.synthetic_student_id,
        entity_type: 'lesson',
        course_id: lesson.course_id,
        lesson_id: lesson.lesson_id,
        activity_id: '',
        status,
        completion_percentage: completionPercentage,
        attempt_count: completedActivities.reduce((sum, item) => sum + item.attempt_count, 0),
        last_accessed_at: completedActivities.map(item => item.last_accessed_at).sort().at(-1) || '',
      });
    }
    const courseLessons = lessonsByCourse.get(student.activities[0].course_id) || [];
    if (courseLessons.length) {
      const completedCount = completedLessonIds.size;
      const completionPercentage = Math.min(100, Math.round((completedCount / courseLessons.length) * 100));
      const latestCourseActivity = [...activityProgress.values()].map(item => item.last_accessed_at).sort().at(-1) || '';
      progressRows.push({
        data_source: 'synthetic',
        synthetic_student_id: student.synthetic_student_id,
        entity_type: 'course',
        course_id: student.activities[0].course_id,
        lesson_id: '',
        activity_id: '',
        status: completionPercentage >= 100 ? 'completed' : completionPercentage > 0 ? 'in_progress' : 'not_started',
        completion_percentage: completionPercentage,
        attempt_count: [...activityProgress.values()].reduce((sum, item) => sum + item.attempt_count, 0),
        last_accessed_at: latestCourseActivity,
      });
    }
  }

  for (const split of ['train', 'test']) {
    eventRows[split].sort((a, b) => a.assessed_at.localeCompare(b.assessed_at));
  }
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  writeCsv('synthetic_profiles.csv', PROFILE_COLUMNS, profileRows);
  writeCsv('synthetic_train_events.csv', EVENT_COLUMNS, eventRows.train);
  writeCsv('synthetic_test_events.csv', EVENT_COLUMNS, eventRows.test);
  writeCsv('synthetic_activity_responses.csv', RESPONSE_COLUMNS, responseRows);
  writeCsv('synthetic_progress.csv', PROGRESS_COLUMNS, progressRows);

  const summary = {
    data_source: 'synthetic only; no student or parent database rows were created',
    seed: SEED,
    synthetic_profiles: profileRows.length,
    train_profiles: profileRows.filter(row => row.split === 'train').length,
    test_profiles: profileRows.filter(row => row.split === 'test').length,
    requested_attempts: STUDENT_COUNT * ATTEMPTS_PER_STUDENT,
    generated_activity_attempts: eventRows.train.length + eventRows.test.length,
    train_activity_attempts: eventRows.train.length,
    test_activity_attempts: eventRows.test.length,
    generated_quiz_attempts: 0,
    generated_topic_tags: 0,
    generated_progress_rows: progressRows.length,
    skipped_ungradeable_definitions: skipped.map(row => ({ activity_id: row.activity_id, activity_type: row.activity_type })),
    skipped_ungradeable_attempts: ungradeableAttemptCount.train + ungradeableAttemptCount.test,
    source_activities: eligible.map(row => ({
      activity_id: row.activity_id,
      activity_type: row.activity_type,
      grade_code: row.grade_code,
      subject_code: row.subject_code,
      course_id: row.course_id,
      lesson_id: row.lesson_id,
    })),
    output_directory: OUTPUT_DIR,
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main()
  .catch(error => {
    process.stderr.write(`Synthetic data generation failed: ${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
