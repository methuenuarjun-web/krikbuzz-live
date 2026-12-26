import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplayBuffer } from '../ws/hub.js';

test('createReplayBuffer replays missed balls in order before buffered live balls without duplicates', () => {
  const stream = createReplayBuffer(5);
  assert.equal(stream.state, 'replaying');

  // While DB replay for seq > 5 is in flight, live balls 8 and 9 arrive concurrently
  assert.equal(stream.onLiveBall({ type: 'ball', seq: 8 }), false);
  assert.equal(stream.onLiveBall({ type: 'ball', seq: 9 }), false);

  // DB replay finishes returning 6, 7, 8 (8 overlaps with live buffer!)
  const { toSend, replayedCount, lastSentSeq } = stream.flushReplay([
    { type: 'ball', seq: 7 },
    { type: 'ball', seq: 6 },
    { type: 'ball', seq: 8 },
  ]);

  assert.equal(stream.state, 'live');
  assert.equal(replayedCount, 3);
  assert.equal(lastSentSeq, 9);
  assert.deepEqual(
    toSend.map((b) => ({ seq: b.seq, replayed: b.replayed })),
    [
      { seq: 6, replayed: true },
      { seq: 7, replayed: true },
      { seq: 8, replayed: true },
      { seq: 9, replayed: false },
    ]
  );

  // Duplicate live ball 9 must be ignored
  assert.equal(stream.onLiveBall({ type: 'ball', seq: 9 }), false);
  // New live ball 10 is transmitted immediately
  assert.equal(stream.onLiveBall({ type: 'ball', seq: 10 }), true);
  assert.equal(stream.lastSentSeq, 10);
});
