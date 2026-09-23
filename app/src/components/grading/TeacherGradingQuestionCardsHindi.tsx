import { useState } from 'react';
import CorrectorMathText from '../CorrectorMathText';
import { sortByQuestionNumber } from '../../lib/grading/compare-question-numbers';
import { severityClass, type MarkingStepResult, type TeacherGradingReportItem } from '../../types/grading';

const STATUS_LABEL: Record<MarkingStepResult['status'], string> = {
  AWARDED: 'पूरे अंक',
  PARTIAL: 'आधे अंक',
  DEDUCTED: 'काटे गए',
  NOT_ATTEMPTED: 'प्रयास नहीं',
};

const STATUS_CLASS: Record<MarkingStepResult['status'], string> = {
  AWARDED: 'marking-step--awarded',
  PARTIAL: 'marking-step--partial',
  DEDUCTED: 'marking-step--deducted',
  NOT_ATTEMPTED: 'marking-step--missing',
};

function HindiStepwiseMarking({ steps }: { steps: MarkingStepResult[] }) {
  if (!steps.length) return null;

  return (
    <section className="marking-steps">
      <h5>अंक का प्रमाण</h5>
      <ol className="marking-steps__list">
        {steps.map((step) => (
          <li className={`marking-step ${STATUS_CLASS[step.status]}`} key={step.stepId}>
            <div className="marking-step__head">
              <span className="marking-step__criterion">
                {step.order}. <CorrectorMathText mode="inline" text={step.criterion} />
              </span>
              <span className="marking-step__marks">
                {step.awardedMarks}/{step.maxMarks}
              </span>
            </div>
            <p className="marking-step__status">{STATUS_LABEL[step.status]}</p>
            {step.evidenceQuote && step.evidenceQuote !== '(none)' ? (
              <p className="marking-step__evidence">
                प्रमाण: <CorrectorMathText mode="inline" text={step.evidenceQuote} />
              </p>
            ) : null}
            {step.reason ? (
              <p className="marking-step__reason">
                <CorrectorMathText mode="inline" text={step.reason} />
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function TeacherQuestionCard({ item }: { item: TeacherGradingReportItem }) {
  const [expanded, setExpanded] = useState(false);
  const gapAreas = item.conceptualWeaknesses?.map((weakness) => weakness.area) ?? [];
  const lowConfidence = item.confidence != null && item.confidence < 0.8;
  const hasStepResults = Boolean(item.stepResults?.length);

  return (
    <article className="teacher-question-card">
      <header className="teacher-question-card__head">
        <div>
          <h4>प्रश्न {item.questionNumber}</h4>
          {item.feedback ? (
            <p className="teacher-question-card__feedback">
              <CorrectorMathText mode="inline" text={item.feedback} />
            </p>
          ) : null}
        </div>
        <span className="teacher-question-card__marks">
          {item.awardedMarks ?? 0}/{item.maxMarks}
        </span>
      </header>

      {lowConfidence ? (
        <p className="teacher-question-card__flag">
          पढ़ने का भरोसा कम है ({Math.round((item.confidence ?? 0) * 100)}%)
        </p>
      ) : null}

      {hasStepResults ? (
        <HindiStepwiseMarking steps={item.stepResults ?? []} />
      ) : null}

      {item.strengths?.length ? (
        <ul className="teacher-question-card__strengths">
          {item.strengths.map((strength) => (
            <li key={strength}>
              <CorrectorMathText mode="inline" text={strength} />
            </li>
          ))}
        </ul>
      ) : null}

      {gapAreas.length ? (
        <div className="teacher-question-card__gaps">
          {item.conceptualWeaknesses?.map((weakness, index) => (
            <span
              className={`teacher-question-card__gap severity-badge ${severityClass(weakness.severity)}`}
              key={`${weakness.area}-${index}`}
            >
              {weakness.area}
            </span>
          ))}
        </div>
      ) : null}

      {item.markingRationale || item.studentWork || item.prompt ? (
        <button
          className="teacher-inline-link teacher-question-card__toggle"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          {expanded ? 'विवरण छिपाएँ' : 'अंक का विवरण देखें'}
        </button>
      ) : null}

      {expanded ? (
        <div className="teacher-question-card__detail">
          {item.markingRationale ? (
            <section>
              <h5>अंक क्यों</h5>
              <CorrectorMathText text={item.markingRationale} />
            </section>
          ) : null}
          {item.prompt ? (
            <section>
              <h5>समस्या</h5>
              <CorrectorMathText mode="block" text={item.prompt} />
            </section>
          ) : null}
          {item.studentWork ? (
            <section>
              <h5>विद्यार्थी का कार्य</h5>
              <CorrectorMathText mode="block" text={item.studentWork} />
            </section>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export default function TeacherGradingQuestionCardsHindi({
  items,
}: {
  items: TeacherGradingReportItem[];
}) {
  if (!items.length) return null;

  return (
    <section className="teacher-question-cards">
      <h3>प्रश्नवार विवरण</h3>
      <div className="teacher-question-cards__list">
        {sortByQuestionNumber(items).map((item) => (
          <TeacherQuestionCard item={item} key={item.questionNumber} />
        ))}
      </div>
    </section>
  );
}
