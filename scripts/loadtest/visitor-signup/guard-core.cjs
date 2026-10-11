const crypto = require('node:crypto');
const { assertRun, signature } = require('./config.cjs');
const SIGNUP_PATH = /^\/api\/v1\/auth\/(request-signup-otp|verify-signup-otp|finish-signup)\/?$/;
function isolatedEnvironment(env) {
  assertRun(env.LOADTEST_RUN_ID);
  if (env.LOADTEST_ISOLATED !== 'true' ||
      env.LOADTEST_RESOURCE_GROUP !== `matheo-loadtest-${env.LOADTEST_RUN_ID}` ||
      (env.LOADTEST_SECRET || '').length < 48) throw new Error('Test guard requires an isolated deployment');
  const db = new URL(env.DATABASE_URL);
  if (db.hostname !== `${env.LOADTEST_RUN_ID}-pg.postgres.database.azure.com` ||
      db.pathname !== '/visitor_signup') throw new Error('Test guard refuses a non-test database');
  if (env.AZURE_COMMUNICATION_CONNECTION_STRING || env.COMMUNICATION_SERVICES_CONNECTION_STRING ||
      env.SMTP_HOST !== '10.87.1.4' || env.SMTP_PORT !== '1025') {
    throw new Error('Test guard requires the private capture mailbox');
  }
  return env;
}
function trackerOverride(req, env) {
  const route = String(req.originalUrl || req.url || '').split('?')[0];
  if (req.method !== 'POST' || !SIGNUP_PATH.test(route)) return null;
  const session = req.headers?.['x-vedora-load-session'];
  const received = req.headers?.['x-vedora-load-signature'];
  if (typeof session !== 'string' || typeof received !== 'string' || !/^[a-f0-9]{64}$/.test(received)) return null;
  const match = session.match(/^(.+):(\d+)$/);
  if (!match || match[1] !== env.LOADTEST_RUN_ID || Number(match[2]) < 1 || Number(match[2]) > 1100) return null;
  const expected = signature(env.LOADTEST_SECRET, session);
  if (!crypto.timingSafeEqual(Buffer.from(received, 'hex'), Buffer.from(expected, 'hex'))) return null;
  return `visitor-load:${session}`;
}
module.exports = { isolatedEnvironment, trackerOverride, SIGNUP_PATH };
