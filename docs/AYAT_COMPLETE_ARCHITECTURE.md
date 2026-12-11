# AYAT — Complete System Architecture

## 1. Authoritative Architecture Principles

AYAT is a companion-first personal AI operating environment designed for Tarik around a **single-authority runtime model**:

1. **Authoritative Python 3.11+ Core (`/ayat_runtime/`)**:
   - Owns durable SQLite WAL + Unicode61 FTS5 persistence (`/ayat_runtime/data/ayat.sqlite3`, Schema v2), migrations with pre-migration backups, memory secret redaction, HMAC-verified owner approvals, tool risk tiering, task checkpointing, schedule storage, audit logging, SHA-256 hot backups + staging restore drills, `TrueBargeInController`, FastAPI/WebSocket ASGI server, and Windows PySide6/pywinauto/Playwright host controllers.
2. **Express Full-Stack Gateway (`/server.ts`, Port 3000)**:
   - Serves the React/Vite SPA, bridges directly into `/ayat_runtime/bridge_cli.py`, executes server-side LLM routing and live SSE streaming (`/api/chat/stream`), enforces zero client-side API key exposure, streams canonical event envelopes over SSE (`/api/gateway/events`) and WebSocket (`/api/gateway/ws`), and exposes live container OS telemetry (`/api/system/metrics`).
3. **AYAT Studio Control Console (`/src/`)**:
   - 26-screen responsive React 19 + TypeScript + Tailwind v4 SPA with Zustand store (`/src/store/useAyatStore.ts`), interactive Three.js 3D WebGL Neural Core (`/src/components/VxeCore3D.tsx`), interactive `@xyflow/react` workflow topology, and strict bidirectional Arabic/Urdu RTL typography (`BidiText`, `Noto Nastaliq Urdu`, `Noto Naskh Arabic`).

## 2. Data & Control Flow

```text
[React 19 Studio UI (26 Screens + 3D VXE Core + XYFlow)]
        │  REST (/api/*) + SSE (/api/chat/stream, /api/gateway/events) + WS (/api/gateway/ws)
        ▼
[Express Gateway (server.ts, Port 3000)]
        ├──► Server-Side LLM Failover Router (Gemini 2.5 Flash LIVE; OpenRouter/Groq/DeepSeek/NVIDIA/AIMLAPI ready)
        ├──► Node OS Telemetry (/api/system/metrics)
        └──► Python Bridge (python3 ayat_runtime/bridge_cli.py)
                    ▼
          [Python 3.11+ AyatRuntime (/ayat_runtime/)]
                    ├──► SQLite WAL Schema v2 + Unicode61 FTS5 (sessions, messages, memories, tasks, schedules, approvals, mcp_servers, app_settings, audit_events, backups)
                    ├──► PermissionEngine (Safe / Moderate / High / Critical + HMAC Approval Gate)
                    ├──► TrueBargeInController (Hinglish & Urdu spoken lock, <1ms queue flush)
                    ├──► BackupManager (Online SQLite hot backup + SHA-256 + staging PRAGMA integrity_check)
                    └──► Mode A Windows Host Layer (PySide6 HUD, pywinauto UIA, Playwright, PyInstaller .exe)
```

## 3. Connection Modes

- **Mode A (Local Windows Host):** Full OS automation, PySide6 frameless HUD, WASAPI local mic/speaker barge-in, multi-display routing (`AYAT_LOCAL_URL`).
- **Mode B (Paired Relay):** Remote access via encrypted paired tunnel (`AYAT_PAIRED_RELAY_URL`).
- **Mode C (Cloud Preview — Active in Container):** Live Express gateway, live Gemini 2.5 Flash SSE streaming, live Python SQLite FTS5 persistence, live tools/tasks/schedules/backups/barge-in engine; Windows OS features explicitly labeled as requiring Mode A pairing.
