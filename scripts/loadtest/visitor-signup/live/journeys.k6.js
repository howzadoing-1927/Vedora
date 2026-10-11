import http from 'k6/http';
import { sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend } from 'k6/metrics';

const users = new SharedArray('measured', () => {
  const dir = __ENV.VISITOR_RUN_DIR;
  if (!dir) return [];
  return JSON.parse(open(`${dir}/manifest.json`)).measured;
});
const homepage = __ENV.VISITOR_RUN_DIR
  ? JSON.parse(open(`${__ENV.VISITOR_RUN_DIR}/homepage.json`))
  : { assets: [] };
const WEB = (__ENV.SPA_BASE_URL || 'https://www.vedoraai.tech').replace(/\/$/, '');
const BASE = (
  __ENV.BASE_URL ||
  'https://mathema-backend.braverock-7d18cf09.centralindia.azurecontainerapps.io/api/v1'
).replace(/\/$/, '');
const CONTROL = __ENV.VISITOR_CONTROL_URL || 'http://127.0.0.1:8766';
const SECRET = __ENV.LOADTEST_SIGNUP_SECRET || '';

const publicFailures = new Rate('visitor_public_failures');
const signupFailures = new Rate('visitor_signup_failures');
const publicLatency = new Trend('visitor_public_latency', true);
const signupLatency = new Trend('visitor_signup_latency', true);

export const options = {
  scenarios: {
    students: {
      executor: 'per-vu-iterations',
      vus: Number(__ENV.VISITOR_VUS || 1000),
      iterations: 1,
      maxDuration: '22m',
      gracefulStop: '15s',
    },
  },
  discardResponseBodies: false,
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
  systemTags: ['status', 'method', 'name', 'scenario'],
};

function elapsed(r) {
  return (
    r.timings.blocked +
    r.timings.connecting +
    r.timings.tls_handshaking +
    r.timings.duration
  );
}

function parsed(r) {
  try {
    const body = r.json();
    return body.data ?? body;
  } catch {
    return null;
  }
}

function gate() {
  const r = http.get(`${CONTROL}/gate`, { tags: { name: 'local_control' }, timeout: '5s' });
  if (r.status !== 200) throw new Error('Local safety controller unavailable');
  return r.json();
}

function ready(vu) {
  http.post(`${CONTROL}/ready`, JSON.stringify({ vu }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'local_control' },
    timeout: '5s',
    responseType: 'none',
  });
}

function sample(row) {
  http.post(`${CONTROL}/sample`, JSON.stringify(row), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'local_metrics' },
    timeout: '5s',
    responseType: 'none',
  });
}

function publicHeaders() {
  return {
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-IN,en;q=0.9',
    'User-Agent': 'Vedora-Visitor-Loadtest/1.0',
  };
}

function authHeaders(user, extra = {}) {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Origin: WEB,
    'X-Device-Id': user.deviceId,
    'X-Vedora-Loadtest': SECRET,
    'X-Vedora-Loadtest-Email': user.email,
    'User-Agent': 'Vedora-Visitor-Loadtest/1.0',
    ...extra,
  };
}

function getPublic(path, name, burst) {
  const r = http.get(path.startsWith('http') ? path : `${WEB}${path}`, {
    headers: publicHeaders(),
    tags: { name },
    timeout: '20s',
  });
  const ok = r.status === 200;
  const ms = elapsed(r);
  publicLatency.add(ms);
  publicFailures.add(!ok);
  sample({
    kind: burst ? 'arrival' : 'browse',
    endpoint: name,
    vu: __VU,
    status: r.status,
    ok,
    ms,
    burst: !!burst,
    bytes: r.body ? r.body.length : 0,
    error: r.error || null,
  });
  return r;
}

