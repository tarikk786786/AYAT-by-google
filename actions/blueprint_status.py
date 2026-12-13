"""
Blueprint status — what THIS build implements of the AYAT specification.

Answers honestly from core/blueprint.py (counts), the provider registry
(which TTS/STT/LLM providers exist and load), and the config (autonomy
level, barge-in, wake word). Nothing here is measured live; a provider
that is not configured says so. This is the tool behind dashboard
UI-001's "every control works or is honestly marked blocked" — the
status surface itself must not fake a green light.
"""
from __future__ import annotations

_HANDLER_PLACEHOLDER = None  # replaced by `handler` in TOOL below


def run(parameters: dict, player=None, speak=None, response=None,
        session_memory=None) -> str:
    lines = []
    try:
        from core import blueprint
        s = blueprint.summary()
        lines.append(
            f"Blueprint: {s['requirements']} functional requirements, "
            f"{s['acceptance_items']} acceptance items.")
        for status, count in sorted(s["by_status"].items()):
            lines.append(f"  {status}: {count}")
        designed = [i for i, st, _ in blueprint.ACCEPTANCE if st == "designed"]
        if designed:
            lines.append("Designed (needs physical/hardware evidence): "
                         + ", ".join(designed))
    except Exception as e:
        lines.append(f"Blueprint registry unavailable: {type(e).__name__}")

    try:
        from core.orin import autonomy_level, RISK_NAMES
        level = autonomy_level()
        lines.append(f"ORIN autonomy: L{level} ({RISK_NAMES.get(level, '?')}); "
                     "L3 actions always need fresh approval.")
    except Exception:
        pass

    try:
        from memory.config_manager import get_barge_in_config, \
            get_wake_word_enabled, get_provider_mode
        barge = get_barge_in_config()
        lines.append(
            f"Barge-in: {'on' if barge.get('enabled') else 'off'} "
            f"(threshold {barge.get('threshold')}, "
            f"min frames {barge.get('min_frames')}); "
            f"wake word: {'on' if get_wake_word_enabled() else 'off'}; "
            f"conversation engine: {get_provider_mode()}.")
    except Exception:
        pass

    try:
        from providers import registry
        for kind in ("tts", "stt", "llm"):
            decls = registry.discover(kind)
            names = []
            for d in decls:
                mark = "" if d.get("_available", True) else " (deps missing)"
                names.append(f"{d.get('label', d.get('id'))}{mark}")
            if names:
                lines.append(f"{kind.upper()} providers: " + ", ".join(names))
        for mod, why in sorted(registry.failures().items()):
            lines.append(f"  {mod} did not load: {why}")
    except Exception:
        pass

    return "\n".join(lines) or "No status available."


# Action-loader contract (core/action_loader.py): the handler must be
# callable and present in TOOL, or the action is rejected at discovery.
TOOL = {
    "name": "blueprint_status",
    "description": (
        "Report what the AYAT blueprint specifies versus what this build "
        "implements: requirement/acceptance counts, provider availability, "
        "autonomy and barge-in settings. Use when asked what capabilities "
        "exist, what is still designed/blocked, or for a system health "
        "summary against the blueprint. Does not change anything."
    ),
    "parameters": {"type": "OBJECT", "properties": {}},
    "handler": run,
}
