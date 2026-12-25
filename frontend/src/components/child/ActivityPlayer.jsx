import { useState, useEffect, useMemo, useRef } from 'react';
import axiosClient, { getActiveChildId } from '../../api/axiosClient';
import { traceCharactersFromConfig } from '../../utils/practiceContent';

function tracingLessonLockKey(lessonId) {
  if (!lessonId || typeof window === 'undefined') return null;
  const childId = getActiveChildId() || 'active-child';
  return `submitted-tracing:${childId}:${lessonId}`;
}

export default function ActivityPlayer({ activity, onComplete, completed = false, lessonTracingSubmitted = false }) {
  const [submission, setSubmission] = useState(null);
  const [activityData, setActivityData] = useState(activity);
  const [loading, setLoading] = useState(true);
  const [submissionError, setSubmissionError] = useState('');
  const [tracingAlreadySubmitted, setTracingAlreadySubmitted] = useState(false);
  const completedTracingSubmissionRef = useRef(null);

  useEffect(() => {
    fetchSubmission();
  }, [activity.id]);

  useEffect(() => {
    const isTracing = ['letter_tracing', 'number_tracing'].includes(activityData?.activity_type);
    const hasPendingSubmission = submission?.status === 'pending' && submission.submission_id;
    if (!isTracing || completed || (!lessonTracingSubmitted && !hasPendingSubmission)) return;
    const completionKey = hasPendingSubmission
      ? `submission:${submission.submission_id}`
      : `lesson:${activity.id}`;
    if (completedTracingSubmissionRef.current === completionKey) return;
    completedTracingSubmissionRef.current = completionKey;
    onComplete?.();
  }, [activity.id, activityData?.activity_type, completed, lessonTracingSubmitted, submission, onComplete]);

  const fetchSubmission = async () => {
    try {
      setLoading(true);
      setSubmissionError('');
      // Child-scoped endpoint returns this student's own submission state.
      const response = await axiosClient.get(`/child/activities/${activity.id}`);
      const a = response.data.activity;
      if (a) setActivityData(a);
      const isTracing = ['letter_tracing', 'number_tracing'].includes(a?.activity_type);
      const lockKey = isTracing ? tracingLessonLockKey(a?.lesson_id) : null;
      let browserHasSubmission = false;
      try {
        browserHasSubmission = Boolean(lockKey && window.localStorage.getItem(lockKey) === 'submitted');
        if (a?.submission_id && lockKey) window.localStorage.setItem(lockKey, 'submitted');
      } catch {
        // The server remains the authoritative lock when browser storage is unavailable.
      }
      setTracingAlreadySubmitted(Boolean(a?.lesson_tracing_submission_id || browserHasSubmission || (isTracing && a?.submission_id)));
      setSubmission(a && a.submission_id ? a : null);
    } catch (err) {
      setSubmissionError(err.response?.data?.error || 'We could not load your activity progress.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-5xl animate-spin">⚙️</div>
      </div>
    );
  }

  if (submissionError) {
    return (
      <div role="alert" className="rounded-3xl border-2 border-rose-200 bg-rose-50 p-8 text-center">
        <div className="text-5xl" aria-hidden="true">🧭</div>
        <p className="mt-3 font-bold text-rose-800">{submissionError}</p>
        <button
          type="button"
          onClick={fetchSubmission}
          className="mt-4 rounded-full bg-rose-600 px-6 py-3 font-black text-white hover:bg-rose-700"
        >
          Try again
        </button>
      </div>
    );
  }

  // If already submitted and graded, show results
  if (submission && submission.status === 'graded') {
    return (
      <ActivityResult
        activity={activityData}
        submission={submission}
        onRetry={() => setSubmission(null)}
      />
    );
  }

  // If submitted but pending review
  if (submission && submission.status === 'pending') {
    return (
      <div className="text-center py-12 bg-green-50 rounded-3xl border-2 border-green-200 animate-slide-up">
        <div className="text-6xl mb-4 animate-bounce">✅</div>
        <h3 className="text-2xl font-black text-green-700 mb-2">Submitted!</h3>
        <p className="text-green-600 font-medium">
          Your teacher will review your work soon.
        </p>
      </div>
    );
  }

  if (submission && submission.status === 'reviewed') {
    return (
      <div className="text-center rounded-3xl border-2 border-emerald-200 bg-emerald-50 px-6 py-10">
        <div className="mb-3 text-5xl" aria-hidden="true">✅</div>
        <h3 className="text-2xl font-black text-emerald-800">Your work has been reviewed</h3>
        {submission.feedback && <p className="mt-3 font-medium text-emerald-700">{submission.feedback}</p>}
        <p className="mt-2 text-sm font-semibold text-emerald-700">This tracing has already been submitted.</p>
      </div>
    );
  }

  const isTracingActivity = ['letter_tracing', 'number_tracing'].includes(activityData?.activity_type);
  if (isTracingActivity && (completed || tracingAlreadySubmitted || lessonTracingSubmitted)) {
    return (
      <div className="text-center rounded-3xl border-2 border-emerald-200 bg-emerald-50 px-6 py-10">
        <div className="mb-3 text-5xl" aria-hidden="true">✅</div>
        <h3 className="text-2xl font-black text-emerald-800">Tracing complete</h3>
        <p className="mt-2 font-semibold text-emerald-700">This tracing has already been submitted to your teacher.</p>
      </div>
    );
  }

  // Show the appropriate activity player based on type
  return (
    <div className="space-y-6">
      <ActivityTypePlayer
        activity={activityData || activity}
        onSubmit={onComplete}
        fetchSubmission={fetchSubmission}
      />
    </div>
  );
}

function activityIcon(type) {
  const icons = {
    drag_and_drop: '🎯', multiple_choice: '✅', true_false: '⭕',
    fill_in_the_blank: '📝', matching: '🧩', writing: '✏️',
    drawing: '🎨', coloring: '🖍️', reading: '📖', story_reading: '📚',
    speaking: '🗣️', pronunciation: '🎤', listening: '👂', counting: '🔢',
    vocabulary_practice: '📚', worksheet: '📄', letter_tracing: '🔤',
    number_tracing: '✍️', puzzle: '🧩',
  };
  return icons[type] || '🌟';
}

// ============================================
// ACTIVITY TYPE ROUTER
// ============================================
function ActivityTypePlayer({ activity, onSubmit }) {
  const { activity_type, activity_config } = activity;

  switch (activity_type) {
    case 'drag_and_drop':
      if (['sentence_building', 'text_arranging'].includes(activity_config?.activity_mode)) {
        return <SentenceBuildingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
      }
      return <DragAndDropPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'multiple_choice':
      return <MultipleChoicePlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'true_false':
      return <TrueFalsePlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'fill_in_the_blank':
      return <FillInBlankPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'matching':
      return <MatchingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'writing':
      if (['name_writing', 'guided_writing'].includes(activity_config?.activity_mode)) {
        return <NameWritingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
      }
      return <WritingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'drawing':
    case 'coloring':
      return <DrawingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'reading':
    case 'story_reading':
      return <ReadingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'speaking':
    case 'pronunciation':
      return <SpeakingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'listening':
      return <ListeningPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'counting':
      return <CountingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'vocabulary_practice':
      return <VocabularyPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'worksheet':
      return <WorksheetPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    case 'letter_tracing':
    case 'number_tracing':
      return <TracingPlayer activity={activity} config={activity_config} onSubmit={onSubmit} />;
    
    default:
      return <GenericPlayer activity={activity} onSubmit={onSubmit} />;
  }
}

function SentenceBuildingPlayer({ activity, config, onSubmit }) {
  const arrangeUnit = config?.arrange_unit || 'word';
  const targetText = String(config?.target_text || config?.sentence || '').trim();
  const targetItems = arrangeUnit === 'character'
    ? Array.from(targetText.replace(/\s/g, ''))
    : targetText.split(/\s+/).filter(Boolean);
  const [tiles, setTiles] = useState(() => {
    const shuffled = targetItems.map((item, index) => ({ item, index }));
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.length > 1 && shuffled.every((tile, index) => tile.index === index)) shuffled.push(shuffled.shift());
    return shuffled;
  });
  const [placed, setPlaced] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const submitSentence = async () => {
    if (placed.length !== targetItems.length || saving) return;
    const answer = placed.map((tile) => tile.item).join(arrangeUnit === 'word' ? ' ' : '');
    const correct = placed.every((tile, index) => tile.index === index);
    if (!correct) {
      setFeedback('Good try! Tap the words in a different order and try again.');
      return;
    }
    setFeedback('');
    setSaving(true);
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: answer,
        score: activity.max_score,
        auto_graded: true,
      });
      setSubmitted(true);
      if (onSubmit) onSubmit();
    } catch (err) {
      alert(err.response?.data?.error || 'Your sentence could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (targetItems.length < 2) return <div role="status" className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-6 text-center font-bold text-amber-900">Your teacher is preparing this arrange activity.</div>;
  if (submitted) return <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-8 text-center"><div className="text-5xl">🎉</div><h3 className="mt-3 text-2xl font-black text-emerald-800">You arranged it correctly!</h3></div>;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-2xl bg-sky-50 p-5 text-center"><h3 className="text-xl font-black text-sky-900">🧩 Arrange {arrangeUnit === 'word' ? 'the words' : 'the letters'}</h3><p className="mt-2 font-medium text-slate-700">{activity.instructions}</p></div>
      <div className="flex min-h-20 flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-sky-300 bg-white p-4" aria-label="Your answer">
        {placed.map((tile, index) => <button type="button" key={`${tile.index}-${index}`} onClick={() => { setPlaced((current) => current.filter((_, i) => i !== index)); setTiles((current) => [...current, tile]); }} className="rounded-xl bg-indigo-600 px-4 py-2 text-lg font-black text-white">{tile.item}</button>)}
        {!placed.length && <span className="text-sm font-semibold text-slate-400">Tap the tiles in the correct order</span>}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {tiles.map((tile, index) => <button type="button" key={`${tile.index}-${index}`} onClick={() => { setPlaced((current) => [...current, tile]); setTiles((current) => current.filter((_, i) => i !== index)); }} className="rounded-xl border-2 border-amber-300 bg-amber-100 px-5 py-3 text-lg font-black text-amber-950 shadow-sm">{tile.item}</button>)}
      </div>
      {feedback && <p role="status" className="rounded-xl bg-amber-50 p-3 text-center font-bold text-amber-800">{feedback}</p>}
      <button type="button" disabled={placed.length !== targetItems.length || saving} onClick={submitSentence} className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 py-4 text-lg font-black text-white disabled:opacity-50">{saving ? 'Saving…' : 'Check my sentence ✨'}</button>
    </div>
  );
}

