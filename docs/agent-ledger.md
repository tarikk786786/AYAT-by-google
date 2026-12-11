# AYAT Implementation Ledger

**Branch Note:** No `.git` metadata exists inside `/app/applet` (documented container workspace layout; no local branches/commits can be created in-container). Pre-edit codebase snapshot audited in full across `ayat_runtime/`, `server.ts`, `src/`, and `docs/`.

---

## [2026-12-10] Phase 0 — Complete P0–P3 Root Audit & Repair Plan

### Purpose & Scope
Audit every backend route, Python daemon module, SQLite schema, desktop shell, gateway proxy, and frontend screen to eliminate split-brain bypasses, non-persistent security state, missing approval creation, multi-word search bugs, missing inference cancellation, silent UI catches, and static screens.

### Confirmed Error Register (Pre-Edit Baseline)

| ID | Severity | Location | Root Cause | Planned Fix |
|---|---|---|---|---|
| **ERR-01** | **P0** | `server.ts` `/api/providers/infer` | Calls `callSingleInferenceProvider()` directly, bypassing Python `AyatControlPlane`, budgets, kill-switch, and audit log | Gate `/api/providers/infer` with `control_plane.check_llm` before call and `control_plane.record_llm` after call |
| **ERR-02** | **P0** | `ayat_runtime/ayat/security/permissions.py` | Ephemeral `secrets.token_bytes(32)` signing key & in-memory `_overrides` lost on restart; lacks 4 autonomy modes, domain allowlists, workspace bounds, and execution budgets | Add Schema v7 (`control_policies`, `execution_budgets`, `control_checkpoints`), persist `_internal.approval_hmac_key`, build `AyatControlPlane` (`manual|assisted|supervised|autonomous`) |
| **ERR-03** | **P0** | `server.ts` + `bridge_cli.py` approvals | No `POST /api/approvals` route; UI invents client-only `apr-*` IDs that no-op on decide; `approvals.decide` neither mints `ApprovalToken` nor unblocks `waiting_permission` tasks | Add `POST /api/approvals`, mint `approvalToken` on approve, unblock matching `waiting_permission` tasks -> `queued` |
| **ERR-04** | **P0** | `ayat_runtime/ayat/tools/registry.py` | No Control Plane budget/kill-switch check in `execute()`; unbounded `_idempotency_cache` dict; missing capability metadata (`supportedPlatforms`, `resourceTier`, `auditEnabled`, `tested`) | Enforce `control_plane.authorize_execution`, cap cache via `OrderedDict(512)`, enrich `list_tools()` metadata |
| **ERR-05** | **P0** | `server.ts` rate limiter | `rateBucket` Map never prunes expired windows and throttles lightweight `/api/health/live` & `/api/system/metrics` polling | Prune expired entries every sweep and exempt read-only health/metrics endpoints |
| **ERR-06** | **P1** | `daemon.py`, `orchestrator.py`, `llm_router.py`, `pythonRuntime.ts`, `server.ts` | `runtime.cancel` only drops post-completion SSE frames; `execute_turn` & `LLMRouter` don't poll `cancel_event`; `pythonRuntime` lacks `AbortSignal` | Propagate `threading.Event` down to `LLMRouter` & streaming loop; bind HTTP `close` -> `AbortController` -> NDJSON `cancel` frame |
| **ERR-07** | **P1** | `ayat_runtime/ayat/memory/service.py` | Multi-word queries wrapped in double quotes as single adjacent phrase (`"Tarik sqlite"`); fallback `LIKE` also requires adjacent match | Tokenize FTS5 query cleanly (`"tok1" "tok2"`, `OR`/per-token `LIKE` fallback) while preserving secret redaction & Arabic/Urdu UTF-8 |
| **ERR-08** | **P1** | `server.ts` `/api/gateway/events` & WS | `localAyatStatus` hardcoded `'disconnected'` even when embedded Python daemon is ready | Reflect live daemon readiness & `AYAT_LOCAL_URL` probe state |
| **ERR-09** | **P1** | `src/App.tsx`, `TrustAndDataScreens.tsx`, `ConversationScreen.tsx`, `VoiceLabScreen.tsx`, `OperationsScreens.tsx`, `WorkspaceScreens.tsx` | Empty `catch {}` blocks hiding errors; duplicate unconditional WS+SSE; Gmail ID mismatch (`int-gmail` vs `gmail`); static Permission/Phone/Updates screens; unpersisted VAD sliders; non-Hinglish/Urdu raw `speechSynthesis`; clickable `<div onClick>` cards | Surface real `statusBanner` errors, WS primary + SSE fallback, fix `'gmail'` ID, build full Autonomy & Control Plane Center, wire live Pairing / Supervisor Diagnostics / VAD Config persistence, guard TTS with `validateSpokenLanguage`, use native `<button type="button">` |
| **ERR-10** | **P1** | `desktop_qt.py`, `ayat/api/app.py` | `desktop_qt.py` uses blind `sleep(0.8)`, `:3000` default URL, empty `QIcon()`, missing hide-to-tray & clean shutdown; `app.py` lacks Control Plane/tasks/approvals/pairing/supervisor/voice routes | Add `/health` backoff polling, Mode A FastAPI fallback URL, `QPixmap` tray icon, `closeEvent` hide-to-tray, `uvicorn.Server.should_exit` cleanup; expand FastAPI routes + SPA static serving |
| **ERR-11** | **P3** | `ayat_runtime/requirements.txt` | Header falsely labels LGPL-3.0 `PySide6` & GPL/LGPL `edge-tts` as permissively licensed | Annotate per-package licenses accurately |

### Risk & Rollback Strategy
- **Data Safety:** Schema v7 migration triggers SQLite hot backup (`BackupManager`) before applying DDL (`CREATE TABLE IF NOT EXISTS`). Existing user rows in `sessions`, `messages`, `memories`, `tasks`, `schedules`, `approvals`, `mcp_servers`, `app_settings`, `audit_events`, and `paired_devices` remain untouched.
- **Auth Continuity:** Existing scrypt passcode & Bearer token logic remains compatible; `_internal.*` settings are excluded only from read/export payloads.
- **Verification Gate:** Every stage must pass Python `unittest` (`test_ayat_runtime.py`), TS `node:test` (`tsx --test src/lib/ayatEngine.test.ts`), `compile_applet`, `lint_applet`, and live Chromium `playwright-cli` inspection.

---

## Active Stage Log
- **Stage 1 (Phase 0 Docs):** Completed `/docs/AYAT_COMPLETE_ARCHITECTURE.md` and initialized `/docs/agent-ledger.md`.
- **Stage 2 (Next):** Python Database v7 + `AyatControlPlane` + `PermissionEngine` + `ToolRegistry` + `MemoryService` + `orchestrator/llm_router` cancellation.
