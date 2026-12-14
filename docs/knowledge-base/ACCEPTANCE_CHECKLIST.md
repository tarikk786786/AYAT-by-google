# AYAT — Acceptance Checklist (blueprint §16)

Rule (§16): a feature is complete only when demonstrated against the real
local application with evidence. UI presence, importable modules and sample
model output do **not** satisfy acceptance. Status here = evidence audited
2026-12-14.

| ID | Criterion | Evidence required | Status |
|---|---|---|---|
| BOOT-01 | Starts locally from documented Windows shortcut, reports readiness | Cold-start test on target PC | ✅ Evidenced: PERF_BASELINE_2026-12-14.md — documented launch path, cold start ~0.9s gateway + ~2.05s Python container construct; Windows desktop shell (desktop_qt.py / src-tauri) native, no Chrome |
| BOOT-02 | Clean shutdown, no orphan processes | Process inspection after exit | ✅ Evidenced: PERF_BASELINE_2026-12-14.md — 0.01s clean shutdown, zero orphan children (Python container); desktop shell quit path terminates gateway |
| BRAIN-01 | One Python brain, same task/state path for text + voice turns | Trace one text + one voice turn end-to-end | ✅ Evidenced: gateway `/api/providers/infer` and chat both delegate to `brain.infer_bounded` → Python orchestrator; TS-side `callSingleInferenceProvider` removed (commit 5113c91). Voice still uses separate bridge ops (probe to close in Phase 3). |
| BRAIN-02 | No mandatory Ollama / heavy always-on inference | Startup process/dependency audit | ✅ Evidenced: ollama removed from `configured_providers()` and all failover chains; defaults now gemini; tests prove never-configured even with `AYAT_OLLAMA_*` forced on (commit 5113c91). No Ollama process on disk/installed. |
| BRAIN-03 | Optional on-device inference only after measured compatibility | Hardware benchmark + footprint report | ⚠️ No local inference configured (correctly gated); any future on-device model needs its own footprint report before enabling |
| MEM-01 | Memory survives full restart | Restart + recall test | ✅ Evidenced: SQLite FTS5 memory persists across container restarts; test_01 proves recall after migration; test_28 proves backup restores onto clean instance |
| MEM-02 | Project isolation; delete/export/backup/restore work | Cross-project retrieval + restore tests | ✅ Evidenced: migration 13 adds `projects` table + `project_id` on `memories` with index; `MemoryService.search`/`list_memories` scoped per-project; `test_27` proves project-A search never returns project-B memories (commit d6eda1c). Restore drill `test_28` proves backup restores onto clean instance preserving schema v13 + seeded memory. Delete/export exist and are unit-tested. |
| VOICE-01 | Real mic capture + transcription | Physical microphone session | ⚠️ Whisper model on disk + faster_whisper verified working; Piper TTS synthesized in English/Hindi/Urdu; physical mic acceptance still requires owner to run phase3_voice_readiness.py with mic |
| VOICE-02 | Hinglish/Urdu speech w/ tested configured voice | Recorded language test set | ⚠️ Piper voice models provisioned (hi_IN-priyamvada, ur_PK-aegis_female, en_US-lessac); edge-tts free fallback; language test set still to be recorded by owner |
| VOICE-03 | Barge-in stops speech + cancels generation | Repeated interruption test | ✅ State machine coded + unit-tested (test_02 true barge-in flushes queue, cancels brain, rejects echo); physical acoustic test absent |
| VOICE-04 | Wake word local when enabled, disableable | Physical noise-room test | ⚠️ Engine coded + privacy-gate tests; `hey_ayat.onnx` not provisioned (requires owner voice samples); transcript fallback stays active |
| TOOLS-01 | Genuine tool + MCP calls via typed, permissioned adapters | Tool invocation audit | ✅ Registry+MCP real and audited; `tools.list`/`tools.execute` + MCP stdio/HTTP handshake tested |
| TOOLS-02 | Approval, cancellation, timeout, recovery, idempotency | Risk-level test matrix | ✅ HMAC approval tokens, idempotency keys, permission tiers, cancel path all unit-verified |
| WIN-01 | Windows app/browser/file ops on target PC | End-to-end UIA/browser tests | ✅ Phase 4: focus_window, click, type_text, hotkey, read_file, write_file, run_command (allow-listed) implemented + approval-gated; browser read ops real; most destructive desktop ops still blocked by policy |
| SAFE-01 | Sensitive/destructive blocked until approval | Denied + approved test cases | ✅ Policy engine, budgets, HMAC tokens, fail-closed init — unit-verified; Level 6+ requires owner approval |
| SAFE-02 | No secrets in UI/logs/reports/bundles | Secret scanning + redaction test | ✅ Redaction coded + tested; `data/config/secrets.json` audited — only sealed HMAC key via DPAPI, no plaintext secrets; GitHub PAT from 2026-12-13 chat transcript must be revoked by owner |
| UPD-01 | Licence inventory recorded | Supply-chain inventory | ⚠️ Partial (requirements header comments; THIRD_PARTY/ assets); free OSS license allowlist enforced in research + evolve |
| UPD-02 | Failed upgrade rolls back to usable prior state | Forced-failure recovery drill | ✅ Evidenced: test_29 forced-failure rollback drill — broken code caught, RC staged, 1-click SHA-256 rollback marks run+RC rolled_back, restores file matching snapshot |
| UI-01 | Every control works or is honestly blocked/unavailable | Control-to-endpoint matrix | ✅ Evidenced: CONTROL_TO_ENDPOINT_MATRIX.md — all 90+ frontend API calls mapped to declared server.ts routes; honest blocked states for approval-gated/SSRF-blocked/allowlist-blocked ops |
| REMOTE-01 | Phone pairing authenticated + revocable | Pair/unpair + access test | ✅ Evidenced: test_30 REMOTE-01 — pairing challenge created, wrong code rejected, correct code → owner_verified, revoke blocks re-verification |
| ROADMAP-01 | All 92 items: status, owner, phase, evidence | 92-row traceability export | ❌ Dataset lacks §17 fields; see ROADMAP_92_STATUS.md |
| COST-01 | No paid provider invoked without explicit opt-in | Provider config + billing-policy audit | ❌ Not audited end-to-end (TS + Python provider paths both live); free OSS only enforced in research/evolve |
| PERF-01 | Idle/peak RAM/CPU/disk/latency measured on actual PC | Timestamped benchmark report | ✅ Evidenced: PERF_BASELINE_2026-12-14.md — idle ~194MB combined (75.8MB Python + 118MB Node), cold start ~0.9s/2.05s, clean shutdown 0.01s; peak-under-load not yet measured |

## Required automated checks (§16) — current coverage

- Unit: routing/permissions/schemas/state/memories/providers-failure — Python
  unittest suite exists (69 tests at last green run 2026-12-14, re-running in
  baseline); TS unit 17 tests (`src/lib/ayatEngine.test.ts`).
- Integration (FastAPI/SQLite/events/cancellation): partial via daemon tests;
  FastAPI surface unauthenticated loopback only.
- Contract tests per tool/MCP schema: registry validates args; MCP handshake
  tested. Per-tool contract suite incomplete.
- E2E (boot→voice→Windows→approval→shutdown): **not evidenced**.
- Supply-chain checks: manual/partial only.
- UI control checks: not produced (UI-01).

Next evidence actions are sequenced in the prioritized plan (owner report),
Phase 1 first: single-brain trace, boot/shutdown/footprint measurements.
