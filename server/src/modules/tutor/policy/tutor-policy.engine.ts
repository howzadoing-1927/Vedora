import { Injectable } from '@nestjs/common';
import { EXACT_CHECKER_VERSION } from '../answer-check/exact-answer-checker';
import { TutorStateError } from '../tutor.errors';
import { isAnswerDemand } from '../text-demand';
import type { TutorPolicyConfig } from './policy.v1';
import { ladderFor } from './policy.v1';
import { restatesAnswer } from './restatement';
import type {
  CheckResult,
  DiagnosisPacketV0,
  ExplanationLabel,
  InterventionDecision,
  PreparedRungContent,
  ResponseIntent,
  RungName,
  TutorAction,
  TutorPhase,
  TutorSessionState,
} from '../tutor.types';
import { RUNG_INDEX } from '../tutor.types';

export interface PolicyContext {
  nowMs: number;
  packet: DiagnosisPacketV0;
  content: PreparedRungContent;
  config: TutorPolicyConfig;
  check?: CheckResult | null;
}

export interface PolicyStepResult {
  decision: InterventionDecision;
  nextState: TutorSessionState;
  explanationLabel: ExplanationLabel | null;
  /** Set when a later correct answer, with no rung release, retags the explanation. */
  relabelPriorExplanation: ExplanationLabel | null;
}

/**
 * Pure ladder. No I/O and no Date.now(); the caller passes ctx.nowMs.
 * Rules R1–R15 are implemented here. RECAP is not a resting state in text v1:
 * a fixing or answer-releasing step records recap in `reasons` and moves on
 * to PARALLEL or CLOSED in the same decision, because the text channel has
 * no separate recap action.
 */
@Injectable()
export class TutorPolicyEngine {
  start(ctx: PolicyContext): PolicyStepResult {
    const now = ctx.nowMs;
    const quote = ctx.packet.quoteMatched ? ctx.packet.target.quote : null;
    const state: TutorSessionState = {
      version: 'state@1',
      phase: 'OPEN',
      currentRung: ctx.config.startRung,
      releasedRungs: [],
      dontKnowCount: 0,
      wrongChecksAtRung: 0,
      originalFixed: false,
      parallelAttempts: 0,
      parallelCorrect: null,
      studentActionCount: 0,
      startedAtMs: now,
      lastActionAtMs: now,
      probeIssued: false,
      awaitingProbeReply: false,
      studentMessageCount: 0,
      rendererVersion: 'tutor-text@1',
      checkerVersion: EXACT_CHECKER_VERSION,
    };
    return {
      decision: decide(ctx, {
        fromPhase: 'OPEN',
        toPhase: 'OPEN',
        fromRung: state.currentRung,
        toRung: state.currentRung,
        intent: quote ? 'invite_explanation' : 'invite_walkthrough',
        released: null,
        reasons: quote ? ['R1:invite_explanation'] : ['R1:invite_walkthrough'],
        terminal: false,
      }),
      nextState: state,
      explanationLabel: null,
      relabelPriorExplanation: null,
    };
  }

  step(state: TutorSessionState, action: TutorAction, ctx: PolicyContext): PolicyStepResult {
    if (state.phase === 'CLOSED') throw new TutorStateError();
    if (limitReached(state, action, ctx)) {
      return close(state, ctx, 'exited', ['limit'], state.studentActionCount);
    }

    const base = touch(state, action, ctx);
    if (action.type === 'end') {
      return close(state, ctx, 'exited', ['R10:end'], base.studentActionCount, base.lastActionAtMs);
    }
    if (action.type === 'dispute_grade') {
      return close(
        state,
        ctx,
        'disputed',
        ['R10:dispute_grade'],
        base.studentActionCount,
        base.lastActionAtMs,
      );
    }
    if (action.type === 'silence_timeout') {
      return hold(state, base, ctx, action.kind === 'pause' ? 'pause' : 'offer_hint_or_think', [
        action.kind === 'pause' ? 'R9:pause' : 'R9:nudge',
      ]);
    }
    if (state.phase === 'PARALLEL') return this.stepParallel(state, base, action, ctx);
    if (action.type === 'student_message') return this.stepMessage(state, base, action.text, ctx);
    if (action.type === 'submit_answer' && action.target === 'parallel') {
      return hold(state, base, ctx, 'note_explanation', ['parallel_not_open']);
    }
    if (action.type === 'submit_answer') return this.stepOriginalAnswer(state, base, ctx);
    if (action.type === 'request_help') return this.stepHelp(state, base, action.reason, ctx);
    if (action.type === 'request_parallel') {
      if (canPoseParallel(state, ctx)) {
        const next = { ...base, phase: 'PARALLEL' as const };
        return {
          decision: decide(ctx, {
            fromPhase: state.phase,
            toPhase: 'PARALLEL',
            fromRung: state.currentRung,
            toRung: state.currentRung,
            intent: 'pose_parallel',
            released: null,
            reasons: ['request_parallel'],
            terminal: false,
          }),
          nextState: next,
          explanationLabel: null,
          relabelPriorExplanation: null,
        };
      }
      return hold(state, base, ctx, 'note_explanation', ['parallel_not_ready']);
    }
    return hold(state, base, ctx, 'note_explanation', ['unhandled_action']);
  }

