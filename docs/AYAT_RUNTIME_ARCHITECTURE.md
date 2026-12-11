# AYAT — Unified Runtime Architecture

## 1. Single-Authority Topology

AYAT separates transport/presentation from authoritative intelligence:

- **Express Gateway (`/server.ts` + `/src/server/pythonRuntime.ts` + `/src/server/authSecurity.ts`)**:
  - Serves the Vite/React SPA, enforces rate limits, same-origin checks, and optional owner Bearer sessions.
  - Discovers Python cross-platform once at startup (`AYAT_PYTHON` -> project `.venv` -> Windows `py -3` -> `python` -> `python3`) with zero shell interpolation.
  - Supervises **one** persistent Python daemon (`ayat_runtime/daemon.py`) with bounded exponential-backoff restart, per-request correlation IDs, streaming chunk callbacks, timeouts, graceful cancellation, and clean `SIGINT`/`SIGTERM` shutdown.
- **Authoritative Python Runtime Daemon (`/ayat_runtime/daemon.py`)**:
  - Redirects incidental prints to `stderr` and locks protocol JSON-Lines `stdout` writes behind `threading.Lock` so concurrent requests never corrupt framing.
  - Owns a single `AyatRuntimeContainer`:
    - `AyatDatabase` (SQLite 3.40.1 WAL + Unicode61 FTS5, Schema v3 with pre-migration backups)
    - `AyatBrainOrchestrator` + `PythonLlmRouter` (centralized 18-step AI brain & multi-provider SSRF-safe HTTPS inference)
    - `CompanionStateService` (persistent Jarvis personality & mood state)
    - `MemoryService` (multilingual FTS5 + secret rejection)
    - `ToolRegistry` + `McpClientManager` (schema validation, execution history, real JSON-RPC 2.0 MCP stdio/HTTP)
    - `PersistentTaskWorker` (background worker thread advancing queued tasks through verified checkpoints)
    - `TrueBargeInController` (voice state machine, echo floor, wake-word hook, brain/TTS cancellation)
    - `ComputerControlService` (Windows `pywinauto`/Playwright boundaries + emergency stop)
    - `BackupAndOpsService` (online SQLite Backup API + SHA-256 staging restore drill)

## 2. Database Schema Version 3

All migrations run idempotently with automatic `.pre_mig_<timestamp>.bak` safety copies:
- **v1:** `schema_migrations`, `sessions`, `messages`, `memories`, `memories_fts`, `tasks`, `approvals`, `schedules`, `audit_events`, `backups`
- **v2:** `mcp_servers`, `app_settings`
- **v3:** `companion_state`, `tool_executions` (indexed by `created_at DESC`), `owner_auth`
