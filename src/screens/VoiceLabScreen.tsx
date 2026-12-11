import {
  Activity,
  CheckCircle2,
  Headphones,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Save,
  ShieldAlert,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AgentVoiceDock } from '../components/AgentVoiceDock.tsx';
import { BidiText } from '../components/BidiText.tsx';
import {
  Button,
  Panel,
  PanelHeader,
  SelectInput,
  StatusToneText,
  TextInput,
} from '../components/ui/Primitives.tsx';
import { computeRms } from '../lib/audioPcm.ts';
import {
  DEFAULT_VAD_SETTINGS,
  synthesizeSarvamTts,
  transitionVoiceState,
  updateVoiceConfig,
  validateGatewayConfig,
  validateVadSettings,
} from '../lib/ayatClient.ts';
import type { DynamicAppConfig } from '../lib/providerEngine.ts';
import type {
  AppearanceConfig,
  SpokenLanguage,
  VadSettings,
  VoiceState,
  VoiceStatusPayload,
} from '../types/ayat.ts';

interface VoiceLabScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  onAudioLevelChange: (level: number) => void;
  appearance: AppearanceConfig;
  voiceStatus: VoiceStatusPayload | null;
  runtimeConfig?: DynamicAppConfig | null;
  onTriggerBargeIn: () => Promise<void>;
  onRefreshVoiceStatus: () => Promise<void>;
}

interface SpeechAdapterInfo {
  sttAdapters: { id: string; label: string; configured: boolean; mode: string }[];
  ttsAdapters: { id: string; label: string; configured: boolean; mode: string }[];
  defaultTtsProvider: string;
  defaultLanguageMode: string;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
}

const TEST_PHRASES: { id: string; language: SpokenLanguage; label: string; text: string }[] = [
  {
    id: 'p1',
    language: 'hinglish',
    label: 'Hinglish · Natural Code-Switch',
    text: 'AYAT, aaj ki meeting notes check karo aur pending tasks ka short summary banao.',
  },
  {
    id: 'p2',
    language: 'urdu',
    label: 'Urdu Script · Piper ur_PK Test',
    text: 'آیت، آج کے موسم اور میرے شیڈول کی مختصر رپورٹ بتائیں۔',
  },
  {
    id: 'p3',
    language: 'urdu',
    label: 'Roman Urdu · Conversational Barge-In',
    text: 'Ruko Ayat, pehle mera calendar check karo phir agla step batana.',
  },
];

