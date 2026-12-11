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
  streamChatMessage,
  synthesizeLocalSpeech,
  transcribeLocalSpeech,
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
  const [voiceConversationStatus, setVoiceConversationStatus] = useState('Voice conversation is idle');
  const [lastHeardText, setLastHeardText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastAssistantReply, setLastAssistantReply] = useState('');
  const [bargeLog, setBargeLog] = useState<string[]>([
    'Voice engine ready · Local microphone recording → local Whisper → AYAT brain → local Piper',
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recorderMimeTypeRef = useRef('audio/webm');
  const preRollChunksRef = useRef<Blob[]>([]);
  const utteranceChunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const vadThresholdRef = useRef<number>(vad.threshold);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const micActiveRef = useRef(false);
  const processingVoiceRef = useRef(false);
  const transcribingVoiceRef = useRef(false);
  const speakingRef = useRef(false);
  const speechActiveRef = useRef(false);
  const speechAboveMsRef = useRef(0);
  const lastSpeechAtRef = useRef(0);
  const utteranceStartedAtRef = useRef(0);
  const previousFrameAtRef = useRef(0);
  const spokenLanguageRef = useRef<SpokenLanguage>(vad.spokenLanguage);
  const voiceRequestAbortRef = useRef<AbortController | null>(null);
  const transcriptionAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    vadThresholdRef.current = vad.threshold;
  }, [vad.threshold]);

  useEffect(() => {
    spokenLanguageRef.current = vad.spokenLanguage;
  }, [vad.spokenLanguage]);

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

  const speakAssistantReply = async (text: string): Promise<boolean> => {
    const cleanText = text.trim();
    if (!cleanText) {
      processingVoiceRef.current = false;
      return false;
    }

    processingVoiceRef.current = true;
    setVoiceConversationStatus('Synthesizing reply with local Piper…');
    try {
      const result = await synthesizeLocalSpeech(cleanText, spokenLanguageRef.current);
      if (!result.ok || !result.audioBase64) {
        const error = result.error ?? 'Local Piper did not return audio.';
        setTtsStatus(error);
        setMicError(error);
        setVoiceConversationStatus('Local TTS unavailable · configure Piper and a voice model.');
        processingVoiceRef.current = false;
        speakingRef.current = false;
        setSpeakingPreview(false);
        onSetVoiceState('error');
        return false;
      }

      const mimeType = result.mimeType || 'audio/wav';
      const audio = new Audio(`data:${mimeType};base64,${result.audioBase64}`);
      currentAudioRef.current = audio;
      const sinkable = audio as HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> };
      if (selectedSpeakerId && sinkable.setSinkId) {
        try {
          await sinkable.setSinkId(selectedSpeakerId);
        } catch {
          setTtsStatus('Local Piper audio is ready, but the selected output device could not be assigned.');
        }
      }

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (currentAudioRef.current === audio) currentAudioRef.current = null;
          speakingRef.current = false;
          processingVoiceRef.current = false;
          setSpeakingPreview(false);
          if (micActiveRef.current) {
            onSetVoiceState('listening');
            setVoiceConversationStatus('Reply spoken · local microphone is listening');
          } else {
            onSetVoiceState('idle');
            setVoiceConversationStatus(ok ? 'Local Piper playback completed' : 'Local Piper playback failed');
          }
          resolve(ok);
        };

        audio.onplay = () => {
          speakingRef.current = true;
          setSpeakingPreview(true);
          setVoiceConversationStatus(`Speaking · Piper local · ${spokenLanguageRef.current}`);
          onSetVoiceState('speaking');
          setTtsStatus(`Piper generated local WAV audio (${result.audioBytes ?? 0} bytes).`);
        };
        audio.onended = () => finish(true);
        audio.onerror = () => {
          setMicError('The local Piper WAV was generated, but the browser could not play it. Check the selected speaker output.');
          setVoiceConversationStatus('Local audio playback failed.');
          finish(false);
        };
        void audio.play().catch((error: unknown) => {
          setMicError(error instanceof Error ? error.message : 'Browser blocked local WAV playback.');
          finish(false);
        });
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setTtsStatus(detail);
      setMicError(`Local speech synthesis failed: ${detail}`);
      setVoiceConversationStatus('Local Piper synthesis failed.');
      processingVoiceRef.current = false;
      speakingRef.current = false;
      setSpeakingPreview(false);
      onSetVoiceState('error');
      return false;
    }
  };

  const sendTranscriptToBrain = async (transcript: string) => {
    const cleanTranscript = transcript.trim().split(' ').filter(Boolean).join(' ');
    if (!cleanTranscript || processingVoiceRef.current) return;

    processingVoiceRef.current = true;
    setInterimTranscript('');
    setLastHeardText(cleanTranscript);
    setLastAssistantReply('');
    setVoiceConversationStatus('Local Whisper transcribed · AYAT brain is thinking…');
    setBargeLog((prev) => ['HEARD (local Whisper): ' + cleanTranscript, ...prev].slice(0, 8));
    onSetVoiceState('thinking');

    const controller = new AbortController();
    voiceRequestAbortRef.current = controller;
    let streamedReply = '';
    let responseSettled = false;

    try {
      await streamChatMessage(
        {
          message: cleanTranscript,
          language: spokenLanguageRef.current,
          sessionId: 'primary',
        },
        {
          onDelta: (delta) => {
            streamedReply += delta.text || '';
          },
          onDone: (done) => {
            responseSettled = true;
            const reply = (done.assistantMessage?.content || streamedReply).trim();
            if (!reply) {
              setVoiceConversationStatus('AYAT returned an empty response.');
              setMicError('The AI brain returned no spoken response. Check the local Ollama model and runtime logs.');
              processingVoiceRef.current = false;
              onSetVoiceState(micActiveRef.current ? 'listening' : 'error');
              return;
            }
            setLastAssistantReply(reply);
            setBargeLog((prev) => ['AYAT REPLIED: ' + reply, ...prev].slice(0, 8));
            void speakAssistantReply(reply);
          },
          onError: (error) => {
            responseSettled = true;
            const notice = 'Mujhe local AI brain se response nahi mila. AYAT runtime aur Ollama model check karein.';
            setLastAssistantReply(notice);
            setVoiceConversationStatus('AI response failed · ' + error);
            setMicError('Local speech was recognised, but the AI brain failed: ' + error);
            void speakAssistantReply(notice);
          },
          onCancelled: () => {
            responseSettled = true;
            processingVoiceRef.current = false;
            setVoiceConversationStatus('Voice request cancelled · microphone remains active');
            if (micActiveRef.current) onSetVoiceState('listening');
          },
        },
        controller.signal,
      );

      if (!responseSettled && !controller.signal.aborted) {
        processingVoiceRef.current = false;
        setVoiceConversationStatus('AI stream ended without a final response.');
        setMicError('No final AI response event was received. Check the Python runtime and local provider configuration.');
        onSetVoiceState(micActiveRef.current ? 'listening' : 'error');
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const notice = 'Mujhe local AI brain se response nahi mila. AYAT runtime aur Ollama model check karein.';
      setLastAssistantReply(notice);
      setVoiceConversationStatus('Voice request failed · ' + detail);
      setMicError('Local speech was recognised, but the AI request failed: ' + detail);
      void speakAssistantReply(notice);
    } finally {
      if (voiceRequestAbortRef.current === controller) {
        voiceRequestAbortRef.current = null;
      }
    }
  };

  const transcribeRecordedAudio = async (audio: Blob) => {
    if (!audio.size || transcribingVoiceRef.current || processingVoiceRef.current) return;
    if (audio.size > 12 * 1024 * 1024) {
      setMicError('This utterance exceeded the 12 MiB local transcription limit. Speak in shorter turns.');
      return;
    }

    transcribingVoiceRef.current = true;
    setInterimTranscript('Transcribing locally…');
    setVoiceConversationStatus('Transcribing microphone audio with local faster-whisper…');
    onSetVoiceState('thinking');
    const controller = new AbortController();
    transcriptionAbortRef.current = controller;
    try {
      const result = await transcribeLocalSpeech(audio, spokenLanguageRef.current, controller.signal);
      if (controller.signal.aborted || !micActiveRef.current) return;
      if (!result.ok || !result.transcript?.trim()) {
        const error = result.error ?? 'Local Whisper did not return a transcript.';
        setMicError(error);
        setVoiceConversationStatus(`Local transcription unavailable · ${result.status ?? 'failed'}`);
        setInterimTranscript('');
        onSetVoiceState('listening');
        return;
      }
      setInterimTranscript('');
      setBargeLog((prev) => [
        `STT · ${result.recognitionLanguage ?? spokenLanguageRef.current} · ${result.audioBytes ?? audio.size} bytes`,
        ...prev,
      ].slice(0, 8));
      await sendTranscriptToBrain(result.transcript);
    } catch (error) {
      if (!controller.signal.aborted) {
        const detail = error instanceof Error ? error.message : String(error);
        setMicError(detail);
        setVoiceConversationStatus('Local transcription request failed.');
        setInterimTranscript('');
        onSetVoiceState('listening');
      }
    } finally {
      if (transcriptionAbortRef.current === controller) transcriptionAbortRef.current = null;
      transcribingVoiceRef.current = false;
      if (micActiveRef.current && !processingVoiceRef.current && !speakingRef.current) {
        setVoiceConversationStatus('Listening · local microphone');
        onSetVoiceState('listening');
      }
    }
  };

  const stopMic = () => {
    micActiveRef.current = false;
    processingVoiceRef.current = false;
    transcribingVoiceRef.current = false;
    speakingRef.current = false;
    speechActiveRef.current = false;
    voiceRequestAbortRef.current?.abort();
    voiceRequestAbortRef.current = null;
    transcriptionAbortRef.current?.abort();
    transcriptionAbortRef.current = null;

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Track cleanup below is still authoritative.
      }
    }
    preRollChunksRef.current = [];
    utteranceChunksRef.current = [];
    speechAboveMsRef.current = 0;
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setMicActive(false);
    setSpeakingPreview(false);
    setInterimTranscript('');
    setVoiceConversationStatus('Microphone off');
    setMicLevel(0);
    setRmsDb(null);
    setFreqData(null);
    onAudioLevelChange(0);
    onSetVoiceState('idle');
  };

  const cancelPlayback = () => {
    voiceRequestAbortRef.current?.abort();
    voiceRequestAbortRef.current = null;
    processingVoiceRef.current = false;
    speakingRef.current = false;
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    setSpeakingPreview(false);
    void onTriggerBargeIn();
    if (voiceState === 'speaking') {
      onSetVoiceState('interrupting');
      onSetVoiceState('listening');
      setBargeLog((prev) => ['SPEAKING → INTERRUPTING → LISTENING · local playback and brain request cancelled', ...prev].slice(0, 8));
    } else {
      setBargeLog((prev) => ['Local playback / brain request cancelled', ...prev].slice(0, 8));
      if (micActiveRef.current) onSetVoiceState('listening');
    }
    if (micActiveRef.current) {
      setVoiceConversationStatus('Interrupted · listening for your next utterance');
    }
  };

  useEffect(
    () => () => {
      micActiveRef.current = false;
      voiceRequestAbortRef.current?.abort();
      transcriptionAbortRef.current?.abort();
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore teardown race.
        }
      }
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      audioCtxRef.current?.close().catch(() => {});
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
        currentAudioRef.current = null;
      }
    },
    [],
  );

  const toggleBrowserMic = async () => {
    if (micActiveRef.current) {
      stopMic();
      return;
    }
    setMicError(null);
    setVadHits(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Local voice capture requires MediaDevices and MediaRecorder in a current Chrome/Edge browser over HTTPS or localhost.');
      setVoiceConversationStatus('Browser microphone recording is unavailable.');
      return;
    }

    try {
      const audioConstraint: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}),
      };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      await refreshDevices();
      const ctx = new AudioContext();
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setSampleRate(ctx.sampleRate);

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const selectedMime = mimeCandidates.find((mime) => MediaRecorder.isTypeSupported(mime));
      const recorder = new MediaRecorder(
        stream,
        selectedMime ? { mimeType: selectedMime, audioBitsPerSecond: 64_000 } : { audioBitsPerSecond: 64_000 },
      );
      recorderMimeTypeRef.current = recorder.mimeType || selectedMime || 'audio/webm';
      preRollChunksRef.current = [];
      utteranceChunksRef.current = [];
      speechActiveRef.current = false;
      speechAboveMsRef.current = 0;
      lastSpeechAtRef.current = 0;
      utteranceStartedAtRef.current = 0;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (!event.data || event.data.size === 0) return;
        preRollChunksRef.current.push(event.data);
        if (preRollChunksRef.current.length > 3) preRollChunksRef.current.shift();
        if (speechActiveRef.current) {
          utteranceChunksRef.current.push(event.data);
          const totalBytes = utteranceChunksRef.current.reduce((sum, chunk) => sum + chunk.size, 0);
          if (totalBytes > 12 * 1024 * 1024) {
            speechActiveRef.current = false;
            utteranceChunksRef.current = [];
            setMicError('The recording exceeded the 12 MiB limit and was discarded.');
            setVoiceConversationStatus('Recording too large · please speak in shorter turns');
          }
        }
      };
      recorder.onerror = () => {
        setMicError('The browser audio recorder stopped unexpectedly.');
        setVoiceConversationStatus('Microphone recorder error.');
        onSetVoiceState('error');
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);

      micActiveRef.current = true;
      processingVoiceRef.current = false;
      transcribingVoiceRef.current = false;
      speakingRef.current = false;
      setMicActive(true);
      setVoiceConversationStatus('Listening · local microphone · local Whisper');
      setBargeLog((prev) => ['Local microphone recorder started · 250 ms frames · 600 ms pre-roll', ...prev].slice(0, 8));
      onSetVoiceState('listening');

      const timeData = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!micActiveRef.current || !streamRef.current) return;
        const now = performance.now();
        const frameMs = previousFrameAtRef.current
          ? Math.min(50, Math.max(0, now - previousFrameAtRef.current))
          : 16;
        previousFrameAtRef.current = now;

        analyser.getFloatTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqBuf);
        const rms = computeRms(timeData);
        const normalized = Math.min(1, rms * 3.5);
        const db = rms > 0.00001 ? Math.round(20 * Math.log10(rms)) : -96;
        setMicLevel(normalized);
        setRmsDb(db);
        setFreqData(new Uint8Array(freqBuf));
        onAudioLevelChange(normalized);

        const canListenForSpeech =
          !transcribingVoiceRef.current &&
          (!processingVoiceRef.current || speakingRef.current);

        if (canListenForSpeech && normalized >= vadThresholdRef.current) {
          speechAboveMsRef.current += frameMs;
          lastSpeechAtRef.current = now;
          if (speechAboveMsRef.current >= vad.minSpeechMs) {
            if (!speechActiveRef.current) {
              // If AYAT is speaking, sustained microphone input is a local barge-in.
              if (speakingRef.current) cancelPlayback();
              speechActiveRef.current = true;
              utteranceStartedAtRef.current = now;
              utteranceChunksRef.current = [...preRollChunksRef.current];
              setInterimTranscript('Recording utterance · waiting for silence…');
              setVoiceConversationStatus('Speech detected · recording locally');
              setBargeLog((prev) => ['VAD · utterance capture started', ...prev].slice(0, 8));
            }
          }
        } else {
          speechAboveMsRef.current = 0;
          if (
            speechActiveRef.current &&
            now - lastSpeechAtRef.current >= vad.minSilenceMs
          ) {
            const chunks = utteranceChunksRef.current;
            speechActiveRef.current = false;
            utteranceChunksRef.current = [];
            setInterimTranscript('Uploading to local Whisper…');
            const audio = new Blob(chunks, { type: recorderMimeTypeRef.current });
            if (audio.size >= 1_000) {
              void transcribeRecordedAudio(audio);
            } else {
              setInterimTranscript('');
              setVoiceConversationStatus('No usable audio in that utterance · listening again');
            }
          }
        }

        if (
          speechActiveRef.current &&
          now - utteranceStartedAtRef.current >= vad.maxSpeechS * 1_000
        ) {
          const chunks = utteranceChunksRef.current;
          speechActiveRef.current = false;
          utteranceChunksRef.current = [];
          setInterimTranscript('Transcribing maximum-length utterance…');
          const audio = new Blob(chunks, { type: recorderMimeTypeRef.current });
          if (audio.size >= 1_000) void transcribeRecordedAudio(audio);
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      previousFrameAtRef.current = performance.now();
      tick();
    } catch (error) {
      micActiveRef.current = false;
      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore start failure cleanup.
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      setMicActive(false);
      setMicError(
        error instanceof Error
          ? `Local microphone recorder could not start: ${error.message}`
          : 'Unable to start local microphone recording.',
      );
      setVoiceConversationStatus('Microphone recorder failed to start.');
      onSetVoiceState('error');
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
      />

      <div className="rounded-xl bg-[#0E1315] border border-white/[0.08] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#F7F2E7]">Real Voice Conversation</span>
          <span className="text-[11px] font-mono text-[#C5A46D]">{voiceConversationStatus}</span>
        </div>
        <div className="text-[11px] text-slate-500">
          Browser speech recognition → AYAT Python AI Brain → browser speech output. Chrome/Edge and microphone permission required; browser speech services may require internet.
        </div>
        {lastHeardText && (
          <div className="rounded-lg bg-black/20 border border-white/[0.05] p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">You said</div>
            <div className="text-xs text-slate-100">{lastHeardText}</div>
          </div>
        )}
        {interimTranscript && (
          <div className="text-xs text-slate-400">Hearing: {interimTranscript}</div>
        )}
        {lastAssistantReply && (
          <div className="rounded-lg bg-[#103B36]/25 border border-[#C5A46D]/15 p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">AYAT replied</div>
            <div className="text-xs text-slate-100 whitespace-pre-wrap">{lastAssistantReply}</div>
          </div>
        )}
      </div>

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
                <span>{micActive ? 'Stop Voice Conversation' : 'Start Voice Conversation'}</span>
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
