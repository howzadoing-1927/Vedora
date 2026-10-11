import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('readiness failure behavior', () => {
  it('reports ready when dependencies respond', async () => {
    const controller = new HealthController({ $queryRaw: async () => [1] } as any, { ping: async () => 'PONG' } as any);
    expect(await controller.ready()).toMatchObject({ status: 'ready', checks: { db: 'ok', redis: 'ok' } });
  });
  it.each(['db', 'redis'])('returns 503 without exposing the %s failure detail', async (dependency) => {
    const fail = async () => { throw new Error('private connection credential'); };
    const controller = new HealthController({ $queryRaw: dependency === 'db' ? fail : async () => [1] } as any,
      { ping: dependency === 'redis' ? fail : async () => 'PONG' } as any);
    try { await controller.ready(); throw new Error('expected failure'); }
    catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect(JSON.stringify((error as ServiceUnavailableException).getResponse())).not.toContain('credential');
    }
  });
});
