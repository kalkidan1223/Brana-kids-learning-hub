import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MdSchool, MdPeople, MdMenuBook, MdLibraryBooks,
  MdArrowForward, MdAutoStories, MdExtension, MdQuiz,
  MdGrading, MdTrendingUp, MdCheckCircle, MdChildCare, MdCampaign
} from 'react-icons/md';
import InstructorLayout from '../../components/InstructorLayout';
import axiosClient from '../../api/axiosClient';
import { useAuth } from '../../context/AuthContext';

const QUICK_ACTIONS = [
  {
    label: 'Browse Lessons',
    to: '/instructor/lessons',
    icon: MdAutoStories,
    pill: 'bg-blue-50 hover:bg-blue-100 text-blue-900 border-blue-200/80',
    iconClass: 'text-blue-700',
  },
  {
    label: 'Learning Materials',
    to: '/instructor/materials',
    icon: MdLibraryBooks,
    pill: 'bg-teal-50 hover:bg-teal-100 text-teal-900 border-teal-200/80',
    iconClass: 'text-teal-700',
  },
  {
    label: 'Activities',
    to: '/instructor/activities',
    icon: MdExtension,
    pill: 'bg-violet-50 hover:bg-violet-100 text-violet-900 border-violet-200/80',
    iconClass: 'text-violet-700',
  },
  {
    label: 'Quizzes',
    to: '/instructor/quizzes',
    icon: MdQuiz,
    pill: 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200/80',
    iconClass: 'text-amber-700',
  },
  {
    label: 'Student Progress Matrix',
    to: '/instructor/progress',
    icon: MdTrendingUp,
    pill: 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-200/80',
    iconClass: 'text-sky-700',
  },
];

const STAT_THEMES = {
  blue:    { text: 'text-blue-700', light: 'bg-blue-50 border-blue-100' },
  emerald: { text: 'text-emerald-700', light: 'bg-emerald-50 border-emerald-100' },
  indigo:  { text: 'text-indigo-700', light: 'bg-indigo-50 border-indigo-100' },
  teal:    { text: 'text-teal-700', light: 'bg-teal-50 border-teal-100' },
  violet:  { text: 'text-violet-700', light: 'bg-violet-50 border-violet-100' },
  amber:   { text: 'text-amber-700', light: 'bg-amber-50 border-amber-100' },
  rose:    { text: 'text-rose-700', light: 'bg-rose-50 border-rose-100' },
};

function StatCard({ icon: Icon, label, value, color, to }) {
  const theme = STAT_THEMES[color] || STAT_THEMES.blue;

  return (
    <Link
      to={to}
      className="group bg-white rounded-2xl p-3.5 border border-slate-200/90 shadow-sm hover:shadow-md hover:border-blue-300 transition-all duration-200 flex flex-col justify-between focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider leading-tight">
            {label}
          </p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
            {value ?? 0}
          </p>
        </div>
        <div className={`w-8 h-8 rounded-lg border ${theme.light} ${theme.text} flex items-center justify-center text-lg shrink-0 group-hover:scale-105 transition-transform`}>
          <Icon />
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center text-xs font-semibold text-blue-700 group-hover:text-blue-900">
        <span>Manage</span>
        <MdArrowForward className="ml-1 text-xs group-hover:translate-x-0.5 transition-transform" />
      </div>
    </Link>
  );
}

const CARD_STRIPES = [
  'from-blue-600 via-indigo-500 to-fuchsia-500',
  'from-teal-500 via-cyan-500 to-blue-600',
];

const GRADE_PILLS = [
  'bg-blue-50 text-blue-800 border-blue-200/80',
  'bg-amber-50 text-amber-800 border-amber-200/80',
];

