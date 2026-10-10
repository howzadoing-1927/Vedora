const SCHOOL_MODE_KEY = 'mathema.onboarding.schoolMode';

function envSchoolOnboarding() {
  return import.meta.env.VITE_SCHOOL_ONBOARDING === 'true';
}

export function isSchoolOnboardingEnabled() {
  if (envSchoolOnboarding()) return true;
  try {
    return sessionStorage.getItem(SCHOOL_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function captureSchoolOnboardingFromSearch(search: string | URLSearchParams) {
  const params =
    typeof search === 'string'
      ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
      : search;
  if (params.get('mode') === 'school') {
    try {
      sessionStorage.setItem(SCHOOL_MODE_KEY, '1');
    } catch {
      /* ignore quota / private mode */
    }
    return true;
  }
  return isSchoolOnboardingEnabled();
}

export function clearSchoolOnboardingMode() {
  try {
    sessionStorage.removeItem(SCHOOL_MODE_KEY);
  } catch {
    /* ignore */
  }
}
