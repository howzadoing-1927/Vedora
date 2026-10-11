/**
 * Grade the Class 10 demo sample scans once and write the reports into
 * src/modules/pyq/demo/class-10-stream.reports.json. Production then replays
 * those JSON files and never re-grades the samples.
 *
 *   npm -w server run pyq:demo-cache -- --sample a --file /path/to/a.jpg
 *   npm -w server run pyq:demo-cache -- --all
 *
 * --all looks for app/public/study-demo/{a,b,c}.{jpg,jpeg,png,webp,pdf}
 * API must be running. Sign in with DEMO_STUDENT_EMAIL / DEMO_STUDENT_PASSWORD
 * (defaults: dev.student@vedora.local / password1234).
 */

import fs from 'fs';
import path from 'path';
import {
  CLASS_10_STREAM_QUESTION_ID,
  CLASS_10_STREAM_REPORTS_FILE,
  CLASS_10_STREAM_DEMO,
} from '../src/modules/pyq/demo/class-10-stream.catalog';

const API = process.env.E2E_API_BASE ?? 'http://127.0.0.1:4000/api/v1';
const EMAIL = process.env.DEMO_STUDENT_EMAIL ?? process.env.E2E_EMAIL ?? 'dev.student@vedora.local';
const PASSWORD = process.env.DEMO_STUDENT_PASSWORD ?? process.env.E2E_PASSWORD ?? 'password1234';
const OTP = process.env.DEMO_STUDENT_OTP ?? process.env.E2E_OTP ?? '123456';
const DEVICE = 'pyq-demo-cache';
const SERVER_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SERVER_ROOT, '..');
const REPORTS_PATH = path.join(SERVER_ROOT, 'src/modules/pyq/demo', CLASS_10_STREAM_REPORTS_FILE);
const PUBLIC_DEMO = path.join(REPO_ROOT, 'app/public/study-demo');
const SAMPLE_IDS = CLASS_10_STREAM_DEMO.samples.map((sample) => sample.id);
const FILE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
const POLL_MS = 4_000;
const POLL_DEADLINE_MS = 12 * 60_000;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name: string) {
  return process.argv.includes(name);
}

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body && (body as { data: T }).data !== undefined) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function mimeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function findPublicScan(sampleId: string): string | null {
  for (const ext of FILE_EXTS) {
    const candidate = path.join(PUBLIC_DEMO, `${sampleId}${ext}`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function jobsFromArgs(): Array<{ sampleId: string; filePath: string }> {
  if (hasFlag('--all')) {
    return SAMPLE_IDS.map((sampleId) => {
      const filePath = findPublicScan(sampleId);
      if (!filePath) {
        console.warn(`[demo-cache] skip ${sampleId}: no scan in ${PUBLIC_DEMO}`);
        return null;
      }
      return { sampleId, filePath };
    }).filter((job): job is { sampleId: string; filePath: string } => Boolean(job));
  }
  const sampleId = arg('--sample');
  const filePath = arg('--file');
  if (!sampleId || !filePath) {
    throw new Error('Pass --sample a --file /path/to/scan.jpg, or --all');
  }
  if (!SAMPLE_IDS.includes(sampleId)) {
    throw new Error(`Unknown sample "${sampleId}". Use ${SAMPLE_IDS.join(', ')}`);
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`File not found: ${resolved}`);
  }
  return [{ sampleId, filePath: resolved }];
}

async function loginWithPassword(): Promise<string | null> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': DEVICE,
    },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const body = (await res.json()) as unknown;
  if (!res.ok) return null;
  return unwrap<{ accessToken?: string }>(body)?.accessToken ?? null;
}

