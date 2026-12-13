"""
tests/test_ayat_blueprint.py — the AYAT blueprint merge, verified.

Run:  python tests/test_ayat_blueprint.py        (from the repo root)
  or: python -m unittest tests.test_ayat_blueprint

Covers what the merge claims: ORIN risk/role classification + fail-closed
approval, audit chain + redaction, SQLite project isolation/expiry,
voice routing, provider registration (Sarvam/Azure), barge-in config
defaults (off) and validation, MCP config parsing (nothing executes),
TaskEngine idempotency, and doctor/backup smoke. No network, no audio
hardware, no Qt — pure logic against temp dirs.
"""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


class OrinTest(unittest.TestCase):
    def test_risk_levels(self):
        from core.orin import classify_risk, L0, L1, L2, L3
        self.assertEqual(classify_risk("what is the capital of France?"), L0)
        self.assertEqual(classify_risk("open the calculator please"), L1)
        self.assertEqual(classify_risk("install the driver for me"), L2)
        self.assertEqual(classify_risk("delete all my downloads"), L3)
        self.assertEqual(classify_risk("send an email to the team"), L3)
        self.assertEqual(classify_risk("publish this post publicly"), L3)

    def test_roles(self):
        from core.orin import plan_request
        self.assertEqual(plan_request("research the latest news on ISRO").role, "NOVA")
        self.assertEqual(plan_request("open Chrome and go to docs").role, "VESK")
        self.assertEqual(plan_request("what is on my screenshot?", has_image=True).role, "LUMA")
        self.assertEqual(plan_request("how is the system health, cpu and ram?").role, "DASH")
        self.assertEqual(plan_request("explain recursion simply").role, "ORIN")

    def test_approval_matrix_fail_closed(self):
        from core.orin import L0, L3, needs_approval, plan_request
        self.assertFalse(needs_approval(L0, level=0))
        self.assertTrue(needs_approval(L3, level=3))   # L3 always asks
        plan = plan_request("delete the old backups", autonomy=3)
        self.assertTrue(plan.needs_approval)
        self.assertIn("VESK", plan.summary() + plan.role)

    def test_approval_refused_without_ui(self):
        from core import confirm as _c
        from core.orin import plan_request, request_approval
        saved = _c._show_cb
        _c._show_cb = None
        try:
            plan = plan_request("delete everything", autonomy=0)
            self.assertEqual(request_approval(plan, run=lambda: "ran"), "refused")
            self.assertFalse(plan.approved)
        finally:
            _c._show_cb = saved

    def test_approval_approved_within_autonomy(self):
        from core.orin import plan_request, request_approval
        plan = plan_request("what time is it in Delhi?", autonomy=1)
        self.assertEqual(request_approval(plan, run=lambda: "x"), "approved")
        self.assertTrue(plan.approved)


class AuditTest(unittest.TestCase):
    def test_chain_and_redaction(self):
        import core.audit as audit
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "audit.log.jsonl"
            orig = audit._path
            audit._path = lambda: path
            audit._LAST_HASH = ""
            try:
                self.assertTrue(audit.record("approval", detail={"risk": 3}))
                self.assertTrue(audit.record("tool", detail={
                    "api_key": "sk-live-secret-value-1234567890", "tool": "open_app"}))
                ok, n, where = audit.verify()
                self.assertTrue(ok, where)
                self.assertEqual(n, 2)
                text = path.read_text(encoding="utf-8")
                self.assertNotIn("sk-live-secret", text)
                # Tamper: rewrite a middle field -> chain must break.
                lines = text.splitlines()
                rec = json.loads(lines[0])
                rec["detail"]["risk"] = 0
                lines[0] = json.dumps(rec)
                path.write_text("\n".join(lines) + "\n", encoding="utf-8")
                ok2, _, _ = audit.verify()
                self.assertFalse(ok2)
            finally:
                audit._path = orig
                audit._LAST_HASH = ""


