import {
  Activity,
  ArrowUpRight,
  Box,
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
import { Button, EmptyState, MetricItem, MetricStrip, Panel, PanelHeader, StatusToneText } from '../components/ui/Primitives.tsx';
import { VxeCore3D } from '../components/VxeCore3D.tsx';
import { WireframeAvatar } from '../components/WireframeAvatar.tsx';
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
  welcomeGreeting?: string | null;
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
    welcomeGreeting,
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
  const [visualMode, setVisualMode] = useState<'portrait' | 'vxe2d' | 'vxe3d' | 'wireframe' | 'compact'>(
    appearance.orbLayout === 'compact_orb' ? 'compact' : appearance.orbLayout === 'core_3d' ? 'vxe3d' : 'portrait',
  );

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
    <div className="ayat-home space-y-5 pb-10">
      <section className="ayat-stage relative">
        <div className="ayat-stage-rule" aria-hidden="true" />

        <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 sm:px-7">
          <div className="min-w-0">
            <p className="text-[12px] text-gold-champagne">Companion home</p>
            <p className="mt-1 text-sm text-[#9AA5B1]">
              {companionMood ? `Mood ${companionMood}` : 'Presence ready'}
              <span className="mx-2 text-gold-champagne">/</span>
              Hinglish and Urdu
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusToneText tone={isConnected ? 'healthy' : isReconnecting ? 'warning' : 'muted'}>
              {isConnected ? 'Host connected' : isReconnecting ? 'Reconnecting' : 'Preview / disconnected'}
            </StatusToneText>
            <Button size="sm" variant="outline" onClick={onOpenConnectionModal}>
              <Radio className="h-3.5 w-3.5" />
              <span>Host connection</span>
            </Button>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 xl:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]">
          <div className="relative flex min-w-0 flex-col justify-between px-5 pb-5 pt-5 sm:px-7 sm:pb-6">
            <div className="max-w-xl">
              <h2 className="font-editorial text-[2.6rem] font-medium leading-[1.02] tracking-tight text-ivory-warm sm:text-5xl">
                {stateCopy.title}
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-[#9AA5B1]">
                {welcomeGreeting || stateCopy.detail}
              </p>
            </div>

            <div className="ayat-core-stage ayat-core-well relative mx-auto flex min-h-[250px] w-full max-w-[620px] items-center justify-center py-2 sm:min-h-[292px]">
              <div className="relative z-10 w-full">
                {visualMode === 'portrait' || visualMode === 'compact' ? (
                  <CompanionPortrait
                    name="AYAT"
                    mood={companionMood ?? 'caring'}
                    voiceState={voiceState}
                    audioLevel={audioLevel}
                    reducedMotion={appearance.reducedMotion || visualMode === 'compact'}
                    compact={visualMode === 'compact'}
                  />
                ) : visualMode === 'wireframe' ? (
                  <WireframeAvatar
                    voiceState={voiceState}
                    audioLevel={audioLevel}
                    appearance={appearance}
                    height={300}
                    companionMood={companionMood}
                    telemetry={coreTelemetry}
                  />
                ) : visualMode === 'vxe3d' ? (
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ivory-warm/[0.07] pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => onNavigate('conversation')}>
                  <MessageSquare className="h-3.5 w-3.5 text-gold-champagne" />
                  <span>Open conversation</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('voice-lab')}>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Voice laboratory</span>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['portrait', '2D portrait'],
                    ['wireframe', 'Wireframe'],
                    ['vxe2d', 'VXE 2D'],
                    ['vxe3d', 'VXE 3D'],
                    ['compact', 'Compact'],
                  ] as const
                ).map(([mode, label]) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant={visualMode === mode ? 'secondary' : 'ghost'}
                    onClick={() => {
                      setVisualMode(mode);
                      if (mode === 'vxe3d') onToggle3dCore();
                    }}
                  >
                    <span>{label}</span>
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="min-w-0 border-t border-ivory-warm/[0.07] bg-black/10 px-4 py-5 sm:px-6 xl:border-s xl:border-t-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] text-gold-champagne">Live session</p>
                <h2 className="mt-1 text-base font-semibold text-ivory-warm">Talk to AYAT</h2>
              </div>
              <StatusToneText tone={isStreaming ? 'info' : 'muted'}>
                {isStreaming ? 'Responding' : 'Ready'}
              </StatusToneText>
            </div>

            <div className="mt-4 flex min-h-[196px] flex-col gap-2.5">
              {recentMessages.length > 0 ? (
                recentMessages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'ms-5 rounded-xl border border-gold-champagne/18 bg-gold-champagne/[0.08] px-3.5 py-3'
                        : 'me-3 rounded-xl border border-ivory-warm/[0.07] bg-[#182124]/85 px-3.5 py-3'
                    }
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[#7E8B97]">
                      <span>{message.role === 'user' ? 'You' : message.role === 'assistant' ? 'AYAT' : 'System'}</span>
                      <span className="truncate font-mono">{message.providerUsed ?? message.language ?? 'Live session'}</span>
                    </div>
                    {message.content ? (
                      <BidiText
                        text={message.content}
                        languageHint={message.language}
                        className="text-sm leading-6 text-[#E7E1D4]"
                      />
                    ) : (
                      <div className="flex items-center gap-2 text-sm text-[#9AA5B1]">
                        <span className="ayat-thinking-dots"><i /><i /><i /></span>
                        AYAT is thinking
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <EmptyState
                  className="flex-1 border-dashed bg-transparent py-8"
                  icon={<MessageSquare className="h-4 w-4" />}
                  title="Start a conversation"
                  description="Ask a question or give AYAT a task. Messages go to the connected Python brain."
                />
              )}
            </div>

            <form onSubmit={handleSubmit} className="ayat-composer mt-4 p-2.5">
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
                dir="auto"
                aria-label="Message AYAT"
                placeholder="Write in Hinglish, Hindi, or English…"
                className="max-h-32 min-h-[54px] w-full resize-y bg-transparent px-2 py-2 text-sm leading-6 text-ivory-warm outline-none placeholder:text-[#65747B]"
              />
              <div className="flex items-center justify-between gap-2 border-t border-ivory-warm/[0.07] px-1 pt-2">
                <label className="flex items-center gap-2 text-[11px] text-[#7E8B97]">
                  <span className="sr-only">Message language</span>
                  <select
                    value={language}
                    onChange={(event) => setLanguage(event.target.value as WrittenLanguage)}
                    className="rounded-lg border border-ivory-warm/[0.08] bg-[#141D20] px-2 py-1.5 text-[11px] text-[#C9D2D8] outline-none"
                    aria-label="Message language"
                  >
                    <option value="hinglish">Hinglish</option>
                    <option value="hindi">Hindi</option>
                    <option value="english">English</option>
                    <option value="urdu">Urdu</option>
                  </select>
                  <span className="hidden sm:inline">Enter sends, Shift+Enter adds a line</span>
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
              <p className="mt-2 text-[11px] leading-5 text-amber-200/80">
                Preview mode. Connect your Mode A AYAT host to use the local brain, memory, microphone, and desktop capabilities.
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

      <MetricStrip>
        <MetricItem
          label="Providers configured"
          value={<>{configuredCloud}<span className="ms-1 text-base text-[#65747B]">/ {selectedProviders}</span></>}
          hint="Server-side provider credentials"
          icon={<Cpu className="h-4 w-4 text-gold-champagne" />}
          onClick={() => onNavigate('provider-hub')}
        />
        <MetricItem
          label="Active tasks"
          value={<>{runningTasks}<span className="ms-1 text-base text-[#65747B]">/ {tasks.length}</span></>}
          hint={worker?.running ? 'Worker loop active' : 'Worker idle'}
          icon={<Activity className="h-4 w-4 text-emerald-300" />}
          onClick={() => onNavigate('task-center')}
        />
        <MetricItem
          label="Needs your approval"
          value={pendingApprovals.length}
          hint="Consequential actions stay gated"
          icon={<ShieldAlert className="h-4 w-4 text-amber-300" />}
          onClick={() => onNavigate('permissions-security')}
        />
        <MetricItem
          label="Specification progress"
          value={<>{completedPhases + implementedPhases}<span className="ms-1 text-base text-[#65747B]">/ 92</span></>}
          hint={`${completedPhases} verified, ${implementedPhases} in progress`}
          icon={<Zap className="h-4 w-4 text-gold-champagne" />}
          onClick={() => onNavigate('phase-tracker')}
        />
      </MetricStrip>

      {capabilities.length > 0 && (
        <Panel id="cc-conversation" className="px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <div className="text-sm font-medium text-ivory-warm">Runtime capabilities</div>
            <span className="text-[11px] text-[#65747B]">Live capability registry</span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {capabilities.slice(0, 8).map((capability) => (
              <div key={capability.id} title={capability.detail} className="flex items-center gap-2 text-[12px]">
                <span className="text-[#C9D2D8]">{capability.label}</span>
                <StatusToneText
                  tone={
                    capability.status === 'live_available'
                      ? 'healthy'
                      : capability.status === 'configured_unverified' || capability.status === 'requires_windows_local_host'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {capability.status === 'live_available'
                    ? 'Live'
                    : capability.status === 'configured_unverified'
                      ? 'Configured'
                      : capability.status === 'requires_windows_local_host'
                        ? 'Mode A'
                        : 'Unavailable'}
                </StatusToneText>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.92fr)]">
        <Panel id="cc-health" className="min-w-0 overflow-hidden">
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
              <div key={task.id} className="rounded-xl border border-ivory-warm/[0.07] bg-[#0D1416]/80 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ivory-warm">{task.title}</div>
                    <div className="mt-1 truncate text-[11px] text-[#7E8B97]">{task.checkpoint}</div>
                  </div>
                  <StatusToneText tone={task.state === 'running' ? 'healthy' : task.state === 'failed' ? 'danger' : 'info'}>
                    {task.state.replace(/_/g, ' ')}
                  </StatusToneText>
                </div>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className="h-full rounded-full bg-gold-champagne" style={{ width: Math.max(0, Math.min(100, task.progress)) + '%' }} />
                </div>
              </div>
            )) : (
              <EmptyState
                className="border-0 bg-transparent py-7"
                title="Nothing running yet"
                description="Create a task to see its real checkpoints and execution state here."
                action={
                  <Button size="sm" variant="outline" onClick={() => onNavigate('task-center')}>
                    Open task center
                  </Button>
                }
              />
            )}
          </div>
        </Panel>

        <Panel id="cc-work" className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-300" />Attention</span>}
            subtitle="Actions waiting for your decision"
            action={<StatusToneText tone={pendingApprovals.length > 0 ? 'warning' : 'muted'}>{pendingApprovals.length} pending</StatusToneText>}
          />
          <div className="space-y-2 p-4">
            {pendingApprovals.length > 0 ? pendingApprovals.slice(0, 3).map((approval) => (
              <div key={approval.id} className="rounded-xl border border-amber-300/15 bg-amber-300/[0.035] p-3">
                <div className="flex items-center gap-2 text-sm font-medium text-ivory-warm">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{approval.title}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[12px] leading-5 text-[#9AA5B1]">{approval.description}</p>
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

        <Panel id="cc-attention" className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><Terminal className="h-4 w-4 text-gold-champagne" />Live activity</span>}
            subtitle="Canonical gateway events"
            action={<span className="text-[11px] font-mono text-[#65747B]">{events.length} events</span>}
          />
          <div className="space-y-2 p-4">
            {recentEvents.length > 0 ? recentEvents.map((event) => (
              <div key={event.eventId} className="flex min-w-0 items-start gap-2.5 border-b border-ivory-warm/[0.055] pb-2 last:border-0 last:pb-0">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[2px] bg-gold-champagne" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-[#C9D2D8]">{event.type}</div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-mono text-[#65747B]">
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

      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-ivory-warm/[0.07] bg-surface p-4 sm:grid-cols-3 sm:items-center">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-4 w-4 text-gold-champagne" />
          <div>
            <div className="text-[11px] text-[#7E8B97]">Host runtime</div>
            <div className="mt-0.5 text-sm text-[#E7E1D4] tabular-nums">
              {systemMetrics ? `${Math.round(systemMetrics.cpuPercent)}% CPU · ${systemMetrics.ramUsedGb}/${systemMetrics.ramTotalGb} GB RAM` : 'Telemetry unavailable'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Radio className="h-4 w-4 text-gold-champagne" />
          <div>
            <div className="text-[11px] text-[#7E8B97]">Python authority</div>
            <div className="mt-0.5 text-sm text-[#E7E1D4] font-mono tabular-nums">
              PID {currentPythonPid ?? '—'} · SQLite v{systemHealth?.schemaVersion ?? '—'} · {connectionMode}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-[#7E8B97]">Host status</div>
            <div className="mt-0.5 text-sm text-[#E7E1D4]">{isConnected ? 'Local authority connected' : 'Local authority not connected'}</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => onNavigate('hardware-system')}>
            Diagnostics <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </section>
    </div>
  );
}
