export type PracticeUiSubject = 'maths' | 'physics';

export function practiceHome(subject: PracticeUiSubject): string {
  return `/app/study/9/${subject}/practice`;
}

export function practiceExamPath(subject: PracticeUiSubject): string {
  return `${practiceHome(subject)}/attempt?mode=exam`;
}

export function practiceApiSubject(subject: PracticeUiSubject): 'math' | 'physics' {
  return subject === 'maths' ? 'math' : 'physics';
}

/** `C9-` chapters are Ganita Manjari. `P9-` chapters are physics. */
export function practiceUiSubjectFromChapter(chapterCode: string): PracticeUiSubject {
  return chapterCode.startsWith('C9-') ? 'maths' : 'physics';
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
