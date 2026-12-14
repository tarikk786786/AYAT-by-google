"""
AYAT Central Control Plane — Single Authority for Autonomy, Policies, Budgets,
Workspace/Network Boundaries, Persisted HMAC Signing, and Unified Kill Switch.
"""

from __future__ import annotations

import json
import secrets
import threading
import urllib.parse
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

from ayat.db.database import AyatDatabase
from ayat.security.permissions import (
    CONSEQUENTIAL_TIERS,
    HIGH_IMPACT_ACTIONS,
    PermissionEngine,
    PermissionTier,
    PolicyDecision,
    redact_secrets,
)
from ayat.security.secrets_store import SealedSecretsStore

AutonomyMode = Literal["manual", "assisted", "supervised", "autonomous"]
VALID_AUTONOMY_MODES: Tuple[str, ...] = ("manual", "assisted", "supervised", "autonomous")

DEFAULT_ALLOWED_DOMAINS: Tuple[str, ...] = (
    "generativelanguage.googleapis.com",
    "openrouter.ai",
    "api.groq.com",
    "api.deepseek.com",
    "integrate.api.nvidia.com",
    "api.aimlapi.com",
    "router.huggingface.co",
    "api-inference.huggingface.co",
    "api.sarvam.ai",
    "api.github.com",
    "hn.algolia.com",
    "127.0.0.1",
    "localhost",
)

INTERNAL_HMAC_SETTING_KEY = "_internal.approval_hmac_key"


