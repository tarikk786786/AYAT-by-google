import { CheckCircle2, Mic, MicOff, Play, ShieldAlert, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { computeRms } from '../lib/audioPcm.ts';
import {
  DEFAULT_VAD_SETTINGS,
  transitionVoiceState,
  validateVadSettings,
} from '../lib/ayatClient.ts';
import type { SpokenLanguage, VadSettings, VoiceState } from '../types/ayat.ts';

interface VoiceLabScreenProps {
  voiceState: VoiceState;
  onSetVoiceState: (next: VoiceState) => void;
  onAudioLevelChange: (level: number) => void;
  sampleDataEnabled: boolean;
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
}: VoiceLabScreenProps) {
  const [vad, setVad] = useState<VadSettings>(DEFAULT_VAD_SETTINGS);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);
  const [bargeLog, setBargeLog] = useState<string[]>([
    'State machine ready · IDLE -> LISTENING -> THINKING -> SPEAKING -> INTERRUPTING -> LISTENING',
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const stopMic = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setMicActive(false);
    setMicLevel(0);
    onAudioLevelChange(0);
  };

  useEffect(() => () => stopMic(), []);

  const toggleBrowserMic = async () => {
    if (micActive) {
      stopMic();
      return;
    }
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setMicActive(true);

      const data = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(data);
        const rms = computeRms(data);
        const normalized = Math.min(1, rms * 3.5);
        setMicLevel(normalized);
        onAudioLevelChange(normalized);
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
    const result = transitionVoiceState(voiceState, next);
    if (result.ok) {
      onSetVoiceState(result.state);
      setBargeLog((prev) => [`${voiceState.toUpperCase()} -> ${next.toUpperCase()} (accepted)`, ...prev].slice(0, 6));
    } else {
      setBargeLog((prev) => [`Blocked invalid jump: ${result.reason}`, ...prev].slice(0, 6));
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
            <strong>Urdu (Script + Roman Urdu)</strong>. Browser microphone testing below uses
            opt-in Web Audio API; full Windows WASAPI acoustic barge-in and Piper ONNX latency
            evidence must be recorded on your local Windows laptop in Mode A.
          </p>
        </div>
        <div className="shrink-0 font-mono text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-md px-3 py-1.5">
          HW ACCEPTANCE: PENDING LOCAL HOST
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Opt-in Browser Mic + True Barge-In Diagnostics */}
        <section className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Opt-In Microphone Level Check</h2>
            <span
              className={`text-[11px] font-mono ${micActive ? 'text-emerald-300' : 'text-slate-500'}`}
            >
              {micActive ? 'MIC LIVE (BROWSER)' : 'MIC OFF'}
            </span>
          </div>

          <div className="space-y-2">
            <div className="h-3 rounded-full bg-[#0E1117] border border-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-[width] duration-75"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
              <span>RMS Level: {Math.round(micLevel * 100)}%</span>
              <span>VAD Threshold: {Math.round(vad.threshold * 100)}%</span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleBrowserMic}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
              micActive
                ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40'
                : 'bg-cyan-500 text-[#090B10] hover:bg-cyan-400'
            }`}
          >
            {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{micActive ? 'Stop Browser Mic Capture' : 'Start Opt-In Mic Meter'}</span>
          </button>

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
              Silero VAD &amp; Hinglish/Urdu Pipeline Config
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
                <option value="sarvam_bulbul">Sarvam Bulbul (Optional Hinglish API)</option>
              </select>
            </label>
          </div>

          {validationStatus && (
            <div className="rounded-lg bg-[#0E1117] border border-cyan-400/25 px-3 py-2 text-xs font-mono text-cyan-200">
              {validationStatus}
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
                  className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-slate-400">{phrase.label}</div>
                    <div
                      dir={phrase.language === 'urdu' ? 'auto' : 'ltr'}
                      className="text-xs text-slate-100 mt-0.5"
                    >
                      {phrase.text}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => stepBargeIn('speaking')}
                    className="shrink-0 inline-flex items-center gap-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer"
                  >
                    <Play className="h-3 w-3 text-cyan-400" />
                    <span>Simulate Turn</span>
                  </button>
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
