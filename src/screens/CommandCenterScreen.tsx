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
  Square,
  Terminal,
  Zap,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AgentVoiceDock } from '../components/AgentVoiceDock.tsx';
import { BidiText } from '../components/BidiText.tsx';
const LiveEventActivityChart = lazy(() =>
  import('../components/TelemetryCharts.tsx').then((m) => ({ default: m.LiveEventActivityChart })),
);
const PhaseSpecDistributionChart = lazy(() =>
  import('../components/TelemetryCharts.tsx').then((m) => ({ default: m.PhaseSpecDistributionChart })),
);
import { VoiceVisualizer } from '../components/VoiceVisualizer.tsx';
import {
  Button,
  Dial,
  EmptyState,
  MetricItem,
  MetricStrip,
  Panel,
  PanelHeader,
  StatusPill,
  StatusToneText,
} from '../components/ui/Primitives.tsx';
const VxeCore3D = lazy(() =>
  import('../components/VxeCore3D.tsx').then((m) => ({ default: m.VxeCore3D })),
);
const WireframeAvatar = lazy(() =>
  import('../components/WireframeAvatar.tsx').then((m) => ({ default: m.WireframeAvatar })),
);
import { CompanionPortrait } from '../components/CompanionPortrait.tsx';
import { VxeOrb } from '../components/VxeOrb.tsx';
import { PHASES_92 } from '../data/phases92.ts';
import { fetchBackendPhases, synthesizeLocalVoice, transcribeLocalVoice } from '../lib/ayatClient.ts';
import { useAyatStore } from '../store/useAyatStore.ts';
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

function AudioLevelPercent({ audioLevel }: { audioLevel?: number }) {
  const storePct = useAyatStore((s) => (audioLevel === undefined ? Math.round(s.audioLevel * 100) : 0));
  return <>{audioLevel === undefined ? storePct : Math.round(audioLevel * 100)}% level</>;
}

