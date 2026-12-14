import { Activity, AlertCircle, Bot, Clock, RefreshCw, Wrench } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchAgentEvents, fetchAgentsSummary } from '../lib/ayatClient.ts';
import type { AgentPanelSummary, AgentTraceEvent } from '../types/ayat.ts';

export function AgentsObservabilityScreen() {
  const [agents, setAgents] = useState<AgentPanelSummary[]>([]);
  const [events, setEvents] = useState<AgentTraceEvent[]>([]);
  const [selectedId, setSelectedId] = useState<string>('ORIN');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentsRes, eventsRes] = await Promise.all([
        fetchAgentsSummary(),
        fetchAgentEvents(40),
      ]);
      if (!agentsRes.ok) {
        setError(agentsRes.error || 'Failed to load agent telemetry');
      } else {
        setAgents(agentsRes.agents || []);
      }
      if (eventsRes.ok) {
        setEvents(eventsRes.events || []);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = agents.find((a) => a.id === selectedId) || agents[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-editorial font-bold text-ivory-warm">AI Agents & Observability</h2>
          <p className="text-sm text-[#9aa5b1]">
            Live execution status, assigned tools, duration, and trace events across AYAT&apos;s 7 operational roles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-gold-champagne/30 bg-emerald-deep/40 px-3.5 py-2 text-xs font-medium text-ivory-warm hover:bg-emerald-deep/60 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Telemetry
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {agents.map((agent) => {
          const active = selected?.id === agent.id;
          const isWorking = agent.status === 'working';
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => setSelectedId(agent.id)}
              className={`text-left rounded-2xl border p-3.5 transition-all ${
                active
                  ? 'border-gold-champagne/60 bg-emerald-deep/45 shadow-[0_0_20px_rgba(197,164,109,0.2)]'
                  : 'border-ivory-warm/10 bg-[#0d1216]/80 hover:border-ivory-warm/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-gold-champagne">{agent.id}</span>
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isWorking ? 'bg-emerald-400 animate-pulse' : agent.status === 'ready' ? 'bg-emerald-400' : 'bg-slate-400'
                  }`}
                />
              </div>
              <div className="mt-1 text-xs font-medium text-ivory-warm truncate">{agent.role}</div>
              <div className="mt-2 text-[11px] text-[#9aa5b1] line-clamp-2">{agent.currentOperation}</div>
              <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-[#7c8a96]">
                <span>{agent.executionCount} ops</span>
                <span>{agent.lastDurationMs}ms</span>
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-1 rounded-2xl border border-ivory-warm/10 bg-[#0d1216]/85 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-gold-champagne" />
                <span className="font-mono text-sm font-bold text-ivory-warm">{selected.id}</span>
              </div>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-mono text-emerald-300">
                {selected.status}
              </span>
            </div>
            <p className="text-xs text-[#9aa5b1]">{selected.currentOperation}</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className="text-[10px] text-[#7c8a96]">Executions</div>
                <div className="font-mono text-sm text-ivory-warm">{selected.executionCount}</div>
              </div>
              <div className="rounded-xl bg-black/30 p-2.5">
                <div className="text-[10px] text-[#7c8a96]">Last Duration</div>
                <div className="font-mono text-sm text-ivory-warm">{selected.lastDurationMs} ms</div>
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-ivory-warm mb-2">
                <Wrench className="h-3.5 w-3.5 text-gold-champagne" />
                Assigned Tools ({selected.assignedTools.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selected.assignedTools.length === 0 ? (
                  <span className="text-xs text-[#7c8a96]">No direct tools mapped</span>
                ) : (
                  selected.assignedTools.slice(0, 12).map((t) => (
                    <span key={t} className="rounded-lg border border-ivory-warm/10 bg-white/[0.03] px-2 py-0.5 text-[11px] font-mono text-[#c5d0d8]">
                      {t}
                    </span>
                  ))
                )}
              </div>
            </div>
            {selected.lastError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                Last error: {selected.lastError}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-ivory-warm/10 bg-[#0d1216]/85 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-ivory-warm">
                <Activity className="h-4 w-4 text-gold-champagne" />
                Real-Time Trace & Communication Events
              </div>
              <span className="text-[11px] font-mono text-[#7c8a96]">{events.length} events</span>
            </div>
            <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
              {events.length === 0 ? (
                <div className="text-xs text-[#7c8a96] py-8 text-center">
                  No trace events recorded yet. Run a task, tool, or chat turn to populate live spans.
                </div>
              ) : (
                events.map((evt) => (
                  <div
                    key={evt.event_id}
                    className="rounded-xl border border-ivory-warm/[0.07] bg-black/30 px-3 py-2 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-gold-champagne">{evt.source}</span>
                        <span className="text-xs font-medium text-ivory-warm truncate">{evt.event_type}</span>
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-[#9aa5b1]">
                          {evt.status}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono text-[#7c8a96] truncate">
                        {JSON.stringify(evt.payload)}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-1 text-[10px] font-mono text-[#7c8a96]">
                      <Clock className="h-3 w-3" />
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
