import { EXACT_CHECKER_VERSION, ExactAnswerChecker } from './exact-answer-checker';

describe('ExactAnswerChecker', () => {
  const checker = new ExactAnswerChecker();

  it('identifies itself as exact at checker version exact@2', () => {
    expect(checker.id).toBe('exact');
    expect(checker.check('1', '1').checker).toBe('exact');
    expect(checker.check('1', '1').checkerVersion).toBe(EXACT_CHECKER_VERSION);
    expect(EXACT_CHECKER_VERSION).toBe('exact@2');
  });

  it('equates fractions, mixed numbers, lists, assignments and a shared unit', () => {
    expect(checker.check('3/4', '0.75').verdict).toBe('correct');
    expect(checker.check('3/4', '6/8').verdict).toBe('correct');
    expect(checker.check('\\frac{3}{4}', '0.75').verdict).toBe('correct');
    expect(checker.check('2 1/3', '7/3').verdict).toBe('correct');
    expect(checker.check('2, 3', '3, 2').verdict).toBe('correct');
    expect(checker.check('x = 4', '4').verdict).toBe('correct');
    expect(checker.check('5 cm', '5cm').verdict).toBe('correct');
    expect(checker.check('−5', '-5').verdict).toBe('correct');
    expect(checker.check('2x+1', '2x + 1').verdict).toBe('correct');
  });

  it('records a one-sided unit and holds a unit mismatch', () => {
    expect(checker.check('5 cm', '5')).toMatchObject({ verdict: 'correct', unitNote: 'missing' });
    expect(checker.check('5', '5 m')).toMatchObject({ verdict: 'correct', unitNote: 'extra' });
    expect(checker.check('5 cm', '5 m')).toMatchObject({
      verdict: 'unparseable',
      reason: 'unit_mismatch',
    });
    expect(checker.check('243', 'banana')).toMatchObject({
      verdict: 'unparseable',
      normalizedGiven: null,
    });
    expect(checker.canCheck('please explain the method')).toBe(false);
    expect(checker.canCheck('2(x+1)')).toBe(false);
    expect(checker.check('2x+1', '1+2x').verdict).toBe('unparseable');
  });

  it.each([
    ['50%', '50', 'correct', 'missing'],
    ['50', '50%', 'correct', 'extra'],
    ['50%', '0.5', 'incorrect', 'missing'],
    ['50%', '1/2', 'incorrect', 'missing'],
    ['1,000', '1000', 'correct', undefined],
    ['1,00,000', '100000', 'correct', undefined],
    ['3, 500', '500, 3', 'correct', undefined],
    ['3, 500', '3500', 'incorrect', undefined],
    ['3,500', '3500', 'correct', undefined],
    ['x=2, y=3', 'y=3, x=2', 'correct', undefined],
    ['x=2, y=3', 'x=3, y=2', 'incorrect', undefined],
    ['(2, 3)', '(2, 3)', 'correct', undefined],
    ['(2, 3)', '(3, 2)', 'incorrect', undefined],
    ['2, 3', '3, 2', 'correct', undefined],
    ['.5', '0.5', 'correct', undefined],
    ['-3/4', '-0.75', 'correct', undefined],
    ['-\\frac{1}{2}', '-1/2', 'correct', undefined],
  ] as const)('checks %s against %s', (expected, given, verdict, unitNote) => {
    expect(checker.check(expected, given)).toMatchObject({
      verdict,
      checkerVersion: 'exact@2',
      ...(unitNote ? { unitNote } : {}),
    });
  });

  it('leaves a mixed list and a split thousands group unchecked', () => {
    expect(checker.check('x=2, 3', 'x=2, 3').verdict).toBe('unparseable');
    expect(checker.check('1,000, 2,000', '1000, 2000').verdict).toBe('unparseable');
    expect(checker.check('1,000, 2,000', '3000').verdict).toBe('unparseable');
  });

  it('holds a collection form mismatch and marks a number against a list incorrect', () => {
    expect(checker.check('x=2, y=3', '2, 3')).toMatchObject({
      verdict: 'unparseable',
      reason: 'form_mismatch',
    });
    expect(checker.check('(2, 3)', '2, 3')).toMatchObject({
      verdict: 'unparseable',
      reason: 'form_mismatch',
    });
    expect(checker.check('2, 3', 'x=2, y=3')).toMatchObject({
      verdict: 'unparseable',
      reason: 'form_mismatch',
    });
    expect(checker.check('5', '2, 3').verdict).toBe('incorrect');
    expect(checker.check('2, 3', '5').verdict).toBe('incorrect');
  });
});