interface CommandCenterScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  audioLevel?: number;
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
  onNavigate: (id: ScreenId) => void;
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
    onSetVoiceState,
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
    appearance.orbLayout === 'compact_orb'
      ? 'compact'
      : appearance.orbLayout === 'core_3d'
        ? 'vxe3d'
        : 'portrait',
  );
  const [micRecording, setMicRecording] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string>('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const prevMsgCountRef = useRef<number>(messages.length);

  const stopTtsAudio = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
  };

  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      const latest = messages[messages.length - 1];
      if (latest && latest.role === 'assistant' && latest.content && voiceFeedback === 'Thinking…') {
        setVoiceFeedback('Speaking…');
        onSetVoiceState('speaking');
        void synthesizeLocalVoice({ text: latest.content, language: language === 'urdu' || language === 'arabic' ? 'urdu' : 'hinglish' })
          .then((tts) => {
            if (tts.ok && tts.audioBase64) {
              stopTtsAudio();
              const audio = new Audio(`data:${tts.mimeType || 'audio/wav'};base64,${tts.audioBase64}`);
              ttsAudioRef.current = audio;
              audio.onended = () => {
                setVoiceFeedback('');
                onSetVoiceState('idle');
              };
              audio.onerror = () => {
                setVoiceFeedback('Audio playback failed');
                onSetVoiceState('idle');
              };
              void audio.play().catch(() => {
                setVoiceFeedback('');
                onSetVoiceState('idle');
              });
            } else {
              setVoiceFeedback(tts.error || 'TTS unavailable');
              onSetVoiceState('idle');
            }
          })
          .catch(() => {
            setVoiceFeedback('');
            onSetVoiceState('idle');
          });
      }
    }
    prevMsgCountRef.current = messages.length;
  }, [messages, language, onSetVoiceState, voiceFeedback]);

  const handleToggleQuickTalk = async () => {
    if (micRecording) {
      setMicRecording(false);
      setVoiceFeedback('Transcribing…');
      onSetVoiceState('thinking');
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceFeedback('Microphone API unavailable in this window.');
      return;
    }

    stopTtsAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      const mimeType =
        ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) =>
          MediaRecorder.isTypeSupported(m),
        ) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (blob.size < 800) {
          setVoiceFeedback('Clip too short — hold/speak a bit longer.');
          onSetVoiceState('idle');
          return;
        }
        const reader = new FileReader();
        reader.onloadend = async () => {
          const b64 = String(reader.result || '').split(',')[1] || '';
          try {
            const stt = await transcribeLocalVoice({
              audioBase64: b64,
              mimeType: (recorder.mimeType || 'audio/webm').split(';')[0],
              language: language === 'urdu' || language === 'arabic' ? 'urdu' : 'hinglish',
            });
            const transcript = (stt.transcript || stt.text || '').trim();
            if (!stt.ok || !transcript) {
              setVoiceFeedback(stt.error || 'No speech detected.');
              onSetVoiceState('idle');
              return;
            }
            setVoiceFeedback('Thinking…');
            await onSendMessage(transcript, language);
          } catch (err) {
            setVoiceFeedback(err instanceof Error ? err.message : 'Transcription failed');
            onSetVoiceState('idle');
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
      setMicRecording(true);
      setVoiceFeedback('Listening… click again to send');
      onSetVoiceState('listening');
    } catch (err) {
      setVoiceFeedback(err instanceof Error ? err.message : 'Microphone permission denied');
      onSetVoiceState('idle');
    }
  };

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

  const [chartsVisible, setChartsVisible] = useState(false);
  const chartsSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = chartsSectionRef.current;
    if (!el || chartsVisible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setChartsVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setChartsVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [chartsVisible]);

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
  const recentMessages = useMemo(() => messages.slice(-5), [messages]);
  const recentEvents = useMemo(() => events.slice(0, 8), [events]);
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
    <div className="ayat-home space-y-6 pb-12">
      {/* Hero Section: Companion Orb + Voice State */}
      <section className="relative overflow-hidden rounded-3xl border border-ivory-warm/[0.08] bg-[#0A0D0F]/60 p-6 sm:p-8 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
        <div className="ayat-stage-rule absolute -top-1 left-0 right-0 h-[1px]" aria-hidden="true" />
        <div className="ayat-stage-rule absolute -bottom-1 left-0 right-0 h-[1px]" aria-hidden="true" />

        <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[1fr_420px] gap-8 items-start">
          <div className="space-y-6">
            {/* Header row: state + connection */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <StatusPill label="AYAT" tone="info" />
                  <span className="text-[10px] text-[#7E8B97] font-mono uppercase tracking-wider">
                    {companionMood ? `Mood ${companionMood}` : 'Presence ready'}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-[#7E8B97]">Hinglish · Urdu · English · Hindi</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill
                  label={isConnected ? 'Host connected' : isReconnecting ? 'Reconnecting' : 'Disconnected'}
                  tone={isConnected ? 'healthy' : isReconnecting ? 'warning' : 'danger'}
                  value={connectionMode}
                />
                <Button size="sm" variant="outline" onClick={onOpenConnectionModal}>
                  <Radio className="h-3.5 w-3.5" />
                  <span>Connection</span>
                </Button>
              </div>
            </div>

            {/* Greeting headline */}
            <div className="max-w-xl">
              <h2 className="font-editorial text-[3.2rem] font-medium leading-[1.02] tracking-tight text-ivory-warm sm:text-5xl">
                {stateCopy.title}
              </h2>
              <p className="mt-4 max-w-lg text-lg leading-7 text-[#C9D2D8]">
                {welcomeGreeting || stateCopy.detail}
              </p>
            </div>

            {/* Voice control row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant={micRecording ? 'danger' : 'primary'}
                  onClick={() => void handleToggleQuickTalk()}
                >
                  <Mic className={`h-3.5 w-3.5 ${micRecording ? 'animate-pulse' : ''}`} />
                  <span>{micRecording ? 'Stop & Send' : 'Talk to AYAT'}</span>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onNavigate('conversation')}>
                  <MessageSquare className="h-3.5 w-3.5 text-gold-champagne" />
                  <span>Open conversation</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => onNavigate('voice-lab')}>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Voice laboratory</span>
                </Button>
                <Button
                  size="sm"
                  variant={isStreaming ? 'danger' : 'ghost'}
                  onClick={() => {
                    stopTtsAudio();
                    setVoiceFeedback('');
                    onTriggerBargeIn();
                  }}
                >
                  <Square className="h-3 w-3 text-amber-300" />
                  <span>{isStreaming ? 'Stop response' : 'Interrupt TTS'}</span>
                </Button>
                {voiceFeedback && (
                  <span className="text-xs text-gold-champagne">{voiceFeedback}</span>
                )}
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

            {/* Orb hero surface */}
            <div className="relative min-h-[320px] sm:min-h-[400px] flex items-center justify-center">
              <div className="relative z-10 w-full max-w-[640px] mx-auto">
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
                  <Suspense fallback={<div className="h-[340px] flex items-center justify-center text-xs font-mono text-[#7E8B97]">Loading 3D wireframe...</div>}>
                    <WireframeAvatar
                      voiceState={voiceState}
                      audioLevel={audioLevel}
                      appearance={appearance}
                      height={340}
                      companionMood={companionMood}
                      telemetry={coreTelemetry}
                    />
                  </Suspense>
                ) : visualMode === 'vxe3d' ? (
                  <Suspense fallback={<div className="h-[340px] flex items-center justify-center text-xs font-mono text-[#7E8B97]">Loading 3D core...</div>}>
                    <VxeCore3D
                      voiceState={voiceState}
                      audioLevel={audioLevel}
                      appearance={appearance}
                      height={340}
                      companionMood={companionMood}
                      telemetry={coreTelemetry}
                    />
                  </Suspense>
                ) : (
                  <div className="flex justify-center">
                    <VxeOrb
                      voiceState={voiceState}
                      audioLevel={audioLevel}
                      appearance={appearance}
                      size={260}
                      companionMood={companionMood}
                      telemetry={coreTelemetry}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right rail: live voice visualizer + mini-metrics */}
          <div className="space-y-5">
            <Panel id="cc-voice" className="min-w-0 overflow-hidden">
              <PanelHeader
                title={<span className="inline-flex items-center gap-2"><Mic className="h-4 w-4 text-gold-champagne" />Voice session</span>}
                subtitle={voiceStatus?.voice ? `Wake ${voiceStatus.voice.wakeWordEnabled ? voiceStatus.voice.wakeWordPhrase || 'Hey Ayat' : 'off'} · Audio ready` : 'Voice engine ready'}
              />
              <div className="p-5 space-y-4">
                <VoiceVisualizer
                  voiceState={voiceState}
                  audioLevel={audioLevel}
                  appearance={appearance}
                  height={96}
                  bars={44}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono text-[#9AA5B1]">
                    {voiceState.toUpperCase()}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-ivory-warm">
                    <AudioLevelPercent audioLevel={audioLevel} />
                  </span>
                </div>
              </div>
            </Panel>

            <MetricStrip className="grid grid-cols-1 gap-3">
              <MetricItem
                label="Providers live"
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
                label="Needs approval"
                value={pendingApprovals.length}
                hint="Consequential actions stay gated"
                icon={<ShieldAlert className="h-4 w-4 text-amber-300" />}
                onClick={() => onNavigate('permissions-security')}
              />
            </MetricStrip>
          </div>
        </div>
      </section>

      {/* Conversation Panel */}
      <section className="relative overflow-hidden rounded-3xl border border-ivory-warm/[0.08] bg-[#0A0D0F]/60 p-6 sm:p-8 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
        <div className="ayat-stage-rule absolute -top-1 left-0 right-0 h-[1px]" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <p className="text-[11px] text-gold-champagne font-mono uppercase tracking-wider">Live session</p>
            <h2 className="mt-0.5 text-base font-semibold text-ivory-warm">Talk to AYAT</h2>
          </div>
          <StatusToneText tone={isStreaming ? 'info' : 'muted'}>
            {isStreaming ? 'Responding' : 'Ready'}
          </StatusToneText>
        </div>

        <div className="mt-4 flex min-h-[200px] flex-col gap-2.5">
          {recentMessages.length > 0 ? (
            recentMessages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === 'user'
                    ? 'ms-4 rounded-xl border border-gold-champagne/20 bg-gold-champagne/[0.08] px-4 py-3.5 shadow-[0_0_15px_rgba(197,164,109,0.15)]'
                    : 'me-4 rounded-xl border border-ivory-warm/[0.07] bg-[#182124]/70 px-4 py-3.5 backdrop-blur-sm'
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
                    className="text-sm leading-7 text-[#E7E1D4]"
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
              className="border-dashed bg-transparent py-10"
              icon={<MessageSquare className="h-5 w-5" />}
              title="Start a conversation"
              description="Ask a question or give AYAT a task. Messages go to the connected Python brain."
            />
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-6 rounded-xl border border-ivory-warm/[0.10] bg-[#0A0D0F]/60 p-2.5 backdrop-blur-md shadow-lg">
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
          <div className="flex items-center justify-between gap-2 border-t border-ivory-warm/[0.07] px-2 pt-2">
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
              <span className="hidden sm:inline">Enter sends · Shift+Enter adds a line</span>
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
          <p className="mt-3 text-[11px] leading-5 text-amber-200/80">
            Preview mode. Connect your Mode A AYAT host to use the local brain, memory, microphone, and desktop capabilities.
          </p>
        )}
      </section>

      {/* Capabilities & Activity Strip */}
      <section className="grid min-w-0 grid-cols-1 lg:grid-cols-2 gap-6">
        {capabilities.length > 0 && (
          <Panel id="cc-capabilities" className="min-w-0 overflow-hidden">
            <PanelHeader
              title={<span className="inline-flex items-center gap-2"><Sparkles className="h-4 w-4 text-gold-champagne" />Runtime capabilities</span>}
              subtitle="Live capability registry"
            />
            <div className="p-4 space-y-2">
              {capabilities.slice(0, 8).map((capability) => (
                <div key={capability.id} title={capability.detail} className="flex items-center gap-3 rounded-lg bg-[#141D20]/50 border border-ivory-warm/[0.06] px-3 py-2 text-[12px] hover:bg-ivory-warm/[0.05] transition-colors">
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

        <Panel id="cc-attention" className="min-w-0 overflow-hidden">
          <PanelHeader
            title={<span className="inline-flex items-center gap-2"><Terminal className="h-4 w-4 text-gold-champagne" />Live activity</span>}
            subtitle="Canonical gateway events"
            action={<span className="text-[11px] font-mono text-[#65747B]">{events.length} events</span>}
          />
          <div className="space-y-2 p-4">
            {recentEvents.length > 0 ? recentEvents.map((event) => (
              <div key={event.eventId} className="flex min-w-0 items-start gap-2.5 border-b border-ivory-warm/[0.05] pb-2 last:border-0 last:pb-0">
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

      {/* Telemetry Charts */}
      <section ref={chartsSectionRef} className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
        {chartsVisible ? (
          <Suspense fallback={<div className="h-[220px] rounded-2xl border border-ivory-warm/[0.08] bg-[#0A0D0F]/60 flex items-center justify-center text-xs font-mono text-[#7E8B97]">Loading telemetry charts...</div>}>
            <LiveEventActivityChart events={events} />
            <PhaseSpecDistributionChart phases={livePhases} />
          </Suspense>
        ) : (
          <div className="col-span-full h-[220px] rounded-2xl border border-ivory-warm/[0.08] bg-[#0A0D0F]/40 flex items-center justify-center text-xs font-mono text-[#7E8B97]">
            Scroll to load live telemetry charts
          </div>
        )}
      </section>

      {/* System Telemetry Footer */}
      <section className="grid min-w-0 grid-cols-1 gap-6 rounded-3xl border border-ivory-warm/[0.08] bg-[#0A0D0F]/60 p-6 sm:p-8 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.6)] sm:grid-cols-3 sm:items-center">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <HardDrive className="h-4 w-4 text-gold-champagne shrink-0" />
          <div className="sm:order-1 flex items-center gap-2.5">
            <div>
              <div className="text-[11px] text-[#7E8B97] uppercase tracking-wider">Host runtime</div>
              <div className="mt-0.5 text-sm text-[#E7E1D4] tabular-nums">
                {systemMetrics ? `${Math.round(systemMetrics.cpuPercent)}% CPU · ${systemMetrics.ramUsedGb}/${systemMetrics.ramTotalGb} GB RAM` : 'Telemetry unavailable'}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <Radio className="h-4 w-4 text-gold-champagne shrink-0" />
          <div className="sm:order-1 flex items-center gap-2.5">
            <div>
              <div className="text-[11px] text-[#7E8B97] uppercase tracking-wider">Python authority</div>
              <div className="mt-0.5 text-sm text-[#E7E1D4] font-mono tabular-nums">
                PID {currentPythonPid ?? '—'} · SQLite v{systemHealth?.schemaVersion ?? '—'} · {connectionMode}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <div className="text-[11px] text-[#7E8B97] uppercase tracking-wider">Host status</div>
            <div className="mt-0.5 text-sm text-[#E7E1D4]">
              {isConnected ? 'Local authority connected' : 'Local authority not connected'}
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => onNavigate('hardware-system')}>
            Diagnostics <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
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
    </div>
  );
}

