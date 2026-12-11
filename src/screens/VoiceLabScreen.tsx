import {
  CheckCircle2,
  Headphones,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BidiText } from '../components/BidiText.tsx';
import { computeRms } from '../lib/audioPcm.ts';
import {
  DEFAULT_VAD_SETTINGS,
  transitionVoiceState,
  validateVadSettings,
} from '../lib/ayatClient.ts';
import type { DynamicAppConfig } from '../lib/providerEngine.ts';
import type { SpokenLanguage, VadSettings, VoiceState } from '../types/ayat.ts';

interface VoiceLabScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  onAudioLevelChange: (level: number) => void;
  sampleDataEnabled: boolean;
  runtimeConfig?: DynamicAppConfig | null;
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
  sampleDataEnabled,
  runtimeConfig,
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
  const [micError, setMicError] = useState<string | null>(null);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>('');
  const [adapters, setAdapters] = useState<SpeechAdapterInfo | null>(null);
  const [ttsStatus, setTtsStatus] = useState<string | null>(null);
  const [ttsRunning, setTtsRunning] = useState(false);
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

  const refreshDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'audioinput');
      const outputs = all.filter((d) => d.kind === 'audiooutput');
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
    } catch {
      // Device enumeration may require permissions
    }
  };

  useEffect(() => {
    refreshDevices();
    fetch('/api/speech/adapters')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setAdapters(data as SpeechAdapterInfo);
      })
      .catch(() => {});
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
    if (voiceState === 'speaking') {
      const next = transitionVoiceState(voiceState, 'interrupting');
      if (next.ok) {
        onSetVoiceState('interrupting');
        setBargeLog((prev) => ['SPEAKING -> INTERRUPTING (playback cancelled)', ...prev].slice(0, 6));
      }
    }
  };

  useEffect(
    () => () => {
      stopMic();
      cancelPlayback();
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
      analyser.fftSize = 1024;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setSampleRate(ctx.sampleRate);
      setMicActive(true);

      const data = new Float32Array(analyser.fftSize);
      let aboveCount = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(data);
        const rms = computeRms(data);
        const normalized = Math.min(1, rms * 3.5);
        const db = rms > 0.00001 ? Math.round(20 * Math.log10(rms)) : -96;
        setMicLevel(normalized);
        setRmsDb(db);
        onAudioLevelChange(normalized);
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
      const res = await fetch('/api/gateway/validate-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vad }),
      });
      const data = (await res.json()) as { valid: boolean; errors?: string[] };
      setValidationStatus(
        data.valid
          ? 'Gateway schema check passed (Silero VAD + Hinglish/Urdu contract verified).'
          : `Gateway rejected config: ${(data.errors ?? []).join(' ')}`,
      );
    } catch {
      setValidationStatus('Local client check passed; gateway unreachable.');
    }
  };

  const stepBargeIn = (next: VoiceState) => {
    if (next === 'interrupting') {
      cancelPlayback();
    }
    const result = transitionVoiceState(voiceState, next);
    if (result.ok) {
      onSetVoiceState(result.state);
      setBargeLog((prev) => [`${voiceState.toUpperCase()} -> ${next.toUpperCase()} (accepted)`, ...prev].slice(0, 6));
    } else {
      setBargeLog((prev) => [`Blocked invalid jump: ${result.reason}`, ...prev].slice(0, 6));
    }
  };

  const playBrowserSpeechPreview = (phrase: { text: string; language: SpokenLanguage }) => {
    cancelPlayback();
    onSetVoiceState('speaking');
    setBargeLog((prev) => [`Browser TTS preview started (${phrase.language})`, ...prev].slice(0, 6));
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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
      const res = await fetch('/api/speech/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        configured?: boolean;
        audioBase64?: string;
        mimeType?: string;
        latencyMs?: number;
        error?: string;
      };
      if (data.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType ?? 'audio/wav'};base64,${data.audioBase64}`);
        currentAudioRef.current = audio;
        onSetVoiceState('speaking');
        setSpeakingPreview(true);
        audio.onended = () => {
          setSpeakingPreview(false);
          onSetVoiceState('completed');
        };
        audio.play().catch(() => {});
        setTtsStatus(`Sarvam Bulbul TTS synthesized audio in ${data.latencyMs}ms.`);
      } else {
        setTtsStatus(data.error ?? 'Sarvam TTS unavailable (SARVAM_API_KEY not configured).');
      }
    } catch {
      setTtsStatus('Failed to reach /api/speech/tts.');
    } finally {
      setTtsRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Truthful Hardware Boundary Disclosure */}
      <div className="rounded-xl bg-[#141923] border border-cyan-400/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-mono uppercase text-cyan-300">
            Voice Evidence Separation · Phase 3, 6, 8, 29, 85
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Spoken languages are strictly locked to <strong>Hinglish</strong> and{' '}
            <strong>Urdu (Script + Roman Urdu)</strong>. Browser microphone, device enumeration,
            and playback cancellation run live in this browser; full Windows WASAPI acoustic
            barge-in and local Piper ONNX latency evidence run on your Windows host in Mode A.
          </p>
        </div>
        <div className="shrink-0 font-mono text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-md px-3 py-1.5">
          HW ACCEPTANCE: PENDING LOCAL HOST
        </div>
      </div>

      {/* Live Speech Adapter Readiness (Server-Backed) */}
      {adapters && (
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Speech Adapter Readiness (STT &amp; TTS)
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              Wake Word: {adapters.wakeWordEnabled ? `ON ("${adapters.wakeWordPhrase}")` : `OFF ("${adapters.wakeWordPhrase}")`}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {[
              ...(adapters.sttAdapters ?? []).map((a) => ({ ...a, kind: 'STT' })),
              ...(adapters.ttsAdapters ?? []).map((a) => ({ ...a, kind: 'TTS' })),
            ].map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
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
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Opt-in Browser Mic, Device Selectors + True Barge-In Diagnostics */}
        <section className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Audio Devices &amp; Opt-In Mic Diagnostics
            </h2>
            <button
              type="button"
              onClick={refreshDevices}
              className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Scan Devices</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-xs">
            <label className="space-y-1 block">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-cyan-400" />
                <span>Microphone Input ({audioInputs.length || 'default'})</span>
              </span>
              <select
                value={selectedMicId}
                onChange={(e) => setSelectedMicId(e.target.value)}
                className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="">System Default Microphone</option>
                {audioInputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1} (grant permission to reveal name)`}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Headphones className="h-3.5 w-3.5 text-violet-400" />
                <span>Speaker / Output ({audioOutputs.length || 'default'})</span>
              </span>
              <select
                value={selectedSpeakerId}
                onChange={(e) => setSelectedSpeakerId(e.target.value)}
                className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="">System Default Speaker</option>
                {audioOutputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Speaker Output ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <div className="h-3 rounded-full bg-[#0E1117] border border-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-[width] duration-75"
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
                Browser AudioContext: {sampleRate} Hz · Output ID: {selectedSpeakerId || 'default'}
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleBrowserMic}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
                micActive
                  ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40'
                  : 'bg-cyan-500 text-[#090B10] hover:bg-cyan-400'
              }`}
            >
              {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{micActive ? 'Stop Mic' : 'Start Mic Meter'}</span>
            </button>

            <button
              type="button"
              onClick={cancelPlayback}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
                speakingPreview || voiceState === 'speaking'
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                  : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.1]'
              }`}
            >
              <Square className="h-3.5 w-3.5" />
              <span>Stop / Barge-In</span>
            </button>
          </div>

          {micError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
              {micError}
            </div>
          )}

          {/* Barge-In State Machine Lab */}
          <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                True Barge-In State Machine (UI Verification)
              </span>
              <span className="font-mono text-[11px] text-cyan-300 uppercase">{voiceState}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['idle', 'listening', 'thinking', 'speaking', 'interrupting', 'completed'] as VoiceState[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => stepBargeIn(st)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-mono uppercase cursor-pointer ${
                      voiceState === st
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35'
                        : 'bg-[#0E1117] text-slate-400 border border-white/[0.08] hover:text-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ),
              )}
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-2.5 space-y-1 font-mono text-[11px] text-slate-400 max-h-28 overflow-y-auto">
              {bargeLog.map((line, i) => (
                <div key={i} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Silero VAD & Spoken Pipeline Controls */}
        <section className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Silero VAD, Wake Word &amp; Hinglish/Urdu Pipeline
            </h2>
            <button
              type="button"
              onClick={handleValidateOnGateway}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] px-3 py-1.5 text-xs text-slate-100 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
              <span>Validate Schema</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-slate-300">
                <span>Silero VAD Threshold</span>
                <span className="font-mono text-cyan-300 tabular-nums">{vad.threshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.95"
                step="0.05"
                value={vad.threshold}
                onChange={(e) => setVad({ ...vad, threshold: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-slate-300">
                <span>Min Speech Window (ms)</span>
                <span className="font-mono text-cyan-300 tabular-nums">{vad.minSpeechMs} ms</span>
              </div>
              <input
                type="range"
                min="100"
                max="1000"
                step="25"
                value={vad.minSpeechMs}
                onChange={(e) => setVad({ ...vad, minSpeechMs: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-slate-300">
                <span>Min Silence Window (ms)</span>
                <span className="font-mono text-cyan-300 tabular-nums">{vad.minSilenceMs} ms</span>
              </div>
              <input
                type="range"
                min="250"
                max="2000"
                step="50"
                value={vad.minSilenceMs}
                onChange={(e) => setVad({ ...vad, minSilenceMs: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-slate-300">
                <span>Max Speech Duration (s)</span>
                <span className="font-mono text-cyan-300 tabular-nums">{vad.maxSpeechS}s</span>
              </div>
              <input
                type="range"
                min="5"
                max="60"
                step="1"
                value={vad.maxSpeechS}
                onChange={(e) => setVad({ ...vad, maxSpeechS: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-slate-300 block">Spoken Language (Locked Policy)</span>
              <select
                value={vad.spokenLanguage}
                onChange={(e) =>
                  setVad({ ...vad, spokenLanguage: e.target.value as SpokenLanguage })
                }
                className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="hinglish">Hinglish (Hindi-English Code-Switching)</option>
                <option value="urdu">Urdu (Script + Roman Urdu)</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-slate-300 block">Primary TTS Engine</span>
              <select
                value={vad.ttsProvider}
                onChange={(e) =>
                  setVad({ ...vad, ttsProvider: e.target.value as VadSettings['ttsProvider'] })
                }
                className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="piper_urdu">Piper Urdu (ur_PK-aegis_female-medium · Local)</option>
                <option value="edge_tts">Edge TTS (Hinglish · Free)</option>
                <option value="vexyl">VEXYL Voice Runtime (Local)</option>
                <option value="sarvam_bulbul">Sarvam Bulbul (Cloud Hinglish/Urdu API)</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-slate-300 block">Wake Word Phrase</span>
              <input
                type="text"
                value={vad.wakeWordPhrase}
                onChange={(e) => setVad({ ...vad, wakeWordPhrase: e.target.value })}
                className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-100"
              />
            </label>

            <label className="flex items-center justify-between rounded-md bg-[#0E1117] border border-white/[0.08] px-3 py-2 self-end cursor-pointer">
              <span className="text-slate-200">Wake Word Detection</span>
              <input
                type="checkbox"
                checked={vad.wakeWordEnabled}
                onChange={(e) => setVad({ ...vad, wakeWordEnabled: e.target.checked })}
                className="accent-cyan-400"
              />
            </label>
          </div>

          {validationStatus && (
            <div className="rounded-lg bg-[#0E1117] border border-cyan-400/25 px-3 py-2 text-xs font-mono text-cyan-200">
              {validationStatus}
            </div>
          )}

          {ttsStatus && (
            <div className="rounded-lg bg-[#0E1117] border border-amber-400/25 px-3 py-2 text-xs font-mono text-amber-200">
              {ttsStatus}
            </div>
          )}

          {/* Hinglish & Urdu Test Phrase Deck */}
          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                <span>Hinglish &amp; Urdu Verification Phrases</span>
              </span>
              {sampleDataEnabled && (
                <span className="text-[10px] font-mono text-amber-300">
                  SAMPLE LATENCY TARGET: &lt;900ms LOCAL
                </span>
              )}
            </div>
            <div className="space-y-2">
              {TEST_PHRASES.map((phrase) => (
                <div
                  key={phrase.id}
                  className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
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
                    <button
                      type="button"
                      onClick={() => playBrowserSpeechPreview(phrase)}
                      className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <Play className="h-3 w-3 text-cyan-400" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      disabled={ttsRunning}
                      onClick={() => testSarvamTts(phrase.text, phrase.language)}
                      className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/25 px-2.5 py-1.5 text-[11px] cursor-pointer disabled:opacity-50"
                    >
                      <span>Sarvam TTS</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
              <ShieldAlert className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span>
                Hindi-only, English-only, and Odia spoken modes are intentionally blocked by AYAT
                voice contract tests.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
