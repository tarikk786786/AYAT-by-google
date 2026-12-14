# AYAT — Current Implementation vs Blueprint (evidence base, 2026-12-14)

All statements below are backed by file/line evidence inspected in this audit
session. Where the frontend audit agent (retry in flight) cannot confirm, the
item is marked PENDING rather than assumed.

## Live paths

Entry: `server.ts` (Express gateway) binds `0.0.0.0:PORT` (default 3000)
(`server.ts:53,3664`), spawns ONE persistent Python daemon
`ayat_runtime/daemon.py` over stdio newline JSON-RPC
(`src/server/pythonRuntime.ts`), holding one `AyatRuntimeContainer`
(`daemon.py:1-14`). Browser → server.ts:3000 → stdio → Python daemon.

Standalone FastAPI `ayat.api.app:main` (uvicorn `127.0.0.1:8000`,
~52 routes `app.py:633-972` + `/ws/events`) wraps the same container but is a
thinner, unauthenticated loopback/CORS-only surface; gateway expects it absent.
Two Python surfaces = drift risk, not yet reconciled.

PySide6 `desktop_qt.py` finds/starts the gateway — shell only, not the brain.
`bridge_cli.py` (~1278 lines) is the legacy op-dispatch library the daemon
delegates to.

## Backend: verified-working (wired)

| Component | Evidence | Gap vs blueprint |
|---|---|---|
| Conversation/text path | `POST /api/chat` (`app.py:686`), history limit 10, streaming `brain.stream` chunks + cancellation, empty-input rejection | Voice turns use separate bridge ops, not same trace (BRAIN-01 risk) |
| Task lifecycle | `PersistentTaskWorker` (`automation/task_worker.py`): lease 300s, atomic claim, cancel, checkpoint text/progress, `waiting_permission` pause; crash-requeue up to max_attempts | Started only with `start_work=True`; not LangGraph checkpointing |
| Policy/approval | Tiers read_only/reversible/external/irreversible/admin (`permissions.py`); `AyatControlPlane.authorize_execution` (budgets, fail-closed init `emergency_locked=1` seed, HMAC approval tokens bound to exact args) | Tiers named differently than L0-L3 but equivalent semantics |
| Tool registry | `ToolDefinition` schema/timeout/tier/`implementation_status`, arg validation, policy check, execution history + audit, in-memory idempotency cache; ~20 built-ins | Brain auto-runs only 3 hard-coded safe tools by intent |
| Memory | `MemoryService` (`memory/service.py`): secret rejection/redaction, provenance/confidence/scope/sensitivity/retention, FTS5+LIKE, CRUD/export | **Project isolation enforced** (Phase 2): migration 13 adds `projects` table + `project_id` on `memories` with index; `add_memory`/`search`/`list_memories` thread `project_id`. `test_27` proves cross-project leakage prevented; `test_28` proves backup restores onto clean instance preserving schema v13 + seeded memory (commit d6eda1c). |
| Providers | `PythonLlmRouter` real: capability specs, SSRF-safe allowlists, no-redirect, circuit breakers, failover, honest unavailable errors | Ollama first in every failover chain when local enabled (BRAIN-02 at risk); TS gateway duplicates provider intelligence (CORE-001/BRAIN-01 gap) |
| Voice | `TrueBargeInController`: state machine, echo-floor gate, brain-cancellation registry | No `silero_vad.onnx`, no `hey_ayat.onnx`, no Whisper model dir, no Piper voice model → honest fallbacks only; physical voice evidence absent |
| Windows/browser | pywinauto diagnostics/`list_windows` real; Playwright browse-read slice real (approval-gated, URL re-checked, thread-locked, read-only) | Most desktop ops `blocked_unverified_operation`; no scoped file ops / allow-listed terminal |
| Research | `ResearchDiscoveryService` real: GitHub+HN, SSRF-guarded, licence-scored, persisted | No general web search/fetch, no claim→source mapping (RESEARCH-001/002) |
| MCP | Stdio JSON-RPC client: no shell, binary allowlist, HTTP mode, discover/call/disconnect | Reachable by brain only if registered into ToolRegistry |
| Ops/backup | `BackupService`: SQLite online backup, SHA-256, staging restore drill + integrity check | No deploy/rollback execution; `verify_update_manifest` checks hash+flag only; UPD-02 not evidenced |

## Backend: missing / stub-adjacent

