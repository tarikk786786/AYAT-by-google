# AYAT — Master System Architecture & Capability Matrix

**Project:** AYAT Personal AI Companion & Digital Operating Environment  
**Target:** Windows 10/11 (Mode A Primary), Web Control Console & Paired Mobile Companion (Mode B/C)  
**Core Rule:** **ONE AYAT IDENTITY + ONE UNIFIED BRAIN + SHARED MEMORY + SHARED CONTEXT + UNIFIED TOOL REGISTRY + CENTRAL CONTROL PLANE**  
**Cost Policy:** Strictly **$0** (zero paid APIs, zero paid subscriptions, local-first fallback).  
**Spoken Language Policy:** Spoken STT/TTS is strictly restricted to **Hinglish** and **Urdu** (written UI/chat supports English, Hinglish, Urdu `Noto Nastaliq Urdu`, and Arabic `Noto Naskh Arabic` with `<bdi>` RTL isolation).

---

## 1. Current vs. Target Architecture

### 1.1 Existing Architecture (Before Repair)
```text
[React 19 Studio UI (26 Screens)]
   │  REST (/api/*) + WS (/api/gateway/ws) + Duplicate unconditional SSE (/api/gateway/events)
   ▼
[Express Gateway (server.ts, Port 3000)]
   ├─► /api/providers/infer ──(BYPASSED Python Brain/ControlPlane/Quotas!)──► External/Local LLMs
   ├─► /api/approvals/:id/decide (missing POST /api/approvals; no task unblocking)
   └─► PersistentPythonRuntime (stdio NDJSON bridge -> daemon.py / bridge_cli.py)
           ▼
     [Python 3.11+ Core (ayat_runtime/)]
       ├─ SQLite WAL v6 + Unicode61 FTS5 (buggy adjacent-phrase query on multi-word search)
       ├─ PermissionEngine (volatile in-memory HMAC key & overrides; lost on restart)
       ├─ AyatBrainOrchestrator (no threading.Event cancellation propagation)
       ├─ ToolRegistry (no central ControlPlane budget/kill-switch gate; unbounded cache)
       ├─ TrueBargeInController (Hinglish & Urdu lock)
       └─ desktop_qt.py (blind sleep(0.8), hardcoded :3000, missing graceful shutdown)
```