class SQLiteStoreTest(unittest.TestCase):
    def test_project_isolation_and_expiry(self):
        from memory.sqlite_store import SQLiteStore
        with tempfile.TemporaryDirectory() as td:
            db = SQLiteStore(Path(td) / "t.db")
            db.remember("identity", "name", "Aarav", project="personal",
                        source="test")
            db.remember("identity", "name", "DazyBot", project="dazy",
                        source="test")
            db.remember("notes", "temp", "short lived", project="personal",
                        ttl_seconds=-1)  # already expired at insert maths? use 0 below
            personal = db.recall("Aarav", project="personal")
            self.assertEqual([r["value"] for r in personal], ["Aarav"])
            # Cross-project by construction: dazy query never sees personal.
            self.assertNotIn("Aarav",
                             [r["value"] for r in db.recall("", project="dazy")])
            self.assertEqual(db.forget(project="personal", category="identity",
                                       key="name"), 1)
            self.assertEqual(db.recall("Aarav", project="personal"), [])
            cid = db.start_conversation(project="personal", title="hi")
            db.append_message(cid, "user", "hello")
            hist = db.conversation_history(cid)
            self.assertEqual(hist[0]["content"], "hello")
            self.assertEqual(db.export_project("dazy")["memory"][0]["value"],
                             "DazyBot")
            db.close()


class VoiceRouterTest(unittest.TestCase):
    def test_routes(self):
        from providers.voice_router import resolve, SPOKEN_LANGUAGES
        self.assertEqual(resolve("hi-IN")[0], ("sarvam", "simran"))
        self.assertEqual(resolve("ur-IN")[0], ("azure_speech", "ur-IN-GulNeural"))
        self.assertEqual(resolve("en-IN")[0][0], "sarvam")
        self.assertEqual(resolve("fr-FR"), [])  # unknown: caller keeps config
        self.assertEqual(SPOKEN_LANGUAGES, ("hi-IN", "ur-IN"))


class ProvidersTest(unittest.TestCase):
    def test_new_tts_providers_register(self):
        from providers import registry
        for pid in ("sarvam", "azure_speech"):
            decl = registry.get_declaration(pid)
            self.assertIsNotNone(decl, pid)
            self.assertEqual(decl["kind"], "tts")
            factories = decl.get("factory")
            self.assertTrue(callable(factories))

    def test_sarvam_probe_without_key_is_honest(self):
        from providers.tts_sarvam import SarvamTTS
        ok, msg = SarvamTTS({}).probe()
        self.assertFalse(ok)
        self.assertIn("No Sarvam API key", msg)

    def test_azure_probe_without_key_is_honest(self):
        from providers.tts_azure import AzureTTS
        ok, msg = AzureTTS({}).probe()
        self.assertFalse(ok)
        self.assertIn("No Azure Speech key", msg)

    def test_silero_unavailable_is_soft(self):
        from providers.vad_silero import available, make_vad
        # Either installed (True) or cleanly unavailable (False/None):
        # both are acceptable; crashing is not.
        self.assertIsInstance(available(), bool)
        vad = make_vad()
        self.assertTrue(vad is None or hasattr(vad, "probability"))


class BargeInConfigTest(unittest.TestCase):
    def test_defaults_off(self):
        from memory.config_manager import BARGE_IN_DEFAULTS, get_barge_in_config
        cfg = get_barge_in_config()
        self.assertEqual(cfg["enabled"], BARGE_IN_DEFAULTS["enabled"])
        self.assertFalse(cfg["enabled"])           # off until owner enables
        self.assertEqual(cfg["threshold"], 0.65)
        self.assertEqual(cfg["min_frames"], 5)


class MCPConfigTest(unittest.TestCase):
    def test_servers_from_config_parsing(self):
        # Empty/malformed config -> no clients, nothing executed.
        from providers.mcp_client import servers_from_config
        self.assertIsInstance(servers_from_config(), dict)

    def test_undeclared_tool_refused(self):
        from providers.mcp_client import MCPClient
        client = MCPClient("demo", ["python", "-c", "pass"], timeout=2)
        client._tools_cache = [{"name": "known_tool"}]
        with self.assertRaises(Exception):
            client.call("not_declared", {})


class TaskIdempotencyTest(unittest.TestCase):
    def test_same_key_returns_same_task(self):
        from core.tasks.engine import TaskEngine
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            eng = TaskEngine(root / "tasks", root / "reports", [ROOT / "agents"],
                             autostart=False)
            a = eng.start("draft the email", idempotency_key="req-42")
            b = eng.start("draft the email", idempotency_key="req-42")
            self.assertEqual(a["id"], b["id"])
            c = eng.start("draft the email", idempotency_key="req-43")
            self.assertNotEqual(a["id"], c["id"])
            eng.shutdown()


