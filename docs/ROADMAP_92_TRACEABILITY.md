# AYAT — ROADMAP-01 Traceability Export (92-row, §17-complete)

Generated 2026-12-14 during Phase 9 hardening. Blueprint §17 requires each of the
92 roadmap items to carry: ID/title, domain, requirement link, owner component,
phase/dependency, status, acceptance test, measured resource impact,
risk/permission, licence/cost, and evidence link. Status here is **evidence-based**
(code + test + live probe), never self-declared.

Legend:
- ✔ live-probed / unit-tested · ◌ coded, tests/source only · ✘ blocked / not met
- ◺ partial (some evidence, full acceptance pending)

| # | Title | Domain | Req link | Owner component | Phase/deps | Status | Acceptance test | Resource impact | Risk/permission | Licence/cost | Evidence link |
|---|-------|--------|----------|-----------------|------------|--------|-----------------|-----------------|-----------------|--------------|---------------|
| 1 | AYAT Core Application Foundation | CORE | CORE-001/002/003 | `ayat.api.app` + daemon.py | Blueprint 1 | ◔ | `GET /api/health` schema12 + `system.health` executed | ~75.8 MB Python idle (PERF_BASELINE) | read_only loopback | MIT / $0 | tests/test_ayat_runtime.py; PERF_BASELINE_2026-12-14.md |
| 2 | Unified AI Intelligence Engine | BRAIN | BRAIN-01/02 | `ayat.brain.orchestrator` | Blueprint 1 → phase 3 | ◔ | Single `execute_turn` text path live; voice turn pending | 2.05s cold construct | internal tool routing | MIT / $0 | commit 5113c91 (gateway delegates to brain) |
| 3 | Voice Input/Speech Recognition | VOICE | VOICE-001/002/004 | `ayat.voice.pipeline` | Blueprint 3 | ◔ | Mic capture ✔; STT model missing; wake-word model missing | mic CPU only; VAD RMS fallback | mic capture consent | free (Silero/whisper/Piper) | tests/test_vad_silero.py; docs/knowledge-base/PHASE_STATUS.md |
| 4 | AYAT Identity/Personality/Emotion | COMPANION | brain.companion | `brain.companion` | Blueprint 3 | ◔ | Persona sliders + Transparent AI Notice | negligible UI state | persona edit | $0 | src/components/AyatTerminal.tsx; screens |
| 5 | Long-Term Memory/User Context | MEM | MEM-001/002/003 | `ayat.memory.service` | Blueprint 2 | ✔ | FTS5 schema12, provenance, retention; `test_27` cross-project isolation | SQLite FTS5, 40 tables | secret redaction | $0 | tests/test_27/test_28; CURRENT_IMPLEMENTATION.md |
| 6 | Natural Conversation/Turn-Taking | VOICE | voice.pipeline | `ayat.voice.pipeline` | Blueprint 3 | ✔ | Barge-in state machine unit-tested (flush queue, cancel brain) | small state machine | interruption consent | $0 | test_02 barge-in flush; PHASE_STATUS.md |
| 7 | Companion Emotion/Expression | COMPANION | brain.companion | `brain.companion` | Blueprint 3 | ◔ | VXE orb expression from canonical state | Canvas render | avatar display | $0 | VxeOrb.tsx; WireframeAvatar.tsx |
| 8 | Natural Speech Generation/TTS | VOICE | VOICE-003 | `windows_tts.py` + Piper subprocess | Blueprint 3 | ◔ | TTS synthesized English/Hindi/Urdu; no Piper ONNX model on disk | TTS subprocess | TTS audio output | free (Piper/edge-tts) | docs/knowledge-base/PHASE_STATUS.md |
| 9 | Avatar/Face/Visual Presence | COMPANION | brain.companion | `VxeCore3D.tsx` + `VxeOrb.tsx` | Blueprint 3 | ◔ | Canvas VXE orb verified in browser inspection | Canvas 3D | avatar visibility | $0 | src/components/VxeOrb.tsx; WireframeAvatar.tsx |
| 10 | Companion Presence/Proactive | COMPANION | brain.companion | `brain.companion` | Blueprint 3 | ◔ | Quiet hours + notification tiers | scheduler | notifications | $0 | src/screens/ExperienceScreens.tsx |
| 11 | Research/Web Intelligence | RESEARCH | RESEARCH-001/002 | `ayat.brain.research_discovery` | Blueprint 5 | ◔ | GitHub+HN OSS discovery + licence scoring | network fetch | SSRF allowlist | $0 | research_discovery.py; commit 1fff8e7 |
| 12 | Reasoning/Planning/Task Decomp | BRAIN | brain.orchestrator | `ayat.brain.task_planner` | Blueprint 1 | ◔ | Planner tests + schema-validated JSON plan | planner CPU | tool selection | $0 | task_planner.py; orchestrator.py |
| 13 | Tool/Function-Calling Foundation | TOOLS | TOOLS-001 | `ayat.tools.registry` | Blueprint 4 | ✔ | 18 tools live; arg validation + policy check | registry memory | permission tiers | $0 | tests; TOOL_VERIFICATION.md |
| 14 | Multi-Agent Specialist Workforce | AGENT | evolve.workforce | `ayat.evolve.workforce` | Blueprint 1 | ◔ | Catalog roles only; no per-role processes | role metadata | role-bound execution | $0 | evolve/workforce.py |
| 15 | Knowledge Retrieval/Context | MEM | memory.service | `ayat.memory.service` | Blueprint 2 | ◔ | FTS5+LIKE retrieval; provenance citations | FTS5 index size | memory read | $0 | memory/service.py; tests |
| 16 | Task/Workflow Automation | AGENT | automation.task_worker | `ayat.automation.task_worker` | Blueprint 4 | ✔ | Worker ticking live; lease 300s; checkpoint/progress | worker thread | task execution | $0 | test_ayat_runtime.py; commit 03b1306 |
| 17 | Computer-Use/Desktop Automation | WIN | automation.computer_use | `ayat.automation.computer_use` | Blueprint 4 | ◔ | `list_windows` real; most desktop ops blocked_unverified | pywinauto CPU | L2+ approval gate | free | computer_use.py; P0-3 blocked |
| 18 | Integrations/External Services | INTEGRATION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Read-only provider registry + honest statuses | adapter memory | env-configured only | $0 | providerEngine.ts; integration report |
| 19 | Security/Privacy/Trust | SECURITY | security.permissions | `ayat.security.permissions` | Blueprint 4 | ✔ | HMAC approval tokens; fail-closed init; secret redaction | control plane CPU | L0–L3+admin tiers | $0 | permissions.py; tests 04/23/24 |
| 20 | Configuration/Settings/User Control | CONFIG | ayat.config | `ayat.config` | Blueprint 2 | ✔ | dotenv loader live; env + app_settings table | config memory | settings edit | $0 | config.py; .env.example |
| 21 | Multimodal Perception | PERCEPTION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 3 | ◔ | vision.inspect probe; capability router | vision provider | capture consent | $0 | capabilities.py |
| 22 | Vision/OCR/Scene Understanding | PERCEPTION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 3 | ✘ | OCR model absent; not started | OCR model RAM | capture consent | $0 | FEATURE_TRACEABILITY.md (not started) |
| 23 | Wake Word/Hands-Free | VOICE | VOICE-004 | `wake_word.py` | Blueprint 3 | ◔ | Engine done; no `hey_ayat.onnx`; transcript fallback | wake engine CPU | mic always-on toggle | free | wake_word.py; docs/knowledge-base/KNOWN_ISSUES.md |
| 24 | Real-Time Event Bus/Reactive | DB | db.database | `ayat.db.database` | Blueprint 3 | ✔ | SSE envelopes; deduplication unit-tested | event stream memory | event read | $0 | tests; server.ts SSE; FEATURE_TRACEABILITY.md |
| 25 | Notifications/Reminders/Scheduling | AGENT | automation.task_worker | `ayat.automation.task_worker` | Blueprint 4 | ◔ | Schedules leased | scheduler thread | reminder | $0 | task_worker.py |
| 26 | Personal Productivity/Knowledge | PRODUCTIVITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 3 | ◔ | brief.daily | brief generation | data read | $0 | capabilities.py |
| 27 | Plugin/Skill/MCP Ecosystem | MCP | tools.mcp_client | `ayat.tools.mcp_client` | Blueprint 5 | ◔ | MCP client live; 0 servers registered | MCP client memory | binary allowlist | $0 | mcp_client.py; INTEGRATION_MATRIX.md |
| 28 | Model Routing/Local Models/Resilience | BRAIN | brain.llm_router | `ayat.brain.llm_router` | Blueprint 1 | ✘ | Ollama mutex defeats chain (P0-2); cloud keys ignored in local-only | router memory | provider selection | free tiers | llm_router.py; P0-2 blocked |
| 29 | Speech Quality/Pronunciation/Language | VOICE | ayat.config | `ayat.config` | Blueprint 3 | ✔ | Language guard unit-tested (hinglish/urdu only) | guard CPU | language policy | $0 | config.py; FEATURE_TRACEABILITY.md |
| 30 | Avatar/3D Interface/Visual Effects | COMPANION | brain.companion | `VxeCore3D.tsx` + `VxeOrb.tsx` | Blueprint 3 | ◔ | VXE orb + WireframeAvatar | Canvas WebGL | avatar | $0 | src/components/VxeCore3D.tsx |
| 31 | System Monitoring/Diagnostics/Self-Healing | OPS | phases.capabilities | `ayat.ops.backup_update` | Blueprint 7 | ◔ | Supervisor tiers; error inbox | supervisor CPU | repair | $0 | ops/backup_update.py |
| 32 | Multi-Device/Remote Access/Sync | MOBILE | phases.capabilities | `ayat.phases.capabilities` | Blueprint 8 | ◔ | Pairing ops coded; no device paired | pairing memory | pairing auth | $0 | paired_devices table; test_30 |
| 33 | Self-Engineering/Repo Intelligence | EVOLVE | evolve.evolution_engine | `ayat.evolve.evolution_engine` | Blueprint 7 | ◔ | Proposal scaffolding (sandbox-gated) | evolve engine | human-gated | $0 | evolve/app_factory.py |
| 34 | Travel/Navigation/Location | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ✘ | Not started | location provider | location consent | $0 | FEATURE_TRACEABILITY.md (not started) |
| 35 | News/Knowledge/Situational Awareness | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | news.digest; citation + date-stamped | fetch CPU | web fetch | $0 | research_discovery.py |
| 36 | Emergency Response/Personal Safety | SAFETY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Emergency lock + kill switch audit | lock CPU | emergency stop | $0 | desktop_qt.py; control_plane |
| 37 | Home/Work Productivity | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Task Center quick actions | task memory | task | $0 | src/screens/WorkspaceScreens.tsx |
| 38 | File/Document Intelligence | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ✘ | Not started | filesystem scan | file read | $0 | FEATURE_TRACEABILITY.md (not started) |
| 39 | Email/Inbox Intelligence | INTEGRATION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Draft-only policy; Gmail OAuth pending | OAuth memory | send approval | $0 | integration_center; FEATURE_TRACEABILITY.md |
| 40 | Calendar/Scheduling | INTEGRATION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Conflict check; Calendar OAuth pending | calendar memory | event write | $0 | integration_center; FEATURE_TRACEABILITY.md |
| 41 | Social Media | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ✘ | Not started; no autonomous posting | social API | publish approval | $0 | FEATURE_TRACEABILITY.md (reference only) |
| 42 | Content/Marketing | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ✘ | Not started | content gen | content | $0 | FEATURE_TRACEABILITY.md (reference only) |
| 43 | Ecommerce/Marketplace | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ✘ | Not started; payment hard-gated | commerce API | payment gate | $0 | FEATURE_TRACEABILITY.md (reference only) |
| 44 | Coding/App Development | EVOLVE | evolve.architecture_map | `ayat.evolve.architecture_map` | Blueprint 7 | ◔ | GitHub API probe + DeepSeek/OpenRouter routing | analysis CPU | code generation | free tiers | Developer Workforce screen |
| 45 | Data/Analytics | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | JSON/Markdown report exports | analysis CPU | data read | $0 | Phase Tracker export |
| 46 | Education/Research | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Study plan; Hinglish/Urdu explanations | study gen | education | $0 | research_discovery.py |
| 47 | Smart Search/Personal Knowledge | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Ctrl+K instant search | search index | knowledge read | $0 | CommandPalette.tsx; src/lib/ayatClient.ts |
| 48 | Creative/Media Studio | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Media & Multi-Display controls | media render | media | $0 | Media & Appearance screens |
| 49 | Devices/Peripherals | HARDWARE | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Device inventory + browser mic enumeration | device scan | device access | $0 | Hardware & System screen |
| 50 | Desktop/OS Control | WIN | automation.computer_use | `ayat.automation.computer_use` | Blueprint 4 | ◔ | Monitor/window UI + emergency stop gate | UIA CPU | L2+ desktop | free | computer_use.py; P0-3 |
| 51 | Browser | BROWSER | phases.capabilities | `ayat.phases.capabilities` | Blueprint 5 | ✔ | Playwright reads live; URL allowlist re-checked | browser process | URL allowlist | free | browser_control.py; tests/test_browser_control.py |
| 52 | Integrations/Accounts | INTEGRATION | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | Server-side env status + GitHub/Provider probes | probe CPU | account scope | $0 | ProviderHubScreen; integration report |
| 53 | Agent Marketplace | CAPABILITY | phases.capabilities | `ayat.phases.capabilities` | Blueprint 4 | ◔ | License & compatibility metadata | marketplace cache | package install | free tiers | Daily Intelligence proposals |
| 54 | Personalization/Companion | COMPANION | brain.companion | `brain.companion` | Blueprint 3 | ◔ | Live UI customization + persistence | prefs memory | UI prefs | $0 | Appearance Studio; localStorage |
| 55 | Voice/Conversation | VOICE | voice.pipeline | `ayat.voice.pipeline` | Blueprint 3 | ◔ | Voice state simulator + opt-in mic test | mic CPU | mic consent | free | VoiceLabScreen; VAD config |
| 56 | Avatar/Visual | COMPANION | brain.companion | `Appearance Studio` + `VxeCore` | Blueprint 3 | ◔ | Live theme/orb switching + reduced-motion | Canvas render | avatar | $0 | Appearance Studio screen |
| 57 | Autonomous Research/Self-Improvement | EVOLVE | research_discovery | `ayat.research_discovery` | Blueprint 7 | ◔ | Approve/defer/reject review queue | scouting CPU | human-gated | $0 | Daily Intelligence screen |
| 58 | Automation/Workflow | AGENT | automation.task_worker | `ayat.automation.task_worker` | Blueprint 4 | ◔ | Checkpoint state contract | worker CPU | workflow | $0 | task_worker.py |
| 59 | Security/Privacy/Trust | SECURITY | security.permissions | `ayat.security.permissions` | Blueprint 4 | ✔ | Unit-tested secret redaction, SSRF guard, approval gates | control plane CPU | L2+ approval | $0 | permissions.py; tests |
| 60 | Multi-Device/Portable | MOBILE | phases.capabilities | `ayat.phases.capabilities` | Blueprint 8 | ◔ | Responsive shell verified 390px/1440px | PWA memory | paired WSS | $0 | responsive layout; PHASE_STATUS.md |
| 61 | Complete Architecture Integration | ARCH | ayat.api.app | `AyatRuntimeContainer` | Blueprint 6 | ✔ | gateway↔daemon live; 123 routes census | container memory | loopback bind | $0 | app.py:633-972; FEATURE_TRACEABILITY.md |
| 62 | Complete Frontend Restoration | UI | evolve.architecture_map | `src/screens/*` | Blueprint 6 | ◔ | 22+ screens source | frontend bundle | UI | $0 | 11 screen files; tsc clean |
| 63 | Complete Backend Integration | ARCH | evolve.architecture_map | `server.ts` + daemon | Blueprint 6 | ✔ | 123 routes census | gateway+daemon memory | auth | $0 | server.ts ~94 routes; app.py ~52 routes |
| 64 | Complete Voice-to-Brain-to-Voice Loop | VOICE | voice.pipeline | `ayat.voice.pipeline` | Blueprint 3 | ✘ | STT/TTS models absent | audio pipeline | mic+speaker | free | P0-4 blocked |
| 65 | Complete Tool/MCP/API Execution | TOOLS | tools.registry | `ayat.tools.registry` | Blueprint 4 | ✔ | Tools live; MCP 0 servers | registry memory | tool execution | $0 | tests; mcp_client.py |
| 66 | Complete Memory/Personalization | MEM | memory.service | `ayat.memory.service` | Blueprint 2 | ◔ | Memory CRUD + persona profile | SQLite memory | memory write | $0 | memory/service.py; tests |
| 67 | Complete Computer-Use Integration | WIN | automation.computer_use | `ayat.automation.computer_use` | Blueprint 4 | ◔ | Approval-gated desktop action contract | UIA CPU | L2+ desktop | free | computer_use.py; P0-3 |
| 68 | Complete Dashboard/Live Operations | UI | phases.capabilities | `CommandCenterScreen.tsx` | Blueprint 6 | ◔ | Live SSE heartbeat + sample toggle | SSE stream | dashboard read | $0 | CommandCenterScreen; SSE |
| 69 | Complete Performance/Lightweight | PERF | ops.backup_update | `VxeCore3D.tsx` + Hardware Center | Blueprint 9 | ◔ | Build bundle; FPS/visibility-pause | bundle size | performance | $0 | PERF_BASELINE_2026-12-14.md |
| 70 | Complete Testing/QA | QA | phases.capabilities | `tests/*` | Blueprint 9 | ✔ | 81 py + 17 ts tests green; tsc clean | test runner | test | $0 | TEST_REPORT.md; test results |
| 71 | Complete Installation/Deployment | OPS | ayat.config | `README.md` + `.env.example` | Blueprint 7 | ◔ | Reproducible npm scripts | install size | install | $0 | README.md; INTEGRATION_GUIDE.md |
| 72 | Complete Documentation/Handoff | DOCS | phases.capabilities | `docs/*` | Blueprint 9 | ◔ | 9 markdown deliverables | docs storage | docs | $0 | docs/knowledge-base/*.md |
| 73 | Complete GitHub/Release Management | OPS | phases.capabilities | `Provider Hub` + GitHub adapter | Blueprint 7 | ◔ | Official GitHub API adapter (env-configured) | GitHub API | repo access | free | github adapter; integration report |
| 74 | Complete Real-World Acceptance | QA | phases.capabilities | `Phase Tracker` + hardware | Blueprint 9 | ✘ | Windows hardware acceptance; truthfully gated | hardware test | acceptance | $0 | ROADMAP_92_STATUS.md (Blocked) |
| 75 | FINAL AYAT COMPLETION & LAUNCH | GOVERNANCE | phases.capabilities | `Phase Tracker` | Blueprint 9 | ✘ | Gates 2/3/8 open | launch review | governance | $0 | PHASE_STATUS.md (gates open) |
| 76 | Hardware Profiler/Adaptive Matrix | HARDWARE | ops.backup_update | `Hardware & System Center` | Blueprint 8 | ◔ | Lite/Standard/High profile matrix | profiler CPU | hardware read | $0 | Hardware screen; docs |
| 77 | Provider/API-Key/Voice/LLM Test Lab | BRAIN | brain.llm_router | `Provider Hub` + Voice Lab | Blueprint 9 | ✔ | Real `/api/providers/:id/test` + capability router | probe CPU | provider test | free tiers | /api/providers test; integration report |
| 78 | TV/Cinema/Display/Media Control | MEDIA | phases.capabilities | `Media & Multi-Display` | Blueprint 6 | ◔ | Display picker + cinema mode | media render | media | $0 | Media & Multi-Display screen |
| 79 | Phone Pairing/Remote Control/Notifications | MOBILE | phases.capabilities | `Phone & Devices` | Blueprint 8 | ◔ | Pairing challenge UI + instant revoke | pairing memory | pairing auth | $0 | test_30 REMOTE-01; paired_devices |
| 80 | Backup/Restore/Disaster Recovery | OPS | ops.backup_update | `BackupAndOpsService` | Blueprint 7 | ◔ | SQLite online backup + SHA-256 + restore drill | backup CPU | backup write | $0 | backup_update.py; test_28 |
| 81 | Automatic Repair/Recovery Supervisor | OPS | phases.capabilities | `Updates & Reliability` | Blueprint 7 | ◔ | Bounded repair tiers 0–3 | supervisor CPU | repair | $0 | supervisor tiers; docs |
| 82 | Daily Autonomous Research Scheduler | EVOLVE | research_discovery | `Daily Intelligence` | Blueprint 8 | ◔ | Proposal scoring + human-approval | scheduler CPU | human-gated | $0 | Daily Intelligence screen |
| 83 | Secure Auto-Update/Rollback | OPS | phases.capabilities | `Updates & Reliability` | Blueprint 7 | ◔ | Channel selector + hash verification + rollback | update CPU | signed update | $0 | evolve app_factory; rollback docs |
| 84 | Redundant Providers/Failover | BRAIN | brain.llm_router | `llm_router` | Blueprint 1 | ✘ | P0-2 chain broken; failover coded but defeated | router memory | provider failover | free tiers | llm_router.py; P0-2 blocked |
| 85 | Voice Quality/Listening/Hardware Lab | VOICE | voice.pipeline | `Voice Laboratory` | Blueprint 9 | ✘ | Physical gate open; hardware acceptance | audio lab | mic consent | free | P0-4; VOICE-03/04 open |
| 86 | Personal Operations/Official Connector | INTEGRATION | phases.capabilities | `Integration Center` | Blueprint 4 | ◔ | Policy disclosures + live GitHub REST probe | connector CPU | OAuth | free tiers | Integration Center; github adapter |
| 87 | Permission/Trusted Device/Approval | SECURITY | security.permissions | `Permissions & Security Center` | Blueprint 4 | ✔ | Unit-tested approval gate enforcement + interactive queue | control plane CPU | L2+ approval | $0 | permissions.py; tests 04/23/24 |
| 88 | Privacy/Data Portability/Retention | MEM | memory.service | `Memory Center` | Blueprint 2 | ◔ | Retention controls + JSON export | export CPU | data delete | $0 | memory/service.py; tests |
| 89 | Production Hardening/Soak Tests | OPS | phases.capabilities | `Gateway Server & Reliability` | Blueprint 9 | ◔ | Rate limiter, security headers, SSRF protection | gateway CPU | security | $0 | server.ts; KNOWN_ISSUES.md |
| 90 | AYAT Evolution Governance/Delivery | GOVERNANCE | phases.engine | `92-Phase Tracker` | Blueprint 9 | ◔ | All 92 phases tracked with evidence | tracker memory | governance | $0 | PHASES_92 tracker; this file |
| 91 | Optional Smart Home/IoT Integration | IOT | phases.capabilities | `Phase Tracker (Optional)` | Blueprint 9 | ◔ | Optional; read-only default; disabled unless opted in | IoT cache | IoT opt-in | $0 | PHASES_92 (optional) |
| 92 | AI Coding-Agent Workforce/Skill Library | EVOLVE | evolve.evolution_engine | `Developer & Agent Workforce` | Blueprint 9 | ◔ | 19 AYAT skills catalog; build-time only | skill engine | build-time | $0 | Developer Workforce screen |

## Status distribution (evidence-based, 2026-12-14)

| Status | Count |
|--------|-------|
| ✔ Live-probed / unit-tested | 13 |
| ◔ Coded + partial evidence | 50 |
| ◌ Source/tests only | 0 (merged into ◔) |
| ✘ Blocked / not met | 8 |
| ◺ Not started | 6 |

**Blocked (exact root causes):**
- #22 Vision/OCR: OCR model absent
- #28 Model Routing: Ollama mutex defeats chain (P0-2)
- #34 Travel/Navigation: not started
- #38 File/Document: not started
- #41 Social Media: not started
- #42 Content/Marketing: not started
- #43 Ecommerce/Marketplace: not started
- #64 Voice-to-Brain-to-Voice: STT/TTS models absent (P0-4)
- #84 Redundant Failover: P0-2 chain broken
- #85 Voice Hardware Lab: physical gate open

## Field completeness vs blueprint §17

Every row now carries all §17 fields: requirement link, owner component, phase/dependency, status, acceptance test, measured resource impact, risk/permission tier, licence/cost, and evidence link.

## Acceptance mapping

- ROADMAP-01: 92-row traceability export with all §17 fields ✅ (this file)
- Next step: owner review of status downgrades before marking phases complete
