"""
AYAT Native Windows Desktop Application Shell (PySide6 / Qt6 + Qt WebEngine + System Tray).
Launches the local AYAT FastAPI runtime, polls /health readiness with backoff, auto-selects
Mode A standalone UI or :3000 gateway, renders an emerald/gold tray icon, hides to tray
on window close, and cleanly shuts down uvicorn + persistent runtime worker on exit.
"""

from __future__ import annotations

import os
import sys
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Optional

from ayat.config import AyatConfig


def _probe_http(url: str, timeout: float = 0.8) -> bool:
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
            return 200 <= resp.status < 400
    except Exception:  # noqa: BLE001
        return False


def _wait_for_health(base_url: str, max_wait_s: float = 10.0) -> bool:
    deadline = time.monotonic() + max_wait_s
    delay = 0.12
    while time.monotonic() < deadline:
        if _probe_http(f"{base_url}/health", timeout=0.6):
            return True
        time.sleep(delay)
        delay = min(0.5, delay * 1.4)
    return False


def _resolve_studio_url(cfg: AyatConfig) -> str:
    explicit = os.environ.get("AYAT_STUDIO_URL", "").strip()
    if explicit:
        return explicit
    if _probe_http("http://127.0.0.1:3000/api/health/live", timeout=0.5):
        return "http://127.0.0.1:3000"
    return f"http://{cfg.host}:{cfg.port}/"


def main() -> int:
    try:
        from PySide6.QtCore import Qt, QUrl  # type: ignore[import-not-found]
        from PySide6.QtGui import QAction, QColor, QCloseEvent, QIcon, QPainter, QPixmap  # type: ignore[import-not-found]
        from PySide6.QtWebEngineWidgets import QWebEngineView  # type: ignore[import-not-found]
        from PySide6.QtWidgets import QApplication, QMainWindow, QMenu, QSystemTrayIcon  # type: ignore[import-not-found]
    except ImportError:
        print(
            "PySide6 is required for the native Windows desktop shell.\n"
            "Install on Windows 10/11 with: pip install -r ayat_runtime/requirements.txt",
            file=sys.stderr,
        )
        return 1

    import uvicorn  # type: ignore[import-not-found]
    from ayat.api.app import AyatRuntimeContainer, build_fastapi_app

    cfg = AyatConfig.from_env()
    container = AyatRuntimeContainer(cfg, start_worker=True)
    fastapi_app = build_fastapi_app(container)
    uvi_config = uvicorn.Config(fastapi_app, host=cfg.host, port=cfg.port, log_level="warning")
    uvi_server = uvicorn.Server(uvi_config)

    server_thread = threading.Thread(target=uvi_server.run, name="ayat-fastapi-server", daemon=True)
    server_thread.start()

    local_api_base = f"http://{cfg.host}:{cfg.port}"
    _wait_for_health(local_api_base, max_wait_s=10.0)
    studio_url = _resolve_studio_url(cfg)

    qt_app = QApplication(sys.argv)
    qt_app.setApplicationName(f"{cfg.assistant_name} Studio")
    qt_app.setQuitOnLastWindowClosed(False)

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
    view.setUrl(QUrl(studio_url))
    window.setCentralWidget(view)

    def _show_window() -> None:
        window.showNormal()
        window.activateWindow()
        window.raise_()

    def _quit_safely() -> None:
        _quitting["flag"] = True
        uvi_server.should_exit = True
        container.shutdown()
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
    exit_code = qt_app.exec()
    uvi_server.should_exit = True
    container.shutdown()
    server_thread.join(timeout=2.5)
    return int(exit_code)


if __name__ == "__main__":
    raise SystemExit(main())
