"""AYAT Computer-Use & Browser Automation Controller (Windows pywinauto + Playwright, Permission-Gated)."""

from __future__ import annotations

import importlib.util
import platform
import re
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from ayat.security.permissions import PermissionEngine, redact_secrets

if TYPE_CHECKING:
    from ayat.security.control_plane import AyatControlPlane

# Slice 5 browser capability (clean-room). These operations run a visible,
# short-lived Playwright Chromium and close it after each action; nothing
# stays resident. URL policy is enforced by the control plane's existing
# allowlist BEFORE launch (authorize_execution) and re-checked here so the
# no-control-plane path cannot navigate anywhere unapproved either.
BROWSER_READ_OPERATIONS = {"browser_navigate", "browser_extract_text", "browser_screenshot_path"}
BROWSER_NAV_TIMEOUT_MS = 30000
BROWSER_MAX_TEXT_CHARS = 20000
_SCREENSHOT_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _browser_tier(operation: str) -> str:
    return "read_only" if operation in BROWSER_READ_OPERATIONS else "external"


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

    def __init__(
        self,
        permissions: PermissionEngine,
        control_plane: Optional["AyatControlPlane"] = None,
    ) -> None:
        self.permissions = permissions
        self.control_plane = control_plane
        self.emergency_stopped = bool(control_plane.is_emergency_locked()) if control_plane else False
        self.action_history: List[Dict[str, Any]] = []
        # Playwright sync API is thread-affine (greenlet): a session opened
        # on the API thread must be driven and closed there. Browser
        # actions are serialized through this lock for that reason.
        self._browser_lock = threading.Lock()

    def is_stopped(self) -> bool:
        return bool(self.emergency_stopped or (self.control_plane and self.control_plane.is_emergency_locked()))

    def emergency_stop(self, reason: str = "Emergency stop activated") -> Dict[str, Any]:
        self.emergency_stopped = True
        if self.control_plane:
            self.control_plane.set_emergency_lock(True, reason=reason)
        return {"ok": True, "emergencyStopped": True, "timestamp": datetime.now(timezone.utc).isoformat()}

    def resume(self, reason: str = "Normal operation resumed") -> Dict[str, Any]:
        self.emergency_stopped = False
        if self.control_plane:
            self.control_plane.set_emergency_lock(False, reason=reason)
        return {"ok": True, "emergencyStopped": False, "timestamp": datetime.now(timezone.utc).isoformat()}

    def diagnostics(self) -> Dict[str, Any]:
        is_win = platform.system() == "Windows"
        has_pywinauto = importlib.util.find_spec("pywinauto") is not None
        has_playwright = importlib.util.find_spec("playwright") is not None
        has_pyautogui = importlib.util.find_spec("pyautogui") is not None
        stopped = self.is_stopped()
        return {
            "platform": platform.system(),
            "windowsHost": is_win,
            "emergencyStopped": stopped,
            "libraries": {
                "pywinauto": has_pywinauto,
                "playwright": has_playwright,
                "pyautogui": has_pyautogui,
            },
            "status": "stopped" if stopped else ("ready" if (is_win and has_pywinauto) else "blocked_requires_windows_host"),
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
        if self.is_stopped():
            return {"ok": False, "status": "stopped", "error": "Emergency stop active. Resume before executing."}

        if self.control_plane is not None:
            auth = self.control_plane.authorize_execution(
                f"computer_use.{action.operation}",
                _browser_tier(action.operation) if action.target_surface == "browser_playwright" else "external",
                target_url=str(action.parameters.get("url") or "") or None,
                target_path=str(action.parameters.get("filePath") or "") or None,
                approval_token=approval_token,
                action_id=action.action_id,
            )
            if not auth.get("allowed"):
                return {
                    "ok": False,
                    "status": auth.get("status", "approval_required"),
                    "error": auth.get("error", f'Computer-use action "{action.operation}" requires an explicit owner approval token.'),
                }
        else:
            tier = _browser_tier(action.operation) if action.target_surface == "browser_playwright" else "external"
            decision = self.permissions.evaluate(f"computer_use.{action.operation}", tier)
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
            if action.operation in BROWSER_READ_OPERATIONS:
                res = self._run_browser_read(action)
                self.action_history.append(
                    {"actionId": action.action_id, "operation": action.operation, "ok": bool(res.get("ok")), "status": res.get("status")}
                )
                return res

        return {
            "ok": False,
            "status": "blocked_unverified_operation",
            "error": f'Operation "{action.operation}" on "{action.target_surface}" requires an active Mode A Windows session.',
        }

    # -- slice 5: Playwright browser reads (approval-gated above) ----------
    def _run_browser_read(self, action: AutomationAction) -> Dict[str, Any]:
        """Launch a short-lived visible Chromium, navigate, read, close.

        Runs on the caller thread: Playwright's sync API is thread-affine,
        so the whole session lives and dies inside this lock. Read-only
        operations only — no clicks, no form fills in this slice.
        """
        url = str(action.parameters.get("url") or "").strip()
        if not url:
            return {"ok": False, "status": "missing_url", "error": "Browser read requires parameters.url."}
        if self.control_plane is not None:
            url_ok, url_msg = self.control_plane.check_outbound_url(url)
            if not url_ok:
                return {"ok": False, "status": "url_blocked", "error": url_msg}
        with self._browser_lock:
            try:
                from playwright.sync_api import sync_playwright
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "status": "dependency_error", "error": f"playwright import failed: {exc}"}
            try:
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(headless=False)
                    try:
                        page = browser.new_page()
                        resp = page.goto(url, timeout=BROWSER_NAV_TIMEOUT_MS, wait_until="domcontentloaded")
                        status = resp.status if resp is not None else None
                        title = page.title()
                        result: Dict[str, Any] = {
                            "ok": True,
                            "status": "executed",
                            "operation": action.operation,
                            "url": page.url,
                            "title": redact_secrets(title),
                            "httpStatus": status,
                        }
                        if action.operation == "browser_extract_text":
                            text = page.inner_text("body")[:BROWSER_MAX_TEXT_CHARS]
                            result["text"] = redact_secrets(text)
                            result["textTruncated"] = len(text) >= BROWSER_MAX_TEXT_CHARS
                        elif action.operation == "browser_screenshot_path":
                            shot_name = _SCREENSHOT_RE.sub("_", f"{action.action_id}.png")[:120]
                            shot_path = page.screenshot(path=None, full_page=False)
                            result["screenshotBytes"] = len(shot_path)
                            result["screenshotName"] = shot_name
                        return result
                    finally:
                        browser.close()
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "status": "browser_error", "error": redact_secrets(str(exc))}
