# AYAT blueprint × Mark-LVIII — merge notes (2026-12-13)

What was audited, what already satisfied the blueprint, what this merge
added, and what deliberately remains open. Companion spec:
[AYAT_BLUEPRINT.md](AYAT_BLUEPRINT.md). Raw PDF extraction:
[blueprint_extracted.txt](blueprint_extracted.txt).

## 1. Repository audit (Phase 0, blueprint §15)

Mark-LVIII (github.com/FatihMakes/Mark-LVIII, HEAD `87ae1c6`) is a mature
single-process assistant: `main.py` (3,101 lines, asyncio voice session on a
background thread), PyQt6 HUD on the Qt main thread (`gui/`, `ui.py`), a
checkpointed background TaskEngine (`core/tasks/`), an EchoGuard content
gate (`core/echo.py`), layered providers (`providers/`: Gemini Live default
plus an STT→LLM→TTS pipeline engine with faster-whisper, Piper, system
voices, ElevenLabs, OpenAI-compatible LLMs), pywinauto-backed screen
actions, a FastAPI phone dashboard with PIN/session auth and device
revocation (`dashboard/server.py`), JSON memory + encrypted-ish config
(`memory/`), a plugin system, and routines. Requirement trace: the repo
already covers most of blueprint §§4–6, 10–12 structurally. Gaps were
governance-layer (risk policy, audit trail, traceability), language
routing (no Hinglish/Urdu-native TTS), VAD quality (RMS-only), and
operations tooling (doctor/backup/update) — not missing limbs.

Licence note (R31: "review licence and architecture before any merge"):
Mark-LVIII's LICENSE is GPL-3.0 (20 KB, repo root). Everything added here
follows the surrounding code's style and is covered by the same licence;
any future redistribution must comply with GPL-3.0. No code was copied
*into* this repo from elsewhere; Silero/Piper models etc. remain external
downloads under their own terms (§8/§12 inventory duty).

## 2. What already satisfied the blueprint (kept, untouched)

| Blueprint | Existing component/evidence |
|---|---|
| CORE-001/002/003, AGENT-002 | `main.py` + `core/tasks/engine.py` + `store.py`: one backend, stable task IDs, per-round atomic checkpoints, resume-after-crash (`_recover`), cancellation, budgets |
| CORE-005/UI-002 | HUD/drawer activity surfaces fed by worker-thread-safe `player.*` signals (AGENTS.md) |
| MEM-001/002 (partial) | `memory/memory_manager.py`: durable JSON facts, prompt-budget separation, recall tool; `config_manager.py`: atomic writes, broken-config quarantine |
| VOICE-002/003 (partial) | `providers/stt_whisper.py`, `tts_piper.py`, `tts_system.py`, `tts_elevenlabs.py` behind the `providers/base.py` contract; language following via detected STT language |
| VOICE-005 | `core/wake_word.py`: local OpenWakeWord, off by default, one-click install |
| WIN-001/002/003/004/006 | `core/installed_apps.py`, `core/screenview.py`/`screenact.py` (pywinauto UIA), `actions/browser_control.py`, `actions/file_controller.py` (send2trash recoverable deletes), `actions/window_control.py` (read-back verification) |
| WIN-005 (partial) | `actions/code_helper.py`/`dev_agent.py` + TaskTools refusal of shell-shaped tools (engine rules) |
| AGENT-004/SAFE-01 (partial) | `core/confirm.py`: interface-issued, unforgeable confirmations; `core/undo.py` for reversible actions |
| RESEARCH-001/002 | `core/tasks/research.py` + `agents/researcher.md`: cited, quote-checked reports |
| OPS-001/002 | `setup.py`, `core/installer.py`, settings persisted via `config_manager.py` only |
| MOBILE-001/REMOTE-01 | `dashboard/server.py`: PIN pairing, AES session tokens, TLS, `/api/revoke-devices`, lock-screen command refusal |
| UI-001/UI-004 (partial) | Qt HUD + React phone dashboard; appearance/look system incl. calm/off motion |

Nothing above was rewritten. The threading rules in AGENTS.md (Qt main
thread only; tools on workers; `player.*` for UI) remain binding on every
new file — all new code obeys them or touches no Qt at all.

## 3. What this merge added

