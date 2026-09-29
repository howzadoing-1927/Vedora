/**
 * Scan a tutor HTTP body, error body, or log line for unreleased secrets.
 *
 * Session ids from randomUUID() can contain the hex substring of a short
 * numeric answer (for example "243"). UUID strings are removed before the
 * scan, and the numeric answer is matched as its own token so a question id
 * such as fixture-243 is not a leak. Callers should pass public responses,
 * not raw turn rows: a student's own submitted answer is stored on the turn
 * action and is not a leak.
 */
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const SPELLED_243 = [
  'two hundred forty-three',
  'two hundred and forty-three',
  'two hundred forty three',
  'two hundred and forty three',
];

export interface LeakScan {
  finalAnswer: string;
  parallelAnswer: string;
  answerReleased: boolean;
  workedReleased: boolean;
}

export function assertNoLeak(value: unknown, scan: LeakScan): void {
  const text = JSON.stringify(value ?? null).replace(UUID_PATTERN, '');
  if (!scan.answerReleased) {
    for (const token of answerForms(scan.finalAnswer)) {
      if (containsToken(text, token)) throw new Error(`leaked final answer form: ${token}`);
    }
  }
  for (const token of [scan.parallelAnswer, `${scan.parallelAnswer}.0`]) {
    if (containsToken(text, token)) throw new Error(`leaked parallel answer form: ${token}`);
  }
  if (!scan.workedReleased && text.includes('Multiply the tens part')) {
    throw new Error('leaked unreleased worked step');
  }
}

function containsToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9])`, 'i').test(text);
}

function answerForms(answer: string): string[] {
  const forms = [answer, `${answer}.0`, `${answer}.00`];
  if (answer === '243') forms.push(...SPELLED_243);
  return forms;
}
