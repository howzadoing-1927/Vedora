import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  paperLanguageFromMetadata,
  parseQuestionSolution,
} from '../assignment-grading/grading-setup.mapper';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ExactAnswerChecker } from './answer-check/exact-answer-checker';
import { FixtureRungContentProvider } from './content/fixture-rung-content.provider';
import { buildDiagnosisPacket } from './diagnosis/diagnosis-packet.builder';
import { evaluateEligibility } from './diagnosis/eligibility';
import { sourceHashOf } from './diagnosis/source-hash';
import { TutorContentUnavailable, TutorStateError } from './tutor.errors';
import { TUTOR_POLICY_V1, ladderFor } from './policy/policy.v1';
import { labelStudentExplanation, TutorPolicyEngine } from './policy/tutor-policy.engine';
import { nextHelpIsAnswer, renderTutorResponse } from './render/text-renderer';
import { rewriteTextDemand } from './text-demand';
import { TutorAccessService, gradeLevelToNumber } from './tutor-access.service';
import { toPublicSession, toPublicTurns } from './tutor.public';
import type {
  CheckResult,
  DiagnosisPacketV0,
  EligibilityReason,
  InterventionDecision,
  PreparedRungContent,
  RungName,
  TutorAction,
  TutorPhase,
  TutorResponse,
  TutorSessionState,
} from './tutor.types';
import { RUNG_INDEX } from './tutor.types';

type SessionRow = {
  id: string;
  studentId: string;
  submissionId: string;
  questionNumber: string;
  worksheetQuestionId: string | null;
  classId: string;
  sourceGradeId: string;
  sourceHash: string;
  channel: string;
  language: string;
  status: string;
  outcome: string | null;
  maxRungReached: string | null;
  answerReleased: boolean;
  parallelCorrect: boolean | null;
  diagnosisVersion: string;
  diagnosis: unknown;
  content: unknown;
  contentSource: string;
  policyVersion: string;
  promptVersion: string | null;
  model: string | null;
  experimentArm: string | null;
  state: unknown;
  version: number;
  studentSummary: string | null;
  startedAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  turns?: TurnRow[];
};

type TurnRow = {
  id: string;
  sessionId: string;
  seq: number;
  speaker: string;
  kind: string;
  rung: string | null;
  text: string | null;
  latex: string | null;
  action: unknown;
  decision: unknown;
  check: unknown;
  explanationLabel: string | null;
  asrConfidence: number | null;
  latencyMs: number | null;
  policyVersion: string;
  createdAt: Date;
};

type SubmissionRow = {
  id: string;
  studentId: string;
  releasedToStudentAt: Date | null;
  gradingArtifacts: unknown;
  assignment: {
    classId: string;
    classRoom: { gradeLevel: string | null } | null;
    worksheetDraft: { metadata: unknown } | null;
  };
};

type GradeRow = {
  id: string;
  submissionId: string;
  questionNumber: string;
  worksheetQuestionId: string | null;
  prompt: string;
  maxMarks: number;
  awardedMarks: number | null;
  extractedAnswer: string | null;
  studentWork: string | null;
  needsReview: boolean;
  confidence: number | null;
  marking: unknown;
  markingSchemaVersion: string | null;
  worksheetQuestion?: { solution: unknown; metadata: unknown } | null;
};

@Injectable()
export class TutorService {
  private readonly logger = new Logger(TutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TutorAccessService,
    private readonly engine: TutorPolicyEngine,
    private readonly checker: ExactAnswerChecker,
    private readonly content: FixtureRungContentProvider,
  ) {}

  async listEligibility(userId: string, submissionId: string, style: 'en' | 'hinglish' = 'en') {
    const loaded = await this.loadOwnedSubmission(userId, submissionId);
    const grades = (await this.prisma.assignmentQuestionGrade.findMany({
      where: { submissionId },
      include: { worksheetQuestion: { select: { solution: true, metadata: true } } },
    })) as GradeRow[];
    grades.sort((a, b) =>
      a.questionNumber.localeCompare(b.questionNumber, undefined, { numeric: true }),
    );
    void style;
    return grades.map((grade) => {
      const result = this.eligibilityFor(loaded.submission, grade);
      this.logEligibility(submissionId, grade.questionNumber, result.eligible, result.reason);
      return {
        questionNumber: grade.questionNumber,
        eligible: result.eligible,
        reason: result.reason,
      };
    });
  }

