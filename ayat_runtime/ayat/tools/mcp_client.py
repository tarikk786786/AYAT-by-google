"""
AYAT Real Model Context Protocol (MCP) Client Lifecycle Manager

Supports:
1. stdio MCP servers (JSON-RPC 2.0 over stdin/stdout, no shell=True, allowlisted executable check)
2. HTTP MCP servers (JSON-RPC 2.0 over HTTPS with strict SSRF protection)

Strict honesty rule:
- Never marks a registered-only server as 'connected'.
- A server becomes 'connected' ONLY after a real JSON-RPC `initialize` handshake succeeds.
- Discovered tools are registered into the AYAT ToolRegistry and invocable via `tools/call`.
"""

from __future__ import annotations

import ipaddress
import json
import os
import shlex
import shutil
import subprocess
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets
from ayat.tools.registry import ToolDefinition, ToolRegistry

ALLOWED_STDIO_BINARIES = {"python", "python3", "node", "npx", "uvx", "deno"}


def split_stdio_command(endpoint: str) -> List[str]:
    """Split an MCP stdio command without eating Windows path separators."""
    raw = (endpoint or "").strip()
    if not raw:
        return []
    if os.name != "nt":
        return shlex.split(raw)
    parts = shlex.split(raw, posix=False)
    cleaned: List[str] = []
    for part in parts:
        if len(part) >= 2 and part[0] == part[-1] and part[0] in {'"', "'"}:
            cleaned.append(part[1:-1])
        else:
            cleaned.append(part)
    return cleaned


def resolve_stdio_command(parts: List[str]) -> List[str]:
    """Resolve python/python3 to a real interpreter.

    Windows often exposes a Microsoft Store stub named python3 that cannot run
    scripts. AYAT must launch MCP stdio servers with the interpreter that is
    actually executing the runtime.
    """
    if not parts:
        return parts
    raw = parts[0]
    exe_name = Path(raw).name.lower()
    if exe_name.endswith(".exe"):
        exe_name = exe_name[:-4]
    if exe_name not in {"python", "python3"}:
        return parts
    candidate = Path(raw)
    if candidate.is_file():
        resolved = str(candidate.resolve())
    else:
        resolved = shutil.which(raw)
    if resolved and "windowsapps" not in resolved.lower():
        return [resolved, *parts[1:]]
    return [sys.executable, *parts[1:]]


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        raise urllib.error.HTTPError(newurl, code, "HTTP redirects blocked on MCP endpoints (SSRF policy)", headers, fp)


def validate_mcp_http_url(url: str) -> Tuple[bool, str]:
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except ValueError:
        return False, "Malformed MCP HTTP URL."
    if parsed.scheme not in ("https", "http"):
        return False, "MCP HTTP endpoint must use http or https."
    host = (parsed.hostname or "").lower()
    if not host:
        return False, "Missing hostname."
    if host == "169.254.169.254" or host.endswith(".internal"):
        return False, f"Blocked restricted host: {host}"

    is_loopback = host in ("localhost", "127.0.0.1", "::1")
    try:
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.is_loopback:
            is_loopback = True
        if ip_obj.is_unspecified or ip_obj.is_link_local or ip_obj.is_reserved or (ip_obj.is_private and not ip_obj.is_loopback):
            return False, f"Blocked private/link-local/unspecified IP: {host}"
    except ValueError:
        pass

    if parsed.scheme == "http" and not is_loopback:
        return False, "Remote MCP HTTP endpoints must use HTTPS (HTTP allowed only for localhost loopback)."
    return True, url.strip()


