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
import { useEffect, useState } from 'react';
import { AgentVoiceDock } from '../components/AgentVoiceDock.tsx';
import { BidiText } from '../components/BidiText.tsx';
import { LiveEventActivityChart, PhaseSpecDistributionChart } from '../components/TelemetryCharts.tsx';
import { Button, EmptyState, Panel, PanelHeader, StatusToneText } from '../components/ui/Primitives.tsx';
import { VxeCore3D } from '../components/VxeCore3D.tsx';
import { VxeOrb } from '../components/VxeOrb.tsx';
import { PHASES_92 } from '../data/phases92.ts';
import { fetchBackendPhases } from '../lib/ayatClient.ts';
import type {
  AppearanceConfig,
  ApprovalRequest,
  CanonicalEventEnvelope,
  ChatMessage,
  ConnectionMode,
  ConnectionStatus,
  ProviderRegistryItem,
  RuntimeCapabilityItem,
  ScreenId,
  SystemHealthPayload,
  SystemMetricsSnapshot,
  TaskRecord,
  VoiceState,
  VoiceStatusPayload,
  WorkerStatusPayload,
} from '../types/ayat.ts';

interface CommandCenterScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  audioLevel: number;
  appearance: AppearanceConfig;
  companionMood?: string;
  onToggle3dCore: () => void;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  providers: ProviderRegistryItem[];
  tasks: TaskRecord[];
  messages: ChatMessage[];
  systemHealth: SystemHealthPayload | null;
  workerStatus: WorkerStatusPayload | null;
  voiceStatus: VoiceStatusPayload | null;
  systemMetrics: SystemMetricsSnapshot | null;
  capabilities: RuntimeCapabilityItem[];
  events: CanonicalEventEnvelope[];
  approvals: ApprovalRequest[];
  onNavigate: (screen: ScreenId) => void;
  onOpenConnectionModal: () => void;
  onReviewApproval: (req: ApprovalRequest) => void;
  onTriggerBargeIn: () => void;
}

