# AYAT — Backend Audit Report

## 1. Dual-Layer Runtime Topology

1. **Python 3.11+ Unified Runtime (`/ayat_runtime/`):**
   - **Database (`/ayat_runtime/ayat/db/database.py`):** SQLite 3.40.1 in `WAL` mode with `FOREIGN KEY` enforcement, **Schema Version 2**, versioned migrations with automatic pre-migration backups, and `memories_fts` (`tokenize='unicode61'`).
   - **Tables Verified:** `schema_migrations`, `sessions`, `messages`, `memories`, `memories_fts`, `tasks`, `approvals`, `schedules`, `mcp_servers`, `app_settings`, `audit_events`, `backups`.
   - **Bridge CLI (`/ayat_runtime/bridge_cli.py`):** Exposes 24 JSON commands (`health`, `brain.context`, `conversation.*`, `memories.*`, `tasks.*`, `schedules.*`, `approvals.*`, `mcp.*`, `voice.*`, `settings.*`, `tools.*`, `audit.*`, `backups.*`) used directly by `/server.ts`.
   - **ASGI Server (`/ayat_runtime/ayat/api/app.py`):** Standalone FastAPI + WebSocket server ready for Mode A Windows local execution.
2. **Express Gateway (`/server.ts`, Port 3000):**
   - Serves Vite dev middleware in development and `dist/` in production.
   - Runs `runPythonBridge(op, payload)` using `execFile('python3', ['ayat_runtime/bridge_cli.py', op], ...)` with JSON stdin/stdout (zero shell interpolation, preventing command injection).
   - Broadcasts live mutations over WebSocket (`/api/gateway/ws`) and SSE (`/api/gateway/events`).
   - Provides live SSE token streaming (`/api/chat/stream`) using `@google/genai` (`gemini-2.5-flash`) with automatic SQLite FTS5 memory recall and message persistence.

## 2. Backend Verification Summary

- **Python Unit Tests (`python3 -m unittest discover -s ayat_runtime/tests -v`):** **5/5 PASS (`0.066s`)** covering SQLite FTS5 Urdu/Arabic/Hinglish recall, secret rejection, HMAC approval lifecycle, tool risk gating, `TrueBargeInController`, and SHA-256 backup + staging restore drill.
- **Live HTTP/SSE/SQLite Checks:** **11/11 PASS** against `http://localhost:3000` covering health, capabilities, live host metrics, memory CRUD + Urdu FTS5 + secret rejection, task lifecycle, schedule CRUD, safe vs gated tools, true barge-in interrupt, backup + restore drill, live Gemini SSE stream, and audit log retrieval.
