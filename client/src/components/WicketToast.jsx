import { X, AlertTriangle } from 'lucide-react';

export default function WicketToast({ event, onDismiss }) {
  if (!event) return null;
  const { ball } = event;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-2xl border border-rose-300 bg-white/95 p-3.5 shadow-xl shadow-rose-900/15 ring-1 ring-rose-500/20 backdrop-blur-md lg:bottom-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold tracking-wide text-rose-700">
            WICKET! ({ball.displayBall} ov)
          </p>
          <p className="mt-0.5 text-xs text-slate-700">
            <strong className="text-slate-900">{ball.dismissedBatter || ball.batter}</strong> dismissed ({ball.wicketType}) by{' '}
            {ball.bowler}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss wicket alert"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
