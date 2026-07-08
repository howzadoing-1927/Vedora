import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { HubLayout } from '../components/student/HubLayout';
import { StudentAwareScreen, StudentOnlyRedirect } from './student/StudentRouteGuards';
import { StudentHomeEntry } from './student/StudentAppRoutes';
import '../styles/student-shell.css';

const AdminDraftEditorScreen = lazy(() => import('../components/admin/AdminDraftEditorScreen').then((m) => ({ default: m.AdminDraftEditorScreen })));
const AdminDraftListScreen = lazy(() => import('../components/admin/AdminDraftListScreen').then((m) => ({ default: m.AdminDraftListScreen })));
const AdminIngestScreen = lazy(() => import('../components/admin/AdminIngestScreen').then((m) => ({ default: m.AdminIngestScreen })));
const CustomQuestionPaperScreen = lazy(() => import('../components/main/CustomQuestionPaperScreen').then((m) => ({ default: m.CustomQuestionPaperScreen })));
const GeneratedAssessmentScreen = lazy(() => import('../components/main/GeneratedAssessmentScreen').then((m) => ({ default: m.GeneratedAssessmentScreen })));
const AssessmentPlayScreen = lazy(() => import('../components/main/AssessmentPlayScreen').then((m) => ({ default: m.AssessmentPlayScreen })));
const AssessmentResultScreen = lazy(() => import('../components/main/AssessmentResultScreen').then((m) => ({ default: m.AssessmentResultScreen })));
const MathHelperScreen = lazy(() => import('../components/main/MathHelperScreen').then((m) => ({ default: m.MathHelperScreen })));
const MeScreen = lazy(() => import('../components/main/MeScreen').then((m) => ({ default: m.MeScreen })));
const MockExamPlayScreen = lazy(() => import('../components/main/MockExamPlayScreen').then((m) => ({ default: m.MockExamPlayScreen })));
const MockResultDetailScreen = lazy(() => import('../components/main/MockResultDetailScreen').then((m) => ({ default: m.MockResultDetailScreen })));
const MocksScreen = lazy(() => import('../components/main/MocksScreen').then((m) => ({ default: m.MocksScreen })));
const NotesListScreen = lazy(() => import('../components/main/NotesListScreen').then((m) => ({ default: m.NotesListScreen })));
const ReportScreen = lazy(() => import('../components/main/ReportScreen').then((m) => ({ default: m.ReportScreen })));
const SettingsScreen = lazy(() => import('../components/main/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const UploadProblemScreen = lazy(() => import('../components/main/UploadProblemModal').then((m) => ({ default: m.UploadProblemScreen })));
const JoinClassPage = lazy(() => import('./JoinClassPage'));
const StudentClassRoutes = lazy(() => import('./student/StudentAppRoutes').then((m) => ({ default: m.StudentClassRoutes })));

function RouteFallback() {
  return (
    <div style={{
      minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#5C6B85', fontFamily: '"Inter", system-ui, sans-serif',
    }}>Loading…</div>
  );
}

function LazyScreen({ children }: { children: JSX.Element }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function StudentProfilePage() {
  return (
    <HubLayout>
      <MeScreen embedded />
    </HubLayout>
  );
}

function StudentSettingsPage() {
  return (
    <HubLayout>
      <SettingsScreen embedded />
    </HubLayout>
  );
}

export default function MainAppPage() {
  return (
    <div className="edvera-main-app mathema-app">
      <div className="mathema-viewport">
        <div className="mathema-workspace">
          <div className="mathema-stage">
            <Routes>
              <Route index element={<StudentHomeEntry />} />
              <Route path="classes" element={<Navigate to="/app" replace />} />
              <Route
                path="classes/:classId/*"
                element={(
                  <LazyScreen>
                    <StudentClassRoutes />
                  </LazyScreen>
                )}
              />
              <Route path="learn/*" element={<Navigate to="/app" replace />} />

              <Route
                path="notes"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><NotesListScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="corrector"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><UploadProblemScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><MocksScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/generated"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><GeneratedAssessmentScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/play-assessment/:sessionId"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><AssessmentPlayScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/assessment-result/:sessionId"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><AssessmentResultScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/custom-paper"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><CustomQuestionPaperScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="solve"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><MathHelperScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="helper"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><MathHelperScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/play/:resultId"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><MockExamPlayScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />
              <Route
                path="mocks/result/:resultId"
                element={(
                  <StudentOnlyRedirect>
                    <LazyScreen><MockResultDetailScreen /></LazyScreen>
                  </StudentOnlyRedirect>
                )}
              />

              <Route
                path="me"
                element={(
                  <StudentAwareScreen
                    fallback={<LazyScreen><MeScreen /></LazyScreen>}
                    student={<LazyScreen><StudentProfilePage /></LazyScreen>}
                  />
                )}
              />
              <Route
                path="me/settings"
                element={(
                  <StudentAwareScreen
                    fallback={<LazyScreen><SettingsScreen /></LazyScreen>}
                    student={<LazyScreen><StudentSettingsPage /></LazyScreen>}
                  />
                )}
              />
              <Route path="report" element={<LazyScreen><ReportScreen /></LazyScreen>} />
              <Route path="admin/ingest" element={<LazyScreen><AdminIngestScreen /></LazyScreen>} />
              <Route path="admin/drafts" element={<LazyScreen><AdminDraftListScreen /></LazyScreen>} />
              <Route path="admin/drafts/:id" element={<LazyScreen><AdminDraftEditorScreen /></LazyScreen>} />
              <Route path="teacher" element={<Navigate to="/app/teacher" replace />} />
              <Route path="teacher/*" element={<Navigate to="/app/teacher" replace />} />
              <Route path="join-class/:joinCode" element={<LazyScreen><JoinClassPage /></LazyScreen>} />
              <Route path="*" element={<Navigate to="." replace />} />
            </Routes>
          </div>
        </div>
      </div>
    </div>
  );
}