  private stepHelp(
    state: TutorSessionState,
    base: TutorSessionState,
    reason: 'stuck' | 'dont_know' | 'asked_hint' | 'asked_answer',
    ctx: PolicyContext,
  ): PolicyStepResult {
    const reasons = [`R2:request_help:${reason}`];
    if (reason === 'dont_know') {
      base.dontKnowCount += 1;
      const ladder = ladderFor(ctx.config, ctx.packet.errorType);
      if (shouldFastPath(base.dontKnowCount, state.currentRung, ladder, ctx)) {
        return landOn(state, base, fastDest(ladder), ctx, [
          ...reasons,
          'dont_know_count>=2 → fast_path',
        ]);
      }
    }
    if (reason === 'asked_answer') reasons.push('R4:asked_answer_one_rung');
    return advanceFrom(state, base, ctx, reasons);
  }

  private stepOriginalAnswer(
    state: TutorSessionState,
    base: TutorSessionState,
    ctx: PolicyContext,
  ): PolicyStepResult {
    const verdict = ctx.check?.verdict;
    if (!verdict || verdict === 'unparseable') {
      return hold(state, base, ctx, 'encourage_retry', ['R13:unparseable']);
    }
    if (verdict === 'correct') return finishFixed(state, base, ctx);
    base.wrongChecksAtRung = state.wrongChecksAtRung + 1;
    if (base.wrongChecksAtRung >= ctx.config.maxWrongChecksPerRung) {
      return advanceFrom(state, base, ctx, ['R2:wrong_check']);
    }
    return hold(state, base, ctx, 'encourage_retry', ['R2:wrong_check_held']);
  }

  private stepMessage(
    state: TutorSessionState,
    base: TutorSessionState,
    text: string,
    ctx: PolicyContext,
  ): PolicyStepResult {
    const label = labelStudentExplanation(text, ctx.packet);
    const seen = state.studentMessageCount ?? 0;
    base.studentMessageCount = seen + 1;
    if (isAnswerDemand(text)) return demandHold(state, base, ctx);
    const canProbe =
      seen === 0 &&
      state.currentRung === 'EXPLAIN' &&
      state.releasedRungs.length === 0 &&
      !state.probeIssued;
    if (canProbe && (isThinExplanation(text) || restates(text, ctx))) {
      base.probeIssued = true;
      base.awaitingProbeReply = true;
      return {
        ...hold(state, base, ctx, 'probe_explanation', ['R14:probe']),
        explanationLabel: label,
      };
    }
    if (state.awaitingProbeReply && text.trim() === '') {
      base.awaitingProbeReply = false;
      base.dontKnowCount += 1;
      const ladder = ladderFor(ctx.config, ctx.packet.errorType);
      if (shouldFastPath(base.dontKnowCount, state.currentRung, ladder, ctx)) {
        const jumped = landOn(state, base, fastDest(ladder), ctx, [
          'R14:empty_probe_as_dont_know',
          'dont_know_count>=2 → fast_path',
        ]);
        return { ...jumped, explanationLabel: 'other' };
      }
      return {
        ...hold(state, base, ctx, 'offer_hint_or_think', ['R14:empty_probe_as_dont_know']),
        explanationLabel: 'other',
      };
    }
    base.awaitingProbeReply = false;
    return {
      ...hold(state, base, ctx, 'note_explanation', ['R8:explanation_logged']),
      explanationLabel: label,
    };
  }

