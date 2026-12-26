import { useEffect, useState, useCallback } from 'react';
import { Target, Lock, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const BUCKETS = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big over' },
];

export default function PredictionsPanel({ matchId, scorecard, lastScoredEvent, onOpenAuth }) {
  const { user } = useAuth();
  const [myPredictions, setMyPredictions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const loadMine = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getMyPredictions(matchId);
      setMyPredictions(res.predictions || []);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [matchId, user]);

  useEffect(() => {
    loadMine();
  }, [loadMine, lastScoredEvent]);

  const targetOver = scorecard?.nextOpenPredictionOver;
  const currentCycle = scorecard?.cycle || 1;
  const alreadyPredicted = targetOver
    ? myPredictions.find(
        (p) =>
          p.cycle === currentCycle &&
          p.innings === targetOver.innings &&
          p.over === targetOver.over
      )
    : null;

  async function handlePredict(bucket) {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!targetOver) return;
    setFeedback(null);
    setSubmitting(bucket);
    try {
      const res = await api.createPrediction(matchId, {
        innings: targetOver.innings,
        over: targetOver.over,
        bucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        type: 'success',
        text: `Locked in "${bucket}" for Innings ${targetOver.innings}, Over ${targetOver.over}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <section
      aria-label="Over predictions"
      className="rounded-2xl border border-stadium-border bg-stadium-card p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-amber-600" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900">Predict Next Over</h2>
        </div>
        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          +10 exact • +3 next
        </span>
      </div>

      {targetOver ? (
        <div className="mt-3 rounded-xl border border-stadium-border bg-stadium-bg p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              Innings {targetOver.innings} • Over {targetOver.over}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Open until ball {targetOver.over - 1}.1
            </span>
          </div>

          {alreadyPredicted ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Your pick: <strong className="font-mono">{alreadyPredicted.bucket}</strong> runs. Results post after Over {targetOver.over}.
              </span>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => handlePredict(b.value)}
                  className="flex flex-col items-center rounded-xl border border-stadium-border bg-white px-2 py-2.5 text-center shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:opacity-60"
                >
                  {submitting === b.value ? (
                    <Loader2 className="h-4 w-4 animate-spin text-amber-600" aria-hidden="true" />
                  ) : (
                    <span className="font-display text-base font-bold text-slate-900 tabular-nums">
                      {b.label}
                    </span>
                  )}
                  <span className="mt-0.5 text-[10px] text-slate-500">{b.hint}</span>
                </button>
              ))}
            </div>
          )}

          {!user && (
            <p className="mt-2 text-center text-[11px] text-slate-500">
              <button
                type="button"
                onClick={onOpenAuth}
                className="font-semibold text-emerald-600 hover:underline"
              >
                Sign in
              </button>{' '}
              to lock your prediction and earn leaderboard points.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-stadium-border bg-stadium-bg px-3 py-3 text-xs text-slate-600">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span>Predictions are locked until the next innings or match cycle starts.</span>
        </div>
      )}

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-800'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {user && (
        <div className="mt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Your Picks
          </h3>
          {loading && myPredictions.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-400">Loading picks...</p>
          ) : myPredictions.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-400">No predictions placed yet.</p>
          ) : (
            <ul className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto custom-scroll pr-1">
              {myPredictions.slice(0, 8).map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-stadium-border bg-stadium-bg/70 px-2.5 py-1.5 text-xs"
                >
                  <span className="text-slate-700">
                    I{p.innings} Ov {p.over}{' '}
                    <span className="font-mono font-semibold text-slate-900">({p.bucket})</span>
                  </span>
                  {p.status === 'pending' ? (
                    <span className="text-[10px] font-medium text-amber-700">Pending</span>
                  ) : (
                    <span
                      className={`font-mono text-[11px] font-bold tabular-nums ${
                        p.outcome === 'exact'
                          ? 'text-emerald-700'
                          : p.outcome === 'near'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {p.actualRuns}r → +{p.points}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
