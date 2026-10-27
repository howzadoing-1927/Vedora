import { toExtractSetupQuestions, toMarkingSetup } from '../assignment-grading/grading-setup.mapper';
import { buildPyqGradingSetup } from './pyq-grading-setup';
import type { PyqQuestionNode } from './pyq.repository';

function node(partial: Partial<PyqQuestionNode> & Pick<PyqQuestionNode, 'questionKey' | 'contentMd'>): PyqQuestionNode {
  return {
    id: partial.questionKey,
    nodeKind: 'root',
    questionType: 'subjective',
    choiceMode: 'all',
    maxMarks: 5,
    options: [],
    displayOrder: 0,
    sourceLabel: null,
    solution: null,
    assets: [],
    children: [],
    ...partial,
  };
}

describe('buildPyqGradingSetup', () => {
  it('keeps paper numbers and sends the saved solution only to marking', () => {
    const orQuestion = node({
      questionKey: '32',
      contentMd: 'Attempt either (a) or (b).',
      choiceMode: 'one',
      maxMarks: 5,
      solution: {
        solution: 'Solve both branches.',
        finalAnswer: 'a = 2, b = 4',
        keyIdea: null,
        edited: true,
      },
      children: [
        node({ questionKey: '32/a', contentMd: 'Find a.', nodeKind: 'alternative', choiceMode: 'all', maxMarks: 5 }),
        node({ questionKey: '32/b', contentMd: 'Find b.', nodeKind: 'alternative', choiceMode: 'all', maxMarks: 5 }),
      ],
    });
    const caseStudy = node({
      questionKey: '36',
      contentMd: 'A school recorded these scores.',
      maxMarks: 4,
      assets: [{ id: 'fig', role: 'diagram', optionLabel: null, url: 'https://example.test/figure.png' }],
      children: [
        node({ questionKey: '36/i', contentMd: 'Find the mean.', nodeKind: 'part', maxMarks: null }),
      ],
      solution: {
        solution: 'Mean is 12.',
        finalAnswer: '12',
        keyIdea: 'Use the total.',
        edited: false,
      },
    });

    const setup = buildPyqGradingSetup([orQuestion, caseStudy], { classLevel: 12, renumber: false });
    expect(setup.questions.map((question) => question.questionNumber)).toEqual(['32', '36']);
    expect(setup.marks).toEqual([
      { questionNumber: '32', maxMarks: 5 },
      { questionNumber: '36', maxMarks: 4 },
    ]);
    expect(setup.questions[0].hasInternalChoice).toBe(true);
    expect(setup.questions[0].orBranches?.map((branch) => branch.label)).toEqual(['a', 'b']);
    expect(setup.questions[1].question).toContain('(i)');
    expect(setup.questions[1].referenceImageUrls).toEqual(['https://example.test/figure.png']);
    expect(setup.questions[1].solution?.finalAnswer).toBe('12');
    expect(setup.subject).toBe('math');

    const extracted = toExtractSetupQuestions(setup.questions);
    expect(extracted[0]).not.toHaveProperty('solution');
    expect(extracted[1]).not.toHaveProperty('referenceImageUrls');
    expect(JSON.stringify(extracted)).not.toContain('Mean is 12');

    const marking = toMarkingSetup(setup);
    expect(marking.questions[1].solution?.finalAnswer).toBe('12');
    expect(marking.questions[1].referenceImageUrls).toEqual(['https://example.test/figure.png']);
  });

  it('numbers a custom paper in on-screen order', () => {
    const setup = buildPyqGradingSetup(
      [
        node({ questionKey: '14', contentMd: 'First pick.' }),
        node({ questionKey: '2', contentMd: 'Second pick.' }),
      ],
      { classLevel: 12, renumber: true },
    );
    expect(setup.questions.map((question) => question.questionNumber)).toEqual(['1', '2']);
  });

  it('sends a physics paper to the physics corrector', () => {
    const setup = buildPyqGradingSetup(
      [node({ questionKey: '1', contentMd: 'Find the field.' })],
      { classLevel: 12, renumber: false, subject: 'physics' },
    );
    expect(setup.subject).toBe('physics');
  });
});