export default function () {
  const user = users[__VU - 1];
  if (!user) throw new Error('Missing measured identity for VU');
  ready(__VU);

  let state = gate();
  while (!state.stop && state.phase === 'spawn') {
    sleep(0.05);
    state = gate();
  }
  if (state.stop) return;

  while (!state.stop && Date.now() < Number(state.arrivalAt || 0)) {
    sleep(0.01);
    state = gate();
  }

  getPublic('/', 'homepage', true);
  for (const asset of homepage.assets || []) {
    getPublic(asset, 'homepage_asset', true);
  }
  getPublic('/login', 'login_page', true);
  getPublic('/onboarding', 'registration_page', true);
  getPublic('/schools/', 'schools_page', true);

  const exploreUntil = Number(state.signupAt || Date.now() + 90000);
  while (!gate().stop && Date.now() < exploreUntil) {
    getPublic('/', 'homepage', false);
    getPublic('/onboarding', 'registration_page', false);
    sleep(4 + Math.random() * 4);
  }

  state = gate();
  while (!state.stop && Date.now() < Number(state.signupAt || 0)) {
    sleep(0.01);
    state = gate();
  }
  if (state.stop) return;

  const signupStart = Date.now();
  const otp = http.post(`${BASE}/auth/request-signup-otp`, JSON.stringify({ email: user.email }), {
    headers: authHeaders(user),
    tags: { name: 'request_signup_otp' },
    timeout: '30s',
  });
  const otpBody = parsed(otp);
  const otpOk = (otp.status === 200 || otp.status === 201) && !!otpBody?.testCode;
  signupLatency.add(elapsed(otp));
  signupFailures.add(!otpOk);
  sample({
    kind: 'signup',
    endpoint: 'request_signup_otp',
    vu: __VU,
    status: otp.status,
    ok: otpOk,
    ms: elapsed(otp),
    burst: true,
    error: otp.error || null,
  });
  if (!otpOk) return;

  const verify = http.post(
    `${BASE}/auth/verify-signup-otp`,
    JSON.stringify({ email: user.email, code: otpBody.testCode }),
    { headers: authHeaders(user), tags: { name: 'verify_signup_otp' }, timeout: '30s' },
  );
  const verifyBody = parsed(verify);
  const verifyOk = !!verifyBody?.ticket;
  signupLatency.add(elapsed(verify));
  signupFailures.add(!verifyOk);
  sample({
    kind: 'signup',
    endpoint: 'verify_signup_otp',
    vu: __VU,
    status: verify.status,
    ok: verifyOk,
    ms: elapsed(verify),
    burst: false,
    error: verify.error || null,
  });
  if (!verifyOk) return;

  const finish = http.post(
    `${BASE}/auth/finish-signup`,
    JSON.stringify({ ticket: verifyBody.ticket, name: user.name, password: user.password }),
    { headers: authHeaders(user), tags: { name: 'finish_signup' }, timeout: '60s' },
  );
  const finishBody = parsed(finish);
  const finishOk = !!finishBody?.accessToken;
  signupLatency.add(elapsed(finish));
  signupFailures.add(!finishOk);
  sample({
    kind: 'signup',
    endpoint: 'finish_signup',
    vu: __VU,
    status: finish.status,
    ok: finishOk,
    ms: elapsed(finish),
    burst: false,
    error: finish.error || null,
  });
  if (!finishOk) return;

  const onboardPayload = {
    name: user.name,
    role: 'STUDENT',
    gradeLevel: user.gradeLevel,
    schoolName: user.schoolName,
  };
  if (user.stream) onboardPayload.stream = user.stream;
  const onboard = http.post(`${BASE}/onboarding/complete`, JSON.stringify(onboardPayload), {
    headers: authHeaders(user, { Authorization: `Bearer ${finishBody.accessToken}` }),
    tags: { name: 'onboarding_complete' },
    timeout: '30s',
  });
  const onboardOk = onboard.status === 200 || onboard.status === 201;
  signupLatency.add(elapsed(onboard));
  signupFailures.add(!onboardOk);
  sample({
    kind: 'signup',
    endpoint: 'onboarding_complete',
    vu: __VU,
    status: onboard.status,
    ok: onboardOk,
    ms: elapsed(onboard),
    burst: false,
    error: onboard.error || null,
  });
  if (!onboardOk) return;

  const me = http.get(`${BASE}/users/me`, {
    headers: authHeaders(user, { Authorization: `Bearer ${finishBody.accessToken}` }),
    tags: { name: 'users_me' },
    timeout: '20s',
  });
  const meBody = parsed(me);
  const meOk =
    me.status === 200 &&
    String(meBody?.email || '').toLowerCase() === user.email &&
    meBody?.gradeLevel === user.gradeLevel;
  signupFailures.add(!meOk);
  sample({
    kind: 'signup',
    endpoint: 'users_me',
    vu: __VU,
    status: me.status,
    ok: meOk,
    ms: elapsed(me),
    burst: false,
    error: me.error || null,
    userId: meOk ? meBody.id : null,
    processingMs: Date.now() - signupStart,
  });

  const observeUntil = Number(gate().holdUntil || Date.now() + 15 * 60 * 1000);
  while (!gate().stop && Date.now() < observeUntil) {
    getPublic('/', 'homepage', false);
    sleep(8 + Math.random() * 6);
  }
}

export function handleSummary(data) {
  return { [`${__ENV.VISITOR_RUN_DIR}/k6-summary.json`]: JSON.stringify(data, null, 2) };
}