export function VoiceLabScreen({
  voiceState,
  onSetVoiceState,
  onAudioLevelChange,
  appearance,
  voiceStatus,
  runtimeConfig,
  onTriggerBargeIn,
  onRefreshVoiceStatus,
}: VoiceLabScreenProps) {
  const [vad, setVad] = useState<VadSettings>(() => ({
    ...DEFAULT_VAD_SETTINGS,
    wakeWordEnabled: runtimeConfig?.wakeWordEnabled ?? DEFAULT_VAD_SETTINGS.wakeWordEnabled,
    wakeWordPhrase: runtimeConfig?.wakeWordPhrase ?? DEFAULT_VAD_SETTINGS.wakeWordPhrase,
    spokenLanguage: runtimeConfig?.defaultLanguageMode ?? DEFAULT_VAD_SETTINGS.spokenLanguage,
  }));
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [rmsDb, setRmsDb] = useState<number | null>(null);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [vadHits, setVadHits] = useState(0);
  const [freqData, setFreqData] = useState<Uint8Array | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>('');
  const [adapters, setAdapters] = useState<SpeechAdapterInfo | null>(null);
  const [ttsStatus, setTtsStatus] = useState<string | null>(null);
  const [ttsRunning, setTtsRunning] = useState(false);
  const [savingVad, setSavingVad] = useState(false);
  const [speakingPreview, setSpeakingPreview] = useState(false);
  const [bargeLog, setBargeLog] = useState<string[]>([
    'State machine ready · IDLE -> LISTENING -> THINKING -> SPEAKING -> INTERRUPTING -> LISTENING',
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const vadThresholdRef = useRef<number>(vad.threshold);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    vadThresholdRef.current = vad.threshold;
  }, [vad.threshold]);

  useEffect(() => {
    if (!runtimeConfig) return;
    setVad((prev) => ({
      ...prev,
      wakeWordEnabled: runtimeConfig.wakeWordEnabled,
      wakeWordPhrase: runtimeConfig.wakeWordPhrase,
      spokenLanguage: runtimeConfig.defaultLanguageMode,
    }));
  }, [runtimeConfig]);

  useEffect(() => {
    const voice = voiceStatus?.voice;
    if (!voice) return;
    setVad((prev) => ({
      ...prev,
      threshold: typeof voice.threshold === 'number' ? voice.threshold : prev.threshold,
      minSpeechMs: typeof voice.minSpeechMs === 'number' ? voice.minSpeechMs : prev.minSpeechMs,
      minSilenceMs: typeof voice.minSilenceMs === 'number' ? voice.minSilenceMs : prev.minSilenceMs,
      maxSpeechS: typeof voice.maxSpeechS === 'number' ? voice.maxSpeechS : prev.maxSpeechS,
      wakeWordEnabled:
        typeof voice.wakeWordEnabled === 'boolean' ? voice.wakeWordEnabled : prev.wakeWordEnabled,
      wakeWordPhrase: voice.wakeWordPhrase ?? prev.wakeWordPhrase,
      spokenLanguage: voice.spokenLanguage ?? prev.spokenLanguage,
      bargeInEnabled:
        typeof voice.bargeInEnabled === 'boolean' ? voice.bargeInEnabled : prev.bargeInEnabled,
    }));
  }, [voiceStatus]);

  const refreshDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(all.filter((d) => d.kind === 'audioinput'));
      setAudioOutputs(all.filter((d) => d.kind === 'audiooutput'));
    } catch {
      setBargeLog((prev) => ['Audio device enumeration restricted until microphone access is granted', ...prev].slice(0, 8));
    }
  };

  useEffect(() => {
    void refreshDevices();
    fetch('/api/speech/adapters')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setAdapters(data as SpeechAdapterInfo);
      })
      .catch((err) => {
        setBargeLog((prev) => [
          `Speech adapter probe unavailable: ${err instanceof Error ? err.message : 'network error'}`,
          ...prev,
        ].slice(0, 8));
      });
  }, []);

  const stopMic = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setMicActive(false);
    setMicLevel(0);
    setRmsDb(null);
    setFreqData(null);
    onAudioLevelChange(0);
  };

  const cancelPlayback = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    setSpeakingPreview(false);
    void onTriggerBargeIn();
    if (voiceState === 'speaking') {
      const next = transitionVoiceState(voiceState, 'interrupting');
      if (next.ok) {
        onSetVoiceState('interrupting');
        setBargeLog((prev) => ['SPEAKING -> INTERRUPTING (playback + daemon queue flushed)', ...prev].slice(0, 8));
      }
    } else {
      setBargeLog((prev) => ['POST /api/voice/interrupt sent to Python daemon', ...prev].slice(0, 8));
    }
  };

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  const toggleBrowserMic = async () => {
    if (micActive) {
      stopMic();
      return;
    }
    setMicError(null);
    setVadHits(0);
    try {
      const audioConstraint: MediaTrackConstraints | boolean = selectedMicId
        ? { deviceId: { exact: selectedMicId } }
        : true;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      await refreshDevices();
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setSampleRate(ctx.sampleRate);
      setMicActive(true);
      onSetVoiceState('listening');

      const timeData = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      let aboveCount = 0;
      let frame = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqBuf);
        const rms = computeRms(timeData);
        const normalized = Math.min(1, rms * 3.5);
        const db = rms > 0.00001 ? Math.round(20 * Math.log10(rms)) : -96;
        frame += 1;
        if (frame % 2 === 0) {
          setMicLevel(normalized);
          setRmsDb(db);
          setFreqData(new Uint8Array(freqBuf));
          onAudioLevelChange(normalized);
        }
        if (normalized >= vadThresholdRef.current) {
          aboveCount += 1;
          if (aboveCount % 8 === 1) {
            setVadHits((h) => h + 1);
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Browser mic unavailable or permission denied: ${err.message}`
          : 'Unable to open browser microphone.',
      );
    }
  };

  const handleValidateOnGateway = async () => {
    const localCheck = validateVadSettings(vad);
    if (!localCheck.valid) {
      setValidationStatus(`Invalid config: ${localCheck.errors.join(' ')}`);
      return;
    }
    try {
      const data = await validateGatewayConfig(vad);
      setValidationStatus(
        data.valid
          ? 'Gateway schema check passed (Silero VAD + Hinglish/Urdu contract verified).'
          : `Gateway rejected config: ${(data.errors ?? []).join(' ')}`,
      );
    } catch {
      setValidationStatus('Local client check passed; gateway unreachable.');
    }
  };

  const handleSaveVadConfig = async () => {
    const localCheck = validateVadSettings(vad);
    if (!localCheck.valid) {
      setValidationStatus(`Invalid config: ${localCheck.errors.join(' ')}`);
      return;
    }
    setSavingVad(true);
    setValidationStatus(null);
    try {
      const res = await updateVoiceConfig({
        threshold: vad.threshold,
        minSpeechMs: vad.minSpeechMs,
        minSilenceMs: vad.minSilenceMs,
        maxSpeechS: vad.maxSpeechS,
        wakeWordEnabled: vad.wakeWordEnabled,
        wakeWordPhrase: vad.wakeWordPhrase,
        spokenLanguage: vad.spokenLanguage,
        bargeInEnabled: vad.bargeInEnabled,
      });
      if (res.ok) {
        setValidationStatus(
          `Saved VAD config to SQLite & Python daemon (threshold ${vad.threshold.toFixed(2)}, ${vad.spokenLanguage}).`,
        );
        setBargeLog((prev) => ['PATCH /api/voice/config persisted to SQLite', ...prev].slice(0, 8));
        await onRefreshVoiceStatus();
      } else {
        setValidationStatus(res.error ?? 'Failed to persist VAD configuration.');
      }
    } catch (err) {
      setValidationStatus(
        err instanceof Error ? `Save failed: ${err.message}` : 'Failed to reach /api/voice/config.',
      );
    } finally {
      setSavingVad(false);
    }
  };

  const stepBargeIn = (next: VoiceState) => {
    if (next === 'interrupting') {
      cancelPlayback();
      return;
    }
    const result = transitionVoiceState(voiceState, next);
    if (result.ok) {
      onSetVoiceState(result.state);
      setBargeLog((prev) => [`${voiceState.toUpperCase()} -> ${next.toUpperCase()}`, ...prev].slice(0, 8));
    } else {
      setBargeLog((prev) => [`Blocked invalid transition: ${result.reason}`, ...prev].slice(0, 8));
    }
  };

  const playBrowserSpeechPreview = (phrase: { text: string; language: SpokenLanguage }) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      onSetVoiceState('speaking');
      setBargeLog((prev) => [`Browser TTS preview started (${phrase.language})`, ...prev].slice(0, 8));
      const utter = new SpeechSynthesisUtterance(phrase.text);
      utter.lang = phrase.language === 'urdu' ? 'ur-PK' : 'en-IN';
      utter.onstart = () => setSpeakingPreview(true);
      utter.onend = () => {
        setSpeakingPreview(false);
        onSetVoiceState('completed');
      };
      utter.onerror = () => {
        setSpeakingPreview(false);
        onSetVoiceState('idle');
      };
      window.speechSynthesis.speak(utter);
    }
  };

  const testSarvamTts = async (text: string, language: SpokenLanguage) => {
    setTtsRunning(true);
    setTtsStatus(null);
    try {
      const data = await synthesizeSarvamTts(text, language);
      if (data.ok && data.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        currentAudioRef.current = audio;
        onSetVoiceState('speaking');
        setSpeakingPreview(true);

        let ttsRaf = 0;
        let ttsCtx: AudioContext | null = null;
        try {
          ttsCtx = new AudioContext();
          const src = ttsCtx.createMediaElementSource(audio);
          const analyser = ttsCtx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;
          src.connect(analyser);
          analyser.connect(ttsCtx.destination);
          const freqBuf = new Uint8Array(analyser.frequencyBinCount);
          const timeBuf = new Float32Array(analyser.fftSize);
          const meterTts = () => {
            if (!currentAudioRef.current || audio.paused || audio.ended) return;
            analyser.getByteFrequencyData(freqBuf);
            analyser.getFloatTimeDomainData(timeBuf);
            const rms = computeRms(timeBuf);
            const level = Math.min(1, rms * 3.5);
            setFreqData(new Uint8Array(freqBuf));
            onAudioLevelChange(level);
            ttsRaf = requestAnimationFrame(meterTts);
          };
          ttsRaf = requestAnimationFrame(meterTts);
        } catch {
          // AudioContext autoplay fallback
        }

        const cleanupTts = () => {
          cancelAnimationFrame(ttsRaf);
          ttsCtx?.close().catch(() => {});
          setFreqData(null);
          onAudioLevelChange(0);
          setSpeakingPreview(false);
        };

        audio.onended = () => {
          cleanupTts();
          onSetVoiceState('completed');
        };
        audio.onerror = () => {
          cleanupTts();
          onSetVoiceState('idle');
        };
        audio.play().catch(() => {
          cleanupTts();
        });
        setTtsStatus(`Sarvam Bulbul TTS synthesized audio in ${data.latencyMs ?? 0}ms.`);
      } else {
        setTtsStatus(data.error ?? 'Sarvam TTS unavailable.');
      }
    } catch {
      setTtsStatus('Failed to reach /api/speech/tts.');
    } finally {
      setTtsRunning(false);
    }
  };

  const v = voiceStatus?.voice;
  const hw = v?.audioHardware;

  return (
    <div className="space-y-5">
      {/* Live Agent Voice Dock with FFT Analyser */}
      <AgentVoiceDock
        voiceState={voiceState}
        audioLevel={micLevel || 0}
        appearance={appearance}
        voiceStatus={voiceStatus}
        micActive={micActive}
        frequencyData={freqData}
        onToggleMic={() => void toggleBrowserMic()}
        onTriggerBargeIn={cancelPlayback}
        onSetVoiceState={stepBargeIn}
      />

      {/* Python Daemon Voice & Audio Hardware Probe */}
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#C5A46D]" />
              <span>Python Daemon Voice Engine &amp; Acoustic Diagnostics</span>
            </span>
          }
          subtitle={
            v?.note ??
            'Spoken languages locked to Hinglish & Urdu. Browser mic runs locally via Web Audio; Windows WASAPI runs in Mode A.'
          }
          action={
            <Button size="sm" variant="secondary" onClick={() => void onRefreshVoiceStatus()}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Probe Voice Daemon</span>
            </Button>
          }
        />
        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Daemon Voice State</div>
            <div className="text-sm font-mono text-[#C5A46D] uppercase mt-1">{v?.state ?? voiceState}</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              VAD: {v?.vadEngine ?? vad.engine}
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Barge-In Interrupts</div>
            <div className="text-sm font-mono text-slate-100 tabular-nums mt-1">
              {v?.bargeInCount ?? 0} flushed
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              Queue: {v?.queuedAudioChunks ?? 0} chunks
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Host Audio Runtime</div>
            <div className="mt-1">
              <StatusToneText tone={hw?.status === 'ready' ? 'healthy' : 'warning'}>
                {hw?.status?.replace(/_/g, ' ') ?? 'probing'}
              </StatusToneText>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              sounddevice={String(hw?.sounddeviceInstalled ?? false)} · whisper=
              {String(hw?.fasterWhisperInstalled ?? false)}
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Host Audio Endpoints</div>
            <div className="text-sm font-mono text-slate-100 tabular-nums mt-1">
              {hw?.inputDevices?.length ?? 0} in / {hw?.outputDevices?.length ?? 0} out
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              openwakeword={String(hw?.openwakewordInstalled ?? false)}
            </div>
          </div>
        </div>
      </Panel>

      {/* Live Speech Adapter Readiness (Server-Backed) */}
      {adapters && (
        <Panel>
          <PanelHeader
            title="Speech Adapter Readiness (STT & TTS)"
            action={
              <span className="text-[11px] font-mono text-slate-400">
                Wake Word:{' '}
                {adapters.wakeWordEnabled
                  ? `ON ("${adapters.wakeWordPhrase}")`
                  : `OFF ("${adapters.wakeWordPhrase}")`}
              </span>
            }
          />
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {[
              ...(adapters.sttAdapters ?? []).map((a) => ({ ...a, kind: 'STT' })),
              ...(adapters.ttsAdapters ?? []).map((a) => ({ ...a, kind: 'TTS' })),
            ].map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-slate-200 font-medium truncate">{item.label}</div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {item.kind} · {item.mode}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
                    item.configured
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : item.mode.includes('Local')
                        ? 'bg-slate-500/15 text-slate-300'
                        : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {item.configured
                    ? 'CONFIGURED'
                    : item.mode.includes('Local')
                      ? 'LOCAL HOST'
                      : 'NOT CONFIGURED'}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Opt-in Browser Mic, Device Selectors + True Barge-In Diagnostics */}
        <Panel className="lg:col-span-5">
          <PanelHeader
            title="Browser Mic & Device Calibration"
            action={
              <Button size="sm" variant="ghost" onClick={() => void refreshDevices()}>
                <RefreshCw className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>Scan</span>
              </Button>
            }
          />
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <label className="space-y-1 block">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-[#C5A46D]" />
                  <span>Microphone Input ({audioInputs.length || 'default'})</span>
                </span>
                <SelectInput
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                >
                  <option value="">System Default Microphone</option>
                  {audioInputs.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1} (grant permission to reveal name)`}
                    </option>
                  ))}
                </SelectInput>
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Headphones className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Speaker / Output ({audioOutputs.length || 'default'})</span>
                </span>
                <SelectInput
                  value={selectedSpeakerId}
                  onChange={(e) => setSelectedSpeakerId(e.target.value)}
                >
                  <option value="">System Default Speaker</option>
                  {audioOutputs.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Speaker Output ${i + 1}`}
                    </option>
                  ))}
                </SelectInput>
              </label>
            </div>

            <div className="space-y-2">
              <div className="h-2.5 rounded-full bg-[#0E1315] border border-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#103B36] via-emerald-400 to-[#C5A46D] transition-[width] duration-75"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                <span>RMS: {Math.round(micLevel * 100)}%</span>
                <span>Level: {rmsDb !== null ? `${rmsDb} dB` : '--'}</span>
                <span>VAD Hits: {vadHits}</span>
              </div>
              {sampleRate && (
                <div className="text-[10px] font-mono text-slate-500">
                  Browser AudioContext: {sampleRate} Hz · Output: {selectedSpeakerId || 'default'}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                variant={micActive ? 'danger' : 'primary'}
                className="flex-1"
                onClick={() => void toggleBrowserMic()}
              >
                {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{micActive ? 'Stop Mic Meter' : 'Start Mic Meter'}</span>
              </Button>

              <Button
                variant={speakingPreview || voiceState === 'speaking' ? 'secondary' : 'outline'}
                onClick={cancelPlayback}
              >
                <Square className="h-3.5 w-3.5 text-amber-300" />
                <span>Stop / Barge-In</span>
              </Button>
            </div>

            {micError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
                {micError}
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-slate-200">Transition &amp; Interrupt Log</div>
              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 space-y-1 font-mono text-[11px] text-slate-400 max-h-32 overflow-y-auto">
                {bargeLog.map((line, i) => (
                  <div key={i} className="truncate">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Panel>

        {/* Silero VAD & Spoken Pipeline Controls */}
        <Panel className="lg:col-span-7">
          <PanelHeader
            title="Silero VAD, Wake Word & Hinglish/Urdu Pipeline"
            action={
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void handleValidateOnGateway()}>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#C5A46D]" />
                  <span>Validate Schema</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={savingVad}
                  onClick={() => void handleSaveVadConfig()}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingVad ? 'Saving...' : 'Save Config'}</span>
                </Button>
              </div>
            }
          />
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-slate-300">
                  <span>Silero VAD Threshold</span>
                  <span className="font-mono text-[#C5A46D] tabular-nums">
                    {vad.threshold.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="0.95"
                  step="0.05"
                  value={vad.threshold}
                  onChange={(e) => setVad({ ...vad, threshold: Number(e.target.value) })}
                  className="w-full accent-[#C5A46D]"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-slate-300">
                  <span>Min Speech Window (ms)</span>
                  <span className="font-mono text-[#C5A46D] tabular-nums">{vad.minSpeechMs} ms</span>
                </div>
                <input
                  type="range"
                  min="100"
                  max="1000"
                  step="25"
                  value={vad.minSpeechMs}
                  onChange={(e) => setVad({ ...vad, minSpeechMs: Number(e.target.value) })}
                  className="w-full accent-[#C5A46D]"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-slate-300">
                  <span>Min Silence Window (ms)</span>
                  <span className="font-mono text-[#C5A46D] tabular-nums">{vad.minSilenceMs} ms</span>
                </div>
                <input
                  type="range"
                  min="250"
                  max="2000"
                  step="50"
                  value={vad.minSilenceMs}
                  onChange={(e) => setVad({ ...vad, minSilenceMs: Number(e.target.value) })}
                  className="w-full accent-[#C5A46D]"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-slate-300">
                  <span>Max Speech Duration (s)</span>
                  <span className="font-mono text-[#C5A46D] tabular-nums">{vad.maxSpeechS}s</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="60"
                  step="1"
                  value={vad.maxSpeechS}
                  onChange={(e) => setVad({ ...vad, maxSpeechS: Number(e.target.value) })}
                  className="w-full accent-[#C5A46D]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300 block">Spoken Language (Locked Policy)</span>
                <SelectInput
                  value={vad.spokenLanguage}
                  onChange={(e) =>
                    setVad({ ...vad, spokenLanguage: e.target.value as SpokenLanguage })
                  }
                >
                  <option value="hinglish">Hinglish (Hindi-English Code-Switching)</option>
                  <option value="urdu">Urdu (Script + Roman Urdu)</option>
                </SelectInput>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300 block">Primary TTS Engine</span>
                <SelectInput
                  value={vad.ttsProvider}
                  onChange={(e) =>
                    setVad({ ...vad, ttsProvider: e.target.value as VadSettings['ttsProvider'] })
                  }
                >
                  <option value="piper_urdu">Piper Urdu (ur_PK-aegis_female-medium · Local)</option>
                  <option value="edge_tts">Edge TTS (Hinglish · Free)</option>
                  <option value="vexyl">VEXYL Voice Runtime (Local)</option>
                  <option value="sarvam_bulbul">Sarvam Bulbul (Cloud Hinglish/Urdu API)</option>
                </SelectInput>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300 block">Wake Word Phrase</span>
                <TextInput
                  value={vad.wakeWordPhrase}
                  onChange={(e) => setVad({ ...vad, wakeWordPhrase: e.target.value })}
                />
              </label>

              <label className="flex items-center justify-between rounded-lg bg-[#0E1315] border border-white/[0.08] px-3 py-2 self-end cursor-pointer">
                <span className="text-slate-200">Wake Word Detection</span>
                <input
                  type="checkbox"
                  checked={vad.wakeWordEnabled}
                  onChange={(e) => setVad({ ...vad, wakeWordEnabled: e.target.checked })}
                  className="accent-[#C5A46D]"
                />
              </label>
            </div>

            {validationStatus && (
              <div className="rounded-lg bg-[#0E1315] border border-[#C5A46D]/30 px-3 py-2 text-xs font-mono text-[#F7F2E7]">
                {validationStatus}
              </div>
            )}

            {ttsStatus && (
              <div className="rounded-lg bg-[#0E1315] border border-amber-400/25 px-3 py-2 text-xs font-mono text-amber-200">
                {ttsStatus}
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-[#C5A46D]" />
                  <span>Hinglish &amp; Urdu Speech Verification Phrases</span>
                </span>
              </div>
              <div className="space-y-2">
                {TEST_PHRASES.map((phrase) => (
                  <div
                    key={phrase.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-mono text-slate-400">{phrase.label}</div>
                      <BidiText
                        text={phrase.text}
                        languageHint={phrase.language}
                        as="div"
                        className="text-xs text-slate-100 mt-0.5"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => playBrowserSpeechPreview(phrase)}
                      >
                        <Play className="h-3 w-3 text-[#C5A46D]" />
                        <span>Browser TTS</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={ttsRunning}
                        onClick={() => void testSarvamTts(phrase.text, phrase.language)}
                      >
                        <span>Sarvam TTS</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                <ShieldAlert className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span>
                  Hindi-only, English-only, and Odia spoken modes remain strictly blocked by AYAT
                  voice contract tests.
                </span>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
