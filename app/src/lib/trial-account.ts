export const TRIAL_EMAIL = 'tarunsir@menonvedora.com';

export function isTrialAccount(email?: string | null) {
  return (email ?? '').trim().toLowerCase() === TRIAL_EMAIL;
}
