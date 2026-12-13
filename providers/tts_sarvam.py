"""
Sarvam speech synthesis — the Hinglish/Urdu voice (AYAT blueprint §8).

WHY THIS FILE EXISTS
    The blueprint's spoken languages are Hinglish and Urdu, with a feminine
    Indian/Pakistani-style voice preferred. The providers already here cover
    the rest of what this assistant does: Piper speaks any language somebody
    has recorded a voice for and runs locally, the system voice is the floor
    that needs no download, and ElevenLabs speaks everything beautifully for
    the price of a key, a connection and a per-character bill.

    Sarvam is built for Indian languages. Its `bulbul` family is trained on
    them, which is the difference between a Hindi sentence read with an
    English accent and one read as Hindi. For the languages this project
    actually speaks, that is the whole decision.

THE HONEST TRADE, STATED PLAINLY
    It costs a key and a connection, and it is not free forever — the free
    tier carries credits and rate limits, and when they run out the calls
    start refusing. So this is a CHOICE in the panel, never a default: Piper
    stays the local voice that works with the network unplugged, and this
    file's probe() says "key works, choose a voice" rather than pretending
    ready. Nothing here is invoked unless the owner selected it (blueprint
    COST-01: no paid provider without explicit opt-in).

THE PROTOCOL, AND WHY IT LOOKS DIFFERENT FROM ELEVENLABS
    Sarvam's REST TTS is blocking: one POST returns one finished clip. There
    is no streaming endpoint to slice PCM out of on the way through. That
    costs a little first-audio latency against ElevenLabs, and buys a much
    simpler contract: the whole sentence is synthesised, decoded, resampled
    to the speaker's 24 kHz, and cut into the 50 ms slices the interrupt path
    already understands.

    The response is base64 WAV (PCM16 mono). Decoding needs no package —
    `audio.wav_to_pcm` is standard library — which is one reason this file
    can stay small where ElevenLabs needed a PyAV fallback.

NO LANGUAGE PARAMETER IS MADE UP HERE
    Sarvam takes an explicit `language` code, and inventing one from the
    text would mean a language detector guessing at Hinglish. So the caller
    passes the language it already knows — the code Whisper reported for
    what the user said — through `speak(text, voice, language=...)`, exactly
    as Piper follows it. When nothing is known, the configured language is
    used, and the panel's TEST button is where that gets checked by ear.
    Hinglish is a style, not an ISO code: Sarvam accepts e.g. `hi-IN` for the
    code-switched register, and that is the default here.
"""
from __future__ import annotations

import asyncio
import base64
import json
import re
from importlib.util import find_spec
from typing import AsyncIterator

from . import audio
from .base import DEFAULT_CAPS, Field

API = "https://api.sarvam.ai/text-to-speech"

# The bulbul family, cheapest-and-quickest first. `bulbul:v2` is the current
# generally-available model; the older `bulbul:v1` remains on many accounts.
# Latency first, as everywhere in this folder: this is a conversation.
MODELS = ("bulbul:v2", "bulbul:v1")
DEFAULT_MODEL = MODELS[0]

# Sarvam answers at one of a small set of sample rates; 22050 is what its
# Indian-language voices ship at. The clip is resampled to the speaker rate
# either way, so this only names what we ASK for.
SAMPLE_RATE = 22050

# Language codes Sarvam documents for TTS. `hi-IN` carries Hinglish — Hindi
# grammar with the English technical vocabulary kept in Latin script, which
# is how the owner actually speaks. Urdu is `ur-IN`.
LANGUAGES = ("hi-IN", "ur-IN", "en-IN", "bn-IN", "ta-IN", "te-IN", "mr-IN",
             "gu-IN", "kn-IN", "ml-IN", "od-IN", "pa-IN")

DEFAULT_LANGUAGE = "hi-IN"

# Feminine Indian voices, named as Sarvam lists them on a typical account.
# The full list is read from the API by voices() when a key is present; these
# defaults only fill the dropdown before that call has ever succeeded. Voice
# availability varies by account and tier — probe() never claims a voice it
# has not heard back about.
DEFAULT_VOICES = ("simran", "divya", "priya", "kavita", "ananya")

