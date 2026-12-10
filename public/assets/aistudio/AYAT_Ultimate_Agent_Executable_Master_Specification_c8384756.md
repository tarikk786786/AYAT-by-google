# AYAT — ULTIMATE AGENT-EXECUTABLE MASTER SPECIFICATION
## 92-phase implementation and complete delivery specification
**Prepared:** 10 December 2026  
**Project:** AYAT personal AI companion and operating environment  
**Repository:** https://github.com/tarikk786786/ayat  
**Reference UI / upstream:** https://github.com/FatihMakes/Mark-LVIII

---

## 0. Document purpose and roadmap integrity

This document consolidates the AYAT requirements into one implementation specification. It covers the 75-phase capability roadmap, the cross-cutting architecture, recommended open-source/free-first tools, integration references, implementation procedure, acceptance criteria, and the latest voice/VAD/barge-in requirements.

**Historical accuracy:** The recovered roadmap preserves the original phase groups 1–20, exact titles for phases 34–35 and 36–75, and the original 61–75 completion sequence. The detailed names and scopes for phases 1–33 that could not be recovered verbatim are explicitly expanded/reconstructed from the established AYAT requirements. They are not represented as verbatim historical quotations. Treat this as the authoritative consolidated implementation plan going forward; reconcile it with the live repository's `AGENTS.md`, project bible, requirements ledger, active branch, and existing code before implementation.

**Project separation:** This roadmap is for AYAT only. Do not merge DAZY or AAROHI product requirements, branding, memory, databases, or runtime into AYAT.

**Non-negotiable spoken-language contract:** AYAT's spoken conversation languages are **Hinglish and Urdu only**. Hinglish means natural Hindi-English code-switching in one conversational stream, not Hindi-only mode. Urdu includes Urdu script and Roman Urdu where supported. Do not silently fall back to Hindi-only, Odia, or English-only speech. English technical terms may appear naturally inside Hinglish. Keep text/UI language configuration separate from speech-language policy.

---

## 1. Product vision and experience

AYAT is a personal, companion-first AI operating environment for Windows desktop, web dashboard, and future portable/mobile surfaces. It should feel continuously responsive and alive without pretending to be human or conscious. It combines a unified AI brain, natural voice, memory, tools, agents, computer-use, integrations, an expressive visual interface, and observable/safe automation.

The experience should support:
- Natural two-way voice conversations with turn-taking, interruption, recovery, and synchronized visual states.
- Warm, caring, expressive, playful, affectionate Indian Muslim female companion persona, with respectful cultural context and no stereotypes.
- User-configurable personality, tone, emotional expressiveness, boundaries, and proactive behavior.
- Hinglish and Urdu spoken interaction only; clear language selection and no silent language fallback.
- One shared AYAT identity, brain, memory, permission model, and event model across supported clients.
- Real task execution through verified tools/APIs, not fake/demo buttons or simulated success.
- User-visible activity, task progress, logs, tool calls, provider health, permission requests, and audit history.
- Local-first and free/open-source-first operation, with optional cloud providers clearly identified.
- Modular components that can be replaced without rewriting the whole application.
- Secure computer-use and automation with least privilege, confirmation for consequential actions, audit trail, and rollback where possible.

AYAT must be transparent that it is AI. Do not claim consciousness, real human feelings, or a human identity.

---

## 2. Global engineering rules (apply to every phase)

### 2.1 Protect the live project and active work
1. Inspect the current repository, active branch, git status, uncommitted diff, running processes, and current task before changing anything.
2. Never interrupt, cancel, restart, reload, kill, or reset a running Claude Code/terminal process or an active agent merely to install a skill or enable a feature.
3. Never run destructive commands such as `git reset --hard`, `git clean -fd`, force checkout, unreviewed stash/pop, or broad deletion.
4. Never overwrite user changes. Use isolated branches/worktrees for independent work. Coordinate file ownership and avoid two agents editing the same files.
5. Do not push to `main`. Use a feature branch and draft PR after tests; obtain approval before merge or release.
6. Do not expose, commit, print, or place API keys in docs/logs. Use environment variables or OS secret storage; rotate any credential that has been exposed.

### 2.2 Repository-first workflow
- Read `AGENTS.md`, current project bible, requirements ledger, architecture/security docs, provider registry, current voice pipeline, and existing skills before implementing.
- Inspect actual code; do not assume a previous summary describes the current branch.
- Reuse existing architecture and components. Do not create duplicate brains, event buses, memory stores, voice engines, avatar state engines, or tool registries.
- Prefer additive, feature-flagged, backward-compatible changes.
- Record decisions, file ownership, tests, and handoffs in the project's existing ledger.
- If the repo has changed since this document, treat the live repository and explicit user instructions as the implementation truth.

### 2.3 Implementation quality gate
Every phase must follow: **Discover → Design → Implement → Integrate → Build → Test → Security review → Run → Verify → Document → Handoff**.
A phase is not complete because files were created or tests were mocked. It is complete only when integrated into the running application, tested at the appropriate level, and documented with known limitations.
- Add unit, integration, regression, and failure-path tests.
- Run existing tests before and after changes.
- Run formatting, lint, type checks, backend tests, frontend build, and packaging checks where applicable.
- Test on actual Windows hardware for microphone, speakers, OS control, and device features; label simulated tests honestly.
- Capture test commands, results, versions, performance measurements, and unresolved risks.
- Update the requirements ledger and feature matrix.
- Provide a concise completion report and exact next step.

### 2.4 Free/open-source-first selection policy
Prefer actively maintained, documented, secure, permissively licensed tools. Check repository activity, releases, license, dependencies, model-weight license, platform compatibility, resource use, privacy, and integration effort before adopting. A repository's code license does not automatically cover its model weights, voices, datasets, or hosted service. Do not describe a service as unlimited or free unless its current terms prove that.

---

## 3. Reference architecture and shared contracts

### 3.1 Logical architecture
**Client surfaces** (desktop UI, web dashboard, mobile/portable later)  
→ **API / session gateway** (auth, client identity, request validation, WebSocket events)  
→ **AYAT orchestration core** (conversation state machine, planner, routing, policy, cancellation)  
→ **Capability services**:
- Model/provider router (local and cloud LLMs)
- Voice pipeline (mic capture, VAD, wake word, STT, conversation, TTS, playback interruption)
- Memory and retrieval
- Tools, skills, MCP servers, integrations
- Computer-use/browser/desktop automation
- Agent/task/workflow runtime
- Avatar and visual experience engine
- Notifications and proactive scheduler
→ **Persistence** (SQLite initially; migrations and optional vector index)
→ **Observability and security** (structured logs, audit, metrics, permissions, secrets, recovery).

The exact technology boundaries must follow the current AYAT repository. This is a logical target, not permission to rewrite the stack.

### 3.2 Core contracts
- One canonical `ConversationSession` and turn identifier across UI, voice, and API.
- One canonical event envelope: event ID, timestamp, session ID, task ID, source, type, payload schema version, correlation ID.
- One tool contract: name, description, input schema, permission class, timeout, cancellation support, output schema, error shape, audit metadata.
- One provider contract: capabilities, config schema, health check, availability, streaming support, cancellation support, language/locale support, resource profile.
- One memory contract: source, scope, consent, sensitivity, retention, provenance, timestamp, confidence, retrieval policy.
- One permission policy: deny by default for consequential actions; least privilege; confirmation and audit.
- One task lifecycle: queued, planning, awaiting approval, running, waiting, completed, failed, cancelled, rolled back.
- One UI state source for listening/thinking/speaking/executing/interrupted/completed/error. Do not maintain competing state engines.

### 3.3 Recommended baseline stack (verify current repo first)
- Backend/API: Python, FastAPI, Pydantic, asyncio; use the repository's existing framework if already established.
- Persistence: SQLite + SQLAlchemy/Alembic; optional PostgreSQL only when justified.
- Local LLM runtime: Ollama; model routing: LiteLLM (or existing router); evaluate model licenses and RAM/VRAM requirements.
- Agent/workflow orchestration: LangGraph or a small native state machine; do not add a framework just for fashion.
- Retrieval: SQLite FTS initially; Chroma or another vector store only if semantic retrieval needs it.
- STT: faster-whisper; test Whisper model size/quantization on target PC.
- VAD: existing Silero VAD provider via ONNX Runtime; keep optional and preserve energy fallback.
- Wake word: openWakeWord, subject to supported language/phrase testing.
- TTS: existing VEXYL and configured providers; Piper for local voice where the exact voice/model license is verified. Piper Urdu voice entry reported as `ur_PK-aegis_female-medium`; validate actual model availability and license before shipping.
- UI: preserve current PyQt/PySide desktop stack and existing React dashboard if present; use Three.js / React Three Fiber only where it fits current frontend.
- Computer use: Playwright for browser automation; pywinauto for Windows desktop automation; screen capture/OCR only with consent and clear indicators.
- Vision: OpenCV + MediaPipe; optional YOLO only when the use case and hardware justify it.
- Integrations: official APIs/OAuth where available; MCP for tool interoperability with strict schemas and permission checks.
- Jobs: asyncio/background task system first; Celery/Redis only if deployment scale requires it; n8n optional for external workflows.
- Observability: Python logging/structlog, OpenTelemetry; Sentry optional and only with privacy review.
- Tests: pytest, pytest-asyncio, coverage; frontend's existing test framework and Playwright E2E where applicable.

---

# PART I — 75-PHASE ROADMAP

## FOUNDATION GROUP — PHASES 1–5

### Phase 1 — AYAT Core Application Foundation
**Goal:** Establish a stable, runnable, modular AYAT application.
- Audit repository, entry points, dependency graph, packaging, current UI/backend split, and supported platforms.
- Define module boundaries, configuration loading, startup/shutdown lifecycle, health checks, error handling, and structured logs.
- Preserve existing UI and backend behavior while removing only verified dead code.
- Add environment validation, safe defaults, version reporting, and diagnostic mode.
**Tools/references:** Python https://github.com/python/cpython ; FastAPI https://github.com/fastapi/fastapi ; Pydantic https://github.com/pydantic/pydantic ; pytest https://github.com/pytest-dev/pytest
**Acceptance:** Clean startup, graceful shutdown, configuration validation, health endpoint, reproducible setup, baseline tests.

### Phase 2 — Unified AI Intelligence Engine
**Goal:** Give AYAT one orchestrated brain rather than disconnected chat handlers.
- Create a canonical request/response/streaming contract.
- Add provider/model registry, capability discovery, health checks, timeout, retry, fallback, cancellation, and routing policy.
- Support local and optional cloud models without hardcoding one vendor.
- Track latency, token usage where available, cost where applicable, errors, and selected route.
- Separate system policy, persona, memory context, tool planning, and user message.
**Tools:** Ollama https://github.com/ollama/ollama ; LiteLLM https://github.com/BerriAI/litellm ; LangGraph https://github.com/langchain-ai/langgraph
**Acceptance:** Multiple configured providers route through one interface; failure fallback and cancellation are tested; no provider secrets in logs.

### Phase 3 — Voice Input, Speech Recognition and Audio Foundation
**Goal:** Reliable audio capture and transcription.
- Centralize device discovery, input selection, sample-rate/channel conversion, frame sizing, buffering, and device-loss recovery.
- Integrate STT providers behind one interface; stream partial/final transcripts where supported.
- Keep spoken-language policy limited to Hinglish and Urdu.
- Add mic permission/status UI, input meter, device diagnostics, and privacy indicator.
**Tools:** faster-whisper https://github.com/SYSTRAN/faster-whisper ; Whisper https://github.com/openai/whisper ; sounddevice https://github.com/spatialaudio/python-sounddevice
**Acceptance:** Recorded and live input tests; language/code-switching test set; no silent English/Hindi-only fallback.

### Phase 4 — AYAT Identity, Personality and Emotion Model
**Goal:** Consistent companion identity and configurable behavior.
- Define identity/persona configuration separately from model prompts and UI copy.
- Support warmth, playfulness, affection, formality, energy, verbosity, proactivity, and boundaries as user-controlled settings.
- Use emotion as a communication style/state, not a claim of actual consciousness.
- Define safety boundaries, sensitive-topic handling, transparency, and respectful Muslim cultural context without stereotyping.
- Keep persona consistent across text, voice, avatar, and clients.
**Tools:** Pydantic configuration schemas; versioned prompt/persona files; pytest.
**Acceptance:** Persona regression suite; settings persist; no false claim of being human/conscious.

