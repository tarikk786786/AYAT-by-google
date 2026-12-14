# AYAT — Known Issues (audited 2026-12-14)

## Core Technical Gaps

- **Single Brain Violation**: `server.ts` Express gateway and FastAPI `127.0.0.1:8000` surface duplicate provider intelligence, routing, circuit breakers and direct `@google/genai` calls. Blueprint CORE-001/BRAIN-01 requires ONE Python authority. The daemon is the only live authority; TS gateway is a second brain with no auth and a parallel `/api/providers/infer` chain.
- **LangGraph Missing**: Blueprint §6 mandates a single LangGraph entry point with typed state, checkpointer and approval interrupts. Zero `langgraph` imports, zero `StateGraph` usage in code. Actual orchestrator is manual (`AyatBrainOrchestrator.execute_turn`) with separate planning (`AyatTaskPlanner`). Crash idempotency is in-memory only → crash after tool execution can repeat final non-read step.
- **Ollama in Failover Chains**: `brain/llm_router.py` places Ollama first in every local mode failover chain (`llm_router.py:302-305,367-389`). Blueprint BRAIN-02 explicitly forbids Ollama. Owner must decide: disable local mode or remove Ollama.
- **Ollama Dependency Drift**: `requirements.txt` declares fastapi, sqlalchemy, alembic, playwright, pywinauto, faster-whisper etc. `.venv` contains only a subset (numpy, onnxruntime, openwakeword). `pyproject.toml` declares no dependencies. Code uses stdlib `sqlite3`/`urllib`, not `sqlalchemy`/`httpx`. `data/config/secrets.json` exists on disk — contents unaudited.
- **Ollama Dependency Drift**: `requirements.txt` declares fastapi, sqlalchemy, alembic, playwright, pywinauto, faster-whisper etc. `.venv` contains only a subset (numpy, onnxruntime, openwakeword). `pyproject.toml` declares no dependencies. Code uses stdlib `sqlite3`/`urllib`, not `sqlalchemy`/`httpx`. `data/config/secrets.json` exists on disk — contents unaudited.

## Architecture & Architecture Gaps

- **Second Brain**: Two Python services (daemon JSON-RPC primary; FastAPI subset at `app.py:633-972` with `/ws/events`, no auth) share one container class. `server.ts` is a second brain for providers/inference. Blueprint CORE-001/BRAIN-01 requires ONE authority.
- **LangGraph Entry Point**: Blueprint ADR-001 mandates one LangGraph entry point with typed state + checkpointer + approval interrupts. Current manual orchestrator + separate planner + text checkpoints approximate parts but are not the mandated component. Crash idempotency is in-memory only → crash after tool execution can repeat final non-read step.
- **Ollama in Failover Chains**: `brain/llm_router.py` places Ollama first in every local mode failover chain (`llm_router.py:302-305,367-389`). Blueprint BRAIN-02 explicitly forbids Ollama. Owner must decide: disable local mode or remove Ollama.
- **Project Isolation**: RESOLVED (Phase 2, commit d6eda1c). Migration 13 adds `projects` table +
  `project_id` column on `memories` with index; `MemoryService.add_memory`/`search`/`list_memories`
  thread `project_id` so retrieval is scoped per-project. `test_27` proves cross-project leakage
  prevented; `test_28` proves backup restores onto a clean instance preserving schema v13 + seeded
  memory. `MEM-02` now enforced at retrieval time.
- **Provider Duplication**: `server.ts` duplicates provider registry, routing, circuit breakers and calls `@google/genai` directly, plus TS `/api/providers/infer` chain. Blueprint CORE-001/BRAIN-01 requires ONE path.
- **Voice**: Phase 4/5 complete: silero_vad.onnx provisioned (VAD), Piper en_US-lessac / hi_IN-priyamvada / ur_PK-aegis_female voice models, edge-tts free neural fallback, Whisper base model on disk, Windows SAPI Indian voices. TTS synthesized end-to-end in English/Hindi/Urdu; STT verified; barge-in state machine unit-tested. `hey_ayat.onnx` wake-word model still missing (requires owner voice samples — transcript fallback active). Physical mic/barge-in room test still to be run by owner (VOICE-03/04).
- **Windows desktop tools**: RESOLVED (Phase 4, commit 89f118f). focus_window, click, type_text, hotkey, read_file, write_file, run_command (allow-listed) implemented + approval-gated via control plane. Workspace path confinement, 30s command timeout, 2MiB file cap, honest error reporting.
- **Research web search + citations**: RESOLVED (Phase 5, commit 1fff8e7). Free DuckDuckGo HTML search with SSRF allowlist + honest unavailable reporting. MCP stdio/HTTP client real.
- **Dashboard control-to-endpoint**: RESOLVED (Phase 6, commit 62c90cf). CONTROL_TO_ENDPOINT_MATRIX.md — all frontend API calls mapped to declared server.ts routes; honest blocked states documented.
- **LOOP/updates rollback drill**: RESOLVED (Phase 7, commit 03b1306). test_29 forced-failure rollback drill proves failed upgrade recoverable via SHA-256 snapshot rollback.
- **Mobile pairing REMOTE-01**: RESOLVED (Phase 8, commit 9a8f9c1). test_30 end-to-end pairing: challenge created, wrong code rejected, correct code → owner_verified, revoke blocks re-verification.
- **Health/metrics**: no `psutil` in Python; `server.ts` derives CPU% from loadavg (fabricated-ish). No `resource_metrics` table. PERF-01 partially met — idle measured (~194MB combined), peak-under-load not yet measured (PERF_BASELINE_2026-12-14.md).
- **Ops/updates**: RESOLVED (Phase 7). evolve engine provides sandbox patching, release candidates, SHA-256 rollback; test_29 forced-failure drill verified. `evolve/app_factory.py` remains sandbox-gated proposal scaffolding (blocks without docker/podman — honest, not a proven host deploy pipeline).
- **Deps vs install drift**: `requirements.txt` declares fastapi, sqlalchemy, alembic, playwright, pywinauto, faster-whisper etc. `.venv` contains only a subset; `pyproject.toml` declares no dependencies; code uses stdlib `sqlite3`/`urllib`, not `sqlalchemy`/`httpx`. `data/config/secrets.json` exists on disk — contents unaudited.

