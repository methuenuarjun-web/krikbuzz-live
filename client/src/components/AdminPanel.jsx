import { useState } from 'react';
import { Shield, Play, Pause, RotateCcw, Zap, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function AdminPanel({ matchId }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  if (!user || user.role !== 'admin') return null;

  async function trigger(payload, label) {
    setBusy(true);
    setNote('');
    try {
      await api.simulate(matchId, payload);
      setNote(label);
    } catch (err) {
      setNote(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-300 bg-amber-50/70 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Admin Simulator Controls</span>
        </div>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" aria-hidden="true" />}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ count: 1 }, 'Bowled 1 random delivery')}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 border border-emerald-300 hover:bg-emerald-200/70 disabled:opacity-50"
        >
          <Zap className="h-3 w-3" aria-hidden="true" /> +1 Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ runs: 4 }, 'Forced a FOUR!')}
          className="rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200/70 disabled:opacity-50"
        >
          4
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ runs: 6 }, 'Forced a SIX!')}
          className="rounded-lg border border-violet-300 bg-violet-100 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-200/70 disabled:opacity-50"
        >
          6
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ isWicket: true, wicketType: 'bowled' }, 'Forced a WICKET!')}
          className="rounded-lg border border-rose-300 bg-rose-100 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-200/70 disabled:opacity-50"
        >
          Wicket
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ action: 'start' }, 'Auto-simulator resumed')}
          className="inline-flex items-center gap-1 rounded-lg border border-stadium-border bg-white px-2.5 py-1.5 text-[11px] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
        >
          <Play className="h-3 w-3" aria-hidden="true" /> Auto
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ action: 'stop' }, 'Auto-simulator paused')}
          className="inline-flex items-center gap-1 rounded-lg border border-stadium-border bg-white px-2.5 py-1.5 text-[11px] text-slate-700 hover:border-amber-400 hover:bg-amber-50"
        >
          <Pause className="h-3 w-3" aria-hidden="true" /> Pause
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ action: 'reset' }, 'Started fresh match cycle')}
          className="inline-flex items-center gap-1 rounded-lg border border-stadium-border bg-white px-2.5 py-1.5 text-[11px] text-slate-700 hover:border-rose-400 hover:bg-rose-50"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" /> New Cycle
        </button>
      </div>

      {note && <p className="mt-2 text-[11px] text-amber-900">{note}</p>}
    </section>
  );
}
