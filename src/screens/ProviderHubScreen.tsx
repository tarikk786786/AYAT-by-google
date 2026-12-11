import {
  Activity,
  CheckCircle2,
  Cpu,
  KeyRound,
  Play,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { runBoundedInference } from '../lib/ayatClient.ts';
import {
  selectProviderForTask,
  type DynamicAppConfig,
  type EnvVariableReportRow,
  type RoutingTaskType,
} from '../lib/providerEngine.ts';
import type { ProviderRegistryItem, SpokenLanguage } from '../types/ayat.ts';

interface ProviderHubScreenProps {
  mode: 'hub' | 'credentials';
  providers: ProviderRegistryItem[];
  runtimeConfig: DynamicAppConfig | null;
  envVariables: EnvVariableReportRow[];
  onTestProvider: (providerId: string, force?: boolean) => Promise<void>;
  onVerifyAllProviders: () => Promise<void>;
  onResetCircuit: (providerId: string) => Promise<void>;
  onToggleProviderEnabled: (providerId: string) => void;
  testingIds: Record<string, boolean>;
  verifyingAll: boolean;
}

const TASK_PROFILES: { id: RoutingTaskType; label: string }[] = [
  { id: 'fast_conversation', label: 'Fast Conversation' },
  { id: 'complex_reasoning', label: 'Complex Reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'research', label: 'Research' },
  { id: 'structured_output', label: 'Structured Output' },
  { id: 'stt', label: 'Speech (STT)' },
  { id: 'tts', label: 'Speech (TTS)' },
];

export function ProviderHubScreen({
  mode,
  providers,
  runtimeConfig,
  envVariables,
  onTestProvider,
  onVerifyAllProviders,
  onResetCircuit,
  onToggleProviderEnabled,
  testingIds,
  verifyingAll,
}: ProviderHubScreenProps) {
  const [selectedTask, setSelectedTask] = useState<RoutingTaskType>('fast_conversation');
  const [manualProviderId, setManualProviderId] = useState<string>('');
  const [preserveDefault, setPreserveDefault] = useState(false);
  const [inferPrompt, setInferPrompt] = useState(
    'Briefly confirm active provider health in Hinglish in one sentence.',
  );
  const [inferLanguage, setInferLanguage] = useState<SpokenLanguage>('hinglish');
  const [inferRunning, setInferRunning] = useState(false);
  const [inferResult, setInferResult] = useState<{
    ok: boolean;
    providerName?: string;
    model?: string;
    output?: string;
    latencyMs?: number;
    estimatedTokens?: number;
    failoverUsed?: boolean;
    attempts?: { providerId: string; ok: boolean; latencyMs: number; error?: string }[];
    error?: string;
  } | null>(null);

  const circuitStates = useMemo(
    () => Object.fromEntries(providers.map((p) => [p.id, p.circuitState ?? 'closed'])),
    [providers],
  );

  const routePreview = useMemo(
    () =>
      selectProviderForTask(providers, selectedTask, {
        manualProviderId: manualProviderId || null,
        defaultLlmProvider: runtimeConfig?.defaultLlmProvider ?? 'openrouter',
        preserveDefault,
        circuitStates,
      }),
    [providers, selectedTask, manualProviderId, runtimeConfig, preserveDefault, circuitStates],
  );

  const llmProviders = useMemo(
    () => providers.filter((p) => !p.localFirst && p.categories.includes('llm')),
    [providers],
  );

  const visibleProviders = useMemo(
    () => (mode === 'credentials' ? providers.filter((p) => !p.localFirst) : providers),
    [providers, mode],
  );

  const handleRunLiveInference = async () => {
    setInferRunning(true);
    setInferResult(null);
    try {
      const res = await runBoundedInference({
        prompt: inferPrompt,
        task: selectedTask === 'stt' || selectedTask === 'tts' ? 'fast_conversation' : selectedTask,
        manualProviderId: manualProviderId || null,
        preserveDefault,
        language: inferLanguage,
        maxTokens: 80,
      });
      setInferResult(res);
    } catch (err) {
      setInferResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Inference request failed',
      });
    } finally {
      setInferRunning(false);
    }
  };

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
        <section className="space-y-4">
          <div className="rounded-xl bg-[#141923] border border-cyan-400/25 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <KeyRound className="h-4 w-4 text-cyan-400" />
                <span>Server-Side Environment &amp; Secret Accountability (24 Variables)</span>
              </div>
              <span className="text-[11px] font-mono text-emerald-300">Zero Browser Secrets</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every API key, base URL, AYAT connectivity URL, and companion default loads dynamically
              from server <code className="text-cyan-300">process.env</code>. Set secrets inside{' '}
              <strong>AI Studio Secrets</strong> (or local untracked <code>.env</code> / OS Keyring)
              to activate additional providers automatically.
            </p>
          </div>

          <div className="rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E1117] border-b border-white/[0.08] text-[11px] font-mono uppercase text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Variable</th>
                    <th className="px-3.5 py-2.5">Provider / Subsystem</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Active Value (Safe)</th>
                    <th className="px-3.5 py-2.5">Application Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {envVariables.map((row) => (
                    <tr key={row.variable} className="hover:bg-white/[0.02]">
                      <td className="px-3.5 py-2 font-mono text-cyan-300 whitespace-nowrap">
                        {row.variable}
                      </td>
                      <td className="px-3.5 py-2 text-slate-200 whitespace-nowrap">
                        {row.provider}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
                            row.configured
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : row.kind === 'secret'
                                ? 'bg-white/[0.06] text-slate-400'
                                : 'bg-cyan-500/12 text-cyan-300'
                          }`}
                        >
                          {row.configured
                            ? 'Env Set'
                            : row.kind === 'secret'
                              ? 'Not Set'
                              : 'Default'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-slate-400 max-w-xs truncate">
                        {row.effectiveDisplayValue}
                      </td>
                      <td className="px-3.5 py-2 text-slate-400">{row.applicationUsage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        /* Task-Specific Routing + Controlled Live Inference Bench */
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Route className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Task-Specific Automatic Routing &amp; Live Failover Bench
              </h2>
            </div>
            <button
              type="button"
              disabled={verifyingAll}
              onClick={onVerifyAllProviders}
              className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 text-[#090B10] hover:bg-cyan-400 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${verifyingAll ? 'animate-spin' : ''}`} />
              <span>{verifyingAll ? 'Verifying All...' : 'Verify All Providers'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TASK_PROFILES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTask(t.id)}
                className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                  selectedTask === t.id
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35 font-medium'
                    : 'bg-[#0E1117] text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
            <div className="lg:col-span-8 rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-1.5">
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
              {runtimeConfig && (
                <div className="text-[11px] font-mono text-slate-500 pt-1">
                  Dynamic Defaults: {runtimeConfig.assistantName} ({runtimeConfig.ownerName}) ·
                  LLM: {runtimeConfig.defaultLlmProvider}/{runtimeConfig.defaultLlmModel} · Lang:{' '}
                  {runtimeConfig.defaultLanguageMode}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Manual Provider Override</span>
                <select
                  value={manualProviderId}
                  onChange={(e) => setManualProviderId(e.target.value)}
                  className="w-full rounded bg-[#141923] border border-white/[0.1] px-2 py-1 text-xs text-slate-200"
                >
                  <option value="">Automatic Task Routing</option>
                  {llmProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.configuredInEnv ? 'Env Active' : 'Not Set'})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveDefault}
                  onChange={(e) => setPreserveDefault(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Preserve DEFAULT_LLM_PROVIDER</span>
              </label>
            </div>
          </div>

          {/* Bounded Real Inference Test */}
          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={inferPrompt}
                onChange={(e) => setInferPrompt(e.target.value)}
                aria-label="Bounded live inference test prompt"
                className="flex-1 rounded-md bg-[#141923] border border-white/[0.1] px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              />
              <select
                value={inferLanguage}
                onChange={(e) => setInferLanguage(e.target.value as SpokenLanguage)}
                aria-label="Inference language"
                className="rounded-md bg-[#141923] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="hinglish">Hinglish</option>
                <option value="urdu">Urdu</option>
              </select>
              <button
                type="button"
                disabled={inferRunning}
                onClick={handleRunLiveInference}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-3.5 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{inferRunning ? 'Running...' : 'Run Live Inference'}</span>
              </button>
            </div>

            {inferResult && (
              <div
                className={`rounded-md border p-2.5 text-xs space-y-1 ${
                  inferResult.ok
                    ? 'bg-emerald-500/8 border-emerald-500/25 text-slate-200'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                }`}
              >
                {inferResult.ok ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-emerald-300">
                      <span>
                        LIVE RESPONSE · {inferResult.providerName} ({inferResult.model})
                        {inferResult.failoverUsed ? ' · FAILOVER TRIGGERED' : ''}
                      </span>
                      <span className="tabular-nums">
                        {inferResult.latencyMs}ms · ~{inferResult.estimatedTokens} tok
                      </span>
                    </div>
                    <p className="text-slate-100 leading-relaxed">{inferResult.output}</p>
                  </>
                ) : (
                  <div className="font-mono">{inferResult.error}</div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Provider Cards with Auth, Circuit Breaker, Models, Usage, Latency & Retry */}
      <div className="space-y-2.5">
        {visibleProviders.map((item) => {
          const isTesting = Boolean(testingIds[item.id]);
          const circuit = item.circuitState ?? 'closed';
          return (
            <div
              key={item.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
            >
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-100">{item.name}</h3>
                  {renderHealthBadge(item)}
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
                      circuit === 'closed'
                        ? 'bg-emerald-500/10 text-emerald-300'
                        : circuit === 'open'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    Circuit: {circuit}
                  </span>
                  <span className="text-[11px] font-mono uppercase text-slate-400">
                    {item.costTier.replace('_', ' ')} · P{item.priority}
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{item.selectionReason}</p>

                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Env: {item.envVarName ?? 'None (Local)'}</span>
                  <span>·</span>
                  <span>
                    Auth:{' '}
                    <strong className="text-slate-300 uppercase">
                      {item.lastAuthResult ?? 'untested'}
                    </strong>
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">
                    Usage: {item.requestsTotal ?? 0} req ({item.requestsSucceeded ?? 0} ok /{' '}
                    {item.requestsFailed ?? 0} err · ~{item.estimatedTokens ?? 0} tok)
                  </span>
                  {item.lastLatencyMs !== null && (
                    <>
                      <span>·</span>
                      <span className="text-cyan-300 tabular-nums">{item.lastLatencyMs} ms</span>
                    </>
                  )}
                </div>

                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Endpoint: {item.activeBaseUrl ?? item.officialEndpoint}</span>
                  <span>·</span>
                  <span>Capabilities: {item.capabilities.join(', ')}</span>
                </div>

                <div className="text-[11px] text-slate-300 bg-[#0E1117] border border-white/[0.06] rounded px-2.5 py-1.5 font-mono flex flex-wrap items-center justify-between gap-2">
                  <span>{item.lastTestMessage}</span>
                  {item.lastSuccessAt && (
                    <span className="text-emerald-400/80 text-[10px]">
                      Last OK: {new Date(item.lastSuccessAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>

                {(item.discoveredModels?.length ?? 0) > 0 && (
                  <div className="text-[11px] text-slate-500 font-mono truncate">
                    Models: {item.discoveredModels!.slice(0, 4).join(' · ')}
                    {item.discoveredModels!.length > 4
                      ? ` (+${item.discoveredModels!.length - 4} more)`
                      : ''}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap lg:flex-col items-end gap-2 shrink-0">
                <div className="flex items-center gap-2">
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
                    onClick={() => onTestProvider(item.id, true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-3 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>{item.localFirst ? 'Check' : 'Test & Retry'}</span>
                  </button>
                </div>

                {circuit !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => onResetCircuit(item.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 text-amber-200 px-2.5 py-1 text-[11px] font-mono cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Circuit</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl bg-[#141923] border border-white/[0.08] px-4 py-3 text-[11px] text-slate-400 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>No fake connection badges — every green status reflects a verified live HTTP response.</span>
        </span>
        <span className="font-mono flex items-center gap-1 text-slate-500">
          <Activity className="h-3 w-3" />
          <span>Circuit threshold: 3 failures / 60s</span>
        </span>
      </div>
    </div>
  );
}
