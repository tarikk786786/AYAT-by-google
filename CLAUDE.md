# CLAUDE.md — AYAT-by-google (canonical project instructions)

AYAT is ONE project. Canonical repo: `github.com/tarikk786786/AYAT-by-google`.
All folders/chats/sessions are the same project — see `docs/ONE_PROJECT.md`.
Branding: **AYAT** · **Made by Tarik**. Never JARVIS. UI English; speech
Hinglish/Urdu. Feminine Indian companion voice; safety outranks sweetness.

## Read before changing anything

Permanent knowledge base in `docs/knowledge-base/` (keep in sync with code):

- PRODUCT_DEFINITION.md — what AYAT is/is not, capabilities, constraints
- SYSTEM_ARCHITECTURE.md — target vs actual wiring, comms
- CURRENT_IMPLEMENTATION.md — evidence-based component status
- PHASE_STATUS.md — blueprint 10-phase status, earliest incomplete phase
- ROADMAP_92_STATUS.md — canonical 92 items, status distribution, §17 gaps
- INTEGRATION_MATRIX.md — blueprint IDs → repo state
- ACCEPTANCE_CHECKLIST.md — §16 acceptance criteria + evidence status
- KNOWN_ISSUES.md — blockers, owner actions, licence constraints

Blueprint source of truth: `AYAT_Personal_JARVIS_System_Blueprint.pdf`
(baseline 2026-12-13). Where docs and PDF disagree, PDF wins.

## Engineering rules (owner directive 2026-12-14)

1. **Understand before changing.** No new UI features, decorative animations,
   isolated modules or frameworks until the gap is understood from evidence.
2. **One complete, testable capability at a time**, through its full real
   execution path (frontend → backend → DB → provider/tool → events).
3. After every change: run relevant tests, test connected components, test
   actual runtime behaviour, fix regressions, record evidence, keep a
   working Git checkpoint.
4. **Never confuse installed / implemented / connected / verified.**
   A module importing is not acceptance (blueprint §16).
5. No Ollama. No mandatory paid services. No heavy always-on processes.
   No competing AI brains — one Python authority (CORE-001/BRAIN-01).
6. Respect blueprint phase sequencing (Phase 0 audit → 1 brain → 2 memory →
   3 voice → 4 Windows → 5 research → 6 dashboard → 7 LOOP → 8 mobile →
   9 hardening). Future requirements stay documented, not prematurely built.
7. Current earliest incomplete phase: **Phase 1** — see PHASE_STATUS.md
   blockers (single-brain violation, missing LangGraph, Ollama chains,
   no boot/footprint evidence).

## Hard constraints

- Mark-LVIII is CC BY-NC 4.0, reference-only. Clean-room, behaviour-only
  ports into AYAT-by-google; never copy its code. Quarantined branch
  `feat/mark-lviii-blueprint-merge-2026-12-13` (@ebe6c4c) stays frozen:
  do not merge or push to it. Its history contains a compromised key
  (`config/certs/jarvis.key`) — owner must rotate.
- Secrets: Windows Credential Manager/DPAPI; redacted in logs/UI; masked in
  config. Never commit `.env` values or tokens (a PAT pasted in chat
  2026-12-13 must be revoked by the owner).
- Backend binds loopback by default; LAN/mobile requires pairing auth.
- Risk tiers L0–L3: destructive/public/irreversible actions need fresh
  explicit approval with exact scope shown (core/confirm pattern).
- Tests: Python `python -m unittest discover -s ayat_runtime/tests`
  (stdlib unittest is canonical; do not migrate runner unasked);
  TS `npm run test:unit`; type-check `npx tsc --noEmit`.

## Runtime map (actual, 2026-12-14)

`server.ts` gateway :3000 → stdio JSON-RPC → `ayat_runtime/daemon.py`
(single `AyatRuntimeContainer`) → brain/worker/policy/memory/tools → SQLite
(`ayat_runtime/data/ayat.sqlite3`). FastAPI :8000 is a parallel thinner
surface over the same container. `desktop_qt.py` is a PySide shell only.
Details: SYSTEM_ARCHITECTURE.md.
