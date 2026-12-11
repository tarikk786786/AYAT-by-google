# AYAT — Dependency-Aware Restoration Plan (Stages A–O)

| Stage | Objective | Outcome |
|---|---|---|
| **Stage A** | Full repository audit & checkpoint inspection | Completed (`AYAT_FULL_SYSTEM_AUDIT.md`; `.git` absence honestly noted as `BLOCKED`). |
| **Stage B** | Cross-platform Python discovery & `npm run ayat:doctor` | Completed (`src/server/pythonRuntime.ts`, `scripts/ayat-doctor.ts`, `package.json`). |
| **Stage C** | Persistent supervised Python daemon & real health diagnostics | Completed (`ayat_runtime/daemon.py`, `/api/health`, `/api/health/live`, `/api/health/ready`, `/api/gateway/health`). |
| **Stage D** | Centralized Python AI Brain & SSRF-safe LLM inference router | Completed (`ayat_runtime/ayat/brain/llm_router.py`, upgraded `orchestrator.py`). |
| **Stage E** | Conversation SSE streaming & persistent SQLite v3 FTS5 memory | Completed (SQLite Schema v3 with pre-migration backup; live Gemini 2.5 Flash SSE verified via Python brain). |
| **Stage F** | Voice capture device probing, wake-word hook & Hinglish/Urdu lock | Completed software layer (`pipeline.py`); physical mic/speaker `BLOCKED` on headless Linux container. |
| **Stage G** | True barge-in with echo floor rejection & brain cancellation propagation | Completed & verified in Python unit tests + live `/api/voice/interrupt` (`0.049 ms`). |
| **Stage H** | Tool registry upgrade, false-success elimination & real MCP JSON-RPC 2.0 client | Completed (`registry.py`, `mcp_client.py`, `app.py`, `/api/mcp/servers/:id/probe`, `/api/tools/history`). |
| **Stage I** | Windows computer control & browser automation boundaries | Completed honest boundaries + emergency stop (`computer_use.py`, `/api/computer/*`); live Windows GUI `BLOCKED` on Linux. |
| **Stage J** | Persistent background task worker | Completed (`ayat_runtime/ayat/automation/task_worker.py`, `/api/worker/status`). |
| **Stage K** | Persistent Jarvis companion personality & emotion system | Completed (`companion.py`, `/api/companion`, wired live into `CompanionAvatarScreen`). |
| **Stage L** | Frontend live API connection, `sampleDataEnabled = false`, Vite HMR fix | Completed (`src/App.tsx`, `src/lib/ayatClient.ts`, `vite.config.ts`). |
| **Stage M** | Owner authentication, same-origin checks, SSRF & secret redaction | Completed (`src/server/authSecurity.ts`, `/api/auth/*`, SSRF validation). |
| **Stage N** | Backup, restore drill & SQLite integrity verification | Verified (`PRAGMA integrity_check = ok`, SHA-256 staging restore drill passing). |
| **Stage O** | Full test battery, headless Chromium verification & documentation | Completed (`6/6` Python, `14/14` TS, `npm run ayat:doctor`, live E2E, Chromium `0 errors / 0 warnings`). |
