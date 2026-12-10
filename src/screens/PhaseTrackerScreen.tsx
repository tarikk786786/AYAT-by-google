import { Download, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PHASES_92 } from '../data/phases92.ts';
import type { PhaseGroup, PhaseRecord, PhaseStatus } from '../types/ayat.ts';

interface PhaseTrackerScreenProps {
  initialHighlightPhase?: number | null;
}

const GROUPS: ('All' | PhaseGroup)[] = [
  'All',
  'Phases 1–5 · Core Foundation',
  'Phases 6–10 · Companion Experience',
  'Phases 11–15 · Intelligence & Planning',
  'Phases 16–20 · Autonomy & Trust',
  'Phases 21–33 · Expanded Architecture',
  'Phases 34–60 · Universal Capabilities',
  'Phases 61–75 · Integration & Launch',
  'Phases 76–92 · Cross-Cutting & Governance',
];

const STATUSES: ('All' | PhaseStatus)[] = [
  'All',
  'Tested',
  'Implemented / unverified',
  'In progress',
  'Prototype only',
  'Existing / needs audit',
  'Not started',
  'Blocked',
  'Hardware verified',
  'Complete',
];

function statusTone(status: PhaseStatus): string {
  switch (status) {
    case 'Complete':
    case 'Hardware verified':
    case 'Tested':
      return 'bg-emerald-500/15 text-emerald-300';
    case 'Implemented / unverified':
    case 'In progress':
      return 'bg-cyan-500/15 text-cyan-300';
    case 'Prototype only':
    case 'Existing / needs audit':
      return 'bg-violet-500/15 text-violet-300';
    case 'Blocked':
      return 'bg-rose-500/15 text-rose-300';
    default:
      return 'bg-white/[0.06] text-slate-400';
  }
}

