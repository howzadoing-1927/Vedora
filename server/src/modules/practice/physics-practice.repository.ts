import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { KbDbProvider } from '../kb/kb-db.provider';
import type { PyqQuestionNode } from '../pyq/pyq.repository';
import {
  emptyPracticeCounts,
  isPracticeQuestionType,
  mathPracticeOntologyMatch,
  mathPracticeQuestionFilter,
  physicsPracticeOntologyMatch,
  physicsPracticeQuestionFilter,
  practiceQuestionIds,
  practiceSubjectFromCode,
  PracticeCountError,
  samplePracticeQuestions,
  worksheetRowToPracticeQuestion,
  type ClassNinePracticeSubject,
  type PracticeCounts,
  type WorksheetPracticeRow,
} from './physics-practice';

export type PracticeChapter = {
  chapterCode: string;
  chapterNumber: number;
  title: string;
  questionCount: number;
  counts: PracticeCounts;
};

export type PracticePaper = {
  chapterCode: string;
  title: string;
  questionIds: string[];
  questions: PyqQuestionNode[];
  subject: 'physics' | 'math';
};

type CountRow = {
  chapter_code: string;
  title_en: string;
  chapter_number: number | string | null;
  sort_order: number | string;
  question_type: string;
  n: number | string;
};

const QUESTION_COLUMNS = `
  q.id::text AS id,
  q.question_number,
  q.question_type,
  q.body,
  q.latex_body,
  q.options,
  q.correct_option,
  q.marks,
  q.case_passage,
  q.sub_questions,
  q.answer,
  q.solution_steps,
  q.image_url,
  q.image_required,
  q.diagram_description,
  q.diagrams,
  q.chapter_name,
  q.chapter_number,
  c.chapter_code,
  c.subject AS practice_subject
`;

@Injectable()
export class PhysicsPracticeRepository {
  constructor(private readonly kbDb: KbDbProvider) {}

  async listChapters(subject: ClassNinePracticeSubject = 'physics'): Promise<PracticeChapter[]> {
    this.assertEnabled();
    const rows = await this.kbDb.query<CountRow>(this.countSql(subject), []);
    return groupChapters(rows);
  }

  async chapterDetail(chapterCode: string): Promise<PracticeChapter> {
    this.assertEnabled();
    const subject = this.assertChapterCode(chapterCode);
    const rows = await this.kbDb.query<CountRow>(this.countSql(subject, true), [chapterCode]);
    const chapter = groupChapters(rows)[0];
    if (chapter) return chapter;
    const meta = await this.chapterMeta(chapterCode);
    if (!meta) throw new NotFoundException('Chapter not found');
    return { ...meta, questionCount: 0, counts: emptyPracticeCounts() };
  }

  async createPaper(chapterCode: string, counts: PracticeCounts): Promise<PracticePaper> {
    this.assertEnabled();
    const subject = practiceSubjectFromCode(chapterCode);
    const chapter = await this.chapterDetail(chapterCode);
    if (!chapter.questionCount) throw new NotFoundException('No practice questions in this chapter yet');
    const candidates = await this.kbDb.query<{ id: string; question_type: string }>(
      subject === 'math' ? this.mathCandidateSql() : this.physicsCandidateSql(),
      [chapterCode],
    );
    let picked: Array<{ id: string; questionType: string }>;
    try {
      picked = samplePracticeQuestions(
        candidates.map((row) => ({ id: row.id, questionType: row.question_type })),
        counts,
      );
    } catch (error) {
      if (error instanceof PracticeCountError) throw new BadRequestException(error.message);
      throw error;
    }
    return this.paperFromIds(picked.map((row) => row.id), chapterCode);
  }

  async questionsByIds(ids: string[]): Promise<PracticePaper> {
    this.assertEnabled();
    const questionIds = practiceQuestionIds(ids);
    if (!questionIds) throw new BadRequestException('Choose questions from one Class 9 chapter');
    return this.paperFromIds(questionIds);
  }

  async questionsForGrading(ids: string[]): Promise<{ title: string; questions: PyqQuestionNode[]; subject: 'physics' | 'math' } | null> {
    if (!ids.length) return null;
    const paper = await this.questionsByIds(ids);
    if (!paper.questions.length) return null;
    return { title: paper.title, questions: paper.questions, subject: paper.subject };
  }

