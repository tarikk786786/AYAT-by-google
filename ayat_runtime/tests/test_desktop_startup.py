import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import desktop_qt


class DesktopStartupTests(unittest.TestCase):
    def test_launch_modes_keep_the_studio_origin(self) -> None:
        studio = "http://127.0.0.1:3001"
        self.assertEqual(desktop_qt._studio_mode_url(studio, "chat"), studio + "?ayatMode=chat")
        self.assertEqual(desktop_qt._studio_mode_url(studio, None), studio)
        configured = studio + "/?tenant=local&ayatMode=chat"
        self.assertEqual(desktop_qt._studio_mode_url(configured, "talk"), studio + "/?tenant=local&ayatMode=talk")
        self.assertEqual(desktop_qt._studio_mode_url(studio, "unknown"), studio)

    def test_microphone_permission_matches_only_the_active_local_studio_origin(self) -> None:
        studio = "http://127.0.0.1:3001"
        self.assertTrue(desktop_qt._is_local_studio_origin(studio, studio + "/voice"))
        self.assertTrue(desktop_qt._is_local_studio_origin("http://[::1]", "http://[::1]:80"))
        for other in (
            "http://127.0.0.1:3000",
            "https://127.0.0.1:3001",
            "http://localhost:3001",
            "http://127.0.0.1:invalid",
            "http://127.0.0.1:3001@example.com",
            "https://example.com",
        ):
            with self.subTest(other=other):
                self.assertFalse(desktop_qt._is_local_studio_origin(studio, other))
        self.assertFalse(desktop_qt._is_local_studio_origin("https://example.com", "https://example.com"))

    def test_gateway_starts_in_one_node_process(self) -> None:
        with patch.dict(desktop_qt.os.environ, {"AYAT_NODE": "/test/node"}):
            self.assertEqual(
                desktop_qt._node_command(Path("/project")),
                ["/test/node", "--import", "tsx", str(Path("/project/server.ts"))],
            )

    def test_liveness_alone_does_not_unlock_desktop(self) -> None:
        with patch.object(desktop_qt, "_read_json", return_value={"ok": True, "status": "alive"}):
            self.assertTrue(desktop_qt.is_ayat_studio_live("http://localhost:3000"))
            self.assertFalse(desktop_qt.is_ayat_studio_ready("http://localhost:3000"))

        readiness = {"ok": True, "status": "ready", "pythonRuntimeHealthy": True, "dbIntegrity": "ok"}
        with patch.object(desktop_qt, "_read_json", return_value=readiness) as read:
            self.assertTrue(desktop_qt.is_ayat_studio_ready("http://localhost:3000"))
            read.assert_called_once_with("http://localhost:3000/api/health/ready", timeout=0.8)

    def test_waits_for_an_existing_gateway_without_starting_another(self) -> None:
        url = "http://127.0.0.1:3001"
        with patch.object(desktop_qt, "find_live_studio_url", return_value=url), patch.object(
            desktop_qt, "is_ayat_studio_ready", side_effect=[False, True]
        ), patch.object(desktop_qt.time, "sleep"), patch.object(desktop_qt, "start_studio_gateway") as start:
            self.assertEqual(desktop_qt.resolve_or_start_studio(), (url, None))
            start.assert_not_called()

    def test_stops_owned_gateway_when_readiness_times_out(self) -> None:
        process = Mock()
        process.poll.return_value = None
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "dist").mkdir()
            (root / "dist" / "index.html").touch()
            with patch.dict(desktop_qt.os.environ, {"LOCALAPPDATA": temporary}), patch.object(
                desktop_qt, "_choose_gateway_port", return_value=43129
            ), patch.object(desktop_qt.subprocess, "Popen", return_value=process), patch.object(
                desktop_qt, "is_ayat_studio_ready", return_value=False
            ), patch.object(desktop_qt.time, "monotonic", side_effect=[0.0, 0.0, 2.0]), patch.object(
                desktop_qt.time, "sleep"
            ):
                with self.assertRaisesRegex(RuntimeError, "did not become ready"):
                    desktop_qt.start_studio_gateway(root, timeout_s=1)
        process.terminate.assert_called_once()
        process.wait.assert_called_once_with(timeout=5)
