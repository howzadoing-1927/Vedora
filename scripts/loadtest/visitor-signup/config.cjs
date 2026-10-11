const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const LIVE = 'https://www.vedoraai.tech';
const RUN_PATTERN = /^vlt-[0-9]{12}-[a-f0-9]{6}$/;
function assertRun(run) {
  if (!RUN_PATTERN.test(run)) throw new Error('Invalid isolated run identifier');
  return run;
}
function signature(secret, session) {
  return crypto.createHmac('sha256', secret).update(session).digest('hex');
}
function validateTargets(config) {
  assertRun(config.runId);
  if (config.liveUrl !== LIVE) throw new Error('Live target must be the approved Vedora website');
  for (const key of ['apiUrl', 'testWebUrl']) {
    const u = new URL(config[key]);
    if (u.protocol !== 'https:' || !u.hostname.startsWith(config.runId + '-') ||
        !u.hostname.endsWith('.azurecontainerapps.io') || u.username || u.password) {
      throw new Error(`${key} must belong to this isolated Container Apps run`);
    }
  }
  if (config.testWebUrl === config.apiUrl) throw new Error('Frontend and API must be distinct');
  if (!Number.isInteger(config.count) || config.count < 1 || config.count > 1000 ||
      !Number.isInteger(config.browserCount) || config.browserCount < 0 || config.browserCount > 20 ||
      config.browserCount > config.count) throw new Error('Invalid cohort count');
  if (config.budgetInr !== 2000 || config.stopInr !== 1600) throw new Error('Unapproved spending limits');
  return config;
}
function identities(config, secret) {
  validateTargets(config);
  return Array.from({ length: config.count }, (_, i) => {
    const session = `${config.runId}:${i + 1}`;
    return { session, signature: signature(secret, session), index: i + 1,
      email: `${config.runId}.${String(i + 1).padStart(4, '0')}@signup.vedora.test`,
      name: `Visitor test ${i + 1}`, password: crypto.randomBytes(20).toString('base64url') + '!aA9',
      gradeLevel: i % 2 ? 'CLASS_12' : 'CLASS_10', browser: i < config.browserCount };
  });
}
function privateJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}
function unwrap(value) { return value?.data ?? value; }
module.exports = { LIVE, RUN_PATTERN, assertRun, signature, validateTargets, identities, privateJson, unwrap };
