"""AYAT Central Tool, Skill & MCP Registry with Permission Gating, Idempotency & Audit Logging."""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import PermissionEngine, PermissionTier


@dataclass
class ToolDefinition:
    name: str
    description: str
    category: str
    protocol: str
    permission_tier: PermissionTier
    input_schema: Dict[str, Any]
    handler: Callable[[Dict[str, Any]], Dict[str, Any]]
    enabled: bool = True
    version: str = "1.0.0"


class ToolRegistry:
    def __init__(self, db: AyatDatabase, permissions: PermissionEngine) -> None:
        self.db = db
        self.permissions = permissions
        self._tools: Dict[str, ToolDefinition] = {}
        self._idempotency_cache: Dict[str, Dict[str, Any]] = {}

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
                "inputSchema": t.input_schema,
                "enabled": t.enabled,
                "version": t.version,
            }
            for t in self._tools.values()
        ]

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
        if idempotency_key and idempotency_key in self._idempotency_cache:
            return {"ok": True, "cached": True, "result": self._idempotency_cache[idempotency_key]}

        tool = self._tools.get(tool_name)
        if not tool or not tool.enabled:
            return {"ok": False, "error": f'Tool "{tool_name}" not found or disabled.'}

        decision = self.permissions.evaluate(tool.name, tool.permission_tier)
        if decision == "deny":
            self._record_audit(session_id, "tool.denied", {"tool": tool.name, "tier": tool.permission_tier})
            return {"ok": False, "status": "denied", "error": f'Tool "{tool.name}" denied by security policy.'}

        if decision == "ask_every_time":
            if not approval_token or not action_id or not self.permissions.verify_approval_token(action_id, approval_token):
                self._record_audit(session_id, "tool.approval_required", {"tool": tool.name, "tier": tool.permission_tier})
                return {
                    "ok": False,
                    "status": "approval_required",
                    "error": f'Tool "{tool.name}" ({tool.permission_tier}) requires an explicit owner approval token.',
                }

        try:
            result = tool.handler(arguments)
            if idempotency_key:
                self._idempotency_cache[idempotency_key] = result
            self._record_audit(session_id, "tool.executed", {"tool": tool.name, "ok": True})
            return {"ok": True, "cached": False, "result": result}
        except Exception as exc:  # noqa: BLE001
            self._record_audit(session_id, "tool.failed", {"tool": tool.name, "error": str(exc)})
            return {"ok": False, "error": str(exc)}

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
                    json.dumps(payload, ensure_ascii=False),
                ),
            )
            conn.commit()
        finally:
            conn.close()
