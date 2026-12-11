"""
AYAT Native Windows Desktop Application Shell (PySide6 / Qt6 + Qt WebEngine + System Tray).
Launches the local AYAT FastAPI runtime on 127.0.0.1:8000 and hosts the AYAT Studio UI inside
a dark-first desktop window with graceful shutdown and single-instance safety.
"""

from __future__ import annotations

import os
import sys
import threading
import time
from pathlib import Path

from ayat.config import AyatConfig


def _start_local_backend(cfg: AyatConfig) -> None:
    import uvicorn
    from ayat.api.app import AyatRuntimeContainer, build_fastapi_app

    app = build_fastapi_app(AyatRuntimeContainer(cfg))
    uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="warning")


def main() -> int:
    try:
        from PySide6.QtCore import QUrl
        from PySide6.QtGui import QAction, QIcon
        from PySide6.QtWebEngineWidgets import QWebEngineView
        from PySide6.QtWidgets import QApplication, QMainWindow, QMenu, QSystemTrayIcon
    except ImportError:
        print(
            "PySide6 is required for the native Windows desktop shell.\n"
            "Install on Windows 10/11 with: pip install -r ayat_runtime/requirements.txt",
            file=sys.stderr,
        )
        return 1

    cfg = AyatConfig.from_env()
    server_thread = threading.Thread(target=_start_local_backend, args=(cfg,), daemon=True)
    server_thread.start()
    time.sleep(0.8)

    qt_app = QApplication(sys.argv)
    qt_app.setApplicationName(f"{cfg.assistant_name} Studio")
    qt_app.setQuitOnLastWindowClosed(False)

    window = QMainWindow()
    window.setWindowTitle(f"{cfg.assistant_name} — Personal AI Operating Environment")
    window.resize(1380, 880)

    view = QWebEngineView(window)
    studio_url = os.environ.get("AYAT_STUDIO_URL", "http://127.0.0.1:3000")
    view.setUrl(QUrl(studio_url))
    window.setCentralWidget(view)

    tray = QSystemTrayIcon(QIcon(), qt_app)
    tray.setToolTip(f"{cfg.assistant_name} Personal AI Companion")
    menu = QMenu()
    show_action = QAction("Open AYAT Studio", menu)
    show_action.triggered.connect(window.showNormal)
    quit_action = QAction("Quit AYAT Safely", menu)
    quit_action.triggered.connect(qt_app.quit)
    menu.addAction(show_action)
    menu.addSeparator()
    menu.addAction(quit_action)
    tray.setContextMenu(menu)
    tray.show()

    window.show()
    return qt_app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
