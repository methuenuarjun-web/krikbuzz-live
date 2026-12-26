import { pubsub } from './pubsub.js';

/**
 * Pure in-memory sliding-window rate limiter (great for single instance & unit tests).
 * Allows `maxRequests` within `windowMs` per key.
 */
export class SlidingWindowRateLimiter {
  constructor({ maxRequests = 5, windowMs = 10_000 } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  consume(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        retryAfterMs,
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);

    // Opportunistic cleanup so memory stays bounded
    if (this.buckets.size > 5000) {
      for (const [k, list] of this.buckets.entries()) {
        const filtered = list.filter((ts) => ts > cutoff);
        if (filtered.length === 0) this.buckets.delete(k);
        else this.buckets.set(k, filtered);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      retryAfterSec: 0,
      retryAfterMs: 0,
    };
  }

  reset(key) {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }
}

export const chatMemoryLimiter = new SlidingWindowRateLimiter({
  maxRequests: 5,
  windowMs: 10_000,
});

/**
 * Distributed-ready chat rate limiter:
 * Uses Redis sorted set when Redis pub/sub is connected (so rate limit holds across API instances),
 * otherwise falls back to the in-memory sliding-window limiter.
 */
export async function checkChatRateLimit(userKey, maxRequests = 5, windowMs = 10_000) {
  const redis = pubsub.getRedisClient();
  if (!redis) {
    return chatMemoryLimiter.consume(userKey);
  }

  const now = Date.now();
  const cutoff = now - windowMs;
  const redisKey = `krikbuzz:rl:chat:${userKey}`;
  const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const pipeline = redis.multi();
    pipeline.zremrangebyscore(redisKey, '-inf', cutoff);
    pipeline.zcard(redisKey);
    const results = await pipeline.exec();
    const currentCount = results?.[1]?.[1] ?? 0;

    if (currentCount >= maxRequests) {
      const oldestEntries = await redis.zrange(redisKey, 0, 0, 'WITHSCORES');
      const oldestTs = oldestEntries.length >= 2 ? Number(oldestEntries[1]) : now;
      const retryAfterMs = Math.max(100, oldestTs + windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        retryAfterMs,
      };
    }

    await redis
      .multi()
      .zadd(redisKey, now, member)
      .pexpire(redisKey, windowMs + 1000)
      .exec();

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - (currentCount + 1)),
      retryAfterSec: 0,
      retryAfterMs: 0,
    };
  } catch (err) {
    console.warn('[RateLimiter] Redis fallback to memory:', err.message);
    return chatMemoryLimiter.consume(userKey);
  }
}
