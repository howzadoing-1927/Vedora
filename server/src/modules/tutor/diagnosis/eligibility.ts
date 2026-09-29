import { parseQuestionSolution } from '../../assignment-grading/grading-setup.mapper';
import type { AnswerChecker } from '../answer-check/answer-checker';
import type { TutorPolicyConfig } from '../policy/policy.v1';
import { TUTOR_POLICY_V1 } from '../policy/policy.v1';
import type { EligibilityResult } from '../tutor.types';

export interface EligibilityInput {
  released: boolean;
  gradeFound: boolean;
  awardedMarks: number | null;
  maxMarks: number;
  needsReview: boolean;
  graderConfidence: number | null;
  /** True when worksheet metadata.paperLanguage is Hindi. English is the omitted default. */
  hindiPaper: boolean;
  solution: unknown;
  config?: TutorPolicyConfig;
  checker: AnswerChecker;
}

/**
 * Pure eligibility. Access (role, ownership, enrollment) is enforced by the
 * service before this runs and is reported as HTTP 404, not as a reason.
 */
export function evaluateEligibility(input: EligibilityInput): EligibilityResult {
  const config = input.config ?? TUTOR_POLICY_V1;
  if (!input.released) return { eligible: false, reason: 'not_released' };
  if (!input.gradeFound) return { eligible: false, reason: 'not_found' };
  if (input.awardedMarks == null) return { eligible: false, reason: 'not_graded' };
  if (input.awardedMarks >= input.maxMarks) return { eligible: false, reason: 'full_marks' };
  if (input.needsReview) return { eligible: false, reason: 'needs_review' };
  if (
    input.graderConfidence != null &&
    input.graderConfidence < config.diagnosis.minGraderConfidence
  ) {
    return { eligible: false, reason: 'low_grader_confidence' };
  }
  if (input.hindiPaper) return { eligible: false, reason: 'hindi_paper' };
  const solution = parseQuestionSolution(input.solution);
  const finalAnswer = solution?.finalAnswer?.trim() ?? '';
  if (!finalAnswer) return { eligible: false, reason: 'no_solution' };
  if (!input.checker.canCheck(finalAnswer))
    return { eligible: false, reason: 'answer_not_checkable' };
  return { eligible: true, reason: null };
}
