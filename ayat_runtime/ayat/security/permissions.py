"""AYAT Security, Permission Policy Engine, Secret Redaction & Short-Lived Approval Tokens."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass
from typing import Dict, Literal, Optional

PermissionTier = Literal["read_only", "reversible", "external", "irreversible", "admin"]
PolicyDecision = Literal["allow", "ask_every_time", "deny"]

SECRET_PATTERNS = [
    re.compile(r"\bAQ\.[A-Za-z0-9._-]{16,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bsk-or-v1-[0-9a-fA-F]{16,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bnvapi-[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bhf_[A-Za-z0-9]{12,}\b"),
    re.compile(r"\bghp_[A-Za-z0-9]{16,}\b"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
    re.compile(r"\bgsk_[A-Za-z0-9]{16,}\b"),
    re.compile(r"\bvcp_[A-Za-z0-9]{16,}\b"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}\b", re.IGNORECASE),
    re.compile(r"\b(?:password|passwd|pwd|api[_-]?key|secret(?:[_-]?key)?)\b\s*[:=]\s*\S+", re.IGNORECASE),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
]

CONSEQUENTIAL_TIERS = {"external", "irreversible", "admin"}
HIGH_IMPACT_ACTIONS = {
    "delete_data",
    "send_email",
    "send_message",
    "financial_transaction",
    "publish",
    "apply_update",
    "emergency_lock",
    "revoke_device",
}


def redact_secrets(text: str) -> str:
    """Strips secret key prefixes before text can enter logs, memories, or exports."""
    cleaned = text
    for pattern in SECRET_PATTERNS:
        cleaned = pattern.sub("[REDACTED_SECRET]", cleaned)
    return cleaned


def contains_secret(text: str) -> bool:
    return any(pattern.search(text) for pattern in SECRET_PATTERNS)


@dataclass
class ApprovalToken:
    token: str
    action_id: str
    expires_at: float


class PermissionEngine:
    """Default-deny policy engine for tools, connectors, desktop actions, and data deletion."""

    def __init__(self, signing_key: Optional[bytes] = None) -> None:
        self._signing_key = signing_key or secrets.token_bytes(32)
        self._overrides: Dict[str, PolicyDecision] = {}

    def set_signing_key(self, signing_key: bytes) -> None:
        if len(signing_key) >= 16:
            self._signing_key = signing_key

    def set_policy(self, capability: str, decision: PolicyDecision) -> None:
        self._overrides[capability] = decision

    def remove_policy(self, capability: str) -> None:
        self._overrides.pop(capability, None)

    def list_policies(self) -> Dict[str, PolicyDecision]:
        return dict(self._overrides)

    def evaluate(self, capability: str, tier: PermissionTier) -> PolicyDecision:
        if capability in self._overrides:
            # Consequential tiers cannot be silently downgraded to unconditional allow
            if tier in CONSEQUENTIAL_TIERS and self._overrides[capability] == "allow":
                return "ask_every_time"
            return self._overrides[capability]
        if tier == "read_only":
            return "allow"
        if tier == "reversible":
            return "allow"
        return "ask_every_time"

    def fingerprint_arguments(self, arguments: Dict[str, object]) -> str:
        """Create a keyed, non-reversible fingerprint binding approval to exact JSON arguments."""
        canonical = json.dumps(
            arguments,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        ).encode("utf-8")
        return hmac.new(
            self._signing_key,
            b"AYAT_APPROVAL_ARGUMENTS_V1:" + canonical,
            hashlib.sha256,
        ).hexdigest()

    def issue_approval_token(self, action_id: str, ttl_seconds: int = 180) -> ApprovalToken:
        expiry_epoch = int(time.time()) + max(1, int(ttl_seconds))
        return self.issue_approval_token_until(action_id, expiry_epoch)

    def issue_approval_token_until(self, action_id: str, expires_at_epoch: int) -> ApprovalToken:
        """Recreate an HMAC grant for its persisted expiry without storing the bearer token."""
        expiry_epoch = int(expires_at_epoch)
        if expiry_epoch <= int(time.time()):
            raise ValueError("Approval token expiry is in the past.")
        payload = f"{action_id}:{expiry_epoch}".encode("utf-8")
        sig = hmac.new(self._signing_key, payload, hashlib.sha256).hexdigest()
        return ApprovalToken(
            token=f"{expiry_epoch}.{sig}",
            action_id=action_id,
            expires_at=float(expiry_epoch),
        )

    def verify_approval_token(self, action_id: str, token: str) -> bool:
        try:
            exp_str, sig = token.split(".", 1)
            exp = int(exp_str)
        except ValueError:
            return False
        if time.time() > exp:
            return False
        payload = f"{action_id}:{exp}".encode("utf-8")
        expected = hmac.new(self._signing_key, payload, hashlib.sha256).hexdigest()
        return hmac.compare_digest(sig, expected)
