"""
AYAT Persistent Supervised Python Daemon (daemon.py)

Single long-lived Python authority supervised by the Node Express gateway:
- Reads newline-delimited JSON-RPC frames from stdin.
- Writes protocol JSON responses strictly to dedicated stdout under a threading.Lock
  (redirects accidental prints/logs to stderr so stdout is NEVER corrupted).
- Maintains ONE shared AyatRuntimeContainer (SQLite WAL v3, Brain, LLM Router,
  Companion State, Tool Registry, MCP Client Manager, TrueBargeInController,
  ComputerControlService, BackupManager, PersistentTaskWorker).
- Supports streaming chunks (`brain.stream`), graceful cancellation, and clean shutdown.
"""

from __future__ import annotations

import concurrent.futures
import json
import os
import sys
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Set

from ayat.api.app import AyatRuntimeContainer
from ayat.config import AyatConfig
from ayat.security.permissions import redact_secrets
from bridge_cli import _handle as _legacy_handle, _write_audit

# Reserve original stdout strictly for JSON-RPC frames; redirect print() to stderr
_PROTOCOL_OUT = sys.stdout
sys.stdout = sys.stderr
_WRITE_LOCK = threading.Lock()


def _emit_frame(frame: Dict[str, Any]) -> None:
    line = json.dumps(frame, ensure_ascii=False)
    with _WRITE_LOCK:
        _PROTOCOL_OUT.write(line + "\n")
        _PROTOCOL_OUT.flush()


def _dispatch(
    rt: AyatRuntimeContainer,
    op: str,
    payload: Dict[str, Any],
    request_id: str,
    cancelled_ids: Set[str],
) -> Dict[str, Any]:
    if op == "ping":
        return {"ok": True, "pong": True, "pid": os.getpid(), "timestamp": datetime.now(timezone.utc).isoformat()}

    if op == "health":
        base = _legacy_handle(rt, "health", payload)
        base["pid"] = os.getpid()
        base["dbIntegrity"] = rt.db.check_integrity()
        base["worker"] = rt.worker.status()
        base["companion"] = rt.companion.get_state()
        base["computerControl"] = rt.computer_control.diagnostics()
        base["llmProviders"] = rt.llm_router.provider_summary()
        base["configuredLlmProviders"] = rt.llm_router.configured_providers()
        base["mcpServers"] = rt.mcp.list_servers()
        return base

    # --- CENTRALIZED PYTHON AI BRAIN ---
    if op == "brain.chat":
        res = rt.brain.execute_turn(
            user_text=str(payload.get("message", "")),
            session_id=str(payload.get("sessionId", "primary")),
            language=str(payload.get("language", "hinglish")),
            preferred_provider=payload.get("preferredProvider"),
            preferred_model=payload.get("preferredModel"),
        )
        if res.get("ok"):
            _write_audit(
                rt,
                "ayat_brain",
                "brain.turn_completed",
                {
                    "executionId": res.get("executionId"),
                    "providerId": res.get("providerId"),
                    "model": res.get("model"),
                    "intent": res.get("intent"),
                    "latencyMs": res.get("latencyMs"),
                    "toolCount": len(res.get("toolResults") or []),
                },
                session_id=str(payload.get("sessionId", "primary")),
            )
        return res

    if op == "brain.stream":
        def _on_chunk(chunk_text: str) -> None:
            if request_id in cancelled_ids:
                return
            _emit_frame(
                {
                    "type": "stream_chunk",
                    "requestId": request_id,
                    "delta": chunk_text,
                }
            )

        res = rt.brain.execute_turn(
            user_text=str(payload.get("message", "")),
            session_id=str(payload.get("sessionId", "primary")),
            language=str(payload.get("language", "hinglish")),
            preferred_provider=payload.get("preferredProvider"),
            preferred_model=payload.get("preferredModel"),
            on_chunk=_on_chunk,
        )
        if res.get("ok"):
            _write_audit(
                rt,
                "ayat_brain",
                "brain.stream_completed",
                {
                    "executionId": res.get("executionId"),
                    "providerId": res.get("providerId"),
                    "model": res.get("model"),
                    "intent": res.get("intent"),
                    "latencyMs": res.get("latencyMs"),
                },
                session_id=str(payload.get("sessionId", "primary")),
            )
        return res

    # --- COMPANION PERSONALITY & EMOTION ---
    if op == "companion.get":
        return {"ok": True, "companion": rt.companion.get_state()}

    if op == "companion.update":
        updated = rt.companion.update_state(dict(payload))
        _write_audit(rt, "ayat_brain", "companion.updated", {"mood": updated["mood"], "warmth": updated["warmth"]})
        return {"ok": True, "companion": updated}

    # --- REAL MCP LIFECYCLE ---
    if op == "mcp.list":
        return {"ok": True, "servers": rt.mcp.list_servers()}

    if op == "mcp.connect":
        srv_id = str(payload.get("id") or f"mcp-{uuid.uuid4().hex[:8]}")
        srv = rt.mcp.register_server(
            server_id=srv_id,
            name=str(payload.get("name", "Custom MCP Server")).strip(),
            transport=str(payload.get("transport", "mcp_stdio")).strip(),
            endpoint=str(payload.get("endpoint", "")).strip(),
            capabilities=list(payload.get("capabilities") or []),
        )
        _write_audit(rt, "mcp_client", "mcp.registered", {"serverId": srv_id, "transport": srv["transport"]})
        return {"ok": True, "server": srv}

    if op == "mcp.probe":
        srv_id = str(payload.get("id", ""))
        res = rt.mcp.connect_and_discover(srv_id)
        _write_audit(rt, "mcp_client", "mcp.probe", {"serverId": srv_id, "ok": res.get("ok"), "status": res.get("status")})
        return res

    if op == "mcp.disconnect":
        srv_id = str(payload.get("id", ""))
        res = rt.mcp.disconnect(srv_id)
        _write_audit(rt, "mcp_client", "mcp.disconnected", {"serverId": srv_id})
        return res

    # --- TOOL EXECUTION HISTORY & WORKER STATUS ---
    if op == "tools.history":
        limit = int(payload.get("limit", 40))
        return {"ok": True, "history": rt.tools.list_history(limit=limit)}

    if op == "worker.status":
        return {"ok": True, "worker": rt.worker.status()}

    if op == "worker.run_once":
        processed = rt.worker.run_once()
        return {"ok": True, "processed": processed, "worker": rt.worker.status()}

    # --- COMPUTER CONTROL & EMERGENCY STOP ---
    if op == "computer.diagnostics":
        return {"ok": True, "computerControl": rt.computer_control.diagnostics()}

    if op == "computer.emergency_stop":
        res = rt.computer_control.emergency_stop()
        _write_audit(rt, "computer_control", "computer.emergency_stop", res)
        return res

    if op == "computer.resume":
        res = rt.computer_control.resume()
        _write_audit(rt, "computer_control", "computer.resumed", res)
        return res

    # --- OWNER AUTH STORAGE (SQLite owner_auth table) ---
    if op == "auth.get_hash":
        conn = rt.db.connect()
        try:
            row = conn.execute("SELECT password_hash, salt, updated_at FROM owner_auth WHERE id = 'owner'").fetchone()
            return {
                "ok": True,
                "claimed": bool(row),
                "passwordHash": row["password_hash"] if row else None,
                "salt": row["salt"] if row else None,
                "updatedAt": row["updated_at"] if row else None,
            }
        finally:
            conn.close()

    if op == "auth.claim_hash":
        pw_hash = str(payload.get("passwordHash", "")).strip()
        salt = str(payload.get("salt", "")).strip()
        if not pw_hash or not salt:
            return {"ok": False, "error": "Hash and salt required."}
        now = datetime.now(timezone.utc).isoformat()
        conn = rt.db.connect()
        try:
            existing = conn.execute("SELECT id FROM owner_auth WHERE id = 'owner'").fetchone()
            if existing:
                return {"ok": False, "error": "Owner passcode has already been claimed."}
            conn.execute(
                "INSERT INTO owner_auth (id, password_hash, salt, updated_at) VALUES ('owner', ?, ?, ?)",
                (pw_hash, salt, now),
            )
            conn.commit()
            _write_audit(rt, "security", "owner_auth.claimed", {"claimedAt": now})
            return {"ok": True, "claimed": True, "updatedAt": now}
        finally:
            conn.close()

    # Delegate all standard operations to bridge_cli._handle on the SAME persistent container
    return _legacy_handle(rt, op, payload)


