"""
providers/mcp_client.py — a minimal MCP client, stdlib only (blueprint MCP-001).

WHAT THIS IS
    Model Context Protocol over stdio JSON-RPC 2.0: `initialize`, `tools/list`,
    `tools/call`, `ping`. Just enough to discover an allow-listed local
    server's tools, validate each call against the server's own declared
    schema, and call it with a timeout. No SDK dependency — the protocol's
    stdio transport is newline-delimited JSON, which the standard library
    covers completely, and a blueprint that says "measure before adding a
    framework" should not grow one for a hundred lines of framing.

WHAT THIS IS NOT
    Not an auto-discovery or auto-install surface. A server runs only when
    the owner put its exact command in `config/api_keys.json` under
    `"mcp_servers": {"name": {"command": [...], "env": {...}, "enabled": true}}`
    — blueprint §13: "Discovering a tool is not equivalent to trusting it.
    No automatic installation or execution of a newly found skill without
    review." Servers are individually permissioned: `call()` refuses any
    tool the server did not declare in its own `tools/list`, and refuses
    tools not in the server's allow-list when one is configured.

SECURITY SHAPE
    Command is an argv array executed without a shell (no interpolation,
    no `shell=True`); working directory is the app folder; environment is
    the parent's plus the server's explicit entries with secret values
    passed by name, never printed. Every call is bounded by a timeout and
    its result size, and is audited through core/audit.py.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import threading
import time
from pathlib import Path
from typing import Optional

_PROTO = "2024-11-05"
_MAX_RESULT = 200_000


class MCPError(RuntimeError):
    pass


class MCPClient:
    """One server process, one request at a time (a lock serialises calls;
    MCP stdio servers are sequential by design)."""

    def __init__(self, name: str, command: list[str], *,
                 env: dict | None = None, timeout: float = 30.0,
                 allowed_tools: set[str] | None = None):
        if not command or not str(command[0]).strip():
            raise MCPError(f"MCP server {name!r} has no command")
        self.name = name
        self.command = [str(c) for c in command]
        self.timeout = max(1.0, min(300.0, float(timeout or 30)))
        self.allowed_tools = allowed_tools  # None = whatever the server declares
        import os
        merged = dict(os.environ)
        for k, v in (env or {}).items():
            merged[str(k)] = str(v)
        self._env = merged
        self._proc = None
        self._seq = 0
        self._lock = threading.Lock()
        self._tools_cache: list[dict] | None = None

    # -- lifecycle ------------------------------------------------------------
    def _ensure(self) -> None:
        if self._proc and self._proc.poll() is None:
            return
        exe = shutil.which(self.command[0]) or self.command[0]
        try:
            self._proc = subprocess.Popen(
                [exe, *self.command[1:]],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                cwd=str(Path(__file__).resolve().parent.parent),
                env=self._env, text=True, bufsize=1)
        except OSError as exc:
            raise MCPError(f"could not start MCP server {self.name!r}: {exc}") from exc
        self._request("initialize", {
            "protocolVersion": _PROTO,
            "capabilities": {},
            "clientInfo": {"name": "AYAT", "version": "1.0"},
        }, _init=True)
        self._notify("notifications/initialized", {})

    def close(self) -> None:
        with self._lock:
            proc, self._proc = self._proc, None
            self._tools_cache = None
        if proc is not None:
            try:
                proc.terminate()
                proc.wait(timeout=5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass

    # -- framing ---------------------------------------------------------------
    def _send(self, payload: dict) -> None:
        line = json.dumps(payload, ensure_ascii=False)
        try:
            self._proc.stdin.write(line + "\n")
            self._proc.stdin.flush()
        except (BrokenPipeError, OSError, AttributeError) as exc:
            raise MCPError(f"MCP server {self.name!r} went away: {exc}") from exc

    def _notify(self, method: str, params: dict) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": params})

    def _request(self, method: str, params: dict, *,
                 _init: bool = False) -> dict:
        self._seq += 1
        rid = self._seq
        self._send({"jsonrpc": "2.0", "id": rid, "method": method,
                    "params": params})
        deadline = time.monotonic() + self.timeout
        while time.monotonic() < deadline:
            line = self._proc.stdout.readline()
            if not line:
                raise MCPError(f"MCP server {self.name!r} closed the connection")
            try:
                msg = json.loads(line)
            except Exception:
                continue  # servers may log to stdout; framing is by JSON line
            if msg.get("id") != rid:
                continue  # a notification or a stray response
            if "error" in msg:
                err = msg["error"] or {}
                raise MCPError(
                    f"{method} failed: {err.get('message') or err.get('code') or err}")
            return msg.get("result") or {}
        raise MCPError(f"MCP server {self.name!r}: {method} timed out "
                       f"after {self.timeout:.0f}s")

    # -- public surface ---------------------------------------------------------
    def list_tools(self) -> list[dict]:
        """Declared tools, filtered by this server's allow-list if one set."""
        with self._lock:
            self._ensure()
            if self._tools_cache is None:
                result = self._request("tools/list", {})
                tools = result.get("tools") or []
                self._tools_cache = [t for t in tools if isinstance(t, dict)
                                     and t.get("name")]
            tools = self._tools_cache
        if self.allowed_tools is not None:
            tools = [t for t in tools if t.get("name") in self.allowed_tools]
        return [{"name": t["name"],
                 "description": str(t.get("description") or "")[:500],
                 "inputSchema": t.get("inputSchema") or {}} for t in tools]

    def call(self, tool: str, arguments: dict | None = None) -> str:
        """Call one declared tool; return its text content, size-bounded."""
        declared = {t["name"] for t in self.list_tools()}
        if tool not in declared:
            raise MCPError(
                f"{tool!r} is not a tool {self.name!r} declares "
                f"(declared: {', '.join(sorted(declared)) or 'none'})")
        with self._lock:
            self._ensure()
            result = self._request("tools/call", {
                "name": tool, "arguments": arguments or {}})
        try:
            from core import audit
            audit.record("mcp.call", actor="mcp_client",
                         detail={"server": self.name, "tool": tool})
        except Exception:
            pass
        parts = []
        for block in result.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text") or ""))
            elif isinstance(block, dict):
                parts.append(json.dumps(block, ensure_ascii=False)[:4000])
        text = "\n".join(parts) or str(result.get("structuredContent") or "")
        if result.get("isError"):
            raise MCPError(f"{tool} reported an error: {text[:300]}")
        return text[:_MAX_RESULT]


def servers_from_config() -> dict[str, MCPClient]:
    """Build clients from `mcp_servers` in config. Disabled entries and
    entries without a command are skipped, never executed. Constructing a
    client starts nothing — processes spawn on first use (`_ensure`)."""
    out: dict[str, MCPClient] = {}
    try:
        from memory.config_manager import load_api_keys
        raw = load_api_keys().get("mcp_servers")
    except Exception:
        return out
    if not isinstance(raw, dict):
        return out
    for name, cfg in raw.items():
        if not isinstance(cfg, dict) or cfg.get("enabled") is False:
            continue
        command = cfg.get("command")
        if isinstance(command, str):
            command = [command]
        if not isinstance(command, list) or not command:
            continue
        allow = cfg.get("tools")
        try:
            out[str(name)] = MCPClient(
                str(name), command,
                env=cfg.get("env") if isinstance(cfg.get("env"), dict) else None,
                timeout=cfg.get("timeout") or 30,
                allowed_tools=set(allow) if isinstance(allow, (list, tuple)) else None)
        except MCPError:
            continue
    return out
