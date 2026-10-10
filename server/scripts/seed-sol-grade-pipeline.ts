/**
 * Local grading check: one teacher, two students, Differentiation + Class 10.
 *
 *   npm -w server exec -- ts-node scripts/seed-sol-grade-pipeline.ts
 *   npm -w server exec -- ts-node scripts/seed-sol-grade-pipeline.ts --publish
 */
import bcrypt from 'bcrypt';
import fs from 'fs';
import path from 'path';
import {
  ClassEnrollmentStatus,
  GradeLevel,
  Prisma,
  PrismaClient,
  UserRole,
  WorksheetDraftStatus,
  WorksheetQuestionKind,
  WorksheetSourceKind,
} from '@prisma/client';

const prisma = new PrismaClient();
const PASSWORD = 'password1234';
const API = process.env.E2E_API_BASE ?? 'http://127.0.0.1:4000/api/v1';
const ROOT = path.resolve(__dirname, '../..');
const UPLOAD_ROOT = path.join(__dirname, '../uploads/sol-pipe');

const TEACHER = {
  id: 'sol-pipe-teacher',
  email: 'teacher.solpipe@vedora.local',
  name: 'Sol Pipe Teacher',
};
const STUDENT_A = {
  id: 'sol-pipe-student-a',
  email: 'student.a.solpipe@vedora.local',
  name: 'Student A',
};
const STUDENT_B = {
  id: 'sol-pipe-student-b',
  email: 'student.b.solpipe@vedora.local',
  name: 'Student B',
};
const CLASS12 = { id: 'sol-pipe-class-12', join: 'SOL12P', name: 'Differentiation', grade: GradeLevel.CLASS_12 };
const CLASS10 = { id: 'sol-pipe-class-10', join: 'SOL10P', name: 'Class 10', grade: GradeLevel.CLASS_10 };
const WS_DIFF = 'sol-pipe-ws-diff';
const WS_CLASS10 = 'sol-pipe-ws-class10';

const SETUPS = {
  diff: path.join(ROOT, 'services/corrector/eval/ocr-gt/papers/amit-sir/setup.json'),
  class10: path.join(ROOT, 'services/corrector/eval/ocr-gt/papers/board-topper/setup.json'),
};
const PDFS = {
  better: '/Users/prakharagarwal/OCR-accuracy-check/1 Amit Sir Differentiation/DifferentialSolutionBetter/DifferentialSolutionBetter.pdf',
  worse: '/Users/prakharagarwal/OCR-accuracy-check/1 Amit Sir Differentiation/DifferentialSolutionWorse/DifferentialSolutionWorse.pdf',
  class10: '/Users/prakharagarwal/OCR-accuracy-check/2 Board Topper Class 10/Class 10 Student Answer/Class 10 Student Answer.pdf',
};

type SetupQuestion = {
  questionNumber?: string;
  originalQuestionNumber?: string;
  question?: string;
  passage?: string | null;
  questionType?: string;
  marks?: number | null;
  options?: Array<{ key?: string; text?: string }> | null;
  subQuestions?: unknown;
  orBranches?: unknown;
  referenceImages?: Array<{ mimeType?: string; dataBase64?: string; label?: string | null }>;
};

function kindFor(questionType: string | undefined): WorksheetQuestionKind {
  if (questionType === 'mcq' || questionType === 'assertion_reason') return WorksheetQuestionKind.MCQ;
  return WorksheetQuestionKind.FREE_RESPONSE;
}

function saveDiagrams(sheet: string, index: number, question: SetupQuestion): string[] {
  const urls: string[] = [];
  for (const [part, image] of (question.referenceImages ?? []).entries()) {
    const raw = image.dataBase64?.trim();
    if (!raw) continue;
    const ext = (image.mimeType || '').includes('jpeg') ? 'jpg' : 'png';
    const name = `q${String(index + 1).padStart(2, '0')}-${part}.${ext}`;
    const dest = path.join(UPLOAD_ROOT, sheet, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(raw, 'base64'));
    urls.push(`/uploads/sol-pipe/${sheet}/${name}`);
  }
  return urls;
}

