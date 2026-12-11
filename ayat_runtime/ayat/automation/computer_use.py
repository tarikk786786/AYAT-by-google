"""AYAT Computer-Use & Browser Automation Controller (Windows pywinauto + Playwright, Permission-Gated)."""

from __future__ import annotations

import importlib.util
import platform
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ayat.security.permissions import PermissionEngine


@dataclass
class AutomationAction:
    action_id: str
    target_surface: str  # "windows_desktop" | "browser_playwright"
    operation: str
    parameters: Dict[str, Any]
    verified_after: bool = False


class ComputerControlService:
    """
    Executes visible, permissioned, stoppable desktop & browser operations.
    Enforces strict platform & dependency honesty:
    - Never fakes dry-run success as an executed Windows operation.
    - Enforces emergency stop and HMAC approval tokens on all consequential actions.
    """

    def __init__(self, permissions: PermissionEngine) -> None:
        self.permissions = permissions
        self.emergency_stopped = False
        self.action_history: List[Dict[str, Any]] = []

    def emergency_stop(self) -> Dict[str, Any]:
        self.emergency_stopped = True
        return {"ok": True, "emergencyStopped": True, "timestamp": datetime.now(timezone.utc).isoformat()}

    def resume(self) -> Dict[str, Any]:
        self.emergency_stopped = False
        return {"ok": True, "emergencyStopped": False, "timestamp": datetime.now(timezone.utc).isoformat()}

    def diagnostics(self) -> Dict[str, Any]:
        is_win = platform.system() == "Windows"
        has_pywinauto = importlib.util.find_spec("pywinauto") is not None
        has_playwright = importlib.util.find_spec("playwright") is not None
        has_pyautogui = importlib.util.find_spec("pyautogui") is not None
        return {
            "platform": platform.system(),
            "windowsHost": is_win,
            "emergencyStopped": self.emergency_stopped,
            "libraries": {
                "pywinauto": has_pywinauto,
                "playwright": has_playwright,
                "pyautogui": has_pyautogui,
            },
            "status": "ready" if (is_win and has_pywinauto) else "blocked_requires_windows_host",
            "historyCount": len(self.action_history),
        }

    def list_windows(self) -> Dict[str, Any]:
        if platform.system() != "Windows":
            return {
                "ok": False,
                "status": "platform_unsupported",
                "platform": platform.system(),
                "windows": [],
                "error": "Active window enumeration requires Windows 10/11 with pywinauto (Mode A).",
            }
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            wins = [
                {"title": w.window_text(), "handle": int(w.handle), "visible": bool(w.is_visible())}
                for w in Desktop(backend="uia").windows()
                if w.window_text().strip()
            ]
            return {"ok": True, "status": "executed", "windows": wins}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "dependency_error", "windows": [], "error": str(exc)}

    def execute_action(
        self,
        action: AutomationAction,
        approval_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        if self.emergency_stopped:
            return {"ok": False, "status": "stopped", "error": "Emergency stop active. Resume before executing."}

        decision = self.permissions.evaluate(f"computer_use.{action.operation}", "external")
        if decision == "ask_every_time":
            if not approval_token or not self.permissions.verify_approval_token(action.action_id, approval_token):
                return {
                    "ok": False,
                    "status": "approval_required",
                    "error": f'Computer-use action "{action.operation}" requires an explicit owner approval token.',
                }

        if action.target_surface == "windows_desktop":
            if platform.system() != "Windows":
                return {
                    "ok": False,
                    "status": "platform_unsupported",
                    "platform": platform.system(),
                    "error": "Windows pywinauto GUI automation requires running AYAT on Windows 10/11 (Mode A).",
                }
            if importlib.util.find_spec("pywinauto") is None:
                return {
                    "ok": False,
                    "status": "dependency_missing",
                    "error": "pywinauto is not installed in the active Python environment.",
                }
            if action.operation == "list_windows":
                res = self.list_windows()
                self.action_history.append({"actionId": action.action_id, "operation": action.operation, "ok": res.get("ok")})
                return res

        if action.target_surface == "browser_playwright":
            if importlib.util.find_spec("playwright") is None:
                return {
                    "ok": False,
                    "status": "dependency_missing",
                    "error": "Python playwright package is not installed. Run `pip install playwright && playwright install chromium` on local host.",
                }

        return {
            "ok": False,
            "status": "blocked_unverified_operation",
            "error": f'Operation "{action.operation}" on "{action.target_surface}" requires an active Mode A Windows session.',
        }