function NameWritingPlayer({ activity, config, onSubmit }) {
  const usesChildName = config?.writing_kind === 'name' || config?.activity_mode === 'name_writing';
  const [childName, setChildName] = useState('');
  const [loadingName, setLoadingName] = useState(usesChildName);
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!usesChildName) return undefined;
    let cancelled = false;
    setLoadingName(true);
    setNameError('');
    axiosClient.get('/child/profile')
      .then(({ data }) => {
        if (!cancelled) setChildName(String(data?.child?.full_name || '').trim());
      })
      .catch((err) => {
        if (!cancelled) setNameError(err.response?.data?.error || 'We could not load your profile name.');
      })
      .finally(() => { if (!cancelled) setLoadingName(false); });
    return () => { cancelled = true; };
  }, [usesChildName, activity.id]);

  const target = usesChildName ? childName : (config?.target_text || config?.target_name);
  if (loadingName) return <div role="status" className="rounded-2xl bg-violet-50 p-6 text-center font-bold text-violet-900">Loading your name…</div>;
  if (nameError) return <div role="alert" className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-6 text-center font-bold text-amber-900">{nameError}<button type="button" onClick={() => { setLoadingName(true); setNameError(''); axiosClient.get('/child/profile').then(({ data }) => setChildName(String(data?.child?.full_name || '').trim())).catch((err) => setNameError(err.response?.data?.error || 'We could not load your profile name.')).finally(() => setLoadingName(false)); }} className="mt-3 block w-full rounded-xl bg-amber-500 px-4 py-2 text-white">Try again</button></div>;
  if (!String(target || '').trim()) return <div role="status" className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-6 text-center font-bold text-amber-900">Your name is not saved in your student profile yet. Ask your parent or teacher to update your profile.</div>;
  return <CanvasActivityPlayer activity={activity} config={{ ...config, target_text: target, writing_kind: usesChildName ? 'name' : config?.writing_kind }} onSubmit={onSubmit} nameWriting={usesChildName} guidedWriting={config?.activity_mode === 'guided_writing'} />;
}

// ============================================
// DRAG AND DROP PLAYER
// ============================================
function normalizeDragAndDropItems(config) {
  const rawItems = Array.isArray(config?.items) ? config.items : [];

  if (rawItems.some((item) => item && typeof item === 'object')) {
    return rawItems
      .map((item, index) => ({
        ...item,
        id: item.id ?? `item-${index}`,
        draggable: String(item.draggable ?? '').trim(),
        target: String(item.target ?? '').trim(),
      }))
      .filter((item) => item.draggable && item.target);
  }

  const itemTexts = rawItems
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
  const correctOrder = Array.isArray(config?.correct_order)
    ? config.correct_order.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
  const hasValidOrder = correctOrder.length === itemTexts.length
    && correctOrder.every((item) => itemTexts.includes(item));
  const sequence = hasValidOrder ? correctOrder : itemTexts;
  const positionByItem = new Map();

  sequence.forEach((item, index) => {
    if (!positionByItem.has(item)) positionByItem.set(item, String(index + 1));
  });

  return itemTexts.map((item, index) => ({
    id: `item-${index}`,
    draggable: item,
    target: positionByItem.get(item) || String(index + 1),
  }));
}

