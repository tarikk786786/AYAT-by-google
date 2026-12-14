# AYAT — System Architecture (target vs actual)

Target architecture is blueprint §6/§7/§19. This file records the blueprint
design and, beneath each component, the **actual** implementation found in
the repo on 2026-12-14 (audit evidence; details in CURRENT_IMPLEMENTATION.md).

## Target component map (blueprint §6)

```
Experience        React+TS web UI · optional Tauri shell · phone companion
                  └─ consumes REST + WS/SSE events only; no brain in browser
API/control       FastAPI: REST commands/settings · WS/SSE task events
                  loopback bind · auth · input validation · correlation IDs
Orchestration     ONE LangGraph entry point: typed state, checkpointer,
                  approval interrupts, deterministic routing
                  └─ direct sync handlers for simple turns (no tool fan-out)
Capabilities      ToolRegistry (typed schemas, tier, timeout, availability)
  adapters        WindowsAutomation · browser · files · terminal (allow-list)
                  Research connectors · MCP client · OpenAPI adapters
Speech            capture → VAD → STT → planner → TTS · optional wake word
                  device/model adapters behind SpeechService; barge-in
Memory/data       SQLite: conversations/messages, tasks/steps, memory_items,
                  projects, tools/skills, approvals/policies, audit_events,
                  resource_metrics, provider_settings (secret refs only)
Operations        structured logs · resource sampler · backups ·
                  update manager (scan→isolate→approve→deploy→rollback)
```

Backend service boundaries (blueprint §6): ConversationService, TaskService,
PolicyService, ToolRegistry, MemoryService, ProviderRegistry, SpeechService,
WindowsAutomationService, UpdateService.

One process first (modular monolith); isolate voice inference or a blocking
unsafe tool only on measurement/security evidence. No Redis/NATS/containers/
multi-DB in the baseline.

## Actual wiring found 2026-12-14

- **Normal run path:** `server.ts` (Express gateway, `0.0.0.0:3000`) spawns
  ONE persistent Python daemon (`ayat_runtime/daemon.py`) over stdio
  newline-JSON-RPC (`src/server/pythonRuntime.ts`), holding one
  `AyatRuntimeContainer`. The daemon is the de-facto single Python authority:
  brain orchestrator, persistent task worker, control plane/policy, memory,
  tool registry, MCP client, voice pipeline controller.
- **Standalone FastAPI surface:** `ayat.api.app:main` (uvicorn `127.0.0.1:8000`,
  ~52 routes + `/ws/events`) wraps the same container class but is a subset
  surface with loopback/CORS only (no auth dependency). Gateway expects it
  absent; embedded daemon is the live path. Two Python surfaces = drift risk.
- **Legacy layer:** `ayat_runtime/bridge_cli.py` (~1278 lines) is the op-dispatch
  library the daemon delegates to — large, old, and load-bearing.
  `desktop_qt.py` (PySide6) is a shell that finds/starts the gateway; it does
  not own the brain.
- **Orchestration deviation (major):** LangGraph is **absent** — zero imports,
  zero deps. Actual flow: `AyatBrainOrchestrator.execute_turn`
  (`ayat/brain/orchestrator.py`): control-plane LLM gate → companion state →
  session/memory/intent (keyword classifier) → persist user turn → hard-coded
  safe tools by intent → `PythonLlmRouter.generate` → language-policy retry →
  persist assistant turn. Planning is separate (`AyatTaskPlanner`, LLM JSON
  plan, schema-validated) executed by `PersistentTaskWorker`.
- **Second brain (major):** `server.ts` duplicates the provider registry,
  routing, circuit breakers and calls `@google/genai` directly, plus a TS
  `/api/providers/infer` chain. Blueprint CORE-001/BRAIN-01 require one path.
- **Roles:** NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP do not exist in backend code
  (grep = 0). Only `assigned_agent='AYAT Orchestrator'`.
- **Policy:** real. Tiers `read_only/reversible/external/irreversible/admin`
  (≈ L0–L3+admin), budgets, fail-closed init (`emergency_locked=1` seed),
  HMAC approval tokens bound to exact args, approvals table + decide endpoints.
- **Tools:** real `ToolDefinition` registry (schema, timeout, tier,
  `implementation_status`), arg validation, policy check, execution history +
  audit, in-memory idempotency cache. ~20 built-ins; brain auto-runs only 3
  hard-coded safe tools by intent.
