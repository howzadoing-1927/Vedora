/**
 * Solve approved CBSE maths papers with the homework solver.
 * Questions that already have a saved solution are skipped unless --replace.
 *
 *   npm -w server run pyq:solve
 *   npm -w server run pyq:solve -- --class 10
 *   npm -w server run pyq:solve -- --paper 65/1/1 --limit 2
 *   npm -w server run pyq:solve -- --class 10 --question <uuid> --replace
 */
import fs from 'fs';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CorrectorService } from '../src/modules/assignment-grading/corrector.service';
import { PyqRepository, type PyqQuestionNode } from '../src/modules/pyq/pyq.repository';
import { pyqAnswerFileName } from '../src/modules/pyq/pyq-answer-file';
import { buildPyqSolveItem, type PyqSolveNode } from '../src/modules/pyq/pyq-solve-stem';

const BATCH = 1;
const PARALLEL = 12;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name: string) {
  return process.argv.includes(name);
}

async function loadImages(urls: string[]) {
  const images: Array<{ mimeType: string; dataBase64: string }> = [];
  for (const url of urls.slice(0, 3)) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 4_000_000) continue;
      const mime = (response.headers.get('content-type') || 'image/png').split(';')[0].trim();
      images.push({ mimeType: mime || 'image/png', dataBase64: bytes.toString('base64') });
    } catch {
      continue;
    }
  }
  return images;
}

async function mapPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

function chunks<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

async function main() {
  const paperCode = arg('--paper');
  const questionId = arg('--question');
  const replace = hasFlag('--replace');
  const classLevel = arg('--class') === '10' ? '10' : questionId ? '10' : '12';
  const classNumber = Number(classLevel);
  const limit = Number(arg('--limit') || 0);
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const pyq = app.get(PyqRepository);
    const corrector = app.get(CorrectorService);
    await pyq.ensureSolutionTable();
    if (questionId) {
      const loaded = await pyq.questionsForGrading(classLevel, 'custom', null, [questionId]);
      const question = loaded?.questions[0];
      if (!question) throw new Error(`Question ${questionId} was not found for class ${classLevel}`);
      if (question.solution && !replace) {
        console.log(`${question.questionKey}: already has a solution (pass --replace to overwrite)`);
        return;
      }
      console.log(`${question.questionKey}: ${replace ? 'replacing' : 'solving'} 1 question`);
      await solveGroup(pyq, corrector, classNumber, [question], replace);
      return;
    }
    let papers = await pyq.listPapers(classLevel);
    if (paperCode) {
      papers = papers.filter(
        (paper) => paper.paperCode === paperCode || `${paper.paperCode}/1` === paperCode || paper.title.includes(paperCode),
      );
    }
    let remaining = limit > 0 ? limit : Number.POSITIVE_INFINITY;
    for (const paper of papers) {
      if (remaining <= 0) break;
      const pending = await pyq.unsolvedPaperQuestions(classLevel, paper.id);
      const batchSource = pending.slice(0, remaining);
      if (!batchSource.length) {
        await pyq.writePaperAnswerFile(classLevel, paper.id);
        await writeSolutionReview(pyq, classLevel, paper.id);
        console.log(`${paper.title}: nothing left to solve`);
        continue;
      }
      console.log(`${paper.title}: solving ${batchSource.length} (${PARALLEL} at a time)`);
      await mapPool(chunks(batchSource, BATCH).slice(0, remaining), PARALLEL, async (group) => {
        await solveGroup(pyq, corrector, classNumber, group, false);
      });
      remaining -= batchSource.length;
      const file = await pyq.writePaperAnswerFile(classLevel, paper.id);
      const review = await writeSolutionReview(pyq, classLevel, paper.id);
      console.log(`${paper.title}: ${file}`);
      if (review) console.log(`${paper.title} workings: ${review}`);
    }
  } finally {
    await app.close();
  }
}

