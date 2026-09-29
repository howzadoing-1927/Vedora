import { randomUUID } from 'crypto';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service';

export interface MemoryUser {
  id: string;
  role: string;
  tenantId: string | null;
  deletedAt?: Date | null;
}

export interface MemorySubmission {
  id: string;
  studentId: string;
  releasedToStudentAt: Date | null;
  gradingArtifacts: unknown;
  assignment: {
    classId: string;
    classRoom: { gradeLevel: string | null } | null;
    worksheetDraft: { metadata: unknown } | null;
  };
}

export interface MemoryGrade {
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
}

export interface MemorySession {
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
}

export interface MemoryTurn {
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
}

export interface MemoryAccess {
  id: string;
  scopeType: string;
  scopeId: string;
  channels: string[];
  enabled: boolean;
  policyVersion: string;
}

export interface TutorMemory {
  prisma: PrismaService;
  users: MemoryUser[];
  submissions: MemorySubmission[];
  grades: MemoryGrade[];
  enrollments: Array<{ classId: string; studentId: string; status: string }>;
  access: MemoryAccess[];
  sessions: MemorySession[];
  turns: MemoryTurn[];
}

export function createTutorMemory(): TutorMemory {
  const memory: TutorMemory = {
    prisma: null as unknown as PrismaService,
    users: [],
    submissions: [],
    grades: [],
    enrollments: [],
    access: [],
    sessions: [],
    turns: [],
  };

  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const snapshot = () =>
    structuredClone({
      sessions: memory.sessions,
      turns: memory.turns,
    });
  const restore = (snap: { sessions: MemorySession[]; turns: MemoryTurn[] }) => {
    memory.sessions.splice(0, memory.sessions.length, ...snap.sessions);
    memory.turns.splice(0, memory.turns.length, ...snap.turns);
  };

  // The transaction callback receives this same object, so the binding is circular.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api: any = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        memory.users.find((user) => user.id === where.id) ?? null,
    },
    tutorAccess: {
      findMany: async ({
        where,
      }: {
        where: { enabled?: boolean; OR?: Array<{ scopeType: string; scopeId: string }> };
      }) =>
        memory.access.filter((row) => {
          if (where.enabled != null && row.enabled !== where.enabled) return false;
          if (where.OR?.length) {
            return where.OR.some(
              (clause) => clause.scopeType === row.scopeType && clause.scopeId === row.scopeId,
            );
          }
          return true;
        }),
    },
    assignmentSubmission: {
      findFirst: async ({ where }: { where: { id: string; studentId: string } }) =>
        memory.submissions.find(
          (row) => row.id === where.id && row.studentId === where.studentId,
        ) ?? null,
    },
    classEnrollment: {
      findUnique: async ({
        where,
      }: {
        where: { classId_studentId: { classId: string; studentId: string } };
      }) =>
        memory.enrollments.find(
          (row) =>
            row.classId === where.classId_studentId.classId &&
            row.studentId === where.classId_studentId.studentId,
        ) ?? null,
    },
    assignmentQuestionGrade: {
      findFirst: async ({ where }: { where: { submissionId: string; questionNumber: string } }) =>
        memory.grades.find(
          (row) =>
            row.submissionId === where.submissionId && row.questionNumber === where.questionNumber,
        ) ?? null,
      findMany: async ({ where }: { where: { submissionId: string } }) =>
        memory.grades.filter((row) => row.submissionId === where.submissionId),
    },
    tutorSession: {
      findFirst: async ({
        where,
        include,
      }: {
        where: {
          id?: string;
          studentId?: string;
          submissionId?: string;
          questionNumber?: string;
          status?: string;
        };
        include?: { turns?: { orderBy?: { seq: 'asc' | 'desc' } } };
      }) => {
        const row = memory.sessions.find((session) => {
          if (where.id && session.id !== where.id) return false;
          if (where.studentId && session.studentId !== where.studentId) return false;
          if (where.submissionId && session.submissionId !== where.submissionId) return false;
          if (where.questionNumber && session.questionNumber !== where.questionNumber) return false;
          if (where.status && session.status !== where.status) return false;
          return true;
        });
        if (!row) return null;
        if (!include?.turns) return row;
        const turns = memory.turns
          .filter((turn) => turn.sessionId === row.id)
          .sort((a, b) => a.seq - b.seq);
        return { ...row, turns };
      },
      findMany: async ({
        where,
      }: {
        where: { studentId: string; submissionId: string; questionNumber: string };
      }) =>
        memory.sessions
          .filter(
            (session) =>
              session.studentId === where.studentId &&
              session.submissionId === where.submissionId &&
              session.questionNumber === where.questionNumber,
          )
          .map((session) => ({ id: session.id })),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const status = (data.status as string | undefined) ?? 'ACTIVE';
        if (status === 'ACTIVE') {
          const clash = memory.sessions.find(
            (session) =>
              session.status === 'ACTIVE' &&
              session.studentId === data.studentId &&
              session.submissionId === data.submissionId &&
              session.questionNumber === data.questionNumber,
          );
          if (clash) {
            throw Object.assign(
              new Error('Unique constraint failed on TutorSession_one_active_idx'),
              { code: 'P2002', meta: { target: ['TutorSession_one_active_idx'] } },
            );
          }
        }
        const now = new Date();
        const row = {
          id: randomUUID(),
          promptVersion: null,
          model: null,
          experimentArm: null,
          studentSummary: null,
          endedAt: null,
          outcome: null,
          parallelCorrect: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as MemorySession;
        memory.sessions.push(row);
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; version: number; status?: string };
        data: Record<string, unknown>;
      }) => {
        const row = memory.sessions.find((session) => session.id === where.id);
        if (!row || row.version !== where.version) return { count: 0 };
        if (where.status && row.status !== where.status) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    tutorTurn: {
      findMany: async ({
        where,
        orderBy,
        take,
      }: {
        where: { sessionId: string };
        orderBy?: { seq: 'asc' | 'desc' };
        take?: number;
      }) => {
        const rows = memory.turns
          .filter((turn) => turn.sessionId === where.sessionId)
          .sort((a, b) => (orderBy?.seq === 'desc' ? b.seq - a.seq : a.seq - b.seq));
        return take ? rows.slice(0, take) : rows;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          rung: null,
          text: null,
          latex: null,
          action: null,
          decision: null,
          check: null,
          explanationLabel: null,
          asrConfidence: null,
          latencyMs: null,
          createdAt: new Date(),
          ...data,
        } as MemoryTurn;
        memory.turns.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = memory.turns.find((turn) => turn.id === where.id);
        if (!row) throw new Error('turn not found');
        Object.assign(row, data);
        return row;
      },
    },
    $transaction: async <T>(fn: (tx: typeof api) => Promise<T>): Promise<T> =>
      enqueue(async () => {
        const snap = snapshot();
        try {
          return await fn(api);
        } catch (error) {
          restore(snap);
          throw error;
        }
      }),
  };

  memory.prisma = api as unknown as PrismaService;
  return memory;
}

