import { Sparkles, Loader2, Activity } from 'lucide-react';

function badgeStyle(label, isWicket) {
  if (isWicket || String(label).includes('W')) {
    return 'bg-rose-600 text-white border-rose-600';
  }
  if (label === '6') return 'bg-violet-600 text-white border-violet-600';
  if (label === '4') return 'bg-amber-400 text-slate-950 border-amber-500/40';
  if (String(label).includes('WD') || String(label).includes('NB')) {
    return 'bg-sky-100 text-sky-800 border-sky-300';
  }
  if (label === '0') return 'bg-slate-100 text-slate-600 border-slate-300';
  return 'bg-emerald-50 text-emerald-800 border-emerald-300';
}

export default function BallFeed({ balls = [], replayBanner }) {
  return (
    <section
      aria-label="Ball-by-ball commentary feed"
      className="flex flex-col rounded-2xl border border-stadium-border bg-stadium-card shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-stadium-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900">Ball-by-Ball Feed</h2>
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {balls.length} balls loaded
        </span>
      </div>

      {replayBanner && (
        <div
          role="status"
          className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800"
        >
          {replayBanner}
        </div>
      )}

      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="custom-scroll max-h-[520px] divide-y divide-stadium-border/70 overflow-y-auto"
      >
        {balls.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">Waiting for next delivery...</p>
            <p className="mt-1 text-xs text-slate-500">
              Live balls appear here within 1 second via WebSocket.
            </p>
          </div>
        ) : (
          balls.map((ball) => (
            <article
              key={ball.seq}
              className={`flex items-start gap-3 px-4 py-3 transition ${
                ball._fresh ? 'animate-ball-pop' : ''
              } ${ball.isWicket ? 'bg-rose-50/70' : ''}`}
            >
              <div className="flex w-11 shrink-0 flex-col items-center gap-1 pt-0.5">
                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                  {ball.displayBall}
                </span>
                <span
                  className={`inline-flex h-7 min-w-[1.85rem] items-center justify-center rounded-lg border px-1 font-mono text-xs font-bold tabular-nums ${badgeStyle(
                    ball.label,
                    ball.isWicket
                  )}`}
                >
                  {ball.label === '0' ? '•' : ball.label}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {ball.bowler} <span className="font-normal text-slate-400">to</span> {ball.batter}
                  </p>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    #{ball.seq} • I{ball.innings}
                  </span>
                </div>

                {ball.commentary ? (
                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-slate-700">
                    <Sparkles
                      className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>{ball.commentary}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-xs italic text-slate-400">Generating AI commentary...</p>
                )}

                {ball.overCompleted && (
                  <span className="mt-1.5 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                    End of Over {ball.over}
                  </span>
                )}
                {ball.inningsCompleted && !ball.matchCompleted && (
                  <span className="ml-1.5 mt-1.5 inline-block rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700">
                    Innings Complete
                  </span>
                )}
                {ball.matchCompleted && (
                  <span className="ml-1.5 mt-1.5 inline-block rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                    Match Complete
                  </span>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
