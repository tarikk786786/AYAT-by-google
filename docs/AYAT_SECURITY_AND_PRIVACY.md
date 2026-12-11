# AYAT — Security & Privacy Architecture Report

## 1. Secret Handling & Zero-Exposure Guarantee

- **Server-Side Environment Only:** All API keys and tokens (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `NVIDIA_API_KEY`, `AIMLAPI_API_KEY`, `HUGGINGFACE_TOKEN`, `SARVAM_API_KEY`, `GITHUB_TOKEN`, `VERCEL_TOKEN`) are read exclusively from server `process.env` inside `/server.ts`.
- **Boolean Env Status Only:** `/api/config/env-status` returns `true`/`false` presence flags only — never key values, prefixes, or masked substrings.
- **No Client Secret UI:** The frontend does not store or request raw API keys in browser storage.
- **Memory Secret Auto-Blocking:** `/ayat_runtime/ayat/memory/service.py` scans all memory writes against secret/token/password patterns (`sk-...`, `AIza...`, `ghp_...`, `Bearer ...`, etc.) and rejects them before SQLite insertion.
  - **Observed Live Check:** `POST /api/memory/store` with a simulated API secret returned `HTTP 400 { "ok": false }` and wrote zero secret bytes to SQLite.

## 2. Permission Engine & HMAC Owner Approvals

- **Risk Tiers:** Tools in `/ayat_runtime/ayat/tools/registry.py` are classified as `safe`, `moderate`, `high`, or `critical`.
- **Fail-Closed Enforcement:** High/critical tools cannot execute without an explicit owner-approved HMAC-signed approval record.
  - **Observed Live Check:** `POST /api/tools/execute` for `system.health` succeeded (`200 ok: true`), while `desktop.send_external_message` was blocked with `HTTP 403 { "error": "approval_required" }`.
- **Audit Redaction:** All tool executions, approvals, backups, and chat completions write redacted envelopes into SQLite `audit_events`.

## 3. Process & Injection Hygiene

- Express invokes `/ayat_runtime/bridge_cli.py` via `execFile` (no shell spawning) and passes structured JSON over `stdin`, eliminating command-injection vectors.
- SQLite queries use parameterized statements across all tables and FTS5 queries.
- Live runtime databases (`ayat_runtime/data/`) and Python caches (`**/__pycache__/`) are excluded in `/.gitignore`.
