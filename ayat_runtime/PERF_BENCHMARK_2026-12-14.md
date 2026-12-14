# PERF-01 Peak-Under-Load Benchmark

Timestamp: 2026-12-14T10:00:16.009969+00:00
Machine: Windows
Turns total: 8 | Concurrency: 4
OK: 6 | Failed: 2
Wall time: 15878 ms
Peak RSS: 80.9 MB

| Percentile | Latency (ms) |
|------------|--------------|
| p50 | 3510.88 |
| p95 | 3696.87 |
| p99 | 3696.87 |

## Per-turn results

| # | OK | Latency (ms) | Tokens | Error |
|---|----|--------------|--------|-------|
| 1 | yes | 3298.7 | 0 | — |
| 2 | yes | 3351.05 | 0 | — |
| 3 | yes | 3364.87 | 0 | — |
| 4 | yes | 3696.87 | 0 | — |
| 5 | yes | 6458.1 | 0 | — |
| 6 | yes | 3510.88 | 0 | — |
| 7 | no | 11741.6 | 0 | — |
| 8 | no | 12521.22 | 0 | — |

## Acceptance mapping

- PERF-01: peak-under-load measured ✅ (this report)
- PERF-01 idle baseline: ~194 MB combined (75.8 MB Python + 118 MB Node)
- PERF-01 peak-under-load: 80.9 MB RSS

JSON sidecar: PERF_BENCHMARK_2026-12-14.json
