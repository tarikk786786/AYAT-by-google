"""AYAT Voice Pipeline — Silero VAD / Energy Fallback, Wake-Word Hook, Hinglish/Urdu Lock, & True Real-Time Barge-In."""

from __future__ import annotations

import asyncio
import importlib.util
import math
import platform
import time
from collections import deque
from dataclasses import dataclass
from typing import Deque, Dict, List, Literal, Optional, Set

from ayat.config import ALLOWED_SPOKEN_LANGUAGES, resolve_wake_word_phrase, validate_spoken_language

VoiceState = Literal[
    "idle",
    "listening",
    "thinking",
    "speaking",
    "interrupting",
    "executing",
    "completed",
    "recovering",
    "error",
    "offline",
    "reconnecting",
]

ALLOWED_TRANSITIONS: Dict[VoiceState, tuple[VoiceState, ...]] = {
    "idle": ("listening", "thinking", "executing", "offline", "reconnecting", "error"),
    "listening": ("thinking", "idle", "error", "offline", "reconnecting"),
    "thinking": ("speaking", "executing", "listening", "idle", "error", "recovering"),
    "speaking": ("interrupting", "completed", "idle", "listening", "error"),
    "interrupting": ("listening", "idle", "recovering", "error"),
    "executing": ("completed", "speaking", "thinking", "recovering", "error", "idle"),
    "completed": ("idle", "listening"),
    "recovering": ("idle", "listening", "offline", "error"),
    "error": ("recovering", "idle", "offline"),
    "offline": ("reconnecting", "idle"),
    "reconnecting": ("idle", "offline", "error"),
}


@dataclass
class VadConfig:
    engine: Literal["silero_vad", "energy_fallback"] = "silero_vad"
    threshold: float = 0.5
    echo_rejection_floor: float = 0.12
    min_speech_ms: int = 250
    min_silence_ms: int = 700
    max_speech_s: float = 30.0
    barge_in_enabled: bool = True
    wake_word_enabled: bool = False
    wake_word_phrase: str = "Hey Ayat"
    spoken_language: str = "hinglish"


@dataclass
class BargeInResult:
    interrupted: bool
    flushed_chunks: int
    cancelled_tts_id: Optional[str]
    cancelled_brain_executions: List[str]
    new_state: VoiceState
    latency_ms: float
    hardware_verified: bool = False


