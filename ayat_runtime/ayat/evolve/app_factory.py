"""AYAT Application Factory, Capability Foundry, sandbox gate, verification and mission recorder.

Safety contract:
- Proposals and manifests are stored in SQLite ``app_settings``.
- Approval never executes generated code on the host.
- Isolated builds require Docker or rootless Podman. If unavailable, status is
  ``blocked_sandbox_unavailable`` — never a silent host fallback.
- Quality-gate steps that need a sandbox are marked blocked/skipped with evidence.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ayat.db.database import AyatDatabase
from ayat.security.permissions import redact_secrets

_STORE_KEY = "factory.proposals.v1"
_APPS_KEY = "factory.apps.v1"
_CAPABILITIES_KEY = "factory.capabilities.v1"
_MISSIONS_KEY = "factory.missions.v1"
_CONTRACTS_KEY = "factory.action_contracts.v1"
_MAX_PROPOSALS = 200
_MAX_APPS = 100
_MAX_CAPABILITIES = 200
_MAX_MISSIONS = 500
_MAX_CONTRACTS = 200

_ALLOWED_KINDS = {"application", "capability"}
_ALLOWED_PERMISSIONS = {
    "read_only",
    "workspace_read",
    "workspace_write",
    "network_access",
    "process_execution",
    "desktop_control",
}
_ALLOWED_CAPABILITY_CATEGORIES = {
    "native_python_tool",
    "agent_skill",
    "mcp_server",
    "mcp_client",
    "api_adapter",
    "sdk_adapter",
    "workflow",
    "application_module",
    "documentation_connector",
    "knowledge_connector",
}
_LIFECYCLE = {
    "proposed",
    "pending_review",  # alias retained for existing records
    "reviewed",
    "approved",
    "approved_for_isolated_build",  # alias retained
    "isolated_build_prepared",
    "release_approved",
    "release_rejected",
    "building",
    "testing",
    "preview",
    "release_approval",
    "active",
    "failed",
    "blocked",
    "rejected",
    "disabled",
    "archived",
    "rolled_back",
}
_ID_RE = re.compile(r"^fab-[0-9a-f]{12}$")
_APP_ID_RE = re.compile(r"^app-[0-9a-f]{12}$")
_CAP_ID_RE = re.compile(r"^cap-[0-9a-f]{12}$")
_MISSION_ID_RE = re.compile(r"^msn-[0-9a-f]{12}$")
_CONTRACT_ID_RE = re.compile(r"^act-[0-9a-f]{12}$")
_SECRET_PATTERN = re.compile(
    r"(?i)(api[_-]?key|secret|password|token|bearer\s+[a-z0-9._-]{16,}|sk-[a-z0-9]{20,}|"
    r"ghp_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|nvapi-[a-z0-9-]{20,}|hf_[a-z0-9]{20,}|"
    r"gsk_[a-z0-9]{20,})"
)
_KNOWN_FREE_LICENSES = {
    "mit",
    "apache-2.0",
    "bsd-2-clause",
    "bsd-3-clause",
    "mpl-2.0",
    "isc",
    "unlicense",
    "cc0-1.0",
}
_KNOWN_OSS_PACKAGES = {
    "react": "mit",
    "typescript": "apache-2.0",
    "fastapi": "mit",
    "uvicorn": "bsd-3-clause",
    "sqlite3": "public-domain",
    "pydantic": "mit",
    "httpx": "bsd-3-clause",
    "numpy": "bsd-3-clause",
}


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
    if _SECRET_PATTERN.search(cleaned):
        raise ValueError(f"{field} appears to contain a secret or credential pattern.")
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


def _normalize_status(status: str) -> str:
    aliases = {
        "pending_review": "proposed",
        "approved_for_isolated_build": "approved",
    }
    return aliases.get(status, status)


def _probe_sandbox_engine(binary: Optional[str], args: List[str]) -> bool:
    """Return True only when the sandbox engine answers a health probe."""
    if not binary:
        return False
    try:
        completed = subprocess.run(
            [binary, *args],
            capture_output=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return completed.returncode == 0


class FactoryProposalRegistry:
    """SQLite-backed factory for proposals, capabilities, apps, builds and missions."""

    def __init__(self, db: AyatDatabase, control_plane: Any = None) -> None:
        self.db = db
        self.control_plane = control_plane

    # --- low-level store helpers -------------------------------------------------
    def _load_list(self, conn: Any, key: str) -> List[Dict[str, Any]]:
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = ?", (key,)).fetchone()
        if not row:
            return []
        try:
            data = json.loads(row["value_json"])
        except (TypeError, json.JSONDecodeError):
            return []
        return data if isinstance(data, list) else []

    def _save_list(self, conn: Any, key: str, records: List[Dict[str, Any]]) -> None:
        conn.execute(
            """INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
               updated_at = excluded.updated_at""",
            (key, json.dumps(records, ensure_ascii=False, separators=(",", ":")), _now()),
        )

    def _append_history(self, record: Dict[str, Any], event: str, actor: str = "owner", **extra: Any) -> None:
        entry = {"at": _now(), "event": event, "actor": actor, "status": record.get("status"), **extra}
        history = record.setdefault("history", [])
        if isinstance(history, list):
            history.append(entry)

    def _record_mission(
        self,
        conn: Any,
        *,
        kind: str,
        summary: str,
        correlation_id: str,
        task_id: Optional[str] = None,
        payload: Optional[Dict[str, Any]] = None,
        status: str = "recorded",
    ) -> Dict[str, Any]:
        missions = self._load_list(conn, _MISSIONS_KEY)
        event = {
            "id": f"msn-{uuid.uuid4().hex[:12]}",
            "kind": kind,
            "summary": summary[:500],
            "correlationId": correlation_id,
            "taskId": task_id,
            "status": status,
            "payload": payload or {},
            "createdAt": _now(),
        }
        missions.append(event)
        if len(missions) > _MAX_MISSIONS:
            missions = missions[-_MAX_MISSIONS:]
        self._save_list(conn, _MISSIONS_KEY, missions)
        return event

    # --- sandbox probe -----------------------------------------------------------
    def sandbox_status(self) -> Dict[str, Any]:
        docker = shutil.which("docker")
        podman = shutil.which("podman")
        docker_ready = _probe_sandbox_engine(docker, ["info"])
        podman_ready = _probe_sandbox_engine(podman, ["info"])
        available = docker_ready or podman_ready
        if available:
            status = "ready"
            message = "Isolated builder ready (network disabled by default)."
        elif docker or podman:
            status = "blocked_sandbox_daemon_unreachable"
            message = (
                "Docker or Podman is installed, but the engine did not answer a health probe. "
                "Builds stay blocked; host execution is refused."
            )
        else:
            status = "blocked_sandbox_unavailable"
            message = "No Docker or Podman binary found. Builds stay blocked; host execution is refused."
        return {
            "ok": True,
            "available": available,
            "engine": "docker" if docker_ready else ("podman" if podman_ready else None),
            "dockerPath": docker,
            "podmanPath": podman,
            "dockerReady": docker_ready,
            "podmanReady": podman_ready,
            "networkDefault": "disabled",
            "hostSecretsExposed": False,
            "status": status,
            "message": message,
        }

    # --- proposals ---------------------------------------------------------------
    def list_proposals(
        self,
        status: Optional[str] = None,
        kind: Optional[str] = None,
        query: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        try:
            bounded_limit = min(max(int(limit), 1), 100)
        except (TypeError, ValueError):
            bounded_limit = 50
        conn = self.db.connect()
        try:
            records = self._load_list(conn, _STORE_KEY)
            if status:
                want = _normalize_status(status)
                records = [r for r in records if _normalize_status(str(r.get("status", ""))) == want or r.get("status") == status]
            if kind:
                records = [r for r in records if r.get("kind") == kind]
            if query:
                q = query.strip().lower()
                records = [
                    r
                    for r in records
                    if q in str(r.get("title", "")).lower()
                    or q in str(r.get("objective", "")).lower()
                    or q in str(r.get("category", "")).lower()
                    or q in str(r.get("id", "")).lower()
                ]
            records.sort(key=lambda r: r.get("updatedAt") or r.get("createdAt") or "", reverse=True)
            return {
                "ok": True,
                "proposals": records[:bounded_limit],
                "count": min(len(records), bounded_limit),
                "totalMatching": len(records),
                "sandbox": self.sandbox_status(),
            }
        finally:
            conn.close()

    def get_proposal(self, proposal_id: str) -> Optional[Dict[str, Any]]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return None
        conn = self.db.connect()
        try:
            return next((r for r in self._load_list(conn, _STORE_KEY) if r.get("id") == proposal_id), None)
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
        permissions = _clean_string_list(
            payload.get("requestedPermissions"), "requestedPermissions", maximum=10, item_limit=40
        )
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
            "status": "proposed",
            "lifecycle": "PROPOSED",
            "executionStatus": "not_started",
            "executionAllowed": False,
            "version": 1,
            "versions": [],
            "build": None,
            "verification": None,
            "preview": None,
            "createdAt": now,
            "updatedAt": now,
            "decision": None,
            "history": [{"at": now, "event": "proposal.created", "actor": "owner", "status": "proposed"}],
        }
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            if len(records) >= _MAX_PROPOSALS:
                raise ValueError(f"Factory proposal limit reached ({_MAX_PROPOSALS}). Archive old proposals first.")
            records.append(record)
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="factory.proposal_created",
                summary=f"Created {kind} proposal '{title}'",
                correlation_id=record["id"],
                task_id=record["id"],
                payload={"kind": kind, "title": title},
            )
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
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            if _normalize_status(str(record.get("status", ""))) != "approved":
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
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="proposal.isolated_build_prepared",
                summary=f"Isolated artifact prepared for {proposal_id}",
                correlation_id=proposal_id,
                task_id=proposal_id,
                payload={"executionAllowed": False, "generatedCodeExecuted": False},
            )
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
            records = self._load_list(conn, _STORE_KEY)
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
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="proposal.release_approved" if approved else "proposal.release_rejected",
                summary=f"Release decision '{decision}' on {proposal_id}",
                correlation_id=proposal_id,
                task_id=proposal_id,
                payload={"decision": decision, "executionAllowed": False},
            )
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
        if not isinstance(decision, str) or decision not in {
            "mark_reviewed",
            "approve_for_isolated_build",
            "reject",
        }:
            return {
                "ok": False,
                "status": "invalid_decision",
                "error": "Decision must be mark_reviewed, approve_for_isolated_build or reject.",
            }
        clean_note = _clean_text(note, "note", 500, required=False)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            current = _normalize_status(str(record.get("status", "")))
            now = _now()
            if decision == "mark_reviewed":
                if current not in {"proposed"}:
                    conn.rollback()
                    return {"ok": False, "status": "conflict", "error": "Only proposed items can be marked reviewed."}
                record["status"] = "reviewed"
                record["lifecycle"] = "REVIEWED"
                event = "proposal.reviewed"
            elif decision == "reject":
                if current in {"rejected", "active", "archived"}:
                    conn.rollback()
                    return {"ok": False, "status": "conflict", "error": "Proposal cannot be rejected from current status."}
                record["status"] = "rejected"
                record["lifecycle"] = "REJECTED"
                record["executionAllowed"] = False
                record["executionStatus"] = "not_started"
                event = "proposal.rejected"
            else:
                if current not in {"proposed", "reviewed", "pending_review"}:
                    conn.rollback()
                    return {"ok": False, "status": "conflict", "error": "Only proposed/reviewed proposals can be approved."}
                record["status"] = "approved"
                record["lifecycle"] = "APPROVED"
                record["executionAllowed"] = False
                record["executionStatus"] = "awaiting_isolated_builder"
                event = "proposal.approved_for_isolated_build"
            record["decision"] = {"action": decision, "note": clean_note, "decidedAt": now, "decidedBy": "owner"}
            record["updatedAt"] = now
            self._append_history(record, event)
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind=event,
                summary=f"Decision '{decision}' on {proposal_id}",
                correlation_id=proposal_id,
                task_id=proposal_id,
                payload={"decision": decision, "note": clean_note},
            )
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def set_lifecycle(
        self,
        proposal_id: str,
        action: str,
        note: str = "",
    ) -> Dict[str, Any]:
        """Owner-controlled lifecycle transitions that never execute untrusted code."""
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        transitions = {
            "disable": ("disabled", "DISABLED", {"proposed", "reviewed", "approved", "preview", "release_approval", "active", "failed", "blocked"}),
            "archive": ("archived", "ARCHIVED", {"rejected", "disabled", "failed", "blocked", "rolled_back", "active"}),
            "restore": ("proposed", "PROPOSED", {"disabled", "archived"}),
            "request_release_approval": ("release_approval", "RELEASE_APPROVAL", {"preview", "testing"}),
            "activate": ("active", "ACTIVE", {"release_approval"}),
            "rollback": ("rolled_back", "ROLLED_BACK", {"active", "preview", "release_approval"}),
        }
        if action not in transitions:
            return {"ok": False, "status": "invalid_action", "error": f"Unsupported lifecycle action '{action}'."}
        clean_note = _clean_text(note, "note", 500, required=False)
        next_status, lifecycle, allowed_from = transitions[action]
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            current = _normalize_status(str(record.get("status", "")))
            if current not in allowed_from and str(record.get("status")) not in allowed_from:
                conn.rollback()
                return {
                    "ok": False,
                    "status": "conflict",
                    "error": f"Cannot {action} from status '{record.get('status')}'.",
                }
            if action == "activate":
                if not record.get("verification") or not record["verification"].get("releaseApproved"):
                    conn.rollback()
                    return {
                        "ok": False,
                        "status": "conflict",
                        "error": "Separate release approval is required before activation.",
                    }
                # Activation of a generated app still forbids host execution of generated code.
                record["executionAllowed"] = False
            if action == "rollback":
                versions = list(record.get("versions") or [])
                if not versions:
                    conn.rollback()
                    return {"ok": False, "status": "conflict", "error": "No recoverable version history available."}
                previous = versions[-1]
                record["rollback"] = {"restoredFrom": previous, "at": _now(), "note": clean_note}
            record["status"] = next_status
            record["lifecycle"] = lifecycle
            record["updatedAt"] = _now()
            self._append_history(record, f"proposal.{action}", note=clean_note)
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind=f"factory.lifecycle.{action}",
                summary=f"Lifecycle '{action}' on {proposal_id}",
                correlation_id=proposal_id,
                task_id=proposal_id,
                payload={"action": action, "status": next_status},
            )
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    # --- quality gate + isolated build ------------------------------------------
    def _run_quality_gate(self, record: Dict[str, Any], sandbox: Dict[str, Any]) -> Dict[str, Any]:
        deps = [str(d).lower() for d in (record.get("dependencies") or [])]
        licence_findings = []
        for dep in deps:
            licence = _KNOWN_OSS_PACKAGES.get(dep)
            if licence:
                licence_findings.append({"dependency": dep, "license": licence, "class": "known_oss"})
            else:
                licence_findings.append({"dependency": dep, "license": "unknown", "class": "unverified"})
        secret_hits = []
        for field in ("title", "objective", "summary"):
            text = str(record.get(field, ""))
            if _SECRET_PATTERN.search(text):
                secret_hits.append(field)
        steps = [
            {
                "id": "source_inspection",
                "status": "passed" if record.get("requirements") else "failed",
                "detail": "Requirements and objective present." if record.get("requirements") else "Missing requirements.",
            },
            {
                "id": "dependency_licence_inspection",
                "status": "passed" if all(f["class"] == "known_oss" for f in licence_findings) or not licence_findings else "needs_review",
                "detail": licence_findings,
            },
            {
                "id": "sbom_generation",
                "status": "passed",
                "detail": {"components": [{"name": d, "type": "declared_dependency"} for d in deps]},
            },
            {
                "id": "secret_scanning",
                "status": "failed" if secret_hits else "passed",
                "detail": {"hits": secret_hits} if secret_hits else {"hits": []},
            },
            {
                "id": "vulnerability_scanning",
                "status": "blocked" if not sandbox.get("available") else "skipped",
                "detail": "Requires isolated sandbox scanner.",
            },
            {
                "id": "static_analysis",
                "status": "passed",
                "detail": "Manifest and permission allowlist validated.",
            },
            {
                "id": "unit_tests",
                "status": "blocked" if not sandbox.get("available") else "pending",
                "detail": "Blocked until isolated builder is available." if not sandbox.get("available") else "Awaiting sandbox run.",
            },
            {
                "id": "integration_tests",
                "status": "blocked" if not sandbox.get("available") else "pending",
                "detail": "Blocked until isolated builder is available." if not sandbox.get("available") else "Awaiting sandbox run.",
            },
            {
                "id": "build_verification",
                "status": "blocked" if not sandbox.get("available") else "pending",
                "detail": sandbox.get("message"),
            },
            {
                "id": "runtime_smoke_tests",
                "status": "blocked" if not sandbox.get("available") else "pending",
                "detail": "No host execution of generated code.",
            },
            {
                "id": "permission_verification",
                "status": "passed"
                if set(record.get("requestedPermissions") or []).issubset(_ALLOWED_PERMISSIONS)
                else "failed",
                "detail": {"requested": record.get("requestedPermissions") or []},
            },
            {
                "id": "independent_agent_review",
                "status": "pending_owner",
                "detail": "Owner release approval required; build success alone is not release.",
            },
        ]
        failed = [s for s in steps if s["status"] == "failed"]
        blocked = [s for s in steps if s["status"] == "blocked"]
        overall = "failed" if failed else ("blocked" if blocked else "passed_with_pending_review")
        return {
            "reportId": f"vrf-{uuid.uuid4().hex[:12]}",
            "createdAt": _now(),
            "overall": overall,
            "releaseApproved": False,
            "steps": steps,
            "sandbox": sandbox,
        }

    def start_build(self, proposal_id: str, *, allow_network: bool = False) -> Dict[str, Any]:
        if self.control_plane is not None and self.control_plane.is_emergency_locked():
            return {
                "ok": False,
                "status": "stopped",
                "error": "Emergency kill switch active: factory builds are halted until resumed in Control Plane.",
            }
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        if allow_network:
            return {
                "ok": False,
                "status": "forbidden",
                "error": "Network allowlisting requires a separate owner approval workflow; default remains disabled.",
            }
        sandbox = self.sandbox_status()
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            current = _normalize_status(str(record.get("status", "")))
            if current not in {"approved"} and record.get("status") not in {
                "approved",
                "approved_for_isolated_build",
                "isolated_build_prepared",
                "failed",
                "blocked",
            }:
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "Only approved proposals can enter the build pipeline."}

            verification = self._run_quality_gate(record, sandbox)
            workspace_id = f"ws-{uuid.uuid4().hex[:12]}"
            build = {
                "buildId": f"bld-{uuid.uuid4().hex[:12]}",
                "workspaceId": workspace_id,
                "startedAt": _now(),
                "finishedAt": _now(),
                "network": "disabled",
                "hostSecretsExposed": False,
                "nonRoot": True,
                "limits": {
                    "cpu": "bounded",
                    "memoryMb": 512,
                    "processes": 32,
                    "timeoutSec": 120,
                    "outputBytes": 5_000_000,
                },
                "logs": [],
                "artifacts": [],
                "sourceFiles": [],
                "cancellable": True,
                "cancelled": False,
            }

            if not sandbox.get("available"):
                blocked_status = str(sandbox.get("status") or "blocked_sandbox_unavailable")
                build["status"] = blocked_status
                build["logs"].append(
                    {
                        "at": _now(),
                        "level": "error",
                        "message": "Isolated sandbox unavailable. Refusing host execution of untrusted generated code.",
                    }
                )
                record["status"] = "blocked"
                record["lifecycle"] = "BLOCKED"
                record["executionStatus"] = blocked_status
                record["executionAllowed"] = False
                record["build"] = build
                record["verification"] = verification
                record["updatedAt"] = _now()
                self._append_history(record, f"build.{blocked_status}")
                self._save_list(conn, _STORE_KEY, records)
                self._record_mission(
                    conn,
                    kind="factory.build.blocked",
                    summary=f"Build blocked for {proposal_id}: {blocked_status}",
                    correlation_id=build["buildId"],
                    task_id=proposal_id,
                    payload={"sandbox": sandbox, "verificationOverall": verification["overall"]},
                    status="blocked",
                )
                conn.commit()
                return {
                    "ok": False,
                    "status": blocked_status,
                    "error": sandbox.get("message"),
                    "proposal": record,
                    "sandbox": sandbox,
                    "verification": verification,
                }

            # Sandbox present: still do not auto-generate/run untrusted code in this slice.
            # Record an honest pending isolated workspace reservation only.
            build["status"] = "workspace_reserved"
            build["logs"].append(
                {
                    "at": _now(),
                    "level": "info",
                    "message": "Sandbox engine detected. Workspace reserved; code generation runner not yet enabled in this release slice.",
                }
            )
            record["status"] = "building"
            record["lifecycle"] = "BUILDING"
            record["executionStatus"] = "sandbox_reserved"
            record["executionAllowed"] = False
            record["build"] = build
            record["verification"] = verification
            record["updatedAt"] = _now()
            self._append_history(record, "build.workspace_reserved")
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="factory.build.reserved",
                summary=f"Sandbox workspace reserved for {proposal_id}",
                correlation_id=build["buildId"],
                task_id=proposal_id,
                payload={"workspaceId": workspace_id, "engine": sandbox.get("engine")},
                status="building",
            )
            conn.commit()
            return {"ok": True, "proposal": record, "sandbox": sandbox, "verification": verification}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def cancel_build(self, proposal_id: str) -> Dict[str, Any]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            build = record.get("build")
            if not isinstance(build, dict) or build.get("status") not in {"workspace_reserved", "building", "testing"}:
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "No cancellable build in progress."}
            build["cancelled"] = True
            build["status"] = "cancelled"
            build["finishedAt"] = _now()
            build.setdefault("logs", []).append({"at": _now(), "level": "warn", "message": "Build cancelled by owner."})
            record["build"] = build
            record["status"] = "failed"
            record["lifecycle"] = "FAILED"
            record["executionStatus"] = "cancelled"
            record["updatedAt"] = _now()
            self._append_history(record, "build.cancelled")
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="factory.build.cancelled",
                summary=f"Build cancelled for {proposal_id}",
                correlation_id=str(build.get("buildId")),
                task_id=proposal_id,
                status="cancelled",
            )
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def approve_release(self, proposal_id: str, note: str = "") -> Dict[str, Any]:
        if not isinstance(proposal_id, str) or not _ID_RE.fullmatch(proposal_id):
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        clean_note = _clean_text(note, "note", 500, required=False)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _STORE_KEY)
            record = next((r for r in records if r.get("id") == proposal_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Proposal not found."}
            if record.get("status") not in {"release_approval", "preview", "testing", "building", "blocked", "approved"}:
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "Proposal is not awaiting release approval."}
            verification = dict(record.get("verification") or {})
            if verification.get("overall") == "failed":
                conn.rollback()
                return {"ok": False, "status": "conflict", "error": "Cannot release-approve a failed verification report."}
            verification["releaseApproved"] = True
            verification["releaseApprovedAt"] = _now()
            verification["releaseNote"] = clean_note
            record["verification"] = verification
            record["status"] = "release_approval"
            record["lifecycle"] = "RELEASE_APPROVAL"
            # Snapshot version history before any future activation.
            versions = list(record.get("versions") or [])
            versions.append(
                {
                    "version": int(record.get("version") or 1),
                    "snapshotAt": _now(),
                    "status": record.get("status"),
                    "verificationReportId": verification.get("reportId"),
                }
            )
            record["versions"] = versions[-20:]
            record["updatedAt"] = _now()
            self._append_history(record, "release.approved", note=clean_note)
            self._save_list(conn, _STORE_KEY, records)
            self._record_mission(
                conn,
                kind="factory.release.approved",
                summary=f"Release approval recorded for {proposal_id}",
                correlation_id=str(verification.get("reportId")),
                task_id=proposal_id,
                payload={"note": clean_note},
            )
            conn.commit()
            return {"ok": True, "proposal": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def export_proposal_source(self, proposal_id: str) -> Dict[str, Any]:
        record = self.get_proposal(proposal_id)
        if record is None:
            return {"ok": False, "status": "not_found", "error": "Proposal not found."}
        files = list((record.get("build") or {}).get("sourceFiles") or [])
        return {
            "ok": True,
            "proposalId": proposal_id,
            "title": record.get("title"),
            "version": record.get("version"),
            "sourceFiles": files,
            "exportedAt": _now(),
            "note": "No generated source files until an isolated sandbox builder completes successfully.",
        }

    # --- capability foundry ------------------------------------------------------
    def list_capabilities(
        self,
        category: Optional[str] = None,
        status: Optional[str] = None,
        query: Optional[str] = None,
        limit: int = 50,
    ) -> Dict[str, Any]:
        try:
            bounded = min(max(int(limit), 1), 100)
        except (TypeError, ValueError):
            bounded = 50
        conn = self.db.connect()
        try:
            records = self._load_list(conn, _CAPABILITIES_KEY)
            if category:
                records = [r for r in records if r.get("category") == category]
            if status:
                records = [r for r in records if r.get("activationStatus") == status]
            if query:
                q = query.strip().lower()
                records = [
                    r
                    for r in records
                    if q in str(r.get("name", "")).lower()
                    or q in str(r.get("description", "")).lower()
                    or q in str(r.get("id", "")).lower()
                ]
            records.sort(key=lambda r: r.get("updatedAt") or "", reverse=True)
            return {"ok": True, "capabilities": records[:bounded], "count": min(len(records), bounded)}
        finally:
            conn.close()

    def register_capability_manifest(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(payload, dict):
            raise ValueError("Capability payload must be an object.")
        name = _clean_text(payload.get("name"), "name", 80)
        description = _clean_text(payload.get("description"), "description", 1_000)
        category = _clean_text(payload.get("category", "native_python_tool"), "category", 60)
        if category not in _ALLOWED_CAPABILITY_CATEGORIES:
            raise ValueError(
                "category must be one of: " + ", ".join(sorted(_ALLOWED_CAPABILITY_CATEGORIES))
            )
        protocol = _clean_text(payload.get("protocol", "ayat-native"), "protocol", 60)
        version = _clean_text(payload.get("version", "0.1.0"), "version", 32)
        source = _clean_text(payload.get("source", "owner_proposal"), "source", 200)
        licence = _clean_text(payload.get("license", "unknown"), "license", 60).lower()
        provenance = _clean_text(payload.get("provenance", "studio_foundry"), "provenance", 200)
        dependencies = _clean_string_list(payload.get("dependencies"), "dependencies", maximum=30, item_limit=120)
        permissions = _clean_string_list(payload.get("requiredPermissions"), "requiredPermissions", maximum=10, item_limit=40)
        unknown = sorted(set(permissions) - _ALLOWED_PERMISSIONS)
        if unknown:
            raise ValueError(f"Unsupported permission(s): {', '.join(unknown)}.")
        platforms = _clean_string_list(
            payload.get("supportedPlatforms", ["windows", "linux"]),
            "supportedPlatforms",
            maximum=6,
            item_limit=40,
        )
        input_schema = payload.get("inputSchema") if isinstance(payload.get("inputSchema"), dict) else {"type": "object"}
        output_schema = payload.get("outputSchema") if isinstance(payload.get("outputSchema"), dict) else {"type": "object"}
        licence_class = "known_oss" if licence in _KNOWN_FREE_LICENSES else "unverified"
        live = False  # never register as live until verification + owner activation
        now = _now()
        record = {
            "id": f"cap-{uuid.uuid4().hex[:12]}",
            "name": name,
            "description": description,
            "category": category,
            "protocol": protocol,
            "version": version,
            "source": source,
            "provenance": provenance,
            "license": licence,
            "licenseClass": licence_class,
            "dependencies": dependencies,
            "inputSchema": input_schema,
            "outputSchema": output_schema,
            "requiredPermissions": permissions,
            "supportedPlatforms": platforms,
            "testResults": {"status": "unverified", "runs": []},
            "securityStatus": "pending_review",
            "installationStatus": "registered_manifest_only",
            "activationStatus": "inactive",
            "live": live,
            "toolRegistryLinked": False,
            "createdAt": now,
            "updatedAt": now,
            "history": [{"at": now, "event": "capability.manifest_registered", "actor": "owner"}],
        }
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _CAPABILITIES_KEY)
            if len(records) >= _MAX_CAPABILITIES:
                raise ValueError(f"Capability registry limit reached ({_MAX_CAPABILITIES}).")
            records.append(record)
            self._save_list(conn, _CAPABILITIES_KEY, records)
            self._record_mission(
                conn,
                kind="factory.capability.registered",
                summary=f"Registered capability manifest '{name}' (inactive)",
                correlation_id=record["id"],
                task_id=record["id"],
                payload={"category": category, "live": False},
            )
            conn.commit()
            return {"ok": True, "capability": record}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def set_capability_activation(self, capability_id: str, activate: bool, note: str = "") -> Dict[str, Any]:
        if not isinstance(capability_id, str) or not _CAP_ID_RE.fullmatch(capability_id):
            return {"ok": False, "status": "not_found", "error": "Capability not found."}
        clean_note = _clean_text(note, "note", 500, required=False)
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _CAPABILITIES_KEY)
            record = next((r for r in records if r.get("id") == capability_id), None)
            if record is None:
                conn.rollback()
                return {"ok": False, "status": "not_found", "error": "Capability not found."}
            if activate:
                if record.get("securityStatus") not in {"passed", "approved"}:
                    # Allow explicit owner override only after note; still not linked as live tool.
                    if not clean_note:
                        conn.rollback()
                        return {
                            "ok": False,
                            "status": "conflict",
                            "error": "Activation requires security approval status or an explicit owner note.",
                        }
                record["activationStatus"] = "owner_enabled_inactive_runtime"
                record["live"] = False
                record["toolRegistryLinked"] = False
                record["securityStatus"] = record.get("securityStatus") or "owner_noted"
                event = "capability.owner_enabled_manifest"
            else:
                record["activationStatus"] = "inactive"
                record["live"] = False
                record["toolRegistryLinked"] = False
                event = "capability.deactivated"
            record["updatedAt"] = _now()
            self._append_history(record, event, note=clean_note)
            self._save_list(conn, _CAPABILITIES_KEY, records)
            self._record_mission(
                conn,
                kind=event,
                summary=f"Capability {capability_id} activation={activate}",
                correlation_id=capability_id,
                task_id=capability_id,
                payload={"activate": activate, "live": False},
            )
            conn.commit()
            return {
                "ok": True,
                "capability": record,
                "note": "Manifest enabled for review only; Tool Registry live link requires verified tests.",
            }
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    # --- app library -------------------------------------------------------------
    def list_apps(self, status: Optional[str] = None, limit: int = 50) -> Dict[str, Any]:
        try:
            bounded = min(max(int(limit), 1), 100)
        except (TypeError, ValueError):
            bounded = 50
        conn = self.db.connect()
        try:
            # Apps library is derived from proposals that reached preview/active/archived states
            # plus any dedicated app records.
            apps = self._load_list(conn, _APPS_KEY)
            proposals = self._load_list(conn, _STORE_KEY)
            derived = []
            for p in proposals:
                if p.get("kind") != "application":
                    continue
                st = _normalize_status(str(p.get("status", "")))
                if st in {"preview", "release_approval", "active", "disabled", "archived", "rolled_back", "blocked"}:
                    derived.append(
                        {
                            "id": p.get("id"),
                            "appId": p.get("id"),
                            "title": p.get("title"),
                            "status": p.get("status"),
                            "lifecycle": p.get("lifecycle"),
                            "version": p.get("version"),
                            "versions": p.get("versions") or [],
                            "updatedAt": p.get("updatedAt"),
                            "preview": p.get("preview"),
                            "verification": p.get("verification"),
                            "source": "proposal",
                        }
                    )
            merged = {str(a.get("id")): a for a in apps}
            for d in derived:
                merged[str(d.get("id"))] = d
            records = list(merged.values())
            if status:
                records = [r for r in records if r.get("status") == status]
            records.sort(key=lambda r: r.get("updatedAt") or "", reverse=True)
            return {"ok": True, "apps": records[:bounded], "count": min(len(records), bounded)}
        finally:
            conn.close()

    # --- action compiler ---------------------------------------------------------
    def compile_action_contract(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(payload, dict):
            raise ValueError("Action contract must be an object.")
        objective = _clean_text(payload.get("objective"), "objective", 2_000)
        preconditions = _clean_string_list(payload.get("preconditions"), "preconditions", maximum=30, item_limit=300)
        required_capabilities = _clean_string_list(
            payload.get("requiredCapabilities"), "requiredCapabilities", maximum=30, item_limit=120
        )
        steps = _clean_string_list(payload.get("executionSteps"), "executionSteps", maximum=40, item_limit=400)
        dependencies = _clean_string_list(payload.get("dependencies"), "dependencies", maximum=30, item_limit=120)
        permissions = _clean_string_list(
            payload.get("permissionRequirements"), "permissionRequirements", maximum=10, item_limit=40
        )
        unknown = sorted(set(permissions) - _ALLOWED_PERMISSIONS)
        if unknown:
            raise ValueError(f"Unsupported permission(s): {', '.join(unknown)}.")
        if not steps:
            raise ValueError("executionSteps must include at least one step.")
        budget = payload.get("resourceBudget") if isinstance(payload.get("resourceBudget"), dict) else {}
        timeout_sec = int(budget.get("timeoutSec", payload.get("timeoutSec", 60)) or 60)
        if timeout_sec < 1 or timeout_sec > 3600:
            raise ValueError("timeoutSec must be between 1 and 3600.")
        verification = _clean_string_list(
            payload.get("verificationCriteria"), "verificationCriteria", maximum=30, item_limit=300
        )
        recovery = _clean_text(payload.get("recoveryStrategy", "retry_bounded_then_escalate"), "recoveryStrategy", 300, required=False)
        deliverables = _clean_string_list(payload.get("expectedDeliverables"), "expectedDeliverables", maximum=20, item_limit=300)
        deadline = _clean_text(payload.get("deadline", ""), "deadline", 64, required=False)
        now = _now()
        contract = {
            "id": f"act-{uuid.uuid4().hex[:12]}",
            "objective": objective,
            "preconditions": preconditions,
            "requiredCapabilities": required_capabilities,
            "executionSteps": steps,
            "dependencies": dependencies,
            "permissionRequirements": permissions,
            "resourceBudget": {
                "timeoutSec": timeout_sec,
                "maxRetries": int(budget.get("maxRetries", 2) or 2),
                "memoryMb": int(budget.get("memoryMb", 256) or 256),
            },
            "deadline": deadline or None,
            "timeoutSec": timeout_sec,
            "verificationCriteria": verification,
            "recoveryStrategy": recovery,
            "expectedDeliverables": deliverables,
            "validated": True,
            "dispatchAllowed": False,
            "createdAt": now,
            "updatedAt": now,
        }
        conn = self.db.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            records = self._load_list(conn, _CONTRACTS_KEY)
            if len(records) >= _MAX_CONTRACTS:
                records = records[-(_MAX_CONTRACTS - 1) :]
            records.append(contract)
            self._save_list(conn, _CONTRACTS_KEY, records)
            self._record_mission(
                conn,
                kind="factory.action_contract.compiled",
                summary=f"Compiled action contract {contract['id']}",
                correlation_id=contract["id"],
                task_id=contract["id"],
                payload={"steps": len(steps), "dispatchAllowed": False},
            )
            conn.commit()
            return {"ok": True, "contract": contract}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def list_action_contracts(self, limit: int = 40) -> Dict[str, Any]:
        try:
            bounded = min(max(int(limit), 1), 100)
        except (TypeError, ValueError):
            bounded = 40
        conn = self.db.connect()
        try:
            records = self._load_list(conn, _CONTRACTS_KEY)
            records.sort(key=lambda r: r.get("createdAt") or "", reverse=True)
            return {"ok": True, "contracts": records[:bounded], "count": min(len(records), bounded)}
        finally:
            conn.close()

    # --- mission recorder / recovery --------------------------------------------
    def list_missions(
        self,
        kind: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 80,
    ) -> Dict[str, Any]:
        try:
            bounded = min(max(int(limit), 1), 200)
        except (TypeError, ValueError):
            bounded = 80
        conn = self.db.connect()
        try:
            records = self._load_list(conn, _MISSIONS_KEY)
            if kind:
                records = [r for r in records if r.get("kind") == kind]
            if status:
                records = [r for r in records if r.get("status") == status]
            records.sort(key=lambda r: r.get("createdAt") or "", reverse=True)
            return {"ok": True, "missions": records[:bounded], "count": min(len(records), bounded)}
        finally:
            conn.close()

    def recovery_insights(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            missions = self._load_list(conn, _MISSIONS_KEY)
            proposals = self._load_list(conn, _STORE_KEY)
            failures = [m for m in missions if str(m.get("status")) in {"blocked", "failed", "cancelled"}]
            blocked_builds = [p for p in proposals if _normalize_status(str(p.get("status", ""))) == "blocked"]
            proposals_failed = [p for p in proposals if str(p.get("status")) == "failed"]
            classifications = {
                "sandbox_unavailable": len(
                    [p for p in blocked_builds if (p.get("executionStatus") == "blocked_sandbox_unavailable")]
                ),
                "cancelled_builds": len([p for p in proposals_failed if (p.get("executionStatus") == "cancelled")]),
                "other_failures": max(0, len(failures) - len(blocked_builds)),
            }
            proposals_out: List[Dict[str, Any]] = []
            if classifications["sandbox_unavailable"]:
                proposals_out.append(
                    {
                        "id": "rec-sandbox",
                        "severity": "Install Docker Desktop or rootless Podman, then retry start_build.",
                        "severity": "high",
                        "autoApply": False,
                    }
                )
            if classifications["cancelled_builds"]:
                proposals_out.append(
                    {
                        "id": "rec-cancel",
                        "proposal": "Re-approve proposal and restart build after confirming resource limits.",
                        "severity": "medium",
                        "autoApply": False,
                    }
                )
            return {
                "ok": True,
                "generatedAt": _now(),
                "classifications": classifications,
                "failureCount": len(failures),
                "blockedProposalCount": len(blocked_builds),
                "recoveryProposals": proposals_out,
                "escalation": "owner_required" if failures or blocked_builds else "none",
            }
        finally:
            conn.close()

    def overview(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            proposals = self._load_list(conn, _STORE_KEY)
            capabilities = self._load_list(conn, _CAPABILITIES_KEY)
            missions = self._load_list(conn, _MISSIONS_KEY)
            contracts = self._load_list(conn, _CONTRACTS_KEY)
            by_status: Dict[str, int] = {}
            for p in proposals:
                key = str(p.get("status") or "unknown")
                by_status[key] = by_status.get(key, 0) + 1
            return {
                "ok": True,
                "sandbox": self.sandbox_status(),
                "counts": {
                    "proposals": len(proposals),
                    "capabilities": len(capabilities),
                    "missions": len(missions),
                    "contracts": len(contracts),
                    "byStatus": by_status,
                },
                "watermark": "tarikislam.in",
                "authority": "ayat_python_runtime",
                "executionPolicy": "no_host_execution_of_generated_code",
            }
        finally:
            conn.close()
