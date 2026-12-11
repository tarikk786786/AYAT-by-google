"""Local-only speech input/output adapters for AYAT.

No model downloads, cloud fallbacks, or persistent storage of captured audio.
"""

from __future__ import annotations

import base64
import binascii
import importlib
import json
import os
import shutil
import subprocess
import tempfile
import threading
import wave
from pathlib import Path
from typing import Any, Dict, Optional

from ayat.config import AyatConfig, validate_spoken_language
from ayat.security.permissions import redact_secrets

MAX_AUDIO_BYTES = 12 * 1024 * 1024
MAX_WAV_BYTES = 16 * 1024 * 1024
MAX_TRANSCRIPT_CHARS = 8_000
MAX_TTS_TEXT_CHARS = 2_000
TRANSCRIBE_TIMEOUT_S = 90
SYNTHESIS_TIMEOUT_S = 45

MIME_EXTENSIONS = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/mp4": ".m4a",
    "audio/mpeg": ".mp3",
    "audio/aac": ".aac",
}


class SpeechIOService:
    """Lazy-loaded faster-whisper and Piper adapters, constrained to local files."""

    def __init__(self, config: AyatConfig) -> None:
        self.config = config
        self._whisper_model: Any = None
        self._whisper_model_key: Optional[tuple[str, str, str]] = None
        self._whisper_lock = threading.Lock()
        self._piper_lock = threading.Lock()

    @staticmethod
    def _module_available(module_name: str) -> bool:
        try:
            importlib.import_module(module_name)
            return True
        except (ImportError, OSError, RuntimeError):
            return False

    def _whisper_path(self) -> Optional[Path]:
        path = self.config.whisper_model_path
        if not path:
            return None
        try:
            resolved = path.expanduser().resolve()
        except OSError:
            return None
        if not resolved.is_dir():
            return None
        # A complete offline bundle must include the CTranslate2 weights, config,
        # tokenizer and feature-extractor config. Without tokenizer.json upstream
        # faster-whisper may fetch the Whisper tokenizer from Hugging Face.
        required_files = (
            "model.bin",
            "config.json",
            "tokenizer.json",
            "preprocessor_config.json",
        )
        if any(not (resolved / name).is_file() for name in required_files):
            return None
        try:
            model_config = json.loads((resolved / "config.json").read_text(encoding="utf-8"))
            tokenizer = json.loads((resolved / "tokenizer.json").read_text(encoding="utf-8"))
            preprocessor = json.loads((resolved / "preprocessor_config.json").read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            return None
        if (
            not isinstance(model_config, dict)
            or not isinstance(model_config.get("lang_ids"), dict)
            or not model_config.get("lang_ids")
            or not isinstance(model_config.get("suppress_ids"), list)
            or not isinstance(model_config.get("suppress_ids_begin"), list)
            or not isinstance(tokenizer, dict)
            or not isinstance(tokenizer.get("model"), dict)
            or tokenizer["model"].get("type") != "BPE"
            or not isinstance(preprocessor, dict)
            or not isinstance(preprocessor.get("feature_size"), int)
        ):
            return None
        return resolved

    def _resolve_piper(self) -> Optional[str]:
        candidate = str(self.config.piper_executable or "").strip()
        if not candidate:
            return None
        path = Path(candidate).expanduser()
        if path.is_absolute() or len(path.parts) > 1:
            try:
                resolved = path.resolve()
            except OSError:
                return None
            return str(resolved) if resolved.is_file() and os.access(resolved, os.X_OK) else None
        return shutil.which(candidate)

    def _piper_voice(self, language: str) -> Optional[Path]:
        configured = (
            self.config.piper_urdu_model_path
            if language == "urdu"
            else self.config.piper_hinglish_model_path
        )
        if not configured:
            return None
        try:
            model = configured.expanduser().resolve()
        except OSError:
            return None
        sidecar = Path(str(model) + ".json")
        if not model.is_file() or not sidecar.is_file():
            return None
        return model

    def status(self) -> Dict[str, Any]:
        whisper_package = self._module_available("faster_whisper")
        whisper_path = self._whisper_path()
        piper = self._resolve_piper()
        hinglish_model = self._piper_voice("hinglish")
        urdu_model = self._piper_voice("urdu")
        return {
            "mode": "local_only",
            "noAutomaticDownloads": True,
            "sttReady": bool(whisper_package and whisper_path),
            "whisperInstalled": whisper_package,
            "whisperModelConfigured": whisper_path is not None,
            "whisperDevice": self.config.whisper_device,
            "whisperComputeType": self.config.whisper_compute_type,
            "tts": {
                "ready": bool(piper and (hinglish_model or urdu_model)),
                "provider": "piper_local",
                "hinglishReady": bool(piper and hinglish_model),
                "urduReady": bool(piper and urdu_model),
                "configuredLanguages": [
                    language
                    for language, model in (("hinglish", hinglish_model), ("urdu", urdu_model))
                    if piper and model
                ],
            },
            "piperExecutableAvailable": piper is not None,
            "piperVoiceModels": {
                "hinglish": hinglish_model is not None,
                "urdu": urdu_model is not None,
            },
            "maxAudioBytes": MAX_AUDIO_BYTES,
            "maxSynthesisCharacters": MAX_TTS_TEXT_CHARS,
        }

    def _load_whisper_model(self) -> Any:
        model_path = self._whisper_path()
        if model_path is None:
            raise FileNotFoundError(
                "A local faster-whisper model directory with model.bin is not configured."
            )
        key = (
            str(model_path),
            str(self.config.whisper_device),
            str(self.config.whisper_compute_type),
        )
        with self._whisper_lock:
            if self._whisper_model is not None and self._whisper_model_key == key:
                return self._whisper_model

            module = importlib.import_module("faster_whisper")
            model_class = getattr(module, "WhisperModel")
            # local_files_only prevents faster-whisper from trying to fetch a model.
            self._whisper_model = model_class(
                str(model_path),
                device=self.config.whisper_device,
                compute_type=self.config.whisper_compute_type,
                local_files_only=True,
            )
            self._whisper_model_key = key
            return self._whisper_model

    @staticmethod
    def _decode_audio_base64(audio_base64: str, mime_type: str) -> tuple[bytes, str]:
        clean_mime = str(mime_type).split(";", 1)[0].strip().lower()
        extension = MIME_EXTENSIONS.get(clean_mime)
        if not extension:
            raise ValueError("Unsupported audio MIME type. Use WebM, OGG, WAV, MP4, MP3 or AAC.")
        encoded = str(audio_base64).strip()
        if not encoded or len(encoded) > ((MAX_AUDIO_BYTES + 2) // 3) * 4 + 8:
            raise ValueError("Audio payload is empty or exceeds the 12 MiB limit.")
        try:
            audio = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Audio payload is not valid base64.") from exc
        if not audio or len(audio) > MAX_AUDIO_BYTES:
            raise ValueError("Audio payload is empty or exceeds the 12 MiB limit.")
        if len(audio) < 64:
            raise ValueError("Audio payload is too small to contain a valid recording.")
        return audio, extension

    def transcribe_base64(
        self,
        *,
        audio_base64: str,
        mime_type: str = "audio/webm",
        spoken_language: str = "hinglish",
    ) -> Dict[str, Any]:
        ok, language, language_error = validate_spoken_language(spoken_language)
        if not ok:
            return {"ok": False, "status": "unsupported_language", "error": language_error}

        try:
            audio, extension = self._decode_audio_base64(audio_base64, mime_type)
        except ValueError as exc:
            return {"ok": False, "status": "invalid_audio", "error": str(exc)}

        if not self._module_available("faster_whisper"):
            return {
                "ok": False,
                "status": "not_configured",
                "error": "faster-whisper is not installed in this AYAT Python environment.",
            }
        if self._whisper_path() is None:
            return {
                "ok": False,
                "status": "not_configured",
                "error": "Configure AYAT_WHISPER_MODEL_PATH to an existing local faster-whisper model directory containing model.bin.",
            }

        temp_dir: Optional[tempfile.TemporaryDirectory[str]] = None
        try:
            model = self._load_whisper_model()
            temp_dir = tempfile.TemporaryDirectory(prefix="ayat-stt-")
            audio_path = Path(temp_dir.name) / f"utterance{extension}"
            audio_path.write_bytes(audio)

            whisper_language = "ur" if language == "urdu" else "hi"
            initial_prompt = (
                "Transcribe Urdu speech faithfully in Urdu. Preserve names and English terms."
                if language == "urdu"
                else "Transcribe code-switched Hinglish. Preserve English words and prefer Romanized Hindi/Hinglish rather than translating."
            )
            segments, info = model.transcribe(
                str(audio_path),
                language=whisper_language,
                task="transcribe",
                beam_size=3,
                vad_filter=True,
                condition_on_previous_text=False,
                initial_prompt=initial_prompt,
            )
            pieces = []
            length = 0
            for segment in segments:
                part = str(getattr(segment, "text", "") or "").strip()
                if not part:
                    continue
                if length + len(part) + 1 > MAX_TRANSCRIPT_CHARS:
                    break
                pieces.append(part)
                length += len(part) + 1

            transcript = " ".join(pieces).strip()
            if not transcript:
                return {
                    "ok": False,
                    "status": "no_speech_detected",
                    "error": "No intelligible speech was detected in the recording.",
                    "audioBytes": len(audio),
                }

            return {
                "ok": True,
                "status": "transcribed",
                "provider": "faster_whisper_local",
                "language": language,
                "recognitionLanguage": str(getattr(info, "language", whisper_language)),
                "languageProbability": round(float(getattr(info, "language_probability", 0.0) or 0.0), 4),
                "transcript": transcript,
                "audioBytes": len(audio),
                "transcriptCharacters": len(transcript),
            }
        except FileNotFoundError as exc:
            return {"ok": False, "status": "not_configured", "error": str(exc)}
        except Exception as exc:  # noqa: BLE001
            return {
                "ok": False,
                "status": "transcription_failed",
                "error": redact_secrets(str(exc))[:800],
            }
        finally:
            if temp_dir is not None:
                temp_dir.cleanup()

    def synthesize_base64(
        self,
        *,
        text: str,
        spoken_language: str = "hinglish",
    ) -> Dict[str, Any]:
        ok, language, language_error = validate_spoken_language(spoken_language)
        if not ok:
            return {"ok": False, "status": "unsupported_language", "error": language_error}

        clean_text = " ".join(str(text or "").split())
        if not clean_text or len(clean_text) > MAX_TTS_TEXT_CHARS:
            return {
                "ok": False,
                "status": "invalid_text",
                "error": f"Speech text must contain between 1 and {MAX_TTS_TEXT_CHARS} characters.",
            }

        executable = self._resolve_piper()
        model_path = self._piper_voice(language)
        if not executable or model_path is None:
            return {
                "ok": False,
                "status": "not_configured",
                "error": (
                    f"Local Piper is not ready for {language}. Configure an executable and an existing "
                    "voice .onnx file with its matching .onnx.json sidecar."
                ),
            }

        temp_dir: Optional[tempfile.TemporaryDirectory[str]] = None
        try:
            temp_dir = tempfile.TemporaryDirectory(prefix="ayat-tts-")
            output_path = Path(temp_dir.name) / "speech.wav"
            with self._piper_lock:
                process = subprocess.run(
                    [
                        executable,
                        "--model",
                        str(model_path),
                        "--output_file",
                        str(output_path),
                    ],
                    input=clean_text,
                    capture_output=True,
                    text=True,
                    timeout=SYNTHESIS_TIMEOUT_S,
                    check=False,
                    shell=False,
                )
            if process.returncode != 0:
                detail = redact_secrets((process.stderr or process.stdout or "Piper exited unsuccessfully").strip())
                return {
                    "ok": False,
                    "status": "synthesis_failed",
                    "error": detail[:800],
                }
            if not output_path.is_file():
                return {
                    "ok": False,
                    "status": "synthesis_failed",
                    "error": "Piper did not create the expected WAV output.",
                }

            audio = output_path.read_bytes()
            if len(audio) > MAX_WAV_BYTES:
                return {
                    "ok": False,
                    "status": "output_too_large",
                    "error": "Synthesized WAV output exceeded the 16 MiB limit.",
                }
            if len(audio) < 44 or audio[:4] != b"RIFF" or audio[8:12] != b"WAVE":
                return {
                    "ok": False,
                    "status": "invalid_audio_output",
                    "error": "Piper output was not a valid RIFF/WAVE file.",
                }

            return {
                "ok": True,
                "status": "synthesized",
                "provider": "piper_local",
                "language": language,
                "mimeType": "audio/wav",
                "audioBase64": base64.b64encode(audio).decode("ascii"),
                "audioBytes": len(audio),
                "textCharacters": len(clean_text),
            }
        except subprocess.TimeoutExpired:
            return {
                "ok": False,
                "status": "timeout",
                "error": "Local Piper synthesis exceeded the 45 second execution limit.",
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "ok": False,
                "status": "synthesis_failed",
                "error": redact_secrets(str(exc))[:800],
            }
        finally:
            if temp_dir is not None:
                temp_dir.cleanup()
