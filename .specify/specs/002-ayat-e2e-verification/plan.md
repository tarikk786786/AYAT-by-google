# Plan 002: AYAT End-to-End Verification & Research/Upgrade Pipeline Repair

## Phase 1: Windows Desktop Boot & Host Routing
1. Fix `BootSequence.tsx` & `AyatLauncher.cs`:
   - `BootSequence.tsx` uses React state (`stage`) and `onCompleteRef` so re-renders from health polling never reset the timer.
   - `AyatLauncher.cs` targets `https://localhost:3100` with `--allow-insecure-localhost` (no `--ignore-certificate-errors` banner).
   - Rebuild `dist/` and `AYAT.exe`, verify launch, `/api/health/live`, `/api/health/ready`, and `/api/health`.

## Phase 2: Hinglish/Urdu Voice & Brain Verification
1. Run `test_ayat_runtime.py`, `test_speech_io.py`, `test_vad_silero.py`, `test_wake_word.py`, `test_backend_hardening.py`.
2. Verify Faster-Whisper, Silero VAD, Piper feminine models (`hi_IN-priyamvada-medium.onnx`, `ur_PK-aegis_female-medium.onnx`), and barge-in controller.

## Phase 3: OODA Research Discovery & Evolution Pipeline (`research_discovery.py`, `evolution_engine.py`, `app_factory.py`)
1. `research_discovery.py`:
   - Track both accepted and rejected candidates (with explicit rejection reasons: license, paid/cost marker, private/archived, duplicate).
   - Deduplicate against already-known discoveries by repo ID / normalized source URL.
   - Return explicit `status: "no_upgrade_needed"` with summary when no candidate merits an upgrade.
2. `evolution_engine.py`:
   - Add `run_ooda_cycle()` + wire `background_maintenance_tick()` to run OODA discovery & evaluation (with duplicate-run guard, `active_runs` lock, and crash/restart recovery for interrupted `running` runs).
   - Replace synthetic `evaluate_candidate` default with real scoped patch support (`target_rel_path` + `patch_content` / `patch_fn` on isolated worktree, recording real unified `diff`, test results, and resource impact).
   - Honor `sandbox_status()` honestly if Docker/Podman sandbox is unavailable unless running isolated stdlib/Python test-suite verification explicitly flagged.
   - Add `activate_release_candidate()` requiring explicit owner approval, running post-activation health check (`health_check_fn`), and automatically invoking `rollback_run()` on failure while preserving SQLite user data, config, memory, and pending tasks.
3. `server.ts` & `src/screens/OperationsScreens.tsx`:
   - Expose `/api/evolve/ooda` (Run Now), `/api/evolve/schedule` (weekly schedule, pause/resume/cancel), `/api/evolve/activate` (owner-approved activation + health-checked auto-rollback).
   - Add full Research & Upgrade Control Center panel to `UpdatesReliabilityScreen`.

## Phase 4: Proof Suite & PR #23 Delivery
1. Add `ayat_runtime/tests/test_evolve_pipeline_proof.py` covering all 7 proof scenarios:
   - Real discovery -> scoped patch -> isolated test -> staged RC
   - Duplicate trigger blocked
   - Restart recovery of interrupted run
   - Unavailable sandbox honesty
   - Failed regression test blocks RC
   - Rejected activation leaves live code untouched
   - Failed post-activation health check triggers auto-rollback preserving SQLite data/memory/tasks
2. Run all TS + Python suites, rebuild `dist/` + `AYAT.exe`, commit, push to `feat/ayat-complete-merge`, and update Draft PR #23.