function questionRows(sheet: string, questions: SetupQuestion[]) {
  return questions.map((question, index) => {
    const questionType = question.questionType ?? 'long_answer';
    const isCase = questionType === 'case_study' && Array.isArray(question.subQuestions);
    const urls = saveDiagrams(sheet, index, question);
    let prompt = (question.question || '').trim() || `Question ${index + 1}`;
    if (!isCase && Array.isArray(question.subQuestions)) {
      const extra = question.subQuestions
        .map((part) => {
          const row = (part ?? {}) as { questionNumber?: string; body?: string };
          const body = (row.body || '').trim();
          if (!body || prompt.includes(body.slice(0, 40))) return '';
          const number = (row.questionNumber || '').trim();
          return `${number} ${body}`.trim();
        })
        .filter(Boolean);
      if (extra.length) prompt = `${prompt}\n\n${extra.join('\n\n')}`;
    }
    const choices = (question.options ?? [])
      .map((option, optionIndex) => ({
        key: (option.key || String.fromCharCode(65 + optionIndex)).toUpperCase(),
        text: (option.text || '').trim(),
      }))
      .filter((option) => option.text);
    const orBranches = Array.isArray(question.orBranches) && question.orBranches.length === 2
      ? question.orBranches
      : null;
    return {
      position: index,
      kind: kindFor(questionType),
      prompt,
      marks: typeof question.marks === 'number' ? question.marks : null,
      options: choices.length ? { choices } : Prisma.JsonNull,
      solution: Prisma.JsonNull,
      sourceLabel: sheet,
      metadata: {
        questionType,
        extracted: true,
        originalQuestionNumber: question.originalQuestionNumber ?? question.questionNumber ?? String(index + 1),
        passage: question.passage ?? null,
        subQuestions: isCase ? question.subQuestions : null,
        orBranches,
        diagramImageUrls: urls.length ? urls : null,
        diagrams: urls.map((url) => ({ diagramImageUrl: url, diagramText: '', diagramVerifyStatus: 'skipped' })),
      } as Prisma.InputJsonValue,
    };
  });
}

async function upsertUser(
  user: { id: string; email: string; name: string },
  role: UserRole,
  grade: GradeLevel | null,
  passwordHash: string,
) {
  const examDate = new Date(role === UserRole.TEACHER ? '2031-03-31' : '2027-05-10');
  await prisma.user.upsert({
    where: { email: user.email },
    update: {
      name: user.name,
      passwordHash,
      role,
      gradeLevel: grade,
      emailVerifiedAt: new Date(),
      deletedAt: null,
      examDate,
      targetGrade: grade === GradeLevel.CLASS_10 ? 10 : 12,
      country: 'IN',
    },
    create: {
      id: user.id,
      email: user.email,
      name: user.name,
      passwordHash,
      role,
      gradeLevel: grade,
      emailVerifiedAt: new Date(),
      examDate,
      targetGrade: grade === GradeLevel.CLASS_10 ? 10 : 12,
      country: 'IN',
    },
  });
}

async function upsertClass(
  spec: { id: string; join: string; name: string; grade: GradeLevel },
) {
  await prisma.teacherClass.upsert({
    where: { id: spec.id },
    update: {
      teacherId: TEACHER.id,
      name: spec.name,
      subject: 'math',
      gradeLevel: spec.grade,
      joinCode: spec.join,
      joinCodeEnabled: true,
      archivedAt: null,
    },
    create: {
      id: spec.id,
      teacherId: TEACHER.id,
      name: spec.name,
      subject: 'math',
      gradeLevel: spec.grade,
      joinCode: spec.join,
      joinCodeEnabled: true,
    },
  });
}

async function enroll(classId: string, studentId: string) {
  await prisma.classEnrollment.upsert({
    where: { classId_studentId: { classId, studentId } },
    update: { status: ClassEnrollmentStatus.ACTIVE, archivedAt: null },
    create: { classId, studentId, status: ClassEnrollmentStatus.ACTIVE },
  });
}

