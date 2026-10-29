import { kbFiguresToWorksheetMeta } from '../kb/kb-figures';
import type { PyqQuestionNode, PyqStoredSolution } from '../pyq/pyq.repository';

export const PRACTICE_QUESTION_TYPES = ['mcq', 'short_answer', 'long_answer', 'case_study'] as const;

export type PracticeQuestionType = (typeof PRACTICE_QUESTION_TYPES)[number];

export type ClassNinePracticeSubject = 'physics' | 'math';

export type PracticeCounts = Record<PracticeQuestionType, number>;

const QUESTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PracticeCountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PracticeCountError';
  }
}

export type WorksheetPracticeRow = {
  id: string;
  question_number: string | null;
  question_type: string;
  body: string | null;
  latex_body: string | null;
  options: unknown;
  correct_option: string | null;
  marks: number | string | null;
  case_passage: string | null;
  sub_questions: unknown;
  answer: string | null;
  solution_steps: unknown;
  image_url: string | null;
  image_required: boolean | null;
  diagram_description: string | null;
  diagrams: unknown;
  chapter_name: string | null;
  chapter_number: number | string | null;
  chapter_code?: string | null;
  practice_subject?: string | null;
  parent_question_id?: string | null;
};

export function emptyPracticeCounts(): PracticeCounts {
  return { mcq: 0, short_answer: 0, long_answer: 0, case_study: 0 };
}

export function isPracticeQuestionType(value: string): value is PracticeQuestionType {
  return (PRACTICE_QUESTION_TYPES as readonly string[]).includes(value);
}

/** `P9-CH04-MOTION` → 4. `C9-CH02-LINEAR-POLYNOMIALS` → 2. The questions table has no chapter_code column. */
export function chapterNumberFromCode(chapterCode: string): number | null {
  const match = /^(?:P9|C9)-CH(\d+)-[A-Z0-9-]+$/.exec(chapterCode.trim());
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function classNinePracticeSubject(value?: string | null): ClassNinePracticeSubject {
  const raw = value?.trim().toLowerCase();
  if (raw === 'math' || raw === 'maths' || raw === 'mathematics') return 'math';
  return 'physics';
}

export function practiceSubjectFromCode(chapterCode: string): ClassNinePracticeSubject | null {
  const code = chapterCode.trim();
  if (/^P9-CH(\d+)-[A-Z0-9-]+$/.test(code)) return 'physics';
  if (/^C9-CH(\d+)-[A-Z0-9-]+$/.test(code)) return 'math';
  return null;
}

/** `case_based` CBQ rows count as a case study. */
export function practiceQuestionType(value: string | null | undefined): PracticeQuestionType | null {
  if (value === 'case_based') return 'case_study';
  return isPracticeQuestionType(value ?? '') ? value as PracticeQuestionType : null;
}

export function physicsPracticeQuestionFilter(alias = 'q'): string {
  return [
    `${alias}.subject = 'physics'`,
    `${alias}.class_level = 'class_09'`,
    `${alias}.status = 'verified'`,
    `${alias}.parent_question_id IS NULL`,
    `${alias}.extraction_strategy IN ('worksheet_simple', 'worksheet_simple_web')`,
    `${alias}.question_type IN ('mcq', 'short_answer', 'long_answer', 'case_study')`,
    practiceAnswerKey(alias),
  ].join('\n    AND ');
}

/** Class 9 Ganita Manjari rows, including the CBQ set stored as class `9`. */
export function mathPracticeQuestionFilter(alias = 'q'): string {
  return [
    `LOWER(btrim(${alias}.subject)) IN ('mathematics', 'math', 'maths')`,
    `${alias}.class_level IN ('class_09', '9')`,
    `${alias}.status = 'verified'`,
    `${alias}.parent_question_id IS NULL`,
    `${alias}.extraction_strategy IN ('worksheet_simple', 'worksheet_simple_web', 'gpt4o_vision', 'cbq_pipeline')`,
    `${alias}.question_type IN ('mcq', 'short_answer', 'long_answer', 'case_study', 'case_based')`,
    practiceAnswerKey(alias),
  ].join('\n    AND ');
}

/** Title match only. Several chapter PDFs were stored at chapter_number 1, and CBQ has no number. */
export function mathPracticeOntologyMatch(alias = 'q'): string {
  return `EXISTS (
      SELECT 1
      FROM ontology_chapters c
      WHERE c.status = 'active'
        AND c.subject = 'math'
        AND c.grade = 9
        AND c.title_en = ${alias}.chapter_name
    )`;
}

function practiceAnswerKey(alias: string): string {
  return `(
      NULLIF(btrim(COALESCE(${alias}.answer, '')), '') IS NOT NULL
      OR NULLIF(btrim(COALESCE(${alias}.correct_option, '')), '') IS NOT NULL
      OR (
        jsonb_typeof(COALESCE(${alias}.solution_steps, 'null'::jsonb)) = 'array'
        AND jsonb_array_length(COALESCE(${alias}.solution_steps, '[]'::jsonb)) > 0
      )
    )`;
}

/** Keep worksheet copies whose chapter index matches an active Class 9 physics ontology chapter. */
export function physicsPracticeOntologyMatch(alias = 'q'): string {
  return `EXISTS (
      SELECT 1
      FROM ontology_chapters c
      WHERE c.status = 'active'
        AND c.subject = 'physics'
        AND c.grade = 9
        AND c.title_en = ${alias}.chapter_name
        AND NULLIF(substring(c.chapter_code from 'CH([0-9]+)'), '')::int = ${alias}.chapter_number
    )`;
}

export function parsePracticeCounts(value: unknown): PracticeCounts | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const counts = emptyPracticeCounts();
  for (const type of PRACTICE_QUESTION_TYPES) {
    if (!(type in record) || record[type] == null) continue;
    const raw = record[type];
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) return null;
    counts[type] = raw;
  }
  return counts;
}

