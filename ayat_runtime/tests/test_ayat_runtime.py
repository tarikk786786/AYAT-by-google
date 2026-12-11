"""Real Python 3.11+ Verification Suite for the AYAT Unified Backend Runtime."""

from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path

from ayat.api.app import AyatRuntimeContainer
from ayat.automation.computer_use import AutomationAction
from ayat.brain.llm_router import validate_provider_url
from ayat.config import AyatConfig, validate_spoken_language


class AyatRuntimeTestSuite(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="ayat_test_"))
        self.cfg = AyatConfig(
            data_dir=self.tmp_dir,
            db_path=self.tmp_dir / "ayat.sqlite3",
            backup_dir=self.tmp_dir / "backups",
        )
        self.rt = AyatRuntimeContainer(self.cfg, start_worker=False)

    def tearDown(self) -> None:
        self.rt.shutdown()
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_01_sqlite_v3_fts5_memory_persists_arabic_urdu_hinglish_and_blocks_secrets(self) -> None:
        self.assertEqual(self.rt.db.current_schema_version(), 3)
        self.assertEqual(self.rt.db.check_integrity(), "ok")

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

        urdu_hits = self.rt.memory.search("منصوبہ")
        self.assertEqual(len(urdu_hits), 1)
        self.assertIn("منصوبہ بندی", str(urdu_hits[0]["summary"]))

        arabic_hits = self.rt.memory.search("ورحمة")
        self.assertEqual(len(arabic_hits), 1)

        with self.assertRaises(ValueError):
            self.rt.memory.add_memory(
                category="fact",
                summary="My key is sk-00000000000000000000000000000000",
                provenance="Unsafe test",
            )

        updated = self.rt.memory.update_memory(str(m_ar["id"]), "مرحباً، AYAT is ready.")
        self.assertIsNotNone(updated)
        self.assertEqual(updated["summary"], "مرحباً، AYAT is ready.")  # type: ignore[index]
        self.assertTrue(self.rt.memory.delete_memory(str(m_ar["id"])))

    def test_02_true_barge_in_flushes_queue_cancels_brain_and_rejects_echo(self) -> None:
        self.rt.voice.register_brain_execution("exec-live-42")
        self.rt.voice.start_tts_stream("tts-001", [b"chunk1", b"chunk2", b"chunk3"])
        self.assertEqual(self.rt.voice.state, "speaking")
        self.assertFalse(self.rt.voice.is_tts_cancelled())

        # Echo below speaker echo floor must NOT falsely interrupt
        echo_res = self.rt.voice.process_capture_frame(
            [0.2, -0.2] * 64,
            frame_ms=300,
            vad_probability=0.95,
            speaker_echo_rms=0.25,
        )
        self.assertIsNone(echo_res)
        self.assertEqual(self.rt.voice.state, "speaking")

        # Genuine sustained user speech above echo floor triggers real barge-in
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
        self.assertIn("exec-live-42", result.cancelled_brain_executions)
        self.assertTrue(self.rt.voice.is_execution_cancelled("exec-live-42"))
        self.assertEqual(result.new_state, "listening")
        self.assertTrue(self.rt.voice.is_tts_cancelled())

    def test_03_spoken_language_policy_and_wake_word_contract(self) -> None:
        self.assertTrue(validate_spoken_language("hinglish")[0])
        self.assertTrue(validate_spoken_language("Urdu")[0])
        self.assertFalse(validate_spoken_language("arabic")[0])
        self.assertFalse(validate_spoken_language("hindi")[0])
        self.assertFalse(validate_spoken_language("odia")[0])

        self.rt.voice.vad.wake_word_enabled = True
        self.rt.voice.vad.wake_word_phrase = "Hey Ayat"
        self.assertTrue(self.rt.voice.detect_wake_word("Hey Ayat aaj ka plan kya hai"))
        self.assertFalse(self.rt.voice.detect_wake_word("Random background speech"))

    def test_04_tools_eliminate_false_success_and_enforce_hmac_approvals(self) -> None:
        health = self.rt.tools.execute("system.health", {}, idempotency_key="k1")
        self.assertTrue(health["ok"])
        self.assertTrue(health["verified"])
        cached = self.rt.tools.execute("system.health", {}, idempotency_key="k1")
        self.assertTrue(cached["cached"])

        # History persisted in SQLite tool_executions
        hist = self.rt.tools.list_history(limit=5)
        self.assertGreaterEqual(len(hist), 1)
        self.assertEqual(hist[0]["toolName"], "system.health")

        # External tool blocked without approval token
        blocked = self.rt.tools.execute("desktop.send_external_message", {"channel": "gmail", "body": "hi"})
        self.assertFalse(blocked["ok"])
        self.assertEqual(blocked["status"], "approval_required")

        # Even WITH approval token, false-success handler is eliminated: must honestly report blocked_no_verified_connector
        tok = self.rt.permissions.issue_approval_token("act-99")
        honest_block = self.rt.tools.execute(
            "desktop.send_external_message",
            {"channel": "gmail", "body": "hi"},
            action_id="act-99",
            approval_token=tok.token,
        )
        self.assertFalse(honest_block["ok"])
        self.assertEqual(honest_block["status"], "blocked_no_verified_connector")
        self.assertFalse(honest_block["verified"])

        # Computer control emergency stop
        self.rt.computer_control.emergency_stop()
        stopped = self.rt.computer_control.execute_action(
            AutomationAction("a1", "browser_playwright", "open_tab", {"url": "https://example.com"}),
            approval_token=tok.token,
        )
        self.assertEqual(stopped["status"], "stopped")

    def test_05_persistent_task_worker_companion_state_and_backup_drill(self) -> None:
        # Companion personality persists in SQLite
        updated_comp = self.rt.companion.update_state({"mood": "warm", "warmth": 91, "humor": 55})
        self.assertEqual(updated_comp["mood"], "warm")
        self.assertEqual(updated_comp["warmth"], 91)

        # Persistent worker executes queued task with verified checkpoints
        task = self.rt.brain.create_task("Verify Runtime Health", "Run real system.health check")
        self.assertEqual(task["state"], "queued")
        processed = self.rt.worker.run_once()
        self.assertEqual(processed, 1)
        finished = self.rt.brain.get_task(str(task["id"]))
        self.assertIsNotNone(finished)
        assert finished is not None
        self.assertEqual(finished["state"], "completed")
        self.assertEqual(finished["progress"], 100)

        # Real SQLite Backup API + SHA-256 + PRAGMA integrity_check restore drill
        snap = self.rt.ops.create_backup()
        self.assertTrue(snap["integrityVerified"])
        drill = self.rt.ops.run_staging_restore_drill(str(snap["id"]))
        self.assertTrue(drill["ok"])
        self.assertEqual(drill["sqliteIntegrity"], "ok")

    def test_06_ssrf_url_validation_and_real_mcp_stdio_handshake(self) -> None:
        # SSRF URL validation on LLM provider base URLs
        self.assertTrue(validate_provider_url("https://api.groq.com/openai/v1", ("api.groq.com",))[0])
        self.assertFalse(validate_provider_url("http://api.groq.com/openai/v1", ("api.groq.com",))[0])
        self.assertFalse(validate_provider_url("https://127.0.0.1:8080/v1", ("api.groq.com",))[0])
        self.assertFalse(validate_provider_url("https://169.254.169.254/latest/meta-data", ("api.groq.com",))[0])
        self.assertFalse(validate_provider_url("https://evil.example.com/v1", ("api.groq.com",))[0])

        # Real MCP JSON-RPC 2.0 stdio handshake & tool discovery against ephemeral test MCP server
        mock_mcp_script = self.tmp_dir / "echo_mcp_server.py"
        mock_mcp_script.write_text(
            "\n".join(
                [
                    "import json, sys",
                    "for line in sys.stdin:",
                    "    req = json.loads(line)",
                    "    m = req.get('method')",
                    "    if m == 'initialize':",
                    "        out = {'jsonrpc': '2.0', 'id': req['id'], 'result': {'protocolVersion': '2024-11-05', 'serverInfo': {'name': 'ayat-test-mcp'}}}",
                    "    elif m == 'tools/list':",
                    "        out = {'jsonrpc': '2.0', 'id': req['id'], 'result': {'tools': [{'name': 'echo_ping', 'description': 'Echo ping', 'inputSchema': {'type': 'object'}}]}}",
                    "    elif m == 'tools/call':",
                    "        out = {'jsonrpc': '2.0', 'id': req['id'], 'result': {'content': [{'type': 'text', 'text': 'pong:' + str(req['params'].get('arguments', {}).get('msg', ''))}]}}",
                    "    else:",
                    "        continue",
                    "    sys.stdout.write(json.dumps(out) + '\\n')",
                    "    sys.stdout.flush()",
                ]
            ),
            encoding="utf-8",
        )

        srv = self.rt.mcp.register_server(
            server_id="test-stdio",
            name="Test Stdio MCP",
            transport="mcp_stdio",
            endpoint=f"python3 {mock_mcp_script}",
        )
        # Registered-only is NEVER 'connected'
        self.assertEqual(srv["status"], "registered")

        # Real handshake connects & registers discovered tool
        probe = self.rt.mcp.connect_and_discover("test-stdio")
        self.assertTrue(probe["ok"])
        self.assertEqual(probe["status"], "connected")
        self.assertIn("mcp.test-stdio.echo_ping", probe["discoveredTools"])

        # Execute discovered MCP tool
        call_res = self.rt.mcp.call_tool("test-stdio", "echo_ping", {"msg": "salam"})
        self.assertEqual(call_res["content"][0]["text"], "pong:salam")

        disc = self.rt.mcp.disconnect("test-stdio")
        self.assertEqual(disc["status"], "disconnected")


if __name__ == "__main__":
    unittest.main()
