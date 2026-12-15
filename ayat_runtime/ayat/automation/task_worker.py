"""
AYAT Persistent Background Task & Schedule Worker

Runs inside the persistent Python daemon:
- Polls SQLite `tasks` (state='queued') and `schedules` (enabled=1) continuously.
- Advances tasks ONLY through real execution checkpoints (never fabricates fake progress).
- Evaluates due `schedules`, runs real mapped tools, updates `last_run_at`/`next_run_at`, and writes audit logs.
- Supports cancellation, retries, timeouts, and survives daemon restarts.
"""

from __future__ import annotations

import json
import os
import re
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets

if TYPE_CHECKING:
    from ayat.security.control_plane import AyatControlPlane

ONE_TIME_REMINDER = "@once"
CRON_ERROR = (
    "Use a UTC cron schedule for every minute, every N minutes, hourly, daily, or weekly "
    "(for example 30 3 * * 1 for Monday 03:30 UTC)."
)


def compute_next_run(cron_expr: str, from_dt: Optional[datetime] = None) -> str:
    """Return the next matching minute for the scheduler's supported UTC cron forms."""
    now = (from_dt or datetime.now(timezone.utc)).astimezone(timezone.utc)
    fields = cron_expr.split()
    if len(fields) != 5 or fields[2:4] != ["*", "*"]:
        raise ValueError(CRON_ERROR)
    minute, hour, _, _, weekday = fields
    if hour == weekday == "*":
        every = re.fullmatch(r"\*/([0-9]{1,2})", minute)
        if minute == "*" or (every and 1 <= int(every[1]) <= 59):
            interval = int(every[1]) if every else 1
            candidate = now.replace(second=0, microsecond=0)
            next_minute = (candidate.minute // interval + 1) * interval
            return (candidate + timedelta(minutes=min(60, next_minute) - candidate.minute)).isoformat()
    if not re.fullmatch(r"[0-9]{1,2}", minute) or int(minute) > 59:
        raise ValueError(CRON_ERROR)
    candidate = now.replace(minute=int(minute), second=0, microsecond=0)
    if hour == weekday == "*":
        return (candidate + timedelta(hours=int(candidate <= now))).isoformat()
    if not re.fullmatch(r"[0-9]{1,2}", hour) or int(hour) > 23:
        raise ValueError(CRON_ERROR)
    candidate = candidate.replace(hour=int(hour))
    if weekday == "*":
        return (candidate + timedelta(days=int(candidate <= now))).isoformat()
    if not re.fullmatch(r"[0-7]", weekday):
        raise ValueError(CRON_ERROR)
    days = (int(weekday) - (candidate.weekday() + 1)) % 7
    if days == 0 and candidate <= now:
        days = 7
    return (candidate + timedelta(days=days)).isoformat()


class PersistentTaskWorker:
    def __init__(
        self,
        db: AyatDatabase,
        execute_tool: Callable[..., Dict[str, Any]],
        plan_task: Optional[Callable[[str, str], Dict[str, Any]]] = None,
        request_approval: Optional[Callable[[str, str, Dict[str, Any], str], Dict[str, Any]]] = None,
        get_approval: Optional[Callable[[str, str, Dict[str, Any]], Optional[Dict[str, Any]]]] = None,
        poll_interval_s: float = 2.0,
        on_maintenance: Optional[Callable[[], Any]] = None,
        control_plane: Optional["AyatControlPlane"] = None,
        lease_timeout_s: int = 300,
    ) -> None:
        self.db = db
        self._execute_tool = execute_tool
        self._plan_task = plan_task
        self._request_approval = request_approval
        self._get_approval = get_approval
        self.poll_interval_s = poll_interval_s
        self._on_maintenance = on_maintenance
        self.control_plane = control_plane
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._ticks = 0
        self._processed_tasks = 0
        self._processed_schedules = 0
        self._last_tick_at: Optional[str] = None
        self._active_task_id: Optional[str] = None
        self._last_error: Optional[str] = None
        self.worker_id = f"worker-{os.getpid()}-{uuid.uuid4().hex[:10]}"
        self.lease_timeout_s = max(60, int(lease_timeout_s))
        self._recovered_tasks = 0

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._recovered_tasks += self.recover_stale_tasks()
        self._thread = threading.Thread(target=self._loop, name="ayat-task-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)

    def pause_all_active_tasks(self, reason: str = "Emergency kill switch activated") -> int:
        now = datetime.now(timezone.utc).isoformat()
        clean_reason = redact_secrets(reason)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute(
                "SELECT id, logs_json FROM tasks WHERE state IN ('queued', 'running', 'planning')"
            ).fetchall()
            for r in rows:
                logs = json.loads(r["logs_json"] or "[]")
                logs.append(f"{now}: Paused by Control Plane ({clean_reason})")
                conn.execute(
                    """
                    UPDATE tasks
                    SET state = 'paused', checkpoint = 'Paused · Emergency Kill Switch',
                        logs_json = ?, updated_at = ?, lease_owner = NULL,
                        lease_expires_at = NULL, last_error = ?
                    WHERE id = ?
                    """,
                    (json.dumps(logs, ensure_ascii=False), now, clean_reason, r["id"]),
                )
            conn.commit()
            return len(rows)
        finally:
            conn.close()

    def status(self) -> Dict[str, Any]:
        return {
            "running": bool(self._thread and self._thread.is_alive()),
            "ticks": self._ticks,
            "processedTasks": self._processed_tasks,
            "processedSchedules": self._processed_schedules,
            "processed": self._processed_tasks + self._processed_schedules,
            "activeTaskId": self._active_task_id,
            "lastTickAt": self._last_tick_at,
            "lastError": self._last_error,
            "recoveredTasks": self._recovered_tasks,
            "workerId": self.worker_id,
            "leaseTimeoutSeconds": self.lease_timeout_s,
            "pollIntervalSeconds": self.poll_interval_s,
            "emergencyLocked": self.control_plane.is_emergency_locked() if self.control_plane else False,
        }

    def run_once(self) -> int:
        """Processes up to one queued task plus any due enabled schedules."""
        self._ticks += 1
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        self._last_tick_at = now_iso
        self._last_error = None
        self._recovered_tasks += self.recover_stale_tasks()

        if self.control_plane and self.control_plane.is_emergency_locked():
            return 0

        total_processed = 0
        total_processed += self._process_next_task()
        total_processed += self._process_due_schedules(now_dt)
        if self._on_maintenance and self._ticks % 30 == 1:
            try:
                self._on_maintenance()
            except Exception as exc:  # noqa: BLE001
                self._last_error = redact_secrets(f"Background maintenance failed: {exc}")
        return total_processed

    def recover_stale_tasks(self) -> int:
        """Requeue expired planning/running leases, or fail tasks that exhausted crash retries."""
        now_iso = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        recovered = 0
        try:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute(
                """
                SELECT id, state, logs_json, attempt_count, max_attempts
                FROM tasks
                WHERE state IN ('planning', 'running')
                  AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
                ORDER BY updated_at ASC
                """,
                (now_iso,),
            ).fetchall()

            for row in rows:
                task_id = str(row["id"])
                attempts = int(row["attempt_count"] or 0)
                max_attempts = max(1, int(row["max_attempts"] or 3))
                logs = json.loads(row["logs_json"] or "[]")

                if attempts < max_attempts:
                    reason = (
                        f"Recovered abandoned {row['state']} task after worker lease expired. "
                        f"Attempt {attempts}/{max_attempts}; queued for retry."
                    )
                    logs.append(f"{now_iso}: {reason}")
                    conn.execute(
                        """
                        UPDATE tasks
                        SET state = 'queued', progress = 0,
                            checkpoint = 'Recovered after worker interruption · queued for retry',
                            logs_json = ?, updated_at = ?, lease_owner = NULL,
                            lease_expires_at = NULL, last_error = NULL
                        WHERE id = ? AND state IN ('planning', 'running')
                          AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
                        """,
                        (json.dumps(logs, ensure_ascii=False), now_iso, task_id, now_iso),
                    )
                else:
                    reason = (
                        f"Worker lease expired after {attempts} attempts; "
                        "maximum crash-recovery attempts exhausted."
                    )
                    logs.append(f"{now_iso}: {reason}")
                    conn.execute(
                        """
                        UPDATE tasks
                        SET state = 'failed', progress = MIN(progress, 99),
                            checkpoint = 'Failed · worker recovery limit reached',
                            logs_json = ?, updated_at = ?, lease_owner = NULL,
                            lease_expires_at = NULL, last_error = ?
                        WHERE id = ? AND state IN ('planning', 'running')
                          AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
                        """,
                        (json.dumps(logs, ensure_ascii=False), now_iso, reason, task_id, now_iso),
                    )
                if conn.execute("SELECT changes()").fetchone()[0]:
                    recovered += 1

            conn.commit()
            return recovered
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _claim_next_task(self) -> Optional[Dict[str, Any]]:
        """Atomically claim one queued task with a process-unique, expiring worker lease."""
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        lease_until = (now_dt + timedelta(seconds=self.lease_timeout_s)).isoformat()
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                """
                SELECT * FROM tasks
                WHERE state = 'queued'
                ORDER BY created_at ASC
                LIMIT 1
                """
            ).fetchone()
            if not row:
                conn.commit()
                return None

            task_id = str(row["id"])
            attempt_count = int(row["attempt_count"] or 0) + 1
            logs = json.loads(row["logs_json"] or "[]")
            logs.append(
                f"{now_iso}: Claimed by {self.worker_id}; "
                f"attempt {attempt_count}/{int(row['max_attempts'] or 3)}."
            )
            updated = conn.execute(
                """
                UPDATE tasks
                SET state = 'planning', progress = 5,
                    checkpoint = 'Checkpoint 1/3 · Worker lease acquired',
                    attempt_count = ?, started_at = ?, lease_owner = ?,
                    lease_expires_at = ?, last_error = NULL,
                    logs_json = ?, updated_at = ?
                WHERE id = ? AND state = 'queued'
                """,
                (
                    attempt_count,
                    now_iso,
                    self.worker_id,
                    lease_until,
                    json.dumps(logs, ensure_ascii=False),
                    now_iso,
                    task_id,
                ),
            )
            if updated.rowcount != 1:
                conn.rollback()
                return None
            claimed = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            result = dict(claimed) if claimed else None
            conn.commit()
            return result
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _process_next_task(self) -> int:
        if self.control_plane and self.control_plane.is_emergency_locked():
            return 0
        row = self._claim_next_task()
        if not row:
            return 0

        task_id = str(row["id"])
        title = str(row["title"])
        objective = str(row["objective"])
        self._active_task_id = task_id

        try:
            self._update_task(
                task_id,
                state="planning",
                progress=5,
                checkpoint="Checkpoint 1/3 · Planning objective against live registered tools",
                log_entry=f"Persistent worker picked up task '{title}'",
            )
            if self._is_cancelled(task_id):
                return 1

            if self._plan_task is None:
                self._update_task(
                    task_id,
                    state="failed",
                    progress=5,
                    checkpoint="Task planner unavailable",
                    log_entry="No task planner is connected; no action was executed.",
                )
                return 1

            try:
                planned = self._plan_task(title, objective)
            except Exception as exc:  # noqa: BLE001
                planned = {"ok": False, "status": "planning_error", "error": redact_secrets(str(exc))}
            if not planned.get("ok") or not isinstance(planned.get("plan"), dict):
                status = str(planned.get("status", "planning_failed"))
                error = redact_secrets(str(planned.get("error", "AYAT could not create a verified action plan.")))
                self._update_task(
                    task_id,
                    state="failed",
                    progress=5,
                    checkpoint=f"Planning failed · {status}",
                    log_entry=f"Task planning failed ({status}): {error}",
                )
                return 1

            steps = planned["plan"].get("steps")
            if not isinstance(steps, list) or not steps or len(steps) > 5:
                self._update_task(
                    task_id,
                    state="failed",
                    progress=5,
                    checkpoint="Planning failed · Invalid plan shape",
                    log_entry="Task planner returned no executable steps or exceeded the five-step limit.",
                )
                return 1

            self._update_task(
                task_id,
                state="running",
                progress=20,
                checkpoint=f"Checkpoint 2/3 · Executing validated {len(steps)}-step plan",
                log_entry="Validated plan: " + " → ".join(str(step.get("tool", "unknown")) for step in steps),
            )

            for index, step in enumerate(steps):
                if self._is_cancelled(task_id):
                    return 1
                tool_name = str(step["tool"])
                tool_args = dict(step["arguments"])
                approval: Optional[Dict[str, Any]] = None
                if self._get_approval:
                    try:
                        approval = self._get_approval(task_id, tool_name, tool_args)
                    except Exception as exc:  # noqa: BLE001
                        self._last_error = redact_secrets(f"Approval lookup failed: {exc}")

                try:
                    if approval and approval.get("actionId") and approval.get("token"):
                        res = self._execute_tool(
                            tool_name,
                            tool_args,
                            action_id=str(approval["actionId"]),
                            approval_token=str(approval["token"]),
                        )
                    else:
                        res = self._execute_tool(tool_name, tool_args)
                except Exception as exc:  # noqa: BLE001
                    res = {"ok": False, "verified": False, "status": "execution_error", "error": redact_secrets(str(exc))}

                verified = bool(res.get("ok")) and bool(res.get("verified"))
                if not verified:
                    status = str(res.get("status", "failed"))
                    error = redact_secrets(str(res.get("error", "Tool result was not verified.")))
                    if status == "approval_required":
                        approval_result: Dict[str, Any] = {"ok": False, "error": "No approval request handler is configured."}
                        if self._request_approval:
                            try:
                                approval_result = self._request_approval(
                                    task_id,
                                    tool_name,
                                    tool_args,
                                    str(step.get("permissionTier", "external")),
                                )
                            except Exception as exc:  # noqa: BLE001
                                approval_result = {"ok": False, "error": redact_secrets(str(exc))}
                        approval_id = str(approval_result.get("id") or "")
                        approval_note = (
                            f"Owner approval requested ({approval_id})."
                            if approval_result.get("ok") and approval_id
                            else f"Approval request could not be persisted: {redact_secrets(str(approval_result.get('error', 'unknown error')))}."
                        )
                        self._update_task(
                            task_id,
                            state="waiting_permission",
                            progress=20 + int((index / len(steps)) * 70),
                            checkpoint=f"Awaiting owner approval · {tool_name}",
                            log_entry=f"Step {index + 1}/{len(steps)} blocked by policy. {approval_note}",
                        )
                    else:
                        self._update_task(
                            task_id,
                            state="failed",
                            progress=20 + int((index / len(steps)) * 70),
                            checkpoint=f"Execution blocked · {tool_name} · {status}",
                            log_entry=f"Step {index + 1}/{len(steps)} was not verified: {error}",
                        )
                    return 1

                progress = 20 + int(((index + 1) / len(steps)) * 70)
                self._update_task(
                    task_id,
                    state="running",
                    progress=progress,
                    checkpoint=f"Checkpoint 2/3 · Verified step {index + 1}/{len(steps)} ({tool_name})",
                    log_entry=f"Verified step {index + 1}/{len(steps)} with tool '{tool_name}'.",
                )

            if self._is_cancelled(task_id):
                return 1

            self._update_task(
                task_id,
                state="completed",
                progress=100,
                checkpoint="Checkpoint 3/3 · Every planned step verified",
                log_entry=f"Task completed after {len(steps)} individually verified tool executions.",
            )
            self._processed_tasks += 1
            return 1
        finally:
            self._active_task_id = None

    def _claim_due_schedules(self, now_dt: datetime, limit: int = 1) -> List[Dict[str, Any]]:
        """Atomically claim due schedules so two worker instances cannot run the same routine concurrently."""
        now_iso = now_dt.isoformat()
        lease_until = (now_dt + timedelta(seconds=self.lease_timeout_s)).isoformat()
        conn = self.db.connect()
        claimed: List[Dict[str, Any]] = []
        try:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute(
                """
                SELECT * FROM schedules
                WHERE enabled = 1
                  AND (
                    lease_owner IS NULL
                    OR lease_expires_at IS NULL
                    OR lease_expires_at <= ?
                  )
                ORDER BY next_run_at ASC
                LIMIT 100
                """,
                (now_iso,),
            ).fetchall()

            for row in rows:
                next_run_raw = row["next_run_at"]
                due = not next_run_raw
                if next_run_raw:
                    try:
                        due_dt = datetime.fromisoformat(str(next_run_raw).replace("Z", "+00:00"))
                        if due_dt.tzinfo is None:
                            due_dt = due_dt.replace(tzinfo=timezone.utc)
                        due = due_dt <= now_dt
                    except ValueError:
                        due = True
                if not due:
                    continue

                changed = conn.execute(
                    """
                    UPDATE schedules
                    SET lease_owner = ?, lease_expires_at = ?
                    WHERE id = ? AND enabled = 1
                      AND (
                        lease_owner IS NULL
                        OR lease_expires_at IS NULL
                        OR lease_expires_at <= ?
                      )
                    """,
                    (self.worker_id, lease_until, row["id"], now_iso),
                )
                if changed.rowcount == 1:
                    claimed_row = conn.execute(
                        "SELECT * FROM schedules WHERE id = ? AND lease_owner = ?",
                        (row["id"], self.worker_id),
                    ).fetchone()
                    if claimed_row:
                        claimed.append(dict(claimed_row))
                if len(claimed) >= max(1, min(100, int(limit))):
                    break

            conn.commit()
            return claimed
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _process_due_schedules(self, now_dt: datetime) -> int:
        now_iso = now_dt.isoformat()
        rows = self._claim_due_schedules(now_dt)
        ran = 0
        for row in rows:
            sched_id = str(row["id"])
            name = str(row["name"])
            action = str(row["action"])
            cron_expr = str(row["cron_expr"])
            is_reminder = cron_expr == ONE_TIME_REMINDER
            next_iso = None
            schedule_error = None
            if not is_reminder:
                try:
                    next_iso = compute_next_run(cron_expr, now_dt)
                except ValueError as exc:
                    schedule_error = str(exc)

            plan_result: Dict[str, Any]
            if is_reminder:
                # A reminder's text is user content, never a tool objective.
                plan_result = {"ok": False, "status": "reminder_due"}
            elif schedule_error:
                plan_result = {"ok": False, "status": "invalid_schedule", "error": schedule_error}
            elif self._plan_task is None:
                plan_result = {
                    "ok": False,
                    "status": "planner_unavailable",
                    "error": "No AYAT task planner is connected.",
                }
            else:
                try:
                    plan_result = self._plan_task(name, action)
                except Exception as exc:  # noqa: BLE001
                    plan_result = {
                        "ok": False,
                        "status": "planning_error",
                        "error": redact_secrets(str(exc)),
                    }

            step_results: List[Dict[str, Any]] = []
            if plan_result.get("ok") and isinstance(plan_result.get("plan"), dict):
                steps = plan_result["plan"].get("steps")
                if isinstance(steps, list) and 0 < len(steps) <= 5:
                    if any(str(step.get("permissionTier", "read_only")) != "read_only" for step in steps):
                        plan_result = {
                            "ok": False,
                            "status": "schedule_owner_approval_required",
                            "error": "Scheduled routines cannot execute non-read-only actions. Create an interactive task for owner approval.",
                        }
                        steps = []
                    for step in steps:
                        try:
                            res = self._execute_tool(str(step["tool"]), dict(step["arguments"]))
                        except Exception as exc:  # noqa: BLE001
                            res = {"ok": False, "verified": False, "status": "execution_error", "error": redact_secrets(str(exc))}
                        step_results.append(res)
                        if not res.get("ok") or not res.get("verified"):
                            break
                else:
                    plan_result = {"ok": False, "status": "invalid_plan", "error": "Plan has no steps or exceeds five steps."}
            elif not is_reminder:
                plan_result = {
                    "ok": False,
                    "status": plan_result.get("status", "planning_failed"),
                    "error": redact_secrets(str(plan_result.get("error", "No verified plan was produced."))),
                }

            all_verified = bool(step_results) and len(step_results) == len(plan_result.get("plan", {}).get("steps", [])) and all(
                bool(item.get("ok")) and bool(item.get("verified")) for item in step_results
            )
            res = {
                "ok": all_verified,
                "status": "completed" if all_verified else str(
                    next((item.get("status") for item in step_results if not item.get("ok") or not item.get("verified")), plan_result.get("status", "failed"))
                ),
                "error": next((item.get("error") for item in step_results if item.get("error")), plan_result.get("error")),
            }
            tool_names = [str(step.get("tool")) for step in plan_result.get("plan", {}).get("steps", [])] if plan_result.get("ok") else []
            event_type = "schedule.executed" if res["ok"] else "schedule.failed"
            if is_reminder:
                res = {"ok": True, "status": "reminder_due", "error": None}
                event_type = "schedule.reminder_due"

            conn = self.db.connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                schedule_update = conn.execute(
                    """
                    UPDATE schedules
                    SET last_run_at = ?, next_run_at = ?, last_status = ?, last_error = ?,
                        enabled = CASE WHEN ? THEN 0 ELSE enabled END, lease_owner = NULL, lease_expires_at = NULL
                    WHERE id = ? AND lease_owner = ?
                    """,
                    (
                        now_iso,
                        next_iso,
                        str(res.get("status", "completed" if res.get("ok") else "failed")),
                        redact_secrets(str(res.get("error", "")))[:1_000] if res.get("error") else None,
                        is_reminder or schedule_error is not None,
                        sched_id,
                        self.worker_id,
                    ),
                )
                if schedule_update.rowcount != 1:
                    conn.rollback()
                    continue

                evt_id = f"aud-{uuid.uuid4().hex[:10]}"
                corr_id = f"corr-{uuid.uuid4().hex[:8]}"
                payload_json = redact_secrets(
                    json.dumps(
                        {
                            "scheduleId": sched_id,
                            "name": name,
                            "tools": tool_names,
                            "toolExecutionIds": [
                                result["executionId"] for result in step_results if result.get("executionId")
                            ],
                            "status": res.get("status", "completed" if res.get("ok") else "failed"),
                            "error": redact_secrets(str(res.get("error", ""))) if res.get("error") else None,
                            "ok": bool(res.get("ok")),
                            "nextRunAt": next_iso,
                        },
                        ensure_ascii=False,
                    )
                )
                conn.execute(
                    """
                    INSERT INTO audit_events (event_id, timestamp, session_id, task_id, source, type, schema_version, correlation_id, payload_json)
                    VALUES (?, ?, 'scheduler', NULL, 'ayat_runtime', ?, '1.0', ?, ?)
                    """,
                    (evt_id, now_iso, event_type, corr_id, payload_json),
                )
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

            self._processed_schedules += 1
            ran += 1

        return ran

    def _is_cancelled(self, task_id: str) -> bool:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT state, lease_owner FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return bool(
                not row
                or row["state"] in ("cancelled", "paused")
                or row["lease_owner"] != self.worker_id
            )
        finally:
            conn.close()

    def _update_task(self, task_id: str, *, state: str, progress: int, checkpoint: str, log_entry: str) -> bool:
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT logs_json, state, lease_owner FROM tasks WHERE id = ?",
                (task_id,),
            ).fetchone()
            if (
                not row
                or row["state"] in ("cancelled", "paused")
                or row["lease_owner"] != self.worker_id
            ):
                conn.commit()
                return False

            clean_log = redact_secrets(log_entry)
            logs = json.loads(row["logs_json"] or "[]")
            logs.append(f"{now}: {clean_log}")
            terminal = state in ("completed", "failed", "waiting_permission", "paused", "cancelled")
            lease_until = None if terminal else (now_dt + timedelta(seconds=self.lease_timeout_s)).isoformat()
            last_error = clean_log[:1_000] if state in ("failed", "waiting_permission") else None
            conn.execute(
                """
                UPDATE tasks
                SET state = ?, progress = ?, checkpoint = ?, logs_json = ?,
                    updated_at = ?, lease_owner = ?, lease_expires_at = ?, last_error = ?
                WHERE id = ? AND lease_owner = ? AND state NOT IN ('cancelled', 'paused')
                """,
                (
                    state,
                    max(0, min(100, int(progress))),
                    checkpoint,
                    json.dumps(logs, ensure_ascii=False),
                    now,
                    None if terminal else self.worker_id,
                    lease_until,
                    last_error,
                    task_id,
                    self.worker_id,
                ),
            )
            changed = conn.execute("SELECT changes()").fetchone()[0] == 1
            conn.commit()
            return changed
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_once()
            except Exception as exc:  # noqa: BLE001
                self._last_error = redact_secrets(f"Worker tick failed: {exc}")
            self._stop_event.wait(self.poll_interval_s)