def main() -> int:
    rt = AyatRuntimeContainer(AyatConfig.from_env(), start_worker=True)
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=6, thread_name_prefix="ayat-rpc")
    cancelled_ids: Set[str] = set()
    shutdown_event = threading.Event()

    def _run_request(req: Dict[str, Any]) -> None:
        req_id = str(req.get("requestId", ""))
        op = str(req.get("op", ""))
        payload = dict(req.get("payload") or {})
        try:
            result = _dispatch(rt, op, payload, req_id, cancelled_ids)
            _emit_frame({"type": "response", "requestId": req_id, "ok": bool(result.get("ok", True)), "result": result})
        except Exception as exc:  # noqa: BLE001
            clean = redact_secrets(str(exc))
            _emit_frame(
                {
                    "type": "response",
                    "requestId": req_id,
                    "ok": False,
                    "error": clean,
                    "result": {"ok": False, "error": clean},
                }
            )
        finally:
            cancelled_ids.discard(req_id)

    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
            except json.JSONDecodeError as exc:
                sys.stderr.write(f"[ayat-daemon] Invalid JSON frame: {exc}\n")
                sys.stderr.flush()
                continue

            op = str(req.get("op", ""))
            req_id = str(req.get("requestId", ""))

            if op == "runtime.cancel":
                target = str((req.get("payload") or {}).get("targetRequestId", ""))
                if target:
                    cancelled_ids.add(target)
                continue

            if op == "runtime.shutdown":
                _emit_frame({"type": "response", "requestId": req_id, "ok": True, "result": {"ok": True, "shuttingDown": True}})
                shutdown_event.set()
                break

            executor.submit(_run_request, req)
    finally:
        rt.shutdown()
        executor.shutdown(wait=False, cancel_futures=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