  private stepParallel(
    state: TutorSessionState,
    base: TutorSessionState,
    action: TutorAction,
    ctx: PolicyContext,
  ): PolicyStepResult {
    if (action.type === 'submit_answer' && action.target === 'parallel') {
      const verdict = ctx.check?.verdict;
      if (!verdict || verdict === 'unparseable') {
        return hold(state, base, ctx, 'encourage_retry', ['R13:unparseable']);
      }
      base.parallelAttempts += 1;
      if (verdict === 'correct') {
        base.parallelCorrect = true;
        base.phase = 'CLOSED';
        return {
          decision: decide(ctx, {
            fromPhase: 'PARALLEL',
            toPhase: 'CLOSED',
            fromRung: state.currentRung,
            toRung: state.currentRung,
            intent: 'parallel_feedback',
            released: null,
            reasons: ['R7:parallel_correct'],
            terminal: true,
          }),
          nextState: base,
          explanationLabel: null,
          relabelPriorExplanation: null,
        };
      }
      base.parallelCorrect = false;
      const exhausted = base.parallelAttempts >= ctx.config.parallel.maxAttempts;
      if (exhausted) base.phase = 'CLOSED';
      return {
        decision: decide(ctx, {
          fromPhase: 'PARALLEL',
          toPhase: exhausted ? 'CLOSED' : 'PARALLEL',
          fromRung: state.currentRung,
          toRung: state.currentRung,
          intent: 'parallel_feedback',
          released: null,
          reasons: [exhausted ? 'R7:parallel_attempts_exhausted' : 'R7:parallel_incorrect'],
          terminal: exhausted,
        }),
        nextState: base,
        explanationLabel: null,
        relabelPriorExplanation: null,
      };
    }
    if (action.type === 'request_parallel') {
      return hold(state, base, ctx, 'pose_parallel', ['R7:repeat_parallel']);
    }
    if (action.type === 'student_message') {
      if (isAnswerDemand(action.text)) return demandHold(state, base, ctx);
      return {
        ...hold(state, base, ctx, 'note_explanation', ['R8:explanation_logged']),
        explanationLabel: labelStudentExplanation(action.text, ctx.packet),
      };
    }
    return hold(state, base, ctx, 'parallel_feedback', ['R7:no_ladder_advance']);
  }
}

export function labelStudentExplanation(text: string, packet: DiagnosisPacketV0): ExplanationLabel {
  const quote = packet.quoteMatched ? packet.target.quote : null;
  if (!quote) return 'other';
  const numbers = quote.match(/\d+(?:\.\d+)?/g) ?? [];
  const numberHit = numbers.some((number) => new RegExp(`(?:^|\\D)${number}(?!\\d)`).test(text));
  const operations = quote.match(/[+×÷*/=]|times|plus|minus|divided/gi) ?? [];
  const normalized = text.toLowerCase();
  const operatorHit = operations.some((op) => normalized.includes(op.toLowerCase()));
  if (numberHit && operatorHit) return 'names_target_line';
  return 'other';
}

export function isThinExplanation(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return trimmed.split(/\s+/).filter(Boolean).length < 5;
}

function restates(text: string, ctx: PolicyContext): boolean {
  return restatesAnswer(
    text,
    ctx.packet.restatementAnswers?.expected ?? ctx.content.answer.value,
    ctx.packet.restatementAnswers?.extracted ?? null,
  );
}

function demandHold(
  state: TutorSessionState,
  base: TutorSessionState,
  ctx: PolicyContext,
): PolicyStepResult {
  const held = hold(state, base, ctx, 'redirect_to_help_button', ['R8:answer_demand']);
  return {
    ...held,
    decision: { ...held.decision, demandDetected: true },
    explanationLabel: 'other',
  };
}

function limitReached(state: TutorSessionState, action: TutorAction, ctx: PolicyContext): boolean {
  const elapsedSec = (ctx.nowMs - state.startedAtMs) / 1000;
  if (elapsedSec >= ctx.config.limits.maxDurationSec) return true;
  if (actionCounts(action) && state.studentActionCount >= ctx.config.limits.maxStudentActions)
    return true;
  return false;
}

function actionCounts(action: TutorAction): boolean {
  return action.type !== 'silence_timeout';
}

