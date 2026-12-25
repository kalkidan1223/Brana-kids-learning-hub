require('dotenv/config');

const test = require('node:test');
const assert = require('node:assert/strict');

const db = require('../src/config/db');
const learningAccess = require('../src/utils/learningAccess');

let queryBehavior = async () => ({ rows: [] });
db.query = (...args) => queryBehavior(...args);
learningAccess.getLessonAccess = async () => ({ exists: true, isLocked: false });

const recommendationService = require('../src/services/childLessonRecommendationService');
const { suggestSupplementaryContent } = require('../src/services/geminiSupplementaryService');

test('one attempt below 60% is weak, while 60% and above is not', () => {
  assert.equal(recommendationService.isWeakTopicEvidence(1, 0.40), true);
  assert.equal(recommendationService.isWeakTopicEvidence(1, 0.599), true);
  assert.equal(recommendationService.isWeakTopicEvidence(1, 0.60), false);
  assert.equal(recommendationService.isWeakTopicEvidence(1, 0.80), false);
  assert.equal(recommendationService.isWeakTopicEvidence(0, 0.40), false);
});

test('topic evidence deduplicates event and response representations', async () => {
  let sql = '';
  queryBehavior = async (text) => {
    sql = text;
    return { rows: [] };
  };
  await recommendationService.topicPerformance(17, 4);
  assert.match(sql, /NOT EXISTS\s*\(\s*SELECT 1 FROM student_assessment_responses/);
  assert.match(sql, /FROM student_assessment_responses r/);
  assert.match(sql, /UNION ALL\s*SELECT e\.student_id/);
});

test('lesson candidates require published grade, subject, and topic context', async () => {
  let sql = '';
  let params = [];
  queryBehavior = async (text, values) => {
    sql = text;
    params = values;
    return { rows: [{ lesson_id: 9, subject_id: 3 }] };
  };
  const lessons = await recommendationService.listLessonCandidates(17, 4, 3, true, null, 12);
  assert.equal(lessons[0].lesson_id, 9);
  assert.deepEqual(params, [17, 4, 3, true, null, 12]);
  assert.match(sql, /c\.status = 'published' AND l\.status = 'active'/);
  assert.match(sql, /c\.subject_id = \$3/);
  assert.match(sql, /curriculum_objective_id = \$6/);
});

test('missing Python video configuration returns no candidates', async () => {
  const previousUrl = process.env.ML_SERVICE_URL;
  const previousToken = process.env.ML_SERVICE_TOKEN;
  delete process.env.ML_SERVICE_URL;
  delete process.env.ML_SERVICE_TOKEN;
  try {
    assert.deepEqual(await recommendationService.findPythonVideoCandidates('Grade 1', 'Math', 'Topic X'), []);
  } finally {
    if (previousUrl) process.env.ML_SERVICE_URL = previousUrl;
    if (previousToken) process.env.ML_SERVICE_TOKEN = previousToken;
  }
});

test('temporary Python video failure returns no candidates', async () => {
  const previousUrl = process.env.ML_SERVICE_URL;
  const previousToken = process.env.ML_SERVICE_TOKEN;
  const previousFetch = global.fetch;
  process.env.ML_SERVICE_URL = 'http://ml.test';
  process.env.ML_SERVICE_TOKEN = 'test-token';
  global.fetch = async () => { throw new Error('temporary failure'); };
  try {
    assert.deepEqual(await recommendationService.findPythonVideoCandidates('Grade 1', 'Math', 'Topic X'), []);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl) process.env.ML_SERVICE_URL = previousUrl;
    if (previousToken) process.env.ML_SERVICE_TOKEN = previousToken;
  }
});

test('missing Gemini credentials return a graceful unavailable draft', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousGoogleKey = process.env.GOOGLE_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_MODEL;
  try {
    const result = await suggestSupplementaryContent({
      grade: 'Grade 1',
      subject: 'Math',
      topic: 'Topic X',
    });
    assert.equal(result.available, false);
    assert.deepEqual(result.verified_videos, []);
  } finally {
    if (previousKey) process.env.GEMINI_API_KEY = previousKey;
    if (previousGoogleKey) process.env.GOOGLE_API_KEY = previousGoogleKey;
    if (previousModel) process.env.GEMINI_MODEL = previousModel;
  }
});

test('pending recommendations cannot start, while approved lesson recommendations can', async () => {
  queryBehavior = async () => ({ rows: [] });
  assert.deepEqual(await recommendationService.startRecommendation({ id: 17 }, 42), { unavailable: true });

  queryBehavior = async (sql) => {
    if (sql.includes('SELECT id, lesson_id, suggested_content')) {
      return { rows: [{ id: 42, lesson_id: 9, suggested_content: {} }] };
    }
    return { rows: [] };
  };
  assert.deepEqual(await recommendationService.startRecommendation({ id: 17 }, 42), { lesson_id: 9 });
});

test('approved verified video recommendation can start for the student', async () => {
  queryBehavior = async (sql) => {
    if (sql.includes('SELECT id, lesson_id, suggested_content')) {
      return {
        rows: [{
          id: 42,
          lesson_id: null,
          suggested_content: {
            verified_videos: [{
              url: 'https://www.youtube.com/watch?v=abc-123',
              verified_public: true,
              verified_embeddable: true,
            }],
          },
        }],
      };
    }
    return { rows: [] };
  };
  assert.deepEqual(
    await recommendationService.startRecommendation({ id: 17 }, 42),
    { external_url: 'https://www.youtube.com/watch?v=abc-123' }
  );
});
