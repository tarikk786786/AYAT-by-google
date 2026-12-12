"""Safe proposal registry for AYAT's application and capability factories.

This module records proposals only. It deliberately does not install dependencies,
execute generated code, launch processes, or grant permissions.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ayat.db.database import AyatDatabase

_STORE_KEY = "factory.proposals.v1"
_MAX_PROPOSALS = 200
_ALLOWED_KINDS = {"application", "capability"}
_ALLOWED_PERMISSIONS = {
    "read_only",
    "workspace_read",
    "workspace_write",
    "network_access",
    "process_execution",
    "desktop_control",
}
_ID_RE = re.compile(r"^fab-[0-9a-f]{12}$")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_text(value: Any, field: str, limit: int, *, required: bool = True) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a string.")
    cleaned = value.strip()
    if required and not cleaned:
        raise ValueError(f"{field} is required.")
    if len(cleaned) > limit:
        raise ValueError(f"{field} must be at most {limit} characters.")
    return cleaned


def _clean_string_list(value: Any, field: str, *, maximum: int, item_limit: int) -> List[str]:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > maximum:
        raise ValueError(f"{field} must be a list with at most {maximum} entries.")
    result: List[str] = []
    seen = set()
    for item in value:
        clean = _clean_text(item, field, item_limit)
        if clean not in seen:
            result.append(clean)
            seen.add(clean)
    return result


class FactoryProposalRegistry:
    """SQLite-backed, bounded registry for reviewable factory proposals."""

    def __init__(self, db: AyatDatabase) -> None:
        self.db = db

    def _load(self, conn: Any) -> List[Dict[str, Any]]:
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = ?", (_STORE_KEY,)).fetchone()
        if not row:
            return []
        try:
            data = json.loads(row["value_json"])
        except (TypeError, json.JSONDecodeError):
            return []
        return data if isinstance(data, list) else []

    def _save(self, conn: Any, records: List[Dict[str, Any]]) -> None:
        conn.execute(
            """INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
               updated_at = excluded.updated_at""",
            (_STORE_KEY, json.dumps(records, ensure_ascii=False, separators=(",", ":")), _now()),
        )

    def list_proposals(self, status: Optional[str] = None, limit: int = 50) -> Dict[str, Any]:
        try:
            bounded_limit = min(max(int(limit), 1), 100)
        except (TypeError, ValueError):
            bounded_limit = 50
        conn = self.db.connect()
        try:
            records = self._load(conn)
            if status:
                records = [r for r in records if r.get("status") == status]
            records.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
            return {"ok": True, "proposals": records[:bounded_limit], "count": min(len(records), bounded_limit)}
        finally:
            conn.close()

    def get_proposal(self, proposal_id: str) -> Optional[Dict[str, Any]]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return None
        conn = self.db.connect()
        try:
            return next((r for r in self._load(conn) if r.get("id") == proposal_id), None)
        finally:
            conn.close()

    def create_proposal(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(payload, dict):
            raise ValueError("Proposal payload must be an object.")
        kind = payload.get("kind", "application")
        if not isinstance(kind, str) or kind not in _ALLOWED_KINDS:
            raise ValueError("kind must be 'application' or 'capability'.")
        title = _clean_text(payload.get("title"), "title", 100)
        objective = _clean_text(payload.get("objective"), "objective", 2_000)
        summary = _clean_text(payload.get("summary", ""), "summary", 500, required=False)
        category = _clean_text(payload.get("category", "general"), "category", 60)
        requirements = _clean_string_list(payload.get("requirements"), "requirements", maximum=30, item_limit=300)
        dependencies = _clean_string_list(payload.get("dependencies"), "dependencies", maximum=30, item_limit=120)
        permissions = _clean_string_list(payload.get("requestedPermissions"), "requestedPermissions", maximum=10, item_limit=40)
        unknown = sorted(set(permissions) - _ALLOWED_PERMISSIONS)
        if unknown:
            raise ValueError(f"Unsupported permission request(s): {', '.join(unknown)}.")
        if not requirements:
            requirements = [objective]
        now = _now()
        record = {
            "id": f"fab-{uuid.uuid4().hex[:12]}",
            "kind": kind,
            "title": title,
            "objective": objective,
            "summary": summary,
            "category": category,
            "requirements": requirements,
            "dependencies": dependencies,
            "requestedPermissions": permissions,
            "status": "pending_review",
            "executionStatus": "not_started",
            "executionAllowed": False,
            "createdAt": now,
            "updatedAt": now,
            "decision": None,
            "history": [{"at": now, "event": "proposal.created", "actor": "owner", "status": "pending_review"}],
        }
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load(conn)
            if len(records) >= _MAX_PROPOSALS:
                raise ValueError(f"Factory proposal limit reached ({_MAX_PROPOSALS}). Archive old proposals first.")
            records.append(record)
            self._save(conn, records)
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def decide(self, proposal_id: str, decision: str, note: str = "") -> Dict[str, Any]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        if not isinstance(decision, str) or decision not in {"approve_for_isolated_build", "reject"}:
            return {"ok": False, "status": "invalid_decision", "error": "Decision must be approve_for_isolated_build or reject."}
        clean_note = _clean_text(note, "note", 500, required=False)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load(conn)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            if record.get("status") != "pending_review":
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "Only pending proposals can receive a decision."}
            now = _now()
            approved = decision == "approve_for_isolated_build"
            record["status"] = "approved_for_isolated_build" if approved else "rejected"
            # Approval authorises a future isolated build workflow only; no code is executed here.
            record["executionAllowed"] = False
            record["executionStatus"] = "awaiting_isolated_builder" if approved else "not_started"
            record["decision"] = {"action": decision, "note": clean_note, "decidedAt": now, "decidedBy": "owner"}
            record["updatedAt"] = now
            record.setdefault("history", []).append({
                "at": now,
                "event": "proposal.approved_for_isolated_build" if approved else "proposal.rejected",
                "actor": "owner",
                "status": record["status"],
            })
            self._save(conn, records)
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
