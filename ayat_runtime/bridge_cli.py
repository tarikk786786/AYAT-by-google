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
from ayat.automation.task_worker import ONE_TIME_REMINDER, compute_next_run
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
                    "attemptCount": int(r["attempt_count"] or 0),
                    "maxAttempts": int(r["max_attempts"] or 3),
                    "startedAt": r["started_at"],
                    "leaseOwner": r["lease_owner"],
                    "leaseExpiresAt": r["lease_expires_at"],
                    "lastError": r["last_error"],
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
            rows = conn.execute(
                "SELECT * FROM schedules ORDER BY enabled DESC, next_run_at ASC, last_run_at DESC, id"
            ).fetchall()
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
                    "lastStatus": r["last_status"],
                    "lastError": r["last_error"],
                    "leaseOwner": r["lease_owner"],
                    "leaseExpiresAt": r["lease_expires_at"],
                }
                for r in rows
            ]
            return {"ok": True, "schedules": items}
        finally:
            conn.close()

    if op == "schedules.last_run":
        sched_id = str(payload.get("id", ""))
        conn = rt.db.connect()
        try:
            row = conn.execute(
                "SELECT last_run_at, last_status, last_error FROM schedules WHERE id = ?", (sched_id,)
            ).fetchone()
            if row is None:
                return {"ok": False, "error": "Schedule not found."}
            if not row["last_run_at"]:
                return {"ok": True, "run": None}

            audit_rows = conn.execute(
                """
                SELECT payload_json FROM audit_events
                WHERE session_id = 'scheduler' AND timestamp = ?
                  AND type IN ('schedule.executed', 'schedule.failed')
                """,
                (row["last_run_at"],),
            ).fetchall()
            execution_ids = []
            for audit in audit_rows:
                evidence = json.loads(audit["payload_json"])
                if evidence.get("scheduleId") == sched_id:
                    execution_ids = evidence.get("toolExecutionIds", [])
                    break

            reports = []
            for execution_id in execution_ids[:5]:
                execution = conn.execute(
                    """
                    SELECT tool_name, status, verified, output_json, error
                    FROM tool_executions WHERE execution_id = ?
                    """,
                    (execution_id,),
                ).fetchone()
                if execution:
                    reports.append({
                        "executionId": execution_id,
                        "tool": execution["tool_name"],
                        "status": execution["status"],
                        "verified": bool(execution["verified"]),
                        "output": json.loads(execution["output_json"] or "{}"),
                        "error": execution["error"],
                    })
            return {"ok": True, "run": {
                "at": row["last_run_at"],
                "status": row["last_status"],
                "error": row["last_error"],
                "tools": reports,
            }}
        finally:
            conn.close()

    if op == "schedules.create":
        sched_id = f"sch-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc)
        name = str(payload.get("name", "")).strip()
        action = str(payload.get("action", "")).strip()
        channel = str(payload.get("channel", "desktop")).strip()
        cron_expr = str(payload.get("cronExpr", "0 9 * * *")).strip()
        remind_at = payload.get("remindAt")
        if not name or not action:
            return {"ok": False, "error": "Schedule name and action are required."}
        if remind_at is not None:
            if channel != "desktop":
                return {"ok": False, "error": "Reminders are available in AYAT Studio."}
            try:
                due = datetime.fromisoformat(str(remind_at).replace("Z", "+00:00"))
                if due.tzinfo is None or due <= now:
                    raise ValueError("A future time with a time zone is required.")
                next_run = due.astimezone(timezone.utc).isoformat()
            except (ValueError, OverflowError):
                return {"ok": False, "error": "Choose a future reminder time with a time zone."}
            cron_expr = ONE_TIME_REMINDER
        else:
            try:
                next_run = compute_next_run(cron_expr, now)
            except ValueError as exc:
                return {"ok": False, "error": str(exc)}
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO schedules (id, name, cron_expr, action, channel, enabled, last_run_at, next_run_at)
                VALUES (?, ?, ?, ?, ?, 1, NULL, ?)
                """,
                (sched_id, name, cron_expr, action, channel, next_run),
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
                    "nextRunAt": next_run,
                },
            }
        finally:
            conn.close()

    if op == "schedules.toggle":
        sched_id = str(payload.get("id", ""))
        conn = rt.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM schedules WHERE id = ?", (sched_id,)).fetchone()
            if not row:
                return {"ok": False, "status": "not_found", "error": "Schedule not found."}
            if row["lease_owner"] and row["lease_expires_at"] and row["lease_expires_at"] > datetime.now(timezone.utc).isoformat():
                return {"ok": False, "error": "The schedule is running. Try again after it finishes."}
            nxt = not row["enabled"]
            next_run = row["next_run_at"]
            if nxt and row["cron_expr"] == ONE_TIME_REMINDER and not next_run:
                return {"ok": False, "error": "This reminder has already fired. Create a new reminder to repeat it."}
            if nxt and row["cron_expr"] != ONE_TIME_REMINDER:
                try:
                    next_run = compute_next_run(row["cron_expr"])
                except ValueError as exc:
                    return {"ok": False, "error": str(exc)}
            conn.execute(
                "UPDATE schedules SET enabled = ?, next_run_at = ? WHERE id = ?",
                (nxt, next_run, sched_id),
            )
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
        apr_id = str(payload.get("id") or "").strip()
        if not apr_id.startswith("apr-") or len(apr_id) > 40:
            apr_id = f"apr-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        task_id = str(payload.get("taskId") or "").strip() or None
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO approvals (id, action_type, title, description, target, risk_tier, requested_by, status, requested_at, decided_at, task_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, ?)
                ON CONFLICT(id) DO NOTHING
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
                    task_id,
                ),
            )
            conn.commit()
            _write_audit(rt, "permission_engine", "approval.requested", {"approvalId": apr_id, "actionType": payload.get("actionType"), "taskId": task_id}, task_id=task_id)
            return {
                "ok": True,
                "id": apr_id,
                "approval": {
                    "id": apr_id,
                    "actionType": str(payload.get("actionType", "desktop_control")),
                    "title": str(payload.get("title", "Approval Required")),
                    "description": str(payload.get("description", "")),
                    "target": str(payload.get("target", "")),
                    "riskTier": str(payload.get("riskTier", "external")),
                    "requestedBy": str(payload.get("requestedBy", "AYAT Runtime")),
                    "status": "pending",
                    "requestedAt": now,
                    "decidedAt": None,
                    "taskId": task_id,
                },
            }
        finally:
            conn.close()

    if op == "approvals.decide":
        apr_id = str(payload.get("id", ""))
        decision = str(payload.get("decision", "rejected"))
        if decision not in ("approved", "rejected"):
            return {"ok": False, "error": "Decision must be approved or rejected"}
        now = datetime.now(timezone.utc).isoformat()
        conn = rt.db.connect()
        unblocked_tasks: List[str] = []
        approval_token: str | None = None
        rejected_task_id: str | None = None
        try:
            apr_row = conn.execute("SELECT * FROM approvals WHERE id = ?", (apr_id,)).fetchone()
            if not apr_row:
                conn.commit()
                return {"ok": False, "id": apr_id, "error": f'Approval "{apr_id}" not found.'}
            if str(apr_row["status"]) != "pending":
                conn.commit()
                return {"ok": False, "id": apr_id, "error": "This approval has already been decided."}

            approval_expiry: int | None = None
            if decision == "approved":
                tok = rt.permissions.issue_approval_token(apr_id, ttl_seconds=300)
                approval_token = tok.token
                approval_expiry = int(tok.expires_at)

            cur = conn.execute(
                """
                UPDATE approvals
                SET status = ?, decided_at = ?, approval_expires_at = ?,
                    approval_token_consumed_at = NULL
                WHERE id = ? AND status = 'pending'
                """,
                (decision, now, approval_expiry, apr_id),
            )
            if cur.rowcount != 1:
                conn.rollback()
                return {"ok": False, "id": apr_id, "error": "Approval state changed; refresh and retry."}

            linked_task_id = apr_row["task_id"] if "task_id" in apr_row.keys() else None
            if decision == "approved":
                target_str = str(apr_row["target"] or "").lower()
                if linked_task_id:
                    waiting_rows = conn.execute(
                        "SELECT id, logs_json FROM tasks WHERE id = ? AND state = 'waiting_permission'",
                        (linked_task_id,),
                    ).fetchall()
                else:
                    waiting_rows = conn.execute(
                        "SELECT id, title, objective, logs_json FROM tasks WHERE state = 'waiting_permission'"
                    ).fetchall()
                    if target_str:
                        matched = [
                            row for row in waiting_rows
                            if target_str in f"{row['title']} {row['objective']}".lower()
                        ]
                        waiting_rows = matched or waiting_rows[:1]

                for task_row in waiting_rows:
                    logs = json.loads(task_row["logs_json"] or "[]")
                    logs.append(f"{now}: Approval '{apr_id}' granted; task re-queued.")
                    conn.execute(
                        """
                        UPDATE tasks
                        SET state = 'queued', checkpoint = ?, logs_json = ?, updated_at = ?,
                            lease_owner = NULL, lease_expires_at = NULL, last_error = NULL
                        WHERE id = ? AND state = 'waiting_permission'
                        """,
                        (
                            f"Checkpoint · Approved ({apr_id}), queued for worker",
                            json.dumps(logs, ensure_ascii=False),
                            now,
                            task_row["id"],
                        ),
                    )
                    if conn.execute("SELECT changes()").fetchone()[0] == 1:
                        unblocked_tasks.append(str(task_row["id"]))
            else:
                rejected_task_id = str(linked_task_id or "").strip() or None
                if rejected_task_id:
                    waiting = conn.execute(
                        "SELECT id, logs_json FROM tasks WHERE id = ? AND state = 'waiting_permission'",
                        (rejected_task_id,),
                    ).fetchone()
                    if waiting:
                        logs = json.loads(waiting["logs_json"] or "[]")
                        logs.append(
                            f"{now}: Owner rejected approval '{apr_id}'; task will not be retried automatically."
                        )
                        conn.execute(
                            """
                            UPDATE tasks
                            SET state = 'failed',
                                checkpoint = 'Failed · owner rejected required action approval',
                                logs_json = ?, updated_at = ?, lease_owner = NULL,
                                lease_expires_at = NULL, last_error = ?
                            WHERE id = ? AND state = 'waiting_permission'
                            """,
                            (
                                json.dumps(logs, ensure_ascii=False),
                                now,
                                f"Owner rejected approval {apr_id}.",
                                rejected_task_id,
                            ),
                        )

            conn.commit()
            _write_audit(
                rt,
                "permission_engine",
                f"approval.{decision}",
                {"approvalId": apr_id, "updatedRows": cur.rowcount, "unblockedTasks": unblocked_tasks},
            )
            return {
                "ok": True,
                "id": apr_id,
                "status": decision,
                "decidedAt": now,
                "approvalToken": approval_token,
                "unblockedTaskIds": unblocked_tasks,
            }
        finally:
            conn.close()

    # --- COMPANION 20-EMOTION, 6 PROFILES & GREETING ---
    if op == "companion.get":
        return {"ok": True, "companion": rt.companion.get_state()}

    if op == "companion.update":
        updated = rt.companion.update_state(dict(payload))
        _write_audit(rt, "ayat_brain", "companion.updated", {"mood": updated["mood"], "profileId": updated["profileId"]})
        return {"ok": True, "companion": updated}

    if op == "companion.profiles":
        return {"ok": True, **rt.companion.list_profiles_and_emotions()}

    if op == "companion.greeting":
        res = rt.companion.generate_greeting(
            owner_name=str(payload.get("ownerName") or rt.config.owner_name),
            language=str(payload.get("language") or rt.config.default_language_mode),
            force=bool(payload.get("force", False)),
        )
        if res.get("ok") and not res.get("suppressed"):
            _write_audit(rt, "ayat_brain", "companion.greeting_sent", {"slot": res.get("slot"), "language": res.get("language")})
        return res

    # --- AUTONOMOUS OSS RESEARCH DISCOVERY ---
    if op == "research.list":
        limit = int(payload.get("limit", 30))
        return {"ok": True, "discoveries": rt.research.list_discoveries(limit=limit)}

    if op == "research.discover":
        topic = str(payload.get("topic") or "silero vad piper tts fast mcp python")
        res = rt.research.discover(topic=topic)
        _write_audit(
            rt,
            "research_discovery",
            "research.discovered",
            {"topic": topic, "ok": res.get("ok"), "count": res.get("discoveredCount", 0)},
        )
        return res

    if op == "research.decide":
        disc_id = str(payload.get("id", ""))
        decision = str(payload.get("decision", "deferred"))
        res = rt.research.decide_discovery(disc_id, decision)
        if res.get("ok"):
            _write_audit(rt, "research_discovery", "research.decided", {"discoveryId": disc_id, "decision": decision})
        return res

    if op == "research.search_web":
        result = rt.research.search_web(str(payload.get("query", "")))
        if result.get("ok"):
            _write_audit(rt, "research", "research.web_search", {"query": payload.get("query"), "resultCount": len(result.get("results", []))})
        return result

    # --- WORKER ---
    if op == "worker.status":
        return {"ok": True, "worker": rt.worker.status()}

    if op == "worker.run_once":
        processed = rt.worker.run_once()
        return {"ok": True, "processed": processed, "worker": rt.worker.status()}

    # --- MCP SERVERS (delegated to McpClientManager) ---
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

    # --- VOICE PIPELINE & TRUE BARGE-IN ---
    if op == "voice.status":
        return {
            "ok": True,
            "voice": rt.voice.diagnostics(),
            "speech": rt.speech.status(),
        }

    if op == "speech.status":
        return {"ok": True, "speech": rt.speech.status()}

    if op == "speech.transcribe":
        result = rt.speech.transcribe_base64(
            audio_base64=str(payload.get("audioBase64", "")),
            mime_type=str(payload.get("mimeType", "audio/webm")),
            spoken_language=str(payload.get("language", "hinglish")),
        )
        if result.get("ok"):
            _write_audit(
                rt,
                "local_speech",
                "speech.transcribed",
                {
                    "language": result.get("language"),
                    "recognitionLanguage": result.get("recognitionLanguage"),
                    "audioBytes": result.get("audioBytes"),
                    "transcriptCharacters": len(str(result.get("transcript", ""))),
                },
            )
        return result

    if op == "speech.synthesize":
        result = rt.speech.synthesize_base64(
            text=str(payload.get("text", "")),
            spoken_language=str(payload.get("language", "hinglish")),
        )
        if result.get("ok"):
            _write_audit(
                rt,
                "local_speech",
                "speech.synthesized",
                {
                    "language": result.get("language"),
                    "textCharacters": result.get("textCharacters"),
                    "audioBytes": result.get("audioBytes"),
                    "provider": "piper_local",
                },
            )
        return result

    if op == "voice.update_config":
        try:
            diag = rt.voice.update_vad_config(dict(payload))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        now = datetime.now(timezone.utc).isoformat()
        persisted = {
            "threshold": rt.voice.vad.threshold,
            "minSpeechMs": rt.voice.vad.min_speech_ms,
            "minSilenceMs": rt.voice.vad.min_silence_ms,
            "maxSpeechS": rt.voice.vad.max_speech_s,
            "wakeWordEnabled": rt.voice.vad.wake_word_enabled,
            "wakeWordPhrase": rt.voice.vad.wake_word_phrase,
            "spokenLanguage": rt.voice.vad.spoken_language,
            "bargeInEnabled": rt.voice.vad.barge_in_enabled,
        }
        conn = rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('voice.vad_config', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (json.dumps(persisted, ensure_ascii=False), now),
            )
            conn.commit()
        finally:
            conn.close()
        _write_audit(rt, "voice_pipeline", "voice.config_updated", persisted)
        return {"ok": True, "voice": diag, "persisted": persisted}

    if op == "voice.interrupt":
        # Only cancel genuinely registered runtime output; never create synthetic test audio.
        res = rt.voice.interrupt_active_output()
        res["reason"] = str(payload.get("reason", "studio_barge_in_request"))[:160]
        _write_audit(
            rt,
            "voice_pipeline",
            "voice.interruption_requested" if res.get("interrupted") else "voice.interruption_noop",
            res,
        )
        return {"ok": True, "result": res, "voice": rt.voice.diagnostics()}

    # --- COMPUTER CONTROL / WINDOWS DESKTOP (Phase 4) ---
    if op == "computer_control.diagnostics":
        return {"ok": True, "computerControl": rt.computer_control.diagnostics()}

    if op == "computer_control.list_windows":
        action = __import__("ayat.automation.computer_use", fromlist=["AutomationAction"]).AutomationAction(
            action_id=f"act-{uuid.uuid4().hex[:8]}",
            target_surface="windows_desktop",
            operation="list_windows",
            parameters={},
        )
        return rt.computer_control.execute_action(action)

    if op == "computer_control.execute":
        action = __import__("ayat.automation.computer_use", fromlist=["AutomationAction"]).AutomationAction(
            action_id=str(payload.get("actionId") or f"act-{uuid.uuid4().hex[:8]}"),
            target_surface=str(payload.get("targetSurface", "windows_desktop")),
            operation=str(payload.get("operation", "")),
            parameters=dict(payload.get("parameters") or {}),
        )
        result = rt.computer_control.execute_action(action, approval_token=str(payload.get("approvalToken") or ""))
        if result.get("ok"):
            _write_audit(
                rt,
                "computer_control",
                f"computer_control.{action.operation}",
                {"actionId": action.action_id, "operation": action.operation, "parameters": action.parameters},
            )
        return result

    # --- SETTINGS ---
    if op == "settings.get":
        key = str(payload.get("key", ""))
        if key.startswith("_internal."):
            return {"ok": False, "error": "Access to internal security keys is forbidden."}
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
            rows = conn.execute("SELECT key, value_json, updated_at FROM app_settings WHERE key NOT LIKE '_internal.%'").fetchall()
            return {
                "ok": True,
                "settings": {r["key"]: json.loads(r["value_json"]) for r in rows},
            }
        finally:
            conn.close()

    if op == "settings.set":
        key = str(payload.get("key", "")).strip()
        if not key or key.startswith("_internal."):
            return {"ok": False, "error": "Valid non-internal setting key is required."}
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

    # --- CENTRAL CONTROL PLANE ---
    if op == "control_plane.status":
        return rt.control_plane.status()

    if op == "control_plane.set_autonomy":
        mode = str(payload.get("autonomyMode") or payload.get("mode") or "")
        res = rt.control_plane.set_autonomy_mode(mode)
        if res.get("ok"):
            _write_audit(rt, "control_plane", "control_plane.autonomy_changed", {"autonomyMode": mode})
        return res

    if op == "control_plane.set_policy":
        res = rt.control_plane.set_policy_rule(
            target_id=str(payload.get("targetId", "")),
            decision=str(payload.get("decision", "ask_every_time")),  # type: ignore[arg-type]
            target_type=str(payload.get("targetType", "tool")),
            scope=str(payload.get("scope", "workspace")),
        )
        if res.get("ok"):
            _write_audit(rt, "control_plane", "control_plane.policy_updated", {"targetId": payload.get("targetId"), "decision": payload.get("decision")})
        return res

    if op == "control_plane.set_budgets":
        res = rt.control_plane.update_budgets(payload)
        _write_audit(rt, "control_plane", "control_plane.budgets_updated", res.get("budgets") or {})
        return res

    if op == "control_plane.reset_usage":
        res = rt.control_plane.reset_usage()
        _write_audit(rt, "control_plane", "control_plane.usage_reset", {})
        return res

    if op == "control_plane.check_llm":
        return rt.control_plane.authorize_llm()

    if op == "control_plane.record_llm":
        tokens = int(payload.get("totalTokens", 0) or 0)
        rt.control_plane.record_llm_usage(tokens)
        return {"ok": True, "budgets": rt.control_plane.get_budgets()}

    if op == "control_plane.emergency_stop":
        reason = str(payload.get("reason") or "Emergency kill switch activated from Control Plane")
        paused_count = rt.worker.pause_all_active_tasks(reason=reason)
        cc_res = rt.computer_control.emergency_stop(reason=reason)
        lock_res = rt.control_plane.set_emergency_lock(True, reason=reason)
        _write_audit(rt, "control_plane", "control_plane.emergency_stop", {"reason": reason, "pausedTasksCount": paused_count})
        return {
            "ok": True,
            "emergencyLocked": True,
            "lockedReason": lock_res["lockedReason"],
            "pausedTasksCount": paused_count,
            "computerControl": cc_res,
            "status": rt.control_plane.status(),
        }

    if op == "control_plane.resume":
        reason = str(payload.get("reason") or "Normal operation resumed by owner")
        cc_res = rt.computer_control.resume(reason=reason)
        lock_res = rt.control_plane.set_emergency_lock(False, reason=reason)
        _write_audit(rt, "control_plane", "control_plane.resumed", {"reason": reason})
        return {
            "ok": True,
            "emergencyLocked": False,
            "lockedReason": lock_res["lockedReason"],
            "computerControl": cc_res,
            "status": rt.control_plane.status(),
        }

    # --- TOOLS & AUDIT ---
    if op == "tools.list":
        return {"ok": True, "tools": rt.tools.list_tools()}

    if op == "tools.execute":
        return rt.tools.execute(
            str(payload.get("name", "")),
            dict(payload.get("arguments") or {}),
            approval_token=payload.get("approvalToken"),
            action_id=payload.get("actionId"),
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

    # --- AUTONOMOUS SELF-ENGINEERING, WORKFORCE & SKILL ENGINE ---
    if op == "evolve.overview":
        return rt.evolve.overview()

    if op == "evolve.scan":
        scan = rt.evolve.architecture.scan_defects()
        arch = rt.evolve.architecture.build_architecture_map()
        _write_audit(rt, "evolve_engine", "evolve.scanned", {"openDefectsCount": scan.get("openDefectsCount", 0)})
        return {"ok": True, "scan": scan, "architecture": arch}

    if op == "evolve.autonomy.set":
        level = int(payload.get("level", 3))
        res = rt.evolve.set_autonomy_level(level)
        _write_audit(rt, "evolve_engine", "evolve.autonomy_updated", {"autonomyLevel": res["autonomyLevel"]})
        return res

    if op == "evolve.skills.list":
        return {"ok": True, "skills": rt.evolve.skills.list_skills()}

    if op == "evolve.skills.detail":
        name = str(payload.get("name", ""))
        return rt.evolve.skills.get_skill_detail(name)

    if op == "evolve.skills.create":
        res = rt.evolve.skills.create_custom_skill(dict(payload))
        if res.get("ok"):
            _write_audit(rt, "evolve_engine", "evolve.skill_created", {"name": payload.get("name")})
        return res

    if op == "evolve.skills.evaluate":
        name = str(payload.get("name", ""))
        res = rt.evolve.skills.evaluate_skill(name)
        _write_audit(rt, "evolve_engine", "evolve.skill_evaluated", {"name": name, "passRate": res.get("passRate")})
        return res

    if op == "evolve.skills.evolve":
        name = str(payload.get("name", ""))
        note = str(payload.get("improvementNote", ""))
        action = str(payload.get("action", "upgrade"))
        target_ver = payload.get("targetVersion")
        res = rt.evolve.skills.evolve_skill(
            name=name,
            improvement_note=note,
            action=action,
            target_version=int(target_ver) if target_ver is not None else None,
        )
        _write_audit(rt, "evolve_engine", f"evolve.skill_{action}", {"name": name, "ok": res.get("ok")})
        return res

    if op == "evolve.agents.list":
        return {"ok": True, "agents": rt.evolve.workforce.list_agents()}

    if op == "evolve.run":
        if rt.control_plane.is_emergency_locked():
            return {"ok": False, "status": "stopped", "error": "Emergency kill switch active. Resume in Control Plane before running self-engineering."}
        res = rt.evolve.run_autonomous_cycle(
            title=str(payload.get("title") or "Autonomous Self-Check & Optimization"),
            objective=str(payload.get("objective") or "Verify workspace modules in isolated sandbox and stage release."),
            target_domain=str(payload.get("targetDomain") or "self-engineering"),
            autonomy_level=int(payload["autonomyLevel"]) if payload.get("autonomyLevel") is not None else None,
            candidate_module_name=str(payload.get("candidateModuleName") or "telemetry_guard.py"),
            initial_broken_code=payload.get("initialBrokenCode"),
            repaired_code=payload.get("repairedCode"),
            custom_skill_spec=payload.get("customSkillSpec"),
        )
        _write_audit(
            rt,
            "evolve_engine",
            "evolve.run_completed" if res.get("ok") else "evolve.run_failed",
            {"title": payload.get("title"), "ok": res.get("ok"), "awaitingApproval": res.get("awaitingApproval", False)},
        )
        return res

    if op == "evolve.rollback":
        run_id = str(payload.get("runId", ""))
        res = rt.evolve.rollback_run(run_id)
        if res.get("ok"):
            _write_audit(rt, "evolve_engine", "evolve.rolled_back", {"runId": run_id, "files": res.get("restoredFiles", [])})
        return res

    if op == "evolve.ooda":
        if rt.control_plane.is_emergency_locked():
            return {"ok": False, "status": "stopped", "error": "Emergency kill switch active. Resume in Control Plane before running OODA research."}
        res = rt.evolve.run_ooda_cycle(
            topic=str(payload.get("topic") or "silero vad piper tts fast mcp python"),
            trigger=str(payload.get("trigger") or "manual"),
            target_rel_path=payload.get("targetRelPath"),
            patch_content=payload.get("patchContent"),
            require_container_sandbox=bool(payload.get("requireContainerSandbox", False)),
        )
        _write_audit(rt, "evolve_engine", "evolve.ooda_run", {"ok": res.get("ok"), "status": res.get("status")})
        return res

    if op == "evolve.schedule":
        res = rt.evolve.configure_schedule(
            weekly_enabled=payload.get("weeklyEnabled"),
            paused=payload.get("paused"),
            interval_hours=int(payload["intervalHours"]) if payload.get("intervalHours") is not None else None,
            cancel_active=bool(payload.get("cancelActive", False)),
        )
        _write_audit(rt, "evolve_engine", "evolve.schedule_updated", res.get("pipeline", {}))
        return res

    if op == "evolve.activate":
        rc_id = str(payload.get("rcId") or "")
        owner_approved = bool(payload.get("ownerApproved", False))
        res = rt.evolve.activate_release_candidate(rc_id, owner_approved=owner_approved)
        _write_audit(rt, "evolve_engine", "evolve.rc_activation", {"rcId": rc_id, "ok": res.get("ok"), "status": res.get("status")})
        return res

    if op == "evolve.lessons.list":
        return {"ok": True, "lessons": rt.evolve.list_lessons(limit=int(payload.get("limit", 40)))}

    if op == "factory.capabilities.list":
        return rt.factory.list_capabilities(
            category=payload.get("category"),
            status=payload.get("status"),
            query=payload.get("q") or payload.get("query"),
            limit=int(payload.get("limit", 50)),
        )

    if op == "factory.sandbox":
        return rt.factory.sandbox_status()

    if op == "factory.proposals.list":
        return rt.factory.list_proposals(
            status=payload.get("status"),
            kind=payload.get("kind"),
            query=payload.get("q") or payload.get("query"),
            limit=int(payload.get("limit", 50)),
        )

    if op == "factory.proposals.create":
        try:
            res = rt.factory.create_proposal(dict(payload))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.proposal_created", {"id": res["proposal"]["id"], "kind": res["proposal"]["kind"]})
        return res

    if op == "factory.proposals.get":
        proposal = rt.factory.get_proposal(str(payload.get("id", "")))
        if proposal is None:
            return {"ok": False, "error": "Factory proposal not found."}
        return {"ok": True, "proposal": proposal}

    if op == "factory.proposals.decide":
        try:
            res = rt.factory.decide(str(payload.get("id", "")), str(payload.get("decision", "")), str(payload.get("note", "")))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.proposal_decided", {"id": payload.get("id"), "decision": payload.get("decision")})
        return res

    if op == "factory.proposals.lifecycle":
        res = rt.factory.set_lifecycle(str(payload.get("id", "")), str(payload.get("action", "")), str(payload.get("note", "")))
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.lifecycle", {"id": payload.get("id"), "action": payload.get("action")})
        return res

    if op == "factory.proposals.build":
        res = rt.factory.start_build(str(payload.get("id", "")), allow_network=bool(payload.get("allowNetwork", False)))
        _write_audit(
            rt,
            "factory",
            "factory.build_attempt",
            {"id": payload.get("id"), "ok": res.get("ok"), "status": res.get("status") or (res.get("proposal") or {}).get("status")},
        )
        return res

    if op == "factory.proposals.build.cancel":
        res = rt.factory.cancel_build(str(payload.get("id", "")))
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.build_cancelled", {"id": payload.get("id")})
        return res

    if op == "factory.proposals.release_approve":
        try:
            res = rt.factory.approve_release(str(payload.get("id", "")), str(payload.get("note", "")))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.release_approved", {"id": payload.get("id")})
        return res

    if op == "factory.proposals.export":
        return rt.factory.export_proposal_source(str(payload.get("id", "")))

    if op == "factory.capabilities.list":
        return rt.factory.list_capabilities(
            category=payload.get("category"),
            status=payload.get("status"),
            query=payload.get("q") or payload.get("query"),
            limit=int(payload.get("limit", 50)),
        )

    if op == "factory.capabilities.register":
        try:
            res = rt.factory.register_capability_manifest(dict(payload))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if res.get("ok"):
            _write_audit(rt, "factory", "factory.capability_registered", {"id": res["capability"]["id"]})
        return res

    if op == "factory.capabilities.activation":
        try:
            res = rt.factory.set_capability_activation(
                str(payload.get("id", "")),
                bool(payload.get("activate", False)),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        return res

    if op == "factory.apps.list":
        return rt.factory.list_apps(status=payload.get("status"), limit=int(payload.get("limit", 50)))

    if op == "factory.contracts.compile":
        try:
            return rt.factory.compile_action_contract(dict(payload))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}

    if op == "factory.contracts.list":
        return rt.factory.list_action_contracts(limit=int(payload.get("limit", 40)))

    if op == "factory.missions.list":
        return rt.factory.list_missions(
            kind=payload.get("kind"),
            status=payload.get("status"),
            limit=int(payload.get("limit", 80)),
        )

    if op == "factory.recovery":
        return rt.factory.recovery_insights()

    # --- MASTER 92-PHASE BACKEND CAPABILITY ENGINE & DOMAIN OPERATIONS ---
    if op == "phases.list":
        return rt.phases.list_phases()

    if op == "phases.get":
        return rt.phases.get_phase(int(payload.get("phase", 1)))

    if op == "phases.execute":
        phase_num = int(payload.get("phase", 1))
        exec_payload = dict(payload.get("payload") or {})
        res = rt.phases.execute_phase(phase_num, exec_payload)
        _write_audit(
            rt,
            "phase_engine",
            "phase.executed",
            {"phase": phase_num, "capabilityKey": res.get("capabilityKey"), "ok": res.get("ok"), "verified": res.get("verified")},
        )
        return res

    if op == "phases.verify_all":
        res = rt.phases.verify_all_phases()
        _write_audit(
            rt,
            "phase_engine",
            "phases.verified_all",
            {"total": res.get("total"), "verifiedRuns": res.get("verifiedRuns"), "failedRuns": res.get("failedRuns")},
        )
        return res

    if op == "search.unified":
        return rt.phases.capabilities.unified_search(str(payload.get("query", "")), limit=int(payload.get("limit", 25)))

    if op == "docs.index":
        res = rt.phases.capabilities.index_workspace_documents(str(payload.get("subdir", "")), limit=int(payload.get("limit", 120)))
        _write_audit(rt, "phase_engine", "docs.indexed", {"indexedCount": res.get("indexedCount", 0)})
        return res

    if op == "docs.search":
        return rt.phases.capabilities.search_documents(str(payload.get("query", "")), limit=int(payload.get("limit", 15)))

    if op == "analytics.summary":
        return rt.phases.capabilities.summarize_analytics(payload)

    if op == "world.snapshot":
        return rt.phases.capabilities.world_monitor.snapshot()

    if op == "brief.daily":
        return rt.phases.capabilities.daily_productivity_brief(payload)

    if op == "pairing.list":
        return {"ok": True, "devices": rt.phases.capabilities.list_paired_devices()}

    if op == "pairing.challenge":
        # The gateway route is owner-authenticated (requireOwnerAuthIfEnabled),
        # so the code may be disclosed to that caller only.
        res = rt.phases.capabilities.create_pairing_challenge(payload, owner_disclosed=True)
        _write_audit(rt, "phase_engine", "pairing.challenge_created", {"deviceId": res.get("device", {}).get("id")})
        return res

    if op == "pairing.verify":
        res = rt.phases.capabilities.verify_pairing_challenge(
            str(payload.get("id", "")),
            str(payload.get("code", "")),
            str(payload.get("trustLevel", "owner_verified")),
        )
        _write_audit(rt, "phase_engine", "pairing.verified", {"deviceId": payload.get("id"), "ok": res.get("ok")})
        return res

    if op == "pairing.revoke":
        res = rt.phases.capabilities.revoke_paired_device(str(payload.get("id", "")))
        _write_audit(rt, "phase_engine", "pairing.revoked", {"deviceId": payload.get("id"), "ok": res.get("ok")})
        return res

    if op == "supervisor.diagnostics":
        return rt.phases.capabilities.supervisor_diagnostics()

    if op == "supervisor.repair":
        res = rt.phases.capabilities.run_bounded_repair(payload)
        _write_audit(rt, "phase_engine", "supervisor.repaired", {"resolvedCount": res.get("resolvedCount", 0)})
        return res

    if op == "safety.lock":
        action = str(payload.get("action") or "status").strip().lower()
        reason = str(payload.get("reason") or "Owner safety lock check")
        if action == "lock":
            rt.worker.pause_all_active_tasks(reason=reason)
            rt.control_plane.set_emergency_lock(True, reason=reason)
        elif action == "unlock":
            rt.control_plane.set_emergency_lock(False, reason=reason)
        res = rt.phases.capabilities.emergency_lock_status_or_trigger(payload)
        _write_audit(rt, "permission_engine", "safety.lock_checked", {"locked": res.get("locked")})
        return res

    if op == "factory.list":
        return rt.factory.list_proposals(status=payload.get("status"), limit=payload.get("limit", 50))

    if op == "factory.create":
        try:
            res = rt.factory.create_proposal(payload)
        except ValueError as exc:
            return {"ok": False, "status": "invalid", "error": str(exc)}
        _write_audit(rt, "factory", "factory.proposal_created", {"id": res.get("proposal", {}).get("id")})
        return res

    if op == "factory.get":
        proposal = rt.factory.get_proposal(str(payload.get("id", "")))
        if proposal is None:
            return {"ok": False, "status": "not_found", "error": "Factory proposal not found."}
        return {"ok": True, "proposal": proposal}

    if op == "factory.decide":
        try:
            res = rt.factory.decide(
                str(payload.get("id", "")),
                str(payload.get("decision", "")),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            return {"ok": False, "status": "invalid", "error": str(exc)}
        _write_audit(rt, "factory", "factory.proposal_decided", {"id": payload.get("id"), "ok": res.get("ok")})
        return res

    if op == "factory.prepare_build":
        res = rt.factory.prepare_isolated_build(str(payload.get("id", "")))
        _write_audit(rt, "factory", "factory.isolated_build_prepared", {"id": payload.get("id"), "ok": res.get("ok")})
        return res

    if op == "factory.release_decide":
        try:
            res = rt.factory.decide_release(
                str(payload.get("id", "")),
                str(payload.get("decision", "")),
                str(payload.get("note", "")),
            )
        except ValueError as exc:
            return {"ok": False, "status": "invalid", "error": str(exc)}
        _write_audit(rt, "factory", "factory.release_decided", {"id": payload.get("id"), "ok": res.get("ok")})
        return res

    # --- BOUNDED INFERENCE (single Python authority) ---
    # The gateway's POST /api/providers/infer delegates here so routing,
    # failover, circuit breakers and token accounting live in ONE place
    # (the Python brain), per blueprint CORE-001/BRAIN-01. The gateway
    # keeps only input validation + the control-plane gate, then maps
    # this result back to its original response contract.
    if op == "brain.infer_bounded":
        prompt = str(payload.get("prompt") or "")
        if not prompt.strip():
            return {"ok": False, "status": "invalid", "error": "prompt is required.", "attemptedProviders": []}
        system_prompt = str(payload.get("systemPrompt") or "You are AYAT, a concise personal AI assistant.")
        task = str(payload.get("task") or "conversation")
        intent_map = {"fast_conversation": "conversation", "research": "research", "task_planning": "task_planning"}
        intent = intent_map.get(task, task)
        res = rt.llm_router.generate(
            system_prompt=system_prompt,
            messages=[{"role": "user", "content": prompt}],
            preferred_provider=payload.get("preferredProvider"),
            intent=intent,
            timeout_s=min(float(payload.get("timeoutSeconds") or 25.0), 30.0),
        )
        if not res.get("ok"):
            return {
                "ok": False,
                "status": res.get("status", "error"),
                "error": res.get("error", "Inference failed."),
                "attemptedProviders": res.get("attemptedProviders") or [],
            }
        usage = res.get("usage") or {}
        total_tokens = usage.get("totalTokens")
        if total_tokens is None:
            total_tokens = int(usage.get("promptTokens") or 0) + int(usage.get("completionTokens") or 0)
        spec = (rt.llm_router.provider_summary() or [])
        provider_name = next(
            (row.get("label") for row in spec if row.get("id") == res.get("providerId")),
            str(res.get("providerId") or "unknown"),
        )
        return {
            "ok": True,
            "providerId": res.get("providerId"),
            "providerName": provider_name,
            "model": res.get("model"),
            "output": str(res.get("reply") or ""),
            "latencyMs": res.get("latencyMs"),
            "estimatedTokens": int(total_tokens or 0),
            "attemptedProviders": res.get("attemptedProviders") or [],
        }

    # --- PROVIDER REGISTRY & ROUTING (single Python authority, CORE-001) ---
    # TS gateway delegates all provider intelligence to these bridge ops.

    if op == "providers.list":
        summary = rt.llm_router.provider_summary()
        return {"ok": True, "providers": summary}

    if op == "providers.failover_chain":
        intent = str(payload.get("intent", "conversation"))
        preferred = payload.get("preferredProvider")
        chain = rt.llm_router.select_failover_chain(preferred_provider=preferred, intent=intent)
        return {"ok": True, "intent": intent, "preferredProvider": preferred, "chain": chain}

    if op == "providers.infer_bounded":
        prompt = str(payload.get("prompt", ""))
        system_prompt = str(payload.get("systemPrompt", ""))
        task = str(payload.get("task", "conversation"))
        preferred_provider = payload.get("preferredProvider")
        preferred_model = payload.get("preferredModel")
        timeout_s = float(payload.get("timeoutSeconds", 25.0))
        res = rt.llm_router.generate(
            system_prompt=system_prompt,
            messages=[{"role": "user", "content": prompt}],
            preferred_provider=preferred_provider,
            preferred_model=preferred_model,
            intent=task,
            timeout_s=timeout_s,
        )
        return {
            "ok": bool(res.get("ok")),
            "status": res.get("status"),
            "error": res.get("error"),
            "providerId": res.get("providerId"),
            "providerName": res.get("providerName"),
            "model": res.get("model"),
            "output": str(res.get("output") or ""),
            "latencyMs": res.get("latencyMs"),
            "estimatedTokens": res.get("estimatedTokens"),
            "attemptedProviders": res.get("attemptedProviders") or [],
        }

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