  async createSession(
    userId: string,
    body: {
      submissionId: string;
      questionNumber: string;
      channel: 'text';
      style?: 'en' | 'hinglish';
    },
  ) {
    const nowMs = Date.now();
    const loaded = await this.loadOwnedSubmission(userId, body.submissionId);
    const grade = (await this.prisma.assignmentQuestionGrade.findFirst({
      where: { submissionId: body.submissionId, questionNumber: body.questionNumber },
      include: { worksheetQuestion: { select: { solution: true, metadata: true } } },
    })) as GradeRow | null;
    const result = this.eligibilityFor(loaded.submission, grade);
    this.logEligibility(body.submissionId, body.questionNumber, result.eligible, result.reason);
    if (!grade || !result.eligible) {
      throw new UnprocessableEntityException({ reason: result.reason ?? 'not_found' });
    }

    const existing = (await this.prisma.tutorSession.findFirst({
      where: {
        studentId: userId,
        submissionId: body.submissionId,
        questionNumber: body.questionNumber,
        status: 'ACTIVE',
      },
      include: { turns: { orderBy: { seq: 'asc' } } },
    })) as SessionRow | null;
    if (existing) return this.replay(existing);

    const prior = await this.prisma.tutorSession.findMany({
      where: {
        studentId: userId,
        submissionId: body.submissionId,
        questionNumber: body.questionNumber,
      },
      select: { id: true },
    });
    if (prior.length >= TUTOR_POLICY_V1.limits.maxSessionsPerQuestion) {
      throw new ConflictException({ reason: 'session_limit' });
    }

    const style = body.style === 'hinglish' ? 'hinglish' : 'en';
    const packet = this.diagnose(loaded.submission, grade, style);
    let prepared: PreparedRungContent;
    try {
      prepared = this.content.get({
        packet,
        finalAnswer: parseQuestionSolution(grade.worksheetQuestion?.solution)?.finalAnswer ?? null,
      });
    } catch (error) {
      if (error instanceof TutorContentUnavailable) {
        this.logger.warn(JSON.stringify({ event: 'tutor.error', code: 'content_unavailable' }));
        throw new ServiceUnavailableException({ reason: 'content_unavailable' });
      }
      throw error;
    }

    const started = this.engine.start({
      nowMs,
      packet,
      content: prepared,
      config: TUTOR_POLICY_V1,
    });
    const response = this.render(started.decision, started.nextState, packet, prepared);
    const session = await this.prisma.$transaction(async (tx) => {
      const created = (await tx.tutorSession.create({
        data: {
          studentId: userId,
          submissionId: body.submissionId,
          questionNumber: body.questionNumber,
          worksheetQuestionId: grade.worksheetQuestionId,
          classId: loaded.submission.assignment.classId,
          sourceGradeId: grade.id,
          sourceHash: packet.sourceHash,
          channel: 'text',
          language: style,
          status: 'ACTIVE',
          outcome: null,
          maxRungReached: maxRung(started.nextState),
          answerReleased: false,
          parallelCorrect: null,
          diagnosisVersion: packet.version,
          diagnosis: json(packet),
          content: json(prepared),
          contentSource: prepared.source,
          policyVersion: TUTOR_POLICY_V1.policyVersion,
          state: json(started.nextState),
          version: 0,
          startedAt: new Date(nowMs),
          createdAt: new Date(nowMs),
          updatedAt: new Date(nowMs),
        },
      })) as SessionRow;
      await tx.tutorTurn.create({
        data: {
          sessionId: created.id,
          seq: 1,
          speaker: 'SYSTEM',
          kind: 'start',
          rung: started.nextState.currentRung,
          policyVersion: TUTOR_POLICY_V1.policyVersion,
          createdAt: new Date(nowMs),
        },
      });
      await tx.tutorTurn.create({
        data: {
          sessionId: created.id,
          seq: 2,
          speaker: 'TUTOR',
          kind: 'response',
          rung: started.nextState.currentRung,
          text: response.text,
          latex: response.latex ?? null,
          decision: json(started.decision),
          policyVersion: started.decision.policyVersion,
          createdAt: new Date(nowMs),
        },
      });
      return created;
    });

    this.logger.log(
      JSON.stringify({
        event: 'tutor.session.start',
        sessionId: session.id,
        questionNumber: body.questionNumber,
        errorType: packet.errorType,
        confidence: packet.confidence,
        targetKind: packet.target.kind,
      }),
    );
    return {
      session: toPublicSession({ ...session, state: started.nextState, diagnosis: packet }),
      response,
    };
  }

