"""AYAT Unified AI Brain & Task Orchestrator — Single Authority Across Voice, Desktop & Web."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ayat.config import AyatConfig, validate_spoken_language
from ayat.db.database import AyatDatabase
from ayat.memory.service import MemoryService
from ayat.security.permissions import redact_secrets
from ayat.tools.registry import ToolRegistry


class AyatBrainOrchestrator:
    """
    Single orchestration authority:
    - Recognizes intent (conversation, memory recall, tool call, task planning)
    - Wraps retrieved memories in prompt-injection-resistant context blocks
    - Tracks persistent background tasks with checkpoints & cancellation
    - Maintains canonical ConversationSession and turn records in SQLite
    """

    def __init__(
        self,
        config: AyatConfig,
        db: AyatDatabase,
        memory: MemoryService,
        tools: ToolRegistry,
    ) -> None:
        self.config = config
        self.db = db
        self.memory = memory
        self.tools = tools

    def ensure_session(self, session_id: str, title: str = "Primary AYAT Thread", language: str = "hinglish") -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT OR IGNORE INTO sessions (id, title, language, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (session_id, title, language, now, now),
            )
            conn.commit()
        finally:
            conn.close()

    def classify_intent(self, user_text: str) -> str:
        lower = user_text.lower()
        if any(k in lower for k in ("remember", "yaad", "یاد", "memory")):
            return "memory_recall"
        if any(k in lower for k in ("task", "plan", "منصوبہ", "workflow", "schedule")):
            return "task_planning"
        if any(k in lower for k in ("browser", "window", "desktop", "click", "open")):
            return "computer_control"
        if any(k in lower for k in ("research", "compare", "audit", "report")):
            return "research"
        return "conversation"

    def assemble_context(self, user_text: str, spoken_language: str = "hinglish") -> Dict[str, Any]:
        ok, norm_lang, _ = validate_spoken_language(spoken_language)
        lang = norm_lang if ok else "hinglish"
        recalled = self.memory.search(user_text, limit=4)
        # Prompt-injection-resistant separation of untrusted retrieved memories
        memory_block = [
            {"id": m["id"], "category": m["category"], "summary": m["summary"], "trustedDataOnly": True}
            for m in recalled
        ]
        return {
            "assistantName": self.config.assistant_name,
            "ownerName": self.config.owner_name,
            "transparentAiDisclosure": True,
            "spokenLanguagePolicy": lang,
            "intent": self.classify_intent(user_text),
            "retrievedMemories": memory_block,
            "availableTools": [t["name"] for t in self.tools.list_tools() if t["enabled"]],
        }

    def record_turn(
        self,
        session_id: str,
        role: str,
        content: str,
        language: str = "hinglish",
        provider_used: Optional[str] = None,
    ) -> Dict[str, Any]:
        self.ensure_session(session_id, language=language)
        msg_id = f"msg-{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        clean = redact_secrets(content)
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO messages (id, session_id, role, content, language, provider_used, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (msg_id, session_id, role, clean, language, provider_used, now),
            )
            conn.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
            conn.commit()
        finally:
            conn.close()
        return {
            "id": msg_id,
            "sessionId": session_id,
            "role": role,
            "content": clean,
            "language": language,
            "providerUsed": provider_used,
            "timestamp": now,
        }

    def create_task(self, title: str, objective: str, assigned_agent: str = "AYAT Orchestrator") -> Dict[str, Any]:
        task_id = f"task-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        logs = [f"{now}: Task queued by {assigned_agent}"]
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO tasks (id, title, objective, state, progress, checkpoint, assigned_agent, logs_json, created_at, updated_at)
                VALUES (?, ?, ?, 'queued', 0, 'Checkpoint 0/4 · Queued', ?, ?, ?, ?)
                """,
                (task_id, title.strip(), objective.strip(), assigned_agent, json.dumps(logs), now, now),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get_task(task_id) or {"id": task_id}

    def update_task_checkpoint(
        self,
        task_id: str,
        *,
        state: Optional[str] = None,
        progress: Optional[int] = None,
        checkpoint: Optional[str] = None,
        log_entry: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        existing = self.get_task(task_id)
        if not existing:
            return None
        new_state = state or str(existing["state"])
        new_progress = max(0, min(100, int(progress if progress is not None else existing["progress"])))
        new_checkpoint = checkpoint if checkpoint is not None else str(existing["checkpoint"])
        logs: List[str] = list(existing["logs"])
        if log_entry:
            logs.append(f"{datetime.now(timezone.utc).isoformat()}: {redact_secrets(log_entry)}")

        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                UPDATE tasks
                SET state = ?, progress = ?, checkpoint = ?, logs_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_state, new_progress, new_checkpoint, json.dumps(logs), now, task_id),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get_task(task_id)

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if not row:
                return None
            return {
                "id": row["id"],
                "title": row["title"],
                "objective": row["objective"],
                "state": row["state"],
                "progress": row["progress"],
                "checkpoint": row["checkpoint"],
                "assignedAgent": row["assigned_agent"],
                "logs": json.loads(row["logs_json"] or "[]"),
                "updatedAt": row["updated_at"],
            }
        finally:
            conn.close()
