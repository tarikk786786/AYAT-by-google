# Engineering workflow rules (from owner directive 2026-12-14)

- Stop adding UI features/decorative animations/isolated modules/new
  frameworks until product + repo understood from evidence.
- Implement one complete, testable capability at a time through its full
  real execution path. After every change: relevant tests + connected
  components + actual runtime behaviour + regressions fixed + evidence
  recorded + working Git checkpoint.
- Installed ≠ implemented ≠ connected ≠ verified. Never claim a status
  without linked evidence; downgrade freely when evidence is absent.
- No Ollama, no mandatory paid services, no heavy always-on processes,
  no competing brains. One Python authority owns conversation/task/tool/
  approval/audit state.
- Respect blueprint phase sequencing; document future phases without
  building them early.
- Keep `docs/knowledge-base/*` synchronized with actual code and test
  evidence after every capability change. Update PHASE_STATUS.md,
  INTEGRATION_MATRIX.md, ACCEPTANCE_CHECKLIST.md, ROADMAP_92_STATUS.md.
