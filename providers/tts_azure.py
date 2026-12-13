"""
Azure AI Speech — the hosted neural voice, including Urdu (blueprint §8).

WHY THIS FILE EXISTS
    Sarvam covers Hinglish natively. Urdu is the other spoken language the
    blueprint requires, and the strongest freely-available neural Urdu voice
    on a mainstream platform is Azure's `ur-IN-GulNeural` (and its siblings).
    Azure also carries the standard neural voices for every other language
    this assistant speaks, so one key covers both the AYAT pair and the rest.

    It sits beside ElevenLabs in the panel for the same reason Sarvam does:
    a CHOICE, off by default, paid per character beyond the free tier's
    monthly allotment. Nothing here runs unless the owner configured a key
    and region and selected this provider (blueprint COST-01).

THE PROTOCOL
    `POST https://{region}.tts.speech.microsoft.com/cce/api/v1.1/texttospeech`
    with `Ocp-Apim-Subscription-Key` and a `0xedeadd10` SSML envelope. The
    answer is raw PCM when `outputFormat=raw-24khz-16bit-mono-pcm` is asked
    for — exactly the speaker's format, so first audio plays with no decode
    step, the same trick ElevenLabs' PCM path plays. SSML is built here, not
    passed through from anywhere: the text is XML-escaped, and the voice and
    language come from validated config, never from model output.

LANGUAGE, AGAIN WITHOUT GUESSING
    The voice names its language. `ur-IN-GulNeural` speaks Urdu; picking a
    Hindi voice for a Hindi sentence is the caller's job, and the pipeline
    already knows the language Whisper reported. So `speak()` accepts a
    `language=` and, when a voice for that language is configured, uses it;
    otherwise the configured voice speaks and says so. No detector, no guess.

REGIONS ARE NAMES, NOT SECRETS
    Region (`india-central`, `eastus`, …) is stored in plain config next to
    the key reference. The key itself lives in `config/api_keys.json` through
    `memory/config_manager.py` like every other secret here — gitignored,
    masked in the panel, never logged.
"""
from __future__ import annotations

import asyncio
import json
import re
from importlib.util import find_spec
from typing import AsyncIterator
from xml.sax.saxutils import escape as _xml_escape

from . import audio
from .base import DEFAULT_CAPS, Field

# The neural voices AYAT reaches for first: Urdu and Indian English lead,
# because those plus Hinglish (Sarvam's hi-IN) are the spoken set. The full
# account list comes from voices() when a key is present.
DEFAULT_VOICES = (
    "ur-IN-GulNeural",        # Urdu (Indian), feminine — the AYAT Urdu voice
    "ur-PK-UzmaNeural",       # Urdu (Pakistan), feminine
    "en-IN-NeerjaNeural",     # Indian English, feminine
    "en-IN-PrabhatNeural",    # Indian English, masculine
    "hi-IN-SwaraNeural",      # Hindi, feminine
    "hi-IN-MadhurNeural",     # Hindi, masculine
)
DEFAULT_VOICE = DEFAULT_VOICES[0]

OUTPUT_FORMAT = "raw-24khz-16bit-mono-pcm"

_VOICE_RE = re.compile(r"^[A-Za-z]{2,3}-[A-Za-z]{2}-[A-Za-z0-9]+Neural$")


def _language_of(voice: str) -> str:
    """`ur-IN-GulNeural` -> `ur`, `en-IN-NeerjaNeural` -> `en`. '' if odd."""
    m = re.match(r"^([A-Za-z]{2,3})-", voice or "")
    return m.group(1).lower() if m else ""


def _sentences(text: str) -> list[str]:
    text = " ".join(str(text or "").split())
    if not text:
        return []
    parts = re.split(r"(?<=[.!?।؟])\s+", text)
    return [p.strip() for p in parts if p.strip()] or [text]


def _message(body: str) -> str:
    try:
        obj = json.loads(body)
        msg = obj.get("error") or obj.get("message") or obj.get("detail") or ""
        if isinstance(msg, dict):
            msg = msg.get("message") or msg.get("code") or ""
        return " ".join(str(msg).split())[:200] or " ".join(str(obj).split())[:200]
    except Exception:
        return " ".join((body or "").split())[:200]


def _ssml(text: str, voice: str, rate: float = 1.0) -> str:
    lang = voice.split("-")[0] + "-" + voice.split("-")[1] \
        if voice.count("-") >= 2 else "en-US"
    return (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' "
        f"xml:lang='{lang}'><voice name='{voice}'>"
        f"<prosody rate='{rate:.2f}'>{_xml_escape(text)}</prosody>"
        "</voice></speak>"
    )


