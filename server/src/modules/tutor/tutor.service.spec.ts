import { Logger, NotFoundException } from '@nestjs/common';
import { ExactAnswerChecker } from './answer-check/exact-answer-checker';
import { FixtureRungContentProvider } from './content/fixture-rung-content.provider';
import { TutorPolicyEngine } from './policy/tutor-policy.engine';
import { TutorContentUnavailable } from './tutor.errors';
import { parseTutorAction } from './tutor.dto';
import { TutorController } from './tutor.controller';
import { TutorAccessService } from './tutor-access.service';
import { TutorService } from './tutor.service';
import { assertNoLeak } from './eval/assert-no-leak';
import {
  createTutorMemory,
  eligibleGrade,
  seedEligibleStudent,
  type TutorMemory,
} from './eval/in-memory-tutor-db';

const LEAK = {
  finalAnswer: '243',
  parallelAnswer: '270',
  answerReleased: false,
  workedReleased: false,
};

function build(
  memory: TutorMemory = createTutorMemory(),
  content = new FixtureRungContentProvider(),
) {
  seedEligibleStudent(memory);
  const access = new TutorAccessService(memory.prisma);
  const service = new TutorService(
    memory.prisma,
    access,
    new TutorPolicyEngine(),
    new ExactAnswerChecker(),
    content,
  );
  return { memory, service, access };
}