  async applyAction(
    userId: string,
    sessionId: string,
    action: TutorAction,
    expectedVersion: number,
  ) {
    const nowMs = Date.now();
    const session = await this.requireSession(userId, sessionId);
    if (session.version !== expectedVersion)
      throw new ConflictException({ reason: 'version_conflict' });
    if (session.status === 'STALE' || session.outcome === 'superseded_by_regrade') {
      throw new ConflictException({ reason: 'regraded' });
    }
    const state = session.state as TutorSessionState;
    if (session.status !== 'ACTIVE' || state.phase === 'CLOSED') {
      throw new ConflictException({ reason: 'closed' });
    }
    await this.assertCurrentHash(session, nowMs);

    const packet = session.diagnosis as DiagnosisPacketV0;
    const prepared = session.content as PreparedRungContent;
    const engineAction = rewriteTextDemand(action);
    const check = this.checkAnswer(engineAction, prepared);
    const pureStarted = performance.now();
    let stepped;
    try {
      stepped = this.engine.step(state, engineAction, {
        nowMs,
        packet,
        content: prepared,
        config: TUTOR_POLICY_V1,
        check,
      });
    } catch (error) {
      if (error instanceof TutorStateError) {
        this.logger.warn(JSON.stringify({ event: 'tutor.error', sessionId, code: 'closed' }));
        throw new ConflictException({ reason: 'closed' });
      }
      throw error;
    }
    const response = this.render(stepped.decision, stepped.nextState, packet, prepared);
    const latencyMs = Math.max(0, Math.round(performance.now() - pureStarted));
    const explanationLabel =
      stepped.explanationLabel ??
      (action.type === 'student_message' ? labelStudentExplanation(action.text, packet) : null);

    const outcome = storedOutcome(session.outcome, stepped.decision);
    const status = statusFor(stepped.nextState.phase, outcome);
    const saved = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.tutorSession.updateMany({
        where: { id: session.id, version: expectedVersion },
        data: {
          state: json(stepped.nextState),
          version: expectedVersion + 1,
          status,
          outcome,
          maxRungReached: maxRung(stepped.nextState),
          answerReleased: stepped.nextState.releasedRungs.includes('ANSWER'),
          parallelCorrect: stepped.nextState.parallelCorrect,
          updatedAt: new Date(nowMs),
          ...(status !== 'ACTIVE' ? { endedAt: new Date(nowMs) } : {}),
        },
      });
      if (locked.count !== 1) throw new ConflictException({ reason: 'version_conflict' });
      const seq = await this.nextSeq(tx, session.id);
      await tx.tutorTurn.create({
        data: {
          sessionId: session.id,
          seq,
          speaker: 'STUDENT',
          kind: 'action',
          rung: state.currentRung,
          text: action.type === 'student_message' ? action.text : null,
          action: json(engineAction),
          check: check ? json(check) : undefined,
          explanationLabel,
          asrConfidence: action.type === 'student_message' ? (action.asrConfidence ?? null) : null,
          policyVersion: session.policyVersion,
          createdAt: new Date(nowMs),
        },
      });
      await tx.tutorTurn.create({
        data: {
          sessionId: session.id,
          seq: seq + 1,
          speaker: 'TUTOR',
          kind: 'response',
          rung: stepped.nextState.currentRung,
          text: response.text,
          latex: response.latex ?? null,
          decision: json(stepped.decision),
          latencyMs,
          policyVersion: stepped.decision.policyVersion,
          createdAt: new Date(nowMs),
        },
      });
      if (stepped.relabelPriorExplanation) {
        const turns = (await tx.tutorTurn.findMany({
          where: { sessionId: session.id },
          orderBy: { seq: 'asc' },
        })) as TurnRow[];
        const prior = [...turns].reverse().find((turn) => {
          if (turn.speaker !== 'STUDENT') return false;
          const stored = turn.action as { type?: string } | null;
          return stored?.type === 'student_message';
        });
        if (prior) {
          await tx.tutorTurn.update({
            where: { id: prior.id },
            data: { explanationLabel: stepped.relabelPriorExplanation },
          });
        }
      }
      return tx.tutorSession.findFirst({ where: { id: session.id } });
    });

    this.logger.log(
      JSON.stringify({
        event: 'tutor.action',
        sessionId,
        type: engineAction.type,
        fromRung: stepped.decision.fromRung,
        toRung: stepped.decision.toRung,
        intent: stepped.decision.intent,
        latencyMs,
      }),
    );
    if (status !== 'ACTIVE') {
      const durationSec = Math.round((nowMs - (session.startedAt?.getTime?.() ?? nowMs)) / 1000);
      this.logger.log(
        JSON.stringify({
          event: 'tutor.session.end',
          sessionId,
          outcome,
          maxRung: maxRung(stepped.nextState),
          durationSec,
        }),
      );
    }
    const fresh = (saved ?? session) as SessionRow;
    return {
      session: toPublicSession({
        ...fresh,
        status,
        outcome,
        version: expectedVersion + 1,
        state: stepped.nextState,
        diagnosis: packet,
      }),
      response,
    };
  }

  async getSession(userId: string, sessionId: string) {
    const session = await this.requireSession(userId, sessionId);
    const turns = (await this.prisma.tutorTurn.findMany({
      where: { sessionId },
      orderBy: { seq: 'asc' },
    })) as TurnRow[];
    return { session: toPublicSession(session), turns: toPublicTurns(turns) };
  }

  async endSession(
    userId: string,
    sessionId: string,
    reason: 'student_exit' | 'timeout' | 'error',
  ) {
    const session = await this.requireSession(userId, sessionId);
    return this.applyAction(userId, sessionId, { type: 'end', reason }, session.version);
  }

  private async requireSession(userId: string, sessionId: string): Promise<SessionRow> {
    const user = await this.access.loadStudent(userId);
    const session = (await this.prisma.tutorSession.findFirst({
      where: { id: sessionId },
    })) as SessionRow | null;
    if (!session || session.studentId !== userId) throw new NotFoundException();
    const submission = await this.loadSubmissionForSession(user, session);
    if (!submission) throw new NotFoundException();
    return session;
  }

  private async loadSubmissionForSession(
    user: { id: string; tenantId: string | null },
    session: SessionRow,
  ): Promise<SubmissionRow | null> {
    const submission = (await this.prisma.assignmentSubmission.findFirst({
      where: { id: session.submissionId, studentId: user.id },
      include: {
        assignment: {
          select: {
            classId: true,
            classRoom: { select: { gradeLevel: true } },
            worksheetDraft: { select: { metadata: true } },
          },
        },
      },
    })) as SubmissionRow | null;
    if (!submission || !submission.releasedToStudentAt) return null;
    if (submission.assignment.classId !== session.classId) return null;
    await this.assertEnrolled(user.id, session.classId);
    await this.access.assertEnabled(user, session.classId);
    return submission;
  }

  private async loadOwnedSubmission(userId: string, submissionId: string) {
    const user = await this.access.loadStudent(userId);
    const submission = (await this.prisma.assignmentSubmission.findFirst({
      where: { id: submissionId, studentId: userId },
      include: {
        assignment: {
          select: {
            classId: true,
            classRoom: { select: { gradeLevel: true } },
            worksheetDraft: { select: { metadata: true } },
          },
        },
      },
    })) as SubmissionRow | null;
    if (!submission || !submission.releasedToStudentAt) throw new NotFoundException();
    await this.assertEnrolled(userId, submission.assignment.classId);
    await this.access.assertEnabled(user, submission.assignment.classId);
    return { user, submission };
  }

  private async assertEnrolled(studentId: string, classId: string) {
    const enrollment = await this.prisma.classEnrollment.findUnique({
      where: { classId_studentId: { classId, studentId } },
      select: { status: true },
    });
    if (!enrollment || enrollment.status !== 'ACTIVE') throw new NotFoundException();
  }

  private eligibilityFor(submission: SubmissionRow, grade: GradeRow | null) {
    const hindi =
      paperLanguageFromMetadata(submission.assignment.worksheetDraft?.metadata) === 'hi' ||
      paperLanguageFromMetadata(grade?.worksheetQuestion?.metadata) === 'hi';
    return evaluateEligibility({
      released: submission.releasedToStudentAt != null,
      gradeFound: grade != null,
      awardedMarks: grade?.awardedMarks ?? null,
      maxMarks: grade?.maxMarks ?? 0,
      needsReview: grade?.needsReview === true,
      graderConfidence: grade?.confidence ?? null,
      hindiPaper: hindi,
      solution: grade?.worksheetQuestion?.solution,
      checker: this.checker,
    });
  }

  private diagnose(
    submission: SubmissionRow,
    grade: GradeRow,
    style: 'en' | 'hinglish',
  ): DiagnosisPacketV0 {
    return buildDiagnosisPacket({
      submissionId: grade.submissionId,
      questionNumber: grade.questionNumber,
      sourceGradeId: grade.id,
      worksheetQuestionId: grade.worksheetQuestionId,
      prompt: grade.prompt,
      maxMarks: grade.maxMarks,
      awardedMarks: grade.awardedMarks,
      studentWork: grade.studentWork,
      extractedAnswer: grade.extractedAnswer,
      needsReview: grade.needsReview,
      graderConfidence: grade.confidence,
      markingSchemaVersion: grade.markingSchemaVersion,
      marking: grade.marking,
      ocrText: ocrCorpus(grade.studentWork, submission.gradingArtifacts, grade.questionNumber),
      style,
      classLevel: gradeLevelToNumber(submission.assignment.classRoom?.gradeLevel ?? null),
    });
  }

  private async assertCurrentHash(session: SessionRow, nowMs: number) {
    const grade = (await this.prisma.assignmentQuestionGrade.findFirst({
      where: { submissionId: session.submissionId, questionNumber: session.questionNumber },
    })) as GradeRow | null;
    const hash = grade
      ? sourceHashOf({
          marking: grade.marking,
          awardedMarks: grade.awardedMarks,
          maxMarks: grade.maxMarks,
          markingSchemaVersion: grade.markingSchemaVersion,
        })
      : null;
    if (!grade || hash !== session.sourceHash) {
      await this.markStale(session, nowMs);
      throw new ConflictException({ reason: 'regraded' });
    }
  }

  private async markStale(session: SessionRow, nowMs: number) {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.tutorSession.updateMany({
        where: { id: session.id, version: session.version },
        data: {
          status: 'STALE',
          outcome: 'superseded_by_regrade',
          endedAt: new Date(nowMs),
          version: session.version + 1,
          updatedAt: new Date(nowMs),
        },
      });
      if (updated.count !== 1) throw new ConflictException({ reason: 'version_conflict' });
      const seq = await this.nextSeq(tx, session.id);
      await tx.tutorTurn.create({
        data: {
          sessionId: session.id,
          seq,
          speaker: 'SYSTEM',
          kind: 'end',
          policyVersion: session.policyVersion,
          createdAt: new Date(nowMs),
        },
      });
    });
    this.logger.log(
      JSON.stringify({
        event: 'tutor.session.end',
        sessionId: session.id,
        outcome: 'superseded_by_regrade',
        maxRung: session.maxRungReached,
        durationSec: Math.round((nowMs - session.startedAt.getTime()) / 1000),
      }),
    );
  }

  private async nextSeq(tx: Prisma.TransactionClient, sessionId: string): Promise<number> {
    const latest = (await tx.tutorTurn.findMany({
      where: { sessionId },
      orderBy: { seq: 'desc' },
      take: 1,
    })) as TurnRow[];
    return (latest[0]?.seq ?? 0) + 1;
  }

  private checkAnswer(action: TutorAction, content: PreparedRungContent): CheckResult | null {
    if (action.type !== 'submit_answer') return null;
    if (action.target === 'parallel') {
      if (!content.parallel) {
        return {
          target: 'parallel',
          verdict: 'unparseable',
          checker: this.checker.id,
          normalizedGiven: null,
        };
      }
      return this.checker.check(content.parallel.answer.value, action.answer, 'parallel');
    }
    return this.checker.check(content.answer.value, action.answer, 'original');
  }

  private render(
    decision: InterventionDecision,
    state: TutorSessionState,
    packet: DiagnosisPacketV0,
    content: PreparedRungContent,
  ): TutorResponse {
    const parallelQuestion =
      content.parallel && content.parallel.verified ? content.parallel.question.text : null;
    return renderTutorResponse({
      decision,
      language: packet.language,
      targetQuote: packet.quoteMatched ? packet.target.quote : null,
      state,
      packet,
      config: TUTOR_POLICY_V1,
      parallelQuestion,
    });
  }

  private replay(session: SessionRow) {
    const packet = session.diagnosis as DiagnosisPacketV0;
    const state = session.state as TutorSessionState;
    const turns = session.turns ?? [];
    const last = [...turns].reverse().find((turn) => turn.speaker === 'TUTOR');
    const response: TutorResponse = {
      text: last?.text ?? '',
      ...(last?.latex ? { latex: last.latex } : {}),
      targetQuote: packet.quoteMatched ? packet.target.quote : null,
      source: 'template',
      templateId: 'tutor-text@1/replay',
      allowAnswerButton: nextHelpIsAnswer(ladderFor(TUTOR_POLICY_V1, packet.errorType), state),
    };
    return { session: toPublicSession(session), response };
  }

  private logEligibility(
    submissionId: string,
    questionNumber: string,
    eligible: boolean,
    reason: EligibilityReason | null,
  ) {
    this.logger.log(
      JSON.stringify({
        event: 'tutor.eligibility',
        submissionId,
        questionNumber,
        eligible,
        reason,
      }),
    );
  }
}

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function maxRung(state: TutorSessionState): RungName {
  let best = state.currentRung;
  for (const rung of state.releasedRungs) {
    if (RUNG_INDEX[rung] > RUNG_INDEX[best]) best = rung;
  }
  return best;
}