export function seedEligibleStudent(memory: TutorMemory) {
  memory.users.push({ id: 'student-1', role: 'STUDENT', tenantId: 'tenant-1' });
  memory.users.push({ id: 'teacher-1', role: 'TEACHER', tenantId: 'tenant-1' });
  memory.users.push({ id: 'student-2', role: 'STUDENT', tenantId: 'tenant-1' });
  memory.access.push({
    id: 'access-1',
    scopeType: 'STUDENT',
    scopeId: 'student-1',
    channels: ['text'],
    enabled: true,
    policyVersion: 'tutor-policy@1.0.0',
  });
  memory.enrollments.push({ classId: 'class-1', studentId: 'student-1', status: 'ACTIVE' });
  memory.submissions.push({
    id: 'sub-1',
    studentId: 'student-1',
    releasedToStudentAt: new Date('2026-09-01T00:00:00.000Z'),
    gradingArtifacts: { slices: { 'fixture-243': '80 x 3 = 240 then I added three' } },
    assignment: {
      classId: 'class-1',
      classRoom: { gradeLevel: 'CLASS_8' },
      worksheetDraft: { metadata: { paperLanguage: 'en' } },
    },
  });
  memory.grades.push(eligibleGrade('fixture-243'));
  return memory;
}

export function eligibleGrade(
  questionNumber: string,
  overrides: Partial<MemoryGrade> = {},
): MemoryGrade {
  return {
    id: `grade-${questionNumber}`,
    submissionId: 'sub-1',
    questionNumber,
    worksheetQuestionId: `wq-${questionNumber}`,
    prompt: 'Find 81 × 3.',
    maxMarks: 4,
    awardedMarks: 1,
    extractedAnswer: '240',
    studentWork: '80 x 3 = 240 then I added three',
    needsReview: false,
    confidence: 0.9,
    markingSchemaVersion: 'homework-evidence@2',
    marking: {
      stepResults: [
        {
          stepId: 's1',
          order: 1,
          criterion: 'Multiply',
          status: 'AWARDED',
          evidenceQuote: '80 x 3 = 240',
          reason: 'Partial product is right',
        },
        {
          stepId: 's2',
          order: 2,
          criterion: 'Add the ones',
          status: 'DEDUCTED',
          evidenceQuote: '80 x 3 = 240',
          reason: 'The extra three was left out',
        },
      ],
      conceptualWeaknesses: [],
      strengths: ['Showed working'],
      finalAnswerCorrect: false,
    },
    worksheetQuestion: {
      metadata: {},
      solution: {
        finalAnswer: '243',
        solution: 'Multiply 81 by 3.',
        steps: [{ id: 's1', text: 'Multiply 81 by 3.' }],
      },
    },
    ...overrides,
  };
}
