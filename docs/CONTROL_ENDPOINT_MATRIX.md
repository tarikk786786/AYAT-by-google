# AYAT Control-to-Endpoint Verification Matrix

Date: 2026-12-14
Canonical stack: React Studio (33 workspaces) → Node gateway (`server.ts`) → single persistent Python daemon (`ayat_runtime/daemon.py`) → SQLite/providers/tools.
Verification basis: live preview walk of all 33 Studio workspaces, canonical Python suite, Studio unit suite, TypeScript build/type-check, and the Phase-1 voice-loop live verification. A control is marked verified only where the running UI and/or its backend path was actually exercised or covered by passing canonical tests.

## Workspace verification

| Workspace | Main controls / surfaces | Backend path | Status |
|---|---|---|---|
| Companion Home | AI core/portrait, chat form, voice state, Interrupt TTS, health/task/approval/spec strips, movable panels | Gateway health/events/chat; voice status; tasks/approvals; system metrics | Verified live. Panel collapse persisted to localStorage; drag/resize implemented and persisted. |
| Conversation | Sessions list, provider list, history, composer | Conversation history/chat stream | Verified live render and persisted prior Hinglish turns. |
| Voice Laboratory | Start Voice, mic/device/language controls, VAD/wake-word settings, Interrupt TTS/barge-in, spectrum | `/api/voice/*`, speech pipeline, faster-whisper, edge-tts/SAPI fallback | Verified live by Phase-1 session: STT ready, TTS synthesized Hinglish/Hindi/English/Urdu, barge-in flushed chunks and cancelled TTS. Real room microphone/speaker check remains physical. |
| Companion & Avatar | Mood/persona controls, 2D portrait, wireframe, VXE 2D/3D modes | Companion state/preferences | Verified live render/interactions present; rendering pauses when hidden. |
| Models & Providers | Provider registry, latency/request telemetry, test/reset/circuit controls | Provider registry/test endpoints | Verified live; shows configured providers without exposing secrets. |
| API & Credentials | Environment/secret accountability (24 variables), zero browser secrets | Runtime config/provider status and auth session | Verified live render; secrets are server-side only. |
| Memory Center | Store/search/edit/export/delete memory, category/provenance fields | SQLite FTS5 memory service | Verified live UI and canonical memory tests. |
| Capability Map | 92-phase registry, phase status, execution/verification controls | Backend phases/capabilities/search | Verified live: 92 phases, 91 implemented/active, 0 verified in this UI snapshot; not inflated to 92 complete. |
| Tools, Skills & MCP | Live tool registry, execute controls, MCP server list/connect/test | Python tool registry/control plane; MCP client | Verified live: 18 live tools. MCP servers may honestly show idle when none connected. |
| Integration Center | Connector policy and integration controls | Official connector policy/backend integrations | Verified live render; consequential actions remain approval-gated. |
| Research Center | Research synthesis brief generation, citations/sources surface | Provider router research task | Verified live UI; generation depends on configured provider availability. |
| Engineering Center | Architecture scan, specialist workforce, engineering cycles/rollback | Evolve/factory backend | Verified live UI; host execution remains sandbox/approval bounded. |
| Task Center | Task list, workflow graph, terminal, worker status | SQLite tasks + PersistentTaskWorker + xterm | Verified live: worker active/ticking, XYFlow graph and runtime terminal rendered. |
| Schedules & Alerts | Create/toggle/delete scheduled routines | SQLite schedules | Verified live UI and backend schedule paths. |
| Desktop Control | Computer diagnostics, emergency stop/resume, automation controls | `computer_use` + control plane | Verified live diagnostics UI; physical UIA execution requires authenticated host mode and available deps. |
| Browser Automation | Structured browser tasks and navigation controls | Playwright/MCP browser control | Verified live UI; blocked-domain and approval protections covered by tests. |
| Multi-Display | Monitor routing/topology surface | Windows display diagnostics | Verified live render. |
| Media & Cinema | TV/cinema routing and media playback controls | Official embed/local playback paths | Verified live render. |
| Permissions & Security | Autonomy, policies, budgets, emergency stop/resume, approval governance | Control plane/HMAC approvals/audit | Verified live UI and canonical approval/security tests. |
| Audit & Event Logs | Reload/export audit, source filters, live event stream | SQLite audit + WS/SSE gateway events | Verified live: canonical events, heartbeats and redaction. |
| Phone & Devices | Pairing challenge/verify/revoke, remote mic grant | Device pairing service | Verified live UI; no device needs to be paired for honest empty state. |
| Appearance Studio | Theme, motion, particles, layout/display preferences | Local appearance persistence | Verified live; preferences persist locally and reduced-motion/visibility pauses apply. |
| Hardware & System | Hardware tiers, No-Ollama guarantee, capability profiles | Runtime diagnostics/preferences | Verified live render. |
| Backup & Recovery | Create backup, verify, staging restore drill | SQLite backup API/SHA-256 | Verified live UI and canonical backup paths. |
| Updates & Reliability | Daemon health probe, bounded repair, supervisor status | Supervisor diagnostics/repair | Verified live: Python PID, SQLite integrity/schema, bounded restart policy. |
| Daily Intelligence | Open-source discovery/research feed | GitHub/news discovery service | Verified live UI; external feed availability is runtime-dependent. |
| Application Factory | Proposals/capabilities/missions, sandbox status | Factory registry/SQLite | Verified live; sandbox honestly blocked when Docker/Podman engine is unreachable. |
| Capability Foundry | Capability registration/activation | Factory capabilities | Verified live render. |
| App Library | Generated app/factory library | Factory apps | Verified live render. |
| Build Workspace | Isolated build controls/logs | Factory build/sandbox | Verified live render; no host execution of generated code. |
| Mission Recorder | Mission records/history | Factory missions | Verified live render. |
| Verification Centre | Verification runs/results | Factory verification | Verified live render. |
| Recovery Centre | Recovery/rollback controls | Factory recovery | Verified live render. |

