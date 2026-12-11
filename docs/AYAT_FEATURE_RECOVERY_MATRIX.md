# AYAT — Feature Recovery Matrix

Status Definitions:
- **WORKING** — Real implementation verified by passing automated or live runtime tests.
- **PARTIAL** — Real implementation exists and works for available scope, with optional adapters/modes pending.
- **MOCK** — Demonstration fixture only (isolated behind explicit `SAMPLE` toggle, default OFF).
- **BLOCKED** — Real integration boundary implemented; external hardware, OS, or API credentials unavailable in this container.
- **MISSING** — Not implemented.

| Area | Feature | Status | Verification Evidence |
|---|---|---|---|
| **Runtime Foundation** | Cross-platform Python discovery (`AYAT_PYTHON`, `.venv`, `py -3`, `python`, `python3`) | **WORKING** | `npm run ayat:doctor` resolved `python3` `3.11.2`; Windows `py -3` code path ready |
| **Runtime Foundation** | Supervised persistent Python daemon (`daemon.py`) with restart backoff & clean shutdown | **WORKING** | Verified identical PID (`447`) across `/api/health` calls; zero orphan processes |
| **Runtime Foundation** | Real `/api/health`, `/api/health/live`, `/api/health/ready`, `/api/gateway/health` | **WORKING** | Live HTTP 200 component health separation verified |
| **Runtime Foundation** | `npm run ayat:doctor` diagnostic CLI | **WORKING** | Executed cleanly; verified Node, npm, Python, SQLite v3, env flags, daemon ping |
| **AI Brain** | Centralized Python 18-step AI Brain (`orchestrator.py` + `llm_router.py`) | **WORKING** | Live SSE streaming via `POST /api/chat/stream` (`authority: "python_brain"`) |
| **AI Brain** | Multi-provider LLM inference (Gemini live; OpenRouter/Groq/DeepSeek/NVIDIA/AIMLAPI/HF/Sarvam adapters) | **PARTIAL** | Gemini 2.5 Flash **WORKING** live; other 7 providers **BLOCKED** by missing API keys |
| **Memory** | SQLite WAL Schema v3 + Unicode61 FTS5 (English, Hinglish, Urdu, Arabic) + Secret Rejection | **WORKING** | Verified in `test_01` + live E2E |
| **Companion** | Persistent Jarvis personality & emotion sliders (`companion_state` SQLite table) | **WORKING** | `PATCH /api/companion` (`warmth: 84`) persisted & verified visually in Chromium |
| **Tools** | Verified Tool Registry + SQLite `tool_executions` history + False-success elimination | **WORKING** | `system.health` verified; `desktop.send_external_message` refuses fake `dispatched: true`; `github.list_issues` honestly reports missing `GITHUB_TOKEN` |
| **MCP** | Real MCP JSON-RPC 2.0 client (`stdio` & SSRF-safe `http`: `initialize`, `tools/list`, `tools/call`) | **WORKING** | `test_06` verified live stdio handshake, tool discovery, execution & teardown |
| **Task Engine** | Persistent background task worker (`PersistentTaskWorker`) with verified checkpoints | **WORKING** | `test_05` verified queued -> running -> completed (`100%`) via real tool execution |
| **Voice** | Hinglish & Urdu spoken language lock + wake-word detector + echo floor + true barge-in cancellation | **WORKING** (Software) / **BLOCKED** (WASAPI HW) | `test_02`, `test_03`, and live `/api/voice/interrupt` (`0.049 ms`) pass; physical mic/speaker requires Windows Mode A |
| **Voice** | Cloud STT/TTS (Groq Whisper / Sarvam Bulbul) | **BLOCKED** | Missing `GROQ_API_KEY` / `SARVAM_API_KEY` |
| **Computer Control** | Emergency stop + HMAC approval gate + Windows `pywinauto` / `Playwright` boundary | **WORKING** (Safety Gate) / **BLOCKED** (Windows GUI) | Emergency stop & 403 gating verified; Windows UIA requires Windows 10/11 host |
| **Security** | Owner scrypt auth (`/api/auth/*`), same-origin guard, SSRF allowlist, rate limiter, secret redaction | **WORKING** | Verified via `test_06`, `ayatEngine.test.ts` (14/14), and live `/api/auth/status` |
| **Dashboard** | 26-screen live SPA, 3D WebGL VXE Core, XYFlow task graph, `sampleDataEnabled = false` default | **WORKING** | Verified in headless Chromium `1440×900` & `390×844` (`SAMPLE: OFF`, `0 errors, 0 warnings`) |
| **Sample Fixtures** | Optional preview fixtures (`SAMPLE_CONVERSATION`, `SAMPLE_TASKS`, etc.) | **MOCK** | Explicitly badged `SAMPLE`, disabled by default (`sampleDataEnabled = false`) |
| **Git Operations** | Branch `fix/ayat-full-runtime-restoration`, commits, remote push | **BLOCKED** | Workspace snapshot has no `.git` directory or remote credentials |
