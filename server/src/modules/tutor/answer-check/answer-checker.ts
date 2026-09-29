import type { CheckResult } from '../tutor.types';

/**
 * Stage 2 plugs a SymPy checker behind the same interface.
 * `target` defaults to 'original' because CheckResult requires it and the
 * service always passes the submit target.
 */
export interface AnswerChecker {
  readonly id: string;
  canCheck(expected: string): boolean;
  check(expected: string, given: string, target?: 'original' | 'parallel'): CheckResult;
}
