import {
  parseQuestionSolution,
  type CorrectorExtractedQuestion,
  type CorrectorGradingSetup,
} from '../assignment-grading/grading-setup.mapper';
import type { PyqQuestionNode } from './pyq.repository';
import { buildPyqSolveItem } from './pyq-solve-stem';

function diagramUrls(node: PyqQuestionNode): string[] {
  const urls: string[] = [];
  const walk = (item: PyqQuestionNode) => {
    for (const asset of item.assets) {
      if (asset.role === 'diagram' && asset.url) urls.push(asset.url);
    }
    for (const child of item.children) walk(child);
  };
  walk(node);
  return urls;
}

function maxMarks(node: PyqQuestionNode): number {
  const marks = Number(node.maxMarks);
  return Number.isFinite(marks) && marks > 0 ? marks : 1;
}

/**
 * Homework-shaped setup for one past paper.
 * Paper numbers stay as written. A custom paper uses the on-screen order.
 * An OR question and a case study each stay one item. The saved solution is the
 * answer key; the corrector sends stems only into extraction.
 */
export function buildPyqGradingSetup(
  questions: PyqQuestionNode[],
  options: { classLevel: number; renumber: boolean; subject?: 'math' | 'physics' | 'chemistry' },
): CorrectorGradingSetup {
  const extracted: CorrectorExtractedQuestion[] = [];
  const marks: CorrectorGradingSetup['marks'] = [];

  questions.forEach((node, index) => {
    const item = buildPyqSolveItem(node);
    const questionNumber = options.renumber ? String(index + 1) : item.questionNumber;
    const solution = node.solution
      ? parseQuestionSolution({
          solution: node.solution.solution,
          finalAnswer: node.solution.finalAnswer,
          keyIdea: node.solution.keyIdea,
          concepts: node.solution.concepts ?? [],
        })
      : null;
    const urls = diagramUrls(node).slice(0, 3);
    extracted.push({
      ...item,
      questionNumber,
      questionLabel: `Q${questionNumber}`,
      ...(solution ? { solution } : {}),
      ...(urls.length ? { referenceImageUrls: urls } : {}),
    });
    marks.push({ questionNumber, maxMarks: maxMarks(node) });
  });

  return {
    classLevel: options.classLevel,
    subject: options.subject ?? 'math',
    questions: extracted,
    marks,
  };
}
