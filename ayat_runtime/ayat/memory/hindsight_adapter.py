"""Optional Hindsight memory backend adapter (evaluation / inactive by default).

Per AYAT consolidated plan Prompt 7 and free/OSS policy:
- Hindsight Cloud / paid credits are NOT enabled.
- Only a future self-hosted MIT OSS deployment may be considered.
- AYAT SQLite MemoryService remains the canonical persistence authority.
- This adapter never writes secrets and never auto-installs packages.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Optional


@dataclass(frozen=True)
class HindsightEvaluation:
    candidate: str
    license_class: str
    cost_class: str
    recommended: bool
    status: str
    rationale: str


class HindsightMemoryAdapter:
    """Read-only evaluation façade. Live retain/recall/reflect stay disabled until approved."""

    PROVIDER_ID = "hindsight_oss_candidate"
    DEFAULT_ENABLED = False

    def __init__(self, *, enabled: bool = False, base_url: Optional[str] = None) -> None:
        self.enabled = bool(enabled) and False  # hard-closed until owner enables + OSS verify
        self.base_url = (base_url or "").strip() or None

    def evaluation(self) -> Dict[str, Any]:
        report = HindsightEvaluation(
            candidate="Hindsight (https://github.com/hindsightai/hindsight)",
            license_class="MIT claimed for open-source engine; verify release artifacts before adopt",
            cost_class="cloud_credits_paid_or_self_hosted_oss",
            recommended=False,
            status="evaluated_not_integrated",
            rationale=(
                "Hindsight Cloud/Inference use paid credits and violate AYAT free-first policy. "
                "Self-hosted OSS may be revisited only after license, retention, bank isolation, "
                "and local resource proof. AYAT MemoryService remains canonical."
            ),
        )
        return {
            "ok": True,
            "providerId": self.PROVIDER_ID,
            "enabled": self.enabled,
            "liveRetain": False,
            "liveRecall": False,
            "liveReflect": False,
            "canonicalAuthority": "ayat.memory.MemoryService",
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "evaluation": {
                "candidate": report.candidate,
                "licenseClass": report.license_class,
                "costClass": report.cost_class,
                "recommended": report.recommended,
                "status": report.status,
                "rationale": report.rationale,
            },
            "baseUrlConfigured": bool(self.base_url),
        }

    def retain(self, *_args: Any, **_kwargs: Any) -> Dict[str, Any]:
        return {"ok": False, "status": "disabled", "error": "Hindsight retain is disabled; AYAT MemoryService is canonical."}

    def recall(self, *_args: Any, **_kwargs: Any) -> Dict[str, Any]:
        return {"ok": False, "status": "disabled", "error": "Hindsight recall is disabled; AYAT MemoryService is canonical."}

    def reflect(self, *_args: Any, **_kwargs: Any) -> Dict[str, Any]:
        return {"ok": False, "status": "disabled", "error": "Hindsight reflect is disabled pending OSS proof."}