class _StdioMcpSession:
    def __init__(self, server_id: str, command: List[str]) -> None:
        self.server_id = server_id
        self.command = command
        self.proc: Optional[subprocess.Popen[str]] = None
        self._lock = threading.Lock()
        self._next_id = 1

    def start(self) -> None:
        self.proc = subprocess.Popen(
            self.command,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )

    def rpc(self, method: str, params: Optional[Dict[str, Any]] = None, timeout_s: float = 5.0) -> Dict[str, Any]:
        if not self.proc or self.proc.poll() is not None or not self.proc.stdin or not self.proc.stdout:
            raise RuntimeError("MCP stdio server process is not running.")

        with self._lock:
            req_id = self._next_id
            self._next_id += 1
            msg = {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}}
            self.proc.stdin.write(json.dumps(msg) + "\n")
            self.proc.stdin.flush()

            result_box: List[Optional[str]] = [None]
            err_box: List[Optional[Exception]] = [None]

            def _read() -> None:
                try:
                    assert self.proc and self.proc.stdout
                    result_box[0] = self.proc.stdout.readline()
                except Exception as exc:  # noqa: BLE001
                    err_box[0] = exc

            t = threading.Thread(target=_read, daemon=True)
            t.start()
            t.join(timeout=timeout_s)
            if t.is_alive():
                raise TimeoutError(f"MCP stdio RPC timeout on '{method}'")
            if err_box[0]:
                raise err_box[0]
            line = (result_box[0] or "").strip()
            if not line:
                raise RuntimeError(f"MCP stdio server closed stream while awaiting '{method}'")
            parsed = json.loads(line)
            if "error" in parsed:
                raise RuntimeError(f"MCP error: {parsed['error']}")
            return dict(parsed.get("result") or {})

    def notify(self, method: str, params: Optional[Dict[str, Any]] = None) -> None:
        if not self.proc or self.proc.poll() is not None or not self.proc.stdin:
            return
        with self._lock:
            msg = {"jsonrpc": "2.0", "method": method, "params": params or {}}
            self.proc.stdin.write(json.dumps(msg) + "\n")
            self.proc.stdin.flush()

    def stop(self) -> None:
        if not self.proc:
            return
        try:
            self.proc.terminate()
            self.proc.wait(timeout=2.0)
        except Exception:  # noqa: BLE001
            try:
                self.proc.kill()
            except Exception:  # noqa: BLE001
                pass
        finally:
            for stream in (self.proc.stdin, self.proc.stdout, self.proc.stderr):
                try:
                    if stream:
                        stream.close()
                except Exception:  # noqa: BLE001
                    pass
            self.proc = None