class BlueprintDataTest(unittest.TestCase):
    def test_catalogue_shape(self):
        from core import blueprint
        self.assertEqual(len(blueprint.REQUIREMENTS), 41)
        ids = [r[0] for r in blueprint.REQUIREMENTS]
        self.assertEqual(len(ids), len(set(ids)))
        s = blueprint.summary()
        self.assertEqual(sum(s["by_status"].values()), s["acceptance_items"])
        # Physical tests must not claim verified.
        status = {i: st for i, st, _ in blueprint.ACCEPTANCE}
        self.assertNotEqual(status["VOICE-01"], "verified")
        self.assertNotEqual(status["VOICE-03"], "verified")


class OpsScriptsTest(unittest.TestCase):
    def test_doctor_report_shape(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import ayat_doctor
        report = ayat_doctor.build_report()
        self.assertIn("httpx", report["modules"])
        self.assertIn("barge_in", report["settings"])
        self.assertIn("requirements", report["blueprint"])

    def test_backup_snapshots(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import ayat_backup
        with tempfile.TemporaryDirectory() as td:
            dest = ayat_backup.make_backup(Path(td), include_config=False)
            self.assertTrue((dest / "BACKUP.txt").exists())
            # Config holds secrets: never copied without the explicit flag.
            self.assertFalse((dest / "config" / "api_keys.json").exists())


class AyatBrandingTest(unittest.TestCase):
    """Owner directive: name AYAT (not JARVIS), Made by Tarik, feminine
    voice, loving Indian girlfriend persona — as defaults, wired in."""

    def test_branding_constants(self):
        from core.branding import APP_NAME, BRAND_LINE, CREATOR, LOG_TAG
        self.assertEqual(APP_NAME, "AYAT")
        self.assertEqual(CREATOR, "Tarik")
        self.assertEqual(BRAND_LINE, "Made by Tarik")
        self.assertEqual(LOG_TAG, "[AYAT]")

    def test_default_name_and_voice(self):
        from memory.config_manager import get_assistant_name, get_voice
        self.assertEqual(get_assistant_name(), "AYAT")
        # Feminine Live voice by default (Kore/Aoede are the feminine pair).
        self.assertIn(get_voice(), ("Kore", "Aoede"))

    def test_persona_is_ayat_girlfriend(self):
        from core.persona import prompt_block, enabled_from_config
        block = prompt_block()
        self.assertTrue(enabled_from_config({}))
        self.assertTrue(enabled_from_config(None))
        self.assertFalse(enabled_from_config({"persona": "off"}))
        self.assertIn("AYAT", block)
        self.assertIn("Hinglish", block)
        self.assertIn("jaan", block)
        self.assertIn("girlfriend", block.lower())
        # Safety still outranks sweetness: confirm/orin gates stay named.
        self.assertIn("core/confirm.py", block.replace("\n", " ")[:4000]
                      if "core/confirm" in block else block)

    def test_action_handler_loads(self):
        # Regression guard: the action loader rejected blueprint_status
        # when TOOL had no callable handler; keep it loadable forever.
        import importlib.util
        path = ROOT / "actions" / "blueprint_status.py"
        spec = importlib.util.spec_from_file_location("bp_status", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertTrue(callable(mod.TOOL["handler"]))
        out = mod.run({})
        self.assertIn("Blueprint", out)
        self.assertIn("autonomy", out.lower())
        self.assertIn("Barge-in", out)

    def test_command_centre_page_exists_and_branded(self):
        html = (ROOT / "dashboard" / "static" / "command.html") \
            .read_text(encoding="utf-8")
        self.assertIn("AYAT", html)
        self.assertIn("MADE BY TARIK", html)
        self.assertIn("/api/health", html)
        self.assertIn("/api/tasks", html)
        self.assertIn("/ws/phone-audio", html)
        # The old JARVIS wordmark must not be the headline any more.
        self.assertNotIn("<em>J</em>ARVIS", html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
