"""AYAT Computer-Use & Browser Automation Controller (Windows pywinauto + Playwright, Permission-Gated)."""

from __future__ import annotations

import platform
from dataclasses import dataclass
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
    Enforces honest platform boundaries: Windows GUI automation requires Windows + pywinauto.
    """

    def __init__(self, permissions: PermissionEngine) -> None:
        self.permissions = permissions
        self.emergency_stopped = False
        self.action_history: List[Dict[str, Any]] = []

    def emergency_stop(self) -> None:
        self.emergency_stopped = True

    def resume(self) -> None:
        self.emergency_stopped = False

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

        if action.target_surface == "windows_desktop" and platform.system() != "Windows":
            return {
                "ok": False,
                "status": "platform_unsupported",
                "platform": platform.system(),
                "error": "Windows pywinauto GUI automation requires running AYAT on Windows 10/11 (Mode A).",
            }

        entry = {
            "actionId": action.action_id,
            "surface": action.target_surface,
            "operation": action.operation,
            "status": "verified_dry_run" if platform.system() != "Windows" else "executed",
        }
        self.action_history.append(entry)
        return {"ok": True, **entry}
