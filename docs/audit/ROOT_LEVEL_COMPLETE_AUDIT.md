# AYAT Studio — Root-Level Complete Audit Report

**Audit Scope:** Full workspace root (`/app/applet`) across Frontend (`src/`), Node Integration Gateway (`server.ts`, `src/server/`), Persistent Python Runtime (`ayat_runtime/`), SQLite Schema, Scripts (`scripts/ayat-doctor.ts`), Dependencies (`package.json`), and Live Surface Behavior.

> **Environment Note (Repository VCS):** No `.git` directory is present in `/app/applet`. All changes are verified directly against the workspace files on disk with deterministic unit tests, Python runtime tests, build/typecheck, `ayat-doctor`, `bun audit`, and live headless Chromium Playwright verification.

---

## 1. Critical Security Findings Identified

| ID | Severity | Location | Finding | Target Remediation |
|---|---|---|---|---|
| SEC-01 | **Critical** | `server.ts` | Owner auth (`requireOwnerAuthIfEnabled`) only protected 3 routes (`PATCH /api/companion`, `POST /api/mcp/servers/:id/probe`, `POST /api/computer/resume`), leaving chat, stream, memory CRUD, tool execution, tasks, schedules, approvals, backups, audit logs, provider mutations, speech TTS, MCP connect/disconnect, and WebSocket/SSE unauthenticated when `protectionActive=true`. | Enforce `requireOwnerAuthIfEnabled(pythonRuntime)` across ALL mutating and sensitive routes, `/api/gateway/events` SSE, and WebSocket `/api/gateway/ws` upgrades (supporting `Authorization: Bearer` header, `X-AYAT-Owner-Token`, and WS `?token=` plus Origin check). |
| SEC-02 | **High** | `src/lib/ayatClient.ts` | Owner Bearer session token was persisted in browser `sessionStorage` (`ayat_owner_session_token_v1`), violating non-Firebase Bearer memory-only policy; most API helpers also omitted `ownerAuthHeaders()`, and raw `fetch` calls existed in `VoiceLabScreen.tsx` / `ConversationScreen.tsx`. | Move owner Bearer token strictly into in-memory JS closure with unauthorized (`401`) listener callback to prompt `OwnerAuthModal`; attach `ownerAuthHeaders()` consistently to all authenticated helpers + WebSocket/SSE token query when unlocked. |
| SEC-03 | **High** | `ayat_runtime/ayat/tools/mcp_client.py` | `_http_rpc` used `urllib.request.urlopen()` without disabling HTTP redirects (`HTTPRedirectHandler`), creating a redirect-based SSRF bypass around `validate_mcp_http_url()`. | Enforce `_NoRedirectHandler` opener matching `llm_router.py`, validate every host via `validate_mcp_http_url()`, keep `http://` strictly limited to local loopback (`127.0.0.1` / `localhost`), and require `https://` for remote endpoints. |
| SEC-04 | **Medium/High** | `package.json` (`monaco-editor@0.58.0` -> `dompurify@3.4.17`) | `bun audit` flagged 2 advisories in transitive `dompurify@3.4.17` (`GHSA-qm7q-q8h9-jg8q`, `GHSA-hrxw-jjj6-2g2j`, patched in `>=3.5.0`). | Override transitive `dompurify` to `^3.5.1` in `package.json` and re-run `bun audit` + `compile_applet`. |

---

## 2. Demo, Fake & Synthetic Behavior Audited

1. **Legacy `src/data/sampleStudioData.ts` (`992` lines):**
   - Contained `SAMPLE_CONVERSATION`, `SAMPLE_TOOLS`, `SAMPLE_TASKS`, `SAMPLE_RESEARCH`, `SAMPLE_WINDOWS`, `SAMPLE_HARDWARE`, `SAMPLE_INTEGRATIONS`, `SAMPLE_DEVICES`, `SAMPLE_MEMORIES`, `SAMPLE_APPROVALS`, `SAMPLE_BACKUPS`, `SAMPLE_UPDATES`, `SAMPLE_DAILY_PROPOSALS`, `SAMPLE_CODING_AGENTS`, `SAMPLE_EVENTS`.
   - Action: Extract only static specification/registry catalogs (`DEFAULT_PROVIDER_CATALOG`, `DEFAULT_PERMISSION_RULES`, `AYAT_19_SKILLS`) into `src/data/registryCatalog.ts`, delete `sampleStudioData.ts` completely, remove all `isSample` properties/UI banners (`ApprovalModal.tsx`, `src/types/ayat.ts`, `App.tsx`, `CommandCenterScreen.tsx`, `NewFeatureScreens.tsx`, `TrustAndDataScreens.tsx`, `WorkspaceScreens.tsx`), and remove `SAMPLE: ON/OFF` wording from `README.md`.
   - Preserve test-only `RTL_ACCEPTANCE_SAMPLES` in `src/lib/bidiScript.ts` (explicitly scoped to Section 10 UTF-8 / Naskh / Nastaliq verification).

