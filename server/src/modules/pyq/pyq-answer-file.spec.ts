import { formatPyqAnswerFile, pyqAnswerFileName, pyqAnswerFileTitle } from './pyq-answer-file';
import { buildPyqSolveItem } from './pyq-solve-stem';

describe('pyq answer files', () => {
  it('names a paper file from the year and paper code', () => {
    expect(pyqAnswerFileName(2025, '65/1/1')).toBe('Answers 2025-65-1-1.md');
    expect(pyqAnswerFileTitle(2025, '65/1/1')).toBe('Answers 2025/65/1/1');
  });

  it('lists final answers in paper order', () => {
    const text = formatPyqAnswerFile(2025, '65/1/1', [
      { questionKey: '1', finalAnswer: '(b)' },
      { questionKey: '36', finalAnswer: null },
    ]);
    expect(text.startsWith('Answers 2025/65/1/1\n')).toBe(true);
    expect(text).toContain('1. (b)');
    expect(text).toContain('36. (not solved yet)');
  });
});

describe('buildPyqSolveItem', () => {
  it('keeps both OR alternatives inside one question', () => {
    const item = buildPyqSolveItem({
      questionKey: '32',
      contentMd: 'Attempt either (a) or (b).',
      choiceMode: 'one',
      nodeKind: 'root',
      options: [],
      children: [
        {
          questionKey: '32/a',
          contentMd: 'Find the integral.',
          choiceMode: 'all',
          nodeKind: 'alternative',
          options: [],
          children: [],
        },
        {
          questionKey: '32/b',
          contentMd: 'Evaluate the definite integral.',
          choiceMode: 'all',
          nodeKind: 'alternative',
          options: [],
          children: [],
        },
      ],
    });
    expect(item.questionNumber).toBe('32');
    expect(item.hasInternalChoice).toBe(true);
    expect(item.orBranches?.map((branch) => branch.label)).toEqual(['a', 'b']);
    expect(item.orBranches?.[0].text).toContain('Find the integral.');
  });

  it('keeps case-study parts inside the parent stem', () => {
    const item = buildPyqSolveItem({
      questionKey: '36',
      contentMd: 'Overspeeding increases fuel consumption.',
      choiceMode: 'all',
      nodeKind: 'root',
      options: [],
      children: [
        {
          questionKey: '36/i',
          contentMd: 'Find F when V = 40.',
          choiceMode: 'all',
          nodeKind: 'part',
          options: [],
          children: [],
        },
        {
          questionKey: '36/iii',
          contentMd: 'Attempt either (a) or (b).',
          choiceMode: 'one',
          nodeKind: 'part',
          options: [],
          children: [
            {
              questionKey: '36/iii/a',
              contentMd: 'Find the speed V.',
              choiceMode: 'all',
              nodeKind: 'alternative',
              options: [],
              children: [],
            },
            {
              questionKey: '36/iii/b',
              contentMd: 'Find the fuel for 600 km.',
              choiceMode: 'all',
              nodeKind: 'alternative',
              options: [],
              children: [],
            },
          ],
        },
      ],
    });
    expect(item.hasInternalChoice).toBeUndefined();
    expect(item.question).toContain('(i) Find F when V = 40.');
    expect(item.question).toContain('(a) Find the speed V.');
    expect(item.question).toContain('(b) Find the fuel for 600 km.');
  });
});
