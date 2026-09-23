import { formatLabQuestionText } from './format-lab-question';

describe('formatLabQuestionText', () => {
  it('includes the stem, options, passage, and sub-parts, and leaves out the bank answer', () => {
    const formatted = formatLabQuestionText({
      body: 'Find \\(\\frac{dy}{dx}\\).',
      casePassage: 'A particle moves so that x and y depend on t.',
      options: [
        { key: 'A', text: '\\(\\cos t\\)' },
        { key: 'B', text: '\\(\\sin t\\)' },
        { key: 'C', text: '\\(t\\)' },
        { key: 'D', text: '\\(1\\)' },
      ],
      subQuestions: [{ body: 'State the parameter.', questionNumber: '(i)' }],
      questionType: 'mcq',
    });

    expect(formatted.failed).toBe(false);
    expect(formatted.text).toContain('A particle moves');
    expect(formatted.text).toContain('dy');
    expect(formatted.text).toContain('(A)');
    expect(formatted.text).toContain('(i) State the parameter.');
    expect(formatted.text).not.toContain('SECRET_ANSWER');
  });

  it('does not append the stored answer even when the stem is short', () => {
    const formatted = formatLabQuestionText({
      body: 'Differentiate \\(x^2\\).',
      options: null,
      questionType: 'short_answer',
    });
    const withAnswer = formatLabQuestionText({
      body: 'Differentiate \\(x^2\\).',
      options: null,
      questionType: 'short_answer',
      ...({ answer: 'SECRET_ANSWER_42' } as { answer: string }),
    });

    expect(withAnswer.text).toBe(formatted.text);
    expect(withAnswer.text).not.toContain('SECRET_ANSWER_42');
  });
});
