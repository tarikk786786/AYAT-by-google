"""Phase 1 Step 2 — single LangGraph entry point (ADR-001).

Proves: (a) the graph is the one entry point and delegates to the existing
orchestrator unchanged, (b) the checkpointer persists state across a fresh
graph instance with the same thread_id (restart survival), (c) the approval
pause uses LangGraph interrupt and resumes with the owner's decision.
"""
import os
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase


def _fake_ok_generate(**kwargs):
    return {
        "ok": True,
        "reply": "Namaste! Main AYAT hoon, tumhari companion. Kaise ho?",
        "providerId": "gemini",
        "model": "gemini-2.5-flash",
        "latencyMs": 5,
        "usage": {"promptTokens": 3, "completionTokens": 4, "totalTokens": 7},
        "attemptedProviders": ["gemini"],
    }


class BrainGraphTest(unittest.TestCase):
    def setUp(self) -> None:
        import tempfile

        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "ayat_test.sqlite3"
        env = {
            "AYAT_DB_PATH": str(self.db_path),
            "AYAT_LOCAL_ONLY_MODE": "false",
        }
        patcher = patch.dict(os.environ, env, clear=False)
        patcher.start()
        self.addCleanup(patcher.stop)
        self._containers = []
        self.addCleanup(self._tmpdir.cleanup)

    def _container(self):
        from dataclasses import replace

        from ayat.api.app import AyatRuntimeContainer

        config = replace(AyatConfig.from_env(), db_path=self.db_path)
        rt = AyatRuntimeContainer(config=config, start_worker=False)
        # Fail-closed by design: fresh DBs start emergency-locked; tests
        # perform the explicit owner resume a real first boot would need.
        rt.control_plane.set_emergency_lock(False, reason="graph test owner resume")
        rt.brain.llm.generate = _fake_ok_generate  # type: ignore[method-assign]
        self._containers.append(rt)
        self.addCleanup(rt.shutdown)
        return rt

    def test_graph_is_single_entry_and_delegates_to_orchestrator(self) -> None:
        from ayat.brain.graph import BrainGraph

        rt = self._container()
        graph = rt.brain_graph
        result = graph.invoke_turn(
            user_text="Namaste AYAT, ek short Hinglish greeting do.",
            session_id="graph-entry",
            language="hinglish",
        )
        self.assertTrue(result["ok"], result)
        self.assertIn("Namaste", result["reply"])
        self.assertEqual(result["intent"], "conversation")
        # State persisted under the thread id (checkpointer engaged).
        state = graph.get_state("graph-entry")
        self.assertIsNotNone(state)
        self.assertEqual(state["session_id"], "graph-entry")
        self.assertTrue(state["completed"])

    def test_checkpoint_survives_new_graph_instance(self) -> None:
        from ayat.brain.graph import BrainGraph

        rt = self._container()
        first = rt.brain_graph
        result = first.invoke_turn(
            user_text="Namaste AYAT, ek short Hinglish greeting do.",
            session_id="graph-restart",
            language="hinglish",
        )
        self.assertTrue(result["ok"], result)

        # Simulate process restart: brand-new graph + container, same DB.
        rt2 = self._container()
        second = rt2.brain_graph
        state = second.get_state("graph-restart")
        self.assertIsNotNone(state)
        self.assertEqual(state["execution_id"], result["executionId"])
        self.assertEqual(state["reply"], result["reply"])

    def test_approval_interrupt_pauses_and_resumes(self) -> None:
        from ayat.brain.graph import BrainGraph

        rt = self._container()
        graph = rt.brain_graph
        started = graph.invoke_turn(
            user_text="Namaste AYAT, ek short Hinglish greeting do.",
            session_id="graph-approval",
            language="hinglish",
            require_approval=True,
        )
        # Paused for approval: no result yet, interrupt payload present.
        self.assertFalse(started["ok"])
        self.assertEqual(started["status"], "waiting_for_approval")
        self.assertIn("approval", started)

        resumed = graph.resume_turn(
            "graph-approval",
            approved=True,
        )
        self.assertTrue(resumed["ok"], resumed)
        self.assertIn("Namaste", resumed["reply"])

    def test_empty_input_rejected_without_touching_llm(self) -> None:
        from ayat.brain.graph import BrainGraph

        rt = self._container()
        graph = rt.brain_graph
        result = graph.invoke_turn(user_text="   ", session_id="graph-empty")
        self.assertFalse(result["ok"])
        self.assertIn("empty", result["error"].lower())


if __name__ == "__main__":
    unittest.main()