class AyatControlPlane:
    """Enforces autonomy modes, persistent policies, execution budgets, path/domain limits, and emergency stop."""

    def __init__(
        self,
        db: AyatDatabase,
        permissions: PermissionEngine,
        workspace_root: Path,
        data_dir: Optional[Path] = None,
    ) -> None:
        self.db = db
        self.permissions = permissions
        self.workspace_root = Path(workspace_root).resolve()
        self.secrets_store = SealedSecretsStore(
            Path(data_dir) if data_dir is not None else self.db.db_path.parent
        )
        self._lock = threading.RLock()
        self._load_or_init_signing_key()
        self._sync_policies_from_db()

    def _load_or_init_signing_key(self) -> None:
        # Sealed sidecar is authoritative. A legacy plaintext row in the DB
        # is migrated (sealed, then scrubbed) on first boot; a present but
        # unreadable sidecar fails loud instead of minting a fresh key that
        # would silently invalidate outstanding approvals.
        sealed_hex = self.secrets_store.get(INTERNAL_HMAC_SETTING_KEY)
        if sealed_hex:
            self.permissions.set_signing_key(bytes.fromhex(sealed_hex))
            self._scrub_legacy_db_key()
            return
        conn = self.db.connect()
        try:
            row = conn.execute(
                "SELECT value_json FROM app_settings WHERE key = ?",
                (INTERNAL_HMAC_SETTING_KEY,),
            ).fetchone()
            if row:
                raw = json.loads(row["value_json"])
                if isinstance(raw, str) and len(raw) >= 32:
                    self.secrets_store.set(INTERNAL_HMAC_SETTING_KEY, raw)
                    conn.execute(
                        "DELETE FROM app_settings WHERE key = ?",
                        (INTERNAL_HMAC_SETTING_KEY,),
                    )
                    conn.commit()
                    self.permissions.set_signing_key(bytes.fromhex(raw))
                    return
        finally:
            conn.close()
        new_hex = secrets.token_hex(32)
        self.secrets_store.set(INTERNAL_HMAC_SETTING_KEY, new_hex)
        self.permissions.set_signing_key(bytes.fromhex(new_hex))

    def _scrub_legacy_db_key(self) -> None:
        conn = self.db.connect()
        try:
            conn.execute(
                "DELETE FROM app_settings WHERE key = ?",
                (INTERNAL_HMAC_SETTING_KEY,),
            )
            conn.commit()
        finally:
            conn.close()

    def _sync_policies_from_db(self) -> None:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT target_id, decision FROM control_policies").fetchall()
            for r in rows:
                dec = str(r["decision"])
                if dec in ("allow", "ask_every_time", "deny"):
                    self.permissions.set_policy(str(r["target_id"]), dec)  # type: ignore[arg-type]
        finally:
            conn.close()

    def _ensure_budget_row(self, conn: Any) -> Any:
        row = conn.execute("SELECT * FROM execution_budgets WHERE id = 'global'").fetchone()
        if row:
            return row
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT OR IGNORE INTO execution_budgets (
                id, autonomy_mode, max_llm_calls_session, max_tokens_day,
                max_execution_timeout_s, max_concurrent_tasks, session_llm_calls,
                daily_tokens_used, emergency_locked, locked_reason, updated_at
            ) VALUES ('global', 'manual', 120, 250000, 30.0, 4, 0, 0, 1, 'Initialised fail-closed: no budget row existed. Resume in Control Plane to operate.', ?)
            """,
            (now,),
        )
        conn.commit()
        return conn.execute("SELECT * FROM execution_budgets WHERE id = 'global'").fetchone()

    def get_budgets(self) -> Dict[str, Any]:
        conn = self.db.connect()
        try:
            row = self._ensure_budget_row(conn)
            return {
                "autonomyMode": str(row["autonomy_mode"]),
                "maxLlmCallsSession": int(row["max_llm_calls_session"]),
                "maxTokensDay": int(row["max_tokens_day"]),
                "maxExecutionTimeoutSeconds": float(row["max_execution_timeout_s"]),
                "maxConcurrentTasks": int(row["max_concurrent_tasks"]),
                "sessionLlmCalls": int(row["session_llm_calls"]),
                "dailyTokensUsed": int(row["daily_tokens_used"]),
                "emergencyLocked": bool(row["emergency_locked"]),
                "lockedReason": str(row["locked_reason"] or ""),
                "updatedAt": str(row["updated_at"]),
            }
        finally:
            conn.close()

    def is_emergency_locked(self) -> bool:
        return bool(self.get_budgets().get("emergencyLocked", True))

    def emergency_stop(self, reason: str = "Emergency kill switch activated") -> Dict[str, Any]:
        return self.set_emergency_lock(True, reason=reason)

    def resume_execution(self, reason: str = "Normal operation resumed by owner") -> Dict[str, Any]:
        return self.set_emergency_lock(False, reason=reason)

    def list_policies(self) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute("SELECT * FROM control_policies ORDER BY target_type, target_id").fetchall()
            return [
                {
                    "targetId": str(r["target_id"]),
                    "targetType": str(r["target_type"]),
                    "decision": str(r["decision"]),
                    "scope": str(r["scope"]),
                    "updatedAt": str(r["updated_at"]),
                }
                for r in rows
            ]
        finally:
            conn.close()

    def list_checkpoints(self, limit: int = 12) -> List[Dict[str, Any]]:
        conn = self.db.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM control_checkpoints ORDER BY created_at DESC LIMIT ?",
                (min(max(limit, 1), 50),),
            ).fetchall()
            return [
                {
                    "id": str(r["id"]),
                    "label": str(r["label"]),
                    "state": json.loads(r["state_json"] or "{}"),
                    "createdAt": str(r["created_at"]),
                }
                for r in rows
            ]
        finally:
            conn.close()

    def record_checkpoint(self, label: str, state: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        cp_id = f"cp-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        payload = json.loads(redact_secrets(json.dumps(state or {}, ensure_ascii=False)))
        conn = self.db.connect()
        try:
            conn.execute(
                "INSERT INTO control_checkpoints (id, label, state_json, created_at) VALUES (?, ?, ?, ?)",
                (cp_id, redact_secrets(label)[:140], json.dumps(payload, ensure_ascii=False), now),
            )
            conn.commit()
        finally:
            conn.close()
        return {"id": cp_id, "label": label, "state": payload, "createdAt": now}

    def status(self) -> Dict[str, Any]:
        budgets = self.get_budgets()
        return {
            "ok": True,
            "autonomyMode": budgets["autonomyMode"],
            "budgets": budgets,
            "policies": self.list_policies(),
            "domainAllowlist": list(DEFAULT_ALLOWED_DOMAINS),
            "workspaceRoot": str(self.workspace_root),
            "highImpactActions": sorted(HIGH_IMPACT_ACTIONS),
            "emergencyLocked": budgets["emergencyLocked"],
            "lockedReason": budgets["lockedReason"],
            "checkpoints": self.list_checkpoints(limit=10),
        }

    def set_autonomy_mode(self, mode: str) -> Dict[str, Any]:
        clean = mode.strip().lower()
        if clean not in VALID_AUTONOMY_MODES:
            return {
                "ok": False,
                "error": f"Invalid autonomy mode '{mode}'. Must be one of: {', '.join(VALID_AUTONOMY_MODES)}.",
            }
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self.db.connect()
            try:
                self._ensure_budget_row(conn)
                conn.execute(
                    "UPDATE execution_budgets SET autonomy_mode = ?, updated_at = ? WHERE id = 'global'",
                    (clean, now),
                )
                conn.commit()
            finally:
                conn.close()
        self.record_checkpoint(f"Autonomy mode changed to {clean}", {"autonomyMode": clean})
        return {"ok": True, "autonomyMode": clean, "status": self.status()}

    def set_policy_rule(
        self,
        target_id: str,
        decision: PolicyDecision,
        target_type: str = "tool",
        scope: str = "workspace",
    ) -> Dict[str, Any]:
        tid = target_id.strip()
        if not tid:
            return {"ok": False, "error": "targetId is required."}
        if decision not in ("allow", "ask_every_time", "deny"):
            return {"ok": False, "error": "decision must be allow, ask_every_time, or deny."}
        ttype = target_type.strip() or "tool"
        tscope = scope.strip() or "workspace"
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self.db.connect()
            try:
                conn.execute(
                    """
                    INSERT INTO control_policies (target_id, target_type, decision, scope, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(target_id) DO UPDATE SET
                        target_type=excluded.target_type,
                        decision=excluded.decision,
                        scope=excluded.scope,
                        updated_at=excluded.updated_at
                    """,
                    (tid, ttype, decision, tscope, now),
                )
                conn.commit()
            finally:
                conn.close()
            self.permissions.set_policy(tid, decision)
        return {
            "ok": True,
            "policy": {"targetId": tid, "targetType": ttype, "decision": decision, "scope": tscope, "updatedAt": now},
            "status": self.status(),
        }

    def update_budgets(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        cur = self.get_budgets()
        max_calls = max(1, min(10000, int(payload.get("maxLlmCallsSession", cur["maxLlmCallsSession"]))))
        max_tokens = max(500, min(50_000_000, int(payload.get("maxTokensDay", cur["maxTokensDay"]))))
        max_timeout = max(2.0, min(300.0, float(payload.get("maxExecutionTimeoutSeconds", cur["maxExecutionTimeoutSeconds"]))))
        max_tasks = max(1, min(32, int(payload.get("maxConcurrentTasks", cur["maxConcurrentTasks"]))))
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self.db.connect()
            try:
                self._ensure_budget_row(conn)
                conn.execute(
                    """
                    UPDATE execution_budgets
                    SET max_llm_calls_session = ?, max_tokens_day = ?, max_execution_timeout_s = ?, max_concurrent_tasks = ?, updated_at = ?
                    WHERE id = 'global'
                    """,
                    (max_calls, max_tokens, max_timeout, max_tasks, now),
                )
                conn.commit()
            finally:
                conn.close()
        return {"ok": True, "budgets": self.get_budgets(), "status": self.status()}

    def reset_usage(self) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self.db.connect()
            try:
                self._ensure_budget_row(conn)
                conn.execute(
                    "UPDATE execution_budgets SET session_llm_calls = 0, daily_tokens_used = 0, updated_at = ? WHERE id = 'global'",
                    (now,),
                )
                conn.commit()
            finally:
                conn.close()
        self.record_checkpoint("Execution usage counters reset", {"resetAt": now})
        return {"ok": True, "budgets": self.get_budgets(), "status": self.status()}

    def set_emergency_lock(self, locked: bool, reason: str = "") -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        clean_reason = redact_secrets(reason.strip() or ("Emergency stop activated" if locked else "Normal operation"))
        with self._lock:
            conn = self.db.connect()
            try:
                self._ensure_budget_row(conn)
                conn.execute(
                    "UPDATE execution_budgets SET emergency_locked = ?, locked_reason = ?, updated_at = ? WHERE id = 'global'",
                    (1 if locked else 0, clean_reason, now),
                )
                conn.execute(
                    """
                    INSERT INTO app_settings (key, value_json, updated_at)
                    VALUES ('safety.emergency_lock', ?, ?)
                    ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                    """,
                    (json.dumps({"locked": locked, "reason": clean_reason, "updatedAt": now}), now),
                )
                conn.commit()
            finally:
                conn.close()
        self.record_checkpoint("Emergency lock updated", {"locked": locked, "reason": clean_reason})
        return {"ok": True, "emergencyLocked": locked, "lockedReason": clean_reason, "updatedAt": now}

    def check_workspace_path(self, candidate_path: str) -> Tuple[bool, str]:
        try:
            resolved = Path(candidate_path)
            if not resolved.is_absolute():
                resolved = (self.workspace_root / resolved).resolve()
            else:
                resolved = resolved.resolve()
            if resolved == self.workspace_root or resolved.is_relative_to(self.workspace_root):
                return True, str(resolved)
            return False, f"Path '{resolved}' escapes confined AYAT workspace root '{self.workspace_root}'."
        except Exception as exc:  # noqa: BLE001
            return False, f"Invalid workspace path: {exc}"

    def check_outbound_url(self, url: str) -> Tuple[bool, str]:
        try:
            parsed = urllib.parse.urlparse(url.strip())
        except ValueError:
            return False, "Malformed outbound URL"
        host = (parsed.hostname or "").lower()
        if not host:
            return False, "Missing URL host"
        if host in ("127.0.0.1", "localhost") and parsed.scheme in ("http", "https"):
            return True, url
        if parsed.scheme != "https":
            return False, f"Blocked non-HTTPS external domain scheme '{parsed.scheme}'"
        if host not in DEFAULT_ALLOWED_DOMAINS:
            return False, f"Outbound host '{host}' is not in AYAT Control Plane allowlist."
        return True, url

    def authorize_llm(self) -> Dict[str, Any]:
        budgets = self.get_budgets()
        if budgets["emergencyLocked"]:
            return {
                "ok": False,
                "status": "stopped",
                "error": f"Emergency kill switch active: {budgets['lockedReason'] or 'Owner halted all execution.'}",
            }
        if budgets["sessionLlmCalls"] >= budgets["maxLlmCallsSession"]:
            return {
                "ok": False,
                "status": "budget_exceeded",
                "error": f"Session LLM call budget exhausted ({budgets['sessionLlmCalls']}/{budgets['maxLlmCallsSession']}). Reset budget in Control Plane to continue.",
            }
        if budgets["dailyTokensUsed"] >= budgets["maxTokensDay"]:
            return {
                "ok": False,
                "status": "budget_exceeded",
                "error": f"Daily token budget exhausted ({budgets['dailyTokensUsed']}/{budgets['maxTokensDay']}). Reset budget in Control Plane to continue.",
            }
        return {"ok": True, "autonomyMode": budgets["autonomyMode"], "timeoutSeconds": budgets["maxExecutionTimeoutSeconds"]}

    def record_llm_usage(self, total_tokens: int = 0) -> None:
        safe_tokens = max(0, int(total_tokens or 0))
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self.db.connect()
            try:
                self._ensure_budget_row(conn)
                conn.execute(
                    """
                    UPDATE execution_budgets
                    SET session_llm_calls = session_llm_calls + 1,
                        daily_tokens_used = daily_tokens_used + ?,
                        updated_at = ?
                    WHERE id = 'global'
                    """,
                    (safe_tokens, now),
                )
                conn.commit()
            finally:
                conn.close()

    def authorize_execution(
        self,
        target_id: str,
        tier: PermissionTier,
        *,
        action_type: Optional[str] = None,
        target_path: Optional[str] = None,
        target_url: Optional[str] = None,
        approval_token: Optional[str] = None,
        action_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        budgets = self.get_budgets()
        if budgets["emergencyLocked"]:
            return {
                "allowed": False,
                "status": "stopped",
                "error": f"Emergency kill switch active: {budgets['lockedReason'] or 'Resume in Control Plane.'}",
            }

        if target_path:
            path_ok, path_msg = self.check_workspace_path(target_path)
            if not path_ok:
                return {"allowed": False, "status": "denied", "error": path_msg}

        if target_url:
            url_ok, url_msg = self.check_outbound_url(target_url)
            if not url_ok:
                return {"allowed": False, "status": "denied", "error": url_msg}

        # Explicit policy evaluation
        policy_decision = self.permissions.evaluate(target_id, tier)
        if policy_decision == "deny":
            return {"allowed": False, "status": "denied", "error": f'"{target_id}" denied by security policy.'}

        mode = str(budgets["autonomyMode"])
        is_high_impact = (action_type in HIGH_IMPACT_ACTIONS) or (tier in ("irreversible", "admin"))

        requires_approval = False
        if is_high_impact:
            # High-impact operations unconditionally require explicit owner approval even in Autonomous mode
            requires_approval = True
        elif mode == "manual":
            if tier != "read_only":
                requires_approval = True
        elif mode == "assisted":
            if tier in CONSEQUENTIAL_TIERS or policy_decision == "ask_every_time":
                requires_approval = True
        elif mode == "supervised":
            if tier in CONSEQUENTIAL_TIERS or policy_decision == "ask_every_time":
                requires_approval = True
        elif mode == "autonomous":
            # Autonomous permits non-high-impact pre-authorized actions unless explicit policy asks/denies
            explicit = self.permissions.list_policies().get(target_id)
            if explicit == "ask_every_time":
                requires_approval = True

        if requires_approval:
            if approval_token and action_id and self.permissions.verify_approval_token(action_id, approval_token):
                return {"allowed": True, "status": "approved_by_token", "autonomyMode": mode}
            return {
                "allowed": False,
                "status": "approval_required",
                "error": f'"{target_id}" ({tier}) requires an explicit owner approval token under {mode} mode.',
                "autonomyMode": mode,
            }

        return {"allowed": True, "status": "allowed", "autonomyMode": mode}
