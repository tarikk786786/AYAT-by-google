# AYAT — Personal JARVIS System Blueprint

Baseline: **13 December 2026** · Windows-first, local-first personal AI ·
Primary target repository: `github.com/tarikk786786/AYAT-by-google`

> **Status of this document.** This is the requirements baseline from
> `AYAT_Personal_JARVIS_System_Blueprint.pdf` (25 pp.), merged into this
> repository (Mark-LVIII) on 2026-12-13. It is a *specification*, not a
> claim that every capability listed already exists — blueprint §1–2 and
> §17 are explicit about that distinction. What this merge implements,
> what it deliberately does not, and what still needs hardware evidence is
> recorded in [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md). The raw
> extracted text of the PDF is kept beside this file as
> `blueprint_extracted.txt` for traceability.
>
> **One naming note.** The blueprint keeps AYAT as the project name and
> says "do not create a separate project or silently merge DAZY into
> AYAT". This merge honours that by treating Mark-LVIII as the *codebase*
> and AYAT as the *product specification it now implements*: blueprint
> vocabulary (ORIN roles, risk levels, requirement IDs) is used in code
> and docs, while existing Mark-LVIII behaviour, names and threading rules
> (AGENTS.md) are preserved.

---

## 1. Executive summary and product definition

AYAT is a personal AI assistant that runs primarily on the owner's Windows
computer: understands requests, remembers useful context, plans multi-step
work, uses approved tools, controls selected parts of the computer, and
communicates by text and speech. The interface should feel like a live
command centre; the product is the reliable backend behind it.

**North-star outcome:** *A Windows user can speak or type a request; AYAT
understands it, chooses a safe plan, asks for approval when required,
performs real work through verified tools, shows what is happening, stores
the right memory, and reports the result honestly.*

**AYAT is:** one coherent assistant with one authoritative
conversation/task-orchestration path; local-first with optional external
connectors; permission-gated tools for Windows, browser, files, terminal,
research and integrations; persistent memory, visible activity, backups
and safe upgrades; lightweight — capability per unit of RAM/CPU/storage.

**AYAT is not:** a static dashboard or mock-up; many independent always-on
LLM agents; dependent on Ollama or a large local model server; dependent
on a paid API/host/subscription to start; an uncontrolled computer-use
agent.

## 2. Requirements provenance and confidence

| Class | Meaning | Use |
|---|---|---|
| Confirmed user requirement (shared-chat) | Explicit constraint already given | Treat as requirement; change only with explicit agreement |
| Research trace | Links from the shared "Build JARVIS Plan" conversation | Candidate corpus, not proof of selection |
| Engineering recommendation | Proposed architecture/sequence | Validate against repo, versions, licences, hardware |

*Repository-first rule:* inspect the actual tree, entry points, manifests,
tests, routes and Git history before changing code; record what works,
what is broken, what is absent. (Done for this merge — see
IMPLEMENTATION_NOTES.md §1.)

## 3. Product principles, scope and hard constraints

- **Local-first / offline-first.** Launch and core functions work without
  internet. External providers are opt-in adapters.
- **Zero mandatory spend.** Open-source components and genuinely free
  options where feasible; no mandatory paid API/host/model/subscription.
- **Low resource use.** No Ollama; no heavy always-on services, duplicate
  runtimes, large databases, or high-frequency animation by default.
  Measure before choosing.
- **One source of truth.** One Python backend owns conversation state,
  task state, tool execution, approval status and audit records.
- **Human control.** Destructive, sensitive, external or irreversible
  actions require approval by risk policy (§12).
- **Real features only.** No fake/demo metrics; every status is real or
  labelled unavailable.
- **Modular and replaceable.** Providers, STT/TTS, tools and role prompts
  are adapters behind stable interfaces.
- **Evidence-based updates.** No silent production self-modification:
  research → test → review → backup → approve → deploy → rollback.

