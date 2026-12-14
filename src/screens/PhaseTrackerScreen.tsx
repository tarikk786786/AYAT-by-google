import { CheckCircle2, Cpu, Download, Play, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PhaseSpecDistributionChart } from '../components/TelemetryCharts.tsx';
import {
  Button,
  Panel,
  PanelHeader,
  SelectInput,
  TextInput,
} from '../components/ui/Primitives.tsx';
import { PHASES_92 } from '../data/phases92.ts';
import {
  executeBackendPhase,
  fetchBackendPhases,
  verifyAllBackendPhases,
} from '../lib/ayatClient.ts';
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
      return 'bg-gold-champagne/15 text-gold-champagne';
    case 'Prototype only':
    case 'Existing / needs audit':
      return 'bg-amber-500/15 text-amber-300';
    case 'Blocked':
      return 'bg-rose-500/15 text-rose-300';
    default:
      return 'bg-white/[0.06] text-slate-400';
  }
}

export function PhaseTrackerScreen({ initialHighlightPhase }: PhaseTrackerScreenProps) {
  const [phases, setPhases] = useState<PhaseRecord[]>(PHASES_92);
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'All' | PhaseGroup>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | PhaseStatus>('All');
  const [selectedPhaseNum, setSelectedPhaseNum] = useState<number>(
    initialHighlightPhase ?? PHASES_92[0].phase,
  );
  const [loading, setLoading] = useState(true);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [executingPhase, setExecutingPhase] = useState<number | null>(null);
  const [bannerNote, setBannerNote] = useState<string | null>(null);

  const loadFromBackend = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchBackendPhases();
      if (res.ok && Array.isArray(res.phases) && res.phases.length === 92) {
        setPhases(res.phases);
      }
    } catch {
      // Retain initial seed list if gateway temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFromBackend();
  }, [loadFromBackend]);

  useEffect(() => {
    if (initialHighlightPhase) {
      setSelectedPhaseNum(initialHighlightPhase);
    }
  }, [initialHighlightPhase]);

  const selected = useMemo(
    () => phases.find((p) => p.phase === selectedPhaseNum) ?? phases[0],
    [phases, selectedPhaseNum],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return phases.filter((p) => {
      if (groupFilter !== 'All' && p.group !== groupFilter) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.phase) === q ||
        `phase ${p.phase}`.includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.purpose.toLowerCase().includes(q) ||
        p.studioCoverage.toLowerCase().includes(q) ||
        (p.backend?.capabilityKey.toLowerCase().includes(q) ?? false) ||
        (p.backend?.module.toLowerCase().includes(q) ?? false)
      );
    });
  }, [phases, query, groupFilter, statusFilter]);

  const stats = useMemo(() => {
    const counts = {
      tested: 0,
      implemented: 0,
      prototype: 0,
      notStarted: 0,
      blocked: 0,
    };
    for (const p of phases) {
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
  }, [phases]);

  const handleRunPhase = async (phaseNum: number) => {
    setExecutingPhase(phaseNum);
    setBannerNote(null);
    try {
      const res = await executeBackendPhase(phaseNum, { query: 'AYAT' });
      if (res.phase) {
        setPhases((prev) => prev.map((item) => (item.phase === phaseNum ? res.phase! : item)));
      } else {
        await loadFromBackend();
      }
      setBannerNote(
        `Phase ${phaseNum} (${res.capabilityKey ?? 'backend'}) -> ${res.status ?? 'done'} (${res.latencyMs ?? 0}ms)`,
      );
    } catch (err) {
      setBannerNote(`Phase ${phaseNum} execution failed: ${String(err)}`);
    } finally {
      setExecutingPhase(null);
    }
  };

  const handleVerifyAll = async () => {
    setVerifyingAll(true);
    setBannerNote(null);
    try {
      const res = await verifyAllBackendPhases();
      if (Array.isArray(res.phases) && res.phases.length === 92) {
        setPhases(res.phases);
      }
      setBannerNote(
        `Backend verification complete: ${res.verifiedRuns} verified, ${res.windowsHostGated} Windows-host gated, ${res.failedRuns} failed.`,
      );
    } catch (err) {
      setBannerNote(`Backend verification failed: ${String(err)}`);
    } finally {
      setVerifyingAll(false);
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(phases, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ayat-92-phase-backend-matrix.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Truthful Backend Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Panel className="p-3">
          <div className="text-[11px] text-slate-400">Total Phases</div>
          <div className="text-xl font-semibold text-ivory-warm tabular-nums mt-0.5">{phases.length}</div>
          <div className="text-[11px] text-slate-500">Python backend authority</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[11px] text-slate-400">Tested</div>
          <div className="text-xl font-semibold text-emerald-300 tabular-nums mt-0.5">
            {stats.tested}
          </div>
          <div className="text-[11px] text-slate-500">Backend runs verified</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[11px] text-slate-400">Implemented / Active</div>
          <div className="text-xl font-semibold text-gold-champagne tabular-nums mt-0.5">
            {stats.implemented}
          </div>
          <div className="text-[11px] text-slate-500">Handlers &amp; connectors</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[11px] text-slate-400">Prototype / Audit</div>
          <div className="text-xl font-semibold text-amber-300 tabular-nums mt-0.5">
            {stats.prototype}
          </div>
          <div className="text-[11px] text-slate-500">Windows host bound</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[11px] text-slate-400">Optional / Blocked</div>
          <div className="text-xl font-semibold text-slate-300 tabular-nums mt-0.5">
            {stats.notStarted + stats.blocked}
          </div>
          <div className="text-[11px] text-slate-500">{stats.blocked} HW blocked</div>
        </Panel>
      </div>

      {/* Live Backend Action Bar */}
      <Panel className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Cpu className="h-4 w-4 text-gold-champagne" />
          <span>
            {loading
              ? 'Hydrating 92-phase capability matrix from Python SQLite backend...'
              : 'All 92 capabilities registered in Python backend (ayat/phases/engine.py) & SQLite v6.'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void loadFromBackend()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 text-slate-300 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button variant="primary" onClick={() => void handleVerifyAll()} disabled={verifyingAll}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{verifyingAll ? 'Verifying 92 Backend Phases...' : 'Verify All 92 Phases (Backend)'}</span>
          </Button>
        </div>
      </Panel>

      {bannerNote && (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200">
          {bannerNote}
        </div>
      )}

      {/* Recharts 92-Phase Cohort Coverage Chart */}
      <PhaseSpecDistributionChart phases={phases} />

      {/* Filters */}
      <Panel className="p-3.5 flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-500 absolute start-3 top-2.5" />
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by phase (1–92), title, backend capability, or module..."
            className="ps-9"
          />
        </div>
        <SelectInput
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value as 'All' | PhaseGroup)}
          aria-label="Filter by phase group"
          className="md:w-64"
        >
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </SelectInput>
        <SelectInput
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | PhaseStatus)}
          aria-label="Filter by phase status"
          className="md:w-52"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              Status: {s}
            </option>
          ))}
        </SelectInput>
        <Button variant="secondary" onClick={exportJson}>
          <Download className="h-3.5 w-3.5 text-gold-champagne" />
          <span>Export JSON</span>
        </Button>
      </Panel>

      {/* Split List + Backend Capability Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Panel className="lg:col-span-7 overflow-hidden">
          <PanelHeader
            title={`Master Phase Index (${filtered.length} of 92)`}
            action={<span className="text-xs font-mono text-slate-500">Live Backend Capabilities</span>}
          />
          <div className="max-h-[580px] overflow-y-auto divide-y divide-white/[0.05]">
            {filtered.map((p) => {
              const isSelected = selected.phase === p.phase;
              return (
                <button
                  key={p.phase}
                  type="button"
                  onClick={() => setSelectedPhaseNum(p.phase)}
                  className={`w-full px-4 py-2.5 text-start flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-emerald-deep/45' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="font-mono text-xs text-gold-champagne w-9 shrink-0 tabular-nums">
                      P{String(p.phase).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ivory-warm truncate">
                        {p.title}
                        {p.optional && (
                          <span className="ms-2 text-[10px] font-mono text-amber-300">
                            [OPTIONAL]
                          </span>
                        )}
                        {p.buildTimeOnly && (
                          <span className="ms-2 text-[10px] font-mono text-gold-champagne">
                            [BUILD-TIME ONLY]
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.backend ? `${p.backend.capabilityKey} · ${p.backend.module}` : p.studioCoverage}
                      </div>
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
        </Panel>

        {/* Backend Phase Inspector */}
        <Panel className="lg:col-span-5 p-5 space-y-4 h-fit">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-gold-champagne">
                PHASE {String(selected.phase).padStart(2, '0')} OF 92
              </span>
              <span className={`rounded px-2 py-0.5 text-[11px] font-mono ${statusTone(selected.status)}`}>
                {selected.status}
              </span>
            </div>
            <h2 className="text-base font-semibold text-ivory-warm">{selected.title}</h2>
            <div className="text-xs text-slate-400">{selected.group}</div>
            <Button
              variant="primary"
              className="w-full justify-center"
              onClick={() => void handleRunPhase(selected.phase)}
              disabled={executingPhase === selected.phase}
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {executingPhase === selected.phase
                  ? 'Executing in Python Backend...'
                  : `Execute Backend Capability (${selected.backend?.capabilityKey ?? `P${selected.phase}`})`}
              </span>
            </Button>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">Purpose</div>
              <p className="text-slate-200 leading-relaxed">{selected.purpose}</p>
            </div>

            {selected.backend && (
              <div className="rounded-lg bg-[#0E1315] border border-emerald-500/20 p-3 space-y-2">
                <div className="text-[11px] font-mono uppercase text-emerald-300">
                  Python Backend Binding
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Module</span>
                    <span className="font-mono text-slate-200">{selected.backend.module}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Capability Key</span>
                    <span className="font-mono text-gold-champagne">{selected.backend.capabilityKey}</span>
                  </div>
                </div>
                {selected.backend.endpoints.length > 0 && (
                  <div className="text-[11px]">
                    <span className="text-slate-500 block">Endpoints</span>
                    <span className="font-mono text-slate-300">
                      {selected.backend.endpoints.join(', ')}
                    </span>
                  </div>
                )}
                {selected.backend.dbTables.length > 0 && (
                  <div className="text-[11px]">
                    <span className="text-slate-500 block">SQLite Tables</span>
                    <span className="font-mono text-slate-300">
                      {selected.backend.dbTables.join(', ')}
                    </span>
                  </div>
                )}
                {selected.backend.lastRun && (
                  <div className="pt-1 border-t border-white/[0.06]">
                    <div className="text-[11px] text-emerald-300 mb-1">
                      Last Backend Run: {selected.backend.lastRun.status} ({selected.backend.lastRun.latencyMs}ms)
                    </div>
                    <pre className="max-h-36 overflow-auto rounded bg-black/40 p-2 text-[10px] font-mono text-slate-300">
                      {JSON.stringify(selected.backend.lastRun.output ?? {}, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
                <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Mark-LVIII Relevance
                </div>
                <div className="text-ivory-warm font-medium">{selected.markLviiiRelevance}</div>
              </div>
              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
                <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                  Studio Surface
                </div>
                <div className="text-ivory-warm font-medium">{selected.studioCoverage}</div>
              </div>
            </div>

            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">
                Verification Evidence
              </div>
              <p className="text-emerald-200/90 leading-relaxed">{selected.evidence}</p>
            </div>

            <div className="rounded-lg bg-[#0E1315] border border-amber-400/20 p-3">
              <div className="text-[11px] font-mono uppercase text-amber-300 mb-1">
                Known Limitations &amp; Remaining Work
              </div>
              <p className="text-slate-300 leading-relaxed">{selected.knownLimitations}</p>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
