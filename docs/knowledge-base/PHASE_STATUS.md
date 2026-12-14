# AYAT — Phase Status (blueprint 10-phase roadmap vs evidence)

Blueprint §15 phases. Status below is from **code/test evidence audited
2026-12-14**, not from self-declared labels. "Earliest incomplete phase" is
the phase whose exit evidence cannot yet be produced.

| Phase | Blueprint exit evidence | Actual state 2026-12-14 | Verdict |
|---|---|---|---|
| 0 Repository audit & baseline | Repo map, gap report, baseline tests, ADR, no-regression plan | Complete knowledge base + rules + baseline measurements recorded in `docs/knowledge-base/` (commit `4a613bb`). Python (85 pass, 1 skipped) + TS (17 pass) + tsc clean. | **Complete** |
| 1 Brain foundation | Typed text conversation works; task state streams; restart/shutdown clean; low idle footprint measured | Single Python brain path enforced (gateway inference delegates to `brain.infer_bounded`, commit `5113c91`); single LangGraph entry point active w/ SQLite checkpointer (commit `3a950b2`); Ollama disabled (BRAIN-02); boot/shutdown/footprint measured on this PC (PERF_BASELINE_2026-12-14.md: 2.05s construct, 75.8MB Python / 118MB Node idle RSS, 0.01s clean shutdown). | **Complete** |
| 2 Memory & recovery | Memory survives restart; project isolation + restore tested | SQLite memory real (FTS5, provenance, retention) and survives restart by design; backup+staging-restore drill coded. Migration 13 (`memory_project_isolation`) adds `projects` table + `project_id` on `memories` with index; `MemoryService.add_memory`/`search`/`list_memories` thread `project_id` so retrieval is scoped per-project. Cross-project leakage prevented: `test_27` proves project-A search never returns project-B memories. `test_28` proves backup restores onto a clean instance preserving schema v13 + seeded memory. | **Complete** |
| 3 Voice loop | Real mic, VAD, STT/TTS adapters; Hinglish/Urdu test set; device recovery; physical barge-in | Controller + adapters coded; **no Silero model, no wake-word model, no Whisper model, no Piper voice on disk** → honest-unavailable fallbacks. No physical mic/barge-in evidence. Voice not on the same trace path as text (BRAIN-01 risk). | Partial (code) / Not started (evidence) |
| 4 Windows tools | Permission-gated tools complete real tasks + verify outcomes | pywinauto diagnostics real; browser-read slice real (approval-gated). Most desktop ops `blocked_unverified_operation`; no scoped file ops / allow-listed terminal in registry. | Partial |
| 5 Research & interoperability | Offline fallback; tool allow-list; source evidence; rate limits | MCP client real + allow-listed. Research service finds OSS repos only; no user-question web search/citations (RESEARCH-001/002 unmet). Offline behaviour plausible but untested end-to-end. | Partial |
| 6 Dashboard & desktop polish | Every visible control maps to real API or explicit blocked state (UI-01) | 11 screen files (~5,700 lines screens + 1,858-line App + 1,875-line client). Frontend audit pending at time of writing — see CURRENT_IMPLEMENTATION.md. Gateway exposes ~94 routes; Python ~52. Control-to-endpoint matrix not yet produced. | Unknown until audit completes |
| 7 Safe LOOP / update system | Failed upgrade demonstrably recoverable (UPD-02) | Backup real; restore drill coded. No deploy/rollback execution; app_factory scaffolding blocks honestly without docker/podman. No forced-failure drill evidenced. | Partial (backup) / Missing (rollback) |
| 8 Mobile companion | Phone pair/auth/revoke; no unauthenticated public exposure | Pairing endpoints + paired_devices table exist; LAN/auth behaviour unaudited end-to-end; REMOTE-01 not evidenced. | Partial |
| 9 Hardening & release | Acceptance checklist complete w/ linked evidence; 92-item traceability; backup drill; release package | Not started in evidence terms. 92-item statuses in `src/data/phases92.ts` are self-declared (10 Tested / 37 Implemented-unverified / 21 Prototype / 13 In progress / 1 Blocked / 1 needs-audit; ~9 lack those labels). ROADMAP-01 export does not meet §17 fields. | Not started |

## Earliest incomplete phase: Phase 3 (voice model provisioning + physical evidence)

Phase 3 blockers (next): model files (silero_vad.onnx, hey_ayat.onnx — owner-provisioned,
NOT auto-downloaded), Whisper model dir, Piper voice model + physical-room mic/TTS/barge-in
evidence (VOICE-01/03/04).

Phase 2 is complete: migration 13 (`memory_project_isolation`) adds `projects` table +
`project_id` on `memories` with index; `MemoryService` threads `project_id` through
`add_memory`/`search`/`list_memories`; `test_27` proves cross-project leakage prevented;
`test_28` proves backup restores onto a clean instance preserving schema v13 + seeded memory.
Committed as d6eda1c on feat/ayat-blueprint-ui-avatar. 87 Python tests green (1 skipped).

Phase 1 is complete: single Python brain path enforced (gateway delegates to
`brain.infer_bounded`, BRAIN-01); single LangGraph entry point active with SQLite
checkpointer + approval interrupt (ADR-001); Ollama removed from all failover chains
(BRAIN-02); boot/shutdown/footprint measured (PERF_BASELINE_2026-12-14.md).

Nothing in Phases 3–9 should be marked verified on code existence alone.
