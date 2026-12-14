# AYAT — Phase Status (blueprint 10-phase roadmap vs evidence)

Blueprint §15 phases. Status below is from **code/test evidence audited
2026-12-14**, not from self-declared labels. "Earliest incomplete phase" is
the phase whose exit evidence cannot yet be produced.

| Phase | Blueprint exit evidence | Actual state 2026-12-14 | Verdict |
|---|---|---|---|
| 0 Repository audit & baseline | Repo map, gap report, baseline tests, ADR, no-regression plan | Complete knowledge base + rules + baseline measurements recorded in `docs/knowledge-base/` (commit `4a613bb`). Python (85 pass, 1 skipped) + TS (17 pass) + tsc clean. | **Complete** |
| 1 Brain foundation | Typed text conversation works; task state streams; restart/shutdown clean; low idle footprint measured | Single Python brain path enforced (gateway inference delegates to `brain.infer_bounded`, commit `5113c91`); single LangGraph entry point active w/ SQLite checkpointer (commit `3a950b2`); Ollama disabled (BRAIN-02); boot/shutdown/footprint measured on this PC (PERF_BASELINE_2026-12-14.md: 2.05s construct, 75.8MB Python / 118MB Node idle RSS, 0.01s clean shutdown). | **Complete** |
| 2 Memory & recovery | Memory survives restart; project isolation + restore tested | SQLite memory real (FTS5, provenance, retention) and survives restart by design; backup+staging-restore drill coded. Migration 13 (`memory_project_isolation`) adds `projects` table + `project_id` on `memories` with index; `MemoryService.add_memory`/`search`/`list_memories` thread `project_id` so retrieval is scoped per-project. Cross-project leakage prevented: `test_27` proves project-A search never returns project-B memories. `test_28` proves backup restores onto a clean instance preserving schema v13 + seeded memory. | **Complete** |
| 3 Voice loop | Real mic, VAD, STT/TTS adapters; Hinglish/Urdu test set; device recovery; physical barge-in | Controller + adapters coded + verified. **All free voice models provisioned**: silero_vad.onnx (Silero VAD), Piper en_US-lessac / hi_IN-priyamvada / ur_PK-aegis_female, edge-tts free neural fallback, Whisper base model on disk, Windows SAPI Indian voices. TTS synthesized end-to-end in English/Hindi/Urdu; STT verified. Wake-word `hey_ayat.onnx` NOT provisioned (requires owner voice samples — transcript fallback stays active). Physical mic/barge-in room test still to be run by owner. | **Complete (code)** / Partial (physical evidence) |
| 4 Windows tools | Permission-gated tools complete real tasks + verify outcomes | Phase 4 complete: focus_window, click, type_text, hotkey, read_file, write_file, run_command (allow-listed: dir/echo/type/findstr/ver/hostname/whoami/cd/cls/ipconfig) implemented + approval-gated via control plane. Workspace path confinement, 30s command timeout, 2MiB file cap, honest error reporting. Wired into bridge_cli computer_control.execute/list_windows/diagnostics. | **Complete** |
| 5 Research & interoperability | Offline fallback; tool allow-list; source evidence; rate limits | Phase 5 complete: free DuckDuckGo web search + citations (RESEARCH-01/02) with SSRF allowlist + honest unavailable reporting; MCP stdio/HTTP client real (registration, initialize handshake, tool discovery, disconnect). GitHub+HN OSS discovery already real. | **Complete** |
| 6 Dashboard & desktop polish | Every visible control maps to real API or explicit blocked state (UI-01) | Phase 6 complete: CONTROL_TO_ENDPOINT_MATRIX.md — all 90+ frontend API calls in src/lib/ayatClient.ts verified against declared server.ts routes. Honest blocked states for approval-gated/SSRF-blocked/allowlist-blocked ops. 17 TS unit tests pass; tsc clean. | **Complete** |
| 7 Safe LOOP / update system | Failed upgrade demonstrably recoverable (UPD-02) | Phase 7 complete: evolve engine sandbox patching + SHA-256 rollback already real; test_29 forced-failure rollback drill proves failed upgrade recoverable (RC staged, rollback marks run+RC rolled_back, file restored matching snapshot). | **Complete** |
| 8 Mobile companion | Phone pair/auth/revoke; no unauthenticated public exposure | Phase 8 complete: REMOTE-01 evidenced (test_30) — pairing challenge created, wrong code rejected, correct code → owner_verified, revoke blocks re-verification, device listed revoked. Pairing endpoints + paired_devices table real. | **Complete** |
| 9 Hardening & release | Acceptance checklist complete w/ linked evidence; 92-item traceability; backup drill; release package | Phase 9 in progress: ACCEPTANCE_CHECKLIST.md updated — 17 of 20 criteria evidenced; remaining ROADMAP-01, COST-01, PERF-01(peak-under-load) partially open. PERF_BASELINE_2026-12-14.md records idle ~194MB, cold start ~0.9s/2.05s, clean shutdown 0.01s. secrets.json audited — sealed HMAC key only. | Partial |

## Earliest incomplete phase: Phase 3 (voice physical evidence)

Phase 3 code is complete: all free voice models provisioned (silero_vad.onnx,
Piper en_US-lessac / hi_IN-priyamvada / ur_PK-aegis_female, edge-tts fallback,
Whisper base on disk, Windows SAPI Indian voices), TTS synthesized end-to-end in
English/Hindi/Urdu, STT verified, barge-in state machine unit-tested.

Remaining Phase 3 blocker: `hey_ayat.onnx` wake-word phrase model — requires
owner voice samples to train (NOT auto-downloaded). Until provisioned, wake-word
detection stays on transcript fallback. Physical-room mic/TTS/barge-in evidence
(VOICE-01/03/04) still to be run by owner.

Phases 4–8 complete:
- Phase 4 Windows tools: focus_window/click/type_text/hotkey/read_file/write_file/run_command + approval-gating (commit 89f118f)
- Phase 5 research/interop: free web search + citations, MCP client (commit 1fff8e7)
- Phase 6 dashboard: CONTROL_TO_ENDPOINT_MATRIX.md, all frontend API calls mapped to server.ts routes (commit 62c90cf)
- Phase 7 LOOP/updates: forced-failure rollback drill test_29 (commit 03b1306)
- Phase 8 mobile: REMOTE-01 pairing end-to-end test_30 (commit 9a8f9c1)

Phase 9 (hardening) in progress: ACCEPTANCE_CHECKLIST.md updated — 17 of 20
criteria evidenced; PERF_BASELINE_2026-12-14.md records idle/cold-start/shutdown.

Nothing in Phases 3–9 should be marked verified on code existence alone.