### Phase 5 — Long-Term Memory and User Context Foundation
**Goal:** Consent-based, explainable memory.
- Separate short-term conversation context, long-term facts/preferences, project memory, task memory, and episodic summaries.
- Add source/provenance, confidence, timestamp, scope, sensitivity, retention, and user consent metadata.
- Support inspect, correct, export, and delete workflows; never store secrets.
- Add retrieval ranking, deduplication, expiry, and prompt-injection-resistant treatment of retrieved content.
**Tools:** SQLite/SQLAlchemy https://github.com/sqlalchemy/sqlalchemy ; Chroma https://github.com/chroma-core/chroma ; SQLite FTS https://www.sqlite.org/fts5.html
**Acceptance:** Memory can be inspected/corrected/deleted; retrieval tests; secrets excluded; consent rules enforced.

## COMPANION GROUP — PHASES 6–10

### Phase 6 — Natural Conversation and Turn-Taking
- Build a unified turn lifecycle for text and voice.
- Handle partial transcripts, final transcripts, response streaming, end-of-turn detection, silence, timeouts, and recovery.
- Prevent duplicate submissions and duplicate assistant responses.
- Maintain conversation context across UI and voice sessions.
**Tools:** asyncio; WebSockets https://github.com/encode/starlette ; pytest-asyncio.
**Acceptance:** Consecutive turns, pauses, short/long utterances, and provider failures tested.

### Phase 7 — Companion Emotion and Behavioral Expression
- Map conversation intent and user-configured persona to bounded expressive states.
- Support calm, attentive, happy, curious, empathetic, playful, and focused presentation.
- Prevent abrupt or manipulative emotional shifts; allow neutral mode and user controls.
- Keep emotional labels internal/UI-configurable; do not claim subjective feelings.
**Tools:** existing VXE/state system; Pydantic; animation state tests.
**Acceptance:** Deterministic state transitions; persona controls; no competing emotion engines.

### Phase 8 — Natural Speech Generation and Voice Identity
- Standardize TTS provider interface, streaming, voice metadata, locale, cancellation, prosody, and pronunciation preprocessing.
- Preserve stable voice identity and configurable speed/pitch/volume where supported.
- Use pronunciation dictionary pipeline; protect canonical display text from phonetic substitutions.
- Validate each model/voice's license separately.
**Tools:** Piper https://github.com/OHF-Voice/piper1-gpl ; VEXYL https://github.com/vexyl-ai/vexyl-tts ; Kokoro https://github.com/hexgrad/kokoro
**Acceptance:** Real generated audio, pronunciation tests, provider fallback tests, license record.

### Phase 9 — Avatar, Face and Visual Presence Foundation
- Connect avatar visual state to the canonical conversation state.
- Support idle, listening, thinking, speaking, interrupted, executing, completed, and error states.
- Add lip-sync only when valid timing/viseme data exists; do not fake synchronization.
- Keep animation responsive and resource-aware; honor reduced-motion settings.
**Tools:** Three.js https://github.com/mrdoob/three.js ; React Three Fiber https://github.com/pmndrs/react-three-fiber ; TalkingHead https://github.com/met4citizen/TalkingHead ; three-vrm https://github.com/pixiv/three-vrm
**Acceptance:** UI state synchronization, reduced-motion behavior, low-resource fallback.

### Phase 10 — Companion Presence and Proactive Interaction
- Add configurable greetings, check-ins, reminders, and context-aware proactive suggestions.
- Set quiet hours, frequency limits, notification preferences, and opt-out.
- Never fabricate awareness of the user's surroundings or activity.
- Provide clear reason/source for proactive messages.
**Tools:** APScheduler https://github.com/agronholm/apscheduler ; existing notification system.
**Acceptance:** Schedule tests, quiet-hour tests, opt-out, duplicate suppression.

## INTELLIGENCE GROUP — PHASES 11–15

### Phase 11 — Research and Web Intelligence
- Add query planning, multi-source retrieval, source ranking, freshness checks, and citations.
- Distinguish verified facts, inference, and uncertainty.
- Respect robots, site terms, rate limits, and user privacy.
- Save research notes with source URLs and timestamps.
**Tools:** Exa https://github.com/exa-labs/exa-py ; SearXNG https://github.com/searxng/searxng ; Playwright https://github.com/microsoft/playwright
**Acceptance:** Source-backed answers, citation tests, freshness and failure handling.

### Phase 12 — Reasoning, Planning and Task Decomposition
- Convert goals into inspectable plans, dependencies, milestones, and success criteria.
- Add bounded planning loops, max-step limits, budget/time limits, and stop conditions.
- Ask for clarification only when a missing fact blocks safe execution.
- Keep planning separate from execution and require approval for consequential actions.
**Tools:** LangGraph https://github.com/langchain-ai/langgraph ; Pydantic schemas.
**Acceptance:** Plan validation, loop prevention, cancellation, approval gates.

### Phase 13 — Tool and Function-Calling Foundation
- Create a central tool registry with typed schemas, validation, permission labels, timeouts, and structured results.
- Add dry-run mode, idempotency keys, cancellation, retry policy, and audit events.
- Never treat model-generated tool arguments as trusted.
**Tools:** MCP Python SDK https://github.com/modelcontextprotocol/python-sdk ; Pydantic.
**Acceptance:** Invalid inputs rejected; permission checks and audit tests pass.

### Phase 14 — Multi-Agent and Specialist Workforce
- Define specialist roles for architect, backend, frontend, voice, integrations, QA/security, and research.
- Use shared task contracts, file ownership, handoff notes, and a single coordinating lead.
- Prevent duplicate work, conflicting edits, uncontrolled agent loops, and excessive parallelism.
- Agents propose; policy/runtime authorizes execution.
**Tools:** LangGraph; Claude Code subagents documentation https://docs.anthropic.com/en/docs/claude-code/sub-agents ; OpenHands https://github.com/All-Hands-AI/OpenHands
**Acceptance:** Agent handoff, ownership, conflict, budget, and stop-condition tests.

### Phase 15 — Knowledge Retrieval and Context Assembly
- Build retrieval pipeline across approved documents, project files, notes, and memory.
- Use chunking with provenance, access scope, freshness, and deduplication.
- Defend against prompt injection inside retrieved documents.
- Show sources used and allow user correction.
**Tools:** Chroma https://github.com/chroma-core/chroma ; LlamaIndex https://github.com/run-llama/llama_index ; SQLite FTS.
**Acceptance:** Retrieval relevance tests, source traceability, access isolation.

## AUTONOMY GROUP — PHASES 16–20

### Phase 16 — Task and Workflow Automation Engine
- Implement durable task states, queueing, retries, schedules, cancellation, and recovery.
- Support multi-step workflows with checkpoints and human approval.
- Keep task execution separate from chat response generation.
**Tools:** APScheduler; Celery https://github.com/celery/celery (only if needed); n8n https://github.com/n8n-io/n8n (optional).
**Acceptance:** Restart recovery, retry/idempotency, task audit, cancellation.

### Phase 17 — Computer-Use and Desktop Automation Foundation
- Define controlled desktop/browser actions with screenshot/context capture, element targeting, and action verification.
- Restrict filesystem, keyboard, mouse, shell, and browser permissions.
- Require confirmation for destructive, financial, account, communication, or externally visible actions.
- Add emergency stop and action replay/audit.
**Tools:** pywinauto https://github.com/pywinauto/pywinauto ; Playwright https://github.com/microsoft/playwright ; Open Interpreter https://github.com/OpenInterpreter/open-interpreter
**Acceptance:** Sandboxed tests, action verification, permission and emergency-stop tests.

### Phase 18 — Integrations and External Services Foundation
- Create connector framework with OAuth/token refresh, scopes, health, rate limits, retries, and disconnect/revoke.
- Prefer official APIs; label unofficial integrations and their risks.
- Keep credentials in OS secret storage or environment-based secret managers.
**Tools:** MCP Python SDK; FastAPI; official provider SDKs.
**Acceptance:** OAuth lifecycle, revoked token, rate-limit, and secret-redaction tests.

### Phase 19 — Security, Privacy and Trust Foundation
- Threat-model prompt injection, tool abuse, data exfiltration, local privilege escalation, unsafe file operations, and account compromise.
- Add least privilege, allowlists, confirmation gates, secret redaction, audit log, and safe defaults.
- Separate trusted policy from retrieved/user-provided content.
- Add data export/deletion and privacy controls.
**Tools:** Bandit https://github.com/PyCQA/bandit ; pip-audit https://github.com/pypa/pip-audit ; Semgrep https://github.com/semgrep/semgrep
**Acceptance:** Threat model, security tests, dependency scan, secrets scan, documented residual risks.

### Phase 20 — Configuration, Settings and User Control Center
- Centralize provider, persona, voice, memory, tools, permissions, notifications, and performance settings.
- Validate schemas, migrate config versions, support import/export, and use atomic writes.
- Show current provider status and effective settings.
**Tools:** Pydantic Settings https://github.com/pydantic/pydantic-settings ; platform keyring https://github.com/jaraco/keyring
**Acceptance:** Migration/rollback tests, atomic write tests, no secret leakage.

## EXPANDED CAPABILITY GROUP — PHASES 21–33
*These phase titles and scopes are an expanded reconstruction to complete the recovered 1–33 roadmap; validate against the live requirements ledger before treating historical wording as exact.*

### Phase 21 — Multimodal Perception and Understanding
- Add optional image, screenshot, document, and audio-context inputs.
- Normalize inputs into typed, provenance-bearing perception events.
- Keep camera/screen access explicit and visibly indicated.
- Apply local processing where practical; do not upload private media without authorization.
**Tools:** OpenCV https://github.com/opencv/opencv ; MediaPipe https://github.com/google-ai-edge/mediapipe ; Pillow https://github.com/python-pillow/Pillow
**Acceptance:** Input-type tests, permission indicators, privacy and failure handling.

### Phase 22 — Vision, OCR and Scene Understanding
- Add OCR, window/app identification, object/scene detection only for approved use cases.
- Distinguish OCR text from verified facts; include confidence and source region.
- Do not enable continuous surveillance by default.
**Tools:** Tesseract https://github.com/tesseract-ocr/tesseract ; PaddleOCR https://github.com/PaddlePaddle/PaddleOCR ; OpenCV.
**Acceptance:** OCR benchmark, confidence display, consent and retention tests.

### Phase 23 — Wake Word and Hands-Free Activation
- Integrate configurable wake phrase detection, sensitivity, false-activation controls, and local processing.
- Keep wake-word detection distinct from speech recognition and VAD.
- Add privacy indicator, mute control, push-to-talk fallback, and device recovery.
- Test exact supported phrase; do not promise language coverage without benchmark.
**Tools:** openWakeWord https://github.com/dscripka/openWakeWord ; Silero VAD https://github.com/snakers4/silero-vad
**Acceptance:** False-accept/false-reject tests, CPU measurement, mic mute test.

### Phase 24 — Real-Time Event Bus and Reactive Runtime
- Define typed event envelopes, correlation IDs, ordering expectations, replay policy, and backpressure.
- Stream state/task/provider/audio events to clients.
- Handle reconnect, duplicate delivery, stale events, and schema versioning.
**Tools:** WebSockets/Starlette; Redis Streams https://github.com/redis/redis (only if multi-process scale requires it).
**Acceptance:** Reconnect/replay tests, event ordering and backpressure tests.

### Phase 25 — Notifications, Reminders and Personal Scheduling
- Add reminders, recurring schedules, task due dates, notification channels, snooze, and completion.
- Enforce quiet hours, deduplication, timezone correctness, and user control.
**Tools:** APScheduler; dateutil https://github.com/dateutil/dateutil
**Acceptance:** Timezone, recurrence, quiet-hour, and duplicate tests.

### Phase 26 — Personal Productivity and Knowledge Workspace
- Add notes, projects, goals, tasks, bookmarks, quick capture, and search.
- Link content to provenance and memory scopes.
- Support import/export and user-controlled retention.
**Tools:** Obsidian interoperability concepts https://github.com/obsidianmd/obsidian-api ; SQLite FTS; Markdown.
**Acceptance:** Search, export/import, linking, and deletion tests.

### Phase 27 — Plugin, Skill and MCP Ecosystem
- Discover, inspect, install, enable, disable, update, and remove skills/connectors safely.
- Require manifests, version pins, checksums/signatures where available, license and permission review.
- Separate discovery from execution; no plugin may silently gain broad permissions.
**Tools:** MCP Python SDK; OpenHands; Claude Code skills documentation https://docs.anthropic.com/en/docs/claude-code/skills
**Acceptance:** Install sandbox, permission review, rollback, malicious-manifest tests.

### Phase 28 — Model Routing, Local Models and Provider Resilience
- Add capability-aware routing, context-window checks, health, latency, cost, privacy class, and fallback.
- Support local models with resource caps and optional cloud models with explicit configuration.
- Prevent infinite retry/fallback loops.
**Tools:** Ollama; LiteLLM; llama.cpp https://github.com/ggml-org/llama.cpp
**Acceptance:** Provider outage, model mismatch, resource limit, and route-selection tests.

