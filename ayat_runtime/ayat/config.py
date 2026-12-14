"""AYAT Runtime Configuration — Zero-secret-leak dynamic settings loader (No Ollama/GPU/API key required to boot)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Mapping, Optional

ALLOWED_SPOKEN_LANGUAGES = ("hinglish", "hindi", "english", "urdu")


def _resolve_assistant_name(raw: Optional[str]) -> str:
    """Keep AYAT's companion identity. DAZY is a separate product and is not an AYAT name."""
    name = (raw or "").strip() or "AYAT"
    if name.lower() == "dazy":
        return "AYAT"
    return name


def resolve_wake_word_phrase(raw: Optional[str]) -> str:
    """Reject DAZY wake phrases so AYAT never answers to another product's name."""
    phrase = (raw or "").strip() or "Hey Ayat"
    if "dazy" in phrase.lower():
        return "Hey Ayat"
    return phrase


def _load_repo_dotenv() -> None:
    """Load the repo-root .env into os.environ (existing values win).

    The Node gateway loads .env via dotenv, but the supervised Python
    daemon is spawned with a snapshot of the gateway's environment; when
    the gateway itself was started without that env (IDE preview, PM2,
    shortcut), AYAT_WHISPER_MODEL_PATH and friends never reached Python
    and local STT/TTS silently reported not_configured. Loading here makes
    the daemon self-sufficient regardless of launch path. Uses python-dotenv
    when available; falls back to a minimal KEY=value parser (no deps).
    """
    try:
        from dotenv import load_dotenv  # type: ignore[import-not-found]
    except Exception:
        load_dotenv = None  # type: ignore[assignment]
    # ayat/config.py -> ayat/ -> ayat_runtime/ -> repo root holds .env
    # (parents[2] from this file). The daemon cwd is the repo root, but
    # python-dotenv silently no-ops on quoted values with spaces, so the
    # fallback parser below must always run — see override=False + continue.
    repo_root = Path(__file__).resolve().parents[2]
    env_path = repo_root / ".env"
    if not env_path.is_file():
        return
    if load_dotenv is not None:
        try:
            load_dotenv(env_path, override=False)
        except Exception:
            pass
        # Do NOT return: python-dotenv skips/mangles some quoted values
        # (e.g. KEY="value with spaces") leaving keys unset while reporting
        # success. Always run the fallback parser; it only fills gaps.
    try:
        for raw in env_path.read_text(encoding="utf-8-sig").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass


def validate_spoken_language(candidate: str) -> tuple[bool, str, Optional[str]]:
    """Enforces AYAT's mandatory spoken-language contract: Hinglish and Urdu only."""
    clean = (candidate or "").strip().lower()
    if clean in ALLOWED_SPOKEN_LANGUAGES:
        return True, clean, None
    return (
        False,
        "hinglish",
        f'Spoken language "{candidate}" is blocked by AYAT policy. Use Hinglish, Hindi, English, or Urdu.',
    )


