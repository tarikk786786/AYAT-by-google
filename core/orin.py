"""
core/orin.py — ORIN: one orchestrator, seven logical roles (blueprint §7).

THE DECISION THIS FILE ENCODES
    LangGraph is the named orchestrator in the blueprint, evaluated as the
    workflow/state layer. This codebase already has its own equivalent —
    `core/tasks/engine.py`, a checkpointed, resumable, cancellable task
    engine — and blueprint §6-7 is explicit that the first release is a
    modular monolith with ONE authoritative path, not two frameworks running
    side by side. So ORIN is built ON the existing TaskEngine rather than
    beside it: `TaskEngine.start(..., agent=<role>)` each round, with this
    module owning routing, risk classification and the approval gate.

    If LangGraph is ever adopted, it replaces the engine's internals behind
    this same `route()/plan()` surface. Nothing else in the app knows.

ROLES ARE LOGICAL, NOT PROCESSES
    NOVA  research/evidence    — search, fetch, compare, cite.
    ORIN  reasoning/planning   — intent, decomposition, structured decisions.
    VESK  execution/computer   — Windows UIA, browser, files, terminal (policy-gated).
    LUMA  vision/understanding — screen/image interpretation when input exists.
    KIRA  interaction/voice    — tone, language choice, spoken response style.
    DASH  observability/health — reads telemetry; never invents it.
    LOOP  learning/improvement — proposes; never deploys unreviewed.

    Each role maps to the agent profile the TaskEngine already loads from
    `agents/*.md`. A role name that has no profile file routes to `general`
    and says so in the plan — honest degradation, per blueprint UI-001.

RISK LEVELS (blueprint §12) — fail-closed
    L0 read-only       inspect state, read scoped files, search.
    L1 reversible      open app, draft, move to staging, prepare a diff.
    L2 sensitive       modify settings, install, send within approved scope.
    L3 destructive     delete/overwrite, publish, pay, change credentials.

    The autonomy level is a USER setting (config `orin.autonomy`, L0..L3,
    default L1). An action whose risk exceeds the level needs approval;
    L3 always needs fresh explicit approval regardless of level. Approval
    itself rides the existing `core/confirm.py` gate when the dashboard/GUI
    is bound, and is refused (not silently allowed) when no UI can answer —
    fail-closed, blueprint §12. A denied action is cancelled, never retried
    sideways.

THIS MODULE NEVER EXECUTES ANYTHING
    It classifies, plans and gates. Execution stays with the TaskEngine,
    the tool registry and the actions — `core/tasks/tools.py` already
    refuses shell-shaped tools, and `core/confirm.py` already owns the
    unforgeable confirmation. ORIN's job is to decide WHICH of those a
    request needs and at what risk, and to write the audit line that says
    it did. A model proposing an action is an input to this module; the
    model never reaches a tool except through a plan this module approved.
"""
from __future__ import annotations

import re
import threading
import time

# ── Roles ────────────────────────────────────────────────────────────────────
ROLES = ("NOVA", "ORIN", "VESK", "LUMA", "KIRA", "DASH", "LOOP")

ROLE_PROFILES = {
    # role -> (task-engine agent profile name, one-line duty shown in plans)
    "NOVA": ("researcher", "research and evidence — search, fetch, cite sources"),
    "ORIN": ("general", "reasoning and planning — decompose, decide, structure"),
    "VESK": ("general", "execution — Windows, browser, files, terminal via policy"),
    "LUMA": ("general", "vision — interpret screen/image input when present"),
    "KIRA": ("general", "interaction — tone, language, spoken response"),
    "DASH": ("general", "observability — task state, logs, resource health"),
    "LOOP": ("general", "learning — review outcomes, propose improvements"),
}

# ── Risk ─────────────────────────────────────────────────────────────────────
L0, L1, L2, L3 = 0, 1, 2, 3
RISK_NAMES = {L0: "read-only", L1: "reversible", L2: "sensitive",
              L3: "destructive/public"}

# Words that make an *action* request destructive/public until a human says
# otherwise. Classification is deliberately crude and fail-closed: a false
# L3 costs one confirmation; a false L0 costs data.
_L3_HINTS = (
    "delete", "remove all", "wipe", "format", "overwrite", "publish",
    "post publicly", "send email", "send an email", "send message",
    "send a message", "send a mail",
    "pay", "purchase", "buy ", "transfer money", "change credentials",
    "change password", "reset password", "disable security",
    "uninstall", "shutdown", "restart the computer", "shut down",
    "rm -rf", "del /", "drop table", "truncate",
)
_L2_HINTS = (
    "install", "send", "upload", "modify settings", "change settings",
    "edit registry", "schedule", "move file", "rename",
)
_L1_HINTS = ("open ", "create ", "draft", "copy ", "download")

