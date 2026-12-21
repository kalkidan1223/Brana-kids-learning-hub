import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  MdArrowBack,
  MdGrading,
  MdCheckCircle,
  MdPending,
  MdRateReview,
  MdSearch,
  MdClose,
  MdPerson,
  MdOpenInNew,
  MdSave,
  MdExtension,
  MdSchool,
  MdAccessTime,
  MdStar,
  MdFilterList,
} from 'react-icons/md';
import InstructorLayout from '../../components/InstructorLayout';
import axiosClient from '../../api/axiosClient';
import { resolveFileUrl } from '../../utils/fileUrl';

const ACTIVITY_TYPE_EMOJIS = {
  letter_tracing: '🔤',
  counting: '🔢',
  matching: '🔗',
  multiple_choice: '✅',
  true_false: '⭕',
  fill_in_the_blank: '📝',
  writing: '✏️',
  drawing: '🎨',
  coloring: '🖍️',
  reading: '📖',
  speaking: '🗣️',
  listening: '👂',
  worksheet: '📄',
  vocabulary_practice: '📚',
};

const FEEDBACK_PRESETS = [
  '⭐️ Excellent work! Full marks.',
  '👏 Well done, keep learning and exploring!',
  '💡 Great effort! Practice matching each pair carefully.',
  '🌟 Fantastic job completing all questions accurately!',
  '✏️ Neat and thoughtful work, proud of you!',
];

