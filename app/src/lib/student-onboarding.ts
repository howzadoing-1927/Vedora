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

export function parseOnboardingGradeLevel(value: unknown): OnboardingGradeLevel | '' {
  return ONBOARDING_GRADE_LEVELS.includes(value as OnboardingGradeLevel)
    ? (value as OnboardingGradeLevel)
    : '';
}

export function parseStudentStream(value: unknown): StudentStream | '' {
  return STUDENT_STREAMS.includes(value as StudentStream) ? (value as StudentStream) : '';
}
