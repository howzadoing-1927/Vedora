import { ExactAnswerChecker } from '../answer-check/exact-answer-checker';

const SMALL: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const FILLER = [/the answer is/g, /answer is/g, /it is/g, /i got/g, /\bso\b/g, /=/g];

const checker = new ExactAnswerChecker();

/**
 * True when the message, at any length, only restates the student's extracted
 * answer or the stored final answer. Number words such as "two hundred forty
 * three" are normalised before the exact checker runs.
 */
export function restatesAnswer(
  text: string,
  expected: string | null,
  extracted: string | null,
): boolean {
  const spelled = replaceSpelledNumbers(stripFiller(text));
  const numbers = spelled.match(/\d+(?:\.\d+)?/g) ?? [];
  if (numbers.length !== 1) return false;
  const targets = [expected, extracted].filter((value): value is string => !!value?.trim());
  return targets.some((target) => checker.check(target, numbers[0]).verdict === 'correct');
}

function stripFiller(text: string): string {
  let next = text.toLowerCase();
  for (const pattern of FILLER) next = next.replace(pattern, ' ');
  return next.replace(/\s+/g, ' ').trim();
}

function replaceSpelledNumbers(text: string): string {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    const phrase = parsePhrase(tokens.slice(i));
    if (!phrase) {
      out.push(tokens[i]);
      i += 1;
      continue;
    }
    out.push(String(phrase.value));
    i += phrase.consumed;
  }
  return out.join(' ');
}

function parsePhrase(tokens: string[]): { value: number; consumed: number } | null {
  let total = 0;
  let current = 0;
  let consumed = 0;
  let saw = false;
  for (const token of tokens) {
    if (token === 'and') {
      if (!saw) break;
      consumed += 1;
      continue;
    }
    if (SMALL[token] != null) {
      current += SMALL[token];
      saw = true;
      consumed += 1;
      continue;
    }
    if (token === 'hundred') {
      current = (current || 1) * 100;
      saw = true;
      consumed += 1;
      continue;
    }
    if (token === 'thousand') {
      total += (current || 1) * 1000;
      current = 0;
      saw = true;
      consumed += 1;
      continue;
    }
    break;
  }
  if (!saw || consumed === 0) return null;
  return { value: total + current, consumed };
}