function statusFor(phase: TutorPhase, outcome: string | null): string {
  if (phase !== 'CLOSED') return 'ACTIVE';
  if (outcome === 'exited' || outcome === 'disputed') return 'EXITED';
  return 'COMPLETED';
}

function storedOutcome(previous: string | null, decision: InterventionDecision): string | null {
  if (decision.outcome === 'disputed' || decision.outcome === 'superseded_by_regrade') {
    return decision.outcome;
  }
  return previous ?? decision.outcome ?? null;
}

function ocrCorpus(
  studentWork: string | null,
  artifacts: unknown,
  questionNumber: string,
): string | null {
  const parts: string[] = [];
  if (studentWork?.trim()) parts.push(studentWork);
  const slice = sliceFor(artifacts, questionNumber);
  if (slice) parts.push(slice);
  const joined = parts.join('\n').trim();
  return joined || null;
}

function sliceFor(artifacts: unknown, questionNumber: string): string | null {
  if (!artifacts || typeof artifacts !== 'object' || Array.isArray(artifacts)) return null;
  const slices = (artifacts as { slices?: unknown }).slices;
  if (!slices || typeof slices !== 'object' || Array.isArray(slices)) return null;
  const value = (slices as Record<string, unknown>)[questionNumber];
  return typeof value === 'string' && value.trim() ? value : null;
}