| Blueprint ID | Added | Where |
|---|---|---|
| VOICE-003 | Sarvam TTS (`bulbul:v2`, Hinglish `hi-IN`, feminine default voice `simran`) — opt-in cloud provider, probe() synthesises before claiming ready | `providers/tts_sarvam.py` |
| VOICE-003 | Azure Speech TTS (Urdu `ur-IN-GulNeural` default, per-language voice overrides, SSML escaped) — opt-in, free-tier aware | `providers/tts_azure.py` |
| VOICE-002/003/004 | Language routing table: Hinglish→Sarvam, Urdu→Azure, Indian English→Sarvam/Azure, Piper fallback always | `providers/voice_router.py` |
| VOICE-004 | Silero VAD gate for the pipeline engine (RMS fallback preserved); `[VAD]` diagnostic logging | `providers/vad_silero.py`, `providers/engine_pipeline.py` |
| VOICE-004 | Config-gated barge-in: `barge_in` `{enabled, threshold 0.65, min_frames 5}` via `memory/config_manager.py`; dual-gate watch (`_watch_barge_in`), VAD reset on TTS start + after interrupt, `caps["barge_in"]` reports armed state honestly. **Off by default** — existing no-stream-while-speaking behaviour unchanged until the owner enables it | `providers/engine_pipeline.py`, `memory/config_manager.py` |
| AGENT-001/003/004, SAFE-01 | ORIN control plane: role classification (NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP), risk levels L0–L3 (fail-closed heuristics), autonomy setting `orin.autonomy` (default L1), approval gating through `core/confirm.py`, plan summaries. Pure classification — executes nothing | `core/orin.py`, `agents/{orin,vesk,luma,kira,dash,loop}.md` |
| CORE-004, TOOLS-01/02 (§14) | Task idempotency keys: retry with same key returns the existing task | `core/tasks/engine.py:start(idempotency_key=)` |
| MEM-002/003/004 (§9) | SQLite store: provenance/confidence/expiry, project-scoped recall (isolation by construction), conversations/messages, export surface. JSON memory untouched; SQLite is the durable archive | `memory/sqlite_store.py` |
| OPS-003, SAFE-02 (§12) | Tamper-evident hash-chained audit log with secret redaction + chain verification | `core/audit.py` (writes `memory/audit.log.jsonl`, gitignored) |
| OPS-004, PERF-01 (partial) | `/api/health` + `/api/metrics` on the dashboard: real psutil measurements or honest unavailable reasons; blueprint counts; audit-chain status. Bearer-auth like every other route | `dashboard/server.py` |
| MCP-001 | Stdlib MCP stdio client: initialize/tools-list/tools-call, allow-listed servers from config only, argv-no-shell, timeouts, audited calls, declared-tool enforcement | `providers/mcp_client.py` |
| UI-001 (status surface) | `blueprint_status` action: requirement/acceptance counts, provider availability, autonomy/barge-in state — the honest-status tool | `actions/blueprint_status.py` |
| §5/§16 traceability | Machine-readable catalogue + acceptance checklist with honest statuses (`implemented` = code path exists; physical tests stay `designed`) | `core/blueprint.py` |
| OPS-001/UPDATE-002 (local half) | `scripts/ayat_doctor.py` (readiness report, `--json`, `--strict`), `scripts/ayat_backup.py` (consistent SQLite online backup; config only with explicit flag), `scripts/ayat_update.py` (check/scan/rollback of runtime state; never deploys code) | `scripts/` |
| §17 | This document + `docs/AYAT_BLUEPRINT.md` (condensed spec) + raw extraction; 92-item registry fields defined, canonical list itself **not** invented (blueprint forbids it — the AYAT-side list must be supplied by its owner) | `docs/` |
| Tests | `tests/test_ayat_blueprint.py`: ORIN risk/routing, audit chain + redaction, SQLite isolation/expiry, voice-router, provider registration, barge-in config defaults/gates, MCP config parsing, TaskEngine idempotency, doctor/backup smoke | `tests/` |

Provider registration: Sarvam/Azure added to `providers/registry.py`
`_MODULES["tts"]` (listed-by-name, lazy — zero startup cost, matching the
folder's measured-cost discipline). No new hard dependencies: Sarvam/Azure
need only `httpx` (already required); Silero needs `onnxruntime` (arrives
with faster-whisper/Piper) plus the model file the owner installs.

## 4. Deliberate non-changes (and why)

- **No LangGraph dependency.** ORIN layers on the existing checkpointed
  TaskEngine (same guarantees blueprint §7 asks of LangGraph) instead of
  running two orchestrators in one process, per §6/§15. If LangGraph is
  adopted later, it slots behind `core/orin.py:plan_request()`.
- **No Ollama, no always-on inference server** (§1, BRAIN-02).
- **Barge-in off by default.** The current app deliberately does not
  stream the mic while speaking; enabling is one config flag plus a
  physical room test (VOICE-03 stays `designed` until then). The
  EchoGuard content gate remains the second half of the dual gate.
- **No project rename.** Code keeps Mark-LVIII/JARVIS names where users
  see them; AYAT vocabulary is used for the blueprint layer. Renaming
  the product is the owner's call, not a merge side effect.
- **No DAZY anything** (§1 exclusion). **No paid provider enabled by
  default** (COST-01): Sarvam/Azure are present in the panel, inert
  until keyed.
- **GUI/dashboard visuals untouched.** New surfaces are API + actions;
  panels can adopt `/api/health` when the owner wants them. The 92-item
  list is not turned into widgets (§17 frontend rule).

## 5. Remaining open items (honest status)

`designed` until hardware/owner evidence exists (blueprint §16/§17):
VOICE-01/VOICE-03 physical mic + barge-in room tests · BRAIN-03 measured
local-inference compatibility · UPD-01 licence inventory for models/
voices actually adopted · UPD-02 forced-failure rollback drill ·
ROADMAP-01 the owner's canonical 92-item export · PERF-01 timestamped
benchmarks on the target PC. `scripts/ayat_doctor.py` is the tool that
turns several of these from opinion into evidence.

## 6. ADR deltas

ADR-001 (orchestration): LangGraph remains the blueprint baseline; this
codebase's TaskEngine is the deployed equivalent behind ORIN's surface —
recorded here so the deviation is a decision, not drift. ADR-002
(SQLite first): satisfied by `memory/sqlite_store.py`. ADR-003/004/005:
unchanged (web UI retained; direct pipeline retained; logical roles
adopted as specified).
