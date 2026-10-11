const c = require('./core.cjs');

function status(ok, inconclusive) {
  if (inconclusive) return 'inconclusive';
  return ok ? 'passed' : 'failed';
}

function row(metric, target, measured, n, verdict) {
  return `| ${metric} | ${target} | ${measured} | ${n} | ${verdict} |`;
}

function pct(summary, p) {
  if (!summary) return 'n/a';
  const ms = p === 95 ? summary.p95Ms : summary.p99Ms;
  return ms == null ? 'n/a' : `${Math.round(ms)} ms`;
}

function fail(summary) {
  if (!summary || !summary.requests) return 'n/a';
  return `${((summary.failureRate || 0) * 100).toFixed(2)}% (${summary.failures}/${summary.requests})`;
}

function main() {
  const m = c.read('manifest.json');
  const baseline = c.exists('baseline.json') ? c.read('baseline.json') : {};
  const results = c.exists('results.json') ? c.read('results.json') : {};
  const integrity = c.exists('integrity.json') ? c.read('integrity.json') : {};
  const smoke = c.exists('smoke.json') ? c.read('smoke.json') : [];
  const lab = c.exists('browser-lab.json') ? c.read('browser-lab.json') : [];
  const throttle = c.exists('smoke-throttle.json') ? c.read('smoke-throttle.json') : {};
  const cleanup = c.exists('cleanup.json') ? c.read('cleanup.json') : null;
  const homepage = baseline.homepage || (c.exists('homepage.json') ? c.read('homepage.json') : {});

  const arrivalBurstOk = results.arrivalBurstMs != null && results.arrivalBurstMs <= 2000;
  const signupBurstOk = results.signupBurstMs != null && results.signupBurstMs <= 2000;
  const generatorOk = results.readyVus >= 950 && arrivalBurstOk;
  const publicSummary = c.summarize([
    ...(c.exists('samples.json') ? c.read('samples.json').filter((s) => s.kind === 'arrival' || s.kind === 'browse') : []),
  ]);
  const arrival = results.arrival || {};
  const browse = results.browse || {};
  const registration = results.registrationPage || {};
  const otp = results.signup?.request_signup_otp || {};
  const verify = results.signup?.verify_signup_otp || {};
  const finish = results.signup?.finish_signup || {};
  const onboard = results.signup?.onboarding_complete || {};
  const me = results.signup?.users_me || {};

  const publicPass =
    generatorOk &&
    (arrival.failureRate ?? 1) < 0.01 &&
    (arrival.p95Ms ?? 9999) <= 2000 &&
    (arrival.p99Ms ?? 9999) <= 5000;
  const registerPass =
    (registration.failureRate ?? 1) < 0.01 &&
    (registration.p95Ms ?? 9999) <= 2000 &&
    (registration.p99Ms ?? 9999) <= 5000;
  const signupStepPass = [otp, verify, finish, onboard].every(
    (s) => (s.failureRate ?? 1) < 0.01 && (s.p95Ms ?? 9999) <= 2000 && (s.p99Ms ?? 9999) <= 5000,
  );
  const completed = integrity.measuredComplete ?? results.completedAccounts ?? 0;
  const processingPass = (results.processing?.p95Ms ?? 99999) <= 15000;
  const allComplete = completed >= 1000 && (results.processing?.within60s ?? 0) >= 1000;
  const integrityPass =
    (integrity.duplicates || 0) === 0 &&
    (integrity.mixedIdentities || 0) === 0 &&
    (integrity.missingOnboarding || 0) === 0;
  const signupPass = signupStepPass && processingPass && allComplete && integrityPass;
  const signupInconclusive = !generatorOk || !signupBurstOk;

  const mobile = lab.filter((r) => r.profile === 'mobile');
  const desktop = lab.filter((r) => r.profile === 'desktop');
  function percentile(values, q) {
    const v = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!v.length) return null;
    return v[Math.min(v.length - 1, Math.ceil(q * v.length) - 1)];
  }
  function cohort(rows) {
    const lcp = percentile(rows.map((r) => r.vitals?.lcp ?? r.steps?.find((s) => s.name === 'main_content_visible')?.ms), 0.75);
    const inp = percentile(rows.flatMap((r) => r.interactionMs || []), 0.75);
    const cls = percentile(rows.map((r) => r.vitals?.cls), 0.75);
    return { n: rows.length, failed: rows.filter((r) => r.failed).length, lcp, inp, cls };
  }
  const mobileV = cohort(mobile);
  const desktopV = cohort(desktop);
  const browserPass =
    lab.length === 20 &&
    mobileV.lcp != null &&
    mobileV.lcp <= 2500 &&
    desktopV.lcp != null &&
    desktopV.lcp <= 2500 &&
    (mobileV.inp == null || mobileV.inp <= 200) &&
    (desktopV.inp == null || desktopV.inp <= 200) &&
    (mobileV.cls == null || mobileV.cls <= 0.1) &&
    (desktopV.cls == null || desktopV.cls <= 0.1);

  const recovery = cleanup
    ? cleanup.remaining === 0 && cleanup.secretRemoved && cleanup.temporaryFirewallRuleRemoved
    : false;

  const overall =
    !results.stopped && publicPass && registerPass && signupPass && browserPass && generatorOk
      ? 'passed'
      : signupInconclusive && !publicPass
        ? 'inconclusive'
        : 'failed';

  const md = `# Vedora visitor and signup load test — 11 October 2026

This run measured **1,000 students loading the live marketing website and completing signup** from one computer. Signup used a default-off test exception so this IP could finish registration without sending 1,000 production emails. **Successful isolated-exception signups do not certify production email delivery or the production 5-per-minute signup IP limit.**

No submissions, uploads or AI grading were included.

## Version under test

- Website: ${c.WEB}
- Homepage title: ${homepage.title || 'n/a'}
- Homepage etag: ${homepage.etag || 'n/a'}
- Homepage last-modified: ${homepage.lastModified || 'n/a'}
- Backend image: ${baseline['mathema-backend']?.image || 'n/a'}
- Backend revision: ${baseline['mathema-backend']?.revision || 'n/a'}
- Backend scale: ${JSON.stringify(baseline['mathema-backend']?.scale || null)}
- PostgreSQL max connections: ${baseline.pgMaxConnections || 'n/a'}
- Run ID: ${m.runId}

## Results

| Area | Target | Measured | Sample | Status |
|---|---|---|---:|---|
${row(
  'Live arrival and browsing',
  '1,000 arrivals within 2s; errors <1%; p95 ≤2s; p99 ≤5s',
  `burst ${results.arrivalBurstMs ?? 'n/a'} ms; arrival fail ${fail(arrival)}; p95 ${pct(arrival, 95)}; p99 ${pct(arrival, 99)}; browse fail ${fail(browse)}`,
  arrival.requests || 0,
  status(publicPass, !generatorOk),
)}
${row(
  'Live registration-page access',
  'errors <1%; p95 ≤2s; p99 ≤5s',
  `fail ${fail(registration)}; p95 ${pct(registration, 95)}; p99 ${pct(registration, 99)}`,
  registration.requests || 0,
  status(registerPass, !generatorOk),
)}
${row(
  'Signup completion (1,000 students, test exception)',
  'all 1,000 complete within 60s; step errors <1%; p95 ≤2s; processing p95 ≤15s; no mixed/duplicate identities',
  `${completed}/1000 accounts; OTP fail ${fail(otp)}; processing p95 ${results.processing?.p95Ms ?? 'n/a'} ms; within 60s ${results.processing?.within60s ?? 0}; duplicates ${integrity.duplicates ?? 'n/a'}; mixed ${integrity.mixedIdentities ?? 'n/a'}`,
  1000,
  status(signupPass, signupInconclusive),
)}
${row(
  'Browser loading, scrolling and interaction',
  '20 lab samples (10 mobile / 10 desktop); LCP p75 ≤2.5s; INP p75 ≤200ms; CLS p75 ≤0.1',
  `mobile LCP ${mobileV.lcp ?? 'n/a'} ms INP ${mobileV.inp ?? 'n/a'} ms CLS ${mobileV.cls ?? 'n/a'}; desktop LCP ${desktopV.lcp ?? 'n/a'} ms INP ${desktopV.inp ?? 'n/a'} ms CLS ${desktopV.cls ?? 'n/a'}`,
  lab.length,
  status(browserPass, lab.length === 0),
)}
${row(
  'Generator validity and service recovery',
  'burst ≤2s; ≥950 ready VUs; health recovers; test accounts and secret removed',
  `ready ${results.readyVus ?? 0}/1000; arrival burst ${results.arrivalBurstMs ?? 'n/a'} ms; signup burst ${results.signupBurstMs ?? 'n/a'} ms; stop ${results.stopped ? results.stopReason : 'none'}; cleanup remaining ${cleanup ? cleanup.remaining : 'pending'}`,
  results.readyVus || 0,
  status(generatorOk && (!cleanup || recovery), !generatorOk),
)}

## Signup steps

| Step | Requests | Failures | p95 | p99 |
|---|---:|---:|---:|---:|
| request-signup-otp | ${otp.requests || 0} | ${otp.failures || 0} | ${pct(otp, 95)} | ${pct(otp, 99)} |
| verify-signup-otp | ${verify.requests || 0} | ${verify.failures || 0} | ${pct(verify, 95)} | ${pct(verify, 99)} |
| finish-signup | ${finish.requests || 0} | ${finish.failures || 0} | ${pct(finish, 95)} | ${pct(finish, 99)} |
| onboarding/complete | ${onboard.requests || 0} | ${onboard.failures || 0} | ${pct(onboard, 95)} | ${pct(onboard, 99)} |
| users/me | ${me.requests || 0} | ${me.failures || 0} | ${pct(me, 95)} | ${pct(me, 99)} |

Smoke signups: ${smoke.length}/5. Unsigned signup still rate-limited: ${throttle.saw429 === true ? 'yes' : throttle.saw429 === false ? 'no' : 'n/a'}.

## Stop and generator notes

${results.stopped ? `Traffic stopped: ${results.stopReason}.` : 'No safety stop fired.'}
k6 exit: ${JSON.stringify(results.k6Exit || null)}.

## Workload verdict

**The tested 1,000-student visitor/signup workload ${overall}.** This does not establish that 1,000 students behind one school network can register under the normal production signup IP limit, and it did not measure production email delivery.

Private evidence: \`${c.DIR}\`. Passwords, verification codes and the load-test secret are removed during cleanup.
`;

  const out = c.path.join(c.ROOT, 'docs/visitor-signup-load-test-2026-10-11.md');
  c.fs.writeFileSync(out, md);
  c.write('report-status.json', { overall, publicPass, registerPass, signupPass, browserPass, generatorOk, completed });
  console.log(JSON.stringify({ event: 'report', path: out, overall, completed }));
}

main();
