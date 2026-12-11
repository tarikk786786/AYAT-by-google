"""Real Python 3.11+ Verification Suite for the AYAT Unified Backend Runtime."""

from __future__ import annotations

import shutil
import tempfile
import unittest
from pathlib import Path

from ayat.api.app import AyatRuntimeContainer
from ayat.automation.computer_use import AutomationAction
from ayat.config import AyatConfig, validate_spoken_language


class AyatRuntimeTestSuite(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="ayat_test_"))
        self.cfg = AyatConfig(
            data_dir=self.tmp_dir,
            db_path=self.tmp_dir / "ayat.sqlite3",
            backup_dir=self.tmp_dir / "backups",
        )
        self.rt = AyatRuntimeContainer(self.cfg)

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_01_sqlite_fts5_memory_persists_arabic_urdu_hinglish_and_blocks_secrets(self) -> None:
        self.assertEqual(self.rt.db.current_schema_version(), 2)
        m_ur = self.rt.memory.add_memory(
            category="project",
            summary="آج میں اپنے کام کی منصوبہ بندی کرنا چاہتا ہوں اور AYAT ready ہے",
            provenance="Owner Urdu instruction",
        )
        m_ar = self.rt.memory.add_memory(
            category="fact",
            summary="السلام عليكم ورحمة الله وبركاته — Arabic written greeting test",
            provenance="Section 10 RTL test",
        )
        self.assertTrue(str(m_ur["id"]).startswith("mem-"))
        self.assertTrue(str(m_ar["id"]).startswith("mem-"))

        # Search in Urdu & Arabic & English via SQLite FTS5 / Unicode61
        urdu_hits = self.rt.memory.search("منصوبہ")
        self.assertEqual(len(urdu_hits), 1)
        self.assertIn("منصوبہ بندی", str(urdu_hits[0]["summary"]))

        arabic_hits = self.rt.memory.search("ورحمة")
        self.assertEqual(len(arabic_hits), 1)

        # Secret rejection
        with self.assertRaises(ValueError):
            self.rt.memory.add_memory(
                category="fact",
                summary="My key is sk-00000000000000000000000000000000",
                provenance="Unsafe test",
            )

        # Update & Delete
        updated = self.rt.memory.update_memory(str(m_ar["id"]), "مرحباً، AYAT is ready.")
        self.assertIsNotNone(updated)
        self.assertEqual(updated["summary"], "مرحباً، AYAT is ready.")  # type: ignore[index]
        self.assertTrue(self.rt.memory.delete_memory(str(m_ar["id"])))

    def test_02_true_barge_in_flushes_audio_queue_and_cancels_tts(self) -> None:
        self.rt.voice.start_tts_stream("tts-001", [b"chunk1", b"chunk2", b"chunk3"])
        self.assertEqual(self.rt.voice.state, "speaking")
        self.assertFalse(self.rt.voice.is_tts_cancelled())

        # Sustained user speech across >= 250ms triggers real barge-in
        result = None
        for _ in range(10):
            result = self.rt.voice.process_capture_frame([0.75, -0.75] * 64, frame_ms=32, vad_probability=0.88)
            if result:
                break

        self.assertIsNotNone(result)
        assert result is not None
        self.assertTrue(result.interrupted)
        self.assertEqual(result.flushed_chunks, 3)
        self.assertEqual(result.cancelled_tts_id, "tts-001")
        self.assertEqual(result.new_state, "listening")
        self.assertTrue(self.rt.voice.is_tts_cancelled())

    def test_03_spoken_language_policy_stays_locked_to_hinglish_and_urdu(self) -> None:
        self.assertTrue(validate_spoken_language("hinglish")[0])
        self.assertTrue(validate_spoken_language("Urdu")[0])
        self.assertFalse(validate_spoken_language("arabic")[0])
        self.assertFalse(validate_spoken_language("hindi")[0])
        self.assertFalse(validate_spoken_language("odia")[0])

    def test_04_tools_and_computer_control_enforce_hmac_approval_tokens(self) -> None:
        # Read-only tool runs directly
        health = self.rt.tools.execute("system.health", {}, idempotency_key="k1")
        self.assertTrue(health["ok"])
        cached = self.rt.tools.execute("system.health", {}, idempotency_key="k1")
        self.assertTrue(cached["cached"])

        # External tool blocked without approval token
        blocked = self.rt.tools.execute("desktop.send_external_message", {"channel": "gmail", "body": "hi"})
        self.assertFalse(blocked["ok"])
        self.assertEqual(blocked["status"], "approval_required")

        # Valid HMAC approval token permits execution
        tok = self.rt.permissions.issue_approval_token("act-99")
        allowed = self.rt.tools.execute(
            "desktop.send_external_message",
            {"channel": "gmail", "body": "hi"},
            action_id="act-99",
            approval_token=tok.token,
        )
        self.assertTrue(allowed["ok"])

        # Computer control emergency stop
        self.rt.computer_control.emergency_stop()
        stopped = self.rt.computer_control.execute_action(
            AutomationAction("a1", "browser_playwright", "open_tab", {"url": "https://example.com"}),
            approval_token=tok.token,
        )
        self.assertEqual(stopped["status"], "stopped")

    def test_05_brain_orchestrator_checkpoints_and_backup_restore_drill(self) -> None:
        turn = self.rt.brain.record_turn("primary", "user", "AYAT task plan banao", language="hinglish")
        self.assertEqual(turn["role"], "user")

        task = self.rt.brain.create_task("Phase 80 Backup Test", "Verify SQLite hot backup and SHA-256 restore")
        updated = self.rt.brain.update_task_checkpoint(
            str(task["id"]), state="running", progress=50, checkpoint="Checkpoint 2/4 · Snapshot created"
        )
        self.assertIsNotNone(updated)
        self.assertEqual(updated["progress"], 50)  # type: ignore[index]

        # Real SQLite Backup API + SHA-256 + PRAGMA integrity_check restore drill
        snap = self.rt.ops.create_backup()
        self.assertTrue(snap["integrityVerified"])
        drill = self.rt.ops.run_staging_restore_drill(str(snap["id"]))
        self.assertTrue(drill["ok"])
        self.assertEqual(drill["sqliteIntegrity"], "ok")

        # Update signature / hash verification
        verify = self.rt.ops.verify_update_manifest(b"ayat-release-0.9.2", snap["sha256"])  # type: ignore[arg-type]
        self.assertFalse(verify["verified"])
        self.assertTrue(verify["rollbackSupported"])


if __name__ == "__main__":
    unittest.main()
