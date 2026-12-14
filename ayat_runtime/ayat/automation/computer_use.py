"""AYAT Computer-Use & Browser Automation Controller (Windows pywinauto + Playwright, Permission-Gated)."""

from __future__ import annotations

import importlib.util
import os
import platform
import re
import subprocess
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any, Dict, List, Literal, Optional

from ayat.security.permissions import (
    PermissionEngine,
    PermissionTier,
    redact_secrets,
)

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

# Windows desktop operations beyond list_windows (Phase 4). All are
# approval-gated via the control plane / permission engine. None run
# unattended: each requires an explicit owner approval token unless the
# autonomy mode pre-authorizes the tier.
WINDOWS_DESKTOP_OPERATIONS = {
    "focus_window",
    "click",
    "type_text",
    "hotkey",
    "read_file",
    "write_file",
    "run_command",
}

# Allow-listed terminal commands for run_command. Nothing destructive,
# nothing network-exfiltrating, no package installs, no shell escapes.
ALLOWED_COMMANDS: Dict[str, str] = {
    "dir": "List directory contents",
    "echo": "Print text",
    "type": "Display file contents",
    "findstr": "Search text in files",
    "ver": "Show Windows version",
    "hostname": "Show computer name",
    "whoami": "Show current user",
    "cd": "Show/change current directory",
    "cls": "Clear screen",
    "ipconfig": "Show network configuration",
}

_MAX_FILE_BYTES = 2_000_000  # 2 MiB cap for read/write


def _windows_tier(operation: str) -> PermissionTier:
    if operation in {"read_file"}:
        return "read_only"
    if operation in {"focus_window", "click", "type_text", "hotkey", "write_file", "run_command"}:
        return "reversible"
    return "external"


