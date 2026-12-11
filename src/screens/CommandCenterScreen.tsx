import {
  Activity,
  ArrowUpRight,
  Box,
  CheckCircle2,
  Cpu,
  HardDrive,
  MessageSquare,
  Mic,
  Radio,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AgentVoiceDock } from '../components/AgentVoiceDock.tsx';
import { BidiText } from '../components/BidiText.tsx';
import { LiveEventActivityChart, PhaseSpecDistributionChart } from '../components/TelemetryCharts.tsx';
import { Button, EmptyState, Panel, PanelHeader, StatusToneText } from '../components/ui/Primitives.tsx';
import { VxeCore3D } from '../components/VxeCore3D.tsx';
import { CompanionPortrait } from '../components/CompanionPortrait.tsx';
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
  WrittenLanguage,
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
  onSendMessage: (content: string, language: WrittenLanguage) => void;
  isStreaming?: boolean;
  onCancelChatStream?: () => void;
}

function assistantStateCopy(state: VoiceState) {
  switch (state) {
    case 'listening':
      return { title: "I'm listening.", detail: 'Go ahead. I am following your voice.' };
    case 'thinking':
      return { title: 'Give me a moment.', detail: 'I am working through your request.' };
    case 'speaking':
      return { title: 'I have something for you.', detail: 'AYAT is responding now.' };
    case 'executing':
      return { title: 'Working on it.', detail: 'A task is currently being executed.' };
    case 'interrupting':
      return { title: 'One moment.', detail: 'The current response is being interrupted.' };
    case 'recovering':
    case 'reconnecting':
      return { title: 'Reconnecting.', detail: 'Restoring the live session.' };
    case 'offline':
      return { title: 'I am offline.', detail: 'Connect your AYAT host to resume live capabilities.' };
    case 'error':
      return { title: 'Something needs attention.', detail: 'Open the diagnostics to see the actual error.' };
    case 'completed':
      return { title: 'Done for now.', detail: 'The most recent operation has finished.' };
    default:
      return { title: 'I’m here with you.', detail: 'Talk to AYAT, explore an idea, or start a task.' };
  }
}

