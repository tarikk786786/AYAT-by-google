"""
core/branding.py — AYAT branding, one source for every surface.

The owner directive: name AYAT (not JARVIS), "Made by Tarik" credit,
sweet loving Indian girlfriend persona, feminine Hinglish/Urdu voice.
Every GUI string, window title, dashboard page, log prefix and prompt
identity should read from here so the surfaces can never drift apart
again — the same discipline gui/theme.py already uses for APP_VERSION.

This module is deliberately dependency-free (no Qt, no config read at
import) so main.py, gui/*, dashboard/* and core/* can all import it
safely on any thread.
"""
from __future__ import annotations

APP_NAME = "AYAT"
APP_UPPER = "AYAT"
CREATOR = "Tarik"
BRAND_LINE = "Made by Tarik"
BRAND_UPPER = "MADE BY TARIK"
TAGLINE = "Made by Tarik — with love, for Tarik"
SUBTITLE = "PERSONAL AI · MADE BY TARIK"
DEFAULT_ASSISTANT_NAME = APP_NAME

# Feminine Live voice for AYAT (Kore/Aoede are the feminine prebuilts).
DEFAULT_LIVE_VOICE = "Kore"

# Log prefix used across main.py instead of the old [JARVIS] tag.
LOG_TAG = "[AYAT]"

__all__ = [
    "APP_NAME", "APP_UPPER", "CREATOR", "BRAND_LINE", "BRAND_UPPER",
    "TAGLINE", "SUBTITLE", "DEFAULT_ASSISTANT_NAME", "DEFAULT_LIVE_VOICE",
    "LOG_TAG",
]