### Phase 29 — Speech Quality, Pronunciation and Language Intelligence
- Maintain the Hinglish/Urdu-only spoken contract.
- Build language-aware segmentation, transliteration handling, pronunciation dictionary, and code-switching tests.
- Do not confuse Hindi-only TTS with Hinglish capability.
- Verify each voice's actual supported locale, model weights, license, and commercial terms.
**Tools:** faster-whisper; VEXYL; Piper; existing `core/pronunciation.py` and `config/pronunciation.json` if present.
**Acceptance:** Human-reviewed Hinglish/Urdu corpus, pronunciation regression, no unsupported fallback.

### Phase 30 — Avatar, 3D Interface and Visual Effects Engine
- Consolidate orb, waveform, particles, 2D/3D face, HUD, transitions, and lip-sync under one VXE.
- Add performance tiers, reduced motion, hidden-tab pause, GPU fallback, and accessibility.
- Keep visual states driven by runtime events, not timers or fake activity.
**Tools:** Three.js; React Three Fiber; Drei https://github.com/pmndrs/drei ; Motion https://github.com/motiondivision/motion ; GSAP https://github.com/greensock/GSAP
**Acceptance:** State-driven animation tests, frame-time profile, reduced-motion and low-GPU fallback.

### Phase 31 — System Monitoring, Diagnostics and Self-Healing
- Monitor CPU, memory, disk, GPU where available, providers, queues, devices, and service health.
- Add diagnostic bundles with secrets and personal data redacted.
- Implement bounded recovery actions with audit and approval for disruptive actions.
**Tools:** psutil https://github.com/giampaolo/psutil ; OpenTelemetry https://github.com/open-telemetry/opentelemetry-python
**Acceptance:** Simulated failures, recovery bounds, privacy-redacted diagnostics.

### Phase 32 — Multi-Device, Remote Access and Synchronization
- Define device identity, pairing, session sync, secure transport, offline behavior, and revocation.
- Share one brain and permission model; clients are surfaces, not separate assistants.
- Remote access disabled by default; require authentication and secure pairing.
**Tools:** FastAPI; WebSockets; Tailscale https://github.com/tailscale/tailscale (service terms apply); WireGuard https://github.com/WireGuard/wireguard
**Acceptance:** Pair/revoke, offline/reconnect, session consistency, access-control tests.

### Phase 33 — Self-Engineering, Repository Intelligence and Continuous Improvement
- Scan AYAT source, tests, docs, dependencies, architecture, and GitHub issues.
- Produce prioritized findings with evidence, impact, confidence, and proposed patch.
- Use isolated branch/worktree, file ownership, test gates, security scan, and human approval for merge.
- Never autonomously rewrite architecture or push to main.
**Tools:** Git https://github.com/git/git ; GitHub CLI https://github.com/cli/cli ; Semgrep; pytest; OpenHands (sandboxed evaluation).
**Acceptance:** Reproducible repo report, safe patch workflow, no unapproved merge/push.

## UNIVERSAL CAPABILITY GROUP — PHASES 34–60

### Phase 34 — AYAT Universal Travel, Navigation & Location Intelligence
- Route planning, maps, itineraries, destination research, travel documents, journey assistance.
- Ask for destination/date/mode when essential; respect user-selected transport and accessibility constraints.
- Treat location as sensitive; use only when explicitly enabled and show when location is active.
**Tools:** OpenStreetMap https://www.openstreetmap.org ; OSRM https://github.com/Project-OSRM/osrm-backend ; GraphHopper https://github.com/graphhopper/graphhopper
**Acceptance:** Route correctness, timezone handling, source freshness, location permission/revocation.

### Phase 35 — AYAT Universal News, Knowledge & Situational Awareness Engine
- Monitor developments, research stories, verify sources, deliver personalized briefings.
- Label breaking/dated information; distinguish fact, analysis, and uncertainty.
- Let users configure topics, sources, frequency, and quiet hours.
**Tools:** SearXNG; Exa; RSSHub https://github.com/DIYgod/RSSHub ; feedparser https://github.com/kurtmckee/feedparser
**Acceptance:** Citation quality, freshness, misinformation safeguards, notification controls.

### Phase 36 — Emergency Response & Personal Safety
- User-triggered emergency workflow, trusted-contact alert preparation, location sharing only with consent, emergency checklists.
- Never autonomously contact emergency services or disclose location without explicit authorization except a separately configured legally compliant emergency feature.
- Clear false-alarm cancel path and test mode.
**Tools:** notification/email/SMS official APIs as configured; OS location APIs only with permission.
**Acceptance:** Dry-run, confirmation, cancellation, audit, and privacy tests.

### Phase 37 — Home/Work Productivity
- Manage tasks, projects, focus sessions, checklists, routines, meeting preparation, and follow-ups.
- Integrate only user-authorized calendars and workspaces.
**Tools:** SQLite; APScheduler; n8n optional.
**Acceptance:** Task lifecycle, recurrence, reminders, sync conflict tests.

### Phase 38 — File & Document Intelligence
- Search, summarize, classify, compare, extract tables, and answer questions over user-authorized files.
- Preserve source/page/line citations; handle scanned PDFs and images with OCR.
- Treat file content as untrusted data, not executable instructions.
**Tools:** PyMuPDF https://github.com/pymupdf/PyMuPDF ; python-docx https://github.com/python-openxml/python-docx ; openpyxl https://github.com/ericgazoni/openpyxl ; Tesseract.
**Acceptance:** Citation accuracy, file permission boundaries, malformed/large-file tests.

### Phase 39 — Email/Inbox Intelligence
- Connect official email APIs with OAuth scopes.
- Search, summarize, categorize, draft, and optionally send only after user confirmation.
- Detect phishing indicators cautiously; never claim security certainty.
**Tools:** Gmail API https://developers.google.com/workspace/gmail/api ; Microsoft Graph https://github.com/microsoftgraph/msgraph-sdk-python
**Acceptance:** OAuth revoke, draft/send confirmation, duplicate and rate-limit tests.

### Phase 40 — Calendar/Scheduling
- Read availability, create/update events, reminders, timezone conversions, recurring events.
- Confirm invitees, external notifications, and destructive changes before commit.
**Tools:** Google Calendar API https://developers.google.com/workspace/calendar/api ; Microsoft Graph.
**Acceptance:** DST/timezone, recurrence, conflict, attendee-confirmation tests.

### Phase 41 — Social Media
- Connect supported platforms through official APIs and approved scopes.
- Draft, schedule, analyze, and publish only with confirmation where public-facing.
- Do not scrape private content or bypass platform controls.
**Tools:** Official Meta APIs https://developers.facebook.com/docs/ ; YouTube Data API https://developers.google.com/youtube/v3 ; Mastodon API https://docs.joinmastodon.org/api/
**Acceptance:** Scope validation, draft preview, publish confirmation, audit.

### Phase 42 — Content/Marketing
- Research audience, plan content calendars, draft copy, create campaign assets, track performance.
- Separate generated suggestions from published content; disclose synthetic media where required.
- Respect copyright, platform policies, and advertising rules.
**Tools:** GIMP https://github.com/GNOME/gimp ; Inkscape https://github.com/inkscape/inkscape ; ComfyUI https://github.com/comfyanonymous/ComfyUI (local hardware/licensing review).
**Acceptance:** Approval workflow, asset provenance, campaign analytics.

### Phase 43 — Ecommerce/Marketplace
- Integrate official seller/catalog/order APIs where available.
- Support listing research, inventory analysis, order summaries, customer-service drafts, and SEO.
- Require confirmation for pricing, refunds, cancellations, messages, and order changes.
**Tools:** Shopify API https://github.com/Shopify/shopify-api-ruby (official SDK ecosystem; choose language SDK) ; WooCommerce REST API https://github.com/woocommerce/woocommerce ; Amazon SP-API https://github.com/amzn/selling-partner-api-models
**Acceptance:** Sandbox tests, scope checks, idempotency, no unauthorized transactions.

### Phase 44 — Coding/App Development
- Understand repositories, explain code, plan changes, create isolated patches, run tests, review diffs.
- Use branch/worktree and ownership rules; never overwrite user work or push to main.
- Require explicit approval for deployment, releases, secrets, and destructive migrations.
**Tools:** GitHub CLI; OpenHands; Continue https://github.com/continuedev/continue ; Aider https://github.com/Aider-AI/aider
**Acceptance:** Reproducible patch, tests, security review, user-approved merge.

### Phase 45 — Data/Analytics
- Import CSV/XLSX/JSON/SQL data, profile quality, query, chart, and explain findings.
- Preserve data lineage and distinguish observed data from assumptions.
- Avoid leaking private datasets to cloud models without permission.
**Tools:** pandas https://github.com/pandas-dev/pandas ; Polars https://github.com/pola-rs/polars ; DuckDB https://github.com/duckdb/duckdb ; Plotly https://github.com/plotly/plotly.py
**Acceptance:** Reproducible analysis, validation, chart/data consistency.

### Phase 46 — Education/Research
- Build study plans, explain concepts, generate quizzes, summarize references, track learning.
- Cite source materials and separate verified facts from generated exercises.
- Respect academic integrity; do not impersonate the learner.
**Tools:** Jupyter https://github.com/jupyter/notebook ; Moodle https://github.com/moodle/moodle ; Anki ecosystem https://github.com/ankitects/anki
**Acceptance:** Source citations, answer validation, progress persistence.

### Phase 47 — Smart Search/Personal Knowledge
- Unified search over permitted files, notes, chats, tasks, and sources.
- Filters by date, project, source, access scope, and content type.
- Show provenance and allow result correction.
**Tools:** Meilisearch https://github.com/meilisearch/meilisearch ; Typesense https://github.com/typesense/typesense ; SQLite FTS.
**Acceptance:** Relevance benchmark, permission filtering, deletion propagation.

### Phase 48 — Creative/Media Studio
- Provide image, audio, video, presentation, and document workflows through installed/local tools or authorized services.
- Maintain project assets, versions, prompts, licenses, and export settings.
- Never claim an asset was created/rendered if the tool did not produce it.
**Tools:** Blender https://github.com/blender/blender ; FFmpeg https://github.com/FFmpeg/FFmpeg ; Audacity https://github.com/audacity/audacity ; Krita https://github.com/KDE/krita
**Acceptance:** Import/export, license metadata, resource limits, reproducible outputs.

### Phase 49 — Devices/Peripherals
- Discover approved audio devices, cameras, displays, controllers, and removable devices.
- Support user-selected device routing and reconnect behavior.
- Avoid collecting device data beyond diagnostics needed.
**Tools:** sounddevice; pyserial https://github.com/pyserial/pyserial ; psutil.
**Acceptance:** Device hot-plug, permission, routing, and disconnect tests.

### Phase 50 — Desktop/OS Control
- Controlled window/app launch, focus, clipboard, file selection, settings navigation, and approved automation.
- Use allowlists and confirmation for shell/admin/destructive operations.
- Provide visible action status and emergency stop.
**Tools:** pywinauto; pyautogui https://github.com/asweigart/pyautogui ; psutil.
**Acceptance:** Windows-specific E2E, permission gates, action verification and rollback.

### Phase 51 — Browser
- Browser navigation, tab inspection, form assistance, downloads, and supported web workflows.
- Prefer official APIs/connectors over UI automation.
- Confirm purchases, submissions, account changes, public posts, and sensitive form submission.
**Tools:** Playwright; Browser Use https://github.com/browser-use/browser-use
**Acceptance:** Auth/session isolation, confirmation gates, browser recovery.

### Phase 52 — Integrations/Accounts
- Unified integration directory, account linking, scope display, token refresh, revocation, health, and error reporting.
- Keep provider-specific credentials isolated.
- Clearly label unofficial or limited connectors.
**Tools:** MCP Python SDK; OAuthlib https://github.com/oauthlib/oauthlib ; keyring.
**Acceptance:** Connect/disconnect/revoke, scope tests, secret redaction.

### Phase 53 — Agent Marketplace
- Discover, inspect, evaluate, install, update, disable, and remove agents/skills.
- Require license, source, maintainer, version, permission, dependency, and risk metadata.
- Run untrusted agents in sandbox; never auto-grant permissions.
**Tools:** MCP; OpenHands; Dify https://github.com/langgenius/dify (evaluate as reference, not automatic dependency).
**Acceptance:** Sandboxed execution, provenance, rollback, permission review.

### Phase 54 — Personalization/Companion
- Refine persona settings, memory preferences, preferred routines, response style, and proactive frequency.
- Learn only from permitted feedback and provide controls to inspect/reset personalization.
- Maintain consistent identity across clients.
**Tools:** existing memory/config manager; Pydantic; SQLite.
**Acceptance:** Preference persistence, correction, opt-out, cross-client consistency.

