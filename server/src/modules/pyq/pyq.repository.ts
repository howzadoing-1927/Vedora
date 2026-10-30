import { Injectable } from '@nestjs/common';
import { correctorSubjectFromPaper, type CorrectorSubject } from '../../common/subject';
import { PyqDbProvider } from './pyq-db.provider';
import { writePyqAnswerFile, type PyqAnswerLine } from './pyq-answer-file';
import { cbseUnitForChapter } from './cbse-unit-weightage';

export type PyqPaperRow = {
  id: string;
  examYear: number;
  examType: string;
  paperCode: string;
  setLabel: string | null;
  title: string;
};

export type PyqOption = { label: string; contentMd: string };

export type PyqAsset = {
  id: string;
  role: 'diagram' | 'option_image';
  optionLabel: string | null;
  url: string;
};

export type PyqQuestionNode = {
  id: string;
  questionKey: string;
  nodeKind: string;
  questionType: string;
  choiceMode: string;
  maxMarks: number | null;
  contentMd: string;
  options: PyqOption[];
  displayOrder: number;
  sourceLabel: string | null;
  solution: PyqStoredSolution | null;
  assets: PyqAsset[];
  children: PyqQuestionNode[];
};

export type PyqStoredConcept = { name: string; whyUsed: string };

export type PyqStoredSolution = {
  solution: string;
  finalAnswer: string | null;
  keyIdea: string | null;
  concepts?: PyqStoredConcept[];
  edited: boolean;
};

type QuestionRow = {
  id: string;
  question_key: string;
  node_kind: string;
  question_type: string;
  choice_mode: string;
  max_marks: string | null;
  content_md: string | null;
  options: unknown;
  parent_question_id: string | null;
  display_order: number;
  paper_id: string;
};

export type PyqStudySubject = 'maths' | 'physics' | 'chemistry' | 'biology' | 'science';
export type PyqBoard = 'CBSE' | 'ICSE';

export function pyqStudySubject(value?: string | null): PyqStudySubject | null {
  const raw = value?.trim().toLowerCase();
  if (raw === 'math' || raw === 'maths' || raw === 'mathematics') return 'maths';
  if (raw === 'physics') return 'physics';
  if (raw === 'chemistry' || raw === 'chem') return 'chemistry';
  if (raw === 'biology' || raw === 'bio') return 'biology';
  if (raw === 'science') return 'science';
  return null;
}

export function pyqBoard(value?: string | null): PyqBoard {
  return value === 'ICSE' ? 'ICSE' : 'CBSE';
}

function subjectMatch(subject: PyqStudySubject): string {
  if (subject === 'physics') {
    return "LOWER(btrim(p.subject_name)) = 'physics' OR LOWER(btrim(p.subject_code)) IN ('042', 'physics')";
  }
  if (subject === 'chemistry') {
    return "LOWER(btrim(p.subject_name)) IN ('chemistry', 'chem') OR LOWER(btrim(p.subject_code)) IN ('043', 'chemistry', 'chem')";
  }
  if (subject === 'biology') {
    return "LOWER(btrim(p.subject_name)) IN ('biology', 'bio') OR LOWER(btrim(p.subject_code)) IN ('044', 'biology', 'bio')";
  }
  if (subject === 'science') {
    return "LOWER(btrim(p.subject_name)) = 'science' OR LOWER(btrim(p.subject_code)) IN ('086', 'science')";
  }
  return "LOWER(p.subject_name) IN ('mathematics', 'maths', 'math') OR LOWER(p.subject_code) IN ('041', 'math', 'maths', 'mathematics')";
}

function paperScope(
  classPlaceholder: '$1' | '$2',
  subject: PyqStudySubject,
  board: PyqBoard = 'CBSE',
): string {
  return `
    p.ingestion_status = 'approved'
    AND p.class_level::text = ${classPlaceholder}
    AND UPPER(btrim(p.board)) = '${board}'
    AND (${subjectMatch(subject)})
  `;
}

/** Approved papers in the class, without a subject filter. Used when a paper id is already known. */
function approvedClassScope(classPlaceholder: '$1' | '$2', board: PyqBoard = 'CBSE'): string {
  return `
    p.ingestion_status = 'approved'
    AND p.class_level::text = ${classPlaceholder}
    AND UPPER(btrim(p.board)) = '${board}'
  `;
}

