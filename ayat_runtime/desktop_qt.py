"""
AYAT Native Windows Desktop Application Shell (PySide6 / Qt6 + Qt WebEngine + System Tray).

Opens the existing AYAT Studio gateway in a desktop window. The gateway remains the
Studio contract and supervises the single Python daemon. The shell attaches to a live
AYAT gateway when its Python runtime and database are ready, otherwise it starts the local
production gateway from the AYAT project root.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qsl, urlencode, urlsplit

from ayat.config import AyatConfig

LOGGER = logging.getLogger("ayat.desktop")
STUDIO_CANDIDATE_PORTS = (3001, 3000)
WORLD_SOURCE_HOSTS = frozenset({
    "earthquake.usgs.gov", "eonet.gsfc.nasa.gov", "open-meteo.com",
    "www.bbc.com", "www.bbc.co.uk", "bbc.com", "bbc.co.uk",
})


def _is_local_studio_origin(studio_url: str, requested_url: str) -> bool:
    def origin(url: str) -> tuple[str, Optional[str], int]:
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or parsed.username is not None:
            raise ValueError("Expected an HTTP origin without credentials")
        port = parsed.port if parsed.port is not None else (443 if parsed.scheme == "https" else 80)
        return parsed.scheme, parsed.hostname, port

    try:
        studio = origin(studio_url)
        return studio[1] in {"localhost", "127.0.0.1", "::1"} and studio == origin(requested_url)
    except ValueError:
        return False


def _studio_mode_url(studio_url: str, mode: Optional[str]) -> str:
    if mode not in ("chat", "talk"):
        return studio_url
    url = urlsplit(studio_url)
    query = [(key, value) for key, value in parse_qsl(url.query, keep_blank_values=True) if key != "ayatMode"]
    return url._replace(query=urlencode([*query, ("ayatMode", mode)])).geturl()


def _setup_logging() -> Path:
    log_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "AYAT"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = log_dir / "desktop.log"
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[logging.FileHandler(log_path, encoding="utf-8")],
        force=True,
    )
    return log_path


def _read_json(url: str, timeout: float = 0.8) -> Optional[dict]:
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
            if not (200 <= resp.status < 400):
                return None
            payload = json.loads(resp.read().decode("utf-8"))
            return payload if isinstance(payload, dict) else None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError, OSError):
        return None


def is_ayat_studio_live(base_url: str, timeout: float = 0.8) -> bool:
    payload = _read_json(f"{base_url.rstrip('/')}/api/health/live", timeout=timeout)
    return bool(payload and payload.get("ok") is True and payload.get("status") == "alive")


def is_ayat_studio_ready(base_url: str, timeout: float = 0.8) -> bool:
    """Open Studio once the gateway, Python runtime, and database are ready."""
    payload = _read_json(f"{base_url.rstrip('/')}/api/health/ready", timeout=timeout)
    return bool(
        payload
        and payload.get("ok") is True
        and payload.get("status") == "ready"
        and payload.get("pythonRuntimeHealthy") is True
        and payload.get("dbIntegrity") == "ok"
    )


def find_live_studio_url() -> Optional[str]:
    explicit = os.environ.get("AYAT_STUDIO_URL", "").strip().rstrip("/")
    if explicit and is_ayat_studio_live(explicit):
        return explicit
    for port in STUDIO_CANDIDATE_PORTS:
        candidate = f"http://127.0.0.1:{port}"
        if is_ayat_studio_live(candidate):
            return candidate
    return None


def resolve_studio_root() -> Optional[Path]:
    env_root = os.environ.get("AYAT_STUDIO_ROOT", "").strip()
    candidates: list[Path] = []
    if env_root:
        candidates.append(Path(env_root))
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        marker = exe_dir / "ayat_studio_root.txt"
        if marker.is_file():
            marked = marker.read_text(encoding="utf-8-sig").strip()
            if marked:
                candidates.append(Path(marked))
        candidates.append(exe_dir)
        candidates.extend(exe_dir.parents)
    else:
        candidates.append(Path(__file__).resolve().parents[1])
        candidates.append(Path.cwd())

    seen: set[Path] = set()
    for candidate in candidates:
        try:
            root = candidate.resolve()
        except OSError:
            continue
        if root in seen:
            continue
        seen.add(root)
        if (root / "server.ts").is_file() and (root / "package.json").is_file():
            return root
    return None


def _port_is_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex(("127.0.0.1", port)) != 0


def _choose_gateway_port() -> int:
    env_port = os.environ.get("PORT", "").strip()
    if env_port.isdigit() and _port_is_free(int(env_port)):
        return int(env_port)
    for port in STUDIO_CANDIDATE_PORTS:
        if _port_is_free(port):
            return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _node_command(root: Path) -> list[str]:
    node = os.environ.get("AYAT_NODE", "").strip() or "node"
    # Register the loader in the gateway process. The tsx CLI needs a separate
    # IPC listener and child process, which can prevent desktop startup.
    return [node, "--import", "tsx", str(root / "server.ts")]


def _stop_owned_gateway(proc: subprocess.Popen[bytes]) -> None:
    if proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def start_studio_gateway(root: Path, timeout_s: float = 40.0) -> tuple[subprocess.Popen[bytes], str]:
    if not (root / "dist" / "index.html").is_file():
        raise RuntimeError("AYAT Studio production bundle is missing. Run npm run build before launching the desktop app.")
    port = _choose_gateway_port()
    env = os.environ.copy()
    env["PORT"] = str(port)
    # This child serves the local Qt window only. Keep configured TLS intact.
    env["AYAT_LOOPBACK_ONLY"] = "1"
    if not (env.get("AYAT_TLS_CERT") or env.get("AYAT_TLS_KEY")):
        env.setdefault("AYAT_TLS", "off")
    scheme = "http" if env.get("AYAT_TLS", "on").lower() == "off" else "https"
    env["NODE_ENV"] = "production"
    env["AYAT_DEV_SERVER"] = "false"
    env.setdefault("AYAT_PYTHON", sys.executable if not getattr(sys, "frozen", False) else env.get("AYAT_PYTHON", ""))
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
    log_path = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "AYAT" / "gateway.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("ab") as log_file:
        proc = subprocess.Popen(  # noqa: S603
            _node_command(root),
            cwd=str(root),
            env=env,
            stdout=log_file,
            stderr=subprocess.STDOUT,
            creationflags=creationflags,
        )
    studio_url = f"{scheme}://127.0.0.1:{port}"
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"AYAT Studio gateway exited before becoming ready. See {log_path}")
        if is_ayat_studio_ready(studio_url, timeout=0.8):
            LOGGER.info("Started AYAT Studio gateway on %s (pid=%s)", studio_url, proc.pid)
            return proc, studio_url
        time.sleep(0.35)
    _stop_owned_gateway(proc)
    raise RuntimeError(f"AYAT Studio gateway did not become ready on {studio_url}. See {log_path}")


def resolve_or_start_studio() -> tuple[str, Optional[subprocess.Popen[bytes]]]:
    live = find_live_studio_url()
    if live:
        deadline = time.monotonic() + 40.0
        while time.monotonic() < deadline:
            if is_ayat_studio_ready(live):
                LOGGER.info("Attaching desktop window to ready AYAT Studio at %s", live)
                return live, None
            time.sleep(0.35)
        raise RuntimeError(f"AYAT Studio responded at {live}, but its Python runtime or database is not ready. Check the gateway log.")
    root = resolve_studio_root()
    if root is None:
        raise RuntimeError(
            "AYAT Studio files were not found. Keep ayat_studio_root.txt next to AYAT.exe pointing at the AYAT project folder."
        )
    proc, studio_url = start_studio_gateway(root)
    return studio_url, proc


def main() -> int:
    parser = argparse.ArgumentParser(description="Open AYAT Studio.")
    parser.add_argument("--mode", choices=("chat", "talk"))
    options = parser.parse_args()
    log_path = _setup_logging()
    try:
        from PySide6.QtCore import Qt, QUrl  # type: ignore[import-not-found]
        from PySide6.QtGui import QAction, QColor, QCloseEvent, QDesktopServices, QIcon, QPainter, QPixmap  # type: ignore[import-not-found]
        from PySide6.QtWebEngineCore import QWebEnginePermission  # type: ignore[import-not-found]
        from PySide6.QtWebEngineWidgets import QWebEngineView  # type: ignore[import-not-found]
        from PySide6.QtWidgets import (  # type: ignore[import-not-found]
            QApplication,
            QMainWindow,
            QMenu,
            QMessageBox,
            QSystemTrayIcon,
        )
    except ImportError:
        LOGGER.exception("PySide6 is required for the native Windows desktop shell")
        print(
            "PySide6 is required for the native Windows desktop shell.\n"
            "Install on Windows 10/11 with: pip install -r ayat_runtime/requirements.txt",
            file=sys.stderr,
        )
        return 1

    cfg = AyatConfig.from_env()
    qt_app = QApplication(sys.argv)
    qt_app.setApplicationName(f"{cfg.assistant_name} Studio")
    qt_app.setQuitOnLastWindowClosed(False)

    try:
        studio_url, gateway_proc = resolve_or_start_studio()
    except Exception as exc:  # noqa: BLE001
        LOGGER.exception("AYAT desktop failed to open Studio")
        QMessageBox.critical(
            None,
            "AYAT Desktop",
            f"AYAT could not open the local Studio.\n\n{exc}\n\nLog: {log_path}",
        )
        return 1

    # Programmatic Deep Emerald & Champagne Gold tray/window emblem (never blank QIcon)
    pixmap = QPixmap(64, 64)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setBrush(QColor("#103B36"))
    painter.setPen(QColor("#C5A46D"))
    painter.drawRoundedRect(4, 4, 56, 56, 14, 14)
    painter.setBrush(QColor("#C5A46D"))
    painter.drawEllipse(22, 22, 20, 20)
    painter.end()
    app_icon = QIcon(pixmap)
    qt_app.setWindowIcon(app_icon)

    class AyatMainWindow(QMainWindow):
        def closeEvent(self, event: QCloseEvent) -> None:  # noqa: N802
            if tray.isVisible() and not _quitting["flag"]:
                event.ignore()
                self.hide()
                tray.showMessage(
                    f"{cfg.assistant_name} Running in Background",
                    "Use the system tray icon to reopen AYAT Studio or quit safely.",
                    QSystemTrayIcon.MessageIcon.Information,
                    2500,
                )
            else:
                super().closeEvent(event)

    _quitting: dict[str, bool] = {"flag": False}
    tray = QSystemTrayIcon(app_icon, qt_app)
    tray.setToolTip(f"{cfg.assistant_name} Personal AI Companion")

    window = AyatMainWindow()
    window.setWindowTitle(f"{cfg.assistant_name} — Personal AI Operating Environment")
    window.setWindowIcon(app_icon)
    window.resize(1380, 880)

    view = QWebEngineView(window)

    def request_web_permission(permission: QWebEnginePermission) -> None:
        capture_types = {
            QWebEnginePermission.PermissionType.MediaAudioCapture: "microphone",
            QWebEnginePermission.PermissionType.MediaVideoCapture: "camera",
        }
        device = capture_types.get(permission.permissionType())
        if not device or not _is_local_studio_origin(studio_url, permission.origin().toString()):
            permission.deny()
            return

        answer = QMessageBox.question(
            window,
            f"AYAT {device} access",
            f"Allow this AYAT Studio session to use your {device}?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if answer == QMessageBox.StandardButton.Yes:
            permission.grant()
        else:
            permission.deny()

    def open_world_source(request) -> None:
        url = request.requestedUrl()
        if (request.isUserInitiated() and url.scheme() == "https" and not url.userInfo()
                and url.host().lower() in WORLD_SOURCE_HOSTS and _is_local_studio_origin(studio_url, view.url().toString())):
            QDesktopServices.openUrl(url)

    view.page().permissionRequested.connect(request_web_permission)
    view.page().newWindowRequested.connect(open_world_source)
    view.setUrl(QUrl(_studio_mode_url(studio_url, options.mode)))
    window.setCentralWidget(view)

    def _show_window() -> None:
        window.showNormal()
        window.activateWindow()
        window.raise_()

    def _quit_safely() -> None:
        if _quitting["flag"]:
            return
        _quitting["flag"] = True
        if gateway_proc is not None:
            try:
                _stop_owned_gateway(gateway_proc)
            except (OSError, subprocess.TimeoutExpired):
                LOGGER.exception("AYAT Studio gateway did not close cleanly")
        tray.hide()
        qt_app.quit()

    menu = QMenu()
    show_action = QAction("Open AYAT Studio", menu)
    show_action.triggered.connect(_show_window)
    quit_action = QAction("Quit AYAT Safely", menu)
    quit_action.triggered.connect(_quit_safely)
    menu.addAction(show_action)
    menu.addSeparator()
    menu.addAction(quit_action)
    tray.setContextMenu(menu)
    tray.activated.connect(
        lambda reason: _show_window()
        if reason in (QSystemTrayIcon.ActivationReason.Trigger, QSystemTrayIcon.ActivationReason.DoubleClick)
        else None
    )
    tray.show()

    qt_app.aboutToQuit.connect(_quit_safely)
    window.show()
    LOGGER.info("AYAT desktop window opened at %s", studio_url)
    exit_code = qt_app.exec()
    _quit_safely()
    return int(exit_code)


if __name__ == "__main__":
    raise SystemExit(main())
