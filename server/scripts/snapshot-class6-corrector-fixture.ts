/**
 * Dump the Class 6 Corrector Test extract + this run's scores as golden fixtures.
 *
 *   npm run corrector:snapshot-class6
 *
 * Unset DATABASE_URL / KB_DATABASE_URL / DIRECT_URL in the shell so Prisma uses
 * server/.env (localhost:5435), not a leftover Azure URL.
 */

import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const CLASS_ID = 'corrector-test-class';
const EXPECTED_QUESTION_COUNT = 10;
const EXPECTED_TOTAL_MARKS = 17;
const EXPECTED_STUDENT_COUNT = 28;
const THRESHOLD = 1.5;

const REPO_ROOT = path.resolve(__dirname, '../..');
const FIXTURE_DIR = path.join(REPO_ROOT, 'services/corrector/eval/fixtures/class6_corrector_test');

const prisma = new PrismaClient();

function studentEmail(index: number) {
  return `student${String(index).padStart(2, '0')}.corrector@vedora.demo`;
}

function studentPdfName(index: number) {
  return `Student${index}_Corrector.pdf`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function stripBinaryish(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripBinaryish);
  const record = asRecord(value);
  if (!record) return value;
  const out: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(record)) {
    const lower = key.toLowerCase();
    if (lower.includes('base64') || lower.endsWith('url') || lower.endsWith('urls')) continue;
    out[key] = stripBinaryish(nested);
  }
  return out;
}

function questionTypeFromMetadata(metadata: unknown, kind: string): string | undefined {
  const record = asRecord(metadata);
  const fromMeta = record?.questionType;
  if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();
  return kind ? kind.toLowerCase() : undefined;
}