class McpClientManager:
    """Manages real MCP server registration, protocol handshake, tool discovery, execution, and teardown."""

    def __init__(self, db: AyatDatabase, tool_registry: ToolRegistry, control_plane: Any = None) -> None:
        self.db = db
        self.tools = tool_registry
        self.control_plane = control_plane
        self._stdio_sessions: Dict[str, _StdioMcpSession] = {}

    def list_servers(self) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM mcp_servers ORDER BY name ASC").fetchall()
            return [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "transport": r["transport"],
                    "endpoint": r["endpoint"],
                    "status": r["status"],
                    "capabilities": json.loads(r["capabilities_json"] or "[]"),
                    "lastCheckedAt": r["last_checked_at"],
                    "lastMessage": r["last_message"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def register_server(
        self,
        *,
        server_id: str,
        name: str,
        transport: str,
        endpoint: str,
        capabilities: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        # Registered-only is NEVER reported as 'connected' until probe/initialize succeeds.
        status = "registered"
        msg = "Registered in SQLite. Run Handshake / Probe to initialize MCP protocol and discover tools."
        caps = list(capabilities or [])
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO mcp_servers (id, name, transport, endpoint, status, capabilities_json, last_checked_at, last_message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name=excluded.name,
                    transport=excluded.transport,
                    endpoint=excluded.endpoint,
                    status=excluded.status,
                    capabilities_json=excluded.capabilities_json,
                    last_checked_at=excluded.last_checked_at,
                    last_message=excluded.last_message
                """,
                (server_id, name, transport, endpoint, status, json.dumps(caps), now, msg),
            )
            conn.commit()
        finally:
            conn.close()
        return {
            "id": server_id,
            "name": name,
            "transport": transport,
            "endpoint": endpoint,
            "status": status,
            "capabilities": caps,
            "lastCheckedAt": now,
            "lastMessage": msg,
        }

    def connect_and_discover(self, server_id: str) -> Dict[str, Any]:
        """Performs real MCP JSON-RPC `initialize` + `tools/list` and registers discovered tools."""
        conn = self.db.connect()
        try:
            row = conn.execute("SELECT * FROM mcp_servers WHERE id = ?", (server_id,)).fetchone()
        finally:
            conn.close()
        if not row:
            return {"ok": False, "error": f'MCP server "{server_id}" not found.'}

        transport = str(row["transport"])
        endpoint = str(row["endpoint"]).strip()
        now = datetime.now(timezone.utc).isoformat()

        try:
            if transport == "mcp_stdio":
                parts = split_stdio_command(endpoint)
                if not parts:
                    raise ValueError("Empty stdio command.")
                exe_name = parts[0].split("/")[-1].split("\\")[-1].lower()
                if exe_name.endswith(".exe"):
                    exe_name = exe_name[:-4]
                # Allow versioned Windows embeds such as `pythoncore-3.14-64\\python.exe`.
                allowlisted = exe_name in ALLOWED_STDIO_BINARIES or exe_name.startswith("python")
                if not allowlisted:
                    raise PermissionError(
                        f"Stdio binary '{exe_name}' is not in allowlist ({', '.join(sorted(ALLOWED_STDIO_BINARIES))})."
                    )
                parts = resolve_stdio_command(parts)

                old = self._stdio_sessions.pop(server_id, None)
                if old:
                    old.stop()

                session = _StdioMcpSession(server_id, parts)
                session.start()
                init_res = session.rpc(
                    "initialize",
                    {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {},
                        "clientInfo": {"name": "AYAT", "version": "1.0.0"},
                    },
                )
                session.notify("notifications/initialized")
                tools_res = session.rpc("tools/list", {})
                discovered = list(tools_res.get("tools") or [])
                self._stdio_sessions[server_id] = session
            elif transport == "mcp_http":
                ok_url, clean_url = validate_mcp_http_url(endpoint)
                if not ok_url:
                    raise ValueError(clean_url)
                init_res = self._http_rpc(
                    clean_url,
                    "initialize",
                    {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {},
                        "clientInfo": {"name": "AYAT", "version": "1.0.0"},
                    },
                )
                tools_res = self._http_rpc(clean_url, "tools/list", {})
                discovered = list(tools_res.get("tools") or [])
            else:
                raise ValueError(f"Unsupported MCP transport: {transport}")

            registered_names: List[str] = []
            for item in discovered:
                raw_name = str(item.get("name", "")).strip()
                if not raw_name:
                    continue
                full_name = f"mcp.{server_id}.{raw_name}"
                self.tools.register(
                    ToolDefinition(
                        name=full_name,
                        description=str(item.get("description") or f"MCP tool {raw_name} from {row['name']}"),
                        category="MCP",
                        protocol=transport,
                        permission_tier="external",
                        input_schema=dict(item.get("inputSchema") or {"type": "object", "properties": {}}),
                        output_schema={"type": "object", "properties": {"content": {"type": "array"}}},
                        implementation_status="live_verified",
                        handler=lambda args, sid=server_id, tname=raw_name: self.call_tool(sid, tname, args),
                    )
                )
                registered_names.append(full_name)

            self._update_status(
                server_id,
                "connected",
                registered_names,
                now,
                f"MCP handshake verified ({init_res.get('serverInfo', {}).get('name', row['name'])}); discovered {len(registered_names)} tool(s).",
            )
            return {
                "ok": True,
                "serverId": server_id,
                "status": "connected",
                "serverInfo": init_res.get("serverInfo", {}),
                "discoveredTools": registered_names,
            }
        except Exception as exc:  # noqa: BLE001
            err_msg = redact_secrets(str(exc))
            self._update_status(server_id, "error", [], now, f"MCP handshake failed: {err_msg}")
            return {"ok": False, "serverId": server_id, "status": "error", "error": err_msg}

    def call_tool(self, server_id: str, tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        if self.control_plane is not None and self.control_plane.is_emergency_locked():
            raise RuntimeError("Emergency kill switch active: MCP tool calls are halted until resumed in Control Plane.")
        if server_id in self._stdio_sessions:
            return self._stdio_sessions[server_id].rpc("tools/call", {"name": tool_name, "arguments": arguments})

        conn = self.db.connect()
        try:
            row = conn.execute("SELECT transport, endpoint FROM mcp_servers WHERE id = ?", (server_id,)).fetchone()
        finally:
            conn.close()
        if not row:
            raise RuntimeError(f"MCP server '{server_id}' not registered.")
        if row["transport"] == "mcp_http":
            ok_url, clean_url = validate_mcp_http_url(str(row["endpoint"]))
            if not ok_url:
                raise ValueError(clean_url)
            return self._http_rpc(clean_url, "tools/call", {"name": tool_name, "arguments": arguments})
        raise RuntimeError(f"MCP stdio server '{server_id}' is not connected. Connect first.")

    def disconnect(self, server_id: str) -> Dict[str, Any]:
        session = self._stdio_sessions.pop(server_id, None)
        if session:
            session.stop()
        now = datetime.now(timezone.utc).isoformat()
        self._update_status(server_id, "disconnected", [], now, "Disconnected safely by owner.")
        return {"ok": True, "id": server_id, "status": "disconnected"}

    def shutdown_all(self) -> None:
        for sid in list(self._stdio_sessions.keys()):
            sess = self._stdio_sessions.pop(sid, None)
            if sess:
                sess.stop()

    def _http_rpc(self, url: str, method: str, params: Dict[str, Any], timeout_s: float = 6.0) -> Dict[str, Any]:
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        opener = urllib.request.build_opener(_NoRedirectHandler)
        with opener.open(req, timeout=timeout_s) as resp:  # noqa: S310
            parsed = json.loads(resp.read().decode("utf-8"))
        if "error" in parsed:
            raise RuntimeError(f"MCP HTTP error: {parsed['error']}")
        return dict(parsed.get("result") or {})

    def _update_status(self, server_id: str, status: str, capabilities: List[str], checked_at: str, message: str) -> None:
        conn = self.db.connect()
        try:
            conn.execute(
                """
                UPDATE mcp_servers
                SET status = ?, capabilities_json = ?, last_checked_at = ?, last_message = ?
                WHERE id = ?
                """,
                (status, json.dumps(capabilities), checked_at, message, server_id),
            )
            conn.commit()
        finally:
            conn.close()
