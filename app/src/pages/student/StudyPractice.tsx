import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import CorrectorMathText from '../../components/CorrectorMathText';
import { AppScaffold } from '../../components/main/AppScaffold';
import { StudyBackButton } from '../../components/student/StudyChrome';
import { get, patch, post } from '../../lib/api';
import {
  displayedPracticeClock,
  formatPracticeClock,
  initialPracticeClock,
  pausePracticeClock,
  resumePracticeClock,
  selectPracticeQuestion,
  type PracticeClock,
} from '../../lib/practice-exam';
import {
  practiceApiSubject,
  practiceExamPath,
  practiceHome,
  readPracticePaper,
  writePracticePaper,
  type PracticePaperRecord,
  type PracticeUiSubject,
} from '../../lib/practice-paper';
import { preparePyqStem } from '../../lib/pyq-stem';
import { fetchMe } from '../../lib/queries';
import {
  classNumberFromGrade,
  hasPastPapers,
  individualStudyPath,
  parseVedoraSubject,
  vedoraClassroomPath,
} from '../../lib/student-onboarding';
import { AnswerSheet } from './StudyPyq';

type PracticeCounts = {
  mcq: number;
  short_answer: number;
  long_answer: number;
  case_study: number;
};

type PracticeChapter = {
  chapterCode: string;
  chapterNumber: number;
  title: string;
  questionCount: number;
  counts: PracticeCounts;
};

type PracticeQuestion = {
  id: string;
  questionKey: string;
  questionType?: string | null;
  contentMd: string;
  maxMarks: number | null;
  options: Array<{ label: string; contentMd: string }>;
  assets: Array<{ id: string; url: string }>;
  children: PracticeQuestion[];
};

type PracticePaper = {
  id?: string;
  chapterCode: string;
  title: string;
  questionIds: string[];
  questions: PracticeQuestion[];
};

const TYPE_FIELDS: Array<{ type: keyof PracticeCounts; label: string }> = [
  { type: 'mcq', label: 'MCQ' },
  { type: 'short_answer', label: 'Short answer' },
  { type: 'long_answer', label: 'Long answer' },
  { type: 'case_study', label: 'Case study' },
];

function emptyCounts(): PracticeCounts {
  return { mcq: 0, short_answer: 0, long_answer: 0, case_study: 0 };
}

function usePracticeSubject(): PracticeUiSubject {
  const { subject } = useParams();
  return parseVedoraSubject(subject) ?? 'maths';
}

function usePracticeClass(): string {
  const { classLevel } = useParams();
  return classLevel && /^([6-9]|11)$/.test(classLevel) ? classLevel : '9';
}

function errorText(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (typeof message === 'string' && message.trim()) return message;
  if (Array.isArray(message) && message.length) return message.join(' ');
  return fallback;
}

export function ClassNinePhysicsGate({ page }: { page: ReactNode }) {
  const { classLevel, subject } = useParams();
  const practiceSubject = parseVedoraSubject(subject);
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  if (!practiceSubject) return <Navigate to={vedoraClassroomPath()} replace />;
  if (me.isLoading) {
    return (
      <PracticeFrame backLabel="classroom" backTo={vedoraClassroomPath(practiceSubject)} title="Loading…">
        <p className="study-area__empty">Loading…</p>
      </PracticeFrame>
    );
  }
  const ownClass = classNumberFromGrade(me.data?.gradeLevel);
  if (hasPastPapers(ownClass) || ownClass !== classLevel) {
    return <Navigate to={individualStudyPath(me.data?.gradeLevel)} replace />;
  }
  return page;
}

export function StudyPracticePersonalizedPage() {
  const subject = usePracticeSubject();
  return (
    <PracticeFrame backLabel="classroom" backTo={vedoraClassroomPath(subject)} title="Personalized practice">
      <p>Practice questions based on your mistakes</p>
    </PracticeFrame>
  );
}

