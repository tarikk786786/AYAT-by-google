"""AYAT SQLite + FTS5 Persistence Layer with Versioned Migrations & Pre-Migration Backup."""

from __future__ import annotations

import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Tuple

MIGRATIONS: List[Tuple[int, str, str]] = [
    (
        1,
        "initial_core_schema_with_fts5",
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            language TEXT NOT NULL DEFAULT 'hinglish',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            language TEXT NOT NULL DEFAULT 'hinglish',
            provider_used TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS memories (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            summary TEXT NOT NULL,
            provenance TEXT NOT NULL,
            confidence REAL NOT NULL DEFAULT 0.9,
            consent_granted INTEGER NOT NULL DEFAULT 1,
            scope TEXT NOT NULL DEFAULT 'personal',
            sensitivity TEXT NOT NULL DEFAULT 'standard',
            retention_days INTEGER,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
            id UNINDEXED,
            category,
            summary,
            provenance,
            tokenize='unicode61'
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            objective TEXT NOT NULL,
            state TEXT NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            checkpoint TEXT NOT NULL DEFAULT '',
            assigned_agent TEXT NOT NULL DEFAULT 'AYAT Orchestrator',
            logs_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS approvals (
            id TEXT PRIMARY KEY,
            action_type TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            target TEXT NOT NULL,
            risk_tier TEXT NOT NULL,
            requested_by TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            requested_at TEXT NOT NULL,
            decided_at TEXT
        );

        CREATE TABLE IF NOT EXISTS schedules (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            cron_expr TEXT NOT NULL,
            action TEXT NOT NULL,
            channel TEXT NOT NULL DEFAULT 'desktop',
            enabled INTEGER NOT NULL DEFAULT 1,
            last_run_at TEXT,
            next_run_at TEXT
        );

        CREATE TABLE IF NOT EXISTS audit_events (
            event_id TEXT PRIMARY KEY,
            timestamp TEXT NOT NULL,
            session_id TEXT NOT NULL,
            task_id TEXT,
            source TEXT NOT NULL,
            type TEXT NOT NULL,
            schema_version TEXT NOT NULL DEFAULT '1.0',
            correlation_id TEXT NOT NULL,
            payload_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backups (
            id TEXT PRIMARY KEY,
            file_path TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            integrity_verified INTEGER NOT NULL DEFAULT 0,
            restore_drill_passed INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        """,
    ),
    (
        2,
        "mcp_servers_and_app_settings",
        """
        CREATE TABLE IF NOT EXISTS mcp_servers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            transport TEXT NOT NULL,
            endpoint TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'disconnected',
            capabilities_json TEXT NOT NULL DEFAULT '[]',
            last_checked_at TEXT,
            last_message TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """,
    ),
    (
        3,
        "companion_state_tool_history_and_owner_auth",
        """
        CREATE TABLE IF NOT EXISTS companion_state (
            id TEXT PRIMARY KEY,
            mood TEXT NOT NULL DEFAULT 'focused',
            warmth INTEGER NOT NULL DEFAULT 78,
            confidence INTEGER NOT NULL DEFAULT 82,
            humor INTEGER NOT NULL DEFAULT 42,
            formality INTEGER NOT NULL DEFAULT 36,
            expressiveness INTEGER NOT NULL DEFAULT 68,
            proactivity INTEGER NOT NULL DEFAULT 60,
            response_length TEXT NOT NULL DEFAULT 'balanced',
            voice_style TEXT NOT NULL DEFAULT 'calm_companion',
            speaking_speed REAL NOT NULL DEFAULT 1.0,
            initiative TEXT NOT NULL DEFAULT 'balanced',
            active_activity TEXT NOT NULL DEFAULT 'idle',
            interruption_state TEXT NOT NULL DEFAULT 'ready',
            last_interaction_at TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tool_executions (
            execution_id TEXT PRIMARY KEY,
            tool_name TEXT NOT NULL,
            arguments_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL,
            verified INTEGER NOT NULL DEFAULT 0,
            output_json TEXT NOT NULL DEFAULT '{}',
            latency_ms REAL NOT NULL DEFAULT 0.0,
            error TEXT,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_tool_executions_created
            ON tool_executions (created_at DESC);

        CREATE TABLE IF NOT EXISTS owner_auth (
            id TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """,
    ),
]


class AyatDatabase:
    """Thread-safe local SQLite + FTS5 database with automatic safe migrations."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._apply_migrations()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _apply_migrations(self) -> None:
        conn = self.connect()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    applied_at TEXT NOT NULL
                );
                """
            )
            applied = {
                row["version"]
                for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
            }
            pending = [m for m in MIGRATIONS if m[0] not in applied]
            if not pending:
                return

            # Backup existing database file before any schema migration (Rule 16)
            if self.db_path.exists() and self.db_path.stat().st_size > 0 and applied:
                stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                pre_mig_backup = self.db_path.with_name(f"{self.db_path.stem}.pre_mig_{stamp}.bak")
                shutil.copy2(self.db_path, pre_mig_backup)

            for version, name, sql in pending:
                conn.executescript(sql)
                conn.execute(
                    "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
                    (version, name, datetime.now(timezone.utc).isoformat()),
                )
            conn.commit()
        finally:
            conn.close()

    def current_schema_version(self) -> int:
        conn = self.connect()
        try:
            row = conn.execute("SELECT MAX(version) AS v FROM schema_migrations").fetchone()
            return int(row["v"] or 0)
        finally:
            conn.close()

    def check_integrity(self) -> str:
        conn = self.connect()
        try:
            row = conn.execute("PRAGMA integrity_check;").fetchone()
            return str(row[0] if row else "unknown")
        finally:
            conn.close()