_VOICE_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{1,63}$", re.IGNORECASE)


def _sentences(text: str) -> list[str]:
    """Sentence-sized pieces, on the same punctuation rules tts_system uses.

    Synthesising a whole answer before the first word plays is the difference
    between an assistant that answers and one that pauses, and the cost of
    splitting is nothing here because the API is per-call anyway.
    """
    text = " ".join(str(text or "").split())
    if not text:
        return []
    parts = re.split(r"(?<=[.!?।؟])\s+", text)
    return [p.strip() for p in parts if p.strip()] or [text]


def _message(body: str) -> str:
    """The sentence out of a Sarvam error, which nests under a few keys."""
    try:
        obj = json.loads(body)
        for key in ("message", "error_message", "detail", "error"):
            val = obj.get(key)
            if isinstance(val, dict):
                val = val.get("message") or val.get("detail") or ""
            if val:
                return " ".join(str(val).split())[:200]
        return " ".join(str(obj).split())[:200]
    except Exception:
        return " ".join((body or "").split())[:200]


def _decode(data: bytes) -> bytes:
    """One Sarvam clip -> 24 kHz mono PCM16, the speaker's format.

    Standard library only: the payload is base64 WAV, and `audio.wav_to_pcm`
    already handles the rate and channel juggling every other engine here
    needs.
    """
    try:
        obj = json.loads(data)
    except Exception as exc:
        raise RuntimeError("Sarvam answered with something that is not JSON") from exc
    encoded = obj.get("audios") or obj.get("audio") or []
    if isinstance(encoded, str):
        encoded = [encoded]
    out = []
    for piece in encoded:
        if not piece:
            continue
        try:
            wav = base64.b64decode(piece)
        except Exception as exc:
            raise RuntimeError("Sarvam audio was not valid base64") from exc
        out.append(audio.wav_to_pcm(wav, audio.SPEAKER_RATE))
    return b"".join(out)


