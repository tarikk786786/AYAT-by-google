# AYAT — Acceptance Checklist (PDF §16; audited 2026-12-14)

Verdicts are evidence-based. NOT VERIFIED means not run — never passed.

| ID | Verdict | Evidence |
|---|---|---|
| BOOT-01 | ◌ partial | gateway+daemon boot live; cold-boot timing not measured |
| BOOT-02 | ◌ partial | supervisor/repair code exists; restart drill not run |
| BRAIN-01 | ◌ | single execute_turn path in code; chat dead P0-2 |
| BRAIN-02 | ◌ | planner/tools tested; live chat blocked |
| BRAIN-03 | NOT VERIFIED | no measured local-inference run (Ollama banned by directive; none present) |
| MEM-01 | ✔ foundation | FTS5 schema12, provenance columns, integrity ok live |
| MEM-02 | ◌ | backup code+tests; restore drill pending |
| VOICE-01 | NOT VERIFIED | mic capture live (RMS probe) but no spoken Hinglish/Urdu STT run — models absent |
| VOICE-02 | ◌ | barge-in software tests pass |
| VOICE-03 | NOT VERIFIED | physical barge-in not run |
| VOICE-04 | NOT VERIFIED | wake engine coded; no hey_ayat.onnx; room test not run |
| TOOLS-01 | ✔ registry | 18 tools, honest errors, idempotency tested |
| TOOLS-02 | ◌ | permission denial paths tested; per-tool live exec partial |
| WIN-01 | ◌ | list_windows real code; daemon pywinauto absent P0-3 |
| SAFE-01 | ✔ gates | control plane + HMAC + emergency lock tested |
| SAFE-02 | ◌ | audit rows live; full-chain verify pending |
| UPD-01 | ◌ | LOOP flows coded; licence inventory pending (see audit md) |
| UPD-02 | ◌ | rollback code present; drill not run |
| UI-01 | ◌ | screens live; control-matrix pass pending |
| REMOTE-01 | ◌ | pairing ops coded; no device acceptance |
| ROADMAP-01 | ✔ preserved | 92 IDs/titles untouched; traceability written |
| COST-01 | ✘ fail today | default local-only+Ollama dead-ends brain (inverse violation: paid keys present but unusable; fix = configured-keys failover, ollama opt-in only) |
| PERF-01 | NOT VERIFIED | RSS samples only; no timestamped benchmark on target PC |
