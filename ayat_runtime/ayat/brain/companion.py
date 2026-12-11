"""AYAT Persistent Companion Personality & Emotion State Manager (SQLite-backed)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict

from ayat.db.database import AyatDatabase

VALID_MOODS = ("focused", "warm", "curious", "calm", "alert", "recovering")
VALID_LENGTHS = ("concise", "balanced", "detailed")
VALID_INITIATIVE = ("reactive", "balanced", "proactive")


class CompanionStateService:
    """Persists configurable Jarvis personality sliders & behavioral companion state in SQLite."""

    PRIMARY_ID = "ayat-companion-primary"

    def __init__(self, db: AyatDatabase) -> None:
        self.db = db
        self._ensure_default()

    def _ensure_default(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT OR IGNORE INTO companion_state (
                    id, mood, warmth, confidence, humor, formality, expressiveness,
                    proactivity, response_length, voice_style, speaking_speed, initiative,
                    active_activity, interruption_state, last_interaction_at, updated_at
                ) VALUES (?, 'focused', 78, 82, 42, 36, 68, 60, 'balanced', 'calm_companion', 1.0, 'balanced', 'idle', 'ready', NULL, ?)
                """,
                (self.PRIMARY_ID, now),
            )
            conn.commit()
        finally:
            conn.close()

    def get_state(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM companion_state WHERE id = ?", (self.PRIMARY_ID,)).fetchone()
            if not row:
                self._ensure_default()
                row = conn.execute("SELECT * FROM companion_state WHERE id = ?", (self.PRIMARY_ID,)).fetchone()
            return {
                "mood": row["mood"],
                "warmth": int(row["warmth"]),
                "confidence": int(row["confidence"]),
                "humor": int(row["humor"]),
                "formality": int(row["formality"]),
                "expressiveness": int(row["expressiveness"]),
                "proactivity": int(row["proactivity"]),
                "responseLength": row["response_length"],
                "voiceStyle": row["voice_style"],
                "speakingSpeed": float(row["speaking_speed"]),
                "initiative": row["initiative"],
                "activeActivity": row["active_activity"],
                "interruptionState": row["interruption_state"],
                "lastInteractionAt": row["last_interaction_at"],
                "updatedAt": row["updated_at"],
            }
        finally:
            conn.close()

    def update_state(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        cur = self.get_state()
        clamp = lambda v, lo=0, hi=100: max(lo, min(hi, int(v)))

        mood = str(patch.get("mood", cur["mood"])).strip().lower()
        if mood not in VALID_MOODS:
            mood = cur["mood"]

        resp_len = str(patch.get("responseLength", cur["responseLength"])).strip().lower()
        if resp_len not in VALID_LENGTHS:
            resp_len = cur["responseLength"]

        initiative = str(patch.get("initiative", cur["initiative"])).strip().lower()
        if initiative not in VALID_INITIATIVE:
            initiative = cur["initiative"]

        speaking_speed = max(0.7, min(1.4, float(patch.get("speakingSpeed", cur["speakingSpeed"]))))
        now = datetime.now(timezone.utc).isoformat()

        conn = self.db.connect()
        try:
            conn.execute(
                """
                UPDATE companion_state
                SET mood = ?, warmth = ?, confidence = ?, humor = ?, formality = ?,
                    expressiveness = ?, proactivity = ?, response_length = ?, voice_style = ?,
                    speaking_speed = ?, initiative = ?, active_activity = ?, interruption_state = ?,
                    last_interaction_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    mood,
                    clamp(patch.get("warmth", cur["warmth"])),
                    clamp(patch.get("confidence", cur["confidence"])),
                    clamp(patch.get("humor", cur["humor"])),
                    clamp(patch.get("formality", cur["formality"])),
                    clamp(patch.get("expressiveness", cur["expressiveness"])),
                    clamp(patch.get("proactivity", cur["proactivity"])),
                    resp_len,
                    str(patch.get("voiceStyle", cur["voiceStyle"]))[:40],
                    round(speaking_speed, 2),
                    initiative,
                    str(patch.get("activeActivity", cur["activeActivity"]))[:60],
                    str(patch.get("interruptionState", cur["interruptionState"]))[:40],
                    patch.get("lastInteractionAt", cur["lastInteractionAt"]),
                    now,
                    self.PRIMARY_ID,
                ),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get_state()

    def prompt_directive(self) -> str:
        s = self.get_state()
        return (
            f"Companion behavioral calibration: mood={s['mood']}, warmth={s['warmth']}/100, "
            f"confidence={s['confidence']}/100, humor={s['humor']}/100, formality={s['formality']}/100, "
            f"expressiveness={s['expressiveness']}/100, proactivity={s['proactivity']}/100, "
            f"responseLength={s['responseLength']}, initiative={s['initiative']}. "
            "Be genuinely helpful, grounded, and transparent as an AI companion without claiming human consciousness."
        )
