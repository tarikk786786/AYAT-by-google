# Specification 002: AYAT End-to-End Merge Verification & Research/Upgrade Pipeline Repair

**Branch**: `feat/ayat-complete-merge`  
**Base**: `origin/main` (`6967cb0`) + `feat/ayat-blueprint-ui-avatar` (`778672d`)  
**PR**: Draft PR #23 (`https://github.com/tarikk786786/AYAT-by-google/pull/23`)

---

## 1. Source Lineage & `4044b85` Recovery Audit

| Source | Ref / Location | License | Status in `feat/ayat-complete-merge` | Notes |
|---|---|---|---|---|
| `tarikk786786/AYAT-by-google` | `origin/main` @ `6967cb0` + `feat/ayat-blueprint-ui-avatar` @ `778672d` | Project / MIT | Merged (`250707f`) | Canonical single-brain runtime (`server.ts`, `ayat_runtime/`, `src/`, `AYAT.exe`) |
| `fix/ayat-merged-feature-verification` @ `4044b85` | Searched local & `origin` | N/A | **Source missing** in this repo; fixes verified in `30d26d6` | Partial chat stream preservation (`src/lib/ayatClient.ts`), probe vs authenticated host separation (`src/App.tsx`), Hinglish/Urdu spoken contract (`config.py`, `language_policy.py`, `VoiceLabScreen.tsx`) |
| `FatihMakes/Mark-LVIII` | `feat/mark-lviii-blueprint-merge-2026-12-13` @ `ebe6c4c` (frozen) | CC BY-NC 4.0 (reference-only) | Reference-only (clean-room) | Not merged per `CLAUDE.md` clean-room rule; optional bridge in `Mark-LVIII/core/ayat_backend.py` |
| `Desktop/AYAT-JARVIS` | `C:\Users\tarik\Desktop\AYAT-JARVIS` (not a git repo) | Project alias | Consolidated | FastAPI/SQLite standalone snapshot superseded by `ayat_runtime/` + `server.ts` (`ONE_PROJECT.md`) |
| `jaredrhod/fullstack-agent` | `../fullstack-agent/` | AGPL-3.0-or-later | Clean-room `.voice_state` signal bus | `ayat_runtime/ayat/voice/signal_bus.py` |
| `MrYungCEO/infinibot-os` | `MrYungCEO/infinibot-os` | FSL-1.1-ALv2 (source-available) | Reference-only | 4-column Task Kanban Board independently implemented in `src/screens/WorkspaceScreens.tsx` |
| 14 Dashboard UI References | `Cypher-AI`, `samantha-ui`, `agent-starter-react`, `langfuse`, `OpenHands`, `glances`, `amnis`, `litellm`, `inspector`, `xyflow`, `khoj`, `infisical`, `sonner`, `shadcn/ui` | MIT / Apache-2.0 / LGPL-3.0 / AGPL-3.0 | UI patterns + MIT libs (`three`, `@xyflow/react`, `recharts`, `lucide-react`) | Connected to `ayat_runtime` via `server.ts` |

---

## 2. Traced Execution Paths & Identified Root Failures

### A. Windows EXE Boot & Launch (`AYAT.exe` -> `BootSequence.tsx`)
- **Failure 1**: `src/App.tsx:1223` passes inline `onComplete={() => setBootComplete(true)}` to `<BootSequence>`, causing `useEffect([reducedMotion, done, onComplete])` to reset `start = performance.now()` on every health-poll re-render; additionally `BootSequence.tsx` used `stageRef` instead of React state so the boot progress bar and stage text froze at `INITIALIZING AYAT RUNTIME...`.
- **Failure 2**: `scripts/AyatLauncher.cs:87` passed `--ignore-certificate-errors` to Edge, displaying an unsupported-flag security warning banner. Switching primary target to `https://localhost:3100` with `--allow-insecure-localhost` avoids the banner.

### B. Automatic Research & Upgrade Pipeline (`evolution_engine.py`, `research_discovery.py`, `app_factory.py`, `task_worker.py`)
1. **Weekly Scheduler / `background_maintenance_tick()` (`evolution_engine.py:204-208`)**:
   - Currently ONLY calls `self.architecture.scan_defects()`.
   - Does NOT run OODA research discovery (`research_discovery.discover()`), does NOT evaluate/deduplicate candidates, and has NO duplicate-run guard.
2. **Run Now / `run_autonomous_cycle()` (`evolution_engine.py:331-523`)**:
   - Acquires a lock only on `worktree/{safe_mod}` (does not prevent duplicate concurrent cycles with the same objective/schedule).
   - Writes a synthetic `# Baseline` + `def evaluate_candidate(x: int) -> int: return x * 2` inside `worktree_dir` instead of applying a scoped patch to an actual AYAT target file on an isolated worktree.
   - Runs only `py_compile`/`ast.parse` on that dummy file (`_verify_sandbox_python`), NOT AYAT's Python/TS regression suite, and ignores `app_factory.sandbox_status()` when Docker/Podman is unavailable.
3. **Research Selection & Evaluation (`research_discovery.py:211-375`)**:
   - Fetches GitHub & HN Algolia and filters by SPDX license + free-cost markers, but discards rejected candidates without recording per-candidate rejection reasons or explicit `"No upgrade needed"` outcomes.
4. **Activation, Health Check & Auto-Rollback (`evolution_engine.py:624-674`, `app_factory.py:774-960`)**:
   - `rollback_run()` exists and restores `snapshots_dir` manifests, but live activation has no post-activation health check that automatically rolls back on failure while preserving SQLite user data, config, memory, and pending tasks.
5. **Frontend Controls (`UpdatesReliabilityScreen`, `FactoryScreens.tsx`)**:
   - `UpdatesReliabilityScreen` only shows `Supervisor Reliability & Bounded Self-Repair`; it lacks weekly schedule configuration, Run Now, pause/cancel/retry, last/next run, discovered sources with accept/reject reasons, real code diff, test evidence, release approval, installed version, and rollback controls.

---

## 3. Acceptance Criteria
1. `AYAT.exe` launches cleanly to `AYAT Studio` without hanging on `AYAT · BOOT` and without the `--ignore-certificate-errors` Edge banner.
2. Hinglish & Urdu voice/STT/TTS contract verified (`test_ayat_runtime.py`, `test_speech_io.py`, `test_vad_silero.py`, `test_wake_word.py`).
3. OODA automatic research & upgrade pipeline supports:
   - Real upstream discovery -> deduplication -> license/cost/dep filtering with recorded accept/reject reasons -> `"No upgrade needed"` when nothing merits a change.
   - Scoped patch against real AYAT file in isolated worktree + isolated sandbox check (honestly blocking if Docker/Podman sandbox is unavailable).
   - Duplicate trigger prevention, interrupted-run recovery on restart, staged versioned RC with rollback target, owner-approved activation, and post-activation health check with automatic rollback preserving SQLite user data/memory/tasks.
4. Proof suite (`test_evolve_pipeline_proof.py`) demonstrates all 7 required scenarios + full TS/Python checks pass.
