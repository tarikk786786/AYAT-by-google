"""Safe proposal registry for AYAT's application and capability factories.

This module records proposals only. It deliberately does not install dependencies,
execute generated code, launch processes, or grant permissions.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets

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

    def _sandbox_root(self) -> Path:
        root = Path(self.db.db_path).parent / "factory_sandbox"
        root.mkdir(parents=True, exist_ok=True)
        return root

    def prepare_isolated_build(self, proposal_id: str) -> Dict[str, Any]:
        """Write a no-execution isolated artifact for an approved proposal.

        This prepares evidence only. It does not install packages, generate
        runnable source, launch processes, or enable execution.
        """
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load(conn)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            if record.get("status") != "approved_for_isolated_build":
                conn.rollback()
                return {
                    "ok": False,
                    "status": "conflict",
                    "error": "Only proposals approved for isolated build can be prepared.",
                }
            workspace = self._sandbox_root() / proposal_id
            workspace.mkdir(parents=True, exist_ok=True)
            now = _now()
            findings: List[str] = []
            blob = json.dumps(record, ensure_ascii=False)
            if redact_secrets(blob) != blob:
                findings.append("Proposal text contained secret-like material and was redacted in the artifact.")
            if "process_execution" in (record.get("requestedPermissions") or []):
                findings.append("process_execution was requested and remains denied until a later release gate.")
            manifest = {
                "proposalId": proposal_id,
                "kind": record.get("kind"),
                "title": record.get("title"),
                "createdAt": now,
                "networkEnabled": False,
                "hostMounts": [],
                "resourceLimits": {
                    "cpuPercent": 25,
                    "memoryMb": 256,
                    "timeoutSeconds": 30,
                    "maxOutputBytes": 1_000_000,
                },
                "executionAllowed": False,
                "generatedCodeExecuted": False,
            }
            sbom = {
                "proposalId": proposal_id,
                "declaredDependencies": list(record.get("dependencies") or []),
                "installed": False,
                "note": "Declared names only. No packages were installed.",
            }
            scan = {
                "proposalId": proposal_id,
                "staticReview": "completed",
                "findings": findings,
                "secretScan": "redacted" if any("secret-like" in item for item in findings) else "passed",
                "licenseReport": "not_applicable_no_install",
                "testsRun": False,
                "preview": "manifest_only",
            }
            (workspace / "proposal.json").write_text(
                redact_secrets(json.dumps(record, ensure_ascii=False, indent=2)),
                encoding="utf-8",
            )
            (workspace / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
            (workspace / "sbom.json").write_text(json.dumps(sbom, ensure_ascii=False, indent=2), encoding="utf-8")
            (workspace / "security_scan.json").write_text(json.dumps(scan, ensure_ascii=False, indent=2), encoding="utf-8")
            (workspace / "PREVIEW.md").write_text(
                f"# Isolated factory preview\n\n{record.get('title')}\n\n{record.get('objective')}\n\n"
                "This preview is a proposal artifact. Generated code was not created or executed.\n",
                encoding="utf-8",
            )
            record["status"] = "isolated_build_prepared"
            record["executionAllowed"] = False
            record["executionStatus"] = "isolated_artifact_prepared"
            record["isolatedBuild"] = {
                "preparedAt": now,
                "workspace": str(workspace),
                "networkEnabled": False,
                "hostMounts": [],
                "artifacts": ["proposal.json", "manifest.json", "sbom.json", "security_scan.json", "PREVIEW.md"],
                "findings": findings,
            }
            record["updatedAt"] = now
            record.setdefault("history", []).append({
                "at": now,
                "event": "proposal.isolated_build_prepared",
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

    def decide_release(self, proposal_id: str, decision: str, note: str = "") -> Dict[str, Any]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        if decision not in {"approve_release", "reject_release"}:
            return {"ok": False, "status": "invalid_decision", "error": "Decision must be approve_release or reject_release."}
        clean_note = _clean_text(note, "note", 500, required=False)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load(conn)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            if record.get("status") != "isolated_build_prepared":
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "Release decisions require a prepared isolated build."}
            now = _now()
            approved = decision == "approve_release"
            record["status"] = "release_approved" if approved else "release_rejected"
            record["executionAllowed"] = False
            record["executionStatus"] = "awaiting_release_gate" if approved else "release_rejected"
            record["releaseDecision"] = {"action": decision, "note": clean_note, "decidedAt": now, "decidedBy": "owner"}
            record["updatedAt"] = now
            record.setdefault("history", []).append({
                "at": now,
                "event": "proposal.release_approved" if approved else "proposal.release_rejected",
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
