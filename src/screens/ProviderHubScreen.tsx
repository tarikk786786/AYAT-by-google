import {
  CheckCircle2,
  Cpu,
  KeyRound,
  RefreshCw,
  Route,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { selectProviderForCapability } from '../lib/ayatClient.ts';
import type { ProviderCategory, ProviderRegistryItem } from '../types/ayat.ts';

interface ProviderHubScreenProps {
  mode: 'hub' | 'credentials';
  providers: ProviderRegistryItem[];
  onTestProvider: (providerId: string) => Promise<void>;
  onToggleProviderEnabled: (providerId: string) => void;
  testingIds: Record<string, boolean>;
}

const CAPABILITY_TABS: { id: ProviderCategory; label: string }[] = [
  { id: 'llm', label: 'LLM' },
  { id: 'stt', label: 'STT' },
  { id: 'tts', label: 'TTS' },
  { id: 'vad', label: 'VAD' },
  { id: 'vision', label: 'Vision' },
  { id: 'embeddings', label: 'Embeddings' },
  { id: 'developer_platform', label: 'Developer' },
];

export function ProviderHubScreen({
  mode,
  providers,
  onTestProvider,
  onToggleProviderEnabled,
  testingIds,
}: ProviderHubScreenProps) {
  const [routeCategory, setRouteCategory] = useState<ProviderCategory>('llm');
  const [statusFilter, setStatusFilter] = useState<'all' | 'selected' | 'optional' | 'deferred'>('all');

  const routePreview = useMemo(
    () =>
      selectProviderForCapability(providers, routeCategory, {
        preferLocalFirst: true,
        optimizeCost: true,
      }),
    [providers, routeCategory],
  );

  const visibleProviders = useMemo(
    () =>
      providers.filter((p) => {
        if (mode === 'credentials' && p.localFirst) return false;
        if (statusFilter !== 'all' && p.selectionStatus !== statusFilter) return false;
        return true;
      }),
    [providers, mode, statusFilter],
  );

  const renderHealthBadge = (item: ProviderRegistryItem) => {
    if (item.health === 'healthy') {
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono bg-emerald-500/15 text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          HEALTHY
        </span>
      );
    }
    if (item.health === 'local_runtime_only') {
      return (
        <span className="rounded px-2 py-0.5 text-[11px] font-mono bg-cyan-500/15 text-cyan-300">
          LOCAL HOST
        </span>
      );
    }
    if (item.health === 'not_configured') {
      return (
        <span className="rounded px-2 py-0.5 text-[11px] font-mono bg-white/[0.06] text-slate-400">
          NOT CONFIGURED
        </span>
      );
    }
    if (item.health === 'unreachable') {
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono bg-rose-500/15 text-rose-300">
          <XCircle className="h-3 w-3" />
          UNREACHABLE
        </span>
      );
    }
    return (
      <span className="rounded px-2 py-0.5 text-[11px] font-mono bg-amber-500/15 text-amber-300">
        {item.configuredInEnv ? 'READY · UNTESTED' : item.health.toUpperCase()}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {mode === 'credentials' ? (
        <section className="rounded-xl bg-[#141923] border border-cyan-400/25 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            <span>Zero-Browser-Secret Architecture (Server Env &amp; Local OS Keyring)</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            API keys are never stored in browser storage, never rendered in plaintext, and never
            committed to Git. Configure cloud provider keys exclusively via{' '}
            <strong className="text-cyan-200">AI Studio Secrets</strong> (server-side{' '}
            <code className="text-cyan-300">process.env</code>) or your local Windows AYAT OS
            Keyring. If any keys were shared in plain text or chat, rotate them immediately at the
            provider dashboard.
          </p>
        </section>
      ) : (
        /* Capability-Based Automatic Router Preview */
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Route className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Capability-Based Automatic Router &amp; Failover Chain
              </h2>
            </div>
            <div className="flex flex-wrap gap-1">
              {CAPABILITY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRouteCategory(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                    routeCategory === tab.id
                      ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                      : 'bg-[#0E1117] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="text-slate-400">{routePreview.rationale}</div>
              <div className="font-mono text-slate-200 flex flex-wrap items-center gap-1.5">
                <span className="text-cyan-300">
                  1. {routePreview.primary?.name ?? 'None available'}
                </span>
                {routePreview.fallbacks.map((fb, idx) => (
                  <span key={fb.id} className="text-slate-400">
                    → {idx + 2}. {fb.name}
                  </span>
                ))}
              </div>
            </div>
            <div className="shrink-0 text-[11px] font-mono text-emerald-300 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Local-First · Cost Optimized</span>
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(['all', 'selected', 'optional', 'deferred'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30'
                  : 'bg-[#141923] text-slate-400 border border-white/[0.08] hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-400 font-mono tabular-nums">
          {visibleProviders.length} providers listed · Live probes execute server-side only
        </div>
      </div>

      {/* Unified Provider Registry Table / Cards */}
      <div className="space-y-2.5">
        {visibleProviders.map((item) => {
          const isTesting = Boolean(testingIds[item.id]);
          return (
            <div
              key={item.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-100">{item.name}</h3>
                  {renderHealthBadge(item)}
                  <span className="text-[11px] font-mono uppercase text-slate-400">
                    {item.selectionStatus} · {item.costTier.replace('_', ' ')} · P{item.priority}
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{item.selectionReason}</p>

                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Env: {item.envVarName ?? 'None (Local Python)'}</span>
                  <span>·</span>
                  <span>
                    Secret Status:{' '}
                    <strong className={item.configuredInEnv ? 'text-emerald-300' : 'text-slate-400'}>
                      {item.localFirst
                        ? 'Local Only'
                        : item.configuredInEnv
                          ? 'Configured on Server'
                          : 'Not Set'}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>Limits: {item.rateLimits}</span>
                  {item.lastLatencyMs !== null && (
                    <>
                      <span>·</span>
                      <span className="text-cyan-300 tabular-nums">{item.lastLatencyMs} ms</span>
                    </>
                  )}
                </div>

                <div className="text-[11px] text-slate-300 bg-[#0E1117] border border-white/[0.06] rounded px-2.5 py-1.5 font-mono">
                  {item.lastTestMessage}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleProviderEnabled(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    item.enabled
                      ? 'bg-white/[0.08] text-slate-100 hover:bg-white/[0.14]'
                      : 'bg-white/[0.03] text-slate-500 ring-1 ring-white/[0.08]'
                  }`}
                >
                  {item.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={() => onTestProvider(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-3 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                  <span>{item.localFirst ? 'Check Status' : 'Live Test'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
