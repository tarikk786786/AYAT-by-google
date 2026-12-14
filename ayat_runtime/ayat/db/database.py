"""AYAT SQLite + FTS5 Persistence Layer with Versioned Migrations & Pre-Migration Backup."""

from __future__ import annotations

import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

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
    (
        4,
        "companion_profiles_greetings_and_research_discoveries",
        """
        CREATE TABLE IF NOT EXISTS research_discoveries (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            source_url TEXT NOT NULL,
            score INTEGER NOT NULL DEFAULT 80,
            license TEXT NOT NULL DEFAULT 'OSS',
            cost_policy TEXT NOT NULL DEFAULT 'free_open_source',
            summary TEXT NOT NULL,
            benchmark_note TEXT NOT NULL,
            decision TEXT NOT NULL DEFAULT 'pending',
            topic TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_research_discoveries_created
            ON research_discoveries (created_at DESC);
        """,
    ),
    (
        5,
        "autonomous_self_engineering_workforce_and_skills",
        """
        CREATE TABLE IF NOT EXISTS engineering_skills (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            version INTEGER NOT NULL DEFAULT 1,
            domain TEXT NOT NULL,
            path TEXT NOT NULL,
            activation_json TEXT NOT NULL DEFAULT '[]',
            validation_cmd TEXT NOT NULL DEFAULT '',
            pass_rate REAL NOT NULL DEFAULT 1.0,
            run_count INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'active',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS engineering_agents (
            id TEXT PRIMARY KEY,
            role TEXT NOT NULL,
            name TEXT NOT NULL,
            specialty TEXT NOT NULL DEFAULT '',
            responsibilities_json TEXT NOT NULL DEFAULT '[]',
            file_globs_json TEXT NOT NULL DEFAULT '[]',
            skills_json TEXT NOT NULL DEFAULT '[]',
            active_task_id TEXT,
            runs_count INTEGER NOT NULL DEFAULT 0,
            success_count INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'ready',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS engineering_runs (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            objective TEXT NOT NULL DEFAULT '',
            phase TEXT NOT NULL DEFAULT 'completed',
            autonomy_level INTEGER NOT NULL DEFAULT 3,
            branch_or_worktree TEXT NOT NULL DEFAULT '',
            assigned_agents_json TEXT NOT NULL DEFAULT '[]',
            selected_skills_json TEXT NOT NULL DEFAULT '[]',
            handoffs_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'completed',
            pre_metrics_json TEXT NOT NULL DEFAULT '{}',
            post_metrics_json TEXT NOT NULL DEFAULT '{}',
            patch_summary TEXT NOT NULL DEFAULT '',
            rollback_snapshot_path TEXT NOT NULL DEFAULT '',
            error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_engineering_runs_created
            ON engineering_runs (created_at DESC);

        CREATE TABLE IF NOT EXISTS engineering_defects (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            file_path TEXT NOT NULL,
            line_num INTEGER NOT NULL DEFAULT 1,
            summary TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            run_id TEXT,
            detected_at TEXT NOT NULL,
            resolved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS engineering_lessons (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            initial_problem TEXT NOT NULL,
            agent_role TEXT NOT NULL,
            skills_used_json TEXT NOT NULL DEFAULT '[]',
            failed_approaches_json TEXT NOT NULL DEFAULT '[]',
            successful_approach TEXT NOT NULL,
            metrics_delta_json TEXT NOT NULL DEFAULT '{}',
            lesson_text TEXT NOT NULL,
            verified INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS release_candidates (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            version_tag TEXT NOT NULL,
            branch_or_worktree TEXT NOT NULL,
            test_pass_rate REAL NOT NULL DEFAULT 1.0,
            build_ok INTEGER NOT NULL DEFAULT 1,
            rollback_available INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'staged',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        """,
    ),
    (
        6,
        "master_92_phases_capabilities_pairing_and_docs_fts",
        """
        CREATE TABLE IF NOT EXISTS phase_runs (
            run_id TEXT PRIMARY KEY,
            phase_num INTEGER NOT NULL,
            capability_key TEXT NOT NULL,
            status TEXT NOT NULL,
            verified INTEGER NOT NULL DEFAULT 0,
            input_json TEXT NOT NULL DEFAULT '{}',
            output_json TEXT NOT NULL DEFAULT '{}',
            latency_ms REAL NOT NULL DEFAULT 0.0,
            executed_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_phase_runs_num_time
            ON phase_runs (phase_num, executed_at DESC);

        CREATE TABLE IF NOT EXISTS paired_devices (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            platform TEXT NOT NULL,
            trust_level TEXT NOT NULL DEFAULT 'pending_challenge',
            challenge_code TEXT,
            remote_mic_granted INTEGER NOT NULL DEFAULT 0,
            push_categories_json TEXT NOT NULL DEFAULT '[]',
            active_session INTEGER NOT NULL DEFAULT 0,
            last_seen TEXT NOT NULL,
            revoked_at TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS error_inbox (
            id TEXT PRIMARY KEY,
            source TEXT NOT NULL,
            severity TEXT NOT NULL,
            tier INTEGER NOT NULL DEFAULT 0,
            summary TEXT NOT NULL,
            resolution_action TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'open',
            created_at TEXT NOT NULL,
            resolved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS workspace_docs_meta (
            path TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            indexed_at TEXT NOT NULL
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS workspace_docs_fts USING fts5(
            path,
            title,
            content,
            tokenize='unicode61'
        );
        """,
    ),
    (
        7,
        "central_control_plane_policies_budgets_and_checkpoints",
        """
        CREATE TABLE IF NOT EXISTS control_policies (
            target_id TEXT PRIMARY KEY,
            target_type TEXT NOT NULL DEFAULT 'tool',
            decision TEXT NOT NULL DEFAULT 'ask_every_time',
            scope TEXT NOT NULL DEFAULT 'workspace',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS execution_budgets (
            id TEXT PRIMARY KEY,
            autonomy_mode TEXT NOT NULL DEFAULT 'supervised',
            max_llm_calls_session INTEGER NOT NULL DEFAULT 120,
            max_tokens_day INTEGER NOT NULL DEFAULT 250000,
            max_execution_timeout_s REAL NOT NULL DEFAULT 30.0,
            max_concurrent_tasks INTEGER NOT NULL DEFAULT 4,
            session_llm_calls INTEGER NOT NULL DEFAULT 0,
            daily_tokens_used INTEGER NOT NULL DEFAULT 0,
            emergency_locked INTEGER NOT NULL DEFAULT 0,
            locked_reason TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        INSERT OR IGNORE INTO execution_budgets (
            id, autonomy_mode, max_llm_calls_session, max_tokens_day,
            max_execution_timeout_s, max_concurrent_tasks, session_llm_calls,
            daily_tokens_used, emergency_locked, locked_reason, updated_at
        ) VALUES (
            'global', 'manual', 120, 250000, 30.0, 4, 0, 0, 1,
            'Initialised fail-closed: resume in Control Plane to operate.', datetime('now')
        );

        CREATE TABLE IF NOT EXISTS control_checkpoints (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            state_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        """,
    ),
    (
        8,
        "task_worker_leases_and_retry_metadata",
        """
        ALTER TABLE tasks ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE tasks ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
        ALTER TABLE tasks ADD COLUMN started_at TEXT;
        ALTER TABLE tasks ADD COLUMN lease_owner TEXT;
        ALTER TABLE tasks ADD COLUMN lease_expires_at TEXT;
        ALTER TABLE tasks ADD COLUMN last_error TEXT;
        CREATE INDEX IF NOT EXISTS idx_tasks_state_created ON tasks (state, created_at);
        """,
    ),
    (
        9,
        "persisted_single_use_task_approval_grants",
        """
        ALTER TABLE approvals ADD COLUMN approval_expires_at INTEGER;
        ALTER TABLE approvals ADD COLUMN approval_token_consumed_at REAL;
        CREATE INDEX IF NOT EXISTS idx_approvals_task_target_status
            ON approvals (task_id, target, status);
        """,
    ),
    (
        10,
        "approval_argument_fingerprints",
        """
        ALTER TABLE approvals ADD COLUMN approval_argument_fingerprint TEXT;
        CREATE INDEX IF NOT EXISTS idx_approvals_task_target_fingerprint
            ON approvals (task_id, target, approval_argument_fingerprint, status);
        """,
    ),
    (
        11,
        "persistent_schedule_worker_leases",
        """
        ALTER TABLE schedules ADD COLUMN lease_owner TEXT;
        ALTER TABLE schedules ADD COLUMN lease_expires_at TEXT;
        ALTER TABLE schedules ADD COLUMN last_status TEXT;
        ALTER TABLE schedules ADD COLUMN last_error TEXT;
        CREATE INDEX IF NOT EXISTS idx_schedules_enabled_next_run
            ON schedules (enabled, next_run_at, lease_expires_at);
        """,
    ),
    (
        12,
        "pairing_challenge_hardening",
        """
        ALTER TABLE paired_devices ADD COLUMN challenge_code_hash TEXT;
        ALTER TABLE paired_devices ADD COLUMN challenge_expires_at TEXT;
        ALTER TABLE paired_devices ADD COLUMN challenge_attempts INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE paired_devices ADD COLUMN session_token_hash TEXT;
        ALTER TABLE paired_devices ADD COLUMN session_expires_at TEXT;
        """,
    ),
    (
        13,
        "memory_project_isolation",
        """
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_projects_updated
            ON projects (updated_at DESC);

        -- project_id on memories + FK + index (project isolation enforcement column)
        ALTER TABLE memories ADD COLUMN project_id TEXT;
        CREATE INDEX IF NOT EXISTS idx_memories_project_id
            ON memories (project_id);
        """,
    ),
]