@Injectable()
export class PyqRepository {
  constructor(private readonly db: PyqDbProvider) {}

  async listPapers(classLevel: string, subject: PyqStudySubject = 'maths', board: PyqBoard = 'CBSE'): Promise<PyqPaperRow[]> {
    if (!classLevel || !this.db.isEnabled()) return [];
    const rows = await this.db.query<{
      id: string;
      exam_year: number;
      exam_type: string;
      paper_code: string;
      set_label: string | null;
    }>(
      `
      SELECT id, exam_year, exam_type, paper_code, set_label
      FROM pyq_papers p
      WHERE ${paperScope('$1', subject, board)}
        AND (
          $1 = '10'
          OR regexp_replace(p.paper_code, '.*/', '') = '1'
        )
      ORDER BY p.exam_year DESC, p.paper_code
      `,
      [classLevel],
    );
    return rows.map(toPaper);
  }

  async getPaper(classLevel: string, paperId: string, subject?: PyqStudySubject, board: PyqBoard = 'CBSE') {
    if (!classLevel || !this.db.isEnabled()) return null;
    const scope = subject ? paperScope('$1', subject, board) : approvedClassScope('$1', board);
    const papers = await this.db.query<{
      id: string;
      exam_year: number;
      exam_type: string;
      paper_code: string;
      set_label: string | null;
      subject_name: string | null;
      subject_code: string | null;
    }>(
      `
      SELECT id, exam_year, exam_type, paper_code, set_label, subject_name, subject_code
      FROM pyq_papers p
      WHERE p.id = $2 AND ${scope}
      `,
      [classLevel, paperId],
    );
    const paper = papers[0];
    if (!paper) return null;
    const rows = await this.questionRows(
      `q.paper_id = $1 AND q.review_status = 'approved'`,
      [paper.id],
    );
    const assets = await this.assetsFor(rows.map((row) => row.id));
    const questions = tree(rows, assets);
    await this.attachSolutions(questions);
    return {
      id: paper.id,
      title: paperTitle(paper),
      examYear: paper.exam_year,
      paperCode: paper.paper_code,
      subject: correctorSubjectFromPaper(paper.subject_name, paper.subject_code),
      questions,
    };
  }

  async listChapters(classLevel: string, subject: PyqStudySubject = 'maths', board: PyqBoard = 'CBSE') {
    if (!classLevel || !this.db.isEnabled()) return [];
    const rows = await this.db.query<{ id: string; chapterNumber: number | null; title: string }>(
      `
      SELECT c.id, c.chapter_number AS "chapterNumber", c.chapter_name AS title
      FROM pyq_chapters c
      WHERE c.class_level::text = $1
        AND UPPER(btrim(c.board)) = '${board}'
        AND EXISTS (
          SELECT 1
          FROM pyq_question_chapters qc
          JOIN pyq_questions q ON q.id = qc.question_id
          JOIN pyq_papers p ON p.id = q.paper_id
          WHERE qc.chapter_id = c.id
            AND q.review_status = 'approved'
            AND q.parent_question_id IS NULL
            AND ${paperScope('$1', subject, board)}
        )
      ORDER BY c.chapter_number NULLS LAST, c.chapter_name
      `,
      [classLevel],
    );
    return rows.map((row) => {
      const unit = cbseUnitForChapter(classLevel, row.chapterNumber, row.title);
      return unit ? { ...row, unit } : row;
    });
  }

  async questionsForChapter(classLevel: string, chapterId: string, subject: PyqStudySubject = 'maths', board: PyqBoard = 'CBSE'): Promise<PyqQuestionNode[]> {
    if (!classLevel || !this.db.isEnabled()) return [];
    const roots = await this.questionRows(
      `
      q.review_status = 'approved'
      AND q.parent_question_id IS NULL
      AND q.id IN (
        SELECT DISTINCT ON (COALESCE(root.duplicate_group_id, root.id)) root.id
        FROM pyq_questions node
        JOIN pyq_question_chapters qc ON qc.question_id = node.id
        JOIN pyq_questions root ON root.id = CASE
          WHEN node.parent_question_id IS NULL THEN node.id
          ELSE COALESCE(
            (SELECT parent.parent_question_id FROM pyq_questions parent WHERE parent.id = node.parent_question_id),
            node.parent_question_id
          )
        END
        WHERE qc.chapter_id = $1
          AND node.review_status = 'approved'
          AND root.review_status = 'approved'
          AND root.parent_question_id IS NULL
        ORDER BY COALESCE(root.duplicate_group_id, root.id), root.display_order
      )
      AND EXISTS (
        SELECT 1 FROM pyq_papers p
        WHERE p.id = q.paper_id AND ${paperScope('$2', subject, board)}
      )
      `,
      [chapterId, classLevel],
    );
    return this.withChildren(roots);
  }