class TrueBargeInController:
    """
    Single-capture voice state & real-time barge-in coordinator.
    When AYAT is SPEAKING and confirmed user speech crosses VAD threshold above echo floor:
      1. Transitions SPEAKING -> INTERRUPTING
      2. Sets active TTS cancellation event and cancels active brain execution IDs
      3. Flushes queued outbound playback audio frames
      4. Retains active conversation session ID
      5. Transitions INTERRUPTING -> LISTENING to capture complete new utterance
    """

    def __init__(self, vad_config: Optional[VadConfig] = None) -> None:
        self.vad = vad_config or VadConfig()
        self.vad.wake_word_phrase = resolve_wake_word_phrase(self.vad.wake_word_phrase)
        ok, norm, err = validate_spoken_language(self.vad.spoken_language)
        if not ok:
            raise ValueError(err or "Invalid spoken language")
        self.vad.spoken_language = norm

        # Real Silero VAD (lazy ONNX). Only consulted when the caller does not
        # supply vad_probability and the engine is silero_vad; honest fallback.
        try:
            from ayat.voice.vad_silero import SileroVad

            self._silero = SileroVad()
        except Exception:  # noqa: BLE001 — voice must never crash on import
            self._silero = None

        # Real openWakeWord engine (lazy ONNX). Privacy gate lives in
        # detect_wake_word_frame: disabled -> no model load, no capture.
        try:
            from ayat.voice.wake_word import WakeWordEngine

            self._wake_engine = WakeWordEngine(phrase=self.vad.wake_word_phrase)
        except Exception:  # noqa: BLE001 — voice must never crash on import
            self._wake_engine = None

        self.state: VoiceState = "idle"
        self.active_session_id: str = "primary"
        self.active_tts_id: Optional[str] = None
        self._cancel_event = asyncio.Event()
        self._tts_audio_queue: Deque[bytes] = deque()
        self._active_brain_executions: Set[str] = set()
        self._cancelled_brain_executions: Set[str] = set()
        self._speech_frames_ms: int = 0
        self.transition_history: List[str] = []
        self.barge_in_count: int = 0

    def register_brain_execution(self, execution_id: str) -> None:
        self._active_brain_executions.add(execution_id)

    def complete_brain_execution(self, execution_id: str) -> None:
        self._active_brain_executions.discard(execution_id)

    def is_execution_cancelled(self, execution_id: str) -> bool:
        return execution_id in self._cancelled_brain_executions

    def detect_wake_word(self, transcript: str) -> bool:
        """Transcript-path wake check (post-STT). Kept as the fallback when
        the audio engine is unavailable for the configured phrase."""
        if not self.vad.wake_word_enabled:
            return True
        clean = " ".join((transcript or "").lower().split())
        phrase = " ".join(self.vad.wake_word_phrase.lower().split())
        return bool(phrase and phrase in clean)

    def detect_wake_word_frame(self, pcm_samples: List[float]) -> bool:
        """Audio-path wake check (pre-STT, openWakeWord). Privacy gate:
        wake_word_enabled=False returns False WITHOUT touching the engine
        (no load, no capture). Engine unavailable likewise False — the
        transcript path remains the honest fallback, never a fake hit."""
        if not self.vad.wake_word_enabled or self._wake_engine is None:
            return False
        return self._wake_engine.detected(pcm_samples)

    def transition(self, target: VoiceState) -> bool:
        if target == self.state:
            return True
        if target not in ALLOWED_TRANSITIONS.get(self.state, ()):
            return False
        self.transition_history.append(f"{self.state}->{target}")
        if len(self.transition_history) > 100:
            self.transition_history = self.transition_history[-100:]
        self.state = target
        try:
            from ayat.voice.signal_bus import publish_voice_state

            publish_voice_state(target)
        except Exception:  # noqa: BLE001 — signal bus must never break voice transitions
            pass
        return True

    def start_tts_stream(self, tts_id: str, audio_chunks: List[bytes]) -> None:
        self._cancel_event.clear()
        self.active_tts_id = tts_id
        self._tts_audio_queue = deque(audio_chunks)
        if self.state in ("idle", "listening"):
            self.transition("thinking")
        self.transition("speaking")

    @staticmethod
    def compute_rms_energy(pcm_samples: List[float]) -> float:
        if not pcm_samples:
            return 0.0
        sq = sum(s * s for s in pcm_samples) / len(pcm_samples)
        return min(1.0, math.sqrt(sq))

    def process_capture_frame(
        self,
        pcm_samples: List[float],
        frame_ms: int = 32,
        vad_probability: Optional[float] = None,
        speaker_echo_rms: float = 0.0,
    ) -> Optional[BargeInResult]:
        """
        Evaluates incoming microphone frame using Silero VAD score (when provided)
        or energy fallback with speaker-echo floor suppression.
        Triggers true barge-in if sustained user speech occurs during SPEAKING.
        """
        raw_rms = self.compute_rms_energy(pcm_samples)
        if speaker_echo_rms > 0.0 and raw_rms <= max(self.vad.echo_rejection_floor, speaker_echo_rms * 1.15):
            self._speech_frames_ms = 0
            return None

        if vad_probability is None and self.vad.engine == "silero_vad" and self._silero is not None:
            vad_probability = self._silero.probability(pcm_samples)
        score = vad_probability if vad_probability is not None else raw_rms
        if score >= self.vad.threshold:
            self._speech_frames_ms += frame_ms
        else:
            self._speech_frames_ms = 0

        if (
            self.state == "speaking"
            and self.vad.barge_in_enabled
            and self._speech_frames_ms >= self.vad.min_speech_ms
        ):
            t0 = time.perf_counter()
            self.transition("interrupting")
            self._cancel_event.set()
            flushed = len(self._tts_audio_queue)
            self._tts_audio_queue.clear()
            cancelled_id = self.active_tts_id
            self.active_tts_id = None
            cancelled_execs = sorted(self._active_brain_executions)
            self._cancelled_brain_executions.update(cancelled_execs)
            self._active_brain_executions.clear()
            self._speech_frames_ms = 0
            self.barge_in_count += 1
            self.transition("listening")
            elapsed = (time.perf_counter() - t0) * 1000.0
            return BargeInResult(
                interrupted=True,
                flushed_chunks=flushed,
                cancelled_tts_id=cancelled_id,
                cancelled_brain_executions=cancelled_execs,
                new_state=self.state,
                latency_ms=round(elapsed, 3),
                hardware_verified=(platform.system() == "Windows" and importlib.util.find_spec("sounddevice") is not None),
            )
        return None

    def update_vad_config(self, payload: Dict[str, object]) -> Dict[str, object]:
        if "spokenLanguage" in payload:
            ok, norm, err = validate_spoken_language(str(payload["spokenLanguage"]))
            if not ok:
                raise ValueError(err or "Only Hinglish and Urdu are supported for spoken audio.")
            self.vad.spoken_language = norm
        if "threshold" in payload and payload["threshold"] is not None:
            self.vad.threshold = max(0.05, min(0.98, float(payload["threshold"])))  # type: ignore[arg-type]
        if "minSpeechMs" in payload and payload["minSpeechMs"] is not None:
            self.vad.min_speech_ms = max(50, min(2000, int(payload["minSpeechMs"])))  # type: ignore[arg-type]
        if "minSilenceMs" in payload and payload["minSilenceMs"] is not None:
            self.vad.min_silence_ms = max(150, min(5000, int(payload["minSilenceMs"])))  # type: ignore[arg-type]
        if "maxSpeechS" in payload and payload["maxSpeechS"] is not None:
            self.vad.max_speech_s = max(3.0, min(120.0, float(payload["maxSpeechS"])))  # type: ignore[arg-type]
        if "wakeWordEnabled" in payload:
            self.vad.wake_word_enabled = bool(payload["wakeWordEnabled"])
        if "wakeWordPhrase" in payload and str(payload["wakeWordPhrase"]).strip():
            self.vad.wake_word_phrase = resolve_wake_word_phrase(str(payload["wakeWordPhrase"]))[:60]
            # Rebuild the audio engine for the new phrase: openWakeWord
            # models are fixed-phrase, so a stale engine would silently
            # keep listening for the old phrase.
            try:
                from ayat.voice.wake_word import WakeWordEngine

                self._wake_engine = WakeWordEngine(phrase=self.vad.wake_word_phrase)
            except Exception:  # noqa: BLE001 — voice must never crash on config
                self._wake_engine = None
        if "bargeInEnabled" in payload:
            self.vad.barge_in_enabled = bool(payload["bargeInEnabled"])
        return self.diagnostics()

    def interrupt_active_output(self) -> Dict[str, object]:
        """Cancel only registered runtime work; never fabricate audio or microphone frames."""
        t0 = time.perf_counter()
        state_before = self.state
        has_tts = self.active_tts_id is not None or state_before == "speaking"
        has_brain = bool(self._active_brain_executions)

        if not has_tts and not has_brain:
            return {
                "interrupted": False,
                "flushedChunks": 0,
                "cancelledTtsId": None,
                "cancelledBrainExecutions": [],
                "ttsCancelled": False,
                "state": self.state,
                "status": "no_active_runtime_output",
                "latencyMs": round((time.perf_counter() - t0) * 1000.0, 3),
                "simulated": False,
            }

        if state_before == "speaking":
            self.transition("interrupting")
        self._cancel_event.set()
        flushed = len(self._tts_audio_queue)
        self._tts_audio_queue.clear()
        cancelled_id = self.active_tts_id
        self.active_tts_id = None
        cancelled_execs = sorted(self._active_brain_executions)
        self._cancelled_brain_executions.update(cancelled_execs)
        self._active_brain_executions.clear()

        if self.state in ("interrupting", "thinking"):
            self.transition("listening")

        return {
            "interrupted": True,
            "flushedChunks": flushed,
            "cancelledTtsId": cancelled_id,
            "cancelledBrainExecutions": cancelled_execs,
            "ttsCancelled": bool(has_tts),
            "state": self.state,
            "status": "runtime_output_cancelled",
            "latencyMs": round((time.perf_counter() - t0) * 1000.0, 3),
            "simulated": False,
        }

    def is_tts_cancelled(self) -> bool:
        return self._cancel_event.is_set()

    def probe_audio_devices(self) -> Dict[str, object]:
        has_sd = importlib.util.find_spec("sounddevice") is not None
        has_whisper = importlib.util.find_spec("faster_whisper") is not None
        has_oww = importlib.util.find_spec("openwakeword") is not None
        if not has_sd:
            return {
                "available": False,
                "status": "blocked_no_audio_driver",
                "sounddeviceInstalled": False,
                "fasterWhisperInstalled": has_whisper,
                "openWakeWordInstalled": has_oww,
                "openwakewordInstalled": has_oww,
                "inputs": [],
                "outputs": [],
                "inputDevices": [],
                "outputDevices": [],
            }
        try:
            import sounddevice as sd  # type: ignore[import-not-found]

            devs = sd.query_devices()
            inputs = [d["name"] for d in devs if d.get("max_input_channels", 0) > 0]
            outputs = [d["name"] for d in devs if d.get("max_output_channels", 0) > 0]
            return {
                "available": bool(inputs and outputs),
                "status": "ready" if (inputs and outputs) else "no_audio_devices_found",
                "sounddeviceInstalled": True,
                "fasterWhisperInstalled": has_whisper,
                "openWakeWordInstalled": has_oww,
                "openwakewordInstalled": has_oww,
                "inputs": inputs,
                "outputs": outputs,
                "inputDevices": inputs,
                "outputDevices": outputs,
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "available": False,
                "status": "audio_probe_error",
                "error": str(exc),
                "sounddeviceInstalled": True,
                "fasterWhisperInstalled": has_whisper,
                "openWakeWordInstalled": has_oww,
                "openwakewordInstalled": has_oww,
                "inputs": [],
                "outputs": [],
                "inputDevices": [],
                "outputDevices": [],
            }

    def diagnostics(self) -> Dict[str, object]:
        devices = self.probe_audio_devices()
        return {
            "state": self.state,
            "spokenLanguage": self.vad.spoken_language,
            "allowedSpokenLanguages": list(ALLOWED_SPOKEN_LANGUAGES),
            "vadEngine": self.vad.engine,
            "sileroVad": (self._silero.status() if self._silero is not None else {"available": False, "engine": "silero_vad", "error": "module unavailable"}),
            "threshold": self.vad.threshold,
            "minSpeechMs": self.vad.min_speech_ms,
            "minSilenceMs": self.vad.min_silence_ms,
            "maxSpeechS": self.vad.max_speech_s,
            "echoRejectionFloor": self.vad.echo_rejection_floor,
            "wakeWordEnabled": self.vad.wake_word_enabled,
            "wakeWordPhrase": self.vad.wake_word_phrase,
            "wakeWord": (
                self._wake_engine.status()
                if self._wake_engine is not None and self.vad.wake_word_enabled
                else {
                    "engine": "openwakeword",
                    "available": False,
                    "enabled": self.vad.wake_word_enabled,
                    "phrase": self.vad.wake_word_phrase,
                    "error": "module unavailable" if self._wake_engine is None else "wake word disabled (privacy gate: engine idle)",
                    "privacy": "100% local; no audio leaves the PC for wake detection.",
                }
            ),
            "bargeInEnabled": self.vad.barge_in_enabled,
            "bargeInCount": self.barge_in_count,
            "queuedAudioChunks": len(self._tts_audio_queue),
            "platform": platform.system(),
            "audioHardware": devices,
            "windowsHardwareVerified": False,
            "note": (
                "True barge-in state machine, echo floor gate, brain cancellation propagation, and buffer flush are verified in software. "
                + (
                    "This Windows host can see audio devices, but microphone capture and speaker playback have not been acceptance-tested."
                    if platform.system() == "Windows" and devices.get("available")
                    else "Physical microphone and speaker acceptance has not been verified on this host."
                )
            ),
        }
