import type { ErrorType, RungName } from '../tutor.types';

/**
 * Versioned tutor policy. Stage 1 has this one constant; it is not stored in the database.
 * ladderByErrorType is required by R2 (the verbatim snippet only had the default ladder).
 */
export interface TutorPolicyConfig {
  policyVersion: string;
  ladder: readonly RungName[];
  ladderByErrorType: Record<ErrorType, readonly RungName[]>;
  startRung: RungName;
  lowConfidenceStart: RungName;
  fastPathToWorkedStep: { dontKnowCount: number };
  answerRequiresRung: RungName;
  maxWrongChecksPerRung: number;
  parallel: { enabled: boolean; maxAttempts: number; requireVerified: boolean };
  limits: {
    maxDurationSec: number;
    maxStudentActions: number;
    maxSessionsPerQuestion: number;
    maxTextChars: number;
    maxAnswerChars: number;
    maxNoteChars: number;
  };
  silence: { nudgeSec: number; pauseAfterNudgeSec: number };
  diagnosis: {
    minConfidence: number;
    minGraderConfidence: number;
    errorTypeStyleEnabled: boolean;
    quoteMatchMinOverlap: number;
  };
}

const DEFAULT_LADDER = [
  'EXPLAIN',
  'TARGETED_QUESTION',
  'HINT',
  'WORKED_STEP',
  'ANSWER',
] as const satisfies readonly RungName[];

const SLIP_LADDER = [
  'EXPLAIN',
  'TARGETED_QUESTION',
  'HINT',
  'ANSWER',
] as const satisfies readonly RungName[];

export const TUTOR_POLICY_V1: TutorPolicyConfig = {
  policyVersion: 'tutor-policy@1.0.0',
  ladder: DEFAULT_LADDER,
  ladderByErrorType: {
    slip: SLIP_LADDER,
    method: DEFAULT_LADDER,
    concept: DEFAULT_LADDER,
    unclear: DEFAULT_LADDER,
  },
  startRung: 'EXPLAIN',
  lowConfidenceStart: 'EXPLAIN',
  fastPathToWorkedStep: { dontKnowCount: 2 },
  answerRequiresRung: 'WORKED_STEP',
  maxWrongChecksPerRung: 1,
  parallel: { enabled: true, maxAttempts: 2, requireVerified: true },
  limits: {
    maxDurationSec: 300,
    maxStudentActions: 40,
    maxSessionsPerQuestion: 3,
    maxTextChars: 1000,
    maxAnswerChars: 200,
    maxNoteChars: 500,
  },
  silence: { nudgeSec: 10, pauseAfterNudgeSec: 25 },
  diagnosis: {
    minConfidence: 0.6,
    minGraderConfidence: 0.6,
    errorTypeStyleEnabled: false,
    quoteMatchMinOverlap: 0.8,
  },
};

export function ladderFor(config: TutorPolicyConfig, errorType: ErrorType): readonly RungName[] {
  return config.ladderByErrorType[errorType] ?? config.ladder;
}
