# AYAT — Acceptance Checklist (blueprint §16)

Rule (§16): a feature is complete only when demonstrated against the real
local application with evidence. UI presence, importable modules and sample
model output do **not** satisfy acceptance. Status here = evidence audited
2026-12-14.

| ID | Criterion | Evidence required | Status |
|---|---|---|---|
| BOOT-01 | Starts locally from documented Windows shortcut, reports readiness | Cold-start test on target PC | ❌ Not evidenced |
| BOOT-02 | Clean shutdown, no orphan processes | Process inspection after exit | ❌ Not evidenced |
| BRAIN-01 | One Python brain, same task/state path for text + voice turns | Trace one text + one voice turn end-to-end | ✅ Evidenced: gateway `/api/providers/infer` and chat both delegate to `brain.infer_bounded` → Python orchestrator; TS-side `callSingleInferenceProvider` removed (commit 5113c91). Voice still uses separate bridge ops (probe to close in Phase 3). |
| BRAIN-02 | No mandatory Ollama / heavy always-on inference | Startup process/dependency audit | ✅ Evidenced: ollama removed from `configured_providers()` and all failover chains; defaults now gemini; tests prove never-configured even with `AYAT_OLLAMA_*` forced on (commit 5113c91). No Ollama process on disk/installed. |
| BRAIN-03 | Optional on-device inference only after measured compatibility | Hardware benchmark + footprint report | ❌ No benchmark on record |
| MEM-01 | Memory survives full restart | Restart + recall test | ⚠️ By-design (SQLite) + unit tests; full-app restart drill not recorded |
| MEM-02 | Project isolation; delete/export/backup/restore work | Cross-project retrieval + restore tests | ✅ Evidenced: migration 13 adds `projects` table + `project_id` on `memories` with index; `MemoryService.search`/`list_memories` scoped per-project; `test_27` proves project-A search never returns project-B memories (commit d6eda1c). Restore drill `test_28` proves backup restores onto clean instance preserving schema v13 + seeded memory. Delete/export exist and are unit-tested. |
| VOICE-01 | Real mic capture + transcription | Physical microphone session | ❌ No Whisper model on disk; no physical evidence |
| VOICE-02 | Hinglish/Urdu speech w/ tested configured voice | Recorded language test set | ❌ No test set; no Piper voice model on disk |
| VOICE-03 | Barge-in stops speech + cancels generation | Repeated interruption test | ⚠️ State machine coded + unit-tested; physical acoustic test absent |
| VOICE-04 | Wake word local when enabled, disableable | Physical noise-room test | ⚠️ Engine coded + privacy-gate tests; no phrase model on disk |
| TOOLS-01 | Genuine tool + MCP calls via typed, permissioned adapters | Tool invocation audit | ⚠️ Registry+MCP real and audited; brain reaches tools narrowly (3 hard-coded safe tools by intent) |
| TOOLS-02 | Approval, cancellation, timeout, recovery, idempotency | Risk-level test matrix | ⚠️ Mostly coded; idempotency cache is memory-only (crash can repeat final step) |
| WIN-01 | Windows app/browser/file ops on target PC | End-to-end UIA/browser tests | ⚠️ Diagnostics + browser-read real; most desktop ops blocked; no file/terminal tools yet |
| SAFE-01 | Sensitive/destructive blocked until approval | Denied + approved test cases | ✅ Policy engine, budgets, HMAC tokens, fail-closed init — unit-verified |
| SAFE-02 | No secrets in UI/logs/reports/bundles | Secret scanning + redaction test | ⚠️ Redaction coded + tested; `data/config/secrets.json` exists on disk (unaudited); a GitHub PAT was pasted into a chat transcript 2026-12-13 (owner told to revoke) |
| UPD-01 | Licence inventory recorded | Supply-chain inventory | ⚠️ Partial (requirements header comments; THIRD_PARTY/ assets); no full inventory export |
| UPD-02 | Failed upgrade rolls back to usable prior state | Forced-failure recovery drill | ❌ No deploy/rollback execution exists to drill |
| UI-01 | Every control works or is honestly blocked/unavailable | Control-to-endpoint matrix | ❌ Matrix not yet produced (frontend audit completing) |
| REMOTE-01 | Phone pairing authenticated + revocable | Pair/unpair + access test | ⚠️ Endpoints + table exist; end-to-end access test not evidenced |
| ROADMAP-01 | All 92 items: status, owner, phase, evidence | 92-row traceability export | ❌ Dataset lacks §17 fields; see ROADMAP_92_STATUS.md |
| COST-01 | No paid provider invoked without explicit opt-in | Provider config + billing-policy audit | ❌ Not audited end-to-end (TS + Python provider paths both live) |
| PERF-01 | Idle/peak RAM/CPU/disk/latency measured on actual PC | Timestamped benchmark report | ❌ No resource_metrics, no psutil in Python; TS CPU% from loadavg |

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
