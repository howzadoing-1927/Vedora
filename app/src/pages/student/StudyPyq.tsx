import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, PenLine } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import CorrectorMathText from '../../components/CorrectorMathText';
import StudentGradingReport from '../../components/student/StudentGradingReport';
import { get, patch, post } from '../../lib/api';
import { expandTopLevelOr, formatPyqNumber, formatSelectedMarkCounts, groupPyqMarkBands, preparePyqStem, PYQ_MARK_BANDS, pyqBandHeading, withPaperNumber } from '../../lib/pyq-stem';
import { AppScaffold } from '../../components/main/AppScaffold';
import { StudyBackButton } from '../../components/student/StudyChrome';
import { vedoraClassroomPath, type VedoraSubject } from '../../lib/student-onboarding';

type PyqPaper = {
  id: string;
  title: string;
  examYear: number;
  paperCode: string;
  attempt?: { id: string; scoreEarned: number; scorePossible: number } | null;
};

type PyqOption = { label: string; contentMd: string };
type PyqAsset = { id: string; role: 'diagram' | 'option_image'; optionLabel: string | null; url: string };
type PyqStoredSolution = {
  solution: string;
  finalAnswer: string | null;
  keyIdea: string | null;
  edited: boolean;
};

type PyqQuestion = {
  id: string;
  questionKey: string;
  nodeKind: string;
  questionType: string;
  choiceMode: string;
  maxMarks: number | null;
  contentMd: string;
  options: PyqOption[];
  sourceLabel?: string | null;
  solution?: PyqStoredSolution | null;
  assets: PyqAsset[];
  children: PyqQuestion[];
};

type PyqChapterUnit = { roman: string; name: string; marks: number; totalMarks: number };
type PyqChapter = { id: string; chapterNumber: number | null; title: string; unit?: PyqChapterUnit };
type PyqPaperDetail = { id: string; title: string; questions: PyqQuestion[] };

const BASKET_KEY = 'vedora.study.pyq.basket';

export function studyClassLevel(value: string | undefined): string {
  const number = Number(value);
  if (Number.isInteger(number) && number >= 6 && number <= 12) return String(number);
  return '';
}

function studySubject(value: string | undefined): VedoraSubject {
  if (value === 'physics' || value === 'science' || value === 'chemistry' || value === 'biology' || value === 'maths') {
    return value;
  }
  return 'maths';
}

function useStudyScope() {
  const params = useParams();
  return {
    classLevel: studyClassLevel(params.classLevel),
    subject: studySubject(params.subject),
  };
}

function studyBase(classLevel: string, subject: VedoraSubject) {
  return `/app/study/${studyClassLevel(classLevel)}/${subject}`;
}

function classroomBack(_classLevel: string, subject: VedoraSubject) {
  return vedoraClassroomPath(subject);
}
/** This item's diagram is a scan of the whole question. Each choice already has its own diagram. */
const STEM_DIAGRAM_HIDDEN = new Set(['9e0525d8-1c9b-5f81-a099-a8311225f69e']);
const READ_SECONDS = 15 * 60;
const WRITE_SECONDS = 3 * 60 * 60;
const PHOTO_SECONDS = 15 * 60;

const fetchPapers = (classLevel: string, subject: VedoraSubject) =>
  get<PyqPaper[]>('/students/study/pyqs', { class: classLevel, subject });
const fetchPaper = (paperId: string, classLevel: string, subject: VedoraSubject) =>
  get<PyqPaperDetail>(`/students/study/pyqs/${paperId}`, { class: classLevel, subject });
const fetchPyqChapters = (classLevel: string, subject: VedoraSubject) =>
  get<PyqChapter[]>('/students/study/pyqs/chapters', { class: classLevel, subject });
const fetchChapterQuestions = (chapterId: string, classLevel: string, subject: VedoraSubject) =>
  get<PyqQuestion[]>(`/students/study/pyqs/chapters/${chapterId}/questions`, { class: classLevel, subject });
const fetchQuestions = (ids: string[], classLevel: string, subject: VedoraSubject) =>
  post<PyqQuestion[]>('/students/study/pyqs/questions', { ids, class: classLevel, subject });

type PyqDemoSample = { id: string; label: string; thumbnailUrl: string };
type PyqDemoView = {
  title: string;
  questionId: string;
  question: PyqQuestion;
  samples: PyqDemoSample[];
};
const fetchDemo = (classLevel: string) => get<PyqDemoView>('/students/study/pyqs/demo', { class: classLevel });

function basketKey(classLevel: string, subject: VedoraSubject) {
  return `${BASKET_KEY}.${studyClassLevel(classLevel)}.${subject}`;
}

function readBasket(classLevel: string, subject: VedoraSubject): string[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(basketKey(classLevel, subject)) || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeBasket(classLevel: string, subject: VedoraSubject, ids: string[]) {
  sessionStorage.setItem(basketKey(classLevel, subject), JSON.stringify(ids));
}

function marksKey(classLevel: string, subject: VedoraSubject) {
  return `${basketKey(classLevel, subject)}.marks`;
}

function readBasketMarks(classLevel: string, subject: VedoraSubject): Record<string, number> {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(marksKey(classLevel, subject)) || '{}') as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const marks: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) marks[id] = value;
    }
    return marks;
  } catch {
    return {};
  }
}

function writeBasketMarks(classLevel: string, subject: VedoraSubject, marks: Record<string, number>) {
  sessionStorage.setItem(marksKey(classLevel, subject), JSON.stringify(marks));
}