function touch(
  state: TutorSessionState,
  action: TutorAction,
  ctx: PolicyContext,
): TutorSessionState {
  return {
    ...state,
    releasedRungs: [...state.releasedRungs],
    lastActionAtMs: ctx.nowMs,
    studentActionCount: state.studentActionCount + (actionCounts(action) ? 1 : 0),
  };
}

function close(
  state: TutorSessionState,
  ctx: PolicyContext,
  outcome: 'exited' | 'disputed',
  reasons: string[],
  studentActionCount: number,
  lastActionAtMs = ctx.nowMs,
): PolicyStepResult {
  return {
    decision: decide(ctx, {
      fromPhase: state.phase,
      toPhase: 'CLOSED',
      fromRung: state.currentRung,
      toRung: state.currentRung,
      intent: 'close',
      released: null,
      reasons,
      terminal: true,
      outcome,
    }),
    nextState: {
      ...state,
      releasedRungs: [...state.releasedRungs],
      phase: 'CLOSED',
      studentActionCount,
      lastActionAtMs,
    },
    explanationLabel: null,
    relabelPriorExplanation: null,
  };
}

function hold(
  state: TutorSessionState,
  base: TutorSessionState,
  ctx: PolicyContext,
  intent: ResponseIntent,
  reasons: string[],
): PolicyStepResult {
  return {
    decision: decide(ctx, {
      fromPhase: state.phase,
      toPhase: base.phase,
      fromRung: state.currentRung,
      toRung: base.currentRung,
      intent,
      released: null,
      reasons,
      terminal: false,
    }),
    nextState: base,
    explanationLabel: null,
    relabelPriorExplanation: null,
  };
}

function advanceFrom(
  state: TutorSessionState,
  base: TutorSessionState,
  ctx: PolicyContext,
  reasons: string[],
): PolicyStepResult {
  const ladder = ladderFor(ctx.config, ctx.packet.errorType);
  const index = ladder.indexOf(state.currentRung);
  if (index < 0 || index >= ladder.length - 1) {
    return hold(state, base, ctx, 'note_explanation', [...reasons, 'R2:ladder_end']);
  }
  const dest = ladder[index + 1];
  if (dest === 'ANSWER' && !predecessorReleased(ladder, state)) {
    return hold(state, base, ctx, 'note_explanation', [...reasons, 'R4:answer_blocked']);
  }
  return landOn(state, base, dest, ctx, reasons);
}

function predecessorReleased(ladder: readonly RungName[], state: TutorSessionState): boolean {
  const answerAt = ladder.indexOf('ANSWER');
  if (answerAt <= 0) return false;
  return state.releasedRungs.includes(ladder[answerAt - 1]);
}

function shouldFastPath(
  dontKnowCount: number,
  current: RungName,
  ladder: readonly RungName[],
  ctx: PolicyContext,
): boolean {
  if (dontKnowCount < ctx.config.fastPathToWorkedStep.dontKnowCount) return false;
  return RUNG_INDEX[current] < RUNG_INDEX[fastDest(ladder)];
}

function fastDest(ladder: readonly RungName[]): RungName {
  return ladder.includes('WORKED_STEP') ? 'WORKED_STEP' : 'HINT';
}

function landOn(
  from: TutorSessionState,
  base: TutorSessionState,
  dest: RungName,
  ctx: PolicyContext,
  reasons: string[],
): PolicyStepResult {
  const releasedRungs = base.releasedRungs.includes(dest)
    ? base.releasedRungs
    : [...base.releasedRungs, dest];
  const next: TutorSessionState = {
    ...base,
    phase: 'LADDER',
    currentRung: dest,
    releasedRungs,
    wrongChecksAtRung: 0,
  };
  const released = releaseFor(dest, ctx.content);
  let toPhase: TutorPhase = 'LADDER';
  const intent = intentFor(dest);
  let terminal = false;
  let outcome: InterventionDecision['outcome'];
  const nextReasons = [...reasons];
  if (dest === 'ANSWER') {
    outcome = 'not_fixed';
    nextReasons.push('R6:answer_released');
    if (parallelReady(ctx)) {
      toPhase = 'PARALLEL';
      next.phase = 'PARALLEL';
      nextReasons.push('R5:recap_then_parallel');
    } else {
      toPhase = 'CLOSED';
      next.phase = 'CLOSED';
      terminal = true;
      nextReasons.push('R5:recap_then_close');
    }
  }
  return {
    decision: decide(ctx, {
      fromPhase: from.phase,
      toPhase,
      fromRung: from.currentRung,
      toRung: dest,
      intent,
      released,
      reasons: nextReasons,
      terminal,
      ...(outcome ? { outcome } : {}),
    }),
    nextState: next,
    explanationLabel: null,
    relabelPriorExplanation: null,
  };
}

