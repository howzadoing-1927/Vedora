import { TUTOR_POLICY_V1 } from '../policy/policy.v1';
import type { TutorPolicyConfig } from '../policy/policy.v1';
import { sourceHashOf } from './source-hash';
import { buildDiagnosisPacket, type DiagnosisBuildInput } from './diagnosis-packet.builder';

function input(overrides: Partial<DiagnosisBuildInput> = {}): DiagnosisBuildInput {
  return {
    submissionId: 'sub-1',
    questionNumber: '1',
    sourceGradeId: 'grade-1',
    worksheetQuestionId: 'wq-1',
    prompt: 'Find 81 × 3.',
    maxMarks: 4,
    awardedMarks: 1,
    studentWork: '80 x 3 = 240',
    extractedAnswer: '240',
    needsReview: false,
    graderConfidence: 0.9,
    markingSchemaVersion: 'homework-evidence@2',
    marking: { stepResults: [], conceptualWeaknesses: [], strengths: ['Showed working'] },
    ocrText: '80 x 3 = 240 then I added three',
    classLevel: 8,
    ...overrides,
  };
}

function step(
  order: number,
  status: 'AWARDED' | 'PARTIAL' | 'DEDUCTED' | 'NOT_ATTEMPTED',
  quote = '80 x 3 = 240',
) {
  return {
    stepId: `s${order}`,
    order,
    criterion: `step ${order}`,
    status,
    evidenceQuote: quote,
    reason: `${status} reason`,
  };
}

function styleOn(): TutorPolicyConfig {
  return {
    ...TUTOR_POLICY_V1,
    diagnosis: { ...TUTOR_POLICY_V1.diagnosis, errorTypeStyleEnabled: true },
  };
}