export default function InstructorActivitySubmissions() {
  const { id } = useParams();
  const [activity, setActivity] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Grading Modal State
  const [selectedSub, setSelectedSub] = useState(null);
  const [scoreInput, setScoreInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);
  const [gradeError, setGradeError] = useState('');
  const [successToast, setSuccessToast] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [actRes, subsRes] = await Promise.all([
        axiosClient.get(`/activities/${id}`),
        axiosClient.get(`/activities/${id}/submissions`),
      ]);
      setActivity(actRes.data.activity);
      setSubmissions(subsRes.data.submissions || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load activity submissions');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [id]);

  function openGradeModal(sub) {
    setSelectedSub(sub);
    setScoreInput(sub.score ?? '');
    setFeedbackInput(sub.feedback || '');
    setGradeError('');
  }

  function closeGradeModal() {
    setSelectedSub(null);
    setScoreInput('');
    setFeedbackInput('');
    setGradeError('');
  }

  async function handleGradeSubmit(status = 'graded') {
    if (!selectedSub || !activity) return;
    setGradeError('');

    const max = Number(activity.max_score || 100);
    let finalScore = undefined;

    if (status === 'graded') {
      const num = Number(scoreInput);
      if (isNaN(num) || num < 0 || num > max) {
        setGradeError(`Please enter a valid score between 0 and ${max}`);
        return;
      }
      finalScore = num;
    }

    setSavingGrade(true);
    try {
      await axiosClient.put(`/submissions/${selectedSub.id}/review`, {
        status,
        score: finalScore,
        feedback: feedbackInput.trim() || (status === 'graded' ? 'Great work! Keep learning.' : undefined),
      });

      // Update local state
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === selectedSub.id
            ? {
                ...s,
                status,
                score: finalScore !== undefined ? finalScore : s.score,
                feedback: feedbackInput.trim() || s.feedback,
                reviewed_at: new Date().toISOString(),
              }
            : s
        )
      );

      setSuccessToast(`Submission for ${selectedSub.student_name} ${status === 'graded' ? 'graded' : 'marked reviewed'} successfully!`);
      setTimeout(() => setSuccessToast(''), 3500);
      closeGradeModal();
    } catch (err) {
      setGradeError(err.response?.data?.error || 'Failed to update submission');
    } finally {
      setSavingGrade(false);
    }
  }

  // Filtered submissions
  const filtered = submissions.filter((s) => {
    if (statusFilter === 'pending' && s.status !== 'pending') return false;
    if (statusFilter === 'graded' && s.status !== 'graded' && s.status !== 'reviewed') return false;
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return s.student_name?.toLowerCase().includes(term);
  });

  const totalCount = submissions.length;
  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const gradedCount = submissions.filter((s) => s.status === 'graded' || s.status === 'reviewed').length;
  const maxScore = Number(activity?.max_score || 10);
  const avgScore =
    gradedCount > 0
      ? (
          submissions
            .filter((s) => s.score !== null && s.score !== undefined)
            .reduce((sum, s) => sum + Number(s.score), 0) / (gradedCount || 1)
        ).toFixed(1)
      : null;

  return (
    <InstructorLayout>
      <div className="max-w-7xl mx-auto space-y-6 pb-16">
        {/* Top Breadcrumb & Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Link to="/instructor/dashboard" className="hover:text-indigo-600 transition">
              Dashboard
            </Link>
            <span>/</span>
            <Link to="/instructor/activities" className="hover:text-indigo-600 transition">
              Activities & Practice
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-bold truncate max-w-xs sm:max-w-md">
              {activity?.title || 'Activity Submissions'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={activity?.lesson_id ? `/instructor/lessons/${activity.lesson_id}` : '/instructor/activities'}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition shadow-sm"
            >
              <MdArrowBack /> Back to Activities
            </Link>
            <Link
              to="/instructor/submissions"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-50 border border-indigo-100 text-indigo-700 hover:bg-indigo-100 rounded-xl text-xs font-bold transition"
            >
              <MdGrading /> Global Grading Queue
            </Link>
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

        {/* Error Banner */}
        {error && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-bold flex items-center justify-between shadow-sm">
            <span>⚠️ {error}</span>
            <button onClick={loadData} className="underline text-xs">
              Retry
            </button>
          </div>
        )}

        {/* Activity Details Banner Card */}
        {activity && (
          <div className="bg-gradient-to-r from-indigo-700 via-indigo-600 to-purple-700 rounded-3xl p-6 sm:p-7 text-white shadow-xl relative overflow-hidden">
            {/* Background decorative glow */}
            <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-white text-xs font-extrabold flex items-center gap-1.5">
                    <span>{ACTIVITY_TYPE_EMOJIS[activity.activity_type] || '🎯'}</span>
                    <span className="capitalize">{activity.activity_type?.replace(/_/g, ' ') || 'Activity'}</span>
                  </span>
                  {activity.course_title && (
                    <span className="px-3 py-1 rounded-full bg-indigo-900/40 text-indigo-100 text-xs font-semibold flex items-center gap-1">
                      <MdSchool className="text-xs" /> {activity.course_title}
                    </span>
                  )}
                  {activity.lesson_title && (
                    <span className="px-3 py-1 rounded-full bg-indigo-900/40 text-indigo-100 text-xs font-semibold">
                      📖 {activity.lesson_title}
                    </span>
                  )}
                  {activity.auto_gradable && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 text-[11px] font-bold">
                      ⚡ Auto-Gradable
                    </span>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">{activity.title}</h1>

                {activity.instructions && (
                  <p className="text-indigo-100 text-xs sm:text-sm max-w-2xl leading-relaxed pt-1">
                    {activity.instructions}
                  </p>
                )}
              </div>

              {/* Max score badge */}
              <div className="shrink-0 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 text-center min-w-[140px]">
                <span className="text-xs text-indigo-200 font-semibold uppercase tracking-wider block">
                  Max Points
                </span>
                <span className="text-3xl font-black text-white">{maxScore}</span>
                <span className="text-[11px] text-indigo-200 block mt-0.5">points possible</span>
              </div>
            </div>
          </div>
        )}

        {/* 4 Summary Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl shrink-0">
              <MdGrading />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Submissions</p>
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
              <p className="text-xs font-medium text-slate-500">Average Score</p>
              <p className="text-xl font-extrabold text-slate-900">
                {avgScore !== null ? `${avgScore} / ${maxScore}` : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Status Tabs */}
            <div className="flex border-b sm:border-b-0 border-slate-100 pb-2 sm:pb-0 gap-2 overflow-x-auto">
              {[
                { id: 'all', label: `All (${totalCount})` },
                { id: 'pending', label: `Needs Grading (${pendingCount})` },
                { id: 'graded', label: `Graded (${gradedCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative min-w-[240px]">
              <MdSearch className="absolute left-3.5 top-2.5 text-slate-400 text-base" />
              <input
                type="text"
                placeholder="Search student name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Submissions List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 bg-slate-200/60 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200/80 p-12 text-center shadow-sm">
            <div className="text-4xl mb-2">{statusFilter === 'pending' ? '🎉' : '📂'}</div>
            <h3 className="text-base font-bold text-slate-800">
              {statusFilter === 'pending'
                ? 'All submissions for this activity are graded!'
                : 'No submissions found'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {statusFilter === 'pending'
                ? 'No child work is waiting for review under this activity.'
                : 'There are no student submissions matching your current search or filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((sub) => {
              const isPending = sub.status === 'pending';
              const max = Number(activity?.max_score || 10);
              const scoreVal = sub.score !== null && sub.score !== undefined ? Number(sub.score) : null;
              const percentage = scoreVal !== null ? Math.round((scoreVal / max) * 100) : null;

              // Parse submission text / interactive JSON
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
                  {/* Left: Student Info & Submission Details */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    {/* Student Avatar */}
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white font-extrabold text-xl flex items-center justify-center shrink-0 shadow-sm">
                      {sub.student_gender === 'female' ? '👧' : '👦'}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-sm">{sub.student_name}</span>
                        {sub.grade_level_name && (
                          <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md">
                            {sub.grade_level_name}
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
                          {percentage}% score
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
                  <h3 className="font-extrabold text-slate-900 text-base">Grade Student Activity</h3>
                  <p className="text-xs text-slate-500">
                    {selectedSub.student_name} • {activity?.title}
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
                    Score (out of {activity?.max_score || 10}) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setScoreInput(String(activity?.max_score || 10))}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Give Full Marks ({activity?.max_score || 10})
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max={activity?.max_score || 10}
                    step="0.5"
                    value={scoreInput}
                    onChange={(e) => setScoreInput(e.target.value)}
                    placeholder={`0 - ${activity?.max_score || 10}`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-xs font-bold text-slate-400">/ {activity?.max_score || 10}</span>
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
                      onClick={() => setFeedbackInput(preset)}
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
                  value={feedbackInput}
                  onChange={(e) => setFeedbackInput(e.target.value)}
                  placeholder="Share constructive feedback or encouragement with the child and their parent..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeGradeModal}
                  disabled={savingGrade}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingGrade}
                  onClick={() => handleGradeSubmit('reviewed')}
                  className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                >
                  Mark Reviewed (No Score)
                </button>
                <button
                  type="button"
                  disabled={savingGrade}
                  onClick={() => handleGradeSubmit('graded')}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md transition flex items-center gap-1.5 disabled:opacity-60"
                >
                  <MdSave />
                  <span>{savingGrade ? 'Saving...' : 'Save Grade'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </InstructorLayout>
  );
}