### 1.2 Target Unified Control Plane & Single-Brain Architecture
```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Interfaces: React 19 Studio (26 Screens) │ PySide6 Windows HUD │ Mobile Relay │
└───────────────────────────────────┬──────────────────────────┬────────────────┘
                                    │ WS Primary + SSE Fallback│ FastAPI ASGI
                                    ▼                          ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│ Express Full-Stack Gateway (server.ts, Port 3000) + Node OS Metrics           │
│ • Zero bypasses: /api/providers/infer & /api/chat authorize via ControlPlane  │
│ • Request-scoped AbortSignal propagation -> NDJSON cancel frame               │
│ • Persistent SQLite Approvals CRUD + Owner Scrypt Vault Bearer Auth           │
└───────────────────────────────────┬───────────────────────────────────────────┘
                                    │ Persistent NDJSON Daemon (daemon.py)
                                    ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│ Authoritative Python Core (ayat_runtime/)                                     │
│                                                                               │
│  ┌───────────────────── CENTRAL CONTROL PLANE (control_plane.py) ───────────┐ │
│  │ • 4 Autonomy Modes: MANUAL │ ASSISTED │ SUPERVISED │ AUTONOMOUS          │ │
│  │ • Execution Budgets: session LLM calls, daily tokens, timeout, max tasks │ │
│  │ • Persistent Policies (control_policies) + Domain/Workspace Boundaries   │ │
│  │ • Persistent Server HMAC Signing Key (_internal.approval_hmac_key)       │ │
│  │ • Unified Kill Switch (cancels inference, locks computer use, pauses     │ │
│  │   TaskWorker) + Explicit ApprovalToken gate on high-impact actions       │ │
│  └────────────┬──────────────────────┬───────────────────────┬──────────────┘ │
│               ▼                      ▼                       ▼                │
│  ┌─────────────────────┐ ┌─────────────────────┐ ┌──────────────────────────┐ │
│  │ Unified Brain       │ │ Shared Memory       │ │ Unified Tool & MCP       │ │
│  │ (AyatBrainOrch.)    │ │ (MemoryService)     │ │ Registry (ToolRegistry)  │ │
│  │ • Multi-provider    │ │ • Tokenized FTS5    │ │ • Schema + Platform +    │ │
│  │ • Cancel Event poll │ │ • Secret Redaction  │ │   Audit + Bounded Cache  │ │
│  └─────────┬───────────┘ └──────────┬──────────┘ └────────────┬─────────────┘ │
│            └────────────────────────┴─────────────────────────┘               │
│                                     ▼                                         │
│  ┌──────────────────────────────────────────────────────────────────────────┐ │
│  │ SQLite WAL Schema v7 + Unicode61 FTS5 + SHA-256 Hot Backups + Audit Log  │ │
│  └──────────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Existing vs. Target Component Mapping

| Subsystem | Existing Module(s) | Action | Target Enhancement |
|---|---|---|---|
| **Database** | `ayat_runtime/ayat/db/database.py` (v6) | **Improve** | Upgrade to **Schema v7** (`control_policies`, `execution_budgets`, `control_checkpoints`) with pre-migration hot backup |
| **Control Plane & Auth** | `ayat_runtime/ayat/security/permissions.py` | **Improve + Build** | Add `ayat_runtime/ayat/security/control_plane.py`; persist HMAC key & policy overrides in SQLite; 4 autonomy modes; budgets; kill switch |
| **Unified Brain & LLM Router** | `ayat/brain/orchestrator.py`, `llm_router.py` | **Improve** | Propagate `threading.Event` cancellation across failover loops & streaming; enforce Control Plane budgets & record real token usage |
| **Memory** | `ayat/memory/service.py` | **Improve** | Fix multi-word Unicode61 FTS5 search (`"tok1" "tok2"` + `OR`/per-token `LIKE` fallback); retain secret redaction & provenance |
| **Tools & MCP** | `ayat/tools/registry.py`, `ayat/phases/capabilities.py` | **Improve** | Enforce `control_plane.authorize_execution`, bound idempotency cache (`OrderedDict`), expose platform/tier/audit capability metadata |
| **Task Worker & Computer** | `ayat/automation/task_worker.py`, `computer_use.py` | **Improve** | Synchronize emergency lock, `pause_all_active_tasks()`, and approval-based `waiting_permission` task unblocking |
| **Desktop & FastAPI** | `desktop_qt.py`, `ayat/api/app.py` | **Improve** | `/health` readiness polling, programmatic `QPixmap` tray icon, hide-to-tray, graceful `uvicorn` shutdown, full Control Plane parity routes |
| **Express Gateway** | `server.ts`, `src/server/pythonRuntime.ts` | **Improve** | Wire `/api/providers/infer` to Control Plane; add `AbortSignal` cancel frames; add `POST /api/approvals`, `/api/control-plane/*`, `PATCH /api/voice/config`; prune rate bucket |
| **Studio UI** | `src/App.tsx`, `src/screens/*`, `src/lib/*` | **Improve** | Upgrade `PermissionsSecurityScreen` to Control Plane & Autonomy Center, fix silent catches, WS-primary + SSE fallback, live pairing/diagnostics/VAD persistence |

---

## 3. GitHub & OSS Adaptation Matrix (Strict `$0` & License Verification)

Classification: **A** Integrate directly · **B** Reuse selected design patterns · **C** Implement equivalent natively · **D** Optional external self-hosted service · **E** Reject (cost, license conflict, security, duplication).

| Candidate Project | License | Status / Notes | Class | Rationale in AYAT |
|---|---|---|---|---|
| **Hermes Agent** (`NousResearch/hermes-agent`) | MIT | Active | **B** | Reuse skill registry & structured tool verification contracts inside `ToolRegistry` without replacing `AyatBrainOrchestrator`. |
| **LangGraph** (`langchain-ai/langgraph`) | MIT | Active | **B** | Reuse explicit stateful checkpoint/interrupt graph semantics in `PersistentTaskWorker` + `@xyflow/react` visualizer. |
| **Letta** (`letta-ai/letta`) | Apache-2.0 | Active | **B** | Adopt core/archival/episodic memory separation inside SQLite WAL + Unicode61 FTS5 (`MemoryService`). |
| **OpenClaw / AutoGen / CrewAI / Agno** | MIT / Apache-2.0 | Active | **E** | Rejected as runtime engines to prevent competing orchestrators ("split-brain"). |
| **LiteLLM** (`BerriAI/litellm`) | MIT | Active | **B** | Model routing normalization concepts mirrored natively in `LLMRouter` + `server.ts` failover without heavy proxy overhead. |
| **Ollama** (`ollama/ollama`) / `llama.cpp` | MIT | Active | **D** | Zero-cost local inference provider auto-discovered on `127.0.0.1:11434`. |
| **vLLM** (`vllm-project/vllm`) | Apache-2.0 | Active | **D** | Optional GPU server mode only; never assumed for baseline Windows hardware. |
| **OpenHands / SWE-agent / Aider / Continue** | MIT / Apache-2.0 | Active | **B** | Self-engineering diff-propose -> test -> human-approve workflow in `ayat/evolve/evolution_engine.py`. |
| **Playwright** (`microsoft/playwright`) | Apache-2.0 | Active | **A** | Primary browser automation & automated headless UI verification engine. |
| **pywinauto** (`pywinauto/pywinauto`) | BSD-3-Clause | Active | **A** | Optional Mode A Windows native UIA control (guarded by `ApprovalToken` + `emergency_stop`). |
| **Browser Use / UI-TARS / Skyvern / Stagehand / OpenAdapt** | MIT / AGPL / varies | Active | **B / E** | Study UIA/DOM element grounding patterns; avoid AGPL/heavy redundant agent loops. |
| **Open Interpreter** (`OpenInterpreter/open-interpreter`) | AGPL-3.0 | Active | **E** | AGPL-3.0 copyleft & unsandboxed execution model unsuitable for embedded core; native sandboxed `SandboxExecutor` used instead. |
| **Pipecat** (`pipecat-ai/pipecat`) | BSD-2-Clause | Active | **B** | Full-duplex interruption & turn-taking state machine patterns mirrored in `TrueBargeInController`. |
| **faster-whisper** (`SYSTRAN/faster-whisper`) | MIT | Active | **A** | Optional local Hinglish/Urdu CTranslate2 STT runtime. |
| **Silero VAD** (`snakers4/silero-vad`) | MIT | Active | **A** | Optional local VAD model; parameter contract validated in `VoiceLabScreen` & daemon. |
| **openWakeWord** (`dscripka/openWakeWord`) | Apache-2.0 | Active | **A** | Optional local wake-word listener (`"AYAT"`). |
| **Kokoro** (`hexgrad/kokoro`) | Apache-2.0 | Active | **D** | Evaluate pronunciation before enabling for Hinglish/Urdu; keep Piper `ur_PK` (MIT) primary local Urdu TTS. |
| **Open Policy Agent (OPA)** | Apache-2.0 | Active | **C** | Native deterministic Python `AyatControlPlane` enforces autonomy modes, per-tool/agent policies, domains & budgets with zero extra Go daemon RAM. |
| **Temporal** (`temporalio/temporal`) | MIT | Active | **C** | SQLite-backed `PersistentTaskWorker` + `control_checkpoints` provides durable crash recovery without Docker/Cassandra/Postgres cluster weight. |
| **Infisical** (`Infisical/infisical`) | MIT (EE restricted) | Active | **C / D** | Built-in encrypted/OS-keyring secret store + scrypt vault; Infisical remains optional external integration. |
| **Keycloak** (`keycloak/keycloak`) | Apache-2.0 | Active | **E / D** | Overkill JVM footprint for single-owner desktop OS; built-in scrypt owner session & paired device challenge replace it locally. |
| **OpenTelemetry** (`opentelemetry-collector`) | Apache-2.0 | Active | **B** | `CanonicalEventEnvelope` emits `correlationId`, `sessionId`, `taskId`, timestamps, and outcomes into SQLite `audit_events` + WS/SSE stream. |
| **SearXNG / Crawl4AI / RAGFlow / Unstructured** | AGPL / Apache-2.0 | Active | **D** | Optional self-hosted external services (never required for baseline startup). |
| **Mem0 / Qdrant / Chroma / Graphiti** | Apache-2.0 | Active | **B / D** | Single SQLite WAL+FTS5 store handles baseline personal/episodic/project memory cleanly without duplicate DBs. |
| **n8n / Windmill** | Sustainable Use / AGPL | Active | **E** | Licensing & duplicated workflow server rejected in favor of native `PersistentTaskWorker` + `schedules`. |
| **Home Assistant / ESPHome** | Apache-2.0 / MIT | Active | **D** | Isolated optional IoT extension modules only. |

---

## 4. Dependency & License Audit (Baseline `$0`)

Every dependency in AYAT is verified for cost and license compatibility:

| Layer | Package / Dependency | License | Cost | Audit Note |
|---|---|---|---|---|
| **Web Frontend** | React 19, Vite 8, Tailwind v4, Zustand, Recharts, XYFlow, Motion, Lucide, `@xterm/xterm`, `@monaco-editor/react`, Three.js | MIT / ISC | `$0` | Clean permissive stack bundled locally. |
| **Node Gateway** | Express, `ws`, `dotenv`, `tsx` | MIT | `$0` | Clean permissive stack; `@google/genai` uses server-side free-tier/user-configured env key with zero-cost local Ollama failover. |
| **Python Core** | Stdlib (`sqlite3`, `hmac`, `hashlib`, `threading`, `asyncio`, `urllib`, `http`) | PSF-2.0 | `$0` | Runs out-of-the-box with zero external paid dependencies. |
| **Python ASGI & HTTP** | `fastapi`, `uvicorn`, `pydantic`, `httpx`, `websockets` | MIT / BSD-3 | `$0` | Permissive stack for standalone Mode A backend. |
| **Windows Desktop HUD** | `PySide6` | **LGPL-3.0** | `$0` | Dynamically linked Qt GUI shell (`desktop_qt.py`); LGPL-3.0 obligates preserving dynamic library replacement / attribution notices. **Not** listed as permissive. |
| **Optional Speech TTS** | `piper-tts` (MIT) / `edge-tts` (**GPL-3.0 / LGPL-3.0** unofficial endpoint) | MIT / **GPL/LGPL** | `$0` | Prefer MIT `piper-tts` (`ur_PK-aegis_female-medium`) for offline distribution; treat `edge-tts` strictly as optional runtime extra with license warning. |
| **Optional Automation** | `playwright` (Apache-2.0), `pywinauto` (BSD-3), `pyautogui` (BSD-3) | Permissive | `$0` | Sandboxed behind `AyatControlPlane` & `ApprovalToken`. |

---

## 5. Complete Capabilities 1–300 Consolidation Map

All 300 capabilities map onto one cohesive architecture rather than disconnected tools:

- **1–18 & 141–160 (Unified Brain, Reasoning, Model Routing & Learning):** `AyatBrainOrchestrator`, `LLMRouter` (capability registry, latency benchmarking, failover, cancellation), `PersistentTaskWorker` checkpoints, and `ArchitectureMap` + `EvolutionEngine`.
- **19–24, 161–180 & Control Layer (Control Plane, Policies, Security & Recovery):** `AyatControlPlane` (`manual` / `assisted` / `supervised` / `autonomous` modes, per-tool/agent policies, workspace & domain bounds, execution budgets, emergency kill switch, pause/resume), `PermissionEngine` (persisted server HMAC `ApprovalToken`), `BackupManager` (hot SQLite backup + SHA-256 + staging verify), `Supervisor` diagnostics/repair.
- **25–36, 91–100 & 181–200 (Voice, Emotion, Avatar & Companion UX):** `TrueBargeInController` (Hinglish & Urdu lock), Silero VAD parameter validation, `SpeechAdapters` (Piper/Whisper/openWakeWord/Sarvam), `VxeCore3D` state-bound 3D neural core, RTL `BidiText`, 26 connected Studio screens.
- **37–45, 101–140 (Computer, Browser, Files & Productivity):** `ComputerControlService` + `SandboxExecutor` (workspace-confined, approval-gated), official OAuth/REST connectors (`gmail`, `google_calendar`, `github`, `notion`), `PairedDevice` SQLite Mode B relay pairing.
- **46–75, 201–240 (Self-Engineering, Research & Multi-Agent Coordination):** `EvolutionEngine` (`OBSERVE -> ANALYZE -> PROPOSE -> PLAN -> REVIEW -> IMPLEMENT -> TEST -> VALIDATE -> REPORT -> APPROVE -> MERGE`), `ResearchCenter` via Control-Plane-governed inference, `agent_runs` specialization & verification.
- **76–90, 261–300 (Memory, Context, Timeline & Personal OS):** `MemoryService` (tokenized Unicode61 FTS5 + provenance + redaction + duplicate/contradiction checks), `schedules` + `tasks`, `audit_events` canonical timeline.
- **241–260 (Physical & IoT Extensions):** Kept isolated as optional Mode A / external extensions (`Home Assistant`, `ESPHome`, hardware audio device probe) so core desktop RAM remains lightweight.

---

## 6. Hardware-Aware Deployment Profiles

| Profile | Target Hardware | Active Services | Models & Voice |
|---|---|---|---|
| **Lite (CPU-Only)** | 8 GB RAM Windows Laptop, no dGPU | Express + Python Daemon + SQLite WAL + Studio UI | Cloud Free-Tier Router (Gemini Flash / Groq) + `tiny`/`base` CPU Whisper or Browser Mic + Piper `ur_PK` medium |
| **Standard (Desktop)** | 16 GB RAM, Quad/Octa CPU | + Ollama local (`qwen2.5:7b` / `llama3.2`) + Playwright headless + PySide6 Tray HUD | `faster-whisper` small `int8` + Silero VAD + openWakeWord + Piper/Edge TTS |
| **High (GPU Workstation)** | 32+ GB RAM, NVIDIA 8–24 GB VRAM | + Local CUDA Ollama (`14B–32B`) + Local Vision / Browser Automation + Continuous Self-Engineering Worker | `faster-whisper` medium/large-v3 `float16` + Kokoro/Piper local GPU |

---

## 7. Security Threat Model & Verification Criteria

1. **Zero Bypass Rule:** Every LLM call (`/api/providers/infer`, `/api/chat`, `/api/chat/stream`), tool execution, MCP probe, desktop action, and evolution step checks `AyatControlPlane` budgets, emergency lock, and autonomy rules.
2. **Irreversible / High-Impact Guard:** Even in `autonomous` mode, `delete_data`, `send_email`, `send_message`, `financial_transaction`, `publish`, `apply_update`, `emergency_lock`, and `revoke_device` require a server-HMAC-signed `ApprovalToken` bound to exact action/target.
3. **Secret Hygiene:** `_internal.*` settings (including `_internal.approval_hmac_key` and scrypt owner hash) are stripped from all public `settings.get`, backups/memory exports, logs, and frontend responses.
4. **Acceptance Tests Required:**
   - Python `unittest`: persisted HMAC keys across restarts, 4 autonomy modes, high-impact autonomous block without token, budget exhaustion block & reset, emergency kill switch locking tools/tasks/computer-use + resume, multi-word FTS5 search, task unblocking upon approval, in-flight cancellation via `threading.Event`.
   - TypeScript `node:test` (`tsx --test`): pure Control Plane policy/budget evaluation, voice language/VAD contracts, provider routing, RTL bidi detection.
   - Live Browser Verification (`playwright-cli` on Chromium at `1440x900` & `390x844`): Command Center, Autonomy & Control Plane UI toggles, Approval persistence & execution, Conversation cancellation, Memory store/multi-word search, Voice Lab VAD persistence, Phone Pairing, Updates & Reliability diagnostics, zero uncaught console/page errors.
