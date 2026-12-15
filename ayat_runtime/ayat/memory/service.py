"""AYAT Memory Service — Consent-Based, Provenance-Tracked, Secret-Excluding SQLite FTS5 Store."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import contains_secret, redact_secrets

VALID_CATEGORIES = ("preference", "fact", "project", "relationship", "routine", "episodic", "task")


class MemoryService:
    def __init__(self, db: AyatDatabase) -> None:
        self.db = db

    def add_memory(
        self,
        category: str,
        summary: str,
        provenance: str,
        confidence: float = 0.92,
        consent_granted: bool = True,
        scope: str = "personal",
        sensitivity: str = "standard",
        retention_days: Optional[int] = None,
        project_id: Optional[str] = None,
    ) -> Dict[str, object]:
        if not consent_granted:
            raise PermissionError("Cannot store durable memory without explicit user consent.")
        if contains_secret(summary) or contains_secret(provenance):
            raise ValueError("Memory rejected: secrets, API keys, and credentials are strictly excluded from memory.")
        clean_cat = category if category in VALID_CATEGORIES else "fact"
        clean_summary = redact_secrets(summary.strip())
        clean_provenance = redact_secrets(provenance.strip()) or "User confirmation"
        if not clean_summary:
            raise ValueError("Memory summary cannot be empty.")

        now = datetime.now(timezone.utc).isoformat()
        mem_id = f"mem-{uuid.uuid4().hex[:10]}"
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO memories (
                    id, category, summary, provenance, confidence, consent_granted,
                    scope, sensitivity, retention_days, project_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mem_id,
                    clean_cat,
                    clean_summary,
                    clean_provenance,
                    max(0.0, min(1.0, float(confidence))),
                    1,
                    scope,
                    sensitivity,
                    retention_days,
                    project_id,
                    now,
                    now,
                ),
            )
            conn.execute(
                "INSERT INTO memories_fts (id, category, summary, provenance) VALUES (?, ?, ?, ?)",
                (mem_id, clean_cat, clean_summary, clean_provenance),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get_memory(mem_id) or {"id": mem_id}

    def get_memory(self, mem_id: str) -> Optional[Dict[str, object]]:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM memories WHERE id = ?", (mem_id,)).fetchone()
            return self._row_to_dict(row) if row else None
        finally:
            conn.close()

    def list_memories(self, limit: int = 100, project_id: Optional[str] = None) -> List[Dict[str, object]]:
        conn = self.db.connect()
        try:
            if project_id is not None:
                rows = conn.execute(
                    "SELECT * FROM memories WHERE project_id = ? ORDER BY updated_at DESC LIMIT ?",
                    (project_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM memories ORDER BY updated_at DESC LIMIT ?", (limit,)
                ).fetchall()
            return [self._row_to_dict(r) for r in rows]
        finally:
            conn.close()

    def search(
        self,
        query: str,
        limit: int = 20,
        project_id: Optional[str] = None,
    ) -> List[Dict[str, object]]:
        """Searches memories via SQLite FTS5 (Unicode61) with tokenized multi-word & Arabic/Urdu fallback."""
        q = query.strip()
        if not q:
            return self.list_memories(limit=limit, project_id=project_id)

        tokens = [tok.replace('"', '""') for tok in q.split() if tok.strip()]
        conn = self.db.connect()
        try:
            rows = []
            # 1. Try tokenized Fts5 AND query across all terms (handles non-adjacent words cleanly)
            if tokens:
                fts_and = " ".join(f'"{t}"' for t in tokens)
                try:
                    rows = conn.execute(
                        """
                        SELECT m.* FROM memories m
                        JOIN memories_fts f ON m.id = f.id
                        WHERE memories_fts MATCH ?
                        AND (? IS NULL OR m.project_id = ?)
                        ORDER BY m.confidence DESC, m.updated_at DESC
                        LIMIT ?
                        """,
                        (fts_and, project_id, project_id, limit),
                    ).fetchall()
                except Exception:  # noqa: BLE001
                    rows = []

            # 2. Fallback: per-token LIKE AND query (handles Arabic/Urdu diacritics & partial substrings)
            if not rows and tokens:
                where_clauses = []
                params: List[object] = []
                if project_id is not None:
                    where_clauses.append("m.project_id = ?")
                    params.append(project_id)
                for t in tokens:
                    like_t = f"%{t}%"
                    where_clauses.append("(summary LIKE ? OR provenance LIKE ? OR category LIKE ?)")
                    params.extend([like_t, like_t, like_t])
                sql = f"""
                    SELECT m.* FROM memories m
                    WHERE {' AND '.join(where_clauses)}
                    ORDER BY m.confidence DESC, m.updated_at DESC
                    LIMIT ?
                """
                params.append(limit)
                rows = conn.execute(sql, tuple(params)).fetchall()

            # 3. Broad OR FTS5 match if strict multi-word AND yielded nothing
            if not rows and len(tokens) > 1:
                fts_or = " OR ".join(f'"{t}"' for t in tokens)
                try:
                    rows = conn.execute(
                        """
                        SELECT m.* FROM memories m
                        JOIN memories_fts f ON m.id = f.id
                        WHERE memories_fts MATCH ?
                        AND (? IS NULL OR m.project_id = ?)
                        ORDER BY m.confidence DESC, m.updated_at DESC
                        LIMIT ?
                        """,
                        (fts_or, project_id, project_id, limit),
                    ).fetchall()
                except Exception:  # noqa: BLE001
                    rows = []

            return [self._row_to_dict(r) for r in rows]
        finally:
            conn.close()

    def update_memory(
        self,
        mem_id: str,
        new_summary: str,
        project_id: Optional[str] = None,
    ) -> Optional[Dict[str, object]]:
        if contains_secret(new_summary):
            raise ValueError("Memory update rejected: secrets cannot be stored in memory.")
        clean = redact_secrets(new_summary.strip())
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            if project_id is not None:
                cur = conn.execute(
                    "UPDATE memories SET summary = ?, updated_at = ? WHERE id = ? AND project_id = ?",
                    (clean, now, mem_id, project_id),
                )
            else:
                cur = conn.execute(
                    "UPDATE memories SET summary = ?, updated_at = ? WHERE id = ?",
                    (clean, now, mem_id),
                )
            if cur.rowcount == 0:
                return None
            conn.execute("UPDATE memories_fts SET summary = ? WHERE id = ?", (clean, mem_id))
            conn.commit()
        finally:
            conn.close()
        return self.get_memory(mem_id)

    def delete_memory(self, mem_id: str, project_id: Optional[str] = None) -> bool:
        conn = self.db.connect()
        try:
            if project_id is not None:
                cur = conn.execute(
                    "DELETE FROM memories WHERE id = ? AND project_id = ?",
                    (mem_id, project_id),
                )
            else:
                cur = conn.execute("DELETE FROM memories WHERE id = ?", (mem_id,))
            conn.execute("DELETE FROM memories_fts WHERE id = ?", (mem_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()

    def export_all(self, project_id: Optional[str] = None) -> Dict[str, object]:
        return {
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "secretsExcluded": True,
            "count": len(self.list_memories(limit=10000, project_id=project_id)),
            "records": self.list_memories(limit=10000, project_id=project_id),
        }

    @staticmethod
    def _row_to_dict(row: object) -> Dict[str, object]:
        r = dict(row)  # type: ignore[arg-type]
        return {
            "id": r["id"],
            "category": r["category"],
            "summary": redact_secrets(str(r["summary"])),
            "provenance": redact_secrets(str(r["provenance"])),
            "confidence": r["confidence"],
            "consentGranted": bool(r["consent_granted"]),
            "scope": r["scope"],
            "sensitivity": r["sensitivity"],
            "retentionDays": r["retention_days"] if r["retention_days"] is not None else "indefinite",
            "projectId": r["project_id"],
            "timestamp": r["updated_at"],
        }