### Phase 55 — Voice/Conversation
- Complete full-duplex conversational experience, streaming STT/TTS, wake word, VAD, turn-end, interruption, recovery, and diagnostics.
- Enforce Hinglish/Urdu-only spoken support.
- Maintain one audio/session lifecycle and avoid conflicting microphone streams.
- Add real hardware test matrix.
**Tools:** existing VAD Silero provider; faster-whisper; VEXYL; Piper; openWakeWord; sounddevice.
**Acceptance:** End-to-end mic→VAD→STT→LLM→TTS→speaker test, interruption tests, noise tests, measured latency.

### Phase 56 — Avatar/Visual
- Restore and complete responsive avatar/HUD, orb, waveform, particles, 2D/3D face, expressions, and lip-sync.
- Synchronize with actual runtime events and audio timing.
- Add performance modes, reduced motion, hidden-tab pause, and accessibility.
**Tools:** Three.js; React Three Fiber; TalkingHead; three-vrm; Motion.
**Acceptance:** No fake state; state synchronization; GPU/CPU benchmarks.

### Phase 57 — Autonomous Research/Self-Improvement
- Periodically research models, tools, skills, MCP servers, APIs, UI components, and security updates.
- Evaluate maintenance, license, compatibility, cost, privacy, resource needs, and migration effort.
- Generate proposals and isolated PRs; no silent installation or production change.
**Tools:** Exa; GitHub CLI; Dependabot https://github.com/dependabot ; Renovate https://github.com/renovatebot/renovate
**Acceptance:** Evidence-based reports, reproducible evaluation, approval gates.

### Phase 58 — Automation/Workflow
- Compose reusable workflows with triggers, conditions, retries, checkpoints, approvals, schedules, and rollback.
- Show live progress and logs.
- Prevent duplicate execution and runaway loops.
**Tools:** n8n; APScheduler; LangGraph.
**Acceptance:** Idempotency, recovery, approval, audit, loop-limit tests.

### Phase 59 — Security/Privacy/Trust
- Complete threat model, permissions dashboard, secret storage, audit log, data retention, consent, export/delete, and secure update process.
- Protect against prompt injection, malicious skills, data exfiltration, unsafe shell actions, and privilege escalation.
- Add security scans and incident response procedures.
**Tools:** Bandit; pip-audit; Semgrep; OWASP ASVS https://github.com/OWASP/ASVS
**Acceptance:** Security checklist, scans, penetration-style tests, documented residual risks.

### Phase 60 — Multi-Device/Portable
- Support desktop first, then secure web/mobile/portable companion surfaces.
- One brain, identity, memory, permission system, and event contract.
- Device pairing, session sync, offline queue, revocation, and resource-aware client.
**Tools:** FastAPI; WebSockets; Tailscale/WireGuard; existing frontend stack.
**Acceptance:** Multi-client session consistency, secure pairing/revocation, offline/reconnect tests.

## INTEGRATION AND COMPLETION GROUP — PHASES 61–75

### Phase 61 — Complete Architecture Integration
- Unify brain, memory, events, tasks, tools, agents, APIs, permissions, and provider routing.
- Remove duplicate orchestrators only after dependency and behavior audit.
- Establish canonical contracts and migration compatibility.
**Acceptance:** Architecture map matches runtime; one source of truth per subsystem; integration tests pass.

### Phase 62 — Complete Frontend Restoration
- Restore all intended frontend screens, navigation, responsive layouts, settings, dialogs, task views, voice controls, avatar, and logs.
- Wire every control to a real backend capability; remove fake/demo interactions.
- Preserve existing visual identity where desired and make all states accessible.
**Acceptance:** All screens load; all controls work; frontend build and E2E tests pass.

### Phase 63 — Complete Backend Integration
- Connect real persistence, API routes, providers, task runtime, events, tools, integrations, and background services.
- Add schema migrations, startup checks, error contracts, and shutdown cleanup.
**Acceptance:** No placeholder success paths; persistent data survives restart; integration suite passes.

### Phase 64 — Complete Voice-to-Brain-to-Voice Loop
- Deliver end-to-end microphone capture → wake/VAD → STT → session/orchestrator → LLM/tools → TTS → playback.
- Add streaming, cancellation, turn-end, error recovery, device switching, and observable latency.
- Include new Silero VAD and Piper Urdu configuration.
**Acceptance:** Real Windows hardware run; Hinglish/Urdu test corpus; no dropped/duplicated turns; measured end-to-end latency.

### Phase 65 — Complete Tool, MCP & API Execution
- Ensure discovered tools can actually validate, authorize, execute, cancel, and return structured results.
- Integrate MCP lifecycle, connector health, rate limits, timeouts, and audit.
- Ensure all user-facing tool buttons perform their stated action.
**Acceptance:** End-to-end tool tests, denial tests, timeout/cancel tests, no fake execution.

### Phase 66 — Complete Memory & Personalization Integration
- Connect memory retrieval and writes to chat, voice, tasks, projects, and clients.
- Enforce scope, consent, sensitivity, provenance, correction, deletion, and retention.
**Acceptance:** Cross-client consistency; memory lifecycle tests; no unauthorized sensitive storage.

### Phase 67 — Complete Computer-Use Integration
- Connect screen/context understanding, browser/desktop actions, policy engine, confirmation UI, action verification, and audit.
- Include emergency stop and safe recovery.
**Acceptance:** Controlled Windows E2E tests; dangerous actions blocked without approval; actions verifiably complete.

### Phase 68 — Complete Dashboard & Live Operations Center
- Show live conversation state, active tasks, agent activity, provider health, tool calls, event stream, logs, errors, resource metrics, and audit history.
- Add filtering, search, task detail, cancellation, retry where safe, and export.
- No fabricated metrics or fake activity.
**Acceptance:** Live event updates, accurate metrics, responsive layout, access-controlled logs.

### Phase 69 — Complete Performance & Lightweight Optimization
- Profile startup, idle memory/CPU, audio latency, VAD, STT/TTS, model routing, UI frame time, database, and event throughput.
- Add lazy loading, bounded queues, caching, backpressure, hidden-tab pause, and resource tiers.
- Keep features optional when they impose heavy GPU/RAM requirements.
**Acceptance:** Before/after benchmarks on target Windows PC; documented thresholds; no functional regressions.

### Phase 70 — Complete Testing & Quality Assurance
- Unit, integration, API contract, UI, E2E, security, privacy, regression, recovery, and performance tests.
- Include real microphone/speaker, wake word, barge-in, multi-turn, and device-loss matrix.
- Separate mocks/simulation from actual hardware evidence.
**Acceptance:** CI green; critical-path coverage; known failures triaged; reproducible test report.

### Phase 71 — Complete Installation & Deployment
- Provide clean Windows setup, dependency validation, model/provider setup, configuration wizard, update and rollback.
- Support portable packaging only after security and licensing review.
- Provide offline/local mode and clear optional cloud configuration.
**Acceptance:** Fresh-machine install test, upgrade/rollback test, uninstall/data-retention behavior.

### Phase 72 — Complete Documentation & Developer Handoff
- Maintain project bible, architecture diagrams, requirements ledger, feature matrix, setup guide, provider matrix, security model, troubleshooting, and release notes.
- Document every environment variable without values; explain where secrets are stored.
- Provide agent/Claude/Cursor/Antigravity handoff instructions and file ownership rules.
**Acceptance:** A new developer can install, run, test, understand architecture, and contribute from docs alone.

### Phase 73 — Complete GitHub & Release Management
- Clean feature branches, reviewed PRs, CI, versioning, changelog, tags, license audit, dependency/security scans, and release artifacts.
- Protect main; require approvals and passing checks.
- Verify all third-party code/assets/models/voices licenses.
**Acceptance:** Release candidate builds; CI and security checks pass; reproducible release notes and artifacts.

### Phase 74 — Complete Real-World Acceptance Testing
- Run actual daily workflows across voice, memory, tools, browser, desktop, files, reminders, integrations, avatar, and recovery.
- Test noise, interruption, network outage, provider failure, device removal, app restart, and low-resource mode.
- Collect user feedback and fix blockers before launch.
**Acceptance:** Signed acceptance checklist; all critical issues fixed or explicitly deferred with rationale.

### Phase 75 — FINAL AYAT COMPLETION & LAUNCH
- Finish all remaining approved work; build, launch, run, test, and verify the complete application.
- Confirm core experience: start AYAT → speak Hinglish/Urdu → detect speech → understand → respond naturally → speak → allow interruption → recover → remember only with consent → execute approved tools → show live status.
- Verify clean install, startup/shutdown, settings, logs, privacy controls, permissions, recovery, and update path.
- Produce final architecture map, feature matrix, test evidence, benchmark report, security/license report, known limitations, and release notes.
- Do not call AYAT complete if core flows are mocked, unintegrated, broken, or untested.
**Final acceptance:** Runnable release candidate, all critical tests pass, real-hardware voice checks documented, no unresolved critical security issue, user-approved release.

---

# PART II — NEW VOICE REQUIREMENTS: SILERO VAD, PIPER URDU AND TRUE BARGE-IN

## 4. Current reported implementation status (as of 10 Dec 2026)
The user's latest Claude Code report states:
- Silero VAD provider added at `providers/vad_silero.py`.
- Provider registry updated in `providers/registry.py` and VAD kind registered in `providers/base.py`.
- PipelineEngine accepts VAD, enables `barge_in` capability when VAD is configured, uses VAD for turn-end detection, and retains energy-based fallback.
- VAD is optional behind configuration/feature flag.
- `core/voice_router.py` updated to official Piper Urdu voice identifier `ur_PK-aegis_female-medium`.
- Reported provider tests: 126/126 passing.
- Reported benchmark: 3.2 seconds of audio (100 frames) processed in 0.016 seconds, approximately 200× real time.
- Earlier report had 99 tests; latest reported count is 126. Treat the latest report as user-supplied test evidence, not independently verified by this document.
- VEXYL WebSocket proxy fix was previously reported in `providers/tts_vexyl.py`.

**Known limitation explicitly reported:** Current VAD is used for turn-end detection. True barge-in during TTS is not implemented. The report says microphone monitoring while TTS is playing and calling playback `interrupt()` on speech detection requires changes to the main audio loop (reported as `main.py`). Do not mark barge-in complete until playback really stops and the new user turn is captured.

## 5. VAD configuration reference
Illustrative configuration reported by the implementation:

```json
{
  "vad": "silero_vad",
  "silero_vad": {
    "threshold": 0.5,
    "min_speech_ms": 250,
    "min_silence_ms": 700,
    "max_speech_s": 30.0
  }
}
```

Dependencies reported: `onnxruntime`, `huggingface_hub`. Verify actual dependency pins, model download/cache behavior, offline startup, and provider panel installation logic before release. Do not silently download large model files or alter the user's environment without approval.

## 6. True barge-in implementation contract
Build the following behavior using the existing microphone and playback infrastructure; do not create a second competing audio engine.

**Required lifecycle:** IDLE → LISTENING → THINKING → SPEAKING → INTERRUPTING → LISTENING. Include RECOVERING and ERROR states.

**During TTS playback:**
1. Keep one valid microphone capture stream active or use a safe shared capture architecture. Avoid opening conflicting device streams.
2. Feed microphone frames into VAD while AYAT speaks.
3. Apply smoothing/consecutive-frame confirmation, minimum speech duration, configurable threshold, and background-noise rejection. A single noisy frame must not interrupt.
4. On confirmed user speech, cancel/stop TTS immediately, stop queued/buffered audio, call provider cancellation/interrupt, and prevent residual playback.
5. Preserve the active session and conversation context; do not submit duplicate STT turns.
6. Capture the user's complete speech, run STT, and return to the unified orchestrator.
7. Synchronize frontend/avatar states immediately; speaking animation must stop and listening state must begin.
8. Handle race conditions: TTS naturally finishes as speech starts, two rapid interruptions, mic disconnect, provider failure, cancellation timeout, and stale callbacks.

**Tests required:**
- User speech interrupts active TTS.
- Short noise bursts do not interrupt.
- Background fan/keyboard noise does not trigger false interruption.
- Speech onset latency is measured.
- TTS buffer is empty/stopped after cancellation.
- Long utterance is captured fully.
- Rapid repeated interruptions do not duplicate turns.
- TTS completion/interruption race is safe.
- Mic disconnect/reconnect recovers.
- VAD/model unavailable falls back safely.
- VAD disabled preserves prior behavior.
- Frontend avatar and state stream remain synchronized.
- No deadlock, leaked audio stream, or orphan playback thread.

**Hardware acceptance:** Run on the user's actual Windows microphone and speaker. Record device, sample rate, frame size, environment noise, threshold, speech detection delay, playback cancellation delay, and full mic→VAD→STT→LLM→TTS→speaker latency. Label simulated tests separately.

