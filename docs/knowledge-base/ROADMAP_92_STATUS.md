# AYAT — Canonical 92-Item Roadmap Status

Canonical source: `src/data/phases92.ts` (92 `PhaseRecord`s, 8 groups).
Blueprint §17 policy: **do not re-invent the list**; each item must carry
ID/title, domain, requirement link, owner component, phase/dependency,
status, acceptance test, resource impact, security/permission,
licence/cost, evidence link. "Do not mark an item done because code exists."

## Status distribution in the dataset (audited 2026-12-14)

| Self-declared status | Count |
|---|---|
| Tested | 10 |
| Implemented / unverified | 37 |
| Prototype only | 21 |
| In progress | 13 |
| Blocked | 1 |
| Existing / needs audit | 1 |
| (other/none of the above labels) | ~9 |

These are **claims by the dataset author, not evidence**. Only 10 items claim
"Tested", and this audit independently verified backend behaviour for only a
subset of domains (chat persistence, policy/approvals, task worker, memory
CRUD, MCP client, backup). Mapping dataset claims to blueprint phases
requires the per-item audit this file tracks.

## Field-completeness vs blueprint §17

Dataset seed tuple per item: `[num, title, description, markLviiiRelevance,
portNote, status, screen, evidence, blockerNote, flags…]`. Present: title,
description, status, frontend screen, a free-text evidence string, a blocker
note. **Missing per §17:** requirement IDs (CORE/MEM/…), owner component,
blueprint phase + dependencies, acceptance test, measured resource impact,
risk/permission fields, licence/cost fields, evidence link (PR/test/log).
ROADMAP-01 (92-row traceability export with all fields) is therefore **not
met**. Building that export from EXISTING owners in
`SYSTEM_ARCHITECTURE.md`/`CURRENT_IMPLEMENTATION.md` is Phase 0/9 work —
one evidence row at a time, status downgraded to match proof.

## Group map (dataset groups → blueprint phases are NOT 1:1)

- Phases 1–5 Core Foundation → blueprint Phases 1–3 (brain, providers, voice,
  persona, memory)
- Phases 6–10 Companion Experience → blueprint Phase 3 (conversation, barge-in,
  expression, TTS, presence, proactivity)
- Phases 11–15 Intelligence & Planning → blueprint Phases 1/5 (research,
  checkpoints, typed tools, roles, retrieval)
- Phases 16–20 Autonomy & Trust → blueprint Phases 1/4 (automation, desktop
  control, connectors, security gates, console)
- Phases 21–33 Expanded Architecture → blueprint Phases 1/3/6 (routing, wake
  config, SSE bus, failover, language contract, orb, scouting)
- Phases 34–60 Universal Capabilities → blueprint Phases 4/5/8 (travel, news,
  emergency lock, inbox/calendar/coding/search/media/mobile)
- Phases 61–75 Integration & Launch → blueprint Phases 6–9 (incl. #74 Windows
  hardware acceptance — dataset itself marks Blocked pending local laptop run)
- Phases 76–92 Cross-Cutting & Governance → blueprint Phases 6–9 (profiler,
  provider/voice lab, TV, pairing, backups, repair tiers, scheduler, signed
  updates, failover, connectors, permissions, privacy, hardening, governance,
  #91 smart home Optional, #92 developer workforce build-time-only)

Note the numbering collision: dataset "Phase N" ≠ blueprint "Phase N". Always
qualify which list you mean.

## Rules for maintaining this file

1. Never raise a status without linked evidence (test output, log, benchmark).
2. Downgrade freely when evidence is absent — honesty is the feature.
3. Record corrections to the canonical list as proposals for owner agreement;
   never silently renumber.
4. Frontend screens display status; they never define capability.
