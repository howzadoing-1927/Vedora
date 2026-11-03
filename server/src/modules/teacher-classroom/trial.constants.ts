export const TRIAL_EMAIL = 'tarunsir@menonvedora.com';
export const TRIAL_TENANT_ID = 'tarun-trial';
export const TRIAL_TEACHER_ID = 'tarun-trial-teacher';
export const TRIAL_CLASS_ID = 'tarun-trial-class';
export const TRIAL_STUDENT_COUNT = 10;

export function trialStudentId(slot: number) {
  return `tarun-trial-student-${String(slot).padStart(2, '0')}`;
}

export function isTrialEmail(email: string | null | undefined) {
  return (email ?? '').trim().toLowerCase() === TRIAL_EMAIL;
}
