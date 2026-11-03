export const CANONICAL_SUBJECTS = ['math', 'science', 'physics', 'chemistry', 'biology'] as const;
export type CanonicalSubject = (typeof CANONICAL_SUBJECTS)[number];
export type SchoolBoard = 'CBSE' | 'ICSE';

const SUBJECT_LABELS: Record<CanonicalSubject, string> = {
  math: 'Mathematics',
  science: 'Science',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
};

const KB_SUBJECTS: Record<CanonicalSubject, string> = {
  math: 'Mathematics',
  science: 'Science',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
};

export function parseSchoolBoard(value: unknown): SchoolBoard | null {
  return value === 'CBSE' || value === 'ICSE' ? value : null;
}

export function normalizeSubject(value: string | null | undefined): CanonicalSubject | null {
  const lower = value?.trim().toLowerCase();
  if (!lower) return null;
  if (lower === 'math' || lower === 'maths' || lower === 'mathematics') return 'math';
  if (lower === 'science') return 'science';
  if (lower === 'physics') return 'physics';
  if (lower === 'chemistry' || lower === 'chem') return 'chemistry';
  if (lower === 'biology' || lower === 'bio') return 'biology';
  return null;
}

export function canonicalSubject(value: string | null | undefined): CanonicalSubject {
  return normalizeSubject(value) ?? 'math';
}

export function subjectLabel(value: string | null | undefined): string {
  const canonical = normalizeSubject(value);
  if (canonical) return SUBJECT_LABELS[canonical];
  if (!value?.trim()) return SUBJECT_LABELS.math;
  return value.trim();
}

export function kbSubject(value: string | null | undefined): string {
  return KB_SUBJECTS[canonicalSubject(value)];
}

/** Prompt pack the corrector should use. Science classes upload Physics papers. */
export type CorrectorSubject = 'math' | 'physics' | 'chemistry';

export function correctorSubject(value: string | null | undefined): CorrectorSubject {
  const raw = value?.trim().toLowerCase();
  if (raw === 'biology' || raw === 'bio') return 'chemistry';
  const canonical = normalizeSubject(value);
  if (canonical === 'biology' || canonical === 'chemistry') return 'chemistry';
  if (canonical === 'science' || canonical === 'physics') return 'physics';
  return 'math';
}

/** Pack for a published paper. Biology stays on chemistry until its own pack exists. */
export function correctorSubjectFromPaper(
  subjectName?: string | null,
  subjectCode?: string | null,
): CorrectorSubject {
  const code = subjectCode?.trim().toLowerCase() ?? '';
  if (code === '042' || code === 'physics') return 'physics';
  if (code === '043' || code === '044' || code === 'chemistry' || code === 'chem' || code === 'biology') {
    return 'chemistry';
  }
  return correctorSubject(subjectName);
}

/** Corrector pack for a Science question's stored stream. Biology uses chemistry until its own pack exists. */
export function correctorSubjectForScienceStream(stream: string | null | undefined): CorrectorSubject {
  const value = (stream ?? '').trim().toLowerCase();
  if (value === 'physics') return 'physics';
  if (value === 'chemistry' || value === 'biology') return 'chemistry';
  throw new Error(`Unknown science stream: ${stream}`);
}

export function gradeNumberFromLevel(gradeLevel: string | number | null | undefined): number | null {
  if (typeof gradeLevel === 'number' && Number.isFinite(gradeLevel)) return gradeLevel;
  const match = String(gradeLevel ?? '').match(/(\d{1,2})/);
  return match ? Number(match[1]) : null;
}

/** Subjects a teacher can open for a class. Not filtered by student stream. */
export function teacherSubjects(
  board: SchoolBoard | null | undefined,
  gradeLevel: string | number | null | undefined,
): CanonicalSubject[] {
  const grade = gradeNumberFromLevel(gradeLevel);
  if (board === 'ICSE') return ['math', 'physics', 'chemistry', 'biology'];
  if (grade != null && grade <= 10) return ['math', 'science'];
  if (grade != null && grade >= 11) return ['math', 'physics', 'chemistry', 'biology'];
  return ['math'];
}

/** Subjects a student sees. Class 11–12 follows stream. No board means no subjects. */
export function studentSubjects(
  board: SchoolBoard | null | undefined,
  gradeLevel: string | number | null | undefined,
  stream?: string | null,
): CanonicalSubject[] {
  if (board !== 'CBSE' && board !== 'ICSE') return [];
  const grade = gradeNumberFromLevel(gradeLevel);
  if (grade == null || grade < 6 || grade > 12) return [];
  if (grade <= 10) {
    return board === 'ICSE' ? ['math', 'physics', 'chemistry', 'biology'] : ['math', 'science'];
  }
  if (stream === 'PCM') return ['math', 'physics', 'chemistry'];
  if (stream === 'PCB') return ['physics', 'chemistry', 'biology'];
  return [];
}

export function subjectsForGrade(
  gradeLevel: string | number | null | undefined,
  board: SchoolBoard | null | undefined = 'CBSE',
): CanonicalSubject[] {
  return teacherSubjects(board, gradeLevel);
}

export function isSubjectAllowedForGrade(
  subject: string | null | undefined,
  gradeLevel: string | number | null | undefined,
  board: SchoolBoard | null | undefined = 'CBSE',
): boolean {
  const canonical = normalizeSubject(subject);
  if (!canonical) return false;
  return teacherSubjects(board, gradeLevel).includes(canonical);
}

export function assertSubjectForGrade(
  subject: string | null | undefined,
  gradeLevel: string | number | null | undefined,
  board: SchoolBoard | null | undefined = 'CBSE',
): CanonicalSubject {
  const omitted = subject == null || !String(subject).trim();
  const canonical = omitted ? 'math' : normalizeSubject(subject);
  if (!canonical) {
    throw new Error('Subject must be Maths, Science, Physics, Chemistry, or Biology.');
  }
  if (!teacherSubjects(board, gradeLevel).includes(canonical)) {
    throw new Error('This subject is not available for the selected board and class.');
  }
  return canonical;
}
