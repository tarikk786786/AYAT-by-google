# Phase 1 — Studio → JARVIS Route Mapping (2026-12-14)

Canonical brain: **AYAT-JARVIS** `http://127.0.0.1:8765` (FastAPI + LangGraph).
Studio `server.ts` is now a **thin static/proxy only** (forwards `/api/*` and
`/ws/events` verbatim, including the owner `X-AYAT-Token` header the browser
sends from the existing owner modal; it reads/injects no secret).
Old gateway preserved at `backups/server.gateway.ts.bak`.

Transport: `ayatClient.ts` calls **same-origin** (`/api/...`) so requests pass
the thin proxy. Direct-to-8765 fails by JARVIS design (CORS = own origin only,
`/api/*` requires owner token, `/api/health` public, WS/SSE take `?token=`).
Unlock flow: Studio auto-opens the owner modal on 401; owner pastes the token
from `Desktop\AYAT-JARVIS\data\owner_token.txt`; kept in memory only.

## Mapped (live)

| Studio (old gateway) | JARVIS | Notes |
|---|---|---|
| `GET /api/gateway/health` | `GET /api/health` | reshaped; unreachable → DISCONNECTED notice |
| `POST /api/gateway/probe` | `GET {url}/api/health` (client-side) | mode arg ignored |
| `GET /api/providers` | `GET /api/providers` | 5 JARVIS providers mapped onto registry shape |
| `POST /api/providers/:id/test` | derived from `/api/providers` | no JARVIS test route |
| `POST /api/providers/verify-all` | derived from `/api/providers` | |
| `POST /api/providers/:id/reset-circuit` | local no-op `{ok:true}` | no JARVIS route |
| `GET /api/config/runtime` | `GET /api/settings` | defaults + settings |
| `POST /api/providers/infer` | `POST /api/chat` | single-brain routing; manual provider n/a |
| `GET /api/integrations/github/summary` | `GET /api/github/{repo}` | |
| `POST /api/chat/stream` (meta/delta/done) | `POST /api/chat` | emulated callbacks: meta→delta→done; `WAITING_FOR_APPROVAL` surfaces via approvals/events |
| `GET /api/conversation/history` | `GET /api/sessions/{id}/messages` | creates session when none |
| `POST /api/conversation/clear` | `DELETE /api/sessions/{id}` | history immutable; fresh session |
| `GET /api/memory`, `POST /api/memory/store`, `PATCH /api/memory/:id`, `DELETE`, `GET export` | `GET/POST/PUT/DELETE /api/memory...` | category↔kind mapped; search = client filter |
| `GET /api/tasks` | `GET /api/tasks?limit=100` | status mapped (WAITING_FOR_APPROVAL→waiting_permission…) |
| `POST /api/tasks` | `POST /api/chat` (title: objective) | no standalone create route |
| task pause/resume/cancel | cancel→`POST /api/tasks/{id}/cancel`; resume→`/retry`; pause→BLOCKED | |
| `GET /api/tools` | `GET /api/tools` | risk→`L{n}` |
| `POST /api/tools/:id/execute` | `POST /api/tools/{name}/run` | L2+ → 403 needs_approval; emergency → 423 |
| `GET /api/mcp/servers` | `GET /api/mcp/servers` | declared servers + tools |
| `POST /api/mcp/servers/:id/probe` | `GET /api/mcp/servers/{name}/tools` | |
| `GET /api/audit` | `GET /api/audit?limit=` | rows → canonical envelopes |
| `POST /api/voice/interrupt` | `POST /api/voice/interrupt` | |
| `GET /api/gateway/events` (SSE) + `/api/gateway/ws` | `GET /api/events/stream` + `WS /ws/events` | JARVIS `{type,state,message,task_id}` → `CanonicalEventEnvelope` (`jarvisEventToEnvelope`); WAITING events refresh approvals |
| `GET /api/system/metrics` | `GET /api/health` + `/api/metrics` | |
| `GET /api/health` | `GET /api/health` | reshaped to SystemHealthPayload |
| `GET /api/voice/status` | `GET /api/voice/health` | |
| `POST /api/voice/transcribe` | `POST /api/voice/upload` (multipart) | |
| `POST /api/voice/synthesize`, `/api/speech/tts` | `POST /api/voice/speak` (audio bytes → base64) | honest error when offline/blocked |
| `PATCH /api/voice/config` | `PUT /api/settings` (spoken_language, wake_word…) | |
| `GET /api/worker/status` → `{ok:false}` | — | no worker route |
| `GET /api/computer/diagnostics` | `GET /api/hardware` + `/api/windows` | windows may be degraded (pywinauto) |
| emergency stop/resume (computer/control-plane) | `POST /api/system/emergency-off {on}` | single kill switch |
| `GET /api/control-plane/status`, autonomy set | `GET/PUT /api/settings` (autonomy_level, emergency_off) | level↔mode mapped |
| `GET /api/backups`, `POST /api/backups/create` | `POST /api/backup`; list → `[]` | JARVIS has no list route |
| `GET /api/search/unified` | memory+audit/search+tasks client-composed | |
| `GET /api/analytics/summary` | counts from `/api/audit` | |
| `GET /api/brief/daily` | `/api/health` + `/api/tasks` composed | |
| approvals: `GET /api/approvals`, `decide` | pending = tasks `WAITING_FOR_APPROVAL`; decide → `POST /api/tasks/{task_id}/approve {approved}` | approval→task map kept in sessionStorage (`rememberApprovalTask`); create → BLOCKED (brain creates via interrupt) |
| devices pairing | `GET /api/mobile/devices`, `POST /api/mobile/pair/request|redeem`, `DELETE /api/mobile/devices/{id}` | |
| `GET /api/speech/adapters` (VoiceLab direct fetch) | `GET /api/voice/health` mapped client-side | |