  private async paperFromIds(ids: string[], expectedChapterCode?: string): Promise<PracticePaper> {
    const rows = await this.kbDb.query<WorksheetPracticeRow>(
      `
      SELECT DISTINCT ON (q.id) ${QUESTION_COLUMNS}
      FROM questions q
      JOIN ontology_chapters c
        ON c.status = 'active'
       AND c.grade = 9
       AND c.title_en = q.chapter_name
       AND (
         (
           c.subject = 'physics'
           AND NULLIF(substring(c.chapter_code from 'CH([0-9]+)'), '')::int = q.chapter_number
           AND ${physicsPracticeQuestionFilter('q')}
           AND ${physicsPracticeOntologyMatch('q')}
         )
         OR (
           c.subject = 'math'
           AND ${mathPracticeQuestionFilter('q')}
           AND ${mathPracticeOntologyMatch('q')}
         )
       )
      WHERE q.id = ANY($1::uuid[])
      ORDER BY q.id
      `,
      [ids],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    if (ids.some((id) => !byId.has(id))) {
      throw new BadRequestException('Those questions are not in Class 9 practice');
    }
    const ordered = ids.map((id) => byId.get(id)).filter((row): row is WorksheetPracticeRow => Boolean(row));
    const chapterCodes = new Set(ordered.map((row) => row.chapter_code).filter(Boolean));
    const subjects = new Set(ordered.map((row) => row.practice_subject).filter(Boolean));
    if (chapterCodes.size !== 1 || subjects.size !== 1) {
      throw new BadRequestException('Choose questions from one chapter');
    }
    const chapterCode = [...chapterCodes][0] ?? '';
    const subject = subjects.has('math') ? 'math' : 'physics';
    if (expectedChapterCode && chapterCode !== expectedChapterCode) {
      throw new BadRequestException('Choose questions from one chapter');
    }
    const children = subject === 'math' ? await this.childParts(ids) : new Map<string, WorksheetPracticeRow[]>();
    const questions = ordered.flatMap((row, index) => {
      const question = worksheetRowToPracticeQuestion(row, index, children.get(row.id));
      return question ? [question] : [];
    });
    if (questions.length !== ids.length) {
      throw new BadRequestException('Those questions are not in Class 9 practice');
    }
    return {
      chapterCode,
      title: ordered[0]?.chapter_name?.trim() || (subject === 'math' ? 'Maths practice' : 'Physics practice'),
      questionIds: questions.map((question) => question.id),
      questions,
      subject,
    };
  }

  private async childParts(parentIds: string[]): Promise<Map<string, WorksheetPracticeRow[]>> {
    const rows = await this.kbDb.query<WorksheetPracticeRow>(
      `
      SELECT
        id::text AS id,
        parent_question_id::text AS parent_question_id,
        question_number,
        question_type,
        body,
        latex_body,
        options,
        NULL::text AS correct_option,
        NULL::numeric AS marks,
        NULL::text AS case_passage,
        NULL::jsonb AS sub_questions,
        NULL::text AS answer,
        NULL::jsonb AS solution_steps,
        NULL::text AS image_url,
        NULL::boolean AS image_required,
        NULL::text AS diagram_description,
        NULL::jsonb AS diagrams,
        NULL::text AS chapter_name,
        NULL::int AS chapter_number
      FROM questions
      WHERE parent_question_id = ANY($1::uuid[])
      ORDER BY parent_question_id, question_number NULLS LAST, id
      `,
      [parentIds],
    );
    const byParent = new Map<string, WorksheetPracticeRow[]>();
    for (const row of rows) {
      const parentId = row.parent_question_id;
      if (!parentId) continue;
      const list = byParent.get(parentId) ?? [];
      list.push(row);
      byParent.set(parentId, list);
    }
    return byParent;
  }

  private physicsCandidateSql(): string {
    return `
      SELECT q.id::text AS id, q.question_type
      FROM questions q
      JOIN ontology_chapters c
        ON c.chapter_code = $1
       AND c.status = 'active'
       AND c.subject = 'physics'
       AND c.grade = 9
       AND c.title_en = q.chapter_name
       AND NULLIF(substring(c.chapter_code from 'CH([0-9]+)'), '')::int = q.chapter_number
      WHERE ${physicsPracticeQuestionFilter('q')}
    `;
  }

  private mathCandidateSql(): string {
    return `
      SELECT
        q.id::text AS id,
        CASE WHEN q.question_type = 'case_based' THEN 'case_study' ELSE q.question_type END AS question_type
      FROM questions q
      JOIN ontology_chapters c
        ON c.chapter_code = $1
       AND c.status = 'active'
       AND c.subject = 'math'
       AND c.grade = 9
       AND c.title_en = q.chapter_name
      WHERE ${mathPracticeQuestionFilter('q')}
    `;
  }

  private async chapterMeta(chapterCode: string): Promise<Pick<PracticeChapter, 'chapterCode' | 'chapterNumber' | 'title'> | null> {
    const subject = practiceSubjectFromCode(chapterCode);
    if (!subject) return null;
    const rows = await this.kbDb.query<{
      chapter_code: string;
      title_en: string;
      chapter_number: number | string | null;
    }>(
      `
      SELECT
        chapter_code,
        title_en,
        NULLIF(substring(chapter_code from 'CH([0-9]+)'), '')::int AS chapter_number
      FROM ontology_chapters
      WHERE chapter_code = $1
        AND status = 'active'
        AND subject = $2
        AND grade = 9
      `,
      [chapterCode, subject],
    );
    const row = rows[0];
    const chapterNumber = Number(row?.chapter_number);
    if (!row || !Number.isInteger(chapterNumber) || chapterNumber <= 0) return null;
    return { chapterCode: row.chapter_code, chapterNumber, title: row.title_en };
  }

  private countSql(subject: ClassNinePracticeSubject, oneChapter = false): string {
    const ontologySubject = subject === 'math' ? 'math' : 'physics';
    const questionMatch = subject === 'math'
      ? `q.chapter_name = c.title_en AND ${mathPracticeQuestionFilter('q')}`
      : `q.chapter_name = c.title_en AND q.chapter_number = c.chapter_number AND ${physicsPracticeQuestionFilter('q')}`;
    const questionType = subject === 'math'
      ? `CASE WHEN q.question_type = 'case_based' THEN 'case_study' ELSE q.question_type END`
      : 'q.question_type';
    return `
      WITH chapters AS (
        SELECT
          chapter_code,
          title_en,
          sort_order,
          NULLIF(substring(chapter_code from 'CH([0-9]+)'), '')::int AS chapter_number
        FROM ontology_chapters
        WHERE status = 'active'
          AND subject = '${ontologySubject}'
          AND grade = 9
          ${oneChapter ? 'AND chapter_code = $1' : ''}
      )
      SELECT
        c.chapter_code,
        c.title_en,
        c.sort_order,
        c.chapter_number,
        ${questionType} AS question_type,
        COUNT(*)::int AS n
      FROM chapters c
      JOIN questions q
        ON ${questionMatch}
      WHERE c.chapter_number IS NOT NULL
      GROUP BY c.chapter_code, c.title_en, c.sort_order, c.chapter_number, question_type
      ORDER BY c.sort_order, c.chapter_code, question_type
    `;
  }

  private assertChapterCode(chapterCode: string): ClassNinePracticeSubject {
    const subject = practiceSubjectFromCode(chapterCode);
    if (!subject) throw new BadRequestException('Choose a Class 9 chapter');
    return subject;
  }

  private assertEnabled() {
    if (!this.kbDb.isEnabled()) {
      throw new ServiceUnavailableException('KB database is not configured (KB_DATABASE_URL)');
    }
  }
}

function groupChapters(rows: CountRow[]): PracticeChapter[] {
  const chapters: PracticeChapter[] = [];
  const byCode = new Map<string, PracticeChapter>();
  for (const row of rows) {
    const type = isPracticeQuestionType(row.question_type) ? row.question_type : null;
    const chapterNumber = Number(row.chapter_number);
    if (!type || !Number.isInteger(chapterNumber) || chapterNumber <= 0) continue;
    const count = Number(row.n) || 0;
    let chapter = byCode.get(row.chapter_code);
    if (!chapter) {
      chapter = {
        chapterCode: row.chapter_code,
        chapterNumber,
        title: row.title_en,
        questionCount: 0,
        counts: emptyPracticeCounts(),
      };
      byCode.set(row.chapter_code, chapter);
      chapters.push(chapter);
    }
    chapter.counts[type] += count;
    chapter.questionCount += count;
  }
  return chapters.filter((chapter) => chapter.questionCount > 0);
}
