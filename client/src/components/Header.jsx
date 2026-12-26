import { Bell, BellOff, LogOut, Radio, RefreshCw, Shield, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function Header({
  status,
  lastSeq,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  onOpenAuth,
  onReconnect,
}) {
  const { user, logout } = useAuth();

  const statusMeta = {
    live: {
      label: 'LIVE',
      classes: 'border-emerald-300 bg-emerald-50 text-emerald-700',
      dot: 'bg-emerald-500 animate-pulse',
    },
    connecting: {
      label: 'CONNECTING',
      classes: 'border-amber-300 bg-amber-50 text-amber-800',
      dot: 'bg-amber-500 animate-pulse',
    },
    reconnecting: {
      label: 'RECONNECTING',
      classes: 'border-amber-300 bg-amber-50 text-amber-800',
      dot: 'bg-amber-500 animate-ping',
    },
    offline: {
      label: 'OFFLINE',
      classes: 'border-rose-300 bg-rose-50 text-rose-700',
      dot: 'bg-rose-500',
    },
  }[status] || {
    label: 'CONNECTING',
    classes: 'border-slate-300 bg-slate-100 text-slate-700',
    dot: 'bg-slate-400',
  };

  return (
    <header className="sticky top-0 z-30 border-b border-stadium-border bg-white/90 backdrop-blur-md">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-emerald-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to match centre
      </a>

      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-600/25">
            <Radio className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                Krikbuzz <span className="text-emerald-600">Live</span>
              </span>
            </div>
            <p className="hidden text-[10px] font-medium uppercase tracking-widest text-slate-500 sm:block">
              Seq #{lastSeq} • Real-Time Match Centre
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onReconnect}
            title="Live stream status — click to test reconnect replay"
            aria-label={`Connection status: ${statusMeta.label}. Last sequence ${lastSeq}. Activate to reconnect and replay missed balls.`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide transition hover:brightness-95 ${statusMeta.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
            <span>{statusMeta.label}</span>
            {status === 'reconnecting' && <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-pressed={wicketAlertsEnabled}
            aria-label={wicketAlertsEnabled ? 'Disable wicket alerts' : 'Enable wicket push alerts'}
            title={wicketAlertsEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition sm:w-auto sm:gap-1.5 sm:px-2.5 ${
              wicketAlertsEnabled
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-stadium-border bg-stadium-card text-slate-600 hover:border-slate-400 hover:text-slate-900'
            }`}
          >
            {wicketAlertsEnabled ? (
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden text-xs font-medium sm:inline">Alerts</span>
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-stadium-border bg-stadium-elevated/70 px-2.5 py-1 text-xs font-medium text-slate-800 sm:flex">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                )}
                <span className="max-w-[110px] truncate">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stadium-border bg-stadium-card text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