export function CommandCenterScreen({
  voiceState,
  onSetVoiceState,
  audioLevel,
  appearance,
  companionMood,
  onToggle3dCore,
  connectionMode,
  connectionStatus,
  providers,
  tasks,
  messages,
  systemHealth,
  workerStatus,
  voiceStatus,
  systemMetrics,
  capabilities,
  events,
  approvals,
  onNavigate,
  onOpenConnectionModal,
  onReviewApproval,
  onTriggerBargeIn,
}: CommandCenterScreenProps) {
  const [livePhases, setLivePhases] = useState(PHASES_92);

  useEffect(() => {
    let active = true;
    fetchBackendPhases()
      .then((res) => {
        if (active && res.ok && Array.isArray(res.phases) && res.phases.length === 92) {
          setLivePhases(res.phases);
        }
      })
      .catch(() => {
        // Keep initial fallback if backend temporarily restarting
      });
    return () => {
      active = false;
    };
  }, []);

  const configuredCloud = providers.filter((p) => !p.localFirst && p.configuredInEnv).length;
  const selectedProviders = providers.filter((p) => p.selectionStatus === 'selected').length;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const testedPhases = livePhases.filter(
    (p) => p.status === 'Tested' || p.status === 'Hardware verified' || p.status === 'Complete',
  ).length;
  const implementedPhases = livePhases.filter(
    (p) => p.status === 'Implemented / unverified' || p.status === 'In progress',
  ).length;

  const isConnected = connectionStatus === 'connected';
  const use3dCore = appearance.orbLayout === 'core_3d';
  const liveRamPct = systemMetrics
    ? Math.round((systemMetrics.ramUsedGb / Math.max(systemMetrics.ramTotalGb, 0.1)) * 100)
    : undefined;
  const coreTelemetry = systemMetrics
    ? { cpuPercent: systemMetrics.cpuPercent, ramPercent: liveRamPct }
    : undefined;

  const worker = workerStatus?.worker;

  return (
    <div className="space-y-5">
      {/* Live Runtime Boundary Banner */}
      {!isConnected && (
        <Panel className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-300">
            <Radio className="h-4 w-4 text-[#C5A46D] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <StatusToneText tone="healthy">
                Python Daemon PID {systemHealth?.components?.pythonRuntime?.pid ?? '--'} · SQLite v
                {systemHealth?.schemaVersion ?? 6} Live
              </StatusToneText>
              {' · '}
              <span className="text-slate-400">
                Mode: {connectionMode}. Windows OS automation activates when paired with Mode A host.
              </span>
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={onOpenConnectionModal}>
            Configure Mode A/B
          </Button>
        </Panel>
      )}

      {/* Primary Hero Row: VXE 3D/2D Core + Live Voice Dock + Live Metrics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Panel className="xl:col-span-5 p-5 flex flex-col justify-between gap-4">
          <div className="w-full flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-[#F7F2E7]">AYAT Visual Core</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={onToggle3dCore}>
                <Box className="h-3 w-3 text-[#C5A46D]" />
                <span>{use3dCore ? '3D WebGL' : '2D HUD'}</span>
              </Button>
              <span className="font-mono text-[11px] text-slate-400">Hinglish · Urdu</span>
            </div>
          </div>

          <div className="flex justify-center min-w-0 w-full overflow-hidden">
            {use3dCore ? (
              <VxeCore3D
                voiceState={voiceState}
                audioLevel={audioLevel}
                appearance={appearance}
                height={216}
                companionMood={companionMood}
                telemetry={coreTelemetry}
              />
            ) : (
              <VxeOrb
                voiceState={voiceState}
                audioLevel={audioLevel}
                appearance={appearance}
                size={200}
                companionMood={companionMood}
                telemetry={coreTelemetry}
              />
            )}
          </div>

          <AgentVoiceDock
            voiceState={voiceState}
            audioLevel={audioLevel}
            appearance={appearance}
            voiceStatus={voiceStatus}
            onTriggerBargeIn={onTriggerBargeIn}
            onSetVoiceState={onSetVoiceState}
          />
        </Panel>

        {/* Right KPI + Live Capabilities + Conversation Feed */}
        <div className="xl:col-span-7 min-w-0 flex flex-col gap-5">
          {/* 4-Column Metric Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('provider-hub')}
              className="rounded-xl bg-[#141A1D] border border-white/[0.08] hover:border-[#C5A46D]/40 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Provider Hub</span>
                <Cpu className="h-3.5 w-3.5 text-[#C5A46D]" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-[#F7F2E7] tabular-nums">
                {configuredCloud}/{selectedProviders}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                Env keys configured
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('phase-tracker')}
              className="rounded-xl bg-[#141A1D] border border-white/[0.08] hover:border-[#C5A46D]/40 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>92-Phase Spec</span>
                <Zap className="h-3.5 w-3.5 text-[#C5A46D]" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-[#F7F2E7] tabular-nums">
                {testedPhases + implementedPhases}/92
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {testedPhases} verified · 0 fake HW
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('task-center')}
              className="rounded-xl bg-[#141A1D] border border-white/[0.08] hover:border-emerald-400/35 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Task Worker</span>
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-[#F7F2E7] tabular-nums">
                {worker?.ticks ?? 0} ticks
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {worker?.running ? 'Daemon loop active' : 'Idle'} · {tasks.length} tasks
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('hardware-system')}
              className="rounded-xl bg-[#141A1D] border border-white/[0.08] hover:border-emerald-400/35 p-3.5 text-start transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>Gateway Host</span>
                <HardDrive className="h-3.5 w-3.5 text-emerald-300" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-[#F7F2E7] tabular-nums">
                {systemMetrics ? `${systemMetrics.cpuPercent}% CPU` : 'Probing'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {systemMetrics
                  ? `${systemMetrics.ramUsedGb}/${systemMetrics.ramTotalGb} GB RAM`
                  : 'No-Ollama runtime'}
              </div>
            </button>
          </div>

          {/* Live Capabilities Status Line */}
          {capabilities.length > 0 && (
            <Panel className="px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono">
              {capabilities.slice(0, 6).map((cap) => (
                <div key={cap.id} title={cap.detail} className="flex items-center gap-1.5">
                  <span className="text-slate-300">{cap.label}</span>
                  <StatusToneText
                    tone={
                      cap.status === 'live_available'
                        ? 'healthy'
                        : cap.status === 'requires_windows_local_host'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {cap.status === 'live_available'
                      ? 'LIVE'
                      : cap.status === 'requires_windows_local_host'
                        ? 'MODE A'
                        : 'NEEDS KEY'}
                  </StatusToneText>
                </div>
              ))}
            </Panel>
          )}

          {/* Live Conversation Feed */}
          <Panel className="flex-1 p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#F7F2E7]">Live Conversation Feed</span>
              <Button size="sm" variant="ghost" onClick={() => onNavigate('conversation')}>
                <span>Open Chat</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#C5A46D]" />
              </Button>
            </div>

            {messages.length > 0 ? (
              <div className="space-y-2">
                {messages.slice(-2).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-mono uppercase text-slate-400">
                        {m.role} · {m.language ?? 'hinglish'}
                      </span>
                      <span className="font-mono">{m.providerUsed ?? 'Python AI Brain'}</span>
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
              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-4 text-xs text-slate-400">
                No conversation turns in this SQLite thread yet. Open Conversation to chat in Hinglish,
                Urdu, or Arabic with live streaming tokens.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => onNavigate('voice-lab')}>
                <Mic className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>Voice Lab</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => onNavigate('provider-hub')}>
                <Cpu className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>Verify APIs</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => onNavigate('tools-mcp')}>
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                <span>Tools &amp; MCP</span>
              </Button>
            </div>
          </Panel>
        </div>
      </div>

      {/* Real-Data Telemetry Charts (Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <LiveEventActivityChart events={events} />
        <PhaseSpecDistributionChart phases={livePhases} />
      </div>

      {/* Bottom Operational Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Panel>
          <PanelHeader
            title="Autonomous Tasks"
            action={
              <Button size="sm" variant="ghost" onClick={() => onNavigate('task-center')}>
                Manage
              </Button>
            }
          />
          <div className="p-4">
            {tasks.length > 0 ? (
              <div className="space-y-2.5">
                {tasks.slice(0, 4).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#F7F2E7] truncate">{t.title}</span>
                      <StatusToneText tone={t.state === 'running' ? 'healthy' : 'info'}>
                        {t.state.replace('_', ' ')}
                      </StatusToneText>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div className="h-full bg-[#C5A46D] rounded-full" style={{ width: `${t.progress}%` }} />
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{t.checkpoint}</div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                className="py-6 border-0 bg-transparent"
                title="No queued tasks"
                description="Create a task in Task Center to execute and track checkpoints in SQLite."
              />
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="Approval Gate"
            action={
              <Button size="sm" variant="ghost" onClick={() => onNavigate('permissions-security')}>
                Security Center
              </Button>
            }
          />
          <div className="p-4">
            {pendingApprovals.length > 0 ? (
              <div className="space-y-2.5">
                {pendingApprovals.map((apr) => (
                  <div
                    key={apr.id}
                    className="rounded-lg bg-[#0E1315] border border-amber-400/25 p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-medium text-[#F7F2E7]">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      <span className="truncate">{apr.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 line-clamp-2">{apr.description}</div>
                    <Button size="sm" variant="secondary" onClick={() => onReviewApproval(apr)}>
                      Review &amp; Decide
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                className="py-6 border-0 bg-transparent"
                title="No pending approvals"
                description="External actions, deletes, and OS automation requests queue here for explicit approval."
              />
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>Canonical Event Stream</span>
              </span>
            }
            action={
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {events.length} events
              </span>
            }
          />
          <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
            {events.length === 0 ? (
              <EmptyState
                className="py-6 border-0 bg-transparent"
                title="Awaiting gateway events"
                description="Live WebSocket and SQLite audit events stream here automatically."
              />
            ) : (
              events.slice(0, 8).map((ev) => (
                <div
                  key={ev.eventId}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-2.5 py-2 text-[11px] font-mono"
                >
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[#C5A46D] truncate">{ev.type}</span>
                    <span className="text-slate-500 shrink-0 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-slate-500 mt-0.5 truncate">{ev.source}</div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
