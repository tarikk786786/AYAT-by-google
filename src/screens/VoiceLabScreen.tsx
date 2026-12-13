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
  synthesizeLocalVoice,
  synthesizeSarvamTts,
  transcribeLocalVoice,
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

interface BrowserSpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface BrowserSpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0?: BrowserSpeechRecognitionAlternativeLike;
}

interface BrowserSpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognitionErrorLike {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEventLike) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognitionLike;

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
    'Voice engine ready · local Faster-Whisper/Piper when configured, otherwise labelled browser fallback',
  ]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const vadThresholdRef = useRef<number>(vad.threshold);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const localCaptureRef = useRef(false);
  const speechMsRef = useRef(0);
  const silenceMsRef = useRef(0);
  const lastTickRef = useRef(0);
  const bargeFramesRef = useRef(0);
  const discardLocalCaptureRef = useRef(false);
  const bargeInEnabledRef = useRef(true);
  const minSpeechMsRef = useRef(180);
  const minSilenceMsRef = useRef(700);
  const maxSpeechSRef = useRef(12);
  const micActiveRef = useRef(false);
  const processingVoiceRef = useRef(false);
  const speakingRef = useRef(false);
  const spokenLanguageRef = useRef<SpokenLanguage>(vad.spokenLanguage);
  const voiceRequestAbortRef = useRef<AbortController | null>(null);
  const recognitionRestartTimerRef = useRef<number | null>(null);
  const utteranceTimerRef = useRef<number | null>(null);
  const finalTranscriptRef = useRef('');

  useEffect(() => {
    vadThresholdRef.current = vad.threshold;
    bargeInEnabledRef.current = vad.bargeInEnabled;
    minSpeechMsRef.current = vad.minSpeechMs;
    minSilenceMsRef.current = vad.minSilenceMs;
    maxSpeechSRef.current = vad.maxSpeechS;
  }, [vad.threshold, vad.bargeInEnabled, vad.minSpeechMs, vad.minSilenceMs, vad.maxSpeechS]);

  useEffect(() => {
    spokenLanguageRef.current = vad.spokenLanguage;
    if (recognitionRef.current) {
      recognitionRef.current.lang = vad.spokenLanguage === 'urdu' ? 'ur-PK' : 'hi-IN';
    }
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

  const resumeListeningAfterReply = () => {
    if (!micActiveRef.current) return;
    processingVoiceRef.current = false;
    speakingRef.current = false;
    speechMsRef.current = 0;
    silenceMsRef.current = 0;
    lastTickRef.current = performance.now();
    onSetVoiceState('listening');
    if (localCaptureRef.current) {
      setVoiceConversationStatus(
        'Listening locally for ' + (spokenLanguageRef.current === 'urdu' ? 'Urdu' : 'Hinglish') + '…',
      );
      return;
    }
    scheduleRecognitionRestart();
  };

  const scheduleRecognitionRestart = () => {
    if (localCaptureRef.current) {
      if (!micActiveRef.current || processingVoiceRef.current || speakingRef.current) return;
      resumeListeningAfterReply();
      return;
    }
    if (
      !micActiveRef.current ||
      processingVoiceRef.current ||
      speakingRef.current ||
      !recognitionRef.current
    ) {
      return;
    }
    if (recognitionRestartTimerRef.current !== null) {
      window.clearTimeout(recognitionRestartTimerRef.current);
    }
    recognitionRestartTimerRef.current = window.setTimeout(() => {
      if (
        !micActiveRef.current ||
        processingVoiceRef.current ||
        speakingRef.current ||
        !recognitionRef.current
      ) {
        return;
      }
      try {
        recognitionRef.current.lang = spokenLanguageRef.current === 'urdu' ? 'ur-PK' : 'hi-IN';
        recognitionRef.current.start();
      } catch {
        setVoiceConversationStatus('Reconnecting browser speech recognition…');
      }
    }, 400);
  };

  const localSttReady = Boolean(voiceStatus?.speech?.sttReady);
  const localTtsReadyFor = (language: SpokenLanguage) => {
    const tts = voiceStatus?.speech?.tts;
    if (language === 'urdu') return Boolean(tts?.urduReady);
    if (language === 'english') return Boolean(tts?.englishReady);
    if (language === 'hindi') return Boolean(tts?.hindiReady);
    return Boolean(tts?.hinglishReady);
  };

  const blobToBase64 = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(reader.error ?? new Error('Audio encoding failed.'));
      reader.readAsDataURL(blob);
    });

  const playLocalSpeech = async (text: string) => {
    const language = spokenLanguageRef.current;
    const data = await synthesizeLocalVoice({ text, language });
    if (!data.ok || !data.audioBase64) {
      throw new Error(data.error ?? 'Local Piper synthesis is not ready.');
    }
    const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
    if (selectedSpeakerId && 'setSinkId' in audio) {
      try {
        await (audio as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(selectedSpeakerId);
      } catch {
        // Keep the default output device if the selected sink cannot be applied.
      }
    }
    currentAudioRef.current = audio;
    speakingRef.current = true;
    setSpeakingPreview(true);
    onSetVoiceState('speaking');
    setVoiceConversationStatus('Speaking · local Piper audio');
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Local audio playback failed.'));
      void audio.play().catch(reject);
    });
    speakingRef.current = false;
    setSpeakingPreview(false);
    currentAudioRef.current = null;
  };

  const pickRecorderMimeType = () => {
    if (typeof MediaRecorder === 'undefined') return '';
    return (
      ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      ) ?? ''
    );
  };

  const stopLocalRecorder = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopped.
      }
    }
  };

  const finalizeLocalUtterance = async (mimeType: string) => {
    if (discardLocalCaptureRef.current || !micActiveRef.current || processingVoiceRef.current) {
      recordedChunksRef.current = [];
      return;
    }
    const chunks = recordedChunksRef.current;
    recordedChunksRef.current = [];
    if (!chunks.length) return;
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size < 1200) {
      setInterimTranscript('');
      setVoiceConversationStatus('Listening locally… the last clip was too short to transcribe.');
      return;
    }

    processingVoiceRef.current = true;
    setInterimTranscript('');
    setVoiceConversationStatus('Transcribing with local Faster-Whisper…');
    onSetVoiceState('thinking');
    try {
      const audioBase64 = await blobToBase64(blob);
      const result = await transcribeLocalVoice({
        audioBase64,
        mimeType: mimeType.split(';')[0] || 'audio/webm',
        language: spokenLanguageRef.current,
      });
      const transcript = (result.transcript || result.text || '').trim();
      if (!result.ok || !transcript) {
        processingVoiceRef.current = false;
        setVoiceConversationStatus('Local transcription did not return speech.');
        setMicError(result.error ?? 'Local Faster-Whisper returned no transcript.');
        onSetVoiceState(micActiveRef.current ? 'listening' : 'idle');
        return;
      }
      processingVoiceRef.current = false;
      await sendTranscriptToBrain(transcript);
    } catch (err) {
      processingVoiceRef.current = false;
      setVoiceConversationStatus('Local transcription failed.');
      setMicError(err instanceof Error ? err.message : 'Local transcription request failed.');
      onSetVoiceState('error');
      if (micActiveRef.current) resumeListeningAfterReply();
    }
  };

  const beginLocalSegment = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setMicError('This browser cannot record microphone audio for local Faster-Whisper transcription.');
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') return;
    const mimeType = pickRecorderMimeType();
    recordedChunksRef.current = [];
    try {
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordedChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const usedMime = recorder.mimeType || mimeType || 'audio/webm';
        mediaRecorderRef.current = null;
        void finalizeLocalUtterance(usedMime);
      };
      mediaRecorderRef.current = recorder;
      recorder.start(120);
      setInterimTranscript('Capturing speech for local transcription…');
    } catch (err) {
      setMicError(
        'Local audio recorder could not start: ' + (err instanceof Error ? err.message : String(err)),
      );
    }
  };

  const speakAssistantReply = (text: string) => {
    const cleanText = text.trim();
    if (!cleanText) {
      processingVoiceRef.current = false;
      scheduleRecognitionRestart();
      return;
    }
    if (localTtsReadyFor(spokenLanguageRef.current)) {
      void playLocalSpeech(cleanText)
        .then(() => {
          processingVoiceRef.current = false;
          onSetVoiceState(micActiveRef.current ? 'completed' : 'idle');
          setVoiceConversationStatus('Reply spoken with local Piper · listening again');
          if (micActiveRef.current) resumeListeningAfterReply();
        })
        .catch((err) => {
          processingVoiceRef.current = false;
          speakingRef.current = false;
          setSpeakingPreview(false);
          setVoiceConversationStatus('Local speech output failed: ' + (err instanceof Error ? err.message : String(err)));
          setMicError('AYAT received a reply, but local Piper playback failed. Browser speech is not used as a silent substitute.');
          onSetVoiceState('error');
          if (micActiveRef.current) resumeListeningAfterReply();
        });
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceConversationStatus('Speech output is not supported in this browser.');
      setMicError('Local Piper is not ready, and this browser does not provide speech synthesis.');
      processingVoiceRef.current = false;
      onSetVoiceState('error');
      scheduleRecognitionRestart();
      return;
    }

    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    const language = spokenLanguageRef.current;
    const targetPrefix = language === 'urdu' ? 'ur' : 'hi';
    const voices = synth.getVoices();
    const preferredVoice =
      voices.find((voice) => voice.lang.toLowerCase().startsWith(targetPrefix)) ??
      (language === 'hinglish'
        ? voices.find((voice) => voice.lang.toLowerCase().startsWith('en-in'))
        : undefined);
    utterance.lang = language === 'urdu' ? 'ur-PK' : 'hi-IN';
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 0.96;
    utterance.pitch = 1.04;

    utterance.onstart = () => {
      speakingRef.current = true;
      setSpeakingPreview(true);
      setVoiceConversationStatus(
        preferredVoice
          ? 'Speaking · browser fallback · ' + preferredVoice.name
          : 'Speaking · browser fallback voice, not local Piper',
      );
      onSetVoiceState('speaking');
    };
    utterance.onend = () => {
      speakingRef.current = false;
      processingVoiceRef.current = false;
      setSpeakingPreview(false);
      onSetVoiceState(micActiveRef.current ? 'completed' : 'idle');
      setVoiceConversationStatus('Reply spoken · listening again');
      if (micActiveRef.current) scheduleRecognitionRestart();
    };
    utterance.onerror = (event) => {
      speakingRef.current = false;
      processingVoiceRef.current = false;
      setSpeakingPreview(false);
      setVoiceConversationStatus('Speech output failed: ' + (event.error || 'unknown error'));
      setMicError('AYAT received a reply but the browser could not play it. Check speaker output and browser audio permissions.');
      onSetVoiceState('error');
      if (micActiveRef.current) scheduleRecognitionRestart();
    };

    try {
      synth.speak(utterance);
      setVoiceConversationStatus('Preparing speech output…');
    } catch (err) {
      speakingRef.current = false;
      processingVoiceRef.current = false;
      setVoiceConversationStatus('Speech output failed: ' + (err instanceof Error ? err.message : String(err)));
      onSetVoiceState('error');
      if (micActiveRef.current) scheduleRecognitionRestart();
    }
  };

  const sendTranscriptToBrain = async (transcript: string) => {
    const cleanTranscript = transcript.trim().split(' ').filter(Boolean).join(' ');
    if (!cleanTranscript || processingVoiceRef.current) return;

    processingVoiceRef.current = true;
    finalTranscriptRef.current = '';
    if (utteranceTimerRef.current !== null) {
      window.clearTimeout(utteranceTimerRef.current);
      utteranceTimerRef.current = null;
    }
    recognitionRef.current?.stop();
    if (localCaptureRef.current) stopLocalRecorder();
    setInterimTranscript('');
    setLastHeardText(cleanTranscript);
    setLastAssistantReply('');
    setVoiceConversationStatus('You spoke · AYAT brain is thinking…');
    setBargeLog((prev) => ['HEARD: ' + cleanTranscript, ...prev].slice(0, 8));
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
            if (done.languagePolicy?.ok === false) {
              setVoiceConversationStatus('AYAT replied, but the text still sits outside the Hinglish/Urdu language rule.');
            }
            if (!reply) {
              setVoiceConversationStatus('AYAT returned an empty response.');
              setMicError('The AI provider returned no spoken response. Check Provider Hub and the runtime logs.');
              processingVoiceRef.current = false;
              onSetVoiceState('error');
              if (micActiveRef.current) scheduleRecognitionRestart();
              return;
            }
            setLastAssistantReply(reply);
            setBargeLog((prev) => ['AYAT REPLIED: ' + reply, ...prev].slice(0, 8));
            speakAssistantReply(reply);
          },
          onError: (error) => {
            responseSettled = true;
            const notice =
              'Mujhe AI brain se connection nahi mil raha. Provider Hub mein model provider configure karke dobara try karein.';
            setLastAssistantReply(notice);
            setVoiceConversationStatus('AI response failed · ' + error);
            setMicError('Speech was recognised, but the AI brain failed: ' + error);
            speakAssistantReply(notice);
          },
          onCancelled: () => {
            responseSettled = true;
            processingVoiceRef.current = false;
            setVoiceConversationStatus('Voice request cancelled.');
            if (micActiveRef.current) scheduleRecognitionRestart();
          },
        },
        controller.signal,
      );

      if (!responseSettled && !controller.signal.aborted) {
        processingVoiceRef.current = false;
        setVoiceConversationStatus('AI stream ended without a final response.');
        setMicError('No final AI response event was received. Check the Python runtime and provider configuration.');
        onSetVoiceState('error');
        if (micActiveRef.current) scheduleRecognitionRestart();
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const notice =
        'Mujhe AI brain se connection nahi mil raha. Provider Hub mein model provider configure karke dobara try karein.';
      setLastAssistantReply(notice);
      setVoiceConversationStatus('Voice request failed · ' + detail);
      setMicError('Speech was recognised, but the AI request failed: ' + detail);
      speakAssistantReply(notice);
    } finally {
      if (voiceRequestAbortRef.current === controller) {
        voiceRequestAbortRef.current = null;
      }
    }
  };

  const stopMic = () => {
    micActiveRef.current = false;
    processingVoiceRef.current = false;
    speakingRef.current = false;
    discardLocalCaptureRef.current = true;
    localCaptureRef.current = false;
    stopLocalRecorder();
    mediaRecorderRef.current = null;
    recordedChunksRef.current = [];
    voiceRequestAbortRef.current?.abort();
    voiceRequestAbortRef.current = null;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    if (recognitionRestartTimerRef.current !== null) {
      window.clearTimeout(recognitionRestartTimerRef.current);
      recognitionRestartTimerRef.current = null;
    }
    if (utteranceTimerRef.current !== null) {
      window.clearTimeout(utteranceTimerRef.current);
      utteranceTimerRef.current = null;
    }
    finalTranscriptRef.current = '';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setMicActive(false);
    setSpeakingPreview(false);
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
    if (micActiveRef.current) resumeListeningAfterReply();
  };

  useEffect(
    () => () => {
      micActiveRef.current = false;
      discardLocalCaptureRef.current = true;
      localCaptureRef.current = false;
      stopLocalRecorder();
      voiceRequestAbortRef.current?.abort();
      recognitionRef.current?.abort();
      if (recognitionRestartTimerRef.current !== null) window.clearTimeout(recognitionRestartTimerRef.current);
      if (utteranceTimerRef.current !== null) window.clearTimeout(utteranceTimerRef.current);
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
    if (micActiveRef.current) {
      stopMic();
      return;
    }
    setMicError(null);
    setVadHits(0);
    discardLocalCaptureRef.current = false;
    const useLocalStt = localSttReady;
    const recognitionWindow = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionConstructor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
    };
    const Recognition =
      recognitionWindow.SpeechRecognition ?? recognitionWindow.webkitSpeechRecognition;
    if (!useLocalStt && !Recognition) {
      setMicError(
        'Local Faster-Whisper is not ready, and browser speech recognition is not supported here. Configure the local Whisper model or open AYAT in current Chrome or Edge.',
      );
      setVoiceConversationStatus('Local STT unavailable · browser speech recognition unavailable.');
      return;
    }
    if (useLocalStt && typeof MediaRecorder === 'undefined') {
      setMicError('Local Faster-Whisper is ready, but this browser cannot record microphone audio.');
      setVoiceConversationStatus('Local audio capture unavailable.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone capture requires HTTPS or localhost and a browser with MediaDevices support.');
      setVoiceConversationStatus('Browser microphone unavailable.');
      return;
    }

    try {
      const audioConstraint: MediaTrackConstraints | boolean = selectedMicId
        ? { deviceId: { exact: selectedMicId } }
        : true;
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

      if (useLocalStt) {
        localCaptureRef.current = true;
        micActiveRef.current = true;
        processingVoiceRef.current = false;
        speakingRef.current = false;
        speechMsRef.current = 0;
        silenceMsRef.current = 0;
        lastTickRef.current = performance.now();
        setMicActive(true);
        setVoiceConversationStatus(
          'Listening locally for ' + (spokenLanguageRef.current === 'urdu' ? 'Urdu' : 'Hinglish') + ' with Faster-Whisper…',
        );
        onSetVoiceState('listening');
        setBargeLog((prev) => [
          'Local microphone capture started. Speech is sent to Faster-Whisper, not browser recognition.',
          ...prev,
        ].slice(0, 8));

        const timeData = new Float32Array(analyser.fftSize);
        const freqBuf = new Uint8Array(analyser.frequencyBinCount);
        let aboveCount = 0;
        let frame = 0;
        const tick = () => {
          if (!micActiveRef.current || !streamRef.current) return;
          analyser.getFloatTimeDomainData(timeData);
          analyser.getByteFrequencyData(freqBuf);
          const rms = computeRms(timeData);
          const normalized = Math.min(1, rms * 3.5);
          const db = rms > 0.00001 ? Math.round(20 * Math.log10(rms)) : -96;
          const now = performance.now();
          const delta = lastTickRef.current ? now - lastTickRef.current : 16;
          lastTickRef.current = now;
          frame += 1;
          if (frame % 2 === 0) {
            setMicLevel(normalized);
            setRmsDb(db);
            setFreqData(new Uint8Array(freqBuf));
            onAudioLevelChange(normalized);
          }
          const speakingNow = normalized >= vadThresholdRef.current;
          if (speakingNow) {
            aboveCount += 1;
            if (aboveCount % 8 === 1) setVadHits((h) => h + 1);
          }
          if (speakingRef.current && bargeInEnabledRef.current && speakingNow) {
            bargeFramesRef.current += 1;
            if (bargeFramesRef.current >= 8) {
              bargeFramesRef.current = 0;
              cancelPlayback();
              setBargeLog((prev) => ['BARGE-IN: user speech stopped local playback', ...prev].slice(0, 8));
            }
          } else if (!speakingRef.current) {
            bargeFramesRef.current = 0;
          }
          if (!processingVoiceRef.current && !speakingRef.current) {
            if (speakingNow) {
              speechMsRef.current += delta;
              silenceMsRef.current = 0;
              beginLocalSegment();
              if (speechMsRef.current >= maxSpeechSRef.current * 1000) {
                stopLocalRecorder();
                speechMsRef.current = 0;
              }
            } else if (mediaRecorderRef.current?.state === 'recording') {
              silenceMsRef.current += delta;
              if (
                speechMsRef.current >= minSpeechMsRef.current &&
                silenceMsRef.current >= minSilenceMsRef.current
              ) {
                stopLocalRecorder();
                speechMsRef.current = 0;
                silenceMsRef.current = 0;
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
        return;
      }

      if (!Recognition) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;
        setMicError('Browser speech recognition is unavailable for the labelled fallback path.');
        setVoiceConversationStatus('Browser speech recognition unavailable.');
        return;
      }

      const recognition = new Recognition();
      recognition.lang = spokenLanguageRef.current === 'urdu' ? 'ur-PK' : 'hi-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        setVoiceConversationStatus(
          'Listening for ' + (spokenLanguageRef.current === 'urdu' ? 'Urdu' : 'Hinglish') + ' speech…',
        );
        onSetVoiceState('listening');
      };
      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (result.isFinal) finalText += (finalText ? ' ' : '') + text;
          else interimText += (interimText ? ' ' : '') + text;
        }
        if (interimText || finalText) {
          setInterimTranscript([finalTranscriptRef.current, interimText, finalText].filter(Boolean).join(' '));
        }
        if (finalText) {
          finalTranscriptRef.current = [finalTranscriptRef.current, finalText].filter(Boolean).join(' ').trim();
          if (utteranceTimerRef.current !== null) {
            window.clearTimeout(utteranceTimerRef.current);
          }
          utteranceTimerRef.current = window.setTimeout(() => {
            const message = finalTranscriptRef.current.trim();
            finalTranscriptRef.current = '';
            if (message) void sendTranscriptToBrain(message);
          }, Math.max(900, Math.min(1800, vad.minSilenceMs + 300)));
        }
      };
      recognition.onerror = (event) => {
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        const detail = event.message ? event.error + ': ' + event.message : event.error;
        setVoiceConversationStatus('Speech recognition error · ' + detail);
        setMicError('Browser speech recognition failed: ' + detail);
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed' ||
          event.error === 'audio-capture' ||
          event.error === 'language-not-supported' ||
          event.error === 'network'
        ) {
          micActiveRef.current = false;
          setMicActive(false);
          streamRef.current?.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          audioCtxRef.current?.close().catch(() => {});
          audioCtxRef.current = null;
          onSetVoiceState('error');
        }
      };
      recognition.onend = () => {
        if (finalTranscriptRef.current.trim() && !processingVoiceRef.current) {
          const message = finalTranscriptRef.current.trim();
          finalTranscriptRef.current = '';
          if (utteranceTimerRef.current !== null) {
            window.clearTimeout(utteranceTimerRef.current);
            utteranceTimerRef.current = null;
          }
          void sendTranscriptToBrain(message);
          return;
        }
        if (micActiveRef.current && !processingVoiceRef.current && !speakingRef.current) {
          scheduleRecognitionRestart();
        }
      };

      recognitionRef.current = recognition;
      micActiveRef.current = true;
      processingVoiceRef.current = false;
      speakingRef.current = false;
      setMicActive(true);
      setVoiceConversationStatus('Starting browser speech recognition fallback…');
      onSetVoiceState('listening');
      recognition.start();

      const timeData = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      let aboveCount = 0;
      let frame = 0;
      const tick = () => {
        if (!micActiveRef.current || !streamRef.current) return;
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
          if (aboveCount % 8 === 1) setVadHits((h) => h + 1);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      setBargeLog((prev) => [
        'Browser speech recognition fallback started. Local Faster-Whisper is not ready on this host.',
        ...prev,
      ].slice(0, 8));
    } catch (err) {
      micActiveRef.current = false;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      setMicActive(false);
      setMicError(
        err instanceof Error
          ? 'Browser mic/speech engine unavailable: ' + err.message
          : 'Unable to start browser microphone and speech recognition.',
      );
      setVoiceConversationStatus('Microphone or speech engine failed to start.');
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
          {localSttReady
            ? 'Local path: microphone capture → Faster-Whisper → AYAT Python AI Brain → ' +
              (localTtsReadyFor(vad.spokenLanguage) ? 'Piper playback.' : 'browser speech fallback, because Piper is not ready for this language.')
            : 'Local Faster-Whisper is not ready. Browser speech recognition and browser speech output are labelled fallbacks and may require internet.'}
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
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono ${
                    item.configured
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : String(item.mode ?? '').includes('Local')
                        ? 'bg-slate-500/15 text-slate-300'
                        : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {item.configured
                    ? 'Configured'
                    : String(item.mode ?? '').includes('Local')
                      ? 'Local host'
                      : 'Not configured'}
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
                  <option value="hindi">Hindi</option>
                  <option value="english">English (Indian girl voice)</option>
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
                  <option value="piper_urdu">
                    Piper local · {voiceStatus?.speech?.tts?.urduReady || voiceStatus?.speech?.tts?.hinglishReady ? 'voice ready' : 'voice not configured'}
                  </option>
                  <option value="edge_tts">Edge TTS · cloud network voice, not local Piper</option>
                  <option value="vexyl">VEXYL · unavailable until a local runtime is installed</option>
                  <option value="sarvam_bulbul">Sarvam Bulbul · cloud API, only if configured</option>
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
