import type { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageService } from '@nestjs/throttler';
import { RedisService } from '../../infrastructure/redis/redis.service';

type ThrottlerStorageRecord = {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
};

/**
 * Shared rate-limit counters across Container App replicas.
 * Redis failures retain a per-replica rate limit instead of disabling protection.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly fallback = new ThrottlerStorageService();

  constructor(private readonly redis: RedisService) {}

  onApplicationShutdown(): void { this.fallback.onApplicationShutdown(); }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitsKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `throttle:${throttlerName}:block:${key}`;
    const ttlSec = Math.max(1, Math.ceil(ttl / 1000));
    const blockSec = Math.max(0, Math.ceil(blockDuration / 1000));

    if (blockSec > 0 && (await this.redis.exists(blockKey))) {
      const remaining = await this.redis.ttl(blockKey);
      const ms = Math.max(ttl, (remaining > 0 ? remaining : blockSec) * 1000);
      return {
        totalHits: limit + 1,
        timeToExpire: ms,
        isBlocked: true,
        timeToBlockExpire: ms,
      };
    }

    const totalHits = await this.redis.incrWithTtl(hitsKey, ttlSec);
    if (totalHits === 0) {
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
    const remaining = await this.redis.ttl(hitsKey);
    const timeToExpire = remaining > 0 ? remaining * 1000 : ttl;
    const isBlocked = totalHits > limit;

    if (isBlocked && blockSec > 0) {
      await this.redis.set(blockKey, '1', blockSec);
      return {
        totalHits,
        timeToExpire,
        isBlocked: true,
        timeToBlockExpire: blockSec * 1000,
      };
    }

    return {
      totalHits,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: 0,
    };
  }
}