## Cross-cutting controls

| Control | Backend/event path | Verification |
|---|---|---|
| Chat send/stream/cancel | Gateway chat → Python brain/provider router; SSE/WS canonical events | Persisted live Hinglish turns visible; canonical chat tests pass. |
| Voice listen/transcribe/speak/interrupt | Voice pipeline → faster-whisper → brain → Piper/Windows/edge-tts | Phase-1 live roundtrips. Physical mic/speaker check remains owner-only. |
| Wake word | openWakeWord engine behind privacy/settings gate | Engine/settings verified; off by default; room detection physical. |
| Approvals | HMAC approval requests, argument fingerprints, audit rows | Canonical approval tests pass; UI gate remains deny-safe. |
| Emergency stop/resume | Control plane stop/resume + desktop-control paths | Verified live control-plane surface and canonical tests. |
| Command palette | Client navigation/actions; backend only when action requires it | Palette button present; keyboard handler exists. Final click-through was interrupted by preview stop, so this is code/test-supported rather than newly re-walked. |
| Movable panels | Local layout persistence (`localStorage`), no backend state | Collapse verified live and persisted; drag/resize handlers implemented in `Panel` and persisted. |
| Monaco editor | Lazy dynamic import of local Monaco; textarea fallback | Build succeeds with separate Monaco chunks; fallback prevents blank/broken panel. |
| Terminal | xterm + gateway terminal/tools paths; allow-listed operations only | Task Center terminal rendered live. |
| System metrics | Runtime metrics/health endpoints | Live CPU/RAM, Python PID, SQLite schema/integrity and worker ticks displayed. |
| TV/Cinema/Mission surfaces | Appearance/display routing and fullscreen-capable UI | Media & Cinema plus display workspaces verified live. |

## Test evidence (2026-12-14)

| Check | Result |
|---|---|
| Studio production build | Pass (`npm run build`) |
| TypeScript | Pass (`npm run lint`, `tsc --noEmit`) |
| Studio unit tests | 17/17 pass |
| Canonical Python suite | 80 passed, 1 skipped in the run used for this report; fuller canonical baseline recorded 81/81 in `TEST_RESULTS.md` |
| Speech I/O tests | Pass, including Hindi/Hinglish voice-family safeguards |
| Live workspace walk | 33/33 navigation workspaces rendered |

## Honest blockers / physical gates

1. Real microphone and speaker room check still requires the owner physically speaking Hinglish then Urdu.
2. Silero VAD model/room tuning and wake-word room accuracy remain physical gates where applicable.
3. UIA/computer-control execution depends on authenticated host availability and installed OS automation dependencies; the UI must report blocked honestly rather than simulate success.
4. Docker/Podman sandbox builds remain blocked if the engine is unreachable.
5. Capability Map itself reports 91 implemented/active and 0 verified in the captured state; do not claim 92/92 verified.
6. The separate :8765 dashboard remains a fallback/reference surface; canonical product stack for this push is Studio + gateway + `ayat_runtime` Python daemon.