async function loginWithOtp(): Promise<string> {
  const requested = await fetch(`${API}/auth/request-login-otp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': DEVICE,
    },
    body: JSON.stringify({ email: EMAIL }),
  });
  if (!requested.ok) {
    throw new Error(`request OTP failed for ${EMAIL}: ${requested.status} ${await requested.text()}`);
  }
  const res = await fetch(`${API}/auth/verify-login-otp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': DEVICE,
    },
    body: JSON.stringify({ email: EMAIL, code: OTP }),
  });
  const body = (await res.json()) as unknown;
  if (!res.ok) throw new Error(`OTP login failed for ${EMAIL}: ${res.status} ${JSON.stringify(body)}`);
  const token = unwrap<{ accessToken?: string }>(body)?.accessToken;
  if (!token) throw new Error(`no accessToken for ${EMAIL}: ${JSON.stringify(body)}`);
  return token;
}

async function login(): Promise<string> {
  const passwordToken = await loginWithPassword();
  if (passwordToken) return passwordToken;
  console.log(`[demo-cache] password login failed, trying OTP for ${EMAIL}`);
  return loginWithOtp();
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Device-Id': DEVICE,
  };
}

async function submitScan(token: string, filePath: string): Promise<string> {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.set('source', 'custom');
  form.set('mode', 'casual');
  form.set('classLevel', '10');
  form.set('questionIds', JSON.stringify([CLASS_10_STREAM_QUESTION_ID]));
  form.set('pageNumbers', JSON.stringify([1]));
  form.append('files', new File([buf], path.basename(filePath), { type: mimeFor(filePath) }));
  const res = await fetch(`${API}/students/study/pyqs/attempts`, {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
  });
  const body = (await res.json()) as unknown;
  if (!res.ok) throw new Error(`submit failed: ${res.status} ${JSON.stringify(body)}`);
  const id = unwrap<{ id?: string }>(body)?.id;
  if (!id) throw new Error(`no attempt id: ${JSON.stringify(body)}`);
  return id;
}

async function waitForReport(token: string, attemptId: string): Promise<unknown> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  while (Date.now() < deadline) {
    const res = await fetch(`${API}/students/study/pyqs/attempts/${attemptId}`, {
      headers: authHeaders(token),
    });
    const body = (await res.json()) as unknown;
    if (!res.ok) throw new Error(`poll failed: ${res.status} ${JSON.stringify(body)}`);
    const attempt = unwrap<{ gradingStatus?: string; gradingError?: string | null; report?: unknown }>(body);
    if (attempt.gradingStatus === 'COMPLETED') {
      if (!attempt.report) throw new Error(`attempt ${attemptId} completed without a report`);
      return attempt.report;
    }
    if (attempt.gradingStatus === 'FAILED') {
      throw new Error(`grading failed for ${attemptId}: ${attempt.gradingError ?? 'unknown error'}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`timed out waiting for attempt ${attemptId}`);
}

function writeReports(updates: Record<string, unknown>) {
  const current = JSON.parse(fs.readFileSync(REPORTS_PATH, 'utf8')) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...current, ...updates };
  for (const key of Object.keys(next)) {
    if (!SAMPLE_IDS.includes(key)) delete next[key];
  }
  fs.writeFileSync(REPORTS_PATH, `${JSON.stringify(next, null, 2)}\n`);
}

async function main() {
  const jobs = jobsFromArgs();
  if (!jobs.length) throw new Error('No sample scans to grade');
  console.log(`[demo-cache] API=${API}`);
  console.log(`[demo-cache] email=${EMAIL}`);
  console.log(`[demo-cache] question=${CLASS_10_STREAM_QUESTION_ID}`);
  const token = await login();
  const updates: Record<string, unknown> = {};
  for (const job of jobs) {
    console.log(`[demo-cache] grading ${job.sampleId} from ${job.filePath}`);
    const attemptId = await submitScan(token, job.filePath);
    console.log(`[demo-cache] attempt ${attemptId}`);
    updates[job.sampleId] = await waitForReport(token, attemptId);
    console.log(`[demo-cache] cached ${job.sampleId}`);
  }
  writeReports(updates);
  console.log(`[demo-cache] wrote ${REPORTS_PATH}`);
  console.log('[demo-cache] restart the API so it loads the new reports');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