  async questionsByIds(classLevel: string, ids: string[], subject?: PyqStudySubject, board: PyqBoard = 'CBSE'): Promise<PyqQuestionNode[]> {
    if (!classLevel || !ids.length || !this.db.isEnabled()) return [];
    const unique = [...new Set(ids)].filter((id) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
    );
    if (!unique.length) return [];
    const roots = await this.questionRows(
      `
      q.id = ANY($1::uuid[])
      AND q.review_status = 'approved'
      AND EXISTS (
        SELECT 1 FROM pyq_papers p
        WHERE p.id = q.paper_id AND ${subject ? paperScope('$2', subject, board) : approvedClassScope('$2', board)}
      )
      `,
      [unique, classLevel],
    );
    const nodes = await this.withChildren(roots);
    const byId = new Map(nodes.map((item) => [item.id, item]));
    return unique.map((id) => byId.get(id)).filter((item): item is PyqQuestionNode => Boolean(item));
  }

  /** Roots for one grading job, with the saved solution attached as the answer key. */
  async questionsForGrading(
    classLevel: string,
    source: 'paper' | 'custom',
    paperId: string | null,
    ids: string[],
    subject?: PyqStudySubject,
    board: PyqBoard = 'CBSE',
  ): Promise<{ title: string; questions: PyqQuestionNode[]; subject: CorrectorSubject } | null> {
    if (source === 'paper') {
      if (!paperId) return null;
      const paper = await this.getPaper(classLevel, paperId, subject, board);
      if (!paper?.questions.length) return null;
      return { title: paper.title, questions: paper.questions, subject: paper.subject };
    }
    const questions = await this.questionsByIds(classLevel, ids, subject, board);
    if (!questions.length) return null;
    await this.attachSolutions(questions);
    await this.fillAncestorSolutions(questions);
    return { title: 'Your question paper', questions, subject: await this.subjectForQuestionIds(ids) };
  }

  private async subjectForQuestionIds(ids: string[]): Promise<CorrectorSubject> {
    const unique = [...new Set(ids)].filter((id) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
    );
    if (!unique.length || !this.db.isEnabled()) return 'math';
    const rows = await this.db.query<{ subject_name: string | null; subject_code: string | null }>(
      `
      SELECT DISTINCT p.subject_name, p.subject_code
      FROM pyq_questions q
      JOIN pyq_papers p ON p.id = q.paper_id
      WHERE q.id = ANY($1::uuid[])
        AND p.ingestion_status = 'approved'
      `,
      [unique],
    );
    const packs = [...new Set(rows.map((row) => correctorSubjectFromPaper(row.subject_name, row.subject_code)))];
    return packs.length === 1 ? packs[0] : 'math';
  }

  private async questionRows(where: string, params: unknown[]): Promise<QuestionRow[]> {
    return this.db.query<QuestionRow>(
      `
      SELECT q.id, q.question_key, q.node_kind, q.question_type, q.choice_mode,
             q.max_marks, q.content_md, q.options, q.parent_question_id, q.display_order,
             q.paper_id
      FROM pyq_questions q
      WHERE ${where}
      ORDER BY q.display_order
      `,
      params,
    );
  }