**User-facing preferences.** UI copy: English only. Spoken languages:
Hinglish and Urdu (no Odia/English spoken targets unless requested).
Feminine Indian/Pakistani-style voice preferred, subject to quality/
licence/performance tests. Target hardware includes an older low-spec
Windows PC and a 55-inch TV display — legible at distance, graceful
scaling. Desktop shortcut + optional launch-at-startup the owner can
disable.

**Scope.** Included: conversation, memory, orchestration, voice, Windows
automation, browser, research, API/MCP, permissions, observability, safe
updates, backup/restore, functional dashboard. Excluded from the initial
baseline: paid hosting, mandatory cloud inference, uncontrolled remote
access, autonomous public posting, unrestricted account actions, complex
multi-node infrastructure, large always-running local models, merging
DAZY into AYAT.

## 4. User experience and end-to-end workflows

**Request lifecycle:** Capture → Understand (intent, language, entities,
memory, risk) → Plan (steps, tools, outputs, approval points) → Approve
(exact action/scope shown) → Execute (central tool registry, cancellation,
timeouts) → Observe (real backend events streamed) → Verify (actual
output checked) → Respond (concise text/spoken summary with evidence) →
Remember (only useful durable facts, under user-controlled rules).

Representative flows: voice conversation (wake/PTT → VAD → STT → planner →
response → TTS, interruptible); Windows task (UIA inspection → plan →
policy → act, with before/after evidence); research task (source-linked
findings); code/repository task (branch/worktree, diff, tests, scans,
rollback point); memory recall (provenance, project boundaries); remote
companion (paired phone, LAN/VPN only after explicit setup, revocable).

**Visible state model:** `IDLE, LISTENING, TRANSCRIBING, PLANNING,
WAITING_FOR_APPROVAL, EXECUTING, VERIFYING, SPEAKING, INTERRUPTED,
COMPLETED, FAILED, BLOCKED`. A blocked capability explains *why* (missing
permission, provider not configured, unsupported device, network down)
instead of simulating activity. Canonical set: `core/blueprint.py:UI_STATES`.

## 5. Functional requirements catalogue

Priority: **P0** first dependable baseline · **P1** after the core loop ·
**P2** advanced/optional. Machine-readable copy: `core/blueprint.py`.