async function upsertWorksheet(id: string, classId: string, title: string, sheet: string, setupPath: string) {
  const questions = (JSON.parse(fs.readFileSync(setupPath, 'utf8')) as { questions: SetupQuestion[] }).questions;
  await prisma.worksheetQuestion.deleteMany({ where: { worksheetDraftId: id } });
  await prisma.worksheetDraft.upsert({
    where: { id },
    update: {
      classId,
      teacherId: TEACHER.id,
      title,
      sourceKind: WorksheetSourceKind.TEACHER_FREEFORM,
      subject: 'math',
      status: WorksheetDraftStatus.DRAFT,
    },
    create: {
      id,
      classId,
      teacherId: TEACHER.id,
      title,
      sourceKind: WorksheetSourceKind.TEACHER_FREEFORM,
      subject: 'math',
      status: WorksheetDraftStatus.DRAFT,
    },
  });
  for (const row of questionRows(sheet, questions)) {
    await prisma.worksheetQuestion.create({
      data: { ...row, worksheetDraftId: id },
    });
  }
  return questions.length;
}

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) return (body as { data: T }).data;
  return body as T;
}

async function login(email: string): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': 'sol-pipe' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`login ${email} ${res.status} ${JSON.stringify(body)}`);
  const token = unwrap<{ accessToken?: string }>(body).accessToken;
  if (!token) throw new Error(`no token for ${email}`);
  return token;
}

async function publish(token: string, classId: string, worksheetId: string) {
  const questions = await prisma.worksheetQuestion.findMany({
    where: { worksheetDraftId: worksheetId },
    orderBy: { position: 'asc' },
  });
  const res = await fetch(`${API}/teacher/classes/${classId}/worksheets/${worksheetId}/publish`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Device-Id': 'sol-pipe',
    },
    body: JSON.stringify({
      autoReleaseGrades: true,
      marks: questions.map((question) => ({
        worksheetQuestionId: question.id,
        maxMarks: question.marks ?? 5,
      })),
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`publish ${worksheetId} ${res.status} ${JSON.stringify(body).slice(0, 800)}`);
  const assignment = unwrap<{ id: string; title?: string }>(body);
  console.log(`published ${assignment.title ?? worksheetId} ${assignment.id}`);
  return assignment.id;
}

async function submit(email: string, classId: string, assignmentId: string, pdfPath: string) {
  const token = await login(email);
  const form = new FormData();
  const bytes = fs.readFileSync(pdfPath);
  form.append('files', new File([bytes], path.basename(pdfPath), { type: 'application/pdf' }));
  const res = await fetch(`${API}/student/classes/${classId}/assignments/${assignmentId}/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': 'sol-pipe' },
    body: form,
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`submit ${email} ${res.status} ${JSON.stringify(body).slice(0, 800)}`);
  console.log(`submitted ${path.basename(pdfPath)} as ${email}`);
}

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  await upsertUser(TEACHER, UserRole.TEACHER, null, passwordHash);
  await upsertUser(STUDENT_A, UserRole.STUDENT, GradeLevel.CLASS_12, passwordHash);
  await upsertUser(STUDENT_B, UserRole.STUDENT, GradeLevel.CLASS_12, passwordHash);
  await upsertClass(CLASS12);
  await upsertClass(CLASS10);
  await enroll(CLASS12.id, STUDENT_A.id);
  await enroll(CLASS12.id, STUDENT_B.id);
  await enroll(CLASS10.id, STUDENT_A.id);
  const diffCount = await upsertWorksheet(WS_DIFF, CLASS12.id, 'Differentiation Test', 'diff', SETUPS.diff);
  const class10Count = await upsertWorksheet(WS_CLASS10, CLASS10.id, 'Class 10 Board Paper', 'class10', SETUPS.class10);
  console.log(`seeded differentiation ${diffCount} questions, class 10 ${class10Count} questions`);
  console.log(`teacher ${TEACHER.email}`);
  console.log(`student A ${STUDENT_A.email} submits Better and Class 10`);
  console.log(`student B ${STUDENT_B.email} submits Worse`);
  console.log(`password ${PASSWORD}`);

  if (!process.argv.includes('--publish')) return;

  const token = await login(TEACHER.email);
  const diffAssignment = await publish(token, CLASS12.id, WS_DIFF);
  const class10Assignment = await publish(token, CLASS10.id, WS_CLASS10);
  await submit(STUDENT_A.email, CLASS12.id, diffAssignment, PDFS.better);
  await submit(STUDENT_B.email, CLASS12.id, diffAssignment, PDFS.worse);
  await submit(STUDENT_A.email, CLASS10.id, class10Assignment, PDFS.class10);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
