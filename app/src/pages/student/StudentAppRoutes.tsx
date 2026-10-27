import { useQuery } from '@tanstack/react-query';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { fetchMe } from '../../lib/queries';
import { HomeScreen } from '../../components/main/HomeScreen';
import ClassHubPage from './ClassHubPage';
import ClassDashboardPage from './ClassDashboardPage';
import ClassHomeworkPage from './ClassHomeworkPage';
import ClassHomeworkAttemptPage from './ClassHomeworkAttemptPage';
import ClassResultsPage from './ClassResultsPage';
import { StudentLearningReflectionPage } from '../../components/student/StudentLearningReflectionPage';
import { ClassLibraryPage } from './ClassToolPages';
import { VEDORA_CLASSROOM_ID } from '../../lib/student-onboarding';
import VedoraClassroomPage from './VedoraClassroomPage';

function StudentHomeEntry() {
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  if (me.isLoading) return <div className="student-class-page">Loading…</div>;
  if (me.data?.adminConsoleAccess) return <Navigate to="/app/admin/review" replace />;
  if (me.data?.role === 'STUDENT') return <ClassHubPage />;
  return <HomeScreen />;
}

export function StudentClassRoutes() {
  const { classId = '' } = useParams();
  if (classId === VEDORA_CLASSROOM_ID) {
    return (
      <Routes>
        <Route index element={<VedoraClassroomPage />} />
        <Route path=":subject" element={<VedoraClassroomPage />} />
        <Route path="*" element={<Navigate to="." replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route index element={<ClassDashboardPage />} />
      <Route path="homework" element={<ClassHomeworkPage />} />
      <Route path="homework/:assignmentId/attempt" element={<ClassHomeworkAttemptPage />} />
      <Route path="homework/:assignmentId/reflection" element={<StudentLearningReflectionPage />} />
      <Route path="corrector" element={<Navigate to=".." replace />} />
      <Route path="solve" element={<Navigate to=".." replace />} />
      <Route path="notes" element={<ClassLibraryPage />} />
      <Route path="results" element={<ClassResultsPage />} />
      <Route path="mocks/*" element={<Navigate to="." replace />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  );
}

export { StudentHomeEntry };