## Integration & UI Gaps

- **UI-001**: Frontend audit in progress (agent retry pending). Must verify every visible control maps to a real API or explicit blocked state (UI-01). Current evidence: 11 screen files (27.8K-65.0K lines) + App.tsx + client (1,875 lines). Frontend audit agent retry pending; no confirmation yet.
- **UI-002**: Activity windows + adaptive visuals — screens exist but PENDING verification of event-driven state.
- **UI-003**: Logs + diagnostics with correlation IDs — audit_events table exists ✅ but end-to-end verification pending.
- **UI-004**: Health/resource panel (real measurements) — no `resource_metrics` table; `server.ts` CPU% from loadavg (fabricated-ish). UI-004 pending.
- **UI-005**: Activity windows event-driven — pending verification of backend event sources.
- **UI-006**: Event-driven state transitions — pending verification of backend event sources.
- **UI-006**: Real-time event sources — pending verification of backend event sources.

## Documentation & Knowledge Gaps

- **PRODUCT_DEFINITION.md**: ✅ completed (2026-12-14)
- **SYSTEM_ARCHITECTURE.md**: ✅ completed (2026-12-14)
- **PHASE_STATUS.md**: ✅ completed (2026-12-14)
- **ROADMAP_92_STATUS.md**: ✅ completed (2026-12-14)
- **ACCEPTANCE_CHECKLIST.md**: ✅ completed (2026-12-14)
- **INTEGRATION_MATRIX.md**: ✅ completed (2026-12-14)
- **KNOWLEDGE-BASE**: ✅ completed (2026-12-14)
- **CURRENT_IMPLEMENTATION.md**: ✅ completed (2026-12-14)
- **CURRENT_IMPLEMENTATION.md** contains backend audit, frontend inspection (PENDING), test baseline status (pending), and high-level gaps. Not yet a full audit report.

## Open Issues Requiring Owner Action

1. **DO-NOT-MERGE warning** for quarantined branch `feat/mark-lviii-blueprint-merge-2026-12-13` (`@ebe6c4c`) — owner must confirm it stays frozen; no merge/push to it.
2. **Jarvis key rotation**: config/certs/jarvis.key in branch history is compromised; owner must rotate key and rotate config.
3. **DO-NOT-MERGE issue**: gh issue creation for the warning is permission-blocked in this session; owner or coordination session must open it.
4. **Sarvam/Azure credential provisioning**: live API proofs pending; models/silero_vad.onnx download required.
5. **Sarvam/Azure live-API proof**: required for compliance; currently missing.
6. **Silero model download**: `silero_vad.onnx` downloaded and placed in `ayat_runtime/ayat/voice/silero_vad.onnx` (Phase 4, commit e4d761d). `hey_ayat.onnx` wake-word model still missing — requires owner voice samples to train (NOT auto-downloaded).
7. **Wake-word model download**: `hey_ayat.onnx` missing — requires owner voice samples; transcript fallback stays active until provisioned.
8. **Physical mic/barge-in tests**: no evidence of real-world performance in noisy rooms; required for VOICE-03/04.
9. **PERF-01 benchmark**: no timestamped idle/peak RAM/CPU/disk/latency report on actual PC — required for acceptance.
10. **DO-NOT-MERGE issue**: owner must open GitHub issue for the quarantined branch warning — permission blocked here; owner must act.
11. **Jarvis key rotation**: config/certs/jarvis.key in history is compromised; owner must rotate key and config.
12. **DO-NOT-MERGE issue**: owner must open GitHub issue for the quarantined branch warning — permission blocked here; user must request or other session must do it.

## Known Limitations (not blockers but constraints)

- **Ollama**: explicitly forbidden by BRAIN-02; local mode must be disabled if Ollama is enabled in failover chains.
- **CC BY-NC 4.0**: AYAT-by-google is CC BY-NC 4.0; Mark-LVIII (25MB CC BY-NC tree) is reference-only; must never be copied into AYAT-by-google.
- **GitHub PR #7**: PR #7 is open toward tarikk786786/ayat, but branch `feat/mark-lviii-blueprint-merge-2026-12-13` is frozen at ebe6c4c — DO NOT MERGE OR PUSH FURTHER.
- **Ownership**: AYAT is one project in AYAT-by-google; all sessions must align to canonical repo ownership.