| ID | Pri | Capability | Requirement (short) |
|---|---|---|---|
| CORE-001 | P0 | Single authoritative backend | All turns enter one Python conversation/task service |
| CORE-002 | P0 | Typed request path | Validate input; structured response + task metadata |
| CORE-003 | P0 | Task lifecycle | Create/update/cancel/retry/inspect with stable IDs |
| CORE-004 | P1 | Tool registry | Typed schemas, permission levels, timeout/availability metadata |
| CORE-005 | P1 | Truthful status stream | Real state/log/resource events to the UI |
| MEM-001 | P0 | Persistent history | Sessions/messages survive restart |
| MEM-002 | P1 | Long-term memory | Durable facts with provenance, expiry, forget controls |
| MEM-003 | P1 | Project isolation | No cross-project retrieval unless explicitly linked |
| MEM-004 | P1 | Backup/export/restore | Restore to a clean local instance |
| VOICE-001 | P0 | Microphone capture | Device select, permission, real audio |
| VOICE-002 | P0 | Speech-to-text | Pluggable STT; Hinglish/Urdu evaluation |
| VOICE-003 | P0 | Text-to-speech | Pluggable speech; chosen voice + fallback |
| VOICE-004 | P1 | VAD and barge-in | Stop TTS and cancel generation on interruption |
| VOICE-005 | P1 | Wake word | Optional local detection, privacy toggle |
| VOICE-006 | P1 | Device resilience | Mic disconnect/output change/no device/model missing → recoverable error |
| WIN-001 | P0 | App discovery | Discover installed apps; open supported targets |
| WIN-002 | P1 | UI Automation | UIA/pywinauto semantic controls first |
| WIN-003 | P1 | Browser automation | Explicit domain/action limits |
| WIN-004 | P1 | File operations | Scoped paths; before/after audit |
| WIN-005 | P1 | Terminal operations | Allow-listed runner, timeouts, captured output |
| WIN-006 | P1 | Computer-use fallback | Coordinates only when semantics unavailable; logged, permissioned |
| AGENT-001 | P0 | Intent routing | Direct answer vs tool workflow vs specialist role |
| AGENT-002 | P0 | Checkpoint/recovery | Persist graph/task state; resume without duplicate side effects |
| AGENT-003 | P1 | Specialist roles | NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP as logical capabilities |
| AGENT-004 | P1 | Approval interrupts | Pause before risky action; resume only on explicit approval |
| RESEARCH-001 | P1 | Research connector | Selectable search/extraction; offline still works |
| RESEARCH-002 | P1 | Evidence & uncertainty | Claims mapped to source URLs + retrieval dates |
| RESEARCH-003 | P2 | Social/API connectors | By adapter, with terms/rate-limit/token-scope audit |
| MCP-001 | P1 | MCP client | Allow-listed MCP tools, declared schemas, permission checks |
| MCP-002 | P1 | OpenAPI catalogue | Import selected specs as approved tools |
| OPS-001 | P0 | Local startup/shutdown | Shortcut start; graceful stop, no orphans/corruption |
| OPS-002 | P1 | Settings/provider registry | Configure without editing source; secrets masked |
| OPS-003 | P1 | Logs & diagnostics | Searchable logs with correlation IDs |
| OPS-004 | P1 | Health panel | Real API/voice/tool/DB status + CPU/RAM/storage |
| UPDATE-001 | P1 | Repository intelligence | Files, releases, versions, advisories |
| UPDATE-002 | P1 | Safe upgrade pipeline | Isolated tests → approval → deploy → rollback |
| MOBILE-001 | P2 | Paired phone client | LAN-first pairing, auth, revocation |
| UI-001 | P0 | Functional dashboard | Every control calls a real API or shows blocked |
| UI-002 | P1 | Activity windows | Task/role/terminal/tool/approval/error panels, event-driven |
| UI-003 | P1 | Adaptive visuals | 3D/orb adjusts to GPU/display/reduced-motion |
| UI-004 | P1 | TV/desktop layouts | Legible on 55″ TV and desktop |

## 6. Architecture and component boundaries

Start as a **modular monolith**, not microservices: one local Python
process hosts API, graph orchestration, task manager, tool registry and
persistence. Isolate a worker only when measurement/security requires it.

| Layer | Baseline | Rule |
|---|---|---|
| Experience | React+TS UI; optional Tauri shell; local web UI | UI consumes APIs/events only; no browser-side brain |
| API/control | Python + FastAPI; REST + WebSocket/SSE | Authenticate local callers; validate; correlation/task IDs |
| Orchestration | LangGraph state graph (see §7 decision/deployment note), typed state, checkpointer, approval interrupts | One authoritative entry; direct handlers for simple tasks |
| Capability adapters | Windows, browser, filesystem, terminal, research, MCP, APIs, device I/O | Typed schemas, policy, timeouts, retries, verification |
| Speech | Capture → VAD → STT → planner → TTS; optional wake word | Independent device/model adapters |
| Memory/data | SQLite: conversations, tasks, config, permissions, audit, durable memory | Optional lexical/vector retrieval only when needed; reversible migrations |
| Operations | Structured logs, resource sampler, backups, update manager, test runner, rollback | One health model drives honest dashboard status |

**Core request graph:** Input → normalise → classify → retrieve context →
plan → policy check → (approval interrupt) → execute tools → verify →
update memory → respond → audit. All branches return through the same
response/audit path.

**Backend interfaces:** ConversationService, TaskService, PolicyService,
ToolRegistry, MemoryService, ProviderRegistry, SpeechService,
WindowsAutomationService, UpdateService.

**Do not start with** Redis/NATS/Kubernetes, multiple databases, many
always-on agent processes, or a full self-hosted PaaS. SQLite + asyncio
first; add a broker/worker only on measured need.

## 7. Brain, orchestration and agent-role design

**One orchestrator.** LangGraph is the recommended workflow/state
orchestrator (stateful workflows, checkpointers, streaming, approval
interrupts). Do not combine several frameworks as equal "brains"; Hermes
Agent only as an optional adapter after the basic flow is stable.