_RESEARCH_HINTS = ("research", "look up", "search for", "find out",
                   "what is the latest", "news", "compare", "investigate")
_VISION_HINTS = ("screenshot", "on my screen", "what do you see",
                 "read this image", "look at this picture")
_EXEC_HINTS = ("open ", "close ", "run ", "execute", "type ", "click",
               "move the file", "rename", "start the app", "launch",
               "delete", "remove ", "install", "uninstall", "send ",
               "upload", "download ", "create the file", "write the file")
_HEALTH_HINTS = ("health", "status", "how are you running", "cpu", "ram",
                 "memory usage", "disk space", "logs", "diagnostics")


def _has(text: str, hints) -> bool:
    return any(h in text for h in hints)


def classify_risk(text: str, has_files: bool = False,
                  has_image: bool = False) -> int:
    """Risk level L0..L3 for a request. Pure function of the text (plus
    input-shape flags) so it is unit-testable without a model in the loop.

    Reading, searching and explaining are L0. Anything irreversible or
    outward-facing is L3. The middle band is where reversible, previewable
    work lives. When in doubt, the higher level wins."""
    t = f" {str(text or '').lower()} "
    if _has(t, _L3_HINTS):
        return L3
    # "send" alone is L2 (sending inside an approved scope); sending
    # *outward* ("send email/message") was already caught above as L3.
    if _has(t, _L2_HINTS):
        return L2
    if _has(t, _L1_HINTS):
        return L1
    if has_files or has_image:
        # Attaching material to read is still read-only, but preparing work
        # from it is usually reversible — L1 keeps it honest without nagging.
        return L1
    return L0


def _classify_role(text: str, has_image: bool, has_files: bool) -> str:
    t = f" {str(text or '').lower()} "
    if has_image or _has(t, _VISION_HINTS):
        return "LUMA"
    if _has(t, _RESEARCH_HINTS):
        return "NOVA"
    if _has(t, _HEALTH_HINTS) and not _has(t, _EXEC_HINTS):
        return "DASH"
    if _has(t, _EXEC_HINTS):
        return "VESK"
    return "ORIN"


# ── Autonomy & approval ──────────────────────────────────────────────────────
_autonomy_cache: dict = {"value": None, "at": 0.0}
_cache_lock = threading.Lock()


def autonomy_level() -> int:
    """L0..L3 from config (`orin.autonomy`), default L1, cached 30 s so the
    hot path never re-reads api_keys.json per request."""
    now = time.monotonic()
    with _cache_lock:
        if _autonomy_cache["value"] is not None and now - _autonomy_cache["at"] < 30:
            return _autonomy_cache["value"]
    level = L1
    try:
        from memory.config_manager import load_api_keys
        raw = (load_api_keys().get("orin") or {}).get("autonomy", "L1")
        text = str(raw or "").strip().upper()
        if text.startswith("L") and text[1:].isdigit():
            level = max(L0, min(L3, int(text[1:])))
        elif isinstance(raw, (int, float)):
            level = max(L0, min(L3, int(raw)))
    except Exception:
        pass
    with _cache_lock:
        _autonomy_cache["value"] = level
        _autonomy_cache["at"] = now
    return level


def set_autonomy_level(level) -> int:
    """Persist a new autonomy level through the config manager (the one
    writer of api_keys.json) and refresh the cache."""
    if isinstance(level, str):
        text = level.strip().upper()
        level = int(text[1:]) if text.startswith("L") and text[1:].isdigit() else L1
    level = max(L0, min(L3, int(level)))
    try:
        from memory.config_manager import update_config, load_api_keys
        block = dict(load_api_keys().get("orin") or {})
        block["autonomy"] = f"L{level}"
        update_config(orin=block)
    except Exception:
        pass
    with _cache_lock:
        _autonomy_cache["value"] = level
        _autonomy_cache["at"] = time.monotonic()
    return level


def needs_approval(risk: int, level: int | None = None) -> bool:
    """True when the action must pause for a human. L3 always; anything
    above the current autonomy level otherwise."""
    if level is None:
        level = autonomy_level()
    if risk >= L3:
        return True
    return risk > level


