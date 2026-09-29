export type RungName = 'EXPLAIN' | 'TARGETED_QUESTION' | 'HINT' | 'WORKED_STEP' | 'ANSWER';
export const RUNG_INDEX: Record<RungName, 1 | 2 | 3 | 4 | 5> = {
  EXPLAIN: 1,
  TARGETED_QUESTION: 2,
  HINT: 3,
  WORKED_STEP: 4,
  ANSWER: 5,
};
export type TutorChannel = 'text' | 'voice';
export type ErrorType = 'slip' | 'method' | 'concept' | 'unclear';

/**
 * R15 analysis tag. Stored on TutorTurn.explanationLabel.
 * Never read by mastery or the ladder.
 */
export type ExplanationLabel = 'names_target_line' | 'self_corrected' | 'other';

// ---------- Layer 1: evidence (read model; not persisted separately) ----------
export interface GradeEvidence {
  submissionId: string;
  questionNumber: string;
  sourceGradeId: string;
  worksheetQuestionId: string | null;
  prompt: string;
  maxMarks: number;
  awardedMarks: number | null;
  studentWork: string | null;
  extractedAnswer: string | null;
  needsReview: boolean;
  graderConfidence: number | null;
  markingSchemaVersion: string | null;
  stepResults: Array<{
    stepId: string;
    order: number;
    criterion: string;
    status: 'AWARDED' | 'PARTIAL' | 'DEDUCTED' | 'NOT_ATTEMPTED';
    evidenceQuote: string | null;
    reason: string | null;
  }>;
  conceptualWeaknesses: Array<{
    area?: string;
    description?: string;
    severity?: string;
  }>;
  finalAnswerCorrect: boolean | null;
}

// ---------- Layer 2: diagnosis ----------
export interface DiagnosisPacketV0 {
  version: 'diagnosis@0';
  submissionId: string;
  questionNumber: string;
  sourceHash: string;
  target: {
    kind: 'step' | 'final_answer' | 'not_attempted';
    stepId: string | null;
    quote: string | null; // verbatim evidenceQuote — shown instead of highlight_line in v1
    reason: string | null; // grader's reason, for the tutor only (not the student)
    criterion: string | null;
  };
  errorType: ErrorType; // EFFECTIVE type used by the ladder; always 'unclear' while config.diagnosis.errorTypeStyleEnabled=false
  errorTypeCandidate: ErrorType; // computed by the rules below, stored for gold-set evaluation only
  quoteMatched: boolean; // targetQuote found in stored OCR text; false => general 'walk me through' opener
  errorTypeEvidence: string[]; // e.g. ['conceptualWeaknesses:non-empty']
  confidence: number; // 0..1; < config.diagnosis.minConfidence ⇒ errorType forced 'unclear'
  misconceptionCandidate: null; // v0: never invented (retrieval is Later)
  strengths: string[]; // for "praise the method"
  language: 'en' | 'hinglish';
  classLevel: number | null;
  /**
   * Server-only. R14 compares a restatement against these. Public responses
   * never copy this field.
   */
  restatementAnswers?: { extracted: string | null; expected: string | null };
}

// ---------- Server-only prepared content ----------
export interface PreparedRungContent {
  version: 'rung-content@0';
  source: 'fixture' | string;
  targetedQuestion: { text: string; latex?: string };
  hint: { text: string; latex?: string };
  workedStep: { text: string; latex?: string; whyPrompt: string };
  answer: { value: string; latex?: string }; // SERVER-ONLY
  parallel: {
    question: { text: string; latex?: string };
    answer: { value: string }; // SERVER-ONLY
    verified: boolean;
  } | null;
}

// ---------- Actions (from any channel) ----------
export type TutorAction =
  | { type: 'student_message'; text: string; source: 'typed' | 'asr'; asrConfidence?: number }
  | { type: 'request_help'; reason: 'stuck' | 'dont_know' | 'asked_hint' | 'asked_answer' }
  | { type: 'submit_answer'; target: 'original' | 'parallel'; answer: string }
  | { type: 'request_parallel' }
  | { type: 'silence_timeout'; kind: 'nudge' | 'pause' }
  | { type: 'dispute_grade'; note?: string }
  | { type: 'end'; reason: 'student_exit' | 'timeout' | 'error' };

export interface CheckResult {
  target: 'original' | 'parallel';
  verdict: 'correct' | 'incorrect' | 'unparseable';
  checker: 'exact' | string;
  checkerVersion: string;
  normalizedGiven: string | null;
  /** Set when one side names a unit, including %, and the other does not. */
  unitNote?: 'missing' | 'extra';
  /** unit_mismatch: both sides named a unit and they differ. form_mismatch: map vs list vs tuple. Held, not incorrect. */
  reason?: 'unit_mismatch' | 'form_mismatch';
}

