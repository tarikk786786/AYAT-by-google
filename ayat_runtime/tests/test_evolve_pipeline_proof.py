"""Proof tests for AYAT's OODA automatic research & upgrade pipeline."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ayat.brain.research_discovery import ResearchDiscoveryService
from ayat.db.database import AyatDatabase
from ayat.evolve.evolution_engine import AutonomousEvolutionEngine


class EvolvePipelineProofTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.workspace = self.root / "workspace"
        self.data_dir = self.root / "data"
        self.skills_dir = self.root / "skills"
        self.workspace.mkdir(parents=True, exist_ok=True)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.skills_dir.mkdir(parents=True, exist_ok=True)

        # Create a real target module inside the isolated test workspace
        self.target_rel = "ayat_mod/helper.py"
        target_path = self.workspace / self.target_rel
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_text("def greet(name: str) -> str:\n    return f'Hello {name}'\n", encoding="utf-8")

        self.db = AyatDatabase(self.data_dir / "ayat_test.db")
        self.engine = AutonomousEvolutionEngine(
            db=self.db,
            workspace_root=self.workspace,
            data_dir=self.data_dir,
            skills_root=self.skills_dir,
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _mock_discovery(self, topic: str) -> dict:
        return {
            "ok": True,
            "status": "completed",
            "topic": topic,
            "discoveredCount": 1,
            "deduplicatedCount": 1,
            "rejectedCandidates": [
                {
                    "id": "disc-gh-999",
                    "title": "paid/proprietary-sdk",
                    "sourceUrl": "https://github.com/paid/proprietary-sdk",
                    "license": "Proprietary",
                    "reason": "Unsupported or missing SPDX license: Proprietary",
                }
            ],
            "newDiscoveries": [
                {
                    "id": "disc-gh-101",
                    "title": "oss/fast-vad-helper",
                    "sourceUrl": "https://github.com/oss/fast-vad-helper",
                    "license": "MIT",
                    "score": 92,
                }
            ],
        }

    def test_01_discovery_dedup_and_no_upgrade_needed(self) -> None:
        svc = ResearchDiscoveryService(self.db)
        fake_gh = {
            "items": [
                {
                    "id": 101,
                    "full_name": "oss/fast-vad-helper",
                    "html_url": "https://github.com/oss/fast-vad-helper",
                    "license": {"spdx_id": "MIT"},
                    "description": "Free OSS VAD helper",
                    "stargazers_count": 500,
                    "archived": False,
                    "private": False,
                    "pushed_at": "2026-12-01T00:00:00Z",
                },
                {
                    "id": 102,
                    "full_name": "paid/commercial-tool",
                    "html_url": "https://github.com/paid/commercial-tool",
                    "license": {"spdx_id": "MIT"},
                    "description": "Requires commercial subscription and paid only API",
                    "stargazers_count": 900,
                    "archived": False,
                    "private": False,
                },
            ]
        }
        empty_hn = {"hits": []}
        with patch.object(svc, "_fetch_json", side_effect=[fake_gh, empty_hn]):
            first = svc.discover("vad helper")
        self.assertTrue(first["ok"])
        self.assertEqual(first["status"], "completed")
        self.assertEqual(first["discoveredCount"], 1)
        self.assertEqual(len(first["rejectedCandidates"]), 1)

        # Second run with same repo must deduplicate and return no_upgrade_needed
        with patch.object(svc, "_fetch_json", side_effect=[fake_gh, empty_hn]):
            second = svc.discover("vad helper")
        self.assertTrue(second["ok"])
        self.assertEqual(second["status"], "no_upgrade_needed")
        self.assertGreaterEqual(second["deduplicatedCount"], 1)

    def test_02_ooda_real_patch_to_staged_rc(self) -> None:
        patched = "def greet(name: str) -> str:\n    return f'Salaam {name}!'\n"
        res = self.engine.run_ooda_cycle(
            topic="hinglish greeting",
            trigger="manual",
            target_rel_path=self.target_rel,
            patch_content=patched,
            regression_test_cmd=[sys.executable, "-c", "import ayat_mod.helper as h; assert 'Salaam' in h.greet('Tarik')"],
            discovery_fn=self._mock_discovery,
        )
        self.assertTrue(res["ok"], res)
        self.assertIn("releaseCandidate", res)
        self.assertEqual(res["releaseCandidate"]["status"], "staged")
        self.assertIn("Salaam", res["run"]["postMetrics"]["diff"])
        # Live workspace file remains untouched until owner-approved activation
        self.assertIn("Hello", (self.workspace / self.target_rel).read_text(encoding="utf-8"))

    def test_03_duplicate_trigger_blocked(self) -> None:
        self.engine._save_pipeline_state({"activeRunId": "run-deadbeef"})
        dup = self.engine.run_ooda_cycle(topic="dup", discovery_fn=self._mock_discovery)
        self.assertFalse(dup["ok"])
        self.assertEqual(dup["status"], "duplicate_blocked")
        self.engine._save_pipeline_state({"activeRunId": None})

    def test_04_restart_recovery_during_active_run(self) -> None:
        self.engine._persist_run(
            run_id="run-crash123",
            title="Interrupted run",
            objective="Simulate process crash mid-run",
            phase="patching",
            autonomy_level=3,
            branch_or_worktree="sandbox/run-crash123",
            agent_ids=["orin"],
            selected_skills=["coding"],
            handoffs=[],
            status="running",
            pre_metrics={},
            post_metrics={},
            patch_summary="in progress",
            rollback_snapshot_path="",
            error=None,
            created_at="2026-12-15T00:00:00+00:00",
        )
        self.engine._save_pipeline_state({"activeRunId": "run-crash123"})
        # Re-instantiate engine (simulating runtime restart)
        restarted = AutonomousEvolutionEngine(
            db=self.db,
            workspace_root=self.workspace,
            data_dir=self.data_dir,
            skills_root=self.skills_dir,
        )
        runs = {r["id"]: r for r in restarted.list_runs(limit=10)}
        self.assertEqual(runs["run-crash123"]["status"], "interrupted_recoverable")
        self.assertIsNone(restarted.get_pipeline_state()["activeRunId"])

    def test_05_unavailable_sandbox_reported_honestly(self) -> None:
        with patch.object(
            self.engine,
            "probe_container_sandbox",
            return_value={
                "available": False,
                "engine": None,
                "status": "blocked_sandbox_unavailable",
                "message": "No Docker or Podman daemon answered; container sandbox unavailable.",
            },
        ):
            res = self.engine.run_ooda_cycle(
                topic="sandbox check",
                target_rel_path=self.target_rel,
                patch_content="def greet(name: str) -> str:\n    return name\n",
                require_container_sandbox=True,
                discovery_fn=self._mock_discovery,
            )
        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "blocked_sandbox_unavailable")
        self.assertEqual(len(self.engine.list_release_candidates()), 0)

    def test_06_failed_regression_blocks_rc(self) -> None:
        res = self.engine.run_ooda_cycle(
            topic="bad patch",
            target_rel_path=self.target_rel,
            patch_content="def greet(name: str) -> str:\n    return 'broken'\n",
            regression_test_cmd=[sys.executable, "-c", "raise SystemExit(1)"],
            discovery_fn=self._mock_discovery,
        )
        self.assertFalse(res["ok"])
        self.assertEqual(len(self.engine.list_release_candidates()), 0)

    def test_07_rejected_activation_and_auto_rollback_preserving_data(self) -> None:
        # Seed user memory + pending task to verify preservation across rollback
        conn = self.db.connect()
        try:
            conn.execute(
                "INSERT INTO tasks (id, title, objective, state, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)",
                ("tsk-preserve1", "User pending task", "Stay intact", "2026-12-15T00:00:00Z", "2026-12-15T00:00:00Z"),
            )
            conn.execute(
                "INSERT INTO memories (id, category, summary, provenance, scope, created_at, updated_at) VALUES (?, 'preference', ?, 'test_seed', 'personal', ?, ?)",
                ("mem-preserve1", "User prefers Hinglish greeting", "2026-12-15T00:00:00Z", "2026-12-15T00:00:00Z"),
            )
            conn.commit()
        finally:
            conn.close()

        patched = "def greet(name: str) -> str:\n    return f'Adab {name}!'\n"
        res = self.engine.run_ooda_cycle(
            topic="activation test",
            target_rel_path=self.target_rel,
            patch_content=patched,
            discovery_fn=self._mock_discovery,
        )
        self.assertTrue(res["ok"])
        rc_id = res["releaseCandidate"]["id"]

        # 7a. Rejected activation leaves live file untouched
        rej = self.engine.activate_release_candidate(rc_id, owner_approved=False)
        self.assertFalse(rej["ok"])
        self.assertEqual(rej["status"], "activation_rejected")
        self.assertIn("Hello", (self.workspace / self.target_rel).read_text(encoding="utf-8"))

        # 7b. Approved activation followed by failing post-activation health check triggers auto-rollback
        rb = self.engine.activate_release_candidate(
            rc_id,
            owner_approved=True,
            health_check_fn=lambda: (False, "Simulated post-activation probe timeout"),
        )
        self.assertFalse(rb["ok"])
        self.assertTrue(rb["rolledBack"])
        self.assertEqual(rb["status"], "rolled_back_after_health_failure")
        # Live file restored to original baseline!
        self.assertIn("Hello", (self.workspace / self.target_rel).read_text(encoding="utf-8"))

        # Verify SQLite memory & pending task preserved
        conn = self.db.connect()
        try:
            task = conn.execute("SELECT state FROM tasks WHERE id = 'tsk-preserve1'").fetchone()
            mem = conn.execute("SELECT summary FROM memories WHERE id = 'mem-preserve1'").fetchone()
            self.assertEqual(task["state"], "pending")
            self.assertEqual(mem["summary"], "User prefers Hinglish greeting")
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
