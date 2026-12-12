"""Hindsight adapter must stay disabled and never claim live memory authority."""
from __future__ import annotations

import unittest

from ayat.memory.hindsight_adapter import HindsightMemoryAdapter


class HindsightAdapterTests(unittest.TestCase):
    def test_evaluation_rejects_paid_cloud_and_stays_disabled(self) -> None:
        adapter = HindsightMemoryAdapter(enabled=True, base_url="https://example.invalid")
        report = adapter.evaluation()
        self.assertTrue(report["ok"])
        self.assertFalse(report["enabled"])
        self.assertFalse(report["liveRetain"])
        self.assertFalse(report["evaluation"]["recommended"])
        self.assertIn("paid", report["evaluation"]["costClass"])

    def test_retain_recall_reflect_are_hard_disabled(self) -> None:
        adapter = HindsightMemoryAdapter()
        self.assertEqual(adapter.retain({"text": "x"})["status"], "disabled")
        self.assertEqual(adapter.recall("query")["status"], "disabled")
        self.assertEqual(adapter.reflect()["status"], "disabled")


if __name__ == "__main__":
    unittest.main()
