"""AYAT Central Tool, Skill & MCP Registry with Schema Validation, Permission Gating, Verification & SQLite History."""

from __future__ import annotations

import json
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Literal, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import PermissionEngine, PermissionTier, redact_secrets

if TYPE_CHECKING:
    from ayat.security.control_plane import AyatControlPlane

ImplementationStatus = Literal["live_verified", "requires_credentials", "requires_windows_host"]


@dataclass
class ToolDefinition:
    name: str
    description: str
    category: str
    protocol: str
    permission_tier: PermissionTier
    input_schema: Dict[str, Any]
    handler: Callable[[Dict[str, Any]], Dict[str, Any]]
    output_schema: Dict[str, Any] = field(default_factory=lambda: {"type": "object"})
    timeout_s: float = 15.0
    implementation_status: ImplementationStatus = "live_verified"
    enabled: bool = True
    version: str = "1.1.0"
    supported_platforms: List[str] = field(default_factory=lambda: ["windows", "linux"])
    resource_tier: str = "lightweight"
    tested: bool = True


class ToolRegistry:
    MAX_IDEMPOTENCY_CACHE = 512

    def __init__(
        self,
        db: AyatDatabase,
        permissions: PermissionEngine,
        control_plane: Optional["AyatControlPlane"] = None,
    ) -> None:
        self.db = db
        self.permissions = permissions
        self.control_plane = control_plane
        self._tools: Dict[str, ToolDefinition] = {}
        self._idempotency_cache: OrderedDict[str, Dict[str, Any]] = OrderedDict()

    def register(self, tool: ToolDefinition) -> None:
        self._tools[tool.name] = tool

    def list_tools(self) -> List[Dict[str, Any]]:
        return [
            {
                "name": t.name,
                "description": t.description,
                "category": t.category,
                "protocol": t.protocol,
                "permissionTier": t.permission_tier,
                "riskTier": t.permission_tier,
                "inputSchema": t.input_schema,
                "outputSchema": t.output_schema,
                "timeoutSeconds": t.timeout_s,
                "implementationStatus": t.implementation_status,
                "availabilityStatus": "available" if (t.enabled and t.implementation_status == "live_verified") else t.implementation_status,
                "enabled": t.enabled,
                "version": t.version,
                "supportedPlatforms": list(t.supported_platforms),
                "resourceTier": t.resource_tier,
                "auditEnabled": True,
                "tested": t.tested,
            }
            for t in self._tools.values()
        ]

    def list_history(self, limit: int = 40) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM tool_executions ORDER BY created_at DESC LIMIT ?",
                (min(max(limit, 1), 200),),
            ).fetchall()
            return [
                {
                    "executionId": r["execution_id"],
                    "toolName": r["tool_name"],
                    "arguments": json.loads(r["arguments_json"] or "{}"),
                    "status": r["status"],
                    "verified": bool(r["verified"]),
                    "output": json.loads(r["output_json"] or "{}"),
                    "latencyMs": float(r["latency_ms"]),
                    "error": r["error"],
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def _validate_arguments(self, tool: ToolDefinition, arguments: Dict[str, Any]) -> Optional[str]:
        required = tool.input_schema.get("required") or []
        for field_name in required:
            if field_name not in arguments or arguments[field_name] in (None, ""):
                return f"Missing required argument '{field_name}' for tool '{tool.name}'."
        return None

    def execute(
        self,
        tool_name: str,
        arguments: Dict[str, Any],
        *,
        session_id: str = "primary",
        approval_token: Optional[str] = None,
        action_id: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        exec_id = f"tex-{uuid.uuid4().hex[:10]}"
        if idempotency_key and idempotency_key in self._idempotency_cache:
            self._idempotency_cache.move_to_end(idempotency_key)
            return {"ok": True, "executionId": exec_id, "cached": True, "result": self._idempotency_cache[idempotency_key]}

        tool = self._tools.get(tool_name)
        if not tool or not tool.enabled:
            return {"ok": False, "executionId": exec_id, "error": f'Tool "{tool_name}" not found or disabled.'}

        arg_err = self._validate_arguments(tool, arguments)
        if arg_err:
            self._record_execution(exec_id, tool.name, arguments, "invalid_arguments", False, {}, 0.0, arg_err)
            return {"ok": False, "executionId": exec_id, "status": "invalid_arguments", "error": arg_err}

        if self.control_plane is not None:
            action_hint = "send_message" if tool.name == "desktop.send_external_message" else None
            path_arg = str(arguments.get("filePath") or "") if isinstance(arguments.get("filePath"), str) else None
            auth_res = self.control_plane.authorize_execution(
                tool.name,
                tool.permission_tier,
                action_type=action_hint,
                target_path=path_arg,
                approval_token=approval_token,
                action_id=action_id,
            )
            if not auth_res.get("allowed"):
                st = str(auth_res.get("status") or "denied")
                err = str(auth_res.get("error") or "Blocked by AYAT Control Plane.")
                self._record_audit(session_id, f"tool.{st}", {"tool": tool.name, "tier": tool.permission_tier, "error": err})
                self._record_execution(exec_id, tool.name, arguments, st, False, {}, 0.0, err)
                return {"ok": False, "executionId": exec_id, "status": st, "error": err}
        else:
            decision = self.permissions.evaluate(tool.name, tool.permission_tier)
            if decision == "deny":
                self._record_audit(session_id, "tool.denied", {"tool": tool.name, "tier": tool.permission_tier})
                self._record_execution(exec_id, tool.name, arguments, "denied", False, {}, 0.0, "Denied by policy")
                return {"ok": False, "executionId": exec_id, "status": "denied", "error": f'Tool "{tool.name}" denied by security policy.'}

            if decision == "ask_every_time":
                if not approval_token or not action_id or not self.permissions.verify_approval_token(action_id, approval_token):
                    self._record_audit(session_id, "tool.approval_required", {"tool": tool.name, "tier": tool.permission_tier})
                    self._record_execution(exec_id, tool.name, arguments, "approval_required", False, {}, 0.0, "Approval required")
                    return {
                        "ok": False,
                        "executionId": exec_id,
                        "status": "approval_required",
                        "error": f'Tool "{tool.name}" ({tool.permission_tier}) requires an explicit owner approval token.',
                    }

        t0 = time.perf_counter()
        try:
            result = tool.handler(arguments)
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            # Never claim success if the handler explicitly returned ok=False or blocked status
            handler_ok = bool(result.get("ok", True)) if isinstance(result, dict) else True
            handler_status = str(result.get("status", "executed" if handler_ok else "blocked")) if isinstance(result, dict) else "executed"
            verified = handler_ok and handler_status not in ("blocked", "blocked_by_external_credentials", "blocked_no_verified_connector", "platform_unsupported")

            if handler_ok and idempotency_key:
                self._idempotency_cache[idempotency_key] = result
                self._idempotency_cache.move_to_end(idempotency_key)
                if len(self._idempotency_cache) > self.MAX_IDEMPOTENCY_CACHE:
                    self._idempotency_cache.popitem(last=False)

            err_msg = None if handler_ok else str(result.get("error") or result.get("message") or handler_status)
            self._record_execution(exec_id, tool.name, arguments, handler_status, verified, result if isinstance(result, dict) else {"value": result}, latency_ms, err_msg)
            self._record_audit(session_id, "tool.executed" if handler_ok else "tool.blocked", {"tool": tool.name, "ok": handler_ok, "verified": verified, "status": handler_status})
            return {
                "ok": handler_ok,
                "executionId": exec_id,
                "status": handler_status,
                "verified": verified,
                "latencyMs": latency_ms,
                "cached": False,
                "result": result,
                **({"error": err_msg} if err_msg else {}),
            }
        except Exception as exc:  # noqa: BLE001
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            clean_err = redact_secrets(str(exc))
            self._record_execution(exec_id, tool.name, arguments, "failed", False, {}, latency_ms, clean_err)
            self._record_audit(session_id, "tool.failed", {"tool": tool.name, "error": clean_err})
            return {"ok": False, "executionId": exec_id, "status": "failed", "verified": False, "latencyMs": latency_ms, "error": clean_err}

    def _record_execution(
        self,
        execution_id: str,
        tool_name: str,
        arguments: Dict[str, Any],
        status: str,
        verified: bool,
        output: Dict[str, Any],
        latency_ms: float,
        error: Optional[str],
    ) -> None:
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO tool_executions (execution_id, tool_name, arguments_json, status, verified, output_json, latency_ms, error, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    execution_id,
                    tool_name,
                    redact_secrets(json.dumps(arguments, ensure_ascii=False)),
                    status,
                    1 if verified else 0,
                    redact_secrets(json.dumps(output, ensure_ascii=False)),
                    latency_ms,
                    redact_secrets(error) if error else None,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            conn.commit()
        finally:
            conn.close()

    def _record_audit(self, session_id: str, event_type: str, payload: Dict[str, Any]) -> None:
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO audit_events (
                    event_id, timestamp, session_id, task_id, source, type,
                    schema_version, correlation_id, payload_json
                ) VALUES (?, ?, ?, NULL, 'permission_engine', ?, '1.0', ?, ?)
                """,
                (
                    f"evt-{uuid.uuid4().hex[:10]}",
                    datetime.now(timezone.utc).isoformat(),
                    session_id,
                    event_type,
                    f"corr-{uuid.uuid4().hex[:8]}",
                    redact_secrets(json.dumps(payload, ensure_ascii=False)),
                ),
            )
            conn.commit()
        finally:
            conn.close()
