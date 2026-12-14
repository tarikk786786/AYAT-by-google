# AYAT — Integration Matrix (Phase 0, 2026-12-14)

✔ live-probed · ◌ source/tests only · ✘ blocked with root cause.

| # | Connection | Mechanism | State | Evidence / blocker |
|---|---|---|---|---|
| 1 | Frontend ↔ gateway REST | fetch Bearer, same-origin | ✔ | /api/health, /providers, /tools 200 live |
| 2 | Frontend ↔ SSE/WS events | fetch-SSE (Bearer hdr) | ✔ | envelope stream; WS refused when vault on (by design) |
| 3 | Gateway ↔ Python daemon | NDJSON JSON-RPC, correlation ids | ✔ | pid live, 0 restarts; hang P0-1 was TLS-side |
| 4 | API ↔ brain | brain.chat → execute_turn | ✘ | P0-2 provider mutex (chat all_providers_failed) |
| 5 | Brain ↔ orchestrator | AyatBrainOrchestrator (no LangGraph) | ◌ | ADR delta documented; single path in code |
| 6 | Brain ↔ providers | llm_router SSRF/circuits/failover | ✘ | chain=[ollama] only; cloud keys ignored in local-only |
| 7 | Brain ↔ task manager | tasks + leased worker | ✔ | worker ticks=1501 live, leases tested |
| 8 | Brain ↔ memory | MemoryService FTS5 assemble | ✔ | 40 tables schema12 integrity ok |
| 9 | Brain ↔ tool registry | planner→registry→control plane | ✔ | system.health executed+verified live |
| 10 | Registry ↔ tool adapters | 18 native tools | ✔ | census in TOOL_VERIFICATION.md |
| 11 | Tools ↔ MCP servers | McpClientManager stdio/HTTP | ◌ | 0 servers registered (honest idle) |
| 12 | Mic → VAD → STT | sounddevice → Silero/energy → faster-whisper | ◌ | capture ✔ live RMS; silero model absent; whisper path unset |
| 13 | STT → brain | speech_io.transcribe → execute_turn | ◌ | same path, model-blocked |
| 14 | Brain → TTS → speakers | speech_io → Piper/Windows voices | ◌ | no piper voices configured; Win voices listed |
| 15 | Barge-in ↔ cancellation | TrueBargeInController cancel event | ◌ | software tests; physical VOICE-03 open |
| 16 | Agents ↔ orchestrator | workforce catalog roles → brain | ◌ | roles are catalog entries, brain executes |
| 17 | Agents ↔ approved tools | planner validation | ✔ | test_16b/18 reject unregistered tools |
| 18 | Memory ↔ SQLite/retrieval | FTS5 unicode61 | ✔ | integrity ok, search tested |
| 19 | Win automation ↔ permissions | computer_use → control plane | ◌ | pywinauto missing in daemon P0-3 |
| 20 | Browser ↔ domain policy | Playwright + URL allowlist re-check | ✔ | live extract; blocked URL refused (tests) |
| 21 | Approvals ↔ execution | HMAC tokens, argument fingerprints | ✔ | tests 04/23/24 approve/deny paths |
| 22 | Audit ↔ sensitive ops | audit_events rows | ✔ | 23 rows live; brain.turn_completed written |
| 23 | Dashboard ↔ monitoring | SSE + /system/metrics | ✔ | live counts/RSS honest |
| 24 | Updater ↔ sandbox/test/rollback | evolve+factory proposals | ◌ | flows in code/tests; no release run |
| 25 | Desktop shell ↔ backend | desktop_qt.py PySide6 | ◌ | separate launch, not probed Phase 0 |
| 26 | Mobile/pairing ↔ local API | pairing challenge/verify/revoke | ◌ | ops exist; no device paired |

Front→back direction proven by: chat executionId + messages persisted (29),
tool execution row written, phase execute path registered. Back→front proven
by: SSE heartbeats + runtime status reflecting daemon pid/worker ticks.
