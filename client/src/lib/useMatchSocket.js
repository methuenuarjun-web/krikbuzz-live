import { useEffect, useRef, useState, useCallback } from 'react';
import { api, loadCachedScorecard, saveCachedScorecard } from './api.js';

function buildWsUrl(matchId, sinceSeq) {
  const override = (import.meta.env.VITE_WS_URL || '').replace(/\/$/, '');
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = override || `${protocol}//${window.location.host}`;
  const params = new URLSearchParams({ matchId });
  if (sinceSeq !== null && sinceSeq !== undefined) {
    params.set('since', String(sinceSeq));
  }
  return `${base}/ws?${params.toString()}`;
}

/**
 * Real-time match WebSocket hook with:
 * - Instant snapshot on initial load + offline localStorage scorecard fallback
 * - Auto-reconnect with exponential backoff & `?since=<lastSeq>` catch-up replay
 * - Strictly deduplicated ordered ball timeline
 * - Async AI commentary attachment by `seq`
 * - Live chat, prediction scoring, leaderboard & G2 innings summaries
 */
export function useMatchSocket(matchId, { onWicket, onPredictionScored } = {}) {
  const cached = loadCachedScorecard(matchId);
  const [status, setStatus] = useState('connecting'); // connecting | live | reconnecting | offline
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [scorecard, setScorecard] = useState(cached?.scorecard || null);
  const [cachedAt, setCachedAt] = useState(cached?.savedAt || null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [replayBanner, setReplayBanner] = useState(null);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [error, setError] = useState(null);

  const lastSeqRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const wsRef = useRef(null);
  const retryRef = useRef(0);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const onWicketRef = useRef(onWicket);
  const onScoredRef = useRef(onPredictionScored);

  onWicketRef.current = onWicket;
  onScoredRef.current = onPredictionScored;

  const upsertBalls = useCallback((incomingList, isLiveBall = false) => {
    setBalls((prev) => {
      const map = new Map();
      for (const b of prev) map.set(b.seq, b);
      for (const b of incomingList) {
        if (!b || b.seq === undefined) continue;
        const existing = map.get(b.seq);
        // Preserve already-received commentary if incoming update lacks it
        if (existing?.commentary && !b.commentary) {
          map.set(b.seq, { ...b, commentary: existing.commentary, commentarySource: existing.commentarySource });
        } else {
          map.set(b.seq, { ...existing, ...b, _fresh: isLiveBall && !existing });
        }
      }
      return Array.from(map.values())
        .sort((a, b) => b.seq - a.seq)
        .slice(0, 80);
    });
  }, []);

  // Load initial chat history via REST once
  useEffect(() => {
    let active = true;
    api
      .getChat(matchId, 60)
      .then((res) => {
        if (active && Array.isArray(res.messages)) {
          setChatMessages(res.messages);
        }
      })
      .catch(() => {
        // Ignore offline initial chat load
      });
    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    mountedRef.current = true;
    hasConnectedOnceRef.current = false;
    lastSeqRef.current = 0;

    function clearTimer() {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }

    function connect() {
      clearTimer();
      if (!mountedRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('offline');
        setIsOnline(false);
        return;
      }

      const isReconnect = hasConnectedOnceRef.current;
      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const url = buildWsUrl(matchId, isReconnect ? lastSeqRef.current : null);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        retryRef.current = 0;
        hasConnectedOnceRef.current = true;
        setStatus('live');
        setError(null);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'snapshot') {
          if (msg.scorecard) {
            setScorecard(msg.scorecard);
            saveCachedScorecard(matchId, msg.scorecard);
            setCachedAt(Date.now());
          }
          if (Array.isArray(msg.leaderboard)) setLeaderboard(msg.leaderboard);
          if (Array.isArray(msg.summaries)) setSummaries(msg.summaries);
          if (Array.isArray(msg.recentBalls)) upsertBalls(msg.recentBalls, false);
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
          }
          setLastEventAt(Date.now());
          return;
        }

        if (msg.type === 'caught_up') {
          if (msg.scorecard) {
            setScorecard(msg.scorecard);
            saveCachedScorecard(matchId, msg.scorecard);
            setCachedAt(Date.now());
          }
          if (Array.isArray(msg.leaderboard)) setLeaderboard(msg.leaderboard);
          if (Array.isArray(msg.summaries)) setSummaries(msg.summaries);
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
          }
          if (msg.replayedCount > 0) {
            setReplayBanner(`Caught up! Replayed ${msg.replayedCount} missed ball${msg.replayedCount === 1 ? '' : 's'}.`);
            setTimeout(() => {
              if (mountedRef.current) setReplayBanner(null);
            }, 4500);
          }
          setStatus('live');
          return;
        }

        if (msg.type === 'ball') {
          const ball = msg.ball || msg;
          if (typeof msg.seq === 'number' && msg.seq > lastSeqRef.current) {
            lastSeqRef.current = msg.seq;
            setLastSeq(msg.seq);
          }
          upsertBalls([ball], !msg.replayed);
          if (msg.scorecard) {
            setScorecard(msg.scorecard);
            saveCachedScorecard(matchId, msg.scorecard);
            setCachedAt(Date.now());
          }
          setLastEventAt(Date.now());
          if (!msg.replayed && ball.isWicket && onWicketRef.current) {
            onWicketRef.current(ball, msg.scorecard);
          }
          return;
        }

        if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? { ...b, commentary: msg.commentary, commentarySource: msg.source }
                : b
            )
          );
          return;
        }

        if (msg.type === 'chat' && msg.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message].slice(-120);
          });
          return;
        }

        if (msg.type === 'prediction_scored') {
          if (Array.isArray(msg.leaderboard)) setLeaderboard(msg.leaderboard);
          if (onScoredRef.current) onScoredRef.current(msg);
          return;
        }

        if (msg.type === 'innings_summary' && msg.summary) {
          setSummaries((prev) => {
            const exists = prev.some(
              (s) => s.cycle === msg.summary.cycle && s.innings === msg.summary.innings
            );
            if (exists) return prev;
            return [...prev, msg.summary].slice(-6);
          });
          return;
        }

        if (msg.type === 'scorecard' && msg.scorecard) {
          setScorecard(msg.scorecard);
          saveCachedScorecard(matchId, msg.scorecard);
          setCachedAt(Date.now());
          if (msg.scorecard.cycle) {
            setBalls([]);
          }
          return;
        }

        if (msg.type === 'error') {
          setError(msg.error || 'Live stream error');
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(10_000, 1000 * Math.pow(2, retryRef.current));
        retryRef.current += 1;
        timerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose will trigger reconnect
      };
    }

    function handleOnline() {
      setIsOnline(true);
      connect();
    }

    function handleOffline() {
      setIsOnline(false);
      setStatus('offline');
      clearTimer();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    connect();

    return () => {
      mountedRef.current = false;
      clearTimer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (wsRef.current) {
        try { wsRef.current.close(); } catch { /* ignore */ }
        wsRef.current = null;
      }
    };
  }, [matchId, upsertBalls]);

  const forceReconnect = useCallback(() => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* ignore */ }
    }
  }, []);

  return {
    status,
    isOnline,
    scorecard,
    cachedAt,
    balls,
    leaderboard,
    chatMessages,
    summaries,
    lastSeq,
    replayBanner,
    lastEventAt,
    error,
    setLeaderboard,
    forceReconnect,
  };
}
