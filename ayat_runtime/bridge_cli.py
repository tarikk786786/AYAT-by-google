"""
AYAT Runtime JSON Bridge CLI — Allows the Node/Express Gateway (server.ts) to delegate
conversation, brain context, memory (SQLite FTS5), task, schedule, approval, MCP server,
tool, voice barge-in, backup, settings, hardware, and audit operations directly to the
authoritative Python AYAT SQLite + FTS5 runtime.
"""

from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from ayat.api.app import AyatRuntimeContainer
from ayat.config import AyatConfig
from ayat.security.permissions import redact_secrets


def _write_audit(
    rt: AyatRuntimeContainer,
    source: str,
    event_type: str,
    payload: Dict[str, Any],
    session_id: str = "primary",
    task_id: str | None = None,
) -> Dict[str, Any]:
    event_id = f"aud-{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc).isoformat()
    corr_id = f"corr-{uuid.uuid4().hex[:8]}"
    clean_payload = json.loads(redact_secrets(json.dumps(payload, ensure_ascii=False)))
    conn = rt.db.connect()
    try:
        conn.execute(
            """
            INSERT INTO audit_events (event_id, timestamp, session_id, task_id, source, type, schema_version, correlation_id, payload_json)
            VALUES (?, ?, ?, ?, ?, ?, '1.0', ?, ?)
            """,
            (
                event_id,
                now,
                session_id,
                task_id,
                source,
                event_type,
                corr_id,
                json.dumps(clean_payload, ensure_ascii=False),
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return {
        "eventId": event_id,
        "timestamp": now,
        "sessionId": session_id,
        "taskId": task_id,
        "source": source,
        "type": event_type,
        "schemaVersion": "1.0",
        "correlationId": corr_id,
        "payload": clean_payload,
    }


def _handle(rt: AyatRuntimeContainer, op: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    if op == "health":
        conn = rt.db.connect()
        try:
            mem_count = conn.execute("SELECT COUNT(*) AS c FROM memories").fetchone()["c"]
            task_count = conn.execute("SELECT COUNT(*) AS c FROM tasks").fetchone()["c"]
            msg_count = conn.execute("SELECT COUNT(*) AS c FROM messages").fetchone()["c"]
            sched_count = conn.execute("SELECT COUNT(*) AS c FROM schedules").fetchone()["c"]
            backup_count = conn.execute("SELECT COUNT(*) AS c FROM backups").fetchone()["c"]
            audit_count = conn.execute("SELECT COUNT(*) AS c FROM audit_events").fetchone()["c"]
        finally:
            conn.close()
        return {
            "ok": True,
            "schemaVersion": rt.db.current_schema_version(),
            "dbPath": str(rt.db.db_path),
            "counts": {
                "memories": mem_count,
                "tasks": task_count,
                "messages": msg_count,
                "schedules": sched_count,
                "backups": backup_count,
                "auditEvents": audit_count,
            },
            "hardware": rt.ops.hardware_profile(),
            "voice": rt.voice.diagnostics(),
            "config": rt.config.public_summary(),
        }

    # --- CONVERSATION & UNIFIED BRAIN ---
    if op == "brain.context":
        user_text = str(payload.get("message", "")).strip()
        lang = str(payload.get("language", "hinglish"))
        ctx = rt.brain.assemble_context(user_text, spoken_language=lang)
        return {"ok": True, "context": ctx}

    if op == "conversation.history":
        session_id = str(payload.get("sessionId", "primary"))
        limit = min(max(int(payload.get("limit", 80)), 1), 200)
        conn = rt.db.connect()
        try:
            rows = conn.execute(
                """
                SELECT id, session_id, role, content, language, provider_used, created_at
                FROM messages
                WHERE session_id = ?
                ORDER BY created_at ASC
                LIMIT ?
                """,
                (session_id, limit),
            ).fetchall()
            messages = [
                {
                    "id": r["id"],
                    "sessionId": r["session_id"],
                    "role": r["role"],
                    "content": r["content"],
                    "language": r["language"],
                    "providerUsed": r["provider_used"],
                    "timestamp": r["created_at"],
                }
                for r in rows
            ]
            return {"ok": True, "sessionId": session_id, "messages": messages}
        finally:
            conn.close()

    if op == "conversation.record":
        session_id = str(payload.get("sessionId", "primary"))
        role = str(payload.get("role", "user"))
        content = str(payload.get("content", ""))
        language = str(payload.get("language", "hinglish"))
        provider_used = payload.get("providerUsed")
        rec = rt.brain.record_turn(
            session_id=session_id,
            role=role,
            content=content,
            language=language,
            provider_used=str(provider_used) if provider_used else None,
        )
        return {"ok": True, "message": rec}

    if op == "conversation.clear":
        session_id = str(payload.get("sessionId", "primary"))
        conn = rt.db.connect()
        try:
            cur = conn.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
            conn.commit()
            _write_audit(rt, "ayat_runtime", "conversation.cleared", {"sessionId": session_id, "deletedCount": cur.rowcount})
            return {"ok": True, "deletedCount": cur.rowcount}
        finally:
            conn.close()

    # --- MEMORIES (SQLite FTS5) ---
    if op == "memories.list":
        q = str(payload.get("query", "")).strip()
        records = rt.memory.search(q) if q else rt.memory.list_memories(limit=200)
        return {"ok": True, "records": records}

    if op == "memories.add":
        rec = rt.memory.add_memory(
            category=str(payload.get("category", "fact")),
            summary=str(payload.get("summary", "")),
            provenance=str(payload.get("provenance", "Studio UI")),
            confidence=float(payload.get("confidence", 0.92)),
            scope=str(payload.get("scope", "personal")),
            sensitivity=str(payload.get("sensitivity", "standard")),
            retention_days=payload.get("retentionDays"),
        )
        _write_audit(rt, "ayat_runtime", "memory.stored", {"memoryId": rec["id"], "category": rec["category"]})
        return {"ok": True, "record": rec}

    if op == "memories.update":
        rec = rt.memory.update_memory(str(payload.get("id", "")), str(payload.get("summary", "")))
        if not rec:
            return {"ok": False, "error": "Memory not found."}
        _write_audit(rt, "ayat_runtime", "memory.updated", {"memoryId": rec["id"]})
        return {"ok": True, "record": rec}

    if op == "memories.delete":
        mem_id = str(payload.get("id", ""))
        deleted = rt.memory.delete_memory(mem_id)
        if deleted:
            _write_audit(rt, "ayat_runtime", "memory.deleted", {"memoryId": mem_id})
        return {"ok": deleted, "deleted": deleted}

    if op == "memories.export":
        return {"ok": True, "export": rt.memory.export_all()}

    # --- TASKS ---
    if op == "tasks.list":
        conn = rt.db.connect()
        try:
            rows = conn.execute("SELECT * FROM tasks ORDER BY updated_at DESC LIMIT 100").fetchall()
            tasks = [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "objective": r["objective"],
                    "state": r["state"],
                    "progress": r["progress"],
                    "checkpoint": r["checkpoint"],
                    "assignedAgent": r["assigned_agent"],
                    "logs": json.loads(r["logs_json"] or "[]"),
                    "artifacts": [],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
            return {"ok": True, "tasks": tasks}
        finally:
            conn.close()

    if op == "tasks.create":
        task = rt.brain.create_task(
            title=str(payload.get("title", "Untitled Task")),
            objective=str(payload.get("objective", "")),
            assigned_agent=str(payload.get("assignedAgent", "AYAT Orchestrator")),
        )
        _write_audit(rt, "ayat_runtime", "task.created", {"taskId": task["id"], "title": task.get("title")}, task_id=task["id"])
        return {"ok": True, "task": task}

    if op == "tasks.update":
        task_id = str(payload.get("id", ""))
        task = rt.brain.update_task_checkpoint(
            task_id,
            state=payload.get("state"),
            progress=payload.get("progress"),
            checkpoint=payload.get("checkpoint"),
            log_entry=payload.get("logEntry"),
        )
        if task:
            _write_audit(
                rt,
                "ayat_runtime",
                "task.updated",
                {"taskId": task_id, "state": task["state"], "progress": task["progress"]},
                task_id=task_id,
            )
        return {"ok": bool(task), "task": task}

    # --- SCHEDULES & NOTIFICATIONS ---
    if op == "schedules.list":
        conn = rt.db.connect()
        try:
            rows = conn.execute("SELECT * FROM schedules ORDER BY id DESC").fetchall()
            items = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "cronExpr": r["cron_expr"],
                    "action": r["action"],
                    "channel": r["channel"],
                    "enabled": bool(r["enabled"]),
                    "lastRunAt": r["last_run_at"],
                    "nextRunAt": r["next_run_at"],
                }
                for r in rows
            ]
            return {"ok": True, "schedules": items}
        finally:
            conn.close()

    if op == "schedules.create":
        sched_id = f"sch-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        name = str(payload.get("name", "Scheduled Routine")).strip()
        cron_expr = str(payload.get("cronExpr", "0 9 * * *")).strip()
        action = str(payload.get("action", "Morning briefing check-in")).strip()
        channel = str(payload.get("channel", "desktop")).strip()
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO schedules (id, name, cron_expr, action, channel, enabled, last_run_at, next_run_at)
                VALUES (?, ?, ?, ?, ?, 1, NULL, ?)
                """,
                (sched_id, name, cron_expr, action, channel, now),
            )
            conn.commit()
            _write_audit(rt, "ayat_runtime", "schedule.created", {"scheduleId": sched_id, "name": name, "cronExpr": cron_expr})
            return {
                "ok": True,
                "schedule": {
                    "id": sched_id,
                    "name": name,
                    "cronExpr": cron_expr,
                    "action": action,
                    "channel": channel,
                    "enabled": True,
                    "lastRunAt": None,
                    "nextRunAt": now,
                },
            }
        finally:
            conn.close()

    if op == "schedules.toggle":
        sched_id = str(payload.get("id", ""))
        conn = rt.db.connect()
        try:
            row = conn.execute("SELECT enabled FROM schedules WHERE id = ?", (sched_id,)).fetchone()
            if not row:
                return {"ok": False, "error": "Schedule not found"}
            nxt = 0 if row["enabled"] else 1
            conn.execute("UPDATE schedules SET enabled = ? WHERE id = ?", (nxt, sched_id))
            conn.commit()
            _write_audit(rt, "ayat_runtime", "schedule.toggled", {"scheduleId": sched_id, "enabled": bool(nxt)})
            return {"ok": True, "id": sched_id, "enabled": bool(nxt)}
        finally:
            conn.close()

    if op == "schedules.delete":
        sched_id = str(payload.get("id", ""))
        conn = rt.db.connect()
        try:
            cur = conn.execute("DELETE FROM schedules WHERE id = ?", (sched_id,))
            conn.commit()
            if cur.rowcount > 0:
                _write_audit(rt, "ayat_runtime", "schedule.deleted", {"scheduleId": sched_id})
            return {"ok": cur.rowcount > 0, "deleted": cur.rowcount > 0}
        finally:
            conn.close()

    # --- APPROVALS ---
    if op == "approvals.list":
        conn = rt.db.connect()
        try:
            rows = conn.execute("SELECT * FROM approvals ORDER BY requested_at DESC LIMIT 80").fetchall()
            items = [
                {
                    "id": r["id"],
                    "actionType": r["action_type"],
                    "title": r["title"],
                    "description": r["description"],
                    "target": r["target"],
                    "riskTier": r["risk_tier"],
                    "requestedBy": r["requested_by"],
                    "status": r["status"],
                    "requestedAt": r["requested_at"],
                    "decidedAt": r["decided_at"],
                }
                for r in rows
            ]
            return {"ok": True, "approvals": items}
        finally:
            conn.close()

    if op == "approvals.create":
        apr_id = f"apr-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO approvals (id, action_type, title, description, target, risk_tier, requested_by, status, requested_at, decided_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)
                """,
                (
                    apr_id,
                    str(payload.get("actionType", "desktop_control")),
                    str(payload.get("title", "Approval Required")),
                    str(payload.get("description", "")),
                    str(payload.get("target", "")),
                    str(payload.get("riskTier", "external")),
                    str(payload.get("requestedBy", "AYAT Runtime")),
                    now,
                ),
            )
            conn.commit()
            _write_audit(rt, "permission_engine", "approval.requested", {"approvalId": apr_id, "actionType": payload.get("actionType")})
            return {"ok": True, "id": apr_id}
        finally:
            conn.close()

    if op == "approvals.decide":
        apr_id = str(payload.get("id", ""))
        decision = str(payload.get("decision", "rejected"))
        if decision not in ("approved", "rejected"):
            return {"ok": False, "error": "Decision must be approved or rejected"}
        now = datetime.now(timezone.utc).isoformat()
        conn = rt.db.connect()
        try:
            cur = conn.execute(
                "UPDATE approvals SET status = ?, decided_at = ? WHERE id = ?",
                (decision, now, apr_id),
            )
            conn.commit()
            _write_audit(rt, "permission_engine", f"approval.{decision}", {"approvalId": apr_id, "updatedRows": cur.rowcount})
            return {"ok": True, "id": apr_id, "status": decision, "decidedAt": now}
        finally:
            conn.close()

    # --- MCP SERVERS ---
    if op == "mcp.list":
        conn = rt.db.connect()
        try:
            rows = conn.execute("SELECT * FROM mcp_servers ORDER BY name ASC").fetchall()
            servers: List[Dict[str, Any]] = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "transport": r["transport"],
                    "endpoint": r["endpoint"],
                    "status": r["status"],
                    "capabilities": json.loads(r["capabilities_json"] or "[]"),
                    "lastCheckedAt": r["last_checked_at"],
                    "lastMessage": r["last_message"],
                }
                for r in rows
            ]
            return {"ok": True, "servers": servers}
        finally:
            conn.close()

    if op == "mcp.connect":
        srv_id = str(payload.get("id") or f"mcp-{uuid.uuid4().hex[:8]}")
        name = str(payload.get("name", "Custom MCP Server")).strip()
        transport = str(payload.get("transport", "mcp_stdio")).strip()
        endpoint = str(payload.get("endpoint", "")).strip()
        capabilities = list(payload.get("capabilities") or [])
        now = datetime.now(timezone.utc).isoformat()
        # Honest boundary: stdio MCP servers targeting Windows host stay registered_local_only in cloud container
        status = "registered_local_only" if transport == "mcp_stdio" else "registered"
        msg = (
            "Registered in SQLite. Stdio MCP server launches on the Windows AYAT host (Mode A)."
            if transport == "mcp_stdio"
            else "Registered HTTP MCP server metadata in SQLite."
        )
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO mcp_servers (id, name, transport, endpoint, status, capabilities_json, last_checked_at, last_message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name=excluded.name,
                    transport=excluded.transport,
                    endpoint=excluded.endpoint,
                    status=excluded.status,
                    capabilities_json=excluded.capabilities_json,
                    last_checked_at=excluded.last_checked_at,
                    last_message=excluded.last_message
                """,
                (srv_id, name, transport, endpoint, status, json.dumps(capabilities), now, msg),
            )
            conn.commit()
            _write_audit(rt, "ayat_runtime", "mcp.registered", {"serverId": srv_id, "name": name, "transport": transport})
            return {
                "ok": True,
                "server": {
                    "id": srv_id,
                    "name": name,
                    "transport": transport,
                    "endpoint": endpoint,
                    "status": status,
                    "capabilities": capabilities,
                    "lastCheckedAt": now,
                    "lastMessage": msg,
                },
            }
        finally:
            conn.close()

    if op == "mcp.disconnect":
        srv_id = str(payload.get("id", ""))
        now = datetime.now(timezone.utc).isoformat()
        conn = rt.db.connect()
        try:
            cur = conn.execute(
                "UPDATE mcp_servers SET status = 'disconnected', last_checked_at = ?, last_message = 'Disconnected by user' WHERE id = ?",
                (now, srv_id),
            )
            conn.commit()
            _write_audit(rt, "ayat_runtime", "mcp.disconnected", {"serverId": srv_id})
            return {"ok": cur.rowcount > 0, "id": srv_id, "status": "disconnected"}
        finally:
            conn.close()

    # --- VOICE PIPELINE & TRUE BARGE-IN ---
    if op == "voice.status":
        return {"ok": True, "voice": rt.voice.diagnostics()}

    if op == "voice.interrupt":
        # Exercise real TrueBargeInController cancellation + queue flush
        rt.voice.start_tts_stream("tts-live-check", [b"chunk1", b"chunk2", b"chunk3"])
        barge = None
        for _ in range(10):
            barge = rt.voice.process_capture_frame([0.75, -0.75] * 32, frame_ms=32, vad_probability=0.9)
            if barge:
                break
        res = {
            "interrupted": bool(barge.interrupted) if barge else False,
            "flushedChunks": barge.flushed_chunks if barge else 0,
            "ttsCancelled": rt.voice.is_tts_cancelled(),
            "latencyMs": barge.latency_ms if barge else 0.0,
            "state": rt.voice.state,
            "reason": str(payload.get("reason", "studio_barge_in_request")),
        }
        _write_audit(rt, "voice_pipeline", "voice.barge_in_triggered", res)
        return {"ok": True, "result": res, "voice": rt.voice.diagnostics()}

    # --- SETTINGS ---
    if op == "settings.get":
        key = str(payload.get("key", ""))
        conn = rt.db.connect()
        try:
            if key:
                row = conn.execute("SELECT value_json, updated_at FROM app_settings WHERE key = ?", (key,)).fetchone()
                return {
                    "ok": True,
                    "key": key,
                    "value": json.loads(row["value_json"]) if row else None,
                    "updatedAt": row["updated_at"] if row else None,
                }
            rows = conn.execute("SELECT key, value_json, updated_at FROM app_settings").fetchall()
            return {
                "ok": True,
                "settings": {r["key"]: json.loads(r["value_json"]) for r in rows},
            }
        finally:
            conn.close()

    if op == "settings.set":
        key = str(payload.get("key", "")).strip()
        if not key:
            return {"ok": False, "error": "Setting key is required."}
        now = datetime.now(timezone.utc).isoformat()
        val_json = json.dumps(payload.get("value"), ensure_ascii=False)
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (key, val_json, now),
            )
            conn.commit()
            _write_audit(rt, "ayat_runtime", "settings.updated", {"key": key})
            return {"ok": True, "key": key, "updatedAt": now}
        finally:
            conn.close()

    # --- TOOLS & AUDIT ---
    if op == "tools.list":
        return {"ok": True, "tools": rt.tools.list_tools()}

    if op == "tools.execute":
        return rt.tools.execute(
            str(payload.get("name", "")),
            dict(payload.get("arguments") or {}),
            idempotency_key=payload.get("idempotencyKey"),
        )

    if op == "audit.list":
        limit = min(max(int(payload.get("limit", 120)), 1), 300)
        conn = rt.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM audit_events ORDER BY timestamp DESC LIMIT ?",
                (limit,),
            ).fetchall()
            events = [
                {
                    "eventId": r["event_id"],
                    "timestamp": r["timestamp"],
                    "sessionId": r["session_id"],
                    "taskId": r["task_id"],
                    "source": r["source"],
                    "type": r["type"],
                    "schemaVersion": r["schema_version"],
                    "correlationId": r["correlation_id"],
                    "payload": json.loads(r["payload_json"] or "{}"),
                }
                for r in rows
            ]
            return {"ok": True, "events": events}
        finally:
            conn.close()

    if op == "audit.record":
        evt = _write_audit(
            rt,
            source=str(payload.get("source", "gateway")),
            event_type=str(payload.get("type", "event")),
            payload=dict(payload.get("payload") or {}),
            session_id=str(payload.get("sessionId", "primary")),
            task_id=payload.get("taskId"),
        )
        return {"ok": True, "event": evt}

    # --- BACKUPS ---
    if op == "backups.list":
        conn = rt.db.connect()
        try:
            rows = conn.execute("SELECT * FROM backups ORDER BY created_at DESC LIMIT 50").fetchall()
            snaps = [
                {
                    "id": r["id"],
                    "createdAt": r["created_at"],
                    "encrypted": False,
                    "cipher": "SQLite Backup API + SHA-256 (Restic AES-256 on Windows host)",
                    "sizeMb": round((r["size_bytes"] or 0) / (1024 * 1024), 4),
                    "sha256": r["sha256"],
                    "integrityVerified": bool(r["integrity_verified"]),
                    "restoreDrillPassed": bool(r["restore_drill_passed"]),
                    "includes": ["ayat.sqlite3", "memories_fts", "tasks", "schedules", "audit_events"],
                    "excludes": ["API keys", "OAuth tokens", "DPAPI secrets"],
                }
                for r in rows
            ]
            return {"ok": True, "snapshots": snaps}
        finally:
            conn.close()

    if op == "backups.create":
        snap = rt.ops.create_backup()
        _write_audit(rt, "ayat_runtime", "backup.created", {"backupId": snap["id"], "sha256": snap["sha256"][:16]})
        return {"ok": True, "snapshot": snap}

    if op == "backups.verify":
        snap_id = str(payload.get("id", ""))
        result = rt.ops.run_staging_restore_drill(snap_id)
        _write_audit(rt, "ayat_runtime", "backup.restore_drill", {"backupId": snap_id, "ok": result.get("ok")})
        return result

    return {"ok": False, "error": f'Unknown bridge op "{op}"'}


def main() -> int:
    raw = sys.stdin.read().strip() or "{}"
    try:
        req = json.loads(raw)
        op = str(req.get("op", ""))
        payload = dict(req.get("payload") or {})
        rt = AyatRuntimeContainer(AyatConfig.from_env())
        out = _handle(rt, op, payload)
        print(json.dumps(out, ensure_ascii=False))
        return 0
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
