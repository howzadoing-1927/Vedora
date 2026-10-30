export type PracticeUiSubject = 'maths' | 'physics' | 'science' | 'chemistry' | 'biology';

export function practiceHome(subject: PracticeUiSubject, classLevel = '9'): string {
  return `/app/study/${classLevel}/${subject}/practice`;
}

export function practiceExamPath(subject: PracticeUiSubject, classLevel = '9'): string {
  return `${practiceHome(subject, classLevel)}/attempt?mode=exam`;
}

export function practiceApiSubject(subject: string): string {
  if (subject === 'maths' || subject === 'math') return 'math';
  return subject;
}

/** `C9-` chapters are maths. `P9-` chapters are physics, shown as Science for CBSE. */
export function practiceUiSubjectFromChapter(chapterCode: string, board?: string | null): PracticeUiSubject {
  if (chapterCode.startsWith('C9-')) return 'maths';
  if (board === 'CBSE') return 'science';
  return 'physics';
}

function paperKey(subject: PracticeUiSubject): string {
  return `vedora.study.practice.9.${subject}`;
}

export type StoredPracticePaper = {
  id: string;
  chapterCode: string;
  title: string;
  ids: string[];
};

export type PracticePaperRecord = {
  id: string;
  chapterCode: string;
  title: string;
  questionIds: string[];
  elapsedMs: number;
  questionElapsed: Record<string, number>;
  activeQuestionId: string | null;
  createdAt: string;
};

export function readPracticePaper(subject: PracticeUiSubject): StoredPracticePaper | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(paperKey(subject)) || 'null') as {
      id?: unknown;
      chapterCode?: unknown;
      title?: unknown;
      ids?: unknown;
    } | null;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.chapterCode !== 'string') return null;
    if (typeof parsed.title !== 'string') return null;
    if (!Array.isArray(parsed.ids) || !parsed.ids.every((id) => typeof id === 'string')) return null;
    return { id: parsed.id, chapterCode: parsed.chapterCode, title: parsed.title, ids: parsed.ids };
  } catch {
    return null;
  }
}

export function writePracticePaper(paper: StoredPracticePaper, subject: PracticeUiSubject) {
  sessionStorage.setItem(paperKey(subject), JSON.stringify(paper));
}
