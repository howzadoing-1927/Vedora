import { restatesAnswer } from './restatement';

describe('restatesAnswer', () => {
  it('rejects a long explanation that works the sum', () => {
    expect(
      restatesAnswer('I multiplied the tens and ones and got 243 because 81 times 3', '243', '240'),
    ).toBe(false);
  });

  it('accepts a short spelled restatement of the final answer', () => {
    expect(restatesAnswer('it is two hundred forty three', '243', '240')).toBe(true);
  });

  it('keeps a decimal whole and matches it to the expected fraction', () => {
    expect(restatesAnswer('0.75', '3/4', null)).toBe(true);
    expect(restatesAnswer('3/4', '0.75', null)).toBe(true);
  });
});
