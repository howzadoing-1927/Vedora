import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Atom, ChevronLeft, FileText, Sparkles, Sigma } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ClassLayout } from '../../components/student/ClassLayout';
import { get, post } from '../../lib/api';
import { formatPracticeClock } from '../../lib/practice-exam';
import {
  practiceExamPath,
  practiceUiSubjectFromChapter,
  writePracticePaper,
  type PracticePaperRecord,
} from '../../lib/practice-paper';
import { fetchMe } from '../../lib/queries';
import {
  classNumberFromGrade,
  VEDORA_CLASSROOM_ID,
  type VedoraStudySection,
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

const practiceCards: Array<{
  key: string;
  title: string;
  subtitle: string;
  section: VedoraStudySection;
  icon: typeof FileText;
}> = [
  {
    key: 'pyqs',
    title: 'Previous year questions',
    subtitle: 'Year by year and chapter by chapter.',
    section: 'pyqs',
    icon: FileText,
  },
  {
    key: 'personalized',
    title: 'Personalized practice',
    subtitle: 'Practice questions based on your mistakes.',
    section: 'personalized',
    icon: Sparkles,
  },
];

const classNinePracticeCards: Array<{
  key: string;
  title: string;
  subtitle: string;
  section: VedoraStudySection;
  icon: typeof FileText;
}> = [
  {
    key: 'practice',
    title: 'Practice questions',
    subtitle: 'Choose a chapter and build a paper.',
    section: 'practice',
    icon: FileText,
  },
  {
    key: 'personalized',
    title: 'Personalized practice',
    subtitle: 'Practice questions based on your mistakes.',
    section: 'personalized',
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
  const isClass9 = classLevel === '9';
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
  if (subject === 'physics' && !isClass12 && !isClass9) {
    return <Navigate to={`/app/classes/${VEDORA_CLASSROOM_ID}`} replace />;
  }
  const showSubjects = (isClass12 || isClass9) && !subject;
  const practiceSubject: VedoraSubject = subject === 'physics' ? 'physics' : 'maths';
  const openCards = isClass9 ? classNinePracticeCards : practiceCards;

  return (
    <ClassLayout>
      <div className="stitch-page stitch-dashboard-page student-class-page">
        <header className="stitch-page-header student-class-page__header">
          {isBoardClass || isClass9 ? <span className="student-class-hub__eyebrow">Class dashboard</span> : null}
          <h1>{title}</h1>
          {showSubjects ? <p>Choose a subject.</p> : null}
          {!showSubjects && (isClass12 || isClass9) ? (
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
                const subtitle = isClass9 ? 'Practice questions.' : item.subtitle;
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
                      <span>{subtitle}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="vedora-choice-card__arrow" size={18} />
                  </button>
                );
              })
            : isClass9 || isBoardClass
              ? openCards.map((card) => {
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
        {showSubjects && isClass9 ? <PracticePaperHistory /> : null}
      </div>
    </ClassLayout>
  );
}

function PracticePaperHistory() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const papers = useQuery({
    queryKey: ['study-practice-papers'],
    queryFn: () => get<PracticePaperRecord[]>('/students/study/practice/papers'),
  });

  function openPaper(paper: PracticePaperRecord) {
    const subject = practiceUiSubjectFromChapter(paper.chapterCode);
    writePracticePaper({
      id: paper.id,
      chapterCode: paper.chapterCode,
      title: paper.title,
      ids: paper.questionIds,
    }, subject);
    navigate(practiceExamPath(subject));
  }

  async function startAgain(paper: PracticePaperRecord) {
    setPendingId(paper.id);
    setError('');
    try {
      const saved = await post<PracticePaperRecord>(`/students/study/practice/papers/${paper.id}/reset`);
      queryClient.setQueryData(['study-practice-paper', saved.id], saved);
      queryClient.setQueryData(['study-practice-papers'], (current: PracticePaperRecord[] | undefined) => (
        current?.map((item) => (item.id === saved.id ? saved : item)) ?? current
      ));
      openPaper(saved);
    } catch {
      setError('This paper could not be started again.');
      setPendingId(null);
    }
  }

  if (papers.isLoading || (papers.isSuccess && papers.data.length === 0)) return null;
  return (
    <section className="vedora-paper-history">
      <h2>Your papers</h2>
      {papers.isError ? <p>Your papers could not be loaded.</p> : null}
      {(papers.data ?? []).map((paper) => {
        const count = paper.questionIds.length;
        const hasTime = paper.elapsedMs > 0;
        return (
          <article key={paper.id}>
            <strong>{paper.title}</strong>
            <p>
              {count === 1 ? '1 question' : `${count} questions`}
              {' · '}
              Time spent {formatPracticeClock(paper.elapsedMs)}
            </p>
            <div className="vedora-paper-history__actions">
              {hasTime ? (
                <button disabled={pendingId === paper.id} onClick={() => openPaper(paper)} type="button">
                  Resume
                </button>
              ) : (
                <button disabled={pendingId === paper.id} onClick={() => openPaper(paper)} type="button">
                  Attempt in exam mode
                </button>
              )}
              {hasTime ? (
                <button
                  className="vedora-paper-history__quiet"
                  disabled={pendingId === paper.id}
                  onClick={() => { void startAgain(paper); }}
                  type="button"
                >
                  {pendingId === paper.id ? 'Starting again…' : 'Start again'}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
      {error ? <p>{error}</p> : null}
    </section>
  );
}
