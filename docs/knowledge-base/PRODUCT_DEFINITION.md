# AYAT — Product Definition

Source of truth: `AYAT_Personal_JARVIS_System_Blueprint.pdf` (baseline 2026-12-13,
`github.com/tarikk786786/AYAT-by-google`). This file distils the PDF; where this
file and the PDF disagree, the PDF wins. Branding/directive from the owner
(2026-12-13/14): the product is named **AYAT**, branded **"Made by Tarik"** —
never JARVIS. Spoken persona is a sweet, loving Indian companion voice, but
personality never overrides safety/approval policy (blueprint §7 KIRA rule).

## What AYAT is

A Windows-first, local-first personal AI assistant that runs primarily on the
owner's own Windows PC (older/low-spec hardware, plus a 55" TV as display).
The user speaks or types; AYAT understands, plans, asks approval when required,
performs real work through verified tools, shows what is happening, remembers
useful context, and reports results honestly (§1, §4).

It is all of these at once:

- **One coherent assistant** with a single authoritative conversation and
  task-orchestration path (CORE-001).
- **Local-first / offline-capable**: core functions work with no internet;
  external providers and online research are opt-in adapters (§3).
- **Zero mandatory spend**: no mandatory paid API, hosted service,
  subscription or credit balance to start and use core local functions.
- **A permission-gated automation platform**: Windows apps, browser, files,
  terminal, research, MCP/API connectors — every action classified by risk.
- **A memory system**: persistent, provenance-tagged, project-isolated,
  exportable/deletable memory (§9).
- **A reliable product, not a demo**: real status derived from working
  services, or explicitly labelled unavailable. "A blocked capability must
  explain why… rather than simulating activity" (§4).

## What AYAT is not (§1, §3)

- Not a static dashboard, animated mock-up, or buttons that don't call real
  backend actions.
- Not many always-on independent LLM agents competing for resources.
- **Not dependent on Ollama** or a large local model server (BRAIN-02).
- Not dependent on any paid cloud inference to function.
- Not an uncontrolled computer-use agent: no unrestricted terminal/filesystem,
  no background keylogging/silent recording, no auto-send/pay/post actions.
- Not a separate project merged from another repo. Mark-LVIII (CC BY-NC 4.0)
  is reference-only; clean-room, behaviour-only ports are the legal path
  (see `docs/UNIFICATION_PLAN.md`, §12 licence duties).

## Language contract (§3, §8)

- Visible UI copy: **English only**.
- Spoken assistant languages: **Hinglish and Urdu** (natural code-switching).
  Odia/English as spoken targets only if explicitly requested later.
- Feminine Indian/Pakistani-style voice preferred, but voice quality, licence
  and device performance must be tested before final selection.
- Do not infer language from script alone; allow per-session override.

## Complete intended capabilities (§5 catalogue, condensed)

| Domain | P0 (first dependable baseline) | P1 | P2 |
|---|---|---|---|
| CORE | Single authoritative backend; typed request path (validate → structured response + task metadata); task lifecycle (create/update/cancel/retry/inspect, stable IDs) | Tool registry (typed schemas, permission levels, availability, timeouts); truthful status stream | — |
| MEM | Persistent conversation history surviving restart | Long-term memory w/ provenance + expiry/forget; project isolation; backup/export/restore | — |
| VOICE | Mic capture; STT (Hinglish/Urdu evaluated); TTS (chosen voice + fallback) | VAD + barge-in; wake word (privacy toggle); device/runtime resilience | — |
| WIN | — | App discovery; UI Automation (pywinauto, semantic before coordinates); browser automation; scoped file ops; allow-listed terminal; logged computer-use fallback | — |
| AGENT | Intent routing preserved as P0 intent (blueprint lists routing under AGENT-001 P0 in catalogue rendering) | Checkpoint/recovery; specialist roles NOVA/ORIN/VESK/LUMA/KIRA/DASH/LOOP as logical capabilities under one orchestrator; human-approval interrupts | — |
| RESEARCH | — | Selectable search/extraction providers; offline still works; claims mapped to source URLs + retrieval dates; explicit uncertainty | — |
| MCP/OPS | — | MCP client (allow-listed, declared schemas); social/API connectors by adapter (terms/rate limits/token scope/audit documented) | OpenAPI catalogue import |
| UPDATE | Local startup/shutdown clean (no orphans, no corrupt state) | Settings + provider registry (persist, validate, mask secrets); logs/diagnostics w/ correlation IDs; health/resource panel (real measurements) | Repository intelligence; safe upgrade pipeline (scan→isolate→test→approve→backup→deploy→rollback) |
| MOBILE | — | — | Paired phone client (LAN-only + auth + revocation) |
| UI | Functional dashboard: every visible control calls a real API or shows disabled/unavailable | Activity windows (task/role/terminal/tools/approvals/errors); adaptive visuals; TV + desktop layouts | — |

