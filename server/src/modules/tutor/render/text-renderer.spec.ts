import { Logger } from '@nestjs/common';
import { TUTOR_POLICY_V1 } from '../policy/policy.v1';
import type {
  DiagnosisPacketV0,
  InterventionDecision,
  ResponseIntent,
  TutorSessionState,
} from '../tutor.types';
import { FIXTURE_COPY } from '../content/fixture-rung-content.provider';
import { renderTutorResponse } from './text-renderer';

const INTENTS: ResponseIntent[] = [
  'invite_explanation',
  'invite_walkthrough',
  'probe_explanation',
  'note_explanation',
  'ask_targeted_question',
  'give_hint',
  'show_worked_step_ask_why',
  'reveal_answer',
  'confirm_fixed',
  'encourage_retry',
  'offer_hint_or_think',
  'pause',
  'pose_parallel',
  'parallel_feedback',
  'redirect_to_help_button',
  'close',
];

function state(overrides: Partial<TutorSessionState> = {}): TutorSessionState {
  return {
    version: 'state@1',
    phase: 'LADDER',
    currentRung: 'EXPLAIN',
    releasedRungs: [],
    dontKnowCount: 0,
    wrongChecksAtRung: 0,
    originalFixed: false,
    parallelAttempts: 0,
    parallelCorrect: null,
    studentActionCount: 0,
    startedAtMs: 0,
    lastActionAtMs: 0,
    probeIssued: false,
    awaitingProbeReply: false,
    studentMessageCount: 0,
    ...overrides,
  };
}

function packet(): DiagnosisPacketV0 {
  return {
    version: 'diagnosis@0',
    submissionId: 'sub',
    questionNumber: '1',
    sourceHash: 'abc',
    target: { kind: 'step', stepId: 's1', quote: '80 x 3 = 240', reason: null, criterion: null },
    errorType: 'unclear',
    errorTypeCandidate: 'unclear',
    quoteMatched: true,
    errorTypeEvidence: [],
    confidence: 0.8,
    misconceptionCandidate: null,
    strengths: [],
    language: 'en',
    classLevel: 8,
  };
}

function decision(
  intent: ResponseIntent,
  overrides: Partial<InterventionDecision> = {},
): InterventionDecision {
  return {
    version: 'decision@1',
    policyVersion: 'tutor-policy@1.0.0',
    fromPhase: 'OPEN',
    toPhase: 'OPEN',
    fromRung: 'EXPLAIN',
    toRung: 'EXPLAIN',
    intent,
    released: null,
    reasons: intent === 'encourage_retry' ? ['R13:unparseable'] : [],
    terminal: false,
    ...overrides,
  };
}

