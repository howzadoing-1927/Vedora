const c = require('./core.cjs');

function makeRunId() {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return `vs${stamp}${c.crypto.randomBytes(2).toString('hex')}`;
}

function makeUser(runId, n, kind) {
  const classLevel = n % 2 === 0 ? '12' : '10';
  const email = `visitor-${runId}-${n}@vedora.load`;
  if (!c.EMAIL_RE.test(email)) throw new Error(`Generated email failed the exception pattern: ${email}`);
  return {
    n,
    kind,
    email,
    password: `${c.crypto.randomBytes(18).toString('base64url')}!7a`,
    deviceId: `${runId}-device-${n}`,
    name: kind === 'measured' ? `Visitor ${n}` : `Visitor ${kind} ${n}`,
    classLevel,
    gradeLevel: `CLASS_${classLevel}`,
    schoolName: 'Disposable load-test account',
    stream: classLevel === '12' ? 'PCM' : null,
  };
}

function buildIdentities(runId) {
  const measured = Array.from({ length: 1000 }, (_, i) => makeUser(runId, i + 1, 'measured'));
  const smoke = Array.from({ length: 5 }, (_, i) => makeUser(runId, 1001 + i, 'smoke'));
  const browsers = Array.from({ length: 2 }, (_, i) => makeUser(runId, 1006 + i, 'browser'));
  const class10 = measured.filter((u) => u.classLevel === '10').length;
  const class12 = measured.filter((u) => u.classLevel === '12').length;
  if (class10 !== 500 || class12 !== 500) throw new Error('Measured identities must be 500 Class 10 and 500 Class 12');
  return { measured, smoke, browsers };
}

module.exports = { makeRunId, makeUser, buildIdentities };
