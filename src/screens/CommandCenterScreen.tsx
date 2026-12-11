import {
  Activity,
  ArrowUpRight,
  Box,
  Cpu,
  HardDrive,
  Mic,
  Radio,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import { BidiText } from '../components/BidiText.tsx';
import { VxeCore3D } from '../components/VxeCore3D.tsx';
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
  RuntimeCapabilityItem,
  ScreenId,
  SystemMetricsSnapshot,
  TaskRecord,
  VoiceState,
} from '../types/ayat.ts';

interface CommandCenterScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  audioLevel: number;
  appearance: AppearanceConfig;
  onToggle3dCore: () => void;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  sampleDataEnabled: boolean;
  providers: ProviderRegistryItem[];
  tasks: TaskRecord[];
  messages: ChatMessage[];
  hardware: HardwareSnapshot | null;
  systemMetrics: SystemMetricsSnapshot | null;
  capabilities: RuntimeCapabilityItem[];
  events: CanonicalEventEnvelope[];
  approvals: ApprovalRequest[];
  onNavigate: (screen: ScreenId) => void;
  onOpenConnectionModal: () => void;
  onReviewApproval: (req: ApprovalRequest) => void;
  onTriggerBargeIn?: () => void;
}

export function CommandCenterScreen({
  voiceState,
  onSetVoiceState,
  audioLevel,
  appearance,
  onToggle3dCore,
  connectionMode,
  connectionStatus,
  sampleDataEnabled,
  providers,
  tasks,
  messages,
  hardware,
  systemMetrics,
  capabilities,
  events,
  approvals,
  onNavigate,
  onOpenConnectionModal,
  onReviewApproval,
  onTriggerBargeIn,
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
  const use3dCore = appearance.orbLayout === 'core_3d';
  const liveRamPct = systemMetrics
    ? Math.round((systemMetrics.ramUsedGb / Math.max(systemMetrics.ramTotalGb, 0.1)) * 100)
    : undefined;
  const coreTelemetry = systemMetrics
    ? { cpuPercent: systemMetrics.cpuPercent, ramPercent: liveRamPct, isSample: false }
    : hardware
      ? {
          cpuPercent: hardware.cpuPercent,
          ramPercent: Math.round((hardware.ramUsedGb / hardware.ramTotalGb) * 100),
          isSample: hardware.isSample,
        }
      : undefined;

  return (
    <div className="space-y-5">
      {/* Honest runtime capability banner */}
      {!isConnected && (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-300">
            <Radio className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong className="font-mono text-emerald-300">GATEWAY + SQLITE FTS5 LIVE</strong>
              {' · '}
              <strong className="font-mono text-amber-300">WINDOWS DESKTOP (MODE A) DISCONNECTED</strong>
              {' — '}
              Live AI chat, SQLite memory, tasks, schedules, tools, and SHA-256 backups run now ({connectionMode}). Windows OS automation activates when paired locally.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenConnectionModal}
            className="shrink-0 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
          >
            Configure Mode A/B
          </button>
        </div>
      )}

      {/* Primary Hero Row: Focal 3D/2D VXE Core + Quick Command Telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-col items-center justify-between min-h-[340px]">
          <div className="w-full flex items-center justify-between text-xs gap-2">
            <span className="font-medium text-slate-200">AYAT Visual Core</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggle3dCore}
                className="inline-flex items-center gap-1 rounded bg-white/[0.06] hover:bg-white/[0.12] px-2 py-0.5 text-[11px] font-mono text-cyan-300 cursor-pointer"
              >
                <Box className="h-3 w-3" />
                <span>{use3dCore ? '3D WebGL' : '2D HUD'}</span>
              </button>
              <span className="font-mono text-slate-400">Hinglish · Urdu</span>
            </div>
          </div>

          {use3dCore ? (
            <VxeCore3D
              voiceState={voiceState}
              audioLevel={audioLevel}
              appearance={appearance}
              height={224}
              telemetry={coreTelemetry}
            />
          ) : (
            <VxeOrb
              voiceState={voiceState}
              audioLevel={audioLevel}
              appearance={appearance}
              size={208}
              telemetry={coreTelemetry}
            />
          )}

          <div className="w-full space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {(['idle', 'listening', 'thinking', 'speaking', 'interrupting'] as VoiceState[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      onSetVoiceState(st);
                      if (st === 'interrupting') onTriggerBargeIn?.();
                    }}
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
              Clicking BARGE-IN executes the live Python TrueBargeInController &amp; broadcasts over WS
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
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-cyan-400/30 p-3.5 text-start transition-colors cursor-pointer"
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
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-violet-400/30 p-3.5 text-start transition-colors cursor-pointer"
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
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-amber-400/30 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Approval Gate</span>
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {pendingApprovals.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {pendingApprovals.length > 0 ? 'Awaiting owner' : 'All clear'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('hardware-system')}
              className="rounded-xl bg-[#141923] border border-white/[0.08] hover:border-blue-400/30 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Gateway Host</span>
                <HardDrive className="h-3.5 w-3.5 text-blue-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-slate-100 tabular-nums">
                {systemMetrics ? `${systemMetrics.cpuPercent}% CPU` : hardware ? hardware.profile : 'Offline'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {systemMetrics
                  ? `LIVE · ${systemMetrics.ramUsedGb}/${systemMetrics.ramTotalGb} GB`
                  : 'No-Ollama profile'}
              </div>
            </button>
          </div>

          {/* Live Capabilities Strip */}
          {capabilities.length > 0 && (
            <div className="rounded-xl bg-[#141923] border border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px] font-mono">
              {capabilities.slice(0, 6).map((cap) => {
                const shortLabel: Record<string, string> = {
                  sqlite_fts5_memory: 'SQLite FTS5',
                  unified_brain_streaming: 'AI Brain',
                  tasks_schedules_approvals: 'Tasks & Approvals',
                  sqlite_backup_restore: 'SHA-256 Backups',
                  voice_barge_in_engine: 'Voice Barge-In',
                  windows_desktop_automation: 'Windows OS',
                  playwright_browser_automation: 'Playwright',
                };
                const badgeText =
                  shortLabel[cap.id] ||
                  cap.label
                    .replace(/[,&]/g, '')
                    .split(/\s+/)
                    .slice(0, 2)
                    .join(' ');
                return (
                  <span
                    key={cap.id}
                    title={cap.detail}
                    className={`rounded px-2 py-0.5 ${
                      cap.status === 'live_available'
                        ? 'bg-emerald-500/12 text-emerald-300'
                        : cap.status === 'requires_windows_local_host'
                          ? 'bg-amber-500/12 text-amber-300'
                          : 'bg-rose-500/12 text-rose-300'
                    }`}
                  >
                    {badgeText} ·{' '}
                    {cap.status === 'live_available'
                      ? 'LIVE'
                      : cap.status === 'requires_windows_local_host'
                        ? 'MODE A'
                        : 'NEEDS KEY'}
                  </span>
                );
              })}
            </div>
          )}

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
                    <BidiText
                      text={m.content}
                      languageHint={m.language}
                      className="text-slate-200 line-clamp-2"
                    />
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
