import fs from 'fs';
import path from 'path';

export type PyqAnswerLine = {
  questionKey: string;
  finalAnswer: string | null;
};

/** `65/1/1` in 2025 becomes `Answers 2025-65-1-1.md`, titled `Answers 2025/65/1/1`. */
export function pyqAnswerFileName(examYear: number, paperCode: string): string {
  const code = paperCode.trim().replace(/\//g, '-');
  return `Answers ${examYear}-${code}.md`;
}

export function pyqAnswerFileTitle(examYear: number, paperCode: string): string {
  return `Answers ${examYear}/${paperCode.trim()}`;
}

export function formatPyqAnswerFile(
  examYear: number,
  paperCode: string,
  questions: PyqAnswerLine[],
): string {
  const lines = [pyqAnswerFileTitle(examYear, paperCode), ''];
  for (const question of questions) {
    const answer = question.finalAnswer?.trim() || '(not solved yet)';
    lines.push(`${question.questionKey}. ${answer}`, '');
  }
  return `${lines.join('\n').trim()}\n`;
}

export function pyqAnswersDirectory(): string {
  return path.resolve(__dirname, '../../../..', 'pyq-answers');
}

export function writePyqAnswerFile(examYear: number, paperCode: string, questions: PyqAnswerLine[]): string {
  const dir = pyqAnswersDirectory();
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, pyqAnswerFileName(examYear, paperCode));
  fs.writeFileSync(filePath, formatPyqAnswerFile(examYear, paperCode, questions));
  return filePath;
}
