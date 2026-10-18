import type { ReactNode } from 'react';
import { ArrowRight, FileText, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppScaffold } from '../../components/main/AppScaffold';
import { StudyBackButton, StudyIdentityHeader } from '../../components/student/StudyChrome';
import { fetchMe } from '../../lib/queries';
import { individualStudyPath, VEDORA_CLASSROOM_ID } from '../../lib/student-onboarding';
import { studyClassLevel, StudyPyqAttemptPage, StudyPyqDemoPage, StudyPyqHome, StudyPyqPaperPage, StudyPyqPreviewPage, StudyPyqReportPage } from './StudyPyq';
import '../../styles/study-area.css';

function ClassMathsRoute({ page }: { page: ReactNode }) {
  const { classLevel } = useParams();
  if (classLevel !== '10' && classLevel !== '12') return <Navigate to="/app/study" replace />;
  return page;
}

function LegacyMathsRedirect() {
  const location = useLocation();
  const rest = location.pathname.replace(/^\/app\/study\/maths/, '');
  return <Navigate to={`/app/study/12/maths${rest}${location.search}`} replace />;
}

function StudyFrame({
  backTo,
  backLabel,
  eyebrow,
  title,
  children,
}: {
  backTo?: string;
  backLabel?: string;
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <AppScaffold>
      <div className="study-area">
        {backTo && backLabel ? (
          <StudyBackButton label={backLabel} onClick={() => navigate(backTo)} />
        ) : null}
        {eyebrow ? <p className="study-area__eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {children}
      </div>
    </AppScaffold>
  );
}

function StudyHome({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow?: string;
  title: string;
  lede?: string;
  children?: ReactNode;
}) {
  return (
    <div className="study-home">
      <StudyIdentityHeader />
      <AppScaffold>
        <div className="study-area">
          {eyebrow ? <p className="study-area__eyebrow">{eyebrow}</p> : null}
          <h1>{title}</h1>
          {lede ? <p className="study-home__lede">{lede}</p> : null}
          {children}
        </div>
      </AppScaffold>
    </div>
  );
}

function ComingSoonCard() {
  return (
    <article className="study-card">
      <p>We'll add all your subjects and work in a few weeks.</p>
    </article>
  );
}

function StudySubjectsPage() {
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  if (me.isLoading) return <StudyFrame title="Loading…" />;
  const path = individualStudyPath(me.data?.gradeLevel);
  if (path === '/app/study') {
    return (
      <StudyHome title="Your study account">
        <ComingSoonCard />
      </StudyHome>
    );
  }
  return <Navigate to={path} replace />;
}

function StudyComingSoonPage() {
  const classLevel = useParams().classLevel ?? '';
  if (classLevel === '10' || classLevel === '12') {
    return <Navigate to={`/app/study/${classLevel}/maths`} replace />;
  }
  const number = Number(classLevel);
  if (!Number.isInteger(number) || number < 6 || number > 12) {
    return <Navigate to="/app" replace />;
  }
  return (
    <StudyFrame backLabel="classroom" backTo={`/app/classes/${VEDORA_CLASSROOM_ID}`} eyebrow={`Class ${number}`} title="Your study account">
      <ComingSoonCard />
    </StudyFrame>
  );
}

function StudyMathsPage() {
  const classLevel = studyClassLevel(useParams().classLevel);
  return (
    <StudyHome
      eyebrow={`Class ${classLevel}`}
      lede="Pick a paper or a chapter. Either one counts."
      title="Maths"
    >
      <div className="study-area__cards">
        <Link className="study-card study-card--launch" to={`/app/study/${classLevel}/maths/pyqs`}>
          <span className="study-card__icon" aria-hidden="true">
            <FileText size={22} />
          </span>
          <span className="study-card__copy">
            <h2>Previous year questions</h2>
            <p>Year by Year and chapter by chapter</p>
          </span>
          <ArrowRight aria-hidden="true" className="study-card__arrow" size={18} />
        </Link>
        <Link className="study-card study-card--launch" to={`/app/study/${classLevel}/maths/personalized`}>
          <span className="study-card__icon study-card__icon--practice" aria-hidden="true">
            <Sparkles size={22} />
          </span>
          <span className="study-card__copy">
            <h2>Personalized practice</h2>
            <p>Practice questions based on your mistakes</p>
          </span>
          <ArrowRight aria-hidden="true" className="study-card__arrow" size={18} />
        </Link>
      </div>
    </StudyHome>
  );
}

function StudyPersonalizedPage() {
  const classLevel = studyClassLevel(useParams().classLevel);
  return (
    <StudyFrame backLabel="classroom" backTo={`/app/classes/${VEDORA_CLASSROOM_ID}`} title="Personalized practice">
      <p>Practice questions based on your mistakes</p>
    </StudyFrame>
  );
}

export default function StudyRoutes() {
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  if (me.isLoading) return <StudyFrame title="Loading…" />;
  if (me.data?.role !== 'STUDENT') return <Navigate to="/app" replace />;
  return (
    <Routes>
      <Route index element={<StudySubjectsPage />} />
      <Route path="maths/*" element={<LegacyMathsRedirect />} />
      <Route path=":classLevel" element={<StudyComingSoonPage />} />
      <Route path=":classLevel/maths" element={<ClassMathsRoute page={<StudyMathsPage />} />} />
      <Route path=":classLevel/maths/pyqs" element={<ClassMathsRoute page={<StudyPyqHome />} />} />
      <Route path=":classLevel/maths/pyqs/demo" element={<ClassMathsRoute page={<StudyPyqDemoPage />} />} />
      <Route path=":classLevel/maths/pyqs/custom/preview" element={<ClassMathsRoute page={<StudyPyqPreviewPage />} />} />
      <Route path=":classLevel/maths/pyqs/custom/attempt" element={<ClassMathsRoute page={<StudyPyqAttemptPage source="custom" />} />} />
      <Route path=":classLevel/maths/pyqs/:paperId" element={<ClassMathsRoute page={<StudyPyqPaperPage />} />} />
      <Route path=":classLevel/maths/pyqs/:paperId/attempt" element={<ClassMathsRoute page={<StudyPyqAttemptPage source="paper" />} />} />
      <Route path=":classLevel/maths/pyqs/:paperId/report" element={<ClassMathsRoute page={<StudyPyqReportPage />} />} />
      <Route path=":classLevel/maths/personalized" element={<ClassMathsRoute page={<StudyPersonalizedPage />} />} />
      <Route path="*" element={<Navigate to="/app/study" replace />} />
    </Routes>
  );
}
