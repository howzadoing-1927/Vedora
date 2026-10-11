const c = require('./core.cjs');

async function envNames() {
  const app = await c.az(['containerapp', 'show', '-g', c.RG, '-n', c.BACKEND_APP]);
  return (app.properties.template.containers[0].env || []).map((e) => e.name);
}

async function setSecret(value) {
  await c.az(
    [
      'containerapp',
      'secret',
      'set',
      '-n',
      c.BACKEND_APP,
      '-g',
      c.RG,
      '--secrets',
      `loadtest-signup-secret=${value}`,
    ],
    120000,
  );
  const names = await envNames();
  if (!names.includes('LOADTEST_SIGNUP_SECRET')) {
    await c.az(
      [
        'containerapp',
        'update',
        '-n',
        c.BACKEND_APP,
        '-g',
        c.RG,
        '--set-env-vars',
        'LOADTEST_SIGNUP_SECRET=secretref:loadtest-signup-secret',
      ],
      180000,
    );
  }
}

async function removeSecret() {
  const names = await envNames();
  if (names.includes('LOADTEST_SIGNUP_SECRET')) {
    await c.az(
      [
        'containerapp',
        'update',
        '-n',
        c.BACKEND_APP,
        '-g',
        c.RG,
        '--remove-env-vars',
        'LOADTEST_SIGNUP_SECRET',
      ],
      180000,
    );
  }
  try {
    await c.az([
      'containerapp',
      'secret',
      'remove',
      '-n',
      c.BACKEND_APP,
      '-g',
      c.RG,
      '--secret-names',
      'loadtest-signup-secret',
    ]);
  } catch (e) {
    if (!/not found|does not exist/i.test(e.message)) throw e;
  }
}

async function waitHealthy() {
  for (let i = 0; i < 36; i++) {
    const r = await c.request({ deviceId: 'visitor-health', email: 'visitor-health-1@vedora.load' }, null, '/health/ready', {
      headers: { 'X-Vedora-Loadtest': '', 'X-Vedora-Loadtest-Email': '' },
    });
    if (r.status === 200) return r;
    await c.delay(5000);
  }
  throw new Error('Backend readiness did not return 200 after secret change');
}

async function main() {
  c.requireLiveOptIn();
  const action = process.argv[2];
  if (action === 'set') {
    const value = c.crypto.randomBytes(32).toString('hex');
    c.fs.mkdirSync(c.requireDir(), { recursive: true, mode: 0o700 });
    c.fs.writeFileSync(c.path.join(c.requireDir(), 'signup-secret.txt'), value, { mode: 0o600 });
    process.env.LOADTEST_SIGNUP_SECRET = value;
    await setSecret(value);
    await waitHealthy();
    console.log(JSON.stringify({ event: 'secret-set', bytes: value.length }));
    return;
  }
  if (action === 'remove') {
    await removeSecret();
    await waitHealthy();
    const secretFile = c.path.join(c.requireDir(), 'signup-secret.txt');
    c.fs.rmSync(secretFile, { force: true });
    console.log(JSON.stringify({ event: 'secret-removed' }));
    return;
  }
  throw new Error('Use set or remove');
}

module.exports = { setSecret, removeSecret, waitHealthy };
if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