function DragAndDropPlayer({ activity, config, onSubmit }) {
  const items = useMemo(
    () => normalizeDragAndDropItems(config),
    [config?.items, config?.correct_order]
  );
  const answerItems = useMemo(() => {
    const shuffled = items.map((item, index) => ({ item, index }));
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.length > 1 && shuffled.every((entry, index) => entry.index === index)) {
      shuffled.push(shuffled.shift());
    }
    return shuffled;
  }, [activity.id, items]);
  const [draggedItem, setDraggedItem] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);
  const [matchedPairs, setMatchedPairs] = useState(new Set());

  // Calculate the result of a math expression (e.g., "3+4" = 7)
  const calculateResult = (expression) => {
    const sanitized = String(expression || '').replace(/\s/g, '');
    const tokens = sanitized.match(/\d*\.?\d+|[()+\-*/]/g) || [];
    if (!sanitized || tokens.join('') !== sanitized) return NaN;

    let position = 0;
    const parsePrimary = () => {
      if (tokens[position] === '-') {
        position += 1;
        return -parsePrimary();
      }
      if (tokens[position] === '(') {
        position += 1;
        const value = parseExpression();
        if (tokens[position] !== ')') throw new Error('Unclosed expression');
        position += 1;
        return value;
      }
      const token = tokens[position++];
      if (!token || !/^\d*\.?\d+$/.test(token)) throw new Error('Expected a number');
      return Number(token);
    };
    const parseTerm = () => {
      let value = parsePrimary();
      while (tokens[position] === '*' || tokens[position] === '/') {
        const operator = tokens[position++];
        const right = parsePrimary();
        value = operator === '*' ? value * right : value / right;
      }
      return value;
    };
    const parseExpression = () => {
      let value = parseTerm();
      while (tokens[position] === '+' || tokens[position] === '-') {
        const operator = tokens[position++];
        const right = parseTerm();
        value = operator === '+' ? value + right : value - right;
      }
      return value;
    };

    try {
      const result = parseExpression();
      return position === tokens.length ? result : NaN;
    } catch {
      return NaN;
    }
  };

  const isMathItem = (item) => {
    const targetStr = String(item.target ?? '').trim();
    const exprSanitized = String(item.draggable ?? '').replace(/[^0-9+\-*/().]/g, '');
    return exprSanitized.length > 0 && /^-?\d+(\.\d+)?$/.test(targetStr);
  };

  const isMatchCorrect = (item, userAnswer) => {
    if (userAnswer == null || String(userAnswer).trim() === '') return false;
    if (isMathItem(item)) {
      const targetNum = Number(String(item.target).trim());
      const userResult = calculateResult(userAnswer);
      return Number.isFinite(userResult) && userResult === targetNum;
    }
    return String(userAnswer).trim().toLowerCase() === String(item.draggable ?? '').trim().toLowerCase();
  };

  const handleDragStart = (e, item) => {
    if (Object.values(answers).includes(item.draggable)) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', JSON.stringify(item));
    setDraggedItem(item);
    // Play sound effect
    playClickSound();
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const assignToTarget = (item, target) => {
    if (!item || Object.values(answers).includes(item.draggable)) return;
    setAnswers(prev => ({ ...prev, [target]: item.draggable }));
    setMatchedPairs(prev => new Set([...prev, `${item.draggable}-${target}`]));
    setDraggedItem(null);
    // Play success sound
    playSuccessSound();
  };

  const handleDrop = (e, target) => {
    e.preventDefault();
    assignToTarget(draggedItem, target);
  };

  const handleReset = (target) => {
    if (answers[target]) {
      const prevAnswer = answers[target];
      setMatchedPairs(prev => {
        const newSet = new Set(prev);
        newSet.delete(`${prevAnswer}-${target}`);
        return newSet;
      });
      setAnswers(prev => {
        const newAnswers = { ...prev };
        delete newAnswers[target];
        return newAnswers;
      });
    }
  };

  const handleSubmit = async () => {
    setSubmitted(true);

    // Calculate score for both math expressions and text/letter drag-and-drop pairs
    let correct = 0;
    items.forEach(item => {
      if (isMatchCorrect(item, answers[item.target])) {
        correct++;
      }
    });

    const score = items.length > 0 ? (correct / items.length) * activity.max_score : 0;

    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: JSON.stringify(answers),
        score: score,
        auto_graded: true
      });

      setResult({ correct, total: items.length, score });

      if (onSubmit) onSubmit();
    } catch (err) {
      console.error('Submission error:', err);
      // Check for authentication error
      if (err.response?.status === 401) {
        alert('Please log in to submit your activity');
        // Redirect to login
        window.location.href = '/login';
        return;
      }
      setSubmitted(false);
      alert(err.response?.data?.error || 'Your answers could not be saved. Please try again.');
    }
  };

  const playClickSound = () => {
    if (typeof window === 'undefined') return;
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 600;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);
    } catch (e) {
      // Audio not supported
    }
  };

  const playSuccessSound = () => {
    if (typeof window === 'undefined') return;
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 880;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.15, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.3);
    } catch (e) {
      // Audio not supported
    }
  };

  if (result) {
    return (
      <div className="text-center py-8 space-y-4 animate-slide-up">
        <div className="text-6xl animate-bounce">
          {result.correct === result.total ? '🎉' : result.correct >= result.total / 2 ? '👍' : '💪'}
        </div>
        <h3 className="text-2xl font-black text-gray-800">
          {result.correct} out of {result.total} correct!
        </h3>
        <p className="text-lg font-black text-green-600">Score: {Math.round(result.score)}/{activity.max_score}</p>
        {result.correct === result.total && (
          <p className="text-green-600 font-medium">Perfect! You got them all right! 🌟</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-2xl p-6 border-2 border-green-200 animate-gradient dark:from-slate-800 dark:to-slate-800 dark:border-slate-700">
        <h3 className="text-lg font-black text-gray-800 mb-2">🎯 Drag and Drop</h3>
        <p className="text-gray-700 font-medium">{activity.instructions || 'First calculate the number then drag and drop!'}</p>
      </div>

      {/* Vertical Matching Layout - Questions Left, Answers Right */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column - Questions (Draggable) */}
        <div className="space-y-3">
          <h4 className="text-sm font-black text-green-700 uppercase tracking-wide flex items-center gap-2">
            <span>❓</span> Questions
          </h4>
          <div className="space-y-3">
            {items.map((item, idx) => {
              const isMatched = Object.values(answers).includes(item.draggable);
              return (
                <div
                  key={idx}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onDragEnd={handleDragEnd}
                  role="button"
                  tabIndex={isMatched ? -1 : 0}
                  onClick={() => !isMatched && setDraggedItem(item)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isMatched) {
                      e.preventDefault();
                      setDraggedItem(item);
                    }
                  }}
                  className={`h-[80px] px-6 py-4 bg-gradient-to-r from-green-400 to-emerald-500 text-white font-black rounded-2xl shadow-lg cursor-move transition-all transform hover:scale-105 hover:shadow-xl flex items-center justify-center ${
                    isMatched ? 'opacity-50 cursor-not-allowed' : draggedItem === item ? 'ring-4 ring-yellow-300 animate-float' : 'animate-float'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">➕</span>
                    <span className="text-xl">{item.draggable}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column - Answers (Drop Targets) */}
        <div className="space-y-3">
          <h4 className="text-sm font-black text-green-700 uppercase tracking-wide flex items-center gap-2">
            <span>🎯</span> Answers
          </h4>
          <div className="space-y-3">
            {answerItems.map(({ item, index }) => {
              const droppedValue = answers[item.target];
              const isMatched = droppedValue !== undefined && droppedValue !== null && droppedValue !== '';
              const isCorrect = isMatched && isMatchCorrect(item, droppedValue);

              return (
                <div
                  key={index}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, item.target)}
                  onClick={() => assignToTarget(draggedItem, item.target)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && draggedItem) {
                      e.preventDefault();
                      assignToTarget(draggedItem, item.target);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Drop target ${item.target}`}
                  className={`h-[80px] rounded-2xl border-4 border-dashed flex items-center justify-between px-6 py-4 transition-all duration-300 ${
                    isMatched
                      ? isCorrect
                        ? 'bg-green-100 border-green-500 shadow-lg scale-105'
                        : 'bg-rose-100 border-rose-500'
                      : 'bg-gray-50 border-gray-300 hover:border-green-400 hover:bg-green-50'
                  }`}
                >
                  <div className="text-2xl font-black text-gray-600">{item.target}</div>

                  {isMatched ? (
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{isCorrect ? '✅' : '❌'}</span>
                      <span className="text-lg font-bold text-gray-700">{answers[item.target]}</span>
                      <button
                        onClick={() => handleReset(item.target)}
                        className="ml-2 px-3 py-1 bg-white rounded-full text-xs font-bold text-gray-600 hover:bg-gray-100 transition"
                        title="Reset"
                      >
                        ↩
                      </button>
                    </div>
                  ) : (
                    <div className="text-3xl text-gray-300 animate-pulse">?</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Connection Lines Visualization */}
      {Object.keys(answers).length > 0 && (
        <div className="bg-white rounded-2xl p-4 border-2 border-green-100">
          <h4 className="text-sm font-black text-green-700 mb-3 flex items-center gap-2">
            <span>🔗</span> Matches
          </h4>
          <div className="space-y-2">
            {items.map((item, idx) => {
              const droppedValue = answers[item.target];
              const isMatched = droppedValue !== undefined && droppedValue !== null && droppedValue !== '';
              const isCorrect = isMatched && isMatchCorrect(item, droppedValue);

              if (!isMatched) return null;

              return (
                <div
                  key={idx}
                  className={`flex items-center gap-3 px-4 py-2 rounded-xl ${
                    isCorrect ? 'bg-green-50 border-2 border-green-200' : 'bg-rose-50 border-2 border-rose-200'
                  } animate-slide-up`}
                  style={{ animationDelay: `${idx * 0.1}s` }}
                >
                  <span className="text-lg font-bold text-gray-700">{droppedValue}</span>
                  <span className="text-2xl">{isCorrect ? '✓' : '✗'}</span>
                  <span className="text-lg font-bold text-gray-700">{item.target}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <button
        onClick={handleSubmit}
        disabled={submitted || Object.keys(answers).length !== items.length}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Submit Answers
      </button>
    </div>
  );
}

// ============================================
// MULTIPLE CHOICE PLAYER
// ============================================
function MultipleChoicePlayer({ activity, config, onSubmit }) {
  const [selected, setSelected] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);

  // Check if activity is properly configured
  const question = config?.question;
  const options = config?.options || [];
  const correctAnswer = config?.correct_answer;

  if (!question || options.length < 2 || !options.includes(correctAnswer)) {
    return (
      <div className="text-center py-12 space-y-4 bg-amber-50 rounded-3xl border-2 border-amber-200 p-8">
        <div className="text-6xl">⚠️</div>
        <h3 className="text-2xl font-black text-amber-700">No Content Yet</h3>
        <p className="text-amber-600 font-medium max-w-md mx-auto">
          Your teacher hasn't added the question and options for this activity yet. 
          Please check back later!
        </p>
      </div>
    );
  }

  const handleSubmit = async () => {
    setSubmitted(true);
    
    const isCorrect = selected === config?.correct_answer;
    const score = isCorrect ? activity.max_score : 0;
    
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: selected,
        score: score,
        auto_graded: true
      });
      
      setResult({ isCorrect, score });
      if (onSubmit) onSubmit();
    } catch (err) {
      alert('Failed to submit. Please try again.');
      setSubmitted(false);
    }
  };

  if (result) {
    return (
      <div className="text-center py-8 space-y-4">
        <div className="text-6xl">{result.isCorrect ? '🎉' : '💪'}</div>
        <h3 className="text-2xl font-black text-gray-800">
          {result.isCorrect ? 'Correct!' : 'Not quite right'}
        </h3>
        <p className="text-lg font-bold text-purple-600">Score: {result.score}/{activity.max_score}</p>
        {result.isCorrect ? (
          <p className="text-green-600 font-medium">Great job! You got it right! 🌟</p>
        ) : (
          <p className="text-orange-600 font-medium">Keep trying! You'll get it next time! 💪</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-yellow-50 to-orange-50 rounded-2xl p-6 border-2 border-orange-200">
        <h3 className="text-lg font-black text-gray-800 mb-2">✅ Multiple Choice</h3>
        <p className="text-xl font-bold text-gray-800 mb-4">{config?.question || activity.instructions}</p>
      </div>

      <div className="space-y-3">
        {(config?.options || []).map((option, idx) => (
          <button
            key={idx}
            onClick={() => setSelected(option)}
            disabled={submitted}
            className={`w-full text-left p-4 rounded-2xl border-2 font-medium transition transform hover:scale-102 ${
              selected === option
                ? 'bg-purple-100 border-purple-500 text-purple-900 shadow-lg'
                : 'bg-white border-gray-300 text-gray-800 hover:border-purple-300'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                selected === option ? 'border-purple-500 bg-purple-500' : 'border-gray-400'
              }`}>
                {selected === option && <span className="text-white text-xs">✓</span>}
              </div>
              <span className="text-lg">{option}</span>
            </div>
          </button>
        ))}
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || !selected}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {selected ? '✓ Submit Answer' : 'Choose an answer first'}
      </button>
    </div>
  );
}

// ============================================
// TRUE/FALSE PLAYER
// ============================================
function TrueFalsePlayer({ activity, config, onSubmit }) {
  const [selected, setSelected] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);

  if (!config?.statement || !['true', 'false'].includes(config?.correct_answer)) {
    return (
      <div className="rounded-3xl border-2 border-amber-200 bg-amber-50 p-8 text-center">
        <div className="text-5xl" aria-hidden="true">🛠️</div>
        <h3 className="mt-3 text-xl font-black text-amber-800">This game is still being prepared</h3>
        <p className="mt-2 text-amber-700">Ask your teacher to finish setting up the statement and answer.</p>
      </div>
    );
  }

  const handleSubmit = async () => {
    setSubmitted(true);
    
    const isCorrect = selected === config?.correct_answer;
    const score = isCorrect ? activity.max_score : 0;
    
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: selected,
        score: score,
        auto_graded: true
      });
      
      setResult({ isCorrect, score });
      if (onSubmit) onSubmit();
    } catch (err) {
      alert('Failed to submit. Please try again.');
      setSubmitted(false);
    }
  };

  if (result) {
    return (
      <div className="text-center py-8 space-y-4">
        <div className="text-6xl">{result.isCorrect ? '🎉' : '💪'}</div>
        <h3 className="text-2xl font-black text-gray-800">
          {result.isCorrect ? 'Correct!' : 'Not quite right'}
        </h3>
        <p className="text-lg font-bold text-purple-600">Score: {result.score}/{activity.max_score}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-2xl p-6 border-2 border-cyan-200">
        <h3 className="text-lg font-black text-gray-800 mb-2">⭕ True or False</h3>
        <p className="text-xl font-bold text-gray-800">{config?.statement || activity.instructions}</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => setSelected('true')}
          disabled={submitted}
          className={`py-8 rounded-2xl border-4 font-black text-2xl transition transform hover:scale-105 ${
            selected === 'true'
              ? 'bg-green-100 border-green-500 text-green-800 shadow-xl'
              : 'bg-white border-gray-300 text-gray-700 hover:border-green-400'
          }`}
        >
          ✓ TRUE
        </button>
        <button
          onClick={() => setSelected('false')}
          disabled={submitted}
          className={`py-8 rounded-2xl border-4 font-black text-2xl transition transform hover:scale-105 ${
            selected === 'false'
              ? 'bg-red-100 border-red-500 text-red-800 shadow-xl'
              : 'bg-white border-gray-300 text-gray-700 hover:border-red-400'
          }`}
        >
          ✕ FALSE
        </button>
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || !selected}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {selected ? '✓ Submit Answer' : 'Choose True or False'}
      </button>
    </div>
  );
}

// ============================================
// FILL IN THE BLANK PLAYER
// ============================================
function FillInBlankPlayer({ activity, config, onSubmit }) {
  const blanks = config?.blanks || [];
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);

  const sentence = config?.sentence || activity.instructions;
  const parts = sentence.split('[____]');
  const isComplete = blanks.length > 0 &&
    parts.length === blanks.length + 1 &&
    blanks.every((blank, index) => blank?.answer && answers[index]?.trim());

  if (!isComplete && (blanks.length === 0 || parts.length !== blanks.length + 1)) {
    return (
      <div className="rounded-3xl border-2 border-amber-200 bg-amber-50 p-8 text-center">
        <div className="text-5xl" aria-hidden="true">🛠️</div>
        <h3 className="mt-3 text-xl font-black text-amber-800">This word puzzle is still being prepared</h3>
        <p className="mt-2 text-amber-700">Ask your teacher to add an answer for each blank.</p>
      </div>
    );
  }

  const handleSubmit = async () => {
    setSubmitted(true);
    
    let correct = 0;
    blanks.forEach((blank, idx) => {
      const userAnswer = (answers[idx] || '').toLowerCase().trim();
      const correctAnswer = String(blank.answer || '').toLowerCase().trim();
      const alternatives = Array.isArray(blank.alternatives)
        ? blank.alternatives.map(a => String(a).toLowerCase().trim())
        : [];
      
      if (userAnswer === correctAnswer || alternatives.includes(userAnswer)) {
        correct++;
      }
    });
    
    const score = blanks.length > 0 ? (correct / blanks.length) * activity.max_score : 0;
    
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: JSON.stringify(answers),
        score: score,
        auto_graded: true
      });
      
      setResult({ correct, total: blanks.length, score });
      if (onSubmit) onSubmit();
    } catch (err) {
      alert('Failed to submit. Please try again.');
      setSubmitted(false);
    }
  };

  if (result) {
    return (
      <div className="text-center py-8 space-y-4">
        <div className="text-6xl">
          {result.correct === result.total ? '🎉' : result.correct >= result.total / 2 ? '👍' : '💪'}
        </div>
        <h3 className="text-2xl font-black text-gray-800">
          {result.correct} out of {result.total} correct!
        </h3>
        <p className="text-lg font-bold text-purple-600">Score: {Math.round(result.score)}/{activity.max_score}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-purple-50 to-pink-50 rounded-2xl p-6 border-2 border-pink-200">
        <h3 className="text-lg font-black text-gray-800 mb-2">📝 Fill in the Blanks</h3>
        <p className="text-gray-700">{activity.instructions}</p>
      </div>

      <div className="bg-white rounded-2xl p-6 border-2 border-gray-200">
        <div className="text-lg leading-relaxed">
          {parts.map((part, idx) => (
            <span key={idx}>
              {part}
              {idx < blanks.length && (
                <input
                  type="text"
                  value={answers[idx] || ''}
                  onChange={(e) => setAnswers({ ...answers, [idx]: e.target.value })}
                  disabled={submitted}
                  className="inline-block mx-1 px-3 py-1 border-b-4 border-purple-400 bg-purple-50 rounded font-bold text-purple-700 focus:outline-none focus:border-purple-600 min-w-[120px]"
                  placeholder="____"
                />
              )}
            </span>
          ))}
        </div>
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || !isComplete}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {Object.keys(answers).length === blanks.length ? '✓ Submit Answers' : `Fill all blanks (${Object.keys(answers).length}/${blanks.length})`}
      </button>
    </div>
  );
}