function sentences(text: string): number {
  return text
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

describe('renderTutorResponse', () => {
  it('keeps every conversational template to two sentences in English and Hinglish', () => {
    for (const intent of INTENTS) {
      for (const language of ['en', 'hinglish'] as const) {
        const released =
          intent === 'ask_targeted_question'
            ? { rung: 'TARGETED_QUESTION' as const, text: FIXTURE_COPY.targeted }
            : intent === 'give_hint'
              ? { rung: 'HINT' as const, text: FIXTURE_COPY.hint }
              : intent === 'show_worked_step_ask_why'
                ? { rung: 'WORKED_STEP' as const, text: FIXTURE_COPY.worked }
                : intent === 'reveal_answer'
                  ? { rung: 'ANSWER' as const, text: '243' }
                  : null;
        const rendered = renderTutorResponse({
          decision: decision(intent, {
            released,
            toPhase: intent === 'reveal_answer' || intent === 'pose_parallel' ? 'PARALLEL' : 'OPEN',
            outcome: intent === 'close' ? 'exited' : undefined,
          }),
          language,
          targetQuote: intent === 'invite_explanation' ? '80 x 3 = 240' : null,
          state: state(),
          packet: packet(),
          config: TUTOR_POLICY_V1,
          parallelQuestion: FIXTURE_COPY.parallelQuestion,
        });
        expect(sentences(rendered.text)).toBeLessThanOrEqual(2);
        expect(rendered.text).not.toMatch(
          /\b(feel|feeling|worry|worried|proud|frustrated|sorry|anxious)\b/i,
        );
        expect(rendered.source).toBe('template');
      }
    }
    for (const line of Object.values(FIXTURE_COPY)) {
      expect(line).not.toMatch(/\b(feel|feeling|worry|worried|proud|frustrated|sorry|anxious)\b/i);
    }
  });

  it('logs a feelings word and still returns the line', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const rendered = renderTutorResponse({
      decision: decision('give_hint', {
        released: { rung: 'HINT', text: 'I am sorry about that line.' },
      }),
      language: 'en',
      targetQuote: null,
      state: state(),
      packet: packet(),
      config: TUTOR_POLICY_V1,
      parallelQuestion: null,
    });
    expect(rendered.text).toContain('sorry');
    expect(rendered.templateId).toBe('tutor-text@1/en/give_hint');
    expect(
      warn.mock.calls.some((call) => String(call[0]).includes('tutor.template_violation')),
    ).toBe(true);
    warn.mockRestore();
  });

  it('uses a distinct Hinglish line for conversational intents', () => {
    const conversational: ResponseIntent[] = [
      'invite_explanation',
      'invite_walkthrough',
      'probe_explanation',
      'note_explanation',
      'confirm_fixed',
      'encourage_retry',
      'offer_hint_or_think',
      'pause',
      'pose_parallel',
      'parallel_feedback',
      'redirect_to_help_button',
      'close',
    ];
    for (const intent of conversational) {
      const shared = {
        decision: decision(intent, {
          toPhase: intent === 'pose_parallel' ? 'PARALLEL' : 'OPEN',
          reasons: intent === 'parallel_feedback' ? ['R7:parallel_incorrect'] : ['R13:unparseable'],
        }),
        targetQuote: '80 x 3 = 240',
        state: state(),
        packet: packet(),
        config: TUTOR_POLICY_V1,
        parallelQuestion: FIXTURE_COPY.parallelQuestion,
      };
      const en = renderTutorResponse({ ...shared, language: 'en' });
      const hi = renderTutorResponse({ ...shared, language: 'hinglish' });
      expect(hi.text).not.toBe(en.text);
      expect(hi.text).toMatch(/kya|kyun|kaise|batao|tum|hai/i);
    }
  });

  it('copies the answer only when the ANSWER rung is revealed', () => {
    const hidden = renderTutorResponse({
      decision: decision('give_hint', { released: { rung: 'HINT', text: FIXTURE_COPY.hint } }),
      language: 'en',
      targetQuote: null,
      state: state({ currentRung: 'HINT', releasedRungs: ['HINT'] }),
      packet: packet(),
      config: TUTOR_POLICY_V1,
      parallelQuestion: FIXTURE_COPY.parallelQuestion,
    });
    expect(hidden.text).not.toContain('243');
    expect(hidden.text).not.toContain('270');

    const revealed = renderTutorResponse({
      decision: decision('reveal_answer', {
        released: { rung: 'ANSWER', text: '243' },
        toPhase: 'PARALLEL',
        toRung: 'ANSWER',
      }),
      language: 'en',
      targetQuote: null,
      state: state({ phase: 'PARALLEL', currentRung: 'ANSWER', releasedRungs: ['ANSWER'] }),
      packet: packet(),
      config: TUTOR_POLICY_V1,
      parallelQuestion: FIXTURE_COPY.parallelQuestion,
    });
    expect(revealed.text).toContain('243');
    expect(revealed.text).toContain(FIXTURE_COPY.parallelQuestion);
    expect(revealed.text).not.toContain('270');
    expect(revealed.allowAnswerButton).toBe(false);
  });

  it('enables the answer button only when the next help is the answer', () => {
    const ready = renderTutorResponse({
      decision: decision('show_worked_step_ask_why', {
        released: { rung: 'WORKED_STEP', text: FIXTURE_COPY.worked },
        toRung: 'WORKED_STEP',
      }),
      language: 'en',
      targetQuote: null,
      state: state({ currentRung: 'WORKED_STEP', releasedRungs: ['WORKED_STEP'], phase: 'LADDER' }),
      packet: packet(),
      config: TUTOR_POLICY_V1,
      parallelQuestion: null,
    });
    expect(ready.allowAnswerButton).toBe(true);

    const early = renderTutorResponse({
      decision: decision('give_hint', {
        released: { rung: 'HINT', text: FIXTURE_COPY.hint },
        toRung: 'HINT',
      }),
      language: 'en',
      targetQuote: null,
      state: state({ currentRung: 'HINT', releasedRungs: ['HINT'], phase: 'LADDER' }),
      packet: packet(),
      config: TUTOR_POLICY_V1,
      parallelQuestion: null,
    });
    expect(early.allowAnswerButton).toBe(false);
  });
});