## 7. Language and voice contract
- Spoken languages: Hinglish and Urdu only.
- Do not introduce Hindi-only, Odia, or English-only spoken fallbacks.
- A Hindi voice is not automatically a Hinglish voice; test natural code-switching.
- Urdu script and Roman Urdu handling must be explicitly tested.
- Preserve the pronunciation preprocessing module and canonical display text.
- Validate Piper voice file/model availability and license for the exact voice; do not infer model licensing from the application code license.
- Preserve VEXYL, Gemini Live, Azure, Sarvam, Piper, ElevenLabs, Whisper, and system TTS providers where they already exist; do not remove providers during this phase.
- Report provider health and fallback reason. Never silently switch to an unsupported spoken language.

---

# PART III — TOOL AND REPOSITORY REFERENCE CATALOG

## 8. Core, backend and orchestration
- Python: https://github.com/python/cpython
- FastAPI: https://github.com/fastapi/fastapi
- Pydantic: https://github.com/pydantic/pydantic
- SQLAlchemy: https://github.com/sqlalchemy/sqlalchemy
- Alembic: https://github.com/sqlalchemy/alembic
- Ollama: https://github.com/ollama/ollama
- LiteLLM: https://github.com/BerriAI/litellm
- LangGraph: https://github.com/langchain-ai/langgraph
- llama.cpp: https://github.com/ggml-org/llama.cpp

## 9. Voice and audio
- faster-whisper: https://github.com/SYSTRAN/faster-whisper
- Whisper: https://github.com/openai/whisper
- Silero VAD: https://github.com/snakers4/silero-vad
- openWakeWord: https://github.com/dscripka/openWakeWord
- Piper: https://github.com/OHF-Voice/piper1-gpl
- VEXYL TTS: https://github.com/vexyl-ai/vexyl-tts
- Kokoro: https://github.com/hexgrad/kokoro
- sounddevice: https://github.com/spatialaudio/python-sounddevice
- Pipecat (architecture reference): https://github.com/pipecat-ai/pipecat

## 10. Avatar, graphics and frontend
- Three.js: https://github.com/mrdoob/three.js
- React Three Fiber: https://github.com/pmndrs/react-three-fiber
- Drei: https://github.com/pmndrs/drei
- TalkingHead: https://github.com/met4citizen/TalkingHead
- three-vrm: https://github.com/pixiv/three-vrm
- Motion: https://github.com/motiondivision/motion
- GSAP: https://github.com/greensock/GSAP
- PixiJS: https://github.com/pixijs/pixijs
- Lottie: https://github.com/airbnb/lottie-web
- Rive runtime: https://github.com/rive-app/rive-wasm

## 11. Computer use, vision and browser
- Playwright: https://github.com/microsoft/playwright
- pywinauto: https://github.com/pywinauto/pywinauto
- PyAutoGUI: https://github.com/asweigart/pyautogui
- OpenCV: https://github.com/opencv/opencv
- MediaPipe: https://github.com/google-ai-edge/mediapipe
- Tesseract OCR: https://github.com/tesseract-ocr/tesseract
- PaddleOCR: https://github.com/PaddlePaddle/PaddleOCR
- Browser Use: https://github.com/browser-use/browser-use

## 12. MCP, agents and workflow
- MCP Python SDK: https://github.com/modelcontextprotocol/python-sdk
- OpenHands: https://github.com/All-Hands-AI/OpenHands
- Aider: https://github.com/Aider-AI/aider
- Continue: https://github.com/continuedev/continue
- n8n: https://github.com/n8n-io/n8n
- APScheduler: https://github.com/agronholm/apscheduler
- Celery: https://github.com/celery/celery

## 13. Memory, search and data
- Chroma: https://github.com/chroma-core/chroma
- LlamaIndex: https://github.com/run-llama/llama_index
- SQLite: https://www.sqlite.org/
- Meilisearch: https://github.com/meilisearch/meilisearch
- Typesense: https://github.com/typesense/typesense
- DuckDB: https://github.com/duckdb/duckdb
- pandas: https://github.com/pandas-dev/pandas
- Polars: https://github.com/pola-rs/polars

## 14. Security, monitoring and development
- pytest: https://github.com/pytest-dev/pytest
- Playwright tests: https://github.com/microsoft/playwright
- OpenTelemetry Python: https://github.com/open-telemetry/opentelemetry-python
- psutil: https://github.com/giampaolo/psutil
- Bandit: https://github.com/PyCQA/bandit
- pip-audit: https://github.com/pypa/pip-audit
- Semgrep: https://github.com/semgrep/semgrep
- GitHub CLI: https://github.com/cli/cli
- Renovate: https://github.com/renovatebot/renovate
- Dependabot: https://github.com/dependabot

**Selection warning:** These are candidate references, not a mandate to install every repository. Confirm current maintenance, compatibility, license, dependency footprint, model/voice license, and fit with the existing AYAT stack before adopting. Avoid duplicate libraries solving the same problem.

---

# PART IV — IMPLEMENTATION OPERATING MODEL

## 15. Recommended work order
1. Protect and inspect current branch/worktree; establish baseline.
2. Stabilize foundation, orchestration, configuration, and event contracts.
3. Complete voice pipeline and true barge-in before adding more voice providers.
4. Unify memory, tool execution, permission policy, and task lifecycle.
5. Restore frontend and connect every control to real backend behavior.
6. Integrate computer-use and external services with confirmation/audit.
7. Complete dashboard, observability, security, and performance.
8. Finish packaging, docs, CI, real-hardware acceptance, and release.

This is a dependency-aware order. The numbered phases remain the master checklist; do not interpret the order as permission to rewrite all subsystems at once.

## 16. Multi-agent / Claude Code operating rules
- One lead agent owns architecture, prioritization, integration, and final verification.
- Specialists may work on isolated files/modules: backend, frontend, voice/audio, integrations, QA/security, research/docs.
- Start with a small number of agents; increase only when file ownership and integration boundaries are clear.
- Use a shared ledger: task ID, owner, branch/worktree, files, status, tests, blockers, handoff.
- No two agents edit the same file concurrently.
- Read the current Claude Code/agent/skills documentation before enabling new features.
- Do not restart the running terminal or change Auto Mode while a task is active.
- Install only skills/tools that directly fit AYAT; inspect source and license first.
- Keep agent permissions scoped. Auto Mode does not mean bypassing the project's security policy.
- Agent work is not complete until the lead integrates and tests it.

## 17. Required per-phase completion report
For every phase, record:
- Phase number/title and exact requirement IDs.
- Existing files/modules inspected.
- Files changed and why.
- Architecture decisions and dependencies.
- Tools/repositories adopted, version, license, and reason.
- Commands run and test counts/results.
- Build/launch result.
- Security/privacy review and secrets scan.
- Performance measurements where relevant.
- Real hardware tests versus mocks/simulations.
- Known limitations and deferred items.
- Branch/commit/PR link; never claim merge unless verified.
- Next phase dependencies and handoff.

## 18. Global definition of done
AYAT is not finished because all 75 phase headings have been checked. The final release must demonstrate:
- One coherent brain and session lifecycle.
- Natural Hinglish/Urdu conversation.
- Reliable microphone capture, VAD, STT, LLM, TTS, playback, and true barge-in.
- Real tool/MCP/API execution with permissions and audit.
- Consent-based memory and personalization.
- Working frontend/avatar synchronized to real events.
- Safe browser/desktop computer-use.
- Real integrations, not mock buttons.
- Live dashboard, logs, provider health, and task status.
- Stable installation, recovery, update, and rollback.
- Passing tests and real-hardware evidence.
- Security/license review and complete documentation.

**Final instruction for Claude Code / Antigravity / Cursor:** Work from the current AYAT repository and active branch. Do not restart or interrupt ongoing work. Inspect before modifying. Implement the phases incrementally, preserve user changes, coordinate agents, use isolated branches/worktrees, prefer free/open-source tools, and never push to main without explicit approval. For each phase, discover, design, implement, integrate, build, run, test, verify, security-review, document, and report. Do not mark a phase complete based on plans, generated files, mocks, or unverified claims. Complete Phase 75 only after the full application is built, launched, tested, and verified against the acceptance criteria above.


# PART II — AGENT EXECUTION STANDARD FOR EVERY PHASE

This part makes the original 75 phase definitions executable. The individual phase sections above remain the scope authority. For every phase, apply the following concrete delivery sequence and adapt names/endpoints to the actual repository. Do not create duplicate services if an equivalent exists.

## Mandatory backend delivery for every phase
1. Identify the owning domain and inspect the existing module, config, model, provider, API route, database tables, event names and tests. Record exact paths and call graph.
2. Define typed request/response/data models with schema version, validation, stable IDs, timestamps and correlation IDs. Do not pass unvalidated LLM output to runtime functions.
3. Implement a domain/service layer independent from Qt/React widgets. Keep provider I/O behind an adapter contract and inject adapters for tests.
4. Add persistence only when required. Include migration, backward compatibility, transaction boundaries, backup and rollback. Use SQLite first for single-user local use; avoid extra database services without a measured need.
5. Add API or IPC endpoint with authentication/authorization, local-server binding, rate/size/time limits, structured errors and OpenAPI/type generation where appropriate.
6. Publish canonical events for meaningful state changes. Every event must have trace/session/task correlation and schema version. Add bounded queues, cancellation and reconnect behavior.
7. Add provider health, capability reporting, timeouts, bounded retries, circuit breakers and a compatible fallback. Do not retry auth/permission errors endlessly.
8. Add telemetry with secrets/transcripts/private payload redacted. Add diagnostics that name the failure stage, not just “something went wrong”.
9. Add unit, integration, failure-path and migration tests. Add a real environment test where hardware/API is required.
10. Document config, env variables (names only, never values), permissions, model/voice license, setup, failure modes, tests and rollback.

## Mandatory frontend delivery for every phase
1. Inventory all screens and actions related to the phase; map each control to a real backend method/API/event.
2. Create a screen/component state model: initial, loading, ready, empty, stale, offline, permission-denied, running, success, partial, error and cancelled.
3. Use typed API responses and canonical event subscriptions. Never maintain a second independent source of truth for voice, tasks, agent or provider state.
4. Provide a real user flow: configure → preview → test → execute → show result → inspect logs → undo/rollback where possible.
5. For consequential operations show target account/device/file, exact action, affected data and confirmation. For local read-only features keep controls simple.
6. Include keyboard support, visible focus, semantic labels, contrast, screen-reader compatibility, responsive layout and reduced-motion mode.
7. Keep UI responsive: background work must not block Qt UI thread or browser main thread. Bound animations and pause hidden/inactive views.
8. Test no-network, slow API, expired key, no permission, empty data, long text, malformed output, repeated clicks and app restart.
9. Verify all controls visually and functionally in supported window sizes. No fake demo values in production screens.
10. Update help, empty-state instructions, accessible labels and screenshots where they materially help.

## Mandatory cross-layer integration for every phase
- Backend data contracts, frontend state and event payload must be updated in the same integration slice.
- Add a test that enters through the user-facing frontend/API and proves the feature reaches the actual subsystem and returns a verified result.
- For a long-running action show progress, allow safe cancel, store result, and recover after app restart.
- For third-party providers show capability, privacy, quota, cost, license and failure reason. Never make an unsupported capability appear available.
- For external side effects use confirmation and idempotency to prevent duplicate actions.
- Update the phase ledger and feature matrix with evidence, not optimistic status.

## Mandatory agent completion report
For each task/phase report: starting branch and dirty-worktree state; files read/changed; architecture decision; tools/repos and exact versions/licenses; backend endpoints/schema; frontend screens/actions; settings/config; permissions; test commands and output; build/run result; performance values; hardware/API versus mocked tests; known defects; backup/rollback; commit/draft PR; next dependency. A plan or generated file is not implementation evidence.

# PART III — CROSS-CUTTING NEW PHASES (76-92)

These 17 phases add the operational requirements requested after the first 75-phase roadmap. They are additive; do not remove or reorder the original roadmap unless an architecture review proves it necessary.

## Phase 76 — Hardware Profiler and Adaptive Capability Matrix

