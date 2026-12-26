import { WebSocketServer, WebSocket } from 'ws';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { computeScorecard } from '../services/scorecard.js';
import { pubsub } from '../services/pubsub.js';
import { getLeaderboard } from '../services/predictionEngine.js';

/**
 * Pure replay + live buffer state machine for a single WebSocket client.
 * Guarantees strictly ordered, gap-free, duplicate-free delivery even when
 * live balls arrive concurrently while MongoDB replay query is in flight.
 */
export function createReplayBuffer(initialSince = 0) {
  let state = 'replaying';
  let lastSentSeq = Number.isFinite(initialSince) && initialSince >= 0 ? initialSince : 0;
  let pendingBalls = [];

  return {
    get state() {
      return state;
    },
    get lastSentSeq() {
      return lastSentSeq;
    },
    /**
     * Handle an incoming live ball event.
     * Returns true if caller should transmit immediately, false if buffered during replay.
     */
    onLiveBall(event) {
      if (state === 'replaying') {
        pendingBalls.push(event);
        return false;
      }
      if (event.seq <= lastSentSeq) {
        return false; // duplicate
      }
      lastSentSeq = event.seq;
      return true;
    },
    /**
     * Finalize replay by returning the exact ordered, deduplicated list of balls
     * to emit (missed DB balls first, then buffered live balls with seq > lastSentSeq).
     */
    flushReplay(replayedBalls = []) {
      const toSend = [];
      const sortedReplay = [...replayedBalls].sort((a, b) => a.seq - b.seq);

      for (const b of sortedReplay) {
        if (b.seq > lastSentSeq) {
          toSend.push({ ...b, replayed: true });
          lastSentSeq = b.seq;
        }
      }

      const sortedBuffer = [...pendingBalls].sort((a, b) => a.seq - b.seq);
      pendingBalls = [];

      for (const ev of sortedBuffer) {
        if (ev.seq > lastSentSeq) {
          toSend.push({ ...ev, replayed: false });
          lastSentSeq = ev.seq;
        }
      }

      state = 'live';
      return {
        toSend,
        replayedCount: sortedReplay.length,
        lastSentSeq,
      };
    },
  };
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  }
}

/**
 * Attach the Krikbuzz Live WebSocket Hub to an HTTP server at path `/ws`.
 */
export function attachWebSocketHub(server) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    perMessageDeflate: false, // keep CPU low & latency < 50ms for fan-out bursts
  });

  // matchId -> Set<ClientContext>
  const rooms = new Map();

  function addClient(matchId, client) {
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client);
  }

  function removeClient(matchId, client) {
    const room = rooms.get(matchId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) rooms.delete(matchId);
  }

  // Subscribe to Redis / local pub/sub fan-out
  const unsubscribe = pubsub.onMessage((matchId, event) => {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;

    if (event.type === 'ball') {
      const serialized = JSON.stringify({
        type: 'ball',
        matchId: event.matchId,
        seq: event.seq,
        ball: event.ball,
        scorecard: event.scorecard,
      });

      for (const client of room) {
        if (client.ws.readyState !== WebSocket.OPEN) continue;
        if (client.stream.onLiveBall(event)) {
          client.ws.send(serialized);
        }
      }
      return;
    }

    // Commentary, chat, prediction_scored, innings_summary, scorecard
    const serialized = JSON.stringify(event);
    for (const client of room) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(serialized);
      }
    }
  });

  wss.on('connection', async (ws, req) => {
    let url;
    try {
      url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    } catch {
      ws.close(1008, 'Invalid URL');
      return;
    }

    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');
    const hasExplicitSince = rawSince !== null && rawSince !== '';
    const parsedSince = hasExplicitSince ? Number.parseInt(rawSince, 10) : null;
    const sinceSeq =
      hasExplicitSince && Number.isFinite(parsedSince) && parsedSince >= 0 ? parsedSince : null;

    const client = {
      ws,
      matchId,
      isAlive: true,
      stream: createReplayBuffer(sinceSeq ?? 0),
    };

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'ping') {
          safeSend(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      removeClient(matchId, client);
    });

    ws.on('error', () => {
      removeClient(matchId, client);
    });

    // Register BEFORE async DB query so no live ball slips through the gap!
    addClient(matchId, client);

    try {
      const match = await Match.findOne({ matchId }).lean();
      if (!match) {
        safeSend(ws, { type: 'error', error: `Match "${matchId}" not found` });
        ws.close(1008, 'Match not found');
        return;
      }

      const cycleBalls = await Ball.find({ matchId, cycle: match.currentCycle })
        .sort({ seq: 1 })
        .lean();
      const scorecard = computeScorecard(match, cycleBalls);
      const leaderboard = await getLeaderboard(matchId, 25);

      if (sinceSeq !== null) {
        // Reconnecting client: replay EVERY missed ball strictly after `sinceSeq` in ascending order!
        const missed = await Ball.find({ matchId, seq: { $gt: sinceSeq } })
          .sort({ seq: 1 })
          .lean();

        const replayEvents = missed.map((b) => ({
          type: 'ball',
          matchId,
          seq: b.seq,
          ball: b,
        }));

        const { toSend, replayedCount, lastSentSeq } = client.stream.flushReplay(replayEvents);

        for (const item of toSend) {
          safeSend(ws, {
            type: 'ball',
            matchId: item.matchId,
            seq: item.seq,
            ball: item.ball,
            scorecard: item.scorecard,
            replayed: item.replayed,
          });
        }

        safeSend(ws, {
          type: 'caught_up',
          matchId,
          since: sinceSeq,
          replayedCount,
          lastSeq: lastSentSeq,
          scorecard,
          leaderboard,
          summaries: match.inningsSummaries || [],
        });
      } else {
        // Fresh connection without `since`: send instant snapshot & go live from current lastSeq!
        const currentLastSeq = scorecard.lastSeq || match.nextSeq || 0;
        const freshStream = createReplayBuffer(currentLastSeq);
        // Transfer any buffered live balls whose seq > currentLastSeq
        const { toSend } = client.stream.flushReplay([]);
        client.stream = freshStream;

        safeSend(ws, {
          type: 'snapshot',
          matchId,
          lastSeq: currentLastSeq,
          scorecard,
          leaderboard,
          recentBalls: cycleBalls.slice(-20),
          summaries: match.inningsSummaries || [],
        });

        // Drain any live ball that arrived during snapshot load
        for (const item of toSend) {
          if (item.seq > currentLastSeq && client.stream.onLiveBall(item)) {
            safeSend(ws, {
              type: 'ball',
              matchId: item.matchId,
              seq: item.seq,
              ball: item.ball,
              scorecard: item.scorecard,
              replayed: false,
            });
          }
        }
        client.stream.flushReplay([]);
      }
    } catch (err) {
      console.error('[WS Hub] Handshake error:', err.message);
      safeSend(ws, { type: 'error', error: 'Failed to initialize live stream' });
      client.stream.flushReplay([]);
    }
  });

  // Heartbeat every 25s to clean up dead sockets
  const heartbeat = setInterval(() => {
    for (const [matchId, room] of rooms.entries()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          removeClient(matchId, client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  return {
    wss,
    getClientCount(matchId) {
      if (matchId) return rooms.get(matchId)?.size || 0;
      let total = 0;
      for (const room of rooms.values()) total += room.size;
      return total;
    },
    close() {
      clearInterval(heartbeat);
      unsubscribe();
      for (const room of rooms.values()) {
        for (const client of room) {
          try { client.ws.close(1001, 'Server shutting down'); } catch { /* ignore */ }
        }
      }
      rooms.clear();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
