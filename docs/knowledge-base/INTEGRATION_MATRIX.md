# AYAT — Integration Matrix (blueprint IDs → repo state)

One row per functional-requirement ID (blueprint §5). Status = evidence
audited 2026-12-14. Primary-source evidence comes from audit of:
`ayat_runtime/` (daemon, orchestrator, permissions, memory, tools, mcp_client,
voice pipeline/vad/wake_word/speech_io/windows_tts, backup_update, db,
research_discovery, control_plane), `server.ts`, `src/`.

Legend: ✅ evidenced & working · ⚠️ coded but evidence/coverage gap · ❌ missing
or unmet · ⬜ not audited yet (frontend-dependent).

| ID | Capability | Owner component (actual) | Status | Gap / evidence note |
|---|---|---|---|---|
| CORE-001 | Single authoritative backend | daemon.py `AyatRuntimeContainer` | ⚠️ | server.ts duplicates provider inference; two Python surfaces |
| CORE-002 | No front-end-only assistant logic | FastAPI `build_fastapi_app` (~52 routes) | ⚠️ | unauthenticated loopback-only surface; drift risk vs daemon |
| CORE-003 | Typed request path (validate → structured response) | `POST /api/chat` (app.py:686) | ✅ | history limit 10, empty-input rejection verified |
| CORE-004 | Task metadata with response | task service | ✅ | stable task IDs; lifecycle persist + stream |
| CORE-005 | Task lifecycle create/update/cancel/retry/inspect | `PersistentTaskWorker` | ✅ | 300s leases, atomic claim, cancel, checkpoints |
| MEM-001 | Persistent conversations/messages | SQLite `sessions`/`messages` | ✅ | restart-surviving by design; full-app drill not recorded |
| MEM-002 | Long-term memory w/ provenance/expiry/forget | `MemoryService` (memory/service.py) | ⚠️ | code real; project isolation NOT enforced (no projects table) |
| MEM-003 | Project isolation | — | ❌ | scope string only; search unfiltered; cross-project mixing possible |
| MEM-004 | Backup/export/restore | `BackupService` + memory CRUD/export | ✅ coded | backup drill coded; restore-to-clean-instance not evidenced |
| VOICE-001 | Mic capture + STT | `TrueBargeInController` + `speech_io.py` | ❌ | no Whisper model dir (`AYAT_WHISPER_MODEL_PATH` unset); no physical evidence |
| VOICE-002 | VAD + barge-in | `vad_silero.py` + pipeline controller | ⚠️ | no `silero_vad.onnx` on disk → RMS fallback; no acoustic test |
| VOICE-003 | TTS + fallback | `windows_tts.py` + Piper subprocess + edge-tts coded | ⚠️ | no Piper voice model on disk; SAPI only confirmed real |
| VOICE-004 | Wake word (local, disableable) | `wake_word.py` + pipeline gate | ⚠️ | no `hey_ayat.onnx` → honestly unavailable; privacy-gate tests pass |
| VOICE-005 | Device/runtime resilience | pipeline device handling | ✅ coded | disconnect/device-change handling coded; untested physically |
| AGENT-001 | Intent routing | orchestrator keyword classifier | ✅ coded | not LangGraph-based (ADR-001 gap) |
| AGENT-002 | Checkpoint/recovery | task checkpoints + worker lease requeue | ✅ coded | idempotency cache in-memory only → crash repeat risk |
| AGENT-003 | Specialist roles (NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP) | — | ❌ | grep = 0 hits; only `assigned_agent='AYAT Orchestrator'` |
| AGENT-004 | Human approval interrupts | `AyatControlPlane.authorize_execution` | ✅ | budgets, HMAC tokens, fail-closed init verified |
| RESEARCH-001 | Selectable search/extraction providers | `ResearchDiscoveryService` | ⚠️ | GitHub+HN only; no general web search/fetch |
| RESEARCH-002 | Claims → source URLs + retrieval dates | — | ❌ | not implemented for user questions |
| RESEARCH-003 | Explicit uncertainty | service scored | ✅ coded | licence-scoring exists |
| MCP-001 | MCP client allow-listed declared schemas | `tools/mcp_client.py` | ✅ | no shell, binary allowlist, discover/call/disconnect |
| MCP-002 | Evidence + uncertainty for MCP calls | — | ⚠️ | reachable via bridge; brain reach only if registered in registry |
| OPS-001 | Social/API connectors by adapter | — | ❌ | terms/rate-limits/token-scope/audit docs not produced |
| OPS-002 | Local startup/shutdown clean | daemon lifecycle | ⚠️ | coded; orphan-free shutdown not measured (BOOT-02) |
| OPS-003 | Settings + provider registry | env + app_settings table | ✅ coded | secrets stored separately? `data/config/secrets.json` unaudited |
| OPS-004 | OpenAPI catalogue import | — | ❌ | not evidenced |
| UPDATE-001 | Licence inventory | requirements header + THIRD_PARTY/ | ⚠️ | partial; no full export |
| UPDATE-002 | Safe upgrade pipeline incl. rollback drill | `evolve/app_factory.py` scaffolding | ❌ | blocks honestly without docker/podman; no forced-failure drill |
| MOBILE-001 | Paired phone client | `paired_devices` table + pairing endpoints | ⚠️ | coded; end-to-end pair/revoke/access not evidenced |
| UI-001 | Functional dashboard; real controls or blocked states | 11 screen files + ayatClient | ⬜ | PENDING frontend audit (UI-01) |
| UI-002 | Activity windows + adaptive visuals | screens incl. VxeCore3D/VxeOrb/VoiceVisualizer | ⬜ | PENDING |
| UI-003 | Logs + diagnostics w/ correlation IDs | audit_events table | ✅ coded | correlation IDs in audit; unaudited end-to-end |
| UI-004 | Health/resource panel (real measurements) | — | ❌ | no resource_metrics; TS CPU% from loadavg (fabricated-ish) |

## Integration gaps to fix before any "Phase complete" claim

1. Merge TS provider duplication into single Python authority (CORE-001).
2. Replace manual orchestrator+planner with mandated LangGraph entry point (ADR-001).
3. Add projects table + filtered retrieval (MEM-003).
4. Remove Ollama from failover chains or record explicit owner decision (BRAIN-02).
5. Add resource_metrics + real health measurement (UI-004).
6. Produce control-to-endpoint matrix for all screens (UI-001).
