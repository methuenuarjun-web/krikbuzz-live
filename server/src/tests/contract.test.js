/**
 * Live contract & load test against a running Krikbuzz Live server.
 * Run with:
 *   npm run test:contract
 * Optional env:
 *   API_URL=http://127.0.0.1:4000
 *   WS_URL=ws://127.0.0.1:4000
 *   ADMIN_EMAIL=admin@krikbuzz.live
 *   ADMIN_PASSWORD=AdminChangeMe123!
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const API_URL = (process.env.API_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const WS_URL = (process.env.WS_URL || API_URL.replace(/^http/, 'ws')).replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'AdminChangeMe123!';

async function jsonReq(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`WS open timed out: ${url}`));
    }, 5000);
    ws.once('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

test('full Krikbuzz Live API contract, 50-client WS fan-out (<1s), and reconnect replay', async () => {
  // 1. Health
  const health = await jsonReq('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  // 2. Auth: signup fan, login fan, login admin
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const fanEmail = `fan-${suffix}@test.local`;
  const signup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: { email: fanEmail, password: 'Password123!', name: 'Test Fan' },
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');

  const fanLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: { email: fanEmail, password: 'Password123!' },
  });
  assert.equal(fanLogin.status, 200);
  const fanToken = fanLogin.data.token;

  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminToken = adminLogin.data.token;

  // 3. Role enforcement on simulate
  const unauthSim = await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: {} });
  assert.equal(unauthSim.status, 401);

  const fanSim = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    body: {},
    token: fanToken,
  });
  assert.equal(fanSim.status, 403);

  // Pause auto simulator BEFORE capturing seqBefore so auto-ticks don't race with assertions
  await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    body: { action: 'stop' },
    token: adminToken,
  });

  try {
    // 4. Matches & balls endpoints
    const matches = await jsonReq('/api/matches');
    assert.equal(matches.status, 200);
    assert.ok(Array.isArray(matches.data.matches));
    assert.ok(matches.data.matches.some((m) => m.id === 'demo'));

    const beforeBalls = await jsonReq('/api/matches/demo/balls?since=0');
    assert.equal(beforeBalls.status, 200);
    assert.ok(Array.isArray(beforeBalls.data.balls));
    const seqBefore = beforeBalls.data.balls.length
      ? beforeBalls.data.balls[beforeBalls.data.balls.length - 1].seq
      : 0;

    // 5. Realtime 50-client WS fan-out within 1 second
    const clientCount = 50;
    const sockets = await Promise.all(
      Array.from({ length: clientCount }, () => openWs(`${WS_URL}/ws?matchId=demo`))
    );

    const received = new Array(clientCount).fill(null);
    const waiters = sockets.map(
      (ws, idx) =>
        new Promise((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error(`Client ${idx} missed live ball within 1000ms`)),
            1500
          );
          ws.on('message', (raw) => {
            const msg = JSON.parse(String(raw));
            if (msg.type === 'ball' && msg.seq > seqBefore) {
              if (!received[idx]) {
                received[idx] = { seq: msg.seq, at: Date.now() };
                clearTimeout(timeout);
                resolve();
              }
            }
          });
        })
    );

    const triggerAt = Date.now();
    const sim1 = await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      body: { runs: 4 },
      token: adminToken,
    });
    assert.equal(sim1.status, 201);
    const targetSeq = sim1.data.ball.seq;

    await Promise.all(waiters);
    const maxLatencyMs = Math.max(...received.map((r) => r.at - triggerAt));
    assert.ok(maxLatencyMs < 1000, `Expected fan-out < 1000ms, got ${maxLatencyMs}ms`);
    assert.ok(received.every((r) => r.seq === targetSeq));

    sockets.forEach((ws) => ws.close());

    // 6. Reconnect replay: simulate 3 more balls, then connect with since=targetSeq
    await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: { runs: 1 }, token: adminToken });
    await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: { runs: 2 }, token: adminToken });
    await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: { runs: 6 }, token: adminToken });

    const replayWs = await openWs(`${WS_URL}/ws?matchId=demo&since=${targetSeq}`);
    const replayedSeqs = await new Promise((resolve, reject) => {
      const seqs = [];
      const timer = setTimeout(() => reject(new Error('Replay timed out')), 4000);
      replayWs.on('message', (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'ball') seqs.push(msg.seq);
        if (msg.type === 'caught_up') {
          clearTimeout(timer);
          resolve(seqs);
        }
      });
    });
    replayWs.close();

    assert.deepEqual(replayedSeqs, [targetSeq + 1, targetSeq + 2, targetSeq + 3]);

    // 7. HTTP catch-up contract check
    const restCatchup = await jsonReq(`/api/matches/demo/balls?since=${targetSeq}`);
    assert.equal(restCatchup.status, 200);
    assert.deepEqual(
      restCatchup.data.balls.map((b) => b.seq),
      [targetSeq + 1, targetSeq + 2, targetSeq + 3]
    );

    // 8. Predictions + duplicate check + leaderboard
    const nextOpen = sim1.data.scorecard.nextOpenPredictionOver;
    if (nextOpen) {
      const pred1 = await jsonReq('/api/matches/demo/predictions', {
        method: 'POST',
        body: { innings: nextOpen.innings, over: nextOpen.over, bucket: '6-10' },
        token: fanToken,
      });
      assert.equal(pred1.status, 201);

      const dup = await jsonReq('/api/matches/demo/predictions', {
        method: 'POST',
        body: { innings: nextOpen.innings, over: nextOpen.over, bucket: '11+' },
        token: fanToken,
      });
      assert.equal(dup.status, 409);
    }

    const lb = await jsonReq('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.data.leaderboard));

    // 9. Chat moderation (422) + normal post (201) + rate limit (429)
    const abuse = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      body: { text: 'you are a fucking idiot' },
      token: fanToken,
    });
    assert.equal(abuse.status, 422);

    let got429 = false;
    for (let i = 1; i <= 7; i++) {
      const msg = await jsonReq('/api/matches/demo/chat', {
        method: 'POST',
        body: { text: `Great batting shot number ${i}!` },
        token: fanToken,
      });
      if (msg.status === 429) {
        got429 = true;
        break;
      }
      assert.equal(msg.status, 201);
    }
    assert.equal(got429, true, 'Expected HTTP 429 after 5 chat messages within 10 seconds');

    // 10. Ask the match (grounded + refusal)
    const askGood = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'who is the top scorer?' },
    });
    assert.equal(askGood.status, 200);
    assert.ok(askGood.data.answer.length > 0);

    const askRefusal = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What will the weather forecast be next week?' },
    });
    assert.equal(askRefusal.status, 200);
    assert.match(askRefusal.data.answer, /only answer questions strictly/i);
  } finally {
    // Always resume auto simulator
    await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      body: { action: 'start' },
      token: adminToken,
    });
  }
});
