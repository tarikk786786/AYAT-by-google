# AYAT Studio — Restoration Test Report

**Test Date:** 2026-12-10  
**Environment:** Linux Container · Node.js v22.23.5 · Python 3.11.2 · SQLite 3.40.1 (FTS5) · Headless Chromium (`playwright-cli`)

---

## 1. Automated Test Suite Results

| Test Suite | Command / Method | Result | Notes |
|---|---|---|---|
| **TypeScript Production Build** | `compile_applet` (`vite build`) | **PASS** | Clean bundle generated |
| **TypeScript Strict Typecheck** | `lint_applet` (`tsc --noEmit`) | **PASS** | 0 errors |
| **Python Runtime Unit Suite** | `python3 -m unittest discover -s ayat_runtime/tests -v` | **5/5 PASS (`0.066s`)** | SQLite v2 migration, Urdu/Arabic/Hinglish FTS5, secret block, HMAC approvals, tool gating, barge-in, SHA-256 restore drill |
| **Frontend Logic Unit Suite** | `node --experimental-strip-types --test src/lib/ayatEngine.test.ts` | **14/14 PASS (`426ms`)** | Bidi/RTL isolation, Hinglish/Urdu spoken lock, provider failover order |

---

## 2. Live End-to-End API, SSE & SQLite Verification (`11/11 PASS`)

Executed live against `http://localhost:3000`:

1. `GET /api/health` -> `200 { ok: true, schemaVersion: 2, providers: ["gemini"] }`
2. `GET /api/runtime/capabilities` -> `200` (7 capabilities accurately classified)
3. `GET /api/system/metrics` -> `200` (`gateway_cloud_container_live`, real RAM & CPU)
4. `POST /api/memory/store` (Urdu + Hinglish) -> `201`, followed by Urdu FTS5 query `"محفوظ"` -> `200 hits: 1`, secret payload -> `400 ok: false`, `DELETE` -> `200 true`
5. Task Lifecycle (`POST /api/tasks` -> `pause` -> `resume` -> `cancel`) -> `200` persisted in SQLite (`paused -> running -> cancelled`)
6. Schedule Lifecycle (`POST /api/schedules` -> `toggle` -> `DELETE`) -> `200` persisted in SQLite
7. Tool Execution -> `system.health` returned `200 ok: true`; `desktop.send_external_message` rejected with `403 approval_required`
8. Voice True Barge-In (`POST /api/voice/interrupt`) -> `200 { interrupted: true, flushedChunks: 3, ttsCancelled: true, latencyMs: 0.017, state: "listening" }`
9. SQLite Hot Backup + Staging Restore Drill -> `201` + `200 { ok: true, integrity: "ok" }`
10. Live SSE Streaming Chat (`POST /api/chat/stream` via Gemini 2.5 Flash) -> `200 hasDelta: true, hasDone: true`
11. `GET /api/audit?limit=5` -> `200 count: 5`

---

## 3. Headless Chromium Visual & DOM Verification (`PASS`)

- **Desktop (`1440×900`):** `title: "AYAT Studio — Unified Personal AI Control Console"`, `overflowX: false` (`scrollWidth: 1440`), `canvasCount: 1` (Three.js 3D VXE Core), `navButtons: 26`, `@xyflow/react` workflow graph rendered cleanly, Memory Center, Schedules & Alerts, and Audit Logs verified visually.
- **Mobile (`390×844`):** `overflowX: false` (`scrollWidth: 390`), zero horizontal clipping.
- **Browser Console (Final Verification Round):** **`Errors: 0, Warnings: 0`**.
