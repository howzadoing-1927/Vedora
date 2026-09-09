/**
 * Submit the one Class 10 Corrector Test answer sheet.
 *
 *   npm run submit:corrector-test-class10
 *   npm run submit:corrector-test-class10 -- --pdf /path/to/Class10_Student_Answer.pdf
 *   npm run submit:corrector-test-class10 -- --assignment-id <id>
 */

import fs from 'fs';
import path from 'path';

const API = process.env.E2E_API_BASE ?? 'http://127.0.0.1:4000/api/v1';
const CLASS_ID = 'corrector-test-class-10';
const EMAIL = 'student.class10.corrector@vedora.demo';
const PASSWORD = 'password1234';
const DEVICE = 'corrector-test-class10-submit';
const REPO_ROOT = path.resolve(__dirname, '../..');
const PDF_NAMES = [
  'Class10_Student_Answer.pdf',
  'Class 10 Student Answer.pdf',
  'Student_Corrector.pdf',
];

function parseArgs(argv: string[]) {
  let pdfPath: string | undefined;
  let assignmentId: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--pdf') pdfPath = argv[++i];
    else if (argv[i] === '--assignment-id') assignmentId = argv[++i];
  }
  return { pdfPath, assignmentId };
}

function resolvePdf(cliPath?: string): string {
  const candidates = [
    cliPath,
    ...PDF_NAMES.map((name) => path.join(REPO_ROOT, 'OS_CorrectorTest', name)),
    ...PDF_NAMES.map((name) => path.join(REPO_ROOT, 'OS_Class10Corrector', name)),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;
  }

  throw new Error(
    `Class 10 student PDF not found. Tried:\n${candidates.map((p) => `  ${path.resolve(p)}`).join('\n')}\nPass --pdf /path/to/Class10_Student_Answer.pdf`,
  );
}

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body && (body as { data: T }).data !== undefined) {
    return (body as { data: T }).data;
  }
  return body as T;
}

async function login(): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': DEVICE,
    },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const body = (await res.json()) as unknown;
  if (!res.ok) {
    throw new Error(`login failed for ${EMAIL}: ${res.status} ${JSON.stringify(body)}`);
  }
  const data = unwrap<{ accessToken?: string }>(body);
  const token = data?.accessToken;
  if (!token) throw new Error(`no accessToken for ${EMAIL}: ${JSON.stringify(body)}`);
  return token;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Device-Id': DEVICE,
  };
}

async function findPublishedAssignment(token: string, explicitId?: string): Promise<string> {
  if (explicitId) return explicitId;

  const res = await fetch(`${API}/student/classes/${CLASS_ID}`, {
    headers: authHeaders(token),
  });
  const body = (await res.json()) as unknown;
  if (!res.ok) {
    throw new Error(`GET class failed: ${res.status} ${JSON.stringify(body)}`);
  }
  const data = unwrap<{
    assignments?: Array<{ id: string; title?: string; status?: string; publishedAt?: string | null }>;
  }>(body);
  const published = (data?.assignments ?? []).filter(
    (row) => row.status === 'PUBLISHED' || row.status === 'CLOSED',
  );
  if (!published.length) {
    throw new Error(
      'No published assignment in Class 10 Maths. Upload and publish the question paper as the teacher first.',
    );
  }
  const chosen = [...published].sort((a, b) => {
    const ta = Date.parse(a.publishedAt ?? '') || 0;
    const tb = Date.parse(b.publishedAt ?? '') || 0;
    return tb - ta;
  })[0];
  console.log(`[submit] using assignment ${chosen.id}${chosen.title ? ` (${chosen.title})` : ''}`);
  return chosen.id;
}

async function submitAnswer(token: string, assignmentId: string, pdfPath: string) {
  const buf = fs.readFileSync(pdfPath);
  const form = new FormData();
  form.append(
    'files',
    new File([buf], path.basename(pdfPath), { type: 'application/pdf' }),
  );

  const res = await fetch(
    `${API}/student/classes/${CLASS_ID}/assignments/${assignmentId}/submit`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: form,
    },
  );
  const body = (await res.json()) as unknown;
  if (!res.ok) {
    throw new Error(`submit failed: ${res.status} ${JSON.stringify(body)}`);
  }
  return unwrap<{ submission?: { id?: string }; id?: string; gradingQueued?: boolean }>(body);
}

async function main() {
  const { pdfPath: cliPdf, assignmentId: cliAssignmentId } = parseArgs(process.argv.slice(2));
  const pdfPath = resolvePdf(cliPdf);
  console.log(`[submit] API=${API}`);
  console.log(`[submit] class=${CLASS_ID}`);
  console.log(`[submit] email=${EMAIL}`);
  console.log(`[submit] pdf=${pdfPath}`);

  const token = await login();
  const assignmentId = await findPublishedAssignment(token, cliAssignmentId);
  const result = await submitAnswer(token, assignmentId, pdfPath);
  const submissionId = result?.submission?.id ?? result?.id ?? '?';
  const queued = result?.gradingQueued ? ' gradingQueued' : '';
  console.log(`[submit] ${EMAIL} → ${path.basename(pdfPath)} submission=${submissionId}${queued}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
