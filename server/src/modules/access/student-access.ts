export const SIGNUP_PROMO_CODE = 'YEC_STUDENT';
/** Monday 12 Oct 2026, 12:00 PM IST */
export const SIGNUP_PROMO_ENDS_AT = new Date('2026-10-12T06:30:00.000Z');
export const STUDENT_TRIAL_MS = 7 * 24 * 60 * 60 * 1000;
export const INACTIVE_PROMO_MESSAGE = 'This promo code is not active.';
export const STUDENT_READ_ONLY_MESSAGE = 'Free access has ended';

export type StudentAccessStatus = 'open' | 'trial' | 'complimentary' | 'read_only';

export type StudentAccess = {
  status: StudentAccessStatus;
  trialEndsAt: string | null;
};

export function normalizePromoCode(raw: string | null | undefined) {
  return String(raw ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

export function resolveSignupPromo(raw: string | null | undefined, now = new Date()) {
  const code = normalizePromoCode(raw);
  if (!code) return { kind: 'none' as const };
  if (code === SIGNUP_PROMO_CODE && now.getTime() < SIGNUP_PROMO_ENDS_AT.getTime()) {
    return { kind: 'complimentary' as const, code: SIGNUP_PROMO_CODE };
  }
  return { kind: 'invalid' as const };
}

export function trialEndsFromCreatedAt(createdAt: Date) {
  return new Date(createdAt.getTime() + STUDENT_TRIAL_MS);
}

export function describeStudentAccess(
  user: {
    role?: string | null;
    complimentaryAccess?: boolean | null;
    trialEndsAt?: Date | string | null;
  },
  now = new Date(),
): StudentAccess {
  if (user.role !== 'STUDENT') {
    return { status: 'open', trialEndsAt: null };
  }
  if (user.complimentaryAccess) {
    return { status: 'complimentary', trialEndsAt: null };
  }
  if (!user.trialEndsAt) {
    return { status: 'open', trialEndsAt: null };
  }
  const trialEndsAt = user.trialEndsAt instanceof Date ? user.trialEndsAt : new Date(user.trialEndsAt);
  const iso = trialEndsAt.toISOString();
  if (now.getTime() >= trialEndsAt.getTime()) {
    return { status: 'read_only', trialEndsAt: iso };
  }
  return { status: 'trial', trialEndsAt: iso };
}

export function isStudentWriteAllowed(method: string, path: string) {
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return true;
  const stripped = (path.replace(/^\/api\/v1(?=\/|$)/, '') || path).split('?')[0];
  return (
    stripped === '/auth' ||
    stripped.startsWith('/auth/') ||
    stripped === '/health' ||
    stripped.startsWith('/health/') ||
    stripped === '/users/me' ||
    stripped.startsWith('/users/me/') ||
    stripped === '/onboarding' ||
    stripped.startsWith('/onboarding/') ||
    stripped === '/privacy' ||
    stripped.startsWith('/privacy/') ||
    stripped === '/analytics' ||
    stripped.startsWith('/analytics/') ||
    stripped === '/devices' ||
    stripped.startsWith('/devices/')
  );
}