  private async withChildren(roots: QuestionRow[]): Promise<PyqQuestionNode[]> {
    if (!roots.length) return [];
    const rootIds = roots.map((row) => row.id);
    const children = await this.questionRows(
      `q.parent_question_id = ANY($1::uuid[]) AND q.review_status = 'approved'`,
      [rootIds],
    );
    const childIds = children.map((row) => row.id);
    const grandchildren = childIds.length
      ? await this.questionRows(
          `q.parent_question_id = ANY($1::uuid[]) AND q.review_status = 'approved'`,
          [childIds],
        )
      : [];
    const assets = await this.assetsFor([
      ...rootIds,
      ...childIds,
      ...grandchildren.map((row) => row.id),
    ]);
    const grandchildNodes = grandchildren.map((row) => toNode(row, assets.get(row.id) ?? []));
    const childNodes = children.map((row) => {
      const node = toNode(row, assets.get(row.id) ?? []);
      node.children = grandchildNodes
        .filter((child) => grandchildren.find((source) => source.id === child.id)?.parent_question_id === row.id)
        .sort((a, b) => a.displayOrder - b.displayOrder);
      return node;
    });
    const nodes = roots.map((row) => {
      const node = toNode(row, assets.get(row.id) ?? []);
      node.children = childNodes
        .filter((child) => children.find((source) => source.id === child.id)?.parent_question_id === row.id)
        .sort((a, b) => a.displayOrder - b.displayOrder);
      return node;
    });
    await this.attachSourceLabels(nodes, [...roots, ...children, ...grandchildren]);
    return nodes;
  }

  private async attachSourceLabels(nodes: PyqQuestionNode[], rows: QuestionRow[]) {
    const paperIds = [...new Set(rows.map((row) => row.paper_id).filter(Boolean))];
    if (!paperIds.length) return;
    const papers = await this.db.query<{
      id: string;
      exam_year: number;
      exam_type: string;
      paper_code: string;
      set_label: string | null;
    }>(
      `
      SELECT id, exam_year, exam_type, paper_code, set_label
      FROM pyq_papers
      WHERE id = ANY($1::uuid[])
      `,
      [paperIds],
    );
    const labelByPaper = new Map(papers.map((paper) => [paper.id, paperTitle(paper)]));
    const labelByQuestion = new Map(rows.map((row) => [row.id, labelByPaper.get(row.paper_id) ?? null]));
    const apply = (node: PyqQuestionNode) => {
      node.sourceLabel = labelByQuestion.get(node.id) ?? null;
      node.children.forEach(apply);
    };
    nodes.forEach(apply);
  }