> **Deployment note for this merge.** Mark-LVIII already ships an
> equivalent checkpointed task engine (`core/tasks/engine.py`) with the
> same properties the blueprint asks of LangGraph — durable per-round
> checkpoints, resume after crash, cancellation, budgets. ORIN
> (`core/orin.py`) is layered *on* that engine rather than duplicating it
> with a second framework in-process, per §6's one-authoritative-path
> rule and §15 Phase-1 guardrails. LangGraph remains an evaluated
> alternative behind ORIN's `plan_request()` surface (ADR-001).

**Agent roles are logical specialisations** under one orchestrator:

| Role | Responsibility | Must not become |
|---|---|---|
| NOVA | Research & evidence: search, fetch, compare, cite | Always-on independent research model |
| ORIN | Reasoning & planning: intent, decomposition, decisions | Second competing master brain |
| VESK | Execution & computer ops: UIA, browser, files, terminal via policy | Unrestricted shell |
| LUMA | Vision: screen/image interpretation, OCR when justified | Permanently running vision model |
| KIRA | Interaction: tone, language, dialogue, response style | Separate memory/database authority |
| DASH | Observability: task state, logs, errors, metrics, diagnostics | Fake dashboard / self-deciding health |
| LOOP | Learning: review outcomes, propose updates, evaluate regressions | Unreviewed self-modifying production code |

**Routing:** simple informational turns direct to the model; NOVA only on
research/evidence requests (cite + timestamp); VESK only after intent +
policy checks (model text never executes a shell command); LUMA only with
visual input; KIRA owns style/language, never facts/safety; DASH reads
telemetry, invents nothing; LOOP proposes, deployment stays gated.

**Model/provider routing:** capability metadata (chat, tools, JSON,
vision, streaming, context, local/remote, cost, availability). Prefer
free/local/configured, never assume free tier is unlimited/private/
guaranteed. Paid providers disabled unless owner enables them. No keys in
logs/client code. Local inference (llama.cpp/ONNX) only after profiling;
**Ollama is not required.**

## 8. Voice and language subsystem

Every stage real, with its own health/timeout/fallback/test:

| Stage | Candidates | Notes |
|---|---|---|
| Audio input | Windows audio APIs / sounddevice / supported capture | Device picker, permission, reconnect, mute |
| VAD | Silero VAD | Small; tune for real-room noise and the owner's voice |
| Wake word | OpenWakeWord (optional) | Off by default until physical tests pass; local, sensitivity + privacy controls |
| STT | faster-whisper / whisper.cpp; FunASR where warranted | Benchmark Hinglish/Urdu/mixed names/code terms/noise; size by target PC |
| TTS | Piper, Kokoro, Zonos family | Compare feminine quality, Urdu/Hinglish pronunciation, footprint, voice licence |
| Realtime pipeline | Direct async first; Pipecat only if justified | No framework overhead until latency/interruption proven |

**Language:** speech input/output evaluated for Hinglish and Urdu; do not
infer language from script alone (allow correction/session override); UI
English-only; natural code-switching; language-aware normalisation for
names/numbers/commands; benchmark on the owner's real examples — generic
benchmarks do not prove Hinglish performance.

**Barge-in:** on user speech during TTS, stop playback promptly, cancel/
mark generation interrupted, keep the right partial transcript, start the
next turn cleanly. Stop button cancels voice + cancellable tasks;
non-cancellable side effects finish safely and say so.

**Physical acceptance tests:** permission denied / device missing /
unplugged / changed; short/long/quiet/overlapping speech and silence;
Urdu/Hinglish/code-mixed phrases incl. names and PC commands; barge-in
during speaking, transcribing and tool runs; wake-word false/missed
activation in the real room; TTS naturalness, intelligibility, start
latency, resource cost.

## 9. Memory and data architecture

SQLite first (compact, local, inspectable, backup-friendly); vector index
only on a measured retrieval need SQL/FTS cannot serve.

