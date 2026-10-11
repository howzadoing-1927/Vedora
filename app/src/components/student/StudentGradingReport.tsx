import { useEffect, useId, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import AuthBlobImage from '../AuthBlobImage';
import CorrectorMathText from '../CorrectorMathText';
import { sortByQuestionNumber } from '../../lib/grading/compare-question-numbers';
import { stripSolutionLeak } from '../../lib/strip-solution-leak';
import { useStudentAccess } from '../../lib/student-access';
import { askSolutionDoubt, askStudyDoubt, explainSolutionConcept, explainStudyConcept, type StudentGradingResult } from '../../lib/queries';

type SolutionConceptChat =
  | { classId: string; assignmentId: string }
  | { attemptId: string };

type Report = NonNullable<StudentGradingResult['report']>;
type ReportItem = Report['items'][number];

const SEVERITY_CLASS: Record<string, string> = {
  minor: 'severity-minor',
  moderate: 'severity-moderate',
  major: 'severity-major',
};

function isMcqReportItem(item: Pick<ReportItem, 'kind' | 'questionType'>) {
  return [item.kind, item.questionType].some(
    (value) => String(value ?? '').trim().toLowerCase() === 'mcq',
  );
}

function CollapsibleSection({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="report-collapse">
      <button
        aria-expanded={open}
        className="report-collapse__toggle"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span>{title}</span>
        <ChevronDown
          aria-hidden="true"
          className={
            open
              ? 'report-collapse__chevron report-collapse__chevron--open'
              : 'report-collapse__chevron'
          }
          size={18}
        />
      </button>
      {open ? <div className="report-collapse__body">{children}</div> : null}
    </section>
  );
}

type ChatTurn = { role: 'user' | 'assistant'; text: string };
type ConceptThread = { messages: ChatTurn[]; hidden: boolean };

function modelSolutionBody(solution: NonNullable<ReportItem['modelSolution']>): string {
  const continuous = solution.solution?.trim();
  const raw = continuous
    ? continuous
    : solution.steps
        .map((step) => step.text.trim())
        .filter(Boolean)
        .join('\n\n');
  return stripSolutionLeak(raw);
}

function solutionHasConceptMarkers(text: string, conceptCount: number): boolean {
  if (conceptCount <= 0) return false;
  return Array.from({ length: conceptCount }, (_, index) => text.includes(`[[c${index}]]`)).every(Boolean);
}

function SolutionWithConcepts({
  text,
  concepts,
  activeConcept,
  onConcept,
  buttonRefs,
}: {
  text: string;
  concepts: Array<{ name: string; whyUsed: string }>;
  activeConcept: string | null;
  onConcept: (name: string) => void;
  buttonRefs: MutableRefObject<Record<string, HTMLButtonElement | null>>;
}) {
  const marked = solutionHasConceptMarkers(text, concepts.length) ? text : text.replace(/\[\[c\d+\]\]/g, '');
  const parts = marked.split(/(\[\[c\d+\]\])/g);
  return (
    <div className="model-solution__prose">
      {parts.map((part, index) => {
        const match = part.match(/^\[\[c(\d+)\]\]$/);
        if (match) {
          const concept = concepts[Number(match[1])];
          if (!concept) return null;
          return (
            <button
              className={`model-solution__concept-btn${activeConcept === concept.name ? ' is-active' : ''}`}
              key={`${concept.name}-${index}`}
              onClick={() => onConcept(concept.name)}
              ref={(node) => {
                buttonRefs.current[concept.name] = node;
              }}
              type="button"
            >
              {concept.name}
            </button>
          );
        }
        if (!part.trim()) return null;
        return <CorrectorMathText key={`text-${index}`} mode="block" text={part} />;
      })}
    </div>
  );
}

function ModelSolutionSection({
  item,
  conceptChat,
}: {
  item: ReportItem;
  conceptChat?: SolutionConceptChat;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const solution = item.modelSolution;
  const concepts = solution?.concepts?.filter((concept) => concept.name.trim()) ?? [];
  const [activeConcept, setActiveConcept] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, ConceptThread>>({});
  const [conceptDraft, setConceptDraft] = useState('');
  const [conceptPending, setConceptPending] = useState(false);
  const [conceptError, setConceptError] = useState<string | null>(null);
  const [doubtMessages, setDoubtMessages] = useState<ChatTurn[]>([]);
  const [doubtDraft, setDoubtDraft] = useState('');
  const [doubtPending, setDoubtPending] = useState(false);
  const [doubtError, setDoubtError] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const solutionBodyRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { readOnly } = useStudentAccess();
  const activeThread = activeConcept ? threads[activeConcept] : undefined;
  const showConceptCard = Boolean(activeConcept && activeThread && !activeThread.hidden);

  useEffect(() => {
    if (!open) return undefined;
    solutionBodyRef.current?.scrollTo({ top: 0 });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  function scrollButtonIntoSolution(name: string) {
    const button = buttonRefs.current[name];
    const scroller = button?.closest('.model-solution-modal__body');
    if (!button || !(scroller instanceof HTMLElement)) return;
    const buttonRect = button.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const top = scroller.scrollTop + (buttonRect.top - scrollerRect.top) - 24;
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  async function ask(concept: string, history: ChatTurn[]) {
    if (readOnly || !conceptChat) return;
    setConceptPending(true);
    setConceptError(null);
    setActiveConcept(concept);
    setThreads((current) => ({
      ...current,
      [concept]: { messages: history, hidden: false },
    }));
    try {
      const reply = 'attemptId' in conceptChat
        ? await explainStudyConcept(conceptChat.attemptId, {
          questionNumber: item.questionNumber,
          concept,
          messages: history,
        })
        : await explainSolutionConcept(conceptChat.classId, conceptChat.assignmentId, {
          questionNumber: item.questionNumber,
          concept,
          messages: history,
        });
      setThreads((current) => ({
        ...current,
        [concept]: { messages: [...history, { role: 'assistant', text: reply.text }], hidden: false },
      }));
    } catch (err) {
      setConceptError(err instanceof Error ? err.message : 'The explanation could not be written.');
    } finally {
      setConceptPending(false);
    }
  }

  function openConcept(name: string) {
    const existing = threads[name];
    setActiveConcept(name);
    setConceptDraft('');
    setConceptError(null);
    if (existing?.messages.length) {
      setThreads((current) => ({
        ...current,
        [name]: { ...existing, hidden: false },
      }));
      return;
    }
    if (readOnly) return;
    void ask(name, []);
  }

  function sendFollowUp() {
    const text = conceptDraft.trim();
    if (!text || !activeConcept || conceptPending) return;
    const history = [...(threads[activeConcept]?.messages ?? []), { role: 'user' as const, text }];
    setConceptDraft('');
    void ask(activeConcept, history);
  }

  function markUnderstood() {
    if (!activeConcept) return;
    const name = activeConcept;
    setThreads((current) => ({
      ...current,
      [name]: { messages: current[name]?.messages ?? [], hidden: true },
    }));
    scrollButtonIntoSolution(name);
  }

  async function sendDoubt() {
    const text = doubtDraft.trim();
    if (readOnly || !text || !conceptChat || doubtPending) return;
    const history = [...doubtMessages, { role: 'user' as const, text }];
    setDoubtMessages(history);
    setDoubtDraft('');
    setDoubtPending(true);
    setDoubtError(null);
    try {
      const reply = 'attemptId' in conceptChat
        ? await askStudyDoubt(conceptChat.attemptId, {
          questionNumber: item.questionNumber,
          messages: history,
        })
        : await askSolutionDoubt(conceptChat.classId, conceptChat.assignmentId, {
          questionNumber: item.questionNumber,
          messages: history,
        });
      setDoubtMessages([...history, { role: 'assistant', text: reply.text }]);
    } catch (err) {
      setDoubtError(err instanceof Error ? err.message : 'The reply could not be written.');
    } finally {
      setDoubtPending(false);
    }
  }

  const body = solution ? modelSolutionBody(solution) : '';
  if (!solution || !body) {
    return (
      <section className="model-solution">
        <p className="model-solution__unavailable" role="status">
          Solution unavailable for this question
        </p>
      </section>
    );
  }

  return (
    <section className="model-solution">
      <button className="model-solution__toggle" onClick={() => setOpen(true)} type="button">
        Solution
      </button>

      {open ? createPortal(
        <div className="edvera-main-app">
        <div className="corrector-report">
        <div
          aria-labelledby={titleId}
          aria-modal="true"
          className="model-solution-modal"
          onClick={() => setOpen(false)}
          role="dialog"
        >
          <div
            className="model-solution-modal__panel"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="model-solution-modal__header">
              <h3 id={titleId}>Solution — Question {item.questionNumber}</h3>
              <button
                aria-label="Close solution"
                className="model-solution-modal__close"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="model-solution-modal__body" ref={solutionBodyRef}>
              <SolutionWithConcepts
                activeConcept={showConceptCard ? activeConcept : null}
                buttonRefs={buttonRefs}
                concepts={concepts}
                onConcept={openConcept}
                text={body}
              />

              {solution.finalAnswer ? (
                <p className="model-solution__final">
                  <strong>Final answer:</strong>{' '}
                  <CorrectorMathText mode="inline" text={solution.finalAnswer} />
                </p>
              ) : null}

              {solution.keyIdea ? (
                <p className="model-solution__final">
                  <strong>Key idea:</strong>{' '}
                  <CorrectorMathText mode="inline" text={solution.keyIdea} />
                </p>
              ) : null}

              {conceptChat ? (
                <section className="model-solution__doubts">
                  <h4>Ask doubts</h4>
                  <p>Ask a doubt about this question.</p>
                  <div className="model-solution__thread" role="log">
                    {doubtMessages.map((message, index) => (
                      <div className={`model-solution__turn model-solution__turn--${message.role}`} key={`doubt-${message.role}-${index}`}>
                        <span className="model-solution__speaker">{message.role === 'user' ? 'You' : 'Tutor'}</span>
                        <CorrectorMathText mode="block" text={message.text} />
                      </div>
                    ))}
                    {doubtPending ? <p className="model-solution__status">Writing…</p> : null}
                    {doubtError ? <p className="model-solution__status model-solution__status--error">{doubtError}</p> : null}
                  </div>
                  <form
                    className="model-solution__composer"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sendDoubt();
                    }}
                  >
                    <input
                      aria-label="Ask a doubt about this question"
                      disabled={readOnly || doubtPending}
                      onChange={(event) => setDoubtDraft(event.target.value)}
                      placeholder="Ask a doubt about this question"
                      value={doubtDraft}
                    />
                    <button disabled={readOnly || doubtPending || !doubtDraft.trim()} type="submit">Send</button>
                  </form>
                </section>
              ) : null}
            </div>

            {showConceptCard && activeConcept && activeThread ? (
              <section className="model-solution__concept-card" ref={cardRef}>
                <div className="model-solution__concept-card-head">
                  <h4>{activeConcept}</h4>
                  <button onClick={markUnderstood} type="button">Understood</button>
                </div>
                <div className="model-solution__thread" role="log">
                  {activeThread.messages.map((message, index) => (
                    <div className={`model-solution__turn model-solution__turn--${message.role}`} key={`${activeConcept}-${message.role}-${index}`}>
                      <span className="model-solution__speaker">{message.role === 'user' ? 'You' : 'Tutor'}</span>
                      <CorrectorMathText mode="block" text={message.text} />
                    </div>
                  ))}
                  {conceptPending ? <p className="model-solution__status">Writing…</p> : null}
                  {conceptError ? <p className="model-solution__status model-solution__status--error">{conceptError}</p> : null}
                </div>
                <form
                  className="model-solution__composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    sendFollowUp();
                  }}
                >
                  <input
                    aria-label="Ask about this concept"
                    disabled={readOnly || conceptPending}
                    onChange={(event) => setConceptDraft(event.target.value)}
                    placeholder="What do you want clarified?"
                    value={conceptDraft}
                  />
                  <button disabled={readOnly || conceptPending || !conceptDraft.trim()} type="submit">Send</button>
                </form>
              </section>
            ) : null}

            <div className="model-solution-modal__actions">
              <button
                className="model-solution__toggle"
                onClick={() => setOpen(false)}
                type="button"
              >
                Close
              </button>
            </div>
          </div>
        </div>
        </div>
        </div>,
        document.body,
      ) : null}
    </section>
  );
}

function ResultCard({
  item,
  showStudentAnswer,
  conceptChat,
}: {
  item: ReportItem;
  showStudentAnswer: 'always' | 'mcq-only';
  conceptChat?: SolutionConceptChat;
}) {
  const lowConfidence = item.confidence != null && item.confidence < 0.8;
  const studentWork = item.studentWork;
  const studentAnswer = item.extractedAnswer;
  const showAnswer =
    Boolean(studentAnswer) &&
    (showStudentAnswer === 'always' || isMcqReportItem(item));

  return (
    <article className="result-card">
      <header>
        <h3>Question {item.questionNumber}</h3>
        <span className="marks">
          {item.awardedMarks ?? 0}/{item.maxMarks} marks
        </span>
      </header>

      {lowConfidence ? (
        <p className="warning-banner">
          Low extraction confidence ({Math.round((item.confidence ?? 0) * 100)}%).
          Review the extracted answer before trusting marks.
        </p>
      ) : null}

      {item.feedback ? (
        <p className="banner">
          <CorrectorMathText mode="inline" text={item.feedback} />
        </p>
      ) : null}

      {item.prompt || item.diagramImageUrls?.length ? (
        <section>
          <h4>Problem</h4>
          {item.prompt ? <CorrectorMathText mode="block" text={item.prompt} /> : null}
          {item.diagramImageUrls?.length ? (
            <div className="ws-diagrams">
              {item.diagramImageUrls.map((src, index) => (
                <AuthBlobImage
                  key={`${src}-${index}`}
                  alt="Question diagram"
                  className="ws-diagram ws-diagram--image"
                  src={src}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {showAnswer ? (
        <section>
          <h4>Student answer</h4>
          <CorrectorMathText mode="inline" text={studentAnswer ?? ''} />
        </section>
      ) : null}

      {studentWork ? (
        <CollapsibleSection title="Student work">
          <CorrectorMathText mode="block" text={studentWork} />
        </CollapsibleSection>
      ) : null}

      {item.strengths?.length ? (
        <section>
          <h4>Strengths</h4>
          <ul className="strength-list">
            {item.strengths.map((strength) => (
              <li className="strength-item" key={strength}>
                <CorrectorMathText text={strength} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {item.markingRationale ? (
        <CollapsibleSection title="Marking rationale">
          <CorrectorMathText text={item.markingRationale} />
        </CollapsibleSection>
      ) : null}

      {item.conceptualWeaknesses?.length ? (
        <section>
          <h4>What to improve</h4>
          <ul className="weakness-list">
            {item.conceptualWeaknesses.map((weakness, index) => (
              <li className="weakness-item" key={`${weakness.area}-${index}`}>
                <div className="weakness-header">
                  <strong>{weakness.area}</strong>
                  <span className={`severity-badge ${SEVERITY_CLASS[weakness.severity.toLowerCase()] ?? ''}`}>
                    {weakness.severity}
                  </span>
                </div>
                <div>
                  <CorrectorMathText mode="auto" text={weakness.description} />
                </div>
                {weakness.evidence ? (
                  <div className="weakness-evidence">
                    <em>From your work:</em> <CorrectorMathText mode="auto" text={weakness.evidence} />
                  </div>
                ) : null}
                {weakness.remediation ? (
                  <div className="weakness-remediation">
                    <em>Try this:</em> <CorrectorMathText mode="auto" text={weakness.remediation} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ModelSolutionSection conceptChat={conceptChat} item={item} />
    </article>
  );
}

export default function StudentGradingReport({
  report,
  teacherNote,
  compact = false,
  showStudentAnswer = 'always',
  conceptChat,
}: {
  report: Report;
  teacherNote?: string | null;
  compact?: boolean;
  showStudentAnswer?: 'always' | 'mcq-only';
  conceptChat?: SolutionConceptChat;
}) {
  return (
    <div className={`student-grading-report corrector-report${compact ? ' student-grading-report--compact' : ''}`}>
      <div className="candidate-result-header">
        <div className="student-grading-report__summary">
          <div className="candidate-score">
            <span className="candidate-name">Your score</span>
            <span className="marks">{report.scoreEarned} / {report.scorePossible} marks</span>
          </div>
          <p className="student-grading-report__verdict">{report.verdict}</p>
        </div>
      </div>

      <div className="candidate-items">
        {sortByQuestionNumber(report.items).map((item) => (
          <ResultCard conceptChat={conceptChat} item={item} key={item.questionNumber} showStudentAnswer={showStudentAnswer} />
        ))}
      </div>

      {teacherNote ? (
        <div className="student-note-banner">
          <CorrectorMathText text={teacherNote} />
        </div>
      ) : null}
    </div>
  );
}
