export const ONBOARDING_GRADE_LEVELS = [
  'CLASS_6',
  'CLASS_7',
  'CLASS_8',
  'CLASS_9',
  'CLASS_10',
  'CLASS_11',
  'CLASS_12',
] as const;

export type OnboardingGradeLevel = (typeof ONBOARDING_GRADE_LEVELS)[number];

export const ONBOARDING_GRADE_LABELS: Record<OnboardingGradeLevel, string> = {
  CLASS_6: 'Class 6',
  CLASS_7: 'Class 7',
  CLASS_8: 'Class 8',
  CLASS_9: 'Class 9',
  CLASS_10: 'Class 10',
  CLASS_11: 'Class 11',
  CLASS_12: 'Class 12',
};

export const STUDENT_STREAMS = ['PCM', 'PCB', 'COMMERCE', 'ARTS'] as const;
export type StudentStream = (typeof STUDENT_STREAMS)[number];

export const STUDENT_STREAM_OPTIONS: Array<{ id: StudentStream; label: string; sub: string }> = [
  { id: 'PCM', label: 'PCM', sub: 'Engineering track' },
  { id: 'PCB', label: 'PCB', sub: 'Medical track' },
  { id: 'COMMERCE', label: 'Commerce', sub: 'Business and accounts' },
  { id: 'ARTS', label: 'Arts', sub: 'Humanities' },
];

export function needsSeniorStream(gradeLevel: OnboardingGradeLevel | '' | null | undefined) {
  return gradeLevel === 'CLASS_11' || gradeLevel === 'CLASS_12';
}

/** Reserved class-list id for the Vedora classroom. Not a teacher class. */
export const VEDORA_CLASSROOM_ID = 'vedora';

export type VedoraSubject = 'maths' | 'physics';

export function vedoraSubjectFromPath(pathname: string): VedoraSubject | null {
  if (/\/physics(\/|$)/.test(pathname)) return 'physics';
  if (/\/maths(\/|$)/.test(pathname)) return 'maths';
  return null;
}

export function vedoraClassroomPath(subject?: VedoraSubject | null): string {
  if (!subject) return `/app/classes/${VEDORA_CLASSROOM_ID}`;
  return `/app/classes/${VEDORA_CLASSROOM_ID}/${subject}`;
}

export function classNumberFromGrade(gradeLevel?: string | null): string {
  const match = gradeLevel?.match(/(\d{1,2})/);
  return match ? String(Number(match[1])) : '';
}

export function vedoraClassroomTitle(gradeLevel?: string | null): string {
  const classLevel = classNumberFromGrade(gradeLevel);
  return classLevel ? `Vedora classroom — Class ${classLevel}` : 'Vedora classroom';
}

export type VedoraStudySection = 'pyqs' | 'personalized' | 'practice';

/** Study page opened from the Vedora classroom. */
export function vedoraPracticePath(
  gradeLevel: string | null | undefined,
  section: VedoraStudySection,
  subject: VedoraSubject = 'maths',
): string {
  const classLevel = classNumberFromGrade(gradeLevel);
  if (classLevel === '9') {
    const chosen = subject === 'physics' ? 'physics' : 'maths';
    if (section === 'personalized') return `/app/study/9/${chosen}/personalized`;
    return `/app/study/9/${chosen}/practice`;
  }
  const chosen = classLevel === '12' && subject === 'physics' ? 'physics' : 'maths';
  if (classLevel === '10' || classLevel === '12') {
    const boardSection = section === 'personalized' ? 'personalized' : 'pyqs';
    return `/app/study/${classLevel}/${chosen}/${boardSection}`;
  }
  if (classLevel) return `/app/study/${classLevel}`;
  return '/app/study';
}

/** Individual study account for the class chosen at signup. */
export function individualStudyPath(gradeLevel?: string | null): string {
  const match = gradeLevel?.match(/(\d{1,2})/);
  const classLevel = match ? String(Number(match[1])) : '';
  if (classLevel === '10' || classLevel === '12') return `/app/study/${classLevel}/maths`;
  if (classLevel) return `/app/study/${classLevel}`;
  return '/app/study';
}

export function parseOnboardingGradeLevel(value: unknown): OnboardingGradeLevel | '' {
  return ONBOARDING_GRADE_LEVELS.includes(value as OnboardingGradeLevel)
    ? (value as OnboardingGradeLevel)
    : '';
}

export function parseStudentStream(value: unknown): StudentStream | '' {
  return STUDENT_STREAMS.includes(value as StudentStream) ? (value as StudentStream) : '';
}
