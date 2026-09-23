import { parseCaseStudySubQuestions } from '../case-study-parts.util';
import { gateKbQuestionRow } from '../latex-render-gate';
import { parseWorksheetQuestionOptions } from '../worksheet-question-options';

export type LabQuestionSource = {
  body?: string | null;
  options?: unknown;
  casePassage?: string | null;
  subQuestions?: unknown;
  questionType?: string | null;
};

function subQuestionSource(value: unknown): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const subParts = (value as { subParts?: unknown }).subParts;
    if (Array.isArray(subParts)) return subParts;
  }
  return value;
}

/** Printed stem for the lab solver. The stored bank answer is never included. */
export function formatLabQuestionText(row: LabQuestionSource): { text: string; failed: boolean } {
  const gated = gateKbQuestionRow(row);
  if (gated.failed) return { text: '', failed: true };

  const parts: string[] = [];
  const passage = gated.casePassage?.trim();
  if (passage) parts.push(passage);

  const body = gated.body.trim();
  if (body) parts.push(body);

  const parsedOptions = gated.options?.length
    ? gated.options
    : parseWorksheetQuestionOptions(row.options, body, row.questionType) ?? [];
  const missingFromBody = parsedOptions.filter((option) => !body.includes(`(${option.key})`));
  if (missingFromBody.length) {
    parts.push(missingFromBody.map((option) => `(${option.key}) ${option.text}`).join('\n'));
  }

  const subParts = parseCaseStudySubQuestions(subQuestionSource(gated.subQuestions));
  if (subParts.length) {
    parts.push(
      subParts
        .map((part) => `${part.questionNumber ?? ''} ${part.body}`.trim())
        .join('\n'),
    );
  }

  return { text: parts.filter(Boolean).join('\n\n'), failed: false };
}
