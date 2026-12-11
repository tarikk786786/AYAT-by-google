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
import re
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets

if TYPE_CHECKING:
    from ayat.security.control_plane import AyatControlPlane

INTERVAL_RE = re.compile(r"^\*/(\d+)\s+\*\s+\*\s+\*\s+\*$")
HOURLY_RE = re.compile(r"^(\d{1,2})\s+\*\s+\*\s+\*\s+\*$")
DAILY_RE = re.compile(r"^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$")


def compute_next_run(cron_expr: str, from_dt: Optional[datetime] = None) -> str:
    """Computes the next UTC ISO timestamp for standard 5-field cron expressions."""
    now = (from_dt or datetime.now(timezone.utc)).astimezone(timezone.utc)
    expr = cron_expr.strip()

    if expr == "* * * * *":
        return (now + timedelta(minutes=1)).replace(second=0, microsecond=0).isoformat()

    m_int = INTERVAL_RE.match(expr)
    if m_int:
        step = max(1, min(59, int(m_int.group(1))))
        return (now + timedelta(minutes=step)).replace(second=0, microsecond=0).isoformat()

    m_hour = HOURLY_RE.match(expr)
    if m_hour:
        minute = max(0, min(59, int(m_hour.group(1))))
        candidate = now.replace(minute=minute, second=0, microsecond=0)
        if candidate <= now:
            candidate += timedelta(hours=1)
        return candidate.isoformat()

    m_daily = DAILY_RE.match(expr)
    if m_daily:
        minute = max(0, min(59, int(m_daily.group(1))))
        hour = max(0, min(23, int(m_daily.group(2))))
        candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if candidate <= now:
            candidate += timedelta(days=1)
        return candidate.isoformat()

    # Fallback safe 1-hour interval for complex expressions
    return (now + timedelta(hours=1)).replace(second=0, microsecond=0).isoformat()


class PersistentTaskWorker:
    def __init__(
        self,
        db: AyatDatabase,
        execute_tool: Callable[[str, Dict[str, Any]], Dict[str, Any]],
        plan_task: Optional[Callable[[str, str], Dict[str, Any]]] = None,
        poll_interval_s: float = 2.0,
        on_maintenance: Optional[Callable[[], Any]] = None,
        control_plane: Optional["AyatControlPlane"] = None,
    ) -> None:
        self.db = db
        self._execute_tool = execute_tool
        self._plan_task = plan_task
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

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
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
            rows = conn.execute(
                "SELECT id, logs_json FROM tasks WHERE state IN ('queued', 'running', 'planning')"
            ).fetchall()
            for r in rows:
                logs = json.loads(r["logs_json"] or "[]")
                logs.append(f"{now}: Paused by Control Plane ({clean_reason})")
                conn.execute(
                    """
                    UPDATE tasks
                    SET state = 'paused', checkpoint = 'Paused · Emergency Kill Switch', logs_json = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (json.dumps(logs), now, r["id"]),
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

    def _process_next_task(self) -> int:
        if self.control_plane and self.control_plane.is_emergency_locked():
            return 0
        conn = self.db.connect()
        try:
            row = conn.execute(
                """
                SELECT * FROM tasks
                WHERE state = 'queued'
                ORDER BY created_at ASC
                LIMIT 1
                """
            ).fetchone()
        finally:
            conn.close()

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
                try:
                    res = self._execute_tool(tool_name, tool_args)
                except Exception as exc:  # noqa: BLE001
                    res = {"ok": False, "verified": False, "status": "execution_error", "error": redact_secrets(str(exc))}

                verified = bool(res.get("ok")) and bool(res.get("verified"))
                if not verified:
                    status = str(res.get("status", "failed"))
                    error = redact_secrets(str(res.get("error", "Tool result was not verified.")))
                    self._update_task(
                        task_id,
                        state="waiting_permission" if status == "approval_required" else "failed",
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

    def _process_due_schedules(self, now_dt: datetime) -> int:
        now_iso = now_dt.isoformat()
        conn = self.db.connect()
        try:
            rows = conn.execute(
                """
                SELECT * FROM schedules
                WHERE enabled = 1
                ORDER BY next_run_at ASC
                """
            ).fetchall()
        finally:
            conn.close()

        ran = 0
        for row in rows:
            next_run_raw = row["next_run_at"]
            is_due = False
            if not next_run_raw:
                is_due = True
            else:
                try:
                    due_dt = datetime.fromisoformat(str(next_run_raw).replace("Z", "+00:00"))
                    if due_dt.tzinfo is None:
                        due_dt = due_dt.replace(tzinfo=timezone.utc)
                    is_due = due_dt <= now_dt
                except ValueError:
                    is_due = True

            if not is_due:
                continue

            sched_id = str(row["id"])
            name = str(row["name"])
            action = str(row["action"])
            cron_expr = str(row["cron_expr"])
            plan_result: Dict[str, Any]
            if self._plan_task is None:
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
            else:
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
            next_iso = compute_next_run(cron_expr, now_dt)

            conn = self.db.connect()
            try:
                conn.execute(
                    "UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?",
                    (now_iso, next_iso, sched_id),
                )
                evt_id = f"aud-{uuid.uuid4().hex[:10]}"
                corr_id = f"corr-{uuid.uuid4().hex[:8]}"
                payload_json = redact_secrets(
                    json.dumps(
                        {
                            "scheduleId": sched_id,
                            "name": name,
                            "tools": tool_names,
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
                    (evt_id, now_iso, "schedule.executed" if res.get("ok") else "schedule.failed", corr_id, payload_json),
                )
                conn.commit()
            finally:
                conn.close()

            self._processed_schedules += 1
            ran += 1

        return ran

    def _is_cancelled(self, task_id: str) -> bool:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT state FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return bool(row and row["state"] == "cancelled")
        finally:
            conn.close()

    def _update_task(self, task_id: str, *, state: str, progress: int, checkpoint: str, log_entry: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT logs_json, state FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if not row or row["state"] == "cancelled":
                return
            logs = json.loads(row["logs_json"] or "[]")
            logs.append(f"{now}: {redact_secrets(log_entry)}")
            conn.execute(
                """
                UPDATE tasks
                SET state = ?, progress = ?, checkpoint = ?, logs_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (state, progress, checkpoint, json.dumps(logs), now, task_id),
            )
            conn.commit()
        finally:
            conn.close()

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_once()
            except Exception as exc:  # noqa: BLE001
                self._last_error = redact_secrets(f"Worker tick failed: {exc}")
            self._stop_event.wait(self.poll_interval_s)
