"""Companion reply language policy for AYAT's Hinglish and Urdu contract."""

from __future__ import annotations

import re

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_HINDI_GREETING = re.compile(r"(namaskar|namaste|namaskaar)", re.IGNORECASE)


def companion_reply_policy_violation(reply: str, language: str, user_text: str = "") -> str | None:
    """Return a policy reason when a companion reply leaves the requested language contract."""
    text = (reply or "").strip()
    if not text:
        return "empty_reply"

    lang = (language or "hinglish").strip().lower()
    if lang not in ("hinglish", "urdu"):
        return None

    if _DEVANAGARI.search(text):
        return "devanagari_outside_hinglish_urdu_contract"

    user_mentioned_hindi_greeting = bool(_HINDI_GREETING.search(user_text or ""))
    if lang == "hinglish" and _HINDI_GREETING.search(text) and not user_mentioned_hindi_greeting:
        return "hindi_greeting_outside_hinglish_contract"

    return None


def language_correction_instruction(language: str, reason: str) -> str:
    lang = (language or "hinglish").strip().lower()
    if lang == "urdu":
        target = "Reply in natural Urdu script, or Roman Urdu if the user wrote in Roman Urdu."
    else:
        target = (
            "Reply in natural Hinglish using Latin script only. "
            "Use Assalamu alaikum or a short Hinglish welcome when a greeting is needed."
        )
    return (
        f"The previous draft violated AYAT language policy ({reason}). "
        f"{target} Do not use Devanagari. Do not suggest Namaskar or Namaste. "
        "Do not mention this correction. Stay transparent that you are an AI companion."
    )
