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
 * A typed demand stays a student_message (R8). The engine holds the rung and
 * points at the help button. Only an explicit request_help action advances.
 */
export function isAnswerDemand(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return ANSWER_DEMAND.some((pattern) => pattern.test(normalized));
}