| Data | Purpose | Key controls |
|---|---|---|
| conversations/messages | Session and turn history | Stable IDs, timestamps, explicit erase |
| tasks/task_steps | Execution state and outcomes | Idempotency keys, transitions, resumable checkpoints |
| memory_items | Durable facts/preferences/context | Provenance, confidence, scope, expiry, user correction/deletion |
| projects | Project contexts/boundaries | Separate workspaces; no cross-project retrieval by default |
| tools/skills | Manifests, schemas, versions | Signature/hash, source, licence, permission, test status |
| approvals/policies | Human approvals, policy decisions | Actor, exact scope, expiry, audit trail |
| audit_events/logs | Action and diagnostic history | Redact secrets; correlation IDs; retention |
| resource_metrics | CPU/RAM/storage/startup/latency samples | Real measurements, local retention |
| provider_settings | Non-secret provider configuration | Secrets in protected storage |

Memory types: short-term state (checkpointed); episodic history (user
controlled); semantic memory (source + confidence tagged); procedural
memory (approved skills with version/tests/rollback). Retrieval: metadata
and project filters first; lexical/vector only where measured better.

**Storage:** SQLite + indexes/transactions; FTS5 for simple text
retrieval; optional FAISS as a *rebuildable* index, never the only copy.
Consistent backups, verified restore, no silent data loss in migrations.

**Secrets:** Windows Credential Manager / DPAPI where practical; only
secret *references* in the regular DB; masked in UI/logs; rotation and
revocation supported; never real keys in documents.

## 10. Windows and browser automation

Semantic, inspectable controls first; coordinates last. Show target,
action and before/after result.

**Preferred order:** (1) documented app API/integration; (2) browser
automation with domain/session rules; (3) Microsoft UI Automation /
pywinauto; (4) PowerShell/CLI via allow-listed runner + scoped cwd;
(5) PyAutoGUI/coordinate fallback — logged, permissioned.

**Execution envelope:** scoped paths/domains/processes by default;
preview of target/inputs/effect before risky actions; approval for
deletion, overwrite, registry, installs, account/payment/public/external
actions; worktree/temp isolation for code tasks; per-operation timeouts,
cancellation, output limits; verify resulting state; audit with secrets
redacted.

**Do not implement:** unrestricted model-facing terminal; background
keylogging/silent recording/surveillance; auto-submitted payments/posts/
messages without approval; deleting/overwriting without recoverable
backup + approval; coordinate clicks as the default strategy.

## 11. Dashboard, desktop shell and mobile companion

A professional command centre that never substitutes animation for working
controls; the UI is a live view into the backend.

Panels: **Assistant core** (conversation, mic state, text input,
language/voice selector — send/listen/stop/interrupt/replay/clear);
**Task/agent activity** (current task, plan steps, role, queue, approvals
— open detail, approve/deny, cancel, retry); **Execution windows**
(terminal, browser, files, app operations — logs, diffs, copy output);
**Memory view** (relevant memory, source, project — inspect/correct/pin/
forget/export); **System health** (backend, DB, voice, providers, CPU/
RAM/storage, errors — diagnostics, restart, repair); **Configuration**
(model/provider, speech, wake word, relay, security, theme — validated
settings, masked secrets, test connection).

**Visual guidance:** restrained dark theme, strong contrast; orb/waveform
reflects real state only; movable/resizable panels with a clear default;
large high-contrast labels for a 55″ TV; low-power mode, reduced motion,
frame-rate caps, static fallback for weak GPUs.

**Implementation:** retain and repair the existing React+TS UI before
replacing it; typed API clients + event subscriptions; Tailwind if
established; Three.js/R3F only for specific elements; Tauri considered
for a native shell, Electron avoided by default. Every status/chart tied
to real API data.

**Mobile:** responsive local web/PWA or thin client; **LAN-only pairing**
with authentication and device revocation by default; never expose FastAPI
publicly; private tunnel optional later, never a mandatory hosted dep.

## 12. Security, privacy and operational governance

