import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MdGrading,
  MdSearch,
  MdFilterList,
  MdCheckCircle,
  MdPending,
  MdRateReview,
  MdClose,
  MdPerson,
  MdAssignment,
  MdSave,
  MdOpenInNew,
  MdImage,
  MdAudiotrack,
  MdPictureAsPdf,
  MdStar,
  MdSchool,
  MdArrowForward,
  MdQuiz,
} from 'react-icons/md';
import InstructorLayout from '../../components/InstructorLayout';
import axiosClient from '../../api/axiosClient';
import { resolveFileUrl } from '../../utils/fileUrl';

const FEEDBACK_PRESETS = [
  '⭐️ Excellent work! Full marks.',
  '👏 Well done, keep learning and exploring!',
  '💡 Great effort! Practice matching each pair carefully.',
  '🌟 Fantastic job completing all questions accurately!',
  '✏️ Neat and thoughtful work, proud of you!',
];

export default function InstructorSubmissions() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [submissions, setSubmissions] = useState([]);
  const [quizResults, setQuizResults] = useState([]);
  const [quizResultsError, setQuizResultsError] = useState('');
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'reviewed'
  const [selectedCourse, setSelectedCourse] = useState('');
  const [search, setSearch] = useState('');

  // Grading modal state
  const [selectedSub, setSelectedSub] = useState(null);
  const [gradeScore, setGradeScore] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [submittingGrade, setSubmittingGrade] = useState(false);
  const [gradeError, setGradeError] = useState('');
  const [successToast, setSuccessToast] = useState('');

  useEffect(() => {
    loadCourses();
  }, []);

  useEffect(() => {
    loadSubmissions();
  }, [statusFilter, selectedCourse]);

  useEffect(() => {
    const targetId = searchParams.get('submissionId');
    if (!targetId || loading || submissions.length === 0) return;
    const match = submissions.find((s) => String(s.id) === String(targetId));
    if (match) {
      openGradeModal(match);
      setSearchParams({}, { replace: true });
    }
  }, [submissions, loading, searchParams, setSearchParams]);

  async function loadCourses() {
    try {
      const { data } = await axiosClient.get('/instructor/courses');
      setCourses(data.courses || []);
    } catch {
      // ignore
    }
  }

  async function loadSubmissions() {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter && statusFilter !== 'all') params.status = statusFilter;
      if (selectedCourse) params.course_id = selectedCourse;
      if (search.trim()) params.search = search.trim();

      const [submissionsResult, quizResultsResult] = await Promise.allSettled([
        axiosClient.get('/instructor/submissions', { params }),
        axiosClient.get('/instructor/results/quiz-results', {
          params: { limit: 100, offset: 0, ...(selectedCourse ? { course_id: selectedCourse } : {}) },
        }),
      ]);
      if (submissionsResult.status === 'rejected') throw submissionsResult.reason;
      setSubmissions(submissionsResult.value.data.submissions || []);
      if (quizResultsResult.status === 'fulfilled') {
        setQuizResults(quizResultsResult.value.data.results || []);
        setQuizResultsError('');
      } else {
        setQuizResults([]);
        setQuizResultsError(quizResultsResult.reason?.response?.data?.error || 'Quiz results could not be loaded.');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load submissions');
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(e) {
    e.preventDefault();
    loadSubmissions();
  }

  function openGradeModal(sub) {
    setSelectedSub(sub);
    setGradeScore(sub.score ?? '');
    setGradeFeedback(sub.feedback || '');
    setGradeError('');
  }

  function closeGradeModal() {
    setSelectedSub(null);
    setGradeScore('');
    setGradeFeedback('');
    setGradeError('');
  }

  async function handleGradeSubmit(status = 'graded') {
    if (!selectedSub) return;
    setGradeError('');

    const max = Number(selectedSub.max_score || 100);
    let scoreNum = undefined;

    if (status === 'graded') {
      scoreNum = Number(gradeScore);
      if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > max) {
        setGradeError(`Score must be a number between 0 and ${max}`);
        return;
      }
    }

    setSubmittingGrade(true);
    try {
      await axiosClient.put(`/submissions/${selectedSub.id}/review`, {
        status,
        score: scoreNum,
        feedback: gradeFeedback.trim() || (status === 'graded' ? 'Great work! Keep learning.' : undefined),
      });

      // Update locally
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === selectedSub.id
            ? {
                ...s,
                status,
                score: scoreNum !== undefined ? scoreNum : s.score,
                percentage: scoreNum !== undefined ? Math.round((scoreNum / max) * 100) : s.percentage,
                feedback: gradeFeedback.trim() || s.feedback,
                graded_at: new Date().toISOString(),
              }
            : s
        )
      );

      setSuccessToast(
        `Submission for ${selectedSub.student_name} ${status === 'graded' ? 'graded' : 'marked reviewed'} successfully!`
      );
      setTimeout(() => setSuccessToast(''), 3500);
      closeGradeModal();
    } catch (err) {
      setGradeError(err.response?.data?.error || 'Could not save grade');
    } finally {
      setSubmittingGrade(false);
    }
  }

  const filtered = submissions.filter((s) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      s.student_name?.toLowerCase().includes(term) ||
      s.activity_title?.toLowerCase().includes(term) ||
      s.course_title?.toLowerCase().includes(term)
    );
  });
  const filteredQuizResults = quizResults.filter((result) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return [result.student_name, result.quiz_title, result.course_title, result.lesson_title]
      .some((value) => String(value || '').toLowerCase().includes(term));
  });

  const totalCount = submissions.length;
  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const gradedCount = submissions.filter((s) => s.status === 'graded' || s.status === 'reviewed').length;

  const scoredSubs = submissions.filter((s) => s.score !== null && s.score !== undefined);
  const avgScore =
    scoredSubs.length > 0
      ? (
          scoredSubs.reduce((sum, s) => {
            const max = Number(s.max_score || 10);
            return sum + (Number(s.score) / max) * 100;
          }, 0) / scoredSubs.length
        ).toFixed(0)
      : null;

  return (
    <InstructorLayout>
      <div className="max-w-7xl mx-auto space-y-6 pb-16">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-[#0f2357] via-[#173b8f] to-[#1d4ed8] rounded-3xl p-6 sm:p-7 text-white shadow-lg relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-white text-xs font-extrabold inline-flex items-center gap-1.5 mb-2">
                <MdGrading />
                <span>Grading Center</span>
              </span>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Submissions & Grading Queue
              </h1>
              <p className="text-indigo-100 text-xs sm:text-sm mt-1 max-w-xl leading-relaxed">
                Review young learners' completed exercises, assess drawings and practice activities, and return scores & encouragement.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs ${
                  pendingCount > 0
                    ? 'bg-rose-500 text-white animate-pulse shadow-md'
                    : 'bg-emerald-500/80 text-white'
                }`}
              >
                <MdPending /> {pendingCount} Pending Reviews
              </span>
            </div>
          </div>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-bold flex items-center justify-between shadow-sm animate-fade-in">
            <div className="flex items-center gap-2">
              <MdCheckCircle className="text-base text-emerald-600" />
              <span>{successToast}</span>
            </div>
            <button onClick={() => setSuccessToast('')} className="text-emerald-600 hover:text-emerald-800 text-sm">
              <MdClose />
            </button>
          </div>
        )}

        {/* 4 Summary Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl shrink-0">
              <MdGrading />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Loaded Submissions</p>
              <p className="text-xl font-extrabold text-slate-900">{totalCount}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${
                pendingCount > 0 ? 'bg-rose-50 text-rose-600 animate-pulse' : 'bg-slate-100 text-slate-400'
              }`}
            >
              <MdPending />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Needs Review</p>
              <p className="text-xl font-extrabold text-slate-900">{pendingCount}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl shrink-0">
              <MdCheckCircle />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Graded Work</p>
              <p className="text-xl font-extrabold text-slate-900">{gradedCount}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl shrink-0">
              <MdStar />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Average Performance</p>
              <p className="text-xl font-extrabold text-slate-900">
                {avgScore !== null ? `${avgScore}%` : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Filter Bar with Status Tabs & Course Dropdown */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          {/* Status Tabs */}
          <div className="flex border-b border-slate-100 pb-3 gap-2 overflow-x-auto">
            {[
              { id: 'all', label: 'All Submissions' },
              { id: 'pending', label: 'Needs Grading' },
              { id: 'reviewed', label: 'Graded & Reviewed' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearch} className="flex flex-col md:flex-row gap-3 pt-1">
            <div className="relative flex-1">
              <MdSearch className="absolute left-3.5 top-3 text-slate-400 text-lg" />
              <input
                type="text"
                placeholder="Search by student name or activity..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <select
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 bg-white font-medium text-slate-700 min-w-[180px]"
              >
                <option value="">All Assigned Courses</option>
                {courses.map((c) => (
                  <option key={c.course_id} value={c.course_id}>
                    {c.course_title}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold text-xs transition"
              >
                Search
              </button>
            </div>
          </form>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs font-bold text-rose-700 flex items-center justify-between">
            <span>⚠️ {error}</span>
            <button onClick={loadSubmissions} className="underline text-xs">
              Retry
            </button>
          </div>
        )}

        {/* Quiz results are auto-graded and appear alongside activity submissions. */}
        {!loading && (
          <section className="space-y-3 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MdQuiz className="text-xl text-indigo-600" />
                <h2 className="text-lg font-extrabold text-slate-900">Quiz Results</h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                  {filteredQuizResults.length} attempts
                </span>
              </div>
              <p className="text-xs text-slate-500">Auto-graded quiz attempts and scores</p>
            </div>

            {quizResultsError ? (
              <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">{quizResultsError}</p>
            ) : filteredQuizResults.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No quiz attempts match the current course or search.</p>
            ) : (
              <div className="space-y-2">
                {filteredQuizResults.map((result) => (
                  <article key={result.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-lg text-indigo-700">
                        <MdPerson />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-extrabold text-slate-900">{result.student_name}</p>
                          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-100">
                            Attempt {result.attempt_number} of {result.attempt_count}
                          </span>
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${result.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                            {result.passed ? 'Passed' : 'Needs practice'}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-indigo-700">{result.quiz_title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {result.course_title}{result.lesson_title ? ` · ${result.lesson_title}` : ''} · {new Date(result.submitted_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 rounded-xl bg-white px-4 py-2 text-left ring-1 ring-slate-200 sm:text-right">
                      <p className="text-lg font-black text-slate-900">{Number(result.score)} / {Number(result.total_points)}</p>
                      <p className="text-xs font-bold text-slate-500">{Math.round(Number(result.percentage) || 0)}% score</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Submissions List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 bg-slate-200/60 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200/80 p-12 text-center shadow-sm">
            <div className="text-5xl mb-3">
              {statusFilter === 'pending' ? '🎉' : '📋'}
            </div>
            <h3 className="text-lg font-bold text-slate-800">
              {statusFilter === 'pending'
                ? 'All caught up! No submissions need grading.'
                : 'No Submissions Found'}
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {statusFilter === 'pending'
                ? 'Check back later when students submit their homework, drawings, and activities.'
                : 'No student work matches the current filter or search criteria.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((sub) => {
              const isPending = sub.status === 'pending';
              const max = Number(sub.max_score || 10);
              const scoreVal = sub.score !== null && sub.score !== undefined ? Number(sub.score) : null;
              const percentage =
                sub.percentage !== null && sub.percentage !== undefined
                  ? sub.percentage
                  : scoreVal !== null
                  ? Math.round((scoreVal / max) * 100)
                  : null;

              // Parse interactive submission JSON if present
              let parsedJson = null;
              if (sub.submission_text) {
                const trimmed = sub.submission_text.trim();
                if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
                  try {
                    parsedJson = JSON.parse(trimmed);
                  } catch {
                    parsedJson = null;
                  }
                }
              }

              return (
                <div
                  key={sub.id}
                  className={`bg-white rounded-2xl border p-5 shadow-sm transition-all flex flex-col md:flex-row md:items-start justify-between gap-5 ${
                    isPending
                      ? 'border-rose-200/90 hover:border-rose-300'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Left: Avatar & Info */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white font-extrabold text-xl flex items-center justify-center shrink-0 shadow-sm">
                      {sub.student_gender === 'female' ? '👧' : '👦'}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-sm">{sub.student_name}</span>
                        {sub.student_grade && (
                          <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md">
                            {sub.student_grade}
                          </span>
                        )}
                        {sub.student_section && (
                          <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md">
                            Sec {sub.student_section}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                            isPending
                              ? 'bg-rose-100 text-rose-800 animate-pulse'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isPending ? '⏳ Needs Grading' : '✓ Graded'}
                        </span>
                        <span className="text-xs text-slate-400">
                          • Submitted by {sub.submitted_by || 'student'} on{' '}
                          {new Date(sub.submitted_at).toLocaleDateString()}{' '}
                          {new Date(sub.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      {/* Activity & Course Links */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Link
                          to={`/instructor/activities/${sub.activity_id}/submissions`}
                          className="font-extrabold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1"
                          title="Open all submissions for this activity"
                        >
                          <span>🎯 {sub.activity_title}</span>
                          <MdArrowForward className="text-xs" />
                        </Link>
                        {sub.course_title && (
                          <span className="text-slate-500 font-medium">• {sub.course_title}</span>
                        )}
                        {sub.lesson_title && (
                          <span className="text-slate-400 font-normal">({sub.lesson_title})</span>
                        )}
                      </div>

                      {/* Interactive submission content */}
                      <div className="pt-0.5">
                        {parsedJson ? (
                          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-1.5">
                            {parsedJson.completed && (
                              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                                <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs">
                                  ✓
                                </span>
                                <span>Interactive Exercise Completed Successfully</span>
                              </div>
                            )}
                            {parsedJson.matches && Array.isArray(parsedJson.matches) && (
                              <div className="pt-1 flex flex-wrap gap-1.5">
                                {parsedJson.matches.map((m, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-700 font-medium text-[11px]"
                                  >
                                    {typeof m === 'object' ? `${m.left || m.a} ➔ ${m.right || m.b}` : String(m)}
                                  </span>
                                ))}
                              </div>
                            )}
                            {parsedJson.answers && (
                              <div className="text-slate-600 font-medium">
                                <span className="font-bold text-slate-700">Answers: </span>
                                {typeof parsedJson.answers === 'object'
                                  ? Object.entries(parsedJson.answers).map(([k, v]) => `${k}: ${v}`).join(', ')
                                  : String(parsedJson.answers)}
                              </div>
                            )}
                            {!parsedJson.matches && !parsedJson.answers && (
                              <p className="text-slate-500 text-[11px]">
                                Automated in-app interactive practice activity.
                              </p>
                            )}
                          </div>
                        ) : sub.submission_text ? (
                          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-700 font-medium leading-relaxed">
                            "{sub.submission_text}"
                          </div>
                        ) : null}

                        {/* File / Media Attachment */}
                        {sub.submission_url && (
                          <div className="mt-2">
                            {/\.(jpg|jpeg|png|webp|gif)$/i.test(sub.submission_url) ? (
                              <div className="space-y-1">
                                <img
                                  src={resolveFileUrl(sub.submission_url)}
                                  alt="Submission preview"
                                  className="rounded-xl border border-slate-200 max-h-44 object-cover shadow-sm"
                                />
                                <a
                                  href={resolveFileUrl(sub.submission_url)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline font-bold"
                                >
                                  <MdOpenInNew /> View full image
                                </a>
                              </div>
                            ) : /\.(mp3|wav|ogg|m4a)$/i.test(sub.submission_url) ? (
                              <div className="p-2.5 bg-indigo-50 border border-indigo-100 rounded-xl max-w-sm">
                                <p className="text-[11px] font-bold text-indigo-900 mb-1">
                                  🎧 Student Audio Recording:
                                </p>
                                <audio controls src={resolveFileUrl(sub.submission_url)} className="w-full h-8" />
                              </div>
                            ) : (
                              <a
                                href={resolveFileUrl(sub.submission_url)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition"
                              >
                                <MdOpenInNew /> View Student Attachment
                              </a>
                            )}
                          </div>
                        )}

                        {/* Feedback preview if already graded */}
                        {sub.feedback && (
                          <div className="mt-2.5 flex items-start gap-1.5 text-xs text-slate-600 bg-emerald-50/60 border border-emerald-100 rounded-xl p-2.5">
                            <span className="text-emerald-700 font-bold">💬 Feedback:</span>
                            <span className="italic">"{sub.feedback}"</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Score Display & Action Button */}
                  <div className="flex md:flex-col items-center md:items-end justify-between md:justify-start gap-3 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                    {!isPending && scoreVal !== null && (
                      <div className="text-left md:text-right">
                        <span className="text-lg font-black text-emerald-700">
                          {scoreVal} / {max}
                        </span>
                        <p className="text-[11px] text-slate-500 font-bold">
                          {percentage !== null ? `${percentage}% score` : ''}
                        </p>
                      </div>
                    )}

                    <button
                      onClick={() => openGradeModal(sub)}
                      className={`inline-flex items-center gap-1.5 font-bold px-4 py-2 rounded-xl text-xs shadow-sm transition ${
                        isPending
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
                      }`}
                    >
                      <MdRateReview className="text-sm" />
                      <span>{isPending ? 'Grade Work' : 'Edit Grade'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Review & Grading Modal */}
        {selectedSub && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">Grade Student Submission</h3>
                  <p className="text-xs text-slate-500">
                    {selectedSub.student_name} • {selectedSub.activity_title}
                  </p>
                </div>
                <button
                  onClick={closeGradeModal}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
                >
                  <MdClose className="text-lg" />
                </button>
              </div>

              {gradeError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">
                  ⚠️ {gradeError}
                </div>
              )}

              {/* Score Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    Score (out of {selectedSub.max_score || 10}) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setGradeScore(String(selectedSub.max_score || 10))}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Give Full Marks ({selectedSub.max_score || 10})
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max={selectedSub.max_score || 10}
                    step="0.5"
                    value={gradeScore}
                    onChange={(e) => setGradeScore(e.target.value)}
                    placeholder={`0 - ${selectedSub.max_score || 10}`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-xs font-bold text-slate-400">/ {selectedSub.max_score || 10}</span>
                </div>
              </div>

              {/* Quick Feedback Presets */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Quick Feedback Suggestions</label>
                <div className="flex flex-wrap gap-1.5">
                  {FEEDBACK_PRESETS.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setGradeFeedback(preset)}
                      className="text-[11px] font-medium px-2.5 py-1 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-lg text-slate-600 transition text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Feedback Textarea */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Instructor Feedback & Encouragement</label>
                <textarea
                  rows={3}
                  value={gradeFeedback}
                  onChange={(e) => setGradeFeedback(e.target.value)}
                  placeholder="Share constructive feedback or encouragement with the child and their parent..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeGradeModal}
                  disabled={submittingGrade}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submittingGrade}
                  onClick={() => handleGradeSubmit('reviewed')}
                  className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                >
                  Mark Reviewed (No Score)
                </button>
                <button
                  type="button"
                  disabled={submittingGrade}
                  onClick={() => handleGradeSubmit('graded')}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md transition flex items-center gap-1.5 disabled:opacity-60"
                >
                  <MdSave />
                  <span>{submittingGrade ? 'Saving...' : 'Save Grade'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </InstructorLayout>
  );
}
