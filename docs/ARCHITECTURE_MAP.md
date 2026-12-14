# AYAT — Architecture Map (verified 2026-12-14, Phase 0)

Single-authority rule: one Python brain (`AyatRuntimeContainer`) under everything.
No LangGraph in this repo — orchestration is `AyatBrainOrchestrator.execute_turn`
(blueprint ADR delta, documented in UNIFICATION_PLAN.md).

```
React Studio (src/, 22 nav screens + factory/mission screens)
  │  fetch Bearer-auth SSE/WS + REST (never query-string tokens)
  ▼
Node Gateway server.ts :3000 (HTTPS self-signed by default, Express+Vite)
  │  NDJSON JSON-RPC via PersistentPythonRuntime (src/server/pythonRuntime.ts)
  │  one supervised daemon: ayat_runtime/daemon.py  (correlation ids, timeouts,
  │  bounded backoff restarts, streaming chunks, cancel)
  ▼
Python brain — ayat/ (AyatRuntimeContainer, ayat/api/app.py)
  ├─ brain/orchestrator.py   single conversation/task path (typed+spoken)
  ├─ brain/llm_router.py     9 providers, SSRF allowlist, circuit breakers
  ├─ brain/companion.py      persona/emotion/greeting
  ├─ brain/task_planner.py   validated plans (registered tools only)
  ├─ memory/service.py       SQLite FTS5 (40 tables, schema 12)
  ├─ tools/registry.py       18 native tools, HMAC approvals, idempotency
  ├─ tools/mcp_client.py     MCP stdio+HTTP client
  ├─ automation/task_worker.py  leased durable worker (ticks live)
  ├─ automation/computer_use.py pywinauto list_windows + Playwright reads
  ├─ voice/pipeline.py       TrueBargeInController (state machine)
  ├─ voice/vad_silero.py     Silero ONNX (lazy; energy fallback honest)
  ├─ voice/wake_word.py      openWakeWord ONNX (lazy; privacy gate)
  ├─ voice/speech_io.py      faster-whisper STT / Piper+Win TTS adapters
  ├─ security/control_plane.py  autonomy modes, budgets, emergency lock
  ├─ security/permissions.py    default-deny tiers, HMAC approval tokens
  ├─ security/secrets_store.py  OS-keyring backed secrets (sibling hardening)
  ├─ phases/ (catalog+engine+capabilities)  canonical 92, single source
  ├─ evolve/ (engine, skill catalog/engine, workforce, app_factory)
  └─ ops/backup_update.py    sqlite backup + LOOP update checks
Standalone twin: ayat/api/app.py FastAPI :8000 (same container, /health, /ws/events)
Desktop: ayat_runtime/desktop_qt.py PySide6 shell (separate launch path)
```

Boot chain: `npm run dev` → `scripts/dev-server.ts` (AYAT_DEV_SERVER=true) →
`server.ts` pre-warms ONE daemon (`py -3`, Python 3.14.4) before listen.
Daemon interpreter ≠ test interpreter (3.14.4 vs dev 3.12.13) — dependency
matrices therefore differ per interpreter; both measured in DEPENDENCY_MAP.

Brain path (typed): `POST /api/chat` (gateway) → bridge `brain.chat` →
`execute_turn` → memory assemble → planner → router.generate (SSRF/circuit/
failover chain) → reply-policy guard → tools (approval-gated) → audit → SSE.
Spoken path joins the SAME `execute_turn` after STT (speech_io.transcribe).

Known single-point risks (Phase 0 findings):
- P0-1 gateway HTTP→HTTPS silent hang (plain-HTTP probe to TLS socket left
  zero-byte closes; fixed with clientError/tlsClientError handlers).
- P0-2 brain chat dead by default: `AYAT_LOCAL_ONLY_MODE=true` (default) +
  Ollama-first chain; Ollama absent → only provider tried fails; configured
  cloud keys mutexed out. Preferred-provider request ignored. (Fix in flight.)
- P0-3 daemon interpreter lacks pywinauto (3.14 env) → desktop control
  honestly blocked; dev interpreter has it but tests/daemon diverge.
- P0-4 local speech models absent (whisper path/piper voices unset) and
  silero_vad.onnx / hey_ayat.onnx not bundled → STT/TTS/VAD/wake all fail
  honest-unavailable. Mic capture itself proven live (sounddevice RMS>0).