export function PhaseTrackerScreen({ initialHighlightPhase }: PhaseTrackerScreenProps) {
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'All' | PhaseGroup>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | PhaseStatus>('All');
  const [selected, setSelected] = useState<PhaseRecord>(
    PHASES_92.find((p) => p.phase === initialHighlightPhase) ?? PHASES_92[0],
  );

  useEffect(() => {
    if (initialHighlightPhase) {
      const match = PHASES_92.find((p) => p.phase === initialHighlightPhase);
      if (match) setSelected(match);
    }
  }, [initialHighlightPhase]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PHASES_92.filter((p) => {
      if (groupFilter !== 'All' && p.group !== groupFilter) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.phase) === q ||
        `phase ${p.phase}`.includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.purpose.toLowerCase().includes(q) ||
        p.studioCoverage.toLowerCase().includes(q)
      );
    });
  }, [query, groupFilter, statusFilter]);

  const stats = useMemo(() => {
    const counts = {
      tested: 0,
      implemented: 0,
      prototype: 0,
      notStarted: 0,
      blocked: 0,
    };
    for (const p of PHASES_92) {
      if (p.status === 'Tested' || p.status === 'Hardware verified' || p.status === 'Complete')
        counts.tested += 1;
      else if (p.status === 'Implemented / unverified' || p.status === 'In progress')
        counts.implemented += 1;
      else if (p.status === 'Prototype only' || p.status === 'Existing / needs audit')
        counts.prototype += 1;
      else if (p.status === 'Blocked') counts.blocked += 1;
      else counts.notStarted += 1;
    }
    return counts;
  }, []);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(PHASES_92, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ayat-92-phase-tracker.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Truthful Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3">
          <div className="text-[11px] text-slate-400">Total Phases</div>
          <div className="text-xl font-semibold text-slate-100 tabular-nums mt-0.5">92</div>
          <div className="text-[11px] text-slate-500">Exact spec numbering</div>
        </div>
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3">
          <div className="text-[11px] text-slate-400">Tested</div>
          <div className="text-xl font-semibold text-emerald-300 tabular-nums mt-0.5">
            {stats.tested}
          </div>
          <div className="text-[11px] text-slate-500">Automated checks passed</div>
        </div>
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3">
          <div className="text-[11px] text-slate-400">Implemented / Active</div>
          <div className="text-xl font-semibold text-cyan-300 tabular-nums mt-0.5">
            {stats.implemented}
          </div>
          <div className="text-[11px] text-slate-500">Studio UI &amp; gateway</div>
        </div>
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3">
          <div className="text-[11px] text-slate-400">Prototype / Audit</div>
          <div className="text-xl font-semibold text-violet-300 tabular-nums mt-0.5">
            {stats.prototype}
          </div>
          <div className="text-[11px] text-slate-500">Host runtime binding</div>
        </div>
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3">
          <div className="text-[11px] text-slate-400">Not Started / Blocked</div>
          <div className="text-xl font-semibold text-slate-300 tabular-nums mt-0.5">
            {stats.notStarted + stats.blocked}
          </div>
          <div className="text-[11px] text-slate-500">{stats.blocked} HW blocked</div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3.5 flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by phase number (1–92), title, or studio module..."
            className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value as 'All' | PhaseGroup)}
          aria-label="Filter by phase group"
          className="rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200"
        >
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | PhaseStatus)}
          aria-label="Filter by phase status"
          className="rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-1.5 text-xs text-slate-200"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              Status: {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={exportJson}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-100 cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-cyan-400" />
          <span>Export JSON</span>
        </button>
      </div>

      {/* Split List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#0E1117] text-xs font-mono text-slate-400 flex justify-between">
            <span>Showing {filtered.length} of 92 phases</span>
            <span>Click a row to inspect evidence</span>
          </div>
          <div className="max-h-[540px] overflow-y-auto divide-y divide-white/[0.05]">
            {filtered.map((p) => {
              const isSelected = selected.phase === p.phase;
              return (
                <button
                  key={p.phase}
                  type="button"
                  onClick={() => setSelected(p)}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-cyan-500/12' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="font-mono text-xs text-cyan-300 w-9 shrink-0 tabular-nums">
                      P{String(p.phase).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate">
                        {p.title}
                        {p.optional && (
                          <span className="ml-2 text-[10px] font-mono text-amber-300">
                            [OPTIONAL]
                          </span>
                        )}
                        {p.buildTimeOnly && (
                          <span className="ml-2 text-[10px] font-mono text-violet-300">
                            [BUILD-TIME ONLY]
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{p.studioCoverage}</div>
                    </div>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-mono shrink-0 ${statusTone(p.status)}`}
                  >
                    {p.status}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Phase Inspector */}
        <aside className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-4 h-fit">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-cyan-300">
                PHASE {String(selected.phase).padStart(2, '0')} OF 92
              </span>
              <span className={`rounded px-2 py-0.5 text-[11px] font-mono ${statusTone(selected.status)}`}>
                {selected.status}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-100">{selected.title}</h2>
            <div className="text-xs text-slate-400">{selected.group}</div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">Purpose</div>
              <p className="text-slate-200 leading-relaxed">{selected.purpose}</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
                <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Mark-LVIII Relevance
                </div>
                <div className="text-slate-100 font-medium">{selected.markLviiiRelevance}</div>
              </div>
              <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
                <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Studio Module
                </div>
                <div className="text-slate-100 font-medium">{selected.studioCoverage}</div>
              </div>
            </div>

            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                Adaptation Strategy
              </div>
              <p className="text-slate-300 leading-relaxed">{selected.adaptationStrategy}</p>
            </div>

            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                Verification Evidence
              </div>
              <p className="text-emerald-200/90 leading-relaxed">{selected.evidence}</p>
            </div>

            <div className="rounded-lg bg-[#0E1117] border border-amber-400/20 p-3">
              <div className="text-[11px] font-mono uppercase text-amber-300 mb-1">
                Known Limitations &amp; Remaining Work
              </div>
              <p className="text-slate-300 leading-relaxed">{selected.knownLimitations}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
