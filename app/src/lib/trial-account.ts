const TRIAL_EMAILS = ['tarunsir@menonvedora.com', 'prakhar@menonvedora.com'];

export function isTrialAccount(email?: string | null) {
  return TRIAL_EMAILS.includes((email ?? '').trim().toLowerCase());
}
