import { Component, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import InstructorLayout from '../../components/InstructorLayout';
import QuizBuilder from '../../components/instructor/QuizBuilder';

class QuizBuilderErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Quiz editor failed to render:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto mt-12 max-w-xl rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mb-3 text-4xl" aria-hidden="true">⚠️</div>
          <h1 className="text-xl font-black text-slate-900">The quiz editor could not open</h1>
          <p role="alert" className="mt-2 text-sm text-rose-700">
            Return to the quiz list and try again. If this continues, contact support.
          </p>
          <Link
            to="/instructor/quizzes"
            className="mt-6 inline-flex rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-amber-700"
          >
            Back to Quizzes
          </Link>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function InstructorQuizEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    axiosClient.get(`/quizzes/${id}`)
      .then(({ data }) => {
        if (active) {
          if (!data.quiz) {
            setError('Quiz not found or you do not have access to it.');
            return;
          }
          setQuiz(data.quiz);
        }
      })
      .catch(requestError => {
        if (active) {
          setError(requestError.response?.data?.error || 'Could not load this quiz.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  return (
    <InstructorLayout>
      {loading ? (
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="text-center">
            <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
            <p className="mt-4 font-medium text-slate-600">Loading quiz editor…</p>
          </div>
        </div>
      ) : error ? (
        <div className="mx-auto mt-12 max-w-xl rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mb-3 text-4xl" aria-hidden="true">⚠️</div>
          <h1 className="text-xl font-black text-slate-900">Could not load this quiz</h1>
          <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>
          <Link
            to="/instructor/quizzes"
            className="mt-6 inline-flex rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-amber-700"
          >
            Back to Quizzes
          </Link>
        </div>
      ) : (
        <QuizBuilderErrorBoundary>
          <QuizBuilder
            open
            quiz={quiz}
            lessonId={quiz.lesson_id}
            onClose={() => navigate('/instructor/quizzes')}
            onSaved={() => {}}
          />
        </QuizBuilderErrorBoundary>
      )}
    </InstructorLayout>
  );
}
