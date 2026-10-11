const c = require('./core.cjs');
const { ownedEmails } = require('./integrity.cjs');
const { removeSecret } = require('./secret.cjs');

async function main() {
  if (process.env.ALLOW_LIVE_VISITOR_CLEANUP !== '1') {
    throw new Error('Explicit cleanup opt-in required');
  }
  const m = c.read('manifest.json');
  if (m.cleanedAt) throw new Error('Already cleaned');
  if (!c.exists('integrity.json')) throw new Error('Record integrity results before cleanup');
  const users = ownedEmails(m);
  const emails = users.map((u) => u.email);
  const prisma = await c.db();
  let summary;
  try {
    const actual = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, email: true } });
    for (const row of actual) {
      const expected = users.find((u) => u.email === String(row.email).toLowerCase());
      if (!expected) throw new Error(`Refusing to delete unexpected account ${row.email}`);
    }
    const ids = actual.map((r) => r.id);
    const deletedUsers = ids.length
      ? await prisma.user.deleteMany({ where: { id: { in: ids } } })
      : { count: 0 };
    summary = {
      at: new Date().toISOString(),
      expectedEmails: emails.length,
      found: actual.length,
      usersDeleted: deletedUsers.count,
      remaining: await prisma.user.count({ where: { email: { in: emails } } }),
    };
    if (summary.remaining) throw new Error('Test-owned accounts remain after delete');
    c.write('cleanup-data.json', summary);
  } finally {
    await prisma.$disconnect();
  }

  if (process.env.VISITOR_REMOVE_SECRET !== '0') {
    await removeSecret();
    summary.secretRemoved = true;
  }

  try {
    await c.az([
      'postgres',
      'flexible-server',
      'firewall-rule',
      'delete',
      '--resource-group',
      c.RG,
      '--server-name',
      c.PG_SERVER,
      '--name',
      c.FIREWALL_RULE,
      '--yes',
    ]);
  } catch (e) {
    if (!/not found|does not exist/i.test(e.message)) throw e;
  }
  const after = await c.az([
    'postgres',
    'flexible-server',
    'firewall-rule',
    'list',
    '--resource-group',
    c.RG,
    '--server-name',
    c.PG_SERVER,
  ]);
  if (after.some((r) => r.name === c.FIREWALL_RULE)) throw new Error('Temporary firewall rule remains');
  summary.temporaryFirewallRuleRemoved = true;

  const { spawnSync } = require('node:child_process');
  const cooldown = spawnSync('bash', [c.path.join(c.ROOT, 'scripts/loadtest/scale-backend.sh'), '1'], {
    encoding: 'utf8',
  });
  summary.scaleRestore = { status: cooldown.status, output: (cooldown.stdout || cooldown.stderr || '').slice(-500) };

  c.write('cleanup.json', summary);
  m.cleanedAt = summary.at;
  for (const u of [...m.measured, ...m.smoke, ...m.browsers]) {
    delete u.password;
    delete u.deviceId;
  }
  c.write('manifest.json', m);
  c.fs.rmSync(c.path.join(c.requireDir(), 'signup-secret.txt'), { force: true });
  console.log(JSON.stringify(summary));
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
