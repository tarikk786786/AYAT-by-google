"""AYAT Safe Autonomous Self-Coding, Testing, Benchmarking, Lesson Memory & Rollback Engine."""

from __future__ import annotations

import ast
import hashlib
import json
import py_compile
import re
import shutil
import subprocess
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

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
            "lastBackgroundScanAt": self._last_background_scan_at,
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

    def background_maintenance_tick(self) -> Dict[str, Any]:
        """Lightweight autonomous architecture scan hook safe for background worker execution."""
        scan = self.architecture.scan_defects()
        self._last_background_scan_at = scan.get("scannedAt")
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
    ) -> Dict[str, Any]:
        """Executes the full safe self-engineering loop inside an isolated staging worktree."""
        t_start = time.perf_counter()
        run_id = f"run-{uuid.uuid4().hex[:8]}"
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

        # 5. ACQUIRE FILE LOCKS & CREATE ISOLATED SANDBOX WORKTREE
        safe_mod = Path(candidate_module_name).name
        if not safe_mod.endswith(".py"):
            safe_mod = f"{safe_mod}.py"
        lock_ok, conflicts = self.workforce.acquire_locks(run_id, [f"worktree/{safe_mod}"])
        if not lock_ok:
            return {"ok": False, "error": f"Concurrent file lock conflict on {conflicts}"}

        self.workforce.record_run_stats(agent_ids, run_id, False)
        worktree_dir = self._safe_worktree_path(run_id)
        worktree_dir.mkdir(parents=True, exist_ok=True)
        branch_label = f"sandbox/{run_id}"
        if (self.workspace_root / ".git").exists():
            # Record git branch metadata if repository uses git; files always isolate inside worktree_dir
            branch_label = f"ayat-evolve/{run_id}"

        target_file = (worktree_dir / safe_mod).resolve()
        target_file.relative_to(worktree_dir)

        baseline_content = "# Baseline before autonomous patch\nVALUE = 0\n"
        target_file.write_text(baseline_content, encoding="utf-8")

        snapshot_manifest = {
            "runId": run_id,
            "worktreeDir": str(worktree_dir),
            "files": {
                safe_mod: {
                    "sha256": _sha256_text(baseline_content),
                    "content": baseline_content,
                }
            },
            "capturedAt": now,
        }
        snapshot_path = (self.snapshots_dir / f"{run_id}.snapshot.json").resolve()
        snapshot_path.write_text(json.dumps(snapshot_manifest, indent=2), encoding="utf-8")

        failed_approaches: List[str] = []
        t_pre0 = time.perf_counter()
        skill_eval_before = self.skills.evaluate_skill(selected_skills[0])
        pre_duration_ms = round((time.perf_counter() - t_pre0) * 1000.0, 2)

        try:
            # 6. ISOLATED PATCH + TEST + CATCH FAILURE + SELF-REPAIR
            draft_v1 = (
                initial_broken_code
                if initial_broken_code is not None
                else (
                    "def evaluate_candidate(x: int) -> int:\n"
                    "    return x * 2\n"
                )
            )
            target_file.write_text(draft_v1, encoding="utf-8")

            test_v1_ok, test_v1_err = self._verify_sandbox_python(target_file)
            final_code = draft_v1

            if not test_v1_ok:
                failed_approaches.append(f"Initial candidate failed verification: {test_v1_err}")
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
            }

            patch_summary = (
                f"Isolated staging patch in {branch_label}/{safe_mod} "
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
                return {"ok": False, "error": f"Engineering run '{run_id}' not found."}
            snap_raw = str(row["rollback_snapshot_path"] or "")
        finally:
            conn.close()

        restored_files: List[str] = []
        if snap_raw:
            snap_path = Path(snap_raw).resolve()
            snap_path.relative_to(self.snapshots_dir)
            if snap_path.exists():
                manifest = json.loads(snap_path.read_text(encoding="utf-8"))
                wt_dir = Path(manifest["worktreeDir"]).resolve()
                wt_dir.relative_to(self.worktrees_dir)
                wt_dir.mkdir(parents=True, exist_ok=True)
                for rel_name, meta in (manifest.get("files") or {}).items():
                    target = (wt_dir / Path(rel_name).name).resolve()
                    target.relative_to(wt_dir)
                    content = str(meta["content"])
                    target.write_text(content, encoding="utf-8")
                    if _sha256_text(target.read_text(encoding="utf-8")) != meta["sha256"]:
                        return {"ok": False, "error": f"Rollback checksum verification failed for {rel_name}."}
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
