import { Trophy, Medal } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LeaderboardPanel({ leaderboard = [] }) {
  const { user } = useAuth();

  return (
    <section
      aria-label="Prediction leaderboard"
      className="rounded-2xl border border-stadium-border bg-stadium-card p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900">Leaderboard</h2>
        </div>
        <span className="text-[11px] text-slate-500">Live rankings</span>
      </div>

      {leaderboard.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-stadium-border bg-stadium-bg px-4 py-6 text-center">
          <Medal className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="mt-1.5 text-xs font-medium text-slate-600">No predictions scored yet.</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Be the first fan on the board by predicting the next over!
          </p>
        </div>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {leaderboard.map((row) => {
            const isMe = user && row.userId === user.id;
            const rankStyle =
              row.rank === 1
                ? 'bg-amber-400 text-slate-950'
                : row.rank === 2
                  ? 'bg-slate-200 text-slate-800'
                  : row.rank === 3
                    ? 'bg-amber-700 text-white'
                    : 'bg-stadium-elevated text-slate-700';

            return (
              <li
                key={row.userId}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? 'border-emerald-300 bg-emerald-50'
                    : 'border-stadium-border bg-stadium-bg/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums ${rankStyle}`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {row.name}
                      {isMe && <span className="ml-1 text-[10px] text-emerald-700">(You)</span>}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {row.exactHits} exact • {row.nearHits} near • {row.scoredCount} scored
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-display text-sm font-bold text-amber-700 tabular-nums">
                  {row.points} <span className="text-[10px] font-normal text-slate-500">pts</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