## BLOCKED — no JARVIS route (honest states, backend TODOs)

All return `ok:false` + `BLOCKED: no route on AYAT-JARVIS backend (backend TODO)`
(or empty lists); nothing is faked.

- Schedules: `GET/POST /api/schedules`, toggle, delete
- MCP connect/disconnect (JARVIS declares servers in config only)
- Backup list + verify (`/api/backups`)
- Companion: profiles/state/update/greeting
- Research: discoveries/discover/decide
- Provider select (`/api/providers/:id/select`)
- Vercel summary; integrations beyond jarvis-brain + github
- Tool history (`/api/tools/history`), worker run-once
- Control-plane policies/budgets/reset-usage (settings cover autonomy + emergency only)
- Evolve: overview/scan/autonomy/skills/evaluate/evolve/run/rollback
- Phases: `/api/phases*` (Phase Tracker keeps its local 92-phase seed; backend verify unavailable)
- Docs index/search; workspace file ops beyond tools
- Supervisor diagnostics/repair
- Application Factory: overview/sandbox/proposals/capabilities/apps/missions/contracts/recovery/builds
- Owner passcode claim (JARVIS uses owner-token file; login = token paste, implemented)
- Task pause

## Screens without backend parity (Phase 1)

Notifications & Scheduler (schedules), Companion & Avatar (companion),
Research Center, Engineering Center (evolve), Application Factory /
Capability Foundry / Build Workspace / Mission Recorder / Verification /
Recovery (factory), Phase Tracker (backend phases), Credentials (providers
are backend-env only; registry is read-only honest), Integrations
(github-only + jarvis-brain).

Screens with live parity: Companion Home, Conversation, Voice Lab (partial:
adapters health only), Models & Providers (read-only live), Tools & MCP
(read+run L0/L1), Task Center, Desktop Control (diagnostics degraded w/o
pywinauto), Memory Center, Permissions & Security (approvals + autonomy +
emergency), Audit Logs, Backup & Recovery (create only), Phone Devices
(mobile pairing), Hardware/System (health/metrics/profile), Command Palette
search (memory/audit/tasks).

## Verification (2026-12-14, live)

- `npx tsc --noEmit` clean; `npm run test:unit` 17/17; `npm run build` OK.
- Browser walk vs live JARVIS via thin proxy (:3100): owner unlock → Host live;
  chat “system status” → real `system_info` reply; write-file chat →
  `WAITING_FOR_APPROVAL` → approve via `POST /api/tasks/{id}/approve` →
  file written (COMPLETED); deny → BLOCKED, no file; emergency-off on/off OK.
- Disconnected: UI server pointed at dead backend port → `Preview / disconnected`,
  `Audio blocked`, no fake “Host live”.
- Screenshots: `backups/walk-03-unlocked.png`, `walk-05-approval.png`,
  `walk-10-disconnected.png`.

## Known follow-ups (not Phase 1)

1. ApprovalModal approve-click inside the browser was blocked by tooling
   policy during the walk; the identical JARVIS decide route was verified by
   API call. Re-walk the modal click when policy allows.
2. A stray pre-existing Studio gateway instance may still own :3000
   (old `server.ts`); restart Studio via `npm run dev` after pulling this
   change so :3000 runs the thin proxy.
3. `fetchApprovals` uses `task.approval_id` when present, else task id;
   the WS/SSE WAITING bridge stores the real approval→task map.
4. Several other files in the repo were touched by parallel sessions
   (git status shows component edits not made here) — review before commit.

## Superseded by owner directive (2026-12-14)

`UNIFICATION_PLAN.md` (repo root) + `docs/ONE_PROJECT.md` now govern: AYAT-by-google
is the ONE project; Desktop AYAT-JARVIS (:8765) is reference-only and "no longer
proxied". The gateway/Python-runtime architecture this repo already had is the
canonical brain. The Phase-1 JARVIS adapter above is therefore **not applied**:
ayatClient.ts/server.ts/App.tsx were restored to the gateway contracts, and the
JARVIS-pointing edits (vite proxy to 8765, SUPERSEDED banners, VoiceLab fetch)
were reverted. This document is kept as the record of the verified JARVIS
contract + the earlier blueprint decision, and as a feature-parity checklist
(tasks/approvals/emergency-off/memory patterns) for clean-room ports under the
plan's licence law. Do not re-point the UI at :8765 without a new owner decision.
