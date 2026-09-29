import type { TutorAction } from './tutor.types';

const ANSWER_DEMAND = [
  /just tell me/,
  /tell me the answer/,
  /give me the answer/,
  /show me the answer/,
  /answer batao/,
  /bas answer/,
  /only the answer/,
  /what is the answer/,
  /what's the answer/,
  /whats the answer/,
];

/**
 * Text-channel adapter. A message that only demands the answer is R4
 * `request_help{asked_answer}` (one rung, never a jump). The engine still
 * treats a raw student_message as evidence (R8).
 */
export function rewriteTextDemand(action: TutorAction): TutorAction {
  if (action.type !== 'student_message') return action;
  const text = action.text.trim().toLowerCase();
  if (ANSWER_DEMAND.some((pattern) => pattern.test(text))) {
    return { type: 'request_help', reason: 'asked_answer' };
  }
  return action;
}
