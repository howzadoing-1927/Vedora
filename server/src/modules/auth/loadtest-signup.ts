import { timingSafeEqual } from 'crypto';

export const LOADTEST_SIGNUP_HEADER = 'x-vedora-loadtest';
export const LOADTEST_SIGNUP_EMAIL_HEADER = 'x-vedora-loadtest-email';
/** Disposable emails issued by the visitor-signup harness: visitor-<runId>-<n>@vedora.load */
export const LOADTEST_SIGNUP_EMAIL_RE = /^visitor-[a-z0-9]+-[1-9]\d{0,5}@vedora\.load$/;
const SIGNUP_PATH_RE = /(^|\/)auth\/(request-signup-otp|verify-signup-otp|finish-signup)\/?$/;

export function isLoadtestSignupEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  return LOADTEST_SIGNUP_EMAIL_RE.test(email.trim().toLowerCase());
}

export function isLoadtestSignupPath(url: unknown): boolean {
  const path = String(url || '').split('?')[0];
  return SIGNUP_PATH_RE.test(path);
}

function headerValue(headers: Record<string, unknown> | undefined, name: string): string {
  if (!headers) return '';
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] ?? '');
  return raw == null ? '' : String(raw);
}

export function configuredLoadtestSignupSecret(): string {
  return String(process.env.LOADTEST_SIGNUP_SECRET ?? '').trim();
}

export function secretsMatch(provided: string, expected: string): boolean {
  if (!expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    timingSafeEqual(right, right);
    return false;
  }
  return timingSafeEqual(left, right);
}

export function loadtestSignupEmailFrom(req: {
  headers?: Record<string, unknown>;
  body?: { email?: unknown } | Record<string, unknown>;
}): string | null {
  const bodyEmail = String(req.body?.email ?? '').trim().toLowerCase();
  if (isLoadtestSignupEmail(bodyEmail)) return bodyEmail;
  const headerEmail = headerValue(req.headers, LOADTEST_SIGNUP_EMAIL_HEADER).trim().toLowerCase();
  if (isLoadtestSignupEmail(headerEmail)) return headerEmail;
  return null;
}

export function isSignedLoadtestSignup(req: {
  headers?: Record<string, unknown>;
  body?: { email?: unknown } | Record<string, unknown>;
  originalUrl?: string;
  url?: string;
  path?: string;
}): boolean {
  const secret = configuredLoadtestSignupSecret();
  if (!secret) return false;
  const provided = headerValue(req.headers, LOADTEST_SIGNUP_HEADER);
  if (!secretsMatch(provided, secret)) return false;
  if (!isLoadtestSignupPath(req.originalUrl ?? req.url ?? req.path ?? '')) return false;
  return loadtestSignupEmailFrom(req) != null;
}

export function loadtestSignupTracker(req: {
  headers?: Record<string, unknown>;
  body?: { email?: unknown } | Record<string, unknown>;
  originalUrl?: string;
  url?: string;
  path?: string;
}): string | null {
  if (!isSignedLoadtestSignup(req)) return null;
  const email = loadtestSignupEmailFrom(req);
  return email ? `loadtest-signup:${email}` : null;
}