function finishFixed(
  from: TutorSessionState,
  base: TutorSessionState,
  ctx: PolicyContext,
): PolicyStepResult {
  const maxRung = maxRungName(from);
  const outcome = RUNG_INDEX[maxRung] <= RUNG_INDEX.TARGETED_QUESTION ? 'fixed' : 'fixed_with_help';
  const relabel: ExplanationLabel | null =
    from.releasedRungs.length === 0 ? 'self_corrected' : null;
  const next: TutorSessionState = { ...base, originalFixed: true };
  if (parallelReady(ctx)) {
    next.phase = 'PARALLEL';
    return {
      decision: decide(ctx, {
        fromPhase: from.phase,
        toPhase: 'PARALLEL',
        fromRung: from.currentRung,
        toRung: from.currentRung,
        intent: 'pose_parallel',
        released: null,
        reasons: ['R5:original_fixed', 'R5:recap_then_parallel', outcome],
        terminal: false,
        outcome,
      }),
      nextState: next,
      explanationLabel: null,
      relabelPriorExplanation: relabel,
    };
  }
  next.phase = 'CLOSED';
  return {
    decision: decide(ctx, {
      fromPhase: from.phase,
      toPhase: 'CLOSED',
      fromRung: from.currentRung,
      toRung: from.currentRung,
      intent: 'confirm_fixed',
      released: null,
      reasons: ['R5:original_fixed', 'R5:recap_then_close', outcome],
      terminal: true,
      outcome,
    }),
    nextState: next,
    explanationLabel: null,
    relabelPriorExplanation: relabel,
  };
}

function maxRungName(state: TutorSessionState): RungName {
  let best = state.currentRung;
  for (const rung of state.releasedRungs) {
    if (RUNG_INDEX[rung] > RUNG_INDEX[best]) best = rung;
  }
  return best;
}

function parallelReady(ctx: PolicyContext): boolean {
  const parallel = ctx.content.parallel;
  if (!ctx.config.parallel.enabled || !parallel) return false;
  if (ctx.config.parallel.requireVerified && !parallel.verified) return false;
  return true;
}

function canPoseParallel(state: TutorSessionState, ctx: PolicyContext): boolean {
  if (!parallelReady(ctx)) return false;
  return state.originalFixed || state.releasedRungs.includes('ANSWER');
}

function intentFor(rung: RungName): ResponseIntent {
  switch (rung) {
    case 'TARGETED_QUESTION':
      return 'ask_targeted_question';
    case 'HINT':
      return 'give_hint';
    case 'WORKED_STEP':
      return 'show_worked_step_ask_why';
    case 'ANSWER':
      return 'reveal_answer';
    default:
      return 'note_explanation';
  }
}

function releaseFor(
  rung: RungName,
  content: PreparedRungContent,
): InterventionDecision['released'] {
  if (rung === 'TARGETED_QUESTION') {
    return withLatex(rung, content.targetedQuestion.text, content.targetedQuestion.latex);
  }
  if (rung === 'HINT') return withLatex(rung, content.hint.text, content.hint.latex);
  if (rung === 'WORKED_STEP') {
    const text = [content.workedStep.text, content.workedStep.whyPrompt].filter(Boolean).join(' ');
    return withLatex(rung, text, content.workedStep.latex);
  }
  if (rung === 'ANSWER') return withLatex(rung, content.answer.value, content.answer.latex);
  return null;
}

function withLatex(
  rung: RungName,
  text: string,
  latex?: string,
): { rung: RungName; text: string; latex?: string } {
  return latex ? { rung, text, latex } : { rung, text };
}

function decide(
  ctx: PolicyContext,
  fields: Omit<InterventionDecision, 'version' | 'policyVersion'>,
): InterventionDecision {
  return {
    version: 'decision@1',
    policyVersion: ctx.config.policyVersion,
    ...fields,
  };
}
