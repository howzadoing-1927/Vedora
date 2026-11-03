export const TRIAL_EMAIL = 'tarunsir@menonvedora.com';
export const TRIAL_TENANT_ID = 'tarun-trial';
export const TRIAL_TEACHER_ID = 'tarun-trial-teacher';
export const TRIAL_CLASS_ID = 'tarun-trial-class';
export const TRIAL_STUDENT_COUNT = 10;

type TrialAccount = {
  email: string;
  classId: string;
  studentPrefix: string;
};

const TRIAL_ACCOUNTS: TrialAccount[] = [
  {
    email: TRIAL_EMAIL,
    classId: TRIAL_CLASS_ID,
    studentPrefix: 'tarun-trial-student',
  },
  {
    email: 'prakhar@menonvedora.com',
    classId: 'prakhar-trial-class',
    studentPrefix: 'prakhar-trial-student',
  },
];

export function trialAccountForEmail(email: string | null | undefined) {
  const normalized = (email ?? '').trim().toLowerCase();
  const account = TRIAL_ACCOUNTS.find((item) => item.email === normalized);
  if (!account) return null;
  return {
    email: account.email,
    classId: account.classId,
    studentId(slot: number) {
      return `${account.studentPrefix}-${String(slot).padStart(2, '0')}`;
    },
  };
}

export function trialStudentId(slot: number) {
  return `${TRIAL_ACCOUNTS[0].studentPrefix}-${String(slot).padStart(2, '0')}`;
}

export function isTrialEmail(email: string | null | undefined) {
  return trialAccountForEmail(email) != null;
}
