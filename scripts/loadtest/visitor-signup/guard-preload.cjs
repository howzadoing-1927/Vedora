// This file is only copied into Dockerfile.test; production has no switch or bypass.
const { isolatedEnvironment, trackerOverride } = require('./guard-core.cjs');
const env = isolatedEnvironment(process.env);
const { AuthThrottlerGuard } = require('/app/server/dist/src/modules/auth/auth-throttler.guard.js');
const original = AuthThrottlerGuard.prototype.getTracker;
AuthThrottlerGuard.prototype.getTracker = async function (req) {
  return trackerOverride(req, env) ?? original.call(this, req);
};
