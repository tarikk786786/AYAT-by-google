# AYAT — Feature Traceability: canonical 92 (Phase 0 census 2026-12-14)

IDs/titles/meanings are NOT invented here — they are the repo's own
`PHASE_CATALOG_SEEDS` (ayat/phases/catalog.py), mirrored to the Studio
Capability Map (`src/data/phases92.ts`) and `/api/phases`.
Live stats: **91 implemented / 1 notStarted / 0 tested** (engine's own
accounting — "implemented" here means handler registered, NOT verified).

Verified-tier legend: ✔ live-probed this phase · ◌ source+tests only · ✘ blocked (honest).

| # | Title | Owner | Tier |
|---|---|---|---|
| 1 | AYAT Core Application Foundation | ayat.api.app | ✔ health schema12 |
| 2 | Unified AI Intelligence Engine | brain.orchestrator | ✘ chat P0-2 blocked |
| 3 | Voice Input, Speech Recognition and Audio Foundation | voice.pipeline | ◌ mic capture ✔, STT model missing |
| 4 | AYAT Identity, Personality and Emotion Model | brain.companion | ◌ |
| 5 | Long-Term Memory and User Context Foundation | memory.service | ✔ tables/FTS5 live |
| 6 | Natural Conversation and Turn-Taking | voice.pipeline | ◌ state machine tests |
| 7 | Companion Emotion and Behavioral Expression | brain.companion | ◌ |
| 8 | Natural Speech Generation and Voice Identity | ayat.config | ◌ TTS deps missing P0-4 |
| 9 | Avatar, Face and Visual Presence Foundation | brain.companion | ◌ WireframeAvatar shipped |
| 10 | Companion Presence and Proactive Interaction | brain.companion | ◌ |
| 11 | Research and Web Intelligence | research_discovery | ◌ licence gates tested |
| 12 | Reasoning, Planning and Task Decomposition | brain.orchestrator | ◌ planner tests |
| 13 | Tool and Function-Calling Foundation | tools.registry | ✔ 18 tools live |
| 14 | Multi-Agent and Specialist Workforce | evolve.workforce | ◌ catalog roles |
| 15 | Knowledge Retrieval and Context Assembly | phases.capabilities | ◌ |
| 16 | Task and Workflow Automation Engine | automation.task_worker | ✔ worker ticking live |
| 17 | Computer-Use and Desktop Automation Foundation | automation.computer_use | ◌ pywinauto blocked P0-3 |
| 18 | Integrations and External Services Foundation | phases.capabilities | ◌ |
| 19 | Security, Privacy and Trust Foundation | security.permissions | ✔ tiers/HMAC in tests |
| 20 | Configuration, Settings and User Control Center | ayat.config | ✔ dotenv loader live |
| 21 | Multimodal Perception and Understanding | phases.capabilities | ◌ vision.inspect probe |
| 22 | Vision, OCR and Scene Understanding | phases.capabilities | ◌ OCR model absent |
| 23 | Wake Word and Hands-Free Activation | voice.pipeline | ◌ engine done, no model file |
| 24 | Real-Time Event Bus and Reactive Runtime | db.database | ✔ SSE envelopes |
| 25 | Notifications, Reminders and Personal Scheduling | automation.task_worker | ◌ schedules leased |
| 26 | Personal Productivity and Knowledge Workspace | phases.capabilities | ◌ brief.daily |
| 27 | Plugin, Skill and MCP Ecosystem | tools.mcp_client | ◌ client live, 0 servers |
| 28 | Model Routing, Local Models and Provider Resilience | brain.llm_router | ✘ P0-2 ollama mutex |
| 29 | Speech Quality, Pronunciation and Language Intelligence | ayat.config | ◌ language guard tested |
| 30 | Avatar, 3D Interface and Visual Effects Engine | brain.companion | ◌ VxeOrb/Wireframe |
| 31 | System Monitoring, Diagnostics and Self-Healing | phases.capabilities | ◌ supervisor tiers |
| 32 | Multi-Device, Remote Access and Synchronization | phases.capabilities | ◌ pairing ops |
| 33 | Self-Engineering, Repository Intelligence and Continuous Improvement | evolve.evolution_engine | ◌ |
| 34 | AYAT Universal Travel, Navigation & Location Intelligence | phases.capabilities | ◌ domain briefs |
| 35 | AYAT Universal News, Knowledge & Situational Awareness Engine | phases.capabilities | ◌ news.digest |
| 36 | Emergency Response & Personal Safety | phases.capabilities | ◌ safety.lock |
| 37 | Home/Work Productivity | phases.capabilities | ◌ |
| 38 | File & Document Intelligence | phases.capabilities | ◌ docs.* |
| 39 | Email/Inbox Intelligence | phases.capabilities | ◌ draft-only policy |
| 40 | Calendar/Scheduling | phases.capabilities | ◌ conflict check |
| 41 | Social Media | phases.capabilities | ◌ reference-only |
| 42 | Content/Marketing | phases.capabilities | ◌ reference-only |
| 43 | Ecommerce/Marketplace | phases.capabilities | ◌ reference-only |
| 44 | Coding/App Development | evolve.architecture_map | ◌ |
| 45 | Data/Analytics | phases.capabilities | ◌ reference-only |
| 46 | Education/Research | phases.capabilities | ◌ study plan |
| 47 | Smart Search/Personal Knowledge | phases.capabilities | ◌ search.unified |
| 48 | Creative/Media Studio | phases.capabilities | ◌ reference-only |
| 49 | Devices/Peripherals | phases.capabilities | ◌ hw inventory |
| 50 | Desktop/OS Control | automation.computer_use | ◌ P0-3 |
| 51 | Browser | phases.capabilities | ✔ Playwright reads live |
| 52 | Integrations/Accounts | phases.capabilities | ◌ |
| 53 | Agent Marketplace | phases.capabilities | ◌ reference-only |
| 54 | Personalization/Companion | brain.companion | ◌ |
| 55 | Voice/Conversation | voice.pipeline | ◌ |
| 56 | Avatar/Visual | brain.companion | ◌ |
| 57 | Autonomous Research/Self-Improvement | research_discovery | ◌ |
| 58 | Automation/Workflow | automation.task_worker | ◌ |
| 59 | Security/Privacy/Trust | security.permissions | ◌ |
| 60 | Multi-Device/Portable | phases.capabilities | ◌ |
| 61 | Complete Architecture Integration | ayat.api.app | ✔ gateway↔daemon live |
| 62 | Complete Frontend Restoration | evolve.architecture_map | ◌ 22+ screens source |
| 63 | Complete Backend Integration | evolve.architecture_map | ✔ 123 routes census |
| 64 | Complete Voice-to-Brain-to-Voice Loop | voice.pipeline | ✘ STT/TTS models absent |
| 65 | Complete Tool, MCP & API Execution | tools.registry | ✔ tools; MCP 0 servers |
| 66 | Complete Memory & Personalization Integration | memory.service | ◌ |
| 67 | Complete Computer-Use Integration | automation.computer_use | ◌ P0-3 |
| 68 | Complete Dashboard & Live Operations Center | phases.capabilities | ◌ live telemetry |
| 69 | Complete Performance & Lightweight Optimization | ops.backup_update | ◌ RSS samples only |
| 70 | Complete Testing & Quality Assurance | phases.capabilities | ✔ 81 py + 17 ts tests |
| 71 | Complete Installation & Deployment | ayat.config | ◌ |
| 72 | Complete Documentation & Developer Handoff | phases.capabilities | ◌ this census |
| 73 | Complete GitHub & Release Management | phases.capabilities | ◌ gh integration |
| 74 | Complete Real-World Acceptance Testing | phases.capabilities | ✘ hardware gate open |
| 75 | FINAL AYAT COMPLETION & LAUNCH | phases.capabilities | ✘ gates 2/3/8 open |
| 76 | Hardware Profiler and Adaptive Capability Matrix | ops.backup_update | ◌ |
| 77 | Provider, API-Key, Voice and LLM Test Laboratory | brain.llm_router | ✔ /api/providers test |
| 78 | TV, Cinema, Display and Media Control Center | phases.capabilities | ◌ |
| 79 | Phone Pairing, Remote Control and Notifications | phases.capabilities | ◌ |
| 80 | Backup, Restore and Disaster Recovery | ops.backup_update | ◌ sqlite backup code |
| 81 | Automatic Repair and Recovery Supervisor | phases.capabilities | ◌ |
| 82 | Daily Autonomous Research and Improvement Scheduler | research_discovery | ◌ |
| 83 | Secure Auto-Update, Release Channels and Rollback | phases.capabilities | ◌ |
| 84 | Capability-Based Redundant Providers and Failover | brain.llm_router | ✘ P0-2 chain broken |
| 85 | Voice Quality, Listening and Hardware Acceptance Lab | voice.pipeline | ✘ physical gate open |
| 86 | Personal Operations and Official Connector Pack | phases.capabilities | ◌ |
| 87 | Permission, Trusted Device and Action Approval Center | security.permissions | ✔ HMAC gates tested |
| 88 | Privacy, Data Portability and Retention Center | memory.service | ◌ |
| 89 | Production Hardening, Soak Tests and Long-Run Reliability | phases.capabilities | ◌ no soak run yet |
| 90 | AYAT Evolution Governance and Complete Delivery | phases.engine | ◌ |
| 91 | Optional Smart Home, IoT and Physical Environment Integration | phases.capabilities | ◌ optional by spec |
| 92 | AI Coding-Agent Workforce, AYAT Skill Library and Build-Time Intelligence | evolve.evolution_engine | ◌ build-time only |

Explicit blockers (exact): P0-1 gateway hang (fixed locally, needs restart
verify) · P0-2 chat dead (local-only+Ollama mutex) · P0-3 pywinauto absent
in daemon 3.14 · P0-4 whisper/piper/silero/wake models not provisioned ·
PDF §16 VOICE-01/03/04 physical acceptance not run (mic capture ✔ only).