function timeLabel(timestamp: string) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function CommandCenterScreen(props: CommandCenterScreenProps) {
  const {
    voiceState,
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
    onSendMessage,
    isStreaming = false,
    onCancelChatStream,
  } = props;

  const [livePhases, setLivePhases] = useState(PHASES_92);
  const [draft, setDraft] = useState('');
  const [language, setLanguage] = useState<WrittenLanguage>('hinglish');
  const [showCompanionPortrait, setShowCompanionPortrait] = useState(true);

  useEffect(() => {
    let active = true;
    fetchBackendPhases()
      .then((res) => {
        if (active && res.ok && Array.isArray(res.phases) && res.phases.length === 92) {
          setLivePhases(res.phases);
        }
      })
      .catch(() => {
        // The phase tracker remains available if the backend is temporarily offline.
      });
    return () => {
      active = false;
    };
  }, []);

  const isConnected = connectionStatus === 'connected';
  const isReconnecting = connectionStatus === 'reconnecting';
  const use3dCore = appearance.orbLayout === 'core_3d';
  const stateCopy = assistantStateCopy(voiceState);
  const selectedProviders = providers.filter((provider) => provider.selectionStatus === 'selected').length;
  const configuredCloud = providers.filter((provider) => !provider.localFirst && provider.configuredInEnv).length;
  const pendingApprovals = approvals.filter((approval) => approval.status === 'pending');
  const runningTasks = tasks.filter((task) => task.state === 'running').length;
  const completedPhases = livePhases.filter(
    (phase) => phase.status === 'Tested' || phase.status === 'Hardware verified' || phase.status === 'Complete',
  ).length;
  const implementedPhases = livePhases.filter(
    (phase) => phase.status === 'Implemented / unverified' || phase.status === 'In progress',
  ).length;
  const worker = workerStatus?.worker;
  const ramPercent = systemMetrics
    ? Math.round((systemMetrics.ramUsedGb / Math.max(systemMetrics.ramTotalGb, 0.1)) * 100)
    : null;
  const coreTelemetry = systemMetrics
    ? { cpuPercent: systemMetrics.cpuPercent, ramPercent: ramPercent ?? undefined }
    : undefined;
  const recentMessages = useMemo(() => messages.slice(-4), [messages]);
  const recentEvents = useMemo(() => events.slice(0, 7), [events]);
  const currentPythonPid = systemHealth?.components?.pythonRuntime?.pid;
  const canSend = draft.trim().length > 0 && !isStreaming;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || isStreaming) return;
    onSendMessage(content, language);
    setDraft('');
  };

  return (
    <div className="ayat-home space-y-5 pb-8">
      <section className="ayat-home-hero relative overflow-hidden rounded-[28px] border border-white/[0.09]">
        <div className="ayat-home-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="ayat-home-glow ayat-home-glow-a pointer-events-none absolute" aria-hidden="true" />
        <div className="ayat-home-glow ayat-home-glow-b pointer-events-none absolute" aria-hidden="true" />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#C5A46D]/30 bg-[#103B36]/65 text-[#E8D8B4] shadow-[0_0_32px_rgba(16,59,54,0.35)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#C5A46D]">
                Personal intelligence environment
              </div>
              <div className="mt-0.5 truncate text-sm font-semibold tracking-wide text-[#F7F2E7]">
                AYAT <span className="font-normal text-slate-500">/ Companion home</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-black/20 px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-300">
              <span className={isConnected ? 'h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]' : 'h-1.5 w-1.5 rounded-full bg-amber-400'} />
              {isConnected ? 'Host connected' : isReconnecting ? 'Reconnecting' : 'Preview / disconnected'}
            </span>
            <Button size="sm" variant="outline" onClick={onOpenConnectionModal}>
              <Radio className="h-3.5 w-3.5" />
              <span>Host connection</span>
            </Button>
          </div>
        </div>

        <div className="relative z-10 grid min-w-0 grid-cols-1 xl:grid-cols-[minmax(0,1.12fr)_minmax(330px,0.88fr)]">
          <div className="relative flex min-w-0 flex-col justify-between px-5 pb-5 pt-6 sm:px-7 sm:pb-7">
            <div className="relative z-10 max-w-xl">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#C5A46D]/25 bg-[#C5A46D]/[0.08] px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.14em] text-[#D9BD88]">
                  Hinglish · Urdu
                </span>
                <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-500">
                  {companionMood ? 'Mood · ' + companionMood : 'Companion presence'}
                </span>
              </div>
              <h1 className="font-editorial text-4xl font-medium leading-[1.04] tracking-tight text-[#F7F2E7] sm:text-5xl">
                {stateCopy.title}
              </h1>
              <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">
                {stateCopy.detail}
              </p>
            </div>

            <div className="ayat-core-stage relative mx-auto flex min-h-[255px] w-full max-w-[620px] items-center justify-center py-3 sm:min-h-[300px]">
              <div className="ayat-core-halo pointer-events-none absolute h-[230px] w-[230px] rounded-full sm:h-[290px] sm:w-[290px]" aria-hidden="true" />
              <div className="relative z-10 w-full">
                {showCompanionPortrait ? (
                  <CompanionPortrait name="AYAT" mood={companionMood ?? 'caring'} voiceState={voiceState} audioLevel={audioLevel} reducedMotion={appearance.reducedMotion} />
                ) : use3dCore ? (
                  <VxeCore3D
                    voiceState={voiceState}
                    audioLevel={audioLevel}
                    appearance={appearance}
                    height={300}
                    companionMood={companionMood}
                    telemetry={coreTelemetry}
                  />
                ) : (
                  <div className="flex justify-center">
                    <VxeOrb
                      voiceState={voiceState}
                      audioLevel={audioLevel}
                      appearance={appearance}
                      size={250}
                      companionMood={companionMood}
                      telemetry={coreTelemetry}
                    />
                  </div>
                )}
              </div>
              <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/[0.08] bg-[#0B1112]/80 px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 backdrop-blur">
                AYAT {showCompanionPortrait ? 'companion portrait' : 'visual core'} <span className="px-1 text-[#C5A46D]">·</span> {voiceState.replace(/_/g, ' ')}
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => onNavigate('conversation')}>
                  <MessageSquare className="h-3.5 w-3.5 text-[#C5A46D]" />
                  <span>Open conversation</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('voice-lab')}>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Voice laboratory</span>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant={showCompanionPortrait ? 'secondary' : 'ghost'} onClick={() => setShowCompanionPortrait((value) => !value)}>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{showCompanionPortrait ? 'Show VXE core' : 'Show companion'}</span>
                </Button>
                {!showCompanionPortrait && (
                  <Button size="sm" variant="ghost" onClick={onToggle3dCore}>
                    <Box className="h-3.5 w-3.5" />
                    <span>{use3dCore ? 'Use 2D core' : 'Use 3D core'}</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="ayat-companion-side min-w-0 border-t border-white/[0.07] bg-black/10 px-4 py-5 sm:px-6 xl:border-l xl:border-t-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#C5A46D]">
                  Live session
                </div>
                <h2 className="mt-1 text-base font-semibold text-[#F7F2E7]">Talk to AYAT</h2>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono uppercase text-slate-500">
                <span className={isStreaming ? 'ayat-live-dot' : 'h-1.5 w-1.5 rounded-full bg-slate-600'} />
                {isStreaming ? 'Responding' : 'Ready'}
              </div>
            </div>

            <div className="mt-4 flex min-h-[196px] flex-col gap-2.5">
              {recentMessages.length > 0 ? (
                recentMessages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'ml-5 rounded-2xl rounded-br-md border border-[#C5A46D]/15 bg-[#C5A46D]/[0.08] px-3.5 py-3'
                        : 'mr-3 rounded-2xl rounded-bl-md border border-white/[0.07] bg-[#182124]/85 px-3.5 py-3'
                    }
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-[0.12em] text-slate-500">
                      <span>{message.role === 'user' ? 'You' : message.role === 'assistant' ? 'AYAT' : 'System'}</span>
                      <span className="truncate">{message.providerUsed ?? message.language ?? 'Live session'}</span>
                    </div>
                    {message.content ? (
                      <BidiText
                        text={message.content}
                        languageHint={message.language}
                        className="text-xs leading-5 text-slate-200"
                      />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="ayat-thinking-dots"><i /><i /><i /></span>
                        AYAT is thinking
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.10] bg-white/[0.015] px-5 py-6 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A46D]/20 bg-[#C5A46D]/[0.07] text-[#C5A46D]">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div className="mt-3 text-sm font-medium text-slate-200">Start a conversation</div>
                  <p className="mt-1 max-w-[240px] text-xs leading-5 text-slate-500">
                    Ask a question or give AYAT a task. Messages are sent to the connected Python brain.
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-white/[0.10] bg-[#0D1416]/90 p-2 shadow-[0_12px_40px_rgba(0,0,0,0.16)]">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    const content = draft.trim();
                    if (content && !isStreaming) {
                      onSendMessage(content, language);
                      setDraft('');
                    }
                  }
                }}
                rows={2}
                aria-label="Message AYAT"
                placeholder="Write in Hinglish or Urdu…"
                className="max-h-32 min-h-[54px] w-full resize-y bg-transparent px-2 py-2 text-sm leading-6 text-[#F7F2E7] outline-none placeholder:text-slate-600"
              />
              <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-1 pt-2">
                <label className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-500">
                  <span className="sr-only">Message language</span>
                  <select
                    value={language}
                    onChange={(event) => setLanguage(event.target.value as WrittenLanguage)}
                    className="rounded-lg border border-white/[0.08] bg-[#141D20] px-2 py-1.5 text-[10px] text-slate-300 outline-none"
                    aria-label="Message language"
                  >
                    <option value="hinglish">Hinglish</option>
                    <option value="urdu">Urdu</option>
                  </select>
                  <span className="hidden sm:inline">Enter to send · Shift+Enter for new line</span>
                </label>
                <div className="flex items-center gap-1.5">
                  {isStreaming && onCancelChatStream ? (
                    <Button type="button" size="sm" variant="outline" onClick={onCancelChatStream}>
                      Stop
                    </Button>
                  ) : null}
                  <Button type="submit" size="sm" variant="primary" disabled={!canSend}>
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </Button>
                </div>
              </div>
            </form>
            {!isConnected && (
              <p className="mt-2 text-[10px] leading-4 text-amber-200/75">
                Preview mode: connect your Mode A AYAT host to use the local brain, memory, microphone and desktop capabilities.
              </p>
            )}
          </div>
        </div>
      </section>

      <AgentVoiceDock
        voiceState={voiceState}
        audioLevel={audioLevel}
        appearance={appearance}
        voiceStatus={voiceStatus}
        onTriggerBargeIn={onTriggerBargeIn}
        onSetVoiceState={props.onSetVoiceState}
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('provider-hub')}
          className="ayat-metric-card group text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Providers configured</span>
            <Cpu className="h-4 w-4 text-[#C5A46D]" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F7F2E7]">
            {configuredCloud}<span className="text-sm text-slate-600"> / {selectedProviders}</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">Server-side provider credentials</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('task-center')}
          className="ayat-metric-card group text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Active tasks</span>
            <Activity className="h-4 w-4 text-emerald-300" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F7F2E7]">
            {runningTasks}<span className="text-sm text-slate-600"> / {tasks.length}</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">{worker?.running ? 'Worker loop active' : 'Worker idle'}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('permissions-security')}
          className="ayat-metric-card group text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Needs your approval</span>
            <ShieldAlert className="h-4 w-4 text-amber-300" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F7F2E7]">{pendingApprovals.length}</div>
          <div className="mt-1 text-[10px] text-slate-500">Consequential actions stay gated</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('phase-tracker')}
          className="ayat-metric-card group text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Specification progress</span>
            <Zap className="h-4 w-4 text-[#C5A46D]" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F7F2E7]">
            {completedPhases + implementedPhases}<span className="text-sm text-slate-600"> / 92</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">{completedPhases} verified · {implementedPhases} in progress</div>
        </button>
      </section>

      {capabilities.length > 0 && (
        <Panel className="px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-500">Runtime capabilities</div>
            <span className="text-[10px] font-mono text-slate-600">Live capability registry</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {capabilities.slice(0, 8).map((capability) => (
              <div key={capability.id} title={capability.detail} className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-300">{capability.label}</span>
                <StatusToneText
                  tone={
                    capability.status === 'live_available'
                      ? 'healthy'
                      : capability.status === 'requires_windows_local_host'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {capability.status === 'live_available'
                    ? 'LIVE'
                    : capability.status === 'requires_windows_local_host'
                      ? 'MODE A'
                      : 'UNAVAILABLE'}
                </StatusToneText>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.92fr)]">
        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><Activity className="h-4 w-4 text-emerald-300" />Your work</span>}
            subtitle="Tasks tracked by the AYAT runtime"
            action={
              <Button size="sm" variant="ghost" onClick={() => onNavigate('task-center')}>
                <span>View all</span><ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <div className="space-y-2 p-4">
            {tasks.length > 0 ? tasks.slice(0, 4).map((task) => (
              <div key={task.id} className="rounded-xl border border-white/[0.07] bg-[#0D1416]/75 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[#F7F2E7]">{task.title}</div>
                    <div className="mt-1 truncate text-[10px] text-slate-500">{task.checkpoint}</div>
                  </div>
                  <StatusToneText tone={task.state === 'running' ? 'healthy' : task.state === 'failed' ? 'danger' : 'info'}>
                    {task.state.replace(/_/g, ' ')}
                  </StatusToneText>
                </div>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#8C774E] to-[#D6BD8F]" style={{ width: Math.max(0, Math.min(100, task.progress)) + '%' }} />
                </div>
              </div>
            )) : (
              <EmptyState
                className="border-0 bg-transparent py-7"
                title="Nothing running yet"
                description="Create a task to see its real checkpoints and execution state here."
              />
            )}
          </div>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-300" />Attention</span>}
            subtitle="Actions waiting for your decision"
            action={<span className="rounded-full border border-amber-300/20 bg-amber-300/[0.07] px-2 py-1 text-[10px] font-mono text-amber-200">{pendingApprovals.length} pending</span>}
          />
          <div className="space-y-2 p-4">
            {pendingApprovals.length > 0 ? pendingApprovals.slice(0, 3).map((approval) => (
              <div key={approval.id} className="rounded-xl border border-amber-300/15 bg-amber-300/[0.035] p-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#F7F2E7]">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{approval.title}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-5 text-slate-400">{approval.description}</p>
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => onReviewApproval(approval)}>
                  Review request
                </Button>
              </div>
            )) : (
              <EmptyState
                className="border-0 bg-transparent py-7"
                title="Nothing needs approval"
                description="External actions and sensitive operations remain behind the approval gate."
              />
            )}
          </div>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><Terminal className="h-4 w-4 text-[#C5A46D]" />Live activity</span>}
            subtitle="Canonical gateway events"
            action={<span className="text-[10px] font-mono text-slate-500">{events.length} events</span>}
          />
          <div className="space-y-2 p-4">
            {recentEvents.length > 0 ? recentEvents.map((event) => (
              <div key={event.eventId} className="flex min-w-0 items-start gap-2.5 border-b border-white/[0.055] pb-2 last:border-0 last:pb-0">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C5A46D]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium text-slate-300">{event.type}</div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-600">
                    <span className="truncate">{event.source}</span>
                    <span className="shrink-0">{timeLabel(event.timestamp)}</span>
                  </div>
                </div>
              </div>
            )) : (
              <EmptyState
                className="border-0 bg-transparent py-7"
                title="Waiting for events"
                description="New runtime activity will appear here when the gateway emits it."
              />
            )}
          </div>
        </Panel>
      </section>

      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
        <LiveEventActivityChart events={events} />
        <PhaseSpecDistributionChart phases={livePhases} />
      </section>

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-white/[0.07] bg-[#121A1D]/75 p-4 sm:grid-cols-3 sm:items-center">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-4 w-4 text-[#C5A46D]" />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-500">Host runtime</div>
            <div className="mt-0.5 text-xs text-slate-200">
              {systemMetrics ? Math.round(systemMetrics.cpuPercent) + '% CPU · ' + systemMetrics.ramUsedGb + '/' + systemMetrics.ramTotalGb + ' GB RAM' : 'Telemetry unavailable'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Radio className="h-4 w-4 text-[#C5A46D]" />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-500">Python authority</div>
            <div className="mt-0.5 text-xs text-slate-200">
              PID {currentPythonPid ?? '—'} · SQLite v{systemHealth?.schemaVersion ?? '—'} · {connectionMode}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-500">Host status</div>
            <div className="mt-0.5 text-xs text-slate-200">{isConnected ? 'Local authority connected' : 'Local authority not connected'}</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => onNavigate('hardware-system')}>
            Diagnostics <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </section>
    </div>
  );
}
