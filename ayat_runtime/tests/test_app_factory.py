"""Regression tests for AYAT factory, foundry, sandbox gate and mission recorder."""
from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from ayat.db.database import AyatDatabase
from ayat.evolve.app_factory import FactoryProposalRegistry


class FactoryProposalRegistryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ayat_factory_test_"))
        self.db = AyatDatabase(self.root / "ayat.sqlite3")
        self.factory = FactoryProposalRegistry(self.db)

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def payload(self):
        return {
            "kind": "application",
            "title": "Project Monitor",
            "objective": "Create a read-only dashboard for authorised GitHub project status.",
            "summary": "Track commits, checks and open issues.",
            "category": "developer_tools",
            "requirements": ["Show repository status", "Show latest CI result"],
            "dependencies": ["react", "typescript"],
            "requestedPermissions": ["read_only", "network_access"],
        }

    def test_create_and_persist_proposal_without_execution(self) -> None:
        created = self.factory.create_proposal(self.payload())
        proposal = created["proposal"]
        self.assertEqual(proposal["status"], "proposed")
        self.assertFalse(proposal["executionAllowed"])
        self.assertEqual(proposal["executionStatus"], "not_started")
        self.assertEqual(self.factory.get_proposal(proposal["id"])["title"], "Project Monitor")
        # Survives reopen
        factory2 = FactoryProposalRegistry(AyatDatabase(self.root / "ayat.sqlite3"))
        self.assertEqual(factory2.get_proposal(proposal["id"])["id"], proposal["id"])

    def test_rejects_unknown_kind_and_unsafe_permission(self) -> None:
        bad_kind = self.payload()
        bad_kind["kind"] = "daemon"
        with self.assertRaises(ValueError):
            self.factory.create_proposal(bad_kind)
        bad_permission = self.payload()
        bad_permission["requestedPermissions"] = ["root_access"]
        with self.assertRaises(ValueError):
            self.factory.create_proposal(bad_permission)

    def test_rejects_secret_like_fields(self) -> None:
        bad = self.payload()
        bad["summary"] = "use sk-abcdefghijklmnopqrstuvwxyz012345"
        with self.assertRaises(ValueError):
            self.factory.create_proposal(bad)

    def test_approval_only_authorises_future_isolated_build_not_execution(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        decided = self.factory.decide(proposal["id"], "approve_for_isolated_build", "Reviewed scope")
        self.assertTrue(decided["ok"])
        self.assertEqual(decided["proposal"]["status"], "approved")
        self.assertFalse(decided["proposal"]["executionAllowed"])
        self.assertEqual(decided["proposal"]["executionStatus"], "awaiting_isolated_builder")

    def test_rejects_duplicate_decision_and_unknown_proposal(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.assertTrue(self.factory.decide(proposal["id"], "reject")["ok"])
        self.assertEqual(self.factory.decide(proposal["id"], "approve_for_isolated_build")["status"], "conflict")
        self.assertEqual(self.factory.decide("fab-000000000000", "reject")["status"], "not_found")

    def test_list_filter_search_and_bounds(self) -> None:
        one = self.factory.create_proposal(self.payload())["proposal"]
        two_payload = self.payload()
        two_payload["kind"] = "capability"
        two_payload["title"] = "CSV Import Capability"
        two = self.factory.create_proposal(two_payload)["proposal"]
        self.factory.decide(one["id"], "reject")
        pending = self.factory.list_proposals(status="proposed", limit=500)
        self.assertEqual(pending["count"], 1)
        self.assertEqual(pending["proposals"][0]["id"], two["id"])
        searched = self.factory.list_proposals(query="csv", kind="capability")
        self.assertEqual(searched["count"], 1)

    def test_sandbox_unavailable_blocks_build_without_host_execution(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.factory.decide(proposal["id"], "approve_for_isolated_build")
        with mock.patch("ayat.evolve.app_factory.shutil.which", return_value=None):
            result = self.factory.start_build(proposal["id"])
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], "blocked_sandbox_unavailable")
        self.assertEqual(result["proposal"]["status"], "blocked")
        self.assertFalse(result["proposal"]["executionAllowed"])
        self.assertEqual(result["proposal"]["executionStatus"], "blocked_sandbox_unavailable")
        verification = result["verification"]
        self.assertFalse(verification["releaseApproved"])
        blocked_steps = [s for s in verification["steps"] if s["status"] == "blocked"]
        self.assertGreaterEqual(len(blocked_steps), 3)

    def test_network_allow_rejected_by_default(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.factory.decide(proposal["id"], "approve_for_isolated_build")
        result = self.factory.start_build(proposal["id"], allow_network=True)
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], "forbidden")

    def test_capability_manifest_never_live_until_verified(self) -> None:
        cap = self.factory.register_capability_manifest(
            {
                "name": "csv_import_tool",
                "description": "Import CSV rows into memory with owner approval.",
                "category": "native_python_tool",
                "license": "mit",
                "requiredPermissions": ["workspace_read"],
                "dependencies": ["fastapi"],
            }
        )["capability"]
        self.assertFalse(cap["live"])
        self.assertEqual(cap["activationStatus"], "inactive")
        activated = self.factory.set_capability_activation(cap["id"], True, "owner review note")
        self.assertTrue(activated["ok"])
        self.assertFalse(activated["capability"]["live"])
        self.assertFalse(activated["capability"]["toolRegistryLinked"])

    def test_action_contract_validation_and_mission_recorder(self) -> None:
        contract = self.factory.compile_action_contract(
            {
                "objective": "Inspect factory recovery proposals",
                "preconditions": ["owner authenticated"],
                "requiredCapabilities": ["factory.recovery"],
                "executionSteps": ["Load recovery insights", "Present to owner"],
                "permissionRequirements": ["read_only"],
                "verificationCriteria": ["recovery endpoint returns ok"],
                "expectedDeliverables": ["recovery report"],
                "resourceBudget": {"timeoutSec": 30, "maxRetries": 1},
            }
        )
        self.assertTrue(contract["ok"])
        self.assertTrue(contract["contract"]["validated"])
        self.assertFalse(contract["contract"]["dispatchAllowed"])
        missions = self.factory.list_missions()
        self.assertGreaterEqual(missions["count"], 1)
        recovery = self.factory.recovery_insights()
        self.assertTrue(recovery["ok"])

    def test_release_approval_required_before_activate(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.factory.decide(proposal["id"], "approve_for_isolated_build")
        with mock.patch("ayat.evolve.app_factory.shutil.which", return_value=None):
            self.factory.start_build(proposal["id"])
        # From blocked, release approve is allowed for owner documentation path
        approved = self.factory.approve_release(proposal["id"], "Accepted blocked status honestly")
        self.assertTrue(approved["ok"])
        self.assertTrue(approved["proposal"]["verification"]["releaseApproved"])
        activate = self.factory.set_lifecycle(proposal["id"], "activate")
        self.assertTrue(activate["ok"])
        self.assertEqual(activate["proposal"]["status"], "active")
        self.assertFalse(activate["proposal"]["executionAllowed"])

    def test_archive_restore_and_cancel_build_paths(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.factory.decide(proposal["id"], "approve_for_isolated_build")
        with mock.patch("ayat.evolve.app_factory.shutil.which", return_value="/usr/bin/docker"), mock.patch(
            "ayat.evolve.app_factory._probe_sandbox_engine", return_value=True
        ):
            reserved = self.factory.start_build(proposal["id"])
        self.assertTrue(reserved["ok"])
        self.assertEqual(reserved["proposal"]["status"], "building")
        cancelled = self.factory.cancel_build(proposal["id"])
        self.assertTrue(cancelled["ok"])
        self.assertEqual(cancelled["proposal"]["status"], "failed")
        archived = self.factory.set_lifecycle(proposal["id"], "archive")
        self.assertTrue(archived["ok"])
        restored = self.factory.set_lifecycle(proposal["id"], "restore")
        self.assertTrue(restored["ok"])
        self.assertEqual(restored["proposal"]["status"], "proposed")

    def test_docker_binary_without_daemon_blocks_build(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.factory.decide(proposal["id"], "approve_for_isolated_build")
        with mock.patch("ayat.evolve.app_factory.shutil.which", return_value=r"C:\Program Files\Docker\docker.exe"), mock.patch(
            "ayat.evolve.app_factory._probe_sandbox_engine", return_value=False
        ):
            result = self.factory.start_build(proposal["id"])
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], "blocked_sandbox_daemon_unreachable")
        self.assertEqual(result["proposal"]["status"], "blocked")
        self.assertFalse(result["proposal"]["executionAllowed"])
        self.assertEqual(result["sandbox"]["available"], False)
        self.assertEqual(result["sandbox"]["status"], "blocked_sandbox_daemon_unreachable")

    def test_isolated_build_and_release_keep_execution_disabled(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        blocked = self.factory.prepare_isolated_build(proposal["id"])
        self.assertFalse(blocked["ok"])
        self.factory.decide(proposal["id"], "approve_for_isolated_build", "Reviewed scope")
        prepared = self.factory.prepare_isolated_build(proposal["id"])
        self.assertTrue(prepared["ok"])
        self.assertEqual(prepared["proposal"]["status"], "isolated_build_prepared")
        self.assertFalse(prepared["proposal"]["executionAllowed"])
        workspace = Path(prepared["proposal"]["isolatedBuild"]["workspace"])
        self.assertTrue((workspace / "manifest.json").is_file())
        self.assertTrue((workspace / "sbom.json").is_file())
        self.assertFalse(json.loads((workspace / "manifest.json").read_text(encoding="utf-8"))["generatedCodeExecuted"])
        released = self.factory.decide_release(proposal["id"], "approve_release", "Owner reviewed preview")
        self.assertTrue(released["ok"])
        self.assertEqual(released["proposal"]["status"], "release_approved")
        self.assertFalse(released["proposal"]["executionAllowed"])
        self.assertEqual(released["proposal"]["executionStatus"], "awaiting_release_gate")


if __name__ == "__main__":
    unittest.main()