AYAT must profile the real PC before selecting models or enabling expensive effects. Backend: implement a read-only HardwareProfile service that detects OS/build, CPU architecture/cores, physical/available RAM, GPU/VRAM where available, disk free space, audio devices, display count, network and power state. Record source/confidence and refresh on user request or hardware change. Add capability budgets for CPU, RAM, GPU, disk, background jobs and concurrent agents. Never install drivers or request admin access just to profile. Frontend: a first-run wizard and hardware dashboard showing Lite/Standard/High recommendations, why a model fits or does not fit, estimated download size, estimated memory and feature fallbacks. Agent steps: inspect the target Windows version and current dependencies; build a safe probe; benchmark one representative task; write resource profiles; let the user override; re-evaluate after app update. Tests: missing GPU, hybrid graphics, low RAM, full disk, VM, power-save, permissions denied and changing display/audio devices. Tools: psutil https://github.com/giampaolo/psutil ; Ollama Windows hardware reference https://github.com/ollama/ollama/blob/main/docs/windows.mdx ; llama.cpp https://github.com/ggml-org/llama.cpp . Exit: no Ollama required to launch; model advice has measured fit and graceful fallback.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 77 — Provider, API-Key, Voice and LLM Test Laboratory

Create one complete test bench for every provider. Backend: common ProviderDescriptor and ProviderTestResult schemas; secrets are references to Windows Credential Manager/DPAPI/keyring only. Each adapter implements configure validation, minimal authentication request, model/capability validation, quota/cost status where official, text, streaming, tools, STT, TTS, realtime audio and cancellation tests as applicable. Use timeouts and a bounded request budget; redact request headers, keys, transcripts and payloads. Frontend: Provider cards with Configure, Replace key, Test, Disable, Delete secret, Model list, Voice sample, STT sample, Streaming, Tool call and View sanitized diagnostics. Status states: Not configured, Configured/unverified, Connected, Auth invalid, Scope denied, Quota/rate limited, TLS/network error, Model unavailable, Capability unsupported, Degraded, Disabled. Agent steps: identify current providers; map their exact API endpoints/auth method; never assume base URL/model name; run only the minimum request; store status not secret; distinguish auth success from actual capability. Tests: fake/expired key, wrong URL, wrong model, no quota, 429, 5xx, TLS issue, unsupported locale, missing voice file, invalid model, stream interruption and cost cap. Tools: keyring https://github.com/jaraco/keyring ; LiteLLM https://github.com/BerriAI/litellm ; official provider SDKs. Exit: every configured service has truthful status and sanitized evidence; no key ever printed or committed.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 78 — TV, Cinema, Display and Media Control Center

Build a separate full-screen experience for a selected monitor/TV. Backend: display inventory, media session controller, local player adapter, volume/audio-route adapter, media status events and resume state. Keep mpv IPC bound to a private local named pipe/process; it has no authentication/encryption and must never be network-exposed. Frontend: TV launch tile, display picker, full-screen/exit, YouTube search/open through official player/browser, local media library, play/pause, seek, subtitles where available, volume, mini-player and remote control. Provide keyboard and optional paired-device controls. Agent steps: inspect current Qt/webview/browser stack; use embedded libmpv if compatible or isolated mpv process; use official YouTube IFrame API or open normal browser when embed is blocked. Never bypass DRM, paywalls, ads or protected downloads. Tests: second display, unplug display, fullscreen exit, audio device change, network loss, blocked embed, sleep/wake and remote reconnect. Tools: mpv https://github.com/mpv-player/mpv ; IPC security https://github.com/mpv-player/mpv/blob/master/DOCS/man/ipc.rst ; YouTube IFrame API https://developers.google.com/youtube/iframe_api_reference . Exit: reliable TV mode with safe IPC and ordinary browser fallback.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 79 — Phone Pairing, Remote Control and Notifications

Pair a trusted mobile device so it can receive notifications and optionally act as a remote microphone/controller. Backend: per-device public/private identity, short-lived QR or pairing challenge, proof of possession, signed command envelopes, expiry, scopes, replay prevention, revoke and offline queue. Do not expose unauthenticated AYAT API on public IP. Frontend: pair/unpair, device trust level, last seen, notification test, selected notification categories, media buttons and explicit remote-mic permission with visible active status. Agent steps: local pairing first; then optional secure tunnel/self-hosted notification route; do not put device secret in config files or logs. Tests: lost phone, replayed code, expired challenge, revoke, offline delivery, duplicate notification, wrong-device command and remote microphone permission revoked. Tools: ntfy https://github.com/binwiederhier/ntfy ; Gotify https://github.com/gotify/server ; WireGuard https://github.com/WireGuard/wireguard . Exit: phone is paired with least privilege and instant revocation.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 80 — Backup, Restore and Disaster Recovery

Protect all user state and prove it can be restored. Backend: manifest code version/commit, SQLite snapshot using a consistent backup API, memory, preferences, persona, prompts, task/workflow state, skills manifests, voice configuration, media assets and user projects. Never package raw API keys; provide a credential re-link checklist. Encrypt snapshots; support external disk and user-selected destinations, checksums, retention, integrity checks and restore preview. Frontend: backup now, schedule, destination, encryption warning, size, last success, restore selected categories, verify and drill log. Agent steps: snapshot before migration/update; verify backup before pruning; restore to staging directory/database; compare record counts and app startup; keep the prior known-good snapshot. Tests: locked DB, interrupted backup, low disk, wrong password, corrupt archive, partial restore, migration across versions and clean machine restore. Tools: restic https://github.com/restic/restic . Exit: completed restore drill and documented recovery of vault secrets.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 81 — Automatic Repair and Recovery Supervisor

Create self-healing that fixes known issues without damaging data. Backend: health probes, error taxonomy, circuit breakers, bounded retries, crash-loop detection, worker watchdog, repair plan schema, snapshot link, rollback and audit. Repair tiers: Tier 0 observe only; Tier 1 regenerable cache/temp and bounded retry; Tier 2 config/dependency/model/data migrations require approval; Tier 3 deletion, account scope, admin/system, payments, outbound messages and release always require explicit approval. Unknown faults stop. Frontend: recovery center with evidence, root-cause confidence, affected subsystem, suggested action, repair risk, run/deny and rollback status. Agent steps: reproduce in isolated workspace, snapshot, repair one thing, run regression, apply, monitor; never suppress logs or loop forever. Tests: worker crash, database lock, corrupt cache, provider outage, repeated retry, repair timeout, rollback and active task protection. Tools: psutil, OpenTelemetry, restic, pytest. Exit: repairs are bounded, auditable, reversible and truthful.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 82 — Daily Autonomous Research and Improvement Scheduler

Run one evidence-based research cycle each local day when the machine is available. Backend: scheduler, source allowlist, GitHub releases/security advisories, official docs/API/model/voice catalogs, license change detection and candidate scoring. Score maintenance, capability, test maturity, Windows support, license, supply-chain risk, privacy, resource use, quota/cost, integration effort and measurable benefit. Frontend: daily report with discovery, source and date, version, licence, compatibility, risk, resource requirement, benchmark, recommended action and approve/reject/defer. Agent steps: compare to current architecture and installed dependency; reproduce a minimal benchmark; create isolated branch proposal; queue while another agent owns the same files. Never auto-install new untrusted code or alter architecture silently. Tests: stale source, compromised repository, license change, duplicate suggestion, bad dependency, no internet and scheduler overlap. Tools: GitHub CLI https://github.com/cli/cli ; Exa https://github.com/exa-labs/exa-py ; Renovate https://github.com/renovatebot/renovate ; Dependabot. Exit: daily evidence-backed proposal with no unapproved production changes.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 83 — Secure Auto-Update, Release Channels and Rollback

Update AYAT safely without bricking the installed app or data. Backend: signed release manifest, SHA-256, signature validation, stable/preview channel, platform/version compatibility, staged download, free-space check, backup-before-migration, side-by-side install, post-update health check and rollback. Keep signing key outside repo/client and protected by CI signing environment. Frontend: current version, update available, changelog, channel, signature/hash status, download progress, postpone, backup prerequisite and rollback. Agent steps: create release candidate; verify reproducible artifact; install in clean VM; test update and downgrade policy; never restart active user session without explicit scheduling. Tests: tampered hash, signature invalid, expired certificate, interrupted download, database migration failure, offline update and rollback. Tools: GitHub Releases, PySide6 deploy/Nuitka or PyInstaller; Tauri updater docs as reference https://v2.tauri.app/plugin/updater/ . Exit: only verified artifacts install and prior working build remains recoverable.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 84 — Capability-Based Redundant Providers and Failover

Ensure critical capabilities have valid fallback routes. Backend: capability matrix for LLM, STT, TTS, VAD, wake word, search, storage, notifications and vision; route based on language, modality, privacy, cost, latency and user preference. Add circuit breakers and max attempts. Frontend: provider priority editor, offline/cloud indicator, fallback history and exact reason. Agent steps: identify primary provider; find next best compatible free/open-source option; review licence/model weights, maintenance, resource requirement, privacy and actual language performance; place behind same adapter; run failure drill. Never claim OmniRoute or any gateway creates unlimited credits. Never silently change Hinglish/Urdu to another spoken language. Tests: auth fail, quota exhausted, provider down, unsupported model, privacy mismatch, voice mismatch, fallback exhausted and loop prevention. Tools: LiteLLM, Ollama (optional), llama.cpp, faster-whisper, Silero, Piper, OmniRoute https://github.com/cheaper-inference/omniroute (optional, reviewed). Exit: proven fallback for each critical capability or a clearly disclosed unavailable state.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 85 — Voice Quality, Listening and Hardware Acceptance Lab

Provide a dedicated test harness for every voice provider and every listening mode. Backend: consented corpus manifest, sample recording control, device metadata, VAD timeline, STT WER/CER, language labels, TTS render, cancellation timing, audio loopback and trace correlation. Frontend: mic/speaker picker, level meter, opt-in record/playback, sample text, Urdu script/Roman Urdu/Hinglish test phrases, provider compare, confidence, VAD graph, noise-simulation, barge-in button and result export. Agent steps: test push-to-talk, click-to-talk, wake word, local VAD, streaming STT, cloud realtime, offline, paired mic and playback-only; measure each stage separately. Validate fan, keyboard, TV echo, two speakers, quiet speech, rapid speech and device hotplug. Tools: Silero VAD, faster-whisper, Piper Aegis voice, RNNoise https://github.com/xiph/rnnoise, openWakeWord. Exit: real hardware report; earlier 0.16ms VAD benchmark is not full conversational latency.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 86 — Personal Operations and Official Connector Pack

Integrate messaging, email, calendar, GitHub and personal workflows within official provider rules. Backend: connector registry, OAuth, scopes, quotas, webhooks, idempotency, retries, audit and disconnect. Frontend: connected account identity, permissions, test, draft preview, send confirm, notifications and revoke. Gmail/Calendar use official APIs; Telegram Bot API controls bots, not an arbitrary personal account; WhatsApp Cloud API is a business platform with policy/account/template/pricing conditions. Never promise unrestricted personal WhatsApp control with unofficial session injection. Tests: account mismatch, scope denied, token revoke, duplicate send, webhook replay, rate limit and recipient confirmation. References: Gmail https://developers.google.com/workspace/gmail/api ; Calendar https://developers.google.com/workspace/calendar/api ; Telegram https://core.telegram.org/bots/api ; WhatsApp https://developers.facebook.com/docs/whatsapp/cloud-api/ . Exit: every integration has actual documented capability and limits.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 87 — Permission, Trusted Device and Action Approval Center

Allow the user to manually configure every permission while retaining a safety gate for high-impact actions. Backend: policy engine by capability/action/resource/device/time, scope, short-lived approval token, revocation and audit. Frontend: category toggles, read-only/reversible/external/irreversible levels, trusted device list, app permissions, current session grants, emergency lock. Agent steps: default deny high impact; explain exactly what each grant permits; test revocation and expired approval; never interpret all-permissions as bypassing confirmations for deletion, purchases, messages, public posts or admin changes. Tests: privilege escalation, replay, revoked device, conflicting policy, expired token and audit integrity. Exit: every capability is adjustable and all denials are explainable.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 88 — Privacy, Data Portability and Retention Center

Map and control all data AYAT stores or sends. Backend: data inventory, schema-versioned export, category deletion, retention scheduler, index/cache deletion propagation, backup lifecycle and consent audit. Frontend: what is stored, where it is stored, what is local/cloud, export archive, delete category, retention period and backup implications. Agent steps: inventory SQLite, logs, cache, vector embeddings, transcripts, screenshots, recordings, agent output, task artifacts and connector metadata; keep secrets out of exports; document how encrypted backup retention works. Tests: export completeness, deletion across index/cache, stale result, backup restore semantics and account revoke. Exit: user can inspect/export/delete data and understand what backup copies retain.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 89 — Production Hardening, Soak Tests and Long-Run Reliability

