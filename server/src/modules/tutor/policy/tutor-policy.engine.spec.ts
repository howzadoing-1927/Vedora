import { buildFixtureContent, FIXTURE_ANSWER } from '../content/fixture-rung-content.provider';
import { TutorStateError } from '../tutor.errors';
import type {
  CheckResult,
  DiagnosisPacketV0,
  TutorAction,
  TutorSessionState,
} from '../tutor.types';
import { TUTOR_POLICY_V1 } from './policy.v1';
import { TutorPolicyEngine, type PolicyContext } from './tutor-policy.engine';

function packet(overrides: Partial<DiagnosisPacketV0> = {}): DiagnosisPacketV0 {
  return {
    version: 'diagnosis@0',
    submissionId: 'sub',
    questionNumber: '1',
    sourceHash: 'a'.repeat(64),
    target: {
      kind: 'step',
      stepId: 's2',
      quote: '80 x 3 = 240',
      reason: 'ones left out',
      criterion: 'Add the ones',
    },
    errorType: 'unclear',
    errorTypeCandidate: 'slip',
    quoteMatched: true,
    errorTypeEvidence: [],
    confidence: 0.8,
    misconceptionCandidate: null,
    strengths: [],
    language: 'en',
    classLevel: 8,
    ...overrides,
  };
}

function ctx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    nowMs: 1_000_000,
    content: buildFixtureContent(FIXTURE_ANSWER),
    config: TUTOR_POLICY_V1,
    packet: packet(),
    ...overrides,
  };
}

function check(
  verdict: CheckResult['verdict'],
  target: CheckResult['target'] = 'original',
): CheckResult {
  return {
    target,
    verdict,
    checker: 'exact@1',
    checkerVersion: 'exact@2',
    normalizedGiven: verdict === 'unparseable' ? null : '1',
  };
}

