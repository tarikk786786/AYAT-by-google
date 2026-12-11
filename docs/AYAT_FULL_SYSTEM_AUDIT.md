# AYAT — Full System Audit

**Audit Date:** 2026-12-10  
**Project:** AYAT Personal AI Companion / Jarvis Operating Environment (Creator: Tarik)  
**Target Stack:** React 19 + TypeScript + Vite 8 + Express Gateway (`/server.ts`) + Persistent Python 3.11+ Daemon (`/ayat_runtime/daemon.py`) + SQLite 3.40.1 WAL FTS5 (Schema v3)

---

## 1. Git & Workspace Checkpoint Audit

- **Git Repository Check:** `git status` returned `fatal: not a git repository (or any of the parent directories): .git`. The AI Studio container snapshot does not include `.git` metadata or remote push credentials.
- **Status of Branch / Commits / Push:** `BLOCKED` (no `.git` directory or remote credentials inside the sandbox container; no synthetic git commits were invented).

---

## 2. Original Defects Discovered & Remediated

| # | Defect Identified in Original Codebase | Severity | Remediation Implemented & Verified |
|---|---|---|---|
| 1 | `server.ts` spawned a fresh `python3` subprocess on every single request (broken on Windows where `python3` is absent; dropped in-memory daemon state between calls). | Critical | Implemented cross-platform discovery (`src/server/pythonRuntime.ts`: `AYAT_PYTHON` -> `.venv` -> Windows `py -3` -> `python` -> `python3`) and ONE supervised persistent daemon (`ayat_runtime/daemon.py`) over locked JSON-RPC stdin/stdout. Verified identical PID (`pid=447`) across requests. |
| 2 | Split AI brain: Node.js performed LLM inference while Python assembled partial context. | Critical | Centralized the full 18-step AI Brain & multi-provider LLM router inside Python (`ayat_runtime/ayat/brain/llm_router.py` + `orchestrator.py`). Express `/api/chat` and `/api/chat/stream` now delegate directly to `brain.chat` / `brain.stream`. |
| 3 | False-success tool handler: `desktop.send_external_message` returned `{"dispatched": true}` without sending anything. | Critical | Eliminated false-success handler in `ayat_runtime/ayat/api/app.py`. Even with valid HMAC approval, it returns `ok: False, status: "blocked_no_verified_connector"` until a real authenticated connector delivers the message. |
| 4 | Hardcoded `localAyatReachable: false` in `/api/gateway/health` and missing `/api/health/live` & `/api/health/ready`. | High | Replaced with real loopback probe (`probeExternalLocalAyat`), added `/api/health/live`, `/api/health/ready`, and component-level health separation in `/api/health`. |
| 5 | `sampleDataEnabled` defaulted to `true` in `src/App.tsx`, exposing sample fixtures in production views. | High | Changed default to `sampleDataEnabled = false` and cleared initial sample events. Verified `SAMPLE: OFF` in Chromium. |
| 6 | Registered-only MCP servers had no real JSON-RPC 2.0 protocol lifecycle. | High | Implemented `McpClientManager` (`ayat_runtime/ayat/tools/mcp_client.py`) supporting stdio & SSRF-safe HTTP JSON-RPC `initialize` -> `tools/list` -> `tools/call` -> clean disconnect. Verified live against an ephemeral stdio MCP server. |
| 7 | No persistent background task worker or persistent companion personality state. | High | Added SQLite Schema Migration v3 (`companion_state`, `tool_executions`, `owner_auth`), `CompanionStateService`, and `PersistentTaskWorker` running inside `daemon.py`. |
| 8 | `vite.config.ts` hardcoded `hmr: false` globally. | Medium | Made HMR environment-aware: enabled normally for local dev and disabled only when `DISABLE_HMR=true` or inside Cloud Run preview. |
| 9 | Missing cross-platform diagnostic doctor script & server-side owner passcode authentication. | Medium | Added `npm run ayat:doctor` (`scripts/ayat-doctor.ts`) and `src/server/authSecurity.ts` (scrypt + in-memory Bearer sessions + same-origin guard). |
