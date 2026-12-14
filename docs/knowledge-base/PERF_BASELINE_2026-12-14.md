# PERF-01 Baseline — measured 2026-12-14 on the target PC

Method: fresh `AyatRuntimeContainer` in a subprocess (temp DB), psutil RSS,
plus `server.ts` gateway measurement. Numbers are this machine only; re-run
after hardware changes. Scripts were throwaway probes in the audit session;
recreate from the values below to reproduce.

## Hardware profile

- OS: Windows 11 Pro 10.0.26300 (SP0)
- CPU: Intel64 Family 6 Model 154 Stepping 3 (Intel Core i5-12450H class, 12th gen mobile)
- GPU/VRAM: not profiled in this pass (no psutil/gpu probe run) — open item

## Python runtime (daemon container, idle, worker off)

| Metric | Value | Notes |
|---|---|---|
| Import time | 0.61 s | ayat.config + container imports |
| Container construct (cold, fresh DB) | 2.05 s | includes migrations + brain graph + SqliteSaver setup |
| Idle RSS (psutil, after 3 s) | **75.8 MB** | 24 threads, 0 child processes |
| Idle CPU (0.5 s sample) | 0.0 % | worker stopped; gateway-supervised daemon with worker on will differ |
| Graph status | available, sqlite checkpointer | brain_checkpoints.sqlite3 = 0.02 MB after construct |
| DB integrity | ok | |
| Clean shutdown | 0.01 s, no orphan children | BOOT-02 process evidence (subprocess exited cleanly) |

Caveat: worker OFF in this probe (daemon normally runs with worker on via
gateway `start_worker` path in FastAPI main; daemon.py path uses
`start_worker=False` by default container construction — verify in
production launch path before quoting as full-system idle).

## Node gateway (server.ts)

| Metric | Value |
|---|---|
| Cold start to listening (:3000) | ~0.9 s (tsx boot + express listen) |
| Idle RSS | ~118 MB (node + tsx loader) |
| Health endpoint latency | <10 ms local |

## Full-system idle estimate (gateway + daemon)

~75.8 MB (Python) + ~118 MB (Node) ≈ **194 MB combined idle RSS** on this PC
at audit time, before any brain turn. No Ollama, no always-on inference
server (BRAIN-02 satisfied structurally). Peak under a chat turn not yet
measured — PERF-01 remains partially open (peak + latency-under-load).

## Acceptance mapping

- BOOT-01: partially evidenced (documented launch path exists; Windows
  shortcut cold-start on target PC still to be drilled by owner).
- BOOT-02: evidenced for the Python container (0.01 s clean shutdown, zero
  children). Full gateway+daemon orphan drill still needed.
- PERF-01: idle measured; peak/latency still open.
- BRAIN-03: no local inference configured (correctly gated); any future
  on-device model needs its own footprint report before enabling.
