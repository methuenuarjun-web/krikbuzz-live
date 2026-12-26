import { Sparkles } from 'lucide-react';

export default function InningsSummaryCard({ summaries = [] }) {
  if (!summaries || summaries.length === 0) return null;
  const latest = summaries[summaries.length - 1];

  return (
    <section
      aria-label="AI Innings Summary"
      className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              AI Innings {latest.innings} Summary — {latest.battingTeam}
            </h2>
            <p className="font-mono text-[11px] text-violet-700/80 tabular-nums">
              {latest.runs}/{latest.wickets} in {latest.overs} ov • Cycle #{latest.cycle}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-violet-200 bg-violet-100/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-700">
          {latest.generatedBy === 'llm' ? 'LLM Grounded' : 'Stats Grounded'}
        </span>
      </div>

      <p className="mt-2.5 text-sm text-slate-700">{latest.summary}</p>

      <ul className="mt-2.5 space-y-1.5">
        {(latest.highlights || []).map((h, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-slate-700">
            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-violet-100 font-mono text-[10px] font-bold text-violet-700">
              {i + 1}
            </span>
            <span>{h}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
