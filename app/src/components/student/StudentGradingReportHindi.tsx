import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import AuthBlobImage from '../AuthBlobImage';
import CorrectorMathText from '../CorrectorMathText';
import { sortByQuestionNumber } from '../../lib/grading/compare-question-numbers';
import type { StudentGradingResult } from '../../lib/queries';
import { stripSolutionLeak } from '../../lib/strip-solution-leak';

type Report = NonNullable<StudentGradingResult['report']>;
type ReportItem = Report['items'][number];

const SEVERITY_CLASS: Record<string, string> = {
  minor: 'severity-minor',
  moderate: 'severity-moderate',
  major: 'severity-major',
};

const SEVERITY_LABEL: Record<string, string> = {
  minor: 'छोटा',
  moderate: 'मध्यम',
  major: 'बड़ा',
};

const VERDICT_HI: Record<string, string> = {
  'You did well on most questions. A few small things to fix.':
    'अधिकतर प्रश्नों में आपने अच्छा किया। कुछ छोटी बातें सुधारनी हैं।',
  'Good try. Some parts were right, and some topics need more practice.':
    'अच्छा प्रयास। कुछ भाग सही थे, और कुछ विषयों पर और अभ्यास चाहिए।',
  'This one was hard. Practice the topics below and try similar questions again.':
    'यह कठिन रहा। नीचे के विषयों का अभ्यास करें और ऐसे ही प्रश्न फिर से हल करें।',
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

function ModelSolutionSection({ item }: { item: ReportItem }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const solutionBodyRef = useRef<HTMLDivElement | null>(null);
  const solution = item.modelSolution;

  useEffect(() => {
    if (!open) return undefined;
    solutionBodyRef.current?.scrollTo({ top: 0 });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const body = solution ? modelSolutionBody(solution) : '';
  if (!solution || !body) {
    return (
      <section className="model-solution">
        <p className="model-solution__unavailable" role="status">
          इस प्रश्न का हल उपलब्ध नहीं है
        </p>
      </section>
    );
  }

  return (
    <section className="model-solution">
      <button className="model-solution__toggle" onClick={() => setOpen(true)} type="button">
        हल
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
              <h3 id={titleId}>हल — प्रश्न {item.questionNumber}</h3>
              <button
                aria-label="हल बंद करें"
                className="model-solution-modal__close"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="model-solution-modal__body" ref={solutionBodyRef}>
              <div className="model-solution__prose">
                <CorrectorMathText mode="block" text={body} />
              </div>

              {solution.finalAnswer ? (
                <p className="model-solution__final">
                  <strong>अंतिम उत्तर:</strong>{' '}
                  <CorrectorMathText mode="inline" text={solution.finalAnswer} />
                </p>
              ) : null}

              {solution.keyIdea ? (
                <p className="model-solution__final">
                  <strong>मुख्य बात:</strong>{' '}
                  <CorrectorMathText mode="inline" text={solution.keyIdea} />
                </p>
              ) : null}
            </div>

            <div className="model-solution-modal__actions">
              <button
                className="model-solution__toggle"
                onClick={() => setOpen(false)}
                type="button"
              >
                बंद करें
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
}: {
  item: ReportItem;
  showStudentAnswer: 'always' | 'mcq-only';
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
        <h3>प्रश्न {item.questionNumber}</h3>
        <span className="marks">
          {item.awardedMarks ?? 0}/{item.maxMarks} अंक
        </span>
      </header>

      {lowConfidence ? (
        <p className="warning-banner">
          पढ़ने का भरोसा कम है ({Math.round((item.confidence ?? 0) * 100)}%)।
          अंक मानने से पहले निकाला गया उत्तर देख लें।
        </p>
      ) : null}

      {item.feedback ? (
        <p className="banner">
          <CorrectorMathText mode="inline" text={item.feedback} />
        </p>
      ) : null}

      {item.prompt || item.diagramImageUrls?.length ? (
        <section>
          <h4>समस्या</h4>
          {item.prompt ? <CorrectorMathText mode="block" text={item.prompt} /> : null}
          {item.diagramImageUrls?.length ? (
            <div className="ws-diagrams">
              {item.diagramImageUrls.map((src, index) => (
                <AuthBlobImage
                  key={`${src}-${index}`}
                  alt="प्रश्न का चित्र"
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
          <h4>विद्यार्थी का उत्तर</h4>
          <CorrectorMathText mode="inline" text={studentAnswer ?? ''} />
        </section>
      ) : null}

      {studentWork ? (
        <CollapsibleSection title="विद्यार्थी का कार्य">
          <CorrectorMathText mode="block" text={studentWork} />
        </CollapsibleSection>
      ) : null}

      {item.strengths?.length ? (
        <section>
          <h4>अच्छे बिंदु</h4>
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
        <CollapsibleSection title="अंक क्यों">
          <CorrectorMathText text={item.markingRationale} />
        </CollapsibleSection>
      ) : null}

      {item.conceptualWeaknesses?.length ? (
        <section>
          <h4>क्या सुधारें</h4>
          <ul className="weakness-list">
            {item.conceptualWeaknesses.map((weakness, index) => (
              <li className="weakness-item" key={`${weakness.area}-${index}`}>
                <div className="weakness-header">
                  <strong>{weakness.area}</strong>
                  <span className={`severity-badge ${SEVERITY_CLASS[weakness.severity.toLowerCase()] ?? ''}`}>
                    {SEVERITY_LABEL[weakness.severity.toLowerCase()] ?? weakness.severity}
                  </span>
                </div>
                <div>
                  <CorrectorMathText mode="auto" text={weakness.description} />
                </div>
                {weakness.evidence ? (
                  <div className="weakness-evidence">
                    <em>आपके काम से:</em> <CorrectorMathText mode="auto" text={weakness.evidence} />
                  </div>
                ) : null}
                {weakness.remediation ? (
                  <div className="weakness-remediation">
                    <em>यह करके देखें:</em> <CorrectorMathText mode="auto" text={weakness.remediation} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ModelSolutionSection item={item} />
    </article>
  );
}

export default function StudentGradingReportHindi({
  report,
  teacherNote,
  compact = false,
  showStudentAnswer = 'always',
}: {
  report: Report;
  teacherNote?: string | null;
  compact?: boolean;
  showStudentAnswer?: 'always' | 'mcq-only';
}) {
  return (
    <div className={`student-grading-report corrector-report${compact ? ' student-grading-report--compact' : ''}`}>
      <div className="candidate-result-header">
        <div className="student-grading-report__summary">
          <div className="candidate-score">
            <span className="candidate-name">आपका अंक</span>
            <span className="marks">{report.scoreEarned} / {report.scorePossible} अंक</span>
          </div>
          <p className="student-grading-report__verdict">{VERDICT_HI[report.verdict] ?? report.verdict}</p>
        </div>
      </div>

      <div className="candidate-items">
        {sortByQuestionNumber(report.items).map((item) => (
          <ResultCard item={item} key={item.questionNumber} showStudentAnswer={showStudentAnswer} />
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
