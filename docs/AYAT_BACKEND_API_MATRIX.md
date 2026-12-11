# AYAT — Backend API Matrix

All routes run on Express Gateway (`http://localhost:3000`) and delegate authoritative state/intelligence to the persistent Python daemon (`ayat_runtime/daemon.py`).

| Route | Method | Authority | Auth / Security | Verified Status |
|---|---|---|---|---|
| `/api/health/live` | `GET` | Express | Public liveness | `200` (`alive`) |
| `/api/health/ready` | `GET` | Express + Python Daemon | Public readiness | `200` (`pythonPid`, `schemaVersion: 3`, `dbIntegrity: ok`) |
| `/api/health` | `GET` | Express + Python Daemon | Public diagnostic | `200` (10 component health statuses) |
| `/api/gateway/health` | `GET` | Express + Loopback Probe | Public diagnostic | `200` (real probe, no hardcoded `false`) |
| `/api/runtime/status` | `GET` | Python Daemon | Public summary | `200` (includes `pythonProcess`, `worker`, `companion`) |
| `/api/runtime/capabilities` | `GET` | Express + Python Daemon | Public summary | `200` (7 honest capability flags) |
| `/api/system/metrics` | `GET` | Node OS + Daemon Status | Public summary | `200` (live CPU/RAM + `pythonDaemon`) |
| `/api/chat` | `POST` | **Python AI Brain** (`brain.chat`) | Rate-limited + Same-Origin | `200` / `503` if no LLM key |
| `/api/chat/stream` | `POST` | **Python AI Brain** (`brain.stream`) | SSE + Same-Origin | `200` (`event: delta` + `event: done`, `authority: "python_brain"`) |
| `/api/conversation/history` & `/clear` | `GET`/`POST` | Python SQLite `messages` | Same-Origin | `200` |
| `/api/companion` | `GET`/`PATCH` | Python SQLite `companion_state` | Owner Auth (when enabled) | `200` (verified persistence across reload) |
| `/api/memory*` | `GET`/`POST`/`PATCH`/`DELETE` | Python SQLite FTS5 | Secret Auto-Block | `200`/`201`, `400` on secret |
| `/api/tools` & `/api/tools/history` | `GET` | Python `ToolRegistry` + `tool_executions` | Read-only | `200` |
| `/api/tools/:id/execute` | `POST` | Python `ToolRegistry` + `PermissionEngine` | HMAC Approval Gate | `200` (safe) / `403` (external) |
| `/api/mcp/servers*` & `/:id/probe` | `GET`/`POST`/`DELETE` | Python `McpClientManager` | SSRF + Binary Allowlist + Owner Auth | `200`/`201`/`422` |
| `/api/tasks*` & `/api/worker/status` | `GET`/`POST` | Python SQLite `tasks` + `PersistentTaskWorker` | Same-Origin | `200`/`201` |
| `/api/schedules*` | `GET`/`POST`/`DELETE` | Python SQLite `schedules` | Same-Origin | `200`/`201` |
| `/api/approvals*` | `GET`/`POST` | Python SQLite `approvals` | HMAC Approval Tokens | `200`/`201` |
| `/api/voice/status` & `/interrupt` | `GET`/`POST` | Python `TrueBargeInController` | WS Broadcast | `200` (`flushedChunks: 3`, `latencyMs: 0.049`) |
| `/api/computer/diagnostics\|emergency-stop\|resume` | `GET`/`POST` | Python `ComputerControlService` | Owner Auth on Resume | `200` |
| `/api/backups*` | `GET`/`POST` | Python `BackupAndOpsService` | SHA-256 + `PRAGMA integrity_check` | `200`/`201` |
| `/api/audit` | `GET` | Python SQLite `audit_events` | Redacted | `200` |
| `/api/auth/status\|claim\|login\|logout` | `GET`/`POST` | Express + SQLite `owner_auth` | `scrypt` + In-Memory Bearer Token | `200`/`201`/`401` |
| `/api/phases`, `/api/phases/:id`, `/api/phases/:id/execute`, `/api/phases/verify-all` | `GET`/`POST` | Python `PhaseCapabilityEngine` + SQLite `phase_runs` | Owner Auth + Audit Log | `200` (all 92 phases executable) |
| `/api/search/unified` & `/api/docs/index\|search` | `GET`/`POST` | Python `DomainCapabilityService` + `workspace_docs_fts` | Path-confined + Secret Redacted | `200` / `400` |
| `/api/analytics/summary` & `/api/brief/daily` | `GET` | Python SQLite v6 Aggregator | Owner Auth | `200` |
| `/api/devices/pairing*` | `GET`/`POST` | Python SQLite `paired_devices` | Cryptographic Challenge + Revoke | `200`/`201`/`400` |
| `/api/supervisor/diagnostics\|repair` & `/api/safety/lock` | `GET`/`POST` | Python Supervisor + `error_inbox` | Tier 0–2 Bounded Repair + Lock | `200` |
| `/api/gateway/ws` & `/api/gateway/events` | `WS`/`SSE` | Express Realtime Bus | Heartbeat + Canonical Envelopes | `LIVE` |