@dataclass(frozen=True)
class AyatConfig:
    assistant_name: str = "AYAT"
    owner_name: str = "Tarik"
    host: str = "127.0.0.1"
    port: int = 8000
    data_dir: Path = field(default_factory=lambda: Path("ayat_runtime/data"))
    db_path: Path = field(default_factory=lambda: Path("ayat_runtime/data/ayat.sqlite3"))
    backup_dir: Path = field(default_factory=lambda: Path("ayat_runtime/data/backups"))
    default_llm_provider: str = "gemini"
    default_llm_model: str = "gemini-2.5-flash"
    local_only_mode: bool = True
    default_tts_provider: str = "piper_urdu"
    default_language_mode: str = "hinglish"
    wake_word_enabled: bool = False
    wake_word_phrase: str = "Hey Ayat"
    vad_threshold: float = 0.5
    vad_min_speech_ms: int = 250
    vad_min_silence_ms: int = 700
    vad_max_speech_s: float = 30.0
    whisper_model_path: Optional[Path] = None
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    piper_executable: str = "piper"
    piper_hinglish_model_path: Optional[Path] = None
    piper_hindi_model_path: Optional[Path] = None
    piper_english_model_path: Optional[Path] = None
    piper_urdu_model_path: Optional[Path] = None
    windows_indian_voice_enabled: bool = True
    ollama_required: bool = False

    @classmethod
    def from_env(cls, env: Optional[Mapping[str, str]] = None) -> "AyatConfig":
        if env is None:
            _load_repo_dotenv()
        src = env if env is not None else os.environ
        data_dir = Path(src.get("AYAT_DATA_DIR", "ayat_runtime/data"))
        db_path = Path(src.get("AYAT_DB_PATH", str(data_dir / "ayat.sqlite3")))
        backup_dir = Path(src.get("AYAT_BACKUP_DIR", str(data_dir / "backups")))

        ok, normalized_lang, _ = validate_spoken_language(src.get("DEFAULT_LANGUAGE_MODE", "hinglish"))
        lang = normalized_lang if ok else "hinglish"

        return cls(
            assistant_name=_resolve_assistant_name(src.get("ASSISTANT_NAME")),
            owner_name=(src.get("OWNER_NAME") or "Tarik").strip() or "Tarik",
            host=src.get("AYAT_HOST", "127.0.0.1").strip() or "127.0.0.1",
            port=int(src.get("AYAT_PORT", "8000")),
            data_dir=data_dir,
            db_path=db_path,
            backup_dir=backup_dir,
            default_llm_provider=(src.get("DEFAULT_LLM_PROVIDER") or "gemini").strip().lower(),
            default_llm_model=(src.get("DEFAULT_LLM_MODEL") or "gemini-2.5-flash").strip(),
            local_only_mode=src.get("AYAT_LOCAL_ONLY_MODE", "true").strip().lower() not in ("0", "false", "no", "off"),
            default_tts_provider=(src.get("DEFAULT_TTS_PROVIDER") or "piper_urdu").strip().lower(),
            default_language_mode=lang,
            wake_word_enabled=src.get("WAKE_WORD_ENABLED", "false").strip().lower() == "true",
            wake_word_phrase=resolve_wake_word_phrase(src.get("WAKE_WORD_PHRASE")),
            whisper_model_path=Path(src["AYAT_WHISPER_MODEL_PATH"]).expanduser() if src.get("AYAT_WHISPER_MODEL_PATH", "").strip() else None,
            whisper_device=(src.get("AYAT_WHISPER_DEVICE") or "cpu").strip().lower(),
            whisper_compute_type=(src.get("AYAT_WHISPER_COMPUTE_TYPE") or "int8").strip().lower(),
            piper_executable=(src.get("AYAT_PIPER_EXECUTABLE") or "piper").strip() or "piper",
            piper_hinglish_model_path=Path(src["AYAT_PIPER_HINGLISH_MODEL_PATH"]).expanduser() if src.get("AYAT_PIPER_HINGLISH_MODEL_PATH", "").strip() else None,
            piper_hindi_model_path=Path(src["AYAT_PIPER_HINDI_MODEL_PATH"]).expanduser() if src.get("AYAT_PIPER_HINDI_MODEL_PATH", "").strip() else None,
            piper_english_model_path=Path(src["AYAT_PIPER_ENGLISH_MODEL_PATH"]).expanduser() if src.get("AYAT_PIPER_ENGLISH_MODEL_PATH", "").strip() else None,
            piper_urdu_model_path=Path(src["AYAT_PIPER_URDU_MODEL_PATH"]).expanduser() if src.get("AYAT_PIPER_URDU_MODEL_PATH", "").strip() else None,
            windows_indian_voice_enabled=src.get("AYAT_WINDOWS_INDIAN_VOICE", "true").strip().lower() not in ("0", "false", "no", "off"),
        )

    def public_summary(self) -> Dict[str, object]:
        """Safe configuration view — guaranteed free of secrets."""
        return {
            "assistantName": self.assistant_name,
            "ownerName": self.owner_name,
            "host": self.host,
            "port": self.port,
            "defaultLlmProvider": self.default_llm_provider,
            "defaultLlmModel": self.default_llm_model,
            "localOnlyMode": self.local_only_mode,
            "defaultTtsProvider": self.default_tts_provider,
            "defaultLanguageMode": self.default_language_mode,
            "wakeWordEnabled": self.wake_word_enabled,
            "wakeWordPhrase": self.wake_word_phrase,
            "localSpeech": {
                "whisperModelConfigured": bool(self.whisper_model_path),
                "whisperDevice": self.whisper_device,
                "whisperComputeType": self.whisper_compute_type,
                "piperExecutableConfigured": bool(self.piper_executable),
                "hinglishVoiceConfigured": bool(self.piper_hinglish_model_path),
                "hindiVoiceConfigured": bool(self.piper_hindi_model_path),
                "englishVoiceConfigured": bool(self.piper_english_model_path),
                "urduVoiceConfigured": bool(self.piper_urdu_model_path),
                "windowsIndianVoiceEnabled": self.windows_indian_voice_enabled,
            },
            "ollamaRequired": False,
        }