COMPANION_V4_COLUMNS: Dict[str, str] = {
    "profile_id": "TEXT NOT NULL DEFAULT 'caring_companion'",
    "affection": "INTEGER NOT NULL DEFAULT 76",
    "sensibility": "INTEGER NOT NULL DEFAULT 74",
    "quiet_hours_start": "TEXT NOT NULL DEFAULT '23:00'",
    "quiet_hours_end": "TEXT NOT NULL DEFAULT '07:00'",
    "last_greeting_at": "TEXT",
    "last_greeting_slot": "TEXT",
    "last_social_intent": "TEXT NOT NULL DEFAULT 'casual'",
}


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

    def _ensure_companion_v4_columns(self, conn: sqlite3.Connection) -> None:
        existing = {
            str(row["name"])
            for row in conn.execute("PRAGMA table_info(companion_state)").fetchall()
        }
        for col_name, col_def in COMPANION_V4_COLUMNS.items():
            if col_name not in existing:
                conn.execute(f"ALTER TABLE companion_state ADD COLUMN {col_name} {col_def};")

    def _ensure_approval_v7_columns(self, conn: sqlite3.Connection) -> None:
        existing = {
            str(row["name"])
            for row in conn.execute("PRAGMA table_info(approvals)").fetchall()
        }
        if "task_id" not in existing:
            conn.execute("ALTER TABLE approvals ADD COLUMN task_id TEXT;")

    def _ensure_memory_project_columns(self, conn: sqlite3.Connection) -> None:
        existing = {
            str(row["name"])
            for row in conn.execute("PRAGMA table_info(memories)").fetchall()
        }
        if "project_id" not in existing:
            conn.execute("ALTER TABLE memories ADD COLUMN project_id TEXT;")
        existing_idx = {
            str(row["name"])
            for row in conn.execute("PRAGMA index_list(memories)").fetchall()
        }
        if "idx_memories_project_id" not in existing_idx:
            conn.execute("CREATE INDEX IF NOT EXISTS idx_memories_project_id ON memories (project_id);")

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
                self._ensure_companion_v4_columns(conn)
                self._ensure_approval_v7_columns(conn)
                self._ensure_memory_project_columns(conn)
                conn.commit()
                return

            # Backup existing database file before any schema migration
            if self.db_path.exists() and self.db_path.stat().st_size > 0 and applied:
                stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                pre_mig_backup = self.db_path.with_name(f"{self.db_path.stem}.pre_mig_{stamp}.bak")
                shutil.copy2(self.db_path, pre_mig_backup)

            for version, name, sql in pending:
                conn.executescript(sql)
                if version == 4:
                    self._ensure_companion_v4_columns(conn)
                if version == 7:
                    self._ensure_approval_v7_columns(conn)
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