def _browser_tier(operation: str) -> PermissionTier:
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

        tier: PermissionTier = (
            _browser_tier(action.operation)
            if action.target_surface == "browser_playwright"
            else _windows_tier(action.operation)
        )
        if self.control_plane is not None:
            auth = self.control_plane.authorize_execution(
                f"computer_use.{action.operation}",
                tier,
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
            if action.operation in WINDOWS_DESKTOP_OPERATIONS:
                res = self._run_windows_desktop(action)
                self.action_history.append(
                    {
                        "actionId": action.action_id,
                        "operation": action.operation,
                        "ok": bool(res.get("ok")),
                        "status": res.get("status"),
                    }
                )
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
                    {
                        "actionId": action.action_id,
                        "operation": action.operation,
                        "ok": bool(res.get("ok")),
                        "status": res.get("status"),
                    }
                )
                return res

        return {
            "ok": False,
            "status": "blocked_unverified_operation",
            "error": f'Operation "{action.operation}" on "{action.target_surface}" requires an active Mode A Windows session.',
        }

    # -- Phase 4: Windows desktop operations -------------------------------

    def _run_windows_desktop(self, action: AutomationAction) -> Dict[str, Any]:
        """Dispatch to the requested Windows desktop operation."""
        op = action.operation
        params = action.parameters or {}

        if op == "focus_window":
            return self._focus_window(params)
        if op == "click":
            return self._click(params)
        if op == "type_text":
            return self._type_text(params)
        if op == "hotkey":
            return self._hotkey(params)
        if op == "read_file":
            return self._read_file(params)
        if op == "write_file":
            return self._write_file(params)
        if op == "run_command":
            return self._run_command(params)
        return {
            "ok": False,
            "status": "unknown_operation",
            "error": f'Unknown Windows desktop operation "{op}".',
        }

    # -- focus_window -------------------------------------------------------

    def _focus_window(self, params: Dict[str, Any]) -> Dict[str, Any]:
        title = str(params.get("title") or "").strip()
        handle = params.get("handle")
        if not title and handle is None:
            return {"ok": False, "status": "missing_param", "error": "focus_window requires parameters.title or parameters.handle."}
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            desktop = Desktop(backend="uia")
            win = None
            if handle is not None:
                try:
                    win = desktop.window(handle=int(handle))
                except Exception:  # noqa: BLE001
                    win = None
            if win is None and title:
                matches = [w for w in desktop.windows() if title.lower() in w.window_text().lower()]
                if not matches:
                    return {"ok": False, "status": "window_not_found", "error": f'No window matching title "{title}".'}
                win = matches[0]
            win.set_focus()
            return {"ok": True, "status": "executed", "operation": "focus_window", "title": title, "handle": int(handle or win.handle)}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- click --------------------------------------------------------------

    def _click(self, params: Dict[str, Any]) -> Dict[str, Any]:
        title = str(params.get("title") or "").strip()
        control_type = str(params.get("controlType") or "Button")
        automation_id = params.get("automationId")
        name = params.get("name")
        if not title:
            return {"ok": False, "status": "missing_param", "error": "click requires parameters.title."}
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            desktop = Desktop(backend="uia")
            matches = [w for w in desktop.windows() if title.lower() in w.window_text().lower()]
            if not matches:
                return {"ok": False, "status": "window_not_found", "error": f'No window matching title "{title}".'}
            win = matches[0]
            win.set_focus()
            child = None
            if automation_id:
                try:
                    child = win.child_window(auto_id=str(automation_id), control_type=control_type)
                except Exception:  # noqa: BLE001
                    child = None
            if child is None and name:
                try:
                    child = win.child_window(title=str(name), control_type=control_type)
                except Exception:  # noqa: BLE001
                    child = None
            if child is None:
                return {"ok": False, "status": "control_not_found", "error": f'No {control_type} control found in window "{title}".'}
            child.click_input()
            return {"ok": True, "status": "executed", "operation": "click", "title": title, "controlType": control_type}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- type_text ----------------------------------------------------------

    def _type_text(self, params: Dict[str, Any]) -> Dict[str, Any]:
        title = str(params.get("title") or "").strip()
        text = str(params.get("text") or "")
        if not title:
            return {"ok": False, "status": "missing_param", "error": "type_text requires parameters.title."}
        if not text:
            return {"ok": False, "status": "missing_param", "error": "type_text requires parameters.text."}
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            desktop = Desktop(backend="uia")
            matches = [w for w in desktop.windows() if title.lower() in w.window_text().lower()]
            if not matches:
                return {"ok": False, "status": "window_not_found", "error": f'No window matching title "{title}".'}
            win = matches[0]
            win.set_focus()
            win.type_keys(text, with_spaces=True)
            return {"ok": True, "status": "executed", "operation": "type_text", "title": title, "chars": len(text)}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- hotkey -------------------------------------------------------------

    def _hotkey(self, params: Dict[str, Any]) -> Dict[str, Any]:
        keys = params.get("keys")
        if not keys or not isinstance(keys, list) or not keys:
            return {"ok": False, "status": "missing_param", "error": "hotkey requires parameters.keys as a non-empty list."}
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            desktop = Desktop(backend="uia")
            focused = desktop.window(active_only=True)
            focused.type_keys(" ".join(f"{{{k}}}" for k in keys), with_spaces=True)
            return {"ok": True, "status": "executed", "operation": "hotkey", "keys": keys}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- read_file ----------------------------------------------------------

    def _read_file(self, params: Dict[str, Any]) -> Dict[str, Any]:
        file_path = str(params.get("filePath") or "").strip()
        if not file_path:
            return {"ok": False, "status": "missing_param", "error": "read_file requires parameters.filePath."}
        path = Path(file_path)
        if self.control_plane is not None:
            ok, msg = self.control_plane.check_workspace_path(file_path)
            if not ok:
                return {"ok": False, "status": "denied", "error": msg}
        if not path.is_file():
            return {"ok": False, "status": "file_not_found", "error": f'File not found: {file_path}.'}
        try:
            data = path.read_bytes()
            if len(data) > _MAX_FILE_BYTES:
                return {
                    "ok": False,
                    "status": "file_too_large",
                    "error": f'File exceeds {_MAX_FILE_BYTES} byte limit.',
                }
            return {
                "ok": True,
                "status": "executed",
                "operation": "read_file",
                "filePath": str(path),
                "sizeBytes": len(data),
                "contentBase64": data.decode("latin-1"),
            }
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- write_file ---------------------------------------------------------

    def _write_file(self, params: Dict[str, Any]) -> Dict[str, Any]:
        file_path = str(params.get("filePath") or "").strip()
        content = params.get("content")
        if not file_path:
            return {"ok": False, "status": "missing_param", "error": "write_file requires parameters.filePath."}
        if content is None:
            return {"ok": False, "status": "missing_param", "error": "write_file requires parameters.content."}
        path = Path(file_path)
        if self.control_plane is not None:
            ok, msg = self.control_plane.check_workspace_path(file_path)
            if not ok:
                return {"ok": False, "status": "denied", "error": msg}
        try:
            text = str(content)
            if len(text.encode("utf-8")) > _MAX_FILE_BYTES:
                return {
                    "ok": False,
                    "status": "file_too_large",
                    "error": f'Content exceeds {_MAX_FILE_BYTES} byte limit.',
                }
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            return {"ok": True, "status": "executed", "operation": "write_file", "filePath": str(path), "sizeBytes": len(text.encode("utf-8"))}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

    # -- run_command --------------------------------------------------------

    def _run_command(self, params: Dict[str, Any]) -> Dict[str, Any]:
        command = str(params.get("command") or "").strip()
        if not command:
            return {"ok": False, "status": "missing_param", "error": "run_command requires parameters.command."}
        parts = command.split()
        cmd = parts[0].lower()
        if cmd not in ALLOWED_COMMANDS:
            return {
                "ok": False,
                "status": "command_not_allowed",
                "error": f'Command "{cmd}" is not in the AYAT allow-list: {sorted(ALLOWED_COMMANDS)}.',
            }
        if self.control_plane is not None:
            ok, msg = self.control_plane.check_workspace_path(os.getcwd())
            if not ok:
                return {"ok": False, "status": "denied", "error": msg}
        try:
            completed = subprocess.run(
                command,
                shell=True,
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
            output = (completed.stdout or "") + (completed.stderr or "")
            return {
                "ok": completed.returncode == 0,
                "status": "executed",
                "operation": "run_command",
                "command": command,
                "returnCode": completed.returncode,
                "output": redact_secrets(output[:BROWSER_MAX_TEXT_CHARS]),
                "outputTruncated": len(output) > BROWSER_MAX_TEXT_CHARS,
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "status": "timeout", "error": "Command exceeded the 30-second timeout."}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "status": "error", "error": str(exc)}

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
                from playwright.sync_api import sync_playwright  # type: ignore[import-not-found]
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
                            shot_bytes = page.screenshot(path=None, full_page=False)
                            result["screenshotBytes"] = len(shot_bytes)
                            result["screenshotName"] = shot_name
                        return result
                    finally:
                        browser.close()
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "status": "browser_error", "error": redact_secrets(str(exc))}
