const c = require('./core.cjs');
const http = require('node:http');
const os = require('node:os');
const { spawn } = require('node:child_process');
const browsers = require('./browsers.cjs');

function secretValue() {
  return c.fs.readFileSync(c.path.join(c.requireDir(), 'signup-secret.txt'), 'utf8').trim();
}

async function main() {
  c.requireLiveOptIn();
  const m = c.read('manifest.json');
  if (!m.preparedAt) throw new Error('Run prepare first');
  if (!c.exists('signup-secret.txt')) throw new Error('Set the load-test signup secret first');
  if (c.exists('results.json') && process.env.VISITOR_RERUN !== '1') {
    throw new Error('Run already has results.json');
  }
  process.env.LOADTEST_SIGNUP_SECRET = secretValue();
  const baseline = c.read('baseline.json');
  const pgMax = Number(baseline.pgMaxConnections || 50);
  const samples = [];
  const ticks = [];
  const cloud = [];
  const ready = new Set();
  let stopped = false;
  let reason = null;
  let phase = 'spawn';
  let arrivalAt = 0;
  let signupAt = 0;
  let holdUntil = 0;
  let healthFailures = 0;
  let errorSince = null;
  let slowSince = null;
  let child = null;
  let prisma = null;
  const log = c.fs.createWriteStream(c.path.join(c.DIR, 'request-samples.ndjson'), { flags: 'a', mode: 0o600 });

  function stop(why) {
    if (stopped) return;
    stopped = true;
    reason = why;
    console.log(`SAFETY STOP: ${why}`);
    c.write('stop.json', { at: new Date().toISOString(), reason });
    child?.kill('SIGINT');
  }

  function saveSamples() {
    c.write('samples-summary.json', {
      count: samples.length,
      arrival: c.summarize(samples.filter((s) => s.kind === 'arrival')),
      browse: c.summarize(samples.filter((s) => s.kind === 'browse')),
      signup: Object.fromEntries(
        [...new Set(samples.filter((s) => s.kind === 'signup').map((s) => s.endpoint))].map((endpoint) => [
          endpoint,
          c.summarize(samples.filter((s) => s.kind === 'signup' && s.endpoint === endpoint)),
        ]),
      ),
    });
  }

  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/gate') {
      res.end(JSON.stringify({ stop: stopped, phase, arrivalAt, signupAt, holdUntil, ready: ready.size }));
      return;
    }
    if (req.url === '/ready' && req.method === 'POST') {
      let body = '';
      req.on('data', (x) => {
        body += x;
        if (body.length > 256) req.destroy();
      });
      req.on('end', () => {
        try {
          const row = JSON.parse(body);
          if (Number.isInteger(row.vu) && row.vu >= 1 && row.vu <= 1000) ready.add(row.vu);
          if (phase === 'spawn' && ready.size >= 1000) openArrival();
          res.end('{}');
        } catch {
          res.statusCode = 400;
          res.end('{}');
        }
      });
      return;
    }
    if (req.url === '/sample' && req.method === 'POST') {
      let body = '';
      req.on('data', (x) => {
        body += x;
        if (body.length > 8192) req.destroy();
      });
      req.on('end', () => {
        try {
          const row = JSON.parse(body);
          if (!['arrival', 'browse', 'signup'].includes(row.kind) || !Number.isInteger(row.vu)) throw new Error('bad');
          row.at = Date.now();
          row.phase = phase;
          samples.push(row);
          log.write(`${JSON.stringify(row)}\n`);
          res.end('{}');
        } catch {
          res.statusCode = 400;
          res.end('{}');
        }
      });
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  });

  function openArrival() {
    if (phase !== 'spawn') return;
    arrivalAt = Date.now() + 400;
    signupAt = arrivalAt + 90_000;
    holdUntil = arrivalAt + 15 * 60_000;
    phase = 'arrival';
    console.log(JSON.stringify({ event: 'arrival-armed', ready: ready.size, arrivalAt, signupAt, holdUntil }));
  }

  prisma = await c.db();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const controlUrl = `http://127.0.0.1:${server.address().port}`;

  const k6 = c.path.join(c.ROOT, 'artifacts/bin/k6');
  child = spawn(
    k6,
    ['run', '--quiet', c.path.join(__dirname, 'journeys.k6.js')],
    {
      cwd: c.ROOT,
      env: {
        ...process.env,
        VISITOR_RUN_DIR: c.DIR,
        VISITOR_CONTROL_URL: controlUrl,
        LOADTEST_SIGNUP_SECRET: process.env.LOADTEST_SIGNUP_SECRET,
        SPA_BASE_URL: c.WEB,
        BASE_URL: c.BASE,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const childLog = c.fs.createWriteStream(c.path.join(c.DIR, 'k6.log'), { mode: 0o600 });
  child.stdout.pipe(childLog);
  child.stderr.pipe(childLog);
  child.on('error', (e) => stop(e.message));
  const finished = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));

  const spawnWait = setTimeout(() => {
    if (phase === 'spawn') {
      if (ready.size >= 950) openArrival();
      else stop(`Generator ready VUs ${ready.size}/1000 after spawn wait`);
    }
  }, 90000);

  async function monitor() {
    const now = Date.now();
    const recent = samples.filter((r) => now - r.at < 60000);
    const summary = c.summarize(recent);
    if (recent.length >= 20 && summary.failureRate > 0.05) {
      errorSince ??= now;
      if (now - errorSince >= 60000) stop('Failures above 5% for one minute');
    } else errorSince = null;
    if (recent.length >= 50 && summary.p95Ms > 10000) {
      slowSince ??= now;
      if (now - slowSince >= 120000) stop('Response latency above ten seconds for two minutes');
    } else slowSince = null;
    const health = await c.request({ deviceId: 'visitor-health', email: 'visitor-vshealth-1@vedora.load' }, null, '/health/ready');
    if (health.status !== 200) {
      healthFailures += 1;
      if (healthFailures >= 3) stop('Three consecutive readiness check failures');
    } else healthFailures = 0;
    let pg = null;
    try {
      const rows = await prisma.$queryRawUnsafe(
        "SELECT count(*)::int AS connections, count(*) FILTER (WHERE state = 'active')::int AS active FROM pg_stat_activity",
      );
      pg = rows[0];
      if (pg.connections >= pgMax * 0.85) stop(`Database connections ${pg.connections}/${pgMax} reached 85%`);
    } catch (e) {
      pg = { error: e.message.split('\n').at(-1) };
    }
    if (phase === 'arrival' && Date.now() >= signupAt) phase = 'signup';
    if (phase === 'signup' && Date.now() >= signupAt + 60000) phase = 'observe';
    const tick = {
      at: new Date().toISOString(),
      phase,
      ready: ready.size,
      recent: summary,
      healthStatus: health.status,
      healthMs: health.ms,
      pg,
      hostCpuPercent: os.loadavg()[0],
      freeMemoryBytes: os.freemem(),
    };
    ticks.push(tick);
    saveSamples();
    c.write('ticks.json', ticks);
    console.log(JSON.stringify({ event: 'progress', ...tick }));
  }

  async function cloudMetrics() {
    const end = new Date();
    const begin = new Date(end.getTime() - 5 * 60000);
    const item = { at: end.toISOString() };
    try {
      item.backend = await c.az([
        'monitor',
        'metrics',
        'list',
        '--resource',
        `/subscriptions/${c.SUB}/resourceGroups/${c.RG}/providers/Microsoft.App/containerApps/${c.BACKEND_APP}`,
        '--metric',
        'UsageNanoCores',
        'WorkingSetBytes',
        'Replicas',
        'RestartCount',
        '--interval',
        'PT1M',
        '--start-time',
        begin.toISOString(),
        '--end-time',
        end.toISOString(),
        '--aggregation',
        'Average',
      ]);
    } catch (e) {
      item.backend = { error: e.message.slice(0, 300) };
    }
    cloud.push(item);
    c.write('cloud-metrics.json', cloud);
  }

  let monitoring = false;
  const timer = setInterval(async () => {
    if (monitoring) return;
    monitoring = true;
    try {
      await monitor();
    } catch (e) {
      console.log('Monitor error: ' + e.message);
    } finally {
      monitoring = false;
    }
  }, 15000);

  const browserKick = (async () => {
    while (!stopped && (!signupAt || Date.now() < signupAt - 5000)) await c.delay(250);
    if (stopped) return [];
    console.log(JSON.stringify({ event: 'browser-signup-start' }));
    try {
      return await browsers.runSignup(m.browsers, process.env.LOADTEST_SIGNUP_SECRET);
    } catch (e) {
      c.write('browser-signup-error.json', { error: e.message });
      return [{ failed: true, errors: [{ message: e.message }] }];
    }
  })();

  try {
    while (!stopped && (!holdUntil || Date.now() < holdUntil + 30000) && child.exitCode == null) {
      await c.delay(1000);
      if (phase === 'spawn' && ready.size >= 1000) openArrival();
    }
    if (!stopped) child.kill('SIGINT');
    const exit = await finished;
    c.write('k6-exit.json', exit);
    await monitor();
    await cloudMetrics();
    const browserReports = await browserKick;
    const arrival = samples.filter((s) => s.kind === 'arrival');
    const arrivalTimes = arrival.map((s) => s.at).sort((a, b) => a - b);
    const burstMs = arrivalTimes.length ? arrivalTimes[arrivalTimes.length - 1] - arrivalTimes[0] : null;
    const signupStarts = samples.filter((s) => s.kind === 'signup' && s.endpoint === 'request_signup_otp');
    const signupBurst = signupStarts.length
      ? Math.max(...signupStarts.map((s) => s.at)) - Math.min(...signupStarts.map((s) => s.at))
      : null;
    const completions = samples.filter((s) => s.kind === 'signup' && s.endpoint === 'users_me' && s.ok);
    const result = {
      runId: m.runId,
      stopped,
      stopReason: reason,
      readyVus: ready.size,
      arrivalBurstMs: burstMs,
      signupBurstMs: signupBurst,
      arrival: c.summarize(arrival),
      browse: c.summarize(samples.filter((s) => s.kind === 'browse')),
      registrationPage: c.summarize(samples.filter((s) => s.endpoint === 'registration_page')),
      signup: Object.fromEntries(
        [...new Set(samples.filter((s) => s.kind === 'signup').map((s) => s.endpoint))].map((endpoint) => [
          endpoint,
          c.summarize(samples.filter((s) => s.kind === 'signup' && s.endpoint === endpoint)),
        ]),
      ),
      completedAccounts: completions.length,
      processing: {
        p95Ms: c.quantile(completions.map((s) => s.processingMs).filter(Number.isFinite), 0.95),
        within60s: completions.filter((s) => s.processingMs <= 60000).length,
      },
      browserSignup: browserReports,
      ticks,
      k6Exit: exit,
    };
    c.write('results.json', result);
    c.write('samples.json', samples);
    console.log(JSON.stringify({ event: 'run-complete', stopped, reason, ready: ready.size, completed: completions.length, arrivalBurstMs: burstMs, signupBurstMs: signupBurst }));
  } finally {
    clearTimeout(spawnWait);
    clearInterval(timer);
    child?.kill('SIGINT');
    server.close();
    log.end();
    await prisma.$disconnect();
  }
}

process.on('SIGINT', () => process.exit(1));
main().catch((e) => {
  console.error(e.stack || e.message);
  process.exitCode = 1;
});