- **Persistence:** stdlib sqlite3, WAL implied by migrations, versioned
  `schema_migrations` with pre-migration backup + integrity checks. Tables:
  sessions, messages, memories (+FTS5), tasks (+lease/attempt), approvals,
  schedules, audit_events, backups, mcp_servers, app_settings, companion_state,
  tool_executions, owner_auth, paired_devices, control_policies/budgets/
  checkpoints, engineering_*, phase_runs, release_candidates,
  research_discoveries, error_inbox, workspace_docs_meta.
  Missing vs blueprint: `projects`, `task_steps`, `resource_metrics`,
  `provider_settings` (env + app_settings instead).
- **Memory:** `MemoryService` real (secret rejection/redaction, provenance,
  confidence, scope, sensitivity, retention, FTS5+LIKE, CRUD/export) but
  **project isolation is an unenforced `scope` string** — `search()` has no
  project filter and there is no projects table. MEM-02 fails as designed.
- **Providers:** `PythonLlmRouter` real (capability specs, SSRF-safe allowlists,
  no-redirect, circuit breakers, failover, honest unavailable errors).
  Deviation: Ollama is first in every failover chain when local mode enabled —
  blueprint forbids Ollama (BRAIN-02). Paid providers exist as adapters;
  COST-01 depends on config, not yet audited end-to-end.
- **Voice:** `TrueBargeInController` real state machine with echo-floor gate
  and brain-cancellation registry. Silero VAD adapter real but **no
  `silero_vad.onnx` on disk** → RMS fallback. Wake-word engine real but **no
  `hey_ayat.onnx`** → honestly unavailable + transcript fallback. STT needs
  `AYAT_WHISPER_MODEL_PATH` model dir — none found. TTS: Windows SAPI real;
  Piper subprocess real but piper-tts commented out + no voice model; edge-tts
  coded. Voice ops are separate bridge calls, not the same trace path as text.
- **Windows/browser:** pywinauto diagnostics/`list_windows` real; most desktop
  ops return `blocked_unverified_operation`. Browser-read slice (Playwright
  navigate/extract/screenshot) real, approval-gated, URL re-checked,
  thread-locked, read-only. Interaction order otherwise unimplemented:
  no app-API preference chain, no scoped file tools, no allow-listed terminal
  runner in the registry yet.
- **Research:** `ResearchDiscoveryService` real (GitHub+HN, SSRF-guarded,
  licence-scored, persisted) but discovers OSS repos — no general web
  search/fetch or claim→source mapping for user questions (RESEARCH-001/002).
- **MCP:** real stdio JSON-RPC client (no shell, binary allowlist, HTTP mode,
  discover/call/disconnect), exposed via bridge + gateway. Reachable by
  brain only if registered into ToolRegistry.
- **Ops/updates:** `BackupService` real (sqlite online backup, SHA-256,
  staging restore drill + integrity check). No deploy/rollback execution;
  `verify_update_manifest` only checks a hash/flag. `evolve/app_factory.py`
  is large sandbox-gated proposal scaffolding that honestly blocks without
  docker/podman. UPD-02 not evidenced.
- **Health/metrics:** no psutil in Python; `server.ts` derives CPU% from
  loadavg (fabricated-ish). No `resource_metrics` table. PERF-01 unevidenced.
- **Deps vs install drift:** `requirements.txt` declares fastapi, sqlalchemy,
  alembic, playwright, pywinauto, faster-whisper etc.; `.venv` contains only a
  subset; `pyproject.toml` declares no dependencies; code uses stdlib
  sqlite3/urllib rather than sqlalchemy/httpx. A `data/config/secrets.json`
  exists on disk (contents not inspected in this audit).

## Communication summary (actual)

Browser UI → `server.ts:3000` (REST ~94 gateway routes + WS) → stdio JSON-RPC
→ Python daemon container → brain/planner/worker/policy/tools/memory →
SQLite (and providers/MCP/playwright/pywinauto as adapters). FastAPI :8000 is
a parallel, thinner surface over the same container. Desktop Qt shell and
phone pairing talk to the gateway, not the daemon directly.

## Architectural decisions recorded by blueprint (§18 ADRs)

ADR-001 LangGraph as the single orchestrator (others adapter-only) ·
ADR-002 SQLite first · ADR-003 keep web UI, evaluate Tauri only if a native
shell is needed (no Electron by default) · ADR-004 direct async voice
pipeline first, Pipecat only if complexity warrants · ADR-005 logical roles
under one orchestrator, no per-role model processes.
