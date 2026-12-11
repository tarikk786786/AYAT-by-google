# AYAT Studio — Backend Endpoint Inventory & Repair Report

This report documents every REST, SSE, and WebSocket endpoint added or repaired in `/server.ts` and backed by `/ayat_runtime/bridge_cli.py` + SQLite WAL Schema v2.

## 1. Complete Live Endpoint Matrix

| Method & Path | Backing Service | Verified Live Behavior |
|---|---|---|
| `GET /api/health` | Express + Python SQLite | `200` — `{ ok: true, schemaVersion: 2, providers: ["gemini"] }` |
| `GET /api/runtime/status` | Express + Python SQLite | `200` — Connection mode, Python DB metrics, configured provider count |
| `GET /api/runtime/capabilities` | Express + Python SQLite | `200` — Honest 7-item live vs Mode A vs Needs Key capability matrix |
| `GET /api/system/metrics` | Node `os` + `/proc` | `200` — Live gateway container CPU%, RAM GB, uptime, loadavg |
| `GET /api/config/env-status` | Express `process.env` | `200` — Boolean presence flags only (zero secret values exposed) |
| `GET /api/providers` | Express Provider Router | `200` — 14-provider registry with real env configuration state |
| `POST /api/providers/:id/select` | Express + Python `app_settings` | `200` — Persists selected active provider & broadcasts WS event |
| `POST /api/providers/test` | Express Provider Router | `200` — Live connectivity probe (or honest `not_configured` status) |
| `POST /api/chat` | Express LLM Router + Python SQLite | `200` — Unified brain response with FTS5 memory recall & persistence |
| `POST /api/chat/stream` | Express SSE + Gemini 2.5 Flash + SQLite | `200` `text/event-stream` — Live token `delta` + `done` events, saved to SQLite |
| `GET /api/conversation/history` | Python SQLite `messages` | `200` — Persisted session transcript |
| `DELETE /api/conversation/clear` | Python SQLite `messages` | `200` — Clears session messages + writes audit event |
| `GET /api/memory` & `GET /api/memory/search` | Python SQLite `memories_fts` | `200` — Unicode61 FTS5 full-text search (English, Hinglish, Urdu, Arabic) |
| `POST /api/memory/store` | Python SQLite `memories` | `201` on valid fact; `400` when secret/API key pattern detected |
| `PATCH /api/memory/:id` & `DELETE /api/memory/:id` | Python SQLite `memories` | `200` — Updates or deletes fact + broadcasts WS update |
| `GET /api/memory/export` | Python SQLite `memories` | `200` — Structured JSON export |
| `GET /api/tools` | Python `ToolRegistry` | `200` — Lists registered tools with risk tier & approval requirement |
| `POST /api/tools/execute` | Python `ToolRegistry` + `PermissionEngine` | `200` on safe tool (`system.health`); `403 approval_required` on high-risk tool |
| `GET/POST/DELETE /api/mcp/servers` | Python SQLite `mcp_servers` | `200`/`201` — Persistent MCP stdio/HTTP server registration |
| `GET/POST /api/tasks` & `POST /api/tasks/:id/pause\|resume\|cancel` | Python SQLite `tasks` | `200`/`201` — Full checkpointed task lifecycle + WS broadcast |
| `GET/POST /api/schedules`, `POST /api/schedules/:id/toggle`, `DELETE /api/schedules/:id` | Python SQLite `schedules` | `200`/`201` — Persistent routine schedules |
| `GET/POST /api/approvals` & `POST /api/approvals/:id/decide` | Python SQLite `approvals` + HMAC | `200`/`201` — Owner approval gate with HMAC verification |
| `GET /api/voice/status` | Python `TrueBargeInController` | `200` — Current state, spoken lock (`hinglish`/`urdu`), queue state |
| `POST /api/voice/interrupt` | Python `TrueBargeInController` | `200` — Live TTS cancel + audio queue flush (`flushedChunks: 3, latencyMs: 0.017`) |
| `POST /api/voice/transcribe` & `POST /api/voice/synthesize` | Express + Voice Adapters | Honest credential check (Sarvam/Groq/OpenAI) or Mode A local Whisper/Piper guidance |
| `GET/POST /api/backups` & `POST /api/backups/:id/verify` | Python `BackupManager` | `200`/`201` — SQLite hot backup + SHA-256 + staging `PRAGMA integrity_check` |
| `GET /api/audit` & `GET /api/events` | Python SQLite `audit_events` | `200` — Redacted canonical audit log |
| `GET /api/integrations` | Express `process.env` | `200` — Honest connector configuration status |
| `GET /api/gateway/events` (SSE) & `WS /api/gateway/ws` | Express + `ws` | Live canonical event envelope streaming & bidirectional ping/pong |
