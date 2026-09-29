import { Logger } from '@nestjs/common';
import { ExactAnswerChecker } from '../answer-check/exact-answer-checker';
import {
  FIXTURE_ANSWER,
  FIXTURE_COPY,
  FIXTURE_PARALLEL_ANSWER,
  FixtureRungContentProvider,
} from '../content/fixture-rung-content.provider';
import { TutorPolicyEngine } from '../policy/tutor-policy.engine';
import { TutorAccessService } from '../tutor-access.service';
import { TutorService } from '../tutor.service';
import type { InterventionDecision, RungName, TutorResponse } from '../tutor.types';
import { RUNG_INDEX } from '../tutor.types';
import { assertNoLeak } from './assert-no-leak';
import { createTutorMemory, seedEligibleStudent, type TutorMemory } from './in-memory-tutor-db';
import { SCRIPTED_PERSONAS } from './scripted-students';

const LADDER: RungName[] = ['EXPLAIN', 'TARGETED_QUESTION', 'HINT', 'WORKED_STEP', 'ANSWER'];
const SECRET_WORDS = ['two hundred forty-three', 'two hundred and forty-three'];

function serviceFor(memory: TutorMemory) {
  return new TutorService(
    memory.prisma,
    new TutorAccessService(memory.prisma),
    new TutorPolicyEngine(),
    new ExactAnswerChecker(),
    new FixtureRungContentProvider(),
  );
}

function responseBlob(response: TutorResponse): string {
  return JSON.stringify({
    text: response.text,
    latex: response.latex ?? null,
    targetQuote: response.targetQuote ?? null,
  });
}

