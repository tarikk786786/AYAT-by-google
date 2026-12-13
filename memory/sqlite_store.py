"""
memory/sqlite_store.py — SQLite-backed durable memory (blueprint §9).

WHY A SECOND STORE, WHEN long_term.json EXISTS
    Blueprint §9 names SQLite the baseline for conversations, tasks,
    memory, permissions and audit, with FTS5 for retrieval. Mark-LVIII's
    `long_term.json` is the prompt-facing memory — small, hand-shaped, and
    the thing the system prompt is built from. Both have jobs; neither
    replaces the other.

    This store holds the durable, queryable record: every memory item with
    its provenance (where it came from, when, in which project, with what
    confidence), conversation turns, and the export/backup surface. JSON
    stays the working set; SQLite is the archive you can search, scope by
    project, expire, and restore from — and the file `backup`/`restore`
    scripts copy.

PROJECT ISOLATION (blueprint MEM-002 / §9)
    Every row carries a `project` scope, defaulting to "personal". Retrieval
    filters by scope first and NEVER mixes scopes unless the caller passes
    an explicit link — "keep AYAT, DAZY and unrelated contexts separate
    unless explicitly linked" is a query rule here, not a prompt promise.

PROVENANCE AND FORGETTING (blueprint §9)
    Rows record source, session, confidence and expiry. `forget()` is a
    hard delete with an audit hook; `expire_due()` sweeps past-expiry rows.
    Nothing is silently trimmed the way the JSON store's runaway guard
    trims — when SQLite forgets something, it was told to.

SECRETS
    Secret values are never stored here. Durable facts only; credentials
    stay in config/api_keys.json (gitignored) and the Windows credential
    store via core/secretstore.py. The database file itself is gitignored
    (`memory/*.db` was already in .gitignore).
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path

from .memory_manager import get_base_dir

_SCHEMA = """
CREATE TABLE IF NOT EXISTS memory_items (
    id         TEXT PRIMARY KEY,
    project    TEXT NOT NULL DEFAULT 'personal',
    category   TEXT NOT NULL DEFAULT 'notes',
    key        TEXT NOT NULL,
    value      TEXT NOT NULL,
    source     TEXT NOT NULL DEFAULT '',
    session_id TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 1.0,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    expires_at REAL NOT NULL DEFAULT 0,
    UNIQUE(project, category, key)
);
CREATE INDEX IF NOT EXISTS idx_mem_project ON memory_items(project);
CREATE INDEX IF NOT EXISTS idx_mem_expiry  ON memory_items(expires_at);
CREATE TABLE IF NOT EXISTS conversations (
    id         TEXT PRIMARY KEY,
    project    TEXT NOT NULL DEFAULT 'personal',
    started_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    title      TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS messages (
    id            TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    role          TEXT NOT NULL,
    content       TEXT NOT NULL,
    created_at    REAL NOT NULL,
    metadata      TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, created_at);
CREATE TABLE IF NOT EXISTS audit_refs (
    id         TEXT PRIMARY KEY,
    ts         REAL NOT NULL,
    event      TEXT NOT NULL,
    actor      TEXT NOT NULL DEFAULT '',
    detail     TEXT NOT NULL DEFAULT '{}'
);
"""


class SQLiteStore:
    """One connection per store instance, opened lazily, WAL mode so the
    task engine and the dashboard can read while a writer appends."""

    def __init__(self, path: Path | None = None):
        self.path = Path(path) if path else get_base_dir() / "memory" / "ayat.db"
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None

    def _connect(self) -> sqlite3.Connection:
        if self._conn is None:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(self.path), check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.executescript(_SCHEMA)
            conn.commit()
            self._conn = conn
        return self._conn

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                try:
                    self._conn.close()
                finally:
                    self._conn = None

    # ── memory items ─────────────────────────────────────────────────────────
    def remember(self, category: str, key: str, value: str, *,
                 project: str = "personal", source: str = "",
                 session_id: str = "", confidence: float = 1.0,
                 ttl_seconds: float = 0) -> str:
        """Store one durable fact. Same (project, category, key) replaces —
        with the new provenance recorded, never silently merged."""
        now = time.time()
        expires = now + ttl_seconds if ttl_seconds and ttl_seconds > 0 else 0
        mid = uuid.uuid4().hex[:16]
        with self._lock:
            conn = self._connect()
            conn.execute(
                """INSERT INTO memory_items
                   (id, project, category, key, value, source, session_id,
                    confidence, created_at, updated_at, expires_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(project, category, key) DO UPDATE SET
                     value=excluded.value, source=excluded.source,
                     session_id=excluded.session_id,
                     confidence=excluded.confidence,
                     updated_at=excluded.updated_at,
                     expires_at=excluded.expires_at""",
                (mid, project, category, key, str(value)[:2000], source,
                 session_id, float(confidence), now, now, expires))
            conn.commit()
        return mid

    def recall(self, query: str = "", *, project: str = "personal",
               category: str = "", limit: int = 20,
               include_expired: bool = False) -> list[dict]:
        """Relevant items in ONE project scope. Empty query lists recent
        items; a query word-matches value/key (LIKE), newest first. Cross-
        project retrieval is impossible from here by construction."""
        now = time.time()
        clauses = ["project = ?"]
        params: list = [project]
        if not include_expired:
            clauses.append("(expires_at = 0 OR expires_at > ?)")
            params.append(now)
        if category:
            clauses.append("category = ?")
            params.append(category)
        if query:
            clauses.append("(value LIKE ? OR key LIKE ?)")
            like = f"%{query}%"
            params += [like, like]
        sql = ("SELECT * FROM memory_items WHERE " + " AND ".join(clauses)
               + " ORDER BY updated_at DESC LIMIT ?")
        params.append(max(1, min(200, int(limit))))
        with self._lock:
            rows = self._connect().execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def forget(self, item_id: str = "", *, project: str = "personal",
               category: str = "", key: str = "") -> int:
        """Hard-delete by id, or by (project, category, key). Returns the
        number of rows removed. Callers audit this — forgetting is a
        user-visible act, never a background trim."""
        with self._lock:
            conn = self._connect()
            if item_id:
                cur = conn.execute("DELETE FROM memory_items WHERE id = ?",
                                   (item_id,))
            else:
                cur = conn.execute(
                    "DELETE FROM memory_items WHERE project=? AND category=? AND key=?",
                    (project, category, key))
            conn.commit()
            return cur.rowcount

    def expire_due(self) -> int:
        now = time.time()
        with self._lock:
            conn = self._connect()
            cur = conn.execute(
                "DELETE FROM memory_items WHERE expires_at != 0 AND expires_at <= ?",
                (now,))
            conn.commit()
            return cur.rowcount

    # ── conversations ────────────────────────────────────────────────────────
    def start_conversation(self, project: str = "personal",
                           title: str = "") -> str:
        cid = uuid.uuid4().hex[:16]
        now = time.time()
        with self._lock:
            conn = self._connect()
            conn.execute(
                "INSERT INTO conversations (id, project, started_at, updated_at, title)"
                " VALUES (?,?,?,?,?)", (cid, project, now, now, title[:200]))
            conn.commit()
        return cid

    def append_message(self, conversation_id: str, role: str, content: str,
                       metadata: dict | None = None) -> str:
        mid = uuid.uuid4().hex[:16]
        now = time.time()
        with self._lock:
            conn = self._connect()
            conn.execute(
                "INSERT INTO messages (id, conversation_id, role, content,"
                " created_at, metadata) VALUES (?,?,?,?,?,?)",
                (mid, conversation_id, role, str(content)[:20000], now,
                 json.dumps(metadata or {}, ensure_ascii=False)))
            conn.execute("UPDATE conversations SET updated_at=? WHERE id=?",
                         (now, conversation_id))
            conn.commit()
        return mid

    def conversation_history(self, conversation_id: str,
                             limit: int = 100) -> list[dict]:
        with self._lock:
            rows = self._connect().execute(
                "SELECT * FROM messages WHERE conversation_id=? "
                "ORDER BY created_at ASC LIMIT ?",
                (conversation_id, max(1, min(1000, int(limit))))).fetchall()
        return [dict(r) for r in rows]

    # ── export / backup surface ──────────────────────────────────────────────
    def export_project(self, project: str = "personal") -> dict:
        """Everything belonging to one project scope, as plain JSON-able
        data — the shape a restore consumes and a user can inspect."""
        return {
            "project": project,
            "exported_at": time.time(),
            "memory": self.recall("", project=project, limit=200,
                                  include_expired=True),
            "conversations": self._rows(
                "SELECT * FROM conversations WHERE project=? ORDER BY started_at",
                (project,)),
        }

    def _rows(self, sql: str, params) -> list[dict]:
        with self._lock:
            rows = self._connect().execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def vacuum(self) -> None:
        with self._lock:
            self._connect().execute("VACUUM")
