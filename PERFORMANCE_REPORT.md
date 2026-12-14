# AYAT — Performance Report (samples only — PERF-01 NOT VERIFIED)

No benchmarks were invented. Timestamped samples 2026-12-14, target host
(Windows 11, 20 logical cores per system.health):

| Metric | Sample | Note |
|---|---|---|
| Tool exec (system.health) | 52ms | live, includes bridge round-trip |
| Python processes | ~12 alive, RSS 4–80MB each | daemon+survey shells; idle CPU 0.0% sampled |
| Gateway uptime before hang | 3089s | then P0-1 silent hang (see KNOWN_ISSUES) |
| Worker ticks | 1501 ticks, 0 processed | idle poll healthy |
| Model footprint | none loaded | silero/whisper/piper models absent → lazy = 0 |

Not measured (requires instrumented run on target PC): startup-to-ready
duration, idle RAM attributed to AYAT alone, 3D GPU%, voice E2E latency,
barge-in latency, DB query timings. Directive forbids always-on servers:
current daemons are gateway+supervised python only; worker is in-process.
