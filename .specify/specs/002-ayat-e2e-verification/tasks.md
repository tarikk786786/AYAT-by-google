# Tasks 002: AYAT End-to-End Verification & Research/Upgrade Pipeline

- [x] T001 Audit `4044b85` / `fix/ayat-merged-feature-verification` (missing in repo; verified fixes in `30d26d6`), `Mark-LVIII` (`ebe6c4c`), `Desktop/AYAT-JARVIS`, `fullstack-agent`, `infinibot-os`
- [x] T002 Fix `BootSequence.tsx` infinite reset & `AyatLauncher.cs` `--ignore-certificate-errors` banner; rebuild `dist/` and `AYAT.exe`
- [x] T003 [P] Upgrade `research_discovery.py` with candidate deduplication, explicit reject reasons, and `no_upgrade_needed` state
- [x] T004 Upgrade `evolution_engine.py` with OODA cycle, duplicate-run guard, restart recovery, real scoped patch + unified diff, sandbox status check, owner-approved activation, and post-activation health check + auto-rollback
- [x] T005 Wire `/api/evolve/ooda`, `/api/evolve/schedule`, `/api/evolve/activate`, and `UpdatesReliabilityScreen` Research & Upgrade Pipeline controls
- [x] T006 Add `ayat_runtime/tests/test_evolve_pipeline_proof.py` testing all 7 proof scenarios
- [x] T007 Run full TypeScript + Python suites, rebuild `AYAT.exe`, commit, push, and update Draft PR #23
