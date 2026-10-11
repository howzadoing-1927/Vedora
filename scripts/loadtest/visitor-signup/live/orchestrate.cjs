const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const ROOT = path.resolve(__dirname, '../../../..');
const LIVE = __dirname;

function run(file, extraEnv = {}) {
  const result = spawnSync(process.execPath, [path.join(LIVE, file)], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) throw new Error(`${file} failed with status ${result.status}`);
}

function bash(command) {
  const result = spawnSync('bash', ['-lc', command], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (result.status !== 0) throw new Error(`${command} failed with status ${result.status}`);
}

async function waitGithub(runId, label) {
  for (let i = 0; i < 60; i++) {
    const r = spawnSync(
      'gh',
      ['run', 'view', String(runId), '--repo', 'howzadoing-1927/matheomycopy', '--json', 'status,conclusion'],
      { encoding: 'utf8' },
    );
    const data = JSON.parse(r.stdout || '{}');
    console.log(JSON.stringify({ event: 'wait-github', label, runId, ...data }));
    if (data.status === 'completed') return data;
    await new Promise((resolve) => setTimeout(resolve, 20000));
  }
  throw new Error(`Timed out waiting for GitHub run ${runId}`);
}

async function main() {
  if (process.env.ALLOW_LIVE_VISITOR_SIGNUP !== '1') {
    throw new Error('Set ALLOW_LIVE_VISITOR_SIGNUP=1');
  }
  const dir = process.env.VISITOR_RUN_DIR || path.join(os.tmpdir(), `vedora-visitor-signup-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  process.env.VISITOR_RUN_DIR = dir;
  console.log(JSON.stringify({ event: 'run-dir', dir }));

  const deploy = await waitGithub(38107588118, 'azure-deploy');
  if (deploy.conclusion !== 'success') {
    throw new Error(`Deploy run 38107588118 did not succeed (${deploy.conclusion})`);
  }
  const isolated = await waitGithub(38105561327, 'isolated-loadtest');
  console.log(JSON.stringify({ event: 'isolated-cleanup-status', ...isolated }));

  console.log(JSON.stringify({ event: 'phase', name: 'prepare' }));
  run('prepare.cjs');
  const secretSet = spawnSync(process.execPath, [path.join(LIVE, 'secret.cjs'), 'set'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  if (secretSet.status !== 0) throw new Error('secret set failed');
  bash('bash scripts/loadtest/scale-backend.sh 5');
  console.log(JSON.stringify({ event: 'phase', name: 'validate' }));
  run('smoke.cjs');
  const pwInstall = spawnSync('npx', ['--yes', 'playwright', 'install', 'chromium'], {
    cwd: path.join(ROOT, 'scripts/loadtest/visitor-signup'),
    stdio: 'inherit',
    env: process.env,
  });
  if (pwInstall.status !== 0) {
    spawnSync('npm', ['install', 'playwright@1.64.0', '--no-save'], {
      cwd: path.join(ROOT, 'scripts/loadtest/visitor-signup'),
      stdio: 'inherit',
    });
    spawnSync('npx', ['playwright', 'install', 'chromium'], {
      cwd: path.join(ROOT, 'scripts/loadtest/visitor-signup'),
      stdio: 'inherit',
    });
  }
  spawnSync(process.execPath, [path.join(LIVE, 'browsers.cjs'), 'lab'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  console.log(JSON.stringify({ event: 'phase', name: 'test-1000' }));
  run('run.cjs');
  run('integrity.cjs');
  run('report.cjs');
  console.log(JSON.stringify({ event: 'phase', name: 'cleanup' }));
  const cleanup = spawnSync(process.execPath, [path.join(LIVE, 'cleanup.cjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ALLOW_LIVE_VISITOR_CLEANUP: '1' },
  });
  if (cleanup.status !== 0) throw new Error('cleanup failed');
  run('report.cjs');
  console.log(JSON.stringify({ event: 'done', dir }));
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exitCode = 1;
});
