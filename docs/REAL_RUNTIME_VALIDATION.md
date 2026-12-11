# AYAT — Real Runtime Validation Log

This report captures the exact observed runtime outputs from the live server (`http://localhost:3000`) and SQLite WAL Schema v2 database (`/ayat_runtime/data/ayat.sqlite3`).

## 1. Python SQLite v2 & Bridge Validation
- **Runtime:** Python 3.11.2, SQLite 3.40.1 with `FTS5` enabled (`unicode61` tokenizer).
- **Schema Migrations Applied:** Version `1` (core tables + FTS5 triggers) and Version `2` (`mcp_servers` + `app_settings`) with pre-migration snapshot verified.
- **Database Integrity Drill:** Online SQLite hot backup generated a verified SHA-256 checksum and passed isolated staging `PRAGMA integrity_check` (`"ok"`).

## 2. Live AI Streaming & Memory Recall
- `POST /api/chat/stream` connected to Google Gemini (`gemini-2.5-flash`), queried SQLite FTS5 for matching user memories, streamed incremental SSE `delta` chunks followed by a `done` envelope, persisted user and assistant turns into SQLite `messages`, and wrote a redacted `chat.stream_completed` row into `audit_events`.

## 3. Realtime Transport (WebSocket & SSE)
- Browser session established live WebSocket connection (`/api/gateway/ws`) and received `ws.connected`, `ws.pong`, and `gateway.connected` envelopes, visible directly in `Command Center` and `Audit & Event Logs` (`WS LIVE`).

## 4. Visual Critique & Fix Loop (Ultra Mode)
- **Round 1 Chromium Inspection:** Detected 3 minor polish items: (1) single-word capability chip truncation (`"Tasks,"`), (2) tight spacing around `·` in the Mode C banner, and (3) a React Flow attribution console warning.
- **Fix Applied & Server Restarted:** Mapped explicit 2-word capability labels (`SQLite FTS5`, `Unified AI`, `Tasks Schedules`, `SQLite Backup`, `True Barge-In`, `Cloud Speech`), fixed banner dot spacing, ellipsized long XYFlow node labels cleanly, and removed `hideAttribution: true`.
- **Round 2 Chromium Re-Verification:** Confirmed clean rendering across Command Center (3D Core), Task Center (XYFlow), Memory Center, and Schedules & Alerts with **`0 errors, 0 warnings`**.
