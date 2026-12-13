"""
core/audit.py — a tamper-evident, append-only audit log (blueprint §9, §12).

WHAT IT IS
    One JSON line per event in `memory/audit.log.jsonl`: approvals, tool
    executions, task state changes, denials, provider selections, config
    changes that affect trust. Each line carries the previous line's hash,
    so editing history afterwards breaks the chain and is detectable —
    "append-only in spirit, tamper-evident in fact", which is the most an
    honest local file can promise.

WHAT IT IS NOT
    It is not a second database and never becomes one. Events are small,
    synchronous appends on a locked handle; a failed write logs to stderr
    and returns False rather than raising into whatever was being audited.
    Auditing must never be the reason a legitimate action fails — but a
    *denied* action is always recorded, before the denial is returned.

SECRETS
    Known secret-shaped keys are redacted before anything touches disk,
    and values that look like keys (long token-shaped strings) are masked.
    The log is local-only and gitignored with the rest of `memory/`, but
    redaction is defence in depth, not reliance on the ignore working.

CORRELATION
    Every event carries `rid` (request id), `task_id` and `actor` when the
    caller has them, so one user request can be traced across the plan,
    the approval, the task and the tool call that followed it.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from pathlib import Path

_LOCK = threading.Lock()
_LAST_HASH = ""
_MAX_LINE = 4000
_REDACT_KEYS = {"api_key", "apikey", "key", "token", "password", "secret",
                "authorization", "credential", "credentials", "pin"}
_TOKENISH = re.compile(r"[A-Za-z0-9_\-]{32,}")


def _path() -> Path:
    try:
        from core.paths import data
        return data("memory", "audit.log.jsonl")
    except Exception:
        return Path(__file__).resolve().parent.parent / "memory" / "audit.log.jsonl"


def _redact(obj):
    if isinstance(obj, dict):
        return {k: ("***" if str(k).lower() in _REDACT_KEYS else _redact(v))
                for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_redact(v) for v in obj]
    if isinstance(obj, str):
        if _TOKENISH.fullmatch(obj.strip()):
            return "***"
        return obj
    return obj


def _chain_prev(path: Path) -> str:
    """Hash of the last record on disk, so the chain survives restarts."""
    global _LAST_HASH
    if _LAST_HASH:
        return _LAST_HASH
    try:
        if path.exists() and path.stat().st_size:
            with path.open("rb") as fh:
                fh.seek(max(0, path.stat().st_size - 65536))
                tail = fh.read().decode("utf-8", "replace").strip().splitlines()
            for line in reversed(tail):
                try:
                    rec = json.loads(line)
                    if rec.get("hash"):
                        _LAST_HASH = str(rec["hash"])
                        break
                except Exception:
                    continue
    except Exception:
        pass
    return _LAST_HASH


def record(event: str, *, actor: str = "", rid: str = "", task_id: str = "",
           detail: dict | None = None) -> bool:
    """Append one chained, redacted event. True when it reached disk."""
    global _LAST_HASH
    path = _path()
    rec = {
        "ts": time.time(),
        "event": str(event)[:80],
        "actor": str(actor or "")[:80],
        "rid": str(rid or "")[:64],
        "task_id": str(task_id or "")[:64],
        "detail": _redact(detail or {}),
    }
    with _LOCK:
        rec["prev"] = _chain_prev(path)
        body = json.dumps(rec, ensure_ascii=False, sort_keys=True)
        rec["hash"] = hashlib.sha256(
            (rec["prev"] + "|" + body).encode("utf-8")).hexdigest()[:32]
        line = json.dumps(rec, ensure_ascii=False)
        if len(line) > _MAX_LINE:
            rec["detail"] = {"truncated": True}
            line = json.dumps(rec, ensure_ascii=False)[:_MAX_LINE]
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
            _LAST_HASH = rec["hash"]
            return True
        except Exception as exc:  # never raise into the audited action
            print(f"[Audit] ⚠️ could not write ({type(exc).__name__}: {exc})")
            return False


_HASHED_FIELDS = ("ts", "event", "actor", "rid", "task_id", "detail", "prev")


def _recompute_hash(rec: dict) -> str:
    body_rec = {k: rec.get(k, "" if k != "detail" else {}) for k in _HASHED_FIELDS}
    body = json.dumps(body_rec, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(
        (str(rec.get("prev", "")) + "|" + body).encode("utf-8")).hexdigest()[:32]


def verify(path: Path | None = None) -> tuple[bool, int, str]:
    """Replay the chain. (ok, records_checked, where_it_broke).

    Recomputes each record's hash from its fields and checks the `prev`
    linkage, so editing any field of any line — the classic way to rewrite
    history — breaks verification at that line."""
    path = path or _path()
    if not path.exists():
        return True, 0, ""
    prev, n = "", 0
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except Exception as exc:
        return False, 0, f"unreadable: {exc}"
    for i, line in enumerate(lines, 1):
        if not line.strip():
            continue
        try:
            rec = json.loads(line)
        except Exception:
            return False, n, f"line {i}: not JSON"
        if rec.get("prev", "") != prev:
            return False, n, f"line {i}: chain break (prev mismatch)"
        if rec.get("hash") and rec["hash"] != _recompute_hash(rec):
            return False, n, f"line {i}: hash mismatch (record was edited)"
        prev = str(rec.get("hash", "") or "")
        n += 1
    return True, n, ""


# Convenience names for the call sites that matter most.
def approval(plan_role: str, risk: int, outcome: str, **kw) -> bool:
    return record("approval", detail={"role": plan_role, "risk": risk,
                                        "outcome": outcome}, **kw)


def tool_call(tool: str, ok: bool, **kw) -> bool:
    return record("tool", detail={"tool": tool, "ok": bool(ok)}, **kw)


def denial(reason: str, **kw) -> bool:
    return record("denial", detail={"reason": str(reason)[:200]}, **kw)
