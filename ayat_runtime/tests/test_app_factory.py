"""Regression tests for the safe AYAT factory proposal registry."""
from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path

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
        self.assertEqual(proposal["status"], "pending_review")
        self.assertFalse(proposal["executionAllowed"])
        self.assertEqual(proposal["executionStatus"], "not_started")
        self.assertEqual(self.factory.get_proposal(proposal["id"])["title"], "Project Monitor")

    def test_rejects_unknown_kind_and_unsafe_permission(self) -> None:
        bad_kind = self.payload()
        bad_kind["kind"] = "daemon"
        with self.assertRaises(ValueError):
            self.factory.create_proposal(bad_kind)
        bad_permission = self.payload()
        bad_permission["requestedPermissions"] = ["root_access"]
        with self.assertRaises(ValueError):
            self.factory.create_proposal(bad_permission)

    def test_approval_only_authorises_future_isolated_build_not_execution(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        decided = self.factory.decide(proposal["id"], "approve_for_isolated_build", "Reviewed scope")
        self.assertTrue(decided["ok"])
        self.assertEqual(decided["proposal"]["status"], "approved_for_isolated_build")
        self.assertFalse(decided["proposal"]["executionAllowed"])
        self.assertEqual(decided["proposal"]["executionStatus"], "awaiting_isolated_builder")

    def test_rejects_duplicate_decision_and_unknown_proposal(self) -> None:
        proposal = self.factory.create_proposal(self.payload())["proposal"]
        self.assertTrue(self.factory.decide(proposal["id"], "reject")["ok"])
        self.assertEqual(self.factory.decide(proposal["id"], "approve_for_isolated_build")["status"], "conflict")
        self.assertEqual(self.factory.decide("fab-000000000000", "reject")["status"], "not_found")

    def test_list_filter_and_bounds(self) -> None:
        one = self.factory.create_proposal(self.payload())["proposal"]
        two_payload = self.payload()
        two_payload["kind"] = "capability"
        two_payload["title"] = "CSV Import Capability"
        two = self.factory.create_proposal(two_payload)["proposal"]
        self.factory.decide(one["id"], "reject")
        pending = self.factory.list_proposals(status="pending_review", limit=500)
        self.assertEqual(pending["count"], 1)
        self.assertEqual(pending["proposals"][0]["id"], two["id"])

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