## Architecture in one paragraph (§6)

Modular monolith: **one Python process** hosts API, orchestration graph, task
manager, tool registry and persistence. Experience layer (React+TS web UI,
optional Tauri shell) consumes APIs/events only — no brain in the browser.
Backend layers: API/control plane (FastAPI, REST + WebSocket/SSE) →
orchestration (**one LangGraph entry point**, typed state, checkpointer,
approval interrupts) → capability adapters (tools, speech, memory, Windows,
research, MCP, ops). SQLite is the persistence baseline. Isolate a worker
only when measurements/security prove the need. Explicitly deferred:
Redis/NATS/Kubernetes/multi-DB/always-on agent processes/PaaS.

Core request graph (§6): Input → normalise → classify → retrieve context →
plan → policy check → (approval interrupt) → execute tools → verify outputs →
update memory → respond → audit.

## Agent roles (§7) — logical specialisations, one orchestrator

NOVA research/evidence · ORIN reasoning/planning · VESK execution/computer ops ·
LUMA vision · KIRA interaction/style · DASH observability · LOOP
learning/improvement (proposal-only; deployment stays approval-gated).
Roles must never become competing brains, separate databases, or uncontrolled
shells. Model text never executes directly; backend validates and executes.

## Hard constraints (§3, §12, §14, §15 guardrails)

- **No Ollama.** No always-on high-RAM inference server. Optional local
  inference (llama.cpp/ONNX) only after hardware profiling.
- One Python backend owns conversation state, task state, tool execution,
  approval status and audit records.
- Risk tiers: L0 read-only · L1 reversible · L2 sensitive (approval shown) ·
  L3 destructive/public/irreversible (fresh explicit approval, backup/rollback
  where possible, deny if the scope cannot be proven safe).
- Secrets in Windows Credential Manager/DPAPI; only references in the DB;
  masked in UI/logs; rotation/revocation supported. Backend binds loopback
  by default; LAN/mobile requires pairing auth + revocation.
- Measure before choosing models/stacks. Every status real or labelled
  unavailable. Capability per unit of RAM/CPU/storage/complexity.
- Phase 1 critical path excludes voice, vision, 3D and specialist model
  processes. Each phase ends with tests, run instructions, logs, changed-file
  summary and a known-good Git state.

## Hardware, cost, performance posture (§3, §14, §18)

Target: older/low-spec Windows PC + 55" TV display (legible at distance,
graceful downscaling, low-power/reduced-motion modes, optional 3D). Exact PC
spec is an **open gate**: profile hardware before choosing any model size.
Free tiers are never assumed unlimited/private/guaranteed. PERF-01 requires
timestamped idle/peak RAM/CPU/disk/latency measurement on the actual PC —
currently not evidenced anywhere.

## Final acceptance (§16 — summary; full list in ACCEPTANCE_CHECKLIST.md)

BOOT-01/02 clean start/shutdown · BRAIN-01 one brain trace per turn (text +
voice) · BRAIN-02 no Ollama/heavy server · MEM-01/02 restart-proof,
project-isolated memory with working delete/export/restore · VOICE-01 real
mic+STT · VOICE-02 Hinglish/Urdu speech test set · VOICE-03 physical barge-in
· VOICE-04 local wake word incl. disable · TOOLS-01/02 typed, permissioned,
audited tool+MCP execution; approval/cancel/timeout/recovery/idempotency ·
WIN-01 real Windows/browser/file ops · SAFE-01 approval blocking · SAFE-02 no
secret leakage · UPD-01 licence inventory · UPD-02 forced-failure rollback
drill · UI-01 control-to-endpoint matrix · REMOTE-01 pair/revoke · ROADMAP-01
92-row traceability export · COST-01 no paid invocation without opt-in ·
PERF-01 measured footprint. "A module being importable… does not satisfy
acceptance."
