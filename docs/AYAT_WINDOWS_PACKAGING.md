# AYAT — Windows Desktop Application & Packaging Guide

## 1. Delivered Windows Runtime & Packaging Assets

All source files required to run and package AYAT natively on **Windows 10/11 (x64)** live under `/ayat_runtime/`:

- **Python Dependencies:** `/ayat_runtime/requirements.txt` (`fastapi`, `uvicorn`, `websockets`, `PySide6`, `pywinauto`, `playwright`, `psutil`, `faster-whisper`, `pydantic`, etc.)
- **Windows PySide6 / Qt6 Frameless HUD Shell:** `/ayat_runtime/ayat/desktop/qt_shell.py`
- **Windows UI Automation Controller (`pywinauto`):** `/ayat_runtime/ayat/desktop/controller.py`
- **FastAPI + WebSocket Local Authority Server:** `/ayat_runtime/ayat/api/app.py` (default `http://127.0.0.1:8765`)
- **Unified Entry Point:** `/ayat_runtime/main.py`
- **PyInstaller Spec & PowerShell Builder:** `/ayat_runtime/packaging/ayat.spec` and `/ayat_runtime/packaging/build_windows.ps1`

## 2. Why `.exe` Execution Is Blocked in Cloud Container

This Google AI Studio build container runs **Linux (x86_64)** without a Windows kernel, Win32/UIA subsystem, WASAPI audio driver stack, or Qt6 display server. Per strict honesty rules, no `.exe` binary is fabricated on Linux.

## 3. Exact Build & Run Instructions on Windows 10/11

```powershell
# 1. Create Python 3.11+ virtual environment
cd ayat_runtime
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium

# 2. Run local AYAT Python authority + PySide6 HUD (Mode A)
python main.py --mode desktop --host 127.0.0.1 --port 8765

# 3. Build standalone Windows .exe via PyInstaller
.\packaging\build_windows.ps1
```

Once running on Windows, set `AYAT_LOCAL_URL="http://127.0.0.1:8765"` in AYAT Studio (or click **Configure Mode A/B**) to promote the console from Mode C Preview to full Mode A local OS control.
