import type { TutorPolicyConfig } from '../policy/policy.v1';
import { TUTOR_POLICY_V1 } from '../policy/policy.v1';
import type { DiagnosisPacketV0, ErrorType, GradeEvidence } from '../tutor.types';

import { sourceHashOf } from './source-hash';

const STEP_STATUSES = new Set(['AWARDED', 'PARTIAL', 'DEDUCTED', 'NOT_ATTEMPTED']);

export interface DiagnosisBuildInput {
  submissionId: string;
  questionNumber: string;
  sourceGradeId: string;
  worksheetQuestionId: string | null;
  prompt: string;
  maxMarks: number;
  awardedMarks: number | null;
  studentWork: string | null;
  extractedAnswer: string | null;
  needsReview: boolean;
  graderConfidence: number | null;
  markingSchemaVersion: string | null;
  marking: unknown;
  /** Per-question OCR corpus (studentWork plus the matching answer-sheet slice). */
  ocrText: string | null;
  style?: 'en' | 'hinglish' | string | null;
  classLevel: number | null;
  config?: TutorPolicyConfig;
  /** Solution final answer. A quote that inserts it without OCR support is unmatched. */
  finalAnswer?: string | null;
  parallelAnswer?: string | null;
}

/**
 * Deterministic diagnosis. No LLM.
 *
 * Confidence heuristic: 0.8 when the target is a marked step, otherwise 0.5.
 * If the grader stored a confidence, multiply by it. Below minConfidence the
 * effective errorType is forced to unclear.
 */
export function buildDiagnosisPacket(input: DiagnosisBuildInput): DiagnosisPacketV0 {
  const config = input.config ?? TUTOR_POLICY_V1;
  const marking = asRecord(input.marking);
  const stepResults = readSteps(marking);
  const rawWeaknesses = Array.isArray(marking.conceptualWeaknesses)
    ? marking.conceptualWeaknesses
    : [];
  const strengths = readStrengths(marking);
  const ordered = [...stepResults].sort((a, b) => a.order - b.order);
  const failed = ordered.find((step) => step.status === 'DEDUCTED' || step.status === 'PARTIAL');
  const missed = ordered.find((step) => step.status === 'NOT_ATTEMPTED');

  let target: DiagnosisPacketV0['target'];
  if (failed) {
    target = {
      kind: 'step',
      stepId: failed.stepId,
      quote: cleanQuote(failed.evidenceQuote),
      reason: failed.reason,
      criterion: failed.criterion,
    };
  } else if (missed) {
    target = {
      kind: 'not_attempted',
      stepId: missed.stepId,
      quote: cleanQuote(missed.evidenceQuote),
      reason: missed.reason,
      criterion: missed.criterion,
    };
  } else {
    target = {
      kind: 'final_answer',
      stepId: null,
      quote: cleanQuote(input.extractedAnswer),
      reason: null,
      criterion: null,
    };
  }

  const evidence: string[] = [];
  let candidate: ErrorType = 'unclear';
  const hasWeaknesses = rawWeaknesses.length > 0;
  if (hasWeaknesses && target.kind === 'step') {
    candidate = 'concept';
    evidence.push('conceptualWeaknesses:non-empty', 'target:step');
  } else if (
    failed &&
    target.kind === 'step' &&
    failed.status === 'DEDUCTED' &&
    !hasWeaknesses &&
    ordered.filter((step) => step.order < failed.order).every((step) => step.status === 'AWARDED')
  ) {
    candidate = 'slip';
    evidence.push('target:DEDUCTED', 'earlier_steps:awarded', 'conceptualWeaknesses:empty');
  } else {
    evidence.push('default:unclear');
  }

  const base = target.kind === 'step' ? 0.8 : 0.5;
  const confidence = round4(
    input.graderConfidence == null ? base : clamp01(base * input.graderConfidence),
  );

  let errorType: ErrorType = candidate;
  if (!config.diagnosis.errorTypeStyleEnabled || confidence < config.diagnosis.minConfidence) {
    errorType = 'unclear';
  }

  const secrets = { finalAnswer: input.finalAnswer, parallelAnswer: input.parallelAnswer };
  const quoteMatched = quoteMatchesOcr(
    target.quote,
    input.ocrText,
    config.diagnosis.quoteMatchMinOverlap,
    secrets,
  );
  if (!quoteMatched) target = { ...target, quote: null };

  return {
    version: 'diagnosis@0',
    submissionId: input.submissionId,
    questionNumber: input.questionNumber,
    sourceHash: sourceHashOf({
      marking: input.marking,
      awardedMarks: input.awardedMarks,
      maxMarks: input.maxMarks,
      markingSchemaVersion: input.markingSchemaVersion,
    }),
    target,
    errorType,
    errorTypeCandidate: candidate,
    quoteMatched,
    errorTypeEvidence: evidence,
    confidence,
    misconceptionCandidate: null,
    strengths,
    language: input.style === 'hinglish' ? 'hinglish' : 'en',
    classLevel: input.classLevel,
    restatementAnswers: {
      extracted: input.extractedAnswer,
      expected: input.finalAnswer?.trim() || null,
    },
  };
}

