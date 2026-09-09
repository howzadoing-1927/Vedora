/**
 * Dump the Class 10 Corrector Test extract + golden full marks (80/80).
 * The AI score on this run (77) is stored as aiMarksScored only — expected is 80.
 *
 *   npm run corrector:snapshot-class10
 *
 * Unset DATABASE_URL / KB_DATABASE_URL / DIRECT_URL so Prisma uses localhost:5435.
 */

import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const CLASS_ID = 'corrector-test-class-10';
const STUDENT_EMAIL = 'student.class10.corrector@vedora.demo';
const PDF_NAME = 'Class10_Student_Answer.pdf';
const EXPECTED_QUESTION_COUNT = 38;
const EXPECTED_TOTAL_MARKS = 80;
const GOLDEN_MARKS_SCORED = 80;
const THRESHOLD = 1.5;

const REPO_ROOT = path.resolve(__dirname, '../..');
const FIXTURE_DIR = path.join(REPO_ROOT, 'services/corrector/eval/fixtures/class10_corrector_test');

const prisma = new PrismaClient();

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
    throw new Error(`No published assignment in ${CLASS_ID}. Upload and publish the Class 10 paper first.`);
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
      classLevel: typeof setup.classLevel === 'number' ? setup.classLevel : 10,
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

  const submission = completed.find((row) => row.student.email === STUDENT_EMAIL);
  if (!submission) {
    throw new Error(`Missing COMPLETED submission for ${STUDENT_EMAIL}`);
  }
  if (typeof submission.marksScored !== 'number') {
    throw new Error(`${STUDENT_EMAIL} has no marksScored`);
  }

  const expectedMarks = {
    threshold: THRESHOLD,
    maxMarks: EXPECTED_TOTAL_MARKS,
    assignmentId: assignment.id,
    title: assignment.title,
    note: `Golden total is full marks (${GOLDEN_MARKS_SCORED}/${EXPECTED_TOTAL_MARKS}). This run's AI score was ${submission.marksScored}.`,
    students: [
      {
        index: 1,
        email: STUDENT_EMAIL,
        pdf: PDF_NAME,
        marksScored: GOLDEN_MARKS_SCORED,
        aiMarksScored: submission.marksScored,
        perQuestion: [...submission.questionGrades]
          .sort((a, b) => Number(a.questionNumber) - Number(b.questionNumber))
          .map((grade) => ({
            q: grade.questionNumber,
            awarded: grade.awardedMarks,
            max: grade.maxMarks,
          })),
      },
    ],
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
    `[snapshot] ${EXPECTED_QUESTION_COUNT} questions, ${EXPECTED_TOTAL_MARKS} marks, golden ${GOLDEN_MARKS_SCORED}/${EXPECTED_TOTAL_MARKS} (AI scored ${submission.marksScored})`,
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
