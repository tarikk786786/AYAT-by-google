import {
  Activity,
  Check,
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
import { ProviderLatencyChart } from '../components/TelemetryCharts.tsx';
import { Button, Panel, PanelHeader, SelectInput, StatusToneText, TextInput } from '../components/ui/Primitives.tsx';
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
  selectedProviderId?: string;
  onSelectPreferredProvider?: (providerId: string) => Promise<void>;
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
  selectedProviderId,
  onSelectPreferredProvider,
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
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [inferResult, setInferResult] = useState<{
    ok: boolean;
    providerName?: string;
    model?: string;
    output?: string;
    latencyMs?: number;
    estimatedTokens?: number;
    failoverUsed?: boolean;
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
        defaultLlmProvider: selectedProviderId || runtimeConfig?.defaultLlmProvider || 'openrouter',
        preserveDefault,
        circuitStates,
      }),
    [providers, selectedTask, manualProviderId, selectedProviderId, runtimeConfig, preserveDefault, circuitStates],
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

  const renderHealthText = (item: ProviderRegistryItem) => {
    if (item.health === 'healthy') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 uppercase">
          <CheckCircle2 className="h-3 w-3" />
          HEALTHY
        </span>
      );
    }
    if (item.health === 'local_runtime_only') return <StatusToneText tone="info">LOCAL HOST</StatusToneText>;
    if (item.health === 'not_configured') return <StatusToneText tone="muted">NOT CONFIGURED</StatusToneText>;
    if (item.health === 'unreachable') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-rose-300 uppercase">
          <XCircle className="h-3 w-3" />
          UNREACHABLE
        </span>
      );
    }
    return (
      <StatusToneText tone="warning">
        {item.configuredInEnv ? 'READY · UNTESTED' : item.health.toUpperCase()}
      </StatusToneText>
    );
  };

  return (
    <div className="space-y-5">
      {mode === 'credentials' ? (
        <section className="space-y-4">
          <Panel className="p-4 space-y-2 border-gold-champagne/30">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <KeyRound className="h-4 w-4 text-gold-champagne" />
                <span>Server-Side Environment &amp; Secret Accountability (24 Variables)</span>
              </div>
              <StatusToneText tone="healthy">Zero Browser Secrets</StatusToneText>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every API key, base URL, AYAT connectivity URL, and companion default loads dynamically
              from server <code className="text-gold-champagne">process.env</code>. Configure secrets in
              AI Studio Secrets or local untracked <code>.env</code> / OS Keyring.
            </p>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E1315] border-b border-white/[0.08] text-[11px] font-mono uppercase text-slate-400">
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
                      <td className="px-3.5 py-2 font-mono text-gold-champagne whitespace-nowrap">
                        {row.variable}
                      </td>
                      <td className="px-3.5 py-2 text-slate-200 whitespace-nowrap">{row.provider}</td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <StatusToneText
                          tone={row.configured ? 'healthy' : row.kind === 'secret' ? 'muted' : 'info'}
                        >
                          {row.configured ? 'Env Set' : row.kind === 'secret' ? 'Not Set' : 'Default'}
                        </StatusToneText>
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
          </Panel>
        </section>
      ) : (
        <>
          <ProviderLatencyChart providers={providers} />

          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Route className="h-4 w-4 text-gold-champagne" />
                  <span>Task-Specific Automatic Routing &amp; Live Failover Bench</span>
                </span>
              }
              action={
                <Button
                  size="sm"
                  variant="primary"
                  disabled={verifyingAll}
                  onClick={() => void onVerifyAllProviders()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${verifyingAll ? 'animate-spin' : ''}`} />
                  <span>{verifyingAll ? 'Verifying All...' : 'Verify All Providers'}</span>
                </Button>
              }
            />

            <div className="p-4 space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {TASK_PROFILES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTask(t.id)}
                    className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                      selectedTask === t.id
                        ? 'bg-emerald-deep/80 text-ivory-warm border border-gold-champagne/45 font-medium'
                        : 'bg-[#0E1315] text-slate-400 border border-white/[0.06] hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                <div className="lg:col-span-8 rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-1.5">
                  <div className="text-slate-400">{routePreview.rationale}</div>
                  <div className="font-mono text-slate-200 flex flex-wrap items-center gap-1.5">
                    <span className="text-gold-champagne">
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
                      Defaults: {runtimeConfig.assistantName} ({runtimeConfig.ownerName}) · Preferred:{' '}
                      {selectedProviderId || runtimeConfig.defaultLlmProvider} · Lang:{' '}
                      {runtimeConfig.defaultLanguageMode}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Manual Provider Override</span>
                    <SelectInput
                      value={manualProviderId}
                      onChange={(e) => setManualProviderId(e.target.value)}
                    >
                      <option value="">Automatic Task Routing</option>
                      {llmProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.configuredInEnv ? 'Env Active' : 'Not Set'})
                        </option>
                      ))}
                    </SelectInput>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preserveDefault}
                      onChange={(e) => setPreserveDefault(e.target.checked)}
                      className="accent-gold-champagne"
                    />
                    <span>Preserve DEFAULT_LLM_PROVIDER</span>
                  </label>
                </div>
              </div>

              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <TextInput
                    value={inferPrompt}
                    onChange={(e) => setInferPrompt(e.target.value)}
                    aria-label="Bounded live inference test prompt"
                    className="flex-1"
                  />
                  <SelectInput
                    value={inferLanguage}
                    onChange={(e) => setInferLanguage(e.target.value as SpokenLanguage)}
                    aria-label="Inference language"
                    className="sm:w-32"
                  >
                    <option value="hinglish">Hinglish</option>
                    <option value="urdu">Urdu</option>
                  </SelectInput>
                  <Button
                    variant="secondary"
                    disabled={inferRunning}
                    onClick={() => void handleRunLiveInference()}
                  >
                    <Play className="h-3.5 w-3.5 text-gold-champagne" />
                    <span>{inferRunning ? 'Running...' : 'Run Live Inference'}</span>
                  </Button>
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
            </div>
          </Panel>
        </>
      )}

      {/* Provider Cards */}
      <div className="space-y-2.5">
        {visibleProviders.map((item) => {
          const isTesting = Boolean(testingIds[item.id]);
          const circuit = item.circuitState ?? 'closed';
          const isPrimaryLlm = selectedProviderId === item.id;
          const canBePrimary = !item.localFirst && item.categories.includes('llm');

          return (
            <Panel
              key={item.id}
              className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
            >
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Cpu className="h-4 w-4 text-gold-champagne shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-100">{item.name}</h3>
                  {renderHealthText(item)}
                  <span className="text-slate-600">·</span>
                  <StatusToneText
                    tone={circuit === 'closed' ? 'healthy' : circuit === 'open' ? 'danger' : 'warning'}
                  >
                    Circuit: {circuit}
                  </StatusToneText>
                  <span className="text-slate-600">·</span>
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
                      <span className="text-gold-champagne tabular-nums">{item.lastLatencyMs} ms</span>
                    </>
                  )}
                </div>

                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Endpoint: {item.activeBaseUrl ?? item.officialEndpoint}</span>
                  <span>·</span>
                  <span>Capabilities: {item.capabilities.join(', ')}</span>
                </div>

                <div className="text-[11px] text-slate-300 bg-[#0E1315] border border-white/[0.06] rounded px-2.5 py-1.5 font-mono flex flex-wrap items-center justify-between gap-2">
                  <span>{item.lastTestMessage}</span>
                  {item.lastSuccessAt && (
                    <span className="text-emerald-400/80 text-[10px]">
                      Last OK: {new Date(item.lastSuccessAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap lg:flex-col items-end gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  {canBePrimary && onSelectPreferredProvider && (
                    <Button
                      size="sm"
                      variant={isPrimaryLlm ? 'primary' : 'outline'}
                      disabled={selectingId === item.id}
                      onClick={() => {
                        setSelectingId(item.id);
                        void onSelectPreferredProvider(item.id).finally(() => setSelectingId(null));
                      }}
                    >
                      {isPrimaryLlm && <Check className="h-3 w-3" />}
                      <span>{isPrimaryLlm ? 'Active Brain LLM' : 'Set Primary'}</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onToggleProviderEnabled(item.id)}
                  >
                    {item.enabled ? 'Enabled' : 'Disabled'}
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isTesting}
                    onClick={() => void onTestProvider(item.id, true)}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>{item.localFirst ? 'Check' : 'Test & Retry'}</span>
                  </Button>
                </div>

                {circuit !== 'closed' && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void onResetCircuit(item.id)}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Circuit</span>
                  </Button>
                )}
              </div>
            </Panel>
          );
        })}
      </div>

      <Panel className="px-4 py-3 text-[11px] text-slate-400 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Every healthy status reflects a live HTTP probe or verified runtime daemon check.</span>
        </span>
        <span className="font-mono flex items-center gap-1 text-slate-500">
          <Activity className="h-3 w-3" />
          <span>Circuit threshold: 3 failures / 60s</span>
        </span>
      </Panel>
    </div>
  );
}
