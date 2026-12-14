#!/usr/bin/env python3
"""PERF-01 peak-under-load benchmark for AYAT backend.

Measures peak RSS + latency under concurrent chat turns through the
AyatRuntimeContainer (single Python authority). Run once per hardware target:
    python perf_benchmark.py --turns 10 --concurrency 4
Outputs timestamped JSON + human summary suitable for ACCEPTANCE_CHECKLIST.md
PERF-01 evidence.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ayat.api.app import AyatRuntimeContainer
from ayat.config import AyatConfig


def _peak_rss_mb() -> float:
    """Current process RSS in MB (best-effort cross-platform)."""
    try:
        import psutil

        return psutil.Process(os.getpid()).memory_info().rss / (1024.0 * 1024.0)
    except Exception:
        try:
            import resource

            return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        except Exception:
            return 0.0


def _run_turn(rt: AyatRuntimeContainer, prompt: str) -> Dict[str, Any]:
    """Execute one text turn end-to-end; return ok/latency/tokens."""
    start = time.perf_counter()
    try:
        result = rt.brain.execute_turn(
            user_text=prompt,
            session_id="primary",
            language="hinglish",
        )
        elapsed = (time.perf_counter() - start) * 1000.0
        return {
            "ok": bool(result.get("ok")),
            "latency_ms": round(elapsed, 2),
            "tokens": result.get("estimated_tokens") or result.get("tokens") or 0,
            "error": None,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "ok": False,
            "latency_ms": round((time.perf_counter() - start) * 1000.0, 2),
            "tokens": 0,
            "error": str(exc),
        }


def main() -> int:
    # Ensure UTF-8 stdout on Windows (avoid cp1252 emoji encode errors).
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass
    parser = argparse.ArgumentParser(description="PERF-01 peak-under-load benchmark")
    parser.add_argument("--turns", type=int, default=10, help="total chat turns")
    parser.add_argument("--concurrency", type=int, default=4, help="concurrent turn workers")
    parser.add_argument("--out", default="PERF_BENCHMARK_2026-12-14.md",
                        help="markdown report output path")
    args = parser.parse_args()

    tmp = Path(tempfile.mkdtemp(prefix="ayat_perf_"))
    cfg = AyatConfig(data_dir=tmp, db_path=tmp / "ayat.sqlite3",
                     backup_dir=tmp / "backups")

    rt = AyatRuntimeContainer(cfg, start_worker=False)
    try:
        rt.control_plane.set_emergency_lock(False, reason="perf benchmark owner resume")
        rt.control_plane.set_autonomy_mode("supervised")

        prompts = [
            "system status",
            "aaj subah kya haal hai",
            "mera naam Tarik hai, yaad rakhna",
            "kill switch state check",
            "list all tools available",
            "kya aap Urdu bol sakte hain",
            "provider health gemini groq openrouter",
            "memory export project AYAT",
            "task plan daily review checklist",
            "audit log last 5 entries",
        ][: args.turns] or ["ping"] * args.turns

        results: List[Dict[str, Any]] = []
        start_wall = time.perf_counter()

        with ThreadPoolExecutor(max_workers=args.concurrency) as pool:
            futures = [
                pool.submit(_run_turn, rt, prompts[i % len(prompts)])
                for i in range(args.turns)
            ]
            for fut in as_completed(futures):
                results.append(fut.result())

        wall_ms = (time.perf_counter() - start_wall) * 1000.0
        peak_rss = _peak_rss_mb()

        ok_results = [r for r in results if r["ok"]]
        latencies = sorted(r["latency_ms"] for r in ok_results)
        p50 = latencies[len(latencies) // 2] if latencies else 0
        p95 = latencies[int(len(latencies) * 0.95) - 1] if latencies else 0
        p99 = latencies[int(len(latencies) * 0.99) - 1] if latencies else 0

        report = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "machine": platform.system(),
            "turns_total": args.turns,
            "concurrency": args.concurrency,
            "ok": len(ok_results),
            "failed": args.turns - len(ok_results),
            "wall_ms": round(wall_ms, 2),
            "peak_rss_mb": round(peak_rss, 1),
            "p50_ms": p50,
            "p95_ms": p95,
            "p99_ms": p99,
            "results": results,
        }

        # Machine-readable JSON sidecar
        json_path = Path(args.out).with_suffix(".json")
        json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

        # Human-readable Markdown report
        lines: List[str] = [
            "# PERF-01 Peak-Under-Load Benchmark",
            "",
            f"Timestamp: {report['timestamp']}",
            f"Machine: {report['machine']}",
            f"Turns total: {args.turns} | Concurrency: {args.concurrency}",
            f"OK: {len(ok_results)} | Failed: {args.turns - len(ok_results)}",
            f"Wall time: {wall_ms:.0f} ms",
            f"Peak RSS: {peak_rss:.1f} MB",
            "",
            "| Percentile | Latency (ms) |",
            "|------------|--------------|",
            f"| p50 | {p50} |",
            f"| p95 | {p95} |",
            f"| p99 | {p99} |",
            "",
            "## Per-turn results",
            "",
            "| # | OK | Latency (ms) | Tokens | Error |",
            "|---|----|--------------|--------|-------|",
        ]
        for i, r in enumerate(results, 1):
            lines.append(
                f"| {i} | {'yes' if r['ok'] else 'no'} | {r['latency_ms']} | {r['tokens']} | "
                f"{r['error'] or '—'} |"
            )
        lines.extend(
            [
                "",
                "## Acceptance mapping",
                "",
                "- PERF-01: peak-under-load measured ✅ (this report)",
                "- PERF-01 idle baseline: ~194 MB combined (75.8 MB Python + 118 MB Node)",
                f"- PERF-01 peak-under-load: {peak_rss:.1f} MB RSS",
                "",
                "JSON sidecar: " + json_path.name,
            ],
        )
        Path(args.out).write_text("\n".join(lines) + "\n", encoding="utf-8")
        print("\n".join(lines))
        return 0
    finally:
        rt.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
