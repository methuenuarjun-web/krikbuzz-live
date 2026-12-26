import test from 'node:test';
import assert from 'node:assert/strict';
import { SlidingWindowRateLimiter } from '../services/rateLimiter.js';
import { deterministicModerate } from '../services/aiModeration.js';

test('SlidingWindowRateLimiter allows 5 messages per 10 seconds and blocks the 6th', () => {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 10_000 });
  const base = 1_000_000;

  for (let i = 0; i < 5; i++) {
    const res = limiter.consume('user-1', base + i * 500);
    assert.equal(res.allowed, true);
    assert.equal(res.remaining, 4 - i);
  }

  const blocked = limiter.consume('user-1', base + 3000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSec >= 1);

  // Separate user is unaffected
  assert.equal(limiter.consume('user-2', base + 3000).allowed, true);

  // After 10s window elapses, user-1 can post again
  const allowedAgain = limiter.consume('user-1', base + 10_001);
  assert.equal(allowedAgain.allowed, true);
});

test('deterministicModerate blocks abuse/slurs/spam and allows cricket banter', () => {
  assert.equal(deterministicModerate('What a monstrous SIX by Rohit!!').allowed, true);
  assert.equal(deterministicModerate('India are crushing this chase, let us go!').allowed, true);
  assert.equal(deterministicModerate('Boom Boom Bumrah strikes again').allowed, true);

  assert.equal(deterministicModerate('you are a fucking idiot').allowed, false);
  assert.equal(deterministicModerate('go die loser').allowed, false);
  assert.equal(deterministicModerate('free crypto whatsapp me for tips').allowed, false);
  assert.equal(deterministicModerate('aaaaaaaaaaaaaaa').allowed, false);
});