function Frame({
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

export function StudyPyqHome() {
  const { classLevel, subject } = useStudyScope();
  const subjectName = subject === 'maths' ? 'maths' : subject;
  const [mode, setMode] = useState<'sets' | 'chapters'>('sets');
  const papers = useQuery({
    queryKey: ['study-pyqs', classLevel, subject],
    queryFn: () => fetchPapers(classLevel, subject),
    enabled: mode === 'sets',
  });
  const chapters = useQuery({
    queryKey: ['study-pyq-chapters', classLevel, subject],
    queryFn: () => fetchPyqChapters(classLevel, subject),
    enabled: mode === 'chapters',
  });
  const demo = useQuery({
    queryKey: ['study-pyq-demo', classLevel],
    queryFn: () => fetchDemo(classLevel),
    enabled: classLevel === '10' && subject === 'maths',
    retry: false,
  });
  return (
    <Frame
      backLabel="classroom"
      backTo={classroomBack(classLevel, subject)}
      title={`Class ${classLevel} ${subjectName} papers`}
    >
      {demo.data ? <DemoCard classLevel={classLevel} subject={subject} /> : null}
      <div className="study-toggle" role="tablist" aria-label="Past paper view">
        <button className={mode === 'sets' ? 'is-active' : ''} onClick={() => setMode('sets')} type="button">
          Set wise
        </button>
        <button className={mode === 'chapters' ? 'is-active' : ''} onClick={() => setMode('chapters')} type="button">
          Chapter wise
        </button>
      </div>
      {mode === 'chapters' && subject === 'maths' ? (
        <p className="study-area__hint">
          Chapters are grouped by CBSE board units. The marks are theory weightage out of 80. Choose a chapter, select
          questions, then preview your paper.
        </p>
      ) : null}
      {mode === 'sets' ? (
        <SetList
          classLevel={classLevel}
          failed={papers.isError}
          loading={papers.isLoading}
          papers={papers.data}
          subject={subject}
        />
      ) : null}
      {mode === 'chapters' ? (
        <ChapterPicker
          chapters={chapters.data}
          classLevel={classLevel}
          failed={chapters.isError}
          loading={chapters.isLoading}
          subject={subject}
        />
      ) : null}
    </Frame>
  );
}

function DemoCard({ classLevel, subject }: { classLevel: string; subject: VedoraSubject }) {
  return (
    <Link className="study-card study-card--launch" to={`${studyBase(classLevel, subject)}/pyqs/demo`}>
      <span className="study-card__icon study-card__icon--demo" aria-hidden="true">
        <PenLine size={22} />
      </span>
      <span className="study-card__copy">
        <h2>Try a sample question</h2>
        <p>See how Vedora marks a handwritten answer. Upload your own, or pick a sample attempt.</p>
      </span>
    </Link>
  );
}

function SetList({
  classLevel,
  subject,
  papers,
  loading,
  failed,
}: {
  classLevel: string;
  subject: VedoraSubject;
  papers?: PyqPaper[];
  loading: boolean;
  failed: boolean;
}) {
  if (loading) return <p className="study-area__empty">Loading papers…</p>;
  if (failed) return <p className="study-area__empty">Past papers could not be loaded.</p>;
  if (!papers?.length) return <p className="study-area__empty">No past papers for this class yet.</p>;
  return (
    <div className="study-area__cards">
      {papers.map((paper) => (
        <article className="study-card" key={paper.id}>
          <Link to={`${studyBase(classLevel, subject)}/pyqs/${paper.id}`}>
            <h2>{paper.title}</h2>
          </Link>
          {paper.attempt ? (
            <p className="study-card__attempt">
              <span>Attempted · {paper.attempt.scoreEarned}/{paper.attempt.scorePossible}</span>
              <Link to={`${studyBase(classLevel, subject)}/pyqs/${paper.id}/report`}>View report</Link>
            </p>
          ) : null}
        </article>
      ))}
    </div>
  );
}

const UNIT_ORDER: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

function groupChaptersByUnit(chapters: PyqChapter[]) {
  const groups = new Map<string, { unit: PyqChapterUnit | null; chapters: PyqChapter[] }>();
  for (const chapter of chapters) {
    const key = chapter.unit?.roman ?? 'other';
    const group = groups.get(key);
    if (group) {
      group.chapters.push(chapter);
      continue;
    }
    groups.set(key, { unit: chapter.unit ?? null, chapters: [chapter] });
  }
  return [...groups.values()].sort((left, right) => {
    const a = left.unit ? UNIT_ORDER[left.unit.roman] ?? 98 : 99;
    const b = right.unit ? UNIT_ORDER[right.unit.roman] ?? 98 : 99;
    return a - b;
  });
}

function chapterUnitLine(unit?: PyqChapterUnit | null) {
  if (!unit) return null;
  return `Unit ${unit.roman} · ${unit.marks} marks`;
}

function ChapterPicker({
  classLevel,
  subject,
  chapters,
  loading,
  failed,
}: {
  classLevel: string;
  subject: VedoraSubject;
  chapters?: PyqChapter[];
  loading: boolean;
  failed: boolean;
}) {
  const [chapterId, setChapterId] = useState('');
  const [selected, setSelected] = useState<string[]>(() => readBasket(classLevel, subject));
  const [marksById, setMarksById] = useState<Record<string, number>>(() => readBasketMarks(classLevel, subject));
  const questions = useQuery({
    queryKey: ['study-pyq-chapter-questions', classLevel, subject, chapterId],
    queryFn: () => fetchChapterQuestions(chapterId, classLevel, subject),
    enabled: Boolean(chapterId),
  });
  useEffect(() => writeBasket(classLevel, subject, selected), [classLevel, selected, subject]);
  useEffect(() => {
    const kept: Record<string, number> = {};
    for (const id of selected) {
      if (marksById[id] != null) kept[id] = marksById[id];
    }
    writeBasketMarks(classLevel, subject, kept);
  }, [classLevel, marksById, selected, subject]);

  function toggle(id: string, marks: number | null) {
    const removing = selected.includes(id);
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
    setMarksById((current) => {
      const next = { ...current };
      if (removing) delete next[id];
      else if (marks != null) next[id] = Math.round(marks);
      return next;
    });
  }

  useEffect(() => {
    const loaded = questions.data;
    if (!loaded?.length) return;
    setMarksById((current) => {
      let changed = false;
      const next = { ...current };
      for (const question of loaded) {
        if (!selected.includes(question.id) || question.maxMarks == null) continue;
        const marks = Math.round(question.maxMarks);
        if (next[question.id] !== marks) {
          next[question.id] = marks;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [questions.data, selected]);

  const openChapter = (chapters ?? []).find((chapter) => chapter.id === chapterId);
  const previewBar = (
    <PreviewBar
      classLevel={classLevel}
      count={selected.length}
      kinds={formatSelectedMarkCounts(selected.map((id) => marksById[id]))}
      showWhenEmpty={Boolean(chapterId)}
      subject={subject}
    />
  );

  if (!chapterId) {
    return (
      <>
        {loading ? <p className="study-area__empty">Loading chapters…</p> : null}
        {failed ? <p className="study-area__empty">Chapters could not be loaded.</p> : null}
        {!loading && !failed && !(chapters ?? []).length ? (
          <p className="study-area__empty">No chapters for this class yet.</p>
        ) : null}
        {!loading && !failed && (chapters ?? []).length ? (
        <div className="study-pyq-units">
          {groupChaptersByUnit(chapters ?? []).map((group) => (
            <section className="study-pyq-unit" key={group.unit?.roman ?? 'other'}>
              <header className="study-pyq-unit__header">
                <h2>{group.unit ? `Unit ${group.unit.roman} · ${group.unit.name}` : 'Other'}</h2>
                {group.unit ? (
                  <p>
                    {group.unit.marks} marks of {group.unit.totalMarks}
                  </p>
                ) : null}
              </header>
              <div className="study-area__cards">
                {group.chapters.map((chapter) => (
                  <button className="study-card" key={chapter.id} onClick={() => setChapterId(chapter.id)} type="button">
                    <h2>
                      {chapter.chapterNumber ? `${chapter.chapterNumber}. ` : ''}
                      {chapter.title}
                    </h2>
                    <p>Select questions</p>
                    {chapter.unit ? <p className="study-card__unit">{chapterUnitLine(chapter.unit)}</p> : null}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        ) : null}
        {previewBar}
      </>
    );
  }

  return (
    <>
      <button className="study-area__back" onClick={() => setChapterId('')} type="button">
        <ArrowLeft aria-hidden="true" size={18} />
        <span>All chapters</span>
      </button>
      {openChapter ? (
        <>
          <h2>
            {openChapter.chapterNumber ? `${openChapter.chapterNumber}. ` : ''}
            {openChapter.title}
          </h2>
          {openChapter.unit ? (
            <p className="study-area__hint">
              Unit {openChapter.unit.roman} · {openChapter.unit.name} · {openChapter.unit.marks} marks of{' '}
              {openChapter.unit.totalMarks}
            </p>
          ) : null}
        </>
      ) : null}
      <p className="study-area__hint">Tick the questions you want in your paper.</p>
      {questions.isLoading ? <p className="study-area__empty">Loading questions…</p> : null}
      {questions.isSuccess && !questions.data?.length ? (
        <p className="study-area__empty">No questions in this chapter yet.</p>
      ) : null}
      <ChapterBands
        questions={questions.data ?? []}
        selected={selected}
        onToggle={toggle}
      />
      {previewBar}
    </>
  );
}

function PreviewBar({
  classLevel,
  subject,
  count,
  kinds,
  showWhenEmpty,
}: {
  classLevel: string;
  subject: VedoraSubject;
  count: number;
  kinds: string;
  showWhenEmpty: boolean;
}) {
  if (!count && !showWhenEmpty) return null;
  const label = count === 1 ? 'Preview 1 question' : `Preview ${count} questions`;
  return (
    <>
      <div className="study-preview-spacer" aria-hidden="true" />
      {createPortal(
        <div className="study-preview-bar" role="region" aria-label="Your paper">
          <div className="study-preview-bar__copy">
            <p className="study-preview-bar__title">{count ? 'Your paper' : 'Build your paper'}</p>
            <p className="study-preview-bar__count">
              {count === 0 ? 'Tick questions to add them.' : count === 1 ? '1 question' : `${count} questions`}
            </p>
            {kinds ? <p className="study-preview-bar__kinds">{kinds}</p> : null}
          </div>
          {count ? (
            <Link to={`${studyBase(classLevel, subject)}/pyqs/custom/preview`}>{label}</Link>
          ) : (
            <button disabled type="button">Select questions to continue</button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

export function StudyPyqPaperPage() {
  const { paperId = '' } = useParams();
  const { classLevel, subject } = useStudyScope();
  const paper = useQuery({
    queryKey: ['study-pyq', classLevel, subject, paperId],
    queryFn: () => fetchPaper(paperId, classLevel, subject),
  });
  const questions = paper.data?.questions ?? [];
  return (
    <Frame backLabel="Past papers" backTo={`${studyBase(classLevel, subject)}/pyqs`} title={paper.data?.title ?? 'Past paper'}>
      {paper.isLoading ? <p className="study-area__empty">Loading this paper…</p> : null}
      {paper.isError ? <p className="study-area__empty">This paper could not be loaded.</p> : null}
      {paper.data ? <PaperInstructions questions={questions} /> : null}
      {paper.data ? (
        <AttemptChoices to={(mode) => `${studyBase(classLevel, subject)}/pyqs/${paperId}/attempt?mode=${mode}`} />
      ) : null}
    </Frame>
  );
}

function paperQuestionNumber(question: PyqQuestion): number | null {
  const head = Number(question.questionKey.split('/')[0]);
  return Number.isFinite(head) && head > 0 ? head : null;
}

function questionNumberList(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let previous = sorted[0];
  for (const number of sorted.slice(1)) {
    if (number === previous + 1) {
      previous = number;
      continue;
    }
    ranges.push(start === previous ? String(start) : `${start}–${previous}`);
    start = number;
    previous = number;
  }
  if (start != null) ranges.push(start === previous ? String(start) : `${start}–${previous}`);
  return ranges.join(', ');
}

function PaperInstructions({ questions }: { questions: PyqQuestion[] }) {
  const totalMarks = questions.reduce((sum, question) => sum + (question.maxMarks ?? 0), 0);
  const bands = PYQ_MARK_BANDS.flatMap((band) => {
    const numbers = questions
      .filter((question) => question.maxMarks != null && Math.round(question.maxMarks) === band.marks)
      .map(paperQuestionNumber)
      .filter((number): number is number => number != null);
    return numbers.length ? [{ ...band, numbers, label: questionNumberList(numbers) }] : [];
  }).sort((a, b) => Math.min(...a.numbers) - Math.min(...b.numbers));
  return (
    <>
      <h2>Instructions</h2>
      <ol className="study-instructions">
        <li>
          This paper has {questions.length} question{questions.length === 1 ? '' : 's'}
          {totalMarks > 0 ? `, worth ${totalMarks} marks` : ''}.
        </li>
        {bands.map((band) => (
          <li key={band.marks}>
            {band.title} (questions {band.label}).
          </li>
        ))}
        <li>Answer every question. Where a question says "Attempt either (a) or (b)", answer one of them.</li>
        <li>Calculators are not allowed. Write your working on paper, then submit a photo or PDF of that answer sheet.</li>
      </ol>
      <h2>How to attempt</h2>
      <ul className="study-instructions">
        <li>Exam mode gives 15 minutes to read, 3 hours to write, then 15 minutes to photograph and submit.</li>
        <li>Casual mode opens the paper immediately. Submit your answer sheet when you finish.</li>
      </ul>
    </>
  );
}

export function StudyPyqPreviewPage() {
  const { classLevel, subject } = useStudyScope();
  const ids = readBasket(classLevel, subject);
  const questions = useQuery({
    queryKey: ['study-pyq-preview', classLevel, subject, ids.join(',')],
    queryFn: () => fetchQuestions(ids, classLevel, subject),
    enabled: ids.length > 0,
  });
  return (
    <Frame backLabel="chapters" backTo={`${studyBase(classLevel, subject)}/pyqs`} title="Your paper">
      {!ids.length ? <p className="study-area__empty">No questions selected yet.</p> : null}
      {ids.length ? (
        <>
          <p className="study-area__hint">Check these questions. Next, attempt the paper and submit your answer sheet.</p>
          {formatSelectedMarkCounts((questions.data ?? []).map((question) => question.maxMarks)) ? (
            <p className="study-area__kinds">
              {formatSelectedMarkCounts((questions.data ?? []).map((question) => question.maxMarks))}
            </p>
          ) : null}
        </>
      ) : null}
      <QuestionList questions={questions.data ?? []} renumber />
      {ids.length ? (
        <>
          <h2>Attempt</h2>
          <AttemptChoices to={(mode) => `${studyBase(classLevel, subject)}/pyqs/custom/attempt?mode=${mode}`} />
        </>
      ) : null}
    </Frame>
  );
}

function AttemptChoices({ to }: { to: (mode: 'exam' | 'casual') => string }) {
  return (
    <div className="study-actions">
      <Link to={to('exam')}>Attempt in exam mode</Link>
      <Link className="study-actions__quiet" to={to('casual')}>
        Attempt casually
      </Link>
    </div>
  );
}

export function StudyPyqReportPage() {
  const { paperId = '' } = useParams();
  const { classLevel, subject } = useStudyScope();
  const attempt = useQuery({
    queryKey: ['study-pyq-latest', classLevel, subject, paperId],
    queryFn: () => get<PyqAttemptView>(`/students/study/pyqs/${paperId}/latest-attempt`, { class: classLevel }),
  });
  return (
    <Frame backLabel="Past papers" backTo={`${studyBase(classLevel, subject)}/pyqs`} title={attempt.data?.title ?? 'Report'}>
      {attempt.isLoading ? <p className="study-area__empty">Loading your report…</p> : null}
      {attempt.isError ? <p className="study-area__empty">This report could not be loaded.</p> : null}
      {attempt.data?.report ? (
        <StudentGradingReport conceptChat={{ attemptId: attempt.data.id }} report={attempt.data.report} />
      ) : null}
    </Frame>
  );
}

export function StudyPyqDemoPage() {
  const { classLevel, subject } = useStudyScope();
  const storageKey = `vedora.study.pyq.grade.demo.${classLevel}`;
  const [attemptId, setAttemptId] = useState(() => sessionStorage.getItem(storageKey));
  const [hidePaper, setHidePaper] = useState(false);
  const demo = useQuery({
    queryKey: ['study-pyq-demo', classLevel],
    queryFn: () => fetchDemo(classLevel),
    retry: false,
  });
  const attempt = useQuery({
    queryKey: ['study-pyq-attempt', attemptId],
    queryFn: () => get<PyqAttemptView>(`/students/study/pyqs/attempts/${attemptId}`),
    enabled: Boolean(attemptId),
    refetchInterval: (query) => {
      const status = query.state.data?.gradingStatus;
      return status === 'QUEUED' || status === 'PROCESSING' ? 4000 : false;
    },
  });
  const play = useMutation({
    mutationFn: (sampleId: string) =>
      post<{ id: string }>(`/students/study/pyqs/demo/samples/${sampleId}/play`, { classLevel }),
    onSuccess: (result) => {
      sessionStorage.setItem(storageKey, result.id);
      setAttemptId(result.id);
    },
  });
  const status = attempt.data?.gradingStatus;
  const grading = status === 'QUEUED' || status === 'PROCESSING';
  const demoView = demo.data;
  const showQuestion = Boolean(demoView) && !hidePaper && !grading;
  return (
    <Frame backLabel="past papers" backTo={`${studyBase(classLevel, subject)}/pyqs`} title={demoView?.title ?? 'Sample question'}>
      {demo.isLoading ? <p className="study-area__empty">Loading sample question…</p> : null}
      {demo.isError ? <p className="study-area__empty">Sample question is not available.</p> : null}
      {showQuestion && demoView ? (
        <>
          <p className="study-note">
            One question. Upload your own work, or pick a sample attempt to see how Vedora feedback looks.
          </p>
          <QuestionList questions={[demoView.question]} renumber />
        </>
      ) : null}
      {grading ? <GradingPopup progress={attempt.data?.progress ?? null} status={status ?? 'QUEUED'} /> : null}
      {status === 'FAILED' ? (
        <p className="study-note">
          The sample could not be shown. Pick it again.
          {attempt.data?.gradingError ? ` ${attempt.data.gradingError}` : ''}
        </p>
      ) : null}
      {attempt.data?.report && !grading ? (
        <StudentGradingReport conceptChat={{ attemptId: attempt.data.id }} report={attempt.data.report} />
      ) : null}
      {demoView && !grading ? (
        <section className="study-submit">
          <h2>Try a sample attempt</h2>
          <p className="study-note">Each sample is a prepared answer of this question. Picking the same one always gives the same report.</p>
          <div className="study-demo-samples">
            {demoView.samples.map((sample) => (
              <button
                className="study-demo-sample"
                disabled={play.isPending}
                key={sample.id}
                onClick={() => play.mutate(sample.id)}
                type="button"
              >
                <img alt="" src={sample.thumbnailUrl} />
                <span>{sample.label}</span>
              </button>
            ))}
          </div>
          {play.isError ? <p className="study-note">That sample could not be opened.</p> : null}
        </section>
      ) : null}
      {demoView && !grading ? (
        <AnswerSheet
          attemptKey={demoView.questionId}
          classLevel={classLevel}
          mode="casual"
          onActivity={setHidePaper}
          questionIds={[demoView.questionId]}
          source="custom"
          subject={subject}
        />
      ) : null}
    </Frame>
  );
}

export function StudyPyqAttemptPage({ source }: { source: 'paper' | 'custom' }) {
  const { paperId = '' } = useParams();
  const { classLevel, subject } = useStudyScope();
  const [params] = useSearchParams();
  const [hidePaper, setHidePaper] = useState(false);
  const mode = params.get('mode') === 'exam' ? 'exam' : 'casual';
  const ids = source === 'custom' ? readBasket(classLevel, subject) : [];
  const attemptKey = source === 'paper' ? paperId : ids.join(',');
  const phase = useExamPhase(mode === 'exam', attemptKey);
  const paper = useQuery({
    queryKey: ['study-pyq', classLevel, subject, paperId],
    queryFn: () => fetchPaper(paperId, classLevel, subject),
    enabled: source === 'paper' && Boolean(paperId),
  });
  const custom = useQuery({
    queryKey: ['study-pyq-preview', classLevel, subject, ids.join(',')],
    queryFn: () => fetchQuestions(ids, classLevel, subject),
    enabled: source === 'custom' && ids.length > 0,
  });
  const questions = source === 'paper' ? paper.data?.questions ?? [] : custom.data ?? [];
  const title = source === 'paper' ? paper.data?.title ?? 'Past paper' : 'Your question paper';
  const backTo = source === 'paper'
    ? `${studyBase(classLevel, subject)}/pyqs/${paperId}`
    : `${studyBase(classLevel, subject)}/pyqs/custom/preview`;
  const showUpload = mode === 'casual' || phase?.id === 'photo';
  return (
    <Frame backLabel={source === 'paper' ? 'the paper' : 'preview'} backTo={backTo} title={title}>
      {phase && !hidePaper ? (
        <p className="study-timer">
          {phase.label}: {formatClock(phase.remaining)}
        </p>
      ) : null}
      {hidePaper ? null : <QuestionList questions={questions} renumber={source === 'custom'} />}
      {showUpload ? (
        <AnswerSheet
          attemptKey={attemptKey}
          classLevel={classLevel}
          mode={mode}
          onActivity={setHidePaper}
          paperId={source === 'paper' ? paperId : undefined}
          questionIds={ids}
          source={source}
          subject={subject}
        />
      ) : null}
    </Frame>
  );
}

function useExamPhase(enabled: boolean, attemptKey: string) {
  const storageKey = `vedora.study.pyq.exam.${attemptKey}`;
  const startedAt = useMemo(() => {
    if (!enabled || !attemptKey) return Date.now();
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return Number(existing);
    const now = Date.now();
    sessionStorage.setItem(storageKey, String(now));
    return now;
  }, [enabled, attemptKey, storageKey]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  if (!enabled) return null;
  return examPhase(Math.max(0, Math.floor((now - startedAt) / 1000)));
}

function examPhase(elapsed: number) {
  if (elapsed < READ_SECONDS) {
    return { id: 'read' as const, label: 'Reading time', remaining: READ_SECONDS - elapsed };
  }
  if (elapsed < READ_SECONDS + WRITE_SECONDS) {
    return { id: 'write' as const, label: 'Writing time', remaining: READ_SECONDS + WRITE_SECONDS - elapsed };
  }
  const photoElapsed = elapsed - READ_SECONDS - WRITE_SECONDS;
  return {
    id: 'photo' as const,
    label: 'Photograph and submit',
    remaining: Math.max(0, PHOTO_SECONDS - photoElapsed),
  };
}

function GradingPopup({
  status,
  progress,
}: {
  status: string;
  progress: PyqGradingProgress | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [line, setLine] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 400);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setLine((value) => (value + 1) % GRADING_LINES.length), 6000);
    return () => window.clearInterval(timer);
  }, []);
  const percent = gradingPercent(progress, status, now);
  return createPortal(
    <div className="study-grading" role="dialog" aria-modal="true" aria-labelledby="study-grading-title">
      <div className="study-grading__panel">
        <h2 id="study-grading-title">Grading your paper</h2>
        <p>{GRADING_LINES[line]}</p>
        <div className="study-grading__track" aria-valuemax={100} aria-valuemin={0} aria-valuenow={percent} role="progressbar">
          <span className="study-grading__bar" style={{ width: `${percent}%` }} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function formatClock(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

type PhotoPage = { id: string; file: File; previewUrl: string };
type PyqGradingProgress = {
  stage: 'ocr' | 'extract' | 'mark' | 'report';
  markedCount: number;
  totalCount: number;
  pageCount: number;
  startedAt: string;
};

type PyqAttemptView = {
  id: string;
  title: string;
  gradingStatus: string;
  stage: string | null;
  progress: PyqGradingProgress | null;
  gradingError: string | null;
  report: Parameters<typeof StudentGradingReport>[0]['report'] | null;
};

const GRADING_LINES = [
  'Analysis of your work is just as important as solving.',
  'Every page you wrote is being read with care.',
  'Mistakes are clues. We are finding what to practise next.',
  'A clear report is worth the short wait.',
  'You already did the hard part. This is the review.',
];

function gradingPercent(progress: PyqGradingProgress | null, status: string, now: number): number {
  if (status === 'COMPLETED') return 100;
  if (!progress?.startedAt) return 2;
  const pages = Math.max(1, progress.pageCount || 1);
  const questions = Math.max(1, progress.totalCount || 1);
  const ocrMs = (25 + 12 * pages) * 1000;
  const extractMs = 20_000;
  const markMs = 10_000 * questions;
  const reportMs = 3_000;
  const total = ocrMs + extractMs + markMs + reportMs;
  const ocrEnd = ocrMs / total;
  const extractEnd = (ocrMs + extractMs) / total;
  const markEnd = (ocrMs + extractMs + markMs) / total;
  const started = Date.parse(progress.startedAt);
  const elapsed = Number.isFinite(started) ? Math.max(0, now - started) : 0;
  const creep = (used: number, budget: number) => Math.min(0.98, Math.max(0, used) / budget);
  let ratio = ocrEnd;
  if (progress.stage === 'ocr') ratio = creep(elapsed, ocrMs) * ocrEnd;
  else if (progress.stage === 'extract') {
    ratio = ocrEnd + creep(elapsed - ocrMs, extractMs) * (extractEnd - ocrEnd);
  } else if (progress.stage === 'mark') {
    const marked = progress.totalCount ? progress.markedCount / progress.totalCount : 0;
    const perQuestion = markMs / questions;
    const timeQuestions = Math.max(0, elapsed - ocrMs - extractMs) / perQuestion;
    const shown = Math.max(marked * questions, Math.min(timeQuestions, progress.markedCount + 0.98));
    ratio = extractEnd + Math.min(0.98, shown / questions) * (markEnd - extractEnd);
  } else {
    ratio = markEnd + creep(elapsed - ocrMs - extractMs - markMs, reportMs) * (1 - markEnd);
  }
  return Math.max(2, Math.min(99, Math.round(ratio * 100)));
}

export function AnswerSheet({
  source,
  paperId,
  questionIds,
  mode,
  attemptKey,
  classLevel,
  subject,
  onActivity,
}: {
  source: 'paper' | 'custom' | 'practice';
  paperId?: string;
  questionIds: string[];
  mode: 'exam' | 'casual';
  attemptKey: string;
  classLevel: string;
  subject: VedoraSubject;
  onActivity: (hidePaper: boolean) => void;
}) {
  const storageKey = `vedora.study.pyq.grade.${source}.${attemptKey}`;
  const [attemptId, setAttemptId] = useState(() => sessionStorage.getItem(storageKey));
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PhotoPage[]>([]);
  const [fileError, setFileError] = useState('');
  const attempt = useQuery({
    queryKey: ['study-pyq-attempt', attemptId],
    queryFn: () => get<PyqAttemptView>(`/students/study/pyqs/attempts/${attemptId}`),
    enabled: Boolean(attemptId),
    refetchInterval: (query) => {
      const status = query.state.data?.gradingStatus;
      return status === 'QUEUED' || status === 'PROCESSING' ? 4000 : false;
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.set('source', source);
      formData.set('mode', mode);
      formData.set('classLevel', classLevel);
      formData.set('subject', subject);
      if (paperId) formData.set('paperId', paperId);
      formData.set('questionIds', JSON.stringify(questionIds));
      if (pdfFile) {
        formData.append('files', pdfFile);
        formData.set('pageNumbers', JSON.stringify([1]));
      } else {
        pages.forEach((page) => formData.append('files', page.file));
        formData.set('pageNumbers', JSON.stringify(pages.map((_, index) => index + 1)));
      }
      return post<{ id: string }>('/students/study/pyqs/attempts', formData, { timeout: 120_000 });
    },
    onSuccess: (result) => {
      sessionStorage.setItem(storageKey, result.id);
      setAttemptId(result.id);
      setPdfFile(null);
      setPages((current) => {
        current.forEach((page) => URL.revokeObjectURL(page.previewUrl));
        return [];
      });
    },
  });
  const queryClient = useQueryClient();
  const status = attempt.data?.gradingStatus;
  const grading = status === 'QUEUED' || status === 'PROCESSING';
  const canReplace = status === 'COMPLETED' || status === 'FAILED';
  useEffect(() => {
    onActivity(grading || status === 'COMPLETED');
  }, [grading, onActivity, status]);
  useEffect(() => {
    if (status === 'COMPLETED') void queryClient.invalidateQueries({ queryKey: ['study-pyqs', classLevel, subject] });
  }, [classLevel, queryClient, status, subject]);

  const validate = (file: File) => {
    const extension = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
    const accepted = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'];
    const extensions = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif'];
    if (!accepted.includes(file.type) && !(file.type === '' && extensions.includes(extension))) {
      return 'Upload a PDF, or photos in PNG, JPG, or WEBP.';
    }
    if (file.size > MAX_UPLOAD_BYTES) return 'Each file must be 16 MB or smaller.';
    return '';
  };

  const onPdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setFileError('Upload one PDF. For separate pages, take one photo per page.');
      return;
    }
    const error = validate(file);
    if (error) {
      setFileError(error);
      return;
    }
    setFileError('');
    setPdfFile(file);
    setPages((current) => {
      current.forEach((page) => URL.revokeObjectURL(page.previewUrl));
      return [];
    });
  };

  const onPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    const next: PhotoPage[] = [];
    for (const file of selected) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|heic|heif)$/i.test(file.name)) {
        setFileError('Choose one photo per page, or upload a single PDF.');
        return;
      }
      const error = validate(file);
      if (error) {
        setFileError(error);
        return;
      }
      next.push({
        id: `${file.name}-${file.size}-${Date.now()}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    setFileError('');
    setPdfFile(null);
    setPages((current) => [...current, ...next]);
  };

  return (
    <section className="study-submit">
      {grading ? (
        <GradingPopup progress={attempt.data?.progress ?? null} status={status ?? 'QUEUED'} />
      ) : null}
      {status === 'FAILED' ? (
        <p className="study-note">
          Grading could not finish. Your pages were saved. Submit them again.
          {attempt.data?.gradingError ? ` ${attempt.data.gradingError}` : ''}
        </p>
      ) : null}
      {!grading ? <h2>Submit your answers</h2> : null}
      {attempt.data?.report && !grading ? (
        <StudentGradingReport conceptChat={{ attemptId: attempt.data.id }} report={attempt.data.report} />
      ) : null}
      {!grading ? (
        <>
          {canReplace ? <p className="study-note">Upload a replacement answer sheet if you want this paper graded again.</p> : (
            <p className="study-note">Upload one PDF, or take one photo per page.</p>
          )}
          <div className="study-actions">
            <label className="student-upload-row">
              <span className="student-upload-chip">Upload PDF</span>
              <input accept=".pdf,application/pdf" onChange={onPdf} type="file" />
            </label>
            <label className="student-upload-row">
              <span className="student-upload-chip">Take photo</span>
              <input accept="image/*" capture="environment" multiple onChange={onPhotos} type="file" />
            </label>
          </div>
          {pdfFile ? <p className="study-note">{pdfFile.name}</p> : null}
          {pages.length ? (
            <ol className="study-submit__pages">
              {pages.map((page, index) => (
                <li key={page.id}>
                  <img alt="" src={page.previewUrl} />
                  <span>Page {index + 1}</span>
                  <button
                    onClick={() => {
                      URL.revokeObjectURL(page.previewUrl);
                      setPages((current) => current.filter((item) => item.id !== page.id));
                    }}
                    type="button"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
          {fileError ? <p className="study-note">{fileError}</p> : null}
          {submit.isError ? <p className="study-note">The answer sheet could not be submitted.</p> : null}
          <div className="study-actions">
            <button
              disabled={submit.isPending || (!pdfFile && !pages.length)}
              onClick={() => submit.mutate()}
              type="button"
            >
              {submit.isPending ? 'Submitting…' : 'Submit answer sheet'}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}

function ChapterBands({
  questions,
  selected,
  onToggle,
}: {
  questions: PyqQuestion[];
  selected: string[];
  onToggle: (id: string, marks: number | null) => void;
}) {
  const bands = groupPyqMarkBands(expandTopLevelOr(questions));
  if (!bands.length) return null;
  return (
    <div className="study-bands">
      {bands.map((band) => (
        <section className="study-band" key={band.marks}>
          <h2>{pyqBandHeading(band.title, band.items.map((item) => item.number))}</h2>
          <div className="study-area__cards">
            {band.items.map(({ question, number }) => (
              <QuestionCard
                key={question.id}
                numberLabel={String(number)}
                onToggle={() => onToggle(question.id, question.maxMarks)}
                question={question}
                selected={selected.includes(question.id)}
                sourceLabel={question.sourceLabel}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function QuestionList({
  questions,
  renumber,
  onEditSolution,
}: {
  questions: PyqQuestion[];
  renumber: boolean;
  onEditSolution?: (question: PyqQuestion) => void;
}) {
  if (!questions.length) return <p className="study-area__empty">No questions to show.</p>;
  return (
    <div className="study-area__cards">
      {questions.map((question, index) => (
        <QuestionCard
          key={question.id}
          numberLabel={renumber ? String(index + 1) : formatPyqNumber(question.questionKey)}
          onEditSolution={onEditSolution ? () => onEditSolution(question) : undefined}
          paperNumber={renumber ? String(index + 1) : undefined}
          question={question}
          sourceLabel={question.sourceLabel}
        />
      ))}
    </div>
  );
}

function QuestionCard({
  question,
  numberLabel,
  paperNumber,
  sourceLabel,
  selected,
  onToggle,
  onEditSolution,
}: {
  question: PyqQuestion;
  numberLabel: string;
  paperNumber?: string;
  sourceLabel?: string | null;
  selected?: boolean;
  onToggle?: () => void;
  onEditSolution?: () => void;
}) {
  const diagrams = question.assets.filter(
    (asset) => asset.role === 'diagram' && !STEM_DIAGRAM_HIDDEN.has(question.id),
  );
  const orGroup = question.choiceMode === 'one' && question.children.some((child) => child.nodeKind === 'alternative');
  const parts = orGroup ? [] : question.children;
  const alternatives = orGroup ? question.children.filter((child) => child.nodeKind === 'alternative') : [];
  return (
    <article className="study-question">
      <header>
        <div className="study-question__title">
          {onToggle ? (
            <input checked={Boolean(selected)} onChange={onToggle} type="checkbox" />
          ) : null}
          <strong>{numberLabel}</strong>
          {sourceLabel ? <span className="study-source">{sourceLabel}</span> : null}
        </div>
        {onEditSolution ? (
          <button className="study-solution-open" onClick={onEditSolution} type="button">
            Solution
          </button>
        ) : null}
        {question.maxMarks != null ? <span>{question.maxMarks} marks</span> : null}
      </header>
      {question.contentMd ? <CorrectorMathText mode="block" text={preparePyqStem(question.contentMd)} /> : null}
      {diagrams.map((asset) => (
        <img alt="" className="study-figure" key={asset.id} src={asset.url} />
      ))}
      {question.options.length ? (
        <ol className="study-options">
          {question.options.map((option) => (
            <li key={option.label}>
              <strong>{option.label}.</strong> <CorrectorMathText mode="inline" text={option.contentMd} />
              {question.assets
                .filter((asset) => asset.role === 'option_image' && asset.optionLabel === option.label)
                .map((asset) => (
                  <img alt="" className="study-figure" key={asset.id} src={asset.url} />
                ))}
            </li>
          ))}
        </ol>
      ) : null}
      {alternatives.length ? (
        <div className="study-area__cards">
          {alternatives.map((child) => (
            <QuestionCard
              key={child.id}
              numberLabel={paperNumber ? withPaperNumber(child.questionKey, paperNumber) : formatPyqNumber(child.questionKey)}
              paperNumber={paperNumber}
              question={child}
            />
          ))}
        </div>
      ) : null}
      {parts.map((child) => (
        <QuestionCard
          key={child.id}
          numberLabel={paperNumber ? withPaperNumber(child.questionKey, paperNumber) : formatPyqNumber(child.questionKey)}
          paperNumber={paperNumber}
          question={child}
        />
      ))}
    </article>
  );
}

function SolutionEditor({
  question,
  paperId,
  onClose,
}: {
  question: PyqQuestion;
  paperId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const params = useParams();
  const [working, setWorking] = useState(question.solution?.solution ?? '');
  const [finalAnswer, setFinalAnswer] = useState(question.solution?.finalAnswer ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setSaving(true);
    setError('');
    try {
      await patch(`/students/study/pyqs/questions/${question.id}/solution`, {
        solution: working,
        finalAnswer,
        keyIdea: question.solution?.keyIdea ?? null,
        class: params.classLevel,
        subject: params.subject === 'physics' ? 'physics' : 'maths',
      });
      await queryClient.invalidateQueries({ queryKey: ['study-pyq', paperId] });
      onClose();
    } catch {
      setError('The solution could not be saved.');
      setSaving(false);
    }
  }

  return (
    <div className="study-solution">
      <div className="study-solution__panel">
        <header>
          <strong>{formatPyqNumber(question.questionKey)}</strong>
          <button onClick={onClose} type="button">Close</button>
        </header>
        {!question.solution ? <p className="study-area__empty">No generated solution yet. You can write one here.</p> : null}
        <label>
          Working
          <textarea onChange={(event) => setWorking(event.target.value)} value={working} />
        </label>
        <label>
          Final answer
          <textarea onChange={(event) => setFinalAnswer(event.target.value)} value={finalAnswer} />
        </label>
        {error ? <p className="study-area__empty">{error}</p> : null}
        <div className="study-actions">
          <button disabled={saving} onClick={() => void save()} type="button">
            {saving ? 'Saving…' : 'Save solution'}
          </button>
        </div>
      </div>
    </div>
  );
}
