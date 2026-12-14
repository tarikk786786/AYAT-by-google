"""Optional file-based signal bus for ai-visualizer & barehands compatibility.

When AYAT_SIGNAL_BUS_DIR is set (e.g., pointing to ../backtalk), writes
`.voice_state` (`idle|listening|thinking|speaking`) so external visualizers
like ai-visualizer and barehands stay synchronized with AYAT's voice pipeline.
"""

from __future__ import annotations

import os
from pathlib import Path

_STATE_MAP = {
    "idle": "idle",
    "listening": "listening",
    "thinking": "thinking",
    "speaking": "speaking",
    "interrupting": "listening",
    "executing": "thinking",
    "completed": "idle",
    "recovering": "idle",
    "error": "idle",
    "offline": "idle",
    "reconnecting": "idle",
}


def publish_voice_state(state: str, bus_dir: str | None = None) -> bool:
    """Write mapped visualizer state to `.voice_state` when signal bus is enabled."""
    target_dir = (bus_dir if bus_dir is not None else os.environ.get("AYAT_SIGNAL_BUS_DIR", "")).strip()
    if not target_dir or target_dir.lower() in {"off", "none", "0", "false"}:
        return False
    mapped = _STATE_MAP.get(str(state).strip().lower(), "idle")
    try:
        root = Path(target_dir).expanduser()
        if not root.exists():
            return False
        tmp = root / ".voice_state.tmp"
        dst = root / ".voice_state"
        tmp.write_text(mapped, encoding="utf-8")
        tmp.replace(dst)
        return True
    except OSError:
        return False