| Risk | Examples | Policy |
|---|---|---|
| L0 read-only | Read scoped files, inspect app state, search local docs | Within configured scopes; log sensitive reads as configured |
| L1 reversible | Open app, create draft, move to staging, prepare diff | Within allow-lists; offer undo/preview |
| L2 sensitive | Send within approved scope, modify settings, install package | May execute within boundaries; preview/undo |
| L3 destructive/public/irreversible | Delete/overwrite, publish, pay, credentials, destructive system commands | Fresh explicit approval; backup/rollback where possible; deny if scope cannot be guaranteed |

**Safeguards:** loopback bind by default; LAN/mobile auth + revocation;
least-privilege per-tool scopes (no blanket filesystem/shell); schema
validation of all tool inputs; treat web/docs/tool output as untrusted
data, not instructions; secret redaction everywhere incl. crash reports;
dependency/model/voice provenance (licence, source, hash, update date);
safe subprocesses (fixed executables, argv arrays, explicit cwd, timeouts,
no shell interpolation); pause/stop/cancel/revoke/emergency-disable;
tamper-evident append-only audit for actions and approvals.

**Supply chain:** before accepting any dependency/framework/skill/model,
record direct+transitive deps, licence, install/runtime footprint,
network behaviour, update method, known vulnerabilities. Candidate
scanners: OSV Scanner, Syft, Grype, pip-audit (§20 R22–R25). Scanner
output is evidence to review, not a verdict.

## 13. Self-improvement, GitHub and update pipeline

LOOP identifies improvements; production never rewrites itself without
safeguards. Pipeline: **Discover** (repos, issues, releases, registries,
skills, MCP catalogues) → **Assess** (version diff, changelog, licence,
deps, data behaviour, footprint) → **Propose** (benefits, risk, files,
footprint, rollback) → **Isolate** (worktree/sandbox, no prod credentials/
data) → **Verify** (tests, types, lint, audit, vuln scan, smoke) →
**Approve** (exact diff + evidence shown) → **Back up** (config/data
snapshot + previous known-good build) → **Deploy** (apply, restart, health
checks) → **Rollback** (restore on failed health check or command; record
and do not silently repeat).

**GitHub automation:** Git-first workflow — status, branch/worktree,
explicit staging, tests, diff review, clear commit, push only with
permission; GitHub Actions for CI; Renovate/Dependabot as update
*sources*; never auto-merge unreviewed updates; never leak tokens.

**Skills/MCP:** curated registry with manifests (source, version,
licence, permissions, footprint, tests, enabled state); MCP servers
allow-listed and individually permissioned; no auto-install/execute of
newly found skills without review.

## 14. Performance, reliability and observability

"Low resource" is measured on the actual target PC — capture a
reproducible baseline first (idle/peak RAM+CPU, disk footprint, cold
start/shutdown, first-response P50/P95, barge-in latency, failure/
recovery), then set per-feature budgets.

**Saving rules:** load models on demand, unload when idle; one model call
at a time by default with measured concurrency caps; small local
classifiers/rules for simple routing; lazy imports/optional extras for
heavy features; size-limited caches with user-visible controls; on-demand
decorative rendering, lower quality unfocused/under load; local logs/
metrics with retention + rotation; never fake metrics.

**Reliability:** every long task has timeout, cancellation and a
recoverable terminal state; idempotency keys for retryable side-effecting
tools; checkpointing never replays irreversible side effects unchecked;
DB migrations backed up and reversible; optional-service outages degrade
capabilities, never prevent startup; Windows shutdown flushes state and
closes children.

## 15. Delivery roadmap and sequencing

Capability-first: finish a small end-to-end slice before expanding the
framework count; every phase leaves the project runnable with evidence.

