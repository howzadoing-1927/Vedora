import { SolutionLabService } from './solution-lab.service';

describe('SolutionLabService', () => {
  function serviceWith(row: Record<string, unknown>, labSolve = jest.fn()) {
    labSolve.mockResolvedValue({
      preset: 'same-call',
      solution: 'Using the chain rule, the derivative is 2x.',
      finalAnswer: '2x',
      keyIdea: 'Differentiate the power.',
      concepts: [{ name: 'chain rule', whyUsed: 'The power is composed with x.' }],
      elapsedMs: 12,
    });
    return {
      labSolve,
      service: new SolutionLabService(
        {
          getAccessibleClass: jest.fn().mockResolvedValue({
            gradeLevel: 'CLASS_12',
            subject: 'math',
          }),
        } as never,
        {
          fetchQuestionsByIds: jest.fn().mockResolvedValue([row]),
        } as never,
        { labSolve } as never,
      ),
    };
  }

  it('sends the printed question and keeps the bank answer off the model call', async () => {
    const { service, labSolve } = serviceWith({
      id: '11111111-1111-1111-1111-111111111111',
      body: 'Differentiate \\(x^2\\).',
      answer: 'SECRET_ANSWER_42',
      options: null,
      questionType: 'short_answer',
      difficulty: 'MEDIUM',
    });

    const result = await service.solve('teacher-1', 'class-1', {
      questionId: '11111111-1111-1111-1111-111111111111',
      preset: 'same-call',
      instructions: 'Solve this question for the class.\n{question}',
      maxMarks: 3,
    });

    const payload = labSolve.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.question).toContain('Differentiate');
    expect(payload.question).not.toContain('SECRET_ANSWER_42');
    expect(payload).not.toHaveProperty('answer');
    expect(payload).not.toHaveProperty('studentWork');
    expect(payload).not.toHaveProperty('bankAnswer');
    expect(payload.classLevel).toBe(12);
    expect(result.bankAnswer).toBe('SECRET_ANSWER_42');
    expect(result.concepts[0].name).toBe('chain rule');
  });

  it('does not add student work when starting a discussion', async () => {
    const labDiscuss = jest.fn().mockResolvedValue({ text: 'The chain rule applies here.', elapsedMs: 4 });
    const service = new SolutionLabService(
      { getAccessibleClass: jest.fn().mockResolvedValue({ gradeLevel: 'CLASS_10', subject: 'math' }) } as never,
      { fetchQuestionsByIds: jest.fn() } as never,
      { labDiscuss } as never,
    );

    await service.discuss('teacher-1', 'class-1', {
      questionText: 'Differentiate x^2.',
      solution: 'Using the chain rule, the derivative is 2x.',
      concepts: [{ name: 'chain rule', whyUsed: 'A power of x.' }],
      tappedConcept: 'chain rule',
      messages: [{ role: 'user', text: 'In the context of this question, explain chain rule.' }],
    });

    const payload = labDiscuss.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('studentWork');
    expect(payload).not.toHaveProperty('bankAnswer');
    expect(payload.tappedConcept).toBe('chain rule');
  });
});
