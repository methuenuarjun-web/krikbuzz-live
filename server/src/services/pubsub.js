import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import { config } from '../config.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';
const ALL_PATTERN = `${CHANNEL_PREFIX}*`;

/**
 * Pub/Sub abstraction for WebSocket fan-out (G1):
 * - When REDIS_URL is configured and reachable, publishes/subscribes via Redis
 *   so multiple API instances share every ball, commentary, chat, and leaderboard update.
 * - Otherwise falls back cleanly to an in-process EventEmitter.
 */
class PubSubBus {
  constructor() {
    this.local = new EventEmitter();
    this.local.setMaxListeners(200);
    this.publisher = null;
    this.subscriber = null;
    this.mode = 'local';
    this.handlers = new Set();
  }

  async init() {
    if (!config.redisUrl) {
      console.log('[PubSub] Running in local EventEmitter mode (set REDIS_URL for multi-instance Redis fan-out)');
      this.mode = 'local';
      return this.mode;
    }

    try {
      this.publisher = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
        connectTimeout: 5000,
      });
      this.subscriber = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
        connectTimeout: 5000,
      });

      this.publisher.on('error', (err) => {
        console.error('[Redis Pub] error:', err.message);
      });
      this.subscriber.on('error', (err) => {
        console.error('[Redis Sub] error:', err.message);
      });

      await Promise.all([this.publisher.connect(), this.subscriber.connect()]);
      await this.subscriber.psubscribe(ALL_PATTERN);

      this.subscriber.on('pmessage', (_pattern, channel, rawMessage) => {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        try {
          const event = JSON.parse(rawMessage);
          this.#dispatch(matchId, event);
        } catch (err) {
          console.error('[PubSub] Failed to parse Redis message:', err.message);
        }
      });

      this.mode = 'redis';
      console.log(`[PubSub] Connected to Redis (${config.instanceId})`);
    } catch (err) {
      console.warn('[PubSub] Redis unavailable, falling back to local mode:', err.message);
      await this.closeRedisOnly();
      this.mode = 'local';
    }
    return this.mode;
  }

  #dispatch(matchId, event) {
    for (const handler of this.handlers) {
      try {
        handler(matchId, event);
      } catch (err) {
        console.error('[PubSub] Subscriber handler error:', err.message);
      }
    }
  }

  onMessage(handler) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  async publish(matchId, event) {
    const payload = {
      ...event,
      originInstance: config.instanceId,
    };

    if (this.mode === 'redis' && this.publisher?.status === 'ready') {
      await this.publisher.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(payload));
      return;
    }

    // Immediate local delivery
    this.#dispatch(matchId, payload);
  }

  getRedisClient() {
    return this.mode === 'redis' && this.publisher?.status === 'ready' ? this.publisher : null;
  }

  async closeRedisOnly() {
    if (this.publisher) {
      try { this.publisher.disconnect(); } catch { /* ignore */ }
      this.publisher = null;
    }
    if (this.subscriber) {
      try { this.subscriber.disconnect(); } catch { /* ignore */ }
      this.subscriber = null;
    }
  }

  async close() {
    await this.closeRedisOnly();
    this.handlers.clear();
  }
}

export const pubsub = new PubSubBus();
