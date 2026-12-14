# AYAT — Phase Status (blueprint 10-phase roadmap vs evidence)

Blueprint §15 phases. Status below is from **code/test evidence audited
2026-12-14**, not from self-declared labels. "Earliest incomplete phase" is
the phase whose exit evidence cannot yet be produced.

| Phase | Blueprint exit evidence | Actual state 2026-12-14 | Verdict |
|---|---|---|---|
| 0 Repository audit & baseline | Repo map, gap report, baseline tests, ADR, no-regression plan | Complete knowledge base + rules + baseline measurements recorded in `docs/knowledge-base/` (commit `4a613bb`). Python (85 pass, 1 skipped) + TS (17 pass) + tsc clean. | **Complete** |
| 1 Brain foundation | Typed text conversation works; task state streams; restart/shutdown clean; low idle footprint measured | Single Python brain path enforced (gateway inference delegates to `brain.infer_bounded`, commit `5113c91`); single LangGraph entry point active w/ SQLite checkpointer (commit `3a950b2`); Ollama disabled (BRAIN-02); boot/shutdown/footprint measured on this PC (PERF_BASELINE_2026-12-14.md: 2.05s construct, 75.8MB Python / 118MB Node idle RSS, 0.01s clean shutdown). | **Complete** |
| 2 Memory & recovery | Memory survives restart; project isolation + restore tested | SQLite memory real (FTS5, provenance, retention) and survives restart by design; backup+staging-restore drill coded. Project isolation **not enforced** (scope string only, no projects table, search unfiltered). No restore-to-clean-instance test evidenced. | Partial |
| 3 Voice loop | Real mic, VAD, STT/TTS adapters; Hinglish/Urdu test set; device recovery; physical barge-in | Controller + adapters coded; **no Silero model, no wake-word model, no Whisper model, no Piper voice on disk** → honest-unavailable fallbacks. No physical mic/barge-in evidence. Voice not on the same trace path as text (BRAIN-01 risk). | Partial (code) / Not started (evidence) |
| 4 Windows tools | Permission-gated tools complete real tasks + verify outcomes | pywinauto diagnostics real; browser-read slice real (approval-gated). Most desktop ops `blocked_unverified_operation`; no scoped file ops / allow-listed terminal in registry. | Partial |
| 5 Research & interoperability | Offline fallback; tool allow-list; source evidence; rate limits | MCP client real + allow-listed. Research service finds OSS repos only; no user-question web search/citations (RESEARCH-001/002 unmet). Offline behaviour plausible but untested end-to-end. | Partial |
| 6 Dashboard & desktop polish | Every visible control maps to real API or explicit blocked state (UI-01) | 11 screen files (~5,700 lines screens + 1,858-line App + 1,875-line client). Frontend audit pending at time of writing — see CURRENT_IMPLEMENTATION.md. Gateway exposes ~94 routes; Python ~52. Control-to-endpoint matrix not yet produced. | Unknown until audit completes |
| 7 Safe LOOP / update system | Failed upgrade demonstrably recoverable (UPD-02) | Backup real; restore drill coded. No deploy/rollback execution; app_factory scaffolding blocks honestly without docker/podman. No forced-failure drill evidenced. | Partial (backup) / Missing (rollback) |
| 8 Mobile companion | Phone pair/auth/revoke; no unauthenticated public exposure | Pairing endpoints + paired_devices table exist; LAN/auth behaviour unaudited end-to-end; REMOTE-01 not evidenced. | Partial |
| 9 Hardening & release | Acceptance checklist complete w/ linked evidence; 92-item traceability; backup drill; release package | Not started in evidence terms. 92-item statuses in `src/data/phases92.ts` are self-declared (10 Tested / 37 Implemented-unverified / 21 Prototype / 13 In progress / 1 Blocked / 1 needs-audit; ~9 lack those labels). ROADMAP-01 export does not meet §17 fields. | Not started |

## Earliest incomplete phase: Phase 1 (with Phase 0 closing now)

Phase 1 blockers, in dependency order:

1. **One-brain violation:** `server.ts` provider/inference duplication
   (provider registry, routing, circuits, direct `@google/genai` calls,
   `/api/providers/infer`). Until the gateway only proxies the Python
   authority, BRAIN-01 ("one Python brain handles every conversation through
   the same task/state path") cannot be traced.
2. **No LangGraph:** blueprint ADR-001 mandates one LangGraph entry point
   with typed state + checkpointer + approval interrupts. Current manual
   orchestrator + separate planner + text checkpoints approximate parts of
   it but are not the mandated component; crash-idempotency is in-memory
   only (a crash after tool execution can repeat the final non-read step).
3. **Ollama in failover chains** (`brain/llm_router.py`) contradicts BRAIN-02
   if local mode is enabled; needs an explicit owner decision + evidence.
4. **No boot/shutdown/footprint evidence:** BOOT-01/02 and PERF-01 require
   cold-start, orphan-process and idle/peak measurements on the target PC —
   none recorded. Hardware profile gate (§18) also unrecorded.

Phase 2 blocker (next): enforceable project isolation (projects table +
filtered retrieval + cross-project leakage test) before any "memory done"
claim. Phase 3 blockers: model files (Silero, wake-word phrase model,
Whisper, Piper voice) + physical-room test evidence.

Nothing in Phases 3–9 should be marked verified on code existence alone.