| Phase | Scope | Exit evidence |
|---|---|---|
| 0 | Repository audit & baseline: map code, entry points, deps, routes, UI controls, tests, errors, startup, current 92-item roadmap | Repository map, gap report, baseline test report, ADR, no-regression plan |
| 1 | Brain foundation: measure hardware; one FastAPI backend, one graph entry, provider adapter, typed task state, tool registry, SQLite, clean Windows lifecycle | Typed text conversation works; task state streams; restart/shutdown pass; idle footprint measured |
| 2 | Memory & recovery: persistence, scoped durable memory, project boundaries, checkpointer, export/backup/restore | Memory survives restart; isolation + restore tested |
| 3 | Voice loop: real mic, VAD, STT/TTS adapters, language handling, stop/cancel, physical barge-in tests | Hinglish/Urdu test set, audio output, device recovery, interruption evidence |
| 4 | Windows tools: app discovery, UIA/pywinauto, browser, scoped files, controlled terminal | Permission-gated tools complete real tasks and verify outcomes |
| 5 | Research & interoperability: search connectors, citations, MCP client, selected OpenAPI adapters, provider policies | Offline fallback, tool allow-list, source evidence, rate-limit handling |
| 6 | Dashboard & desktop polish: repair React UI, event-driven activity windows, resource view, theme, TV layout, optional Tauri | Every visible control maps to a real API or explicit blocked state |
| 7 | Safe LOOP/update: GitHub inventory, licence/dependency scan, sandbox tests, approval, backup, release, rollback | A failed upgrade is demonstrably recoverable |
| 8 | Mobile companion: responsive local view, pairing, auth, revocation, optional private tunnel | Approved functions reachable without public unauthenticated exposure |
| 9 | Hardening & release: 92-item traceability, performance tuning, accessibility, security review, backup drill, release package | Acceptance checklist complete with linked evidence + known limitations |

**Phase-1 guardrails:** no voice/vision/3D/multi-model processes on the
critical path; no Ollama or always-on high-RAM inference server; one
orchestration framework; model proposes, backend validates/executes;
SQLite + minimal async first; every phase ends with tests, run
instructions, logs, changed-file summary and a known-good Git state.

## 16. Verification strategy and acceptance checklist

A feature is complete only when demonstrated against the real local app
with evidence. A button, an importable module, or a sample model reply is
not acceptance. Machine-readable copy: `core/blueprint.py:ACCEPTANCE`.

BOOT-01 cold start · BOOT-02 clean shutdown · BRAIN-01 one backend for
text+voice · BRAIN-02 no mandatory Ollama/heavy service · BRAIN-03
measured-compatible optional inference · MEM-01 restart persistence ·
MEM-02 isolation + delete/export/restore · VOICE-01 real mic capture ·
VOICE-02 Hinglish/Urdu speech · VOICE-03 barge-in · VOICE-04 local wake
word · TOOLS-01 typed permissioned adapters · TOOLS-02 approval/cancel/
timeout/recovery/idempotency · WIN-01 app/browser/file ops · SAFE-01
approval blocking · SAFE-02 secret non-leakage · UPD-01 licence records ·
UPD-02 rollback drill · UI-01 control↔endpoint matrix · REMOTE-01
pair/revoke · ROADMAP-01 92-item traceability · COST-01 no paid provider
without opt-in · PERF-01 measured budgets.

**Required automated checks:** unit (routing, permissions, schemas, state
transitions, memory filters, provider failures); integration (FastAPI,
SQLite, graph persistence, WS/SSE, cancellation); contract tests per tool
adapter and MCP schema; end-to-end (boot, text, voice, Windows op,
approval, shutdown); supply-chain inventory; UI control↔endpoint checks.

## 17. Canonical 92-item backend roadmap policy

**Do not re-invent the list.** The 92 items are backend features;
preserve the canonical source list and manage it as a backend capability
registry. Each item carries: stable ID/title · capability domain ·
requirement links (§5) · owner component · phase/dependency · status
(not-started/designed/in-progress/blocked/implemented/verified/deferred)
· acceptance test · resource impact · security/permission · licence/cost
· evidence link. Duplicates/vagueness/obsoleteness are recorded and agreed
before changing the canonical count or meaning.

**Frontend mapping rule:** the UI shows status/controls for backend
capabilities; it never defines them. UI work is tracked separately and
linked to backend IDs.

