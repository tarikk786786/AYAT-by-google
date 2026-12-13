"""
Language -> TTS routing (AYAT blueprint §3, §8).

The blueprint fixes the spoken set: Hinglish and Urdu, feminine
Indian/Pakistani-style voices preferred, UI in English. This module is
the one place that rule becomes a routing table, so "which voice speaks
Hindi" is answered in exactly one file:

    Hinglish (hi-IN)  -> Sarvam `simran` (bulbul:v2)   fallback: Piper hi
    Urdu (ur-IN)      -> Azure `ur-IN-GulNeural`      fallback: Piper ur
    Hindi (hi)        -> Sarvam (hi-IN)               fallback: Piper hi
    Indian English    -> Sarvam `divya` / Azure en-IN  fallback: Piper en
    anything else     -> the configured pipeline TTS, unchanged

Every route is a PREFERENCE, not a promise: a provider with no key speaks
nothing, and the pipeline's configured fallback (Piper, then system voice)
is what actually answers. `resolve()` returns candidates in order and the
caller tries `available` ones — the same discipline as the provider
registry. Nothing here imports a provider module; it only names ids, so
asking "who would speak Urdu?" costs nothing at startup.
"""
from __future__ import annotations

# language code -> ordered [(provider_id, voice), ...]
ROUTES: dict[str, tuple[tuple[str, str], ...]] = {
    "hi": (("sarvam", "simran"), ("piper", "")),
    "ur": (("azure_speech", "ur-IN-GulNeural"), ("piper", "")),
    "en-in": (("sarvam", "divya"), ("azure_speech", "en-IN-NeerjaNeural"),
              ("piper", "")),
}

# The AYAT spoken set, for panels/tests that want to display or assert it.
SPOKEN_LANGUAGES = ("hi-IN", "ur-IN")


def _norm(language: str) -> str:
    code = str(language or "").strip().lower().replace("_", "-")
    if code in ("hi-in", "hinglish", "hi"):
        return "hi"
    if code in ("ur-in", "ur-pk", "ur"):
        return "ur"
    if code.startswith("en-in") or code == "en-india":
        return "en-in"
    return code.split("-")[0]


def resolve(language: str) -> list[tuple[str, str]]:
    """Ordered (provider_id, voice) candidates for a language. Empty voice
    means "that provider's configured voice". Unknown languages return []
    so the caller keeps its configured TTS instead of being rerouted."""
    return list(ROUTES.get(_norm(language), ()))
