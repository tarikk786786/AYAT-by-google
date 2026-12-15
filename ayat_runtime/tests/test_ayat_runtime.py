"""Real Python 3.11+ Verification Suite for the AYAT Unified Backend Runtime."""

from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List

from ayat.api.app import AyatRuntimeContainer
from ayat.automation.computer_use import AutomationAction
from ayat.brain.llm_router import validate_provider_url
from ayat.config import AyatConfig, resolve_wake_word_phrase, validate_spoken_language


class AyatRuntimeTestSuite(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="ayat_test_"))
        self.cfg = AyatConfig(
            data_dir=self.tmp_dir,
            db_path=self.tmp_dir / "ayat.sqlite3",
            backup_dir=self.tmp_dir / "backups",
        )
        self.rt = AyatRuntimeContainer(self.cfg, start_worker=False)
        # Fail-closed by design: a fresh DB starts emergency-locked; tests
        # perform the explicit owner resume a real first boot would need.
        self.rt.control_plane.set_emergency_lock(False, reason="test fixture owner resume")
        self.rt.control_plane.set_autonomy_mode("supervised")

    def tearDown(self) -> None:
        self.rt.shutdown()
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_01_sqlite_v5_fts5_memory_persists_arabic_urdu_hinglish_and_blocks_secrets(self) -> None:
        self.assertEqual(self.rt.db.current_schema_version(), 13)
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
        self.assertFalse(validate_spoken_language("english")[0])
        self.assertFalse(validate_spoken_language("odia")[0])
        self.assertFalse(validate_spoken_language("odia")[0])

        self.rt.voice.vad.wake_word_enabled = True
        self.rt.voice.vad.wake_word_phrase = "Hey Ayat"
        self.assertTrue(self.rt.voice.detect_wake_word("Hey Ayat aaj ka plan kya hai"))
        self.assertEqual(resolve_wake_word_phrase("Hey Dazy"), "Hey Ayat")
        self.assertFalse(self.rt.voice.diagnostics()["windowsHardwareVerified"])
        self.rt.voice.update_vad_config({"wakeWordPhrase": "Hey Dazy"})
        self.assertEqual(self.rt.voice.vad.wake_word_phrase, "Hey Ayat")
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
        # Companion personality persists in SQLite (legacy 'warm' normalizes to 'caring')
        updated_comp = self.rt.companion.update_state({"mood": "warm", "warmth": 91, "humor": 55})
        self.assertEqual(updated_comp["mood"], "caring")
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
            # Use the active interpreter so Windows/CI hosts without a `python3` shim still handshake.
            endpoint=f"{sys.executable} {mock_mcp_script}",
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

    def test_07_companion_20_emotions_6_profiles_social_intent_and_greeting_rules(self) -> None:
        from datetime import datetime, timezone
        from ayat.brain.companion import COMPANION_PROFILES, VALID_MOODS

        self.assertEqual(len(VALID_MOODS), 20)
        self.assertEqual(len(COMPANION_PROFILES), 6)

        catalog = self.rt.companion.list_profiles_and_emotions()
        self.assertEqual(len(catalog["emotions"]), 20)
        self.assertEqual(len(catalog["profiles"]), 6)

        applied = self.rt.companion.update_state({"profileId": "playful_best_friend"})
        self.assertEqual(applied["profileId"], "playful_best_friend")
        self.assertEqual(applied["mood"], "playful")
        self.assertEqual(applied["humor"], 88)

        intent = self.rt.companion.classify_social_intent("I shipped the backend milestone!")
        self.assertEqual(intent, "achievement")
        self.assertEqual(self.rt.companion.mood_for_social_intent(intent, "calm"), "proud")

        # Quiet hours 23:00-07:00 suppress non-forced greetings
        quiet_dt = datetime(2026, 12, 10, 23, 30, tzinfo=timezone.utc)
        suppressed = self.rt.companion.generate_greeting(owner_name="Tarik", language="hinglish", now_dt=quiet_dt, force=False)
        self.assertTrue(suppressed["suppressed"])
        self.assertEqual(suppressed["reason"], "quiet_hours")

        # Daytime Hinglish & Urdu greetings succeed and trigger same-slot cooldown on immediate repeat
        day_dt = datetime(2026, 12, 10, 10, 15, tzinfo=timezone.utc)
        first = self.rt.companion.generate_greeting(owner_name="Tarik", language="urdu", now_dt=day_dt, force=False)
        self.assertFalse(first["suppressed"])
        self.assertEqual(first["slot"], "morning")
        self.assertIn("Tarik", first["greeting"])

        repeat = self.rt.companion.generate_greeting(owner_name="Tarik", language="hinglish", now_dt=day_dt, force=False)
        self.assertTrue(repeat["suppressed"])
        self.assertEqual(repeat["reason"], "cooldown")
        self.assertIn("Tarik", repeat["greeting"])

    def test_08_worker_executes_due_schedules_and_updates_next_run(self) -> None:
        conn = self.rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO schedules (id, name, cron_expr, action, channel, enabled, last_run_at, next_run_at)
                VALUES ('sched-due-1', 'Due Health Check', '*/5 * * * *', 'Run health audit', 'internal', 1, NULL, '2020-01-01T00:00:00+00:00')
                """
            )
            conn.commit()
        finally:
            conn.close()

        processed = self.rt.worker.run_once()
        self.assertGreaterEqual(processed, 1)

        conn = self.rt.db.connect()
        try:
            row = conn.execute(
                "SELECT last_run_at, next_run_at, last_status, last_error, lease_owner, lease_expires_at "
                "FROM schedules WHERE id = 'sched-due-1'"
            ).fetchone()
            self.assertIsNotNone(row["last_run_at"])
            self.assertGreater(str(row["next_run_at"]), "2020-01-01T00:00:00+00:00")
            self.assertEqual(row["last_status"], "completed")
            self.assertIsNone(row["last_error"])
            self.assertIsNone(row["lease_owner"])
            self.assertIsNone(row["lease_expires_at"])
            aud = conn.execute("SELECT type FROM audit_events WHERE session_id = 'scheduler' ORDER BY timestamp DESC LIMIT 1").fetchone()
            self.assertIsNotNone(aud)
            self.assertEqual(aud["type"], "schedule.executed")
        finally:
            conn.close()

        from ayat_runtime.bridge_cli import _handle

        report = _handle(self.rt, "schedules.last_run", {"id": "sched-due-1"})["run"]
        self.assertEqual(report["status"], "completed")
        self.assertEqual([tool["tool"] for tool in report["tools"]], ["system.health"])
        self.assertTrue(report["tools"][0]["verified"])
        self.assertTrue(report["tools"][0]["output"])

    def test_schedule_creation_respects_cron_and_rejects_unsupported_expressions(self) -> None:
        from datetime import datetime, timezone

        from ayat.automation.task_worker import compute_next_run
        from ayat_runtime.bridge_cli import _handle

        now = datetime(2026, 12, 14, 3, 56, tzinfo=timezone.utc)
        self.assertEqual(compute_next_run("*/15 * * * *", now), "2026-12-14T04:00:00+00:00")
        self.assertEqual(compute_next_run("30 3 * * 1", now), "2026-12-21T03:30:00+00:00")
        draft = {"name": "Monday brief", "action": "daily brief"}
        invalid = _handle(self.rt, "schedules.create", {**draft, "cronExpr": "90 12 * * *"})
        self.assertFalse(invalid["ok"])
        self.assertEqual(_handle(self.rt, "schedules.list", {})["schedules"], [])

        created = _handle(self.rt, "schedules.create", {**draft, "cronExpr": "30 3 * * 1"})
        self.assertTrue(created["ok"], created)
        next_run = datetime.fromisoformat(created["schedule"]["nextRunAt"])
        self.assertGreater(next_run, datetime.now(timezone.utc))
        self.assertEqual((next_run.weekday(), next_run.hour, next_run.minute), (0, 3, 30))

    def test_one_time_reminder_survives_restart_and_never_runs_tools(self) -> None:
        from datetime import datetime, timedelta, timezone

        from ayat_runtime.bridge_cli import _handle

        now = datetime.now(timezone.utc)
        due = now + timedelta(minutes=2)
        reminder = _handle(self.rt, "schedules.create", {
            "name": "Reminder",
            "action": "Run health audit",
            "remindAt": due.astimezone(timezone(timedelta(hours=5, minutes=30))).isoformat(),
        })
        self.assertTrue(reminder["ok"], reminder)
        schedule_id = reminder["schedule"]["id"]
        self.assertEqual(reminder["schedule"]["nextRunAt"], due.isoformat())
        self.rt.shutdown()
        self.rt = AyatRuntimeContainer(self.cfg, start_worker=False)
        self.assertEqual(self.rt.worker._process_due_schedules(now), 0)

        self.assertEqual(self.rt.worker._process_due_schedules(due), 1)
        self.assertEqual(self.rt.worker._process_due_schedules(due + timedelta(minutes=1)), 0)

        row = _handle(self.rt, "schedules.list", {})["schedules"][0]
        self.assertEqual(row["lastStatus"], "reminder_due")
        self.assertFalse(row["enabled"])
        self.assertIsNone(row["nextRunAt"])
        self.assertFalse(_handle(self.rt, "schedules.toggle", {"id": schedule_id})["ok"])
        conn = self.rt.db.connect()
        try:
            events = conn.execute("SELECT type FROM audit_events WHERE session_id = 'scheduler'").fetchall()
            self.assertEqual([event["type"] for event in events], ["schedule.reminder_due"])
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM tool_executions").fetchone()[0], 0)
        finally:
            conn.close()

    def test_09_mcp_http_blocks_redirects_and_private_ips(self) -> None:
        import http.server
        import threading
        from ayat.tools.mcp_client import _NoRedirectHandler, validate_mcp_http_url

        self.assertFalse(validate_mcp_http_url("http://remote.example.com/mcp")[0])
        self.assertFalse(validate_mcp_http_url("https://192.168.1.10/mcp")[0])
        self.assertFalse(validate_mcp_http_url("https://0.0.0.0:8080/mcp")[0])
        self.assertFalse(validate_mcp_http_url("https://169.254.169.254/latest")[0])
        self.assertTrue(validate_mcp_http_url("http://127.0.0.1:8080/mcp")[0])
        self.assertTrue(validate_mcp_http_url("https://mcp.example.com/rpc")[0])

        class RedirectHandler(http.server.BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:9999/secret")
                self.end_headers()

            def log_message(self, format: str, *args: object) -> None:
                return

        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            url = f"http://127.0.0.1:{srv.server_address[1]}/mcp"
            with self.assertRaises(Exception):
                self.rt.mcp._http_rpc(url, "initialize", {})
            self.assertTrue(callable(_NoRedirectHandler.redirect_request))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_10_research_discovery_enforces_oss_licenses_and_sqlite_decisions(self) -> None:
        from unittest.mock import patch

        fake_gh = {
            "items": [
                {
                    "id": 101,
                    "full_name": "snakers4/silero-vad",
                    "html_url": "https://github.com/snakers4/silero-vad",
                    "description": "Silero VAD MIT local voice activity detector",
                    "stargazers_count": 5200,
                    "language": "Python",
                    "archived": False,
                    "private": False,
                    "license": {"spdx_id": "MIT"},
                },
                {
                    "id": 102,
                    "full_name": "proprietary/paid-tool",
                    "html_url": "https://github.com/proprietary/paid-tool",
                    "description": "Enterprise paid only SaaS",
                    "stargazers_count": 900,
                    "language": "Python",
                    "archived": False,
                    "private": False,
                    "license": {"spdx_id": "NOASSERTION"},
                },
            ]
        }
        fake_hn = {"hits": []}

        with patch.object(self.rt.research, "_fetch_json", side_effect=[fake_gh, fake_hn]):
            out = self.rt.research.discover("silero vad")

        self.assertTrue(out["ok"])
        self.assertEqual(out["discoveredCount"], 1)
        self.assertEqual(out["discoveries"][0]["title"], "snakers4/silero-vad")
        self.assertEqual(out["discoveries"][0]["license"], "MIT")

        dec = self.rt.research.decide_discovery(out["discoveries"][0]["id"], "approved_for_review")
        self.assertTrue(dec["ok"])
        self.assertEqual(dec["decision"], "approved_for_review")

    def test_11_autonomous_self_engineering_skill_lifecycle_repair_benchmark_and_rollback(self) -> None:
        from ayat.evolve import AutonomousEvolutionEngine

        # 1. Continuously indexed architecture brain + defect scanner + 26 skills + 20 agents
        arch = self.rt.evolve.architecture.build_architecture_map()
        self.assertEqual(arch["schemaVersion"], 13)
        self.assertGreaterEqual(len(arch["frontend"]["screens"]), 5)
        self.assertGreaterEqual(arch["pythonRuntime"]["moduleCount"], 10)
        self.assertGreaterEqual(arch["gateway"]["routeCount"], 10)

        defects_scan = self.rt.evolve.architecture.scan_defects()
        self.assertTrue(defects_scan["ok"])

        skills = self.rt.evolve.skills.list_skills()
        self.assertGreaterEqual(len(skills), 26)
        self.assertTrue(any(s["name"] == "frontend-design" for s in skills))
        self.assertTrue(any(s["name"] == "ayat-self-coding" for s in skills))

        agents = self.rt.evolve.workforce.list_agents()
        self.assertEqual(len(agents), 20)

        # 2. Isolated skill lifecycle + self-repair + v1->v2 skill evolution + release candidate + rollback
        workspace_root = Path(__file__).resolve().parents[2]
        evo = AutonomousEvolutionEngine(
            self.rt.db,
            workspace_root,
            self.tmp_dir / "evolve_sandbox",
            skills_root=self.tmp_dir / "skills_sandbox",
        )

        # Free OSS policy gate blocks paid/non-OSS
        self.assertTrue(evo.validate_oss_policy("MIT", "Free MIT voice engine")["allowed"])
        self.assertFalse(evo.validate_oss_policy("Proprietary", "Requires paid plan")["allowed"])

        created = evo.skills.create_custom_skill(
            {
                "name": "ayat-custom-guard-test",
                "domain": "testing",
                "description": "Isolated verification skill for sandbox guard modules.",
                "activationKeywords": ["guard", "sandbox", "repair"],
                "instructions": "Parse AST, run py_compile, and verify return type invariants.",
                "validationCmd": "npm run test:python",
                "expectedFiles": ["ayat_runtime/"],
            }
        )
        self.assertTrue(created["ok"])
        ev = evo.skills.evaluate_skill("ayat-custom-guard-test")
        self.assertTrue(ev["ok"])
        self.assertEqual(ev["passRate"], 1.0)

        cycle = evo.run_autonomous_cycle(
            title="Guardrail Syntax Repair & Benchmark",
            objective="Detect initial syntax defect in isolated sandbox module, repair cleanly, and stage release candidate.",
            target_domain="testing",
            autonomy_level=4,
            candidate_module_name="guard_helper.py",
            initial_broken_code="def broken(:\n    pass\n",
            repaired_code="def guard_helper(val: int) -> int:\n    return int(val) + 1\n",
        )
        self.assertTrue(cycle["ok"])
        self.assertGreaterEqual(len(cycle["failedApproachesCaught"]), 1)
        self.assertEqual(cycle["run"]["status"], "completed")
        self.assertEqual(cycle["run"]["postMetrics"]["finalCheckPassed"], True)
        self.assertEqual(cycle["run"]["postMetrics"]["repairApplied"], True)
        self.assertIsNotNone(cycle["releaseCandidate"])
        self.assertEqual(cycle["releaseCandidate"]["status"], "staged")
        self.assertIsNotNone(cycle["lesson"])
        self.assertTrue(cycle["lesson"]["verified"])

        # Skill upgraded from v1 -> v2 with v1 snapshot preserved on disk
        self.assertIsNotNone(cycle["skillEvolution"])
        self.assertEqual(cycle["skillEvolution"]["newVersion"], 2)
        evolved_name = cycle["skillEvolution"]["name"]
        v1_snapshot = self.tmp_dir / "skills_sandbox" / evolved_name / "versions" / "v1.md"
        self.assertTrue(v1_snapshot.exists())

        # Verified 1-click SHA-256 rollback restores baseline & marks run/RC rolled_back
        run_id = cycle["run"]["id"]
        rb = evo.rollback_run(run_id)
        self.assertTrue(rb["ok"])
        self.assertEqual(rb["status"], "rolled_back")
        self.assertIn("guard_helper.py", rb["restoredFiles"])
        rolled_run = next(r for r in evo.list_runs(limit=10) if r["id"] == run_id)
        self.assertEqual(rolled_run["status"], "rolled_back")

        # Level 6 / high-risk boundary gates cleanly into approvals table
        gated = evo.run_autonomous_cycle(
            title="Modify Gateway Security Middleware",
            objective="Test Level 6 approval gate on server.ts",
            target_domain="security",
            autonomy_level=6,
            candidate_module_name="server.ts",
        )
        self.assertTrue(gated["ok"])
        self.assertTrue(gated["awaitingApproval"])
        self.assertTrue(str(gated["approvalId"]).startswith("apr-"))
        self.assertEqual(gated["run"]["status"], "awaiting_approval")

    def test_12_master_92_phase_backend_capabilities_registry_search_and_execution(self) -> None:
        # 1. All 92 phases 1..92 live in Python backend catalog with registered handlers
        catalog = self.rt.phases.list_phases()
        self.assertTrue(catalog["ok"])
        self.assertEqual(catalog["authority"], "python_backend")
        self.assertEqual(catalog["total"], 92)
        phases = catalog["phases"]
        self.assertEqual([p["phase"] for p in phases], list(range(1, 93)))
        self.assertTrue(all(p["backend"]["handlerRegistered"] for p in phases))

        # 2. Workspace document indexing & path traversal security (Phase 38)
        denied_traversal = self.rt.phases.capabilities.index_workspace_documents("../")
        self.assertFalse(denied_traversal["ok"])
        self.assertEqual(denied_traversal["status"], "denied")

        denied_env = self.rt.phases.capabilities.inspect_multimodal_or_ocr({"filePath": ".env"})
        self.assertFalse(denied_env["ok"])
        self.assertEqual(denied_env["status"], "denied")

        idx_res = self.rt.phases.capabilities.index_workspace_documents("docs", limit=30)
        self.assertTrue(idx_res["ok"])
        self.assertGreaterEqual(idx_res["indexedCount"], 1)

        doc_hits = self.rt.phases.capabilities.search_documents("AYAT", limit=5)
        self.assertTrue(doc_hits["ok"])
        self.assertGreaterEqual(doc_hits["count"], 1)

        # 3. Unified smart search across SQLite memories + docs + skills + tools + 92 phases (Phase 47)
        self.rt.memory.add_memory(category="fact", summary="Phase 47 unified backend search test anchor", provenance="PyTest")
        unified = self.rt.phases.capabilities.unified_search("AYAT", limit=25)
        self.assertTrue(unified["ok"])
        self.assertGreaterEqual(unified["totalHits"], 3)
        domains = {hit["domain"] for hit in unified["results"]}
        self.assertIn("phase", domains)

        # 4. Data analytics & numeric series statistics (Phase 45)
        p45 = self.rt.phases.execute_phase(45, {"series": [10, 20, 30, 40, 50]})
        self.assertTrue(p45["ok"])
        self.assertEqual(p45["output"]["seriesStats"]["mean"], 30.0)
        self.assertEqual(p45["output"]["seriesStats"]["median"], 30.0)

        # 5. Bilingual daily brief (Phase 37)
        p37 = self.rt.phases.execute_phase(37, {"language": "urdu"})
        self.assertTrue(p37["ok"])
        self.assertEqual(p37["output"]["language"], "urdu")

        # 6. Pairing challenge -> verify -> revoke lifecycle persisted in SQLite (Phases 32 & 79)
        ch = self.rt.phases.capabilities.create_pairing_challenge({"name": "Pixel Phone", "platform": "Android", "remoteMicGranted": False}, owner_disclosed=True)
        self.assertTrue(ch["ok"])
        dev_id = ch["device"]["id"]
        bad_ver = self.rt.phases.capabilities.verify_pairing_challenge(dev_id, "000000")
        self.assertFalse(bad_ver["ok"])
        good_ver = self.rt.phases.capabilities.verify_pairing_challenge(dev_id, ch["challengeCode"])
        self.assertTrue(good_ver["ok"])
        self.assertEqual(good_ver["trustLevel"], "owner_verified")
        rev = self.rt.phases.capabilities.revoke_paired_device(dev_id)
        self.assertTrue(rev["ok"])
        self.assertTrue(rev["revoked"])

        # 7. Emergency lock + bounded supervisor Tier 0-2 healing (Phases 36 & 81)
        lock_res = self.rt.phases.capabilities.emergency_lock_status_or_trigger({"action": "lock", "reason": "Test safety lock"})
        self.assertTrue(lock_res["locked"])
        self.assertTrue(self.rt.computer_control.emergency_stopped)
        repair = self.rt.phases.capabilities.run_bounded_repair({"maxTier": 2})
        self.assertTrue(repair["ok"])
        self.assertGreaterEqual(repair["resolvedCount"], 1)
        self.rt.phases.capabilities.emergency_lock_status_or_trigger({"action": "unlock", "reason": "Restore test"})

        # 8. Phase 91 optional Smart Home/IoT disabled & read-only by default
        p91 = self.rt.phases.execute_phase(91, {})
        self.assertTrue(p91["ok"])
        self.assertFalse(p91["output"]["enabled"])
        self.assertEqual(p91["output"]["mode"], "read_only")

        # 9. Full 92-phase backend self-verification sweep executes with zero failures
        sweep = self.rt.phases.verify_all_phases()
        self.assertTrue(sweep["ok"])
        self.assertEqual(sweep["total"], 92)
        self.assertEqual(sweep["failedRuns"], 0)
        self.assertGreaterEqual(sweep["verifiedRuns"], 70)

    def test_13_control_plane_schema_v7_persisted_hmac_autonomy_budgets_and_boundaries(self) -> None:
        from bridge_cli import _handle

        # 1. Schema v11 tables and persisted HMAC signing key survive restart on same SQLite DB
        tok = self.rt.permissions.issue_approval_token("act-persist-1", ttl_seconds=300)
        self.assertTrue(self.rt.permissions.verify_approval_token("act-persist-1", tok.token))

        # settings.get must never expose internal HMAC key
        internal_attempt = _handle(self.rt, "settings.get", {"key": "_internal.approval_hmac_key"})
        self.assertFalse(internal_attempt["ok"])
        all_settings = _handle(self.rt, "settings.get", {})
        self.assertTrue(all_settings["ok"])
        self.assertNotIn("_internal.approval_hmac_key", all_settings["settings"])

        # Re-open second container on identical DB path and confirm token STILL verifies
        rt2 = AyatRuntimeContainer(self.cfg, start_worker=False)
        try:
            self.assertTrue(rt2.permissions.verify_approval_token("act-persist-1", tok.token))
        finally:
            rt2.shutdown()

        # 2. Autonomy modes & unconditional high-impact blocking
        self.assertTrue(self.rt.control_plane.set_autonomy_mode("manual")["ok"])
        manual_gate = self.rt.control_plane.authorize_execution("desktop.open_app", "reversible")
        self.assertFalse(manual_gate["allowed"])
        self.assertEqual(manual_gate["status"], "approval_required")

        self.assertTrue(self.rt.control_plane.set_autonomy_mode("autonomous")["ok"])
        auto_rev = self.rt.control_plane.authorize_execution("desktop.open_app", "reversible")
        self.assertTrue(auto_rev["allowed"])

        # High-impact actions remain gated even in autonomous mode
        auto_high = self.rt.control_plane.authorize_execution(
            "desktop.send_external_message",
            "external",
            action_type="send_message",
        )
        self.assertFalse(auto_high["allowed"])
        self.assertEqual(auto_high["status"], "approval_required")

        # Restore supervised default and verify explicit policy works
        self.assertTrue(self.rt.control_plane.set_autonomy_mode("supervised")["ok"])
        pol = self.rt.control_plane.set_policy_rule("browser.navigate", "deny", target_type="tool", scope="workspace")
        self.assertTrue(pol["ok"])
        denied = self.rt.control_plane.authorize_execution("browser.navigate", "reversible")
        self.assertFalse(denied["allowed"])
        self.assertEqual(denied["status"], "denied")

        # 3. Workspace confinement & outbound domain allowlist
        ok_path, _ = self.rt.control_plane.check_workspace_path("docs/AYAT_COMPLETE_ARCHITECTURE.md")
        self.assertTrue(ok_path)
        bad_path, _ = self.rt.control_plane.check_workspace_path("../../etc/passwd")
        self.assertFalse(bad_path)

        ok_url, _ = self.rt.control_plane.check_outbound_url("https://api.groq.com/openai/v1")
        self.assertTrue(ok_url)
        bad_url, _ = self.rt.control_plane.check_outbound_url("https://evil.untrusted.example/exfil")
        self.assertFalse(bad_url)

        # 4. Execution budgets enforce session LLM call limit and reset cleanly
        self.rt.control_plane.update_budgets({"maxLlmCallsSession": 1, "maxTokensDay": 5000})
        self.assertTrue(self.rt.control_plane.authorize_llm()["ok"])
        self.rt.control_plane.record_llm_usage(120)
        exhausted = self.rt.control_plane.authorize_llm()
        self.assertFalse(exhausted["ok"])
        self.assertEqual(exhausted["status"], "budget_exceeded")
        self.rt.control_plane.reset_usage()
        self.assertTrue(self.rt.control_plane.authorize_llm()["ok"])

    def test_14_unified_kill_switch_pauses_tasks_and_resume_restores_worker(self) -> None:
        from bridge_cli import _handle

        t = self.rt.brain.create_task("Background Audit", "Verify runtime state")
        self.assertEqual(t["state"], "queued")

        stop_res = _handle(self.rt, "control_plane.emergency_stop", {"reason": "Unit test panic stop"})
        self.assertTrue(stop_res["ok"])
        self.assertTrue(stop_res["emergencyLocked"])
        self.assertTrue(self.rt.computer_control.emergency_stopped)
        paused_task = self.rt.brain.get_task(str(t["id"]))
        self.assertIsNotNone(paused_task)
        assert paused_task is not None
        self.assertEqual(paused_task["state"], "paused")

        # Worker must NOT execute tasks while locked
        self.assertEqual(self.rt.worker.run_once(), 0)

        # Evolve run must refuse to start while emergency locked
        evolve_blocked = _handle(self.rt, "evolve.run", {"title": "Blocked under lock"})
        self.assertFalse(evolve_blocked["ok"])
        self.assertEqual(evolve_blocked["status"], "stopped")

        # Resume restores control plane and computer control
        res_out = _handle(self.rt, "control_plane.resume", {"reason": "All clear"})
        self.assertTrue(res_out["ok"])
        self.assertFalse(res_out["emergencyLocked"])
        self.assertFalse(self.rt.computer_control.emergency_stopped)

    def test_15_multiword_fts5_search_approval_unblock_and_turn_cancellation(self) -> None:
        import threading
        from bridge_cli import _handle

        # 1. Multi-word FTS5 search matches non-adjacent words
        self.rt.memory.add_memory(category="fact", summary="Tarik prefers SQLite WAL locally", provenance="Unit test")
        hits = self.rt.memory.search("Tarik locally")
        self.assertEqual(len(hits), 1)
        self.assertIn("SQLite WAL", str(hits[0]["summary"]))

        # 2. Persistent approval creation + approval decision mints token & unblocks waiting_permission task
        t = self.rt.brain.create_task("Send Weekly Brief", "Publish summary to gmail inbox")
        self.rt.brain.update_task_checkpoint(str(t["id"]), state="waiting_permission", progress=25, checkpoint="Awaiting owner sign-off")
        created = _handle(
            self.rt,
            "approvals.create",
            {
                "actionType": "send_message",
                "title": "Approve Weekly Gmail Brief",
                "description": "Deliver weekly summary via Gmail",
                "target": "gmail",
                "riskTier": "external",
                "taskId": t["id"],
            },
        )
        self.assertTrue(created["ok"])
        apr_id = created["id"]
        decided = _handle(self.rt, "approvals.decide", {"id": apr_id, "decision": "approved"})
        self.assertTrue(decided["ok"])
        self.assertIsNotNone(decided["approvalToken"])
        self.assertTrue(self.rt.permissions.verify_approval_token(apr_id, decided["approvalToken"]))
        self.assertIn(t["id"], decided["unblockedTaskIds"])
        unblocked = self.rt.brain.get_task(str(t["id"]))
        self.assertIsNotNone(unblocked)
        assert unblocked is not None
        self.assertEqual(unblocked["state"], "queued")

        # 3. Request-scoped threading.Event cancellation aborts brain turn cleanly
        ev = threading.Event()
        ev.set()
        cancelled = self.rt.brain.execute_turn(user_text="Hello AYAT", cancel_event=ev)
        self.assertFalse(cancelled["ok"])
        self.assertEqual(cancelled["status"], "cancelled")

    def test_16_unsupported_tasks_and_schedules_never_fall_back_to_health_success(self) -> None:
        task = self.rt.brain.create_task(
            "Build a website",
            "Create and deploy a new product website",
        )
        conn = self.rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO schedules (id, name, cron_expr, action, channel, enabled, last_run_at, next_run_at)
                VALUES (
                    'sched-unsupported-1',
                    'Deploy application',
                    '0 0 * * *',
                    'Deploy the production application',
                    'internal',
                    1,
                    NULL,
                    '2020-01-01T00:00:00+00:00'
                )
                """
            )
            conn.commit()
        finally:
            conn.close()

        processed = self.rt.worker.run_once()
        self.assertEqual(processed, 2)

        failed_task = self.rt.brain.get_task(str(task["id"]))
        self.assertIsNotNone(failed_task)
        assert failed_task is not None
        self.assertEqual(failed_task["state"], "failed")
        self.assertIn("Task planning failed", str(failed_task["logs"]))
        self.assertNotIn("Verified result from 'system.health'", str(failed_task["logs"]))

        conn = self.rt.db.connect()
        try:
            schedule = conn.execute(
                "SELECT last_run_at, next_run_at FROM schedules WHERE id = 'sched-unsupported-1'"
            ).fetchone()
            self.assertIsNotNone(schedule["last_run_at"])
            self.assertGreater(str(schedule["next_run_at"]), "2020-01-01T00:00:00+00:00")
            audit = conn.execute(
                "SELECT type, payload_json FROM audit_events "
                "WHERE session_id = 'scheduler' ORDER BY timestamp DESC LIMIT 1"
            ).fetchone()
            self.assertIsNotNone(audit)
            self.assertEqual(audit["type"], "schedule.failed")
            self.assertIn('"ok": false', str(audit["payload_json"]))
            self.assertIn('"tools": []', str(audit["payload_json"]))
            self.assertNotIn("system.health", str(audit["payload_json"]))
            self.assertNotIn("github.list_issues", str(audit["payload_json"]))
        finally:
            conn.close()

    def test_16c_hinglish_reply_policy_rejects_devanagari_and_unsolicited_hindi_greetings(self) -> None:
        from ayat.brain.language_policy import companion_reply_policy_violation

        self.assertEqual(
            companion_reply_policy_violation("Assalamu alaikum, kaise ho?", "hinglish"),
            None,
        )
        self.assertEqual(
            companion_reply_policy_violation("नमस्कार, कैसे हो?", "hinglish"),
            "devanagari_outside_selected_language_contract",
        )
        self.assertEqual(
            companion_reply_policy_violation(
                'How about we start with a simple greeting in Hindi? How about "Namaskar"?',
                "hinglish",
                "AYAT, ek short Hinglish greeting do.",
            ),
            "hindi_greeting_outside_hinglish_contract",
        )
        self.assertIsNone(
            companion_reply_policy_violation(
                "Namaskar ka matlab greeting hota hai.",
                "hinglish",
                "Namaskar ka matlab kya hai?",
            )
        )

    def test_16d_brain_rewrites_hinglish_reply_that_breaks_language_policy(self) -> None:
        calls = {"n": 0}

        def fake_generate(**kwargs):  # type: ignore[no-untyped-def]
            calls["n"] += 1
            if calls["n"] == 1:
                return {
                    "ok": True,
                    "reply": 'How about we start with a simple greeting in Hindi? How about "Namaskar"?',
                    "providerId": "ollama",
                    "model": "qwen2.5:3b",
                    "latencyMs": 12,
                    "usage": {"totalTokens": 8},
                    "attemptedProviders": ["ollama"],
                }
            self.assertIn("language policy", str(kwargs.get("system_prompt", "")).lower())
            return {
                "ok": True,
                "reply": "Assalamu alaikum. Main AYAT hoon, tumhari AI companion. Kaise ho?",
                "providerId": "ollama",
                "model": "qwen2.5:3b",
                "latencyMs": 9,
                "usage": {"totalTokens": 10},
                "attemptedProviders": ["ollama"],
            }

        self.rt.brain.llm.generate = fake_generate  # type: ignore[method-assign]
        result = self.rt.brain.execute_turn(
            user_text="AYAT, ek short Hinglish greeting do. Tum AI companion ho.",
            session_id="language-policy",
            language="hinglish",
        )
        self.assertTrue(result["ok"])
        self.assertEqual(calls["n"], 2)
        self.assertTrue(result["languagePolicy"]["ok"])
        self.assertTrue(result["languagePolicy"]["corrected"])
        self.assertIn("Assalamu alaikum", result["reply"])
        self.assertNotIn("Namaskar", result["reply"])

    def test_16b_planner_rejects_unrelated_tool_for_unsupported_objective(self) -> None:
        from ayat.brain.task_planner import plan_matches_objective

        self.assertFalse(
            plan_matches_objective(
                "Deploy application",
                "Deploy the production application",
                {"steps": [{"tool": "github.list_issues", "arguments": {"repo": "tarikk786786/AYAT-by-google"}}]},
            )
        )
        self.assertTrue(
            plan_matches_objective(
                "List GitHub issues",
                "Show open GitHub issues for the AYAT repository",
                {"steps": [{"tool": "github.list_issues", "arguments": {"repo": "tarikk786786/AYAT-by-google"}}]},
            )
        )


    def test_17_local_only_mode_never_uses_ollama_and_ignores_remote_keys(self) -> None:
        import json
        import os
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        from unittest.mock import patch

        from ayat.brain.llm_router import PythonLlmRouter, validate_ollama_url

        # validate_ollama_url retained as a pure validator (loopback-only);
        # the ollama provider itself is disabled by the Phase 1 no-Ollama rule.
        self.assertTrue(validate_ollama_url("http://127.0.0.1:11434")[0])
        self.assertFalse(validate_ollama_url("http://192.168.1.20:11434")[0])
        self.assertFalse(validate_ollama_url("https://ollama.example.com")[0])

        observed: Dict[str, Any] = {}

        class LocalOllamaHandler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                observed["path"] = self.path
                observed["body"] = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
                payload = {
                    "model": "qwen2.5:3b",
                    "message": {"role": "assistant", "content": "Local AYAT planning provider ready."},
                    "prompt_eval_count": 10,
                    "eval_count": 5,
                    "done": True,
                }
                body = json.dumps(payload).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, _format: str, *_args: Any) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), LocalOllamaHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = {
                "AYAT_OLLAMA_BASE_URL": f"http://127.0.0.1:{server.server_port}",
                "AYAT_OLLAMA_MODEL": "qwen2.5:3b",
                "AYAT_LOCAL_ONLY_MODE": "true",
                "GEMINI_API_KEY": "test-key-must-not-be-used",
                "OPENROUTER_API_KEY": "test-key-must-not-be-used",
            }
            with patch.dict(os.environ, env, clear=True):
                router = PythonLlmRouter()
                # Phase 1 no-Ollama rule: ollama must never be configured,
                # attempted, or invoked — even with AYAT_OLLAMA_BASE_URL set.
                self.assertNotIn("ollama", router.configured_providers())
                self.assertNotIn("ollama", router.select_failover_chain(intent="task_planning"))
                result = router.generate(
                    system_prompt="Return a concise diagnostic result.",
                    messages=[{"role": "user", "content": "Check the local provider."}],
                    intent="task_planning",
                )
                self.assertFalse(result["ok"])
                self.assertEqual(result["attemptedProviders"], [])
                self.assertNotIn("path", observed)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_18_task_plan_validation_allows_only_live_read_only_registered_tools(self) -> None:
        from ayat.brain.task_planner import validate_task_plan

        available = self.rt.tools.list_tools()
        valid = {
            "steps": [
                {"tool": "system.health", "arguments": {}},
                {"tool": "memory.search", "arguments": {"query": "AYAT"}},
            ],
            "completion_criteria": "Both read-only checks returned verified results.",
        }
        checked = validate_task_plan(valid, available)
        self.assertTrue(checked["ok"])
        self.assertEqual(len(checked["plan"]["steps"]), 2)

        unknown_tool = {"steps": [{"tool": "shell.execute", "arguments": {"command": "whoami"}}]}
        denied_tool = validate_task_plan(unknown_tool, available)
        self.assertFalse(denied_tool["ok"])
        self.assertEqual(denied_tool["status"], "invalid_plan")

        write_tool = {"steps": [{"tool": "memory.store", "arguments": {"summary": "owner-approved memory"}}]}
        planned_write = validate_task_plan(write_tool, available)
        self.assertTrue(planned_write["ok"])
        self.assertEqual(planned_write["plan"]["steps"][0]["permissionTier"], "reversible")

        bad_argument = {"steps": [{"tool": "memory.search", "arguments": {"query": 123}}]}
        denied_argument = validate_task_plan(bad_argument, available)
        self.assertFalse(denied_argument["ok"])

    def test_19_worker_executes_multi_step_verified_plans_and_fails_on_any_unverified_step(self) -> None:
        planned_steps = [
            {"tool": "system.health", "arguments": {}},
            {"tool": "memory.search", "arguments": {"query": "AYAT"}},
        ]
        self.rt.worker._plan_task = lambda _title, _objective: {
            "ok": True,
            "plan": {"steps": planned_steps, "completion_criteria": "Both checks verified."},
            "source": "unit_test_injected_plan",
        }
        task = self.rt.brain.create_task("Run two checks", "Execute the two-step plan")
        self.assertEqual(self.rt.worker.run_once(), 1)
        finished = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(finished["state"], "completed")
        self.assertEqual(finished["progress"], 100)
        self.assertIn("2 individually verified", str(finished["logs"]))

        calls = {"count": 0}

        def fail_second(name: str, args: Dict[str, Any]) -> Dict[str, Any]:
            calls["count"] += 1
            if calls["count"] == 1:
                return {"ok": True, "verified": True, "status": "executed"}
            return {"ok": True, "verified": False, "status": "blocked_no_verified_connector"}

        self.rt.worker._execute_tool = fail_second
        failed = self.rt.brain.create_task("A plan with a failed second step", "Must not report success")
        self.assertEqual(self.rt.worker.run_once(), 1)
        failed_result = self.rt.brain.get_task(str(failed["id"]))
        self.assertEqual(failed_result["state"], "failed")
        self.assertLess(failed_result["progress"], 100)


    def test_20_stale_worker_leases_requeue_tasks_and_exhausted_attempts_fail(self) -> None:
        task = self.rt.brain.create_task("Recover interrupted task", "Run real system health diagnostics")
        exhausted = self.rt.brain.create_task("Stop retrying exhausted task", "Run health diagnostics")
        stale = "2020-01-01T00:00:00+00:00"
        conn = self.rt.db.connect()
        try:
            conn.execute(
                """
                UPDATE tasks
                SET state = 'running', progress = 45, attempt_count = 1,
                    max_attempts = 3, lease_owner = 'dead-worker',
                    lease_expires_at = ?, checkpoint = 'Worker vanished'
                WHERE id = ?
                """,
                (stale, task["id"]),
            )
            conn.execute(
                """
                UPDATE tasks
                SET state = 'planning', progress = 5, attempt_count = 3,
                    max_attempts = 3, lease_owner = 'dead-worker',
                    lease_expires_at = ?, checkpoint = 'Worker vanished again'
                WHERE id = ?
                """,
                (stale, exhausted["id"]),
            )
            conn.commit()
        finally:
            conn.close()

        recovered_count = self.rt.worker.recover_stale_tasks()
        self.assertEqual(recovered_count, 2)
        recovered = self.rt.brain.get_task(str(task["id"]))
        stopped = self.rt.brain.get_task(str(exhausted["id"]))
        self.assertEqual(recovered["state"], "queued")
        self.assertIsNone(recovered["leaseExpiresAt"])
        self.assertEqual(recovered["attemptCount"], 1)
        self.assertEqual(stopped["state"], "failed")
        self.assertEqual(stopped["attemptCount"], 3)
        self.assertIn("maximum crash-recovery attempts exhausted", str(stopped["lastError"]))

        self.assertEqual(self.rt.worker.recover_stale_tasks(), 0)
        self.assertEqual(self.rt.worker.run_once(), 1)
        finished = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(finished["state"], "completed")
        self.assertEqual(finished["attemptCount"], 2)

    def test_21_task_claim_is_atomic_across_worker_instances(self) -> None:
        from ayat.automation.task_worker import PersistentTaskWorker

        task = self.rt.brain.create_task("One owner only", "Do not duplicate this task")
        second_worker = PersistentTaskWorker(
            self.rt.db,
            execute_tool=lambda _name, _args: {"ok": True, "verified": True},
            plan_task=lambda _title, _objective: {
                "ok": True,
                "plan": {"steps": [{"tool": "system.health", "arguments": {}}]},
            },
            control_plane=self.rt.control_plane,
        )

        first_claim = self.rt.worker._claim_next_task()
        second_claim = second_worker._claim_next_task()
        self.assertIsNotNone(first_claim)
        self.assertEqual(first_claim["id"], task["id"])
        self.assertIsNone(second_claim)

        persisted = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(persisted["state"], "planning")
        self.assertEqual(persisted["attemptCount"], 1)
        self.assertEqual(persisted["leaseOwner"], self.rt.worker.worker_id)
        self.assertIsNotNone(persisted["leaseExpiresAt"])

        # Emergency stop releases the lease and the old worker recognizes the pause.
        paused_count = self.rt.worker.pause_all_active_tasks("Test emergency stop")
        self.assertEqual(paused_count, 1)
        paused = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(paused["state"], "paused")
        self.assertIsNone(paused["leaseOwner"])
        self.assertIsNone(paused["leaseExpiresAt"])
        self.assertTrue(self.rt.worker._is_cancelled(str(task["id"])))


    def test_22_hacker_news_repository_candidates_require_real_github_spdx_verification(self) -> None:
        from unittest.mock import patch

        hn = {
            "hits": [
                {
                    "objectID": "hn-verified",
                    "title": "Verified open source tool",
                    "url": "https://github.com/example/verified-tool",
                    "points": 150,
                    "num_comments": 25,
                },
                {
                    "objectID": "hn-no-license",
                    "title": "Unknown license project",
                    "url": "https://github.com/example/no-license",
                    "points": 220,
                    "num_comments": 40,
                },
            ]
        }
        verified_repo = {
            "id": 301,
            "full_name": "example/verified-tool",
            "html_url": "https://github.com/example/verified-tool",
            "description": "Local-first integration utility",
            "stargazers_count": 1200,
            "language": "Python",
            "archived": False,
            "private": False,
            "license": {"spdx_id": "MIT"},
            "pushed_at": "2026-12-01T00:00:00Z",
        }
        unknown_license_repo = {
            "id": 302,
            "full_name": "example/no-license",
            "html_url": "https://github.com/example/no-license",
            "description": "Unknown license project",
            "stargazers_count": 5000,
            "language": "Python",
            "archived": False,
            "private": False,
            "license": {"spdx_id": "NOASSERTION"},
        }

        with patch.object(
            self.rt.research,
            "_fetch_json",
            side_effect=[{"items": []}, hn, verified_repo, unknown_license_repo],
        ):
            result = self.rt.research.discover("local AI integration")

        self.assertTrue(result["ok"])
        self.assertEqual(result["discoveredCount"], 1)
        candidate = result["newDiscoveries"][0]
        self.assertEqual(candidate["title"], "example/verified-tool")
        self.assertEqual(candidate["license"], "MIT")
        self.assertIn("HN signal", candidate["benchmarkNote"])
        self.assertIn("Last push 2026-12-01", candidate["benchmarkNote"])
        self.assertTrue(any("no approved SPDX license" in warning for warning in result["warnings"]))

    def test_23_task_worker_pauses_for_owner_approval_then_executes_once_with_consumed_grant(self) -> None:
        from bridge_cli import _handle
        from ayat.tools.registry import ToolDefinition

        calls = {"count": 0}

        def protected_handler(_args: Dict[str, Any]) -> Dict[str, Any]:
            calls["count"] += 1
            return {"ok": True, "status": "executed", "result": "protected test action completed"}

        self.rt.tools.register(
            ToolDefinition(
                name="test.external_action",
                description="A test-only external action requiring explicit owner approval.",
                category="Test",
                protocol="native_python",
                permission_tier="external",
                input_schema={
                    "type": "object",
                    "properties": {"recipient": {"type": "string"}},
                    "required": ["recipient"],
                },
                output_schema={"type": "object"},
                implementation_status="live_verified",
                handler=protected_handler,
            )
        )
        self.rt.worker._plan_task = lambda _title, _objective: {
            "ok": True,
            "plan": {
                "steps": [
                    {
                        "tool": "test.external_action",
                        "arguments": {"recipient": "owner@example.com"},
                        "permissionTier": "external",
                    }
                ],
                "completion_criteria": "The approved external action returns verified success.",
            },
        }

        task = self.rt.brain.create_task("Run protected action", "Use the approved test external action")
        self.assertEqual(self.rt.worker.run_once(), 1)
        waiting = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(waiting["state"], "waiting_permission")
        self.assertEqual(calls["count"], 0)

        conn = self.rt.db.connect()
        try:
            approval = conn.execute(
                "SELECT id, status, target FROM approvals WHERE task_id = ? ORDER BY requested_at DESC LIMIT 1",
                (task["id"],),
            ).fetchone()
        finally:
            conn.close()
        self.assertIsNotNone(approval)
        self.assertEqual(approval["status"], "pending")
        self.assertEqual(approval["target"], "test.external_action")

        decided = _handle(self.rt, "approvals.decide", {"id": approval["id"], "decision": "approved"})
        self.assertTrue(decided["ok"])
        self.assertEqual(decided["unblockedTaskIds"], [task["id"]])
        self.assertTrue(decided["approvalToken"])
        self.assertIsNone(
            self.rt.consume_task_approval(
                str(task["id"]),
                "test.external_action",
                {"recipient": "attacker@example.com"},
            )
        )

        self.assertEqual(self.rt.worker.run_once(), 1)
        completed = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(completed["state"], "completed")
        self.assertEqual(calls["count"], 1)

        conn = self.rt.db.connect()
        try:
            consumed = conn.execute(
                "SELECT approval_expires_at, approval_token_consumed_at, approval_argument_fingerprint FROM approvals WHERE id = ?",
                (approval["id"],),
            ).fetchone()
        finally:
            conn.close()
        self.assertIsNotNone(consumed["approval_expires_at"])
        self.assertIsNotNone(consumed["approval_token_consumed_at"])
        self.assertIsNotNone(consumed["approval_argument_fingerprint"])
        self.assertIsNone(
            self.rt.consume_task_approval(
                str(task["id"]),
                "test.external_action",
                {"recipient": "owner@example.com"},
            )
        )

    def test_24_rejected_owner_approval_fails_task_without_running_action(self) -> None:
        from bridge_cli import _handle
        from ayat.tools.registry import ToolDefinition

        calls = {"count": 0}
        self.rt.tools.register(
            ToolDefinition(
                name="test.rejected_action",
                description="A test-only external action that must be rejected.",
                category="Test",
                protocol="native_python",
                permission_tier="external",
                input_schema={"type": "object", "properties": {}},
                implementation_status="live_verified",
                handler=lambda _args: calls.update(count=calls["count"] + 1) or {"ok": True, "status": "executed"},
            )
        )
        self.rt.worker._plan_task = lambda _title, _objective: {
            "ok": True,
            "plan": {"steps": [{"tool": "test.rejected_action", "arguments": {}, "permissionTier": "external"}]},
        }
        task = self.rt.brain.create_task("Reject this action", "Wait for owner rejection")
        self.assertEqual(self.rt.worker.run_once(), 1)

        conn = self.rt.db.connect()
        try:
            approval = conn.execute(
                "SELECT id FROM approvals WHERE task_id = ? AND target = ?",
                (task["id"], "test.rejected_action"),
            ).fetchone()
        finally:
            conn.close()
        self.assertIsNotNone(approval)

        rejected = _handle(self.rt, "approvals.decide", {"id": approval["id"], "decision": "rejected"})
        self.assertTrue(rejected["ok"])
        failed = self.rt.brain.get_task(str(task["id"]))
        self.assertEqual(failed["state"], "failed")
        self.assertIsNone(failed["leaseOwner"])
        self.assertEqual(calls["count"], 0)


    def test_25_due_schedules_are_atomically_leased_across_workers_and_recovered_after_expiry(self) -> None:
        from datetime import datetime, timezone
        from ayat.automation.task_worker import PersistentTaskWorker

        conn = self.rt.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO schedules (id, name, cron_expr, action, channel, enabled, last_run_at, next_run_at)
                VALUES ('sched-lease-1', 'Lease Test', '*/5 * * * *', 'Run health check', 'internal', 1, NULL, '2020-01-01T00:00:00+00:00')
                """
            )
            conn.commit()
        finally:
            conn.close()

        second_worker = PersistentTaskWorker(
            self.rt.db,
            execute_tool=lambda _name, _args: {"ok": True, "verified": True},
            plan_task=lambda _title, _objective: {
                "ok": True,
                "plan": {"steps": [{"tool": "system.health", "arguments": {}, "permissionTier": "read_only"}]},
            },
            control_plane=self.rt.control_plane,
        )
        now_dt = datetime.now(timezone.utc)
        first_claim = self.rt.worker._claim_due_schedules(now_dt, limit=5)
        self.assertEqual([row["id"] for row in first_claim], ["sched-lease-1"])
        second_claim = second_worker._claim_due_schedules(now_dt, limit=5)
        self.assertEqual(second_claim, [])

        conn = self.rt.db.connect()
        try:
            conn.execute(
                "UPDATE schedules SET lease_expires_at = ? WHERE id = ?",
                ("2020-01-01T00:00:00+00:00", "sched-lease-1"),
            )
            conn.commit()
        finally:
            conn.close()

        recovered_claim = second_worker._claim_due_schedules(now_dt, limit=5)
        self.assertEqual([row["id"] for row in recovered_claim], ["sched-lease-1"])
        self.assertEqual(recovered_claim[0]["lease_owner"], second_worker.worker_id)
        self.assertIsNotNone(recovered_claim[0]["lease_expires_at"])

    @unittest.skip("Phase 1 no-Ollama rule (BRAIN-02): ollama provider disabled; streaming/cancellation coverage will be re-proven via an allowed provider in the single-brain step")
    def test_26_ollama_streams_real_ndjson_chunks_and_stops_on_cancellation(self) -> None:
        import json
        import os
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        from unittest.mock import patch

        from ayat.brain.llm_router import PythonLlmRouter

        observed: List[Dict[str, Any]] = []
        response_sets = [
            [
                {"message": {"role": "assistant", "content": "Live "}, "done": False},
                {"message": {"role": "assistant", "content": "token stream."}, "done": False},
                {"done": True, "prompt_eval_count": 20, "eval_count": 4},
            ],
            [
                {"message": {"role": "assistant", "content": "Stop "}, "done": False},
                {"message": {"role": "assistant", "content": "after cancellation."}, "done": False},
                {"done": True, "prompt_eval_count": 20, "eval_count": 4},
            ],
        ]
        request_count = {"value": 0}

        class StreamingOllamaHandler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                request_body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
                observed.append(request_body)
                response = response_sets[request_count["value"]]
                request_count["value"] += 1
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.send_header("Connection", "close")
                self.end_headers()
                for frame in response:
                    self.wfile.write(json.dumps(frame).encode("utf-8") + b"\n")
                    self.wfile.flush()

            def log_message(self, _format: str, *_args: Any) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), StreamingOllamaHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = {
                "AYAT_OLLAMA_BASE_URL": f"http://127.0.0.1:{server.server_port}",
                "AYAT_OLLAMA_MODEL": "qwen2.5:3b",
                "AYAT_LOCAL_ONLY_MODE": "true",
            }
            with patch.dict(os.environ, env, clear=True):
                router = PythonLlmRouter()
                chunks: List[str] = []
                streamed = router.generate(
                    system_prompt="Speak naturally and briefly.",
                    messages=[{"role": "user", "content": "Say hello."}],
                    intent="conversation",
                    on_chunk=chunks.append,
                )
                self.assertTrue(streamed["ok"], streamed)
                self.assertEqual(streamed["reply"], "Live token stream.")
                self.assertEqual(chunks, ["Live ", "token stream."])
                self.assertTrue(observed[0]["stream"])
                self.assertEqual(streamed["usage"]["totalTokens"], 24)

                cancel_event = threading.Event()
                cancelled_chunks: List[str] = []

                def receive_then_cancel(delta: str) -> None:
                    cancelled_chunks.append(delta)
                    cancel_event.set()

                cancelled = router.generate(
                    system_prompt="Speak naturally and briefly.",
                    messages=[{"role": "user", "content": "Start then stop."}],
                    intent="conversation",
                    on_chunk=receive_then_cancel,
                    cancel_event=cancel_event,
                )
                self.assertFalse(cancelled["ok"])
                self.assertEqual(cancelled["status"], "cancelled")
                self.assertEqual(cancelled_chunks, ["Stop "])
                self.assertTrue(observed[1]["stream"])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_27_memory_project_isolation_prevents_cross_project_leakage(self) -> None:
        # Two separate projects in the same database
        proj_conn = self.rt.db.connect()
        try:
            proj_conn.execute(
                "INSERT INTO projects (id, name, description, created_at, updated_at) "
                "VALUES ('proj-a', 'Project Alpha', 'Owner planning notes', datetime('now'), datetime('now'))"
            )
            proj_conn.execute(
                "INSERT INTO projects (id, name, description, created_at, updated_at) "
                "VALUES ('proj-b', 'Project Beta', 'Separate client work', datetime('now'), datetime('now'))"
            )
            proj_conn.commit()
        finally:
            proj_conn.close()

        # Memory scoped to project A
        mem_a = self.rt.memory.add_memory(
            category="project",
            summary="Alpha project architecture review due Friday",
            provenance="Owner meeting notes",
            project_id="proj-a",
        )
        self.assertEqual(mem_a["projectId"], "proj-a")

        # Memory scoped to project B
        mem_b = self.rt.memory.add_memory(
            category="project",
            summary="Beta project client deliverable draft",
            provenance="Client briefing",
            project_id="proj-b",
        )
        self.assertEqual(mem_b["projectId"], "proj-b")

        # Memory with no project (personal)
        mem_personal = self.rt.memory.add_memory(
            category="fact",
            summary="Buy groceries after work",
            provenance="Personal errand",
        )
        self.assertIsNone(mem_personal["projectId"])

        # Search scoped to project A must NOT return project B's memory
        hits_a = self.rt.memory.search("architecture", project_id="proj-a")
        self.assertEqual(len(hits_a), 1)
        self.assertEqual(hits_a[0]["id"], mem_a["id"])

        hits_b = self.rt.memory.search("deliverable", project_id="proj-b")
        self.assertEqual(len(hits_b), 1)
        self.assertEqual(hits_b[0]["id"], mem_b["id"])

        # Project A search returns zero hits for project B's keyword
        hits_a2 = self.rt.memory.search("deliverable", project_id="proj-a")
        self.assertEqual(len(hits_a2), 0)

        # list_memories scoped to project A excludes project B
        list_a = self.rt.memory.list_memories(project_id="proj-a")
        self.assertEqual(len(list_a), 1)
        self.assertEqual(list_a[0]["id"], mem_a["id"])

        # Unscoped search still finds everything (no leakage prevention by default scope)
        all_hits = self.rt.memory.search("project")
        self.assertGreaterEqual(len(all_hits), 2)
        ids = {h["id"] for h in all_hits}
        self.assertIn(mem_a["id"], ids)
        self.assertIn(mem_b["id"], ids)

    def test_28_restore_to_clean_instance_backup_drill(self) -> None:
        # Seed real memory data
        self.rt.memory.add_memory(
            category="fact",
            summary="Restore drill anchor memory for clean instance test",
            provenance="Unit test seed",
        )

        snap = self.rt.ops.create_backup()
        self.assertTrue(snap["integrityVerified"])
        drill = self.rt.ops.run_staging_restore_drill(str(snap["id"]))
        self.assertTrue(drill["ok"])
        self.assertEqual(drill["sqliteIntegrity"], "ok")

        # Restore that backup onto a brand-new, clean database instance
        clean_dir = self.tmp_dir / "clean_instance"
        clean_dir.mkdir()
        clean_db_path = clean_dir / "ayat.sqlite3"
        clean_backup_dir = clean_dir / "backups"

        import shutil

        shutil.copy2(str(snap["filePath"]), str(clean_db_path))

        from ayat.api.app import AyatRuntimeContainer
        from ayat.config import AyatConfig

        clean_cfg = AyatConfig(
            data_dir=clean_dir,
            db_path=clean_db_path,
            backup_dir=clean_backup_dir,
        )
        clean_rt = AyatRuntimeContainer(clean_cfg, start_worker=False)
        try:
            clean_rt.control_plane.set_emergency_lock(False, reason="clean instance restore drill")
            clean_rt.control_plane.set_autonomy_mode("supervised")

            # Schema and integrity carry over to the clean instance
            self.assertEqual(clean_rt.db.current_schema_version(), 13)
            self.assertEqual(clean_rt.db.check_integrity(), "ok")

            # The restored memory is present on the clean instance
            restored = clean_rt.memory.search("Restore drill anchor memory")
            self.assertGreaterEqual(len(restored), 1)
            self.assertEqual(restored[0]["summary"], "Restore drill anchor memory for clean instance test")
        finally:
            clean_rt.shutdown()

    def test_29_forced_failure_rollback_drill_upd_02(self) -> None:
        """UPD-02: Failed upgrade demonstrably recoverable via SHA-256 rollback.

        Run an autonomous self-engineering cycle that hits the forced failure
        path (broken initial code), verify the release candidate is staged with
        rollback available, then execute 1-click rollback and confirm the run +
        RC are both marked rolled_back and the restored file matches the snapshot.
        """
        from ayat.evolve import AutonomousEvolutionEngine

        evo = AutonomousEvolutionEngine(
            self.rt.db,
            self.tmp_dir,
            self.tmp_dir / "evolve_sandbox",
            skills_root=self.tmp_dir / "skills_sandbox",
        )

        cycle = evo.run_autonomous_cycle(
            title="UPD-02 Forced Failure Rollback Drill",
            objective="Verify forced-failure path produces a staged RC that can be rolled back",
            target_domain="testing",
            autonomy_level=4,
            candidate_module_name="upd02_guard.py",
            initial_broken_code="def broken(:\n    pass\n",
            repaired_code="def guard_check(val: int) -> int:\n    return int(val) + 1\n",
        )
        self.assertTrue(cycle["ok"])
        self.assertGreaterEqual(len(cycle["failedApproachesCaught"]), 1)
        self.assertIsNotNone(cycle["releaseCandidate"])
        self.assertEqual(cycle["releaseCandidate"]["status"], "staged")
        self.assertEqual(cycle["releaseCandidate"]["rollbackAvailable"], True)

        run_id = cycle["run"]["id"]
        rb = evo.rollback_run(run_id)
        self.assertTrue(rb["ok"])
        self.assertEqual(rb["status"], "rolled_back")
        self.assertGreaterEqual(len(rb["restoredFiles"]), 1)
        self.assertEqual(len(rb["restoredFiles"]), 1)
        self.assertEqual(rb["restoredFiles"][0], "upd02_guard.py")

        rolled_run = next(r for r in evo.list_runs(limit=10) if r["id"] == run_id)
        self.assertEqual(rolled_run["status"], "rolled_back")
        self.assertEqual(rolled_run["phase"], "rolled_back")

        rolled_rc = next(c for c in evo.list_release_candidates(limit=10) if c["runId"] == run_id)
        self.assertEqual(rolled_rc["status"], "rolled_back")

    def test_30_mobile_pairing_end_to_end_remote_01(self) -> None:
        """REMOTE-01: Phone pairing authenticated + revocable end-to-end.

        Create pairing challenge → verify with wrong code (fails) → verify with
        correct code (owner_verified) → revoke device (revoked). All persisted
        in SQLite paired_devices table; challenge code stored only as SHA-256
        hash (never plaintext).
        """
        ch = self.rt.phases.capabilities.create_pairing_challenge(
            {"name": "Pixel Phone", "platform": "Android", "remoteMicGranted": False},
            owner_disclosed=True,
        )
        self.assertTrue(ch["ok"])
        self.assertEqual(ch["device"]["platform"], "Android")
        self.assertFalse(ch["device"]["remoteMicGranted"])
        dev_id = ch["device"]["id"]
        self.assertTrue(str(dev_id).startswith("dev-"))
        challenge_code = ch["challengeCode"]
        self.assertTrue(len(challenge_code) == 6, f"expected 6-digit code, got {challenge_code!r}")

        # Wrong 6-digit code must be rejected
        bad_ver = self.rt.phases.capabilities.verify_pairing_challenge(dev_id, "000000")
        self.assertFalse(bad_ver["ok"])
        self.assertEqual(bad_ver["error"], "Invalid pairing challenge code.")

        # Correct code verifies to owner_verified
        good_ver = self.rt.phases.capabilities.verify_pairing_challenge(dev_id, challenge_code)
        self.assertTrue(good_ver["ok"])
        self.assertEqual(good_ver["trustLevel"], "owner_verified")

        # Revoke the paired device
        rev = self.rt.phases.capabilities.revoke_paired_device(dev_id)
        self.assertTrue(rev["ok"])
        self.assertTrue(rev["revoked"])

        # Revoked device must no longer be verifiable
        post_revoke = self.rt.phases.capabilities.verify_pairing_challenge(dev_id, challenge_code)
        self.assertFalse(post_revoke["ok"])

        # Device listed with revoked state
        devices = self.rt.phases.capabilities.list_paired_devices()
        self.assertTrue(any(d["id"] == dev_id for d in devices))


    def test_27_local_speech_io_never_downloads_and_reports_missing_local_models(self) -> None:
        from dataclasses import replace
        from ayat.voice.speech_io import SpeechIOService

        service = SpeechIOService(replace(self.cfg, whisper_model_path=None, piper_executable="ayat-piper-not-installed"))
        status = service.status()
        self.assertFalse(status["sttReady"])
        self.assertFalse(status["whisperModelConfigured"])
        self.assertFalse(status["piperExecutableAvailable"])
        self.assertFalse(status["tts"]["ready"])
        self.assertTrue(status["noAutomaticDownloads"])

        missing = service.transcribe_base64(
            audio_base64=__import__("base64").b64encode(b"R" * 512).decode("ascii"),
            mime_type="audio/wav",
            spoken_language="hinglish",
        )
        self.assertFalse(missing["ok"])
        self.assertEqual(missing["status"], "not_configured")

        invalid = service.transcribe_base64(
            audio_base64="not base64!!",
            mime_type="audio/wav",
            spoken_language="hinglish",
        )
        self.assertFalse(invalid["ok"])
        self.assertEqual(invalid["status"], "invalid_audio")

    def test_28_local_faster_whisper_uses_only_configured_model_path_and_cleans_audio(self) -> None:
        import base64
        import json
        import sys
        import tempfile
        import types
        from dataclasses import replace
        from types import SimpleNamespace
        from unittest.mock import patch

        from ayat.voice.speech_io import SpeechIOService

        with tempfile.TemporaryDirectory(prefix="ayat-whisper-test-") as temp:
            model_path = Path(temp) / "local-model"
            model_path.mkdir()
            (model_path / "model.bin").write_bytes(b"fake-model")
            (model_path / "config.json").write_text(
                json.dumps({"lang_ids": {"hi": 0}, "suppress_ids": [], "suppress_ids_begin": []}),
                encoding="utf-8",
            )
            (model_path / "tokenizer.json").write_text(json.dumps({"version": "1.0", "model": {"type": "BPE", "vocab": {}, "merges": []}}), encoding="utf-8")
            (model_path / "preprocessor_config.json").write_text(json.dumps({"feature_size": 80}), encoding="utf-8")
            observed: Dict[str, Any] = {}

            class FakeWhisperModel:
                def __init__(self, path: str, **kwargs: Any) -> None:
                    observed["path"] = path
                    observed["kwargs"] = kwargs

                def transcribe(self, audio_path: str, **kwargs: Any) -> Any:
                    observed["audio_path"] = audio_path
                    observed["transcribe_kwargs"] = kwargs
                    self.assert_not_available = not Path(audio_path).is_file()
                    return iter([SimpleNamespace(text=" Hello AYAT "), SimpleNamespace(text=" kaise ho? ")]), SimpleNamespace(
                        language="hi",
                        language_probability=0.97,
                    )

            fake_module = types.ModuleType("faster_whisper")
            fake_module.WhisperModel = FakeWhisperModel  # type: ignore[attr-defined]
            config = replace(self.cfg, whisper_model_path=model_path)
            service = SpeechIOService(config)
            audio = base64.b64encode(b"R" * 512).decode("ascii")

            with patch.dict(sys.modules, {"faster_whisper": fake_module}), patch.object(service, "_module_available", return_value=True), patch.object(service, "_decode_audio_array", side_effect=lambda path: str(path)):
                result = service.transcribe_base64(
                    audio_base64=audio,
                    mime_type="audio/wav;codecs=pcm",
                    spoken_language="hinglish",
                )

            self.assertTrue(result["ok"], result)
            self.assertEqual(result["transcript"], "Hello AYAT kaise ho?")
            self.assertEqual(result["recognitionLanguage"], "hi")
            self.assertTrue(observed["kwargs"]["local_files_only"])
            self.assertEqual(observed["kwargs"]["device"], "cpu")
            self.assertTrue(observed["kwargs"]["local_files_only"])
            self.assertTrue(observed["transcribe_kwargs"]["vad_filter"])
            self.assertFalse(Path(observed["audio_path"]).exists())

    def test_29_local_piper_synthesis_uses_existing_voice_and_returns_valid_wav(self) -> None:
        import base64
        import os
        import tempfile
        from dataclasses import replace
        from unittest.mock import patch
        import wave

        from ayat.voice.speech_io import SpeechIOService

        with tempfile.TemporaryDirectory(prefix="ayat-piper-test-") as temp:
            root = Path(temp)
            model = root / "test-voice.onnx"
            model.write_bytes(b"fake-voice")
            Path(str(model) + ".json").write_text("{}", encoding="utf-8")
            executable = root / "piper-test"
            executable.write_text(
                "#!/usr/bin/env python3\n"
                "import sys, wave\n"
                "from pathlib import Path\n"
                "args = sys.argv\n"
                "out = Path(args[args.index('--output_file') + 1])\n"
                "with wave.open(str(out), 'wb') as wav:\n"
                "    wav.setnchannels(1)\n"
                "    wav.setsampwidth(2)\n"
                "    wav.setframerate(22050)\n"
                "    wav.writeframes(b'\\x00\\x00' * 2205)\n",
                encoding="utf-8",
            )
            executable.chmod(0o755)
            config = replace(
                self.cfg,
                piper_executable=str(executable),
                piper_hinglish_model_path=model,
            )
            service = SpeechIOService(config)
            result = service.synthesize_base64(text="AYAT, aaj ka plan batao.", spoken_language="hinglish")
            self.assertTrue(result["ok"], result)
            decoded = base64.b64decode(result["audioBase64"])
            self.assertEqual(decoded[:4], b"RIFF")
            self.assertEqual(decoded[8:12], b"WAVE")
            self.assertEqual(result["provider"], "piper_local")
            self.assertEqual(result["mimeType"], "audio/wav")

            invalid = service.synthesize_base64(text="hello", spoken_language="english")
            self.assertFalse(invalid["ok"])
            self.assertEqual(invalid["status"], "unsupported_language")

    def test_30_incomplete_whisper_bundle_is_not_ready_and_never_attempts_model_load(self) -> None:
        import base64
        import json
        import sys
        import tempfile
        import types
        from dataclasses import replace
        from unittest.mock import patch

        from ayat.voice.speech_io import SpeechIOService

        with tempfile.TemporaryDirectory(prefix="ayat-incomplete-whisper-") as temp:
            model_path = Path(temp) / "incomplete"
            model_path.mkdir()
            (model_path / "model.bin").write_bytes(b"weights")
            (model_path / "config.json").write_text(
                json.dumps({"lang_ids": {"hi": 0}, "suppress_ids": [], "suppress_ids_begin": []}),
                encoding="utf-8",
            )
            (model_path / "preprocessor_config.json").write_text(json.dumps({"feature_size": 80}), encoding="utf-8")
            # tokenizer.json is deliberately absent: loading it would make upstream
            # faster-whisper attempt a separate tokenizer fetch.
            load_calls = {"count": 0}

            class MustNotLoadWhisper:
                def __init__(self, *_args: Any, **_kwargs: Any) -> None:
                    load_calls["count"] += 1
                    raise AssertionError("Incomplete model bundle must not be loaded.")

            fake_module = types.ModuleType("faster_whisper")
            fake_module.WhisperModel = MustNotLoadWhisper  # type: ignore[attr-defined]
            service = SpeechIOService(replace(self.cfg, whisper_model_path=model_path))

            with patch.dict(sys.modules, {"faster_whisper": fake_module}), patch.object(service, "_module_available", return_value=True), patch.object(service, "_decode_audio_array", side_effect=lambda path: str(path)):
                status = service.status()
                result = service.transcribe_base64(
                    audio_base64=base64.b64encode(b"R" * 512).decode("ascii"),
                    mime_type="audio/wav",
                    spoken_language="hinglish",
                )

            self.assertFalse(status["sttReady"])
            self.assertFalse(status["whisperModelConfigured"])
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "not_configured")
            self.assertEqual(load_calls["count"], 0)

    def test_31_local_speech_bridge_status_transcription_and_synthesis(self) -> None:
        import base64
        from bridge_cli import _handle

        status = _handle(self.rt, "speech.status", {})
        self.assertTrue(status["ok"])
        self.assertTrue(status["speech"]["noAutomaticDownloads"])
        self.assertFalse(status["speech"]["sttReady"])
        self.assertFalse(status["speech"]["tts"]["ready"])

        audio = base64.b64encode(b"R" * 512).decode("ascii")
        transcription = _handle(
            self.rt,
            "speech.transcribe",
            {"audioBase64": audio, "mimeType": "audio/wav", "language": "hinglish"},
        )
        self.assertFalse(transcription["ok"])
        self.assertEqual(transcription["status"], "not_configured")

        synthesis = _handle(
            self.rt,
            "speech.synthesize",
            {"text": "AYAT, aaj ka plan batao.", "language": "hinglish"},
        )
        self.assertFalse(synthesis["ok"])
        self.assertEqual(synthesis["status"], "not_configured")


    def test_32_interrupt_operation_never_fabricates_tts_or_microphone_activity(self) -> None:
        from bridge_cli import _handle

        idle = _handle(self.rt, "voice.interrupt", {"reason": "no active output"})
        self.assertTrue(idle["ok"])
        self.assertFalse(idle["result"]["interrupted"])
        self.assertEqual(idle["result"]["status"], "no_active_runtime_output")
        self.assertFalse(idle["result"]["simulated"])
        self.assertEqual(idle["result"]["flushedChunks"], 0)

        self.rt.voice.start_tts_stream("registered-tts-1", [b"a", b"b"])
        self.rt.voice.register_brain_execution("registered-brain-1")
        active = _handle(self.rt, "voice.interrupt", {"reason": "owner barge in"})
        self.assertTrue(active["ok"])
        self.assertTrue(active["result"]["interrupted"])
        self.assertEqual(active["result"]["flushedChunks"], 2)
        self.assertEqual(active["result"]["cancelledTtsId"], "registered-tts-1")
        self.assertEqual(active["result"]["cancelledBrainExecutions"], ["registered-brain-1"])
        self.assertTrue(active["result"]["ttsCancelled"])
        self.assertFalse(active["result"]["simulated"])
        self.assertTrue(self.rt.voice.is_execution_cancelled("registered-brain-1"))


if __name__ == "__main__":
    unittest.main()
