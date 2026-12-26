import { useState } from 'react';
import { WifiOff, Zap, ChevronDown, ChevronUp, Trophy } from 'lucide-react';

function ballBadgeClass(label, isWicket) {
  if (isWicket || label.includes('W')) {
    return 'bg-rose-50 text-rose-700 border-rose-300';
  }
  if (label === '6') return 'bg-violet-50 text-violet-700 border-violet-300';
  if (label === '4') return 'bg-amber-50 text-amber-800 border-amber-300';
  if (label.includes('WD') || label.includes('NB')) {
    return 'bg-sky-50 text-sky-700 border-sky-300';
  }
  if (label === '0') return 'bg-slate-100 text-slate-500 border-slate-300';
  return 'bg-emerald-50 text-emerald-700 border-emerald-300';
}

export default function Scoreboard({ scorecard, isOffline, cachedAt }) {
  const [showFullCard, setShowFullCard] = useState(false);
  const [selectedInn, setSelectedInn] = useState(null);

  if (!scorecard) {
    return (
      <section
        aria-label="Live scoreboard loading"
        className="rounded-2xl border border-stadium-border bg-stadium-card p-5 animate-pulse shadow-sm"
      >
        <div className="h-4 w-48 rounded bg-slate-200" />
        <div className="mt-4 h-12 w-56 rounded bg-slate-200" />
        <div className="mt-4 flex gap-2">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-8 w-8 rounded-full bg-slate-200" />
          ))}
        </div>
      </section>
    );
  }

  const activeInnNumber = selectedInn || scorecard.currentInnings || 1;
  const activeInn =
    scorecard.innings.find((i) => i.innings === activeInnNumber) || scorecard.innings[0];
  const currentInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) || scorecard.innings[0];

  const liveBatters = currentInn.batters.filter((b) => !b.out).slice(-2);
  const currentBowler =
    currentInn.bowlers.find((bw) => bw.name === currentInn.lastBowler) ||
    currentInn.bowlers[currentInn.bowlers.length - 1];

  const isRecentWicket = scorecard.lastBall?.isWicket;
  const teamA = scorecard.teams?.teamA;
  const teamB = scorecard.teams?.teamB;

  return (
    <section
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-white via-white to-slate-50 shadow-sm shadow-slate-900/5 transition ${
        isRecentWicket ? 'border-rose-400 animate-wicket-glow' : 'border-stadium-border'
      }`}
    >
      {/* Top decorative pitch accent line */}
      <div
        className="h-1 w-full bg-gradient-to-r from-emerald-500 via-sky-500 to-amber-500"
        aria-hidden="true"
      />

      {isOffline && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Offline mode — showing saved scorecard
            {cachedAt ? ` (${new Date(cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}
          </span>
        </div>
      )}

      <div className="p-4 sm:p-5">
        {/* Match header row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Innings {scorecard.currentInnings}
            </span>
            <span className="text-slate-600">
              {teamA?.shortName} vs {teamB?.shortName} • {scorecard.oversPerInnings} overs
            </span>
            <span className="hidden text-slate-400 sm:inline">• Cycle #{scorecard.cycle}</span>
          </div>

          {scorecard.matchCompleted && scorecard.resultText ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              <Trophy className="h-3 w-3" aria-hidden="true" />
              {scorecard.resultText}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-500 tabular-nums">
              CRR <strong className="text-emerald-700">{scorecard.score.runRate}</strong>
            </span>
          )}
        </div>

        {/* Hero score row (ARIA live region announces score changes to screen readers) */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="mt-3 flex flex-wrap items-end justify-between gap-4"
        >
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-slate-600">
              {scorecard.score.battingTeam}
            </p>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <span className="font-display text-4xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-5xl">
                {scorecard.score.runs}/{scorecard.score.wickets}
              </span>
              <span className="font-mono text-lg font-semibold text-slate-500 tabular-nums sm:text-xl">
                ({scorecard.score.overs} ov)
              </span>
            </div>
          </div>

          {/* Chase pill or last ball pill */}
          <div className="flex flex-col items-end gap-1.5">
            {scorecard.lastBall && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-slate-500">Last</span>
                <span
                  className={`inline-flex min-w-[2.25rem] items-center justify-center rounded-lg border px-2 py-1 font-mono text-sm font-bold tabular-nums ${ballBadgeClass(
                    scorecard.lastBall.label,
                    scorecard.lastBall.isWicket
                  )}`}
                >
                  {scorecard.lastBall.label}
                </span>
              </div>
            )}
            {scorecard.chase && !scorecard.matchCompleted && (
              <p className="text-right text-xs font-medium text-amber-700 tabular-nums">
                Target {scorecard.chase.target} • Need{' '}
                <strong>{scorecard.chase.runsNeeded}</strong> off{' '}
                <strong>{scorecard.chase.ballsRemaining}</strong>b (RRR {scorecard.chase.requiredRunRate})
              </p>
            )}
          </div>
        </div>

        {/* Previous innings summary strip during chase */}
        {scorecard.innings[0]?.completed && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stadium-border bg-stadium-bg px-3 py-1.5 text-xs text-slate-700">
            <span>
              1st Innings: <strong className="text-slate-900">{scorecard.innings[0].battingTeam}</strong>{' '}
              <span className="font-mono tabular-nums">
                {scorecard.innings[0].runs}/{scorecard.innings[0].wickets} ({scorecard.innings[0].overs} ov)
              </span>
            </span>
            <span className="font-mono text-slate-500 tabular-nums">
              RR {scorecard.innings[0].runRate}
            </span>
          </div>
        )}

        {/* Current over balls ribbon */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stadium-border pt-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Zap className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            This Over
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {scorecard.currentOverBalls?.length > 0 ? (
              scorecard.currentOverBalls.map((b) => (
                <span
                  key={b.seq}
                  title={`${b.displayBall}: ${b.label}`}
                  className={`inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-full border px-1.5 font-mono text-xs font-bold tabular-nums ${ballBadgeClass(
                    b.label,
                    b.isWicket
                  )}`}
                >
                  {b.label === '0' ? '•' : b.label}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">Waiting for first ball...</span>
            )}
          </div>
        </div>

        {/* Crease strip: active batters & bowler */}
        {(liveBatters.length > 0 || currentBowler) && (
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-stadium-border bg-stadium-bg/80 p-3 text-xs sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Batters
              </p>
              {liveBatters.length > 0 ? (
                liveBatters.map((b) => (
                  <div key={b.name} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-slate-900">
                      {b.name}
                      {currentInn.lastStriker === b.name && (
                        <span className="ml-1 text-emerald-600" aria-label="on strike">*</span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-slate-600 tabular-nums">
                      <strong className="text-slate-900">{b.runs}</strong> ({b.balls})
                      <span className="ml-1.5 text-[11px] text-slate-500">SR {b.strikeRate}</span>
                    </span>
                  </div>
                ))
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </div>

            <div className="space-y-1.5 border-t border-stadium-border pt-2 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Bowling
              </p>
              {currentBowler ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-900">{currentBowler.name}</span>
                  <span className="shrink-0 font-mono text-slate-600 tabular-nums">
                    <strong className="text-slate-900">
                      {currentBowler.wickets}/{currentBowler.runs}
                    </strong>{' '}
                    ({currentBowler.overs})
                    <span className="ml-1.5 text-[11px] text-slate-500">
                      Econ {currentBowler.economy}
                    </span>
                  </span>
                </div>
              ) : (
                <span className="text-slate-400">—</span>
              )}
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>4s: <strong className="text-slate-800">{currentInn.fours}</strong></span>
                <span>6s: <strong className="text-slate-800">{currentInn.sixes}</strong></span>
                <span>Extras: <strong className="text-slate-800">{currentInn.extras.total}</strong></span>
              </div>
            </div>
          </div>
        )}

        {/* Expandable full scorecard */}
        <button
          type="button"
          onClick={() => setShowFullCard((v) => !v)}
          aria-expanded={showFullCard}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-stadium-border bg-stadium-elevated/60 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700"
        >
          {showFullCard ? (
            <>
              Hide full scorecard <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          ) : (
            <>
              View full scorecard <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          )}
        </button>

        {showFullCard && (
          <div className="mt-3 space-y-3 border-t border-stadium-border pt-3">
            <div className="flex gap-2" role="tablist" aria-label="Innings scorecard tabs">
              {[1, 2].map((num) => (
                <button
                  key={num}
                  type="button"
                  role="tab"
                  aria-selected={activeInnNumber === num}
                  onClick={() => setSelectedInn(num)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    activeInnNumber === num
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300'
                      : 'bg-stadium-elevated text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Innings {num} ({scorecard.innings[num - 1]?.runs}/{scorecard.innings[num - 1]?.wickets})
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stadium-border text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-2">Batter</th>
                    <th className="py-1.5 px-1.5 text-right">R</th>
                    <th className="py-1.5 px-1.5 text-right">B</th>
                    <th className="py-1.5 px-1.5 text-right">4s</th>
                    <th className="py-1.5 px-1.5 text-right">6s</th>
                    <th className="py-1.5 pl-1.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stadium-border/70">
                  {activeInn.batters.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-3 text-center text-slate-400">
                        No batting records yet.
                      </td>
                    </tr>
                  ) : (
                    activeInn.batters.map((b) => (
                      <tr key={b.name}>
                        <td className="py-1.5 pr-2">
                          <div className="font-medium text-slate-900">{b.name}</div>
                          <div className="text-[10px] text-slate-500">{b.dismissal}</div>
                        </td>
                        <td className="px-1.5 text-right font-mono font-bold text-slate-900 tabular-nums">{b.runs}</td>
                        <td className="px-1.5 text-right font-mono text-slate-600 tabular-nums">{b.balls}</td>
                        <td className="px-1.5 text-right font-mono text-slate-500 tabular-nums">{b.fours}</td>
                        <td className="px-1.5 text-right font-mono text-slate-500 tabular-nums">{b.sixes}</td>
                        <td className="pl-1.5 text-right font-mono text-slate-600 tabular-nums">{b.strikeRate}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stadium-border text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-2">Bowler</th>
                    <th className="py-1.5 px-1.5 text-right">O</th>
                    <th className="py-1.5 px-1.5 text-right">R</th>
                    <th className="py-1.5 px-1.5 text-right">W</th>
                    <th className="py-1.5 pl-1.5 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stadium-border/70">
                  {activeInn.bowlers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-center text-slate-400">
                        No bowling records yet.
                      </td>
                    </tr>
                  ) : (
                    activeInn.bowlers.map((bw) => (
                      <tr key={bw.name}>
                        <td className="py-1.5 pr-2 font-medium text-slate-900">{bw.name}</td>
                        <td className="px-1.5 text-right font-mono text-slate-600 tabular-nums">{bw.overs}</td>
                        <td className="px-1.5 text-right font-mono text-slate-600 tabular-nums">{bw.runs}</td>
                        <td className="px-1.5 text-right font-mono font-bold text-emerald-700 tabular-nums">{bw.wickets}</td>
                        <td className="pl-1.5 text-right font-mono text-slate-600 tabular-nums">{bw.economy}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