class SarvamTTS:
    def __init__(self, cfg: dict):
        self.key = (cfg.get("api_key") or "").strip()
        self.voice = (cfg.get("voice") or "").strip()
        self.model = (cfg.get("model") or DEFAULT_MODEL).strip()
        self.language = (cfg.get("language") or DEFAULT_LANGUAGE).strip() \
            or DEFAULT_LANGUAGE
        self.speed = _num(cfg.get("speed"), 1.0)
        self.caps = dict(DEFAULT_CAPS)
        self.caps["audio_out"] = True
        self.base = API
        self.last_voice = ""

    # -- requests -------------------------------------------------------------
    def _headers(self) -> dict:
        return {"api-subscription-key": self.key,
                "Content-Type": "application/json"}

    def _payload(self, text: str, language: str) -> dict:
        return {
            "inputs": [text],
            "target_language_code": language or self.language,
            "speaker": self.voice,
            "model": self.model,
            "speech_sample_rate": SAMPLE_RATE,
            "enable_preprocessing": True,
        }

    async def speak(self, text: str, voice: str = "",
                    language: str = "") -> AsyncIterator[bytes]:
        import httpx

        if voice:
            self.voice = voice
        if not self.key:
            raise RuntimeError("no Sarvam API key is set")
        if not self.voice:
            raise RuntimeError("no Sarvam voice is chosen")
        text = (text or "").strip()
        if not text:
            return
        self.last_voice = self.voice

        async with httpx.AsyncClient(timeout=60.0) as cl:
            for sentence in _sentences(text):
                r = await cl.post(self.base, headers=self._headers(),
                                  json=self._payload(sentence, language))
                if r.status_code >= 400:
                    detail = _message(r.text)
                    if r.status_code in (401, 403):
                        raise RuntimeError(
                            f"Sarvam refused the key ({r.status_code}){': ' + detail if detail else ''}")
                    raise RuntimeError(f"Sarvam {r.status_code}: {detail}")
                pcm = await asyncio.to_thread(_decode, r.content)
                for piece in audio.chunk(pcm):
                    yield piece

    # -- for the panel --------------------------------------------------------
    def voices(self) -> list[tuple[str, str]]:
        """(id, label) for every voice the account can use. Falls back to the
        built-in defaults rather than an empty list when the call fails, so
        the panel still offers something to choose and TEST can arbitrate."""
        import httpx
        try:
            with httpx.Client(timeout=15.0) as cl:
                r = cl.get(f"{API}/voices", headers=self._headers())
            if r.status_code >= 400:
                return [(v, v) for v in DEFAULT_VOICES]
            obj = r.json()
            rows = []
            for v in obj.get("voices") or obj.get("speakers") or []:
                if isinstance(v, dict):
                    vid = str(v.get("id") or v.get("speaker_id") or "").strip()
                    name = str(v.get("name") or vid).strip()
                    gender = str(v.get("gender") or "").strip()
                    label = f"{name}" + (f" ({gender})" if gender else "")
                else:
                    vid, label = str(v).strip(), str(v)
                if vid:
                    rows.append((vid, label))
            return rows or [(v, v) for v in DEFAULT_VOICES]
        except Exception:
            return [(v, v) for v in DEFAULT_VOICES]

    def probe(self) -> tuple[bool, str]:
        if not self.key:
            return False, "No Sarvam API key set."
        if not self.voice:
            return False, ("Key present. Choose a voice — Hinglish (hi-IN) "
                           "with a feminine Indian voice is the AYAT default.")
        # One tiny synthesis is the only proof that counts: a key can be
        # syntactically present and still be refused, out of credits, or
        # attached to a plan with no TTS. probe() must not claim "ready" on
        # less than that, or the panel lies in exactly the way this project's
        # own rules forbid.
        import httpx
        try:
            with httpx.Client(timeout=20.0) as cl:
                r = cl.post(self.base, headers=self._headers(),
                            json=self._payload("Namaste.", ""))
        except Exception as e:
            return False, f"Could not reach Sarvam: {type(e).__name__}: {str(e)[:100]}"
        if r.status_code >= 400:
            detail = _message(r.text)
            if r.status_code in (401, 403):
                return False, f"The key was refused ({r.status_code}).{(' ' + detail) if detail else ''}"
            return False, f"Sarvam answered {r.status_code}: {detail}"
        if not _decode(r.content):
            return False, "Sarvam answered but returned no audio."
        return True, (f"Ready: {self.voice} on {self.model}, "
                      f"{self.language} (Hinglish/Urdu set).")


def _num(value, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _make(cfg: dict) -> SarvamTTS:
    return SarvamTTS(cfg)


PROVIDER = {
    "id": "sarvam",
    "kind": "tts",
    "label": "Sarvam",
    "hint": "Hinglish/Urdu voices trained for Indian languages — needs a key and a connection",
    "requires": ("httpx",),
    "catalog": (
        {"id": "sarvam", "label": "Sarvam",
         "note": "cloud · Hinglish and Urdu spoken natively", "local": False,
         "values": {}},
    ),
    "needs": (
        Field("api_key", "API key", kind="secret",
              hint="Sarvam console -> API keys"),
        Field("voice", "Voice", kind="choice", choices=(),
              hint="Press LIST to read the voices on your account. "
                   "AYAT default: a feminine Indian voice (simran)."),
        Field("model", "Model", kind="choice", choices=MODELS,
              default=DEFAULT_MODEL, required=False,
              hint="bulbul:v2 is the current model"),
        Field("language", "Language", kind="choice", choices=LANGUAGES,
              default=DEFAULT_LANGUAGE, required=False,
              hint="hi-IN carries Hinglish code-switching; ur-IN is Urdu"),
        Field("speed", "Speed", kind="number", default=1.0,
              required=False, advanced=True, hint="1.0 = normal"),
    ),
    "caps": {"audio_out": True},
    "factory": _make,
}


def available() -> bool:
    return find_spec("httpx") is not None