  async ensureSolutionTable() {
    if (!this.db.isEnabled()) return;
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS pyq_question_solutions (
        question_id uuid PRIMARY KEY REFERENCES pyq_questions(id) ON DELETE CASCADE,
        solution_md text NOT NULL DEFAULT '',
        final_answer text,
        key_idea text,
        edited boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.db.query(`
      ALTER TABLE pyq_question_solutions
      ADD COLUMN IF NOT EXISTS concepts jsonb
    `);
  }

  /** Roots that do not yet have a saved solution, with their part tree. */
  async unsolvedPaperQuestions(classLevel: string, paperId: string): Promise<PyqQuestionNode[]> {
    const paper = await this.getPaper(classLevel, paperId);
    if (!paper) return [];
    return paper.questions.filter((question) => !question.solution);
  }

  async saveGeneratedSolution(questionId: string, solution: PyqStoredSolution) {
    await this.ensureSolutionTable();
    await this.db.query(
      `
      INSERT INTO pyq_question_solutions (question_id, solution_md, final_answer, key_idea, concepts, edited)
      VALUES ($1, $2, $3, $4, $5::jsonb, false)
      ON CONFLICT (question_id) DO NOTHING
      `,
      [
        questionId,
        pgText(solution.solution),
        pgText(solution.finalAnswer),
        pgText(solution.keyIdea),
        JSON.stringify(storedConceptPayload(solution.concepts)),
      ],
    );
  }

  /** Overwrite an unedited generated solution, including concept tags. */
  async replaceGeneratedSolution(questionId: string, solution: PyqStoredSolution): Promise<boolean> {
    await this.ensureSolutionTable();
    const concepts = JSON.stringify(storedConceptPayload(solution.concepts));
    const updated = await this.db.query<{ question_id: string }>(
      `
      UPDATE pyq_question_solutions
      SET solution_md = $2,
          final_answer = $3,
          key_idea = $4,
          concepts = $5::jsonb,
          edited = false,
          updated_at = now()
      WHERE question_id = $1
        AND edited = false
      RETURNING question_id
      `,
      [
        questionId,
        pgText(solution.solution),
        pgText(solution.finalAnswer),
        pgText(solution.keyIdea),
        concepts,
      ],
    );
    if (updated.length) return true;
    await this.db.query(
      `
      INSERT INTO pyq_question_solutions (question_id, solution_md, final_answer, key_idea, concepts, edited)
      VALUES ($1, $2, $3, $4, $5::jsonb, false)
      ON CONFLICT (question_id) DO NOTHING
      `,
      [
        questionId,
        pgText(solution.solution),
        pgText(solution.finalAnswer),
        pgText(solution.keyIdea),
        concepts,
      ],
    );
    const inserted = await this.db.query<{ question_id: string }>(
      `
      SELECT question_id
      FROM pyq_question_solutions
      WHERE question_id = $1
        AND edited = false
      `,
      [questionId],
    );
    return inserted.length > 0;
  }

  async saveConceptTags(
    questionId: string,
    input: { solution: string; concepts: PyqStoredConcept[] },
  ): Promise<boolean> {
    await this.ensureSolutionTable();
    const concepts = storedConceptPayload(input.concepts);
    if (concepts.length < 2 || !input.solution.trim()) return false;
    const rows = await this.db.query<{ question_id: string }>(
      `
      UPDATE pyq_question_solutions
      SET solution_md = $2,
          concepts = $3::jsonb,
          updated_at = now()
      WHERE question_id = $1
        AND edited = false
        AND (concepts IS NULL OR concepts = '[]'::jsonb)
      RETURNING question_id
      `,
      [questionId, pgText(input.solution), JSON.stringify(concepts)],
    );
    return rows.length > 0;
  }

  async listUntaggedSolutions(classLevel: string): Promise<Array<{
    id: string;
    questionKey: string;
    contentMd: string;
    solution: string;
  }>> {
    await this.ensureSolutionTable();
    return this.db.query(
      `
      SELECT q.id, q.question_key AS "questionKey", COALESCE(q.content_md, '') AS "contentMd",
             s.solution_md AS solution
      FROM pyq_questions q
      JOIN pyq_question_solutions s ON s.question_id = q.id
      JOIN pyq_papers p ON p.id = q.paper_id
      WHERE p.class_level::text = $1
        AND p.ingestion_status = 'approved'
        AND q.parent_question_id IS NULL
        AND q.review_status = 'approved'
        AND s.edited = false
        AND (s.concepts IS NULL OR s.concepts = '[]'::jsonb)
        AND btrim(s.solution_md) <> ''
      ORDER BY p.exam_year, p.paper_code, q.display_order
      `,
      [classLevel],
    );
  }

  async saveEditedSolution(
    classLevel: string,
    questionId: string,
    input: { solution: string; finalAnswer: string; keyIdea?: string | null },
    subject: PyqStudySubject = 'maths',
    board: PyqBoard = 'CBSE',
  ): Promise<{ paperId: string; solution: PyqStoredSolution } | null> {
    await this.ensureSolutionTable();
    const rows = await this.db.query<{ paper_id: string }>(
      `
      SELECT q.paper_id
      FROM pyq_questions q
      JOIN pyq_papers p ON p.id = q.paper_id
      WHERE q.id = $1
        AND q.review_status = 'approved'
        AND q.parent_question_id IS NULL
        AND ${paperScope('$2', subject, board)}
      `,
      [questionId, classLevel],
    );
    const paperId = rows[0]?.paper_id;
    if (!paperId) return null;
    const solution: PyqStoredSolution = {
      solution: pgText(input.solution.trim()) ?? '',
      finalAnswer: pgText(input.finalAnswer.trim()) || null,
      keyIdea: pgText(input.keyIdea?.trim()) || null,
      edited: true,
    };
    await this.db.query(
      `
      INSERT INTO pyq_question_solutions (question_id, solution_md, final_answer, key_idea, edited, updated_at)
      VALUES ($1, $2, $3, $4, true, now())
      ON CONFLICT (question_id) DO UPDATE
        SET solution_md = EXCLUDED.solution_md,
            final_answer = EXCLUDED.final_answer,
            key_idea = EXCLUDED.key_idea,
            edited = true,
            updated_at = now()
      `,
      [questionId, solution.solution, solution.finalAnswer, solution.keyIdea],
    );
    await this.writePaperAnswerFile(classLevel, paperId);
    return { paperId, solution };
  }

  async writePaperAnswerFile(classLevel: string, paperId: string): Promise<string | null> {
    const paper = await this.getPaper(classLevel, paperId);
    if (!paper) return null;
    const lines: PyqAnswerLine[] = paper.questions.map((question) => ({
      questionKey: question.questionKey,
      finalAnswer: question.solution?.finalAnswer ?? null,
    }));
    return writePyqAnswerFile(paper.examYear, paper.paperCode, lines);
  }

  /** A selected OR branch keeps its own stem, and borrows the root solution when that is where it was saved. */
  private async fillAncestorSolutions(questions: PyqQuestionNode[]) {
    const missing = questions.filter((question) => !question.solution);
    if (!missing.length) return;
    const rows = await this.db.query<{ id: string; parent_question_id: string | null }>(
      `SELECT id, parent_question_id FROM pyq_questions WHERE id = ANY($1::uuid[])`,
      [missing.map((question) => question.id)],
    );
    const parentById = new Map(rows.map((row) => [row.id, row.parent_question_id]));
    const parentIds = [...new Set([...parentById.values()].filter((id): id is string => Boolean(id)))];
    if (!parentIds.length) return;
    const parents = await this.db.query<{ id: string; parent_question_id: string | null }>(
      `SELECT id, parent_question_id FROM pyq_questions WHERE id = ANY($1::uuid[])`,
      [parentIds],
    );
    const grandparentById = new Map(parents.map((row) => [row.id, row.parent_question_id]));
    const ancestorIds = [
      ...new Set(
        missing.flatMap((question) => {
          const parentId = parentById.get(question.id);
          const grandparentId = parentId ? grandparentById.get(parentId) : null;
          return [parentId, grandparentId].filter((id): id is string => Boolean(id));
        }),
      ),
    ];
    if (!ancestorIds.length) return;
    const solutions = await this.db.query<{
      question_id: string;
      solution_md: string;
      final_answer: string | null;
      key_idea: string | null;
      concepts: unknown;
      edited: boolean;
    }>(
      `
      SELECT question_id, solution_md, final_answer, key_idea, concepts, edited
      FROM pyq_question_solutions
      WHERE question_id = ANY($1::uuid[])
      `,
      [ancestorIds],
    );
    const byId = new Map(solutions.map((row) => [row.question_id, row]));
    for (const question of missing) {
      const parentId = parentById.get(question.id);
      const row = (parentId ? byId.get(parentId) : undefined)
        ?? (parentId ? byId.get(grandparentById.get(parentId) ?? '') : undefined);
      if (!row) continue;
      question.solution = storedSolution(row);
    }
  }

  private async attachSolutions(questions: PyqQuestionNode[]) {
    await this.ensureSolutionTable();
    const ids = questions.map((question) => question.id);
    if (!ids.length) return;
    const rows = await this.db.query<{
      question_id: string;
      solution_md: string;
      final_answer: string | null;
      key_idea: string | null;
      concepts: unknown;
      edited: boolean;
    }>(
      `
      SELECT question_id, solution_md, final_answer, key_idea, concepts, edited
      FROM pyq_question_solutions
      WHERE question_id = ANY($1::uuid[])
      `,
      [ids],
    );
    const byId = new Map(rows.map((row) => [row.question_id, row]));
    for (const question of questions) {
      const row = byId.get(question.id);
      question.solution = row ? storedSolution(row) : null;
    }
  }

  private async assetsFor(questionIds: string[]) {
    const map = new Map<string, PyqAsset[]>();
    if (!questionIds.length) return map;
    const rows = await this.db.query<{
      id: string;
      question_id: string;
      asset_role: string;
      option_label: string | null;
      storage_uri: string | null;
      display_order: number;
    }>(
      `
      SELECT id, question_id, asset_role, option_label, storage_uri, display_order
      FROM pyq_question_assets
      WHERE question_id = ANY($1::uuid[])
        AND asset_role IN ('diagram', 'option_image')
        AND storage_uri IS NOT NULL
      ORDER BY display_order
      `,
      [questionIds],
    );
    for (const row of rows) {
      if (!row.storage_uri) continue;
      const role = row.asset_role === 'option_image' ? 'option_image' : 'diagram';
      const asset: PyqAsset = {
        id: row.id,
        role,
        optionLabel: row.option_label,
        url: row.storage_uri,
      };
      const list = map.get(row.question_id) ?? [];
      list.push(asset);
      map.set(row.question_id, list);
    }
    return map;
  }
}

function tree(rows: QuestionRow[], assets: Map<string, PyqAsset[]>): PyqQuestionNode[] {
  const nodes = new Map(rows.map((row) => [row.id, toNode(row, assets.get(row.id) ?? [])]));
  const roots: PyqQuestionNode[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id);
    if (!node) continue;
    const parent = row.parent_question_id ? nodes.get(row.parent_question_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortNodes = (list: PyqQuestionNode[]) => {
    list.sort((a, b) => a.displayOrder - b.displayOrder);
    list.forEach((item) => sortNodes(item.children));
  };
  sortNodes(roots);
  return roots;
}

function storedConceptPayload(concepts?: PyqStoredConcept[]): PyqStoredConcept[] {
  return (concepts ?? [])
    .map((concept) => ({
      name: concept.name.trim().slice(0, 120),
      whyUsed: concept.whyUsed.trim().slice(0, 400),
    }))
    .filter((concept) => concept.name);
}

function storedConcepts(value: unknown): PyqStoredConcept[] {
  if (!Array.isArray(value)) return [];
  const concepts: PyqStoredConcept[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { name?: unknown; whyUsed?: unknown };
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    if (!name) continue;
    concepts.push({
      name,
      whyUsed: typeof record.whyUsed === 'string' ? record.whyUsed.trim() : '',
    });
  }
  return concepts;
}

function storedSolution(row: {
  solution_md: string;
  final_answer: string | null;
  key_idea: string | null;
  concepts: unknown;
  edited: boolean;
}): PyqStoredSolution {
  return {
    solution: row.solution_md,
    finalAnswer: row.final_answer,
    keyIdea: row.key_idea,
    concepts: storedConcepts(row.concepts),
    edited: row.edited,
  };
}

function pgText(value: string | null | undefined): string | null {
  if (value == null) return null;
  return value.replace(/\u0000/g, '');
}

function toPaper(row: {
  id: string;
  exam_year: number;
  exam_type: string;
  paper_code: string;
  set_label: string | null;
}): PyqPaperRow {
  return {
    id: row.id,
    examYear: row.exam_year,
    examType: row.exam_type,
    paperCode: row.paper_code.replace(/\/[^/]+$/, ''),
    setLabel: row.set_label,
    title: paperTitle(row),
  };
}

function paperTitle(row: {
  exam_year: number;
  exam_type: string;
  paper_code: string;
  set_label: string | null;
}) {
  if (/sample/i.test(row.exam_type)) return `${row.exam_year} sample paper`;
  // 30/6/2 is stored as 30/62: subject, then set and copy with no slash between them.
  const collapsed = row.paper_code.match(/^\d+\/(\d)(\d)$/);
  if (collapsed) return `${row.exam_year} Set ${Number(collapsed[1])}`;
  const family = row.paper_code.replace(/\/[^/]+$/, '');
  const setNumber = family.split('/')[1] ?? '';
  if (/^s$/i.test(setNumber)) return `${row.exam_year} Supplementary`;
  if (/^\d+$/.test(setNumber)) return `${row.exam_year} Set ${Number(setNumber)}`;
  return `${row.exam_year} ${family}`.trim();
}

function toNode(row: QuestionRow, assets: PyqAsset[] = []): PyqQuestionNode {
  return {
    id: row.id,
    questionKey: row.question_key,
    nodeKind: row.node_kind,
    questionType: row.question_type,
    choiceMode: row.choice_mode,
    maxMarks: row.max_marks == null ? null : Number(row.max_marks),
    contentMd: row.content_md ?? '',
    options: parseOptions(row.options),
    displayOrder: row.display_order,
    sourceLabel: null,
    solution: null,
    assets,
    children: [],
  };
}

function parseOptions(value: unknown): PyqOption[] {
  const raw = typeof value === 'string' ? safeJson(value) : value;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const option = (item ?? {}) as { label?: string; content_md?: string };
    const label = (option.label || '').trim();
    const contentMd = (option.content_md || '').trim();
    return label && contentMd ? [{ label, contentMd }] : [];
  });
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