// ============================================
// MATCHING PLAYER
// ============================================
function MatchingPlayer({ activity, config, onSubmit }) {
  const pairs = config?.pairs || [];
  const rightItems = useMemo(() => {
    const shuffled = pairs.map((pair) => pair.right);
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const otherIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex], shuffled[index]];
    }
    return shuffled;
  }, [pairs]);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);

  // If no pairs configured, show helpful message
  if (pairs.length === 0) {
    return (
      <div className="text-center py-12 space-y-4 bg-amber-50 rounded-3xl border-2 border-amber-200 p-8">
        <div className="text-6xl">⚠️</div>
        <h3 className="text-2xl font-black text-amber-700">No Content Yet</h3>
        <p className="text-amber-600 font-medium max-w-md mx-auto">
          Your teacher hasn't added the matching pairs for this activity yet. 
          Please check back later or let your teacher know!
        </p>
      </div>
    );
  }

  const leftItems = pairs.map(p => p.left);

  const handleMatch = (left, right) => {
    setAnswers(prev => ({ ...prev, [left]: right }));
  };

  const handleSubmit = async () => {
    setSubmitted(true);
    
    let correct = 0;
    pairs.forEach(pair => {
      if (answers[pair.left] === pair.right) {
        correct++;
      }
    });
    
    const score = pairs.length > 0 ? (correct / pairs.length) * activity.max_score : 0;
    
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: JSON.stringify(answers),
        score: score,
        auto_graded: true
      });
      
      setResult({ correct, total: pairs.length, score });
      if (onSubmit) onSubmit();
    } catch (err) {
      alert('Failed to submit. Please try again.');
      setSubmitted(false);
    }
  };

  if (result) {
    return (
      <div className="text-center py-8 space-y-4">
        <div className="text-6xl">
          {result.correct === result.total ? '🎉' : result.correct >= result.total / 2 ? '👍' : '💪'}
        </div>
        <h3 className="text-2xl font-black text-gray-800">
          {result.correct} out of {result.total} correct matches!
        </h3>
        <p className="text-lg font-bold text-purple-600">Score: {Math.round(result.score)}/{activity.max_score}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-green-50 to-teal-50 rounded-2xl p-6 border-2 border-teal-200">
        <h3 className="text-lg font-black text-gray-800 mb-2">🔗 Matching</h3>
        <p className="text-gray-700">{activity.instructions}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Left Column */}
        <div className="space-y-3">
          <h4 className="text-sm font-bold text-gray-600 uppercase">Column A</h4>
          {leftItems.map((left, idx) => (
            <div key={idx} className="bg-white rounded-xl p-4 border-2 border-gray-200 font-medium">
              <div className="flex items-center justify-between">
                <span>{left}</span>
                <span className="text-xl">→</span>
              </div>
              <select
                value={answers[left] || ''}
                onChange={(e) => handleMatch(left, e.target.value)}
                disabled={submitted}
                className="w-full mt-2 px-3 py-2 border-2 border-purple-300 rounded-lg focus:outline-none focus:border-purple-500"
              >
                <option value="">Choose match...</option>
                {rightItems.map((right, ridx) => (
                  <option
                    key={ridx}
                    value={right}
                    disabled={Object.entries(answers).some(([otherLeft, otherRight]) => otherLeft !== left && otherRight === right)}
                  >
                    {pairs.find((pair) => pair.right === right)?.emoji || ''} {right}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        {/* Right Column */}
        <div className="space-y-3">
          <h4 className="text-sm font-bold text-gray-600 uppercase">Column B</h4>
          {rightItems.map((right, idx) => (
            <div key={idx} className="bg-purple-50 rounded-xl p-4 border-2 border-purple-200 font-medium text-center">
              <span className="mr-2 text-2xl" aria-hidden="true">{pairs.find((pair) => pair.right === right)?.emoji}</span>
              {right}
            </div>
          ))}
        </div>
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || Object.keys(answers).length !== pairs.length}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {Object.keys(answers).length === pairs.length ? '✓ Submit Matches' : `Complete all matches (${Object.keys(answers).length}/${pairs.length})`}
      </button>
    </div>
  );
}

// ============================================
// WRITING PLAYER
// ============================================
function WritingPlayer({ activity, config, onSubmit }) {
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const minWords = config?.min_words || 0;
  const wordCount = text.trim().split(/\s+/).filter(w => w).length;

  const handleSubmit = async () => {
    setSubmitted(true);
    
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: text,
        score: null, // Manual grading
        auto_graded: false
      });
      
      if (onSubmit) onSubmit();
    } catch (err) {
      alert('Failed to submit. Please try again.');
      setSubmitted(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center py-8 space-y-4 bg-blue-50 rounded-3xl border-2 border-blue-200 p-8">
        <div className="text-6xl">✅</div>
        <h3 className="text-2xl font-black text-blue-700">Submitted!</h3>
        <p className="text-blue-600 font-medium">Your teacher will read and grade your writing.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-pink-50 to-purple-50 rounded-2xl p-6 border-2 border-purple-200">
        <h3 className="text-lg font-black text-gray-800 mb-2">✏️ Writing</h3>
        <p className="text-gray-700 font-medium">{config?.prompt || activity.instructions}</p>
        {minWords > 0 && (
          <p className="text-sm text-purple-600 font-bold mt-2">Minimum {minWords} words required</p>
        )}
      </div>

      <div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={submitted}
          rows={12}
          placeholder="Start writing here..."
          className="w-full px-4 py-3 border-2 border-gray-300 rounded-2xl focus:outline-none focus:border-purple-500 text-lg resize-none"
        />
        <div className="flex items-center justify-between mt-2 text-sm">
          <span className={`font-bold ${wordCount >= minWords ? 'text-green-600' : 'text-gray-500'}`}>
            {wordCount} {wordCount === 1 ? 'word' : 'words'}
          </span>
          {minWords > 0 && wordCount < minWords && (
            <span className="text-orange-600 font-medium">
              {minWords - wordCount} more needed
            </span>
          )}
        </div>
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || (minWords > 0 && wordCount < minWords)}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {wordCount >= minWords ? '✓ Submit Writing' : `Write at least ${minWords} words`}
      </button>
    </div>
  );
}

function CountingPlayer({ activity, config, onSubmit }) {
  const rawObjects = Array.isArray(config?.objects) ? config.objects : [];
  const objects = rawObjects.map(item =>
    typeof item === 'string' ? { emoji: item, word: item } : item
  ).filter(item => item && (item.emoji || item.image_url || item.word));
  const minCount = Math.max(1, Number(config?.min) || 1);
  const maxCount = Math.max(minCount, Math.min(20, Number(config?.max) || 10));
  const rounds = Math.min(10, Math.max(3, Number(config?.rounds) || 5));
  const makeTarget = () => minCount + Math.floor(Math.random() * (maxCount - minCount + 1));
  const makeObject = () => objects[Math.floor(Math.random() * objects.length)];
  const [targetCount, setTargetCount] = useState(makeTarget);
  const [countingObject, setCountingObject] = useState(makeObject);
  const [selected, setSelected] = useState('');
  const [checked, setChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [round, setRound] = useState(1);
  const options = useMemo(() => {
    const values = new Set([targetCount]);
    for (let distance = 1; values.size < 4 && distance <= 20; distance += 1) {
      if (targetCount - distance >= 1) values.add(targetCount - distance);
      if (targetCount + distance <= 20) values.add(targetCount + distance);
    }
    return [...values].sort(() => Math.random() - 0.5);
  }, [targetCount]);
  const numeral = value => config?.numeral_system === 'geez' && value <= 10
    ? ['', '፩', '፪', '፫', '፬', '፭', '፮', '፯', '፰', '፱', '፲'][value]
    : String(value);

  if (!countingObject) {
    return (
      <div className="rounded-3xl border-2 border-amber-200 bg-amber-50 p-8 text-center">
        <div className="text-5xl">🔢</div>
        <h3 className="mt-3 text-xl font-black text-amber-800">Counting activity is being prepared</h3>
        <p className="mt-2 text-amber-700">Your teacher needs to add objects before you can play.</p>
      </div>
    );
  }

  async function submitAnswer() {
    const isCorrect = Number(selected) === targetCount;
    const totalCorrect = correctCount + Number(isCorrect);
    if (round < rounds) {
      setCorrectCount(totalCorrect);
      setTargetCount(makeTarget());
      setCountingObject(makeObject());
      setSelected('');
      setChecked(false);
      setRound((current) => current + 1);
      return;
    }

    setSubmitting(true);
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: JSON.stringify({ correct: totalCorrect, total: rounds }),
        score: Math.round((totalCorrect / rounds) * (Number(activity.max_score) || 100)),
        auto_graded: true,
      });
      setResult({ correct: totalCorrect, total: rounds, score: Math.round((totalCorrect / rounds) * (Number(activity.max_score) || 100)) });
      if (onSubmit) onSubmit();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit your answer. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-8 text-center">
        <div className="text-6xl" aria-hidden="true">{result.correct === result.total ? '🏆' : '🌟'}</div>
        <h3 className="mt-3 text-2xl font-black text-emerald-800">Counting champion!</h3>
        <p className="mt-2 text-lg font-bold text-emerald-700">{result.correct} of {result.total} correct</p>
        <p className="mt-1 font-black text-amber-700">⭐ {result.score} points earned</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-full bg-amber-50 px-4 py-2 text-sm font-black text-amber-800">
        <span>🔢 Counting quest</span>
        <span>Round {round} of {rounds}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100" aria-label={`Round ${round} of ${rounds}`}>
        <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all" style={{ width: `${(round / rounds) * 100}%` }} />
      </div>
      <p className="text-center text-lg font-bold text-slate-700">
        {config?.prompt || activity.instructions || 'How many do you see?'}
      </p>
      <div className="flex min-h-40 flex-wrap items-center justify-center gap-3 rounded-2xl bg-indigo-50 p-6" aria-label={`${targetCount} ${countingObject.word || 'objects'}`}>
        {Array.from({ length: targetCount }, (_, index) => countingObject.image_url ? (
          <img key={index} src={countingObject.image_url} alt={countingObject.word || ''} className="h-12 w-12 object-contain" />
        ) : (
          <span key={index} className="text-4xl" aria-hidden="true">{countingObject.emoji || '⭐'}</span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {options.map(value => (
          <button
            key={value}
            type="button"
            aria-pressed={Number(selected) === value}
            onClick={() => setSelected(String(value))}
            disabled={checked}
            className={`rounded-2xl border-2 p-4 text-2xl font-black transition ${
              Number(selected) === value
                ? 'border-indigo-500 bg-indigo-100 text-indigo-900'
                : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300'
            }`}
          >
            {numeral(value)}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={!selected || submitting}
        onClick={() => {
          if (checked) {
            submitAnswer();
          } else {
            setChecked(true);
          }
        }}
        className="w-full rounded-2xl bg-emerald-600 py-4 text-lg font-black text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? 'Saving your stars...' : checked ? (round === rounds ? 'Finish counting quest 🏆' : 'Next round ➜') : 'Check answer'}
      </button>
      {checked && (
        <p className={`text-center text-lg font-black ${Number(selected) === targetCount ? 'text-emerald-700' : 'text-orange-700'}`}>
          {Number(selected) === targetCount ? 'Brilliant! You got it! ✨' : `There were ${numeral(targetCount)}. Keep going! 💪`}
        </p>
      )}
    </div>
  );
}

// ============================================
// GENERIC PLAYER (for upload-based activities)
// ============================================
function GenericPlayer({ activity, onSubmit }) {
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const config = activity.activity_config && typeof activity.activity_config === 'object'
    ? activity.activity_config
    : {};
  const type = activity.activity_type;
  const passage = config.text || config.story;
  const questions = Array.isArray(config.questions) ? config.questions : [];
  const words = Array.isArray(config.words) ? config.words : [];
  const rawTraceItems = config.letters || config.trace_chars || config.items ||
    config.trace_char || config.character || config.symbol || [];
  const traceItems = Array.isArray(rawTraceItems)
    ? rawTraceItems.map(item => typeof item === 'object' ? item?.base || item?.character || item?.value : item).filter(Boolean)
    : String(rawTraceItems).split(',').map(item => item.trim()).filter(Boolean);
  const audioUrl = config.audio_url || config.example_audio_url;
  const worksheetUrl = config.worksheet_url;
  const puzzleData = config.puzzle_data || config.puzzleData;

  const handleSubmit = async () => {
    setUploading(true);
    
    try {
      const formData = new FormData();
      if (file) {
        formData.append('file', file);
      }
      formData.append('submission_text', text);
      
      await axiosClient.post(`/child/activities/${activity.id}/submit`, formData);
      
      if (onSubmit) onSubmit();
      setSubmitted(true);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  if (submitted && !uploading) {
    return (
      <div className="text-center py-8 space-y-4 bg-blue-50 rounded-3xl border-2 border-blue-200 p-8">
        <div className="text-6xl">✅</div>
        <h3 className="text-2xl font-black text-blue-700">Submitted!</h3>
        <p className="text-blue-600 font-medium">Your teacher will review your work.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl p-6 border-2 border-indigo-200">
        <h3 className="text-lg font-black capitalize text-slate-800">{String(type || 'Activity').replace(/_/g, ' ')}</h3>
        <p className="mt-2 text-lg font-medium text-gray-700">{activity.instructions || config.prompt || 'Complete the activity and submit your work.'}</p>
        {(config.prompt || config.question || config.statement) && (
          <p className="mt-3 rounded-xl bg-white/80 p-3 font-semibold text-slate-800">
            {config.prompt || config.question || config.statement}
          </p>
        )}
      </div>

      {passage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h4 className="mb-2 font-bold text-slate-800">{type === 'story_reading' ? 'Read the story' : 'Reading passage'}</h4>
          <p className="whitespace-pre-wrap leading-relaxed text-slate-700">{passage}</p>
        </section>
      )}

      {questions.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h4 className="mb-2 font-bold text-slate-800">Questions</h4>
          <ol className="list-decimal space-y-2 pl-5 text-slate-700">
            {questions.map((question, index) => (
              <li key={question?.id || index}>
                {typeof question === 'string' ? question : question?.text || question?.question || ''}
              </li>
            ))}
          </ol>
        </section>
      )}

      {words.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2">
          {words.map((word, index) => (
            <div key={word?.id || index} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-bold text-slate-800">
                {typeof word === 'string' ? word : word?.word || word?.term || 'Vocabulary word'}
              </p>
              {(word?.definition || word?.meaning) && <p className="mt-1 text-sm text-slate-600">{word.definition || word.meaning}</p>}
            </div>
          ))}
        </section>
      )}

      {traceItems.length > 0 && (
        <section className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5 text-center">
          <h4 className="mb-3 font-bold text-indigo-900">Practice these characters</h4>
          <div className="flex flex-wrap justify-center gap-3">
            {traceItems.map((item, index) => <span key={`${item}-${index}`} className="text-4xl font-black text-indigo-700">{item}</span>)}
          </div>
        </section>
      )}

      {(config.example_image_url || config.template_image_url || config.template_image) && (
        <img
          src={config.example_image_url || config.template_image_url || config.template_image}
          alt="Activity example or template"
          className="mx-auto max-h-80 max-w-full rounded-xl object-contain"
        />
      )}

      {puzzleData && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h4 className="mb-2 font-bold capitalize text-amber-900">{String(config.puzzle_type || 'puzzle').replace(/_/g, ' ')}</h4>
          <p className="whitespace-pre-wrap text-slate-800">
            {typeof puzzleData === 'string' ? puzzleData : JSON.stringify(puzzleData, null, 2)}
          </p>
        </section>
      )}

      {audioUrl && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <audio src={audioUrl} controls className="w-full" />
        </div>
      )}

      {(worksheetUrl || activity.resource_url) && (
        <div className="bg-white rounded-2xl p-4 border-2 border-gray-200">
          <a
            href={worksheetUrl || activity.resource_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-purple-600 hover:text-purple-800 font-bold"
          >
            📄 Download Activity File
          </a>
        </div>
      )}

      {activity.requires_upload && (
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">
            {type === 'speaking' || type === 'pronunciation' ? 'Upload your recording:' : 'Upload your work:'}
          </label>
          <input
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            accept={type === 'speaking' || type === 'pronunciation' ? 'audio/*' : 'image/*,audio/*,application/pdf'}
            className="w-full px-4 py-3 border-2 border-gray-300 rounded-2xl"
          />
        </div>
      )}

      <div>
        <label className="block text-sm font-bold text-gray-700 mb-2">Your Answer/Notes:</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder="Write your answer here..."
          className="w-full px-4 py-3 border-2 border-gray-300 rounded-2xl focus:outline-none focus:border-purple-500"
        />
      </div>

      <button
        onClick={handleSubmit}
        disabled={submitted || uploading || (activity.requires_upload ? !file : !text.trim())}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {uploading ? 'Uploading...' : '✓ Submit Work'}
      </button>
    </div>
  );
}

const ReadingPlayer = GenericPlayer;
const SpeakingPlayer = GenericPlayer;
const ListeningPlayer = GenericPlayer;
const WorksheetPlayer = GenericPlayer;

function VocabularyPlayer({ activity, config, onSubmit }) {
  const words = Array.isArray(config?.words) ? config.words.filter((item) => item?.word && item?.definition) : [];
  const [index, setIndex] = useState(0);
  const [showMeaning, setShowMeaning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);

  const finishPractice = async () => {
    setSaving(true);
    try {
      await axiosClient.post(`/child/activities/${activity.id}/submit`, {
        submission_text: JSON.stringify({ practiced_words: words.map((item) => item.word) }),
        score: Number(activity.max_score) || 100,
        auto_graded: true,
      });
      setFinished(true);
      if (onSubmit) onSubmit();
    } catch (err) {
      alert(err.response?.data?.error || 'Could not save your practice. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (words.length === 0) {
    return <p className="rounded-2xl bg-amber-50 p-6 text-center font-bold text-amber-800">Your teacher is still preparing the vocabulary cards.</p>;
  }

  if (finished) {
    return (
      <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-8 text-center">
        <div className="text-6xl" aria-hidden="true">🏆</div>
        <h3 className="mt-3 text-2xl font-black text-emerald-800">Word explorer complete!</h3>
        <p className="mt-2 font-bold text-amber-700">⭐ {Number(activity.max_score) || 100} points earned</p>
      </div>
    );
  }

  const word = words[index];
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between rounded-full bg-sky-50 px-4 py-2 text-sm font-black text-sky-800">
        <span>📚 Word explorer</span>
        <span>Card {index + 1} of {words.length}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500 transition-all" style={{ width: `${((index + 1) / words.length) * 100}%` }} />
      </div>
      <div className="min-h-56 rounded-3xl border-2 border-sky-200 bg-gradient-to-br from-sky-50 to-violet-50 p-8 text-center shadow-sm">
        <p className="text-sm font-black uppercase tracking-wide text-sky-700">What does this word mean?</p>
        <p className="mt-6 text-4xl font-black text-slate-900">{word.word}</p>
        {showMeaning ? (
          <p className="mt-5 rounded-2xl bg-white p-4 text-xl font-bold text-violet-800">{word.definition}</p>
        ) : (
          <button type="button" onClick={() => setShowMeaning(true)} className="mt-6 rounded-full bg-sky-600 px-6 py-3 font-black text-white hover:bg-sky-700">
            Reveal meaning 💡
          </button>
        )}
      </div>
      {showMeaning && (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            if (index === words.length - 1) {
              finishPractice();
            } else {
              setIndex((current) => current + 1);
              setShowMeaning(false);
            }
          }}
          className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 py-4 text-lg font-black text-white shadow-lg disabled:opacity-50"
        >
          {saving ? 'Saving your stars...' : index === words.length - 1 ? 'Finish and earn stars 🏆' : 'I learned this! Next word ➜'}
        </button>
      )}
    </div>
  );
}

function DrawingPlayer({ activity, config, onSubmit }) {
  return <CanvasActivityPlayer activity={activity} config={config} onSubmit={onSubmit} />;
}

function TracingPlayer({ activity, config, onSubmit }) {
  return <CanvasActivityPlayer activity={activity} config={config} onSubmit={onSubmit} tracing />;
}

function CanvasActivityPlayer({ activity, config, onSubmit, tracing = false, nameWriting = false, guidedWriting = false }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const [ink, setInk] = useState('#7c3aed');
  const [hasDrawing, setHasDrawing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [awaitingReview, setAwaitingReview] = useState(false);
  const [completionPending, setCompletionPending] = useState(false);
  const [retryingCompletion, setRetryingCompletion] = useState(false);
  const writingTarget = String(config?.target_text || config?.target_name || '');
  const writingKind = config?.writing_kind || (nameWriting ? 'name' : '');
  const guidedCanvas = nameWriting || guidedWriting;
  const traceItems = tracing
    ? traceCharactersFromConfig(config).flatMap((item) => Array.from(item))
    : guidedCanvas ? Array.from(writingTarget).filter((character) => !/\s/.test(character))
    : [];
  const [traceIndex, setTraceIndex] = useState(0);
  const [traceSnapshots, setTraceSnapshots] = useState([]);
  const currentTrace = traceItems[traceIndex] || '';

  const pointFor = (event) => {
    const canvas = canvasRef.current;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height),
    };
  };

  const startDrawing = (event) => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    const point = pointFor(event);
    drawingRef.current = true;
    lastPointRef.current = point;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + 0.1, point.y + 0.1);
    context.strokeStyle = ink;
    context.lineWidth = 9;
    context.lineCap = 'round';
    context.stroke();
    setHasDrawing(true);
  };

  const continueDrawing = (event) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    const point = pointFor(event);
    context.beginPath();
    context.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    context.lineTo(point.x, point.y);
    context.strokeStyle = ink;
    context.lineWidth = 9;
    context.lineCap = 'round';
    context.stroke();
    lastPointRef.current = point;
  };

  const stopDrawing = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearDrawing = () => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const saveLessonProgress = async () => {
    if (!onSubmit) {
      setCompletionPending(false);
      return;
    }

    setRetryingCompletion(true);
    try {
      setCompletionPending((await onSubmit()) === false);
    } catch {
      setCompletionPending(true);
    } finally {
      setRetryingCompletion(false);
    }
  };

  const handleSubmit = async () => {
    if (!hasDrawing) return;
    setUploading(true);
    try {
      const blob = (tracing || guidedCanvas) && traceItems.length > 0
        ? await createTraceSheetBlob([...traceSnapshots, canvasRef.current.toDataURL('image/png')], traceItems)
        : await new Promise((resolve) => canvasRef.current.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Your drawing could not be prepared. Please try again.');
      const formData = new FormData();
      formData.append('file', blob, tracing ? 'letter-tracing-practice.png' : guidedCanvas ? 'guided-writing-practice.png' : 'activity-artwork.png');
      formData.append(
        'submission_text',
        tracing ? `Traced letters: ${traceItems.join(', ')}` : guidedCanvas ? `Practiced writing ${writingKind}: ${writingTarget}` : 'Completed the artwork.'
      );
      const { data } = await axiosClient.post(`/child/activities/${activity.id}/submit`, formData);
      if (tracing) {
        const lockKey = tracingLessonLockKey(activity.lesson_id);
        try {
          if (lockKey) window.localStorage.setItem(lockKey, 'submitted');
        } catch {
          // The server remains the authoritative lock when browser storage is unavailable.
        }
      }
      setSubmitted(true);
      if (data?.submission?.status === 'pending') {
        setAwaitingReview(true);
      }
      await saveLessonProgress();
    } catch (err) {
      alert(err.response?.data?.error || err.message || 'Could not submit your work. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  if (submitted) {
    return (
      <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50 p-8 text-center">
        <div className="text-6xl" aria-hidden="true">🎨</div>
        <h3 className="mt-3 text-2xl font-black text-emerald-800">{tracing ? 'Beautiful tracing!' : 'Beautiful work!'}</h3>
        <p className="mt-2 font-semibold text-emerald-700">
          {awaitingReview
            ? 'Your work was sent to your teacher and is waiting for review.'
            : completionPending
            ? 'Your work was saved, but lesson progress could not be updated.'
            : tracing ? 'Your traced letters have been sent to your teacher.' : 'Your teacher can see your creation now.'}
        </p>
        {awaitingReview && (
          <p className="mt-2 text-sm font-semibold text-emerald-700">You can continue to the next step now.</p>
        )}
        {completionPending && (
          <button
            type="button"
            disabled={retryingCompletion}
            onClick={saveLessonProgress}
            className="mt-4 rounded-xl bg-amber-600 px-5 py-3 font-black text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {retryingCompletion ? 'Updating progress…' : 'Try saving progress again'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-pink-50 to-violet-50 p-5 text-center">
        <h3 className="text-xl font-black text-slate-800">{tracing ? '✍️ Trace and shine!' : guidedCanvas ? `✍️ Write the ${writingKind || 'text'}!` : activity.activity_type === 'coloring' ? '🖍️ Color your picture!' : '🎨 Create your masterpiece!'}</h3>
        <p className="mt-2 font-medium text-slate-700">
          {tracing
            ? 'Look at the letter, then trace the same shape on the canvas.'
            : guidedCanvas ? activity.instructions || `Trace the ${writingKind || 'text'}, then write it on the canvas.`
            : config?.prompt || activity.instructions || 'Use your finger or mouse to create your artwork.'}
        </p>
      </div>
      {guidedCanvas && <div className="rounded-2xl bg-amber-50 p-4 text-center"><p className="text-xs font-black uppercase tracking-wide text-amber-800">{writingKind === 'name' ? 'Name to write' : writingKind === 'word' ? 'Word to write' : 'Sentence to write'}</p><p className="mt-1 break-words text-3xl font-black text-amber-950">{writingTarget}</p></div>}
      {(tracing || guidedCanvas) && currentTrace && (
        <div className="flex items-center justify-center gap-4 rounded-2xl bg-amber-50 p-4">
          <span className="text-sm font-black uppercase tracking-wide text-amber-800">{guidedCanvas ? 'Trace this character' : 'Trace this letter'}</span>
          <span className="text-5xl font-black text-amber-900" style={{ fontFamily: '"Noto Sans Ethiopic", "Abyssinica SIL", sans-serif' }}>
            {currentTrace}
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-600">
            {traceIndex + 1} / {traceItems.length}
          </span>
        </div>
      )}
      {(config?.example_image_url || config?.template_image_url || config?.template_image) && (
        <img
          src={config.example_image_url || config.template_image_url || config.template_image}
          alt="Picture to use as an example"
          className="mx-auto max-h-56 max-w-full rounded-xl object-contain"
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2" aria-label="Choose a drawing color">
          {['#7c3aed', '#ef4444', '#f59e0b', '#10b981', '#2563eb'].map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setInk(color)}
              aria-label={`Use ${color} ink`}
              aria-pressed={ink === color}
              className={`h-9 w-9 rounded-full border-4 ${ink === color ? 'border-slate-800 ring-2 ring-white' : 'border-white shadow'}`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <button type="button" onClick={clearDrawing} className="rounded-full bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200">
          Clear canvas
        </button>
      </div>
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-inner">
        {(tracing || guidedCanvas) && currentTrace && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className="select-none font-black text-slate-300/55"
              style={{ fontFamily: '"Noto Sans Ethiopic", "Abyssinica SIL", sans-serif', fontSize: 'min(42vw, 270px)', lineHeight: 1 }}
            >
              {currentTrace}
            </span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          width={800}
          height={380}
          onPointerDown={startDrawing}
          onPointerMove={continueDrawing}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          className="relative block h-64 w-full touch-none rounded-2xl border-4 border-dashed border-violet-300 bg-transparent sm:h-80"
          aria-label={tracing && currentTrace ? `Trace the letter ${currentTrace} on this canvas.` : guidedCanvas && currentTrace ? `Trace ${currentTrace} from the ${writingKind} on this canvas.` : 'Drawing canvas. Use your finger, mouse, or pen.'}
        />
      </div>
      {(tracing || guidedCanvas) && traceItems.length > 1 && (
        <p className="text-center text-sm font-semibold text-slate-600">
          {traceSnapshots.length} of {traceItems.length} characters traced
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          if ((tracing || guidedCanvas) && traceItems.length > 1 && traceIndex < traceItems.length - 1) {
            if (!hasDrawing) return;
            setTraceSnapshots((previous) => [...previous, canvasRef.current.toDataURL('image/png')]);
            const canvas = canvasRef.current;
            canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
            setHasDrawing(false);
            setTraceIndex((previous) => previous + 1);
            return;
          }
          handleSubmit();
        }}
        disabled={!hasDrawing || uploading}
        className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-4 text-lg font-black text-white shadow-lg transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {uploading
          ? tracing || guidedCanvas ? 'Saving your writing...' : 'Saving your masterpiece...'
          : (tracing || guidedCanvas) && traceItems.length > 1 && traceIndex < traceItems.length - 1
            ? `Trace next character (${traceIndex + 1}/${traceItems.length}) →`
            : tracing ? 'Send my tracing ✨' : guidedCanvas ? 'Send my writing ✨' : 'Send my masterpiece ✨'}
      </button>
    </div>
  );
}

async function createTraceSheetBlob(pages, letters) {
  const pageHeight = 420;
  const sheet = document.createElement('canvas');
  sheet.width = 800;
  sheet.height = pageHeight * pages.length;
  const context = sheet.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, sheet.width, sheet.height);

  for (let index = 0; index < pages.length; index += 1) {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = pages[index];
    });
    const top = index * pageHeight;
    context.fillStyle = '#334155';
    context.font = 'bold 28px sans-serif';
    context.fillText(`Letter ${index + 1}: ${letters[index]}`, 28, top + 34);
    context.drawImage(image, 0, top + 40, sheet.width, pageHeight - 40);
  }

  return new Promise((resolve) => sheet.toBlob(resolve, 'image/png'));
}

// ============================================
// ACTIVITY RESULT DISPLAY
// ============================================
function ActivityResult({ activity, submission, onRetry }) {
  const isTracing = ['letter_tracing', 'number_tracing'].includes(activity.activity_type);
  const canRetry = !isTracing && activity.allow_resubmission && submission.status === 'graded';

  return (
    <div className="space-y-6">
      <div className={`rounded-3xl p-8 text-center border-4 ${
        submission.score >= activity.max_score * 0.7
          ? 'bg-green-50 border-green-300'
          : 'bg-orange-50 border-orange-300'
      }`}>
        <div className="text-6xl mb-4">
          {submission.score >= activity.max_score * 0.7 ? '🎉' : '💪'}
        </div>
        <h3 className="text-2xl font-black text-gray-800 mb-2">
          {submission.score >= activity.max_score * 0.7 ? 'Great Work!' : 'Good Effort!'}
        </h3>
        <p className="text-3xl font-black text-purple-600 mb-4">
          {Math.round(submission.score)}/{activity.max_score} points
        </p>
        {submission.feedback && (
          <div className="bg-white rounded-xl p-4 mt-4 border-2 border-gray-200">
            <p className="text-sm font-bold text-gray-600 mb-1">Teacher's Feedback:</p>
            <p className="text-gray-800">{submission.feedback}</p>
          </div>
        )}
      </div>

      {canRetry && (
        <button
          onClick={onRetry}
          className="w-full py-4 bg-gradient-to-r from-blue-500 to-purple-600 text-white font-black text-lg rounded-2xl shadow-xl hover:shadow-2xl transition transform hover:scale-105"
        >
          🔄 Try Again
        </button>
      )}
    </div>
  );
}
