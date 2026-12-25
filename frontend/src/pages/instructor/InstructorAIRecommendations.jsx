import { useEffect, useState } from 'react';
import { MdCheckCircle, MdClose, MdRefresh, MdSmartToy } from 'react-icons/md';
import InstructorLayout from '../../components/InstructorLayout';
import axiosClient from '../../api/axiosClient';

function percent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${Math.round(number * 100)}%` : 'Not available';
}

export default function InstructorAIRecommendations() {
  const [recommendations, setRecommendations] = useState([]);
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [selectedLessons, setSelectedLessons] = useState({});
  const [drafts, setDrafts] = useState({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [{ data: queue }, { data: courseData }] = await Promise.all([
        axiosClient.get('/instructor/ai-recommendations/review'),
        axiosClient.get('/instructor/courses'),
      ]);
      setRecommendations(queue.recommendations || []);
      setCourses(courseData.courses || []);
      setCourseId(current => current || String(courseData.courses?.[0]?.course_id || courseData.courses?.[0]?.id || ''));
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load recommendations for review.');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function review(item, action) {
    setBusyId(item.id);
    setNotice('');
    setError('');
    try {
      const { data } = await axiosClient.post(`/instructor/ai-recommendations/${item.id}/review`, {
        action,
        lesson_id: selectedLessons[item.id] || item.lesson_id || null,
        approve_external: action === 'approve' && !selectedLessons[item.id] && !item.lesson_id,
        suggested_content: drafts[item.id],
      });
      setNotice(action === 'edit'
        ? `Draft saved for ${data.reviewed_count} recommendation${data.reviewed_count === 1 ? '' : 's'}.`
        : action === 'approve'
        ? `${data.reviewed_count} recommendation${data.reviewed_count === 1 ? '' : 's'} approved and assigned.`
        : `${data.reviewed_count} recommendation${data.reviewed_count === 1 ? '' : 's'} declined.`);
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'The review could not be saved.');
    } finally { setBusyId(null); }
  }

  async function analyzeClass() {
    if (!courseId) return;
    setBusyId('class');
    setNotice('');
    setError('');
    try {
      const { data } = await axiosClient.post(`/instructor/ai-recommendations/analyze-class/${courseId}`);
      setNotice(data.created_recommendations
        ? `${data.created_recommendations} class-wide recommendations are ready for your review.`
        : 'No class-wide weakness met the evidence criteria, or there is no matching published lesson yet.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Class results could not be analyzed.');
    } finally { setBusyId(null); }
  }

  return (
    <InstructorLayout>
      <div className="mx-auto max-w-6xl space-y-6 pb-12">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900"><MdSmartToy className="text-indigo-600" /> Learning Recommendations</h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">Review score evidence and matching published lessons before anything is assigned to a student.</p>
          </div>
          <button onClick={load} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold text-slate-700"><MdRefresh /> Refresh</button>
        </header>

        <section className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5">
          <h2 className="font-bold text-slate-900">Check for a class-wide skill gap</h2>
          <p className="mt-1 text-sm text-slate-600">Requires at least 5 assessed students, 2 graded attempts per student, and at least 40% of assessed students below 60%. Recommendations are limited to students below the threshold.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={courseId} onChange={event => setCourseId(event.target.value)} className="min-w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {courses.map(course => <option key={course.course_id || course.id} value={course.course_id || course.id}>{course.course_title || course.title}</option>)}
            </select>
            <button disabled={!courseId || busyId === 'class'} onClick={analyzeClass} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busyId === 'class' ? 'Checking…' : 'Analyze class results'}</button>
          </div>
        </section>

        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <section className="space-y-4">
          <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Waiting for review</h2><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">{recommendations.length}</span></div>
          {loading ? <p className="rounded-xl bg-white p-8 text-center text-slate-500">Loading review queue…</p>
            : !recommendations.length ? <p className="rounded-xl border border-dashed bg-white p-8 text-center text-slate-500">No recommendations need review. Individual recommendations are generated from assessed student results.</p>
              : recommendations.map(item => {
                const evidence = item.evidence || {};
                return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold uppercase text-amber-900">{item.recommendation_scope === 'class_wide' ? 'Class-wide' : 'Individual'}</span>
                        <span className="text-xs font-semibold text-slate-500">{item.course_title} · {item.grade_level_name}</span>
                      </div>
                      <h3 className="mt-2 text-lg font-bold text-slate-900">{item.recommendation_scope === 'class_wide' ? `${item.topic_name || evidence.topic || 'Skill'} needs class practice` : `${item.student_name}: ${item.topic_name || item.lesson_title}`}</h3>
                      <p className="mt-1 text-sm text-slate-600">{item.reason}</p>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">Suggested: {item.lesson_title || 'Create a matching lesson'}</span>
                  </div>
                  <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 sm:grid-cols-5">
                    <p><b>Skill:</b> {item.topic_name || evidence.topic || 'Not tagged'}</p>
                    <p><b>Subject / grade:</b> {item.subject_name || 'Not available'} · {item.grade_level_name}</p>
                    <p><b>Attempts:</b> {evidence.attempts ?? 'Progress only'}</p>
                    <p><b>Student score:</b> {percent(evidence.weighted_average ?? evidence.student_weighted_average)}</p>
                    <p><b>Source:</b> {item.recommendation_source || 'rule_fallback'}</p>
                    {item.recommendation_scope === 'class_wide' && <p><b>Class evidence:</b> {evidence.students_below_threshold}/{evidence.assessed_students} below 60%</p>}
                  </div>
                  {(item.suggested_content?.remedial_lesson_outline?.length > 0 || item.suggested_content?.practice_activity_ideas?.length > 0 || item.suggested_content?.verified_videos?.length > 0) && <div className="mt-3 space-y-2 rounded-xl border border-violet-100 bg-violet-50 p-3 text-sm">
                    <p className="font-bold text-violet-900">Supplementary draft for instructor review</p>
                    {item.suggested_content.remedial_lesson_outline?.map((step, index) => <p key={`step-${index}`} className="text-slate-700">{index + 1}. {step}</p>)}
                    {item.suggested_content.practice_activity_ideas?.map((idea, index) => <p key={`idea-${index}`} className="text-slate-700">Practice idea: {idea}</p>)}
                    {item.suggested_content.verified_videos?.map(video => <a key={video.video_id} href={video.url} target="_blank" rel="noreferrer" className="block font-semibold text-indigo-700 underline">Verified video: {video.title} · {video.channel}</a>)}
                  </div>}
                  <details className="mt-3 rounded-xl border border-slate-200 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">Edit the teacher draft</summary>
                    <div className="mt-3 grid gap-3">
                      <label className="text-xs font-semibold text-slate-600">Title<input value={drafts[item.id]?.title ?? item.suggested_content?.title ?? ''} onChange={event => setDrafts(state => ({ ...state, [item.id]: { ...state[item.id], title: event.target.value } }))} maxLength={160} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm" /></label>
                      <label className="text-xs font-semibold text-slate-600">Remedial lesson outline<textarea value={drafts[item.id]?.remedial_lesson_outline ?? (item.suggested_content?.remedial_lesson_outline || []).join('\n')} onChange={event => setDrafts(state => ({ ...state, [item.id]: { ...state[item.id], remedial_lesson_outline: event.target.value } }))} rows={3} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm" /></label>
                      <label className="text-xs font-semibold text-slate-600">Practice activity ideas<textarea value={drafts[item.id]?.practice_activity_ideas ?? (item.suggested_content?.practice_activity_ideas || []).join('\n')} onChange={event => setDrafts(state => ({ ...state, [item.id]: { ...state[item.id], practice_activity_ideas: event.target.value } }))} rows={3} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm" /></label>
                      <button disabled={busyId === item.id} onClick={() => review(item, 'edit')} className="justify-self-end rounded-lg border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50">Save draft edits</button>
                    </div>
                  </details>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label htmlFor={`lesson-${item.id}`} className="text-sm font-semibold text-slate-700">Published lesson</label>
                    <select id={`lesson-${item.id}`} value={selectedLessons[item.id] ?? String(item.lesson_id || '')} onChange={event => setSelectedLessons(state => ({ ...state, [item.id]: event.target.value }))} className="min-w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      <option value="">Select a matching lesson</option>
                      {(item.lesson_options || []).map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
                    </select>
                    {!item.lesson_options?.length && !item.suggested_content?.verified_videos?.length && <span className="text-xs text-amber-800">Create and publish a lesson tagged to this skill, then refresh.</span>}
                  </div>
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <button disabled={busyId === item.id} onClick={() => review(item, 'reject')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"><MdClose /> Decline</button>
                    <button disabled={busyId === item.id || (!selectedLessons[item.id] && !item.lesson_id && !item.suggested_content?.verified_videos?.length)} onClick={() => review(item, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><MdCheckCircle /> {selectedLessons[item.id] || item.lesson_id ? 'Approve and assign' : 'Approve video resource'}</button>
                  </div>
                </article>;
              })}
        </section>
      </div>
    </InstructorLayout>
  );
}