**Completion rule:** code existing ≠ done. Require test evidence, runtime
integration, safe failure behaviour, documentation, and cost/licence
review. Implemented-but-unconfigured reads "configured but unavailable" or
"blocked", never "operational".

## 18. Risks, unresolved decisions and implementation gates

| Decision/risk | Gate before implementation |
|---|---|
| Exact PC specification | Capture system profile; no model-size choice before measurement |
| Local inference runtime | Test small llama.cpp/ONNX directly; no Ollama requirement |
| Hinglish/Urdu speech quality | User-specific evaluation set; listen to real TTS samples |
| Voice/model licensing | Record model card, voice-weight licence, redistribution limits |
| Agent framework overlap | One orchestrator; optional runtimes must prove unique value |
| Computer-use safety | Scopes + approval risk matrix before enabling tools |
| Dashboard performance | Benchmark low-power mode; make 3D optional |
| Remote/mobile access | LAN pairing + auth first; no public exposure by default |
| Free API availability | Optional adapters + graceful offline fallback |
| Self-update risk | Isolation, backup, approval, rollback pre-exist |
| Shared-chat transcript gap | Reconcile transcript-specific requirements when available |

**Decision log (baseline):** ADR-001 orchestration = LangGraph baseline,
others optional/non-competing (2026-12-13) · ADR-002 persistence = SQLite
first (2026-12-13) · ADR-003 desktop container = keep current web UI,
evaluate Tauri only if needed · ADR-004 voice orchestration = direct
pipeline first, Pipecat if complexity warrants · ADR-005 agent structure
= logical roles under one orchestrator (low-resource requirement).

## 19. Suggested repository layout

Target organisation (migrate incrementally; preserve working code; names
adapt to project conventions): `apps/` (web UI, desktop shell) ·
`backend/` (api, brain, tasks, tools, voice, memory, windows, research,
integrations, security, updates) · `packages/contracts` + `ui-client` ·
`data/` runtime (excluded) · `configs/` non-secret defaults · `scripts/`
(setup, launch, stop, health, backup, restore, update, repair) · `tests/`
(unit/integration/e2e/hardware) · `docs/` (architecture, ADRs, 92-item
traceability) · `.github/workflows/` (CI, scans, releases).

**Configuration/runtime files:** env vars and secrets out of Git;
`.env.example` placeholders only; schema-validated config for profiles/
provider metadata, secrets in protected storage; runtime data, audio
samples, model weights, indexes, logs and backups outside the source tree.

## 20. Research references and source register

Candidate sources (inclusion ≠ install; re-check activity, licence, model
terms, footprint, Windows support before adopting): R1 LangGraph
persistence · R2 LangGraph interrupts · R3 FastAPI · R4 pywinauto · R5
Silero VAD · R6 OpenWakeWord · R7 faster-whisper · R8 whisper.cpp · R9
Piper · R10 Kokoro · R11 Zonos Mini · R12 Pipecat · R13 Hermes Agent
(optional runtime, not a second orchestrator) · R14 OpenHands · R15
Pydantic AI (avoid framework duplication) · R16 Graphiti (optional
temporal-graph memory) · R17 Tauri · R18 Three.js · R19 React Three
Fiber · R20 MCP · R21 Google Workspace MCP · R22 OSV Scanner · R23 Syft ·
R24 Grype · R25 pip-audit · R26 Renovate · R27 GitHub Actions · R28 Home
Assistant local voice · R29 OpenHands SDK · R30 AYAT primary repository ·
R31 Mark-LVIII (this codebase — "review licence and architecture before
any merge", done in IMPLEMENTATION_NOTES.md) · R32 Shared JARVIS Plan
conversation (link index only; full transcript was not retrievable).

---

**Final implementation instruction (blueprint order):** audit the actual
repository → low-resource Phase-1 brain → reliable persistence/recovery →
voice → safe Windows tools → research/MCP → dashboard wired to real
events → safe self-upgrade → mobile pairing. Keep the 92 canonical backend
items traceable throughout.

*Document status: requirements baseline v1.0. Update through versioned
decision records and acceptance evidence. This PDF defines the target; it
is not proof of implementation.*
