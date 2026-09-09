/**
 * Mark-only Class 6 corrector accuracy check (future use).
 *
 * Reuses extracted-paper.json — does not re-extract the question paper.
 * Submits the 28 local OS_CorrectorTest PDFs, waits for grading, then
 * highlights any student whose total differs from expected-marks.json by
 * more than 1.5.
 *
 *   npm run db:seed:corrector-test
 *   npm run corrector:eval-class6
 *
 * Do not run this as part of adding the fixture. It re-grades all 28 sheets.
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  AssignmentKind,
  AssignmentStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';

const CLASS_ID = 'corrector-test-class';
const TEACHER_ID = 'corrector-test-teacher';
const TENANT_ID = 'corrector-test-tenant';
const API = process.env.E2E_API_BASE ?? 'http://127.0.0.1:4000/api/v1';
const REPO_ROOT = path.resolve(__dirname, '../..');
const FIXTURE_DIR = path.join(REPO_ROOT, 'services/corrector/eval/fixtures/class6_corrector_test');
const REPORT_DIR = path.join(REPO_ROOT, 'services/corrector/tmp_e2e/class6-eval');
const DEFAULT_PDF_DIR = path.join(REPO_ROOT, 'OS_CorrectorTest');

const prisma = new PrismaClient();

type ExtractedPaper = {
  meta: {
    title?: string;
    classLevel?: number;
    subject?: string;
    questionCount: number;
    totalMarks: number;
  };
  questions: Array<Record<string, unknown>>;
  marks: Array<{ questionNumber: string; maxMarks: number }>;
};

type ExpectedMarks = {
  threshold: number;
  maxMarks: number;
  students: Array<{
    index: number;
    email: string;
    pdf: string;
    marksScored: number;
  }>;
};

function parseArgs(argv: string[]) {
  let pdfDir = DEFAULT_PDF_DIR;
  let pollMs = 5000;
  let maxWaitMs = 3 * 60 * 60 * 1000;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--pdf-dir') pdfDir = argv[++i];
    else if (argv[i] === '--poll-ms') pollMs = Number(argv[++i]);
    else if (argv[i] === '--max-wait-ms') maxWaitMs = Number(argv[++i]);
  }
  return { pdfDir: path.resolve(pdfDir), pollMs, maxWaitMs };
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toGradingSetup(paper: ExtractedPaper): Prisma.InputJsonValue {
  return {
    questions: paper.questions.map((question) => ({
      questionNumber: String(question.questionNumber ?? ''),
      questionLabel: String(question.questionLabel ?? ''),
      question: String(question.question ?? ''),
      passage: typeof question.passage === 'string' ? question.passage : null,
      confidence: typeof question.confidence === 'number' ? question.confidence : 1,
      ...(question.hasInternalChoice === true ? { hasInternalChoice: true } : {}),
      ...(Array.isArray(question.orBranches) ? { orBranches: question.orBranches } : {}),
    })),
    marks: paper.marks,
    classLevel: paper.meta.classLevel ?? 6,
    subject: paper.meta.subject ?? 'math',
    solutionsStatus: 'pending',
  };
}

function runSubmit(assignmentId: string, pdfDir: string, count: number) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      'npm',
      [
        'exec',
        '--',
        'cross-env',
        'PRISMA_SKIP_ENGINE_CHECK=1',
        'ts-node',
        'scripts/submit-corrector-test-answers.ts',
        '--count',
        String(count),
        '--assignment-id',
        assignmentId,
        '--pdf-dir',
        pdfDir,
      ],
      {
        cwd: path.join(REPO_ROOT, 'server'),
        env: {
          ...process.env,
          E2E_API_BASE: API,
        },
        stdio: 'inherit',
      },
    );
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`submit-corrector-test-answers exited ${code}`));
    });
  });
}

async function main() {
  const { pdfDir, pollMs, maxWaitMs } = parseArgs(process.argv.slice(2));
  const paper = readJson<ExtractedPaper>(path.join(FIXTURE_DIR, 'extracted-paper.json'));
  const expected = readJson<ExpectedMarks>(path.join(FIXTURE_DIR, 'expected-marks.json'));

  if (paper.meta.questionCount !== 10 || paper.meta.totalMarks !== 17) {
    throw new Error('extracted-paper.json must be 10 questions / 17 marks');
  }
  if (!fs.existsSync(pdfDir) || !fs.statSync(pdfDir).isDirectory()) {
    throw new Error(
      `Answer PDF folder not found: ${pdfDir}\nPut Student1_Corrector.pdf … Student28_Corrector.pdf in OS_CorrectorTest/`,
    );
  }

  const classRoom = await prisma.teacherClass.findUnique({
    where: { id: CLASS_ID },
    select: { id: true, tenantId: true, teacherId: true },
  });
  if (!classRoom) {
    throw new Error('corrector-test-class is missing. Run npm run db:seed:corrector-test first.');
  }

  const assignment = await prisma.classAssignment.create({
    data: {
      tenantId: classRoom.tenantId ?? TENANT_ID,
      classId: CLASS_ID,
      createdById: classRoom.teacherId ?? TEACHER_ID,
      title: 'Class 6 corrector eval',
      instructions: 'Mark-only eval from extracted-paper.json. Do not re-extract.',
      kind: AssignmentKind.PDF,
      status: AssignmentStatus.PUBLISHED,
      totalMarks: paper.meta.totalMarks,
      publishedAt: new Date(),
      gradingEnabled: true,
      gradingSetup: toGradingSetup(paper),
    },
  });

  console.log(`[eval] API=${API}`);
  console.log(`[eval] assignment=${assignment.id}`);
  console.log(`[eval] pdfDir=${pdfDir}`);
  console.log(`[eval] submitting ${expected.students.length} sheets…`);

  await runSubmit(assignment.id, pdfDir, expected.students.length);

  const deadline = Date.now() + maxWaitMs;
  let pending = expected.students.length;
  while (Date.now() < deadline) {
    const rows = await prisma.assignmentSubmission.groupBy({
      by: ['gradingStatus'],
      where: { assignmentId: assignment.id },
      _count: true,
    });
    const counts = Object.fromEntries(rows.map((row) => [row.gradingStatus, row._count]));
    const completed = counts.COMPLETED ?? 0;
    const failed = counts.FAILED ?? 0;
    pending = expected.students.length - completed - failed;
    console.log(
      `[eval] grading COMPLETED=${completed} FAILED=${failed} pending=${pending}`,
    );
    if (completed + failed >= expected.students.length) break;
    await wait(pollMs);
  }

  const submissions = await prisma.assignmentSubmission.findMany({
    where: { assignmentId: assignment.id },
    include: { student: { select: { email: true } } },
  });
  const scored = new Map(
    submissions.map((row) => [row.student.email, row.marksScored]),
  );

  const results = expected.students.map((student) => {
    const actual = scored.get(student.email);
    const delta =
      typeof actual === 'number' ? Number((actual - student.marksScored).toFixed(3)) : null;
    const highlight = delta == null || Math.abs(delta) > expected.threshold;
    return {
      index: student.index,
      email: student.email,
      pdf: student.pdf,
      expected: student.marksScored,
      actual: actual ?? null,
      delta,
      highlight,
    };
  });

  const highlighted = results.filter((row) => row.highlight);
  const report = {
    generatedAt: new Date().toISOString(),
    assignmentId: assignment.id,
    threshold: expected.threshold,
    maxMarks: expected.maxMarks,
    highlightedCount: highlighted.length,
    students: results,
  };

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const reportPath = path.join(REPORT_DIR, 'report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log('');
  console.log('index  expected  actual  delta  email');
  for (const row of results) {
    const flag = row.highlight ? '  <<' : '';
    console.log(
      `${String(row.index).padStart(2)}    ${String(row.expected).padStart(6)}  ${String(row.actual ?? '—').padStart(6)}  ${String(row.delta ?? '—').padStart(5)}  ${row.email}${flag}`,
    );
  }
  console.log('');
  console.log(`[eval] wrote ${reportPath}`);

  if (highlighted.length) {
    throw new Error(
      `${highlighted.length} student(s) differ by more than ${expected.threshold}: ${highlighted.map((row) => row.email).join(', ')}`,
    );
  }
  console.log(`[eval] all ${results.length} totals within ${expected.threshold}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