- **LangGraph**: zero imports, zero deps. Blueprint ADR-001 mandates one LangGraph entry point with typed state + checkpointer + approval interrupts. Current manual orchestrator + separate planner approximate parts but are not the mandated component. Crash idempotency is in-memory only → crash after tool execution can repeat final non-read step.
- **Agent roles** NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP: grep = 0 hits in backend code. Only `assigned_agent='AYAT Orchestrator'`.
- **Projects/resource_metrics/provider_settings tables**: absent; env + app_settings used instead; no psutil in Python (`server.ts` CPU% from loadavg — fabricated-ish). PERF-01 unevidenced.
- **Voice models**: none on disk (`hey_ayat.onnx`, `silero_vad.onnx`, whisper, piper voice).
- **Second brain**: `server.ts` duplicates provider registry/routing/circuits + direct `@google/genai` calls + TS `/api/providers/infer` chain.

## Dependency/install drift

`requirements.txt` declares fastapi, sqlalchemy, alembic, playwright,
pywinauto, faster-whisper etc. `.venv` contains only a subset (numpy,
onnxruntime, openwakeword seen). `pyproject.toml` declares **no dependencies**.
Code uses stdlib sqlite3/urllib, not sqlalchemy/httpx. `data/config/secrets.json`
exists on disk — contents unaudited.

## Frontend: partially audited (own inspection + agent retry pending)

Confirmed by direct inspection:
- `src/App.tsx` 1,858 lines; `activeScreen` state default 'command-center'
- 11 screen files under src/screens (CommandCenterScreen 27.8K,
  ConversationScreen 24.6K, ExperienceScreens 33.2K, FactoryScreens 37.2K,
  NewFeatureScreens 24.2K, OperationsScreens 68.0K, PhaseTrackerScreen 18.9K,
  ProviderHubScreen 21.2K, TrustAndDataScreens 53.3K, VoiceLabScreen 65.0K,
  WorkspaceScreens 43.7K)
- src/components: 19 files incl. EngineStatusStrip, TelemetryCharts,
  VoiceVisualizer, VxeCore3D, VxeOrb, WireframeAvatar (3D voice effects present)
- src/lib/ayatClient.ts (1,875 lines) — client methods undetermined pending agent
- server.ts 3,676 lines, ~94 /api/ routes (my grep count), PORT 3000
- `test:unit`: tsx --test src/lib/ayatEngine.test.ts (17 tests)
- package.json scripts: dev/start/build/clean/test:python/test:unit
- Three.js + Motion present (3D orb/waveform); no Math.random/fake-data grep
  hits in TelemetryCharts/EngineStatusStrip from my sample — but full audit
  pending agent

NOT yet confirmed (agent retry required): whether controls call real backend
endpoints vs local-state-only, control-to-endpoint coverage per screen,
connection-state honesty (explicit unavailable states), gateway SSE/WebSocket
proxy shape, duplicate/dead code (backups/*.ts.bak), Tauri vs React shell
duplication.

## Test baseline (2026-12-14)

- Python unittest: 87 tests (added test_27 project isolation leakage test + test_28 restore-to-clean-instance backup drill in Phase 2), `python -m unittest discover -s ayat_runtime/tests -v` → **OK** (87 passed, 1 skipped)
- TS tsc --noEmit: result pending (command timed out at 300s earlier; background output pending)
- TS unit: result pending

## Repository layout vs blueprint §19

Blueprint target: backend/{api,brain,tasks,tools,voice,memory,windows,research,integrations,security,updates}, apps/{web,desktop}, packages/{contracts,ui-client}, data/configs/scripts/tests/docs/. Actual:
- ayat_runtime/ayat/{api,brain,automation,memory,tools,security,voice,phases,evolve,ops,config,db} — aligns roughly with brain/tools/voice/security/updates/db
- src/{screens,components,lib} + server.ts — web UI
- No apps/desktop packaged shell (desktop_qt.py loose in ayat_runtime root)
- No packages/ or data/ split; config is env + app_settings table

## Status summary

- **Phase 0**: first complete audit this pass — closes soon.
- **Phase 1** (earliest incomplete): single-brain trace, LangGraph entry point, boot/shutdown/footprint evidence, Ollama decision — blockers listed in PHASE_STATUS.md.
- **Phases 2–9**: partial-to-missing as documented; nothing verified beyond code existence.
