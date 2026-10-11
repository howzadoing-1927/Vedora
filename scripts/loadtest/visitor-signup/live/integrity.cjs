const c = require('./core.cjs');

function ownedEmails(m) {
  if (!/^vs[a-z0-9]+$/.test(m.runId)) throw new Error('Invalid visitor run id');
  const users = [...m.measured, ...m.smoke, ...m.browsers];
  for (const u of users) {
    if (!c.EMAIL_RE.test(u.email) || !u.email.includes(m.runId)) {
      throw new Error(`Unsafe identity ${u.email}`);
    }
  }
  return users;
}

async function main() {
  c.requireLiveOptIn();
  const m = c.read('manifest.json');
  const users = ownedEmails(m);
  const samples = c.exists('samples.json') ? c.read('samples.json') : [];
  const completions = samples.filter((s) => s.kind === 'signup' && s.endpoint === 'users_me' && s.ok);
  const prisma = await c.db();
  try {
    const emails = users.map((u) => u.email);
    const rows = await prisma.user.findMany({
      where: { email: { in: emails } },
      include: { onboardingSession: true },
    });
    const byEmail = new Map(rows.map((r) => [String(r.email).toLowerCase(), r]));
    const seen = new Map();
    const duplicates = [];
    for (const row of rows) {
      const key = String(row.email).toLowerCase();
      seen.set(key, (seen.get(key) || 0) + 1);
      if (seen.get(key) === 2) duplicates.push(key);
    }
    const checks = users.map((u) => {
      const row = byEmail.get(u.email);
      return {
        email: u.email,
        kind: u.kind,
        found: !!row,
        id: row?.id || null,
        emailMatch: row ? String(row.email).toLowerCase() === u.email : false,
        classMatch: row ? row.gradeLevel === u.gradeLevel : false,
        roleMatch: row ? row.role === 'STUDENT' : false,
        onboardingComplete: !!row?.onboardingSession?.completedAt,
      };
    });
    const mixed = checks.filter((x) => x.found && (!x.emailMatch || !x.classMatch || !x.roleMatch));
    const missingOnboarding = checks.filter((x) => x.found && !x.onboardingComplete);
    const missingAccounts = checks.filter((x) => x.kind === 'measured' && !x.found);
    const out = {
      at: new Date().toISOString(),
      expected: users.length,
      found: rows.length,
      measuredComplete: checks.filter((x) => x.kind === 'measured' && x.found && x.onboardingComplete && x.classMatch).length,
      duplicates: duplicates.length,
      mixedIdentities: mixed.length,
      missingOnboarding: missingOnboarding.length,
      missingMeasuredAccounts: missingAccounts.length,
      sampleCompletions: completions.length,
      checks,
    };
    c.write('integrity.json', out);
    console.log(
      JSON.stringify({
        event: 'integrity',
        found: out.found,
        measuredComplete: out.measuredComplete,
        duplicates: out.duplicates,
        mixed: out.mixedIdentities,
        missingOnboarding: out.missingOnboarding,
        missingMeasured: out.missingMeasuredAccounts,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { ownedEmails };
if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