function CourseCard({ course, index }) {
  const stripe = CARD_STRIPES[index % CARD_STRIPES.length];
  const gradePill = GRADE_PILLS[index % GRADE_PILLS.length];
  const isPublished = course.course_status === 'published' || course.course_status === 'active';

  const metrics = [
    { label: 'Students', value: course.student_count ?? 0, alert: false },
    { label: 'Lessons', value: course.lesson_count ?? 0, alert: false },
    { label: 'Activities', value: course.activity_count ?? 0, alert: false },
    { label: 'Pending', value: course.pending_count ?? 0, alert: course.pending_count > 0 },
  ];

  return (
    <div className="group bg-white rounded-2xl border border-slate-200/90 hover:border-blue-300 shadow-sm hover:shadow-lg transition-all duration-200 flex flex-col overflow-hidden">
      <div className={`h-1.5 bg-gradient-to-r ${stripe}`} />

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-slate-900 text-base leading-snug group-hover:text-blue-700 transition-colors">
              {course.course_title}
            </h3>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${gradePill}`}>
                {course.grade_level_name}
              </span>
              {course.grade && (
                <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-medium">
                  Grade {course.grade}
                </span>
              )}
              {course.section && (
                <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-medium">
                  Sec {course.section}
                </span>
              )}
            </div>
          </div>
          <span
            className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full shrink-0 border ${
              isPublished
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {course.course_status || 'active'}
          </span>
        </div>

        {course.course_description && (
          <p className="mt-3 text-xs text-slate-600 line-clamp-2 leading-relaxed">
            {course.course_description}
          </p>
        )}

        <div className="mt-4 grid grid-cols-4 gap-2 text-center pt-3 border-t border-slate-100">
          {metrics.map((m) => (
            <div key={m.label} className="bg-slate-50/90 border border-slate-100 rounded-xl p-2">
              <span className={`text-base font-bold tabular-nums ${m.alert ? 'text-rose-600' : 'text-slate-900'}`}>
                {m.value}
              </span>
              <p className="text-[11px] text-slate-600 font-medium">{m.label}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs text-slate-500 font-medium">{course.academic_year || 'Academic Year'}</span>
          <Link
            to={`/instructor/courses/${course.course_id}`}
            className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg shadow-sm transition"
          >
            Open <MdArrowForward />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function InstructorDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await axiosClient.get('/instructor/dashboard');
      setData(res);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load dashboard statistics');
    } finally {
      setLoading(false);
    }
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const summary = data?.summary || {};
  const recentSubs = data?.recent_submissions || [];
  const recentQuizzes = data?.recent_quiz_results || [];
  const prog = data?.progress_overview || {};
  const announcements = data?.announcements || [];

  const statCards = [
    { icon: MdSchool, label: 'Courses', value: summary.courses, color: 'blue', to: '/instructor/subjects' },
    { icon: MdPeople, label: 'Students', value: summary.students, color: 'emerald', to: '/instructor/students' },
    { icon: MdAutoStories, label: 'Lessons', value: summary.lessons, color: 'indigo', to: '/instructor/lessons' },
    { icon: MdLibraryBooks, label: 'Materials', value: summary.materials, color: 'teal', to: '/instructor/materials' },
    { icon: MdExtension, label: 'Activities', value: summary.activities, color: 'violet', to: '/instructor/activities' },
    { icon: MdQuiz, label: 'Quizzes', value: summary.quizzes, color: 'amber', to: '/instructor/quizzes' },
    { icon: MdGrading, label: 'Pending', value: summary.pending_submissions, color: 'rose', to: '/instructor/submissions' },
    { icon: MdTrendingUp, label: 'Avg Progress', value: `${summary.avg_score || 0}%`, color: 'emerald', to: '/instructor/progress' },
  ];

  return (
    <InstructorLayout>
      <div className="max-w-7xl mx-auto space-y-5 pb-12">
        {/* Hero Welcome Banner */}
        <section className="rounded-3xl bg-gradient-to-r from-[#0f2357] via-[#173b8f] to-[#1d4ed8] p-6 sm:p-8 text-white relative overflow-hidden shadow-lg shadow-blue-950/20">
          {/* Subtle geometric facet pattern */}
          <svg
            aria-hidden="true"
            className="absolute inset-y-0 right-0 h-full w-1/2 opacity-20 pointer-events-none"
            viewBox="0 0 400 240"
            preserveAspectRatio="none"
          >
            <polygon points="120,0 260,0 190,120" fill="#60a5fa" />
            <polygon points="260,0 400,0 320,130" fill="#93c5fd" />
            <polygon points="190,120 320,130 250,240" fill="#3b82f6" />
            <polygon points="320,130 400,60 400,240" fill="#60a5fa" />
            <polygon points="90,240 190,120 250,240" fill="#1e40af" />
          </svg>

          <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/15 text-blue-50 text-xs font-semibold backdrop-blur-md mb-2.5">
                <span>Ethiopian Primary Curriculum Hub</span> • <span>Ages 5–9</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {greeting}, {user?.full_name || 'Instructor'}! 👋
              </h2>
              <p className="mt-2 text-blue-100/95 text-sm max-w-xl leading-relaxed">
                Welcome to your teaching hub. Manage your lesson plans, create engaging activities and visual learning cards, grade student submissions, and follow your learners&apos; progress.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/instructor/subjects"
                className="bg-white text-blue-900 hover:bg-blue-50 font-bold px-4 py-2.5 rounded-xl text-sm transition shadow-md flex items-center gap-2 active:scale-[0.98]"
              >
                <MdMenuBook className="text-lg text-blue-700" /> My Courses
              </Link>
              <Link
                to="/instructor/submissions"
                className="bg-blue-500/30 hover:bg-blue-500/45 text-white font-semibold px-4 py-2.5 rounded-xl text-sm transition backdrop-blur-sm border border-white/25 flex items-center gap-2 active:scale-[0.98]"
              >
                <MdGrading className="text-lg" />
                <span>Grade Work</span>
                {summary.pending_submissions > 0 && (
                  <span className="bg-rose-500 text-white text-xs px-2 py-0.5 rounded-full font-bold">
                    {summary.pending_submissions}
                  </span>
                )}
              </Link>
              <Link
                to="/instructor/child-home"
                className="bg-white/10 hover:bg-white/20 text-white font-semibold px-4 py-2.5 rounded-xl text-sm transition backdrop-blur-sm border border-white/15 flex items-center gap-2 active:scale-[0.98]"
                title="Preview child learning space"
              >
                <MdChildCare className="text-lg" /> Child Space
              </Link>
            </div>
          </div>
        </section>

        {/* School Announcements */}
        {announcements.length > 0 && (
          <section aria-label="School Announcements" className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <span className="p-1.5 rounded-xl bg-amber-100 text-amber-800 text-lg">
                <MdCampaign />
              </span>
              <div>
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  School Announcements
                </h2>
                <p className="text-xs text-slate-600">Official administration notices and updates</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className={`bg-white rounded-2xl border p-5 shadow-sm transition hover:shadow-md flex flex-col justify-between ${
                    ann.priority === 'urgent'
                      ? 'border-rose-200 bg-rose-50/30'
                      : ann.priority === 'important'
                      ? 'border-amber-200 bg-amber-50/30'
                      : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                          ann.priority === 'urgent'
                            ? 'bg-rose-100 text-rose-800'
                            : ann.priority === 'important'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ann.priority === 'urgent' ? 'Urgent Notice' : ann.priority === 'important' ? 'Important' : 'Announcement'}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {new Date(ann.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {ann.title}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {ann.message || ann.content}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quick Actions Bar */}
        <div className="bg-white rounded-2xl px-4 py-3 border border-slate-200/90 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span>⚡ Quick Actions:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_ACTIONS.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-semibold shadow-sm transition active:scale-[0.98] ${action.pill}`}
              >
                <action.icon className={`text-base ${action.iconClass}`} />
                <span>{action.label}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* Error notice */}
        {error && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-center gap-3">
            <span className="text-lg">⚠️</span>
            <span className="flex-1">{error}</span>
            <button type="button" onClick={loadDashboard} className="font-bold underline text-xs">Retry</button>
          </div>
        )}

        {/* Key Metrics Overview */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-28 bg-slate-200/70 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
            {statCards.map((card) => (
              <StatCard key={card.label} {...card} />
            ))}
          </div>
        )}

        {/* Main 2-column layout */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column: Assigned Teaching Courses + Classroom Progress */}
          <div className="lg:col-span-2 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <MdMenuBook className="text-blue-700" /> Assigned Teaching Courses
                </h2>
                <p className="text-xs text-slate-600">Curricula assigned by school administration</p>
              </div>
              <Link to="/instructor/subjects" className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1">
                View All <MdArrowForward />
              </Link>
            </div>

            {loading ? (
              <div className="grid sm:grid-cols-2 gap-4">
                {[1, 2].map(i => <div key={i} className="h-64 bg-slate-200/70 rounded-2xl animate-pulse" />)}
              </div>
            ) : data?.courses?.length > 0 ? (
              <div className="grid sm:grid-cols-2 gap-4">
                {data.courses.map((c, idx) => (
                  <CourseCard key={c.course_id} course={c} index={idx} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 border-dashed p-8 text-center">
                <div className="text-4xl mb-2">📚</div>
                <h3 className="font-bold text-slate-900">No Courses Assigned Yet</h3>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  Your instructor profile is active, but you do not have any assigned courses yet. Contact the administrator to assign classes.
                </p>
              </div>
            )}

            {/* Classroom Progress Snapshot */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <MdTrendingUp className="text-emerald-700 text-lg" /> Classroom Progress Snapshot
                </h3>
                <Link to="/instructor/progress" className="text-xs font-semibold text-blue-700 hover:underline">
                  Full Progress Matrix →
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{prog.active_students || 0}</p>
                  <p className="text-xs text-slate-600 font-medium">Active Learners</p>
                </div>
                <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-100">
                  <p className="text-2xl font-extrabold text-emerald-800 tabular-nums">{prog.completed_students || 0}</p>
                  <p className="text-xs text-emerald-700 font-medium">Completed Lessons</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
                  <p className="text-2xl font-extrabold text-blue-800 tabular-nums">{prog.avg_progress || 0}%</p>
                  <p className="text-xs text-blue-700 font-medium">Class Average Completion</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>Classwide Mastery Rate</span>
                  <span className="tabular-nums">{prog.avg_progress || 0}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all duration-700"
                    style={{ width: `${Math.min(100, prog.avg_progress || 0)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Submissions To Grade & Recent Quiz Results */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <MdGrading className="text-rose-600 text-lg" /> Submissions To Grade
                </h3>
                <Link to="/instructor/submissions" className="text-xs font-semibold text-blue-700 hover:underline">
                  All ({summary.pending_submissions || 0})
                </Link>
              </div>

              {recentSubs.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs">
                  <MdCheckCircle className="text-3xl text-emerald-600 mx-auto mb-2" />
                  <p className="font-semibold text-slate-700">All submissions graded!</p>
                  <p className="text-slate-500 mt-0.5">No pending student work waiting for review.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 -mx-2">
                  {recentSubs.map((sub) => (
                    <div key={sub.id} className="p-2.5 hover:bg-slate-50 rounded-xl transition flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-slate-900 truncate">{sub.student_name}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              sub.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 truncate mt-0.5 font-medium">{sub.activity_title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{sub.course_title}</p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to={`/instructor/submissions?submissionId=${sub.id}&mode=grade`}
                          className="text-[11px] font-bold bg-white hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-200 hover:border-blue-300 px-2.5 py-1 rounded-lg shadow-sm transition"
                        >
                          Grade
                        </Link>
                        <Link
                          to={`/instructor/submissions?submissionId=${sub.id}&mode=view`}
                          className="text-[11px] font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-lg transition"
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <MdQuiz className="text-amber-600 text-lg" /> Recent Quiz Results
                </h3>
                <Link to="/instructor/results" className="text-xs font-semibold text-blue-700 hover:underline">
                  View Analytics →
                </Link>
              </div>

              {recentQuizzes.length === 0 ? (
                <div className="py-6 text-center text-slate-500 text-xs">
                  <p>No quiz attempts recorded yet.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 -mx-2">
                  {recentQuizzes.map((q) => (
                    <div key={q.id} className="p-2.5 hover:bg-slate-50 rounded-xl transition flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-slate-900 truncate">{q.student_name}</p>
                        <p className="text-xs text-slate-600 truncate">{q.quiz_title}</p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${
                            q.is_passed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {q.percentage}% {q.is_passed ? '✓' : '✗'}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {q.score}/{q.total_points} pts
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </InstructorLayout>
  );
}
