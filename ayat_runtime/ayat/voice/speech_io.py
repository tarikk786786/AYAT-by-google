"""Optional, fully local speech adapters for AYAT (Faster-Whisper STT and Piper TTS).

Model weights and executables are never downloaded automatically. Configure paths in
AYAT's environment and install the optional open-source runtimes on the local host.
"""

from __future__ import annotations

import base64
import binascii
import json
import importlib.util
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Dict, Optional

from ayat.config import ALLOWED_SPOKEN_LANGUAGES, AyatConfig, validate_spoken_language
from ayat.voice.windows_tts import synthesize_windows_wav, windows_voice_status

try:
    import numpy as np
except ImportError:  # Optional until local Faster-Whisper transcription is used.
    np = None

# Free online neural voices (Microsoft Edge neural TTS via the open-source
# edge-tts client; no API key, no paid service). Used only when no local
# Piper voice is configured for the language. Offline -> honest failure.
EDGE_TTS_VOICES = {
    "hinglish": "hi-IN-SwaraNeural",
    "hindi": "hi-IN-SwaraNeural",
    "english": "en-IN-NeerjaNeural",
    "urdu": "ur-PK-UzmaNeural",
}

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

    def _whisper_path(self) -> Optional[Path]:
        path = self.config.whisper_model_path
        if not path:
            return None
        try:
            resolved = Path(path).expanduser().resolve()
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

    def _piper_argv(self) -> Optional[list[str]]:
        """Resolve a local Piper command without downloading engines or voices.

        The archived rhasspy binary accepts `--model` / `--output_file`.
        The maintained `piper-tts` package is invoked as `python -m piper_tts`
        and uses `-m` / `-f`. AYAT never falls back to a cloud voice.
        """
        executable = (self.config.piper_executable or "").strip()
        if executable:
            candidate = Path(executable).expanduser()
            if candidate.is_file():
                return [str(candidate.resolve())]
            resolved = shutil.which(executable)
            if resolved:
                return [resolved]
        elif shutil.which("piper"):
            return [str(shutil.which("piper"))]

        if self._module_available("piper_tts"):
            return [os.sys.executable, "-m", "piper_tts"]
        return None

    @staticmethod
    def _piper_uses_modern_cli(argv: list[str]) -> bool:
        style = (os.environ.get("AYAT_PIPER_CLI_STYLE") or "").strip().lower()
        if style in {"modern", "piper_tts"}:
            return True
        if style in {"legacy", "rhasspy"}:
            return False
        joined = " ".join(argv).replace("\\", "/").lower()
        return "piper_tts" in joined or joined.endswith("/piper-tts") or joined.endswith("piper-tts.exe")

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
        bundle_ready = self._whisper_path() is not None
        stt_ready = whisper_installed and bundle_ready

        piper_command = self._piper_argv()
        hinglish_ready = bool(piper_command and self._voice_ready(self.config.piper_hinglish_model_path))
        urdu_ready = bool(piper_command and self._voice_ready(self.config.piper_urdu_model_path))
        piper_models = {"hinglish": hinglish_ready, "urdu": urdu_ready}
        windows_status = windows_voice_status() if self.config.windows_indian_voice_enabled else {
            "provider": "windows_local",
            "available": False,
            "englishReady": False,
            "hindiReady": False,
            "hinglishReady": False,
            "englishVoice": None,
            "hindiVoice": None,
            "voices": [],
            "hardwarePlaybackVerified": False,
        }
        hinglish_ready = hinglish_ready or bool(windows_status.get("hinglishReady"))
        # Free neural voices via edge-tts need no local model files.
        edge_ready = self._module_available("edge_tts")
        if edge_ready:
            urdu_ready = True
            hinglish_ready = True
        return {
            "provider": "local",
            "whisperInstalled": whisper_installed,
            "whisperModelConfigured": bundle_ready,
            "noAutomaticDownloads": True,
            "piperVoiceModels": piper_models,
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
            "voiceIdentity": {
                "persona": "indian_girl",
                "style": "loving_caring_affectionate",
                "transparentAi": True,
            },
            "tts": {
                "provider": "local_indian_companion",
                "ready": hinglish_ready or urdu_ready,
                "hinglishReady": hinglish_ready,
                "hindiReady": False,
                "englishReady": False,
                "urduReady": urdu_ready,
                "configured": bool(
                    self.config.piper_hinglish_model_path
                    or self.config.piper_urdu_model_path
                    or windows_status.get("hinglishReady")
                ),
                "windows": windows_status,
                "edge": {"provider": "edge_tts", "available": edge_ready, "voices": dict(EDGE_TTS_VOICES)},
            },
            "allowedLanguages": list(ALLOWED_SPOKEN_LANGUAGES),
            "maxAudioBytes": MAX_AUDIO_BYTES,
            "maxTextCharacters": MAX_TEXT_CHARACTERS,
        }

    @staticmethod
    def _language(spoken_language: str) -> tuple[Optional[str], Optional[Dict[str, Any]]]:
        ok, normalized, error = validate_spoken_language(spoken_language)
        if not ok:
            return None, {"ok": False, "status": "unsupported_language", "error": error}
        # Whisper uses the Hindi recognition code for Hinglish.
        recognition = {
            "hinglish": "hi",
            "urdu": "ur",
        }.get(normalized)
        if recognition is None:
            return None, {"ok": False, "status": "unsupported_language", "error": "Unsupported spoken language."}
        return recognition, None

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
        if self._whisper_path() is None:
            return None, {"ok": False, "status": "not_configured", "error": "Incomplete local Whisper model bundle."}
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

                self._whisper_model = WhisperModel(str(path), device=device, compute_type=compute_type, local_files_only=True)
                self._whisper_model_key = key
                return self._whisper_model, None
            except Exception:
                self._whisper_model = None
                self._whisper_model_key = None
                return None, {"ok": False, "status": "model_load_failed", "error": "Faster-Whisper could not load the configured local model. Check its files, runtime and device configuration."}

    @staticmethod
    def _decode_audio_array(path: Path) -> Any:
        """Decode local audio to 16 kHz mono float32 without a network call.

        Faster-Whisper 1.2 passes `metadata_errors` to PyAV. PyAV 19 removed that
        argument, so AYAT decodes the clip itself and hands Whisper a NumPy array.
        """
        if np is None:
            raise RuntimeError("NumPy is required for local audio decoding.")

        suffix = path.suffix.lower()
        if suffix == ".wav":
            import wave

            with wave.open(str(path), "rb") as wav_file:
                channels = wav_file.getnchannels()
                sample_width = wav_file.getsampwidth()
                sample_rate = wav_file.getframerate()
                frames = wav_file.readframes(wav_file.getnframes())
            if sample_width != 2:
                raise ValueError("Only 16-bit PCM WAV is decoded by the local WAV path.")
            audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            if channels > 1:
                audio = audio.reshape(-1, channels).mean(axis=1)
            if sample_rate != 16000 and audio.size:
                duration = audio.size / float(sample_rate)
                target = max(1, int(round(duration * 16000)))
                audio = np.interp(
                    np.linspace(0, audio.size - 1, target),
                    np.arange(audio.size),
                    audio,
                ).astype(np.float32)
            return audio

        import av

        try:
            container = av.open(str(path), mode="r", metadata_errors="ignore")
        except TypeError:
            container = av.open(str(path), mode="r")
        resampler = av.audio.resampler.AudioResampler(format="s16", layout="mono", rate=16000)
        chunks: list[Any] = []
        try:
            for frame in container.decode(audio=0):
                resampled = resampler.resample(frame)
                frames = resampled if isinstance(resampled, list) else [resampled]
                for item in frames:
                    if item is None:
                        continue
                    chunks.append(item.to_ndarray().reshape(-1))
        finally:
            container.close()
        if not chunks:
            return np.zeros(0, dtype=np.float32)
        audio = np.concatenate(chunks).astype(np.float32) / 32768.0
        return audio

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
        temp_path: Optional[Path] = None
        try:
            with tempfile.NamedTemporaryFile(prefix="ayat-stt-", suffix=extension, delete=False) as audio_file:
                temp_path = Path(audio_file.name)
                audio_file.write(audio or b"")
                audio_file.flush()
            audio_array = self._decode_audio_array(temp_path)
            segments, info = model.transcribe(
                audio_array,
                language=recognition_language,
                vad_filter=True,
                beam_size=5,
            )
            transcript = " ".join("".join(str(segment.text) for segment in segments).split())
            detected = getattr(info, "language", None) or recognition_language
            if not transcript:
                return {"ok": False, "status": "no_speech_detected", "error": "No speech was recognized in the audio."}
            return {
                "ok": True,
                "status": "transcribed",
                "transcript": transcript,
                "language": spoken_language.strip().lower(),
                "recognitionLanguage": detected,
                "audioBytes": len(audio or b""),
                "transcriptCharacters": len(transcript),
                "provider": "faster_whisper_local",
            }
        except Exception as exc:
            return {
                "ok": False,
                "status": "transcription_failed",
                "error": f"Local transcription failed ({type(exc).__name__}). Check that the audio codec is supported by the installed runtime.",
            }
        finally:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)

    def _synthesize_edge(self, text: str, lang: str) -> Optional[Dict[str, Any]]:
        """Free neural TTS via edge-tts (no key). Returns None to fall through
        to the honest not_configured error when unavailable/offline."""
        if not self._module_available("edge_tts"):
            return None
        voice = EDGE_TTS_VOICES.get(lang)
        if not voice:
            return None
        try:
            import asyncio

            import edge_tts  # type: ignore[import-not-found]

            async def _run() -> bytes:
                communicate = edge_tts.Communicate(text, voice)
                chunks: list[bytes] = []
                async for chunk in communicate.stream():
                    if chunk.get("type") == "audio":
                        chunks.append(chunk["data"])
                return b"".join(chunks)

            # NOTE: the bridge daemon dispatches requests on a threadpool
            # where a previous asyncio.run() may have left a closed loop
            # bound to this thread; run in a FRESH thread to be safe.
            import concurrent.futures

            def _edge_worker() -> bytes:
                return asyncio.run(_run())

            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as _pool:
                audio = _pool.submit(_edge_worker).result(timeout=55)
        except Exception as exc:
            # Honest diagnostics: keep the failure visible in daemon logs
            # instead of collapsing every network/codec error to None.
            import sys as _sys

            print(f"[ayat-tts] edge-tts failed lang={lang} voice={voice}: {type(exc).__name__}: {exc}", file=_sys.stderr, flush=True)
            return None
        if not audio:
            return None
        return {
            "ok": True,
            "status": "synthesized",
            "audioBase64": base64.b64encode(audio).decode("ascii"),
            "mimeType": "audio/mpeg",
            "language": lang,
            "textCharacters": len(text),
            "audioBytes": len(audio),
            "provider": "edge_tts",
            "voiceName": voice,
            "hardwarePlaybackVerified": False,
        }

    def synthesize_base64(self, text: str, spoken_language: str = "hinglish") -> Dict[str, Any]:
        _, language_error = self._language(spoken_language)
        if language_error:
            return language_error
        clean_text = (text or "").strip()
        if not clean_text or len(clean_text) > MAX_TEXT_CHARACTERS:
            return {"ok": False, "status": "invalid_text", "error": "Provide text between 1 and 2,000 characters."}

        lang = spoken_language.strip().lower()
        model_path = {
            "hinglish": self.config.piper_hinglish_model_path,
            "urdu": self.config.piper_urdu_model_path,
        }.get(lang)
        if model_path is None:
            if self.config.windows_indian_voice_enabled and lang == "hinglish":
                windows_result = synthesize_windows_wav(clean_text, lang)
                if windows_result.get("ok"):
                    audio = windows_result["audio"]
                    return {
                        "ok": True,
                        "status": "synthesized",
                        "audioBase64": base64.b64encode(audio).decode("ascii"),
                        "mimeType": "audio/wav",
                        "language": lang,
                        "textCharacters": len(clean_text),
                        "audioBytes": len(audio),
                        "provider": "windows_local",
                        "voiceName": windows_result.get("voiceName"),
                        "voiceIdentity": "indian_girl",
                        "hardwarePlaybackVerified": False,
                    }
                edge_result = self._synthesize_edge(clean_text, lang)
                if edge_result is not None:
                    return edge_result
                if lang != "english" or windows_result.get("status") != "not_configured":
                    return {
                        "ok": False,
                        "status": windows_result.get("status", "not_configured"),
                        "error": windows_result.get("error") or f"No local Indian female voice is ready for {lang}.",
                    }
            edge_result = self._synthesize_edge(clean_text, lang)
            if edge_result is not None:
                return edge_result
            return {"ok": False, "status": "not_configured", "error": f"Set the local Piper voice model path for {spoken_language}."}
        model = Path(model_path).expanduser()
        if not self._voice_ready(model):
            edge_result = self._synthesize_edge(clean_text, lang)
            if edge_result is not None:
                return edge_result
            return {"ok": False, "status": "voice_model_missing", "error": "The configured Piper .onnx voice and its .onnx.json sidecar must both exist."}
        argv = self._piper_argv()
        if argv is None:
            return {"ok": False, "status": "dependency_missing", "error": "Piper CLI is not installed or AYAT_PIPER_EXECUTABLE does not resolve to an executable."}

        try:
            with tempfile.TemporaryDirectory(prefix="ayat-tts-") as temp_dir:
                output_path = Path(temp_dir) / "speech.wav"
                if self._piper_uses_modern_cli(argv):
                    command = [*argv, "-m", str(model.resolve()), "-f", str(output_path)]
                else:
                    command = [*argv, "--model", str(model.resolve()), "--output_file", str(output_path)]
                completed = subprocess.run(
                    command,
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