// ---------- State ----------
export type TutorPhase = 'OPEN' | 'LADDER' | 'RECAP' | 'PARALLEL' | 'CLOSED';
export interface TutorSessionState {
  version: 'state@1';
  phase: TutorPhase;
  currentRung: RungName;
  releasedRungs: RungName[]; // order of release; ANSWER only after its ladder predecessor
  dontKnowCount: number;
  wrongChecksAtRung: number;
  originalFixed: boolean;
  parallelAttempts: number;
  parallelCorrect: boolean | null;
  studentActionCount: number;
  startedAtMs: number;
  lastActionAtMs: number;
  /**
   * R14 needs to remember that the one probe already fired.
   * The verbatim state object had no field for this; text v1 stores it here.
   */
  probeIssued: boolean;
  /** True only until the student replies to that one probe. */
  awaitingProbeReply: boolean;
  /** How many student_message actions this session has already accepted. */
  studentMessageCount: number;
  /** Stored in state JSON. No schema column. */
  rendererVersion?: 'tutor-text@1';
  checkerVersion?: string;
}

// ---------- Layer 3: intervention decision ----------
/**
 * invite_walkthrough, probe_explanation and note_explanation are required by the
 * quote guard, R14 and R8. They were not in the verbatim union.
 */
export type ResponseIntent =
  | 'invite_explanation'
  | 'invite_walkthrough'
  | 'probe_explanation'
  | 'note_explanation'
  | 'ask_targeted_question'
  | 'give_hint'
  | 'show_worked_step_ask_why'
  | 'reveal_answer'
  | 'confirm_fixed'
  | 'encourage_retry'
  | 'offer_hint_or_think'
  | 'pause'
  | 'pose_parallel'
  | 'parallel_feedback'
  | 'redirect_to_help_button'
  | 'close';

export interface InterventionDecision {
  version: 'decision@1';
  policyVersion: string;
  fromPhase: TutorPhase;
  toPhase: TutorPhase;
  fromRung: RungName;
  toRung: RungName;
  intent: ResponseIntent;
  released: { rung: RungName; text: string; latex?: string } | null; // ONLY this may reach a client or model
  reasons: string[]; // e.g. ['dont_know_count>=2 → fast_path']
  /** True when the student typed an answer demand. The rung does not move. */
  demandDetected?: boolean;
  /** Seq of the explanation this correct answer retags. The earlier turn is not rewritten. */
  selfCorrectedOfSeq?: number;
  terminal: boolean;
  outcome?:
    | 'fixed'
    | 'fixed_with_help'
    | 'not_fixed'
    | 'exited'
    | 'disputed'
    | 'superseded_by_regrade';
}

// ---------- Layer 4: student-facing response ----------
export interface TutorResponse {
  text: string;
  latex?: string;
  targetQuote?: string | null; // highlight_line fallback: show quoted line text
  source: 'template' | 'realtime_llm';
  templateId?: string;
  allowAnswerButton: boolean; // "Show me the answer" enabled only when next help = ANSWER
}

// ---------- Logged turn ----------
export interface TutorTurnRecord {
  sessionId: string;
  seq: number;
  speaker: 'STUDENT' | 'TUTOR' | 'SYSTEM';
  kind: 'action' | 'response' | 'start' | 'end' | 'error';
  rung: RungName | null;
  text: string | null;
  latex: string | null;
  action: TutorAction | null;
  decision: InterventionDecision | null;
  check: CheckResult | null;
  asrConfidence: number | null;
  latencyMs: number | null;
  policyVersion: string;
}

// ---------- Public view (what the API returns) ----------
export interface PublicTutorSession {
  id: string;
  status: string;
  outcome: string | null;
  channel: TutorChannel;
  phase: TutorPhase;
  currentRung: RungName;
  rungIndex: 1 | 2 | 3 | 4 | 5;
  targetQuote: string | null;
  version: number;
  policyVersion: string;
}

export interface PublicTutorTurn {
  speaker: 'STUDENT' | 'TUTOR' | 'SYSTEM';
  text: string | null;
  latex: string | null;
  rung: string | null;
}

export type EligibilityReason =
  | 'not_released'
  | 'full_marks'
  | 'needs_review'
  | 'low_grader_confidence'
  | 'hindi_paper'
  | 'answer_not_checkable'
  | 'no_solution'
  | 'not_found'
  | 'not_graded';

export interface EligibilityResult {
  eligible: boolean;
  reason: EligibilityReason | null;
}
