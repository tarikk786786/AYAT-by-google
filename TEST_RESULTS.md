# AYAT — Test Results (2026-12-14 baseline)

| Suite | Command | Result |
|---|---|---|
| Python (8 modules) | unittest: test_ayat_runtime, test_wake_word, test_vad_silero, test_browser_control, test_speech_io, test_app_factory, test_hindsight_adapter, test_backend_hardening | **81/81 OK** (53.6s) |
| TS unit | tsx --test src/lib/ayatEngine.test.ts | **17/17** (after P0-5 fix below) |
| TSC | tsc --noEmit | clean |
| Live gateway | /api/health, /runtime/status, /tools exec, /phases, /providers, /chat | health/tools/phases ✔; chat ✘ P0-2 |
| Mic capture | sounddevice 1.5s @16k | ✔ 24000 samples, RMS 0.018 (room tone) |

P0-5 (fixed this pass): TS registry test still asserted query-string tokens
while code had correctly moved to header auth. Test updated to assert tokens
NEVER appear in URLs; code unchanged. 17/17 after fix.

Known test-runner wart: `npm run test:python` uses `python3 -m unittest
discover -s ayat_runtime/tests` which fails import discovery on this host
(start dir not importable without -t/package root) — explicit module list
above is the working invocation; recorded in KNOWN_ISSUES.