export function StudyPracticeHome() {
  const navigate = useNavigate();
  const subject = usePracticeSubject();
  const classLevel = usePracticeClass();
  const home = practiceHome(subject, classLevel);
  const [chapterCode, setChapterCode] = useState('');
  const [counts, setCounts] = useState<PracticeCounts>(emptyCounts);
  const [error, setError] = useState('');
  const chapters = useQuery({
    queryKey: ['study-practice-chapters', subject],
    queryFn: () => get<PracticeChapter[]>(`/students/study/practice/chapters?subject=${practiceApiSubject(subject)}`),
  });
  const chapter = useQuery({
    queryKey: ['study-practice-chapter', chapterCode],
    queryFn: () => get<PracticeChapter>(`/students/study/practice/chapters/${chapterCode}`),
    enabled: Boolean(chapterCode),
  });
  const build = useMutation({
    mutationFn: () => post<PracticePaper>('/students/study/practice/papers', { chapterCode, counts }),
    onSuccess: (paper) => {
      if (!paper.id) return;
      writePracticePaper({
        id: paper.id,
        chapterCode: paper.chapterCode,
        title: paper.title,
        ids: paper.questionIds,
      }, subject);
      navigate(`${home}/preview`);
    },
    onError: (reason) => setError(errorText(reason, 'This paper could not be built.')),
  });
  const total = TYPE_FIELDS.reduce((sum, field) => sum + counts[field.type], 0);
  const openChapter = chapters.data?.find((item) => item.chapterCode === chapterCode) ?? chapter.data;

  return (
    <PracticeFrame backLabel="classroom" backTo={vedoraClassroomPath(subject)} title="Practice questions">
      {chapterCode ? (
        <>
          <button className="study-area__back" onClick={() => setChapterCode('')} type="button">
            <ArrowLeft aria-hidden="true" size={18} />
            <span>All chapters</span>
          </button>
          <h2>{openChapter?.title ?? 'Chapter'}</h2>
          <p className="study-area__hint">Choose how many of each question. Vedora builds the paper from this chapter.</p>
          {chapter.isLoading ? <p className="study-area__empty">Loading this chapter…</p> : null}
          {chapter.isError ? <p className="study-area__empty">This chapter could not be loaded.</p> : null}
          {chapter.data ? (
            <div className="study-area__cards">
              {TYPE_FIELDS.map((field) => {
                const available = chapter.data?.counts[field.type] ?? 0;
                const count = counts[field.type];
                return (
                  <article className="study-card" key={field.type}>
                    <h2>{field.label}</h2>
                    <p>{available === 1 ? '1 available' : `${available} available`}</p>
                    <div className="study-stepper">
                      <button
                        aria-label={`Fewer ${field.label}`}
                        disabled={count === 0}
                        onClick={() => setCounts((current) => ({ ...current, [field.type]: current[field.type] - 1 }))}
                        type="button"
                      >
                        −
                      </button>
                      <strong>{count}</strong>
                      <button
                        aria-label={`More ${field.label}`}
                        disabled={count >= available}
                        onClick={() => setCounts((current) => ({ ...current, [field.type]: current[field.type] + 1 }))}
                        type="button"
                      >
                        +
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
          {error ? <p className="study-note">{error}</p> : null}
          <div className="study-actions">
            <button
              disabled={!chapter.data || total === 0 || build.isPending}
              onClick={() => {
                setError('');
                build.mutate();
              }}
              type="button"
            >
              {build.isPending ? 'Building paper…' : total === 1 ? 'Build 1 question' : `Build ${total} questions`}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="study-area__hint">Pick a chapter, then choose how many of each question.</p>
          {chapters.isLoading ? <p className="study-area__empty">Loading chapters…</p> : null}
          {chapters.isError ? <p className="study-area__empty">Practice chapters could not be loaded.</p> : null}
          {chapters.isSuccess && !chapters.data.length ? (
            <p className="study-area__empty">No physics chapters are ready yet.</p>
          ) : null}
          <div className="study-area__cards">
            {(chapters.data ?? []).map((item) => (
              <button
                className="study-card"
                key={item.chapterCode}
                onClick={() => {
                  setChapterCode(item.chapterCode);
                  setCounts(emptyCounts());
                  setError('');
                }}
                type="button"
              >
                <h2>{item.title}</h2>
                <p>{item.questionCount === 1 ? '1 question' : `${item.questionCount} questions`}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </PracticeFrame>
  );
}

export function StudyPracticePreviewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const subject = usePracticeSubject();
  const classLevel = usePracticeClass();
  const home = practiceHome(subject, classLevel);
  const examPath = practiceExamPath(subject, classLevel);
  const stored = readPracticePaper(subject);
  const ids = stored?.ids ?? [];
  const paper = useQuery({
    queryKey: ['study-practice-questions', ids.join(',')],
    queryFn: () => post<PracticePaper>('/students/study/practice/questions', { ids }),
    enabled: ids.length > 0,
  });
  const record = useQuery({
    queryKey: ['study-practice-paper', stored?.id],
    queryFn: () => get<PracticePaperRecord>(`/students/study/practice/papers/${stored?.id}`),
    enabled: Boolean(stored?.id),
  });
  const reset = useMutation({
    mutationFn: () => post<PracticePaperRecord>(`/students/study/practice/papers/${stored?.id}/reset`),
    onSuccess: (saved) => {
      queryClient.setQueryData(['study-practice-paper', saved.id], saved);
      navigate(examPath);
    },
  });
  const questionCount = paper.data?.questions.length ?? ids.length;
  const hasTime = (record.data?.elapsedMs ?? 0) > 0;
  return (
    <PracticeFrame backLabel="chapters" backTo={home} title={paper.data?.title || stored?.title || 'Your paper'}>
      {!ids.length ? <p className="study-area__empty">No paper yet. Choose a chapter first.</p> : null}
      {paper.isLoading ? <p className="study-area__empty">Loading your paper…</p> : null}
      {paper.isError ? <p className="study-area__empty">{errorText(paper.error, 'This paper could not be loaded.')}</p> : null}
      {paper.data ? (
        <>
          <p className="study-area__hint">
            {`This paper has ${questionCount} ${questionCount === 1 ? 'question' : 'questions'}. Exam mode counts up from 0:00 while you stay on the attempt page. Casual mode has no timer. Write your working on paper, then submit a photo or PDF.`}
          </p>
          <PracticeQuestionList questions={paper.data.questions} />
          <h2>Attempt</h2>
          <div className="study-actions">
            {record.isSuccess && hasTime ? <Link to={examPath}>Resume</Link> : null}
            {record.isSuccess && hasTime ? (
              <button className="study-actions__quiet" disabled={reset.isPending} onClick={() => reset.mutate()} type="button">
                {reset.isPending ? 'Starting again…' : 'Start again'}
              </button>
            ) : null}
            {record.isSuccess && !hasTime ? <Link to={examPath}>Attempt in exam mode</Link> : null}
            <Link className="study-actions__quiet" to={`${home}/attempt?mode=casual`}>Attempt casually</Link>
          </div>
          {record.isError ? <p className="study-note">{errorText(record.error, 'This paper could not be loaded.')}</p> : null}
          {reset.isError ? <p className="study-note">{errorText(reset.error, 'This paper could not be started again.')}</p> : null}
        </>
      ) : null}
    </PracticeFrame>
  );
}

export function StudyPracticeAttemptPage() {
  const [params] = useSearchParams();
  const [hidePaper, setHidePaper] = useState(false);
  const subject = usePracticeSubject();
  const classLevel = usePracticeClass();
  const home = practiceHome(subject, classLevel);
  const stored = readPracticePaper(subject);
  const ids = stored?.ids ?? [];
  const mode = params.get('mode') === 'exam' ? 'exam' : 'casual';
  const attemptKey = ids.join(',');
  const paper = useQuery({
    queryKey: ['study-practice-questions', attemptKey],
    queryFn: () => post<PracticePaper>('/students/study/practice/questions', { ids }),
    enabled: ids.length > 0,
  });
  const record = useQuery({
    queryKey: ['study-practice-paper', stored?.id],
    queryFn: () => get<PracticePaperRecord>(`/students/study/practice/papers/${stored?.id}`),
    enabled: mode === 'exam' && Boolean(stored?.id),
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  const examReady = mode === 'exam' && record.isSuccess && !record.isFetching && Boolean(paper.data);
  const clock = usePracticeCountUp({
    enabled: examReady,
    paperId: stored?.id ?? null,
    questionIds: paper.data?.questions.map((question) => question.id) ?? [],
    saved: record.data ?? null,
  });
  const shown = clock ? displayedPracticeClock(clock.clock, clock.now) : null;
  return (
    <PracticeFrame
      backLabel="preview"
      backTo={`${home}/preview`}
      title={paper.data?.title || stored?.title || 'Your question paper'}
    >
      {!ids.length ? <p className="study-area__empty">No paper yet. Choose a chapter first.</p> : null}
      {mode === 'exam' && !hidePaper && shown ? (
        <p className="study-timer">Time on this paper: {formatPracticeClock(shown.paperMs)}</p>
      ) : null}
      {mode === 'exam' && record.isLoading ? <p className="study-area__empty">Loading your paper…</p> : null}
      {hidePaper || !paper.data ? null : (
        <PracticeQuestionList
          clock={shown ? { activeQuestionId: clock?.clock.activeQuestionId ?? '', questionMs: shown.questionMs } : null}
          onSelect={mode === 'exam' ? clock?.selectQuestion : undefined}
          questions={paper.data.questions}
        />
      )}
      {paper.isError ? <p className="study-area__empty">{errorText(paper.error, 'This paper could not be loaded.')}</p> : null}
      {record.isError ? <p className="study-area__empty">{errorText(record.error, 'This paper could not be loaded.')}</p> : null}
      {ids.length ? (
        <AnswerSheet
          attemptKey={attemptKey}
          classLevel="9"
          mode={mode}
          onActivity={setHidePaper}
          questionIds={ids}
          source="practice"
          subject={subject}
        />
      ) : null}
    </PracticeFrame>
  );
}

function PracticeFrame({
  backTo,
  backLabel,
  title,
  children,
}: {
  backTo: string;
  backLabel: string;
  title: string;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <AppScaffold>
      <div className="study-area">
        <StudyBackButton label={backLabel} onClick={() => navigate(backTo)} />
        <h1>{title}</h1>
        {children}
      </div>
    </AppScaffold>
  );
}

function PracticeQuestionList({
  questions,
  clock,
  onSelect,
}: {
  questions: PracticeQuestion[];
  clock?: { activeQuestionId: string; questionMs: Record<string, number> } | null;
  onSelect?: (questionId: string) => void;
}) {
  if (!questions.length) return <p className="study-area__empty">No questions to show.</p>;
  return (
    <div className="study-area__cards">
      {questions.map((question, index) => (
        <PracticeQuestionCard
          clock={clock}
          key={question.id}
          numberLabel={String(index + 1)}
          onSelect={onSelect}
          question={question}
        />
      ))}
    </div>
  );
}

function PracticeQuestionCard({
  question,
  numberLabel,
  clock,
  onSelect,
}: {
  question: PracticeQuestion;
  numberLabel: string;
  clock?: { activeQuestionId: string; questionMs: Record<string, number> } | null;
  onSelect?: (questionId: string) => void;
}) {
  const selected = Boolean(onSelect && clock && clock.activeQuestionId === question.id);
  const body = (
    <>
      <header>
        <div className="study-question__title">
          <strong>{numberLabel}</strong>
        </div>
        {question.maxMarks != null ? <span>{question.maxMarks} {question.maxMarks === 1 ? 'mark' : 'marks'}</span> : null}
      </header>
      {clock ? <p className="study-question__time">Time on this question: {formatPracticeClock(clock.questionMs[question.id] ?? 0)}</p> : null}
      {question.contentMd ? <CorrectorMathText mode="block" text={preparePyqStem(question.contentMd)} /> : null}
      {question.assets.map((asset) => (
        <img alt="" className="study-figure" key={asset.id} src={asset.url} />
      ))}
      {question.options.length ? (
        <ol className="study-options">
          {question.options.map((option) => (
            <li key={option.label}>
              <strong>{option.label}.</strong> <CorrectorMathText mode="inline" text={option.contentMd} />
            </li>
          ))}
        </ol>
      ) : null}
      {question.children.map((child) => (
        <PracticeQuestionCard key={child.id} numberLabel={child.questionKey} question={child} />
      ))}
    </>
  );
  if (!onSelect) return <article className="study-question">{body}</article>;
  return (
    <article
      aria-pressed={selected}
      className={`study-question${selected ? ' study-question--selected' : ''}`}
      onClick={() => onSelect(question.id)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect(question.id);
      }}
      role="button"
      tabIndex={0}
    >
      {body}
    </article>
  );
}

/** Counts up from the saved time only while this exam page is open and visible. */
function usePracticeCountUp({
  enabled,
  paperId,
  questionIds,
  saved,
}: {
  enabled: boolean;
  paperId: string | null;
  questionIds: string[];
  saved: PracticePaperRecord | null;
}) {
  const [clock, setClock] = useState<PracticeClock | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const clockRef = useRef<PracticeClock | null>(null);
  const paperIdRef = useRef(paperId);
  const savedRef = useRef(saved);
  const questionIdsRef = useRef(questionIds);
  const saveChain = useRef(Promise.resolve());
  clockRef.current = clock;
  paperIdRef.current = paperId;
  savedRef.current = saved;
  questionIdsRef.current = questionIds;

  function saveClock(next: PracticeClock) {
    const id = paperIdRef.current;
    if (!id || !next.activeQuestionId) return;
    const shown = displayedPracticeClock(next, Date.now());
    const body = {
      elapsedMs: Math.round(shown.paperMs),
      questionElapsed: Object.fromEntries(
        Object.entries(shown.questionMs).map(([key, value]) => [key, Math.round(value)]),
      ),
      activeQuestionId: next.activeQuestionId,
    };
    saveChain.current = saveChain.current
      .catch(() => undefined)
      .then(() => patch(`/students/study/practice/papers/${id}`, body))
      .then(() => undefined);
  }

  function commit(next: PracticeClock) {
    clockRef.current = next;
    setClock(next);
    setNow(Date.now());
  }

  useEffect(() => {
    if (!enabled || !paperId) return;
    const savedNow = savedRef.current;
    const ids = questionIdsRef.current;
    if (!savedNow || !ids.length) return;
    const started = Date.now();
    commit(initialPracticeClock(ids, savedNow, started, document.visibilityState === 'visible'));
    // The saved record is read once when the exam page is ready. Later saves must not restart the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, paperId]);

  useEffect(() => {
    if (!enabled || !paperId) return undefined;
    function pause() {
      const current = clockRef.current;
      if (!current) return;
      const next = pausePracticeClock(current, Date.now());
      commit(next);
      saveClock(next);
    }
    function onVisibility() {
      const current = clockRef.current;
      if (!current) return;
      if (document.visibilityState === 'visible') {
        commit(resumePracticeClock(current, Date.now()));
        return;
      }
      pause();
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pause);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', pause);
      pause();
    };
    // commit and saveClock close over the latest refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, paperId]);

  useEffect(() => {
    if (!enabled || !clock?.tickingSince) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [clock?.tickingSince, enabled]);

  useEffect(() => {
    if (!enabled || !clock?.tickingSince || !paperId) return undefined;
    const timer = window.setInterval(() => {
      const current = clockRef.current;
      if (current) saveClock(current);
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock?.tickingSince, enabled, paperId]);

  function selectQuestion(questionId: string) {
    const current = clockRef.current;
    if (!current || current.activeQuestionId === questionId) return;
    const next = selectPracticeQuestion(
      current,
      questionId,
      Date.now(),
      document.visibilityState === 'visible',
    );
    commit(next);
    saveClock(next);
  }

  if (!enabled || !clock) return null;
  return { clock, now, selectQuestion };
}
