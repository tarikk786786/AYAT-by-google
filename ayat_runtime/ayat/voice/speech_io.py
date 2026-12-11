"""Optional, fully local speech adapters for AYAT (Faster-Whisper STT and Piper TTS).

Model weights and executables are never downloaded automatically. Configure paths in
AYAT's environment and install the optional open-source runtimes on the local host.
"""

from __future__ import annotations

import base64
import binascii
import importlib.util
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Dict, Optional

from ayat.config import AyatConfig, validate_spoken_language

MAX_AUDIO_BYTES = 12 * 1024 * 1024
MAX_TEXT_CHARACTERS = 2_000
MIME_EXTENSIONS = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/aac": ".aac",
    "audio/flac": ".flac",
}


class SpeechIOService:
    """Lazy, dependency-optional local STT/TTS service.

    A missing package, executable, model or voice is reported as unavailable; no
    network request, model download, cloud fallback or silent language substitution
    is performed.
    """

    def __init__(self, config: AyatConfig) -> None:
        self.config = config
        self._whisper_model: Any = None
        self._whisper_model_key: Optional[tuple[str, str, str]] = None
        self._whisper_lock = threading.Lock()

    @staticmethod
    def _module_available(name: str) -> bool:
        try:
            return importlib.util.find_spec(name) is not None
        except (ImportError, ValueError):
            return False

    def _piper_command(self) -> Optional[str]:
        executable = (self.config.piper_executable or "").strip()
        if not executable:
            return None
        candidate = Path(executable).expanduser()
        if candidate.is_file():
            return str(candidate.resolve())
        return shutil.which(executable)

    @staticmethod
    def _voice_ready(model_path: Optional[Path]) -> bool:
        if model_path is None:
            return False
        model = Path(model_path).expanduser()
        return model.is_file() and Path(str(model) + ".json").is_file()

    def status(self) -> Dict[str, Any]:
        whisper_installed = self._module_available("faster_whisper")
        whisper_path = self.config.whisper_model_path
        whisper_configured = bool(whisper_path)
        whisper_model_exists = bool(whisper_path and Path(whisper_path).is_dir())
        stt_ready = whisper_installed and whisper_model_exists

        piper_command = self._piper_command()
        hinglish_ready = bool(piper_command and self._voice_ready(self.config.piper_hinglish_model_path))
        urdu_ready = bool(piper_command and self._voice_ready(self.config.piper_urdu_model_path))
        return {
            "provider": "local",
            "whisperInstalled": whisper_installed,
            "whisperConfigured": whisper_configured,
            "whisperModelExists": whisper_model_exists,
            "sttReady": stt_ready,
            "stt": {
                "provider": "faster_whisper",
                "ready": stt_ready,
                "device": self.config.whisper_device,
                "computeType": self.config.whisper_compute_type,
            },
            "piperExecutableAvailable": piper_command is not None,
            "tts": {
                "provider": "piper_local",
                "ready": hinglish_ready or urdu_ready,
                "hinglishReady": hinglish_ready,
                "urduReady": urdu_ready,
                "configured": bool(self.config.piper_hinglish_model_path or self.config.piper_urdu_model_path),
            },
            "allowedLanguages": ["hinglish", "urdu"],
            "maxAudioBytes": MAX_AUDIO_BYTES,
            "maxTextCharacters": MAX_TEXT_CHARACTERS,
        }

    @staticmethod
    def _language(spoken_language: str) -> tuple[Optional[str], Optional[Dict[str, Any]]]:
        ok, normalized, error = validate_spoken_language(spoken_language)
        if not ok:
            return None, {"ok": False, "status": "unsupported_language", "error": error}
        # Whisper's language identifiers are ISO-639-1. Hinglish is transcribed
        # with Hindi recognition while preserving the caller's Hinglish mode tag.
        return ("hi" if normalized == "hinglish" else "ur"), None

    @staticmethod
    def _decode_audio(audio_base64: str, mime_type: str) -> tuple[Optional[bytes], Optional[Dict[str, Any]]]:
        if not isinstance(audio_base64, str) or not audio_base64.strip():
            return None, {"ok": False, "status": "invalid_audio", "error": "Audio payload is empty."}
        normalized_mime = (mime_type or "").split(";", 1)[0].strip().lower()
        extension = MIME_EXTENSIONS.get(normalized_mime)
        if extension is None:
            return None, {"ok": False, "status": "unsupported_audio_format", "error": "Use WebM, OGG, WAV, MP3, MP4, AAC or FLAC audio."}
        try:
            audio = base64.b64decode(audio_base64, validate=True)
        except (binascii.Error, ValueError):
            return None, {"ok": False, "status": "invalid_audio", "error": "Audio must be valid base64 without a data-URL prefix."}
        if not audio:
            return None, {"ok": False, "status": "invalid_audio", "error": "Decoded audio payload is empty."}
        if len(audio) > MAX_AUDIO_BYTES:
            return None, {"ok": False, "status": "audio_too_large", "error": "Decoded audio exceeds the 12 MiB limit."}
        return audio, None

    def _load_whisper(self) -> tuple[Any, Optional[Dict[str, Any]]]:
        model_path = self.config.whisper_model_path
        if model_path is None:
            return None, {"ok": False, "status": "not_configured", "error": "Set AYAT_WHISPER_MODEL_PATH to an existing local Faster-Whisper model directory."}
        path = Path(model_path).expanduser()
        if not path.is_dir():
            return None, {"ok": False, "status": "model_missing", "error": "The configured Faster-Whisper model directory does not exist."}
        if not self._module_available("faster_whisper"):
            return None, {"ok": False, "status": "dependency_missing", "error": "Faster-Whisper is not installed in the AYAT Python environment."}

        device = (self.config.whisper_device or "cpu").lower()
        if device not in {"cpu", "cuda", "auto"}:
            return None, {"ok": False, "status": "invalid_configuration", "error": "AYAT_WHISPER_DEVICE must be cpu, cuda or auto."}
        compute_type = (self.config.whisper_compute_type or "int8").lower()
        key = (str(path.resolve()), device, compute_type)
        with self._whisper_lock:
            if self._whisper_model is not None and self._whisper_model_key == key:
                return self._whisper_model, None
            try:
                from faster_whisper import WhisperModel  # type: ignore[import-not-found]

                self._whisper_model = WhisperModel(str(path), device=device, compute_type=compute_type)
                self._whisper_model_key = key
                return self._whisper_model, None
            except Exception:
                self._whisper_model = None
                self._whisper_model_key = None
                return None, {"ok": False, "status": "model_load_failed", "error": "Faster-Whisper could not load the configured local model. Check its files, runtime and device configuration."}

    def transcribe_base64(
        self,
        audio_base64: str,
        mime_type: str = "audio/webm",
        spoken_language: str = "hinglish",
    ) -> Dict[str, Any]:
        recognition_language, language_error = self._language(spoken_language)
        if language_error:
            return language_error
        audio, audio_error = self._decode_audio(audio_base64, mime_type)
        if audio_error:
            return audio_error
        model, model_error = self._load_whisper()
        if model_error:
            return model_error

        extension = MIME_EXTENSIONS[(mime_type or "").split(";", 1)[0].strip().lower()]
        try:
            with tempfile.NamedTemporaryFile(prefix="ayat-stt-", suffix=extension, delete=True) as audio_file:
                audio_file.write(audio or b"")
                audio_file.flush()
                segments, info = model.transcribe(
                    audio_file.name,
                    language=recognition_language,
                    vad_filter=True,
                    beam_size=5,
                )
                transcript = "".join(str(segment.text) for segment in segments).strip()
                detected = getattr(info, "language", None) or recognition_language
            if not transcript:
                return {"ok": False, "status": "no_speech_detected", "error": "No speech was recognized in the audio."}
            return {
                "ok": True,
                "status": "transcribed",
                "transcript": transcript,
                "language": "hinglish" if recognition_language == "hi" else "urdu",
                "recognitionLanguage": detected,
                "audioBytes": len(audio or b""),
                "transcriptCharacters": len(transcript),
                "provider": "faster_whisper_local",
            }
        except Exception:
            return {"ok": False, "status": "transcription_failed", "error": "Local transcription failed. Check that the audio codec is supported by the installed Faster-Whisper/PyAV runtime."}

    def synthesize_base64(self, text: str, spoken_language: str = "hinglish") -> Dict[str, Any]:
        _, language_error = self._language(spoken_language)
        if language_error:
            return language_error
        clean_text = (text or "").strip()
        if not clean_text or len(clean_text) > MAX_TEXT_CHARACTERS:
            return {"ok": False, "status": "invalid_text", "error": "Provide text between 1 and 2,000 characters."}

        model_path = (
            self.config.piper_hinglish_model_path
            if spoken_language.strip().lower() == "hinglish"
            else self.config.piper_urdu_model_path
        )
        if model_path is None:
            return {"ok": False, "status": "not_configured", "error": f"Set the local Piper voice model path for {spoken_language}."}
        model = Path(model_path).expanduser()
        if not self._voice_ready(model):
            return {"ok": False, "status": "voice_model_missing", "error": "The configured Piper .onnx voice and its .onnx.json sidecar must both exist."}
        executable = self._piper_command()
        if executable is None:
            return {"ok": False, "status": "dependency_missing", "error": "Piper CLI is not installed or AYAT_PIPER_EXECUTABLE does not resolve to an executable."}

        try:
            with tempfile.TemporaryDirectory(prefix="ayat-tts-") as temp_dir:
                output_path = Path(temp_dir) / "speech.wav"
                completed = subprocess.run(
                    [executable, "--model", str(model.resolve()), "--output_file", str(output_path)],
                    input=clean_text + "\n",
                    text=True,
                    capture_output=True,
                    timeout=60,
                    check=False,
                    shell=False,
                )
                if completed.returncode != 0 or not output_path.is_file() or output_path.stat().st_size == 0:
                    return {"ok": False, "status": "synthesis_failed", "error": "Piper did not produce a valid audio file. Check the voice model and Piper installation."}
                audio = output_path.read_bytes()
            return {
                "ok": True,
                "status": "synthesized",
                "audioBase64": base64.b64encode(audio).decode("ascii"),
                "mimeType": "audio/wav",
                "language": spoken_language.strip().lower(),
                "textCharacters": len(clean_text),
                "audioBytes": len(audio),
                "provider": "piper_local",
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "status": "synthesis_timeout", "error": "Piper exceeded the 60-second synthesis limit."}
        except OSError:
            return {"ok": False, "status": "synthesis_failed", "error": "Piper could not be started or its audio output could not be read."}
