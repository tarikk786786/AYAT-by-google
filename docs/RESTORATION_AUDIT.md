# AYAT Studio — Restoration Audit

**Date:** 2026-12-10  
**Project:** AYAT — Unified Personal AI Companion & Operating Environment (Creator: Tarik)  
**Target Environment:** Full-stack React/TypeScript SPA + Express Gateway (`/server.ts`) + Python 3.11+ Unified Runtime (`/ayat_runtime/`)

---

## 1. Repository & Git History Inspection

- **Git Metadata Check:** The active workspace snapshot does **not** include a `.git` directory (`fatal: not a git repository`). No commit hashes or synthetic git diffs are claimed.
- **Forensic Baseline:** All restoration gaps were identified directly by auditing `/server.ts`, `/src/`, `/ayat_runtime/`, `/docs/`, and `/public/assets/aistudio/AYAT_Ultimate_Agent_Executable_Master_Specification_c8384756.md`.

---

## 2. Pre-Restoration Gaps Identified

| Layer | Pre-Restoration State | Gap Impact |
|---|---|---|
| **Express Gateway (`/server.ts`)** | Handled `/api/health`, `/api/providers`, `/api/chat` (non-streaming), SSE `/api/gateway/events`, WS `/api/gateway/ws`, and `/api/config/env-status`. Did **not** bridge into Python SQLite persistence. | Memory, tasks, schedules, approvals, tools, MCP, backups, and voice barge-in were disconnected from persistent storage. |
| **Streaming Chat** | Synchronous JSON `/api/chat` only. | No live token-by-token SSE streaming or automatic SQLite FTS5 memory recall/persistence. |
| **SQLite Schema** | Schema v1 in `/ayat_runtime/ayat/db/database.py` lacked `mcp_servers` and `app_settings` tables. | Could not persist MCP server registrations or runtime preferences cleanly. |
| **Visual Core & Workflows** | 2D SVG `VxeOrb` only; static task list without interactive visual workflow graph. | Missing Three.js 3D WebGL Neural Core and `@xyflow/react` workflow topology. |
| **Screen Coverage** | 22 screens in sidebar; missing dedicated screens for Browser Automation, Schedules & Alerts, Multi-Display, and Audit & Event Logs. | Incomplete operational visibility across all 92-phase subsystems. |
| **Host Telemetry** | Static sample hardware numbers in preview mode. | No live container CPU/RAM telemetry endpoint (`/api/system/metrics`). |

---

## 3. Restoration Actions Completed

1. **Python SQLite v2 Runtime & Bridge (`/ayat_runtime/ayat/db/database.py`, `/ayat_runtime/bridge_cli.py`)**:
   - Upgraded SQLite WAL + Unicode61 FTS5 database to **Schema Version 2** with pre-migration hot backup and automatic creation of `mcp_servers` and `app_settings` tables.
   - Built deterministic JSON CLI bridge (`bridge_cli.py`) exposing 24 operations across health, brain context, conversation history, FTS5 memory, tasks, schedules, approvals, MCP servers, true voice barge-in (`TrueBargeInController`), settings, permission-gated tools, audit logs, and SHA-256 backups/restore drills.
2. **Express Gateway Full API & Realtime Wiring (`/server.ts`)**:
   - Connected Express to Python SQLite via `runPythonBridge(op, payload)`.
   - Added live SSE streaming (`/api/chat/stream`), complete REST inventory for memory, tasks, schedules, tools, MCP, approvals, audit, backups, voice barge-in, integrations, capabilities, and real host metrics (`/api/system/metrics`).
   - Added live WebSocket fan-out (`broadcastWsEvent`) on mutations over `/api/gateway/ws`.
3. **Frontend Restoration (All 26 Screens Live-Connected)**:
   - Built 8-part composite Three.js 3D WebGL Neural Core (`/src/components/VxeCore3D.tsx`) with software WebGL detection (`afterDraw` pacing), pointer orbit drag, reduced-motion fallback to 2D `VxeOrb`, and full GPU disposal.
   - Added Zustand runtime store (`/src/store/useAyatStore.ts`), interactive `@xyflow/react` agent workflow graph in `TaskCenterScreen`, and 4 new dedicated operational screens (`/src/screens/NewFeatureScreens.tsx`).
   - Preserved all working Arabic/Urdu RTL (`BidiText`, `Noto Nastaliq Urdu` / `Noto Naskh Arabic`), Hinglish & Urdu spoken lock, 92-Phase Tracker, and explicit `SAMPLE` fixture badges.

---

## 4. Honest Environment Boundaries

- **Verified Live in Cloud Container (Linux, Node v22.23.5, Python 3.11.2, SQLite 3.40.1 FTS5):** Express gateway, WebSocket/SSE, Python SQLite FTS5 persistence, live Gemini 2.5 Flash SSE streaming, TrueBargeInController queue flush, permission-gated tools, SHA-256 hot backup + `PRAGMA integrity_check` staging restore drill, and headless Chromium UI (`1440×900` & `390×844`).
- **Requires External Credentials (`BLOCKED_BY_EXTERNAL_CREDENTIALS`):** OpenRouter, Groq, DeepSeek, NVIDIA, AIMLAPI, HuggingFace, Sarvam, GitHub, Vercel, and cloud OAuth connectors (no keys injected in container except `GEMINI_API_KEY`).
- **Requires Local Windows 10/11 Host (Mode A):** PySide6/Qt6 frameless desktop overlay, `pywinauto` UIA automation, WASAPI hardware microphone/speaker acoustic barge-in, and PyInstaller `.exe` packaging execution.