async function solveGroup(
  pyq: PyqRepository,
  corrector: CorrectorService,
  classNumber: number,
  group: PyqQuestionNode[],
  replace: boolean,
) {
  const setupQuestions = await Promise.all(
    group.map(async (question) => {
      const item = buildPyqSolveItem(toSolveNode(question));
      const images = await loadImages(
        question.assets.filter((asset) => asset.role === 'diagram').map((asset) => asset.url),
      );
      return images.length ? { ...item, referenceImages: images } : item;
    }),
  );
  const solutions = await solveWithRetry(corrector, {
    classLevel: classNumber,
    subject: 'math',
    questions: setupQuestions,
    marks: group.map((question) => ({
      questionNumber: question.questionKey,
      maxMarks: question.maxMarks ?? 1,
    })),
  });
  const byNumber = new Map(solutions.map((item) => [item.questionNumber, item]));
  if (solutions.length !== group.length) {
    console.warn(
      `  solver returned ${solutions.length} item(s) for ${group.length} question(s): ${solutions.map((item) => item.questionNumber).join(', ') || '(none)'}`,
    );
  }
  for (const [index, question] of group.entries()) {
    const solved = byNumber.get(question.questionKey)
      || byNumber.get(`Q${question.questionKey}`)
      || (group.length === 1 && solutions.length === 1 ? solutions[0] : undefined)
      || (solutions.length === group.length ? solutions[index] : undefined);
    const text = solved?.solution?.trim() || solved?.steps?.map((step) => step.text).join('\n\n').trim();
    if (!text) {
      console.warn(`  missing solution for ${question.questionKey}`);
      continue;
    }
    const stem = buildPyqSolveItem(toSolveNode(question)).question.trim();
    let concepts = (solved?.concepts ?? [])
      .map((concept) => ({
        name: (concept.name ?? '').trim(),
        whyUsed: (concept.whyUsed ?? '').trim(),
      }))
      .filter((concept) => concept.name);
    let solutionText = text;
    if (concepts.length < 2) {
      try {
        const tagged = await corrector.tagSolutionConcepts({ question: stem, solution: text });
        solutionText = tagged.solution;
        concepts = tagged.concepts;
        console.log(`  tagged ${question.questionKey} (${concepts.length} concepts)`);
      } catch (error) {
        console.warn(`  concept tag failed for ${question.questionKey}: ${(error as Error).message}`);
      }
    }
    const payload = {
      solution: solutionText,
      finalAnswer: solved?.finalAnswer ?? null,
      keyIdea: solved?.keyIdea ?? null,
      concepts,
      edited: false,
    };
    if (replace) {
      const saved = await pyq.replaceGeneratedSolution(question.id, payload);
      if (!saved) {
        console.warn(`  skipped ${question.questionKey}: edited solution`);
        continue;
      }
      console.log(`  replaced ${question.questionKey} (${concepts.length} concepts)`);
      continue;
    }
    await pyq.saveGeneratedSolution(question.id, payload);
    console.log(`  saved ${question.questionKey} (${concepts.length} concepts)`);
  }
}

async function solveWithRetry(
  corrector: CorrectorService,
  setup: Parameters<CorrectorService['solveQuestions']>[0],
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await corrector.solveQuestions(setup);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`  solve attempt ${attempt} failed: ${message}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  throw lastError;
}

async function writeSolutionReview(pyq: PyqRepository, classLevel: string, paperId: string) {
  const paper = await pyq.getPaper(classLevel, paperId);
  if (!paper) return null;
  const lines = [`Solutions ${paper.examYear}/${paper.paperCode}`, ''];
  for (const question of paper.questions) {
    lines.push(
      `## ${question.questionKey}`,
      '',
      question.contentMd.trim() || '(no stem)',
      '',
      `Final answer: ${question.solution?.finalAnswer?.trim() || '(not solved yet)'}`,
      '',
      question.solution?.solution?.trim() || '(not solved yet)',
      '',
    );
  }
  const dir = path.resolve(__dirname, '../../pyq-answers');
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, pyqAnswerFileName(paper.examYear, paper.paperCode).replace(/^Answers /, 'Solutions '));
  fs.writeFileSync(filePath, `${lines.join('\n').trim()}\n`);
  return filePath;
}

function toSolveNode(question: PyqQuestionNode): PyqSolveNode {
  return {
    questionKey: question.questionKey,
    contentMd: question.contentMd,
    choiceMode: question.choiceMode,
    nodeKind: question.nodeKind,
    options: question.options,
    children: question.children.map(toSolveNode),
  };
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
