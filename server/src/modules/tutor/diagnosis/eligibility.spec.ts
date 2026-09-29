import { ExactAnswerChecker } from '../answer-check/exact-answer-checker';
import { evaluateEligibility, type EligibilityInput } from './eligibility';

function base(overrides: Partial<EligibilityInput> = {}): EligibilityInput {
  return {
    released: true,
    gradeFound: true,
    awardedMarks: 1,
    maxMarks: 4,
    needsReview: false,
    graderConfidence: 0.9,
    hindiPaper: false,
    solution: { finalAnswer: '243', steps: [{ id: 's1', text: 'Multiply.' }] },
    checker: new ExactAnswerChecker(),
    ...overrides,
  };
}

describe('evaluateEligibility', () => {
  it('walks the reason order and accepts a checkable partial answer', () => {
    expect(evaluateEligibility(base({ released: false })).reason).toBe('not_released');
    expect(evaluateEligibility(base({ gradeFound: false, awardedMarks: null })).reason).toBe(
      'not_found',
    );
    expect(evaluateEligibility(base({ awardedMarks: null })).reason).toBe('not_graded');
    expect(evaluateEligibility(base({ awardedMarks: 4 })).reason).toBe('full_marks');
    expect(evaluateEligibility(base({ needsReview: true, graderConfidence: 0.1 })).reason).toBe(
      'needs_review',
    );
    expect(evaluateEligibility(base({ graderConfidence: 0.4 })).reason).toBe(
      'low_grader_confidence',
    );
    expect(evaluateEligibility(base({ hindiPaper: true })).reason).toBe('hindi_paper');
    expect(evaluateEligibility(base({ solution: null })).reason).toBe('no_solution');
    expect(
      evaluateEligibility(base({ solution: { finalAnswer: 'explain the method' } })).reason,
    ).toBe('answer_not_checkable');
    expect(evaluateEligibility(base({ graderConfidence: null }))).toEqual({
      eligible: true,
      reason: null,
    });
    expect(evaluateEligibility(base())).toEqual({ eligible: true, reason: null });
  });
});