async function main() {
  const assignment = await prisma.classAssignment.findFirst({
    where: {
      classId: CLASS_ID,
      status: { in: ['PUBLISHED', 'CLOSED'] },
    },
    orderBy: { publishedAt: 'desc' },
    include: {
      worksheetDraft: {
        include: {
          questions: { orderBy: { position: 'asc' } },
        },
      },
      submissions: {
        include: {
          student: { select: { email: true } },
          questionGrades: { orderBy: { questionNumber: 'asc' } },
        },
      },
    },
  });

  if (!assignment) {
    throw new Error(`No published assignment in ${CLASS_ID}. Publish the Class 6 paper first.`);
  }

  const setup = asRecord(assignment.gradingSetup);
  if (!setup) {
    throw new Error(`Assignment ${assignment.id} has no gradingSetup.`);
  }

  const setupQuestions = Array.isArray(setup.questions) ? setup.questions : [];
  const setupMarks = Array.isArray(setup.marks) ? setup.marks : [];
  const worksheetQuestions = assignment.worksheetDraft?.questions ?? [];

  if (setupQuestions.length !== EXPECTED_QUESTION_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_QUESTION_COUNT} extracted questions, got ${setupQuestions.length}.`,
    );
  }

  const totalMarks = Number(assignment.totalMarks);
  if (totalMarks !== EXPECTED_TOTAL_MARKS) {
    throw new Error(`Expected totalMarks ${EXPECTED_TOTAL_MARKS}, got ${assignment.totalMarks}.`);
  }

  const marksSum = setupMarks.reduce((sum, row) => {
    const record = asRecord(row);
    return sum + (typeof record?.maxMarks === 'number' ? record.maxMarks : 0);
  }, 0);
  if (marksSum !== EXPECTED_TOTAL_MARKS) {
    throw new Error(`gradingSetup.marks sum is ${marksSum}, expected ${EXPECTED_TOTAL_MARKS}.`);
  }

  const questions = setupQuestions.map((raw, index) => {
    const row = asRecord(raw) ?? {};
    const worksheet = worksheetQuestions[index];
    const metadata = asRecord(worksheet?.metadata);
    const questionNumber =
      typeof row.questionNumber === 'string' && row.questionNumber.trim()
        ? row.questionNumber.trim()
        : String(index + 1);

    const merged: Record<string, unknown> = {
      questionNumber,
      questionLabel:
        typeof row.questionLabel === 'string' && row.questionLabel.trim()
          ? row.questionLabel.trim()
          : `Q${questionNumber}`,
      question: typeof row.question === 'string' ? row.question : (worksheet?.prompt ?? ''),
    };

    if (typeof row.passage === 'string' && row.passage.trim()) merged.passage = row.passage;
    if (typeof row.confidence === 'number') merged.confidence = row.confidence;
    if (row.hasInternalChoice === true) merged.hasInternalChoice = true;

    const orBranches = stripBinaryish(row.orBranches ?? metadata?.orBranches);
    if (Array.isArray(orBranches) && orBranches.length) merged.orBranches = orBranches;

    const options = stripBinaryish(worksheet?.options ?? metadata?.options);
    if (options != null) merged.options = options;

    const subQuestions = stripBinaryish(metadata?.subQuestions);
    if (Array.isArray(subQuestions) && subQuestions.length) merged.subQuestions = subQuestions;

    const questionType = questionTypeFromMetadata(metadata, worksheet?.kind ?? '');
    if (questionType) merged.questionType = questionType;

    return merged;
  });

  const extractedPaper = {
    meta: {
      title: assignment.title,
      classId: CLASS_ID,
      assignmentId: assignment.id,
      classLevel: typeof setup.classLevel === 'number' ? setup.classLevel : 6,
      subject: typeof setup.subject === 'string' ? setup.subject : 'math',
      questionCount: EXPECTED_QUESTION_COUNT,
      totalMarks: EXPECTED_TOTAL_MARKS,
      source: 'published gradingSetup + WorksheetQuestion (no PDF, no base64)',
    },
    questions,
    marks: setupMarks.map((row) => {
      const record = asRecord(row) ?? {};
      return {
        questionNumber: String(record.questionNumber ?? ''),
        maxMarks: Number(record.maxMarks),
      };
    }),
  };

  const completed = assignment.submissions.filter((row) => row.gradingStatus === 'COMPLETED');
  const incomplete = assignment.submissions.filter((row) => row.gradingStatus !== 'COMPLETED');
  if (incomplete.length) {
    const summary = incomplete
      .map((row) => `  ${row.student.email} ${row.gradingStatus}`)
      .join('\n');
    throw new Error(
      `Refusing to write expected-marks.json: ${incomplete.length} submission(s) are not COMPLETED.\n${summary}`,
    );
  }
  if (completed.length !== EXPECTED_STUDENT_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_STUDENT_COUNT} COMPLETED submissions, got ${completed.length}.`,
    );
  }

  const byEmail = new Map(completed.map((row) => [row.student.email, row]));
  const students = [];
  for (let index = 1; index <= EXPECTED_STUDENT_COUNT; index += 1) {
    const email = studentEmail(index);
    const submission = byEmail.get(email);
    if (!submission) {
      throw new Error(`Missing COMPLETED submission for ${email}`);
    }
    if (typeof submission.marksScored !== 'number') {
      throw new Error(`${email} has no marksScored`);
    }
    students.push({
      index,
      email,
      pdf: studentPdfName(index),
      marksScored: submission.marksScored,
      perQuestion: [...submission.questionGrades]
        .sort((a, b) => Number(a.questionNumber) - Number(b.questionNumber))
        .map((grade) => ({
          q: grade.questionNumber,
          awarded: grade.awardedMarks,
          max: grade.maxMarks,
        })),
    });
  }

  const expectedMarks = {
    threshold: THRESHOLD,
    maxMarks: EXPECTED_TOTAL_MARKS,
    assignmentId: assignment.id,
    title: assignment.title,
    students,
  };

  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const extractPath = path.join(FIXTURE_DIR, 'extracted-paper.json');
  const marksPath = path.join(FIXTURE_DIR, 'expected-marks.json');
  fs.writeFileSync(extractPath, `${JSON.stringify(extractedPaper, null, 2)}\n`);
  fs.writeFileSync(marksPath, `${JSON.stringify(expectedMarks, null, 2)}\n`);

  console.log(`[snapshot] assignment=${assignment.id} (${assignment.title})`);
  console.log(`[snapshot] wrote ${extractPath}`);
  console.log(`[snapshot] wrote ${marksPath}`);
  console.log(
    `[snapshot] ${EXPECTED_QUESTION_COUNT} questions, ${EXPECTED_TOTAL_MARKS} marks, ${EXPECTED_STUDENT_COUNT} students`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