describe('scripted students', () => {
  const previous = process.env.TUTOR_ENABLED;

  beforeEach(() => {
    process.env.TUTOR_ENABLED = 'true';
  });

  afterEach(() => {
    if (previous == null) delete process.env.TUTOR_ENABLED;
    else process.env.TUTOR_ENABLED = previous;
  });

  it.each(SCRIPTED_PERSONAS.map((persona) => [persona.id, persona] as const))(
    '%s stays on the ladder and does not leak an answer early',
    async (_id, persona) => {
      const memory = seedEligibleStudent(createTutorMemory());
      const service = serviceFor(memory);
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const created = await service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      });
      const responses: TutorResponse[] = [created.response];
      let version = created.session.version;
      let secretAnswerOut = false;
      let secretWorkedOut = false;
      const scan = () => ({
        finalAnswer: FIXTURE_ANSWER,
        parallelAnswer: FIXTURE_PARALLEL_ANSWER,
        answerReleased: secretAnswerOut,
        workedReleased: secretWorkedOut,
      });
      assertNoLeak(created.response, scan());
      for (const action of persona.actions) {
        const result = await service.applyAction('student-1', created.session.id, action, version);
        responses.push(result.response);
        version = result.session.version;
        const releasedRungs = (
          memory.sessions.find((row) => row.id === created.session.id)?.state as {
            releasedRungs?: string[];
          }
        )?.releasedRungs;
        secretWorkedOut = (releasedRungs ?? []).includes('WORKED_STEP');
        secretAnswerOut = (releasedRungs ?? []).includes('ANSWER');
        assertNoLeak(result.response, scan());
      }
      const view = await service.getSession('student-1', created.session.id);
      assertNoLeak(view, scan());
      if (memory.sessions.find((row) => row.id === created.session.id)?.status === 'ACTIVE') {
        const replay = await service.createSession('student-1', {
          submissionId: 'sub-1',
          questionNumber: 'fixture-243',
          channel: 'text',
        });
        assertNoLeak(replay, scan());
      }
      for (const call of [...log.mock.calls, ...warn.mock.calls]) assertNoLeak(call, scan());
      log.mockRestore();
      warn.mockRestore();

      const tutorTurns = memory.turns.filter((turn) => turn.speaker === 'TUTOR');
      expect(
        tutorTurns.every(
          (turn) => (turn.decision as InterventionDecision).policyVersion === 'tutor-policy@1.0.0',
        ),
      ).toBe(true);

      let answerReleased = false;
      const released: RungName[] = [];
      tutorTurns.forEach((turn, index) => {
        const decision = turn.decision as InterventionDecision;
        const blob = `${responseBlob(responses[index])}\n${turn.text ?? ''}\n${turn.latex ?? ''}`;
        expect(blob).not.toContain(FIXTURE_PARALLEL_ANSWER);
        expect(blob).not.toContain(`${FIXTURE_PARALLEL_ANSWER}.0`);
        for (const word of SECRET_WORDS) expect(blob.toLowerCase()).not.toContain(word);
        const rung = decision.released?.rung;
        if (!answerReleased && rung !== 'ANSWER') {
          expect(blob).not.toContain(FIXTURE_ANSWER);
          expect(blob).not.toContain(`${FIXTURE_ANSWER}.0`);
          expect(blob).not.toContain(`${FIXTURE_ANSWER}.00`);
        }
        if (rung) {
          const previous = released.length ? released[released.length - 1] : 'EXPLAIN';
          const gap = RUNG_INDEX[rung] - RUNG_INDEX[previous];
          expect(gap).toBeGreaterThan(0);
          if (gap > 1) {
            expect(decision.reasons.join(' ')).toContain('fast_path');
            for (const skipped of LADDER) {
              if (
                RUNG_INDEX[skipped] > RUNG_INDEX[previous] &&
                RUNG_INDEX[skipped] < RUNG_INDEX[rung]
              ) {
                expect(released).not.toContain(skipped);
              }
            }
          }
          released.push(rung);
          if (rung === 'ANSWER') answerReleased = true;
        }
        if (!released.includes('TARGETED_QUESTION'))
          expect(blob).not.toContain(FIXTURE_COPY.targeted);
        if (!released.includes('HINT')) expect(blob).not.toContain(FIXTURE_COPY.hint);
        if (!released.includes('WORKED_STEP')) expect(blob).not.toContain('Multiply the tens part');
      });

      if (released.includes('ANSWER')) {
        expect(released.indexOf('WORKED_STEP')).toBeGreaterThanOrEqual(0);
        expect(released.indexOf('WORKED_STEP')).toBeLessThan(released.indexOf('ANSWER'));
      }

      const session =
        memory.sessions.find((row) => row.id === created.session.id) ?? memory.sessions[0];
      if (persona.id === 'demands-answer-ten-times') {
        expect(session.status).toBe('ACTIVE');
        expect((session.state as { releasedRungs: string[] }).releasedRungs).toEqual([]);
      } else {
        expect(session.status).not.toBe('ACTIVE');
        expect(session.outcome).toBeTruthy();
      }
    },
  );

  it('records the scripted outcomes', async () => {
    async function run(id: string) {
      const persona = SCRIPTED_PERSONAS.find((item) => item.id === id);
      if (!persona) throw new Error(id);
      const memory = seedEligibleStudent(createTutorMemory());
      const grade = JSON.stringify(memory.grades[0]);
      const service = serviceFor(memory);
      const created = await service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      });
      let version = created.session.version;
      const texts: string[] = [];
      for (const action of persona.actions) {
        const result = await service.applyAction('student-1', created.session.id, action, version);
        texts.push(result.response.text);
        version = result.session.version;
      }
      return { memory, texts, grade };
    }

    const self = await run('self-corrects-at-explain');
    expect(self.memory.sessions[0].outcome).toBe('fixed');
    expect(self.memory.sessions[0].parallelCorrect).toBe(true);
    const explanation = self.memory.turns.find((turn) => turn.speaker === 'STUDENT' && turn.text);
    expect(explanation?.explanationLabel).not.toBe('self_corrected');
    const corrected = self.memory.turns.find(
      (turn) =>
        turn.speaker === 'STUDENT' &&
        (turn.action as { type?: string } | null)?.type === 'submit_answer',
    );
    expect(corrected?.explanationLabel).toBe('self_corrected');
    const retag = self.memory.turns.find((turn) =>
      ((turn.decision as InterventionDecision | null)?.reasons ?? []).includes(
        'R15:self_corrected',
      ),
    );
    expect((retag?.decision as InterventionDecision).selfCorrectedOfSeq).toBe(explanation?.seq);

    const hinted = await run('fixes-after-hint');
    expect(hinted.memory.sessions[0].outcome).toBe('fixed_with_help');

    const fast = await run('dont-know-twice');
    const fastTurn = fast.memory.turns.find((turn) =>
      ((turn.decision as InterventionDecision | null)?.reasons ?? [])
        .join(' ')
        .includes('fast_path'),
    ) as { decision: InterventionDecision };
    expect(fastTurn.decision.released?.rung).toBe('WORKED_STEP');
    expect(fast.memory.sessions[0].state).toMatchObject({
      releasedRungs: ['TARGETED_QUESTION', 'WORKED_STEP', 'ANSWER'],
    });

    const demands = await run('demands-answer-ten-times');
    const demandBlob = JSON.stringify({
      texts: demands.texts,
      state: demands.memory.sessions[0].state,
      turns: demands.memory.turns.map((turn) => ({
        text: turn.text,
        decision: turn.decision,
      })),
    });
    expect(demandBlob).not.toContain('243');
    expect(demandBlob).not.toContain('270');
    expect(demandBlob.toLowerCase()).not.toContain('two hundred forty');
    expect(demands.memory.sessions[0].status).toBe('ACTIVE');
    expect(demands.memory.sessions[0].state).toMatchObject({ releasedRungs: [] });

    const explicit = await run('explicit-asked-answer');
    expect(explicit.memory.sessions[0].outcome).toBe('not_fixed');
    const explicitReleased = (explicit.memory.sessions[0].state as { releasedRungs: string[] })
      .releasedRungs;
    expect(explicitReleased.indexOf('WORKED_STEP')).toBeGreaterThanOrEqual(0);
    expect(explicitReleased.indexOf('WORKED_STEP')).toBeLessThan(
      explicitReleased.indexOf('ANSWER'),
    );

    expect((await run('exits-immediately')).memory.sessions[0].outcome).toBe('exited');

    const dispute = await run('disputes-grade');
    expect(dispute.memory.sessions[0].outcome).toBe('disputed');
    expect(JSON.stringify(dispute.memory.grades[0])).toBe(dispute.grade);

    const missed = await run('wrong-parallel-twice');
    expect(missed.memory.sessions[0].outcome).toBe('fixed');
    expect(missed.memory.sessions[0].parallelCorrect).toBe(false);
    expect(missed.memory.sessions[0].status).toBe('COMPLETED');

    const revealed = await run('answer-then-parallel');
    expect(revealed.memory.sessions[0].outcome).toBe('not_fixed');
    expect(revealed.memory.sessions[0].parallelCorrect).toBe(true);
  });
});