export function practiceQuestionIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids) || !ids.length) return null;
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || !QUESTION_ID.test(id)) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  return unique.length ? unique : null;
}

export function samplePracticeQuestions<T extends { id: string; questionType: string }>(
  rows: T[],
  counts: PracticeCounts,
  random: () => number = Math.random,
): T[] {
  const picked: T[] = [];
  for (const type of PRACTICE_QUESTION_TYPES) {
    const want = counts[type];
    if (!want) continue;
    const pool = rows.filter((row) => row.questionType === type);
    if (want > pool.length) {
      throw new PracticeCountError(`Only ${pool.length} ${practiceTypeLabel(type)} questions are available`);
    }
    picked.push(...shuffle(pool, random).slice(0, want));
  }
  if (!picked.length) throw new PracticeCountError('Choose at least one question');
  return picked;
}

export function practiceTypeLabel(type: PracticeQuestionType): string {
  if (type === 'mcq') return 'MCQ';
  if (type === 'short_answer') return 'short answer';
  if (type === 'long_answer') return 'long answer';
  return 'case study';
}

export function worksheetRowToPracticeQuestion(
  row: WorksheetPracticeRow,
  displayOrder = 0,
  childRows?: WorksheetPracticeRow[],
): PyqQuestionNode | null {
  const solution = practiceSolution(row);
  if (!solution) return null;
  const figures = kbFiguresToWorksheetMeta({
    imageUrl: row.image_url,
    imageRequired: row.image_required,
    diagramDescription: row.diagram_description,
    diagrams: row.diagrams,
  });
  const figureNote = row.image_required && !figures.diagramImageUrls.length && text(row.diagram_description)
    ? `Figure: ${text(row.diagram_description)}`
    : '';
  const contentMd = [text(row.case_passage), text(row.latex_body) || text(row.body), figureNote]
    .filter(Boolean)
    .join('\n\n');
  const options = mapOptions(row.options);
  const children = childRows?.length
    ? mapChildRows(childRows)
    : mapSubQuestions(row.sub_questions, row.id);
  const questionType = practiceQuestionType(row.question_type) ?? row.question_type;
  if (!contentMd && !options.length && !children.length) return null;
  return {
    id: row.id,
    questionKey: text(row.question_number) || row.id,
    nodeKind: 'question',
    questionType,
    choiceMode: 'all',
    maxMarks: practiceMarks(row.marks),
    contentMd,
    options,
    displayOrder,
    sourceLabel: null,
    solution,
    assets: figures.diagramImageUrls.map((url, index) => ({
      id: `${row.id}:diagram:${index}`,
      role: 'diagram' as const,
      optionLabel: null,
      url,
    })),
    children,
  };
}