2. **Synthetic Visualizer Motion (`src/components/VoiceVisualizer.tsx` & `src/screens/ExperienceScreens.tsx`):**
   - `VoiceVisualizer.tsx` fabricated animated sine-wave heights (`0.14 + 0.08 * sin(...)`, `0.24 * sin(...)`) during `idle`, `thinking`, and `speaking` even when `audioLevel === 0` and no `frequencyData` existed.
   - `AppearanceStudioScreen` passed hardcoded `audioLevel={0.2}` and `audioLevel={0.18}` into live orb/visualizer previews.
   - Action: Render flat baseline when silent/idle (`audioLevel === 0 && !frequencyData`), drive real waveform height strictly from live Web Audio `AnalyserNode` `frequencyData` or positive `audioLevel`, and wire real playback `AnalyserNode` metering in `VoiceLabScreen`.

---

## 3. Duplicate / Divergent Code Audited

1. **Dead Duplicate Helpers in `server.ts` (`resolveActiveChatChain`, `buildAyatSystemPrompt`):**
   - Unused since AI Brain authority moved inside `ayat_runtime/ayat/brain/orchestrator.py`. Removed completely.
2. **Divergent MCP Handling Between `ayat_runtime/bridge_cli.py` and `ayat_runtime/daemon.py`:**
   - `bridge_cli.py` implemented custom `mcp.list` / `mcp.connect` / `mcp.disconnect` SQLite logic (`registered_local_only`, omitting subprocess cleanup on disconnect), whereas `daemon.py` routed directly through `rt.mcp`.
   - Action: Unify `bridge_cli.py` to delegate `mcp.*`, `companion.*`, `worker.*`, and `research.*` directly to `AyatRuntime` (`rt`), ensuring CLI and daemon stay 100% identical.

---

## 4. Capability Gaps Upgraded in Repair

1. **Companion Personality, 20 Emotions, 6 Profiles & Hinglish/Urdu Greeting Engine:**
   - Upgrade SQLite schema to **v4** (`companion_state` extended with `profile_id`, `affection`, `sensibility`, `quiet_hours_start`, `quiet_hours_end`, `last_greeting_at`, `last_greeting_slot`, `last_social_intent`).
   - Expand `ayat_runtime/ayat/brain/companion.py` to support 20 authentic emotions, 6 cohesive companion personality profiles (`caring_companion` default, `sweet_girlfriend`, `playful_best_friend`, `calm_mature`, `intelligent_professional`, `balanced_personal_assistant`), social-intent detection in `orchestrator.py`, and time/inactivity/quiet-hours/cooldown-aware Hinglish & Urdu greetings (`/api/companion/greeting`, `/api/companion/profiles`).
   - Sync `VxeOrb` and `VxeCore3D` subtle expression/accent modulation to live `companionMood` and upgrade `CompanionAvatarScreen`.
2. **Scheduler Due-Job Execution (`ayat_runtime/ayat/automation/task_worker.py`):**
   - Extend `PersistentTaskWorker` to inspect `schedules WHERE enabled = 1`, compute/evaluate `next_run_at <= now`, safely execute scheduled runtime jobs (`system.health`, `memory.search`, `research.discover`), log execution/failure in `audit_events`, and advance `last_run_at` / `next_run_at`.
3. **Autonomous Open-Source Discovery (`ayat_runtime/ayat/brain/research_discovery.py` + `DailyIntelligenceScreen.tsx`):**
   - Query GitHub public Search REST (`api.github.com`) and HackerNews Algolia (`hn.algolia.com`) with strict permissive OSS license & zero-paid-subscription filtering, persist entries in SQLite `research_discoveries` (schema v4), and support persistent `Approve` / `Defer` / `Reject` decisions without simulated outputs.
