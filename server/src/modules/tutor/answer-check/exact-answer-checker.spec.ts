import { ExactAnswerChecker } from './exact-answer-checker';

describe('ExactAnswerChecker', () => {
  const checker = new ExactAnswerChecker();

  it('identifies itself as exact@1', () => {
    expect(checker.id).toBe('exact@1');
  });

  it('equates fractions, percents, mixed numbers, lists, assignments and units', () => {
    expect(checker.check('3/4', '0.75').verdict).toBe('correct');
    expect(checker.check('3/4', '6/8').verdict).toBe('correct');
    expect(checker.check('\\frac{3}{4}', '0.75').verdict).toBe('correct');
    expect(checker.check('2 1/3', '7/3').verdict).toBe('correct');
    expect(checker.check('50%', '0.5').verdict).toBe('correct');
    expect(checker.check('50%', '1/2').verdict).toBe('correct');
    expect(checker.check('2, 3', '3, 2').verdict).toBe('correct');
    expect(checker.check('x = 4', '4').verdict).toBe('correct');
    expect(checker.check('5 cm', '5cm').verdict).toBe('correct');
    expect(checker.check('5 cm', '5').verdict).toBe('correct');
    expect(checker.check('−5', '-5').verdict).toBe('correct');
    expect(checker.check('2x+1', '2x + 1').verdict).toBe('correct');
  });

  it('rejects a different unit and leaves unsupported forms unchecked', () => {
    expect(checker.check('5 cm', '5 m').verdict).toBe('incorrect');
    expect(checker.check('243', 'banana')).toMatchObject({
      verdict: 'unparseable',
      normalizedGiven: null,
    });
    expect(checker.canCheck('please explain the method')).toBe(false);
    expect(checker.canCheck('2(x+1)')).toBe(false);
    expect(checker.check('2x+1', '1+2x').verdict).toBe('unparseable');
  });
});
