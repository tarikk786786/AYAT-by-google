# AYAT Studio — Feature Recovery Matrix

Status legend:
- **LIVE_VERIFIED**: Executed and verified end-to-end against running server/SQLite/Chromium in this workspace.
- **IMPLEMENTED_WINDOWS_ONLY**: Real Python implementation exists in `/ayat_runtime/`, requires local Windows 10/11 host (Mode A) for hardware/OS verification.
- **NEEDS_CREDENTIALS**: Real adapter implemented; awaits server environment variables (`BLOCKED_BY_EXTERNAL_CREDENTIALS`).

| Subsystem | Feature | Recovery Status | Evidence / Verification |
|---|---|---|---|
| **Visual Core** | Three.js 3D WebGL Neural Core (`VxeCore3D`) + 2D HUD toggle | **LIVE_VERIFIED** | 8-part `THREE.Group` + `RoomEnvironment` rendered in Chromium (`1440×900` & `390×844`), 0 WebGL errors |
| **Navigation & Shell** | 26-screen Single-Authority Sidebar + Command Palette (`Ctrl+K`) + RTL/LTR toggle | **LIVE_VERIFIED** | Verified `navButtons: 26`, `overflowX: false` on desktop & mobile |
| **AI Brain & Streaming** | Live SSE streaming chat (`/api/chat/stream`) + SQLite memory recall + history persistence | **LIVE_VERIFIED** | Live Gemini 2.5 Flash stream (`200`, `hasDelta: true`, `hasDone: true`) persisted to SQLite |
| **Multi-Provider Failover** | 14-provider catalog + runtime selection (`/api/providers/:id/select`) + failover router | **LIVE_VERIFIED** (Gemini) / **NEEDS_CREDENTIALS** (others) | Gemini live; other 13 providers honestly report `not_configured` when env vars absent |
| **Persistent Memory** | SQLite WAL + Unicode61 FTS5 store, search (English/Hinglish/Urdu/Arabic), export, delete | **LIVE_VERIFIED** | Stored Urdu/Hinglish fact, FTS5 Urdu search (`"محفوظ"`) returned `hits: 1` |
| **Secret Redaction Guard** | Automatic blocking of API keys/passwords/tokens from entering memory | **LIVE_VERIFIED** | `POST /api/memory/store` rejected secret payload with `400 ok: false` |
| **Task Orchestration** | SQLite checkpointed tasks + Create/Pause/Resume/Cancel + `@xyflow/react` workflow graph | **LIVE_VERIFIED** | Lifecycle tested (`paused -> running -> cancelled`); XYFlow rendered with 0 console warnings |
| **Schedules & Alerts** | Dedicated screen + SQLite `schedules` CRUD & enable/disable toggle | **LIVE_VERIFIED** | `POST` -> `toggle (false)` -> `DELETE` verified live against SQLite |
| **Tools & MCP** | Permission-gated Python tool execution + SQLite MCP server registry (`mcp_servers`) | **LIVE_VERIFIED** | `system.health` returned `ok: true`; `desktop.send_external_message` blocked with `403 approval_required` |
| **Voice True Barge-In** | Python `TrueBargeInController` + WS broadcast (`POST /api/voice/interrupt`) | **LIVE_VERIFIED** (Engine) / **IMPLEMENTED_WINDOWS_ONLY** (WASAPI HW) | Verified `interrupted: true, flushedChunks: 3, ttsCancelled: true, latencyMs: 0.017` |
| **Spoken Language Lock** | Spoken AYAT locked to Hinglish & Urdu; written Arabic/Urdu script separation | **LIVE_VERIFIED** | Enforced in Python voice controller, UI `BidiText`, and 14/14 TS unit tests |
| **Backup & Recovery** | SQLite online hot backup + SHA-256 checksum + staging `PRAGMA integrity_check` drill | **LIVE_VERIFIED** | Snapshot created & verified live (`integrity: ok`) |
| **Audit & Event Logs** | Dedicated screen merging SQLite `audit_events` + live WebSocket/SSE stream + JSON export | **LIVE_VERIFIED** | Verified live WS + SQLite audit envelopes rendered in Chromium |
| **Host Telemetry** | Real container CPU/RAM/load metrics (`/api/system/metrics`) | **LIVE_VERIFIED** | Live OS metrics displayed in Command Center & Hardware screen (`LIVE · 1.28/4 GB`) |
| **Desktop & Multi-Display** | Windows UIA automation (`pywinauto`), HDMI/Display routing, PySide6 shell, PyInstaller `.exe` | **IMPLEMENTED_WINDOWS_ONLY** | Python modules & `.spec`/`.ps1` build scripts complete; blocked on Linux cloud container |
| **Browser Automation** | Playwright browser automation panel & Python controller | **IMPLEMENTED_WINDOWS_ONLY** | UI screen + Python controller wired; interactive local Chrome profile requires Mode A host |
