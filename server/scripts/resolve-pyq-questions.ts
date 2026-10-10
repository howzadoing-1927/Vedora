/**
 * Re-solve selected past-paper questions without saving.
 *   npm -w server run pyq:resolve -- --paper 30/62 --questions 23,35 --times 3
 */
import fs from 'fs';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CorrectorService } from '../src/modules/assignment-grading/corrector.service';
import { PyqRepository, type PyqQuestionNode } from '../src/modules/pyq/pyq.repository';
import { buildPyqSolveItem, type PyqSolveNode } from '../src/modules/pyq/pyq-solve-stem';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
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

function diagramUrls(node: PyqQuestionNode): string[] {
  const urls = node.assets.filter((asset) => asset.role === 'diagram').map((asset) => asset.url);
  for (const child of node.children) urls.push(...diagramUrls(child));
  return urls;
}

async function main() {
  const paperCode = arg('--paper') ?? '30/62';
  const keys = (arg('--questions') ?? '23,35').split(',').map((item) => item.trim()).filter(Boolean);
  const times = Number(arg('--times') || 3);
  const classLevel = arg('--class') === '12' ? '12' : '10';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const pyq = app.get(PyqRepository);
    const corrector = app.get(CorrectorService);
    const listed = await pyq.listPapers(classLevel);
    let paper: Awaited<ReturnType<PyqRepository['getPaper']>> = null;
    for (const item of listed) {
      const full = await pyq.getPaper(classLevel, item.id);
      if (full?.paperCode === paperCode) {
        paper = full;
        break;
      }
    }
    if (!paper) throw new Error(`Paper ${paperCode} was not found`);
    const questions = keys.map((key) => paper!.questions.find((question) => question.questionKey === key));
    if (questions.some((question) => !question)) {
      throw new Error(`Missing question keys: ${keys.filter((key) => !paper!.questions.some((q) => q.questionKey === key)).join(', ')}`);
    }

    const lines = [`Retries ${paper.examYear}/${paper.paperCode}`, ''];
    for (const question of questions) {
      if (!question) continue;
      const item = buildPyqSolveItem(toSolveNode(question));
      const images = await loadImages(diagramUrls(question));
      const setupQuestion = images.length ? { ...item, referenceImages: images } : item;
      lines.push(`## Question ${question.questionKey}`, '', 'Asked:', '', setupQuestion.question, '');
      if (setupQuestion.orBranches?.length) {
        for (const branch of setupQuestion.orBranches) {
          lines.push(`Branch (${branch.label})`, '', branch.text, '');
        }
      }
      for (let attempt = 1; attempt <= times; attempt += 1) {
        console.log(`solving ${question.questionKey} attempt ${attempt}`);
        const solved = await corrector.solveQuestions({
          classLevel: Number(classLevel),
          subject: 'math',
          questions: [setupQuestion],
          marks: [{ questionNumber: question.questionKey, maxMarks: question.maxMarks ?? 1 }],
        });
        const result = solved[0];
        const working = result?.solution?.trim() || result?.steps?.map((step) => step.text).join('\n\n').trim() || '(no working)';
        lines.push(
          `### Attempt ${attempt}`,
          '',
          `Final answer: ${result?.finalAnswer?.trim() || '(none)'}`,
          '',
          working,
          '',
        );
        console.log(`  ${question.questionKey}#${attempt}: ${result?.finalAnswer?.trim() || '(none)'}`);
      }
    }

    const dir = path.resolve(__dirname, '../../pyq-answers');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `Retries ${paper.examYear}-${paper.paperCode.replace(/\//g, '-')}.md`);
    fs.writeFileSync(filePath, `${lines.join('\n').trim()}\n`);
    console.log(filePath);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