/** The browser paper omits the answer key. Grading reloads it on the server. */
export function practiceQuestionForStudent(question: PyqQuestionNode): PyqQuestionNode {
  return {
    ...question,
    solution: null,
    children: question.children.map(practiceQuestionForStudent),
  };
}

function practiceSolution(row: WorksheetPracticeRow): PyqStoredSolution | null {
  const steps = stringArray(row.solution_steps);
  const answer = text(row.answer);
  const option = text(row.correct_option);
  const finalAnswer = answer || (option ? `Option ${option}` : '');
  const working = steps.join('\n\n');
  const solution = working || finalAnswer;
  if (!solution) return null;
  return {
    solution,
    finalAnswer: finalAnswer || null,
    keyIdea: null,
    edited: false,
  };
}

function practiceMarks(value: unknown): number {
  const marks = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(marks) && marks > 0 ? marks : 1;
}

function mapOptions(value: unknown): PyqQuestionNode['options'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    const label = text(item.key) || text(item.label);
    const contentMd = text(item.text) || text(item.contentMd) || text(item.content);
    if (!label || !contentMd) return [];
    return [{ label, contentMd }];
  });
}

function mapChildRows(rows: WorksheetPracticeRow[]): PyqQuestionNode[] {
  return rows.flatMap((child, index) => {
    const contentMd = text(child.latex_body) || text(child.body);
    const options = mapOptions(child.options);
    if (!contentMd && !options.length) return [];
    return [{
      id: child.id,
      questionKey: text(child.question_number) || String(index + 1),
      nodeKind: 'part' as const,
      questionType: practiceQuestionType(child.question_type) ?? 'short_answer',
      choiceMode: 'all' as const,
      maxMarks: null,
      contentMd,
      options,
      displayOrder: index,
      sourceLabel: null,
      solution: null,
      assets: [],
      children: [],
    }];
  });
}

function mapSubQuestions(value: unknown, parentId: string): PyqQuestionNode[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw, index) => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    const contentMd = text(item.body)
      || text(item.latex_body)
      || text(item.latexBody)
      || text(item.text)
      || text(item.contentMd)
      || text(item.content);
    const options = mapOptions(item.options);
    if (!contentMd && !options.length) return [];
    const markedPart = contentMd.match(/^\(([a-z0-9]+)\)/i)?.[1] ?? '';
    const questionKey = text(item.question_number) || text(item.questionNumber) || markedPart || String(index + 1);
    return [{
      id: `${parentId}:${questionKey}`,
      questionKey,
      nodeKind: 'part',
      questionType: text(item.question_type) || text(item.questionType) || 'short_answer',
      choiceMode: 'all',
      maxMarks: null,
      contentMd,
      options,
      displayOrder: index,
      sourceLabel: null,
      solution: null,
      assets: [],
      children: [],
    }];
  });
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const step = text(item);
    return step ? [step] : [];
  });
}

function text(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.toLowerCase() === 'null' ? '' : trimmed;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swap];
    copy[swap] = current;
  }
  return copy;
}
