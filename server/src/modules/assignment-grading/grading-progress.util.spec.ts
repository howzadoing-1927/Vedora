import {
  gradingProgressFromCorrectorEvent,
  initialGradingProgress,
  stageIndexFromProgress,
} from './grading-progress.util';

describe('grading-progress.util', () => {
  it('maps corrector stage events to progress nodes', () => {
    let progress = initialGradingProgress();
    progress = gradingProgressFromCorrectorEvent(
      progress,
      { type: 'stage', node: 'ocr_answer_sheet', stage: 'OCR answer sheet…' },
      7,
    );
    expect(progress.node).toBe('ocr');

    progress = gradingProgressFromCorrectorEvent(
      progress,
      { type: 'stage', node: 'mark_answers', stage: 'AI marking 7 question(s)…' },
      7,
    );
    expect(progress.node).toBe('mark');
    expect(progress.totalCount).toBe(7);
  });

  it('increments marked count on item_result events', () => {
    const progress = gradingProgressFromCorrectorEvent(
      {
        node: 'mark',
        label: 'AI marking 3 questions…',
        markedCount: 1,
        totalCount: 3,
        startedAt: new Date().toISOString(),
      },
      { type: 'item_result', data: { index: 1 } },
      3,
    );
    expect(progress.markedCount).toBe(2);
    expect(progress.label).toContain('2 of 3');
  });

  it('derives stage index from server progress', () => {
    expect(
      stageIndexFromProgress(
        { node: 'mark', label: 'AI marking', startedAt: new Date().toISOString() },
        'PROCESSING',
        7,
      ),
    ).toBe(5);
  });

  it('resets the marked count when a retry returns to OCR', () => {
    const progress = gradingProgressFromCorrectorEvent(
      {
        node: 'mark',
        label: 'AI marking question 10 of 10…',
        markedCount: 10,
        totalCount: 10,
        startedAt: new Date().toISOString(),
      },
      { type: 'stage', node: 'ocr_answer_sheet', stage: 'Reading your answer sheet (OCR)…' },
      10,
    );
    expect(progress.node).toBe('ocr');
    expect(progress.markedCount).toBe(0);

    const next = gradingProgressFromCorrectorEvent(
      progress,
      { type: 'item_result', data: { index: 0 } },
      10,
    );
    expect(next.markedCount).toBe(1);
    expect(next.label).toContain('1 of 10');
  });

  it('does not let the marked count pass the question total', () => {
    const progress = gradingProgressFromCorrectorEvent(
      {
        node: 'mark',
        label: 'AI marking question 10 of 10…',
        markedCount: 10,
        totalCount: 10,
        startedAt: new Date().toISOString(),
      },
      { type: 'item_result', data: { index: 10 } },
      10,
    );
    expect(progress.markedCount).toBe(10);
    expect(progress.label).toContain('10 of 10');
  });

  it('keeps the OCR node on heartbeat while updating the label', () => {
    const progress = gradingProgressFromCorrectorEvent(
      {
        node: 'ocr',
        label: 'Reading your answer sheet (OCR)…',
        startedAt: new Date().toISOString(),
      },
      { type: 'heartbeat', node: 'ocr_answer_sheet', stage: 'Reading your answer sheet (OCR)… 16s' },
      8,
    );
    expect(progress.node).toBe('ocr');
    expect(progress.label).toBe('Reading your answer sheet (OCR)… 16s');
  });

  it('does not let a marking heartbeat replace the question count', () => {
    const progress = gradingProgressFromCorrectorEvent(
      {
        node: 'mark',
        label: 'AI marking question 37 of 38…',
        markedCount: 37,
        totalCount: 38,
        startedAt: new Date().toISOString(),
      },
      { type: 'heartbeat', node: 'mark_answers', stage: 'AI marking 38 question(s)…' },
      38,
    );
    expect(progress.node).toBe('mark');
    expect(progress.markedCount).toBe(37);
    expect(progress.label).toBe('AI marking question 37 of 38…');
  });

  it('keeps failure highlight on the stage that was running', () => {
    expect(
      stageIndexFromProgress(
        {
          node: 'split',
          label: 'Splitting your answers by question…',
          startedAt: new Date().toISOString(),
        },
        'FAILED',
        7,
      ),
    ).toBe(3);
  });
});
