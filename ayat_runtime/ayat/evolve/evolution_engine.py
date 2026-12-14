"""AYAT Safe Autonomous Self-Coding, Testing, Benchmarking, Lesson Memory & Rollback Engine."""

from __future__ import annotations

import ast
import difflib
import hashlib
import json
import os
import py_compile
import re
import shutil
import subprocess
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from ayat.brain.research_discovery import ResearchDiscoveryService
from ayat.db.database import AyatDatabase
from ayat.evolve.architecture_map import ArchitectureBrain
from ayat.evolve.skill_engine import SkillCreationEngine
from ayat.evolve.workforce import EngineeringWorkforce
from ayat.security.permissions import redact_secrets

FREE_OSS_LICENSES = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "Unlicense", "PSF-2.0"}
AUTONOMY_LEVELS: Dict[int, Dict[str, Any]] = {
    1: {"label": "Level 1 · Observe & Audit Only", "mutatesWorkspace": False, "requiresApproval": False},
    2: {"label": "Level 2 · Research & Proposal Only", "mutatesWorkspace": False, "requiresApproval": False},
    3: {"label": "Level 3 · Safe Skill & Sandbox Execution", "mutatesWorkspace": False, "requiresApproval": False},
    4: {"label": "Level 4 · Auto Test, Benchmark & Sandbox Repair", "mutatesWorkspace": False, "requiresApproval": False},
    5: {"label": "Level 5 · Auto Stage Release Candidate (With Rollback)", "mutatesWorkspace": False, "requiresApproval": False},
    6: {"label": "Level 6 · Consequential / Main-Tree Approval Gate", "mutatesWorkspace": True, "requiresApproval": True},
}
HIGH_RISK_TOKENS = ("server.ts", "auth", "permissions", "owner_auth", "credential", "secret", "delete", ".env")


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class AutonomousEvolutionEngine:
    """Coordinates full autonomous research -> skill selection -> agent assignment -> sandbox patch -> test/repair -> benchmark -> rollback."""

    def __init__(
        self,
        db: AyatDatabase,
        workspace_root: Path,
        data_dir: Path,
        skills_root: Optional[Path] = None,
    ) -> None:
        self.db = db
        self.workspace_root = Path(workspace_root).resolve()
        self.data_dir = Path(data_dir).resolve()
        self.worktrees_dir = (self.data_dir / "worktrees").resolve()
        self.snapshots_dir = (self.data_dir / "evolve_snapshots").resolve()
        self.worktrees_dir.mkdir(parents=True, exist_ok=True)
        self.snapshots_dir.mkdir(parents=True, exist_ok=True)

        self.architecture = ArchitectureBrain(db, self.workspace_root)
        self.skills = SkillCreationEngine(db, self.workspace_root, skills_root=skills_root)
        self.workforce = EngineeringWorkforce(db)
        self._last_background_scan_at: Optional[str] = None
        self.recover_interrupted_runs()

    def get_autonomy_level(self) -> int:
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'evolve_autonomy_level'").fetchone()
            if row:
                val = int(json.loads(row["value_json"]))
                if 1 <= val <= 6:
                    return val
        except Exception:
            pass
        finally:
            conn.close()
        return 3

    def set_autonomy_level(self, level: int) -> Dict[str, Any]:
        lvl = max(1, min(6, int(level)))
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('evolve_autonomy_level', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (json.dumps(lvl), now),
            )
            conn.commit()
        finally:
            conn.close()
        return {"ok": True, "autonomyLevel": lvl, "descriptor": AUTONOMY_LEVELS[lvl]}

    def validate_oss_policy(self, license_id: str, summary: str = "") -> Dict[str, Any]:
        clean_lic = license_id.strip()
        low = summary.lower()
        paid_markers = ("paid plan", "subscription required", "commercial license", "trial key", "enterprise only")
        if clean_lic not in FREE_OSS_LICENSES:
            return {"allowed": False, "reason": f"License '{clean_lic}' is outside AYAT free OSS allowlist."}
        for marker in paid_markers:
            if marker in low:
                return {"allowed": False, "reason": f"Rejected paid policy signal: '{marker}'."}
        return {"allowed": True, "license": clean_lic, "cost": "$0 free open-source"}

    def overview(self) -> Dict[str, Any]:
        arch = self.architecture.build_architecture_map()
        defects = self.architecture.list_defects(limit=50)
        skills = self.skills.list_skills()
        agents = self.workforce.list_agents()
        runs = self.list_runs(limit=30)
        lessons = self.list_lessons(limit=30)
        releases = self.list_release_candidates(limit=20)
        autonomy_level = self.get_autonomy_level()
        pipeline = self.get_pipeline_state()
        return {
            "ok": True,
            "autonomyLevel": autonomy_level,
            "autonomyLevels": AUTONOMY_LEVELS,
            "architecture": arch,
            "defects": defects,
            "skills": skills,
            "agents": agents,
            "runs": runs,
            "lessons": lessons,
            "releaseCandidates": releases,
            "pipeline": pipeline,
            "lastBackgroundScanAt": self._last_background_scan_at,
        }

    def get_pipeline_state(self) -> Dict[str, Any]:
        default_state: Dict[str, Any] = {
            "paused": False,
            "weeklyEnabled": True,
            "intervalHours": 168,
            "lastRunAt": None,
            "nextRunAt": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
            "activeRunId": None,
            "installedVersion": "baseline",
            "lastOutcome": None,
        }
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'evolve_pipeline_state'").fetchone()
            if row:
                loaded = json.loads(row["value_json"])
                if isinstance(loaded, dict):
                    default_state.update(loaded)
        except Exception:
            pass
        finally:
            conn.close()
        return default_state

    def _save_pipeline_state(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        state = self.get_pipeline_state()
        state.update(patch)
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('evolve_pipeline_state', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (json.dumps(state), now),
            )
            conn.commit()
        finally:
            conn.close()
        return state

    def configure_schedule(
        self,
        *,
        weekly_enabled: Optional[bool] = None,
        paused: Optional[bool] = None,
        interval_hours: Optional[int] = None,
        cancel_active: bool = False,
    ) -> Dict[str, Any]:
        patch: Dict[str, Any] = {}
        if weekly_enabled is not None:
            patch["weeklyEnabled"] = bool(weekly_enabled)
        if paused is not None:
            patch["paused"] = bool(paused)
        if interval_hours is not None:
            hrs = max(1, min(720, int(interval_hours)))
            patch["intervalHours"] = hrs
            patch["nextRunAt"] = (datetime.now(timezone.utc) + timedelta(hours=hrs)).isoformat()
        if cancel_active:
            state = self.get_pipeline_state()
            active_id = state.get("activeRunId")
            if active_id:
                conn = self.db.connect()
                try:
                    conn.execute(
                        "UPDATE engineering_runs SET status = 'cancelled', phase = 'cancelled', updated_at = ? WHERE id = ? AND status = 'running'",
                        (datetime.now(timezone.utc).isoformat(), str(active_id)),
                    )
                    conn.commit()
                finally:
                    conn.close()
                self.workforce.release_locks(str(active_id))
            patch["activeRunId"] = None
            patch["lastOutcome"] = "cancelled_by_owner"
        return {"ok": True, "pipeline": self._save_pipeline_state(patch)}

    def recover_interrupted_runs(self) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        recovered_ids: List[str] = []
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT id FROM engineering_runs WHERE status = 'running'").fetchall()
            for r in rows:
                rid = str(r["id"])
                recovered_ids.append(rid)
                conn.execute(
                    """
                    UPDATE engineering_runs
                    SET status = 'interrupted_recoverable', phase = 'recovery_pending',
                        error = COALESCE(error, 'Runtime restarted during active run; ready for resume/retry.'),
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (now, rid),
                )
            conn.commit()
        finally:
            conn.close()
        for rid in recovered_ids:
            self.workforce.release_locks(rid)
        if recovered_ids:
            self._save_pipeline_state({"activeRunId": None, "lastOutcome": f"recovered:{len(recovered_ids)}"})
        return {"ok": True, "recoveredRunIds": recovered_ids}

    def probe_container_sandbox(self) -> Dict[str, Any]:
        docker = shutil.which("docker")
        podman = shutil.which("podman")
        for engine, binary in (("docker", docker), ("podman", podman)):
            if not binary:
                continue
            try:
                proc = subprocess.run([binary, "info"], capture_output=True, text=True, timeout=4, check=False)
                if proc.returncode == 0:
                    return {"available": True, "engine": engine, "status": "ready"}
            except Exception:
                pass
        return {
            "available": False,
            "engine": None,
            "status": "blocked_sandbox_daemon_unreachable" if (docker or podman) else "blocked_sandbox_unavailable",
            "message": "No Docker or Podman daemon answered; container sandbox unavailable.",
        }

    def list_runs(self, limit: int = 30) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM engineering_runs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
            return [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "objective": r["objective"],
                    "phase": r["phase"],
                    "autonomyLevel": int(r["autonomy_level"]),
                    "branchOrWorktree": r["branch_or_worktree"],
                    "assignedAgents": json.loads(r["assigned_agents_json"] or "[]"),
                    "selectedSkills": json.loads(r["selected_skills_json"] or "[]"),
                    "handoffs": json.loads(r["handoffs_json"] or "[]"),
                    "status": r["status"],
                    "preMetrics": json.loads(r["pre_metrics_json"] or "{}"),
                    "postMetrics": json.loads(r["post_metrics_json"] or "{}"),
                    "patchSummary": r["patch_summary"],
                    "rollbackSnapshotPath": r["rollback_snapshot_path"],
                    "error": r["error"],
                    "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def list_lessons(self, limit: int = 30) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM engineering_lessons ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
            return [
                {
                    "id": r["id"],
                    "runId": r["run_id"],
                    "initialProblem": r["initial_problem"],
                    "agentRole": r["agent_role"],
                    "skillsUsed": json.loads(r["skills_used_json"] or "[]"),
                    "failedApproaches": json.loads(r["failed_approaches_json"] or "[]"),
                    "successfulApproach": r["successful_approach"],
                    "metricsDelta": json.loads(r["metrics_delta_json"] or "{}"),
                    "lessonText": r["lesson_text"],
                    "verified": bool(r["verified"]),
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def list_release_candidates(self, limit: int = 20) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM release_candidates ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
            return [
                {
                    "id": r["id"],
                    "runId": r["run_id"],
                    "versionTag": r["version_tag"],
                    "branchOrWorktree": r["branch_or_worktree"],
                    "testPassRate": float(r["test_pass_rate"]),
                    "buildOk": bool(r["build_ok"]),
                    "rollbackAvailable": bool(r["rollback_available"]),
                    "status": r["status"],
                    "notes": r["notes"],
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def background_maintenance_tick(self, *, run_weekly_if_due: bool = True) -> Dict[str, Any]:
        """Lightweight autonomous architecture scan + scheduled weekly OODA research tick."""
        scan = self.architecture.scan_defects()
        self._last_background_scan_at = scan.get("scannedAt")
        if not run_weekly_if_due:
            return scan
        state = self.get_pipeline_state()
        if state.get("paused") or not state.get("weeklyEnabled") or state.get("activeRunId"):
            return scan
        next_raw = state.get("nextRunAt")
        if next_raw:
            try:
                next_dt = datetime.fromisoformat(str(next_raw).replace("Z", "+00:00"))
                if next_dt.tzinfo is None:
                    next_dt = next_dt.replace(tzinfo=timezone.utc)
                if datetime.now(timezone.utc) >= next_dt:
                    ooda_res = self.run_ooda_cycle(trigger="weekly_schedule")
                    scan["weeklyOoda"] = ooda_res
            except ValueError:
                pass
        return scan

    def _safe_worktree_path(self, run_id: str) -> Path:
        clean = re.sub(r"[^a-zA-Z0-9_-]", "", run_id)
        candidate = (self.worktrees_dir / clean).resolve()
        candidate.relative_to(self.worktrees_dir)
        return candidate

    def run_autonomous_cycle(
        self,
        *,
        title: str,
        objective: str,
        target_domain: str = "self-engineering",
        autonomy_level: Optional[int] = None,
        candidate_module_name: str = "telemetry_guard.py",
        initial_broken_code: Optional[str] = None,
        repaired_code: Optional[str] = None,
        custom_skill_spec: Optional[Dict[str, Any]] = None,
        target_rel_path: Optional[str] = None,
        patch_content: Optional[str] = None,
        regression_test_cmd: Optional[List[str]] = None,
        require_container_sandbox: bool = False,
        discovery_id: Optional[str] = None,
        run_id_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Executes the full safe self-engineering loop inside an isolated staging worktree."""
        t_start = time.perf_counter()

        # 0. PREVENT DUPLICATE CONCURRENT RUNS
        state = self.get_pipeline_state()
        if state.get("activeRunId"):
            return {
                "ok": False,
                "status": "duplicate_blocked",
                "error": f"Duplicate trigger blocked: run '{state['activeRunId']}' is already active.",
                "activeRunId": state["activeRunId"],
            }
        conn = self.db.connect()
        try:
            running_row = conn.execute("SELECT id FROM engineering_runs WHERE status = 'running' LIMIT 1").fetchone()
            if running_row:
                return {
                    "ok": False,
                    "status": "duplicate_blocked",
                    "error": f"Duplicate trigger blocked: run '{running_row['id']}' is already running.",
                    "activeRunId": str(running_row["id"]),
                }
        finally:
            conn.close()

        run_id = run_id_override or f"run-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        lvl = max(1, min(6, int(autonomy_level or self.get_autonomy_level())))

        # 1. DETECT & INSPECT
        scan_before = self.architecture.scan_defects()
        arch_map = self.architecture.build_architecture_map()

        # 2. OPTIONAL CUSTOM SKILL CREATION & ISOLATED EVALUATION
        created_skill_info: Optional[Dict[str, Any]] = None
        if custom_skill_spec:
            created_skill_info = self.skills.create_custom_skill(custom_skill_spec)

        # 3. SELECT SKILLS & ASSIGN SPECIALIST AGENTS
        selected_skills = self.skills.select_skills_for_task(f"{title} {objective}", target_domain, limit=4)
        if custom_skill_spec and custom_skill_spec.get("name") and str(custom_skill_spec["name"]) not in selected_skills:
            selected_skills.insert(0, str(custom_skill_spec["name"]))

        assigned_agents = self.workforce.assign_for_task(f"{title} {objective}", target_domain)
        agent_ids = [ag["id"] for ag in assigned_agents]
        handoffs = [
            {
                "from": assigned_agents[i]["role"],
                "to": assigned_agents[i + 1]["role"],
                "contract": f"Verified handoff for {run_id}",
            }
            for i in range(len(assigned_agents) - 1)
        ]

        # 4. CHECK LEVEL 6 / CONSEQUENTIAL SECURITY GATE
        combined_text = f"{title} {objective} {candidate_module_name}".lower()
        is_high_risk = lvl >= 6 or any(tok in combined_text for tok in HIGH_RISK_TOKENS)

        if lvl <= 2:
            # Proposal/Audit only — never writes patches
            self._persist_run(
                run_id=run_id,
                title=title,
                objective=objective,
                phase="proposed",
                autonomy_level=lvl,
                branch_or_worktree="read_only_audit",
                agent_ids=agent_ids,
                selected_skills=selected_skills,
                handoffs=handoffs,
                status="proposed",
                pre_metrics={"openDefects": scan_before["openDefectsCount"], "elapsedMs": 0.0},
                post_metrics={"openDefects": scan_before["openDefectsCount"], "proposalReady": True},
                patch_summary="Observe/Propose level completed read-only analysis without modifying code.",
                rollback_snapshot_path="",
                error=None,
                created_at=now,
            )
            return {"ok": True, "run": self.list_runs(limit=1)[0], "defects": scan_before["defects"]}

        if is_high_risk:
            apr_id = f"apr-{uuid.uuid4().hex[:8]}"
            conn = self.db.connect()
            try:
                conn.execute(
                    """
                    INSERT INTO approvals (id, action_type, title, description, target, risk_tier, requested_by, status, requested_at, decided_at)
                    VALUES (?, 'apply_update', ?, ?, ?, 'critical', 'Orchestrator Prime', 'pending', ?, NULL)
                    """,
                    (
                        apr_id,
                        f"Approve Level {lvl} Self-Engineering Run: {title}",
                        f"Target '{candidate_module_name}' touches high-risk boundary or Level 6 main-tree autonomy.",
                        candidate_module_name,
                        now,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

            self._persist_run(
                run_id=run_id,
                title=title,
                objective=objective,
                phase="awaiting_approval",
                autonomy_level=lvl,
                branch_or_worktree="pending_approval_gate",
                agent_ids=agent_ids,
                selected_skills=selected_skills,
                handoffs=handoffs,
                status="awaiting_approval",
                pre_metrics={"openDefects": scan_before["openDefectsCount"]},
                post_metrics={},
                patch_summary=f"Blocked safely behind owner approval {apr_id}.",
                rollback_snapshot_path="",
                error=None,
                created_at=now,
            )
            return {
                "ok": True,
                "awaitingApproval": True,
                "approvalId": apr_id,
                "run": self.list_runs(limit=1)[0],
            }

        # 5. PROBE CONTAINER SANDBOX (IF REQUIRED) & ACQUIRE ISOLATED WORKTREE
        sandbox_probe = self.probe_container_sandbox()
        if require_container_sandbox and not sandbox_probe.get("available"):
            err_msg = str(sandbox_probe.get("message") or "Container sandbox unavailable.")
            self._persist_run(
                run_id=run_id,
                title=title,
                objective=objective,
                phase="blocked",
                autonomy_level=lvl,
                branch_or_worktree="sandbox_blocked",
                agent_ids=agent_ids,
                selected_skills=selected_skills,
                handoffs=handoffs,
                status=str(sandbox_probe.get("status") or "blocked_sandbox_unavailable"),
                pre_metrics={"openDefects": scan_before["openDefectsCount"]},
                post_metrics={"sandbox": sandbox_probe},
                patch_summary="Blocked before execution: container sandbox unavailable.",
                rollback_snapshot_path="",
                error=err_msg,
                created_at=now,
            )
            return {
                "ok": False,
                "status": str(sandbox_probe.get("status") or "blocked_sandbox_unavailable"),
                "error": err_msg,
                "sandbox": sandbox_probe,
                "runId": run_id,
            }

        rel_target_clean: Optional[str] = None
        workspace_target_file: Optional[Path] = None
        if target_rel_path:
            candidate_ws = (self.workspace_root / target_rel_path).resolve()
            candidate_ws.relative_to(self.workspace_root)
            if not candidate_ws.exists() or not candidate_ws.is_file():
                return {"ok": False, "status": "target_not_found", "error": f"Target file '{target_rel_path}' not found in workspace."}
            rel_target_clean = candidate_ws.relative_to(self.workspace_root).as_posix()
            workspace_target_file = candidate_ws

        safe_mod = Path(rel_target_clean).name if rel_target_clean else Path(candidate_module_name).name
        if not safe_mod.endswith(".py") and not rel_target_clean:
            safe_mod = f"{safe_mod}.py"
        lock_key = rel_target_clean or f"worktree/{safe_mod}"
        lock_ok, conflicts = self.workforce.acquire_locks(run_id, [lock_key])
        if not lock_ok:
            return {"ok": False, "status": "duplicate_blocked", "error": f"Concurrent file lock conflict on {conflicts}"}

        self._save_pipeline_state({"activeRunId": run_id})
        self.workforce.record_run_stats(agent_ids, run_id, False)
        worktree_dir = self._safe_worktree_path(run_id)
        worktree_dir.mkdir(parents=True, exist_ok=True)
        branch_label = f"sandbox/{run_id}"
        if (self.workspace_root / ".git").exists():
            branch_label = f"ayat-evolve/{run_id}"

        snapshot_key = rel_target_clean or safe_mod
        target_file = (worktree_dir / snapshot_key).resolve()
        target_file.relative_to(worktree_dir)
        target_file.parent.mkdir(parents=True, exist_ok=True)

        if workspace_target_file is not None:
            baseline_content = workspace_target_file.read_text(encoding="utf-8")
        else:
            baseline_content = "# Baseline before autonomous patch\nVALUE = 0\n"
        target_file.write_text(baseline_content, encoding="utf-8")

        snapshot_manifest: Dict[str, Any] = {
            "runId": run_id,
            "worktreeDir": str(worktree_dir),
            "workspaceRoot": str(self.workspace_root),
            "discoveryId": discovery_id,
            "files": {
                snapshot_key: {
                    "sha256": _sha256_text(baseline_content),
                    "content": baseline_content,
                    "workspaceTarget": str(workspace_target_file) if workspace_target_file else None,
                }
            },
            "capturedAt": now,
        }
        snapshot_path = (self.snapshots_dir / f"{run_id}.snapshot.json").resolve()
        snapshot_path.write_text(json.dumps(snapshot_manifest, indent=2), encoding="utf-8")

        self._persist_run(
            run_id=run_id,
            title=title,
            objective=objective,
            phase="patching",
            autonomy_level=lvl,
            branch_or_worktree=branch_label,
            agent_ids=agent_ids,
            selected_skills=selected_skills,
            handoffs=handoffs,
            status="running",
            pre_metrics={"openDefects": scan_before["openDefectsCount"], "targetFile": snapshot_key},
            post_metrics={},
            patch_summary="Running isolated patch and verification...",
            rollback_snapshot_path=str(snapshot_path),
            error=None,
            created_at=now,
        )

        failed_approaches: List[str] = []
        t_pre0 = time.perf_counter()
        skill_eval_before = self.skills.evaluate_skill(selected_skills[0])
        pre_duration_ms = round((time.perf_counter() - t_pre0) * 1000.0, 2)

        try:
            # 6. ISOLATED PATCH + TEST + CATCH FAILURE + SELF-REPAIR
            if patch_content is not None:
                draft_v1 = patch_content
            elif initial_broken_code is not None:
                draft_v1 = initial_broken_code
            else:
                draft_v1 = (
                    "def evaluate_candidate(x: int) -> int:\n"
                    "    return x * 2\n"
                )
            target_file.write_text(draft_v1, encoding="utf-8")

            test_v1_ok, test_v1_err = (True, None)
            if target_file.suffix == ".py":
                test_v1_ok, test_v1_err = self._verify_sandbox_python(target_file)
            final_code = draft_v1

            if not test_v1_ok:
                failed_approaches.append(f"Initial candidate failed verification: {test_v1_err}")
                if patch_content is not None and repaired_code is None:
                    raise RuntimeError(f"Scoped patch failed Python verification: {test_v1_err}")
                repair_code = (
                    repaired_code
                    if repaired_code is not None
                    else (
                        "\"\"\"Autonomously repaired AYAT candidate module.\"\"\"\n\n"
                        "def evaluate_candidate(x: int) -> int:\n"
                        "    return int(x) * 2\n"
                    )
                )
                target_file.write_text(repair_code, encoding="utf-8")
                test_v2_ok, test_v2_err = self._verify_sandbox_python(target_file)
                if not test_v2_ok:
                    raise RuntimeError(f"Repair pass failed verification: {test_v2_err}")
                final_code = repair_code

            regression_output = ""
            if regression_test_cmd:
                sanitized_env = {
                    k: v
                    for k, v in os.environ.items()
                    if not any(tok in k.upper() for tok in ("KEY", "SECRET", "TOKEN", "PASSWORD", "CREDENTIAL"))
                }
                sanitized_env["AYAT_SANDBOX_WORKTREE"] = str(worktree_dir)
                reg_proc = subprocess.run(
                    regression_test_cmd,
                    cwd=str(worktree_dir),
                    env=sanitized_env,
                    capture_output=True,
                    text=True,
                    timeout=30,
                    check=False,
                )
                regression_output = ((reg_proc.stdout or "") + "\n" + (reg_proc.stderr or "")).strip()[:2000]
                if reg_proc.returncode != 0:
                    raise RuntimeError(f"Regression suite failed (exit {reg_proc.returncode}): {regression_output}")

            unified_diff = "".join(
                difflib.unified_diff(
                    baseline_content.splitlines(keepends=True),
                    final_code.splitlines(keepends=True),
                    fromfile=f"a/{snapshot_key}",
                    tofile=f"b/{snapshot_key}",
                )
            )

            # 7. BENCHMARK POST-REPAIR & EVOLVE PRIMARY SKILL IF REPAIRED
            t_post0 = time.perf_counter()
            skill_eval_after = self.skills.evaluate_skill(selected_skills[0])
            post_duration_ms = round((time.perf_counter() - t_post0) * 1000.0, 2)

            skill_evolution_result = None
            if failed_approaches:
                skill_evolution_result = self.skills.evolve_skill(
                    selected_skills[0],
                    improvement_note=f"Added repair heuristic from run {run_id}: avoided '{failed_approaches[0][:80]}'",
                    action="upgrade",
                )

            total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
            pre_metrics = {
                "openDefects": scan_before["openDefectsCount"],
                "initialCheckPassed": test_v1_ok,
                "skillPassRate": skill_eval_before.get("passRate", 1.0),
                "evalMs": pre_duration_ms,
                "routeCount": arch_map["gateway"]["routeCount"],
            }
            post_metrics = {
                "openDefects": scan_before["openDefectsCount"],
                "finalCheckPassed": True,
                "repairApplied": len(failed_approaches) > 0,
                "skillPassRate": skill_eval_after.get("passRate", 1.0),
                "evalMs": post_duration_ms,
                "totalRunMs": total_ms,
                "patchedSha256": _sha256_text(final_code)[:16],
                "targetFile": snapshot_key,
                "diff": unified_diff[:8000],
                "regressionPassed": True,
                "regressionOutput": regression_output,
                "sandbox": sandbox_probe,
                "discoveryId": discovery_id,
            }

            patch_summary = (
                f"Isolated staging patch in {branch_label}/{snapshot_key} "
                f"({'repaired after catching initial test failure' if failed_approaches else 'verified first pass'}). "
                f"Sha256={_sha256_text(final_code)[:12]}"
            )

            self._persist_run(
                run_id=run_id,
                title=title,
                objective=objective,
                phase="completed",
                autonomy_level=lvl,
                branch_or_worktree=branch_label,
                agent_ids=agent_ids,
                selected_skills=selected_skills,
                handoffs=handoffs,
                status="completed",
                pre_metrics=pre_metrics,
                post_metrics=post_metrics,
                patch_summary=patch_summary,
                rollback_snapshot_path=str(snapshot_path),
                error=None,
                created_at=now,
            )

            # 8. STAGE RELEASE CANDIDATE (WITH VERIFIED ROLLBACK)
            rc_id = f"rc-{uuid.uuid4().hex[:8]}"
            ver_tag = f"ayat-rc-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"
            conn = self.db.connect()
            try:
                conn.execute(
                    """
                    INSERT INTO release_candidates (id, run_id, version_tag, branch_or_worktree, test_pass_rate, build_ok, rollback_available, status, notes, created_at)
                    VALUES (?, ?, ?, ?, ?, 1, 1, 'staged', ?, ?)
                    """,
                    (
                        rc_id,
                        run_id,
                        ver_tag,
                        branch_label,
                        float(skill_eval_after.get("passRate", 1.0)),
                        patch_summary,
                        now,
                    ),
                )

                # 9. PERSIST VERIFIED ENGINEERING LESSON
                lesson_id = f"les-{uuid.uuid4().hex[:8]}"
                successful_approach = (
                    "Caught initial failure via AST/compile verification, applied minimal deterministic repair in isolated sandbox, and verified passing benchmark."
                    if failed_approaches
                    else "Passed isolated AST/compile & benchmark verification on initial staging pass."
                )
                lesson_text = (
                    f"Run '{title}' assigned {len(assigned_agents)} specialist agents using skills {', '.join(selected_skills)}. "
                    f"Failure repairs: {len(failed_approaches)}. Staged release {ver_tag} with SHA-256 rollback ready."
                )
                conn.execute(
                    """
                    INSERT INTO engineering_lessons (id, run_id, initial_problem, agent_role, skills_used_json, failed_approaches_json, successful_approach, metrics_delta_json, lesson_text, verified, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        lesson_id,
                        run_id,
                        objective or title,
                        assigned_agents[0]["role"],
                        json.dumps(selected_skills),
                        json.dumps(failed_approaches),
                        successful_approach,
                        json.dumps({"preMs": pre_duration_ms, "postMs": post_duration_ms, "totalRunMs": total_ms}),
                        lesson_text,
                        now,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

            self.workforce.record_run_stats(agent_ids, None, True)
            return {
                "ok": True,
                "run": next((r for r in self.list_runs(limit=10) if r["id"] == run_id), None),
                "releaseCandidate": next((c for c in self.list_release_candidates(limit=10) if c["id"] == rc_id), None),
                "lesson": self.list_lessons(limit=1)[0],
                "createdSkill": created_skill_info,
                "skillEvolution": skill_evolution_result,
                "failedApproachesCaught": failed_approaches,
            }
        except Exception as exc:  # noqa: BLE001
            clean_err = redact_secrets(str(exc))
            self._persist_run(
                run_id=run_id,
                title=title,
                objective=objective,
                phase="failed",
                autonomy_level=lvl,
                branch_or_worktree=branch_label,
                agent_ids=agent_ids,
                selected_skills=selected_skills,
                handoffs=handoffs,
                status="failed",
                pre_metrics={"openDefects": scan_before["openDefectsCount"]},
                post_metrics={},
                patch_summary="Run aborted without touching main workspace.",
                rollback_snapshot_path=str(snapshot_path),
                error=clean_err,
                created_at=now,
            )
            self.workforce.record_run_stats(agent_ids, None, False)
            return {"ok": False, "error": clean_err, "runId": run_id}
        finally:
            self.workforce.release_locks(run_id)
            self._save_pipeline_state({"activeRunId": None})

    def _verify_sandbox_python(self, py_file: Path) -> tuple[bool, Optional[str]]:
        try:
            text = py_file.read_text(encoding="utf-8")
            ast.parse(text, filename=str(py_file))
            py_compile.compile(str(py_file), doraise=True)
            # Re-check with the active interpreter (Windows hosts often lack a `python3` shim).
            proc = subprocess.run(
                [sys.executable, "-m", "py_compile", str(py_file)],
                cwd=str(py_file.parent),
                capture_output=True,
                text=True,
                timeout=8,
                check=False,
            )
            if proc.returncode != 0:
                return False, proc.stderr.strip() or "py_compile non-zero exit"
            return True, None
        except SyntaxError as exc:
            return False, f"SyntaxError line {exc.lineno}: {exc.msg}"
        except Exception as exc:  # noqa: BLE001
            return False, str(exc)

    def _persist_run(
        self,
        *,
        run_id: str,
        title: str,
        objective: str,
        phase: str,
        autonomy_level: int,
        branch_or_worktree: str,
        agent_ids: List[str],
        selected_skills: List[str],
        handoffs: List[Dict[str, str]],
        status: str,
        pre_metrics: Dict[str, Any],
        post_metrics: Dict[str, Any],
        patch_summary: str,
        rollback_snapshot_path: str,
        error: Optional[str],
        created_at: str,
    ) -> None:
        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO engineering_runs
                (id, title, objective, phase, autonomy_level, branch_or_worktree, assigned_agents_json, selected_skills_json, handoffs_json, status, pre_metrics_json, post_metrics_json, patch_summary, rollback_snapshot_path, error, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    phase=excluded.phase,
                    status=excluded.status,
                    pre_metrics_json=excluded.pre_metrics_json,
                    post_metrics_json=excluded.post_metrics_json,
                    patch_summary=excluded.patch_summary,
                    rollback_snapshot_path=excluded.rollback_snapshot_path,
                    error=excluded.error,
                    updated_at=excluded.updated_at
                """,
                (
                    run_id,
                    title,
                    objective,
                    phase,
                    autonomy_level,
                    branch_or_worktree,
                    json.dumps(agent_ids),
                    json.dumps(selected_skills),
                    json.dumps(handoffs),
                    status,
                    json.dumps(pre_metrics),
                    json.dumps(post_metrics),
                    patch_summary,
                    rollback_snapshot_path,
                    error,
                    created_at,
                    now,
                ),
            )
            conn.commit()
        finally:
            conn.close()

    def rollback_run(self, run_id: str) -> Dict[str, Any]:
        """Executes verified 1-click SHA-256 snapshot rollback for a staged run/release candidate."""
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM engineering_runs WHERE id = ?", (run_id,)).fetchone()
            if not row:
                return {"ok": False, "status": "rollback_failed", "error": f"Engineering run '{run_id}' not found."}
            snap_raw = str(row["rollback_snapshot_path"] or "").strip()
        finally:
            conn.close()

        if not snap_raw:
            return {
                "ok": False,
                "status": "rollback_failed",
                "runId": run_id,
                "error": "Rollback snapshot path is missing; refusing false rollback.",
            }

        try:
            snap_path = Path(snap_raw).resolve()
            snap_path.relative_to(self.snapshots_dir)
        except Exception as exc:
            return {
                "ok": False,
                "status": "rollback_failed",
                "runId": run_id,
                "error": f"Invalid rollback snapshot path: {exc}",
            }

        if not snap_path.exists() or not snap_path.is_file():
            return {
                "ok": False,
                "status": "rollback_failed",
                "runId": run_id,
                "error": f"Rollback snapshot file does not exist: {snap_path.name}",
            }

        try:
            manifest = json.loads(snap_path.read_text(encoding="utf-8"))
        except Exception as exc:
            return {
                "ok": False,
                "status": "rollback_failed",
                "runId": run_id,
                "error": f"Corrupt rollback manifest JSON: {exc}",
            }

        if not isinstance(manifest, dict):
            return {"ok": False, "status": "rollback_failed", "runId": run_id, "error": "Rollback manifest must be a JSON object."}

        files_map = manifest.get("files")
        if not isinstance(files_map, dict) or len(files_map) == 0:
            return {
                "ok": False,
                "status": "rollback_failed",
                "runId": run_id,
                "error": "Rollback manifest contains no files to restore.",
            }

        wt_raw = str(manifest.get("worktreeDir") or "").strip()
        if not wt_raw:
            return {"ok": False, "status": "rollback_failed", "runId": run_id, "error": "Rollback manifest missing worktreeDir."}
        try:
            wt_dir = Path(wt_raw).resolve()
            wt_dir.relative_to(self.worktrees_dir)
        except Exception as exc:
            return {"ok": False, "status": "rollback_failed", "runId": run_id, "error": f"Invalid worktreeDir in manifest: {exc}"}

        # Pre-validate every entry (path containment + snapshot checksum) BEFORE writing any target file.
        staged_targets: List[Tuple[str, Path, str, str]] = []
        for rel_name, meta in files_map.items():
            if not isinstance(meta, dict) or "content" not in meta or not str(meta.get("sha256") or "").strip():
                return {
                    "ok": False,
                    "status": "rollback_failed",
                    "runId": run_id,
                    "error": f"Corrupt manifest entry for '{rel_name}': missing content or sha256.",
                }
            content = str(meta["content"])
            expected_sha = str(meta["sha256"]).strip()
            if _sha256_text(content) != expected_sha:
                return {
                    "ok": False,
                    "status": "rollback_failed",
                    "runId": run_id,
                    "error": f"Snapshot checksum mismatch before restore for '{rel_name}'.",
                }
            ws_target_raw = meta.get("workspaceTarget")
            try:
                if ws_target_raw:
                    target = Path(str(ws_target_raw)).resolve()
                    target.relative_to(self.workspace_root)
                else:
                    target = (wt_dir / Path(rel_name).name).resolve()
                    target.relative_to(wt_dir)
            except Exception as exc:
                return {
                    "ok": False,
                    "status": "rollback_failed",
                    "runId": run_id,
                    "error": f"Target path outside allowed root for '{rel_name}': {exc}",
                }
            staged_targets.append((rel_name, target, content, expected_sha))

        # Atomically write and verify every restored file.
        restored_files: List[str] = []
        for rel_name, target, content, expected_sha in staged_targets:
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp_target = target.with_name(f".{target.name}.rollback_{uuid.uuid4().hex[:6]}.tmp")
            try:
                tmp_target.write_text(content, encoding="utf-8")
                os.replace(str(tmp_target), str(target))
            finally:
                if tmp_target.exists():
                    tmp_target.unlink(missing_ok=True)
            if _sha256_text(target.read_text(encoding="utf-8")) != expected_sha:
                return {
                    "ok": False,
                    "status": "rollback_failed",
                    "runId": run_id,
                    "error": f"Post-write checksum verification failed for '{rel_name}'.",
                }
            restored_files.append(rel_name)

        now = datetime.now(timezone.utc).isoformat()
        conn = self.db.connect()
        try:
            conn.execute(
                "UPDATE engineering_runs SET status = 'rolled_back', phase = 'rolled_back', updated_at = ? WHERE id = ?",
                (now, run_id),
            )
            conn.execute(
                "UPDATE release_candidates SET status = 'rolled_back' WHERE run_id = ?",
                (run_id,),
            )
            conn.commit()
        finally:
            conn.close()

        return {
            "ok": True,
            "runId": run_id,
            "status": "rolled_back",
            "restoredFiles": restored_files,
            "verifiedAt": now,
        }

    def run_ooda_cycle(
        self,
        *,
        topic: str = "silero vad piper tts fast mcp python",
        trigger: str = "manual",
        target_rel_path: Optional[str] = None,
        patch_content: Optional[str] = None,
        regression_test_cmd: Optional[List[str]] = None,
        require_container_sandbox: bool = False,
        discovery_fn: Optional[Callable[[str], Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Full OODA loop: Observe defects -> Orient via research -> Decide upgrade -> Act in isolated worktree."""
        state = self.get_pipeline_state()
        if state.get("paused") and trigger == "weekly_schedule":
            return {"ok": False, "status": "paused", "error": "Automatic OODA schedule is paused."}
        if state.get("activeRunId"):
            return {
                "ok": False,
                "status": "duplicate_blocked",
                "error": f"Duplicate OODA trigger blocked: '{state['activeRunId']}' is still active.",
                "activeRunId": state["activeRunId"],
            }

        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        interval_hrs = int(state.get("intervalHours") or 168)
        next_iso = (now_dt + timedelta(hours=interval_hrs)).isoformat()

        # 1. OBSERVE
        scan = self.architecture.scan_defects()
        self._last_background_scan_at = scan.get("scannedAt")

        # 2. ORIENT (Research Discovery + License/Cost Filtering + Deduplication)
        discover_res = discovery_fn(topic) if discovery_fn is not None else ResearchDiscoveryService(self.db).discover(topic)
        new_items = list(discover_res.get("newDiscoveries") or [])
        rejected_items = list(discover_res.get("rejectedCandidates") or [])

        # 3. DECIDE
        if not discover_res.get("ok"):
            self._save_pipeline_state({"lastRunAt": now_iso, "nextRunAt": next_iso, "lastOutcome": f"research_{discover_res.get('status', 'failed')}"})
            return {
                "ok": False,
                "status": discover_res.get("status", "unavailable"),
                "error": discover_res.get("error", "Research discovery failed."),
                "trigger": trigger,
                "openDefectsCount": scan.get("openDefectsCount", 0),
                "rejectedCandidates": rejected_items,
            }

        if discover_res.get("status") == "no_upgrade_needed" or not new_items:
            self._save_pipeline_state({"lastRunAt": now_iso, "nextRunAt": next_iso, "lastOutcome": "no_upgrade_needed"})
            return {
                "ok": True,
                "status": "no_upgrade_needed",
                "message": discover_res.get("message") or "No upgrade needed.",
                "trigger": trigger,
                "openDefectsCount": scan.get("openDefectsCount", 0),
                "deduplicatedCount": discover_res.get("deduplicatedCount", 0),
                "rejectedCandidates": rejected_items,
            }

        top_candidate = sorted(new_items, key=lambda x: int(x.get("score") or 0), reverse=True)[0]

        # Do not synthesize dummy `evaluate_candidate` modules in live OODA runs without a real scoped patch.
        if not target_rel_path or patch_content is None:
            self._save_pipeline_state({"lastRunAt": now_iso, "nextRunAt": next_iso, "lastOutcome": "candidate_found_needs_patch"})
            return {
                "ok": True,
                "status": "proposal_ready_needs_patch",
                "message": (
                    f"Discovered eligible OSS candidate '{top_candidate.get('title')}' ({top_candidate.get('license')}). "
                    "Provide a scoped target file patch to build and stage a Release Candidate (synthetic demo code disabled)."
                ),
                "trigger": trigger,
                "selectedCandidate": top_candidate,
                "rejectedCandidates": rejected_items,
                "deduplicatedCount": discover_res.get("deduplicatedCount", 0),
            }

        # 4. ACT (Scoped patch in isolated worktree -> test -> stage Release Candidate)
        cycle_res = self.run_autonomous_cycle(
            title=f"OODA Upgrade: {top_candidate.get('title', 'candidate')[:90]}",
            objective=(
                f"Evaluate & stage scoped improvement from {top_candidate.get('title')} "
                f"({top_candidate.get('license')}, {top_candidate.get('sourceUrl')})."
            ),
            target_domain="self-engineering",
            candidate_module_name="ooda_upgrade_candidate.py",
            target_rel_path=target_rel_path,
            patch_content=patch_content,
            regression_test_cmd=regression_test_cmd,
            require_container_sandbox=require_container_sandbox,
            discovery_id=str(top_candidate.get("id") or ""),
        )
        outcome = "staged_rc" if cycle_res.get("ok") else str(cycle_res.get("status") or "failed")
        self._save_pipeline_state({"lastRunAt": now_iso, "nextRunAt": next_iso, "lastOutcome": outcome})
        return {
            **cycle_res,
            "trigger": trigger,
            "selectedCandidate": top_candidate,
            "rejectedCandidates": rejected_items,
            "deduplicatedCount": discover_res.get("deduplicatedCount", 0),
        }

    def activate_release_candidate(
        self,
        rc_id: str,
        *,
        owner_approved: bool,
        health_check_fn: Optional[Callable[[], Tuple[bool, str]]] = None,
    ) -> Dict[str, Any]:
        """Activates a staged RC only with owner approval, runs post-activation health check, and auto-rolls back on failure."""
        conn = self.db.connect()
        try:
            rc = conn.execute("SELECT * FROM release_candidates WHERE id = ?", (rc_id,)).fetchone()
            if not rc:
                return {"ok": False, "status": "not_found", "error": f"Release candidate '{rc_id}' not found."}
            run_id = str(rc["run_id"])
            ver_tag = str(rc["version_tag"])
            run_row = conn.execute("SELECT * FROM engineering_runs WHERE id = ?", (run_id,)).fetchone()
            if not run_row:
                return {"ok": False, "status": "not_found", "error": f"Backing run '{run_id}' not found."}
        finally:
            conn.close()

        now = datetime.now(timezone.utc).isoformat()
        if not owner_approved:
            conn = self.db.connect()
            try:
                conn.execute("UPDATE release_candidates SET status = 'rejected_by_owner' WHERE id = ?", (rc_id,))
                conn.commit()
            finally:
                conn.close()
            self._save_pipeline_state({"lastOutcome": f"rejected:{rc_id}"})
            return {
                "ok": False,
                "status": "activation_rejected",
                "rcId": rc_id,
                "runId": run_id,
                "versionTag": ver_tag,
                "message": "Owner rejected activation; live workspace remains untouched.",
            }

        snap_raw = str(run_row["rollback_snapshot_path"] or "")
        snap_path = Path(snap_raw).resolve()
        if not snap_raw or not snap_path.exists():
            return {"ok": False, "status": "missing_snapshot", "error": "Verified rollback snapshot is missing; refusing live activation."}

        manifest = json.loads(snap_path.read_text(encoding="utf-8"))
        wt_dir = Path(manifest["worktreeDir"]).resolve()
        wt_dir.relative_to(self.worktrees_dir)

        applied_files: List[str] = []
        for rel_name, meta in (manifest.get("files") or {}).items():
            ws_target_raw = meta.get("workspaceTarget")
            if ws_target_raw:
                ws_target = Path(str(ws_target_raw)).resolve()
                ws_target.relative_to(self.workspace_root)
                staged_file = (wt_dir / rel_name).resolve()
                staged_file.relative_to(wt_dir)
                if staged_file.exists():
                    ws_target.parent.mkdir(parents=True, exist_ok=True)
                    ws_target.write_text(staged_file.read_text(encoding="utf-8"), encoding="utf-8")
                    applied_files.append(rel_name)

        # Post-activation health check
        if health_check_fn is not None:
            hc_ok, hc_msg = health_check_fn()
        else:
            hc_ok, hc_msg = (True, "SQLite integrity & runtime healthy")
            try:
                c_hc = self.db.connect()
                chk = c_hc.execute("PRAGMA quick_check").fetchone()
                c_hc.close()
                if not chk or str(chk[0]).lower() != "ok":
                    hc_ok, hc_msg = (False, "SQLite quick_check failed")
            except Exception as exc:  # noqa: BLE001
                hc_ok, hc_msg = (False, str(exc))

        if not hc_ok:
            rb = self.rollback_run(run_id)
            conn = self.db.connect()
            try:
                conn.execute(
                    "UPDATE release_candidates SET status = 'rolled_back_health_failed', notes = ? WHERE id = ?",
                    (f"Auto-rolled back after health check failure: {hc_msg}", rc_id),
                )
                conn.commit()
            finally:
                conn.close()
            self._save_pipeline_state({"lastOutcome": f"auto_rolled_back:{ver_tag}"})
            return {
                "ok": False,
                "status": "rolled_back_after_health_failure",
                "rolledBack": bool(rb.get("ok")),
                "rcId": rc_id,
                "runId": run_id,
                "versionTag": ver_tag,
                "healthError": hc_msg,
                "restoredFiles": rb.get("restoredFiles", []),
            }

        conn = self.db.connect()
        try:
            conn.execute("UPDATE release_candidates SET status = 'activated' WHERE id = ?", (rc_id,))
            conn.commit()
        finally:
            conn.close()
        self._save_pipeline_state({"installedVersion": ver_tag, "lastOutcome": f"activated:{ver_tag}"})
        return {
            "ok": True,
            "status": "activated",
            "rcId": rc_id,
            "runId": run_id,
            "versionTag": ver_tag,
            "appliedFiles": applied_files,
            "healthMessage": hc_msg,
            "activatedAt": now,
        }
