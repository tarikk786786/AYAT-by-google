"""Browser slice 5 — Playwright read ops behind the approval gate.

Live path launches the really-installed Chromium against a local
data-free HTTP server on 127.0.0.1 (allowed by control-plane policy).
Blocked-path tests prove: no approval -> no launch; blocked URL -> no launch.
"""
import os
import shutil
import sys
import tempfile
from unittest.mock import patch
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ayat.automation.computer_use import AutomationAction, ComputerControlService
from ayat.security.permissions import PermissionEngine

_PAGE = "<html><head><title>AYAT Slice5</title></head><body><h1>Hello Tarik</h1><p>browser read ok</p></body></html>"


class _Handler(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        body = _PAGE.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):  # silence test server
        pass


class TestBrowserControl(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Exercise a real browser on Linux runners without a desktop.
        if sys.platform == "linux" and not os.environ.get("DISPLAY"):
            from playwright.sync_api import BrowserType

            launch = BrowserType.launch
            def launch_for_test(browser_type, **kwargs):
                kwargs["headless"] = True
                executable = shutil.which("chromium")
                if executable:
                    kwargs["executable_path"] = executable
                return launch(browser_type, **kwargs)

            cls.enterClassContext(patch.object(BrowserType, "launch", launch_for_test))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}/"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def _service(self, with_control_plane=True):
        from ayat.db.database import AyatDatabase
        from ayat.security.control_plane import AyatControlPlane

        perms = PermissionEngine()
        if with_control_plane:
            tmp = Path(tempfile.mkdtemp(prefix="ayat-browser-test-"))
            db = AyatDatabase(tmp / "test.sqlite3")
            cp = AyatControlPlane(db, perms, tmp)
            cp.set_emergency_lock(False, reason="test fixture owner resume")
            cp.set_autonomy_mode("supervised")
        else:
            cp = None
        return ComputerControlService(perms, cp), perms

    def test_extract_text_live(self):
        svc, _ = self._service()
        res = svc.execute_action(
            AutomationAction("b1", "browser_playwright", "browser_extract_text", {"url": self.base})
        )
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["title"], "AYAT Slice5")
        self.assertIn("browser read ok", res["text"])
        self.assertEqual(res["httpStatus"], 200)

    def test_navigate_live(self):
        svc, _ = self._service()
        res = svc.execute_action(
            AutomationAction("b2", "browser_playwright", "browser_navigate", {"url": self.base})
        )
        self.assertTrue(res["ok"], res)
        self.assertTrue(res["url"].startswith("http://127.0.0.1"))

    def test_blocked_url_never_launches(self):
        svc, _ = self._service()
        res = svc.execute_action(
            AutomationAction(
                "b3", "browser_playwright", "browser_extract_text", {"url": "https://evil.example.com/x"}
            )
        )
        self.assertFalse(res["ok"])
        self.assertIn(res["status"], ("url_blocked", "denied", "approval_required"))

    def test_emergency_stop_blocks_before_launch(self):
        svc, _ = self._service()
        svc.emergency_stop("test")
        res = svc.execute_action(
            AutomationAction("b4", "browser_playwright", "browser_extract_text", {"url": self.base})
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "stopped")


if __name__ == "__main__":
    unittest.main()