export function cleanQuote(value: string | null | undefined): string | null {
  if (value == null) return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\(none\)$/i.test(text) || /^n\/a$/i.test(text) || /^none$/i.test(text)) return null;
  return text;
}

export function quoteMatchesOcr(
  quote: string | null,
  ocrText: string | null,
  minOverlap: number,
  secrets: { finalAnswer?: string | null; parallelAnswer?: string | null } = {},
): boolean {
  if (!quote || !ocrText?.trim()) return false;
  const normalizedQuote = normalizeMathText(quote);
  const normalizedOcr = normalizeMathText(ocrText);
  const quoteTokens = tokens(normalizedQuote);
  if (quoteTokens.length < 3) return false;
  const ocrTokens = tokens(normalizedOcr);
  const ocrSet = new Set(ocrTokens);
  const secretTokens = [secrets.finalAnswer, secrets.parallelAnswer]
    .filter((value): value is string => !!value?.trim())
    .flatMap((value) => tokens(normalizeMathText(value)))
    .filter((token) => /\d/.test(token));
  if (secretTokens.some((token) => quoteTokens.includes(token) && !ocrSet.has(token))) return false;
  if (normalizedQuote && normalizedOcr.includes(normalizedQuote)) return true;
  if (ocrTokens.length < quoteTokens.length) return false;
  const width = quoteTokens.length;
  let best = 0;
  for (let i = 0; i <= ocrTokens.length - width; i += 1) {
    let aligned = 0;
    for (let j = 0; j < width; j += 1) {
      if (ocrTokens[i + j] === quoteTokens[j]) aligned += 1;
    }
    if (aligned > best) best = aligned;
  }
  return best / width >= minOverlap;
}

/** Drop a quote that only matched before the parallel answer was known. */
export function suppressLeakingQuote<
  T extends { quoteMatched: boolean; target: { quote: string | null } },
>(
  packet: T,
  ocrText: string | null,
  secrets: { finalAnswer?: string | null; parallelAnswer?: string | null },
  minOverlap: number,
): T {
  if (!packet.quoteMatched || !packet.target.quote) return packet;
  if (quoteMatchesOcr(packet.target.quote, ocrText, minOverlap, secrets)) return packet;
  return {
    ...packet,
    quoteMatched: false,
    target: { ...packet.target, quote: null },
  };
}

function normalizeMathText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[−–—]/g, '-')
    .replace(/[×⋅]/g, 'x')
    .replace(/\\times/g, 'x')
    .replace(/\\cdot/g, 'x')
    .replace(/[÷]/g, '/')
    .replace(/\\div/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(value: string): string[] {
  return value.split(/[^a-z0-9.]+/).filter((token) => token.length > 0);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readSteps(marking: Record<string, unknown>): GradeEvidence['stepResults'] {
  const raw = marking.stepResults;
  if (!Array.isArray(raw)) return [];
  const steps: GradeEvidence['stepResults'] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const status = typeof row.status === 'string' ? row.status : '';
    if (!STEP_STATUSES.has(status)) continue;
    steps.push({
      stepId: typeof row.stepId === 'string' ? row.stepId : `step-${steps.length + 1}`,
      order: typeof row.order === 'number' ? row.order : steps.length + 1,
      criterion: typeof row.criterion === 'string' ? row.criterion : '',
      status: status as GradeEvidence['stepResults'][number]['status'],
      evidenceQuote: cleanQuote(typeof row.evidenceQuote === 'string' ? row.evidenceQuote : null),
      reason: typeof row.reason === 'string' && row.reason.trim() ? row.reason : null,
    });
  }
  return steps;
}

function readStrengths(marking: Record<string, unknown>): string[] {
  const raw = marking.strengths;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
