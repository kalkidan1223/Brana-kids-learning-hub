function parseObject(value) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function normalize(value) {
  return String(value ?? '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function objectiveResult(correct, total, maxScore) {
  if (!total) return null;
  const score = Math.round((correct / total) * Number(maxScore || 100) * 100) / 100;
  return { score: Math.min(Number(maxScore || 100), Math.max(0, score)) };
}

function gradeActivity(activity, submissionText) {
  const config = parseObject(activity.activity_config) || {};
  const payload = parseObject(submissionText);
  const type = String(activity.activity_type || '').toLowerCase();
  const maxScore = Number(activity.max_score || 100);
  const answer = payload && Object.hasOwn(payload, 'answer') ? payload.answer : submissionText;

  if (['multiple_choice', 'true_false', 'picture_selection', 'listening', 'counting', 'vocabulary_practice'].includes(type)) {
    const expected = config.correct_answer ?? config.correctAnswer ?? config.answer ?? config.target_count;
    if (expected === undefined || expected === null || !normalize(answer)) return null;
    return { score: normalize(answer) === normalize(expected) ? maxScore : 0 };
  }

  if (type === 'fill_in_the_blank') {
    const blanks = Array.isArray(config.blanks) ? config.blanks : [];
    if (!blanks.length || !payload) return null;
    const answers = payload.answers && typeof payload.answers === 'object' ? payload.answers : payload;
    let correct = 0;
    blanks.forEach((blank, index) => {
      const given = answers[index] ?? answers[String(index)] ?? answers[blank.id];
      const accepted = [blank.answer, ...(Array.isArray(blank.alternatives) ? blank.alternatives : [])].map(normalize);
      if (accepted.some(value => value && value === normalize(given))) correct += 1;
    });
    return objectiveResult(correct, blanks.length, maxScore);
  }

  if (type === 'matching') {
    const pairs = Array.isArray(config.pairs) ? config.pairs : [];
    if (!pairs.length || !payload) return null;
    const selections = payload.answers && typeof payload.answers === 'object' ? payload.answers : payload;
    let correct = 0;
    pairs.forEach((pair, index) => {
      const target = pair.target ?? pair.left ?? pair.question;
      const expected = pair.draggable ?? pair.right ?? pair.answer;
      const given = selections[target] ?? selections[String(target)] ?? selections[index] ?? selections[String(index)];
      if (normalize(given) === normalize(expected)) correct += 1;
    });
    return objectiveResult(correct, pairs.length, maxScore);
  }

  if (type === 'drag_and_drop' || type === 'puzzle') {
    const targetText = config.target_text || config.sentence;
    if (targetText && ['text_arranging', 'sentence_building'].includes(config.activity_mode)) {
      return { score: normalize(answer) === normalize(targetText) ? maxScore : 0 };
    }
    const expectedOrder = config.correct_order ?? config.correctOrder;
    const submittedOrder = payload?.order ?? payload?.items ?? payload?.answer;
    if (Array.isArray(expectedOrder) && Array.isArray(submittedOrder) && expectedOrder.length > 0) {
      const correct = expectedOrder.filter((item, index) => normalize(item) === normalize(submittedOrder[index])).length;
      return objectiveResult(correct, expectedOrder.length, maxScore);
    }
    const pairs = Array.isArray(config.items) ? config.items : [];
    if (pairs.length && payload) {
      const selections = payload.answers && typeof payload.answers === 'object' ? payload.answers : payload;
      let correct = 0;
      pairs.forEach((pair, index) => {
        const target = pair.target ?? pair.left ?? pair.question;
        const expected = pair.draggable ?? pair.right ?? pair.answer;
        const given = selections[target] ?? selections[String(target)] ?? selections[index] ?? selections[String(index)];
        if (normalize(given) === normalize(expected)) correct += 1;
      });
      return objectiveResult(correct, pairs.length, maxScore);
    }
    return null;
  }

  // Drawing, handwriting, speaking, reading, and tracing remain pending for
  // instructor review because this server has no real recognition evaluator.
  return null;
}

module.exports = { gradeActivity };
