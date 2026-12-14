# AYAT — Phase Status (Blueprint phases 0–9; updated 2026-12-14 Phase 0)

Canonical backend roadmap (92) preserved untouched in
`ayat/phases/catalog.py` — see docs/FEATURE_TRACEABILITY.md for the
per-capability table. Blueprint dev phases below are gate states, not the 92.

| Blueprint phase | Gate state | Evidence |
|---|---|---|
| 0 Audit & baseline | ✔ done this pass | 81 py + 17 ts tests green; live gateway/daemon; this census |
| 1 Brain foundation | ◌ partial | single orchestrator live; chat blocked P0-2 (provider mutex) |
| 2 Memory & recovery | ✔ foundation | FTS5 schema12, backup code; restore drills in tests |
| 3 Voice loop | ◌ partial | mic capture ✔; STT/TTS/wake/barge physical pending P0-4 |
| 4 Windows tools | ◌ partial | browser reads ✔; pywinauto blocked P0-3 |
| 5 Research & interoperability | ◌ | MCP client ✔, 0 servers configured |
| 6 Dashboard & desktop polish | ◌ | 22+ screens live; frontend pass pending step 6 |
| 7 Safe LOOP & update | ◌ | evolve/factory flows coded; no LOOP run evidenced |
| 8 Mobile companion | ◌ | pairing ops coded; no device test |
| 9 Hardening & release | ✘ open | VOICE-01/03/04, PERF-01, soak not run |

Exit rule honoured: no phase marked complete on UI presence. "Implemented"
in /api/phases stats (91) means handler registered — explicitly not verified.
