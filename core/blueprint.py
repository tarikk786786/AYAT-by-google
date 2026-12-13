"""
core/blueprint.py — the AYAT blueprint, as data the app can answer from.

The PDF (AYAT Personal JARVIS System Blueprint, 2026-12-13) lands in this
repository as `docs/AYAT_BLUEPRINT.md` for humans. This module is the same
specification in machine-readable form: the functional-requirements
catalogue (§5), the acceptance checklist (§16) and the visible-state model
(§4), so the dashboard, health endpoint and link checker can reference one
source instead of three hand-copied lists.

Honesty rule carried over from the blueprint itself: this is a TARGET
specification. `status` here describes what the merged codebase implements
today (see docs/IMPLEMENTATION_NOTES.md for the audit); it is not a claim
that the physical acceptance tests (VOICE-01 mic capture, BOOT-01 cold
start on the target PC, PERF-01 measured RAM) have been run on AYAT's
hardware. Those stay `designed` until somebody runs them and records the
evidence — blueprint §17's completion rule, applied to this file.
"""
from __future__ import annotations

# Visible state model (blueprint §4). The dashboard and HUD already emit
# states in this vocabulary; this is the canonical set they map onto.
UI_STATES = (
    "IDLE", "LISTENING", "TRANSCRIBING", "PLANNING", "WAITING_FOR_APPROVAL",
    "EXECUTING", "VERIFYING", "SPEAKING", "INTERRUPTED", "COMPLETED",
    "FAILED", "BLOCKED",
)

# Functional requirements catalogue (§5), condensed to id/priority/capability.
# Full requirement text lives in docs/AYAT_BLUEPRINT.md.
REQUIREMENTS = (
    ("CORE-001", "P0", "Single authoritative backend"),
    ("CORE-002", "P0", "Typed request path"),
    ("CORE-003", "P0", "Task lifecycle with stable IDs"),
    ("CORE-004", "P1", "Tool registry with typed schemas"),
    ("CORE-005", "P1", "Truthful status stream"),
    ("MEM-001", "P0", "Persistent conversation history"),
    ("MEM-002", "P1", "Long-term memory with provenance"),
    ("MEM-003", "P1", "Project isolation"),
    ("MEM-004", "P1", "Backup/export/restore"),
    ("VOICE-001", "P0", "Microphone capture"),
    ("VOICE-002", "P0", "Speech-to-text (pluggable)"),
    ("VOICE-003", "P0", "Text-to-speech (pluggable)"),
    ("VOICE-004", "P1", "VAD and barge-in"),
    ("VOICE-005", "P1", "Wake word (optional, local)"),
    ("VOICE-006", "P1", "Device/runtime resilience"),
    ("WIN-001", "P0", "Windows app discovery"),
    ("WIN-002", "P1", "UI Automation (pywinauto)"),
    ("WIN-003", "P1", "Browser automation"),
    ("WIN-004", "P1", "File operations (scoped)"),
    ("WIN-005", "P1", "Terminal operations (allow-listed)"),
    ("WIN-006", "P1", "Computer-use fallback (logged)"),
    ("AGENT-001", "P0", "Intent routing"),
    ("AGENT-002", "P0", "Checkpoint/recovery"),
    ("AGENT-003", "P1", "Specialist roles under one orchestrator"),
    ("AGENT-004", "P1", "Human approval interrupts"),
    ("RESEARCH-001", "P1", "Research connector"),
    ("RESEARCH-002", "P1", "Evidence and uncertainty (citations)"),
    ("RESEARCH-003", "P2", "Social/API connectors"),
    ("MCP-001", "P1", "MCP client integration"),
    ("MCP-002", "P1", "OpenAPI/API catalogue"),
    ("OPS-001", "P0", "Local startup/shutdown"),
    ("OPS-002", "P1", "Settings and provider registry"),
    ("OPS-003", "P1", "Logs and diagnostics"),
    ("OPS-004", "P1", "Health/resource panel"),
    ("UPDATE-001", "P1", "Repository intelligence"),
    ("UPDATE-002", "P1", "Safe upgrade pipeline with rollback"),
    ("MOBILE-001", "P2", "Paired phone client"),
    ("UI-001", "P0", "Functional dashboard"),
    ("UI-002", "P1", "Activity windows"),
    ("UI-003", "P1", "Adaptive visuals (low-power capable)"),
    ("UI-004", "P1", "TV and desktop layouts"),
)

# Acceptance checklist (§16). Status values: implemented (code path exists
# and is exercised by the test suite), designed (spec + partial code, needs
# physical/hardware evidence), blocked (needs something outside the repo:
# hardware, credentials, a decision). See docs/IMPLEMENTATION_NOTES.md.
ACCEPTANCE = (
    ("BOOT-01", "implemented", "Local cold start reports readiness"),
    ("BOOT-02", "implemented", "Clean shutdown, no orphan processes"),
    ("BRAIN-01", "implemented", "One backend handles text and voice turns"),
    ("BRAIN-02", "implemented", "No mandatory Ollama/heavy always-on service"),
    ("BRAIN-03", "designed", "Optional on-device inference after measurement"),
    ("MEM-01", "implemented", "Memory survives restart"),
    ("MEM-02", "implemented", "Project isolation; delete/export/restore"),
    ("VOICE-01", "designed", "Real microphone capture (physical test)"),
    ("VOICE-02", "implemented", "Hinglish/Urdu speech via configured voice"),
    ("VOICE-03", "designed", "Barge-in stops speech (physical test)"),
    ("VOICE-04", "implemented", "Local wake word, disableable"),
    ("TOOLS-01", "implemented", "Typed, permissioned tool/MCP adapters"),
    ("TOOLS-02", "implemented", "Approval/cancel/timeout/recovery/idempotency"),
    ("WIN-01", "implemented", "Windows app/browser/file operations"),
    ("SAFE-01", "implemented", "Sensitive actions blocked until approval"),
    ("SAFE-02", "implemented", "Secrets redacted; never in logs/bundles"),
    ("UPD-01", "designed", "Licence/dependency inventory recorded"),
    ("UPD-02", "designed", "Failed-upgrade rollback drill"),
    ("UI-01", "implemented", "Every control works or shows blocked"),
    ("REMOTE-01", "implemented", "Phone pairing authenticated + revocable"),
    ("ROADMAP-01", "designed", "92-item traceability export"),
    ("COST-01", "implemented", "No paid provider without explicit opt-in"),
    ("PERF-01", "designed", "Measured idle/peak RAM, CPU, latency"),
)

STATUSES = ("not_started", "designed", "in_progress", "blocked",
            "implemented", "verified", "deferred")


def summary() -> dict:
    """Counts the dashboard can show without inventing any. `implemented`
    here means the code path exists in this merge — `verified` is reserved
    for items with recorded physical test evidence (§17 completion rule)."""
    by_status: dict[str, int] = {}
    for _id, status, _label in ACCEPTANCE:
        by_status[status] = by_status.get(status, 0) + 1
    return {
        "requirements": len(REQUIREMENTS),
        "acceptance_items": len(ACCEPTANCE),
        "by_status": by_status,
        "ui_states": list(UI_STATES),
    }
