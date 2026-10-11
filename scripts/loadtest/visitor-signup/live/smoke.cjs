const c = require('./core.cjs');

async function signup(user) {
  const started = Date.now();
  const otp = await c.request(user, null, '/auth/request-signup-otp', {
    method: 'POST',
    body: JSON.stringify({ email: user.email }),
    timeout: 30000,
  });
  if ((otp.status !== 200 && otp.status !== 201) || !otp.data?.testCode) {
    throw new Error(`OTP request failed for ${user.email}: ${otp.status} ${otp.error || JSON.stringify(otp.data)}`);
  }
  const captureMs = otp.ms;
  const verified = await c.request(user, null, '/auth/verify-signup-otp', {
    method: 'POST',
    body: JSON.stringify({ email: user.email, code: otp.data.testCode }),
    timeout: 30000,
  });
  if (!verified.data?.ticket) {
    throw new Error(`Verify failed for ${user.email}: ${verified.status}`);
  }
  const finished = await c.request(user, null, '/auth/finish-signup', {
    method: 'POST',
    body: JSON.stringify({ ticket: verified.data.ticket, name: user.name, password: user.password }),
    timeout: 60000,
  });
  if (!finished.data?.accessToken) {
    throw new Error(`Finish failed for ${user.email}: ${finished.status}`);
  }
  const auth = finished.data;
  const onboard = await c.request(user, auth, '/onboarding/complete', {
    method: 'POST',
    body: JSON.stringify({
      name: user.name,
      role: 'STUDENT',
      gradeLevel: user.gradeLevel,
      schoolName: user.schoolName,
      ...(user.stream ? { stream: user.stream } : {}),
    }),
    timeout: 30000,
  });
  if (onboard.status !== 200 && onboard.status !== 201) {
    throw new Error(`Onboarding failed for ${user.email}: ${onboard.status} ${JSON.stringify(onboard.data)}`);
  }
  const me = await c.request(user, auth, '/users/me', { timeout: 20000 });
  const ok =
    me.status === 200 &&
    String(me.data?.email).toLowerCase() === user.email &&
    me.data?.gradeLevel === user.gradeLevel &&
    me.data?.role === 'STUDENT';
  if (!ok) throw new Error(`Integrity mismatch for ${user.email}: ${me.status} ${me.data?.email} ${me.data?.gradeLevel}`);
  return {
    email: user.email,
    id: me.data.id,
    classLevel: user.classLevel,
    otpMs: otp.ms,
    verifyMs: verified.ms,
    finishMs: finished.ms,
    onboardMs: onboard.ms,
    meMs: me.ms,
    captureMs,
    processingMs: Date.now() - started,
  };
}

async function unsignedStillLimited() {
  const user = {
    email: 'visitor-unsigned-probe@vedora.load',
    deviceId: 'unsigned-probe',
  };
  const attempts = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(`${c.BASE}/auth/request-signup-otp`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Origin: c.WEB,
      },
      body: JSON.stringify({ email: `probe-${i}@example.com` }),
      signal: AbortSignal.timeout(20000),
    });
    attempts.push({ i, status: r.status });
  }
  return {
    attempts,
    saw429: attempts.some((a) => a.status === 429),
  };
}

async function main() {
  c.requireLiveOptIn();
  const m = c.read('manifest.json');
  if (!m.preparedAt) throw new Error('Run prepare first');
  const results = [];
  for (const user of m.smoke) {
    results.push(await signup(user));
    c.write('smoke.json', results);
    console.log(JSON.stringify({ event: 'smoke-signup', email: user.email, id: results.at(-1).id, ms: results.at(-1).processingMs }));
  }
  const throttle = await unsignedStillLimited();
  c.write('smoke-throttle.json', throttle);
  if (results.length !== 5 || results.some((r) => !r.id)) throw new Error('Smoke signups incomplete');
  console.log(JSON.stringify({ event: 'smoke-complete', count: results.length, unsignedSaw429: throttle.saw429 }));
}

module.exports = { signup };
if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