# ── Plan ─────────────────────────────────────────────────────────────────────
class Plan:
    """A structured, auditable route from request to execution.

    `steps` are spoken/shown to the user BEFORE execution at L2/L3, so the
    approval is about a concrete plan, not a vague warning. `role` names
    the logical specialist; `profile` is the TaskEngine agent it will run
    as (falling back to `general`)."""

    __slots__ = ("request_id", "text", "role", "risk", "autonomy",
                 "needs_approval", "steps", "profile", "profile_fallback",
                 "created", "approved", "has_image", "has_files")

    def __init__(self, **kw):
        for k in self.__slots__:
            setattr(self, k, kw.get(k))

    def to_dict(self) -> dict:
        return {k: getattr(self, k) for k in self.__slots__}

    def summary(self) -> str:
        bits = [f"{self.role} · {RISK_NAMES.get(self.risk, '?')} (L{self.risk})"]
        if self.needs_approval:
            bits.append("approval required")
        else:
            bits.append(f"within autonomy L{self.autonomy}")
        if self.profile_fallback:
            bits.append(f"runs as '{self.profile}' (no '{self.role}' profile)")
        return " · ".join(bits)


def plan_request(text: str, *, has_image: bool = False, has_files: bool = False,
                 autonomy: int | None = None,
                 known_profiles: set[str] | None = None) -> Plan:
    """Classify one request into role + risk + steps. No execution, no I/O
    beyond the (cached) autonomy read, no model call."""
    level = autonomy_level() if autonomy is None else autonomy
    risk = classify_risk(text, has_files=has_files, has_image=has_image)
    role = _classify_role(text, has_image, has_files)
    # Simple informational turns go straight through: ORIN with no tools.
    # The engine decides direct-answer vs task; the plan records the intent.
    profile, duty = ROLE_PROFILES[role]
    fallback = bool(known_profiles is not None and profile not in known_profiles)
    if fallback:
        profile = "general"
    steps = [
        f"Understand: {duty}",
        f"Risk L{risk} ({RISK_NAMES[risk]})"
        + (" — approval before execution" if needs_approval(risk, level) else ""),
        "Execute through the task engine / tool registry",
        "Verify the outcome, then respond with evidence",
    ]
    return Plan(
        request_id=f"orin-{int(time.time() * 1000):x}",
        text=" ".join(str(text or "").split())[:500],
        role=role, risk=risk, autonomy=level,
        needs_approval=needs_approval(risk, level),
        steps=steps, profile=profile, profile_fallback=fallback,
        created=time.time(), approved=None,
        has_image=bool(has_image), has_files=bool(has_files),
    )


def request_approval(plan: Plan, *, run, on_denied=None) -> str:
    """Gate an L2/L3 plan through `core.confirm` when a UI is bound.

    Returns one of:
      "approved"   — the plan may execute now (within autonomy), or the UI
                     auto-approved via its own path. `run()` is NOT called
                     here; the caller executes after this returns.
      "pending"    — a confirmation banner is up; `run()` fires off-thread
                     when the user presses CONFIRM, and `on_denied()` if
                     they cancel/expire. The caller must NOT execute now.
      "refused"    — no UI is bound to ask, so an action above autonomy is
                     refused rather than waved through. Fail-closed.

    The confirmation token is issued by the interface (core/confirm.py),
    so a model can never forge it — it only ever sees the sentence that
    comes back on the "pending" path.
    """
    if not plan.needs_approval:
        plan.approved = True
        return "approved"
    try:
        from core import confirm as _confirm
    except Exception:
        return "refused"
    if getattr(_confirm, "_show_cb", None) is None:
        return "refused"

    def _do():
        plan.approved = True
        return run()

    def _cancelled():
        plan.approved = False
        if on_denied:
            try:
                on_denied()
            except Exception:
                pass

    # confirm.request(key, title, detail, run, report=, on_cancel=): the key
    # is the gate's identity, the title what the banner shows first.
    try:
        _confirm.request(
            plan.request_id,
            f"{plan.role} wants to act — {RISK_NAMES.get(plan.risk, 'sensitive')}",
            " · ".join(plan.steps),
            _do, report=None, on_cancel=_cancelled,
        )
    except TypeError:
        # Older confirm.request signature without keyword hooks.
        try:
            _confirm.request(
                plan.request_id,
                f"{plan.role} wants to act — {RISK_NAMES.get(plan.risk, 'sensitive')}",
                " · ".join(plan.steps), _do)
        except Exception:
            return "refused"
    except Exception:
        return "refused"
    return "pending"