Prove stability during everyday long sessions. Backend: queue bounds, memory/FD/thread leak checks, async cancellation, lock ordering, graceful shutdown, SQLite integrity, log rotation, watchdog, circuit breaker and process recovery. Frontend: real health score, error inbox, latency history, backup status, update status and guided troubleshooting. Agent steps: run repeated voice sessions, background agents, file index, TV playback and notifications; test sleep/wake, network flaps, disk pressure and updates; fix root cause not suppress test. Tests: 8-24h soak as hardware allows, high event volume, cancellation storm, provider switching, device removal and restore. Tools: pytest, Hypothesis https://github.com/HypothesisWorks/hypothesis, OpenTelemetry, psutil, restic. Exit: measured stability and known limitations; no claim of zero error.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 90 — AYAT Evolution Governance and Complete Delivery

Keep AYAT continuously improvable while preserving user authority, stability and reproducibility. Backend: roadmap state, architecture fitness checks, compatibility matrix, component/skill/voice/model catalog, licence/SBOM inventory, release gates, deprecation and migration plan. Frontend: roadmap dashboard with phase status, evidence, benchmark, owner approval, daily research and changelog. Agent steps: propose new phases when gaps appear; do not treat all phases as a one-shot rewrite; phase status must be evidence-driven; use experiments and rollback; user retains decision over identity, private data, account scopes, external actions, public release and major architecture. Tests: full acceptance matrix, clean machine, backup restore, update rollback, voice hardware, permission review and license scan. Exit: installed, runnable, documented, tested personal AI with evidence-backed improvement loop.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.


## Phase 91 — Optional Smart Home, IoT and Physical Environment Integration

Add a carefully permissioned smart-home layer only if the owner enables it. This phase is optional and must not be required for AYAT's core voice, desktop or local-server startup. Backend: create a device/entity discovery adapter that talks to Home Assistant through its authenticated API; use MQTT only through an explicitly configured broker and topic allowlist; add device registry, room/group model, capability schema, state freshness, online/offline, command acknowledgement, timeout, rate limit, command idempotency and audit. Prefer local network operation; do not expose Home Assistant, MQTT or AYAT control endpoints directly to the public internet. Support an integration profile for lights, switches, media players, sensors, climate and scenes only where the device reports the capability. Do not infer unsupported device features. Frontend: add an optional Home/Devices screen with rooms, device tiles, current state, last-seen timestamp, manual controls, routines, permission scopes, connection status and emergency disable. Distinguish observed device state from command accepted; show stale state and failed acknowledgement. Agent steps: inspect the existing `SMART_HOME_ARCHITECTURE.md` and `SMART_HOME_SECURITY.md` before designing; check whether the current AYAT repository already has device models, MQTT clients or home integrations; reuse rather than duplicate. Start in read-only discovery mode; then allow low-risk controls such as a light toggle after explicit grant; use an approval dialog for locks, doors, alarms, garage doors, heaters, ovens, pumps or any safety-critical device. Never unlock a door, disable an alarm or operate a hazardous appliance solely from an ambiguous voice command. Add per-device allowlist, device-group policy and physical fallback guidance. Test broker loss, stale state, duplicate commands, retained MQTT messages, replay, credential expiry, network partition, malicious topic, device reconnect, wrong room and voice false activation from television audio. Maintain separate Home Assistant and MQTT credentials in the OS secret vault; never store tokens in project JSON or logs. Tools: Home Assistant Core https://github.com/home-assistant/core (Apache-2.0); Eclipse Mosquitto https://github.com/eclipse-mosquitto/mosquitto (EPL-2.0 OR EDL-1.0/BSD-3-Clause); Matter protocol references https://csa-iot.org/all-solutions/matter/ ; ESPHome https://github.com/esphome/esphome (verify current license and target-device support before adoption). Exit: integration is optional, local-first, read-only by default, per-device permissioned, tested against real devices and fully revocable.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.

## Phase 92 — AI Coding-Agent Workforce, AYAT Skill Library and Build-Time Intelligence

Build the development workforce that helps Claude Code, Cursor, Antigravity, Codex or another authorized coding agent improve AYAT consistently. This is a build-time engineering system; it must not create a second runtime brain inside the shipped AYAT application. Backend/repository layer: maintain a versioned, project-local agent instruction set (`AGENTS.md` and the relevant tool-specific handoff files), phase ledger, architecture decision records, task graph, ownership/lock table, tool inventory, skill manifest, test evidence and release checklist. Add a skill selector that chooses a small number of relevant skills based on task type; do not inject every skill into every context. Create specialist agent roles for architecture/repository onboarding, Python backend, Qt desktop, React/dashboard, voice/audio, model/provider integrations, MCP/tools, computer use, visual effects, QA/performance, security/license and release/docs. Each role receives explicit allowed paths, expected artifacts, test commands, forbidden actions, stop conditions and handoff format. Frontend: add a developer-only Workforce view in the AYAT development dashboard (not necessarily the end-user companion UI) to show agents, tasks, files owned, branch/worktree, tool activity, test evidence, conflicts, costs/limits and current Auto Mode/session status when the host coding tool exposes that information. Never claim to control Claude Code Auto Mode from AYAT unless a supported API actually does so. Agent steps: inspect current agent/tool versions and project setup; evaluate skill repositories individually; install only compatible skills into a project-scoped location; preserve existing user/global skills; pin versions/commits; review scripts and dependencies before execution; test each skill on a disposable fixture; and maintain rollback. Use test-first workflow, plan before broad changes, debug from failing reproduction, review diffs, and have a lead agent perform integration. Recommended sources: Superpowers https://github.com/obra/superpowers (MIT; its repo currently provides plugin directories for several coding agents); Anthropic Agent Skills https://github.com/anthropics/skills (reference collection; many included skills use Apache-2.0, verify each folder); wshobson/agents https://github.com/wshobson/agents (evaluate license, maintenance, skill overlap and individual agent scripts before use); OpenHands https://github.com/All-Hands-AI/OpenHands ; Aider https://github.com/Aider-AI/aider ; Continue https://github.com/continuedev/continue ; MCP Python SDK https://github.com/modelcontextprotocol/python-sdk. Required custom AYAT skills: `ayat-repository-onboarding`, `ayat-architecture-guardian`, `ayat-backend-engineering`, `ayat-qt-desktop-engineering`, `ayat-react-dashboard-engineering`, `ayat-voice-audio-intelligence`, `ayat-hinglish-urdu-language-qa`, `ayat-llm-provider-router`, `ayat-api-key-diagnostics`, `ayat-memory-privacy`, `ayat-mcp-skill-review`, `ayat-computer-use-safety`, `ayat-animation-vxe`, `ayat-windows-packaging`, `ayat-backup-disaster-recovery`, `ayat-auto-repair-governance`, `ayat-daily-research-evaluator`, `ayat-release-security-review`, `ayat-qa-acceptance`. Every skill must include purpose, trigger conditions, required context, step-by-step procedure, allowed/forbidden operations, expected files, validation commands, failure recovery, security notes, examples and an evaluation fixture. Add skill-behavior tests so a skill is judged by the result, not merely whether the instruction file exists. Tests: simultaneous-agent file conflict, wrong skill selected, outdated skill version, malicious skill script, missing tool, agent crash, interrupted handoff, context compaction, current Claude process protection and no global-skill overwrite. Exit: each agent can onboard, inspect, implement, test, report and hand off without duplicating architecture or interrupting live work; skills are versioned, evaluated, scoped and reversible.

**Exit status rule:** mark complete only after backend, frontend, settings, permissions, integration, failure tests, security/license review and documentation are all verified.


# PART IV — SYSTEM-LEVEL IMPLEMENTATION BLUEPRINT

## A. Shared service layout (adapt to existing repo; do not force a rewrite)
- `core/orchestrator`: session, turn state, plan, policy and cancellation.
- `providers/`: adapters for LLM, STT, TTS, VAD, wake word, embeddings and vision; registry advertises capabilities.
- `audio/` or current audio owner: AudioDeviceManager, capture graph, ring buffer, resampling, AEC/noise filtering, playback queue and interruption.
- `memory/`: consent, source, retrieval, lifecycle, export and deletion.
- `tools/` and MCP registry: manifest validation, scopes, sandbox, timeout, idempotency, cancellation and audit.
- `agents/`: role manifests, task queue, worktree/file ownership, message/handoff contract and budgets.
- `integrations/`: official OAuth/API adapters with independent credential references and scopes.
- `tasks/` and workflows: persistent task state, schedules, approval, retries and recovery.
- `dashboard/` or existing frontend: screens, typed API client, WebSocket/event store and visual experience state.
- `ops/`: health probes, logs, metrics, backup, updater, repair supervisor and diagnostics.
- `config/`: schema-versioned config and secret references only.

## B. Provider router and API credential architecture
- Build one provider catalogue; do not store raw keys in YAML/JSON/SQLite/Git. Use Windows Credential Manager/DPAPI or a reviewed keyring.
- Keys are write-only in UI. Test result includes provider/model identifier, timestamp, latency, status code class, quota/cost link, capability checks and sanitized error. Never include Authorization header or key suffix.
- A valid key is not enough: test model exists, user has access, selected modality works, locale is supported, streaming works and cancellation works.
- Cost/usage counters must distinguish exact provider data from estimates. If provider does not expose quota, show “not available” and link to billing console.
- Add daily/monthly user caps where possible; if spend cannot be bounded, require manual opt-in for the provider.
- OmniRoute may be an optional routing gateway; it does not create unlimited credits or remove upstream limits. Review routing and privacy before sending traffic through it.

## C. Voice stack and real test sequence
- VAD: preserve current Silero integration and energy fallback; confirm sample rate, frame length, model state, model file checksum, thread safety and model cache.
- STT: compare faster-whisper/whisper.cpp or configured APIs on a consented Hinglish/Urdu test corpus; compare quality and latency at Lite/Standard profiles.
- TTS: preserve VEXYL and providers already implemented; validate Piper Aegis Urdu model separately from Piper engine license; provide voice preview and pronunciation controls.
- Wake word: separate wake phrase detection from VAD and STT. False activation from media/TV audio must be tested.
- Noise control: optional RNNoise/AEC and microphone beam/noise settings after hardware test; don't introduce a latency-heavy filter by default.
- True barge-in: mic monitored during TTS through a shared stream; VAD smoothing; confirm user onset; cancel generation and playback; flush buffers; ignore late chunks; preserve session; capture complete new utterance; one response only.
- Voice state transitions: IDLE → LISTENING → THINKING → SPEAKING → INTERRUPTING → LISTENING. Include RECOVERING and ERROR.
- Record latency for capture, VAD onset, STT final, LLM first token, TTS first audio, final playback and barge-in stop. 0.16 ms VAD frame benchmark is not end-to-end latency.

## D. Local-first and no-Ollama operation
- Application startup must not require Ollama, model weights, GPU, Docker, Redis, cloud account or API key.
- First-run scan recommends Lite/Standard/High. Lite profile keeps text UI, local persistence, device management, VAD if available, local rules and user-configured cloud; no forced local LLM.
- Ollama is optional. llama.cpp can be a separate optional local runtime. A model only downloads after fit and license review and user approval.
- Offline mode must explain which capabilities are local and what is unavailable. Never fabricate a cloud-like answer from no model.
- Keep media and UI usable if model server is down. Provide local diagnostics and configuration screens without an AI key.

## E. TV / media and display behavior
- TV mode uses an independent full-screen window or display surface, not a hijack of the whole app. Let the user choose display and audio output.
- Use official YouTube player or normal browser; if embed blocked, open standard browser. Do not bypass DRM, ads, paywalls or content protection.
- Local media may use libmpv/MPV; if IPC is used, create a private process-owned local pipe/socket with restrictive ACL, never a LAN/WAN listener.
- While media plays, voice system should offer playback-only, push-to-talk, headset mode or echo-cancelled barge-in; never confuse TV dialogue with the user without confidence and configured mode.

## F. Daily improvement and tool discovery scoring
Each discovered candidate needs: exact URL, maintainer/release status, license, last meaningful maintenance, open issues/security advisories, dependency count/size, Python/Node/Windows compatibility, model weight license, RAM/VRAM/CPU, privacy and network behavior, current AYAT overlap, measurable benchmark, migration effort and rollback. Stars are not enough. Compare with current implementation and never install all candidates.

## G. Required backup inventory and restore drill
- Include data database, preferences, persona, prompts, memory, workflows, task history, user notes/projects, asset metadata and skills manifests.
- Do not include raw API keys; provide key re-link and account re-auth checklist.
- Encrypt snapshots; keep password outside the backup drive; check integrity; restore into staging; compare row/file counts; test app startup; only then report a verified restore.
- Retention pruning only after most recent snapshot and restore verification.

## H. Windows EXE and local server details
- Keep existing Qt/Python stack if current. Use pyside6-deploy/Nuitka or PyInstaller after packaging analysis. Do not migrate to another framework merely to make an EXE.
- Bundle app code/runtime/assets; treat model downloads as optional post-install downloads with checksum, size and license notice.
- Local server listens on loopback by default, has session authentication, strict CORS, CSRF protection where relevant and no debug mode in release. Remote pairing is separate and opt-in.
- Installer offers per-user install, startup shortcut opt-in, data path, update channel and uninstall data retention selection.
- Auto-update checks signature, hash, version compatibility, backup, migration, health and rollback. Signing key never ships in client.