describe('TutorPolicyEngine', () => {
  const engine = new TutorPolicyEngine();

  it('R1 invites an explanation when the quote matched and a walkthrough when it did not', () => {
    const matched = engine.start(ctx());
    expect(matched.decision.intent).toBe('invite_explanation');
    expect(matched.decision.released).toBeNull();
    expect(matched.decision.policyVersion).toBe('tutor-policy@1.0.0');
    expect(matched.nextState.releasedRungs).toEqual([]);
    expect(matched.nextState.phase).toBe('OPEN');

    const missed = engine.start(
      ctx({ packet: packet({ quoteMatched: false, target: { ...packet().target, quote: null } }) }),
    );
    expect(missed.decision.intent).toBe('invite_walkthrough');
    expect(missed.decision.reasons.join(' ')).toContain('R1');
  });

  it('R2 and R4 advance exactly one rung, and block the answer until its predecessor is released', () => {
    let state = engine.start(ctx()).nextState;
    const first = engine.step(state, { type: 'request_help', reason: 'stuck' }, ctx());
    expect(first.nextState.currentRung).toBe('TARGETED_QUESTION');
    expect(first.nextState.releasedRungs).toEqual(['TARGETED_QUESTION']);
    state = first.nextState;

    const asked = engine.step(state, { type: 'request_help', reason: 'asked_answer' }, ctx());
    expect(asked.decision.reasons.join(' ')).toContain('R4:asked_answer_one_rung');
    expect(asked.nextState.currentRung).toBe('HINT');
    expect(asked.decision.released?.rung).toBe('HINT');

    const blocked = engine.step(
      { ...state, currentRung: 'WORKED_STEP', releasedRungs: ['TARGETED_QUESTION'] },
      { type: 'request_help', reason: 'asked_answer' },
      ctx(),
    );
    expect(blocked.decision.reasons.join(' ')).toContain('R4:answer_blocked');
    expect(blocked.decision.released).toBeNull();
  });

  it('R3 fast-paths on the second dont_know and does not release the skipped rung', () => {
    let state = engine.start(ctx()).nextState;
    state = engine.step(state, { type: 'request_help', reason: 'dont_know' }, ctx()).nextState;
    expect(state.currentRung).toBe('TARGETED_QUESTION');
    expect(state.dontKnowCount).toBe(1);

    const jumped = engine.step(state, { type: 'request_help', reason: 'dont_know' }, ctx());
    expect(jumped.decision.reasons.join(' ')).toContain('fast_path');
    expect(jumped.nextState.currentRung).toBe('WORKED_STEP');
    expect(jumped.nextState.releasedRungs).toEqual(['TARGETED_QUESTION', 'WORKED_STEP']);
    expect(jumped.nextState.releasedRungs).not.toContain('HINT');
  });

  it('uses the slip ladder, which has no worked step, and fast-paths to the hint', () => {
    const slip = ctx({ packet: packet({ errorType: 'slip' }) });
    const started = engine.start(slip).nextState;
    const probed = engine.step(
      started,
      { type: 'student_message', source: 'typed', text: 'idk' },
      slip,
    );
    const emptyProbe = engine.step(
      probed.nextState,
      { type: 'student_message', source: 'typed', text: '' },
      slip,
    );
    expect(emptyProbe.nextState.dontKnowCount).toBe(1);
    expect(emptyProbe.nextState.currentRung).toBe('EXPLAIN');
    const jumped = engine.step(
      { ...emptyProbe.nextState, dontKnowCount: 1 },
      help('dont_know'),
      slip,
    );
    expect(jumped.decision.reasons.join(' ')).toContain('fast_path');
    expect(jumped.nextState.currentRung).toBe('HINT');
    expect(jumped.nextState.releasedRungs).toEqual(['HINT']);
    expect(jumped.nextState.releasedRungs).not.toContain('WORKED_STEP');

    let cursor = engine.start(slip).nextState;
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const step = engine.step(cursor, help('asked_answer'), slip);
      cursor = step.nextState;
      if (step.decision.released) seen.push(step.decision.released.rung);
      if (cursor.phase === 'PARALLEL' || cursor.phase === 'CLOSED') break;
    }
    expect(seen).toEqual(['TARGETED_QUESTION', 'HINT', 'ANSWER']);
  });

  it('R5 fixes the original, recaps, and poses a verified parallel question', () => {
    const started = engine.start(ctx()).nextState;
    const fixed = engine.step(
      started,
      { type: 'submit_answer', target: 'original', answer: '243' },
      ctx({ check: check('correct') }),
    );
    expect(fixed.decision.intent).toBe('pose_parallel');
    expect(fixed.decision.outcome).toBe('fixed');
    expect(fixed.decision.reasons.join(' ')).toContain('R5:recap_then_parallel');
    expect(fixed.decision.released).toBeNull();
    expect(fixed.nextState.phase).toBe('PARALLEL');
    expect(fixed.relabelPriorExplanation).toBe('self_corrected');

    const helped = engine.step(started, help('stuck'), ctx()).nextState;
    const afterHint = engine.step(helped, help('stuck'), ctx()).nextState;
    const withHelp = engine.step(
      afterHint,
      { type: 'submit_answer', target: 'original', answer: '243' },
      ctx({ check: check('correct') }),
    );
    expect(withHelp.decision.outcome).toBe('fixed_with_help');
    expect(withHelp.relabelPriorExplanation).toBeNull();
  });

  it('R6 releases the answer only after the predecessor and then poses the parallel', () => {
    let state = engine.start(ctx()).nextState;
    for (let i = 0; i < 3; i += 1) {
      state = engine.step(state, help('stuck'), ctx()).nextState;
    }
    expect(state.currentRung).toBe('WORKED_STEP');
    const revealed = engine.step(state, help('asked_answer'), ctx());
    expect(revealed.decision.intent).toBe('reveal_answer');
    expect(revealed.decision.outcome).toBe('not_fixed');
    expect(revealed.decision.released).toMatchObject({ rung: 'ANSWER', text: '243' });
    expect(revealed.decision.reasons.join(' ')).toContain('R5:recap_then_parallel');
    expect(revealed.nextState.phase).toBe('PARALLEL');
  });

  it('R7 checks the parallel question twice and never releases its answer', () => {
    const open = engine.step(
      engine.start(ctx()).nextState,
      { type: 'submit_answer', target: 'original', answer: '243' },
      ctx({ check: check('correct') }),
    ).nextState;
    const wrong = engine.step(
      open,
      { type: 'submit_answer', target: 'parallel', answer: '1' },
      ctx({ check: check('incorrect', 'parallel') }),
    );
    expect(wrong.decision.released).toBeNull();
    expect(wrong.nextState.currentRung).toBe(open.currentRung);
    expect(wrong.nextState.parallelAttempts).toBe(1);
    expect(wrong.nextState.phase).toBe('PARALLEL');
    const done = engine.step(
      wrong.nextState,
      { type: 'submit_answer', target: 'parallel', answer: '2' },
      ctx({ check: check('incorrect', 'parallel') }),
    );
    expect(done.nextState.phase).toBe('CLOSED');
    expect(done.nextState.parallelCorrect).toBe(false);
    expect(JSON.stringify(done.decision)).not.toContain('270');

    const unparsed = engine.step(
      open,
      { type: 'submit_answer', target: 'parallel', answer: '??' },
      ctx({ check: check('unparseable', 'parallel') }),
    );
    expect(unparsed.nextState.parallelAttempts).toBe(0);
    expect(unparsed.decision.intent).toBe('encourage_retry');
  });

  it('R8 logs a raw explanation without advancing, and R14 probes a thin one only once', () => {
    const started = engine.start(ctx()).nextState;
    const noted = engine.step(
      started,
      {
        type: 'student_message',
        source: 'typed',
        text: 'I multiplied eighty by three and then forgot to add the extra ones.',
      },
      ctx(),
    );
    expect(noted.decision.intent).toBe('note_explanation');
    expect(noted.nextState.currentRung).toBe('EXPLAIN');
    expect(noted.nextState.releasedRungs).toEqual([]);
    expect(noted.explanationLabel).toBe('other');

    const named = engine.step(
      started,
      { type: 'student_message', source: 'typed', text: 'The line 80 x 3 = 240 dropped the ones.' },
      ctx(),
    );
    expect(named.explanationLabel).toBe('names_target_line');

    const probed = engine.step(
      started,
      { type: 'student_message', source: 'typed', text: 'idk' },
      ctx(),
    );
    expect(probed.decision.intent).toBe('probe_explanation');
    expect(probed.decision.released).toBeNull();
    const again = engine.step(
      probed.nextState,
      { type: 'student_message', source: 'typed', text: 'still idk' },
      ctx(),
    );
    expect(again.decision.intent).toBe('note_explanation');
    expect(again.decision.reasons.join(' ')).not.toContain('R14:probe');

    const empty = engine.step(
      probed.nextState,
      { type: 'student_message', source: 'typed', text: '   ' },
      ctx(),
    );
    expect(empty.decision.intent).toBe('offer_hint_or_think');
    expect(empty.nextState.dontKnowCount).toBe(1);
    expect(empty.nextState.currentRung).toBe('EXPLAIN');
  });

  it('R8 holds a typed demand, and R14 does not probe after the first message or off EXPLAIN', () => {
    const fresh = engine.start(ctx()).nextState;
    const demand = engine.step(
      fresh,
      { type: 'student_message', source: 'typed', text: 'just tell me' },
      ctx(),
    );
    expect(demand.decision.intent).toBe('redirect_to_help_button');
    expect(demand.decision.demandDetected).toBe(true);
    expect(demand.nextState.currentRung).toBe('EXPLAIN');
    expect(demand.nextState.releasedRungs).toEqual([]);

    const restated = engine.step(
      fresh,
      {
        type: 'student_message',
        source: 'typed',
        text: 'the answer is two hundred forty three I think',
      },
      ctx(),
    );
    expect(restated.decision.intent).toBe('probe_explanation');
    const second = engine.step(
      restated.nextState,
      { type: 'student_message', source: 'typed', text: 'ok' },
      ctx(),
    );
    expect(second.decision.intent).not.toBe('probe_explanation');

    let hinted = engine.start(ctx()).nextState;
    hinted = engine.step(hinted, { type: 'request_help', reason: 'stuck' }, ctx()).nextState;
    hinted = engine.step(hinted, { type: 'request_help', reason: 'stuck' }, ctx()).nextState;
    expect(hinted.currentRung).toBe('HINT');
    const late = engine.step(
      hinted,
      { type: 'student_message', source: 'typed', text: 'ok' },
      ctx(),
    );
    expect(late.decision.intent).not.toBe('probe_explanation');
    expect(late.nextState.currentRung).toBe('HINT');
  });

  it('R9 offers a hint or pauses without releasing a rung', () => {
    const started = engine.start(ctx()).nextState;
    const nudge = engine.step(started, { type: 'silence_timeout', kind: 'nudge' }, ctx());
    expect(nudge.decision.intent).toBe('offer_hint_or_think');
    expect(nudge.decision.released).toBeNull();
    expect(nudge.nextState.studentActionCount).toBe(0);
    const pause = engine.step(started, { type: 'silence_timeout', kind: 'pause' }, ctx());
    expect(pause.decision.intent).toBe('pause');
    expect(pause.nextState.releasedRungs).toEqual([]);
  });

  it('R10 ends or disputes without releasing help', () => {
    const started = engine.start(ctx()).nextState;
    const ended = engine.step(started, { type: 'end', reason: 'student_exit' }, ctx());
    expect(ended.nextState.phase).toBe('CLOSED');
    expect(ended.decision.outcome).toBe('exited');
    expect(ended.decision.released).toBeNull();
    const disputed = engine.step(started, { type: 'dispute_grade' }, ctx());
    expect(disputed.decision.outcome).toBe('disputed');
    expect(disputed.decision.terminal).toBe(true);
  });

  it('R11 closes on the time or action limit without applying the action', () => {
    const started = engine.start(ctx()).nextState;
    const timed = engine.step(
      started,
      help('stuck'),
      ctx({ nowMs: started.startedAtMs + 300_000 }),
    );
    expect(timed.decision.outcome).toBe('exited');
    expect(timed.decision.reasons).toEqual(['limit']);
    expect(timed.nextState.releasedRungs).toEqual([]);

    const busy = engine.step({ ...started, studentActionCount: 40 }, help('stuck'), ctx());
    expect(busy.decision.reasons).toEqual(['limit']);
    expect(busy.nextState.currentRung).toBe('EXPLAIN');
    const silent = engine.step(
      { ...started, studentActionCount: 40 },
      { type: 'silence_timeout', kind: 'nudge' },
      ctx(),
    );
    expect(silent.decision.intent).toBe('offer_hint_or_think');
  });

  it('R12 rejects an action on a closed session', () => {
    const started = engine.start(ctx()).nextState;
    const ended = engine.step(started, { type: 'end', reason: 'student_exit' }, ctx()).nextState;
    expect(() => engine.step(ended, help('stuck'), ctx())).toThrow(TutorStateError);
  });

  it('R13 holds an unparseable check and advances on the first wrong check', () => {
    const started = engine.start(ctx()).nextState;
    const garbage = engine.step(
      started,
      { type: 'submit_answer', target: 'original', answer: 'banana' },
      ctx({ check: check('unparseable') }),
    );
    expect(garbage.decision.intent).toBe('encourage_retry');
    expect(garbage.nextState.currentRung).toBe('EXPLAIN');
    expect(garbage.nextState.wrongChecksAtRung).toBe(0);
    const wrong = engine.step(
      started,
      { type: 'submit_answer', target: 'original', answer: '1' },
      ctx({ check: check('incorrect') }),
    );
    expect(wrong.nextState.currentRung).toBe('TARGETED_QUESTION');
    expect(wrong.nextState.wrongChecksAtRung).toBe(0);
  });

  it('closes after a fix when the parallel item is missing or unverified', () => {
    const started = engine.start(ctx()).nextState;
    const missing = engine.step(
      started,
      { type: 'submit_answer', target: 'original', answer: '243' },
      ctx({
        content: buildFixtureContent(FIXTURE_ANSWER, { parallel: false }),
        check: check('correct'),
      }),
    );
    expect(missing.decision.intent).toBe('confirm_fixed');
    expect(missing.nextState.phase).toBe('CLOSED');
    expect(missing.decision.reasons.join(' ')).toContain('R5:recap_then_close');

    const unverified = engine.step(
      started,
      { type: 'submit_answer', target: 'original', answer: '243' },
      ctx({
        content: buildFixtureContent(FIXTURE_ANSWER, { parallel: 'unverified' }),
        check: check('correct'),
      }),
    );
    expect(unverified.nextState.phase).toBe('CLOSED');
    expect(unverified.decision.intent).toBe('confirm_fixed');
  });

  it('steps in under 5ms at the 95th percentile', () => {
    const started = engine.start(ctx()).nextState;
    const samples: number[] = [];
    let state: TutorSessionState = started;
    for (let i = 0; i < 1000; i += 1) {
      const began = performance.now();
      const result = engine.step(
        state,
        { type: 'silence_timeout', kind: 'nudge' },
        ctx({ nowMs: 1_000_000 + i }),
      );
      samples.push(performance.now() - began);
      state = result.nextState;
    }
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.ceil(0.95 * samples.length) - 1];
    expect(p95).toBeLessThan(5);
  });
});

function help(reason: 'stuck' | 'dont_know' | 'asked_answer'): TutorAction {
  return { type: 'request_help', reason };
}
