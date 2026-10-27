import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Atom, ChevronLeft, FileText, Sparkles, Sigma } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ClassLayout } from '../../components/student/ClassLayout';
import { fetchMe } from '../../lib/queries';
import {
  classNumberFromGrade,
  VEDORA_CLASSROOM_ID,
  type VedoraSubject,
  vedoraClassroomTitle,
  vedoraPracticePath,
} from '../../lib/student-onboarding';

const subjects: Array<{
  id: VedoraSubject;
  title: string;
  subtitle: string;
  icon: typeof Sigma;
}> = [
  {
    id: 'maths',
    title: 'Maths',
    subtitle: 'Previous year questions and practice.',
    icon: Sigma,
  },
  {
    id: 'physics',
    title: 'Physics',
    subtitle: 'Previous year questions and practice.',
    icon: Atom,
  },
];

const practiceCards = [
  {
    key: 'pyqs',
    title: 'Previous year questions',
    subtitle: 'Year by year and chapter by chapter.',
    section: 'pyqs' as const,
    icon: FileText,
  },
  {
    key: 'personalized',
    title: 'Personalized practice',
    subtitle: 'Practice questions based on your mistakes.',
    section: 'personalized' as const,
    icon: Sparkles,
  },
];

const closedPracticeCards = [
  {
    key: 'sessions',
    title: 'Practice sessions',
    subtitle: 'Chapter by chapter and difficulty wise.',
    icon: FileText,
  },
  {
    key: 'personalized',
    title: 'Personalized practice',
    subtitle: 'Practice questions based on your mistakes.',
    icon: Sparkles,
  },
];

export default function VedoraClassroomPage() {
  const navigate = useNavigate();
  const { subject: subjectParam } = useParams();
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  const classLevel = classNumberFromGrade(me.data?.gradeLevel);
  const isClass12 = classLevel === '12';
  const isBoardClass = classLevel === '10' || isClass12;
  const subject: VedoraSubject | null =
    subjectParam === 'maths' || subjectParam === 'physics' ? subjectParam : null;
  const title = vedoraClassroomTitle(me.data?.gradeLevel);

  if (me.isLoading) {
    return (
      <ClassLayout>
        <div className="student-class-page">Loading…</div>
      </ClassLayout>
    );
  }
  if (subjectParam && !subject) {
    return <Navigate to={`/app/classes/${VEDORA_CLASSROOM_ID}`} replace />;
  }
  if (subject === 'physics' && !isClass12) {
    return <Navigate to={`/app/classes/${VEDORA_CLASSROOM_ID}`} replace />;
  }

  const showSubjects = isClass12 && !subject;
  const practiceSubject: VedoraSubject = isClass12 && subject === 'physics' ? 'physics' : 'maths';

  return (
    <ClassLayout>
      <div className="stitch-page stitch-dashboard-page student-class-page">
        <header className="stitch-page-header student-class-page__header">
          {isBoardClass ? <span className="student-class-hub__eyebrow">Class dashboard</span> : null}
          <h1>{title}</h1>
          {showSubjects ? <p>Choose a subject.</p> : null}
          {!showSubjects && isClass12 ? (
            <>
              <button
                className="vedora-all-subjects"
                onClick={() => navigate(`/app/classes/${VEDORA_CLASSROOM_ID}`)}
                type="button"
              >
                <ChevronLeft aria-hidden="true" size={16} />
                All subjects
              </button>
              <p>{practiceSubject === 'physics' ? 'Physics' : 'Maths'}</p>
            </>
          ) : null}
          {!showSubjects && classLevel === '10' ? <p>Maths</p> : null}
        </header>

        <section className="vedora-choice-list">
          {showSubjects
            ? subjects.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    className={`vedora-choice-card vedora-choice-card--${item.id}`}
                    key={item.id}
                    onClick={() => navigate(`/app/classes/${VEDORA_CLASSROOM_ID}/${item.id}`)}
                    type="button"
                  >
                    <span className="vedora-choice-card__icon" aria-hidden="true">
                      <Icon size={22} />
                    </span>
                    <span className="vedora-choice-card__copy">
                      <strong>{item.title}</strong>
                      <span>{item.subtitle}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="vedora-choice-card__arrow" size={18} />
                  </button>
                );
              })
            : isBoardClass
              ? practiceCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      className="vedora-choice-card"
                      key={card.key}
                      onClick={() => navigate(vedoraPracticePath(me.data?.gradeLevel, card.section, practiceSubject))}
                      type="button"
                    >
                      <span className="vedora-choice-card__icon" aria-hidden="true">
                        <Icon size={22} />
                      </span>
                      <span className="vedora-choice-card__copy">
                        <strong>{card.title}</strong>
                        <span>{card.subtitle}</span>
                      </span>
                      <ArrowRight aria-hidden="true" className="vedora-choice-card__arrow" size={18} />
                    </button>
                  );
                })
              : closedPracticeCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      aria-disabled="true"
                      className="vedora-choice-card vedora-choice-card--closed"
                      disabled
                      key={card.key}
                      type="button"
                    >
                      <span className="vedora-choice-card__icon" aria-hidden="true">
                        <Icon size={22} />
                      </span>
                      <span className="vedora-choice-card__copy">
                        <strong>{card.title}</strong>
                        <span>{card.subtitle}</span>
                      </span>
                      <ArrowRight aria-hidden="true" className="vedora-choice-card__arrow" size={18} />
                    </button>
                  );
                })}
        </section>
      </div>
    </ClassLayout>
  );
}