class AzureTTS:
    def __init__(self, cfg: dict):
        self.key = (cfg.get("api_key") or "").strip()
        self.region = (cfg.get("region") or "").strip()
        self.voice = (cfg.get("voice") or DEFAULT_VOICE).strip() or DEFAULT_VOICE
        self.speed = _num(cfg.get("speed"), 1.0)
        self.caps = dict(DEFAULT_CAPS)
        self.caps["audio_out"] = True
        self.last_voice = ""
        # Optional per-language voice overrides: {"ur": "ur-IN-GulNeural"},
        # so following the conversation's language picks a voice that speaks
        # it instead of reading Urdu with an English mouth.
        self._by_language: dict[str, str] = {}
        raw = cfg.get("language_voices") or {}
        if isinstance(raw, dict):
            for code, voice in raw.items():
                voice = str(voice or "").strip()
                if voice and _VOICE_RE.match(voice):
                    self._by_language[str(code).split("-")[0].lower()] = voice

    # -- requests -------------------------------------------------------------
    @property
    def _url(self) -> str:
        return (f"https://{self.region}.tts.speech.microsoft.com"
                "/cce/api/v1.1/texttospeech")

    def _headers(self) -> dict:
        return {
            "Ocp-Apim-Subscription-Key": self.key,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": OUTPUT_FORMAT,
            "User-Agent": "AYAT/Mark-LVIII",
        }

    def _pick(self, language: str) -> str:
        if language:
            code = language.split("-")[0].split("_")[0].lower()
            picked = self._by_language.get(code)
            if picked:
                return picked
            if _language_of(self.voice) == code:
                return self.voice
        return self.voice

    async def speak(self, text: str, voice: str = "",
                    language: str = "") -> AsyncIterator[bytes]:
        import httpx

        chosen = voice or self._pick(language)
        if not self.key:
            raise RuntimeError("no Azure Speech key is set")
        if not self.region:
            raise RuntimeError("no Azure Speech region is set")
        if not _VOICE_RE.match(chosen or ""):
            raise RuntimeError(f"Azure voice {chosen!r} is not a neural voice name")
        text = (text or "").strip()
        if not text:
            return
        self.last_voice = chosen

        async with httpx.AsyncClient(timeout=60.0) as cl:
            for sentence in _sentences(text):
                r = await cl.post(
                    self._url, headers=self._headers(),
                    content=_ssml(sentence, chosen, self.speed).encode("utf-8"))
                if r.status_code >= 400:
                    detail = _message(r.text)
                    if r.status_code in (401, 403):
                        raise RuntimeError(
                            f"Azure refused the key ({r.status_code}){': ' + detail if detail else ''} "
                            f"— check the key and region ({self.region})")
                    raise RuntimeError(f"Azure {r.status_code}: {detail}")
                # raw-24khz PCM is already the speaker's format; slice it for
                # the interrupt path exactly as the other providers do.
                for piece in audio.chunk(r.content):
                    yield piece

    # -- for the panel --------------------------------------------------------
    def voices(self) -> list[tuple[str, str]]:
        """(id, label): the AYAT defaults, plus whatever the account's region
        endpoint lists when it answers. An empty/erroring list endpoint never
        hides the defaults — they are usable on every region."""
        import httpx
        rows: list[tuple[str, str]] = [(v, v) for v in DEFAULT_VOICES]
        if not (self.key and self.region):
            return rows
        try:
            url = (f"https://{self.region}.tts.speech.microsoft.com"
                   "/capi/tts/v1/voices")
            with httpx.Client(timeout=15.0) as cl:
                r = cl.get(url, headers={"Ocp-Apim-Subscription-Key": self.key})
            if r.status_code >= 400:
                return rows
            seen = {v for v, _ in rows}
            for v in r.json() or []:
                if isinstance(v, dict):
                    vid = str(v.get("ShortName") or v.get("Name") or "").strip()
                    loc = str(v.get("Locale") or "").strip()
                    label = vid + (f"   ({loc})" if loc else "")
                else:
                    vid, label = str(v).strip(), str(v)
                if vid and vid not in seen:
                    seen.add(vid)
                    rows.append((vid, label))
        except Exception:
            pass
        return rows

    def probe(self) -> tuple[bool, str]:
        if not self.key:
            return False, "No Azure Speech key set."
        if not self.region:
            return False, ("Key present. Set the region (e.g. india-central) "
                           "— it is in the Azure portal's resource page.")
        import httpx
        try:
            with httpx.Client(timeout=20.0) as cl:
                r = cl.post(self._url, headers=self._headers(),
                            content=_ssml("Namaste.", self.voice,
                                          self.speed).encode("utf-8"))
        except Exception as e:
            return False, f"Could not reach Azure: {type(e).__name__}: {str(e)[:100]}"
        if r.status_code >= 400:
            detail = _message(r.text)
            if r.status_code in (401, 403):
                return False, (f"The key or region was refused ({r.status_code})"
                               f"{': ' + detail if detail else ''}")
            return False, f"Azure answered {r.status_code}: {detail}"
        if not r.content:
            return False, "Azure answered but returned no audio."
        return True, (f"Ready: {self.voice} in {self.region} "
                      f"({len(r.content)} bytes of speech).")


def _num(value, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _make(cfg: dict) -> AzureTTS:
    return AzureTTS(cfg)


PROVIDER = {
    "id": "azure_speech",
    "kind": "tts",
    "label": "Azure Speech",
    "hint": "Hosted neural voices incl. Urdu (ur-IN-GulNeural) — key + region, free tier allotment",
    "requires": ("httpx",),
    "catalog": (
        {"id": "azure_speech", "label": "Azure Speech",
         "note": "cloud · neural voices incl. Urdu/Hindi names", "local": False,
         "values": {}},
    ),
    "needs": (
        Field("region", "Region",
              hint="Speech resource region, e.g. india-central or eastus"),
        Field("api_key", "API key", kind="secret",
              hint="Azure portal -> Speech resource -> Keys and Endpoint"),
        Field("voice", "Voice", kind="choice", choices=DEFAULT_VOICES,
              default=DEFAULT_VOICE, required=False,
              hint="AYAT default: ur-IN-GulNeural (Urdu). Press LIST for the full account list."),
        Field("speed", "Speed", kind="number", default=1.0,
              required=False, advanced=True, hint="1.0 = normal"),
    ),
    "caps": {"audio_out": True},
    "factory": _make,
}


def available() -> bool:
    return find_spec("httpx") is not None