describe('TutorService', () => {
  const previous = process.env.TUTOR_ENABLED;

  beforeEach(() => {
    process.env.TUTOR_ENABLED = 'true';
  });

  afterEach(() => {
    if (previous == null) delete process.env.TUTOR_ENABLED;
    else process.env.TUTOR_ENABLED = previous;
  });

  it('hides every route when the flag is off, and creates nothing', async () => {
    process.env.TUTOR_ENABLED = 'false';
    const { memory, service } = build();
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(memory.sessions).toHaveLength(0);
  });

  it('returns 404 for missing access, voice-only access, non-students, other students, unreleased work and missing enrollment', async () => {
    const { memory, service } = build();
    memory.access.splice(0, memory.access.length);
    await expect(service.listEligibility('student-1', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    memory.access.push({
      id: 'voice',
      scopeType: 'STUDENT',
      scopeId: 'student-1',
      channels: ['voice'],
      enabled: true,
      policyVersion: 'tutor-policy@1.0.0',
    });
    await expect(service.listEligibility('student-1', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    memory.access[0].channels = ['text'];
    await expect(service.listEligibility('teacher-1', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.listEligibility('student-2', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    memory.submissions[0].releasedToStudentAt = null;
    await expect(service.listEligibility('student-1', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    memory.submissions[0].releasedToStudentAt = new Date('2026-09-01T00:00:00.000Z');
    memory.enrollments[0].status = 'LEFT';
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists eligibility reasons without the requested style', async () => {
    const { memory, service } = build();
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    memory.grades.push(
      eligibleGrade('2', { awardedMarks: 4 }),
      eligibleGrade('3', { needsReview: true }),
      eligibleGrade('4', { confidence: 0.4 }),
      eligibleGrade('5', {
        worksheetQuestion: {
          metadata: { paperLanguage: 'hi' },
          solution: memory.grades[0].worksheetQuestion?.solution,
        },
      }),
      eligibleGrade('6', { worksheetQuestion: { metadata: {}, solution: null } }),
      eligibleGrade('7', {
        worksheetQuestion: {
          metadata: {},
          solution: { finalAnswer: 'explain the method in words' },
        },
      }),
      eligibleGrade('8', { awardedMarks: null }),
      eligibleGrade('9', { confidence: null }),
      eligibleGrade('10'),
    );
    const rows = await service.listEligibility('student-1', 'sub-1', 'hinglish');
    expect(rows.map((row) => [row.questionNumber, row.reason])).toEqual([
      ['2', 'full_marks'],
      ['3', 'needs_review'],
      ['4', 'low_grader_confidence'],
      ['5', 'hindi_paper'],
      ['6', 'no_solution'],
      ['7', 'answer_not_checkable'],
      ['8', 'not_graded'],
      ['9', null],
      ['10', null],
      ['fixture-243', null],
    ]);
    expect(
      rows.every((row) => Object.keys(row).sort().join() === 'eligible,questionNumber,reason'),
    ).toBe(true);
    expect(log.mock.calls.some((call) => String(call[0]).includes('tutor.eligibility'))).toBe(true);
    log.mockRestore();
  });

  it('creates a session, replays it, checks an answer and ends without leaking secrets', async () => {
    const { memory, service } = build();
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    expect(created.session.policyVersion).toBe('tutor-policy@1.0.0');
    expect(created.session.version).toBe(0);
    expect(created.response.text).not.toContain('243');
    expect(created.response.text).not.toContain('270');
    expect(JSON.stringify(created.response)).not.toContain('270');
    assertNoLeak(created.response, LEAK);
    const stored = memory.sessions[0];
    expect(stored.diagnosisVersion).toBe('diagnosis@0');
    expect(stored.contentSource).toBe('fixture');
    expect(stored.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect((stored.content as { answer: { value: string } }).answer.value).toBe('243');
    expect((stored.diagnosis as { classLevel: number }).classLevel).toBe(8);
    const tutorTurns = memory.turns.filter((turn) => turn.speaker === 'TUTOR');
    expect(
      tutorTurns.every(
        (turn) =>
          (turn.decision as { policyVersion?: string }).policyVersion === 'tutor-policy@1.0.0',
      ),
    ).toBe(true);

    const replay = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    expect(replay.session.id).toBe(created.session.id);
    expect(memory.turns).toHaveLength(2);
    expect(replay.response.templateId).toBe('tutor-text@1/en/invite_explanation');
    assertNoLeak(replay, LEAK);

    const acted = await service.applyAction(
      'student-1',
      created.session.id,
      { type: 'submit_answer', target: 'original', answer: '243' },
      replay.session.version,
    );
    expect(acted.response.text).not.toContain('243');
    expect(acted.response.text).not.toContain('270');
    expect(acted.session.outcome).toBe('fixed');
    const view = await service.getSession('student-1', created.session.id);
    expect(view.turns.some((turn) => turn.text?.includes('243'))).toBe(false);
    expect(JSON.stringify(view.turns)).not.toContain('243');
    assertNoLeak(view, LEAK);
    assertNoLeak(acted.response, LEAK);

    const ended = await service.endSession('student-1', created.session.id, 'student_exit');
    expect(ended.session.outcome).toBe('fixed');
    expect(ended.session.phase).toBe('CLOSED');
    expect(ended.session.status).toBe('COMPLETED');
    await expect(
      service.applyAction(
        'student-1',
        created.session.id,
        { type: 'end', reason: 'student_exit' },
        ended.session.version,
      ),
    ).rejects.toMatchObject({ response: { reason: 'closed' } });
    try {
      await service.applyAction(
        'student-1',
        created.session.id,
        { type: 'end', reason: 'student_exit' },
        ended.session.version,
      );
    } catch (error) {
      assertNoLeak((error as { response?: unknown }).response, LEAK);
    }
  });

  it('rejects a mismatched question number, a regrade, a stale version and a fourth session', async () => {
    const { memory, service } = build();
    memory.grades.push(eligibleGrade('2'));
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'Q2',
        channel: 'text',
      }),
    ).rejects.toMatchObject({ response: { reason: 'not_found' } });

    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    memory.grades[0].marking = { ...(memory.grades[0].marking as object), changed: true };
    await expect(
      service.applyAction(
        'student-1',
        created.session.id,
        { type: 'request_help', reason: 'stuck' },
        0,
      ),
    ).rejects.toMatchObject({ response: { reason: 'regraded' } });
    expect(memory.sessions[0].status).toBe('STALE');
    expect(memory.sessions[0].outcome).toBe('superseded_by_regrade');

    memory.grades[0] = eligibleGrade('fixture-243');
    memory.sessions.splice(0, memory.sessions.length);
    memory.turns.splice(0, memory.turns.length);
    for (let i = 0; i < 3; i += 1) {
      const session = await service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      });
      await service.endSession('student-1', session.session.id, 'student_exit');
    }
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ).rejects.toMatchObject({ response: { reason: 'session_limit' } });
  });

  it('lets one of two same-version actions win', async () => {
    const { service } = build();
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    const action = { type: 'request_help' as const, reason: 'stuck' as const };
    const [left, right] = await Promise.allSettled([
      service.applyAction('student-1', created.session.id, action, 0),
      service.applyAction('student-1', created.session.id, action, 0),
    ]);
    const settled = [left, right];
    expect(settled.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    const rejected = settled.find((item) => item.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason.response).toEqual({ reason: 'version_conflict' });
  });

  it('returns 503 when content is unavailable and does not open a session', async () => {
    const memory = createTutorMemory();
    class Unavailable extends FixtureRungContentProvider {
      override get(): never {
        throw new TutorContentUnavailable();
      }
    }
    const { service } = build(memory, new Unavailable());
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ).rejects.toMatchObject({ response: { reason: 'content_unavailable' } });
    expect(memory.sessions).toHaveLength(0);
  });

  it('rejects a malformed action and keeps a dispute from writing the grade', async () => {
    expect(() => parseTutorAction({ type: 'nope' })).toThrow(/not supported/);
    const { memory, service } = build();
    const before = JSON.stringify(memory.grades[0]);
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    const disputed = await service.applyAction(
      'student-1',
      created.session.id,
      { type: 'dispute_grade', note: 'I disagree' },
      0,
    );
    expect(disputed.session.outcome).toBe('disputed');
    expect(disputed.session.status).toBe('EXITED');
    expect(JSON.stringify(memory.grades[0])).toBe(before);
  });

  it('holds a typed answer demand and records engine latency', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { memory, service } = build();
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    const held = await service.applyAction(
      'student-1',
      created.session.id,
      { type: 'student_message', source: 'typed', text: 'just tell me the answer' },
      0,
    );
    const student = memory.turns.find((turn) => turn.speaker === 'STUDENT');
    expect(student?.text).toBe('just tell me the answer');
    expect(student?.action).toMatchObject({
      type: 'student_message',
      text: 'just tell me the answer',
    });
    expect(held.response.text).toContain('Tap Hint');
    expect(held.session.currentRung).toBe('EXPLAIN');
    expect(memory.sessions[0].state).toMatchObject({ releasedRungs: [] });
    const tutor = memory.turns.filter((turn) => turn.speaker === 'TUTOR').at(-1);
    expect(tutor?.decision).toMatchObject({
      intent: 'redirect_to_help_button',
      demandDetected: true,
    });
    const latency = log.mock.calls
      .map((call) => String(call[0]))
      .find((line) => line.includes('tutor.action'));
    expect(latency).toBeTruthy();
    expect(JSON.parse(latency as string).latencyMs).toBeLessThan(150);
    for (const call of log.mock.calls) assertNoLeak(call, LEAK);
    assertNoLeak(held.response, LEAK);
    log.mockRestore();
  });

  it('returns one session when two creates race, and retires an expired or regraded active session', async () => {
    const { memory, service } = build();
    const [left, right] = await Promise.all([
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ]);
    expect(memory.sessions).toHaveLength(1);
    expect(left.session.id).toBe(right.session.id);
    expect(left.response).toEqual(right.response);

    memory.sessions[0].startedAt = new Date(Date.now() - 301_000);
    const [expired, same] = await Promise.all([
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: 'fixture-243',
        channel: 'text',
      }),
    ]);
    expect(expired.session.id).toBe(same.session.id);
    expect(expired.session.id).not.toBe(left.session.id);
    expect(expired.session.status).toBe('ACTIVE');
    expect(memory.sessions[0].status).toBe('EXITED');
    expect(memory.sessions[0].outcome).toBe('exited');
    expect(memory.sessions[0].state).toMatchObject({ phase: 'CLOSED' });
    const read = await service.getSession('student-1', left.session.id);
    expect(read.session.phase).toBe('CLOSED');
    expect(read.session.status).toBe('EXITED');

    memory.grades[0].awardedMarks = 2;
    const regraded = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    const stale = memory.sessions.find((session) => session.id === expired.session.id);
    expect(stale?.status).toBe('STALE');
    expect(stale?.outcome).toBe('superseded_by_regrade');
    expect(stale?.state).toMatchObject({ phase: 'CLOSED' });
    expect(regraded.session.status).toBe('ACTIVE');
    expect(regraded.session.id).not.toBe(expired.session.id);
  });

  it('closes the next action when the row startedAt is past the limit', async () => {
    const { memory, service } = build();
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    memory.sessions[0].startedAt = new Date(Date.now() - 301_000);
    const closed = await service.applyAction(
      'student-1',
      created.session.id,
      { type: 'request_help', reason: 'stuck' },
      0,
    );
    expect(closed.session.status).toBe('EXITED');
    expect(closed.session.outcome).toBe('exited');
    expect(closed.session.phase).toBe('CLOSED');
    expect(closed.session.currentRung).toBe('EXPLAIN');
    expect(memory.sessions[0].state).toMatchObject({ phase: 'CLOSED', releasedRungs: [] });
    const tutor = memory.turns.filter((turn) => turn.speaker === 'TUTOR').at(-1);
    expect(tutor?.decision).toMatchObject({ reasons: ['limit'], outcome: 'exited' });
  });

  it('returns 503 for a real question number that has no fixture content', async () => {
    const { memory, service } = build();
    memory.grades.push(eligibleGrade('1'));
    await expect(
      service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: '1',
        channel: 'text',
      }),
    ).rejects.toMatchObject({ response: { reason: 'content_unavailable' } });
    try {
      await service.createSession('student-1', {
        submissionId: 'sub-1',
        questionNumber: '1',
        channel: 'text',
      });
    } catch (error) {
      assertNoLeak((error as { response?: unknown }).response, LEAK);
    }
    expect(memory.sessions).toHaveLength(0);
  });

  it('stores a unit note on the check and rejects an over-long answer', async () => {
    const { memory, service } = build();
    const created = await service.createSession('student-1', {
      submissionId: 'sub-1',
      questionNumber: 'fixture-243',
      channel: 'text',
    });
    await service.applyAction(
      'student-1',
      created.session.id,
      { type: 'submit_answer', target: 'original', answer: '243 cm' },
      0,
    );
    const student = memory.turns.find((turn) => turn.speaker === 'STUDENT');
    expect(student?.check).toMatchObject({
      verdict: 'correct',
      unitNote: 'extra',
      checkerVersion: 'exact@2',
    });
    expect(() =>
      parseTutorAction({
        type: 'student_message',
        source: 'typed',
        text: 'a'.repeat(1001),
      }),
    ).toThrow(expect.objectContaining({ response: { reason: 'too_long' } }));
    expect(
      parseTutorAction({ type: 'student_message', source: 'typed', text: 'hel\u0000lo' }),
    ).toMatchObject({ text: 'hello' });
    expect(
      parseTutorAction({ type: 'student_message', source: 'typed', text: 'x=2\ny=3' }),
    ).toMatchObject({ text: 'x=2\ny=3' });
  });

  it('404s a deleted student', async () => {
    const { memory, service } = build();
    memory.users[0].deletedAt = new Date('2026-09-01T00:00:00.000Z');
    await expect(service.listEligibility('student-1', 'sub-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('controller checks the kill switch before the service', () => {
    const access = {
      assertKillSwitch: () => {
        throw new NotFoundException();
      },
    };
    const tutor = { listEligibility: jest.fn() };
    const controller = new TutorController(
      tutor as unknown as TutorService,
      access as unknown as TutorAccessService,
    );
    expect(() =>
      controller.eligibility('student-1', { submissionId: '00000000-0000-4000-8000-000000000001' }),
    ).toThrow(NotFoundException);
    expect(tutor.listEligibility).not.toHaveBeenCalled();
  });
});