describe('buildDiagnosisPacket', () => {
  it('picks the earliest deducted or partial step', () => {
    const packet = buildDiagnosisPacket(
      input({
        marking: {
          stepResults: [step(2, 'DEDUCTED', 'forgot the ones'), step(1, 'PARTIAL', '80 x 3 = 240')],
        },
      }),
    );
    expect(packet.target).toMatchObject({
      kind: 'step',
      stepId: 's1',
      quote: '80 x 3 = 240',
      criterion: 'step 1',
    });
    expect(packet.quoteMatched).toBe(true);
  });

  it('uses not_attempted when nothing was deducted or partial', () => {
    const packet = buildDiagnosisPacket(
      input({
        ocrText: 'left the whole working line was blank',
        marking: {
          stepResults: [
            step(1, 'AWARDED'),
            step(2, 'NOT_ATTEMPTED', 'left the whole working line'),
          ],
        },
      }),
    );
    expect(packet.target.kind).toBe('not_attempted');
    expect(packet.target.stepId).toBe('s2');
    expect(packet.target.quote).toBe('left the whole working line');
    expect(packet.quoteMatched).toBe(true);
  });

  it('falls back to the extracted final answer and drops a one-token quote', () => {
    const packet = buildDiagnosisPacket(input());
    expect(packet.target).toMatchObject({ kind: 'final_answer', stepId: null, quote: null });
    expect(packet.quoteMatched).toBe(false);
  });

  it('drops empty, (none) and N/A quotes', () => {
    for (const quote of ['(none)', 'N/A', 'none', '  ', '']) {
      const packet = buildDiagnosisPacket(
        input({
          extractedAnswer: quote,
          marking: { stepResults: [] },
          ocrText: quote,
        }),
      );
      expect(packet.target.quote).toBeNull();
      expect(packet.quoteMatched).toBe(false);
    }
  });

  it('treats missing stepResults and null marking as a final-answer target', () => {
    expect(buildDiagnosisPacket(input({ marking: null })).target.kind).toBe('final_answer');
    expect(buildDiagnosisPacket(input({ marking: {} })).target.kind).toBe('final_answer');
  });

  it('maps conceptual weakness objects and keeps the effective type unclear', () => {
    const packet = buildDiagnosisPacket(
      input({
        marking: {
          stepResults: [step(1, 'DEDUCTED')],
          conceptualWeaknesses: [
            { area: 'place value', description: 'ones were dropped', severity: 'high' },
          ],
        },
      }),
    );
    expect(packet.errorTypeCandidate).toBe('concept');
    expect(packet.errorType).toBe('unclear');
    expect(packet.errorTypeEvidence).toEqual(['conceptualWeaknesses:non-empty', 'target:step']);
    expect(packet.confidence).toBeCloseTo(0.72);
  });

  it('marks a clean earlier-correct deducted step as a slip candidate', () => {
    const packet = buildDiagnosisPacket(
      input({
        marking: {
          stepResults: [step(1, 'AWARDED'), step(2, 'DEDUCTED')],
          conceptualWeaknesses: [],
        },
      }),
    );
    expect(packet.errorTypeCandidate).toBe('slip');
    expect(packet.errorType).toBe('unclear');
  });

  it('does not treat a partial step as a slip', () => {
    const packet = buildDiagnosisPacket(
      input({ marking: { stepResults: [step(1, 'AWARDED'), step(2, 'PARTIAL')] } }),
    );
    expect(packet.errorTypeCandidate).toBe('unclear');
  });

  it('uses the candidate when style is enabled and confidence clears the floor', () => {
    const packet = buildDiagnosisPacket(
      input({
        config: styleOn(),
        marking: { stepResults: [step(1, 'AWARDED'), step(2, 'DEDUCTED')] },
      }),
    );
    expect(packet.errorType).toBe('slip');
    expect(packet.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('forces unclear when style is on but confidence is below 0.6', () => {
    const packet = buildDiagnosisPacket(
      input({
        config: styleOn(),
        graderConfidence: 0.5,
        marking: {
          stepResults: [step(1, 'DEDUCTED')],
          conceptualWeaknesses: [{ description: 'place value' }],
        },
      }),
    );
    expect(packet.errorTypeCandidate).toBe('concept');
    expect(packet.confidence).toBeCloseTo(0.4);
    expect(packet.errorType).toBe('unclear');
  });

  it('nulls a quote that is not in the OCR and matches one that is', () => {
    const missed = buildDiagnosisPacket(
      input({
        marking: { stepResults: [step(1, 'DEDUCTED', 'totally different line')] },
        ocrText: '80 x 3 = 240',
      }),
    );
    expect(missed.quoteMatched).toBe(false);
    expect(missed.target.quote).toBeNull();

    const hit = buildDiagnosisPacket(
      input({ marking: { stepResults: [step(1, 'DEDUCTED', '80 × 3 = 240')] } }),
    );
    expect(hit.quoteMatched).toBe(true);
    expect(hit.target.quote).toBe('80 × 3 = 240');
  });

  it('rejects a quote that inserts the answer, a one-token quote, and a reordered quote', () => {
    const inserted = buildDiagnosisPacket(
      input({
        finalAnswer: '243',
        ocrText: 'area = 3 x 81 = 234',
        marking: { stepResults: [step(1, 'DEDUCTED', 'area = 3 x 81 = 243')] },
      }),
    );
    expect(inserted.quoteMatched).toBe(false);
    expect(inserted.target.quote).toBeNull();

    const oneToken = buildDiagnosisPacket(
      input({
        marking: { stepResults: [step(1, 'DEDUCTED', '240')] },
        ocrText: '80 x 3 = 240',
      }),
    );
    expect(oneToken.quoteMatched).toBe(false);

    const reordered = buildDiagnosisPacket(
      input({
        marking: { stepResults: [step(1, 'DEDUCTED', '240 = 3 x 80')] },
        ocrText: '80 x 3 = 240 then I added three',
      }),
    );
    expect(reordered.quoteMatched).toBe(false);
  });

  it('matches a LaTeX and whitespace variant of the OCR line', () => {
    const packet = buildDiagnosisPacket(
      input({
        marking: { stepResults: [step(1, 'DEDUCTED', '80 \\times  3 = 240')] },
        ocrText: '80 x 3 = 240',
      }),
    );
    expect(packet.quoteMatched).toBe(true);
    expect(packet.target.quote).toBe('80 \\times  3 = 240');
  });

  it('does not match a quote when OCR is missing', () => {
    const packet = buildDiagnosisPacket(
      input({ marking: { stepResults: [step(1, 'DEDUCTED')] }, ocrText: null, studentWork: null }),
    );
    expect(packet.quoteMatched).toBe(false);
    expect(packet.target.quote).toBeNull();
  });

  it('keeps the source hash stable across key order and sensitive to awarded marks', () => {
    const left = sourceHashOf({
      marking: { b: 1, a: { d: 2, c: 3 } },
      awardedMarks: 1,
      maxMarks: 4,
      markingSchemaVersion: 'v',
    });
    const right = sourceHashOf({
      markingSchemaVersion: 'v',
      maxMarks: 4,
      awardedMarks: 1,
      marking: { a: { c: 3, d: 2 }, b: 1 },
    });
    expect(left).toBe(right);
    expect(left).toMatch(/^[a-f0-9]{64}$/);
    expect(
      sourceHashOf({
        marking: { b: 1, a: { d: 2, c: 3 } },
        awardedMarks: 2,
        maxMarks: 4,
        markingSchemaVersion: 'v',
      }),
    ).not.toBe(left);
  });
});
