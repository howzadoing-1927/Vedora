import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { HomeScreen } from '../../components/main/HomeScreen';
import ClassHubPage from './ClassHubPage';

const ClassDashboardPage = lazy(() => import('./ClassDashboardPage'));
const ClassHomeworkPage = lazy(() => import('./ClassHomeworkPage'));
const ClassHomeworkAttemptPage = lazy(() => import('./ClassHomeworkAttemptPage'));
const ClassResultsPage = lazy(() => import('./ClassResultsPage'));
const ClassCorrectorPage = lazy(() => import('./ClassCorrectorPage'));
const ClassSolverPage = lazy(() => import('./ClassToolPages').then((m) => ({ default: m.default })));
const ClassLibraryPage = lazy(() => import('./ClassToolPages').then((m) => ({ default: m.ClassLibraryPage })));
const ClassTestsPage = lazy(() => import('./ClassToolPages').then((m) => ({ default: m.ClassTestsPage })));
const GeneratedAssessmentScreen = lazy(() => import('../../components/main/GeneratedAssessmentScreen').then((m) => ({ default: m.GeneratedAssessmentScreen })));
const AssessmentPlayScreen = lazy(() => import('../../components/main/AssessmentPlayScreen').then((m) => ({ default: m.AssessmentPlayScreen })));
const AssessmentResultScreen = lazy(() => import('../../components/main/AssessmentResultScreen').then((m) => ({ default: m.AssessmentResultScreen })));
const CustomQuestionPaperScreen = lazy(() => import('../../components/main/CustomQuestionPaperScreen').then((m) => ({ default: m.CustomQuestionPaperScreen })));
const MockExamPlayScreen = lazy(() => import('../../components/main/MockExamPlayScreen').then((m) => ({ default: m.MockExamPlayScreen })));
const MockResultDetailScreen = lazy(() => import('../../components/main/MockResultDetailScreen').then((m) => ({ default: m.MockResultDetailScreen })));

function RouteFallback() {
  return <div className="student-class-page">Loading…</div>;
}

function LazyScreen({ children }: { children: JSX.Element }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function StudentHomeEntry() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="student-class-page">Loading…</div>;
  if (user?.role === 'STUDENT') return <ClassHubPage />;
  return <HomeScreen />;
}

function StudentGlobalRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (user?.role === 'STUDENT') return <Navigate to="/app" replace />;
  return null;
}

export function StudentClassRoutes() {
  return (
    <Routes>
      <Route index element={<LazyScreen><ClassDashboardPage /></LazyScreen>} />
      <Route path="homework" element={<LazyScreen><ClassHomeworkPage /></LazyScreen>} />
      <Route path="homework/:assignmentId/attempt" element={<LazyScreen><ClassHomeworkAttemptPage /></LazyScreen>} />
      <Route path="corrector" element={<LazyScreen><ClassCorrectorPage /></LazyScreen>} />
      <Route path="solve" element={<LazyScreen><ClassSolverPage /></LazyScreen>} />
      <Route path="notes" element={<LazyScreen><ClassLibraryPage /></LazyScreen>} />
      <Route path="results" element={<LazyScreen><ClassResultsPage /></LazyScreen>} />
      <Route path="mocks" element={<LazyScreen><ClassTestsPage /></LazyScreen>} />
      <Route path="mocks/generated" element={<LazyScreen><GeneratedAssessmentScreen /></LazyScreen>} />
      <Route path="mocks/play-assessment/:sessionId" element={<LazyScreen><AssessmentPlayScreen /></LazyScreen>} />
      <Route path="mocks/assessment-result/:sessionId" element={<LazyScreen><AssessmentResultScreen /></LazyScreen>} />
      <Route path="mocks/custom-paper" element={<LazyScreen><CustomQuestionPaperScreen /></LazyScreen>} />
      <Route path="mocks/play/:resultId" element={<LazyScreen><MockExamPlayScreen /></LazyScreen>} />
      <Route path="mocks/result/:resultId" element={<LazyScreen><MockResultDetailScreen /></LazyScreen>} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  );
}

export { StudentHomeEntry, StudentGlobalRedirect };
