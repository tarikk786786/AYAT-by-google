"""Local Windows TTS adapter for AYAT's Indian female companion voice.

Uses only Microsoft-signed voices already installed on the machine. AYAT never
downloads voices, never calls a cloud TTS API, and never substitutes a male or
non-Indian voice for the requested language.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

ONECORE_CATEGORY = r"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices"
SAPI_CATEGORY = r"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech\Voices"

# Preferred local Indian female voices, in order.
PREFERRED_ENGLISH_FEMALE = ("heera", "neerja")
PREFERRED_HINDI_FEMALE = ("kalpana", "heera hindi", "swara")


def _com_modules() -> tuple[Any, Any] | tuple[None, None]:
    if os.name != "nt":
        return None, None
    try:
        import pythoncom  # type: ignore[import-not-found]
        import win32com.client  # type: ignore[import-not-found]
    except ImportError:
        return None, None
    return pythoncom, win32com.client


def _token_attr(token: Any, name: str) -> str:
    try:
        return str(token.GetAttribute(name) or "")
    except Exception:  # noqa: BLE001
        return ""


def list_windows_voices() -> List[Dict[str, Any]]:
    pythoncom, win32com_client = _com_modules()
    if pythoncom is None or win32com_client is None:
        return []

    initialized = False
    voices: List[Dict[str, Any]] = []
    seen: set[str] = set()
    try:
        pythoncom.CoInitialize()
        initialized = True
        for category_id, source in ((ONECORE_CATEGORY, "onecore"), (SAPI_CATEGORY, "sapi")):
            try:
                category = win32com_client.Dispatch("SAPI.SpObjectTokenCategory")
                category.SetId(category_id, False)
                tokens = category.EnumerateTokens()
            except Exception:  # noqa: BLE001
                continue
            for index in range(int(tokens.Count)):
                token = tokens.Item(index)
                token_id = str(getattr(token, "Id", "") or "")
                if not token_id or token_id in seen:
                    continue
                seen.add(token_id)
                description = str(token.GetDescription() or "")
                gender = _token_attr(token, "Gender")
                language = _token_attr(token, "Language").lower()
                voices.append(
                    {
                        "id": token_id,
                        "name": description,
                        "gender": gender,
                        "language": language,
                        "source": source,
                        "indianEnglishFemale": _is_indian_english_female(description, gender, language),
                        "indianHindiFemale": _is_indian_hindi_female(description, gender, language),
                    }
                )
    except Exception:  # noqa: BLE001
        return voices
    finally:
        if initialized:
            try:
                pythoncom.CoUninitialize()
            except Exception:  # noqa: BLE001
                pass
    return voices


def _is_indian_english_female(description: str, gender: str, language: str) -> bool:
    text = description.lower()
    female = gender.lower() == "female" or any(name in text for name in PREFERRED_ENGLISH_FEMALE)
    indian = language in {"4009", "en-in"} or "english (india)" in text or "en-in" in text
    preferred = any(name in text for name in PREFERRED_ENGLISH_FEMALE)
    return bool(female and (indian or preferred) and "male" not in gender.lower())


def _is_indian_hindi_female(description: str, gender: str, language: str) -> bool:
    text = description.lower()
    female = gender.lower() == "female" or any(name in text for name in PREFERRED_HINDI_FEMALE)
    hindi = language in {"439", "0439", "hi-in"} or "hindi" in text
    return bool(female and hindi)


def select_indian_female_voice(spoken_language: str, voices: Optional[List[Dict[str, Any]]] = None) -> Optional[Dict[str, Any]]:
    lang = (spoken_language or "").strip().lower()
    catalog = voices if voices is not None else list_windows_voices()
    if lang == "english":
        matches = [voice for voice in catalog if voice.get("indianEnglishFemale")]
        for preferred in PREFERRED_ENGLISH_FEMALE:
            for voice in matches:
                if preferred in str(voice.get("name", "")).lower():
                    return voice
        return matches[0] if matches else None
    if lang in {"hindi", "hinglish"}:
        matches = [voice for voice in catalog if voice.get("indianHindiFemale")]
        return matches[0] if matches else None
    return None


def windows_voice_status() -> Dict[str, Any]:
    voices = list_windows_voices()
    english = select_indian_female_voice("english", voices)
    hindi = select_indian_female_voice("hindi", voices)
    return {
        "provider": "windows_local",
        "available": bool(voices),
        "englishReady": english is not None,
        "hindiReady": hindi is not None,
        "hinglishReady": hindi is not None,
        "englishVoice": english["name"] if english else None,
        "hindiVoice": hindi["name"] if hindi else None,
        "voices": [
            {
                "name": voice["name"],
                "gender": voice["gender"],
                "language": voice["language"],
                "source": voice["source"],
                "indianEnglishFemale": voice["indianEnglishFemale"],
                "indianHindiFemale": voice["indianHindiFemale"],
            }
            for voice in voices
        ],
        "hardwarePlaybackVerified": False,
    }


def synthesize_windows_wav(text: str, spoken_language: str) -> Dict[str, Any]:
    selected = select_indian_female_voice(spoken_language)
    if selected is None:
        if spoken_language.strip().lower() == "english":
            error = "No local Indian female English voice is installed. AYAT will not substitute a US or male voice."
        else:
            error = (
                "No local Indian female Hindi voice is installed. "
                "AYAT will not speak Hindi or Hinglish with an English voice."
            )
        return {"ok": False, "status": "not_configured", "error": error}

    pythoncom, win32com_client = _com_modules()
    if pythoncom is None or win32com_client is None:
        return {"ok": False, "status": "dependency_missing", "error": "Windows speech COM bindings are not available."}

    initialized = False
    output_path: Optional[Path] = None
    try:
        pythoncom.CoInitialize()
        initialized = True
        token = win32com_client.Dispatch("SAPI.SpObjectToken")
        token.SetId(selected["id"], "", False)
        handle = tempfile.NamedTemporaryFile(prefix="ayat-win-tts-", suffix=".wav", delete=False)
        output_path = Path(handle.name)
        handle.close()
        stream = win32com_client.Dispatch("SAPI.SpFileStream")
        stream.Open(str(output_path), 3)
        voice = win32com_client.Dispatch("SAPI.SpVoice")
        voice.Voice = token
        voice.Rate = -1
        voice.AudioOutputStream = stream
        voice.Speak(text)
        stream.Close()
        audio = output_path.read_bytes()
        if len(audio) < 44 or not audio.startswith(b"RIFF"):
            return {"ok": False, "status": "synthesis_failed", "error": "Windows TTS did not produce a valid WAV file."}
        return {
            "ok": True,
            "status": "synthesized",
            "audio": audio,
            "voiceName": selected["name"],
            "voiceId": selected["id"],
            "provider": "windows_local",
            "gender": "female",
            "locale": "en-IN" if spoken_language.strip().lower() == "english" else "hi-IN",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "ok": False,
            "status": "synthesis_failed",
            "error": f"Windows local TTS failed ({type(exc).__name__}).",
        }
    finally:
        if output_path is not None:
            output_path.unlink(missing_ok=True)
        if initialized:
            try:
                pythoncom.CoUninitialize()
            except Exception:  # noqa: BLE001
                pass