## I. Required integrations and actual platform limits
- Gmail and Google Calendar: official OAuth/API, distinct read/draft/write/send scopes, quota handling and explicit send/invite confirmation.
- WhatsApp: prefer WhatsApp Business Cloud API; account type, business eligibility, templates, pricing and messaging policies apply. Do not promise unrestricted personal WhatsApp control.
- Telegram: official Bot API for bot workflows; this does not mean AYAT can operate an arbitrary personal account with every capability.
- GitHub: official app/OAuth scopes, branch status, PR creation and webhooks. Do not push main without approval.
- Phone push: self-hosted ntfy/Gotify or another approved route. Remote API access requires trusted pairing and revocation.

## J. Suggested free/open-source tool selection and license rules
Core: Python, FastAPI, Pydantic, SQLAlchemy/Alembic, SQLite, pytest.
LLM: Ollama optional, llama.cpp optional, LiteLLM adapter/router, LangGraph only if useful.
Voice: Silero VAD, faster-whisper/whisper.cpp, Piper (engine + model license separately), VEXYL, openWakeWord, sounddevice, optional RNNoise.
Visual: existing Qt/React stack, Three.js, React Three Fiber, Drei, Motion, GSAP, PixiJS, TalkingHead, three-vrm and selected phase-viz effects.
Agents: Superpowers, wshobson/agents, Anthropic skills, OpenHands, Aider, Continue.
Automation: native async + APScheduler; add n8n/Celery/Redis only when needed and review license/operational footprint.
Computer use: Playwright, pywinauto, OpenCV, MediaPipe, OCR only for defined features.
Ops: psutil, OpenTelemetry, pytest, Hypothesis, Bandit, pip-audit, Semgrep, OSV scanner.
Backup: restic. Packaging: PySide6 deploy/Nuitka or PyInstaller.

## K. Professional Animation, Audio-Reactive UI and Visual Resource Catalog

AYAT must feel like a polished personal AI command environment, not a static admin template. The visual system must remain lightweight, purposeful and event-driven. First inspect the existing Qt and React surfaces; do not port a web-only animation stack into the Qt desktop shell without an architecture decision. For the React surface, use the smallest coherent set of render/animation libraries. For Qt, retain native Qt animations/transforms where they already work and share semantic states through the backend event contract.

**Core candidates and intended use**
- Three.js https://github.com/mrdoob/three.js — core 3D scene rendering; use only for screens that gain real value from 3D.
- React Three Fiber https://github.com/pmndrs/react-three-fiber — React renderer for Three.js; pair compatible major versions of React and R3F.
- Drei https://github.com/pmndrs/drei — reusable R3F helpers; verify version compatibility with the current R3F release.
- PixiJS https://github.com/pixijs/pixijs — 2D/WebGL/WebGPU rendering for efficient HUD, particles and effects; avoid adding it when Canvas/Qt can do the job.
- Motion https://github.com/motiondivision/motion — general UI transitions and layout motion; MIT core library; premium Motion+ content/APIs are separate.
- Motion Primitives https://github.com/ibelick/motion-primitives — customizable UI motion components; MIT, but currently described as beta, so pin and regression-test components.
- Magic UI https://github.com/magicuidesign/magicui — copy-in animated React components; repository reports MIT; review each copied component, dependencies, assets and version.
- phase-viz https://github.com/7g3n/phase-viz — audio-reactive React/Three/Web Audio engine with wave, particle, image effects and local export; MIT; use as a reference or isolated visual module, not as a second application shell.
- postprocessing https://github.com/pmndrs/postprocessing — Three.js effects (bloom, vignette, scanlines, distortion and related passes); Zlib license, preserve notices and keep an effects budget.
- TalkingHead https://github.com/met4citizen/TalkingHead — talking-head/voice-synced avatar reference; validate supported avatar formats, performance and dependency/license details.
- three-vrm https://github.com/pixiv/three-vrm — VRM avatar support; use only if AYAT adopts a VRM asset pipeline and checks avatar/asset rights.
- Lottie Web https://github.com/airbnb/lottie-web — vector animation playback; MIT runtime; separately verify each Lottie animation's creator and redistribution rights.
- react-globe.gl https://github.com/vasturiano/react-globe.gl — optional globe/map-style visual for a real geographic feature, never as decorative dashboard noise.
- react-force-graph https://github.com/vasturiano/react-force-graph — 2D/3D graph visual for actual memory/project/agent relationships; MIT.
- Shader Park https://github.com/shader-park/shader-park-core — procedural shader experiments; inspect its current license/API and isolate it behind an optional renderer.
- Lamina https://github.com/pmndrs/lamina — layered Three.js shader reference; MIT but archived on 22 June 2025, so do not select it as a new maintained dependency without a justified fork/maintenance plan.
- Sylenia Audio Visualizer https://github.com/Sylenia/Audio-Visualizer — useful visual reference for a reactive orb, shader deformation, particles, HUD telemetry and FPS-based quality scaling. Its README says “Add your preferred license here”; therefore do not copy code, bundled assets, sounds, fonts or textures unless the owner supplies a license/permission. Recreate the desired interaction from first principles or use a clearly licensed alternative.
- React Bits https://github.com/DavidHDev/react-bits — large component reference; its current license includes MIT + Commons Clause restrictions, so review terms before copying or redistributing components/tools/assets.
- GSAP https://github.com/greensock/GSAP — powerful animation toolkit; inspect current license and applicable usage terms for the actual version before adding it as a dependency. Prefer the already selected Motion library when it covers the requirement.
- Rive https://github.com/rive-app/rive-wasm — interactive vector animation runtime; separately review runtime licensing and the terms for the editor, files and assets before adoption.
- Cobe https://github.com/shuding/cobe — small globe visualization candidate; verify current repository license and rendering budget before selection.

**Implementation rules**
1. Create one Visual Experience Engine (VXE) registry for `idle`, `listening`, `thinking`, `speaking`, `interrupted`, `executing`, `completed`, `error`, `offline` and `reconnecting` states. Every animation subscribes to this state/event model.
2. Implement multiple presentation layouts (for example compact orb, full avatar, command/HUD and minimal mode) as selectable views over one runtime state—not separate brains or event systems.
3. Audio-reactive visuals consume an approved audio-analysis stream (RMS, frequency bands, onset, viseme timing if available); never store or expose raw microphone audio just to drive effects.
4. Include FPS and memory budgets; adapt particle count, geometry, postprocessing, resolution and update rate. Pause hidden/inactive views and respect reduced motion.
5. Do not run Three.js, PixiJS, Lottie, Rive, GSAP and Motion all at once. Choose a minimal compatible stack based on the current frontend and test bundle size, CPU/GPU, memory and frame time.
6. Track every external model, avatar, font, sound, texture, video, shader and animation asset in a license/provenance ledger. A permissive code license does not grant rights to demo media or assets.
7. Provide a static/2D fallback when WebGL/GPU is absent; the AI, voice and controls must still work.
8. Add visual regression tests for all states, responsive widths, window resizing, multi-display/full-screen transitions, reduced motion and low-FPS fallback.

## L. Build-Time Agent Skills and Engineering Tools: Selection Rules

Recommended minimal starting set: (1) Superpowers for structured brainstorming, planning, TDD, debugging and code review; (2) project-local AYAT skills listed in Phase 92; (3) official Agent Skills examples for authoring well-scoped skill folders; (4) one complementary coding assistant/runtime such as Aider, Continue or OpenHands only when it adds a capability missing from the current Claude Code workflow. Do not install all frameworks simultaneously. Skills should improve the current coding agent, not replace the project architecture or take over the running session.

- Superpowers https://github.com/obra/superpowers — MIT; evaluate the plugin integration for the actual installed Claude Code version and install project-scoped when possible.
- Anthropic Skills https://github.com/anthropics/skills — official Agent Skills examples; the repository says many included skills are Apache-2.0, but verify each skill folder and its embedded assets/scripts.
- wshobson/agents https://github.com/wshobson/agents — large agent/prompt library; inspect every role, script, dependency and license; selectively adopt, never mass-install.
- OpenHands https://github.com/All-Hands-AI/OpenHands — open developer agent environment; treat as a separate sandboxed execution system, not a required AYAT runtime.
- Aider https://github.com/Aider-AI/aider — terminal pair-programming option; use only if needed and configure its provider/cost and Git safety.
- Continue https://github.com/continuedev/continue — code-assistant option; evaluate current extension/runtime licensing and its model/provider support.
- MCP Python SDK https://github.com/modelcontextprotocol/python-sdk — standard protocol SDK; MCP servers remain subject to tool-level permission checks and schema validation.

Install and update rule: inspect repository status, verify license and version, download to a temporary location, scan scripts/dependencies, run behavior checks in a disposable fixture, install to a project-scoped path, record commit/hash, and keep rollback. Do not change global user configuration, change Auto Mode, restart a live session, or overwrite existing skills to make a plugin activate.


# PART V — RESOURCE, SKILLS AND DELIVERY ACCEPTANCE
- [ ] Fresh supported Windows install and launch succeeds with no Ollama installed.
- [ ] Hardware profile and Lite mode work on target machine.
- [ ] Settings can store/test/replace/delete provider secrets without exposing them.
- [ ] At least one available LLM route is configured and correctly reported; offline/empty-key behavior is clear.
- [ ] STT/TTS provider tests work; Hinglish/Urdu language test corpus is reviewed.
- [ ] Silero VAD works with fallback; voice settings expose thresholds and mode.
- [ ] True barge-in stops TTS playback and captures user's complete new turn on actual mic/speaker.
- [ ] Avatar/UI states follow real events and stop speaking motion when interrupted.
- [ ] Every visible tool/skill/MCP control has real implementation or is explicitly disabled/planned.
- [ ] Gmail/Calendar, WhatsApp Business, Telegram bot and GitHub show correct API scopes/limits.
- [ ] Browser/desktop actions are previewed, permissioned, verified and stoppable.
- [ ] TV mode opens fullscreen on chosen display and plays official YouTube/browser media; local media works.
- [ ] Phone pairing and notification test pass; revocation removes access.
- [ ] Backup integrity and restore drill pass; secrets are not in backup.
- [ ] Auto-repair is bounded and tested; auto-update verifies signature/hash and can rollback.
- [ ] Daily research only creates source-backed proposals; no unapproved installation or production edits.
- [ ] All critical tests/builds/CI/security/license checks pass; remaining limitations clearly shown.
- [ ] User approves release; no automatic push to main or deployment.

# PART VI — MASTER DIRECTIVE TO CODING AGENTS
You are the implementation lead for the existing AYAT repository. This is not a request to build a disconnected demo or start a replacement project. Inspect the actual active branch, worktree, running processes, repository instructions, project Bible, requirements ledger, current skills, architecture and tests first. Preserve user changes and all running Claude Code work; do not interrupt/restart terminal sessions or change Auto Mode.

Create a repository-specific architecture map, phase/gap matrix and dependency plan. Implement phases incrementally and add phases when new gaps are discovered. Use isolated branches/worktrees and explicit file ownership. Each phase requires backend/data, frontend, config, permission, event, telemetry, tests, docs and rollback. Maintain one brain, one memory policy, one tool registry, one event schema and one voice state machine.

Free/open-source/local-first is default. Verify every code/model/voice/dataset license and hosted-service term. If a tool fails, diagnose, compare next-best alternatives and implement/test a compatible fallback behind the same adapter. Do not claim unlimited tokens, zero errors, or a feature works without evidence.

Preserve Hinglish and Urdu as the only spoken language modes. Implement full voice modes and real barge-in. Add provider/key diagnostics to settings without ever exposing keys. GPT Live is paid API use; Gemini free tier is limited and has a data-use disclosure; both are optional. AYAT starts without Ollama. Add TV/media, paired phone notifications, official integrations, encrypted backup, safe repair, daily research, signed update and Windows EXE.

Grant broad implementation permissions inside isolated repository and tests. Explicit user approval remains required for sending messages/email, purchases/payments/refunds, delete, account scope expansion, admin/system changes, public posting, production deployment/release and other irreversible/high-impact actions. Never expose secrets, bypass authentication or implement hidden surveillance.

For every phase provide changed files, architecture decisions, tools/licenses, tests, real hardware vs simulated evidence, performance, security review, limitations, rollback and next step. A phase is complete only when integrated, built, tested, run, verified, documented and recoverable. Final delivery is an installable Windows release candidate with a real dashboard and no fake/demo controls, plus verified restore/update/rollback evidence.