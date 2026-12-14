# AYAT — Changelog

## 2026-12-14 — Phase 0 audit & repair pass
- Fixed stale TS auth test (header-only tokens) → 17/17.
- Gateway: clientError/tlsClientError handlers (P0-1 silent-hang fix).
- Docs: ARCHITECTURE_MAP, DEPENDENCY_MAP, INTEGRATION_MATRIX,
  TOOL_VERIFICATION, API_CONTRACTS, FEATURE_TRACEABILITY (docs/) +
  PHASE_STATUS, ACCEPTANCE_CHECKLIST, ROADMAP_92_STATUS, TEST_RESULTS,
  PERFORMANCE_REPORT, SECURITY_AND_LICENSE_AUDIT, KNOWN_ISSUES (root).
- Baseline evidence: Python 81/81, TSC clean, live gateway/daemon probes,
  mic capture probe. P0-2 chat fix in flight (see KNOWN_ISSUES).

## 2026-12-14 — slices (sibling sessions, commits 93ab16b/f5ec0ef/4ebf175)
- Wireframe avatar + Silero VAD slice 1; wake-word slice 2; Playwright
  browser reads slice 5. All clean-room per UNIFICATION_PLAN licence law.
