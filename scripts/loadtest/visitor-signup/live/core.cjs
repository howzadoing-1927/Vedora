const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const runFile = promisify(execFile);

const ROOT = path.resolve(__dirname, '../../../..');
const SUB = process.env.AZURE_SUBSCRIPTION_ID || '32c5d585-64e1-44ff-ba52-e2a0d6da41b9';
const RG = process.env.RESOURCE_GROUP || 'matheo-prod';
const BACKEND_APP = process.env.BACKEND_APP || 'mathema-backend';
const PG_SERVER = process.env.POSTGRES_SERVER || 'mathema-pg-mpcjrbbnq3n5s';
const WEB = process.env.SPA_BASE_URL || 'https://www.vedoraai.tech';
const BASE =
  process.env.BASE_URL ||
  'https://mathema-backend.braverock-7d18cf09.centralindia.azurecontainerapps.io/api/v1';
const FIREWALL_RULE = 'VisitorSignup20261011';
const EMAIL_RE = /^visitor-[a-z0-9]+-[1-9]\d{0,5}@vedora\.load$/;
const DIR = process.env.VISITOR_RUN_DIR;

function requireDir() {
  if (!DIR || !path.isAbsolute(DIR)) {
    throw new Error('VISITOR_RUN_DIR must be an absolute private artifact directory');
  }
  return DIR;
}

function write(name, value) {
  fs.mkdirSync(requireDir(), { recursive: true, mode: 0o700 });
  const file = path.join(DIR, name);
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

function read(name) {
  return JSON.parse(fs.readFileSync(path.join(requireDir(), name), 'utf8'));
}

function exists(name) {
  return fs.existsSync(path.join(requireDir(), name));
}

async function az(args, timeout = 60000) {
  const { stdout } = await runFile('az', [...args, '--subscription', SUB, '--output', 'json'], {
    maxBuffer: 12 * 1024 * 1024,
    timeout,
  });
  return stdout.trim() ? JSON.parse(stdout) : null;
}

async function secret(name) {
  const rows = await az([
    'containerapp',
    'secret',
    'list',
    '--name',
    BACKEND_APP,
    '--resource-group',
    RG,
    '--show-values',
  ]);
  const value = rows.find((r) => r.name === name)?.value;
  if (!value) throw new Error(`Missing secret ${name}`);
  return value;
}

async function db() {
  const { PrismaClient } = require(path.join(ROOT, 'server/node_modules/@prisma/client'));
  const url = new URL(await secret('database-url'));
  url.searchParams.set('connection_limit', '1');
  url.searchParams.set('connect_timeout', '10');
  url.searchParams.set('pool_timeout', '10');
  return new PrismaClient({ datasources: { db: { url: url.toString() } } });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadtestHeaders(user, auth) {
  const secretValue = process.env.LOADTEST_SIGNUP_SECRET || (exists('signup-secret.txt')
    ? fs.readFileSync(path.join(DIR, 'signup-secret.txt'), 'utf8').trim()
    : '');
  return {
    Accept: 'application/json',
    Origin: WEB,
    'Content-Type': 'application/json',
    'X-Device-Id': user.deviceId,
    'User-Agent': 'Vedora-Visitor-Loadtest/1.0',
    'X-Vedora-Loadtest': secretValue,
    'X-Vedora-Loadtest-Email': user.email,
    ...(auth ? { Authorization: `Bearer ${auth.accessToken}` } : {}),
  };
}

async function request(user, auth, route, opts = {}) {
  const start = Date.now();
  let status = 0;
  let data = null;
  let error = null;
  let bytes = 0;
  try {
    const res = await fetch(`${opts.base || BASE}${route}`, {
      ...opts,
      headers: { ...loadtestHeaders(user, auth), ...(opts.headers || {}) },
      signal: AbortSignal.timeout(opts.timeout || 20000),
    });
    status = res.status;
    const text = await res.text();
    bytes = text.length;
    try {
      data = JSON.parse(text);
      data = data.data ?? data;
    } catch {
      error = 'Non-JSON response';
    }
  } catch (e) {
    error = e.name || e.message;
  }
  return { status, data, error, bytes, ms: Date.now() - start };
}

function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

function summarize(rows) {
  const failed = rows.filter((r) => !r.ok);
  const times = rows.map((r) => r.ms).filter(Number.isFinite);
  return {
    requests: rows.length,
    failures: failed.length,
    failureRate: rows.length ? failed.length / rows.length : null,
    p50Ms: quantile(times, 0.5),
    p95Ms: quantile(times, 0.95),
    p99Ms: quantile(times, 0.99),
    maxMs: times.length ? Math.max(...times) : null,
    statusCounts: rows.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {}),
    endpoints: [...new Set(rows.map((r) => r.endpoint))],
  };
}

function requireLiveOptIn() {
  if (process.env.ALLOW_LIVE_VISITOR_SIGNUP !== '1') {
    throw new Error('Set ALLOW_LIVE_VISITOR_SIGNUP=1 for the authorized live visitor/signup test');
  }
}

module.exports = {
  fs,
  path,
  crypto,
  ROOT,
  SUB,
  RG,
  BACKEND_APP,
  PG_SERVER,
  WEB,
  BASE,
  FIREWALL_RULE,
  EMAIL_RE,
  DIR,
  requireDir,
  write,
  read,
  exists,
  az,
  secret,
  db,
  delay,
  request,
  quantile,
  summarize,
  requireLiveOptIn,
  loadtestHeaders,
};
