import {
  Activity,
  ArrowUpRight,
  Cpu,
  HardDrive,
  Mic,
  Radio,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import { VxeOrb } from '../components/VxeOrb.tsx';
import { PHASES_92 } from '../data/phases92.ts';
import type {
  AppearanceConfig,
  ApprovalRequest,
  CanonicalEventEnvelope,
  ChatMessage,
  ConnectionMode,
  ConnectionStatus,
  HardwareSnapshot,
  ProviderRegistryItem,
  ScreenId,
  TaskRecord,
  VoiceState,
} from '../types/ayat.ts';

interface CommandCenterScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  audioLevel: number;
  appearance: AppearanceConfig;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  sampleDataEnabled: boolean;
  providers: ProviderRegistryItem[];
  tasks: TaskRecord[];
  messages: ChatMessage[];
  hardware: HardwareSnapshot | null;
  events: CanonicalEventEnvelope[];
  approvals: ApprovalRequest[];
  onNavigate: (screen: ScreenId) => void;
  onOpenConnectionModal: () => void;
  onReviewApproval: (req: ApprovalRequest) => void;
}

export function CommandCenterScreen({
  voiceState,
  onSetVoiceState,
  audioLevel,
  appearance,
  connectionMode,
  connectionStatus,
  sampleDataEnabled,
  providers,
  tasks,
  messages,
  hardware,
  events,
  approvals,
  onNavigate,
  onOpenConnectionModal,
  onReviewApproval,
}: CommandCenterScreenProps) {
  const configuredCloud = providers.filter((p) => !p.localFirst && p.configuredInEnv).length;
  const selectedProviders = providers.filter((p) => p.selectionStatus === 'selected').length;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const testedPhases = PHASES_92.filter(
    (p) => p.status === 'Tested' || p.status === 'Hardware verified' || p.status === 'Complete',
  ).length;
  const implementedPhases = PHASES_92.filter(
    (p) => p.status === 'Implemented / unverified' || p.status === 'In progress',
  ).length;

  const isConnected = connectionStatus === 'connected';

  return (
    <div className="space-y-5">
      {/* Honest connection banner when Disconnected */}
      {!isConnected && (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-300">
            <Radio className="h-4 w-4 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong className="font-mono text-rose-300">DISCONNECTED</strong> — Local AYAT Python
              runtime is not attached ({connectionMode === 'preview' ? 'Mode C Preview' : connectionMode}).{' '}
              {sampleDataEnabled
                ? 'Explicit SAMPLE preview data is visible below; no local OS or external account actions execute.'
                : 'Enable SAMPLE preview data to inspect control layouts, or connect your local AYAT daemon.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenConnectionModal}
            className="shrink-0 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
          >
            Configure Connection
          </button>
        </div>
      )}

      {/* Primary Hero Row: Focal VXE Core + Quick Command Telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-col items-center justify-between min-h-[320px]">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">AYAT Visual Core</span>
            <span className="font-mono text-slate-400">Hinglish · Urdu</span>
          </div>

          <VxeOrb
            voiceState={voiceState}
            audioLevel={audioLevel}
            appearance={appearance}
            size={208}
            telemetry={
              hardware
                ? {
                    cpuPercent: hardware.cpuPercent,
                    ramPercent: Math.round((hardware.ramUsedGb / hardware.ramTotalGb) * 100),
                    isSample: hardware.isSample,
                  }
                : undefined
            }
          />

          <div className="w-full space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {(['idle', 'listening', 'thinking', 'speaking', 'interrupting'] as VoiceState[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onSetVoiceState(st)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-mono uppercase transition-colors cursor-pointer ${
                      voiceState === st
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                        : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st === 'interrupting' ? 'barge-in' : st}
                  </button>
                ),
              )}
            </div>
            <div className="text-center text-[11px] text-slate-500">
              UI state preview · Voice pipeline authority lives in local AYAT Python runtime
            </div>
          </div>
        </section>

        {/* Right KPI + Quick Actions Panel */}
        <section className="xl:col-span-7 flex flex-col gap-5">
          {/* 4-Column Metric Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('provider-hub')}
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-cyan-400/30 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>API Registry</span>
                <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {selectedProviders}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {configuredCloud} env key{configuredCloud === 1 ? '' : 's'} active
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('phase-tracker')}
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-violet-400/30 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>92-Phase Spec</span>
                <Zap className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {testedPhases + implementedPhases}/92
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {testedPhases} tested · 0 fake HW
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('permissions-security')}
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-amber-400/30 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Approval Gate</span>
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {pendingApprovals.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {sampleDataEnabled ? 'SAMPLE queue' : 'No pending items'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('hardware-system')}
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-blue-400/30 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Host Profile</span>
                <HardDrive className="h-3.5 w-3.5 text-blue-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {hardware ? hardware.profile : 'Offline'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {hardware ? 'SAMPLE · No-Ollama' : 'Local host needed'}
              </div>
            </button>
          </div>

          {/* Conversation Preview & Quick Actions */}
          <div className="flex-1 rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-100">Live Conversation Feed</span>
                {sampleDataEnabled && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                    SAMPLE
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('conversation')}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                <span>Open Console</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {messages.length > 0 ? (
              <div className="space-y-2">
                {messages.slice(-2).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-mono uppercase text-slate-400">
                        {m.role} · {m.language ?? 'hinglish'}
                      </span>
                      <span>{m.providerUsed ?? 'AYAT Runtime'}</span>
                    </div>
                    <p className="text-slate-200 line-clamp-2 leading-relaxed">{m.content}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-4 text-xs text-slate-400">
                No live conversation turns. Connect local AYAT (Mode A) or toggle SAMPLE preview to
                inspect bilingual Hinglish &amp; Urdu transcript rendering.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('voice-lab')}
                className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/25 px-3 py-1.5 text-xs font-medium hover:bg-cyan-500/25 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Voice Lab &amp; VAD</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('provider-hub')}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] text-slate-200 ring-1 ring-white/[0.08] px-3 py-1.5 text-xs font-medium hover:bg-white/[0.1] cursor-pointer"
              >
                <Cpu className="h-3.5 w-3.5 text-violet-300" />
                <span>Test Live APIs</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('phase-tracker')}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] text-slate-200 ring-1 ring-white/[0.08] px-3 py-1.5 text-xs font-medium hover:bg-white/[0.1] cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5 text-blue-300" />
                <span>92-Phase Roadmap</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Operational Row: Tasks, Pending Approvals, Canonical Event Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Tasks */}
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-100">Autonomous Tasks</h2>
            <button
              type="button"
              onClick={() => onNavigate('task-center')}
              className="text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Manage
            </button>
          </div>
          {tasks.length > 0 ? (
            <div className="space-y-2.5">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200 truncate">{t.title}</span>
                    <span className="font-mono text-[10px] uppercase text-slate-400 shrink-0">
                      {t.state.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 rounded-full"
                      style={{ width: `${t.progress}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{t.checkpoint}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-4">
              No active tasks in disconnected state.
            </p>
          )}
        </section>

        {/* Pending Approvals */}
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-100">Pending Approvals</h2>
            <button
              type="button"
              onClick={() => onNavigate('permissions-security')}
              className="text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              Security Center
            </button>
          </div>
          {pendingApprovals.length > 0 ? (
            <div className="space-y-2.5">
              {pendingApprovals.map((apr) => (
                <div
                  key={apr.id}
                  className="rounded-lg bg-[#0E1117] border border-amber-400/20 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">{apr.title}</span>
                    {apr.isSample && (
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300 shrink-0">
                        SAMPLE
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 line-clamp-2">{apr.description}</div>
                  <button
                    type="button"
                    onClick={() => onReviewApproval(apr)}
                    className="rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    Review &amp; Decide
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-4">No pending consequential approvals.</p>
          )}
        </section>

        {/* Canonical Real-Time Event Stream */}
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              <span>Canonical Event Stream</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {events.length} events
            </span>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {events.slice(0, 8).map((ev) => (
              <div
                key={ev.eventId}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-2.5 py-2 text-[11px] font-mono"
              >
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-cyan-300 truncate">{ev.type}</span>
                  <span className="text-slate-500 shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="text-slate-500 mt-0.5 truncate">
                  {ev.source} {ev.isSample ? '· SAMPLE' : '· LIVE GATEWAY'}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
